// T5.3-a5：build-batch 的 related[].href 回填——只靠 slug（别名）命中时，不覆盖条目里已经写明的链接。
// 起因：design 站上 brand-guidelines 页的「anthropics/skills 上游仓库」被改指到 pptx 说明书——
// pptx 的 meta.slug 恰好是 "anthropics/skills"，与那条 related 的 id（上游仓库）撞车。
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const REPO_ROOT = resolve(import.meta.dirname, "..");

function payloadOf(html) {
  const m = html.match(/window\.__PAINTSKILLS_DATA__ = (.*?);<\/script>/s);
  assert.ok(m, "built page must embed the data payload");
  return JSON.parse(m[1]);
}

test("build-batch：related 回填认身份键（meta.id / design_id）；只靠 slug 命中时不覆盖条目已有的 href", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t53-related-"));
  try {
    const irRoot = join(tmp, "ir");
    const base = JSON.parse(await readFile(join(REPO_ROOT, "test/fixtures/t2.4b/batch-beta/skill-ir.json"), "utf-8"));
    const mk = async (dir, meta, related) => {
      await mkdir(join(irRoot, dir), { recursive: true });
      await writeFile(join(irRoot, dir, "skill-ir.json"), JSON.stringify({ ...base, meta: { ...base.meta, ...meta }, related }, null, 2) + "\n", "utf-8");
    };
    // 「同仓库里的另一个技能」：slug 是仓库路径，像 design 站上的 pptx（slug = anthropics/skills）。
    await mk("repo-skill", { id: "repo-skill", design_id: "repo-skill", slug: "owner/repo", name: "同仓库里的另一个技能" }, []);
    await mk("page", { id: "page", design_id: "page", slug: "demo@page", name: "带上游仓库链接的页" }, [
      { id: "owner/repo", name: "owner/repo 上游仓库", note: "本技能收录于这个仓库。", href: "https://github.com/owner/repo" },
      { id: "repo-skill", name: "同仓库的另一个技能", note: "身份键命中，改指站内页。", href: "https://github.com/owner/repo/tree/main/repo-skill" },
      { id: "owner/repo", name: "只写了别名", note: "没有链接，只靠 slug 命中也回填。" },
    ]);
    const outDir = join(tmp, "out");
    const res = spawnSync(process.execPath, [join(REPO_ROOT, "bin/paintskills.mjs"), "build-batch", irRoot, "--out", outDir], { encoding: "utf-8" });
    assert.equal(res.status, 0, `build-batch should succeed:\n${res.stdout}\n${res.stderr}`);

    const payload = payloadOf(await readFile(join(outDir, "page", "index.html"), "utf-8"));
    assert.deepEqual(payload.ir.related, [
      // 只靠 slug 命中 + 条目自己写了链接：保留（修复前被改成 ../repo-skill/index.html）
      { id: "owner/repo", name: "owner/repo 上游仓库", note: "本技能收录于这个仓库。", href: "https://github.com/owner/repo" },
      // 身份键命中：照旧覆盖成站内页
      { id: "repo-skill", name: "同仓库的另一个技能", note: "身份键命中，改指站内页。", href: "../repo-skill/index.html" },
      // 只靠 slug 命中 + 没写链接：照旧回填
      { id: "owner/repo", name: "只写了别名", note: "没有链接，只靠 slug 命中也回填。", href: "../repo-skill/index.html" },
    ]);
    // 源文件不改写
    const src = JSON.parse(await readFile(join(irRoot, "page", "skill-ir.json"), "utf-8"));
    assert.equal(src.related[0].href, "https://github.com/owner/repo");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("build-batch：slug 与另一个技能的身份键撞车时，身份键优先", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t53-related-ident-"));
  try {
    const irRoot = join(tmp, "ir");
    const base = JSON.parse(await readFile(join(REPO_ROOT, "test/fixtures/t2.4b/batch-beta/skill-ir.json"), "utf-8"));
    const mk = async (dir, meta, related) => {
      await mkdir(join(irRoot, dir), { recursive: true });
      await writeFile(join(irRoot, dir, "skill-ir.json"), JSON.stringify({ ...base, meta: { ...base.meta, ...meta }, related }, null, 2) + "\n", "utf-8");
    };
    // a 的身份键是 "x"；b 的 slug 也是 "x"。related 写 "x" 应指到 a（按身份），不是 b（按别名）。
    await mk("a", { id: "x", design_id: "a", slug: "demo@a", name: "身份键叫 x 的技能" }, []);
    await mk("b", { id: "b", design_id: "b", slug: "x", name: "别名也叫 x 的技能" }, []);
    await mk("page", { id: "page", design_id: "page", slug: "demo@page", name: "入口页" }, ["x"]);
    const outDir = join(tmp, "out");
    const res = spawnSync(process.execPath, [join(REPO_ROOT, "bin/paintskills.mjs"), "build-batch", irRoot, "--out", outDir], { encoding: "utf-8" });
    assert.equal(res.status, 0, `build-batch should succeed:\n${res.stdout}\n${res.stderr}`);
    const payload = payloadOf(await readFile(join(outDir, "page", "index.html"), "utf-8"));
    assert.deepEqual(payload.ir.related, [{ id: "x", href: "../a/index.html" }]);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
