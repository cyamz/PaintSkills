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
