import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { scanSkillDir } from "../src/scanner.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const SAMPLES = join(REPO_ROOT, "test", "fixtures", "scan-samples");
const BIN = join(REPO_ROOT, "bin", "paintskills.mjs");
const run = promisify(execFile);

async function pathExists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

const ARCHETYPE_KEYS = ["taste_filter", "template_pack", "skill_suite", "media_gen", "audit_critique", "tool_bridge", "facilitator", "workflow_sop", "reference_kb"];
const VERDICT_KEYS = [
  "preset_candidates", "redline_hits", "has_scripts", "script_count",
  "has_browser_check", "has_network", "has_mcp",
  "recommended_token_tier", "recommended_setup_tier",
];

test("outline: fenced code blocks and HTML comments hide # lines, depth>4 ignored, line_end is line before next same-or-higher heading", async () => {
  const res = await scanSkillDir(join(SAMPLES, "outline-probe"));
  const entry = res.outline.files.find((f) => f.file === "SKILL.md");
  assert.ok(entry, "SKILL.md must be outlined");
  assert.equal(entry.line_count, 24);
  assert.deepEqual(
    entry.headings.map((h) => [h.level, h.text, h.line_start, h.line_end]),
    [
      [1, "Outline Probe", 1, 23],
      [2, "Real Section", 3, 18],
      [3, "Nested Sub", 17, 18],
      [2, "Second Section", 19, 23],
      [1, "Inline Note <!-- c -->", 24, 24],
    ]
  );
});

test("outline: heading-less markdown is still listed; non-markdown files land in unsupported[]", async () => {
  const res = await scanSkillDir(join(SAMPLES, "outline-probe"));
  const notes = res.outline.files.find((f) => f.file === "references/notes.md");
  assert.ok(notes, "heading-less md must still be in files[]");
  assert.deepEqual(notes.headings, []);
  assert.ok(notes.line_count > 0);

  const reasons = Object.fromEntries(res.outline.unsupported.map((u) => [u.file, u.reason]));
  assert.equal(reasons["scripts/check.py"], "non-markdown file");
  assert.equal(reasons["assets/logo.png"], "binary or non-text file");
  // unsupported 文件仍保留在 manifest files[] 里，不静默丢文件
  assert.ok(res.manifest.files.some((f) => f.path === "scripts/check.py" && f.role === "script"));
  assert.ok(res.manifest.files.some((f) => f.path === "assets/logo.png" && f.role === "asset"));
});

test("outline: text file over 2 MB is recorded as unsupported", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t12-big-"));
  try {
    await writeFile(join(tmp, "big.md"), "x".repeat(2 * 1024 * 1024 + 1), "utf-8");
    await mkdir(join(tmp, "data"), { recursive: true });
    await writeFile(join(tmp, "data", "big.json"), "[".repeat(2 * 1024 * 1024 + 1), "utf-8");
    const res = await scanSkillDir(tmp);
    assert.equal(res.outline.files.length, 0);
    const reasons = Object.fromEntries(res.outline.unsupported.map((u) => [u.file, u.reason]));
    assert.equal(reasons["big.md"], "text file over 2 MB");
    assert.equal(reasons["data/big.json"], "text file over 2 MB", "interface example: data/big.json");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("fix round 1: .mdx is treated as markdown across manifest/outline/coverage", async () => {
  const res = await scanSkillDir(join(SAMPLES, "mdx-skill"));
  const mdxOutline = res.outline.files.find((f) => f.file === "references/guide.mdx");
  assert.ok(mdxOutline, ".mdx must be outlined");
  assert.deepEqual(
    mdxOutline.headings.map((h) => [h.level, h.text, h.line_start]),
    [[1, "MDX Guide", 1], [2, "How It Works", 4]]
  );
  assert.equal(mdxOutline.line_count, 6);
  assert.equal(res.outline.unsupported.some((u) => u.file === "references/guide.mdx"), false, ".mdx never lands in unsupported");
  const cov = res.coverage.files.find((f) => f.file === "references/guide.mdx");
  assert.ok(cov, "references/ .mdx must be a must-cover file");
  assert.equal(cov.role, "reference");
  assert.equal(cov.covered, false);
  assert.ok(res.coverage.headings.some((h) => h.file === "references/guide.mdx" && h.text === "How It Works" && h.level === 2));
  const mf = res.manifest.files.find((f) => f.path === "references/guide.mdx");
  assert.ok(mf && mf.line_count === 6 && mf.tokens > 0, "manifest lists .mdx with lines and tokens");
  assert.ok(res.manifest.token_budget.full > res.manifest.token_budget.entry, ".mdx contributes to the full token budget");
});

test("fix round 1: REDLINE_RE counts Chinese redline words, English 'nevertheless' stays uncounted", async () => {
  const cjk = await scanSkillDir(join(SAMPLES, "redline-cjk"));
  assert.equal(cjk.manifest.verdict_signals.redline_hits, 5);
  // 两个消费点共用同一常量：中文命中也要喂给 topology scores.filter（≥5 -> +3，无脚本少引用再 +2）
  assert.ok(cjk.manifest.topology_scores.filter >= 4, "Chinese hits must reach the scores.filter consumer too");

  const tmp = await mkdtemp(join(tmpdir(), "ps-t12-redline-"));
  try {
    await writeFile(join(tmp, "SKILL.md"), "# No Redline\nnevertheless we proceed with the plain plan.\n", "utf-8");
    const res = await scanSkillDir(tmp);
    assert.equal(res.manifest.verdict_signals.redline_hits, 0, "English 'nevertheless' must not count");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("fix round 1: UTF-8 BOM is stripped so first-line headings parse and line_count stays stable", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t12-bom-"));
  try {
    await writeFile(join(tmp, "SKILL.md"), "\uFEFF# BOM Title\n## Bom Section\nbody line", "utf-8");
    const res = await scanSkillDir(tmp);
    const entry = res.outline.files.find((f) => f.file === "SKILL.md");
    assert.ok(entry, "BOM file is still outlined");
    assert.equal(entry.line_count, 3, "stripping the BOM must not change line_count");
    assert.deepEqual(
      entry.headings.map((h) => [h.level, h.text, h.line_start]),
      [[1, "BOM Title", 1], [2, "Bom Section", 2]]
    );
    assert.ok(!res.snippets["SKILL.md"].code.includes("\uFEFF"), "snippets excerpt carries no BOM");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("coverage: only entry/reference markdown files plus their level-2 headings, all covered=false", async () => {
  const res = await scanSkillDir(join(SAMPLES, "outline-probe"));
  const covFiles = [...res.coverage.files].sort((a, b) => a.file.localeCompare(b.file));
  assert.deepEqual(
    covFiles.map((f) => [f.file, f.role, f.covered, f.covered_by]),
    [
      ["references/notes.md", "reference", false, []],
      ["SKILL.md", "entry", false, []],
    ]
  );
  assert.deepEqual(res.coverage.headings, [
    { file: "SKILL.md", level: 2, text: "Real Section", line_start: 3, line_end: 18, covered: false, covered_by: [] },
    { file: "SKILL.md", level: 2, text: "Second Section", line_start: 19, line_end: 23, covered: false, covered_by: [] },
  ]);
  assert.deepEqual(res.coverage.summary, { files_total: 2, headings_total: 2 });
});

test("archetype: templates/ dir + 4 parallel theme sections -> template_pack", async () => {
  const res = await scanSkillDir(join(SAMPLES, "template-pack"));
  assert.equal(res.manifest.recommended_archetype, "template_pack");
  assert.ok(res.manifest.archetype_scores.template_pack >= 8);
  assert.deepEqual(Object.keys(res.manifest.archetype_scores), ARCHETYPE_KEYS);
  for (const v of Object.values(res.manifest.archetype_scores)) {
    assert.ok(Number.isInteger(v) && v >= 0);
  }
  assert.deepEqual(res.manifest.verdict_signals.preset_candidates.dirs, ["templates/"]);
  assert.equal(res.manifest.verdict_signals.preset_candidates.count, 4);
});

test("archetype: zero scripts + dense NEVER/DO NOT -> taste_filter", async () => {
  const res = await scanSkillDir(join(SAMPLES, "taste-filter"));
  assert.equal(res.manifest.recommended_archetype, "taste_filter");
  assert.ok(res.manifest.verdict_signals.redline_hits >= 5);
  assert.equal(res.manifest.verdict_signals.script_count, 0);
  assert.equal(res.manifest.verdict_signals.has_scripts, false);
  assert.equal(res.manifest.permissions.includes("exec_script"), false);
});

test("archetype: interview-style copy -> facilitator", async () => {
  const res = await scanSkillDir(join(SAMPLES, "facilitator"));
  assert.equal(res.manifest.recommended_archetype, "facilitator");
  assert.ok(res.manifest.archetype_scores.facilitator >= 3);
});

test("archetype: phased gates & rollback runbook -> workflow_sop", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-arch-sop-"));
  try {
    await writeFile(join(tmp, "SKILL.md"), [
      "# Release Runbook",
      "## Phase 1 — Preflight Gate",
      "Follow this runbook step 1 then step 2 then step 3.",
      "## Phase 2 — Rollback Checkpoint",
      "Verify before proceeding; trigger rollback at checkpoint if any gate fails.",
    ].join("\n"), "utf-8");
    const res = await scanSkillDir(tmp);
    assert.equal(res.manifest.recommended_archetype, "workflow_sop");
    assert.ok(res.manifest.archetype_scores.workflow_sop >= 4);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("archetype: multi-reference API cookbook -> reference_kb", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-arch-kb-"));
  try {
    await mkdir(join(tmp, "references"), { recursive: true });
    await writeFile(join(tmp, "SKILL.md"), "# Shader API Reference\nQuick reference, cheat sheet, syntax reference, parameters, and common pitfalls.\n", "utf-8");
    await writeFile(join(tmp, "references", "api.md"), "# API Reference\nParameters and cookbook examples.\n", "utf-8");
    await writeFile(join(tmp, "references", "gotchas.md"), "# Gotchas\nTroubleshooting common pitfalls.\n", "utf-8");
    await writeFile(join(tmp, "references", "migration.md"), "# Migration Guide\nSyntax reference for parameters.\n", "utf-8");
    const res = await scanSkillDir(tmp);
    assert.equal(res.manifest.recommended_archetype, "reference_kb");
    assert.ok(res.manifest.archetype_scores.reference_kb >= 6);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("verdict_signals: token tiers at exact 2499/2500/8000/8001 boundaries", async () => {
  const cases = [
    [9996, "light"],
    [10000, "medium"],
    [32000, "medium"],
    [32004, "heavy"],
  ];
  for (const [chars, tier] of cases) {
    const tmp = await mkdtemp(join(tmpdir(), "ps-t12-tok-"));
    try {
      await writeFile(join(tmp, "SKILL.md"), `# T\n${"x".repeat(chars - 4)}`, "utf-8");
      const res = await scanSkillDir(tmp);
      assert.equal(res.manifest.token_budget.full, chars / 4);
      assert.equal(res.manifest.verdict_signals.recommended_token_tier, tier);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
});

test("verdict_signals: four setup tiers and has_* always consistent with permissions", async () => {
  const manifests = [];
  for (const sample of ["setup-zero", "setup-script", "setup-browser", "setup-external", "setup-imgtool"]) {
    manifests.push((await scanSkillDir(join(SAMPLES, sample))).manifest);
  }
  const tierOf = Object.fromEntries(manifests.map((m) => [m.skill_id, m.verdict_signals.recommended_setup_tier]));
  assert.equal(tierOf["setup-zero"], "zero_dep");
  assert.equal(tierOf["setup-script"], "local_script");
  assert.equal(tierOf["setup-browser"], "script_or_browser");
  assert.equal(tierOf["setup-external"], "external_service");
  assert.equal(tierOf["setup-imgtool"], "external_service", "img_tool env candidate -> external_service");

  for (const m of manifests) {
    const v = m.verdict_signals;
    assert.equal(v.has_scripts, v.script_count > 0, m.skill_id);
    assert.equal(v.has_browser_check, m.permissions.includes("exec_browser"), m.skill_id);
    assert.equal(v.has_network, m.permissions.includes("network"), m.skill_id);
    assert.equal(v.has_mcp, m.permissions.includes("optional_mcp"), m.skill_id);
    assert.deepEqual(Object.keys(v), VERDICT_KEYS);
  }
});

test("CLI: --full-text writes numbered fulltext, default run omits the directory", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t12-cli-"));
  try {
    const plain = join(tmp, "plain");
    await run(process.execPath, [BIN, "scan", join(SAMPLES, "outline-probe"), "-o", plain]);
    assert.equal(await pathExists(join(plain, "fulltext")), false);

    const full = join(tmp, "full");
    await run(process.execPath, [BIN, "scan", join(SAMPLES, "outline-probe"), "-o", full, "--full-text"]);
    const entry = await readFile(join(full, "fulltext", "SKILL.md.txt"), "utf-8");
    assert.ok(/^\s*1 \| # Outline Probe$/m.test(entry), "first line numbered");
    assert.ok(entry.includes("24 | # Inline Note <!-- c -->"), "last line numbered");
    const notes = await readFile(join(full, "fulltext", "references__notes.md.txt"), "utf-8");
    assert.ok(notes.startsWith("1 | "));

    for (const name of ["scan-manifest.json", "snippets.json", "outline.json", "coverage.json"]) {
      const parsed = JSON.parse(await readFile(join(full, name), "utf-8"));
      assert.ok(parsed && typeof parsed === "object", `${name} must be valid JSON`);
    }
    assert.equal(JSON.parse(await readFile(join(full, "scan-manifest.json"), "utf-8")).schema_version, "1.1");
    assert.equal(JSON.parse(await readFile(join(full, "outline.json"), "utf-8")).schema_version, "1.1");
    assert.equal(JSON.parse(await readFile(join(full, "coverage.json"), "utf-8")).schema_version, "1.1");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("scanner stays out of .worktrees/.scan/.superpowers directories", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t12-ign-"));
  try {
    await writeFile(join(tmp, "SKILL.md"), "# Root\nBody.\n", "utf-8");
    await mkdir(join(tmp, ".worktrees", "t99"), { recursive: true });
    await writeFile(join(tmp, ".worktrees", "t99", "SKILL.md"), "# W\n", "utf-8");
    await mkdir(join(tmp, ".scan"), { recursive: true });
    await writeFile(join(tmp, ".scan", "a.md"), "# S\n", "utf-8");
    await mkdir(join(tmp, ".superpowers"), { recursive: true });
    await writeFile(join(tmp, ".superpowers", "b.md"), "# P\n", "utf-8");
    const res = await scanSkillDir(tmp);
    assert.deepEqual(res.manifest.files.map((f) => f.path), ["SKILL.md"]);
    assert.deepEqual(res.outline.files.map((f) => f.file), ["SKILL.md"]);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("scanSkillDir returns outline/coverage (paths set with outDir) and manifest keeps schema 1.1 shape", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t12-shape-"));
  try {
    const res = await scanSkillDir(join(SAMPLES, "template-pack"), { outDir: tmp });
    assert.equal(res.manifest.schema_version, "1.1");
    assert.ok(res.manifestPath && res.snippetsPath && res.outlinePath && res.coveragePath);
    assert.deepEqual(Object.keys(res.manifest.verdict_signals), VERDICT_KEYS);
    assert.deepEqual(Object.keys(res.manifest.archetype_scores), ARCHETYPE_KEYS);

    const manifest = JSON.parse(await readFile(res.manifestPath, "utf-8"));
    assert.equal(manifest.schema_version, "1.1");
    assert.ok("archetype_scores" in manifest && "recommended_archetype" in manifest && "verdict_signals" in manifest);
    // 既有键一个不改
    for (const key of ["scanned_at", "target_dir", "skill_id", "frontmatter", "token_budget", "files", "permissions", "risks", "env_candidates", "topology_scores", "recommended_topology"]) {
      assert.ok(key in manifest, `existing key ${key} must survive`);
    }
    const outline = JSON.parse(await readFile(res.outlinePath, "utf-8"));
    assert.deepEqual(Object.keys(outline), ["schema_version", "files", "unsupported"]);
    const coverage = JSON.parse(await readFile(res.coveragePath, "utf-8"));
    assert.deepEqual(Object.keys(coverage), ["schema_version", "files", "headings", "summary"]);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("outline/coverage work against the repo's own skill/ directory", async () => {
  const res = await scanSkillDir(join(REPO_ROOT, "skill"));
  const entry = res.outline.files.find((f) => f.file === "SKILL.md");
  assert.ok(entry && entry.headings.length > 0);
  assert.ok(
    res.outline.files.every((f) => f.line_count > 0 && Array.isArray(f.headings)),
    "every md file carries line_count and a headings array"
  );
  assert.ok(res.coverage.files.some((f) => f.file === "SKILL.md" && f.role === "entry"));
  assert.ok(res.coverage.headings.every((h) => h.level === 2));
  assert.equal(res.coverage.summary.files_total, res.coverage.files.length);
  assert.equal(res.coverage.summary.headings_total, res.coverage.headings.length);
});
