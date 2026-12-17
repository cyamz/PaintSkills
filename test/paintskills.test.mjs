import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { scanSkillDir } from "../src/scanner.mjs";
import { validateSkillIr, listRealCases } from "../src/validator.mjs";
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
  const ir = JSON.parse(await readFile(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"), "utf-8"));
  const liveCase = JSON.parse(await readFile(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/live-case.json"), "utf-8"));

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
  const ir = JSON.parse(await readFile(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"), "utf-8"));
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
      irPath: join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"),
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

test("Loop layout widens its viewBox for six-node loops without overlap", () => {
  const nodes = Array.from({ length: 6 }, (_, i) => ({
    id: `n${i}`,
    stage: "process",
    kind: i === 1 || i === 3 ? "human" : "llm",
    label: `N${i}`,
    lane: 0,
    order: i,
  }));
  const res = computeLayout({ topology: "loop", nodes, edges: [] });
  assert.equal(res.viewBox, "0 0 1240 400");
  const boxes = [...res.nodes].sort((a, b) => a.x - b.x);
  for (let i = 1; i < boxes.length; i++) {
    assert.ok(boxes[i].x >= boxes[i - 1].x + boxes[i - 1].w, "loop nodes should not overlap");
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

test("Design import never replaces a hand-written plain-language overview with design's technical guide", () => {
  const ir = {
    meta: { id: "demo", name: "Demo", slug: "owner@demo", tagline: "t", token_budget: { entry: 1, full: 2 } },
    overview: { lead: "一句大白话导语", how_it_works: ["第一步用大白话写"], not_for: ["和界面无关的任务"] },
    flow: { topology: "pipeline", mascot: "cat", nodes: [], edges: [], scenarios: [] },
  };
  const skill = {
    id: "owner-demo", slug: "owner@demo", name: "demo", owner: "o", group: "g", tier: "core", tags: [], labels: [],
    whenToUse: ["想做界面时"],
    guide: { lead: "掷骰指派方向", howItWorks: ["第 3 步 draw.mjs 抽三个方向"], deps: "Node 22", notFor: ["仪表盘"], quotes: [] },
  };
  const out = enrichIr(ir, skill, { meta: {} });
  assert.equal(out.overview.lead, "一句大白话导语");
  assert.deepEqual(out.overview.how_it_works, ["第一步用大白话写"]);
  assert.deepEqual(out.overview.not_for, ["和界面无关的任务"]);
  assert.deepEqual(out.overview.when_to_use, ["想做界面时"], "empty fields are still filled from design");
  assert.equal(out.overview.deps, "Node 22");
  assert.equal(out.design_guide.lead, "掷骰指派方向", "design's guide stays available for cross-checking");
});

test("Validator catches the four readability mistakes found in the design-taste-frontend page", async () => {
  const ir = JSON.parse(await readFile(join(REPO_ROOT, "test/fixtures/v1.0/design-taste-frontend/skill-ir.json"), "utf-8"));
  assert.equal(validateSkillIr(ir).ok, true, "the corrected example must stay clean");

  // 1. Every node in its own column: the flow chart overflows the canvas and the first/last box is cut off.
  const overflow = structuredClone(ir);
  overflow.flow.nodes.forEach((n, idx) => { n.order = idx; n.lane = 0; });
  const rOverflow = validateSkillIr(overflow);
  assert.ok(rOverflow.errors.some((e) => e.gate === "G4" && e.path.endsWith(".order") && e.message.includes("outside the canvas")));

  // 2. A step whose edge does not lead from the previous step's node to this step's node: the cat jumps.
  const wrongTarget = structuredClone(ir);
  wrongTarget.flow.scenarios[0].steps[3].edge = "e_route_facts"; // ends at n_facts, step is at n_idea
  const rTarget = validateSkillIr(wrongTarget);
  assert.ok(rTarget.errors.some((e) => e.gate === "G5" && e.message.includes('ends at node "n_facts"')));
  const wrongStart = structuredClone(ir);
  wrongStart.flow.scenarios[0].steps[4].edge = "e_check_build"; // ends at n_build, but starts at n_check, previous step is n_idea
  const rStart = validateSkillIr(wrongStart);
  assert.ok(rStart.errors.some((e) => e.gate === "G5" && e.message.includes('starts at node "n_check"')));

  // 3. Untranslated English sentences in reader-facing text.
  const english = structuredClone(ir);
  english.overview.lead = "Do these in order and fix every FAIL.";
  const rEnglish = validateSkillIr(english);
  assert.ok(rEnglish.errors.some((e) => e.gate === "G1" && e.message.includes("Untranslated English sentence")));

  // 4. Script files listed as if they were rules in Tab 3.
  const fileTitle = structuredClone(ir);
  fileTitle.catalog[0].items[0].title = "draw.mjs";
  const rFileTitle = validateSkillIr(fileTitle);
  assert.ok(rFileTitle.errors.some((e) => e.gate === "G3" && e.message.includes("is a file name")));
  const fileInProse = structuredClone(ir);
  fileInProse.catalog[0].items[0].summary = "运行 draw.mjs 抽取三个方向";
  assert.ok(validateSkillIr(fileInProse).warnings.some((w) => w.gate === "G1" && w.message.includes('"draw.mjs"')));
});

test("Live case: several cases are accepted up to 3, direction choice is recorded, oversized pages warn", async () => {
  const ir = JSON.parse(await readFile(join(REPO_ROOT, "test/fixtures/v1.0/design-taste-frontend/skill-ir.json"), "utf-8"));
  const live = JSON.parse(await readFile(join(REPO_ROOT, "test/fixtures/v1.0/design-taste-frontend/live-case.json"), "utf-8"));
  const one = live.real;
  const cases = (n) => ({ schema_version: "1.0", title: "t", lead: "l", meta_cards: [], direction_choice: "default", cases: Array.from({ length: n }, (_, i) => ({ ...one, title: `案例 ${i + 1}` })) });

  assert.equal(validateSkillIr(ir, { liveCase: cases(2) }).errors.filter((e) => e.gate === "G6").length, 0);
  assert.ok(validateSkillIr(ir, { liveCase: cases(4) }).errors.some((e) => e.gate === "G6" && e.message.includes("Too many real cases (4)")));
  const noChoice = cases(1);
  delete noChoice.direction_choice;
  assert.ok(validateSkillIr(ir, { liveCase: noChoice }).warnings.some((w) => w.gate === "G6" && w.path === "liveCase.direction_choice"));
  const big = cases(1);
  big.cases[0].html = "x".repeat(400_001);
  assert.ok(validateSkillIr(ir, { liveCase: big }).warnings.some((w) => w.gate === "G6" && w.message.includes("over 400 KB")));
  assert.equal(listRealCases(cases(2)).length, 2);
  assert.equal(listRealCases(live).length, 1);
  assert.equal(listRealCases(null).length, 0);
  // Reader-facing case text must be plain language too.
  const english = cases(1);
  english.cases[0].basis = ["Do these in order and fix every FAIL before moving on"];
  assert.ok(validateSkillIr(ir, { liveCase: english }).warnings.some((w) => w.gate === "G6" && w.message.includes("untranslated English sentence")));

  // Optional tags for multi-case filtering.
  const tagged = cases(2);
  tagged.cases[0].tags = ["网页"];
  tagged.cases[1].tags = ["海报"];
  assert.equal(validateSkillIr(ir, { liveCase: tagged }).errors.filter((e) => e.gate === "G6").length, 0);
  const badTags = cases(1);
  badTags.cases[0].tags = "网页";
  assert.ok(validateSkillIr(ir, { liveCase: badTags }).errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[0].tags"));
});

test("Builder + Card SVG + Gallery end-to-end build produces pure offline assets", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-build-"));
  try {
    const built = await buildSkillHtml({
      irPath: join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"),
      snippetsPath: join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/snippets.json"),
      casePath: join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/live-case.json"),
      outPath: join(tmp, "ui-taste.html"),
      cardPath: join(tmp, "ui-taste-card.svg"),
    });
    assert.ok(built.bytes > 50_000);
    const builtHtml = await readFile(built.outPath, "utf-8");
    assert.ok(builtHtml.includes('id="tabCaseCount"'));
    assert.ok(!builtHtml.includes('id="tabCasePill"'));
    assert.ok(!builtHtml.includes('btnCaseOff'));
    assert.ok(!builtHtml.includes('caseOffPanel'));
    assert.ok(!builtHtml.includes('预览默认节省状态'));
    assert.ok(builtHtml.includes("data-rc-filter"));
    assert.ok(builtHtml.indexOf('data-tab="tab-overview"') < builtHtml.indexOf('data-tab="tab-flow"'), "一眼看懂 should come before 怎么运转");
    const svgText = await readFile(built.cardOutPath, "utf-8");
    assert.ok(svgText.includes('viewBox="0 0 1200 520"'));

    // 画廊底座：临时目录里放 v1.0 ui-taste 与 v1.0 paintskills 两份夹具（原 examples 已拆走）。
    const gallerySkillsDir = join(tmp, "skills");
    await mkdir(gallerySkillsDir, { recursive: true });
    cpSync(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste"), join(gallerySkillsDir, "ui-taste"), { recursive: true });
    cpSync(join(REPO_ROOT, "test/fixtures/v1.0/paintskills"), join(gallerySkillsDir, "paintskills"), { recursive: true });
    const gal = await buildGallery(gallerySkillsDir, join(tmp, "site"));
    assert.ok(gal.count >= 2, `gallery should list every example, got ${gal.count}`);
    const indexHtml = await readFile(gal.indexPath, "utf-8");
    assert.ok(indexHtml.includes("ui-taste") && indexHtml.includes("paintskills"));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
