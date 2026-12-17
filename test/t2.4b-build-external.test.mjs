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
  hasSampleFixedContainers,
  extractHeadStyles,
  extractIdContainerInner,
  importDesignSkill,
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
      irPath: join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"),
      snippetsPath: join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/snippets.json"),
      casePath: join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/live-case.json"),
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
    // T2.3 落地后：ext-skill 夹具（13 预设 > 12 阈值）会触发 templates 钩子，仓库 renderer/ 尚无
    // templates-shell.html 时 T2.3 模块会额外 console.warn 一行（这是它的降级契约）。这里只统计
    // builder 自己的警告（固定前缀 [WARN builder]），镜像断言的本意不变。
    const builderWarns = warnings.filter((s) => s.includes("[WARN builder]"));
    assert.equal(res.warnings.length, builderWarns.length, "console.warn mirrors returned warnings");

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

test("templates-page.mjs 缺失时构建照常（presets 超阈值只跳过钩子）", async () => {
  const { tmp, dir } = await stageExtSkill();
  try {
    // T2.3 已落地：仓库的 src/templates-page.mjs 现在存在，「模块缺失则静默跳过」分支改用
    // templatesModulePath 注入一个不存在的路径来覆盖（该参数本就是为此设计的，与 rendererDir 同款）。
    assert.equal(existsSync(join(REPO_ROOT, "src", "templates-page.mjs")), true, "T2.3's module ships with the repo now");
    const res = await buildSkillHtml({
      irPath: join(dir, "skill-ir.json"),
      casePath: join(dir, "live-case.json"),
      outPath: join(tmp, "index.html"),
      assetsMode: "external",
      templatesModulePath: join(tmp, "no-such-templates-page.mjs"),
    });
    assert.equal(res.templatesOutPath, null, "missing templates-page module must be skipped silently");
    const html = await readFile(res.outPath, "utf-8");
    assert.ok(html.includes("模板图鉴"), "the page itself still renders");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("summarizeSkill 对 v1.0 与 v1.1 数据都安全", async () => {
  const v10Ir = JSON.parse(await readFile(join(REPO_ROOT, "test/fixtures/v1.0/paintskills/skill-ir.json"), "utf-8"));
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
      // T4.2：design 的真实数据里分组对象的键是 id（不是 group），与 data/skills.js 对齐。
      groups: [
        { id: "taste", title: "品味与原则", skills: [] },
        { id: "web", title: "网页与布局", skills: [] },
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

// ---------------------------------------------------------------------------
// 修复轮 1(评审 A/C/D/G/H)
// ---------------------------------------------------------------------------

test("修复A:templates 钩子在 mkdir(outDir) 之后执行,桩模块可安全写文件", async () => {
  const { tmp, dir } = await stageExtSkill();
  try {
    // 桩模块往 outDir 写文件(修复前钩子在 mkdir 之前被调用而 ENOENT)。
    const stubPath = join(tmp, "stub-templates-page.mjs");
    const stub = [
      "export async function buildTemplatesPage({ outDir }) {",
      `  const { writeFile, mkdir } = await import("node:fs/promises");`,
      `  const { join } = await import("node:path");`,
      "  await mkdir(outDir, { recursive: true });",
      `  const outPath = join(outDir, "templates.html");`,
      `  await writeFile(outPath, "<!doctype html><title>stub templates</title>", "utf-8");`,
      "  return { outPath, bytes: 46 };",
      "}",
      "",
    ].join("\n");
    await writeFile(stubPath, stub);
    // outDir 故意还不存在。
    const res = await buildSkillHtml({
      irPath: join(dir, "skill-ir.json"),
      casePath: join(dir, "live-case.json"),
      outPath: join(tmp, "deep", "new-dir", "index.html"),
      assetsMode: "external",
      templatesModulePath: stubPath,
    });
    const expected = join(tmp, "deep", "new-dir", "templates.html");
    assert.equal(res.templatesOutPath, expected);
    assert.ok(existsSync(expected), "stub module must be able to write into outDir");
    assert.ok(existsSync(join(tmp, "deep", "new-dir", "index.html")));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("修复D:两个 caseId 清洗后同名时,抽离文件名走消歧表不互相覆盖", async () => {
  const { tmp, dir } = await stageExtSkill();
  try {
    // "big/page" 清洗后与第一个案例的 "big-page" 同名。
    const lc = JSON.parse(await readFile(join(dir, "live-case.json"), "utf-8"));
    lc.cases.push({
      id: "big/page",
      kind: "artifact",
      title: "同名清洗案例",
      artifact: { medium: "html", html: "<!doctype html><p>" + "别".repeat(12000) + "</p>" },
    });
    await writeFile(join(dir, "live-case.json"), JSON.stringify(lc, null, 2));

    const res = await buildSkillHtml({
      irPath: join(dir, "skill-ir.json"),
      casePath: join(dir, "live-case.json"),
      outPath: join(tmp, "site", "d", "index.html"),
      assetsMode: "external",
    });
    const payload = payloadOf(await readFile(res.outPath, "utf-8"));
    const src1 = payload.liveCase.cases.find((c) => c.id === "big-page").artifact.html_src;
    const src2 = payload.liveCase.cases.find((c) => c.id === "big/page").artifact.html_src;
    assert.notEqual(src1, src2, "same sanitised case ids must get different asset files");
    assert.equal(src1, "./assets/big-page-artifact.html");
    assert.equal(src2, "./assets/big-page-artifact-2.html");
    const content2 = await readFile(join(tmp, "site", "d", src2.slice(2)), "utf-8");
    assert.ok(content2.includes("别".repeat(50)), "second file keeps its own content");
    assert.ok(existsSync(join(tmp, "site", "d", src1.slice(2))));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("修复G:external 模式遇 http(s):// 引用单独报「不支持外链资源」", async () => {
  const { tmp, dir } = await stageExtSkill();
  try {
    const lc = JSON.parse(await readFile(join(dir, "live-case.json"), "utf-8"));
    lc.cases[1].artifact.images.push("https://cdn.example.com/hero.png");
    await writeFile(join(dir, "live-case.json"), JSON.stringify(lc, null, 2));
    await assert.rejects(
      () =>
        buildSkillHtml({
          irPath: join(dir, "skill-ir.json"),
          casePath: join(dir, "live-case.json"),
          outPath: join(tmp, "out", "index.html"),
          assetsMode: "external",
        }),
      (err) => {
        assert.match(err.message, /does not support remote asset references/);
        assert.match(err.message, /https:\/\/cdn\.example\.com\/hero\.png/);
        assert.doesNotMatch(err.message, /Missing required asset file/);
        return true;
      }
    );

    // 缩略图(非必需)遇外链 → 降级为警告,构建照常。撤掉第一段写入的必需外链,单独验证。
    const lc2 = JSON.parse(await readFile(join(dir, "live-case.json"), "utf-8"));
    lc2.cases[1].artifact.images.pop();
    lc2.hero_preview.thumb = "http://cdn.example.com/thumb.png";
    await writeFile(join(dir, "live-case.json"), JSON.stringify(lc2, null, 2));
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
    assert.ok(res.warnings.some((w) => w.includes("remote asset references")), "remote thumbnail warns instead of failing");
    const payload = payloadOf(await readFile(res.outPath, "utf-8"));
    assert.equal(payload.liveCase.hero_preview.thumb, "http://cdn.example.com/thumb.png", "left as-is");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("修复H:baseline.html_src 纳入外置复制并重写路径", async () => {
  const { tmp, dir } = await stageExtSkill();
  try {
    const res = await buildSkillHtml({
      irPath: join(dir, "skill-ir.json"),
      casePath: join(dir, "live-case.json"),
      outPath: join(tmp, "site", "h", "index.html"),
      assetsMode: "external",
    });
    const payload = payloadOf(await readFile(res.outPath, "utf-8"));
    const baseline = payload.liveCase.cases[0].baseline;
    assert.equal(baseline.html_src, "./assets/doc.txt", "baseline page is copied and rewritten like other assets");
    assert.equal(baseline.label, "样稿（未启用 Skill 对照）");
    assert.ok(existsSync(join(tmp, "site", "h", "assets", "doc.txt")));
    // files[] 与 baseline.html_src 指向同一源文件:只复制一份,不重复。
    assert.equal(payload.liveCase.cases[0].artifact.files[0].href, "./assets/doc.txt");
    assert.equal(res.assets.filter((a) => a.endsWith("doc.txt")).length, 1);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("修复C:sample/fixed 容器剥离为可渲染的 baseline/artifact 独立文件(端到端)", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24b-samplefix-"));
  try {
    // 仿 design 旧案例页结构的小夹具:外壳 + basis-bar + ①样稿 + ②问题清单 + ③修改后 + ④交接。
    const miniHtml = [
      "<!DOCTYPE html>",
      '<html lang="zh-CN">',
      "<head>",
      '<meta charset="utf-8">',
      "<title>案例 · 演示</title>",
      "<style>",
      ".basis-bar{background:#F7F2E4;padding:8px}",
      ".wrap{max-width:1100px}",
      "#sample .s-hero{color:#1E2430;font-size:14px}",
      "#fixed .f-hero{color:#0F172A;font-size:15px}",
      "</style>",
      "</head>",
      "<body>",
      '<div class="basis-bar">产出依据:演示 Skill · 需求:做一个演示页</div>',
      '<div class="wrap">',
      '<section class="block" id="sample"><h2>样稿</h2><div class="s-hero"><p>' + "样".repeat(30) + "稿内容</p></div></section>",
      '<section class="block" id="findings"><h2>问题清单</h2><p>诊断说明</p></section>',
      '<section class="block" id="fixed"><h2>修改后版本</h2><div class="f-hero"><p>' + "改".repeat(30) + "后内容</p></div></section>",
      '<section class="block" id="handoff"><h2>交接说明</h2><p>收尾</p></section>',
      "</div>",
      "</body>",
      "</html>",
      "",
    ].join("\n");
    // 假 design 仓:mini skills.js,skill 带上述 example.html。
    const designRoot = join(tmp, "design");
    await mkdir(join(designRoot, "data"), { recursive: true });
    const skill = {
      id: "demo-sh-sample-fixed",
      slug: "demo.sh@sample-fixed",
      name: "样稿对照演示",
      group: "taste",
      tier: "core",
      tags: [],
      labels: [],
      summary: "",
      install: "",
      url: "",
      gh: "",
      owner: "demo",
      source: "01-taste.json",
      whenToUse: [],
      guide: { lead: "", howItWorks: [], deps: "", notFor: [], quotes: [] },
      related: [],
      forks: [],
      example: { medium: "html", brief: "做一个演示页", basis: [], notes: "", limits: "", prompts: [], html: miniHtml },
    };
    const atlas = { meta: { snapshotDate: "2026-12-17" }, groups: [{ group: "taste", title: "品味与原则", skills: [skill] }] };
    await writeFile(join(designRoot, "data", "skills.js"), "window.ATLAS_DATA = " + JSON.stringify(atlas) + ";\n");
    const irSeed = join(tmp, "seed", "skill-ir.json");
    await mkdir(join(tmp, "seed"), { recursive: true });
    await cp(join(REPO_ROOT, "test/fixtures/t2.4b/batch-alpha/skill-ir.json"), irSeed);

    const outDir = join(tmp, "sample");
    const res = await importDesignSkill({ irPath: irSeed, designRoot, id: "demo-sh-sample-fixed", outDir });

    // live-case 是 before_after,两侧走 html_src,全文进 process_parts,hero 指向该案例。
    const lc = JSON.parse(await readFile(res.casePath, "utf-8"));
    assert.equal(lc.schema_version, "1.1");
    assert.equal(lc.assets_mode, "external");
    assert.equal(lc.hero_preview.case_id, "example");
    const c = lc.cases[0];
    assert.equal(c.kind, "before_after");
    assert.equal(c.artifact.html_src, "assets/example-artifact.html");
    assert.equal(c.artifact.html, undefined);
    assert.equal(c.baseline.html_src, "assets/example-baseline.html");
    assert.ok(c.baseline.label);
    assert.equal(c.process_parts[0].id, "process");
    assert.ok(c.process_parts[0].html.includes("basis-bar"), "full original page stays in process_parts");

    // 两侧独立文件真正可渲染:各自内容正确,且带上了页面 head 样式。
    const artifactFile = await readFile(join(outDir, "assets", "example-artifact.html"), "utf-8");
    const baselineFile = await readFile(join(outDir, "assets", "example-baseline.html"), "utf-8");
    assert.ok(artifactFile.includes("改".repeat(30)));
    assert.ok(artifactFile.includes(".f-hero"), "artifact file carries the page styles");
    assert.ok(!artifactFile.includes("样".repeat(30)), "artifact must not contain the baseline content");
    assert.ok(baselineFile.includes("样".repeat(30)));
    assert.ok(baselineFile.includes(".s-hero"));
    assert.ok(!baselineFile.includes("问题清单"), "sections outside the container stay out");

    // external 构建:两侧文件被复制,payload 重写为 ./assets/…。
    const built = await buildSkillHtml({
      irPath: join(outDir, "skill-ir.json"),
      casePath: join(outDir, "live-case.json"),
      outPath: join(tmp, "site", "demo-sh-sample-fixed", "index.html"),
      assetsMode: "external",
    });
    const payload = payloadOf(await readFile(built.outPath, "utf-8"));
    const bc = payload.liveCase.cases[0];
    assert.equal(bc.artifact.html_src, "./assets/example-artifact.html");
    assert.equal(bc.baseline.html_src, "./assets/example-baseline.html");
    assert.ok(existsSync(join(tmp, "site", "demo-sh-sample-fixed", "assets", "example-artifact.html")));
    assert.ok(existsSync(join(tmp, "site", "demo-sh-sample-fixed", "assets", "example-baseline.html")));
    assert.ok(built.assets.includes("assets/example-baseline.html"));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("修复C 工具:sample/fixed 检测、head 样式提取与按 id 配平提取", () => {
  const html = [
    "<!DOCTYPE html><html><head>",
    "<style>.a{color:red}</style>",
    "<style>.b{color:blue}</style>",
    "</head><body>",
    '<section class="block" id="sample"><div><p>S1</p></div></section>',
    '<section id="fixed"><p>F1</p></section>',
    "</body></html>",
  ].join("");
  assert.equal(hasSampleFixedContainers(html), true);
  assert.equal(hasSampleFixedContainers('<div id="sample">只一侧</div>'), false);
  const styles = extractHeadStyles(html);
  assert.ok(styles.includes(".a") && styles.includes(".b"));
  assert.equal(extractHeadStyles("<html><body><style>.x{}</style></body></html>"), "", "styles outside head are not taken");
  const s = extractIdContainerInner(html, "sample");
  assert.ok(s.includes("S1") && !s.includes("F1"));
  const f = extractIdContainerInner(html, "fixed");
  assert.ok(f.includes("F1") && !f.includes("S1"));
  assert.equal(extractIdContainerInner(html, "missing"), null);
});
