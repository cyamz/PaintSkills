import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, basename } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync } from "node:fs";
import { buildSkillHtml } from "../src/builder.mjs";
import { buildGallery } from "../src/gallery.mjs";
import { summarizeSkill } from "../src/skill-summary.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const FIXTURE_ROOT = join(REPO_ROOT, "test/fixtures/t2.4c");

// 旧代码（HEAD 的 gallery.mjs/builder.mjs）对 v1.0 ui-taste 夹具产出的九字段，
// 在本任务开工前用 HEAD 版本实跑捕获（ps-t24c-old-lAYqzY 探针），作为「只增不改」的锚。
const OLD_V10_NINE_FIELDS = {
  id: "ui-taste",
  name: "UI Taste by Uizze",
  slug: "uizze.sh@ui-taste",
  tagline: "按动作路由 7 套 Playbook、执行 9+5 反 Slop 核对并强制真渲染存证的 UI 工程工作流",
  topology: "router",
  hasLiveCase: true,
  nodes: 7,
  rules: 23,
  tokensEntry: 2600,
  tokensFull: 11850,
};

// 把一个技能目录组装进临时 examples 根目录（只写临时目录，不碰仓库）。
async function stageSkill(tmpRoot, skillDirName, srcDir) {
  await mkdir(join(tmpRoot, skillDirName), { recursive: true });
  cpSync(srcDir, join(tmpRoot, skillDirName), { recursive: true });
  return join(tmpRoot, skillDirName);
}

// v1.1 夹具组装进临时目录；可用 patch 回调改 IR / live-case（如翻转 assets_mode、调阈值）。
async function stageV11Skill(tmpRoot, dirName, { patchIr = null, patchCase = null } = {}) {
  const dir = join(tmpRoot, dirName);
  await mkdir(dir, { recursive: true });
  cpSync(join(FIXTURE_ROOT, "v11-skill"), dir, { recursive: true });
  const irPath = join(dir, "skill-ir.json");
  const casePath = join(dir, "live-case.json");
  if (patchIr) {
    const ir = JSON.parse(await readFile(irPath, "utf-8"));
    patchIr(ir);
    await writeFile(irPath, JSON.stringify(ir, null, 2));
  }
  if (patchCase) {
    const lc = JSON.parse(await readFile(casePath, "utf-8"));
    patchCase(lc);
    await writeFile(casePath, JSON.stringify(lc, null, 2));
  }
  return { dir, irPath, casePath };
}

// templates-page.mjs 桩：把收到的参数记进 hook-args.json，并按钩子约定写出 templates.html。
async function writeTemplatesStub(tmp, name = "stub-templates-page.mjs") {
  const stubPath = join(tmp, name);
  const stub = [
    "export async function buildTemplatesPage(args) {",
    `  const { writeFile } = await import("node:fs/promises");`,
    `  const { join } = await import("node:path");`,
    `  await writeFile(join(args.outDir, "hook-args.json"), JSON.stringify({`,
    `    pageHref: args.pageHref,`,
    `    homeHref: args.homeHref,`,
    `    keys: Object.keys(args).sort(),`,
    `  }), "utf-8");`,
    `  const outPath = join(args.outDir, "templates.html");`,
    `  await writeFile(outPath, "<!doctype html><title>stub templates</title>", "utf-8");`,
    "  return { outPath, bytes: 39 };",
    "}",
    "",
  ].join("\n");
  await writeFile(stubPath, stub);
  return stubPath;
}

function payloadOf(html) {
  const m = html.match(/window\.__PAINTSKILLS_DATA__ = (.*?);<\/script>/s);
  assert.ok(m, "built page must embed the data payload");
  return JSON.parse(m[1]);
}

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

test("caseCount 四种组合：只有 real / 只有 subtabs / 两个都有 / v1.1 cases[]", () => {
  // 只有 real（v1.0 对象形）
  assert.equal(summarizeSkill({}, { real: { title: "t" } }).caseCount, 1);
  // 只有 subtabs（有 before/after → 整块算一个）
  assert.equal(summarizeSkill({}, { subtabs: { before: {}, findings: [], after: {}, handoff: {} } }).caseCount, 1);
  // subtabs 没有 before/after → 0；完全为空 → 0
  assert.equal(summarizeSkill({}, { subtabs: { findings: [], handoff: {} } }).caseCount, 0);
  assert.equal(summarizeSkill({}, {}).caseCount, 0);
  // 两个都有（v1.0 ui-taste 夹具的真实形状）→ 2
  const uiTaste = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/live-case.json"), "utf-8"));
  assert.equal(summarizeSkill({}, uiTaste).caseCount, 2);
  // v1.1 带 kind 的 cases[] 每条算一个
  assert.equal(summarizeSkill({}, { schema_version: "1.1", cases: [{ kind: "artifact" }, { kind: "before_after" }, { kind: "artifact" }] }).caseCount, 3);
  // v1.0 形状的 cases[]（条目不带 kind）每条也算一个
  assert.equal(summarizeSkill({}, { cases: [{}, {}] }).caseCount, 2);
});

test("ui-taste 真数据 caseCount = 2（v1.0 real + subtabs，修复前是 1）", () => {
  const lc = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/live-case.json"), "utf-8"));
  assert.ok(lc.real, "fixture sanity: ui-taste has real");
  assert.ok(lc.subtabs?.before && lc.subtabs?.after, "fixture sanity: ui-taste subtabs has before/after");
  assert.equal(summarizeSkill({}, lc).caseCount, 2);
});

test("gallery-index：v1.0 九字段取值与旧代码逐字段一致，新字段齐全且回落正确", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24c-v10-"));
  try {
    await stageSkill(tmp, "ui-taste", join(REPO_ROOT, "test/fixtures/v1.0/ui-taste"));
    const res = await buildGallery(tmp, join(tmp, "site"));
    assert.equal(res.count, 1);
    const entry = res.entries[0];

    // 九字段：与旧代码实跑捕获值逐字段一致（deepStrictEqual 不计较键序）。
    for (const [k, v] of Object.entries(OLD_V10_NINE_FIELDS)) {
      assert.equal(entry[k], v, `既有字段 ${k} 取值必须不变`);
    }

    // 新字段：ui-taste 的 v1.0 IR 带 tier/installs 等 meta 字段 → 原样映射；
    // verdict/presets/hero/redline 缺失 → 回落值。
    assert.equal(entry.archetype, null);
    assert.deepEqual(entry.secondaryArchetypes, []);
    assert.equal(entry.category, null);
    assert.equal(entry.tier, "core");
    assert.equal(entry.installs, 1200000);
    assert.equal(entry.installsText, "1.2M");
    assert.deepEqual(entry.tags, ["审美判断", "通用", "方向"]);
    assert.equal(entry.summary, "UI 品味判断：动手前先把方向、比例和克制程度定下来。");
    assert.equal(entry.snapshotDate, "2026-12-08");
    assert.deepEqual(entry.verdict, { rigor: null, tokenCost: null, setup: null });
    assert.equal(entry.verdictHighlight, null);
    assert.equal(entry.verdictCaveat, null);
    assert.equal(entry.readOnly, false);
    assert.deepEqual(entry.setupRequires, []);
    assert.equal(entry.caseCount, 2);
    assert.equal(entry.presetCount, 0);
    assert.equal(entry.presetKind, null);
    assert.equal(entry.presetTabLabel, null);
    assert.equal(entry.hasTemplatesPage, false);
    assert.equal(entry.templatesHref, null);
    assert.equal(entry.detailHref, "./ui-taste/index.html");
    assert.equal(entry.cardHref, "./ui-taste/card.svg");
    assert.equal(entry.heroThumb, null);
    assert.equal(entry.heroSummary, null);
    assert.equal(entry.heroMetric, null);
    assert.equal(entry.heroCaseId, null);
    assert.deepEqual(entry.caseTags, []);
    assert.deepEqual(entry.ruleHighlights, []);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("gallery-index：v1.1 新字段映射齐全（heroThumb 是外置改写后的路径，caseTags 去重保序，redline 最多 3 条）", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24c-v11-"));
  try {
    await stageSkill(tmp, "v11-skill", join(FIXTURE_ROOT, "v11-skill"));
    const res = await buildGallery(tmp, join(tmp, "site")); // 缺省 external
    const entry = res.entries.find((e) => e.id === "v11-skill");
    assert.ok(entry, "v11-skill entry must exist");

    assert.equal(entry.archetype, "template_pack");
    assert.deepEqual(entry.secondaryArchetypes, ["taste_filter"]);
    assert.equal(entry.category, "web");
    assert.equal(entry.tier, "pro");
    assert.equal(entry.installs, 4200);
    assert.equal(entry.installsText, "4.2k");
    assert.deepEqual(entry.tags, ["落地页", "组件", "品牌"]);
    assert.equal(entry.summary, "把设计系统变成可一键预览的主题模板包。");
    assert.equal(entry.snapshotDate, "2026-12-17");
    assert.deepEqual(entry.verdict, { rigor: "script_checked", tokenCost: "light", setup: "local_script" });
    assert.equal(entry.verdictHighlight, "2 套模板即选即用，成片先过核验脚本再交付。");
    assert.equal(entry.verdictCaveat, "只覆盖单页落地页，多页站点与本分层导航不在本 Skill 作用域内。");
    assert.equal(entry.readOnly, false);
    // verdict.setup.requires 去重：夹具里 "Node.js 18+" 出现两次
    assert.deepEqual(entry.setupRequires, ["Node.js 18+", "Chrome（截图核验）"]);
    assert.equal(entry.caseCount, 2);
    assert.equal(entry.presetCount, 2);
    assert.equal(entry.presetKind, "theme_swatches");
    assert.equal(entry.presetTabLabel, "风格图鉴");
    assert.equal(entry.hasTemplatesPage, false); // 未注入模板桩，2 < 12 不触发钩子
    assert.equal(entry.templatesHref, null);
    assert.equal(entry.detailHref, "./v11-skill/index.html");
    assert.equal(entry.cardHref, "./v11-skill/card.svg");
    // 外置模式改写后的 hero：media/hero.png → ./assets/hero.png
    assert.equal(entry.heroThumb, "./assets/hero.png");
    assert.equal(entry.heroSummary, "用模板 01 生成的「山雾茶室」落地页成片，成片与色板图外置存放。");
    assert.equal(entry.heroMetric, "模板 2 套 · 红线 3 条入索引");
    assert.equal(entry.heroCaseId, "ga-cover");
    // 案例标签并集、去重、保序：「落地页」在两个案例里重复出现只保留首个
    assert.deepEqual(entry.caseTags, ["落地页", "桌面端", "图像"]);
    // redline 4 条 → 只取前 3
    assert.deepEqual(entry.ruleHighlights, ["红线一：先锁版式再动笔", "红线二：品牌令牌优先于个人口味", "红线三：禁止装饰性渐变堆叠"]);

    // 外置产物落盘：hero.png 与 cover.html 复制进 <out>/<id>/assets/（同源只一份）
    const assetsDir = join(tmp, "site", "v11-skill", "assets");
    assert.ok(existsSync(join(assetsDir, "hero.png")));
    assert.ok(existsSync(join(assetsDir, "cover.html")));
    assert.equal(existsSync(join(assetsDir, "pages")), false, "源 pages/ 目录本身不整目录带走");
    // 详情页 payload 的 hero_thumb 也是改写后的路径
    const page = await readFile(join(tmp, "site", "v11-skill", "index.html"), "utf-8");
    const payload = payloadOf(page);
    assert.equal(payload.liveCase.hero_preview.thumb, "./assets/hero.png");
    assert.equal(payload.liveCase.cases[0].artifact.html_src, "./assets/cover.html");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("字节一致：v1.0 ui-taste 夹具不传 assetsMode 与显式 inline 的产物 SHA256 相同", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24c-bytes-"));
  try {
    // impeccable 样例已随 T4.1 拆仓移出本仓，同一断言改用 v1.0 ui-taste 夹具；
    // 三个文件都传，与 gallery 的按存在取用一致。
    const args = {
      irPath: join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"),
      snippetsPath: join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/snippets.json"),
      casePath: join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/live-case.json"),
    };
    const a = await buildSkillHtml({ ...args, outPath: join(tmp, "auto.html") });
    const b = await buildSkillHtml({ ...args, outPath: join(tmp, "explicit.html"), assetsMode: "inline" });
    assert.equal(a.assetsMode, "inline");
    assert.equal(b.assetsMode, "inline");
    const bytesA = await readFile(a.outPath);
    const bytesB = await readFile(b.outPath);
    assert.equal(sha256(bytesA), sha256(bytesB));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("assetsMode 自动跟随 live-case 声明：external 声明不传参即外置（复制+改写），inline 声明保持内联", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24c-auto-"));
  try {
    // 声明 external 的 v1.1：不传参 → 自动外置。
    const { dir, irPath, casePath } = await stageV11Skill(tmp, "declared-ext");
    const res = await buildSkillHtml({ irPath, casePath, outPath: join(tmp, "out-ext", "index.html") });
    assert.equal(res.assetsMode, "external", "声明 external 且不传参必须自动外置");
    assert.ok(res.assets.includes("assets/cover.html"));
    assert.ok(res.assets.includes("assets/hero.png"));
    assert.equal(res.payloadLiveCase.cases[0].artifact.html_src, "./assets/cover.html");
    assert.equal(res.payloadLiveCase.hero_preview.thumb, "./assets/hero.png");
    assert.ok(existsSync(join(tmp, "out-ext", "assets", "cover.html")));
    assert.ok(existsSync(join(tmp, "out-ext", "assets", "hero.png")));

    // 同一份数据显式 inline 仍然优先于声明。
    const resForced = await buildSkillHtml({ irPath, casePath, outPath: join(tmp, "out-forced.html"), assetsMode: "inline" });
    assert.equal(resForced.assetsMode, "inline");
    assert.deepEqual(resForced.assets, []);
    assert.equal(resForced.payloadLiveCase.cases[0].artifact.html_src, "pages/cover.html", "内联模式 payload 保持原样");

    // 声明 inline 的 v1.1：不传参 → 内联，且不建 assets/。
    const { irPath: irInline, casePath: caseInline } = await stageV11Skill(tmp, "declared-inline", {
      patchCase: (lc) => { lc.assets_mode = "inline"; },
    });
    const resInline = await buildSkillHtml({ irPath: irInline, casePath: caseInline, outPath: join(tmp, "out-inline", "index.html") });
    assert.equal(resInline.assetsMode, "inline");
    assert.equal(resInline.payloadLiveCase.hero_preview.thumb, "media/hero.png", "内联模式不重写路径");
    assert.equal(existsSync(join(tmp, "out-inline", "assets")), false, "内联模式不产生 assets/ 目录");
    assert.ok(dir && irPath && casePath, "stage sanity");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("templates 钩子补传 pageHref：等于主页面文件名（buildSkillHtml 直调 + buildGallery 透传）", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24c-hook-"));
  try {
    const stubPath = await writeTemplatesStub(tmp);

    // 直调：自定义主页面文件名 → pageHref = "guide.html"；批量口径 index.html → "index.html"。
    const { irPath, casePath } = await stageV11Skill(tmp, "hook-skill", {
      patchIr: (ir) => { ir.presets.standalone_threshold = 1; }, // 2 presets > 1 → 触发钩子
    });
    const resGuide = await buildSkillHtml({ irPath, casePath, outPath: join(tmp, "deep", "guide.html"), templatesModulePath: stubPath });
    const hookGuide = JSON.parse(await readFile(join(tmp, "deep", "hook-args.json"), "utf-8"));
    assert.equal(hookGuide.pageHref, "guide.html");
    assert.equal(basename(resGuide.templatesOutPath), "templates.html");
    assert.ok(existsSync(join(tmp, "deep", "templates.html")));

    const resIndex = await buildSkillHtml({ irPath, casePath, outPath: join(tmp, "deep2", "index.html"), templatesModulePath: stubPath });
    const hookIndex = JSON.parse(await readFile(join(tmp, "deep2", "hook-args.json"), "utf-8"));
    assert.equal(hookIndex.pageHref, "index.html");

    // buildGallery 透传 templatesModulePath：索引里的 hasTemplatesPage/templatesHref 据实填报。
    const ex = join(tmp, "examples-hook");
    await mkdir(ex, { recursive: true });
    cpSync(join(tmp, "hook-skill"), join(ex, "hook-skill"), { recursive: true });
    const gal = await buildGallery(ex, join(tmp, "site-hook"), { templatesModulePath: stubPath });
    const entry = gal.entries[0];
    assert.equal(entry.hasTemplatesPage, true);
    assert.equal(entry.templatesHref, "./hook-skill/templates.html");
    const hookGal = JSON.parse(await readFile(join(tmp, "site-hook", "hook-skill", "hook-args.json"), "utf-8"));
    assert.equal(hookGal.pageHref, "index.html");
    assert.ok(existsSync(join(tmp, "site-hook", "hook-skill", "templates.html")));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("options.title 落在 <title>/品牌名/<h1>，缺省保持 PaintSkills", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24c-title-"));
  try {
    await stageSkill(tmp, "ui-taste", join(REPO_ROOT, "test/fixtures/v1.0/ui-taste"));
    const custom = await buildGallery(tmp, join(tmp, "site-custom"), { title: "我的技能图鉴" });
    assert.equal(custom.title, "我的技能图鉴");
    const customHtml = await readFile(custom.indexPath, "utf-8");
    assert.ok(customHtml.includes("<title>我的技能图鉴 Gallery — 开源 Agent Skills 可视化说明书画廊</title>"));
    assert.ok(customHtml.includes("<strong>我的技能图鉴</strong>"));
    assert.ok(customHtml.includes("<h1>我的技能图鉴 · Agent Skills 可视化说明书画廊</h1>"));

    const def = await buildGallery(tmp, join(tmp, "site-default"));
    const defHtml = await readFile(def.indexPath, "utf-8");
    assert.ok(defHtml.includes("<strong>PaintSkills</strong>"));
    // 条目数据照旧嵌进首页：renderGalleryHtml 以 `const ENTRIES = ${JSON.stringify(entries)}` 注入
    // （< / > 转义为 \u003c / \u003e，其余为紧凑 JSON），按真实序列化形态断言字段取值。
    assert.ok(defHtml.includes("const ENTRIES = ["), "entries array must be embedded in the page");
    assert.ok(defHtml.includes('"id":"ui-taste"'), "first entry's id must appear in the embedded ENTRIES");
    assert.ok(defHtml.includes('"name":"UI Taste by Uizze"'), "first entry's name must appear in the embedded ENTRIES");
    assert.ok(defHtml.includes('"tokensEntry":2600'), "known field value must appear verbatim in the embedded ENTRIES");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("CLI：gallery --title / --assets-mode 生效（子进程）", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24c-cli-"));
  try {
    await stageSkill(tmp, "ui-taste", join(REPO_ROOT, "test/fixtures/v1.0/ui-taste"));
    await stageSkill(tmp, "v11-skill", join(FIXTURE_ROOT, "v11-skill"));

    // 缺省 external：v11 的外置资产被带走。
    const r1 = spawnSync(process.execPath, [join(REPO_ROOT, "bin/paintskills.mjs"), "gallery", tmp, "--out", join(tmp, "site-ext"), "--title", "CLI 图鉴站"], { cwd: REPO_ROOT, encoding: "utf-8" });
    assert.equal(r1.status, 0, `gallery CLI must exit 0: ${r1.stderr}`);
    const extHtml = await readFile(join(tmp, "site-ext", "index.html"), "utf-8");
    assert.ok(extHtml.includes("<title>CLI 图鉴站 Gallery —"), "--title must reach <title>");
    assert.ok(existsSync(join(tmp, "site-ext", "v11-skill", "assets", "hero.png")), "缺省 external 必须带走外置资产");
    const extIndex = JSON.parse(await readFile(join(tmp, "site-ext", "gallery-index.json"), "utf-8"));
    assert.equal(extIndex.length, 2);

    // --assets-mode inline：显式覆盖缺省，外置资产不带走。
    const r2 = spawnSync(process.execPath, [join(REPO_ROOT, "bin/paintskills.mjs"), "gallery", tmp, "--out", join(tmp, "site-inline"), "--assets-mode", "inline"], { cwd: REPO_ROOT, encoding: "utf-8" });
    assert.equal(r2.status, 0, `gallery CLI (inline) must exit 0: ${r2.stderr}`);
    assert.equal(existsSync(join(tmp, "site-inline", "v11-skill", "assets", "hero.png")), false);
    const inlineIndex = JSON.parse(await readFile(join(tmp, "site-inline", "gallery-index.json"), "utf-8"));
    assert.equal(inlineIndex.find((e) => e.id === "v11-skill").heroThumb, "media/hero.png", "inline 模式 heroThumb 保持源路径");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("全部 9 个出厂样例（5 个 v1.0 夹具 + 4 个 t3.1 样板）用新缺省（external）经 buildGallery 构建不报错", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t24c-examples-"));
  try {
    // 两边都有名为 paintskills 的样例（v1.0 与 v1.1 各一），同一画廊目录放不下两个同 id
    // 目录，所以分两轮构建，合计 9 个。
    const stages = [
      { root: join(REPO_ROOT, "test/fixtures/v1.0"), ids: ["brand-discovery", "design-taste-frontend", "paintskills", "ui-taste", "web-design-guidelines"] },
      { root: join(REPO_ROOT, "test/fixtures/t3.1/skills"), ids: ["frontend-design", "high-end-visual-design", "icon-design-pro", "paintskills"] },
    ];
    let total = 0;
    for (const { root, ids } of stages) {
      const skillsDir = join(tmp, basename(root));
      await mkdir(skillsDir, { recursive: true });
      for (const id of ids) cpSync(join(root, id), join(skillsDir, id), { recursive: true });
      const res = await buildGallery(skillsDir, join(tmp, "site-" + basename(root)));
      assert.equal(res.count, ids.length);
      const got = res.entries.map((e) => e.id).sort();
      assert.deepEqual(got, ids, "shipped sample id list is pinned");
      // 每个条目都有可达的详情页与卡片
      for (const e of res.entries) {
        assert.ok(existsSync(join(tmp, "site-" + basename(root), e.id, "index.html")), `${e.id}/index.html must exist`);
        assert.ok(existsSync(join(tmp, "site-" + basename(root), e.id, "card.svg")), `${e.id}/card.svg must exist`);
      }
      total += res.count;
    }
    assert.equal(total, 9, "5 v1.0 fixtures + 4 t3.1 prototypes = 9 shipped samples");
    // 带实战案例的样例：caseCount 按 v1.0 规则计数
    const v10Index = JSON.parse(await readFile(join(tmp, "site-v1.0", "gallery-index.json"), "utf-8"));
    const byId = Object.fromEntries(v10Index.map((e) => [e.id, e]));
    assert.equal(byId["ui-taste"].caseCount, 2);
    assert.equal(byId["design-taste-frontend"].caseCount, 1);
    assert.equal(byId["paintskills"].hasLiveCase, false);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
