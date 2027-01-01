import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { existsSync, readFileSync, cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import {
  renderGalleryHome, safeHeroSrc, pickFeatured, featuredArt, categoryCounts, archetypeCounts, topologyCounts, statsOf,
  loadWireframes, readThemesCss, ARCHETYPE_LABEL, CATEGORY_LABEL, TOPOLOGY_LABEL,
} from "../src/gallery-home.mjs";
import { buildGallery } from "../src/gallery.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const FIXTURES = join(REPO_ROOT, "test/fixtures/t2.4a");
const RENDERER_DIR = join(REPO_ROOT, "renderer");
const THEMES_CSS = readFileSync(join(RENDERER_DIR, "themes.css"), "utf-8");

const entry = (over = {}) => ({
  id: "skill", name: "Skill", slug: "s", tagline: "", topology: "router", hasLiveCase: false, nodes: 1, rules: 1, tokensEntry: 0, tokensFull: 0,
  archetype: null, category: null, tags: [], summary: null, verdict: { rigor: null, tokenCost: null, setup: null }, verdictHighlight: null,
  caseCount: 0, presetCount: 0, hasTemplatesPage: false, templatesHref: null, heroThumb: null, heroSrc: null, lead: null, caseTags: [], ruleHighlights: [],
  ...over,
});

async function withTmp(prefix, fn) {
  const tmp = await mkdtemp(join(tmpdir(), `ps-t24a-${prefix}-`));
  try {
    return await fn(tmp);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

// Everything outside the embedded entries literal: the page's own markup must not lean on card.svg
// (the entries keep their cardHref field; that is T2.4c's contract, not a reference the page makes).
// The literal is one compact JSON line.
const withoutEntries = (html) => html.replace(/const ENTRIES = \[.*?\];/, "const ENTRIES = [];");
// Structure is asserted on the markup alone: the stylesheet and the script name the same classes.
const markupOf = (html) => html.slice(html.indexOf("<body"), html.lastIndexOf("<script>"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Run the page's own script against a small fake DOM. Returns what the page ended up showing
// plus its wiring, so filters, search, views and theme memory can be driven like a user would.
async function runPage(html, { narrow = false, stored = {} } = {}) {
  const at = html.lastIndexOf("<script>");
  const script = html.slice(at + "<script>".length, html.indexOf("</script>", at));
  const made = [];
  const el = (init = {}) => {
    const classes = new Set();
    const e = {
      innerHTML: "", textContent: "", value: "", hidden: false, focused: false, attrs: {}, listeners: {}, ...init,
      classList: {
        toggle(c, on) { if (on === undefined) on = !classes.has(c); if (on) classes.add(c); else classes.delete(c); return on; },
        contains(c) { return classes.has(c); },
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
      },
      setAttribute(k, v) { e.attrs[k] = String(v); },
      getAttribute(k) { return k in e.attrs ? e.attrs[k] : null; },
      hasAttribute(k) { return k in e.attrs; },
      addEventListener(type, fn) { (e.listeners[type] ||= []).push(fn); },
      fire(type, ev = {}) { for (const fn of e.listeners[type] || []) fn({ preventDefault() {}, ...ev }); },
      focus() { e.focused = true; },
      blur() { e.focused = false; },
      select() {},
    };
    made.push(e);
    return e;
  };
  const byId = Object.create(null);
  const doc = {
    documentElement: el(),
    listeners: {},
    getElementById(id) { return byId[id] || null; },
    querySelectorAll(sel) {
      const key = (/\[data-gh-(\w+)\]/.exec(sel) || [])[1];
      return key ? made.filter((e) => e.hasAttribute(`data-gh-${key}`)) : [];
    },
    addEventListener(type, fn) { (doc.listeners[type] ||= []).push(fn); },
  };
  for (const id of ["ghList", "ghSearch", "ghCount", "ghApp", "ghNavToggle", "ghStarSelect", "ghArchSelect", "ghTopoSelect", "ghSortSelect", "ghResetBtn"]) byId[id] = el({ id });
  byId.ghStarSelect.value = "0";
  byId.ghArchSelect.value = "all";
  byId.ghTopoSelect.value = "all";
  byId.ghSortSelect.value = "default";
  byId.ghApp.classList.add("gh-app");
  byId.ghSearch.focus = () => { byId.ghSearch.focused = true; byId.ghSearch.focusedTimes = (byId.ghSearch.focusedTimes || 0) + 1; };
  // The page's real buttons (directory, pills, views, themes, toggles) become stubs carrying their attributes.
  for (const m of html.matchAll(/<button\b([^>]*)>/g)) {
    const attrs = {};
    for (const a of m[1].trim().split(/\s+/)) {
      const [k, ...rest] = a.split("=");
      attrs[k] = rest.length ? rest.join("=").replace(/^"|"$/g, "") : "";
    }
    if (Object.keys(attrs).some((k) => k.startsWith("data-gh-"))) {
      const btn = el({ id: attrs.id || "", attrs });
      if (attrs.id && !byId[attrs.id]) byId[attrs.id] = btn;
    }
  }
  // A click target: closest() answers for the element's own data-gh-* attribute, nothing else.
  const targetOf = (wanted) => ({ closest: (sel) => (wanted && sel.includes(`[${Object.keys(wanted.attrs).find((k) => k.startsWith("data-gh-"))}]`) ? wanted : null) });
  const store = Object.create(null);
  Object.assign(store, stored);
  const win = {
    location: { href: "" }, listeners: {}, opened: [],
    open(url, target, feat) { win.opened.push({ url, target, feat }); },
    addEventListener(type, fn) { (win.listeners[type] ||= []).push(fn); },
    getSelection: () => "",
    matchMedia: () => ({ matches: narrow, addEventListener() {} }),
  };
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  vm.runInNewContext(`(function (window, document, localStorage) {\n${script}\n})`, { window: win, document: doc, localStorage, setTimeout, clearTimeout, console }, { filename: "gallery-home.inline.js" })(win, doc, localStorage);
  const click = (wanted, extra = {}) => { for (const fn of [...doc.listeners.click]) fn({ button: 0, defaultPrevented: false, target: targetOf(wanted), ...extra }); };
  return { doc, win, store, made, click, byId, el, list: byId.ghList, search: byId.ghSearch, count: byId.ghCount, app: byId.ghApp };
}
const rowsOf = (p) => p.list.innerHTML.split('<li class="gh-row"').length - 1;

// ---- pure helpers ------------------------------------------------------------------------------------------

test("safeHeroSrc: the detail pages' lock first, then the path is made relative to the gallery", () => {
  const ok = (thumb, id = "skill") => safeHeroSrc(thumb, id);
  assert.equal(ok("assets/hero.png"), "./skill/assets/hero.png");
  assert.equal(ok("./assets/hero.png"), "./skill/assets/hero.png", "a leading ./ is absorbed");
  assert.equal(ok(" media/封面 图.png "), "./skill/media/%E5%B0%81%E9%9D%A2%20%E5%9B%BE.png", "each path segment is encoded");
  assert.equal(ok("a.png", "我的 技能"), "./%E6%88%91%E7%9A%84%20%E6%8A%80%E8%83%BD/a.png", "so is the folder");
  assert.equal(ok("data:image/png;base64,iVBORw0KGgo="), "data:image/png;base64,iVBORw0KGgo=", "an inline picture is kept as it is");
  for (const bad of ["javascript:alert(1)", "JavaScript:x", "data:text/html,<b>", "data:image/svg+xml,<svg onload=alert(1)>", "/abs.png", "\\abs.png", "//host/x.png", "http://x/y.png", "file:///y.png", "../up.png", "a/../b.png", "a//b.png", 'a"b.png', "a<b.png", "a`b.png", "a\u0000b.png", "a\nb.png", "", "   ", "x".repeat(2001)]) {
    assert.equal(ok(bad), "", `refused: ${JSON.stringify(bad)}`);
  }
  assert.equal(ok("a.png", ""), "", "no skill folder, no address");
  assert.equal(safeHeroSrc(null, "skill"), "");
  assert.equal(safeHeroSrc(7, "skill"), "");
  assert.equal(safeHeroSrc("a.png", 7), "");
});

test("pickFeatured: covers first, then catalogue order, at most four; nothing real to show, nothing featured", async () => {
  const wire = await loadWireframes(RENDERER_DIR);
  assert.equal(typeof wire, "function", "the presets module is there to draw wireframes");
  const presets = (kind, items) => ({ kind, items });
  const byId = {
    cover: presets("layout_wireframe", []), // has a cover; the presets do not matter
    pal: presets("theme_swatches", [{ name: "P", swatches: ["#FFFFFF", "#111111"] }]),
    lay: presets("layout_wireframe", [{ name: "L", wireframe: "poster_center" }]),
    cmd: presets("subskill_matrix", [{ name: "C", command: "/x run" }]),
    blank: presets("layout_wireframe", [{ name: "no wireframe", thumb: "x.svg" }]), // nothing drawable, no cover
    badpal: presets("theme_swatches", [{ name: "no valid hex", swatches: ["red", "url(x)"] }]),
    v10: null,
  };
  const e = (id, over) => entry({ id, ...over });
  const list = [e("v10"), e("badpal"), e("blank"), e("cmd"), e("lay"), e("pal"), e("cover", { heroSrc: "./cover/assets/hero.png" })];
  assert.deepEqual(pickFeatured(list, byId, wire).map((x) => x.entry.id), ["cover", "cmd", "lay", "pal"], "the cover leads, the rest keep catalogue order, at most four");
  assert.deepEqual(pickFeatured(list.slice(0, 4), byId, wire).map((x) => x.entry.id), ["cmd"], "fewer qualify, fewer are shown");
  assert.deepEqual(pickFeatured(list.slice(0, 3), byId, wire), [], "no cover and nothing drawable: not featured");
  assert.deepEqual(pickFeatured([e("lay")], { lay: byId.lay }, null), [], "without the presets module there are no wireframes to show");
  assert.deepEqual(pickFeatured([e("pal")], Object.create(null), wire), [], "a missing presets block reads as no presets");
  assert.deepEqual(pickFeatured(list, byId, wire, 2).map((x) => x.entry.id), ["cover", "cmd"], "the cap is a parameter");
  assert.deepEqual(list.map((x) => x.id), ["v10", "badpal", "blank", "cmd", "lay", "pal", "cover"], "the input is not reordered");
});

test("featuredArt: palettes keep validated hex only, commands are escaped and capped at four, wireframes come from the presets module", async () => {
  const wire = await loadWireframes(RENDERER_DIR);
  const art = featuredArt(entry({ heroSrc: "./s/a.png", name: 'A<B>"C"' }), null, wire);
  assert.ok(art.includes('<img src="./s/a.png"') && art.includes('alt="A&lt;B&gt;&quot;C&quot; 实战案例封面"') && art.includes('class="gh-frame"'), "a cover sits over the neutral frame that shows if it cannot load");

  const pal = featuredArt(entry({ name: "x" }), { kind: "theme_swatches", items: [
    { name: "暖纸", swatches: ["#F5EFE6", "#fff", " #FFF0 ", "#12345", "nope", "#1234567", "#123456789", "url(javascript:1)"] },
    { name: "<b>暗夜</b>", swatches: ["#0B0E14"] },
    { name: "第三套不该出现", swatches: ["#FFFFFF"] },
    { name: "没有有效色值", swatches: [] },
  ] }, wire);
  assert.equal((pal.match(/class="gh-pal"/g) || []).length, 2, "two palettes, the first ones that have a colour");
  assert.ok(pal.includes('style="background:#F5EFE6"') && pal.includes('style="background:#fff"') && pal.includes('style="background:#FFF0"') && pal.includes('style="background:#0B0E14"'), "3, 4, 6 and 8 hex digits pass, trimmed");
  assert.ok(!pal.includes("nope") && !pal.includes("#12345") && !pal.includes("#1234567") && !pal.includes("url(") && !pal.includes("第三套"), "anything that is not a hex colour is dropped");
  assert.ok(pal.includes("&lt;b&gt;暗夜&lt;/b&gt;") && !pal.includes("<b>"), "names are escaped");
  assert.equal(featuredArt(entry(), { kind: "theme_swatches", items: [{ swatches: ["red"] }] }, wire), "", "no valid colour, no art");

  const cmd = featuredArt(entry(), { kind: "subskill_matrix", items: [
    { name: "一", command: "/a init" }, { name: "<二>", command: "<script>" }, { name: "三", command: "" }, { name: "四", command: "/d" }, { name: "五", command: "/e" }, { name: "六", command: "/f" },
  ] }, wire);
  assert.equal((cmd.match(/class="gh-cmd"/g) || []).length, 4, "a 2 × 2 grid, whatever the catalogue holds");
  assert.ok(cmd.includes("<code>/a init</code>") && cmd.includes("<code>&lt;script&gt;</code>") && cmd.includes("<em>&lt;二&gt;</em>"), "commands and names are escaped");
  assert.ok(cmd.includes("<code>/d</code>") && cmd.includes("<code>/e</code>") && !cmd.includes("/f"), "the fifth command with text fills the fourth tile; beyond that, nothing");
  assert.equal(featuredArt(entry(), { kind: "subskill_matrix", items: [{ name: "x" }] }, wire), "", "no command, no art");

  const lay = featuredArt(entry(), { kind: "layout_wireframe", items: [
    { name: "海报", wireframe: "poster_center" }, { name: "未知线框", wireframe: "constructor" }, { name: "没有线框", thumb: "x.svg" }, { name: "四", wireframe: "timeline" },
  ] }, wire);
  assert.equal((lay.match(/class="gh-wire"/g) || []).length, 2, "only items whose wireframe the module can draw get a tile: poster_center and timeline");
  assert.ok(lay.includes('class="gh-wire-svg"') && lay.includes('aria-label="版式线框：居中海报"') && lay.includes('title="海报"') && !lay.includes("pz-wire-svg"), "the module's drawing, under the gallery's own class");
  assert.equal(featuredArt(entry(), { kind: "layout_wireframe", items: [{ name: "海报", wireframe: "poster_center" }] }, null), "", "no module, no wireframe");
  assert.equal(featuredArt(entry(), { kind: "something_else", items: [{ name: "x" }] }, wire), "", "an unknown presets kind draws nothing");
  assert.equal(featuredArt(entry(), { kind: "theme_swatches", items: "nope" }, wire), "");
  assert.equal(featuredArt(entry(), null, wire), "");
  // The builder only ever hands over a locked address; a page made from hand-edited entries still
  // cannot turn a refused one into an image — including a path that climbs out of the gallery.
  for (const bad of ["javascript:alert(1)", "/etc/passwd", "http://x/y.png", "data:text/html,<b>", 'a"b.png', "a`b.png", "a b.png", "./../up.png", "./a/../b.png", "./a//b.png", "./a/", "", null, 7]) {
    assert.equal(featuredArt(entry({ heroSrc: bad }), null, wire), "", `no cover from: ${JSON.stringify(bad)}`);
  }
  assert.ok(featuredArt(entry({ heroSrc: "./s/a'b.png" }), null, wire).includes(`src="./s/a&#39;b.png"`), "a single quote passes the lock, as on the detail pages, and is escaped in the attribute");
  const swatches = { kind: "theme_swatches", items: [{ name: "P", swatches: ["#FFFFFF"] }] };
  assert.deepEqual(pickFeatured([entry({ heroSrc: "javascript:alert(1)" }), entry({ id: "p" })], { p: swatches }, wire).map((x) => x.entry.id), ["p"], "a refused cover does not rank a skill as a cover");
});

test("counts: categories / archetypes / topologies in label-table order, empty ones left out, unknown ones ignored; the four stats", () => {
  const list = [
    entry({ id: "a", category: "web", archetype: "tool_bridge", topology: "pipeline", presetCount: 3, verdict: { setup: "zero_dep" } }),
    entry({ id: "b", category: "taste", archetype: "constructor", topology: "router", hasLiveCase: true, caseCount: 2, verdict: { setup: "local_script" } }),
    entry({ id: "c", category: "__proto__", archetype: "tool_bridge", topology: "loop", presetCount: 1, hasLiveCase: true, caseCount: 0, verdict: { setup: "zero_dep" } }),
    entry({ id: "d", category: "web", archetype: null, topology: "weird", presetCount: 0, verdict: { setup: "zero_dep" } }),
  ];
  assert.deepEqual(categoryCounts(list), [{ id: "taste", label: "审美总纲与去 AI 味", count: 1 }, { id: "web", label: "前端页面与落地页", count: 2 }], "table order, not first-seen order");
  assert.deepEqual(archetypeCounts(list), [{ id: "tool_bridge", label: "工具流桥接", count: 2 }], '"constructor" is not an archetype');
  assert.deepEqual(topologyCounts(list), [{ id: "router", label: "Router 路由分流", count: 1 }, { id: "pipeline", label: "Pipeline 流水线", count: 1 }, { id: "loop", label: "Loop 乒乓循环", count: 1 }]);
  assert.deepEqual(statsOf(list), { total: 4, cases: 1, presets: 2, fields: 2 }, 'a live case with zero cases is not "has real cases"; fields = categories with a skill');
  assert.deepEqual(statsOf([]), { total: 0, cases: 0, presets: 0, fields: 0 });
  assert.equal(Object.keys(ARCHETYPE_LABEL).length, 9);
  assert.equal(Object.keys(CATEGORY_LABEL).length, 53);
  assert.equal(Object.keys(TOPOLOGY_LABEL).length, 4);
});

test("loadWireframes: the presets module's own wireframes, or null without the module", async () => {
  assert.equal(await loadWireframes(join(tmpdir(), "ps-no-such-renderer")), null, "a renderer directory without presets.js");
  const dir = mkdtempSync(join(tmpdir(), "ps-t24a-wire-"));
  try {
    await writeFile(join(dir, "presets.js"), "this is not (valid javascript", "utf-8");
    assert.equal(await loadWireframes(dir), null, "a module that does not parse");
    await writeFile(join(dir, "presets.js"), "window.PaintPresets = { wireframeSvg: function () { throw new Error('boom'); } };", "utf-8");
    assert.equal((await loadWireframes(dir))("x"), "", "a drawing that throws draws nothing");
    await writeFile(join(dir, "presets.js"), "window.PaintPresets = { wireframeSvg: function (id) { return id === 'ok' ? '<svg></svg>' : 7; } };", "utf-8");
    const wire = await loadWireframes(dir);
    assert.equal(wire("ok"), "<svg></svg>");
    assert.equal(wire("nope"), "", "only a string comes back");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  assert.ok((await readThemesCss(RENDERER_DIR)).includes('[data-theme="swiss"]'), "themes.css is read as it is");
});

// ---- the page ----------------------------------------------------------------------------------------------

test("page: no card.svg anywhere outside the entries literal; --title lands in <title>, the brand and <h1>; themes.css is inlined", async () => {
  const wire = await loadWireframes(RENDERER_DIR);
  const list = [entry({ id: "ui-taste", name: "UI Taste by Uizze", tokensEntry: 2600, tokensFull: 11850, hasLiveCase: true, caseCount: 2, cardHref: "./ui-taste/card.svg" })];
  for (const title of ["PaintSkills", "我的技能图鉴"]) {
    const html = renderGalleryHome({ entries: list, title, themesCss: THEMES_CSS, wire });
    assert.ok(html.includes("const ENTRIES = ["), "entries array must be embedded in the page");
    assert.ok(html.includes('"id":"ui-taste"') && html.includes('"name":"UI Taste by Uizze"') && html.includes('"tokensEntry":2600'), "the embedded entries keep their compact JSON form");
    assert.ok(html.includes('"cardHref":"./ui-taste/card.svg"'), "the entry field stays (T2.4c's contract)");
    assert.ok(!/card\.svg/.test(withoutEntries(html)), "the page's own markup never points at card.svg");
    assert.ok(html.includes(`<title>${title} Gallery — 开源 Agent Skills 可视化说明书画廊</title>`));
    assert.ok(html.includes(`<strong>${title}</strong>`));
    assert.ok(html.includes(`<h1>${title} · Agent Skills 可视化说明书画廊</h1>`));
    for (const needle of ['[data-theme="archify"]', '[data-theme="paper"]', '[data-theme="blueprint"]', '[data-theme="swiss"]', "--accent-ink", '<html lang="zh-CN" data-theme="paper">']) {
      assert.ok(html.includes(needle), `themes.css rides along: ${needle}`);
    }
    assert.equal((html.match(/<script\b/g) || []).length, 2, "the theme memory in <head> and the page script, nothing else");
    assert.ok(!/https?:\/\//.test(withoutEntries(html).replace(/http:\/\/www\.w3\.org\/2000\/svg/g, "")), "no external script, style or font");
    assert.ok(html.includes('localStorage.getItem("paintskills_theme")'), "the same memory key as the detail pages");
    assert.ok(html.includes('aria-live="polite"') && html.includes('role="group" aria-label="视觉风格切换"') && html.includes('class="gh-skip" href="#ghMain"'), "assistive tech: a polite result count, named groups, a skip link");
  }
  const title = renderGalleryHome({ entries: list, title: "<b>x</b>", themesCss: "", wire: null });
  assert.ok(title.includes("<title>&lt;b&gt;x&lt;/b&gt; Gallery") && title.includes("<strong>&lt;b&gt;x&lt;/b&gt;</strong>") && title.includes("<h1>&lt;b&gt;x&lt;/b&gt; ·"), "the site title is escaped");
});

test("page: the directory lists only categories that have skills and is left out entirely without any; featured appears only with something to show", async () => {
  const wire = await loadWireframes(RENDERER_DIR);
  const bare = renderGalleryHome({ entries: [entry({ id: "a" }), entry({ id: "b" })], title: "P", themesCss: "", wire });
  const bareMarkup = markupOf(bare);
  assert.ok(!bareMarkup.includes('class="gh-side"') && !bareMarkup.includes("ghNavToggle") && bareMarkup.includes("gh-no-nav"), "no category, no directory and nothing to fold");
  assert.ok(!bareMarkup.includes("gh-featured") && !bareMarkup.includes("ghFeatTitle"), "nothing to show, no featured section");
  assert.ok(!bareMarkup.includes("ghArchSelect"), "no archetype anywhere, no archetype select");
  assert.ok(bareMarkup.includes("<dd>2</dd>") && bareMarkup.includes("<dd>0</dd>"), "stats: 2 skills, 0 with cases");
  assert.ok(!bareMarkup.includes("ghTopoSelect") && !bareMarkup.includes("data-gh-topo-select"), "one topology is no choice: no topology filter");

  const mixed = [
    entry({ id: "cover", name: "Cover", category: "web", archetype: "tool_bridge", heroSrc: "./cover/assets/h.png", hasLiveCase: true, caseCount: 2 }),
    entry({ id: "pal", name: "Pal", category: "taste", archetype: "template_pack", presetCount: 5 }),
    entry({ id: "v10", name: "V10", topology: "loop" }),
    entry({ id: "c2", name: "C2", category: "web" }),
  ];
  const html = renderGalleryHome({ entries: mixed, title: "P", themesCss: "", wire, presetsById: { pal: { kind: "theme_swatches", items: [{ name: "纸", swatches: ["#FFF"] }] } } });
  const nav = html.slice(html.indexOf('class="gh-nav"'), html.indexOf("</nav>"));
  assert.ok(nav.includes('data-gh-cat="all" aria-pressed="true">全部技能<span class="gh-n">4</span>') && nav.includes('data-gh-cat="web" aria-pressed="false"') && nav.includes('>前端页面与落地页<span class="gh-n">2</span>') && nav.includes('data-gh-cat="taste" aria-pressed="false"') && nav.includes('>审美总纲与去 AI 味<span class="gh-n">1</span>'), "全部技能 + the categories that have skills, with counts");
  assert.ok(!nav.includes('data-gh-cat="brand"') && !nav.includes("品牌识别与 Logo"), "a category without skills is not listed");
  assert.ok(html.includes('id="ghNavToggle" data-gh-nav-toggle aria-expanded="true"'), "the fold button names its state");
  assert.ok(!markupOf(html).includes("gh-featured") && !markupOf(html).includes("ghFeatTitle"), "featured section is omitted by default");
  const htmlFeat = renderGalleryHome({ entries: mixed, title: "P", themesCss: "", wire, presetsById: { pal: { kind: "theme_swatches", items: [{ name: "纸", swatches: ["#FFF"] }] } }, showFeatured: true });
  assert.ok(htmlFeat.includes('<section class="gh-featured" aria-labelledby="ghFeatTitle">') && htmlFeat.includes('<div class="gh-feat-grid" data-n="2">'), "opt-in showFeatured renders the two qualifying skills");
  assert.equal((htmlFeat.match(/<a class="gh-feat" /g) || []).length, 2);
  assert.ok(htmlFeat.includes('<a class="gh-feat" href="./cover/index.html">') && htmlFeat.includes('<a class="gh-feat" href="./pal/index.html">') && !htmlFeat.includes('<a class="gh-feat" href="./v10/index.html">'), "featured cards open the skill's page; the v1.0 skill is not among them");
  assert.ok(html.includes('data-gh-has="case" aria-pressed="false">含真实实战<span class="gh-n">1</span>') && html.includes('data-gh-has="presets" aria-pressed="false">含模板图鉴<span class="gh-n">1</span>'), "reader filters carry their counts");
  assert.ok(!html.includes('data-gh-has="zero"') && !html.includes("零外部依赖"), "a reader filter that would show nothing is not offered");
  assert.ok(!bareMarkup.includes('aria-label="筛选"') && !bareMarkup.includes("data-gh-has"), "no reader filter qualifies, no filter group at all");
  assert.ok(html.includes('id="ghArchSelect"') && html.includes('<option value="tool_bridge">工具流桥接 (1)</option>') && html.includes('<option value="template_pack">多模板库 (1)</option>') && !html.includes('value="facilitator"'), "the archetype select lists what is there");
  assert.ok(html.includes('id="ghTopoSelect"') && html.includes('<option value="loop">Loop 乒乓循环 (1)</option>'), "topologies select lists present topologies");
  assert.ok(html.includes("<dd>4</dd>") && html.includes("<dd>1</dd>") && html.includes("<dd>2</dd>"), "stats 4 / 1 / 1 / 2");
});

// ---- the page script against a fake DOM ----------------------------------------------------------------------

test("page script: rows carry the deep links, chips follow the data, filters, search and views narrow and reshape the list", async () => {
  const wire = await loadWireframes(RENDERER_DIR);
  const list = [
    entry({ id: "full", name: "Full", lead: "先读说明。", verdictHighlight: "改完自动核对。", hasLiveCase: true, caseCount: 2, presetCount: 3, hasTemplatesPage: true, archetype: "tool_bridge", category: "coding", topology: "router", verdict: { tokenCost: "heavy", setup: "zero_dep" }, tags: ["海报"], caseTags: ["深色"], ruleHighlights: ["不编造"] }),
    entry({ id: "tab", name: "Tab", summary: "只有摘要。", presetCount: 2, archetype: "template_pack", category: "web", topology: "pipeline", verdict: { tokenCost: "light", setup: "local_script" } }),
    entry({ id: "empty-case", name: "Empty", hasLiveCase: true, caseCount: 0, tokensFull: 11850, topology: "loop", verdict: { setup: "external_service" } }),
    entry({ id: "v10", name: "V10", tagline: "只剩口号。", tokensFull: 2766, topology: "filter" }),
  ];
  const html = renderGalleryHome({ entries: list, title: "P", themesCss: "", wire });
  const p = await runPage(html);
  const rows = () => rowsOf(p);
  const rowOf = (name) => p.list.innerHTML.split('<li class="gh-row"').slice(1).find((r) => r.includes(`>${name}</a>`));
  assert.equal(rows(), 4, "every skill gets a row on load");
  assert.equal(p.count.textContent, "显示 4 / 4 个技能");

  const first = rowOf("Full");
  assert.match(first, /<a class="gh-row-name" href="\.\/full\/index\.html">Full<\/a><span class="gh-badge"[^>]*>工具流桥接<\/span>/, "name links to the page; the archetype badge is labelled");
  assert.ok(first.includes('<a class="gh-chip" href="./full/index.html#tab=case">含 2 个实战</a>'), "the case chip is the detail page's case tab");
  assert.ok(first.includes('<a class="gh-chip" href="./full/templates.html">3 套模板</a>'), "with a standalone gallery the presets chip goes there");
  assert.ok(rowOf("Tab").includes('<a class="gh-chip" href="./tab/index.html#tab=presets">2 套模板</a>'), "without one it is the presets tab");
  assert.ok(!rowOf("Empty").includes("个实战"), "a live case with zero cases gets no case chip (it would lead to an empty tab)");
  assert.ok(first.includes('<span class="gh-meter" aria-hidden="true"><i class="is-on"></i><i class="is-on"></i><i class="is-on"></i></span>重</span>'), "the token tier is a three-step meter plus its word");
  assert.ok(/<span class="gh-chip[^"]*"[^>]*>零依赖<\/span>/.test(first) && rowOf("Empty").includes("全量 11,850 tok") && rowOf("Empty").includes("需外部服务") && rowOf("Tab").includes("需脚本") && rowOf("V10").includes("全量 2,766 tok"), "dependency words; a skill without a tier shows its plain token count");
  assert.ok(first.includes('<p class="gh-lead">先读说明。</p>') && first.includes('<span class="gh-hl-text">改完自动核对。</span>'), "lead, then the highlight");
  assert.ok(rowOf("Tab").includes('<p class="gh-lead">只有摘要。</p>') && rowOf("V10").includes('<p class="gh-lead">只剩口号。</p>'), "lead → summary → tagline");
  assert.ok(first.includes('aria-label="拓扑：Router 路由分流"'), "the topology glyph is named");

  // Filters combine: category, then the reader filter, then an archetype and a topology.
  const pill = (attr, val) => p.made.find((e) => e.getAttribute(attr) === val);
  p.click(pill("data-gh-cat", "web"));
  assert.equal(rows(), 1);
  assert.equal(pill("data-gh-cat", "web").getAttribute("aria-pressed"), "true");
  assert.equal(pill("data-gh-cat", "all").getAttribute("aria-pressed"), "false");
  assert.equal(p.count.textContent, "显示 1 / 4 个技能");
  p.click(pill("data-gh-has", "case"));
  assert.equal(rows(), 0, "web has no skill with cases");
  assert.ok(p.list.innerHTML.includes("没有符合条件的技能") && p.list.innerHTML.includes("data-gh-clear"), "the empty state offers to clear the filters");
  p.click(pill("data-gh-cat", "all"));
  assert.equal(rows(), 1, "含真实实战 on its own");
  p.click(pill("data-gh-has", "zero"));
  assert.equal(rows(), 1, "zero dependencies: Full");
  p.byId.ghArchSelect.value = "template_pack";
  p.byId.ghArchSelect.fire("change");
  assert.equal(rows(), 0);
  assert.equal(p.byId.ghArchSelect.value, "template_pack", "the archetype select holds the active filter");
  p.byId.ghTopoSelect.value = "pipeline";
  p.byId.ghTopoSelect.fire("change");
  p.click(pill("data-gh-has", "all"));
  assert.equal(rows(), 1, "archetype × topology: Tab");
  assert.equal(p.byId.ghTopoSelect.value, "pipeline");
  p.click(null, { wanted: null });
  p.click(pill("data-gh-view", "cards"));
  assert.equal(p.list.classList.contains("gh-as-cards"), true);
  assert.equal(p.list.innerHTML.split('<li class="gh-card"').length - 1, 1, "the card view shows the same selection");
  p.click(pill("data-gh-view", "list"));
  p.byId.ghArchSelect.value = "all";
  p.byId.ghArchSelect.fire("change");
  assert.equal(rows(), 1, "resetting archetype leaves topology filter active");

  // Search is debounced and matches names, leads, labels and tags; terms are ANDed; Esc clears.
  p.search.value = "  海报 ";
  p.search.fire("input");
  assert.equal(rows(), 1, "not before the debounce");
  await sleep(130);
  assert.equal(rows(), 0, "Full has the tag, but the pipeline filter still applies");
  p.byId.ghTopoSelect.value = "all";
  p.byId.ghTopoSelect.fire("change");
  assert.equal(rows(), 1, "the tag 海报 finds Full");
  // The word is not on the row (it is a tag), so the row says where it matched.
  assert.ok(rowOf("Full").includes('<p class="gh-why"><span class="gh-sr-only">匹配：</span>标签「海报」</p>'), "a hit on a hidden field names the field");
  for (const [q, want, why, hint] of [
    ["海报 深色", 1, "a case tag counts too", "标签「海报」"],
    ["海报 不编造", 1, "and so does a rule highlight", "标签「海报」"],
    ["海报 没有的词", 0, "every term has to match", null],
    ["流水线", 1, "a topology label", "拓扑「Pipeline 流水线」"],
    ["工具流桥接", 1, "an archetype label", null],
    ["先读说明", 1, "the lead text itself", null],
    ["Full", 1, "the name itself", null],
  ]) {
    p.search.value = q;
    p.search.fire("input");
    await sleep(130);
    assert.equal(rows(), want, why);
    if (want && hint !== null) {
      const shown = p.list.innerHTML.split("<li ").slice(1).find((r) => r.includes("gh-why"));
      assert.ok(shown && shown.includes(hint), `${q}: the hint names ${hint}`);
    }
    if (want && hint === null) assert.ok(!p.list.innerHTML.includes("gh-why"), `${q}: nothing hidden was matched, so no hint`);
  }
  p.search.value = "";
  p.search.fire("input");
  await sleep(130);
  assert.equal(rows(), 4);
  p.search.value = "zzzz";
  p.search.fire("input");
  await sleep(130);
  assert.equal(rows(), 0);
  p.search.fire("keydown", { key: "Escape" });
  assert.equal(p.search.value, "", "Esc clears the box");
  await sleep(130);
  assert.equal(rows(), 4, "and with it the list");
  p.search.fire("keydown", { key: "Escape" });
  assert.equal(p.search.focused, false, "Esc in an empty box leaves it");

  // A click nowhere does nothing; 清除筛选 resets everything.
  p.search.value = "zzzz";
  p.search.fire("input");
  await sleep(130);
  p.byId.ghArchSelect.value = "template_pack";
  p.byId.ghArchSelect.fire("change");
  assert.equal(rows(), 0, "search and archetype together");
  p.click(null);
  assert.equal(rows(), 0, "a click nowhere does nothing");
  const clear = p.el({ attrs: { "data-gh-clear": "" } });
  p.click(clear);
  assert.equal(rows(), 4, "clear resets search, category, reader filter, archetype and topology");
  assert.equal(p.search.value, "");
  assert.equal(p.byId.ghArchSelect.value, "all");

  // Clicking a row's own surface opens the skill; a link inside it keeps its own target.
  const onRow = { closest: (sel) => (sel.includes("[data-gh-href]") ? { getAttribute: (k) => (k === "data-gh-href" ? "./full/index.html" : null) } : null) };
  p.doc.listeners.click.forEach((fn) => fn({ button: 0, target: onRow }));
  assert.equal(p.win.location.href, "./full/index.html", "the row's blank surface opens the skill");
  assert.equal(p.store.paintskills_theme, "paper", "navigating to a detail page persists the gallery's active theme so the detail page does not jump themes");
  for (const ev of [{ ctrlKey: true }, { button: 1 }, { defaultPrevented: true }]) {
    p.win.location.href = "";
    p.doc.listeners.click.forEach((fn) => fn({ button: 0, ...ev, target: onRow }));
    assert.equal(p.win.location.href, "", `left to the browser: ${JSON.stringify(ev)}`);
  }
  p.win.getSelection = () => "selected text";
  p.doc.listeners.click.forEach((fn) => fn({ button: 0, target: onRow }));
  assert.equal(p.win.location.href, "", "selecting text is not a click on the row");
  const onLink = { closest: (sel) => (sel.startsWith("a, button") ? {} : null) };
  p.doc.listeners.click.forEach((fn) => fn({ button: 0, target: onLink }));
  assert.equal(p.win.location.href, "", "a link inside the row keeps its own target");
});

test("page script: theme memory is shared with the detail pages; the directory folds; '/' focuses the search; a picture that fails leaves no icon", async () => {
  const html = renderGalleryHome({ entries: [entry({ id: "a", category: "web", heroSrc: "./a/x.png" })], title: "P", themesCss: "", wire: null });
  const p = await runPage(html);
  assert.equal(p.doc.documentElement.getAttribute("data-theme"), "paper", "no memory: the default");
  const theme = (id) => p.made.find((e) => e.getAttribute("data-gh-theme") === id);
  theme("swiss").fire("click");
  assert.equal(p.store.paintskills_theme, "swiss", "a click stores the theme under the shared key");
  assert.equal(p.doc.documentElement.getAttribute("data-theme"), "swiss");
  assert.equal(theme("swiss").getAttribute("aria-pressed"), "true");
  assert.equal(theme("paper").getAttribute("aria-pressed"), "false");
  assert.equal(theme("swiss").classList.contains("is-on"), true);
  p.win.listeners.storage.forEach((fn) => fn({ key: "paintskills_theme" }));
  p.store.paintskills_theme = "blueprint";
  p.win.listeners.storage.forEach((fn) => fn({ key: "paintskills_theme" }));
  assert.equal(p.doc.documentElement.getAttribute("data-theme"), "blueprint", "another page's switch is followed");
  p.store.paintskills_theme = "constructor";
  p.win.listeners.storage.forEach((fn) => fn({ key: "paintskills_theme" }));
  assert.equal(p.doc.documentElement.getAttribute("data-theme"), "paper", "an unknown theme in storage falls back to the default");
  const remembered = await runPage(html, { stored: { paintskills_theme: "archify" } });
  assert.equal(remembered.doc.documentElement.getAttribute("data-theme"), "archify", "the next page starts in the remembered theme");
  assert.equal(remembered.made.find((e) => e.getAttribute("data-gh-theme") === "archify").getAttribute("aria-pressed"), "true");

  assert.equal(p.app.classList.contains("is-nav-collapsed"), false, "wide screen: the directory is a column");
  const navToggle = p.made.find((e) => e.hasAttribute("data-gh-nav-toggle"));
  p.click(navToggle);
  assert.equal(p.app.classList.contains("is-nav-collapsed"), true);
  assert.equal(p.byId.ghNavToggle.getAttribute("aria-expanded"), "false");
  assert.equal(p.byId.ghNavToggle.textContent, "展开目录");
  p.click(navToggle);
  assert.equal(p.app.classList.contains("is-nav-collapsed"), false);
  assert.equal(p.byId.ghNavToggle.textContent, "收起目录");

  // A narrow screen starts with the directory folded; picking a category folds it again.
  const n = await runPage(html, { narrow: true });
  assert.equal(n.app.classList.contains("is-nav-collapsed"), true, "narrow screen: the directory starts folded");
  n.click(n.made.find((e) => e.hasAttribute("data-gh-nav-toggle")));
  assert.equal(n.app.classList.contains("is-nav-collapsed"), false);
  n.click(n.made.find((e) => e.getAttribute("data-gh-cat") === "web"));
  assert.equal(n.app.classList.contains("is-nav-collapsed"), true, "a chosen category brings the list back into view");
  assert.equal(rowsOf(n), 1);

  const key = (k, target = { tagName: "BODY" }) => { let prevented = 0; for (const fn of [...n.doc.listeners.keydown]) fn({ key: k, preventDefault() { prevented++; }, target }); return prevented; };
  assert.equal(key("/"), 1, "'/' is kept from being typed");
  assert.equal(n.search.focusedTimes, 1, "and focuses the search");
  assert.equal(key("/", { tagName: "INPUT" }), 0, "not while a field has the focus");
  assert.equal(n.search.focusedTimes, 1);
  assert.equal(key("a"), 0, "other keys are left alone");

  // A cover that cannot load: the card's picture block goes, a featured picture yields to the frame.
  const cardBox = { hidden: false };
  const inCard = { tagName: "IMG", hidden: false, closest: (sel) => (sel === ".gh-card-art" ? cardBox : null) };
  const inFeat = { tagName: "IMG", hidden: false, closest: () => null };
  const notImg = { tagName: "LINK", hidden: false, closest: () => null };
  for (const target of [inCard, inFeat, notImg]) for (const fn of [...p.doc.listeners.error]) fn({ target });
  assert.equal(cardBox.hidden, true, "in a summary card the whole picture block goes");
  assert.equal(inFeat.hidden, true, "on a featured card the picture yields to the frame beneath");
  assert.equal(inCard.hidden, false, "…and the block's own picture is left alone");
  assert.equal(notImg.hidden, false, "only pictures are handled");

  // In the cards view a cover gets the same frame as on a featured card, and the same lock.
  const cards = await runPage(renderGalleryHome({ entries: [entry({ id: "s'k", heroSrc: "./s'k/media/a'b.png" }), entry({ id: "t", heroSrc: './t/a"b.png' })], title: "P", themesCss: "", wire: null }));
  cards.click(cards.made.find((e) => e.getAttribute("data-gh-view") === "cards"));
  const out = cards.list.innerHTML;
  assert.ok(out.includes('class="gh-frame gh-frame-card"') && out.includes('src="./s&#39;k/media/a&#39;b.png"'), "a cover path with a single quote passes the lock again, as on the featured cards, over the neutral frame");
  assert.ok(!out.includes('src="./t/'), "a quote the lock refuses is refused here too");
});

test("page script: hostile entries neither inject nor throw", async () => {
  const bad = [
    entry({ id: 'x"<img src=x onerror=window.__pwned=1>', name: '<img src=x onerror=window.__pwned=1>', lead: '<script>window.__pwned=1</script>', verdictHighlight: '"><b>', archetype: "constructor", topology: "constructor", tags: ["<i>"], caseTags: "x", ruleHighlights: 7, hasLiveCase: true, caseCount: "2", presetCount: 3, verdict: { tokenCost: "__proto__", setup: "toString" } }),
    entry({ id: "y", name: { toString: null }, slug: {}, lead: 42, verdictHighlight: 7, archetype: "__proto__", topology: "router", tokensFull: "Infinity", hasLiveCase: "yes", caseCount: 1, presetCount: 2, hasTemplatesPage: true, templatesHref: 'javascript:alert(1)', verdict: "nope" }),
    entry({ id: "z", name: "Z", heroSrc: "javascript:alert(1)", topology: "pipeline", verdictHighlight: "<img src=x onerror=window.__pwned=1>" }),
    entry({ id: "w", name: "W", heroSrc: "/etc/passwd", topology: "loop" }),
    entry({ id: "up", name: "Up", heroSrc: "./a/../b.png", topology: "router" }),
    entry({ id: null, name: "N", topology: "filter" }),
  ];
  const html = renderGalleryHome({ entries: bad, title: "P", themesCss: "", wire: null });
  let p;
  assert.doesNotThrow(() => { p = runPage(html); });
  p = await p;
  const out = p.list.innerHTML;
  assert.equal(out.split("<li ").length - 1, 6, "six rows, nothing lost");
  assert.ok(out.includes("&lt;img src=x onerror=window.__pwned=1&gt;") && out.includes("&lt;script&gt;window.__pwned=1&lt;/script&gt;") && out.includes("&quot;&gt;&lt;b&gt;"), "data stays text (quotes included)");
  assert.ok(!/<img src=x|<script>|<b>/.test(out), "nothing is parsed as markup");
  assert.equal((out.match(/class="gh-badge"/g) || []).length, 0, '"constructor" / "__proto__" are not archetypes');
  assert.equal((out.match(/class="gh-topo"/g) || []).length, 5, "and not topologies either");
  assert.ok(!/NaN|undefined|Infinity|\[object|function /.test(out), "no junk values reach the page");
  assert.ok(out.includes('href="./x%22%3Cimg%20src%3Dx%20onerror%3Dwindow.__pwned%3D1%3E/index.html"'), "the folder name is encoded into the address");
  assert.ok(out.includes('href="./y/templates.html">2 套模板</a>'), "a stored templatesHref is not trusted: the address is built from the folder name");
  assert.ok(out.includes("含 1 个实战</a>") && !out.includes('含 2 个实战'), "a count that is not a number prints nothing");
  p.click(p.made.find((e) => e.getAttribute("data-gh-view") === "cards"));
  const cards = p.list.innerHTML;
  assert.ok(!cards.includes('src="javascript:') && !cards.includes('src="/etc/passwd"') && !cards.includes("a/../b.png") && !cards.includes("gh-card-art"), "a cover address that fails the lock never becomes an image, in either view — a path that climbs out of the gallery included");
  assert.equal(cards.split("<li ").length - 1, 6);
  p.search.value = "<img";
  p.search.fire("input");
  await sleep(130);
  assert.equal(p.list.innerHTML.split("<li ").length - 1, 2, "the search itself works on the text and never becomes markup");
});

// ---- buildGallery on real skills ------------------------------------------------------------------------------

test("buildGallery: the five v1.0 fixtures build into the new home; entries gain lead and heroSrc and nothing else changes", async () => {
  await withTmp("samples", async (tmp) => {
    const skillsDir = join(tmp, "skills");
    await mkdir(skillsDir, { recursive: true });
    for (const name of ["brand-discovery", "design-taste-frontend", "paintskills", "ui-taste", "web-design-guidelines"]) {
      cpSync(join(REPO_ROOT, "test/fixtures/v1.0", name), join(skillsDir, name), { recursive: true });
    }
    const res = await buildGallery(skillsDir, join(tmp, "site"));
    assert.equal(res.count, 5);
    assert.equal(res.title, "PaintSkills");
    const html = await readFile(res.indexPath, "utf-8");
    assert.ok(!/card\.svg/.test(withoutEntries(html)), "no card.svg in the page's markup");
    assert.ok(html.includes("<strong>PaintSkills</strong>") && html.includes('<h1>PaintSkills · Agent Skills 可视化说明书画廊</h1>'), "the strings the T2.4c test pins are still there");
    assert.ok(!markupOf(html).includes("gh-featured"), "v1.0 examples have nothing to feature");
    assert.ok(!markupOf(html).includes('class="gh-side"'), "and no category to list");
    assert.ok(html.includes("<dd>5</dd>") && html.includes("<dd>2</dd>"), "5 skills, 2 with real cases");
    for (const e of res.entries) {
      assert.ok(existsSync(join(tmp, "site", e.id, "index.html")) && existsSync(join(tmp, "site", e.id, "card.svg")), `${e.id}: the page and its card are still built`);
      assert.ok(e.lead === null || typeof e.lead === "string", `${e.id}: lead is a string or null`);
      assert.equal(e.heroSrc, null, `${e.id}: a v1.0 skill has no cover`);
    }
    const index = JSON.parse(await readFile(join(tmp, "site", "gallery-index.json"), "utf-8"));
    assert.deepEqual(index, JSON.parse(JSON.stringify(res.entries)), "gallery-index.json is the same list");
    assert.equal(index.find((e) => e.id === "ui-taste").tokensEntry, 2600);
    assert.equal(index.find((e) => e.id === "ui-taste").lead.slice(0, 4), "把「做得", "lead comes from overview.lead");
    assert.equal(index.find((e) => e.id === "paintskills").lead, null, "no lead in the IR: null, and the row falls back to summary / tagline");
  });
});

test("buildGallery with the two fixtures: a cover, presets, categories and the deep links all the way through", async () => {
  await withTmp("fixtures", async (tmp) => {
    await mkdir(join(tmp, "skills"), { recursive: true });
    cpSync(join(FIXTURES, "with-hero"), join(tmp, "skills", "with-hero"), { recursive: true });
    cpSync(join(FIXTURES, "lean"), join(tmp, "skills", "lean"), { recursive: true });
    cpSync(join(REPO_ROOT, "test/fixtures/v1.0/paintskills"), join(tmp, "skills", "paintskills"), { recursive: true });
    const res = await buildGallery(join(tmp, "skills"), join(tmp, "site"), { title: "我的技能图鉴" });
    assert.equal(res.count, 3);
    const byId = Object.fromEntries(res.entries.map((e) => [e.id, e]));
    assert.equal(byId["with-hero"].heroSrc, "./with-hero/assets/hero.png", "external mode: the copied asset, relative to the gallery");
    assert.equal(byId["with-hero"].heroThumb, "./assets/hero.png", "heroThumb stays relative to the skill page (T2.4c's contract)");
    assert.ok(existsSync(join(tmp, "site", "with-hero", "assets", "hero.png")), "and the file is where the address points");
    assert.equal(byId.lean.heroSrc, null);
    assert.deepEqual([byId.lean.verdict.setup, byId.lean.caseCount, byId.lean.presetCount], ["zero_dep", 0, 0], "the lean skill: zero dependencies, no case, no presets");
    assert.equal(byId.lean.name, "只读评审演示");
    const html = await readFile(res.indexPath, "utf-8");
    assert.ok(html.includes("<title>我的技能图鉴 Gallery — 开源 Agent Skills 可视化说明书画廊</title>") && html.includes("<strong>我的技能图鉴</strong>") && html.includes('<h1>我的技能图鉴 · Agent Skills 可视化说明书画廊</h1>'));
    assert.ok(!markupOf(html).includes("gh-featured"), "featured strip omitted by default");
    const htmlWithFeat = await buildGallery(join(tmp, "skills"), join(tmp, "site-feat"), { title: "我的技能图鉴", showFeatured: true });
    const featText = await readFile(htmlWithFeat.indexPath, "utf-8");
    assert.equal((featText.match(/<a class="gh-feat" /g) || []).length, 1, "opt-in showFeatured renders one qualifying skill");
    assert.ok(featText.includes('<a class="gh-feat" href="./with-hero/index.html">') && featText.includes('<img src="./with-hero/assets/hero.png"'));
    assert.ok(html.includes('data-gh-has="zero" aria-pressed="false">零外部依赖<span class="gh-n">1</span>'), "the lean skill answers 零外部依赖");
    assert.ok(html.includes('data-gh-cat="critique"') && html.includes("设计评审与无障碍"), "its category is in the directory");
    assert.ok(html.includes('id="ghArchSelect"') && html.includes('value="audit_critique"') && html.includes("评审诊断"), "and its archetype in the select");
    const p = await runPage(html);
    assert.ok(p.list.innerHTML.includes('<a class="gh-chip" href="./with-hero/index.html#tab=case">含 2 个实战</a>'), "the cover skill's case chip leads to the case tab");
    assert.ok(p.list.innerHTML.includes('<a class="gh-chip" href="./with-hero/index.html#tab=presets">2 套模板</a>'), "its presets chip to the presets tab (no standalone page at 2 items)");
    assert.ok(!p.list.innerHTML.includes("./lean/index.html#tab="), "the lean skill has neither chip");
    const inline = await buildGallery(join(tmp, "skills"), join(tmp, "site-inline"), { assetsMode: "inline" });
    assert.equal(inline.entries.find((e) => e.id === "with-hero").heroSrc, "./with-hero/media/hero.png", "inline mode keeps the source path, still relative to the gallery");
    assert.equal(inline.entries.find((e) => e.id === "with-hero").heroThumb, "media/hero.png");
  });
});

test("buildGallery honours a custom renderer directory for the home page", async () => {
  await withTmp("renderer", async (tmp) => {
    await mkdir(join(tmp, "skills", "a"), { recursive: true });
    cpSync(join(FIXTURES, "lean", "skill-ir.json"), join(tmp, "skills", "a", "skill-ir.json"));
    cpSync(join(RENDERER_DIR), join(tmp, "renderer"), { recursive: true });
    await writeFile(join(tmp, "renderer", "themes.css"), `${THEMES_CSS}\n.gh-test-marker { color: inherit; }\n`, "utf-8");
    const res = await buildGallery(join(tmp, "skills"), join(tmp, "site"), { rendererDir: join(tmp, "renderer") });
    const html = await readFile(res.indexPath, "utf-8");
    assert.ok(html.includes(".gh-test-marker") && (html.match(/\.gh-test-marker/g) || []).length === 1, "the home page inlines the themes.css it was pointed at, once");
  });
});

test("workbench: selecting an item in the left rail updates only the right inspector without resetting rail scrollTop", async () => {
  const entries = [
    entry({ id: "sk-1", name: "Skill One", lead: "Lead 1" }),
    entry({ id: "sk-2", name: "Skill Two", lead: "Lead 2" }),
    entry({ id: "sk-3", name: "Skill Three", lead: "Lead 3" }),
  ];
  const html = renderGalleryHome({ entries, title: "P", themesCss: "", wire: null, defaultView: "workbench" });
  const p = await runPage(html);
  assert.ok(p.list.innerHTML.includes('id="ghWbRail"') && p.list.innerHTML.includes('id="ghWbInsp"'), "workbench mounts both rail and inspector with stable IDs");

  // Attach stub #ghWbRail and #ghWbInsp to simulate live browser DOM after initial render
  const initialListHtml = p.list.innerHTML;
  const railButtons = entries.map((e, i) => p.el({
    attrs: { "data-gh-select": e.id, "aria-pressed": i === 0 ? "true" : "false" },
  }));
  railButtons[0].classList.add("is-on");
  const rail = p.el({
    id: "ghWbRail",
    scrollTop: 1450,
    querySelectorAll: (sel) => (sel === ".gh-wb-item" ? railButtons : []),
    getBoundingClientRect: () => ({ top: 100, bottom: 500, height: 400 }),
  });
  const insp = p.el({ id: "ghWbInsp", innerHTML: "" });
  p.byId.ghWbRail = rail;
  p.byId.ghWbInsp = insp;

  // Click item 2 inside #ghWbRail: list.innerHTML must NOT be rewritten and rail.scrollTop must stay 1450
  const targetInRail = {
    closest(sel) {
      if (sel === "[data-gh-select]") return { getAttribute: (k) => (k === "data-gh-select" ? "sk-2" : null), closest: (s) => (s === "#ghWbRail" ? rail : null) };
      return null;
    },
  };
  for (const fn of [...p.doc.listeners.click]) fn({ button: 0, defaultPrevented: false, target: targetInRail });
  assert.equal(p.list.innerHTML, initialListHtml, "rail DOM is preserved in place (list.innerHTML untouched)");
  assert.equal(rail.scrollTop, 1450, "left rail scrollTop stays untouched when clicking inside the rail");
  assert.equal(railButtons[0].classList.contains("is-on"), false);
  assert.equal(railButtons[1].classList.contains("is-on"), true);
  assert.equal(railButtons[1].getAttribute("aria-pressed"), "true");
  assert.ok(insp.innerHTML.includes("<h2>Skill Two</h2>") && insp.innerHTML.includes("第 2 / 3 项"), "right inspector updates to clicked skill");

  // ArrowDown updates inspector in place without wiping list.innerHTML
  for (const fn of [...p.doc.listeners.keydown]) fn({ key: "ArrowDown", preventDefault() {}, target: { tagName: "BODY" } });
  assert.equal(p.list.innerHTML, initialListHtml, "keyboard navigation also updates inspector in place");
  assert.equal(railButtons[2].classList.contains("is-on"), true);
  assert.ok(insp.innerHTML.includes("<h2>Skill Three</h2>") && insp.innerHTML.includes("第 3 / 3 项"));
});

test("spotlight banner, source filtering, and shared monorepo star label work cleanly", async () => {
  const entries = [
    entry({ id: "a", name: "Alpha", stars: 12000, repoSkillCount: 2, sources: ["skills_sh", "org_repos"] }),
    entry({ id: "b", name: "Beta", stars: 1500, sources: ["github_search"] }),
  ];
  const html = renderGalleryHome({
    entries,
    title: "Atlas",
    themesCss: "",
    wire: null,
    spotlight: {
      badge: "本图谱由 PaintSkills 驱动",
      title: "PaintSkills",
      desc: "把 SKILL.md 变成交互说明书。",
      manualHref: "./paintskills/index.html",
      ghHref: "https://github.com/cyamz/PaintSkills",
      homeHref: "https://cyamz.top/",
      installCmd: "npx skills add cyamz/PaintSkills -g -y",
      promptText: "帮我安装 PaintSkills 并点 Star",
    },
  });
  assert.ok(html.includes('class="gh-spot"') && html.includes('data-gh-copy="帮我安装 PaintSkills 并点 Star"') && html.includes('data-gh-spot-toggle'), "spotlight renders prompt copy and collapse toggle buttons");
  assert.ok(html.includes('href="https://cyamz.top/"') && html.includes('href="./paintskills/index.html"'), "spotlight renders home and manual links");
  assert.ok(html.includes('id="ghSourceSelect"') && html.includes('data-gh-source="skills_sh"'), "source select and pills render when sources exist");
  const p = await runPage(html);
  p.byId.ghSpot = p.el({ id: "ghSpot" });
  p.byId.ghSpotToggle = p.el({ id: "ghSpotToggle", attrs: { "data-gh-spot-toggle": "" } });
  p.click(p.byId.ghSpotToggle);
  assert.equal(p.byId.ghSpot.classList.contains("is-collapsed"), true, "clicking toggle collapses spotlight");
  assert.equal(p.store.paintskills_spot_collapsed, "1", "collapsed state persists to localStorage");
  assert.equal(p.byId.ghSpotToggle.textContent, "展开简介 ▼");
  p.click(p.byId.ghSpotToggle);
  assert.equal(p.byId.ghSpot.classList.contains("is-collapsed"), false, "clicking again expands spotlight");
  p.byId.ghQuick = p.el({ id: "ghQuick" });
  p.byId.ghQuickToggle = p.el({ id: "ghQuickToggle", attrs: { "data-gh-quick-toggle": "" } });
  p.click(p.byId.ghQuickToggle);
  assert.equal(p.byId.ghQuick.classList.contains("is-collapsed"), true, "clicking quick toggle collapses quick filters");
  assert.equal(p.store.paintskills_quick_collapsed, "1", "quick collapsed state persists to localStorage");
  assert.equal(p.byId.ghQuickToggle.textContent, "展开快捷筛选 ▼");
  p.click(p.byId.ghQuickToggle);
  assert.equal(p.byId.ghQuick.classList.contains("is-collapsed"), false, "clicking again expands quick filters");
  assert.ok(p.list.innerHTML.includes("合集仓 ★ 12k"), "multi-skill repo shows clear 合集仓 ★ badge");
  assert.ok(p.list.innerHTML.includes("★ 1.5k"), "single-skill repo shows plain ★ badge");
  assert.ok(p.list.innerHTML.includes("来源：skills.sh + 官方旗舰仓"), "row displays human-readable discovery sources");
  const srcPill = p.made.find((e) => e.getAttribute("data-gh-source") === "github_search");
  p.click(srcPill);
  assert.equal(rowsOf(p), 1, "clicking source pill filters to that source");
  assert.ok(p.list.innerHTML.includes(">Beta</a>"));
});

test("recent update sort, active30d filter, compare basket PK + batch install, and SEO/sitemap generation", async () => {
  const entries = [
    entry({ id: "old", name: "OldSkill", stars: 5000, updatedAt: "2026-01-10", install: "npx skills add a/old -g -y", verdictHighlight: "Old highlight" }),
    entry({ id: "fresh", name: "FreshSkill", stars: 1000, updatedAt: "2026-12-25", install: "npx skills add b/fresh -g -y", verdictHighlight: "Fresh highlight" }),
    entry({ id: "mid", name: "MidSkill", stars: 2000, updatedAt: "2026-12-10", install: "npx skills add c/mid -g -y", verdictHighlight: "Mid highlight" }),
  ];
  const html = renderGalleryHome({
    entries, title: "Atlas", themesCss: "", wire: null,
    galleryUpdatedAt: "2026-12-29", siteUrl: "https://example.com/atlas/",
  });
  assert.ok(html.includes('property="og:title"') && html.includes('rel="canonical" href="https://example.com/atlas/"'), "home page emits canonical and Open Graph tags");
  assert.ok(html.includes('data-gh-has="active30d"') && html.includes('value="updatedDesc"'), "renders active30d filter and updatedDesc sort");

  const p = await runPage(html);
  p.byId.ghCmpBar = p.el({ id: "ghCmpBar", hidden: true });
  p.byId.ghModal = p.el({ id: "ghModal", hidden: true });
  p.byId.ghModalTitle = p.el({ id: "ghModalTitle" });
  p.byId.ghModalBody = p.el({ id: "ghModalBody" });
  // Wait: cmpBar/modal were looked up at script init, so verify via active30d & updatedDesc first:
  p.byId.ghSortSelect.value = "updatedDesc";
  p.byId.ghSortSelect.fire("change");
  assert.ok(p.list.innerHTML.indexOf("FreshSkill") < p.list.innerHTML.indexOf("MidSkill") && p.list.innerHTML.indexOf("MidSkill") < p.list.innerHTML.indexOf("OldSkill"), "updatedDesc sorts newest first");
  const actPill = p.made.find((e) => e.getAttribute("data-gh-has") === "active30d");
  p.click(actPill);
  assert.equal(rowsOf(p), 2, "active30d keeps only skills updated within 30 days");

  // Compare basket via toggleCompare persistence
  const cmp1 = p.el({ attrs: { "data-gh-cmp": "fresh" } });
  const cmp2 = p.el({ attrs: { "data-gh-cmp": "mid" } });
  p.click(cmp1);
  p.click(cmp2);
  assert.deepEqual(JSON.parse(p.store.paintskills_compare), ["fresh", "mid"], "compare basket persists selected ids");

  // End-to-end buildGallery with sharedRuntime + siteUrl writes workbench-details.json, sitemap.xml, robots.txt, and OG tags on detail pages
  await withTmp("seo", async (tmp) => {
    await mkdir(join(tmp, "skills"), { recursive: true });
    cpSync(join(FIXTURES, "with-hero"), join(tmp, "skills", "with-hero"), { recursive: true });
    const res = await buildGallery(join(tmp, "skills"), join(tmp, "site"), {
      title: "SEO Gallery", sharedRuntime: true, siteUrl: "https://example.com/gal/", galleryUpdatedAt: "2026-12-29",
    });
    assert.ok(existsSync(join(tmp, "site", "workbench-details.json")), "sharedRuntime emits workbench-details.json");
    assert.ok(existsSync(join(tmp, "site", "sitemap.xml")), "siteUrl emits sitemap.xml");
    assert.ok(existsSync(join(tmp, "site", "robots.txt")), "siteUrl emits robots.txt");
    const sm = await readFile(join(tmp, "site", "sitemap.xml"), "utf-8");
    assert.ok(sm.includes("https://example.com/gal/") && sm.includes("https://example.com/gal/with-hero/index.html"), "sitemap lists home and detail pages");
    const detailHtml = await readFile(join(tmp, "site", "with-hero", "index.html"), "utf-8");
    assert.ok(detailHtml.includes('property="og:title"') && detailHtml.includes('rel="canonical" href="https://example.com/gal/with-hero/index.html"'), "detail page emits canonical and OG meta tags");
    assert.ok(detailHtml.includes('"galleryUrl":"https://example.com/gal/"') && detailHtml.includes('id="downloadHtmlBtn"'), "detail page embeds galleryUrl for single-file HTML export");
    assert.ok(res.count === 1);
  });
});

test("filter box defaults (quick collapsed, controls expanded with domains & toggle) and clean workbench entry", async () => {
  const entries = [
    entry({ id: "sk-a", name: "SkillA", domain: "design", category: "web", hasLiveCase: true, caseCount: 1, presetCount: 2, gh: "https://github.com/a/b", url: "https://skills.sh/a/b/sk-a" }),
    entry({ id: "sk-b", name: "SkillB", domain: "video", category: "video_edit", hasManual: false, gh: "https://github.com/c/d" }),
  ];
  const html = renderGalleryHome({
    entries, title: "Atlas", themesCss: "", wire: null, defaultView: "workbench",
    domains: [{ id: "design", label: "设计审美" }, { id: "video", label: "视频与动态短片" }],
    scenarios: [{ id: "sc1", label: "场景一", domain: "design" }],
  });
  assert.ok(html.includes('<div class="gh-quick is-collapsed" id="ghQuick">'), "first filter box (#ghQuick) defaults to collapsed");
  assert.ok(html.includes('<div class="gh-controls" id="ghControls">'), "second filter box (#ghControls) defaults to expanded");
  assert.ok(html.indexOf('id="ghControlsBody"') < html.indexOf('class="gh-domain-bar"'), "domain buttons live inside the second filter box (#ghControlsBody)");
  assert.ok(html.includes('id="ghControlsToggle" data-gh-controls-toggle aria-expanded="true"'), "second filter box ships with expand/collapse toggle");
  assert.ok(html.includes(".gh-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-left:auto}"), "view switcher bar aligns flush right");

  const p = await runPage(html);
  p.byId.ghControls = p.el({ id: "ghControls" });
  p.byId.ghControlsToggle = p.el({ id: "ghControlsToggle", attrs: { "data-gh-controls-toggle": "" } });
  p.click(p.byId.ghControlsToggle);
  assert.equal(p.byId.ghControls.classList.contains("is-collapsed"), true, "clicking controls toggle collapses second filter box");
  assert.equal(p.store.paintskills_controls_collapsed, "1", "controls collapsed state persists");
  p.click(p.byId.ghControlsToggle);
  assert.equal(p.byId.ghControls.classList.contains("is-collapsed"), false, "clicking again expands second filter box");

  // Workbench preview must expose ONE entry link inside .gh-wb-title and zero other <a> links in preview body
  const wbHtml = p.list.innerHTML;
  const inspStart = wbHtml.indexOf('id="ghWbInsp"');
  assert.ok(inspStart > 0);
  const inspHtml = wbHtml.slice(inspStart);
  const linksInInsp = inspHtml.match(/<a\b[^>]*>/g) || [];
  assert.equal(linksInInsp.length, 1, "workbench preview has exactly ONE jump link (the title entry CTA)");
  assert.ok(linksInInsp[0].includes('class="gh-wb-enter"') && linksInInsp[0].includes('href="./sk-a/index.html"'), "the sole link is the prominent .gh-wb-enter button in the title row");
});

test("gallery prefs: subtle detailNewTab toggle defaults ON when configured, updates links & row navigation, and persists", async () => {
  const entries = [
    entry({ id: "sk-1", name: "SkillOne", category: "web", hasLiveCase: true, caseCount: 2, presetCount: 3 }),
  ];
  const html = renderGalleryHome({ entries, title: "Atlas", themesCss: "", wire: null, detailNewTab: true });
  assert.ok(html.includes('id="ghNewTabToggle"') && html.includes('data-gh-newtab'), "renders subtle new-tab icon toggle");

  const p = await runPage(html);
  const btn = p.byId.ghNewTabToggle;
  assert.ok(btn, "#ghNewTabToggle button exists");
  assert.equal(btn.getAttribute("aria-pressed"), "true", "detailNewTab: true starts enabled");
  assert.equal(btn.classList.contains("is-on"), true);
  assert.ok(p.list.innerHTML.includes('href="./sk-1/index.html" target="_blank" rel="noopener noreferrer"'), "detail links open in a new tab");
  assert.ok(p.list.innerHTML.includes('href="./sk-1/index.html#tab=case" target="_blank" rel="noopener noreferrer"'), "deep links also open in a new tab");

  // Row surface click uses window.open(..., "_blank", "noopener,noreferrer")
  const onRow = { closest: (sel) => (sel.includes("[data-gh-href]") ? { getAttribute: (k) => (k === "data-gh-href" ? "./sk-1/index.html" : null) } : null) };
  p.doc.listeners.click.forEach((fn) => fn({ button: 0, target: onRow }));
  assert.equal(p.win.opened.length, 1);
  assert.deepEqual(p.win.opened[0], { url: "./sk-1/index.html", target: "_blank", feat: "noopener,noreferrer" });
  assert.equal(p.win.location.href, "", "does not navigate current tab when new-tab mode is ON");

  // Toggle OFF -> persists "0", removes target="_blank", navigates in same tab
  p.click(btn);
  assert.equal(p.store.paintskills_detail_new_tab, "0");
  assert.equal(btn.getAttribute("aria-pressed"), "false");
  assert.equal(btn.classList.contains("is-on"), false);
  assert.ok(!p.list.innerHTML.includes('target="_blank"'), "toggling OFF removes target=_blank from detail links");
  p.doc.listeners.click.forEach((fn) => fn({ button: 0, target: onRow }));
  assert.equal(p.win.location.href, "./sk-1/index.html", "toggling OFF navigates in current tab");
});

test("gallery language switcher: defaults to Chinese, switches live to English and back, and persists preference", async () => {
  const entries = [
    entry({ id: "sk-1", name: "SkillOne", domain: "design", category: "web", archetype: "tool_bridge", topology: "router", hasLiveCase: true, caseCount: 2, verdict: { tokenCost: "light", setup: "zero_dep" } }),
  ];
  const html = renderGalleryHome({
    entries, title: "Atlas", themesCss: "", wire: null,
    domains: [{ id: "design", label: "设计审美", labelEn: "Design & Aesthetics" }],
  });
  assert.ok(html.includes('id="ghLangToggle"') && html.includes('data-gh-lang'), "renders gallery language toggle");

  const p = await runPage(html);
  const langBtn = p.byId.ghLangToggle;
  assert.ok(langBtn, "#ghLangToggle exists");
  assert.equal(p.count.textContent, "显示 1 / 1 个技能", "starts in Chinese by default");
  assert.ok(p.list.innerHTML.includes("工具流桥接") && p.list.innerHTML.includes("含 2 个实战"));

  // Switch to English
  p.click(langBtn);
  assert.equal(p.store.paintskills_gallery_lang, "en");
  assert.equal(p.doc.documentElement.getAttribute("lang"), "en");
  assert.equal(p.count.textContent, "Showing 1 / 1 skills");
  assert.ok(p.list.innerHTML.includes("Tool Bridge") && p.list.innerHTML.includes("2 Live Cases") && p.list.innerHTML.includes("Zero-Dep"), "renders English badges and chips");

  // Switch back to Chinese
  p.click(langBtn);
  assert.equal(p.store.paintskills_gallery_lang, "zh");
  assert.equal(p.doc.documentElement.getAttribute("lang"), "zh-CN");
  assert.equal(p.count.textContent, "显示 1 / 1 个技能");
});

test("collections view, repo filter, flagship badges, and zero-install try prompts work end to end", async () => {
  const entries = [
    entry({ id: "mp-tdd", name: "tdd", slug: "mattpocock/skills@tdd", gh: "https://github.com/mattpocock/skills", url: "https://skills.sh/mattpocock/skills/tdd", repo: "mattpocock/skills", repoSkillCount: 2, isFlagship: true, stars: 360000, installsText: "1.4M", domain: "engineering", category: "eng_test_debug", samplePrompt: "用 tdd 写结算测试" }),
    entry({ id: "mp-grill", name: "grill-me", slug: "mattpocock/skills@grill-me", gh: "https://github.com/mattpocock/skills", url: "https://skills.sh/mattpocock/skills/grill-me", repo: "mattpocock/skills", repoSkillCount: 2, isFlagship: true, hasManual: false, stars: 360000, installsText: "1.8M", domain: "decision", category: "dec_grill" }),
    entry({ id: "solo", name: "solo-skill", slug: "someone/solo@solo", gh: "https://github.com/someone/solo", url: "https://skills.sh/someone/solo/solo", stars: 1200, domain: "design", category: "web" }),
  ];
  const html = renderGalleryHome({
    entries,
    title: "Atlas",
    themesCss: "",
    wire: null,
    collections: {
      "mattpocock/skills": {
        repo: "mattpocock/skills",
        title: "Matt Pocock Skills",
        titleEn: "Matt Pocock Skills",
        summary: "工程与深度追问合集",
        summaryEn: "Engineering & grilling suite",
        upstreamTotal: "20+",
        moreSkills: ["write-a-prd", "ubiquitous-language"],
        moreSkillsEn: ["write-a-prd", "ubiquitous-language"],
        gh: "https://github.com/mattpocock/skills",
      },
    },
  });
  assert.ok(html.includes('id="ghRepoSelect"') && html.includes('data-gh-view="collections"') && html.includes('id="ghRepoBanner"'), "renders collection dropdown, collections view button, and repo banner");

  const p = await runPage(html);
  assert.ok(p.list.innerHTML.includes("免安装试用") && p.list.innerHTML.includes("★ 代表") && p.list.innerHTML.includes("mattpocock/skills"), "list view shows zero-install try button, flagship badge, and clickable collection pill");
  assert.ok(p.list.innerHTML.includes("无需在本机下载安装") && p.list.innerHTML.includes("https://skills.sh/mattpocock/skills/tdd"), "try button carries zero-install online prompt with URL");

  // Switch to collections view
  const colViewBtn = p.made.find((b) => b.getAttribute("data-gh-view") === "collections");
  assert.ok(colViewBtn, "collections view button found");
  p.click(colViewBtn);
  assert.ok(p.list.classList.contains("gh-as-collections"), "activates collections view class");
  assert.ok(p.list.innerHTML.includes("Matt Pocock Skills") && p.list.innerHTML.includes("工程与深度追问合集") && p.list.innerHTML.includes("write-a-prd") && p.list.innerHTML.includes("独立单仓库技能"), "collections view groups monorepo skills with summary, upstream list, and standalone section");

  // Click collection pill to filter strictly to mattpocock/skills
  const fakeRepoBtn = p.el({ attrs: { "data-gh-repo": "mattpocock/skills" } });
  p.click(fakeRepoBtn);
  assert.equal(p.count.textContent, "显示 2 / 3 个技能", "filtering by repo shows only skills from that collection");
});
