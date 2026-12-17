// T4.1 仓库拆分（方案 A）：PaintSkills 只留两个 v1.1 自家样例，v1.0 基线进测试夹具，
// 第三方样例在 PaintSkills-Atlas。本文件钉住拆分后的目录契约与四个体积预算。
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { validateSkillIr } from "../src/validator.mjs";
import { buildGallery } from "../src/gallery.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const EXAMPLES = join(REPO_ROOT, "examples");
const V10 = join(REPO_ROOT, "test/fixtures/v1.0");
const T31_SKILLS = join(REPO_ROOT, "test/fixtures/t3.1/skills");
const MB = 1024 * 1024;

// ---- 1. examples/：恰好两个 v1.1 自家样例，且是 t3.1 夹具的逐字节副本 ----
test("examples/ 恰好是 paintskills 与 high-end-visual-design，文件与 t3.1 夹具逐字节相同（card.svg 除外）", async () => {
  const dirs = readdirSync(EXAMPLES).sort();
  assert.deepEqual(dirs, ["high-end-visual-design", "paintskills"], "examples/ must ship exactly the two v1.1 in-house samples");
  assert.ok(!existsSync(join(EXAMPLES, "index.json")), "the examples root must not keep an index.json (nothing ever read it)");

  // paintskills：只有 skill-ir.json（+ 生成的 card.svg 预览图）
  const psFiles = readdirSync(join(EXAMPLES, "paintskills")).sort();
  assert.deepEqual(psFiles, ["card.svg", "skill-ir.json"], "examples/paintskills must be skill-ir.json + the generated card.svg only");
  assert.ok(
    readFileSync(join(EXAMPLES, "paintskills/skill-ir.json")).equals(readFileSync(join(T31_SKILLS, "paintskills/skill-ir.json"))),
    "examples/paintskills/skill-ir.json must be a byte-identical copy of the t3.1 fixture",
  );

  // high-end-visual-design：skill-ir.json + live-case.json + assets/，无 evidence/
  const hvdFiles = readdirSync(join(EXAMPLES, "high-end-visual-design")).sort();
  assert.deepEqual(hvdFiles, ["assets", "live-case.json", "skill-ir.json"], "examples/high-end-visual-design must not carry evidence/");
  const fixtureDir = join(T31_SKILLS, "high-end-visual-design");
  for (const name of hvdFiles) {
    const src = join(EXAMPLES, "high-end-visual-design", name);
    const mirror = join(fixtureDir, name);
    assert.ok(existsSync(mirror), `${name} must exist in the t3.1 fixture too`);
    if (statSync(src).isDirectory()) {
      for (const f of readdirSync(src)) {
        assert.ok(
          readFileSync(join(src, f)).equals(readFileSync(join(mirror, f))),
          `assets/${f} must be byte-identical to the t3.1 fixture`,
        );
      }
    } else {
      assert.ok(readFileSync(src).equals(readFileSync(mirror)), `${name} must be byte-identical to the t3.1 fixture`);
    }
  }

  // 两个 IR 不带 manifest 0 error；画廊 count 是 2
  for (const id of dirs) {
    const ir = JSON.parse(readFileSync(join(EXAMPLES, id, "skill-ir.json"), "utf-8"));
    const res = validateSkillIr(ir);
    assert.equal(res.errors.length, 0, `${id}: ${JSON.stringify(res.errors)}`);
  }
  const tmp = await mkdtemp(join(tmpdir(), "ps-t41-split-"));
  try {
    const gal = await buildGallery(EXAMPLES, join(tmp, "site"));
    assert.equal(gal.count, 2, "the shipped gallery must list exactly 2 skills");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

// ---- 2. test/fixtures/v1.0/：五个冻结的 v1.0 基线（design-taste-frontend 只裁体积） ----
test("test/fixtures/v1.0/ 恰好 5 个目录，schema_version 全为 1.0，0 error；裁剪版 live-case ≤ 80KB 且 process_parts ≥ 2", () => {
  const dirs = readdirSync(V10).filter((d) => !d.includes(".")).sort();
  assert.deepEqual(dirs, ["brand-discovery", "design-taste-frontend", "paintskills", "ui-taste", "web-design-guidelines"], "the five v1.0 baseline ids are pinned");
  for (const dir of dirs) {
    const ir = JSON.parse(readFileSync(join(V10, dir, "skill-ir.json"), "utf-8"));
    assert.equal(ir.schema_version, "1.0", `${dir} must stay a v1.0 baseline`);
    const res = validateSkillIr(ir);
    assert.equal(res.errors.length, 0, `${dir}: ${JSON.stringify(res.errors)}`);
  }
  const lcPath = join(V10, "design-taste-frontend/live-case.json");
  const lcBytes = statSync(lcPath).size;
  const lc = JSON.parse(readFileSync(lcPath, "utf-8"));
  assert.ok(lcBytes <= 80 * 1024, `trimmed design-taste-frontend/live-case.json must be ≤ 80 KB, got ${lcBytes} bytes`);
  // v1.0 形状的过程附页在 real.parts[]（构建后即页面的 process_parts），个数与顺序不变。
  const processParts = Array.isArray(lc.real?.parts) ? lc.real.parts : lc.process_parts;
  assert.ok(Array.isArray(processParts) && processParts.length >= 2, `process_parts must keep at least 2 entries, got ${processParts && processParts.length}`);
});

// ---- 3. 体积预算：工具本体 < 1MB，examples/ ≤ 0.3MB，test/ ≤ 2.0MB，整仓 ≤ 3.0MB ----
test("体积预算：工具本体 < 1MB / examples/ ≤ 0.3MB / test/ ≤ 2.0MB / 整仓 ≤ 3.0MB", () => {
  const SKIP = new Set([".git", "node_modules", "dist", "site", ".paintskills", ".worktrees"]);
  let toolBytes = 0;
  let examplesBytes = 0;
  let testBytes = 0;
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (SKIP.has(name)) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else {
        const size = statSync(full).size;
        if (full.startsWith(join(REPO_ROOT, "examples") + sep)) examplesBytes += size;
        else if (full.startsWith(join(REPO_ROOT, "test") + sep)) testBytes += size;
        else toolBytes += size;
      }
    }
  };
  walk(REPO_ROOT);
  const totalBytes = toolBytes + examplesBytes + testBytes;
  const report = `tool=${(toolBytes / MB).toFixed(3)} MB, examples=${(examplesBytes / MB).toFixed(3)} MB, test=${(testBytes / MB).toFixed(3)} MB, total=${(totalBytes / MB).toFixed(3)} MB (bytes: tool=${toolBytes}, examples=${examplesBytes}, test=${testBytes}, total=${totalBytes})`;
  assert.ok(toolBytes < 1 * MB, `tool body must stay under 1 MB — ${report}`);
  assert.ok(examplesBytes <= 0.3 * MB, `examples/ must stay at or under 0.3 MB — ${report}`);
  assert.ok(testBytes <= 2.0 * MB, `test/ must stay at or under 2.0 MB — ${report}`);
  assert.ok(totalBytes <= 3.0 * MB, `the whole repo must stay at or under 3.0 MB — ${report}`);
});

// ---- 4. 不许重新耦合：测试文本里的 examples/ 路径只允许那两个 v1.1 自家样例 ----
test("test/*.test.mjs 里出现的 examples/ 路径只允许 examples/paintskills 或 examples/high-end-visual-design", () => {
  const offenders = [];
  for (const name of readdirSync(join(REPO_ROOT, "test"))) {
    if (!name.endsWith(".test.mjs")) continue;
    const text = readFileSync(join(REPO_ROOT, "test", name), "utf-8");
    for (const m of text.matchAll(/examples\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*/g)) {
      const path = m[0];
      const allowed = path === "examples/paintskills" || path.startsWith("examples/paintskills/") || path === "examples/high-end-visual-design" || path.startsWith("examples/high-end-visual-design/");
      if (!allowed) offenders.push(`${name}: ${path}`);
    }
  }
  assert.deepEqual(offenders, [], "tests must read moved samples from test/fixtures/, not re-couple to the old examples/ paths");
});
