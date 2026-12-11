import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { scanSkillDir } from "../src/scanner.mjs";
import { validateSkillIr } from "../src/validator.mjs";
import { computeLayout } from "../src/layout/index.mjs";
import { generateCardSvg } from "../src/card-svg.mjs";
import { buildSkillHtml } from "../src/builder.mjs";
import { buildGallery } from "../src/gallery.mjs";
import { enrichIr, buildRealCase } from "../src/design-import.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");

test("Scanner parses skill/ directory accurately", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-scan-"));
  try {
    const res = await scanSkillDir(join(REPO_ROOT, "skill"), { outDir: tmp });
    assert.equal(res.manifest.skill_id, "paintskills");
    assert.ok(res.manifest.token_budget.entry > 0);
    assert.ok(res.manifest.token_budget.full >= res.manifest.token_budget.entry);
    assert.ok(res.manifest.files.some((f) => f.path === "SKILL.md" && f.role === "entry"));
    assert.ok(res.manifest.files.some((f) => f.path === "references/ir-extraction.md" && f.role === "reference"));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("Validator passes ui-taste IR + live-case and catches G1-G6 violations", async () => {
  const ir = JSON.parse(await readFile(join(REPO_ROOT, "examples/ui-taste/skill-ir.json"), "utf-8"));
  const liveCase = JSON.parse(await readFile(join(REPO_ROOT, "examples/ui-taste/live-case.json"), "utf-8"));

  const okRes = validateSkillIr(ir, { liveCase });
  assert.equal(okRes.ok, true, JSON.stringify(okRes.errors));

  // G2 + G3 check against fake manifest
  const fakeManifest = {
    token_budget: ir.meta.token_budget,
    files: [
      { path: "SKILL.md", role: "entry", line_count: 10 }, // too short -> triggers G2 line out of bounds
      { path: "reference/forgotten.md", role: "reference", line_count: 50 }, // uncovered -> triggers G3
    ],
  };
  const failG2G3 = validateSkillIr(ir, { manifest: fakeManifest });
  assert.equal(failG2G3.ok, false);
  assert.ok(failG2G3.errors.some((e) => e.gate === "G2"));
  assert.ok(failG2G3.errors.some((e) => e.gate === "G3"));

  // G4 node budget violation
  const badG4 = structuredClone(ir);
  badG4.flow.nodes = badG4.flow.nodes.slice(0, 2);
  const resG4 = validateSkillIr(badG4);
  assert.ok(resG4.errors.some((e) => e.gate === "G4"));

  // G6 sandbox XSS script injection blocked
  const badCase = structuredClone(liveCase);
  badCase.subtabs.before.isolated_html += "<script>alert(1)</script>";
  const resG6 = validateSkillIr(ir, { liveCase: badCase });
  assert.equal(resG6.ok, false);
  assert.ok(resG6.errors.some((e) => e.gate === "G6"));
});

test("Validator jargon check warns on unexplained extra jargon, not on built-in terms", async () => {
  const ir = JSON.parse(await readFile(join(REPO_ROOT, "examples/ui-taste/skill-ir.json"), "utf-8"));
  const jargonWarnings = (candidate) =>
    validateSkillIr(candidate).warnings.filter((w) => w.message.startsWith("Jargon")).map((w) => w.message);

  // "manifest" is not covered by the built-in glossary: must be explained by the IR itself.
  const unexplained = structuredClone(ir);
  unexplained.overview.lead = "校验时会读取 manifest 文件来核对。";
  assert.deepEqual(jargonWarnings(unexplained), ['Jargon "manifest" is used but not explained in glossary']);

  const explained = structuredClone(unexplained);
  explained.glossary.push({ term: "manifest", plain: "扫描后自动生成的文件清单。" });
  assert.deepEqual(jargonWarnings(explained), []);

  // An empty glossary must not hide unexplained jargon.
  const noGlossary = structuredClone(unexplained);
  noGlossary.glossary = [];
  assert.deepEqual(jargonWarnings(noGlossary), ['Jargon "manifest" is used but not explained in glossary']);

  // Built-in terms are explained by the renderer, so they never need an IR glossary entry.
  const builtinOnly = structuredClone(ir);
  builtinOnly.overview.lead = "页面用 Shadow DOM 隔离，并且会检查 Token 用量。";
  assert.deepEqual(jargonWarnings(builtinOnly), []);

  // Word boundary: "manifests" is not the term "manifest"; identifiers in code fields are not prose.
  const boundary = structuredClone(ir);
  boundary.overview.lead = "The tool reads manifests, not a single one.";
  boundary.catalog[0].items[0].code = "manifest";
  assert.deepEqual(jargonWarnings(boundary), []);
});

test("Built-in glossary is one shared source for renderer and validator", async () => {
  const shared = JSON.parse(await readFile(join(REPO_ROOT, "renderer/builtin-glossary.json"), "utf-8")).terms;
  assert.ok(shared.length >= 20);
  for (const g of shared) {
    assert.ok(typeof g.term === "string" && g.term.trim(), `bad term: ${JSON.stringify(g)}`);
    assert.ok(typeof g.plain === "string" && g.plain.trim(), `bad plain: ${JSON.stringify(g)}`);
  }
  assert.equal(new Set(shared.map((g) => g.term.toLowerCase())).size, shared.length, "duplicate built-in terms");

  // The renderer must not keep a private hard-coded copy.
  const appJs = await readFile(join(REPO_ROOT, "renderer/app.js"), "utf-8");
  assert.ok(appJs.includes("DATA.builtinGlossary"), "app.js should read the built-in glossary from the build payload");
  assert.ok(!appJs.includes('plain: "给 AI 助手看的操作说明书。"'), "app.js still hard-codes built-in glossary entries");

  // The builder injects the shared list into the page payload.
  const tmp = await mkdtemp(join(tmpdir(), "ps-glossary-"));
  try {
    const built = await buildSkillHtml({
      irPath: join(REPO_ROOT, "examples/ui-taste/skill-ir.json"),
      outPath: join(tmp, "ui-taste.html"),
    });
    const html = await readFile(built.outPath, "utf-8");
    assert.ok(html.includes('"builtinGlossary":[{"term":'));
    for (const g of shared) {
      assert.ok(html.includes(`"term":"${g.term}","plain":"${g.plain}"`), `built page is missing built-in term: ${g.term}`);
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("All 4 layout topologies compute valid non-empty coordinates", () => {
  const sampleNodes = [
    { id: "a", stage: "process", kind: "gate", label: "入口", lane: 0, order: 0 },
    { id: "b", stage: "process", kind: "llm", label: "处理", lane: 0, order: 1 },
    { id: "c", stage: "process", kind: "human", label: "人工确认", lane: 1, order: 2 },
    { id: "d", stage: "process", kind: "script", label: "输出", lane: 0, order: 3 },
  ];
  const sampleEdges = [
    { id: "e1", from: "a", to: "b" },
    { id: "e2", from: "b", to: "c" },
    { id: "e3", from: "c", to: "b" },
    { id: "e4", from: "b", to: "d" },
  ];
  for (const topology of ["router", "pipeline", "filter", "loop"]) {
    const res = computeLayout({ topology, nodes: sampleNodes, edges: sampleEdges });
    assert.equal(res.topology, topology);
    assert.equal(res.nodes.length, 4);
    assert.equal(res.edges.length, 4);
  }
});

test("Design import enriches IR and builds a real case without touching hand-authored flow", () => {
  const ir = {
    meta: { id: "demo", name: "Demo", slug: "owner@demo", tagline: "t", token_budget: { entry: 1, full: 2 } },
    overview: { what_it_does: [{ title: "A", body: "B" }] },
    flow: { topology: "pipeline", mascot: "cat", nodes: [], edges: [], scenarios: [] },
  };
  const skill = {
    id: "owner-demo",
    slug: "owner@demo",
    name: "demo",
    owner: "owner",
    group: "taste",
    tier: "core",
    installs: 1200,
    installsText: "1.2K",
    tags: ["设计"],
    labels: [],
    summary: "一句话摘要",
    install: "npx skills add owner@demo -a pi --copy -y",
    url: "https://skills.sh/site/owner/demo",
    gh: "",
    source: "01-taste.json",
    whenToUse: ["想做界面时"],
    guide: {
      lead: "先读产品再选剧本",
      howItWorks: ["读产品", "选剧本"],
      deps: "无硬依赖",
      notFor: ["纯后端任务"],
      quotes: ["原文金句"],
    },
    doc: { title: "Demo", description: "d", fetchedAt: "2026-12-08T00:00:00Z", html: "<h2>Step</h2>" },
    example: { medium: "html", brief: "做一个页面", basis: ["依据一"], notes: "说明", prompts: [], html: "<!doctype html><html><body>demo</body></html>" },
    related: ["other"],
    forks: [],
  };

  const out = enrichIr(ir, skill, { meta: { snapshotDate: "2026-12-08" } });
  assert.equal(out.meta.install, skill.install);
  assert.equal(out.meta.installs_text, "1.2K");
  assert.equal(out.meta.snapshot_date, "2026-12-08");
  assert.equal(out.overview.lead, "先读产品再选剧本");
  assert.equal(out.overview.not_for[0], "纯后端任务");
  assert.equal(out.doc.html, "<h2>Step</h2>");
  assert.deepEqual(out.flow, ir.flow, "hand-authored flow must be preserved");
  assert.equal(out.disclosure.imported_from.skill_id, "owner-demo");

  const real = buildRealCase(skill, "2026-12-08");
  assert.equal(real.medium, "html");
  assert.equal(real.brief, "做一个页面");
  assert.ok(real.html.includes("demo"));
  assert.equal(real.source.snapshot_date, "2026-12-08");
});

test("Builder + Card SVG + Gallery end-to-end build produces pure offline assets", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-build-"));
  try {
    const built = await buildSkillHtml({
      irPath: join(REPO_ROOT, "examples/ui-taste/skill-ir.json"),
      snippetsPath: join(REPO_ROOT, "examples/ui-taste/snippets.json"),
      casePath: join(REPO_ROOT, "examples/ui-taste/live-case.json"),
      outPath: join(tmp, "ui-taste.html"),
      cardPath: join(tmp, "ui-taste-card.svg"),
    });
    assert.ok(built.bytes > 50_000);
    const svgText = await readFile(built.cardOutPath, "utf-8");
    assert.ok(svgText.includes('viewBox="0 0 1200 520"'));

    const gal = await buildGallery(join(REPO_ROOT, "examples"), join(tmp, "site"));
    assert.equal(gal.count, 2);
    const indexHtml = await readFile(gal.indexPath, "utf-8");
    assert.ok(indexHtml.includes("ui-taste") && indexHtml.includes("paintskills"));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
