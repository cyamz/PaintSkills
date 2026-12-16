import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir, cp, rm, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { buildSkillHtml } from "../src/builder.mjs";
import { summarizeSkill } from "../src/skill-summary.mjs";
import {
  stripOversizedFonts,
  hasProcessMarkers,
  hasDeliverableContainer,
  extractStageInner,
  wrapStandaloneHtml,
} from "../src/design-import.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const FIXTURE_ROOT = join(REPO_ROOT, "test/fixtures/t2.4b");

// 把 ext-skill 夹具组装进临时目录：html 占位符替换为真实的 >20 KB 字符串。
async function stageExtSkill() {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24b-"));
  const dir = join(tmp, "ext-skill");
  await mkdir(dir, { recursive: true });
  await cp(join(FIXTURE_ROOT, "ext-skill", "skill-ir.json"), join(dir, "skill-ir.json"));
  await cp(join(FIXTURE_ROOT, "ext-skill", "media-one"), join(dir, "media-one"), { recursive: true });
  await cp(join(FIXTURE_ROOT, "ext-skill", "media-two"), join(dir, "media-two"), { recursive: true });
  const lc = JSON.parse(await readFile(join(FIXTURE_ROOT, "ext-skill", "live-case.template.json"), "utf-8"));
  lc.cases[0].artifact.html = `<!doctype html><html><body><h1>成品</h1><p>${"成".repeat(12000)}</p></body></html>`;
  lc.cases[0].process_parts[0].html = `<p>${"程".repeat(12000)}</p>`;
  await writeFile(join(dir, "live-case.json"), JSON.stringify(lc, null, 2));
  return { tmp, dir };
}

function payloadOf(html) {
  const m = html.match(/window\.__PAINTSKILLS_DATA__ = (.*?);<\/script>/s);
  assert.ok(m, "built page must embed the data payload");
  // \u003c / \u2028 等 JSON 转义由 JSON.parse 原生还原，无需手动替换。
  return JSON.parse(m[1]);
}

test("inline 缺省产物与显式 inline 参数产物逐字节一致，buildMeta 保持旧形状", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24b-inline-"));
  try {
    const args = {
      irPath: join(REPO_ROOT, "examples/ui-taste/skill-ir.json"),
      snippetsPath: join(REPO_ROOT, "examples/ui-taste/snippets.json"),
      casePath: join(REPO_ROOT, "examples/ui-taste/live-case.json"),
    };
    const a = await buildSkillHtml({ ...args, outPath: join(tmp, "default.html") });
    const b = await buildSkillHtml({ ...args, outPath: join(tmp, "explicit.html"), assetsMode: "inline", homeLabel: null });
    const bytesA = await readFile(a.outPath);
    const bytesB = await readFile(b.outPath);
    assert.ok(bytesA.equals(bytesB), "explicit inline must be byte-for-byte identical to the default");
    assert.equal(a.assetsMode, "inline");
    assert.deepEqual(a.assets, []);
    assert.equal(a.templatesOutPath, null);
    const payload = payloadOf(bytesA.toString("utf-8"));
    assert.equal("homeLabel" in payload.buildMeta, false, "default payload must not carry a homeLabel key");
    assert.deepEqual(Object.keys(payload.buildMeta), ["compiler", "hasLiveCase", "theme", "homeHref"]);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("external：大块 artifact/process HTML 抽离为文件且 payload 改为 html_src", async () => {
  const { tmp, dir } = await stageExtSkill();
  try {
    const res = await buildSkillHtml({
      irPath: join(dir, "skill-ir.json"),
      casePath: join(dir, "live-case.json"),
      outPath: join(tmp, "site", "ext-demo-design", "index.html"),
      assetsMode: "external",
    });
    const payload = payloadOf(await readFile(res.outPath, "utf-8"));
    const [big, photo] = payload.liveCase.cases;

    assert.equal(big.artifact.html, undefined, "oversized inline html must be removed from the payload");
    assert.equal(big.artifact.html_src, "./assets/big-page-artifact.html");
    assert.equal(big.process_parts[0].html, undefined);
    assert.equal(big.process_parts[0].html_src, "./assets/big-page-part-process.html");

    const artFile = await readFile(join(tmp, "site", "ext-demo-design", "assets", "big-page-artifact.html"), "utf-8");
    assert.ok(artFile.includes("<h1>成品</h1>"));
    const procFile = await readFile(join(tmp, "site", "ext-demo-design", "assets", "big-page-part-process.html"), "utf-8");
    assert.ok(Buffer.byteLength(procFile, "utf-8") > 20 * 1024);

    assert.ok(res.assets.includes("assets/big-page-artifact.html"));
    assert.ok(res.assets.includes("assets/big-page-part-process.html"));
    assert.equal(res.assetsMode, "external");
    assert.ok(res.bytes < 400 * 1024, "external page payload stays small");
    assert.ok(photo, "second case survives external rewrite");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("external：媒体复制、路径重写、重名消歧、data: URI 原样保留", async () => {
  const { tmp, dir } = await stageExtSkill();
  try {
    const res = await buildSkillHtml({
      irPath: join(dir, "skill-ir.json"),
      casePath: join(dir, "live-case.json"),
      outPath: join(tmp, "site", "ext-demo-design", "index.html"),
      assetsMode: "external",
    });
    const assetsDir = join(tmp, "site", "ext-demo-design", "assets");
    const payload = payloadOf(await readFile(res.outPath, "utf-8"));
    const photo = payload.liveCase.cases[1].artifact;

    assert.deepEqual(photo.images[0], "./assets/photo.png");
    assert.deepEqual(photo.images[1], "./assets/photo-2.png", "same-named files from different source dirs must not overwrite each other");
    assert.ok(photo.images[2].startsWith("data:image/png;base64,"), "data: URIs are kept verbatim");
    assert.deepEqual(photo.video, "./assets/clip.mp4");
    const files = payload.liveCase.cases[0].artifact.files;
    assert.deepEqual(files[0].href, "./assets/doc.txt");
    assert.equal(files[0].label, "说明附件");
    assert.deepEqual(payload.liveCase.hero_preview.thumb, "./assets/photo.png", "hero thumb reuses the already-copied file");

    for (const name of ["photo.png", "photo-2.png", "clip.mp4", "doc.txt"]) {
      assert.ok(existsSync(join(assetsDir, name)), `assets/${name} must exist`);
    }
    const srcOne = await readFile(join(dir, "media-one", "photo.png"));
    const copiedOne = await readFile(join(assetsDir, "photo.png"));
    const copiedTwo = await readFile(join(assetsDir, "photo-2.png"));
    const srcTwo = await readFile(join(dir, "media-two", "photo.png"));
    assert.ok(copiedOne.equals(srcOne) && copiedTwo.equals(srcTwo), "copies keep the right content per source");

    const allWritten = await readdir(assetsDir);
    assert.equal(allWritten.length, res.assets.length, "returned assets list matches files on disk");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("external：必需文件缺失明确报错；缩略图缺失降级为警告；源 assets/ 其余文件一并带走", async () => {
  const { tmp, dir } = await stageExtSkill();
  try {
    // 必需文件（artifact.images 指向的图）缺失 → 明确报错。
    await rm(join(dir, "media-one", "photo.png"));
    await assert.rejects(
      () =>
        buildSkillHtml({
          irPath: join(dir, "skill-ir.json"),
          casePath: join(dir, "live-case.json"),
          outPath: join(tmp, "out1", "index.html"),
          assetsMode: "external",
        }),
      /Missing required asset file "media-one\/photo\.png"/
    );
    await rm(join(tmp, "out1"), { recursive: true, force: true });

    // 缩略图缺失 → 警告 + 构建照常。
    await cp(join(dir, "media-two", "photo.png"), join(dir, "media-one", "photo.png")); // 恢复必需文件
    await writeFile(join(dir, "live-case.json"), (await readFile(join(dir, "live-case.json"), "utf-8")).replace('"thumb": "media-one/photo.png"', '"thumb": "media-one/missing-thumb.png"'));
    const warnings = [];
    const origWarn = console.warn;
    console.warn = (s) => warnings.push(String(s));
    let res;
    try {
      res = await buildSkillHtml({
        irPath: join(dir, "skill-ir.json"),
        casePath: join(dir, "live-case.json"),
        outPath: join(tmp, "out2", "index.html"),
        assetsMode: "external",
      });
    } finally {
      console.warn = origWarn;
    }
    assert.ok(res.warnings.some((w) => w.includes("hero_preview.thumb") && w.includes("missing-thumb.png")), "missing thumbnail must warn, not fail");
    assert.equal(res.warnings.length, warnings.length, "console.warn mirrors returned warnings");

    // 源 assets/ 里的额外文件（模拟 design 导入器外置的字体）也被 build 带走。
    await mkdir(join(dir, "assets"), { recursive: true });
    await writeFile(join(dir, "assets", "hanken-grotesk-400.woff2"), "FAKE-WOFF2");
    const res2 = await buildSkillHtml({
      irPath: join(dir, "skill-ir.json"),
      casePath: join(dir, "live-case.json"),
      outPath: join(tmp, "out3", "index.html"),
      assetsMode: "external",
    });
    assert.ok(res2.assets.includes("assets/hanken-grotesk-400.woff2"), "source assets/ dir must be carried over");
    assert.ok(existsSync(join(tmp, "out3", "assets", "hanken-grotesk-400.woff2")));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("templates-page.mjs 不存在时构建照常（presets 超阈值只跳过钩子）", async () => {
  const { tmp, dir } = await stageExtSkill();
  try {
    assert.equal(existsSync(join(REPO_ROOT, "src", "templates-page.mjs")), false, "T2.3's module is not in this worktree");
    const res = await buildSkillHtml({
      irPath: join(dir, "skill-ir.json"),
      casePath: join(dir, "live-case.json"),
      outPath: join(tmp, "index.html"),
      assetsMode: "external",
    });
    assert.equal(res.templatesOutPath, null, "missing templates-page module must be skipped silently");
    const html = await readFile(res.outPath, "utf-8");
    assert.ok(html.includes("模板图鉴"), "the page itself still renders");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("summarizeSkill 对 v1.0 与 v1.1 数据都安全", async () => {
  const v10Ir = JSON.parse(await readFile(join(REPO_ROOT, "examples/paintskills/skill-ir.json"), "utf-8"));
  const s10 = summarizeSkill(v10Ir, null);
  assert.deepEqual(s10, {
    id: "paintskills",
    designId: "paintskills",
    name: v10Ir.meta.name,
    archetype: null,
    category: null,
    topology: "pipeline",
    hasLiveCase: false,
    caseCount: 0,
    presetCount: 0,
    verdictHighlight: null,
    verdict: { rigor: null, tokenCost: null, setup: null },
    tokenBudget: v10Ir.meta.token_budget,
    lead: null,
  });
  // v1.0 带 real：caseCount=1。
  const s10Real = summarizeSkill(v10Ir, { schema_version: "1.0", real: { medium: "html", html: "x" } });
  assert.equal(s10Real.caseCount, 1);
  assert.equal(s10Real.hasLiveCase, true);

  // v1.1：designId 优先 design_id，verdict tier 与计数齐全。
  const { tmp: tmp11, dir } = await stageExtSkill();
  try {
    const ir = JSON.parse(await readFile(join(dir, "skill-ir.json"), "utf-8"));
    const lc = JSON.parse(await readFile(join(dir, "live-case.json"), "utf-8"));
    const s = summarizeSkill(ir, lc);
    assert.equal(s.designId, "ext-demo-design");
    assert.equal(s.archetype, "media_gen");
    assert.equal(s.category, "image");
    assert.equal(s.caseCount, 2);
    assert.equal(s.presetCount, 13);
    assert.equal(s.verdictHighlight, ir.verdict.highlight);
    assert.deepEqual(s.verdict, { rigor: "script_checked", tokenCost: "light", setup: "local_script" });
  } finally {
    await rm(tmp11, { recursive: true, force: true });
  }
});

test("build-batch：产出目录结构、home-template 替换、返回文案、manifest 形状与 related 回填", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24b-batch-"));
  try {
    // 两个夹具样例 + 一个假 design-root（提供分组中文名）。
    const irRoot = join(tmp, "ir");
    await mkdir(irRoot, { recursive: true });
    await cp(join(FIXTURE_ROOT, "batch-alpha"), join(irRoot, "batch-alpha"), { recursive: true });
    await cp(join(FIXTURE_ROOT, "batch-beta"), join(irRoot, "batch-beta"), { recursive: true });
    const designRoot = join(tmp, "design-root");
    await mkdir(join(designRoot, "data"), { recursive: true });
    const atlasData = {
      meta: { snapshotDate: "2026-12-17" },
      groups: [
        { group: "taste", title: "品味与原则", skills: [] },
        { group: "web", title: "网页与布局", skills: [] },
      ],
    };
    await writeFile(join(designRoot, "data", "skills.js"), `window.ATLAS_DATA = ${JSON.stringify(atlasData)};\n`);

    const outDir = join(tmp, "design-root", "skills");
    const manifestOut = join(tmp, "design-root", "data", "paintskills-manifest.json");
    const res = spawnSync(process.execPath, [
      join(REPO_ROOT, "bin/paintskills.mjs"),
      "build-batch", irRoot,
      "--out", outDir,
      "--manifest-out", manifestOut,
      "--design-root", designRoot,
      "--assets-mode", "external",
      "--home-template", "../../index.html#{group}",
    ], { encoding: "utf-8" });
    assert.equal(res.status, 0, `build-batch should succeed:\n${res.stdout}\n${res.stderr}`);

    // 目录结构：<out>/<design_id>/index.html
    const alphaHtml = await readFile(join(outDir, "alpha-design", "index.html"), "utf-8");
    const betaHtml = await readFile(join(outDir, "beta-design", "index.html"), "utf-8");

    // --home-template 的 {group} 用 meta.category 替换；--design-root 提供分组中文名文案。
    const alphaPayload = payloadOf(alphaHtml);
    assert.equal(alphaPayload.buildMeta.homeHref, "../../index.html#taste");
    assert.equal(alphaPayload.buildMeta.homeLabel, "← 返回「品味与原则」");
    const betaPayload = payloadOf(betaHtml);
    assert.equal(betaPayload.buildMeta.homeHref, "../../index.html#web");
    assert.equal(betaPayload.buildMeta.homeLabel, "← 返回「网页与布局」");

    // related[].href 回填（构建 payload 上，不改源文件）。
    assert.deepEqual(alphaPayload.ir.related, [{ id: "beta-old", href: "../beta-design/index.html" }]);
    assert.deepEqual(betaPayload.ir.related, [{ id: "alpha-old", href: "../alpha-design/index.html" }]);
    const srcAlpha = JSON.parse(await readFile(join(irRoot, "batch-alpha", "skill-ir.json"), "utf-8"));
    assert.deepEqual(srcAlpha.related, ["beta-old"], "source IR files must not be rewritten");

    // manifest 形状（契约 01 §3）。
    const manifest = JSON.parse(await readFile(manifestOut, "utf-8"));
    assert.equal(manifest.schema_version, "1.0");
    assert.ok(!Number.isNaN(Date.parse(manifest.generated_at)));
    assert.deepEqual(Object.keys(manifest.skills).sort(), ["alpha-design", "beta-design"]);
    const entry = manifest.skills["alpha-design"];
    assert.deepEqual(entry, {
      href: "skills/alpha-design/index.html",
      templatesHref: null,
      archetype: null,
      hasLiveCase: true,
      caseCount: 1,
      presetCount: 0,
      verdictHighlight: null,
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    assert.equal(manifest.skills["beta-design"].hasLiveCase, false);
    assert.equal(manifest.skills["beta-design"].caseCount, 0);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("build-batch：任一样例校验有 error 则整批非零退出且不产出清单", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24b-batchfail-"));
  try {
    const irRoot = join(tmp, "ir");
    await mkdir(irRoot, { recursive: true });
    await cp(join(FIXTURE_ROOT, "batch-alpha"), join(irRoot, "batch-alpha"), { recursive: true });
    await cp(join(FIXTURE_ROOT, "batch-beta"), join(irRoot, "batch-beta"), { recursive: true });
    // 弄坏一个样例：删掉 miss 场景（G5 必须有 miss boundary scenario）。
    const bad = JSON.parse(await readFile(join(irRoot, "batch-beta", "skill-ir.json"), "utf-8"));
    bad.flow.scenarios = bad.flow.scenarios.filter((s) => s.outcome !== "miss");
    await writeFile(join(irRoot, "batch-beta", "skill-ir.json"), JSON.stringify(bad, null, 2));

    const manifestOut = join(tmp, "data", "paintskills-manifest.json");
    const res = spawnSync(process.execPath, [
      join(REPO_ROOT, "bin/paintskills.mjs"),
      "build-batch", irRoot,
      "--out", join(tmp, "skills"),
      "--manifest-out", manifestOut,
    ], { encoding: "utf-8" });
    assert.notEqual(res.status, 0, "batch must exit non-zero on validation errors");
    assert.ok(res.stderr.includes("Batch aborted"), "the failure must be listed");
    assert.ok(res.stderr.includes("batch-beta"), "the broken sample is named");
    assert.equal(existsSync(manifestOut), false, "no half-written manifest");
    assert.equal(existsSync(join(tmp, "skills")), false, "no build output when validation fails");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("单页 build CLI 接受 --assets-mode 与 --home-label", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24b-cli-"));
  try {
    const { dir } = await stageExtSkill();
    const out = join(tmp, "site", "ext-demo-design", "index.html");
    const res = spawnSync(process.execPath, [
      join(REPO_ROOT, "bin/paintskills.mjs"),
      "build", join(dir, "skill-ir.json"),
      "--case", join(dir, "live-case.json"),
      "--out", out,
      "--assets-mode", "external",
      "--home-label", "← 返回「品味与原则」",
    ], { encoding: "utf-8" });
    assert.equal(res.status, 0, `CLI build should succeed:\n${res.stdout}\n${res.stderr}`);
    assert.ok(res.stdout.includes("Assets   : external"));
    const payload = payloadOf(await readFile(out, "utf-8"));
    assert.equal(payload.buildMeta.homeLabel, "← 返回「品味与原则」");
    assert.equal(payload.liveCase.cases[0].artifact.html_src, "./assets/big-page-artifact.html");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("design-import：大字体剥离、容器检测与成品包装的工具函数", async () => {
  // 剥离超过 100KB 的 base64 @font-face 并转存。
  const bigB64 = Buffer.from("x".repeat(120 * 1024)).toString("base64");
  const html = `<!doctype html><style>
@font-face { font-family: "Hanken Grotesk"; font-style: normal; font-weight: 400; src: url(data:font/woff2;base64,${bigB64}) format('woff2'); }
@font-face { font-family: "Tiny"; font-weight: 400; src: url(data:font/woff2;base64,${Buffer.from("small").toString("base64")}) format('woff2'); }
</style>`;
  const { html: out, fonts, downgraded } = stripOversizedFonts(html);
  assert.equal(fonts.length, 1);
  assert.equal(fonts[0].filename, "hanken-grotesk-400.woff2");
  assert.ok(fonts[0].buffer.length > 100 * 1024);
  assert.deepEqual(downgraded, []);
  assert.ok(out.includes('url("hanken-grotesk-400.woff2")'), "reference is rewritten to a same-dir relative url");
  assert.ok(out.includes("data:font/woff2;base64,"), "under-threshold font stays inline");
  assert.equal((out.match(/data:font/g) || []).length, 1);

  // 无法转存（坏 base64）→ 降级系统字体并记录。
  const bad = '@font-face { font-family: "Broken Face"; src: url(data:font/woff2;base64,%%%%not-base64%%%%) format("woff2"); }';
  const r2 = stripOversizedFonts(`<style>${bad}</style>`);
  assert.deepEqual(r2.downgraded, ["Broken Face"]);
  assert.ok(!r2.html.includes("@font-face"), "undecodable font face is dropped (system-font fallback)");

  // 容器/过程标记/前后对比检测。
  assert.equal(hasProcessMarkers('<div class="basis-bar">x</div>'), true);
  assert.equal(hasProcessMarkers("<h1>成品</h1>"), false);
  assert.equal(hasDeliverableContainer('<section id="demo"><div class="stage">x</div></section>'), true);
  assert.equal(hasDeliverableContainer("<p>无容器</p>"), false);

  const stageHtml = '<div class="wrap"><div class="stage"><style>.a{color:red}</style><h1>成品本体</h1><div><p>嵌套</p></div></div><p>外壳说明</p></div>';
  const inner = extractStageInner(stageHtml);
  assert.ok(inner.includes("成品本体"));
  assert.ok(inner.includes("<p>嵌套</p>"));
  assert.ok(!inner.includes("外壳说明"), "only the stage inner HTML is extracted");

  const wrapped = wrapStandaloneHtml(inner, "成品<title>");
  assert.ok(wrapped.startsWith("<!DOCTYPE html>"));
  assert.ok(wrapped.includes("&lt;title&gt;"), "title is escaped");
});
