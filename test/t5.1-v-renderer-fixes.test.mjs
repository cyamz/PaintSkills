// T5.1-V: two renderer gaps found during the W5 migration.
// 1.1 — an image-medium case rendered the "提示词是怎么拼出来的" block twice
//       (once inside imageStage, once through artifactBlock's generic exit).
// 1.2 — Tab 5's "实际效果模块状态" line was hard-coded to "完整前后对比" for every
//       attached live-case; the wording now follows what the cases actually carry
//       (renderer/live-case-status.js).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { buildSkillHtml } from "../src/builder.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const RENDERER_DIR = join(REPO_ROOT, "renderer");
const APP_MARKER = "initPaintSkillsApp";
const STATUS_MARKER = "PaintSkills Live-Case Status";
const PBD_TITLE = "提示词是怎么拼出来的";

const source = (name) => readFile(join(RENDERER_DIR, name), "utf-8");

// Same loading pattern as t2.2-case-stage.test.mjs: a classic script run in THIS
// realm with a bare `window`, so the module registers its namespace without a DOM.
async function loadScript(name) {
  const win = { location: { hash: "" }, addEventListener() {}, navigator: {} };
  vm.runInThisContext(`(function (window) {\n${await source(name)}\n})`, { filename: name })(win);
  return win;
}

// ---- a tiny fake DOM (same idea as t2.3a's): enough for case-stage mount() ----
// The stage's only DOM needs: a host that parses innerHTML into a tree it can query,
// classList / attributes / dataset / style, and delegated listeners. Layout, focus and
// observers stay untested.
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
      this.style = {};
      const set = () => new Set((this.attributes.class || "").split(/\s+/).filter(Boolean));
      const dump = (s) => { this.attributes.class = [...s].join(" "); };
      this.classList = {
        add: (...c) => { const s = set(); c.forEach((x) => s.add(x)); dump(s); },
        remove: (...c) => { const s = set(); c.forEach((x) => s.delete(x)); dump(s); },
        toggle: (c, on) => { const s = set(); const to = on === undefined ? !s.has(c) : Boolean(on); if (to) s.add(c); else s.delete(c); dump(s); return to; },
        contains: (c) => set().has(c),
      };
    }
    get dataset() {
      const out = {};
      for (const [k, v] of Object.entries(this.attributes)) {
        if (k.startsWith("data-")) out[k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())] = v;
      }
      return out;
    }
    setAttribute(k, v) { this.attributes[k] = String(v); }
    getAttribute(k) { return Object.hasOwn(this.attributes, k) ? this.attributes[k] : null; }
    hasAttribute(k) { return Object.hasOwn(this.attributes, k); }
    set className(v) { this.attributes.class = v; }
    get className() { return this.attributes.class || ""; }
    set hidden(v) { if (v) this.attributes.hidden = ""; else delete this.attributes.hidden; }
    get hidden() { return Object.hasOwn(this.attributes, "hidden"); }
    set innerHTML(v) { this._html = String(v); this.children = parse(this._html, this); }
    get innerHTML() { return this._html; }
    set textContent(v) { this._text = String(v); }
    get textContent() { return this._text; }
    appendChild(c) { c.parentNode = this; c.isConnected = this.isConnected; this.children.push(c); return c; }
    get parentElement() { return this.parentNode; }
    contains(o) { for (let e = o; e; e = e.parentNode) if (e === this) return true; return false; }
    matches(sel) {
      sel = sel.trim();
      const attr = /^\[([^\]=]+)(?:="([^"]*)")?\]$/.exec(sel);
      if (attr) return this.hasAttribute(attr[1]) && (attr[2] === undefined || this.getAttribute(attr[1]) === decode(attr[2]));
      if (sel.startsWith(".")) return this.className.split(/\s+/).includes(sel.slice(1));
      if (sel.startsWith("#")) return this.getAttribute("id") === sel.slice(1);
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
  return { El, parse };
}

// Mount one case and return the stage's own HTML (what the case tab renders for it).
async function renderCase(c) {
  const { El } = fakeDom();
  const saved = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ paddingLeft: "0" });
  try {
    const win = await loadScript("case-stage.js");
    const host = new El("div");
    host.isConnected = true;
    win.PaintCaseStage.mount(host, { schema_version: "1.1", title: "实战", cases: [c] }, {});
    const stage = host.querySelector("[data-cs-stage]");
    assert.ok(stage, "mount must create the stage element");
    return stage.innerHTML;
  } finally {
    if (saved === undefined) delete globalThis.getComputedStyle;
    else globalThis.getComputedStyle = saved;
  }
}

const count = (haystack, needle) => haystack.split(needle).length - 1;

// ---- 1.1: the prompt-breakdown block renders exactly once per artifact page ----

const PBD = [
  { kind: "need", label: "需求", text: "一张夜色城市封面图" },
  { kind: "skill", label: "注入", text: "统一色调，收紧留白" },
];

test("an image case renders the prompt-breakdown title exactly once (was: twice)", async () => {
  const html = await renderCase({
    id: "img-1", kind: "artifact", title: "图片成品", brief: "图片媒介",
    prompt_breakdown: PBD,
    artifact: { medium: "image", images: ["assets/a.png", "assets/b.png"] },
  });
  assert.equal(count(html, PBD_TITLE), 1, `expected exactly one block, got ${count(html, PBD_TITLE)}`);
  // The block survives at all: both breakdown rows are there.
  assert.ok(html.includes("一张夜色城市封面图") && html.includes("统一色调，收紧留白"));
});

test("an html case still renders the prompt-breakdown title exactly once", async () => {
  const html = await renderCase({
    id: "page-1", kind: "artifact", title: "页面成品", brief: "HTML 媒介",
    prompt_breakdown: PBD,
    artifact: { medium: "html", html: "<p>成品页</p>" },
  });
  assert.equal(count(html, PBD_TITLE), 1, `expected exactly one block, got ${count(html, PBD_TITLE)}`);
});

// ---- 1.2: the disclosure line follows what the live-case actually carries ----

const AFTER = "本次编译已显式挂载 live-case.json，展示完整前后对比与 Shadow DOM 隔离渲染。";
const REAL = "本次编译已显式挂载 live-case.json，展示真实案例与 Shadow DOM 隔离渲染。";
const OFF = "本次为默认省 Token 编译，未挂载实战包；需要时可追加 --case 重新编译。";

async function loadStatus() {
  const win = await loadScript("live-case-status.js");
  return win.PaintLiveCaseStatus;
}

test("statusSentence: a before_after case with a baseline says 前后对比", async () => {
  const { statusSentence } = await loadStatus();
  const lc = {
    schema_version: "1.1",
    cases: [{ id: "ab", kind: "before_after", title: "对比", artifact: { medium: "html", html: "<p>后</p>" }, baseline: { image: "assets/before.png" } }],
  };
  assert.equal(statusSentence(lc), AFTER);
});

test("statusSentence: an artifact case without a baseline says 真实案例", async () => {
  const { statusSentence } = await loadStatus();
  const lc = {
    schema_version: "1.1",
    cases: [{ id: "art", kind: "artifact", title: "导入成品", artifact: { medium: "image", images: ["assets/a.png"] } }],
  };
  assert.equal(statusSentence(lc), REAL);
  // A multi_variant group and the v1.0 subtabs pair are comparisons too.
  const mv = { schema_version: "1.1", cases: [{ id: "v1", kind: "multi_variant", title: "同题", brief: "同一需求" }] };
  assert.equal(statusSentence(mv), AFTER);
  const v10 = { schema_version: "1.0", subtabs: { before: { isolated_html: "<p></p>" }, findings: [], after: { isolated_html: "<p></p>" }, handoff: {} } };
  assert.equal(statusSentence(v10), AFTER);
});

test("statusSentence: no live-case keeps the off copy verbatim", async () => {
  const { statusSentence } = await loadStatus();
  assert.equal(statusSentence(null), OFF);
  assert.equal(statusSentence(undefined), OFF);
});

test("the status module ships in the bundle before app.js, and app.js calls it", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t51v-status-"));
  try {
    const built = await buildSkillHtml({
      irPath: join(REPO_ROOT, "test/fixtures/t2.2/skill-ir.json"),
      casePath: join(REPO_ROOT, "test/fixtures/t2.2/live-case.json"),
      outPath: join(tmp, "fixture.html"),
    });
    const html = await readFile(built.outPath, "utf-8");
    const idx = (s) => html.indexOf(s);
    assert.ok(idx(STATUS_MARKER) > -1 && idx(STATUS_MARKER) < idx(APP_MARKER), "live-case-status.js must precede app.js");
    assert.ok(html.includes("window.PaintLiveCaseStatus.statusSentence"), "app.js must route the disclosure line through the module");
    assert.ok(html.includes("window.PaintLiveCaseStatus.caseButtonLabel"), "the first-screen button must go through the module too");
    // Three script elements since T2.1 (theme-memory snippet, data, bundle): a new module
    // joins the ONE bundle script and must not add a closing tag of its own.
    assert.equal((html.match(/<\/script>/g) || []).length, 3, "no stray </script> inside the bundle");
    assert.ok(!/<\/script/i.test(await readFile(join(RENDERER_DIR, "live-case-status.js"), "utf-8")), "the module never holds a literal </script>");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

// ---- 5.1: the first-screen button follows what the hero case carries ----

const GO_ALL = "查看完整实战与对比 →";
const GO_REAL = "查看完整实战 →";

test("caseButtonLabel: comparison material keeps 与对比; a plain artifact drops it", async () => {
  const { caseButtonLabel } = await loadStatus();
  // The two texts the first-screen card can put on its button.
  assert.equal(caseButtonLabel({ id: "ab", kind: "before_after", title: "对比", baseline: { image: "assets/before.png" } }), GO_ALL);
  assert.equal(caseButtonLabel({ id: "art", kind: "artifact", title: "导入成品", artifact: { medium: "image", images: ["assets/a.png"] } }), GO_REAL);
  // The judgement is per case: the same file can hold both kinds side by side.
  assert.equal(caseButtonLabel(null), GO_REAL);
});

test("a v1.0 subtabs live-case, after normalization, gets the 与对比 button", async () => {
  const stageWin = await loadScript("case-stage.js");
  const { caseButtonLabel } = await loadStatus();
  const v10 = { schema_version: "1.0", subtabs: { before: { isolated_html: "<p></p>" }, findings: [], after: { isolated_html: "<p></p>" }, handoff: {} } };
  const [c] = stageWin.PaintCaseStage.normalizeCases(v10);
  assert.equal(c.kind, "before_after", "normalizeCases turns the subtabs pair into one before_after case");
  assert.equal(caseButtonLabel(c), GO_ALL);
});

// ---- Minor 1: the app-side fallback no longer claims 未挂载 for an attached case ----

test("app.js fallback: module missing + live-case attached says mounted, not 未挂载", async () => {
  const appSrc = await readFile(join(RENDERER_DIR, "app.js"), "utf-8");
  const at = appSrc.indexOf("实际效果模块状态");
  assert.ok(at > -1, "the disclosure line must exist in app.js");
  const line = appSrc.slice(at, appSrc.indexOf("</li>", at));
  // Primary path still goes through the module.
  assert.ok(line.includes("window.PaintLiveCaseStatus?.statusSentence"), "module path is the primary branch");
  // Module missing + case attached: mounted is stated; no 未挂载, no unconditional 对比.
  // The slice stops at the off copy, so only the attached branch is inspected.
  const attached = line.slice(line.indexOf(": LIVE_CASE"), line.indexOf("本次为默认省 Token 编译"));
  assert.ok(line.indexOf("本次为默认省 Token 编译") > line.indexOf(": LIVE_CASE"), "the off copy is the second fallback branch");
  assert.ok(attached.includes("已显式挂载 live-case.json"), "the attached fallback still says the case is mounted");
  assert.ok(!attached.includes("未挂载"), "the attached fallback must not claim nothing is mounted");
  assert.ok(!attached.includes("前后对比"), "the attached fallback must not promise a comparison");
  // Module missing + no live-case keeps the off copy verbatim.
  assert.ok(line.includes(OFF), "the no-live-case copy is unchanged");
});
