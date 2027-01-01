import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { cpSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { buildSkillHtml } from "../src/builder.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const RENDERER_DIR = join(REPO_ROOT, "renderer");
const FIXTURES = join(REPO_ROOT, "test/fixtures/t2.1");
const TAB_IDS = ["overview", "flow", "rules", "presets", "case", "disclosure"];
const RULE_LEVELS = ["redline", "checked", "required", "advice"];

const source = async (name) => readFile(join(RENDERER_DIR, name), "utf-8");
const count = (haystack, needle) => haystack.split(needle).length - 1;
const json = async (path) => JSON.parse(await readFile(path, "utf-8"));
const fixture = (name, file = "skill-ir.json") => json(join(FIXTURES, name, file));
const example = (name, file = "skill-ir.json") => json(join(REPO_ROOT, "test/fixtures/v1.0", name, file));

async function withTmp(prefix, fn) {
  const tmp = await mkdtemp(join(tmpdir(), `ps-t21-${prefix}-`));
  try {
    return await fn(tmp);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

// The host runtime is a classic-script IIFE. Run it in THIS realm with bare globals: at load it
// only reads window.__PAINTSKILLS_DATA__, builds the flow animator and waits for a "load" that is
// never fired here, so the helpers it exports can be called without a document.
async function loadHost() {
  const win = { addEventListener() {} };
  vm.runInThisContext(
    `(function (window, document, navigator, localStorage, history, createFlowAnimator) {\n${await source("app.js")}\n})`,
    { filename: "app.js" },
  )(win, undefined, { userAgent: "node" }, undefined, undefined, () => ({}));
  return win.PaintSkillsHost;
}
const H = await loadHost();

test("host runtime loads without a document and exports its pure helpers frozen", () => {
  assert.deepEqual([...H.TAB_IDS], TAB_IDS);
  assert.ok(Object.isFrozen(H) && Object.isFrozen(H.ARCHETYPE));
});

// ---- shell and theme tokens -------------------------------------------------------------------------------
test("shell.html: the remembered theme is applied before the stylesheet; every new block has its container; tabs are wired for assistive tech", async () => {
  const shell = await source("shell.html");
  const themeScript = shell.indexOf('localStorage.getItem("paintskills_theme")');
  const styleTag = shell.indexOf("<style>{{CSS}}</style>");
  assert.ok(themeScript > 0 && themeScript < styleTag, "the theme script runs before the first paint, ahead of the CSS");
  assert.match(shell.slice(themeScript, styleTag), /\/\^\(paper\|archify\|blueprint\|swiss\)\$\/\.test/, "only the four theme ids are accepted");
  for (const id of ["verdictStrip", "boundaryBar", "heroCard", "sourceStrip", "preflight", "suiteNav", "relatedStrip", "ruleLevelPills", "nodePop"]) {
    assert.equal(count(shell, `id="${id}"`), 1, `${id} appears exactly once`);
  }
  for (const id of TAB_IDS) {
    assert.ok(shell.includes(`id="tabbtn-${id}" data-tab="tab-${id}" role="tab"`), `tab button ${id}`);
    assert.ok(shell.includes(`aria-controls="tab-${id}"`), `tab button ${id} controls its panel`);
    assert.ok(shell.includes(`aria-labelledby="tabbtn-${id}"`), `panel ${id} is named by its button`);
  }
  // Containers start hidden: a v1.0 page shows them only if its data fills them.
  assert.match(shell, /<div class="vd-strip" id="verdictStrip" hidden>/);
  assert.match(shell, /<div id="heroCard" hidden>/);
  assert.match(shell, /<div class="sc-pills" id="ruleLevelPills" hidden>/);
  assert.doesNotMatch(shell, /tag-warn|provenance-line/, "the loud disclaimer is gone from the shell");
  for (const p of ["{{TITLE}}", "{{THEME}}", "{{HOME_HREF}}", "{{CSS}}", "{{JS}}", "{{DATA_JSON}}"]) assert.equal(count(shell, p), 1, `${p} once`);
});

test("themes.css: derived accent-ink with a plain fallback, ink-filled selected states, and the faintest text colour clears 4.5:1 in all four themes", async () => {
  const css = await source("themes.css");
  const mix = css.indexOf("--accent-ink: color-mix(in srgb, var(--accent) 70%, var(--ink-1));");
  const plain = css.indexOf("--accent-ink: var(--accent);");
  assert.ok(plain > 0 && plain < mix, "the plain line comes first so a browser without color-mix keeps the accent");
  for (const sel of [".sc-pill.active", ".subtab-btn.active", ".btn-primary"]) {
    assert.ok(css.includes(`${sel} { background: var(--ink-1); border-color: var(--ink-1); color: var(--bg-surface); }`), `${sel} is ink-filled: an accent fill with canvas text is 3.2–3.4:1 in swiss`);
  }
  assert.ok(css.includes(".theme-btn.active { background: var(--ink-1); color: var(--bg-surface); }"), ".theme-btn.active is ink-filled");
  assert.doesNotMatch(css, /\.main-tab\.active \{ color: var\(--accent\);/, "active tab text uses accent-ink");
  assert.doesNotMatch(css, /\.tag-accent \{[^}]*color: var\(--accent\);/, "accent tags use accent-ink");
  // WCAG relative luminance of each theme's --ink-3 against its canvas / surface / elevated.
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const themes = [...css.matchAll(/\[data-theme="(\w+)"\] \{([^}]*)\}/g)].map((m) => ({
    name: m[1],
    ink3: /--ink-3:\s*(#[0-9A-Fa-f]{6})/.exec(m[2])[1],
    bgs: [...m[2].matchAll(/--bg-(?:canvas|surface|elevated):\s*(#[0-9A-Fa-f]{6})/g)].map((x) => x[1]),
  }));
  assert.equal(themes.length, 4);
  for (const t of themes) {
    assert.equal(t.bgs.length, 3, `${t.name}: three opaque backgrounds`);
    for (const bg of t.bgs) assert.ok(ratio(t.ink3, bg) >= 4.5, `${t.name}: --ink-3 ${t.ink3} on ${bg} is ${ratio(t.ink3, bg).toFixed(2)}:1`);
  }
});

// ---- address bar and URL lock (pure) ----------------------------------------------------------------------
test("parseHash: tab, case, both joined with &, and every bad input", () => {
  const cases = [
    ["#tab=rules", { tab: "rules", case: "" }],
    ["#case=night%20dashboard", { tab: "", case: "night dashboard" }],
    ["#tab=case&case=poster+run", { tab: "case", case: "poster run" }, "the presets module's deep link"],
    ["#tab=CASE&case=a&case=b", { tab: "CASE", case: "a" }, "keys are case-insensitive, values keep their case, the first value wins"],
    ["tab=flow", { tab: "flow", case: "" }, "the leading # is optional"],
    ["#tab=bogus", { tab: "bogus", case: "" }, "the router validates the id, not the parser"],
    ["#tab=<>script", { tab: "<>script", case: "" }, "still only a string"],
    ["#tab=rules&junk", { tab: "rules", case: "" }],
    ["", { tab: "", case: "" }],
    ["#", { tab: "", case: "" }],
    ["#tab=", { tab: "", case: "" }],
    ["#case=%E0%A4%A", { tab: "", case: "" }, "a broken escape is dropped"],
    ["#foo=bar", { tab: "", case: "" }],
    [null, { tab: "", case: "" }],
    [undefined, { tab: "", case: "" }],
    [42, { tab: "", case: "" }],
    ["#" + "a".repeat(3000), { tab: "", case: "" }, "an absurd address is dropped whole"],
  ];
  for (const [input, want, why] of cases) assert.deepEqual({ ...H.parseHash(input) }, want, why || String(input));
});

test("safeUrl / safePic: the same fail-closed lock as the two modules", () => {
  const refused = ["", "   ", "javascript:alert(1)", "JavaScript:alert(1)", "java\tscript:alert(1)", "data:text/html,<b>", "vbscript:x", "file:///C:/x", "//evil.example", "\\/\\/evil.example", "/\\evil.example", "\\\\host\\x", "/abs/path", "\\path", 'a"b', "a<b", "a>b", "a`b", "a\u0000b", "blob:1", null, undefined, 7, {}];
  for (const u of refused) assert.equal(H.safeUrl(u), "", `refuse ${JSON.stringify(u)}`);
  const allowed = [["https://skills.sh/a/b", "https://skills.sh/a/b"], ["HTTP://x.example", "HTTP://x.example"], ["mailto:a@b.c", "mailto:a@b.c"], ["../ui-taste/index.html", "../ui-taste/index.html"], ["  ./a.html?q=1&r=2  ", "./a.html?q=1&r=2"], ["#tab=case", "#tab=case"]];
  for (const [u, want] of allowed) assert.equal(H.safeUrl(u), want, `allow ${u}`);
  assert.equal(H.safePic("data:image/png;base64,AAAA"), "data:image/png;base64,AAAA", "a data: picture is fine as an img source");
  assert.equal(H.safePic("data:image/svg+xml,<svg onload=alert(1)>"), "data:image/svg+xml,<svg onload=alert(1)>", "as an img source an SVG never runs scripts — the modules' rule; the markup is escaped on the way out");
  assert.equal(H.safePic("data:image/png\u0000;base64,AAAA"), "", "…but a control character is refused");
  assert.equal(H.safePic("data:text/html,<b>x</b>"), "");
  assert.equal(H.safePic("/etc/passwd"), "");
});

// ---- tab routing against a fake document ------------------------------------------------------------------
function fakePage({ presetsHidden = false } = {}) {
  const el = (init) => {
    const o = { ...init, cls: new Set(), attrs: {}, tabIndex: 0 };
    o.classList = { toggle: (c, on) => { if (on) o.cls.add(c); else o.cls.delete(c); } };
    o.setAttribute = (k, v) => { o.attrs[k] = v; };
    return o;
  };
  const tabs = TAB_IDS.map((id) => el({ dataset: { tab: `tab-${id}` }, hidden: id === "presets" && presetsHidden }));
  const panels = TAB_IDS.map((id) => el({ id: `tab-${id}` }));
  tabs[0].cls.add("active");
  panels[0].cls.add("active");
  const doc = {
    querySelector: (sel) => {
      const m = /^\.main-tab\[data-tab="tab-([a-z]+)"\]$/.exec(sel);
      return m ? tabs.find((t) => t.dataset.tab === `tab-${m[1]}`) || null : null;
    },
    querySelectorAll: (sel) => (sel === ".main-tab" ? tabs : sel === ".tab-panel" ? panels : []),
  };
  const win = { scrollY: 0, scrolled: [], scrollTo(x, y) { this.scrolled.push([x, y]); }, location: { hash: "" }, history: { replaced: [], replaceState(_s, _t, url) { this.replaced.push(url); } } };
  const shown = [];
  const changed = [];
  const router = H.createTabRouter({ document: doc, window: win, showCase: (id) => { shown.push(id); return id !== "nope"; }, onChange: (id) => changed.push(id) });
  const active = () => ({ tab: tabs.filter((t) => t.cls.has("active")).map((t) => t.dataset.tab), panel: panels.filter((p) => p.cls.has("active")).map((p) => p.id) });
  return { router, tabs, panels, win, shown, changed, active };
}

test("createTabRouter: activateTab is the one door — classes, aria, roving tabindex, panel, address bar, scroll", () => {
  const p = fakePage();
  assert.deepEqual(p.active(), { tab: ["tab-overview"], panel: ["tab-overview"] });
  assert.equal(p.router.activateTab("rules"), true);
  assert.deepEqual(p.active(), { tab: ["tab-rules"], panel: ["tab-rules"] });
  assert.equal(p.tabs[2].attrs["aria-selected"], "true");
  assert.equal(p.tabs[2].tabIndex, 0);
  assert.ok(p.tabs.filter((_, i) => i !== 2).every((t) => t.attrs["aria-selected"] === "false" && t.tabIndex === -1), "every other tab is unselected and out of the tab order");
  assert.deepEqual(p.win.history.replaced, ["#tab=rules"], "the tab is mirrored into the address bar");
  assert.deepEqual(p.win.scrolled, [], "no scroll while the page is already at the top");
  assert.deepEqual(p.changed, ["rules"]);
  p.win.scrollY = 480;
  p.router.activateTab("flow");
  assert.deepEqual(p.win.scrolled, [[0, 0]], "a reader deep in a long tab is taken back to the top of the new one");
  p.router.activateTab("rules", { hash: false });
  assert.deepEqual(p.win.history.replaced, ["#tab=rules", "#tab=flow"], "hash:false leaves the address alone");
  for (const bad of ["bogus", "", "constructor", "__proto__", "tab-rules", null, undefined]) assert.equal(p.router.activateTab(bad), false, `no-op for ${String(bad)}`);
  assert.deepEqual(p.active(), { tab: ["tab-rules"], panel: ["tab-rules"] }, "a refused id changes nothing");
  assert.equal(p.router.tabButton("rules").dataset.tab, "tab-rules", "short id → panel id mapping");
  assert.equal(p.router.tabButton("nope"), null);
});

test("createTabRouter: a hidden tab cannot be reached; navigate() picks the case; applyHash() reads tab, case or both", () => {
  const p = fakePage();
  assert.equal(p.router.navigate("case", "night dashboard"), true);
  assert.deepEqual(p.active(), { tab: ["tab-case"], panel: ["tab-case"] }, "the review finding: 'case' used to look for data-tab=\"case\" and never switched");
  assert.deepEqual(p.shown, ["night dashboard"]);
  assert.deepEqual(p.win.history.replaced, ["#tab=case&case=night%20dashboard"]);
  assert.equal(p.router.navigate("case", "nope"), false, "an unknown case id is reported, the tab is still shown");
  assert.equal(p.router.navigate("presets"), true, "no case id: just the tab");
  assert.deepEqual(p.win.history.replaced.at(-1), "#tab=presets", "a case id is only written for the case tab");
  p.win.history.replaced.length = 0;

  p.win.location.hash = "#tab=rules";
  assert.equal(p.router.applyHash(), true);
  assert.deepEqual(p.active(), { tab: ["tab-rules"], panel: ["tab-rules"] });
  p.win.location.hash = "#case=poster%20run";
  assert.equal(p.router.applyHash(), true);
  assert.deepEqual(p.active(), { tab: ["tab-case"], panel: ["tab-case"] }, "a bare #case= means the case tab");
  assert.equal(p.shown.at(-1), "poster run");
  p.win.location.hash = "#tab=case&case=night-dashboard";
  assert.equal(p.router.applyHash(), true);
  assert.equal(p.shown.at(-1), "night-dashboard");
  assert.equal(p.shown.length, 4);
  p.win.location.hash = "#tab=presets&case=ignored";
  assert.equal(p.router.applyHash(), true);
  assert.equal(p.shown.length, 4, "a case id on another tab is not passed to the stage");
  assert.deepEqual(p.active(), { tab: ["tab-presets"], panel: ["tab-presets"] });
  const before = { ...p.active() };
  for (const bad of ["", "#", "#tab=bogus", "#tab=CASE%ZZ", "#foo=1"]) {
    p.win.location.hash = bad;
    assert.equal(p.router.applyHash(), false, `ignored: ${bad}`);
  }
  assert.deepEqual(p.active(), before);
  assert.deepEqual(p.win.history.replaced, [], "reading the address bar never writes it back");

  const h = fakePage({ presetsHidden: true });
  h.win.location.hash = "#tab=presets";
  assert.equal(h.router.applyHash(), false);
  assert.equal(h.router.navigate("presets"), false, "a page without presets has no presets tab to go to");
  assert.deepEqual(h.active(), { tab: ["tab-overview"], panel: ["tab-overview"] });
  // Same address, same meaning on every page: a tab named in the address decides, so the case id
  // is not a case request here either (it used to open the case tab on pages without presets).
  h.win.location.hash = "#tab=presets&case=poster%20run";
  assert.equal(h.router.applyHash(), false, "an unknown tab never falls back to the case tab");
  assert.deepEqual(h.shown, []);
  assert.deepEqual(h.active(), { tab: ["tab-overview"], panel: ["tab-overview"] });

  const x = fakePage();
  x.win.history.replaceState = () => { throw new Error("blocked"); };
  assert.equal(x.router.activateTab("rules"), true, "a browser that refuses replaceState still switches the tab");
});

// ---- verdict strip ----------------------------------------------------------------------------------------
test("verdictCells / verdictHtml: four cells on a v1.1 IR, each dropped when its data is missing, nothing on v1.0", async () => {
  const full = await fixture("full");
  const model = H.verdictCells(full);
  assert.deepEqual(model.cells.map((c) => c.id), ["archetype", "rigor", "token", "setup"]);
  assert.deepEqual(model.cells[0].tags, ["开发工程", "core", "467K 次安装", "兼 套件总纲"]);
  assert.equal(model.cells[1].tier, "script_checked");
  assert.deepEqual(model.cells[3].requires, ["Node.js 18+", "Chrome（截图核对用）", "可访问本地端口"]);
  assert.equal(model.cells[3].readOnly, false);
  assert.equal(model.cells[3].modifies, false, "only audit_critique announces that it writes");
  assert.equal(model.highlight, "改完自动按真实尺寸截图核对，不靠嘴说好看。");

  const html = H.verdictHtml(full);
  for (const s of ["工具流桥接", "规则硬核度", "带机检脚本", "上下文负担", "入口 3,206 tok · 全量 36,697 tok", "开箱门槛", "需浏览器", "可访问本地端口", "✓ 亮点", "! 注意", 'class="vd-bar"', "只管网页界面", "aria-label=\"上下文负担：重\""]) assert.ok(html.includes(s), s);
  assert.equal(count(html, 'class="vd-bar"'), 1);
  assert.equal(count(/<span class="vd-bar"[^>]*>(.*?)<\/span>/.exec(html)[1], "is-on"), 3, "heavy = all three segments lit");
  assert.ok(!html.includes('vd-tier">带机检脚本<'), "no tier tag when the label already is the tier caption");
  assert.ok(html.includes('vd-tier">需浏览器或媒体引擎<'), "the tier tag shows when the label differs");

  const partial = structuredClone(full);
  delete partial.verdict.token_cost;
  delete partial.meta.archetype;
  assert.deepEqual(H.verdictCells(partial).cells.map((c) => c.id), ["rigor", "setup"]);
  delete partial.verdict;
  assert.deepEqual({ ...H.verdictCells(partial) }, { cells: [], highlight: "", caveat: "" });
  assert.equal(H.verdictHtml(partial), "", "no strip at all");
  const lone = H.verdictHtml({ verdict: { highlight: "只有一句亮点" } });
  assert.ok(lone.includes('<div class="vd-grid"></div>') && !lone.includes("vd-cell"), "a lone highlight: no cells");
  assert.ok(lone.includes('<span class="vd-mark">✓ 亮点</span><span>只有一句亮点</span>') && !lone.includes("vd-warn"), "…but still the pair row");

  for (const [mutate, drop] of [
    [(ir) => { ir.verdict.rigor.tier = "constructor"; }, "rigor"],
    [(ir) => { ir.verdict.setup.tier = "__proto__"; }, "setup"],
    [(ir) => { ir.meta.archetype = "constructor"; ir.meta.category = "toString"; }, "archetype"],
    [(ir) => { ir.verdict.rigor.label = "  "; }, "rigor"],
    [(ir) => { ir.meta.token_budget.full = "36697"; }, "token"],
    [(ir) => { ir.verdict.token_cost.tier = "toString"; }, "token"],
  ]) {
    const ir = structuredClone(full);
    mutate(ir);
    assert.ok(!H.verdictCells(ir).cells.some((c) => c.id === drop), `${drop} is dropped for a hostile / malformed value`);
  }
  const audit = await fixture("audit");
  assert.equal(H.verdictCells(audit).cells.find((c) => c.id === "setup").readOnly, true);
  assert.ok(H.verdictHtml(audit).includes("只读安全"));
  const writes = structuredClone(audit);
  writes.verdict.read_only = false;
  assert.equal(H.verdictCells(writes).cells.find((c) => c.id === "setup").modifies, true);
  assert.ok(H.verdictHtml(writes).includes("会修改代码"));

  for (const name of ["ui-taste", "brand-discovery"]) {
    const v10 = await example(name);
    assert.deepEqual({ ...H.verdictCells(v10) }, { cells: [], highlight: "", caveat: "" }, `${name} is v1.0`);
    assert.equal(H.verdictHtml(v10), "");
  }
});

// ---- hero preview, archetype blocks, related --------------------------------------------------------------
test("heroHtml: the hero case, or the first presets, or nothing; pictures pass the lock", async () => {
  const full = await fixture("full");
  const live = await fixture("full", "live-case.json");
  const hero = H.heroHtml(full, live);
  assert.ok(hero.includes('class="card hv-card"'));
  assert.ok(hero.includes('src="assets/hero.png"'), "the thumbnail path is the one the build rewrote");
  assert.ok(hero.includes('<strong class="hv-metric">强调色 3 → 1</strong>'));
  assert.ok(hero.includes('data-go-tab="case" data-go-case="night-dashboard"'), "the button names the tab and the case");
  assert.ok(hero.includes('alt="t21-full 实战案例缩略图"'));

  const evil = structuredClone(live);
  evil.hero_preview.thumb = "javascript:alert(1)";
  const noPic = H.heroHtml(full, evil);
  assert.ok(!noPic.includes("<img"), "a javascript: thumbnail never becomes an image");
  assert.ok(noPic.includes('class="hv-frame"'), "the neutral frame stands in");
  evil.hero_preview.thumb = "data:image/svg+xml,<svg onload=alert(1)>";
  assert.ok(H.heroHtml(full, evil).includes('src="data:image/svg+xml,&lt;svg onload=alert(1)&gt;"'), "a data: picture is escaped into the attribute like any other value");
  evil.hero_preview.case_id = '"><img src=x onerror=alert(1)>';
  assert.ok(H.heroHtml(full, evil).includes('data-go-case="&quot;&gt;&lt;img src=x onerror=alert(1)&gt;"'), "the case id is escaped like any other data");
  evil.hero_preview.thumb = "/etc/passwd";
  assert.ok(!H.heroHtml(full, evil).includes("<img"), "an absolute path is refused");

  const audit = await fixture("audit");
  const row = H.heroHtml(audit, null);
  assert.ok(row.includes('class="card hv-presets"') && row.includes("浏览全部 3 个模板 →"), "no hero case: the presets stand in");
  assert.equal(count(row, 'class="hv-tile"'), 3);
  assert.ok(row.includes('class="hv-sw"') && row.includes('style="background:'), "a theme preset shows its swatches");
  const dirty = H.heroHtml({ presets: { kind: "theme_swatches", items: [{ name: "x", swatches: ["#fff;}body{background:red", "url(x)", "#12345z", "#ABCDEF"] }] } }, null);
  assert.ok(dirty.includes('style="background:#ABCDEF"') && !dirty.includes("background:red") && !dirty.includes("url(") && !dirty.includes("#12345z"), "only a plain HEX colour reaches a style attribute");
  assert.equal(H.heroHtml({ meta: {} }, null), "", "nothing to show");
  assert.equal(H.heroHtml({}, { hero_preview: {} }), "", "a hero without a case id is not a hero");
  assert.equal(H.heroHtml({}, { hero_preview: { case_id: "x", summary: "<b>hi</b>" } }).includes("<b>hi</b>"), false);

  const suite = await fixture("suite");
  const cmdRow = H.heroHtml(suite, null);
  assert.ok(cmdRow.includes('<code class="hv-cmd">'), "a sub-command matrix shows its commands");
  assert.equal(count(cmdRow, 'class="hv-tile"'), 4, "at most four tiles");
});

test("preflightHtml / suiteNavHtml / boundaryHtml: feature-driven activation across archetypes", async () => {
  const full = await fixture("full");
  const pf = H.preflightHtml(full);
  for (const s of ["前置环境检查单", "Node.js 18+", "Chrome（截图核对用）", "会用到的权限", "读项目文件", 'class="pf-box"']) assert.ok(pf.includes(s), s);
  assert.equal(H.preflightHtml(await fixture("audit")), "");
  assert.equal(H.preflightHtml(await fixture("suite")), "");
  assert.equal(H.preflightHtml({ meta: { archetype: "tool_bridge" } }), "", "tool_bridge without anything to check shows no empty box");
  // Data-driven: non-tool_bridge Skill with prerequisites still renders preflight
  const mediaWithDeps = { meta: { archetype: "media_gen", permissions: ["read_fs", "exec_script"] }, verdict: { setup: { tier: "local_script", requires: ["FFmpeg 6+"] } } };
  assert.ok(H.preflightHtml(mediaWithDeps).includes("FFmpeg 6+"), "media_gen with requires renders preflight checklist");

  const sq = H.suiteNavHtml(await fixture("suite"));
  const stages = [...sq.matchAll(/<span>([^<]+)<\/span>\s*<span class="sq-n mono">(\d+)<\/span>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(stages, [["初始化", "2"], ["创建与改造", "3"], ["评审与打磨", "1"], ["其他", "1"]], "declared order, the ungrouped item last");
  assert.ok(sq.includes('data-go-tab="presets"') && sq.includes('<b class="mono">04</b>'));
  const undeclared = { meta: { archetype: "skill_suite" }, presets: { items: [{ group: "zeta" }, { group: "alpha" }, { group: "__proto__" }, {}] } };
  assert.deepEqual([...H.suiteNavHtml(undeclared).matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]), ["zeta", "alpha", "__proto__", "其他"], "undeclared groups in first-met order; a hostile name is just a name");
  assert.equal(H.suiteNavHtml(full), "");
  assert.equal(H.suiteNavHtml({ meta: { archetype: "skill_suite" } }), "", "skill_suite without presets shows nothing");
  // Data-driven: taste_filter shipping subskill_matrix (e.g. ponytail) also renders stage navigator
  const hybridTaste = { meta: { archetype: "taste_filter" }, presets: { kind: "subskill_matrix", items: [{ group: "评审", name: "review" }] } };
  assert.ok(H.suiteNavHtml(hybridTaste).includes("子技能阶段导览"), "subskill_matrix unlocks suiteNav on non-skill_suite archetypes");

  const bb = H.boundaryHtml(await fixture("audit"));
  assert.ok(bb.includes("只读安全") && bb.includes("is-ro") && !bb.includes("会修改代码"));
  assert.equal(count(bb, 'class="bb-dim"'), 7, "one button per catalog group");
  assert.ok(bb.includes('data-rule-group="modes"') && bb.includes('title="在规则清单里只看这一组"'));
  const writing = structuredClone(await fixture("audit"));
  writing.verdict.read_only = false;
  assert.ok(H.boundaryHtml(writing).includes("会修改代码") && H.boundaryHtml(writing).includes("is-write"));
  assert.equal(H.boundaryHtml(full), "");
  // Data-driven: workflow_sop, reference_kb, and write_fs + read_only=false Skills render boundary strip
  const sop = { meta: { archetype: "workflow_sop" }, verdict: { read_only: false }, catalog: [{ group_id: "g1", group_title: "门禁一", items: [{ title: "测试" }] }] };
  assert.ok(H.boundaryHtml(sop).includes("阶段门禁") && H.boundaryHtml(sop).includes("is-write"));
  const kb = { meta: { archetype: "reference_kb" }, verdict: { read_only: true }, catalog: [{ group_id: "api", group_title: "API", items: [{ title: "参数" }] }] };
  assert.ok(H.boundaryHtml(kb).includes("纯参考文档") && H.boundaryHtml(kb).includes("速查主题"));
});

test("relatedHtml: strings, objects with an href, objects without; only a href that survives the lock becomes a link", async () => {
  const full = await fixture("full");
  const model = H.relatedModel(full);
  assert.deepEqual(model.related.map((r) => [r.name, r.href]), [
    ["pbakaus/impeccable@critique", ""],
    ["UI Taste by Uizze", "../ui-taste/index.html"],
    ["没有站内链接的技能", ""],
    ["坏链接技能", ""],
    ["带引号的地址 <b>加粗</b>", ""],
  ]);
  assert.deepEqual(model.forks, ["someone/impeccable-fork", "other/impeccable-lite <script>x</script>"]);
  const html = H.relatedHtml(full);
  assert.equal(count(html, 'class="rel-link"'), 1, "exactly one real link");
  assert.ok(html.includes('<a class="rel-link" href="../ui-taste/index.html">UI Taste by Uizze ›</a>'));
  assert.ok(!html.includes("javascript:") && !html.includes("<b>加粗</b>") && !html.includes("<script>"), "hostile strings are escaped or dropped, never markup");
  assert.ok(html.includes("带引号的地址 &lt;b&gt;加粗&lt;/b&gt;") && html.includes("other/impeccable-lite &lt;script&gt;x&lt;/script&gt;"));
  assert.equal(count(html, 'class="rel-chip"'), 4 + 2);
  assert.equal(H.relatedHtml({ related: [], forks: [] }), "");
  // impeccable 样例已随 T4.1 拆仓移出本仓；v1.0 字符串 related 的形状由 full 夹具的
  // 字符串条目代表（related[0] 就是原样的 v1.0 字符串）。
  const stringsOnly = structuredClone(full);
  stringsOnly.related = stringsOnly.related.filter((r) => typeof r === "string");
  assert.ok(stringsOnly.related.length > 0, "fixture sanity: full carries at least one v1.0 string related");
  assert.ok(H.relatedHtml(stringsOnly).includes('class="rel-chip"'), "v1.0 related strings still render as chips");
  assert.ok(!H.relatedHtml(stringsOnly).includes('class="rel-link"'), "and never become links on their own");
  assert.equal(H.relatedHtml(await example("ui-taste")), "", "a v1.0 page with nothing related shows no strip");
  assert.deepEqual(H.relatedModel({ related: [42, null, { note: "no name" }, { id: "only-id" }] }).related.map((r) => r.name), ["only-id"]);
});

// ---- rules -------------------------------------------------------------------------------------------------
test("ruleItems / filterRules / ruleCardHtml: levels, default order redline → checked → required → advice, filters combine, do / don't pairs", async () => {
  const full = await fixture("full");
  const items = H.ruleItems(full);
  assert.equal(items.length, 53, "every catalog item is flattened");
  assert.ok(items.every((r) => r.explicit), "the fixture states a level on every rule");
  const byLevel = (rows) => RULE_LEVELS.map((l) => rows.filter((r) => r.level === l).length);
  assert.deepEqual(byLevel(items), [14, 13, 13, 13]);
  const sorted = H.filterRules(items, { group: "all", level: "all", query: "" });
  assert.deepEqual(sorted.map((r) => r.level), [...Array(14).fill("redline"), ...Array(13).fill("checked"), ...Array(13).fill("required"), ...Array(13).fill("advice")], "redlines and machine checks come first");
  const redlines = sorted.slice(0, 14);
  assert.deepEqual(redlines.map((r) => r.order), [...redlines].sort((a, b) => a.order - b.order).map((r) => r.order), "the catalog order breaks ties");
  assert.deepEqual(byLevel(H.filterRules(items, { group: "floor", level: "all", query: "" })), byLevel(items.filter((r) => r.group === "floor")), "group filter");
  assert.deepEqual(byLevel(H.filterRules(items, { group: "all", level: "redline", query: "" })), [14, 0, 0, 0], "level filter");
  const both = H.filterRules(items, { group: "floor", level: "checked", query: "" });
  assert.ok(both.length > 0 && both.every((r) => r.group === "floor" && r.level === "checked"), "group and level combine");
  const dd = H.filterRules(items, { group: "all", level: "all", query: "轮着用" });
  assert.equal(dd.length, 1, "the search also looks inside the do / don't pair");
  assert.equal(H.filterRules(items, { group: "nope", level: "all", query: "" }).length, 0);
  assert.equal(H.filterRules(items, { group: "all", level: "advice", query: "zzzz" }).length, 0);

  const card = H.ruleCardHtml(dd[0], 0);
  const short = RULE_LEVELS.map((l) => ({ redline: "红线", checked: "机检", required: "必做", advice: "建议" })[l]);
  assert.ok(card.includes(`<span class="rl-badge rl-${dd[0].level}">`) && card.includes(`${short[RULE_LEVELS.indexOf(dd[0].level)]}</span>`), "shape + word badge");
  assert.ok(card.includes('<div class="dd-strip">') && card.includes("× 别这么做") && card.includes("✓ 正确做法"));
  assert.ok(card.includes('data-rule-idx="0"') && card.includes("clickable"), "a rule with a source_ref opens the drawer");
  assert.ok(H.ruleCardHtml(sorted[0], 3).includes("rl-badge rl-redline") && H.ruleCardHtml(sorted[0], 3).includes('data-rule-idx="3"'));
  for (const [level, cls] of [["checked", "rl-checked"], ["required", "rl-required"]]) assert.ok(H.ruleCardHtml({ level, explicit: true, code: "c" }, 0).includes(cls));
  assert.ok(!H.ruleCardHtml({ level: "advice", explicit: true, code: "c" }, 0).includes("dd-strip"), "no pair, no strip");

  const v10 = H.ruleItems(await example("ui-taste"));
  assert.ok(v10.length > 0 && v10.every((r) => !r.explicit && r.level === "advice"), "v1.0 rules carry no level: read as advice, never badged");
  assert.ok(!H.ruleCardHtml(v10[0], 0).includes("rl-badge"), "no level badge on a v1.0 page");
  // A level reads as advice, so it answers the advice filter like any other advice (brief §3.4).
  assert.deepEqual(H.filterRules(v10, { group: "all", level: "advice", query: "" }).map((r) => r.order), v10.map((r) => r.order), "rules without a level are advice to the filter");
  for (const level of ["redline", "checked", "required"]) assert.equal(H.filterRules(v10, { group: "all", level, query: "" }).length, 0, `and nothing else: ${level}`);
  assert.deepEqual(H.filterRules(v10, { group: "all", level: "all", query: "" }).map((r) => r.order), v10.map((r) => r.order), "a v1.0 page keeps its catalog order");
  assert.deepEqual(H.ruleItems({ catalog: [{ group_id: "g", items: [null, { title: "a" }] }, null, { items: "nope" }] }).map((r) => r.title), ["a"], "malformed groups and null items are skipped");
  assert.equal(H.ruleLevel({ level: " REDLINE " }), "redline", "trim + lowercase");
  assert.equal(H.ruleLevel({ level: "REDLINE" }), "redline");
  assert.equal(H.ruleLevel({ level: "constructor" }), "advice", "an unknown level reads as advice");
  assert.equal(H.ruleRank("redline"), 0);
  assert.equal(H.ruleRank("advice"), 3);
  assert.equal(H.ruleRank("constructor"), 4, "an unknown level sorts last");
  // The page state's three filters, in the shape filterRules() takes. (The first build passed the
  // state object straight through and rendered "no rules" on every page.)
  assert.deepEqual({ ...H.ruleFilter({ ruleGroup: "floor", ruleLevel: "redline", ruleQuery: "轮着" }) }, { group: "floor", level: "redline", query: "轮着" });
  assert.deepEqual({ ...H.ruleFilter({ ruleGroup: "all", ruleLevel: "all", ruleQuery: "" }) }, { group: "all", level: "all", query: "" });
  assert.deepEqual({ ...H.ruleFilter({}) }, { group: "all", level: "all", query: "" });
  const page = { ruleGroup: "all", ruleLevel: "all", ruleQuery: "" };
  assert.equal(H.filterRules(H.ruleItems(full), H.ruleFilter(page)).length, 53, "the page's default state shows every rule");
  page.ruleLevel = "redline";
  assert.equal(H.filterRules(H.ruleItems(full), H.ruleFilter(page)).length, 14);
});

test("rules: a catalog that states the level on some rules only — the rest sort and filter as advice, but never wear a badge", () => {
  const mixed = H.ruleItems({ catalog: [{ group_id: "g", items: [
    { code: "A", title: "先读说明", level: "redline" },
    { code: "B", title: "没有级别的旧条目" },
    { code: "C", title: "写清来源", level: "advice" },
    { code: "D", title: "级别写错了", level: "weird" },
    { code: "E", title: "改完要复核", level: "required" },
  ] }] });
  assert.deepEqual(mixed.map((r) => [r.code, r.level, r.explicit]), [["A", "redline", true], ["B", "advice", false], ["C", "advice", true], ["D", "advice", false], ["E", "required", true]]);
  const all = H.filterRules(mixed, { group: "all", level: "all", query: "" });
  assert.deepEqual(all.map((r) => r.code), ["A", "E", "B", "C", "D"], "redline, required, then the advice group in catalog order");
  // The review finding: these used to vanish under the 建议 filter.
  assert.deepEqual(H.filterRules(mixed, { group: "all", level: "advice", query: "" }).map((r) => r.code), ["B", "C", "D"], "rules without a usable level answer the advice filter");
  assert.deepEqual(H.filterRules(mixed, { group: "all", level: "redline", query: "" }).map((r) => r.code), ["A"]);
  assert.deepEqual(H.filterRules(mixed, { group: "all", level: "required", query: "" }).map((r) => r.code), ["E"]);
  assert.deepEqual(H.filterRules(mixed, { group: "all", level: "checked", query: "" }), []);
  // The pill count is the filter's count: a mixed catalog shows 建议 (3), and only gives a pill
  // to a level that has something to show.
  assert.deepEqual(RULE_LEVELS.map((id) => H.levelCount(mixed, id)), [1, 0, 1, 3]);
  assert.ok(H.ruleCardHtml(mixed[1], 0).includes("没有级别的旧条目") && !H.ruleCardHtml(mixed[1], 0).includes("rl-badge"), "still no badge: the level was not stated");
  assert.ok(H.ruleCardHtml(mixed[2], 0).includes("rl-badge rl-advice"), "a stated level keeps its badge");
});

// ---- the pages the builder produces ------------------------------------------------------------------------
test("Built page: the host runtime carries the router and the exported helpers; the old navigate lookup is gone", async () => {
  await withTmp("page", async (tmp) => {
    const built = await buildSkillHtml({ irPath: join(FIXTURES, "full", "skill-ir.json"), casePath: join(FIXTURES, "full", "live-case.json"), outPath: join(tmp, "full.html"), assetsMode: "external" });
    const html = await readFile(built.outPath, "utf-8");
    const app = await source("app.js");
    assert.ok(html.includes("window.PaintSkillsHost = Object.freeze") && html.includes("function createTabRouter(env)"));
    assert.ok(html.indexOf('localStorage.getItem("paintskills_theme")') < html.indexOf("--bg-canvas:"), "the theme script precedes the tokens in the page");
    assert.ok(html.indexOf("PaintSkills Case Stage") < html.indexOf("initPaintSkillsApp"), "the case stage runs before the host");
    // presets.js arrives with T2.3a; before that merge the branch simply has no such module.
    if (existsSync(join(RENDERER_DIR, "presets.js"))) assert.ok(html.indexOf("PaintSkills Presets") < html.indexOf("initPaintSkillsApp"), "the presets module runs before the host");
    assert.ok(!app.includes('data-tab="${tabId}"'), "the lookup that never matched data-tab=\"tab-case\" is gone");
    assert.ok(app.includes('window.addEventListener("hashchange", tabs.applyHash)'), "the address bar is read on every change");
    assert.ok(app.includes("stage.normalizeCases(LIVE_CASE)"), "the case badge counts v1.1 cases");
    assert.ok(app.includes("DATA.buildMeta?.homeLabel"), "build-batch's back-link label is consumed");
    assert.ok(app.includes('document.documentElement.getAttribute("data-theme") || b.theme || "paper"'), "footer theme reads live active data-theme instead of static build theme");
    assert.ok(app.includes('if (document.getElementById("pageFoot")) renderFooter();'), "setTheme keeps footer theme label in sync");
    assert.ok(html.includes('id="downloadHtmlBtn"') && app.includes("buildStandaloneHtmlString") && app.includes("resolveGalleryOnlineUrl"), "detail page includes standalone HTML download button and online gallery URL resolver");
    assert.ok(html.includes('id="mascotCluster"') && ["cat", "fox", "owl", "bot"].every((m) => html.includes(`data-mascot-set="${m}"`)), "Tab 2 playback toolbar includes 4 selectable patrol mascots");
    assert.deepEqual([...H.MASCOTS], ["cat", "fox", "owl", "bot"], "host exports all four selectable mascot ids");
    for (const m of H.MASCOTS) assert.ok(H.mascotInnerSvg(m).includes("<circle"), `mascot ${m} returns SVG markup`);
    assert.deepEqual(
      H.sortScenarios([
        { id: "a", outcome: "hit" },
        { id: "b", outcome: "miss" },
        { id: "c", outcome: "hit" },
        { id: "d", outcome: "violation" },
      ]).map((s) => s.id),
      ["a", "c", "d", "b"],
      "scenarios sort canonically: hit -> violation -> miss without sandwiching miss between hits",
    );
    const tryZh = H.buildTryPrompt({ name: "tdd", url: "https://skills.sh/mattpocock/skills/tdd", gh: "https://github.com/mattpocock/skills" }, "用 tdd 写优惠券测试", "zh");
    assert.ok(tryZh.includes("https://skills.sh/mattpocock/skills/tdd") && tryZh.includes("https://github.com/mattpocock/skills") && tryZh.includes("用 tdd 写优惠券测试") && tryZh.includes("无需在本机下载安装"), "buildTryPrompt builds bilingual zero-install prompt with fallback URL");
    const tryEn = H.buildTryPrompt({ name: "tdd", url: "https://skills.sh/mattpocock/skills/tdd" }, "", "en");
    assert.ok(tryEn.includes("without installing it") && tryEn.includes("https://skills.sh/mattpocock/skills/tdd"), "buildTryPrompt builds English zero-install prompt");
    const colHtml = H.collectionHtml({
      repo: "mattpocock/skills", title: "Matt Pocock Skills", summary: "工程与思考合集",
      totalIndexed: 2, manualCount: 1, galleryHref: "../index.html#domain=all&repo=mattpocock%2Fskills",
      siblings: [
        { id: "tdd", name: "tdd", hasManual: true, href: "../tdd/index.html", flagship: true, isSelf: true },
        { id: "grill-me", name: "grill-me", hasManual: false, href: "https://skills.sh/mattpocock/skills/grill-me", flagship: true },
      ],
    });
    assert.ok(colHtml.includes("Matt Pocock Skills") && colHtml.includes("工程与思考合集") && colHtml.includes("★ 代表") && colHtml.includes("grill-me"), "collectionHtml renders collection summary, flagship markers, and sibling navigation");
    assert.ok(!app.includes('rel="noopener">'), "outbound links carry noopener noreferrer");
  });
});

test("Module absent: the page still builds from a renderer directory without case-stage.js / presets.js, and the legacy fallback is still there", async () => {
  await withTmp("nomod", async (tmp) => {
    const bare = join(tmp, "renderer");
    for (const f of (await readdir(RENDERER_DIR)).filter((x) => !/^(case-stage|presets)\./.test(x))) cpSync(join(RENDERER_DIR, f), join(bare, f), { recursive: true });
    assert.ok(!existsSync(join(bare, "case-stage.js")) && !existsSync(join(bare, "presets.css")));
    const built = await buildSkillHtml({ irPath: join(FIXTURES, "full", "skill-ir.json"), casePath: join(FIXTURES, "full", "live-case.json"), outPath: join(tmp, "nomod.html"), rendererDir: bare, assetsMode: "external" });
    const html = await readFile(built.outPath, "utf-8");
    assert.ok(html.includes("initPaintSkillsApp") && !html.includes("PaintSkills Case Stage") && !html.includes("PaintSkills Presets"), "the host is in, the two modules are not");
    assert.ok(!html.includes(".pz-root") && !html.includes(".cs-root"), "nor are their stylesheets");
    const app = await source("app.js");
    assert.ok(app.includes("function renderRealCase(") && app.includes("function renderAuditFindings("), "the legacy renderer keeps the page working");
    assert.ok(app.includes("when the case-stage module is present it owns this tab") && app.includes("window.PaintPresets.mount(host, IR.presets, makeModuleCtx())"));
  });
});

test("All five v1.0 fixture samples still build; their pages start with every v1.1 block hidden", async () => {
  await withTmp("samples", async (tmp) => {
    const names = (await readdir(join(REPO_ROOT, "test/fixtures/v1.0"), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
    assert.deepEqual(names.sort(), ["brand-discovery", "design-taste-frontend", "paintskills", "ui-taste", "web-design-guidelines"], "the five v1.0 fixture ids are pinned");
    for (const name of names) {
      const dir = join(REPO_ROOT, "test/fixtures/v1.0", name);
      const built = await buildSkillHtml({
        irPath: join(dir, "skill-ir.json"),
        snippetsPath: existsSync(join(dir, "snippets.json")) ? join(dir, "snippets.json") : null,
        casePath: existsSync(join(dir, "live-case.json")) ? join(dir, "live-case.json") : null,
        outPath: join(tmp, name, "index.html"),
        assetsMode: "external",
      });
      const html = await readFile(built.outPath, "utf-8");
      assert.match(html, /<div class="vd-strip" id="verdictStrip" hidden>/, `${name}: verdict strip hidden until data fills it`);
      assert.match(html, /<div id="heroCard" hidden>/);
      assert.match(html, /<div class="sc-pills" id="ruleLevelPills" hidden>/);
      assert.equal(H.verdictHtml(await example(name)), "", `${name} renders no verdict strip`);
      assert.equal(H.heroHtml(await example(name), null), "", `${name} has no hero without a live case`);
    }
  });
});
