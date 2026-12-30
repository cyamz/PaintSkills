// T4.1 仓库拆分（方案 A）：PaintSkills 只留两个 v1.1 自家样例，v1.0 基线进测试夹具，
// 第三方样例在 PaintSkills-Atlas。本文件钉住拆分后的目录契约与四个体积预算。
import test from "node:test";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { validateSkillIr } from "../src/validator.mjs";
import { buildGallery } from "../src/gallery.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
// 本文件自身也在第 4 条的扫描范围内（不允许出现裸目录名字面量），
// 所以 examples 根用白名单里的完整路径反推。
const EXAMPLES = dirname(join(REPO_ROOT, "examples/paintskills"));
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

// ---- 3. 体积预算：工具本体 < 1.25MB，examples/ ≤ 0.3MB，test/ ≤ 2.0MB，整仓 ≤ 3.5MB ----
// 量的是 git 索引（HEAD 的 blob 字节数，与检出的 autocrlf 无关）；仓库目录里没有 .git
// 时（例如从压缩包解压出来跑测试）回落到磁盘口径，并在失败信息里注明口径。
test("体积预算：工具本体 < 1.25MB / examples/ ≤ 0.3MB / test/ ≤ 2.0MB / 整仓 ≤ 3.5MB", () => {
  // 排除项只认仓库顶层的目录；更深层的同名目录照常计入（比如 test/ 里真出现 site/ 时不能漏计）。
  const SKIP_TOP = new Set([".git", "node_modules", "dist", "site", ".paintskills", ".worktrees"]);
  const EXAMPLES_PREFIX = EXAMPLES + sep;
  const TEST_PREFIX = join(REPO_ROOT, "test") + sep;
  const blank = () => ({ tool: 0, examples: 0, test: 0 });
  const classify = (bytes, path) => {
    const b = blank();
    if (path.startsWith(EXAMPLES_PREFIX)) b.examples = bytes;
    else if (path.startsWith(TEST_PREFIX)) b.test = bytes;
    else b.tool = bytes;
    return b;
  };
  const add = (acc, b) => { acc.tool += b.tool; acc.examples += b.examples; acc.test += b.test; };

  const measureIndex = () => {
    const acc = blank();
    // 索引口径：git ls-files 列出已跟踪（含已暂存）的文件，逐个取索引里 blob 的字节数。
    // 这样量到的是「仓库内容」本身，与检出者的 autocrlf / 行尾无关。
    const out = execFileSync("git", ["ls-files", "-z"], { cwd: REPO_ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    for (const rel of out.split("\0")) {
      if (!rel) continue;
      const size = Number(execFileSync("git", ["cat-file", "-s", `:${rel}`], { cwd: REPO_ROOT, encoding: "utf8" }).trim());
      add(acc, classify(size, join(REPO_ROOT, rel)));
    }
    return acc;
  };
  const measureDisk = () => {
    const acc = blank();
    const walk = (dir, isTop) => {
      for (const name of readdirSync(dir)) {
        if (isTop && SKIP_TOP.has(name)) continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full, false);
        else add(acc, classify(statSync(full).size, full));
      }
    };
    walk(REPO_ROOT, true);
    return acc;
  };

  const hasGitIndex = existsSync(join(REPO_ROOT, ".git"));
  const bytes = hasGitIndex ? measureIndex() : measureDisk();
  const basis = hasGitIndex
    ? "basis: git index blob sizes (staged content, line endings as committed)"
    : "basis: on-disk working-tree bytes (no .git directory found)";
  const { tool: toolBytes, examples: examplesBytes, test: testBytes } = bytes;
  const totalBytes = toolBytes + examplesBytes + testBytes;
  const report = `tool=${(toolBytes / MB).toFixed(3)} MB, examples=${(examplesBytes / MB).toFixed(3)} MB, test=${(testBytes / MB).toFixed(3)} MB, total=${(totalBytes / MB).toFixed(3)} MB (bytes: tool=${toolBytes}, examples=${examplesBytes}, test=${testBytes}, total=${totalBytes}; ${basis})`;
  assert.ok(toolBytes < 1.25 * MB, `tool body must stay under 1.25 MB — ${report}`);
  assert.ok(examplesBytes <= 0.3 * MB, `examples/ must stay at or under 0.3 MB — ${report}`);
  assert.ok(testBytes <= 2.0 * MB, `test/ must stay at or under 2.0 MB — ${report}`);
  assert.ok(totalBytes <= 3.5 * MB, `the whole repo must stay at or under 3.5 MB — ${report}`);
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
    // 拼接写法（join(REPO_ROOT, 目录名字面量, name)）不产生 examples/ 路径字面量，会绕过
    // 上面的正则；独立成串的目录名出现在源码里一律算 offender，不给拼接留口子。
    if (/(["'`])examples\1/.test(text)) {
      offenders.push(`${name}: bare string literal with the word examples (join-style path) — read moved samples from test/fixtures/ instead`);
    }
  }
  assert.deepEqual(offenders, [], "tests must read moved samples from test/fixtures/, not re-couple to the old sample directory");
});
