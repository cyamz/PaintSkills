import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, basename } from "node:path";
import vm from "node:vm";
import { buildSkillHtml } from "../src/builder.mjs";
import { buildTemplatesPage } from "../src/templates-page.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const RENDERER_DIR = join(REPO_ROOT, "renderer");
const FIXTURES = join(REPO_ROOT, "test/fixtures/t2.3a");
const THEMES_MARKER = "[hidden] { display: none !important; }";
const APP_MARKER = "initPaintSkillsApp";
const MODULE_MARKER = "PaintSkills Presets — the template gallery module";
const CSS_MARKER = ".pz-root {";
const PLACEHOLDERS = ["{{TITLE}}", "{{THEME}}", "{{HOME_HREF}}", "{{HOME_LABEL}}", "{{CSS}}", "{{JS}}", "{{DATA_JSON}}"];
const WIREFRAMES = ["split_hero", "editorial_grid", "poster_center", "cards_3col", "timeline", "matrix"];

const source = async (name) => readFile(join(RENDERER_DIR, name), "utf-8");
const count = (haystack, needle) => haystack.split(needle).length - 1;
const fixture = async (kind) => JSON.parse(await readFile(join(FIXTURES, kind, "skill-ir.json"), "utf-8"));

// The pure helpers live in a classic script. Run it in THIS realm (so the arrays and objects it
// returns compare cleanly) with a bare `window` object to catch the registration; nothing touches a
// document at load time — mount() / mountStandalone() need one and are not called here.
async function loadPresets() {
  const win = { navigator: {} };
  vm.runInThisContext(`(function (window) {\n${await source("presets.js")}\n})`, { filename: "presets.js" })(win);
  return win.PaintPresets;
}

async function withTmp(prefix, fn) {
  const tmp = await mkdtemp(join(tmpdir(), `ps-t23a-${prefix}-`));
  try {
    return await fn(tmp);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

async function buildFixture(tmp, kind, name = `${kind}.html`, extra = {}) {
  const built = await buildSkillHtml({ irPath: join(FIXTURES, kind, "skill-ir.json"), outPath: join(tmp, name), ...extra });
  return { built, html: await readFile(built.outPath, "utf-8") };
}

// ---- the pages the builder produces ---------------------------------------------------------------------------

test("Built page carries the presets module: script before app.js (after the case stage), stylesheet after themes.css", async () => {
  await withTmp("order", async (tmp) => {
    const { html } = await buildFixture(tmp, "theme");
    const idx = (s) => html.indexOf(s);
    assert.ok(idx(THEMES_MARKER) > -1, "themes.css is in the page");
    assert.ok(idx(CSS_MARKER) > idx(THEMES_MARKER), "presets.css must follow themes.css");
    assert.ok(idx(MODULE_MARKER) > -1 && idx(MODULE_MARKER) < idx(APP_MARKER), "presets.js must precede app.js");
    assert.ok(idx("PaintSkills Case Stage") > -1 && idx("PaintSkills Case Stage") < idx(MODULE_MARKER), "…and follow case-stage.js");
    assert.ok(html.includes("window.PaintPresets.mount(host"), "host still mounts the module through the W2 contract");
    // Only a closing tag can end the bundle early; the module must never write one. Three script
    // elements since T2.1 put a theme-memory snippet into <head>: snippet, data, bundle.
    assert.equal(count(html, "</script>"), 3, "no stray </script> inside the bundle");
    assert.ok(!/<\/?script/i.test(await source("presets.js")), "presets.js never spells out a script tag (not even in a comment)");
    assert.ok(!/<!--/.test(await source("presets.js")), "presets.js never opens an HTML comment (it would change how the parser reads the bundle)");
  });
});

test("presets.css is scoped: every selector carries the pz- namespace, no literal colour, and nothing else uses pz-", async () => {
  const css = await source("presets.css");
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const preludes = [...stripped.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((p) => p && !p.startsWith("@"));
  assert.ok(preludes.length > 40, `expected a full stylesheet, found ${preludes.length} rule preludes`);
  for (const prelude of preludes) {
    // :where(a, b, c) holds a list of its own — its commas are not selector separators.
    for (const selector of prelude.replace(/:where\([^)]*\)/g, ":where()").split(",")) {
      assert.match(selector.trim(), /^\.pz-[\w-]+/, `selector outside the pz- namespace: ${selector.trim()}`);
    }
  }
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(stripped), "no HEX colour literal in presets.css");
  assert.ok(!/\brgba?\(|\bhsla?\(/.test(stripped), "no rgb()/hsl() colour literal in presets.css");
  for (const redeclaration of ["--pz-accent-ink", "--pz-danger-ink"]) {
    // The plain token line comes first so a browser without color-mix() still gets a colour.
    const first = stripped.indexOf(`${redeclaration}: var(--`);
    const mixed = stripped.indexOf(`${redeclaration}: color-mix(`);
    assert.ok(first > -1 && mixed > first, `${redeclaration}: plain fallback must precede the color-mix() line`);
  }
  for (const file of ["shell.html", "app.js", "themes.css", "case-stage.js", "case-stage.css"]) {
    assert.ok(!(await source(file)).includes("pz-"), `${file} must not use the pz- namespace`);
  }
  for (const file of ["presets.js", "presets.css", "templates-shell.html"]) {
    assert.ok(!(await source(file)).includes("cs-"), `${file} must not use the cs- namespace`);
  }
});

test("templates-shell.html: exactly the seven frozen placeholders, each once; bootstrap mounts the standalone gallery", async () => {
  const shell = await source("templates-shell.html");
  const found = [...shell.matchAll(/\{\{[A-Z_]+\}\}/g)].map((m) => m[0]).sort();
  assert.deepEqual(found, [...PLACEHOLDERS].sort(), "the shell uses exactly the frozen placeholder set, each once");
  assert.ok(shell.includes('<html lang="zh-CN" data-theme="{{THEME}}">'), "theme goes on the root element");
  assert.ok(shell.includes('<a class="btn home-btn" href="{{HOME_HREF}}">{{HOME_LABEL}}</a>'), "back link: address and label straight from the build");
  assert.ok(shell.includes('<div class="theme-switcher pz-themes" id="pzThemes"'), "a container for the theme switcher the shell hands over");
  assert.ok(shell.includes('id="templatesHost"'), "the host the module takes over");
  assert.ok(shell.includes("pz-quiet"), "a quiet fallback line for when the module is absent");
  assert.match(shell, /<script>[\s\S]{0,200}localStorage\.getItem\("paintskills_theme"\)[\s\S]{0,200}catch[\s\S]{0,40}<\/script>\s*<style>\{\{CSS\}\}<\/style>/, "the remembered theme is applied before the stylesheet, inside a try/catch");
  const bootstrap = shell.slice(shell.indexOf("<script>{{JS}}</script>"));
  assert.match(bootstrap, /P\.mountStandalone\(document\.getElementById\("templatesHost"\)/, "bootstrap calls mountStandalone on the host");
  assert.match(bootstrap, /window\.location\.href = page \+ "#case=" \+ encodeURIComponent\(id\)/, "navigate goes back to the detail page and names the case");
  assert.match(bootstrap, /P\.safeUrl\(DATA\.pageHref\)/, "the detail page address passes the module's URL lock before it is navigated to");
  assert.match(bootstrap, /typeof P\.mountStandalone !== "function"\) return;/, "a missing module leaves the quiet line and returns without throwing");
  assert.equal(count(shell, "</script>"), 4, "the shell's own script closers: theme memory, data, module, bootstrap");
});

test("Real hook: over the threshold the builder writes templates.html next to the page, compiled from the real shell", async () => {
  await withTmp("hook", async (tmp) => {
    const { built } = await buildFixture(tmp, "theme", "theme.html", { homeHref: "../home.html", homeLabel: "← 返回「品味与原则」" });
    assert.ok(built.templatesOutPath, "5 items > threshold 4: the standalone page must be produced");
    assert.equal(built.templatesOutPath, join(tmp, "templates.html"));
    const page = await readFile(built.templatesOutPath, "utf-8");
    const idx = (s) => page.indexOf(s);
    assert.ok(idx(THEMES_MARKER) > -1 && idx(CSS_MARKER) > idx(THEMES_MARKER), "themes.css first, then presets.css");
    assert.ok(idx(MODULE_MARKER) > -1, "presets.js is in the page");
    assert.ok(!/\{\{[A-Z_]+\}\}/.test(page), "no placeholder is left unreplaced");
    assert.ok(page.includes('<a class="btn home-btn" href="../home.html">← 返回「品味与原则」</a>'), "home href and label reach the back link");
    assert.ok(page.includes("<title>主题图鉴演示 · 主题图鉴 · PaintSkills</title>"), "title = skill name · tab label · brand");
    const payload = JSON.parse(page.match(/window\.__PAINTSKILLS_DATA__ = ([\s\S]*?);<\/script>/)[1]);
    assert.deepEqual(Object.keys(payload.ir), ["meta", "presets"], "the standalone page only gets meta + presets");
    assert.equal(payload.pageHref, basename(built.outPath), "the back reference names the detail page");
    assert.equal(resolve(built.templatesOutPath, "..", payload.pageHref), built.outPath);
    assert.equal(payload.homeLabel, "← 返回「品味与原则」");
    assert.equal(count(page, "</script>"), 4, "no stray </script> inside the bundled module");
  });
});

test("Hook negative control: at or under the threshold no standalone page is written", async () => {
  await withTmp("nohook", async (tmp) => {
    for (const kind of ["layout", "matrix"]) {
      const { built } = await buildFixture(tmp, kind);
      assert.equal(built.templatesOutPath, null, `${kind}: 6 / 7 items <= 12`);
    }
    assert.ok(!existsSync(join(tmp, "templates.html")));
  });
});

test("The three fixtures are v1.1, one presets kind each, and build with the module in the page", async () => {
  const P = await loadPresets();
  const kinds = { theme: "theme_swatches", layout: "layout_wireframe", matrix: "subskill_matrix" };
  await withTmp("fixtures", async (tmp) => {
    for (const [name, kind] of Object.entries(kinds)) {
      const ir = await fixture(name);
      assert.equal(ir.schema_version, "1.1");
      assert.equal(P.kindOf(ir.presets), kind, `${name} fixture is ${kind}`);
      assert.equal(ir.presets.items.length, { theme: 5, layout: 6, matrix: 7 }[name]);
      const { html } = await buildFixture(tmp, name);
      assert.ok(html.includes("window.PaintPresets.mount(host"), `${name}: host mounts the module`);
    }
  });
});

// ---- readOptional (the T2.3b review's Minor) -------------------------------------------------------------------

test("templates-page: an absent presets.css / presets.js compiles as empty, anything else that breaks the read throws", async () => {
  await withTmp("optional", async (tmp) => {
    const rendererDir = join(tmp, "renderer");
    const outDir = join(tmp, "out");
    await mkdir(rendererDir, { recursive: true });
    await writeFile(join(rendererDir, "templates-shell.html"), '<html><head><style>{{CSS}}</style></head><body><script>{{JS}}</script></body></html>', "utf-8");
    await writeFile(join(rendererDir, "themes.css"), "/* themes */", "utf-8");
    const ir = { meta: { name: "x" }, presets: { kind: "theme_swatches", items: [{ id: "a", name: "A", summary: "s" }] } };
    const call = () => buildTemplatesPage({ ir, theme: "paper", outDir, homeHref: "../index.html", rendererDir });
    // Missing files: both slots are empty and the page is exactly the shell with themes.css in it.
    const absent = await call();
    const compiled = await readFile(absent.outPath, "utf-8");
    assert.equal(compiled, '<html><head><style>/* themes */</style></head><body><script></script></body></html>');
    assert.equal(absent.bytes, Buffer.byteLength(compiled, "utf-8"));
    // A directory where presets.css should be is not "absent": it must fail loudly, not compile an empty slot.
    await mkdir(join(rendererDir, "presets.css"));
    await assert.rejects(call(), (err) => err && err.code !== "ENOENT", "a read error other than ENOENT is rethrown");
  });
});

// ---- pure helpers ---------------------------------------------------------------------------------------------

test("kindOf / cardType: the three v1.1 kinds; v1.0 data without kind is sniffed per item", async () => {
  const P = await loadPresets();
  for (const kind of ["theme_swatches", "layout_wireframe", "subskill_matrix"]) {
    assert.equal(P.kindOf({ kind, items: [{ id: "a" }] }), kind);
    assert.equal(P.cardType({ id: "a" }, kind), kind, "a declared kind decides every card");
  }
  assert.equal(P.kindOf({ items: [{ id: "a" }] }), "mixed", "no kind + items: v1.0, typed per item");
  assert.equal(P.kindOf({ items: [] }), "none");
  assert.equal(P.kindOf(null), "none");
  assert.equal(P.kindOf({ kind: "bogus", items: [{ id: "a" }] }), "mixed", "an unknown kind is treated as absent");
  const type = (item) => P.cardType(item, "mixed");
  assert.equal(type({ swatches: ["#112233"] }), "theme_swatches");
  assert.equal(type({ preview_tokens: { bg: "#FFFFFF" } }), "theme_swatches");
  assert.equal(type({ wireframe: "timeline" }), "layout_wireframe");
  assert.equal(type({ command: "/x y" }), "subskill_matrix");
  assert.equal(type({ thumb: "a.png" }), "plain", "a bare thumbnail is a plain card");
  assert.equal(type({ name: "n", summary: "s" }), "plain");
  assert.ok(!P.cardHtml({ id: "p", name: "p", summary: "s" }, "mixed", {}).includes("pz-stage"), "a plain v1.0 card has no empty sample frame");
  assert.ok(P.cardHtml({ id: "p", name: "p", summary: "s", thumb: "assets/a.png" }, "mixed", {}).includes("pz-stage-thumb"), "…but shows a thumbnail when there is one");
});

test("groupItems: declared order first, groups met but not declared after, 其他 always last, empty groups skipped", async () => {
  const P = await loadPresets();
  const it = (id, group) => (group === undefined ? { id } : { id, group });
  const presets = { filter_groups: ["创建", "初始化", "打磨", "其他"] };
  const groups = P.groupItems([it("a", "打磨"), it("b", "创建"), it("c"), it("d", "评审"), it("e", "创建"), it("f", "其他"), it("g", "   "), it("h", "初始化")], presets);
  assert.deepEqual(groups.map((g) => g.name), ["创建", "初始化", "打磨", "评审", "其他"]);
  assert.deepEqual(groups.map((g) => g.items.map((x) => x.id)), [["b", "e"], ["h"], ["a"], ["d"], ["c", "f", "g"]], "item order inside a group is the data order; ungrouped and the declared 其他 merge");
  assert.deepEqual(P.groupItems([it("a")], {}), [{ name: "其他", items: [{ id: "a" }] }], "no filter_groups at all (v1.0)");
  assert.deepEqual(P.groupItems([], { filter_groups: ["x"] }), []);
  // A group named after an Object.prototype key is still just a name (review finding: a plain
  // object as the map threw on "constructor" and invented a phantom group for a declared "__proto__").
  const hostile = P.groupItems([it("a", "constructor"), it("b", "__proto__"), it("c", "constructor"), it("d")], { filter_groups: ["__proto__", "constructor", "toString"] });
  assert.deepEqual(hostile.map((g) => [g.name, g.items.map((x) => x.id)]), [["__proto__", ["b"]], ["constructor", ["a", "c"]], ["其他", ["d"]]], "declared-but-unmet toString is skipped, no phantom group");
  assert.deepEqual(Object.getPrototypeOf(hostile[1].items), Array.prototype);
});

test("searchItems: space-separated words are ANDed over name / summary / group / command / prompt_tpl / id / tags", async () => {
  const P = await loadPresets();
  const items = [
    { id: "swiss", name: "瑞士网格期刊", summary: "黑白红三色的国际主义风格", group: "浅色印刷", tags: ["网格"], prompt_tpl: "请用「瑞士网格期刊」排版" },
    { id: "critique", name: "评审", summary: "List problems by severity", group: "评审与打磨", command: "/studio critique", tags: ["只读"] },
    { id: "night", name: "深空夜航", summary: "适合监控面板", group: "深色科技", tags: ["数据", "面板"] },
  ];
  const ids = (q) => P.searchItems(items, q).map((x) => x.id);
  assert.deepEqual(ids(""), ["swiss", "critique", "night"], "an empty query shows everything");
  assert.deepEqual(ids("   "), ["swiss", "critique", "night"]);
  assert.deepEqual(ids("网格"), ["swiss"], "matches name and tags");
  assert.deepEqual(ids("SEVERITY"), ["critique"], "case-insensitive");
  assert.deepEqual(ids("/studio"), ["critique"], "matches the command");
  assert.deepEqual(ids("排版"), ["swiss"], "matches prompt_tpl");
  assert.deepEqual(ids("深色"), ["night"], "matches group and tags");
  assert.deepEqual(ids("night"), ["night"], "matches id");
  assert.deepEqual(ids("评审"), ["critique"], "matches name or group");
  assert.deepEqual(ids("网格 浅色"), ["swiss"], "both words must appear");
  assert.deepEqual(ids("网格 深色"), [], "AND, not OR");
  assert.deepEqual(ids("网格   浅色  "), ["swiss"], "extra whitespace between words is ignored");
  assert.deepEqual(ids("不存在"), []);
});

test("pickFeatured: one card per group per round in group order, so every group is represented before a second card", async () => {
  const P = await loadPresets();
  const mk = (group, n) => Array.from({ length: n }, (_, i) => ({ id: `${group}${i + 1}`, group }));
  const items = [...mk("a", 6), ...mk("b", 8), ...mk("c", 4)];
  const presets = { filter_groups: ["a", "b", "c"] };
  const pick = (max) => P.pickFeatured(items, presets, max).map((x) => x.id);
  assert.deepEqual(pick(8), ["a1", "b1", "c1", "a2", "b2", "c2", "a3", "b3"], "round-robin across groups, capped at 8");
  assert.deepEqual(pick(2), ["a1", "b1"]);
  assert.deepEqual(pick(0), []);
  assert.deepEqual(P.pickFeatured(items, presets).length, 8, "the default cap is 8");
  assert.deepEqual(pick(50), items.map((x) => x.id).sort((x, y) => Number(x[1]) - Number(y[1]) || x.localeCompare(y)), "a cap above the count returns every item");
  // More groups than the cap: the first groups in order get the slots, one each.
  assert.deepEqual(P.pickFeatured([...mk("a", 2), ...mk("b", 2), ...mk("c", 2)], presets, 2).map((x) => x.id), ["a1", "b1"]);
  // Items with no group all sit in 其他 together.
  assert.deepEqual(P.pickFeatured([{ id: "x" }, { id: "y" }], {}, 8).map((i) => i.id), ["x", "y"]);
});

test("wireframeSvg: six distinct monochrome skeletons with numeric attributes only; an unknown id draws nothing", async () => {
  const P = await loadPresets();
  const svgs = WIREFRAMES.map((id) => P.wireframeSvg(id));
  for (const [i, svg] of svgs.entries()) {
    assert.match(svg, /^<svg class="pz-wire-svg" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid meet" role="img" aria-label="版式线框：[^"<>]+">/, `${WIREFRAMES[i]}: the wrapper`);
    assert.ok(svg.endsWith("</svg>") && svg.length > 600, `${WIREFRAMES[i]}: a real drawing, not a token`);
    assert.ok(/currentColor/.test(svg), `${WIREFRAMES[i]}: coloured by currentColor only`);
    assert.ok(!/#|rgb\(|url\(|style=|<text|<script|<foreignObject|href/i.test(svg), `${WIREFRAMES[i]}: no colour, no style, no text, nothing that can carry data`);
    // Every attribute is one of the fixed drawing attributes with a numeric / keyword value; a path
    // is only moves, verticals, horizontals and a close, with numbers.
    for (const [, name, value] of svg.matchAll(/([\w-]+)="([^"]*)"/g)) {
      const wrapper = ["class", "viewBox", "preserveAspectRatio", "role", "aria-label"].includes(name);
      const numeric = /^[-\d.\s]+$|^(currentColor|none|xMidYMid meet|4 3)$/.test(value);
      assert.ok(wrapper || numeric || (name === "d" && /^[Mvhz][\d.\sMvhz-]*$/.test(value)), `${WIREFRAMES[i]}: unexpected attribute ${name}="${value}"`);
    }
  }
  assert.equal(new Set(svgs).size, WIREFRAMES.length, "each enum has its own skeleton");
  for (const bad of ["", "hero", "split-hero", "SPLIT_HERO", "__proto__", "constructor", null, undefined, {}, ["timeline"]]) {
    assert.equal(P.wireframeSvg(bad), "", `unknown id ${JSON.stringify(bad)} draws nothing`);
  }
});

test("previewTokens: only HEX colours and a plain length reach the page; a malformed value drops the sample", async () => {
  const P = await loadPresets();
  const full = { bg: "#F5EFE6", surface: "#FFFFFF", ink: "#2B2622", muted: "#6B625A", accent: "#8A2E1F", border: "#D9CFC0", radius: "6px" };
  assert.deepEqual(P.previewTokens({ preview_tokens: full }), full);
  assert.equal(P.previewTokens({ preview_tokens: { bg: "#fff", ink: "#11223344", radius: "2rem" } }).radius, "2rem", "3- and 8-digit HEX pass (the schema's hexColor), units are kept");
  assert.deepEqual(
    { ...P.previewTokens({ preview_tokens: { bg: "#FFFFFF", ink: "#000000", radius: "4" } }) },
    { bg: "#FFFFFF", ink: "#000000", surface: "#FFFFFF", muted: "#000000", border: "#000000", accent: "#000000", radius: "4px" },
    "absent optional keys fall back to bg / ink; a unitless radius becomes px",
  );
  assert.equal(P.previewTokens({ preview_tokens: { bg: "#FFFFFF", ink: "#000000" } }).radius, "0px", "no radius: square corners");
  assert.equal(P.previewTokens({}), null, "no preview_tokens: no sample");
  assert.equal(P.previewTokens({ preview_tokens: "red" }), null);
  const dropped = [
    { ...full, accent: "red" }, { ...full, bg: "url(javascript:alert(1))" }, { ...full, ink: "#000;}" }, { ...full, muted: "rgb(0 0 0 / 50%)" },
    { ...full, surface: " expression(alert(1))" }, { ...full, border: "#GGGGGG" }, { ...full, radius: "6px; background:url(x)" },
    { ...full, radius: "calc(1px + 2px)" }, { ...full, radius: "-4px" }, { ...full, radius: "var(--x)" },
    { ...full, bg: "" }, { ...full, bg: null }, { ink: "#000000" }, { bg: "#FFFFFF" }, { bg: "#FFFFFF; color:red", ink: "#000" },
  ];
  for (const tokens of dropped) assert.equal(P.previewTokens({ preview_tokens: tokens }), null, `must drop: ${JSON.stringify(tokens)}`);
  assert.deepEqual(P.swatchesOf({ swatches: ["#FFFFFF", "#abc", "#112233", "red", "#12345", "#44556677", "", " #abcdef "] }), ["#FFFFFF", "#abc", "#112233", "#44556677", "#abcdef"], "swatches keep HEX only (and no duplicates)");
  assert.deepEqual(P.swatchesOf({ swatches: "nope" }), []);
});

test("cardHtml: every piece of data is escaped, URLs pass the lock, actions appear only when they have something to do", async () => {
  const P = await loadPresets();
  const hostile = {
    id: 'x"1', name: '<img onerror=alert(1)>主题', summary: 'a "quote" & <b>bold</b>', tags: ['<script>x</script>', '16:9'],
    prompt_tpl: 'say "hi" & <bye>', href: 'javascript:alert(1)', command: '/cmd "<x>"',
    source_ref: { file: 'themes/a"b.md', lines: [3, 9] },
  };
  for (const kind of ["theme_swatches", "layout_wireframe", "subskill_matrix", "mixed"]) {
    const html = P.cardHtml(hostile, kind, {});
    assert.ok(!/<img onerror|<script>|<b>|<x>/.test(html), `${kind}: no raw markup from the data`);
    assert.ok(html.includes("&lt;img onerror=alert(1)&gt;主题"), `${kind}: the name is escaped`);
    assert.ok(html.includes("a &quot;quote&quot; &amp; &lt;b&gt;bold&lt;/b&gt;"), `${kind}: the summary is escaped`);
    assert.ok(html.includes('themes/a&quot;b.md · L3–9'), `${kind}: the source line is file + range, escaped`);
    assert.ok(html.includes('class="pz-tag is-ratio">16:9</span>'), `${kind}: a ratio tag is recognised`);
    if (kind !== "subskill_matrix" && kind !== "mixed") {
      assert.ok(html.includes('data-pz-copy="say &quot;hi&quot; &amp; &lt;bye&gt;"'), `${kind}: the copy payload is escaped inside its attribute`);
    }
  }
  const cmd = P.cardHtml(hostile, "subskill_matrix", {});
  assert.ok(cmd.includes('data-pz-copy="/cmd &quot;&lt;x&gt;&quot;"'), "the command copy payload is escaped");
  assert.ok(!cmd.includes("打开独立说明书"), "a javascript: href never becomes a link");
  assert.ok(!P.cardHtml({ ...hostile, href: '" onclick="alert(4)' }, "subskill_matrix", {}).includes("<a "), "an address carrying a quote is refused before it can become a link");
  assert.ok(cmd.includes("/cmd &quot;&lt;x&gt;&quot;") && cmd.includes("可单用"), "the command is escaped; standalone_usable defaults to true");
  const chained = P.cardHtml({ id: "c", name: "n", summary: "s", command: "/c", standalone_usable: false, href: "../ok/index.html" }, "subskill_matrix", {});
  assert.ok(chained.includes("is-chained") && chained.includes("建议串联"), "shape + text, not colour alone");
  assert.ok(chained.includes('href="../ok/index.html" target="_blank" rel="noopener noreferrer"'), "a relative href opens in a new tab, noopener");
  assert.equal(P.srcLine({}), "");
  assert.equal(P.srcLine({ source_ref: { file: "a.md", lines: [12, 12] } }), "a.md · L12–12");
  assert.equal(P.srcLine({ source_ref: { file: " a.md ", lines: [7] } }), "a.md · L7");
  assert.equal(P.srcLine({ source_ref: { lines: [7, 9] } }), "", "no file: no source line");

  // Layout card: the case link needs both a case id and a navigate() to call.
  const poster = { id: "p", name: "居中海报", summary: "s", thumb: "assets/p.svg", case_id: "poster run" };
  const withNav = P.cardHtml(poster, "layout_wireframe", { navigate() {} });
  assert.ok(withNav.includes('href="#tab=case&amp;case=poster%20run" data-pz-case="poster run"') && withNav.includes("看此模板实跑 →"), "with navigate(): the link is offered, as the host's documented deep link (& escaped in the attribute)");
  assert.ok(!P.cardHtml(poster, "layout_wireframe", {}).includes("看此模板实跑"), "without navigate(): no dead link");
  assert.ok(withNav.includes('src="assets/p.svg"') && withNav.includes('loading="lazy"') && withNav.includes("pz-stage-thumb"), "a real sample, lazy, with the zoom hook");
  assert.ok(P.cardHtml({ ...poster, wireframe: "timeline" }, "layout_wireframe", {}).includes('class="pz-stage pz-stage-thumb" data-pz-fallback="timeline"'), "a sample that also names a wireframe keeps it as the fallback for a failed load");
  assert.ok(P.cardHtml({ ...poster, wireframe: ["timeline"] }, "layout_wireframe", {}).includes("pz-stage-thumb") && !P.cardHtml({ ...poster, wireframe: ["timeline"] }, "layout_wireframe", {}).includes("data-pz-fallback"), "only a real wireframe id becomes a fallback");
  assert.ok(P.cardHtml({ id: "w", name: "w", summary: "s", wireframe: "matrix" }, "layout_wireframe", {}).includes('data-pz-wire="matrix"'), "no thumb: the wireframe id is named on the stage");
  assert.ok(P.cardHtml({ id: "e", name: "e", summary: "s" }, "layout_wireframe", {}).includes("未提供样图"), "neither: a quiet placeholder, never an empty frame");
  for (const bad of ["javascript:alert(1)", "//evil.example/x.png", "\\\\/\\\\/evil.example/x.png", "/assets/x.png"]) {
    assert.ok(!P.cardHtml({ ...poster, thumb: bad }, "layout_wireframe", { navigate() {} }).includes("src="), `thumb ${JSON.stringify(bad)} is refused`);
  }
  assert.ok(P.cardHtml({ ...poster, thumb: "data:image/svg+xml,%3Csvg%3E" }, "layout_wireframe", {}).includes('src="data:image/svg+xml,%3Csvg%3E"'), "a data:image/ sample passes");
  assert.ok(P.cardHtml({ id: "t", name: "t", summary: "s", prompt_tpl: "用这个" }, "layout_wireframe", {}).includes("复制触发指令"));
  assert.ok(P.cardHtml({ id: "t", name: "t", summary: "s", prompt_tpl: "用这个" }, "theme_swatches", {}).includes("复制此主题指令"), "theme cards say 复制此主题指令");
  assert.ok(!P.cardHtml({ id: "t", name: "t", summary: "s" }, "theme_swatches", {}).includes("data-pz-copy"), "no prompt_tpl: no copy button");
});

test("safeUrl: the same fail-closed lock as case-stage.js — nothing the URL parser would send to another origin passes", async () => {
  const P = await loadPresets();
  const BS = "\\";
  const refused = ["javascript:alert(1)", "java\tscript:alert(1)", "vbscript:x", "data:text/html,<b>", "blob:https://x", "file:///C:/x", "ftp://x/y", "//evil.example/x.png",
    `${BS}${BS}host${BS}share${BS}x.png`, `${BS}/${BS}/evil.example/x.png`, `/${BS}/evil.example/x.png`, `${BS}x.png`, "/assets/x.png", "a\u0000b.png", "", "  ",
    '" onclick="alert(4)', "a\"b.html", "a<b.html", "a>b.html", "a`b.html", " <script>.html"];
  for (const u of refused) assert.equal(P.safeUrl(u), "", `must be refused: ${JSON.stringify(u)}`);
  const allowed = ["assets/hero.png", "./a/b.png", "../x/y.png", `a${BS}b.png`, "https://e.com/x.png", "HTTP://e.com", "mailto:a@b.c", "page.html#top", "a b.png"];
  for (const u of allowed) assert.equal(P.safeUrl(u), u, `must pass: ${JSON.stringify(u)}`);
  // Property: for every short prefix of / \ . : in front of a foreign host, if the WHATWG parser
  // resolves the string to another origin, the lock refuses it.
  const base = new URL("https://base.example/dir/page.html");
  let foreign = 0;
  const walk = (prefix, depth) => {
    for (const tail of ["evil.example/x.png", "/evil.example/x.png", `${BS}evil.example${BS}x.png`]) {
      const s = prefix + tail;
      let url = null;
      try { url = new URL(s, base); } catch { url = null; }
      if (url && url.origin !== base.origin) {
        foreign++;
        assert.equal(P.safeUrl(s), "", `foreign-bound input passed: ${JSON.stringify(s)} -> ${url.href}`);
      }
    }
    if (depth) for (const piece of ["/", BS, ".", ":", "a", "//", `${BS}${BS}`]) walk(prefix + piece, depth - 1);
  };
  walk("", 3);
  assert.ok(foreign > 150, `the property check actually exercised foreign-bound inputs (${foreign})`);
});

// ---- mount() / mountStandalone() against a tiny fake DOM ------------------------------------------------------
// The module's only DOM needs are: a root it creates and fills with innerHTML, querySelector(All)
// by attribute or class, classList, setAttribute, addEventListener and appendChild. The fake keeps
// a real element tree for the HTML the module wrote, so a click can be aimed at an actual button.
// It checks the module's own wiring, not a browser: layout, focus and the clipboard stay untested.
function fakeDom() {
  const VOID = new Set(["img", "input", "br", "hr", "meta", "link", "path", "circle", "rect", "line", "polyline", "ellipse", "use"]);
  const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.attributes = {};
      this.listeners = {};
      this.children = [];
      this.parentNode = null;
      this.isConnected = false;
      this._html = "";
      this._text = "";
      this.value = "";
      const set = () => new Set((this.attributes.class || "").split(/\s+/).filter(Boolean));
      const dump = (s) => { this.attributes.class = [...s].join(" "); };
      this.classList = {
        add: (...c) => { const s = set(); c.forEach((x) => s.add(x)); dump(s); },
        remove: (...c) => { const s = set(); c.forEach((x) => s.delete(x)); dump(s); },
        toggle: (c, on) => { const s = set(); const to = on === undefined ? !s.has(c) : Boolean(on); if (to) s.add(c); else s.delete(c); dump(s); return to; },
        contains: (c) => set().has(c),
      };
    }
    setAttribute(k, v) { this.attributes[k] = String(v); }
    getAttribute(k) { return Object.hasOwn(this.attributes, k) ? this.attributes[k] : null; }
    hasAttribute(k) { return Object.hasOwn(this.attributes, k); }
    removeAttribute(k) { delete this.attributes[k]; }
    set className(v) { this.attributes.class = v; }
    get className() { return this.attributes.class || ""; }
    set hidden(v) { if (v) this.attributes.hidden = ""; else delete this.attributes.hidden; }
    get hidden() { return Object.hasOwn(this.attributes, "hidden"); }
    set innerHTML(v) { this._html = String(v); this.children = parse(this._html, this); }
    get innerHTML() { return this._html; }
    set textContent(v) { this._text = String(v); }
    get textContent() { return this._text; }
    appendChild(c) { c.parentNode = this; c.isConnected = this.isConnected; this.children.push(c); return c; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((x) => x !== this); this.isConnected = false; }
    contains(o) { for (let e = o; e; e = e.parentNode) if (e === this) return true; return false; }
    matches(sel) {
      sel = sel.trim();
      const attr = /^\[([^\]=]+)(?:="([^"]*)")?\]$/.exec(sel);
      if (attr) return this.hasAttribute(attr[1]) && (attr[2] === undefined || this.getAttribute(attr[1]) === decode(attr[2]));
      if (sel.startsWith(".")) return this.className.split(/\s+/).includes(sel.slice(1));
      return this.tagName === sel.toUpperCase();
    }
    closest(sels) { for (let e = this; e; e = e.parentNode) if (sels.split(",").some((s) => e.matches(s))) return e; return null; }
    querySelectorAll(sel) {
      const out = [];
      const walk = (e) => { e.children.forEach((c) => { if (c.matches(sel)) out.push(c); walk(c); }); };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    focus() {}
    dispatch(type, init = {}) {
      const target = init.target || this;
      const ev = { target, key: init.key || "", preventDefault() {}, stopPropagation() {} };
      (this.listeners[type] || []).forEach((fn) => fn(ev));
    }
  }
  function parse(html, parent) {
    const root = new El("div");
    root.parentNode = parent;
    // Each element remembers the markup between its own tags, so innerHTML reads back what the module wrote.
    const stack = [{ el: root, start: 0 }];
    const re = /<\/([a-zA-Z0-9]+)\s*>|<([a-zA-Z0-9]+)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
    let m;
    while ((m = re.exec(html))) {
      const top = stack[stack.length - 1];
      if (m[1]) {
        if (stack.length > 1 && top.el.tagName === m[1].toUpperCase()) { top.el._html = html.slice(top.start, m.index); stack.pop(); }
        continue;
      }
      const el = new El(m[2]);
      const body = m[3];
      const ar = /([a-zA-Z0-9-]+)(?:="([^"]*)")?/g;
      let a;
      while ((a = ar.exec(body))) el.setAttribute(a[1], a[2] === undefined ? "" : decode(a[2]));
      top.el.children.push(el);
      el.parentNode = top.el;
      if (!VOID.has(m[2]) && !/\/\s*$/.test(body)) stack.push({ el, start: re.lastIndex });
    }
    for (const s of stack.slice(1)) s.el._html = html.slice(s.start);
    return root.children;
  }
  return { El, document: { createElement: (t) => new El(t), documentElement: new El("html"), activeElement: null } };
}

async function loadPresetsWithDom() {
  const dom = fakeDom();
  const copied = [];
  const win = { addEventListener() {}, navigator: { clipboard: { writeText: async (v) => { copied.push(v); } } } };
  vm.runInThisContext(`(function (window, document, navigator) {\n${await source("presets.js")}\n})`, { filename: "presets.js" })(win, dom.document, win.navigator);
  return { P: win.PaintPresets, ...dom, copied };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("mount(): group pills re-render only the list, and a hostile group name no longer crashes the mount", async () => {
  const { P, El, document } = await loadPresetsWithDom();
  const presets = { ...(await fixture("theme")).presets, standalone_threshold: 12 };
  const host = new El("div");
  host.isConnected = true;
  const { root } = P.mount(host, presets, {});
  const list = root.querySelector("[data-pz-list]");
  assert.ok(list, "the tab carries a list host");
  assert.ok(list.innerHTML.includes("暖纸期刊") && list.innerHTML.includes("深空夜航"), "every group is shown at first");
  const pills = root.querySelectorAll("[data-pz-group]");
  assert.deepEqual(pills.map((b) => b.getAttribute("data-pz-group")), ["", "浅色印刷", "深色科技", "高对比极简"]);

  const dark = pills.find((b) => b.getAttribute("data-pz-group") === "深色科技");
  root.dispatch("click", { target: dark });
  assert.ok(dark.classList.contains("is-on") && dark.getAttribute("aria-pressed") === "true", "the chosen pill is pressed");
  assert.ok(pills.filter((b) => b !== dark).every((b) => !b.classList.contains("is-on") && b.getAttribute("aria-pressed") === "false"));
  assert.equal(root.querySelectorAll("[data-pz-list]").length, 1, "the list host itself is not re-created");
  assert.ok(!list.innerHTML.includes("暖纸期刊") && list.innerHTML.includes("深空夜航"), "only the chosen group is rendered");

  const all = pills[0];
  root.dispatch("click", { target: all });
  assert.ok(list.innerHTML.includes("暖纸期刊") && list.innerHTML.includes("深空夜航"), "the empty-name pill shows every group again");

  // Review finding: these names used to throw inside mount() and take the whole page's load handler down.
  const hostile = { kind: "subskill_matrix", filter_groups: ["__proto__", "constructor"], items: [
    { id: "x", name: "甲", group: "constructor", command: "/x" }, { id: "y", name: "乙", group: "__proto__", command: "/y" },
  ] };
  const host2 = new El("div");
  assert.doesNotThrow(() => P.mount(host2, hostile, {}));
  const html2 = host2.children[0].innerHTML;
  assert.ok(html2.includes("constructor") && html2.includes("__proto__") && html2.includes("甲") && html2.includes("乙"));
  assert.equal(host2.children[0].querySelectorAll("[data-pz-list]").length, 1);
  assert.ok(document.createElement("div") instanceof El);
});

test("mountStandalone(): search, empty state, Escape, density and copy go through their delegated handlers", async () => {
  const { P, El, copied } = await loadPresetsWithDom();
  const presets = (await fixture("theme")).presets;
  const host = new El("div");
  host.isConnected = true;
  const { root } = P.mountStandalone(host, presets, { navigate() {} });
  const input = root.querySelector(".pz-search-input");
  const list = root.querySelector("[data-pz-list]");
  const result = root.querySelector("[data-pz-result]");
  const empty = root.querySelector("[data-pz-empty]");
  assert.ok(input && list && result && empty);
  assert.equal(result.getAttribute("aria-live"), "polite");
  assert.equal(result.textContent, "共 5 个模板", "the result line counts everything before any filter");
  assert.equal(list.querySelectorAll(".pz-card").length, 5);
  assert.ok(empty.hidden, "no empty state while cards are shown");

  input.value = "深色";
  input.dispatch("input");
  await sleep(120);
  assert.equal(result.textContent, "显示 2 / 5 个模板", "typing filters after the debounce");
  assert.equal(list.querySelectorAll(".pz-card").length, 2);
  assert.ok(list.innerHTML.includes("深空夜航") && !list.innerHTML.includes("暖纸期刊"));

  input.value = "zzzzqqqq";
  input.dispatch("input");
  await sleep(120);
  assert.equal(result.textContent, "显示 0 / 5 个模板");
  assert.equal(list.querySelectorAll(".pz-card").length, 0);
  assert.ok(!empty.hidden, "the empty state offers a way out");

  input.dispatch("keydown", { key: "Escape", target: input });
  assert.equal(input.value, "", "Escape clears the search box");
  assert.equal(result.textContent, "共 5 个模板");
  assert.ok(empty.hidden);

  const pills = root.querySelectorAll("[data-pz-group]");
  root.dispatch("click", { target: pills.find((b) => b.getAttribute("data-pz-group") === "高对比极简") });
  assert.equal(result.textContent, "显示 1 / 5 个模板", "a pill filters the same way as on the detail page");

  const compact = root.querySelector('[data-pz-density="compact"]');
  root.dispatch("click", { target: compact });
  assert.equal(root.getAttribute("data-pz-density"), "compact", "density is a state on the root, so the stylesheet does the rest");
  assert.ok(compact.classList.contains("is-on") && !root.querySelector('[data-pz-density="cozy"]').classList.contains("is-on"));

  const swatch = root.querySelector('[data-pz-copy]');
  const label = swatch.querySelector("[data-pz-flash]");
  root.dispatch("click", { target: swatch });
  await sleep(0);
  assert.deepEqual(copied, [swatch.getAttribute("data-pz-copy")], "the clipboard receives exactly what the button advertises");
  assert.equal(label.textContent, "已复制", "the label changes in place");
  assert.ok(swatch.classList.contains("is-done"));
  clearTimeout(swatch.pzFlash);
  assert.equal(label.textContent, "已复制", "the label stays changed until the restore timer fires (cleared here so the test can exit)");

  // A "看此模板实跑" link hands the case id to the host and keeps its own default (the hash deep link).
  const nav = [];
  const host2 = new El("div");
  host2.isConnected = true;
  const layout = (await fixture("layout")).presets;
  const { root: root2 } = P.mount(host2, layout, { navigate: (...a) => nav.push(a) });
  const link = root2.querySelector("[data-pz-case]");
  assert.equal(link.tagName, "A");
  root2.dispatch("click", { target: link });
  assert.deepEqual(nav, [["case", "poster-run"]]);
});

test("theme memory: rememberedTheme only returns one of the four themes and never throws without localStorage", async () => {
  const P = await loadPresets();
  const storage = new Map([["paintskills_theme", "swiss"]]);
  globalThis.localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)) };
  try {
    assert.equal(P.rememberedTheme("paper"), "swiss");
    storage.set("paintskills_theme", "neon");
    assert.equal(P.rememberedTheme("archify"), "archify", "an unknown remembered theme falls back to the build theme");
    storage.set("paintskills_theme", "swiss\u0000");
    assert.equal(P.rememberedTheme(), "paper", "…and to paper when no fallback is given");
    // setTheme writes only known ids; the document is touched through the one attribute the theme system reads.
    const attrs = {};
    globalThis.document = { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } } };
    assert.equal(P.setTheme("blueprint"), true);
    assert.deepEqual(attrs, { "data-theme": "blueprint" });
    assert.equal(storage.get("paintskills_theme"), "blueprint");
    assert.equal(P.setTheme("constructor"), false);
    assert.deepEqual(attrs, { "data-theme": "blueprint" }, "an unknown id changes nothing");
  } finally {
    delete globalThis.localStorage;
    delete globalThis.document;
  }
  // No storage at all (private mode): reading and writing are both wrapped.
  globalThis.localStorage = { getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("SecurityError"); } };
  globalThis.document = { documentElement: { setAttribute() {} } };
  try {
    assert.equal(P.rememberedTheme("archify"), "archify");
    assert.equal(P.setTheme("paper"), true, "the theme still applies; only the remembering is skipped");
  } finally {
    delete globalThis.localStorage;
    delete globalThis.document;
  }
});
