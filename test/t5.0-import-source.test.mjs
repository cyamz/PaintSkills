import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir, copyFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { renderMarkdown } from "../src/markdown.mjs";
import { importDesignSkill } from "../src/design-import.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const BIN = join(REPO_ROOT, "bin/paintskills.mjs");

// ---------------------------------------------------------------------------
// 假 design root 与目标技能目录夹具（造法照 t2.4b 的假 design root 与
// t2.4b/batch-alpha 种子 IR）。
// ---------------------------------------------------------------------------

const FIXTURE_SKILL = {
  id: "alpha-design",
  slug: "demo@alpha-design",
  name: "批量演示甲",
  group: "taste",
  tier: "core",
  tags: ["演示"],
  labels: [],
  summary: "设计站摘要",
  install: "npx skills add demo@alpha-design -y",
  url: "https://skills.sh/site/demo/alpha-design",
  gh: "https://github.com/demo/alpha-design",
  owner: "demo",
  source: "01-taste.json",
  whenToUse: ["批量转换时"],
  guide: { lead: "设计站导语", howItWorks: ["第一步"], deps: "无", notFor: ["别的"], quotes: [] },
  // 缓存原文（--source 不给时用；给了时必须完全弃用）。
  doc: {
    title: "Agent Skill: 批量演示甲 &#x26; 演示",
    description: '原文描述 "quoted" 描述',
    fetchedAt: "2026-12-08T00:00:00Z",
    html: "<h2>Step</h2><p>cached &amp; body</p>",
  },
  example: { medium: "html", brief: "做一个页面", basis: [], notes: "", limits: "", prompts: [], html: "<!doctype html><html><body><h1>demo</h1></body></html>" },
  related: ["other-skill"],
  forks: ["fork-one"],
};

const SOURCE_SKILL_MD = [
  "---",
  "name: source-skill-name",
  'description: "带引号的目标描述"',
  "---",
  "",
  "# 目标技能",
  "",
  "## 目标版本标题",
  "",
  "这是目标目录里当前版本的说明，缓存里没有这一句。",
  "",
  "```bash",
  "npx demo --from-source",
  "```",
  "",
].join("\n");

/** 组装假 design root + 种子 IR（batch-alpha 夹具，带手写 overview.lead / related / flow）。 */
async function stageFixture(tmp, { skill = FIXTURE_SKILL, sourceMd = SOURCE_SKILL_MD } = {}) {
  const designRoot = join(tmp, "design");
  await mkdir(join(designRoot, "data"), { recursive: true });
  const atlas = { meta: { snapshotDate: "2026-12-08" }, groups: [{ id: "taste", title: "品味与原则", skills: [skill] }] };
  await writeFile(join(designRoot, "data", "skills.js"), `window.ATLAS_DATA = ${JSON.stringify(atlas)};\n`);

  const seed = join(tmp, "seed");
  await mkdir(seed, { recursive: true });
  await copyFile(join(REPO_ROOT, "test/fixtures/t2.4b/batch-alpha/skill-ir.json"), join(seed, "skill-ir.json"));

  const sourceDir = join(tmp, "target-skill");
  await mkdir(sourceDir, { recursive: true });
  await writeFile(join(sourceDir, "SKILL.md"), sourceMd);

  return { designRoot, seed, sourceDir, seedIr: await readFile(join(seed, "skill-ir.json"), "utf-8") };
}

// ---------------------------------------------------------------------------
// 1. 渲染器：契约 T5.0 §2 列出的每一种语法
// ---------------------------------------------------------------------------

test("markdown: front matter 整体剥离，不进正文", () => {
  const html = renderMarkdown("---\nname: demo\n description: x\n---\n\n正文一段");
  assert.equal(html, "<p>正文一段</p>");
  assert.ok(!html.includes("name: demo"));
});

test("markdown: ATX 标题 # 到 ######，七级不是标题", () => {
  const html = renderMarkdown("# 一\n## 二\n### 三\n#### 四\n##### 五\n###### 六\n####### 七");
  assert.ok(html.includes("<h1>一</h1>"));
  assert.ok(html.includes("<h2>二</h2>"));
  assert.ok(html.includes("<h3>三</h3>"));
  assert.ok(html.includes("<h4>四</h4>"));
  assert.ok(html.includes("<h5>五</h5>"));
  assert.ok(html.includes("<h6>六</h6>"));
  assert.ok(!html.includes("<h7>"), "seven hashes must not be a heading");
  assert.ok(html.includes("<p>####### 七</p>"));
});

test("markdown: setext 标题（= 与 -）", () => {
  const html = renderMarkdown("一级标题\n===\n\n二级标题\n---");
  assert.ok(html.includes("<h1>一级标题</h1>"));
  assert.ok(html.includes("<h2>二级标题</h2>"));
});

test("markdown: 围栏代码块（``` 带语言 / ~~~ 无语言），内容转义且不做行内解析", () => {
  const html = renderMarkdown('```js\nconst a = "<b>" & c;\n**不是加粗**\n```\n\n~~~\n<i>原样</i>\n~~~');
  assert.ok(html.includes('<pre><code class="language-js">const a = &quot;&lt;b&gt;&quot; &amp; c;\n**不是加粗**</code></pre>'));
  assert.ok(html.includes("<pre><code>&lt;i&gt;原样&lt;/i&gt;</code></pre>"));
  assert.ok(!html.includes("<strong>"), "fence content must not parse inline syntax");
});

test("markdown: 无序 / 有序列表（- * + 1. 1)），2 空格一级嵌套，续行并成一项", () => {
  const ul = renderMarkdown("- 甲\n* 乙\n+ 丙");
  assert.ok(ul.includes("<ul>"));
  assert.ok(ul.includes("<li>甲</li>"));
  assert.ok(ul.includes("<li>乙</li>"));
  assert.ok(ul.includes("<li>丙</li>"));

  const nested = renderMarkdown("- 外层\n  - 内层");
  assert.match(nested, /<ul>\n<li>外层\n<ul>\n<li>内层<\/li>\n<\/ul><\/li>\n<\/ul>/);

  const cont = renderMarkdown("- 项一\n  续行文字\n- 项二");
  assert.ok(cont.includes("<li>项一 续行文字</li>"), "continuation lines merge into one item");

  const ol = renderMarkdown("1. 第一\n2. 第二");
  assert.ok(ol.includes("<ol>"));
  assert.ok(ol.includes("<li>第一</li>"));
  assert.ok(ol.includes("<li>第二</li>"));

  const paren = renderMarkdown("1) 一\n2) 二");
  assert.ok(paren.includes("<ol>"));
  assert.ok(paren.includes("<li>一</li>"));
});

test("markdown: 松散列表每项包 <p>，紧凑列表不包", () => {
  const loose = renderMarkdown("- 甲\n\n- 乙");
  assert.ok(loose.includes("<li><p>甲</p></li>"));
  assert.ok(loose.includes("<li><p>乙</p></li>"));
  const tight = renderMarkdown("- 甲\n- 乙");
  assert.ok(tight.includes("<li>甲</li>"));
  assert.ok(!tight.includes("<li><p>"), "tight list items must not be wrapped in <p>");
});

test("markdown: 任务列表 [ ] / [x] 原样保留文字", () => {
  const html = renderMarkdown("- [ ] 未完成\n- [x] 已完成");
  assert.ok(html.includes("<li>[ ] 未完成</li>"));
  assert.ok(html.includes("<li>[x] 已完成</li>"));
  assert.ok(!html.includes("<a "), "task brackets must not become links");
});

test("markdown: 引用块支持嵌套一层", () => {
  const html = renderMarkdown("> 外层引用\n> > 内层引用");
  assert.match(html, /<blockquote>\n<p>外层引用<\/p>\n<blockquote>\n<p>内层引用<\/p>\n<\/blockquote>\n<\/blockquote>/);
});

test("markdown: 分隔线 --- *** ___", () => {
  const html = renderMarkdown("---\n\n***\n\n___");
  assert.equal((html.match(/<hr>/g) || []).length, 3);
});

test("markdown: 管道表格 → table/thead/tbody/tr/th/td，对齐标记可忽略，单元格支持行内", () => {
  const html = renderMarkdown("| 左 | 右 |\n|---|:--:|\n| 甲 | **乙** |");
  assert.match(html, /<table>\n<thead>\n<tr>\n<th>左<\/th>\n<th>右<\/th>\n<\/tr>\n<\/thead>\n<tbody>\n<tr>\n<td>甲<\/td>\n<td><strong>乙<\/strong><\/td>\n<\/tr>\n<\/tbody>\n<\/table>/);
});

test("markdown: 行内 code / **bold** / __bold__ / *em* / _em_ / ~~del~~", () => {
  const html = renderMarkdown("A `code <x>` 与 **加粗** 与 __加粗二__ 与 *强调* 与 _强调二_ 与 ~~删除~~ 与 snake_case 不变");
  assert.ok(html.includes("<code>code &lt;x&gt;</code>"));
  assert.ok(html.includes("<strong>加粗</strong>"));
  assert.ok(html.includes("<strong>加粗二</strong>"));
  assert.ok(html.includes("<em>强调</em>"));
  assert.ok(html.includes("<em>强调二</em>"));
  assert.ok(html.includes("<del>删除</del>"));
  assert.ok(html.includes("snake_case 不变"), "intra-word underscores stay literal");
});

test("markdown: [text](href) 白名单内加 rel/target，白名单外降级为纯文字", () => {
  const html = renderMarkdown("[站](https://a.b/c?d=1&e=2) 与 [邮](mailto:a@b.c) 与 [坏](javascript:alert(1)) 与 [数](data:text/html,zzz) 与 [相](rel/path) 与 [锚](#sec)");
  assert.ok(html.includes('<a href="https://a.b/c?d=1&amp;e=2" rel="noopener noreferrer" target="_blank">站</a>'));
  assert.ok(html.includes('<a href="mailto:a@b.c" rel="noopener noreferrer" target="_blank">邮</a>'));
  assert.ok(html.includes("坏 (javascript:alert(1))"));
  assert.ok(html.includes("数 (data:text/html,zzz)"));
  assert.ok(html.includes("相 (rel/path)"));
  assert.ok(html.includes("锚 (#sec)"));
});

test("markdown: <https://…> 自动链接", () => {
  const html = renderMarkdown("见 <https://auto.cn/x>");
  assert.ok(html.includes('<a href="https://auto.cn/x" rel="noopener noreferrer" target="_blank">https://auto.cn/x</a>'));
});

test("markdown: 图片输出 doc-image-note 占位 span，不输出 <img>", () => {
  const html = renderMarkdown("前 ![示意图](img/pic.png) 后");
  assert.ok(html.includes('<span class="doc-image-note">[图片：示意图]（img/pic.png）</span>'));
  assert.ok(!html.includes("<img"));
});

test("markdown: 行尾两个空格或反斜杠 → <br>", () => {
  const html = renderMarkdown("上两空格  \n下行\n\n上反斜杠\\\n下行二");
  assert.equal((html.match(/<br>/g) || []).length, 2);
});

test("markdown: HTML 注释丢弃", () => {
  const html = renderMarkdown("甲<!-- 隐藏内容 -->乙\n\n<!-- 独立注释 -->");
  assert.ok(html.includes("<p>甲乙</p>"));
  assert.ok(!html.includes("隐藏内容"));
  assert.ok(!html.includes("独立注释"));
});

test("markdown: 围栏代码块内的 HTML 注释原样保留（T5.0 修复轮）", () => {
  // 闭合围栏：注释行逐字保留（转义形式），且代码体首行不为空。
  const html = renderMarkdown('```html\n<!-- header comment -->\n<div>x</div>\n```');
  assert.ok(
    html.includes('<pre><code class="language-html">&lt;!-- header comment --&gt;\n&lt;div&gt;x&lt;/div&gt;</code></pre>'),
    "comment line survives verbatim inside <pre><code>, no leading blank line"
  );
  // 围栏外的注释照旧丢弃。
  const mixed = renderMarkdown("甲<!-- 隐藏 -->乙\n\n```html\n<!-- 代码里的注释 -->\n```\n\n<!-- 独立注释 -->");
  assert.ok(!mixed.includes("隐藏"), "comment outside fences is still dropped");
  assert.ok(!mixed.includes("独立注释"));
  assert.ok(mixed.includes("&lt;!-- 代码里的注释 --&gt;"), "comment inside fence survives");
  // 未闭合围栏（直到文末）同样保留。
  const unclosed = renderMarkdown("```\n<!-- c -->\ncode");
  assert.ok(unclosed.includes("<pre><code>&lt;!-- c --&gt;\ncode</code></pre>"), "unclosed fence keeps its comment line");
});

test("markdown: 有序列表起始编号 → <ol start>（T5.0 修复轮 Nit）", () => {
  const html = renderMarkdown("3. 甲\n4. 乙");
  assert.ok(html.includes('<ol start="3">'));
  assert.ok(html.includes("<li>甲</li>"));
  assert.ok(html.includes("<li>乙</li>"));
  assert.ok(renderMarkdown("3) 甲\n4) 乙").includes('<ol start="3">'), "paren markers get start too");
  assert.ok(!renderMarkdown("1. 甲\n2. 乙").includes("start="), "start=1 is omitted");
});

test("markdown: 输出只含白名单标签", () => {
  const html = renderMarkdown([
    "# 标题",
    "",
    "段落 `code` **b** *e* ~~d~~ [链](https://a.b) <https://c.d> ![图](x.png)",
    "",
    "- 项",
    "  - 嵌套",
    "",
    "1. 序",
    "",
    "> 引用",
    "",
    "| a | b |",
    "|---|---|",
    "| 1 | 2 |",
    "",
    "```",
    "fence",
    "```",
    "",
    "---",
  ].join("\n"));
  const allowed = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "ul", "ol", "li", "strong", "em", "code", "pre", "blockquote", "hr", "a", "table", "thead", "tbody", "tr", "th", "td", "del", "br", "span"]);
  for (const m of html.matchAll(/<\/?([a-z][a-z0-9]*)/g)) {
    assert.ok(allowed.has(m[1]), `unexpected tag <${m[1]}> in output`);
  }
});

test("markdown: 不认识的写法当普通段落文字输出", () => {
  const html = renderMarkdown("definition\n:   术语定义的写法不是标题也不是列表");
  assert.ok(html.includes("<p>definition\n:   术语定义的写法不是标题也不是列表</p>"));
});

test("markdown: 任何输入都不抛错且返回字符串", () => {
  for (const input of [null, undefined, 123, {}, ["x"], "", "   ", "\u0000", "<!--", "**", "~~", "```", "  \n  "]) {
    const out = renderMarkdown(input);
    assert.equal(typeof out, "string");
  }
});

test("markdown: BOM 输入——BOM 不出现在输出、front matter 照常剥离、标题照常渲染", () => {
  // BOM 紧接 front matter。
  const fm = renderMarkdown("\uFEFF---\nname: demo\n---\n\n正文一段");
  assert.equal(fm, "<p>正文一段</p>");
  assert.ok(!fm.includes("\uFEFF"), "BOM must not leak into the output");
  // BOM 紧接标题。
  const heading = renderMarkdown("\uFEFF# 标题一");
  assert.equal(heading, "<h1>标题一</h1>");
  assert.ok(!heading.includes("\uFEFF"));
});

// ---------------------------------------------------------------------------
// 2. 安全：裸 HTML 当文字、危险链接降级、转义
// ---------------------------------------------------------------------------

test("markdown 安全: <script> 与 <img onerror> 当文字显示，不透传标签", () => {
  const html = renderMarkdown("前 <script>alert(1)</script> 中 <img src=x onerror=alert(1)> 后");
  assert.ok(!html.includes("<script"), "no raw <script tag may appear");
  assert.ok(!html.includes("<img"), "no raw <img tag may appear");
  assert.ok(!/<[a-z][^>]*\sonerror/i.test(html), "onerror must never appear as an attribute");
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"), "raw HTML is shown as escaped text");
});

test("markdown 安全: javascript:/data: 链接不进 href；& < > 被转义", () => {
  const html = renderMarkdown("[x](javascript:alert(1)) 与 [y](data:text/html,zzz) 与 A & B < C > D");
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(!html.includes('href="data:'));
  assert.ok(html.includes("x (javascript:alert(1))"));
  assert.ok(html.includes("y (data:text/html,zzz)"));
  assert.ok(html.includes("A &amp; B &lt; C &gt; D"));
});

// ---------------------------------------------------------------------------
// 3. 用引擎自己的 skill/SKILL.md 渲染
// ---------------------------------------------------------------------------

test("markdown: 引擎自身 SKILL.md 渲染——front matter 剥离、## 成为 <h2>、代码块原样进 <pre>", async () => {
  const md = await readFile(join(REPO_ROOT, "skill/SKILL.md"), "utf-8");
  const html = renderMarkdown(md);
  assert.equal(typeof html, "string");
  assert.ok(!html.includes("name: paintskills"), "front matter must be stripped");
  assert.ok(html.includes("<h2>Non-Negotiable Ground Rules</h2>"), "first ## heading renders as <h2>");
  assert.ok(
    html.includes('<pre><code class="language-bash">npx paintskills scan &lt;target-skill-dir&gt; -o ./.paintskills</code></pre>'),
    "the scan command appears verbatim inside <pre>"
  );
});

// ---------------------------------------------------------------------------
// 4. import-design 不带 --source：与基线现值逐字段一致
// ---------------------------------------------------------------------------

test("import-design 无 --source: doc 四键与 note 与基线现值一致", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t50-nosource-"));
  try {
    const { designRoot, seed } = await stageFixture(tmp);
    const res = await importDesignSkill({ irPath: join(seed, "skill-ir.json"), designRoot, id: "alpha-design", outDir: join(tmp, "out") });
    const ir = JSON.parse(await readFile(res.irPath, "utf-8"));
    // 现值固定：在基线 d2a75a0 上对同一夹具跑 import-design 得到（见交付说明）。
    assert.deepEqual(ir.doc, {
      title: "Agent Skill: 批量演示甲 & 演示",
      description: '原文描述 "quoted" 描述',
      fetched_at: "2026-12-08T00:00:00Z",
      html: "<h2>Step</h2><p>cached &amp; body</p>",
    });
    assert.equal(
      ir.disclosure.imported_from.note,
      "本页原文来自 design 的 skills.sh 缓存（HTML），用于展示而非行级溯源；flow/catalog 由人工或 AI 依据原文整理。"
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 5. 带 --source：原文条由目标 SKILL.md 渲染，其余合并逻辑不动
// ---------------------------------------------------------------------------

test("import-design --source: doc 渲染自目标 SKILL.md，note 按契约改写，手写字段不动，live-case 照常导出", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t50-source-"));
  try {
    const { designRoot, seed, sourceDir, seedIr } = await stageFixture(tmp);
    const res = await importDesignSkill({
      irPath: join(seed, "skill-ir.json"),
      designRoot,
      id: "alpha-design",
      outDir: join(tmp, "out"),
      sourceDir,
    });
    const ir = JSON.parse(await readFile(res.irPath, "utf-8"));

    // doc 四键：title/description 来自 front matter，fetched_at 为空，html 是渲染结果。
    assert.equal(ir.doc.title, "source-skill-name");
    assert.equal(ir.doc.description, "带引号的目标描述");
    assert.equal(ir.doc.fetched_at, "");
    assert.ok(ir.doc.html.includes("<h2>目标版本标题</h2>"), "doc.html renders the target file's heading");
    assert.ok(ir.doc.html.includes("缓存里没有这一句"), "doc.html comes from the target file");
    assert.ok(!ir.doc.html.includes("cached &amp; body"), "design cache html must not be used");
    assert.ok(ir.doc.html.includes('<pre><code class="language-bash">npx demo --from-source</code></pre>'));

    // note = 第 1.3 条文本（缓存日期取 skill.doc.fetchedAt 的日期部分）。
    assert.equal(
      ir.disclosure.imported_from.note,
      "本页原文条由目标技能目录的 SKILL.md 渲染而来（用于展示而非行级溯源）；design 的 skills.sh 缓存（抓取于 2026-12-08）未用于原文条。flow/catalog 依据目标目录的文件整理。"
    );

    // 手写字段未被改动：overview.lead（fillIfEmpty 不覆盖）、related / flow 原样。
    const seedJson = JSON.parse(seedIr);
    assert.equal(ir.overview.lead, seedJson.overview.lead);
    assert.deepEqual(ir.related, seedJson.related);
    assert.deepEqual(ir.flow, seedJson.flow);

    // live-case.json 照常导出。
    assert.ok(res.casePath, "live-case.json written");
    const lc = JSON.parse(await readFile(res.casePath, "utf-8"));
    assert.equal(lc.schema_version, "1.1");
    assert.equal(lc.assets_mode, "external");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("import-design --source: front matter 没有 name 时 title 用 design 技能名，没有 description 时为空串；缓存无日期时 note 省略抓取日期", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t50-fallback-"));
  try {
    const { designRoot, seed } = await stageFixture(tmp, {
      skill: { ...FIXTURE_SKILL, doc: undefined },
      sourceMd: "## 无 front matter 的目标\n\n正文。",
    });
    const res = await importDesignSkill({
      irPath: join(seed, "skill-ir.json"),
      designRoot,
      id: "alpha-design",
      outDir: join(tmp, "out"),
      sourceDir: join(tmp, "target-skill"),
    });
    const ir = JSON.parse(await readFile(res.irPath, "utf-8"));
    assert.equal(ir.doc.title, "批量演示甲", "title falls back to the design skill name");
    assert.equal(ir.doc.description, "", "description falls back to empty string");
    assert.ok(ir.doc.html.includes("<h2>无 front matter 的目标</h2>"));
    assert.equal(
      ir.disclosure.imported_from.note,
      "本页原文条由目标技能目录的 SKILL.md 渲染而来（用于展示而非行级溯源）；design 的 skills.sh 缓存未用于原文条。flow/catalog 依据目标目录的文件整理。"
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("import-design --source: 目标 SKILL.md 以 BOM 开头、CRLF 行尾时 title/description 仍取到 front matter（T5.0 修复轮）", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t50-bom-"));
  try {
    // BOM 与 CRLF 一起给：读取层自己的 BOM 剥离与行尾归一化各自都必须成立，front matter 才剥得掉。
    const { designRoot, seed } = await stageFixture(tmp, { sourceMd: "\uFEFF" + SOURCE_SKILL_MD.replace(/\n/g, "\r\n") });
    const res = await importDesignSkill({
      irPath: join(seed, "skill-ir.json"),
      designRoot,
      id: "alpha-design",
      outDir: join(tmp, "out"),
      sourceDir: join(tmp, "target-skill"),
    });
    const ir = JSON.parse(await readFile(res.irPath, "utf-8"));
    assert.equal(ir.doc.title, "source-skill-name", "front matter name must survive a leading BOM");
    assert.equal(ir.doc.description, "带引号的目标描述", "front matter description must survive a leading BOM");
    assert.ok(!ir.doc.html.includes("\uFEFF"), "no BOM may leak into the rendered html");
    assert.ok(ir.doc.html.includes("<h2>目标版本标题</h2>"), "front matter is stripped despite the BOM");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 6. --source 指向没有 SKILL.md 的目录：退出码 1，不写任何输出文件
// ---------------------------------------------------------------------------

test("import-design --source 缺 SKILL.md: 退出码 1、stderr 报错、IR 与 live-case 均保持原样", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t50-missing-"));
  try {
    const { designRoot, seed } = await stageFixture(tmp);
    const emptyDir = join(tmp, "empty-dir");
    await mkdir(emptyDir, { recursive: true });

    const before = await readFile(join(seed, "skill-ir.json"), "utf-8");
    const res = spawnSync(process.execPath, [
      BIN,
      "import-design", join(seed, "skill-ir.json"),
      "--design", designRoot,
      "--id", "alpha-design",
      "--source", emptyDir,
    ], { encoding: "utf-8" });
    assert.equal(res.status, 1, `must exit 1:\nstdout=${res.stdout}\nstderr=${res.stderr}`);
    assert.ok(res.stderr.includes("--source: no SKILL.md"), `stderr must name the problem: ${res.stderr}`);
    assert.ok(res.stderr.includes(emptyDir));
    assert.equal(await readFile(join(seed, "skill-ir.json"), "utf-8"), before, "IR file must stay byte-identical");
    assert.equal(existsSync(join(seed, "live-case.json")), false, "no live-case.json may appear");
    assert.equal(existsSync(join(seed, "assets")), false, "no assets dir may appear");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 7. 幂等：同一命令连跑两次，IR 与 live-case 逐字节相同
// ---------------------------------------------------------------------------

test("import-design --source 幂等: 同一命令连跑两次输出逐字节相同", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t50-idem-"));
  try {
    const { designRoot, seed, sourceDir } = await stageFixture(tmp);
    const args = {
      irPath: join(seed, "skill-ir.json"),
      designRoot,
      id: "alpha-design",
      outDir: join(tmp, "out"),
      sourceDir,
    };
    const a = await importDesignSkill(args);
    const ir1 = await readFile(a.irPath, "utf-8");
    const lc1 = await readFile(a.casePath, "utf-8");
    const b = await importDesignSkill(args);
    const ir2 = await readFile(b.irPath, "utf-8");
    const lc2 = await readFile(b.casePath, "utf-8");
    assert.equal(ir1, ir2, "IR must be byte-identical across runs");
    assert.equal(lc1, lc2, "live-case must be byte-identical across runs");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 8. 帮助文本
// ---------------------------------------------------------------------------

test("CLI --help 列出 import-design、gallery 与 --source", () => {
  const res = spawnSync(process.execPath, [BIN, "--help"], { encoding: "utf-8" });
  assert.equal(res.status, 0);
  assert.ok(res.stdout.includes("import-design"), "help lists import-design");
  assert.ok(res.stdout.includes("gallery"), "help lists gallery");
  assert.ok(res.stdout.includes("--source"), "help documents --source");
});
