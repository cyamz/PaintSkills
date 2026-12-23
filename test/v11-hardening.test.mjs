// Regression tests for v1.1 hardening fixes across scanner, builder, validator,
// CLI parsing, design-import, native #embed bridge, and gallery table/sort controls.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import vm from "node:vm";

import { scanSkillDir } from "../src/scanner.mjs";
import { buildSkillHtml } from "../src/builder.mjs";
import { validateSkillIr } from "../src/validator.mjs";
import { importDesignSkill } from "../src/design-import.mjs";
import { renderGalleryHome, loadWireframes, SORT_LABEL } from "../src/gallery-home.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const BIN = join(REPO_ROOT, "bin/paintskills.mjs");
const PKG_VERSION = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf-8")).version;
const RENDERER_DIR = join(REPO_ROOT, "renderer");
const THEMES_CSS = readFileSync(join(RENDERER_DIR, "themes.css"), "utf-8");

async function withTmp(tag, fn) {
  const dir = await mkdtemp(join(tmpdir(), `ps-v11-${tag}-`));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// 1. Scanner: nested sub-skill SKILL.md, YAML # comments, single-line snippet cap
test("scanner: nested sub-skill SKILL.md does not hijack root frontmatter or entryTokens; YAML # comments ignored; long lines capped", async () => {
  await withTmp("scan", async (dir) => {
    await mkdir(join(dir, "sub"), { recursive: true });
    await writeFile(join(dir, "SKILL.md"), [
      "---",
      "# YAML comment must not become H1",
      "name: root-skill",
      "description: Root description",
      "---",
      "",
      "# Root Heading",
      "",
      "## Rules",
      "Always keep it clean.",
    ].join("\n"));
    await writeFile(join(dir, "sub", "SKILL.md"), [
      "---",
      "name: child-subskill",
      "description: Child description",
      "---",
      "# Child Heading",
      "Child text.",
    ].join("\n"));
    await writeFile(join(dir, "minified.svg"), "<svg>" + "A".repeat(8000) + "</svg>\n");

    const { manifest, outline, snippets } = await scanSkillDir(dir, { outDir: null });
    assert.equal(manifest.frontmatter.name, "root-skill");
    const rootFile = manifest.files.find((f) => f.path === "SKILL.md");
    const subFile = manifest.files.find((f) => f.path === "sub/SKILL.md");
    assert.equal(rootFile.role, "entry");
    assert.equal(subFile.role, "reference");
    assert.equal(manifest.token_budget.entry, rootFile.tokens);

    const rootOutline = outline.files.find((f) => f.file === "SKILL.md");
    assert.ok(!rootOutline.headings.some((h) => h.text.includes("YAML comment")));
    assert.equal(rootOutline.headings[0].text, "Root Heading");

    assert.ok(snippets["minified.svg"].code.length < 500, "single minified line must be capped");
  });
});

// 2. Builder: snippet pruning, baseline.image + oversized baseline.html + nested assets, empty assets dir skipped, dynamic compiler version
test("builder: prunes unreferenced snippets, handles baseline assets & nested subdirs, uses package.json version", async () => {
  await withTmp("build", async (dir) => {
    const ir = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/t3.1/skills/paintskills/skill-ir.json"), "utf-8"));
    const irPath = join(dir, "skill-ir.json");
    await writeFile(irPath, JSON.stringify(ir));

    const snippetsPath = join(dir, "snippets.json");
    await writeFile(snippetsPath, JSON.stringify({
      "SKILL.md": { language: "markdown", line_count: 1, code: "1 | " + "x".repeat(500) },
      "unused-huge-file.svg": { language: "xml", line_count: 1, code: "1 | " + "Z".repeat(50_000) },
    }));

    const outNoCase = join(dir, "no-case", "index.html");
    await buildSkillHtml({ irPath, snippetsPath, outPath: outNoCase });
    assert.equal(existsSync(join(dir, "no-case", "assets")), false, "empty assets/ must not be created");
    const html1 = await readFile(outNoCase, "utf-8");
    const marker = "window.__PAINTSKILLS_DATA__ = ";
    const at = html1.indexOf(marker) + marker.length;
    const payload = JSON.parse(html1.slice(at, html1.indexOf("</script>", at)).trim().replace(/;$/, ""));
    assert.equal(payload.buildMeta.compiler, `PaintSkills v${PKG_VERSION}`);
    assert.ok("SKILL.md" in payload.snippets, "referenced snippet kept");
    assert.ok(!("unused-huge-file.svg" in payload.snippets), "unreferenced snippet pruned");
    assert.ok(payload.snippets["SKILL.md"].code.length < 400, "long snippet line capped");

    // External assets: baseline.image, oversized baseline.html, nested assets/sub/pic.png
    const caseDir = join(dir, "with-case");
    await mkdir(join(caseDir, "assets", "sub"), { recursive: true });
    await writeFile(join(caseDir, "assets", "sub", "pic.png"), "PNGDATA");
    await writeFile(join(caseDir, "assets", "base.png"), "BASEPNG");
    const liveCase = {
      schema_version: "1.1",
      assets_mode: "external",
      cases: [{
        id: "demo",
        kind: "before_after",
        title: "对照演示",
        artifact: { medium: "html", html: "<!doctype html><html><body><p>after</p></body></html>" },
        baseline: {
          image: "assets/base.png",
          html: "<!doctype html><html><body>" + "B".repeat(25_000) + "</body></html>",
        },
      }],
    };
    const casePath = join(caseDir, "live-case.json");
    await writeFile(casePath, JSON.stringify(liveCase));
    const outCase = join(dir, "out-case", "index.html");
    await buildSkillHtml({ irPath, casePath, outPath: outCase, assetsMode: "external" });
    assert.ok(existsSync(join(dir, "out-case", "assets", "base.png")), "baseline.image copied");
    assert.ok(existsSync(join(dir, "out-case", "assets", "sub", "pic.png")), "nested assets subdir copied");
    assert.ok(existsSync(join(dir, "out-case", "assets", "demo-baseline.html")), "oversized baseline.html extracted");
  });
});

// 3. Validator: G6 ENGLISH_RUN without stateful /g skip & external <link href="https://...">
test("validator G6: consecutive English runs are all flagged and external <link href> is blocked", () => {
  const ir = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/t3.1/skills/paintskills/skill-ir.json"), "utf-8"));
  const liveCase = {
    schema_version: "1.1",
    assets_mode: "inline",
    cases: [{
      id: "en-check",
      kind: "artifact",
      title: "英文检查",
      brief: "This brief has plain English words inside.",
      notes: "This note also has plain English words inside.",
      limits: "This limit also has plain English words inside.",
      basis: [
        "First basis line has English words.",
        "Second basis line has English words.",
      ],
      artifact: {
        medium: "html",
        html: '<!doctype html><html><head><link rel="stylesheet" href="https://cdn.example.com/a.css"></head><body>ok</body></html>',
      },
    }],
  };
  const res = validateSkillIr(ir, { liveCase });
  const enWarns = res.warnings.filter((w) => w.gate === "G6" && w.message.includes("untranslated English"));
  assert.equal(enWarns.length, 5, `expected all 5 fields flagged, got ${enWarns.length}: ${JSON.stringify(enWarns)}`);
  assert.ok(
    res.warnings.some((w) => w.gate === "G6" && w.message.includes("external script/link/iframe")),
    `external <link href> must warn G6, got: ${JSON.stringify(res.warnings)}`,
  );
});

// 4. CLI: --audit-rules before positional IR path must not swallow positional argument
test("CLI: validate --audit-rules <ir> parses boolean flag before positional argument", () => {
  const irPath = join(REPO_ROOT, "test/fixtures/t3.1/skills/paintskills/skill-ir.json");
  const res = spawnSync(process.execPath, [BIN, "validate", "--audit-rules", irPath], { encoding: "utf-8" });
  assert.equal(res.status, 0, `expected exit 0, got ${res.status}\nstdout=${res.stdout}\nstderr=${res.stderr}`);
  assert.ok(res.stdout.includes("Validation PASSED"), res.stdout);
});

// 5. design-import: no double <!DOCTYPE html>, strips atlas-note & extracts <section class="record">, clean source.label
test("design-import: no double DOCTYPE, strips atlas-note and moves record section to process_parts, clean source label", async () => {
  await withTmp("import", async (dir) => {
    const designRoot = join(dir, "design-skills");
    await mkdir(join(designRoot, "data"), { recursive: true });
    const fullDoc = [
      "<!DOCTYPE html>",
      "<html><head><title>Demo</title></head><body>",
      '<div class="atlas-note"><strong>Note:</strong> shell banner</div>',
      "<main><h1>Clean Deliverable</h1></main>",
      '<section class="record"><h2>执行记录</h2><p>step log</p></section>',
      "</body></html>",
    ].join("\n");
    const atlas = {
      meta: { snapshotDate: "2026-12-08" },
      groups: [{
        id: "taste",
        title: "品味",
        skills: [{
          id: "demo-clean",
          slug: "demo@clean",
          name: "清理演示",
          group: "taste",
          tier: "core",
          tags: [],
          labels: [],
          summary: "摘要",
          install: "npx skills add demo@clean",
          url: "https://skills.sh/demo/clean",
          gh: "https://github.com/demo/clean",
          whenToUse: ["测试"],
          guide: { lead: "导语", howItWorks: ["一步"], deps: "无", notFor: ["无"], quotes: [] },
          example: { medium: "html", brief: "做一个页面", basis: [], notes: "", limits: "", prompts: [], html: fullDoc },
        }],
      }],
    };
    await writeFile(join(designRoot, "data", "skills.js"), `window.ATLAS_DATA = ${JSON.stringify(atlas)};\n`);
    const seedDir = join(dir, "seed");
    await mkdir(seedDir, { recursive: true });
    const irSrc = readFileSync(join(REPO_ROOT, "test/fixtures/t2.4b/batch-alpha/skill-ir.json"), "utf-8");
    await writeFile(join(seedDir, "skill-ir.json"), irSrc);

    const outDir = join(dir, "out");
    const res = await importDesignSkill({ irPath: join(seedDir, "skill-ir.json"), designRoot, id: "demo-clean", outDir });
    const lc = JSON.parse(await readFile(res.casePath, "utf-8"));
    const c = lc.cases[0];
    assert.deepEqual(c.source, { label: "design 站已发布案例" });
    const artHtml = c.artifact.html ?? await readFile(join(outDir, c.artifact.html_src), "utf-8");
    assert.equal((artHtml.match(/<!doctype\s+html>/gi) || []).length, 1, "exactly one DOCTYPE");
    assert.ok(!artHtml.includes("atlas-note"), "atlas-note stripped from artifact");
    assert.ok(!artHtml.includes('class="record"'), "record section stripped from artifact");
    assert.ok(artHtml.includes("Clean Deliverable"), "main deliverable preserved");
    assert.ok(Array.isArray(c.process_parts) && c.process_parts.length >= 1, "record section moved to process_parts");
    const recHtml = c.process_parts[0].html ?? await readFile(join(outDir, c.process_parts[0].html_src), "utf-8");
    assert.ok(recHtml.includes("执行记录"), "extracted record HTML preserves record content");
  });
});

// 6. Native #embed protocol in renderer shell, themes.css, and app.js
test("native #embed protocol: shell bootstrap, CSS chrome suppression, router hash prefix, and postMessage hooks", async () => {
  const shell = await readFile(join(RENDERER_DIR, "shell.html"), "utf-8");
  const css = await readFile(join(RENDERER_DIR, "themes.css"), "utf-8");
  const appJs = await readFile(join(RENDERER_DIR, "app.js"), "utf-8");

  assert.ok(shell.includes('classList.add("is-embed")'), "shell detects #embed before paint");
  assert.ok(shell.includes("scheme=dark") && shell.includes("archify"), "shell honors dark scheme hint");
  assert.ok(css.includes("html.is-embed .header-top .brand") && css.includes("html.is-embed .header-top .home-btn"));
  for (const token of ["__paintHeight", "__paintTabChanged", "__paintScheme", "__paintAsk", "__paintReady"]) {
    assert.ok(appJs.includes(token), `app.js must handle ${token}`);
  }

  // Drive createTabRouter in embed mode: writeHash must keep #embed&tab=
  const win = { addEventListener() {} };
  vm.runInThisContext(
    `(function (window, document, navigator, localStorage, history, createFlowAnimator) {\n${appJs}\n})`,
    { filename: "app.js" },
  )(win, undefined, { userAgent: "node" }, undefined, undefined, () => ({}));
  let written = "";
  const fakeBtn = { hidden: false, dataset: { tab: "tab-rules" }, classList: { toggle() {} }, setAttribute() {} };
  const router = win.PaintSkillsHost.createTabRouter({
    document: {
      documentElement: { classList: { contains: (c) => c === "is-embed" } },
      querySelector: (s) => (s.includes("tab-rules") ? fakeBtn : null),
      querySelectorAll: () => [],
    },
    window: {
      scrollY: 0,
      scrollTo() {},
      location: { hash: "#embed" },
      history: { replaceState: (_s, _t, h) => { written = h; } },
    },
  });
  router.activateTab("rules");
  assert.equal(written, "#embed&tab=rules");
});

// 7. Gallery home: table view, Stars badges, visible Filter & Sort selects, catalog-only entries, and return-state persistence
test("gallery-home: table view, Stars filter/sort, catalog-only entries, and hash return-state", async () => {
  const wire = await loadWireframes(RENDERER_DIR);
  const base = {
    slug: "owner/repo@s", tagline: "", topology: "router", hasLiveCase: false, nodes: 4,
    archetype: "taste_filter", category: "taste", tags: [], summary: "摘要",
    verdict: { rigor: "structured_rules", tokenCost: "medium", setup: "zero_dep" },
    verdictHighlight: "亮点", caseCount: 0, presetCount: 0, hasTemplatesPage: false,
    templatesHref: null, heroThumb: null, heroSrc: null, lead: "导语", caseTags: [], ruleHighlights: [],
  };
  const entries = [
    { ...base, id: "heavy-few", name: "heavy-few", stars: 150, installs: 200, tokensEntry: 2000, tokensFull: 30000, rules: 5, verdict: { rigor: "principles_only", tokenCost: "heavy", setup: "external_service" } },
    { ...base, id: "light-many", name: "light-many", stars: 12400, installs: 9000, tokensEntry: 1000, tokensFull: 4000, rules: 40, verdict: { rigor: "verified_loop", tokenCost: "light", setup: "zero_dep" } },
    { ...base, id: "mid-script", name: "mid-script", stars: 1800, installs: 3500, tokensEntry: 1500, tokensFull: 12000, rules: 18, verdict: { rigor: "structured_rules", tokenCost: "medium", setup: "script_or_browser" } },
    { ...base, id: "cat-only", name: "catalog-skill", hasManual: false, stars: 5200, installs: 4100, installsText: "4.1K", tokensEntry: 0, tokensFull: 0, rules: 0, archetype: null, topology: "", verdict: { rigor: null, tokenCost: null, setup: null }, verdictHighlight: null, gh: "https://github.com/acme/cat", install: "npx skills add acme/cat@catalog-skill" },
  ];
  assert.ok(SORT_LABEL.starsDesc && SORT_LABEL.starsAsc && SORT_LABEL.tokensAsc && SORT_LABEL.zeroFirst);
  const html = renderGalleryHome({ entries, title: "Test", themesCss: THEMES_CSS, wire });
  assert.ok(html.includes('data-gh-view="table"'), "table view toggle button rendered");
  assert.ok(html.includes('id="ghSortSelect"') && html.includes('value="starsDesc"') && html.includes('value="tokensAsc"'), "sort select rendered");
  assert.ok(html.includes('id="ghStarSelect"') && html.includes('value="1000"'), "star threshold select rendered");
  assert.ok(html.includes('data-gh-has="manual"') && html.includes('data-gh-has="catalog"'), "manual/catalog quick pills rendered when mixed");
  assert.ok(!html.slice(html.indexOf("<body"), html.lastIndexOf("<script>")).includes("gh-featured"), "no featured strip by default");

  const at = html.lastIndexOf("<script>");
  const script = html.slice(at + "<script>".length, html.indexOf("</script>", at));
  const made = [];
  const el = (init = {}) => {
    const classes = new Set();
    const e = {
      innerHTML: "", textContent: "", value: "", hidden: false, attrs: {}, listeners: {}, ...init,
      classList: {
        toggle(c, on) { if (on === undefined) on = !classes.has(c); if (on) classes.add(c); else classes.delete(c); return on; },
        contains: (c) => classes.has(c),
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
      },
      setAttribute(k, v) { e.attrs[k] = String(v); },
      getAttribute(k) { return k in e.attrs ? e.attrs[k] : null; },
      hasAttribute(k) { return k in e.attrs; },
      addEventListener(type, fn) { (e.listeners[type] ||= []).push(fn); },
      fire(type, ev = {}) { for (const fn of e.listeners[type] || []) fn({ preventDefault() {}, ...ev }); },
      focus() {}, blur() {}, select() {},
    };
    made.push(e);
    return e;
  };
  const byId = Object.create(null);
  for (const id of ["ghList", "ghSearch", "ghCount", "ghApp", "ghNavToggle", "ghStarSelect", "ghArchSelect", "ghTopoSelect", "ghSortSelect", "ghResetBtn"]) byId[id] = el({ id });
  byId.ghStarSelect.value = "0";
  byId.ghArchSelect.value = "all";
  byId.ghTopoSelect.value = "all";
  byId.ghSortSelect.value = "default";
  for (const m of html.matchAll(/<button\b([^>]*)>/g)) {
    const attrs = {};
    for (const a of m[1].trim().split(/\s+/)) {
      const [k, ...rest] = a.split("=");
      attrs[k] = rest.length ? rest.join("=").replace(/^"|"$/g, "") : "";
    }
    if (Object.keys(attrs).some((k) => k.startsWith("data-gh-"))) el({ attrs });
  }
  const doc = {
    documentElement: el(),
    listeners: {},
    getElementById: (id) => byId[id] || null,
    querySelectorAll: (sel) => {
      const key = (/\[data-gh-(\w+)\]/.exec(sel) || [])[1];
      return key ? made.filter((e) => e.hasAttribute(`data-gh-${key}`)) : [];
    },
    addEventListener(type, fn) { (doc.listeners[type] ||= []).push(fn); },
  };
  const store = Object.create(null);
  const sess = Object.create(null);
  let replacedUrl = "";
  const win = {
    location: { href: "", pathname: "/PaintSkills-Atlas/", search: "", hash: "" },
    history: { replaceState: (_s, _t, u) => { replacedUrl = u; win.location.hash = u.startsWith("#") ? u : ""; } },
    listeners: {},
    addEventListener() {},
    getSelection: () => "",
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  };
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const sessionStorage = { getItem: (k) => (k in sess ? sess[k] : null), setItem: (k, v) => { sess[k] = String(v); } };
  vm.runInNewContext(`(function (window, document, localStorage, sessionStorage) {\n${script}\n})`, { window: win, document: doc, localStorage, sessionStorage, setTimeout, clearTimeout, console })(win, doc, localStorage, sessionStorage);

  const clickAttr = (attr, val) => {
    const btn = made.find((e) => e.getAttribute(attr) === val);
    assert.ok(btn, `button ${attr}=${val} exists`);
    for (const fn of [...doc.listeners.click]) fn({ button: 0, defaultPrevented: false, target: { closest: (sel) => (sel.includes(`[${attr}]`) ? btn : null) } });
  };
  const orderOfTable = () => [...byId.ghList.innerHTML.matchAll(/<td class="gh-td-name"><a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1].replace(/ ↗$/, ""));

  // Verify default list shows Star badges and catalog-only copy-install button
  assert.ok(byId.ghList.innerHTML.includes("★ 12.4k"), "list shows formatted Star count");
  assert.ok(byId.ghList.innerHTML.includes('data-gh-copy="npx skills add acme/cat@catalog-skill"'), "catalog-only row offers copy-install");
  assert.ok(byId.ghList.innerHTML.includes("仅目录") && byId.ghList.innerHTML.includes("交互说明书"), "mixed gallery distinguishes manual vs catalog");

  // Switch to table view and test sort orders
  clickAttr("data-gh-view", "table");
  assert.ok(byId.ghList.innerHTML.includes('<table class="gh-table">'), "table markup rendered");
  assert.deepEqual(orderOfTable(), ["heavy-few", "light-many", "mid-script", "catalog-skill"]);

  byId.ghSortSelect.value = "starsDesc";
  byId.ghSortSelect.fire("change");
  assert.deepEqual(orderOfTable(), ["light-many", "catalog-skill", "mid-script", "heavy-few"]);
  assert.ok(replacedUrl.includes("sort=starsDesc") && replacedUrl.includes("view=table"), "filter/sort/view persisted to URL hash");
  assert.ok(JSON.parse(sess.paintskills_gallery_return).hash.includes("sort=starsDesc"), "return state saved to sessionStorage");

  byId.ghSortSelect.value = "starsAsc";
  byId.ghSortSelect.fire("change");
  assert.deepEqual(orderOfTable(), ["heavy-few", "mid-script", "catalog-skill", "light-many"]);

  // Star threshold filter
  byId.ghStarSelect.value = "1000";
  byId.ghStarSelect.fire("change");
  assert.deepEqual(orderOfTable(), ["mid-script", "catalog-skill", "light-many"]);

  // Filter to manual only & sort by tokensAsc/tokensDesc/rulesDesc/zeroFirst
  clickAttr("data-gh-has", "manual");
  byId.ghStarSelect.value = "0";
  byId.ghStarSelect.fire("change");
  byId.ghSortSelect.value = "tokensAsc";
  byId.ghSortSelect.fire("change");
  assert.deepEqual(orderOfTable(), ["light-many", "mid-script", "heavy-few"]);

  byId.ghSortSelect.value = "tokensDesc";
  byId.ghSortSelect.fire("change");
  assert.deepEqual(orderOfTable(), ["heavy-few", "mid-script", "light-many"]);

  byId.ghSortSelect.value = "rulesDesc";
  byId.ghSortSelect.fire("change");
  assert.deepEqual(orderOfTable(), ["light-many", "mid-script", "heavy-few"]);

  byId.ghSortSelect.value = "zeroFirst";
  byId.ghSortSelect.fire("change");
  assert.deepEqual(orderOfTable(), ["light-many", "mid-script", "heavy-few"]);
});

// 8. Detail page shell & app.js: overview hierarchy (L3 before L1, L2 hidden) & top-left homeBtn
test("detail shell & app.js: overview puts core grid above verdict strip, hides heroCard, and puts homeBtn in top-left brand", async () => {
  const shell = await readFile(join(RENDERER_DIR, "shell.html"), "utf-8");
  const appJs = await readFile(join(RENDERER_DIR, "app.js"), "utf-8");

  const brandBlock = shell.slice(shell.indexOf('<div class="brand">'), shell.indexOf('<div class="header-actions">'));
  const actionsBlock = shell.slice(shell.indexOf('<div class="header-actions">'), shell.indexOf('</header>'));
  assert.ok(brandBlock.includes('id="homeBtn"') && brandBlock.includes('class="brand-logo"'), "top-left brand logo wraps #homeBtn");
  assert.ok(!actionsBlock.includes('id="homeBtn"') && !actionsBlock.includes("home-btn"), "no duplicate right-side home button");

  const ovStart = shell.indexOf('id="tab-overview"');
  const tabOverview = shell.slice(ovStart, shell.indexOf("</section>", ovStart));
  const idxGrid = tabOverview.indexOf('class="overview-grid"');
  const idxVerdict = tabOverview.indexOf('id="verdictStrip"');
  const idxBoundary = tabOverview.indexOf('id="boundaryBar"');
  assert.ok(idxGrid > 0 && idxVerdict > idxGrid && idxBoundary > idxGrid, "Layer 3 overview-grid precedes Layer 1 boundary/verdict");
  assert.ok(appJs.includes("paintskills_gallery_return") && appJs.includes("window.history.back"), "app.js preserves gallery return state on #homeBtn");
});

// 8. Gallery home: top-level domain grouping & upcoming empty domain notice
test("gallery-home: domain tabs group skills, scope categories, and show upcoming domain notice", async () => {
  const wire = await loadWireframes(RENDERER_DIR);
  const base = {
    slug: "s", tagline: "", topology: "router", hasLiveCase: false, nodes: 4, rules: 10,
    tokensEntry: 1000, tokensFull: 4000, archetype: "taste_filter", tags: [], summary: "摘要",
    verdict: { rigor: "structured_rules", tokenCost: "medium", setup: "zero_dep" },
    verdictHighlight: "亮点", caseCount: 0, presetCount: 0, hasTemplatesPage: false,
    templatesHref: null, heroThumb: null, heroSrc: null, lead: "导语", caseTags: [], ruleHighlights: [],
  };
  const entries = [
    { ...base, id: "ui-one", name: "设计甲", domain: "design", category: "taste" },
    { ...base, id: "vid-one", name: "视频乙", domain: "video", category: "motion" },
  ];
  const html = renderGalleryHome({
    entries,
    title: "Atlas",
    themesCss: THEMES_CSS,
    wire,
    domains: [
      { id: "design", label: "设计审美", desc: "UI 与视觉原则" },
      { id: "video", label: "视频剪辑", desc: "动效与剪辑流程" },
      { id: "tools", label: "工具与开发", desc: "即将接入" },
    ],
  });
  assert.ok(html.includes('data-gh-domain="design"') && html.includes('data-gh-domain="video"') && html.includes('data-gh-domain="tools"'));
  assert.ok(html.includes("即将接入"), "empty declared domain shows upcoming pill");

  const at = html.lastIndexOf("<script>");
  const script = html.slice(at + "<script>".length, html.indexOf("</script>", at));
  const made = [];
  const el = (init = {}) => {
    const classes = new Set();
    const e = {
      innerHTML: "", textContent: "", value: "", hidden: false, attrs: {}, listeners: {}, ...init,
      classList: {
        toggle(c, on) { if (on === undefined) on = !classes.has(c); if (on) classes.add(c); else classes.delete(c); return on; },
        contains: (c) => classes.has(c),
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
      },
      setAttribute(k, v) { e.attrs[k] = String(v); },
      getAttribute(k) { return k in e.attrs ? e.attrs[k] : null; },
      hasAttribute(k) { return k in e.attrs; },
      addEventListener(type, fn) { (e.listeners[type] ||= []).push(fn); },
      focus() {}, blur() {}, select() {},
    };
    made.push(e);
    return e;
  };
  const byId = Object.create(null);
  for (const id of ["ghList", "ghSearch", "ghCount", "ghApp", "ghNavToggle", "ghDomainDesc"]) byId[id] = el({ id });
  for (const m of html.matchAll(/<button\b([^>]*)>/g)) {
    const attrs = {};
    for (const a of m[1].trim().split(/\s+/)) {
      const [k, ...rest] = a.split("=");
      attrs[k] = rest.length ? rest.join("=").replace(/^"|"$/g, "") : "";
    }
    if (Object.keys(attrs).some((k) => k.startsWith("data-gh-"))) el({ attrs });
  }
  const doc = {
    documentElement: el(),
    listeners: {},
    getElementById: (id) => byId[id] || null,
    querySelectorAll: (sel) => {
      const key = (/\[data-gh-(\w+)\]/.exec(sel) || [])[1];
      return key ? made.filter((e) => e.hasAttribute(`data-gh-${key}`)) : [];
    },
    addEventListener(type, fn) { (doc.listeners[type] ||= []).push(fn); },
  };
  const store = Object.create(null);
  const win = { location: { href: "" }, listeners: {}, addEventListener() {}, getSelection: () => "", matchMedia: () => ({ matches: false, addEventListener() {} }) };
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  vm.runInNewContext(`(function (window, document, localStorage) {\n${script}\n})`, { window: win, document: doc, localStorage, setTimeout, clearTimeout, console })(win, doc, localStorage);

  const clickDom = (val) => {
    const btn = made.find((e) => e.getAttribute("data-gh-domain") === val);
    assert.ok(btn, `domain btn ${val}`);
    for (const fn of [...doc.listeners.click]) fn({ button: 0, defaultPrevented: false, target: { closest: (sel) => (sel.includes("[data-gh-domain]") ? btn : null) } });
  };

  clickDom("design");
  assert.ok(byId.ghList.innerHTML.includes("设计甲") && !byId.ghList.innerHTML.includes("视频乙"));
  assert.equal(byId.ghDomainDesc.textContent, "UI 与视觉原则");

  clickDom("tools");
  assert.ok(byId.ghList.innerHTML.includes("正在陆续接入中"), "upcoming empty domain shows helpful message");

  clickDom("all");
  assert.ok(byId.ghList.innerHTML.includes("设计甲") && byId.ghList.innerHTML.includes("视频乙"));
});

// 9. UX clarity: Tab 4 sub-tabs, labelled topology pills, setup tooltips, and manual vs catalog contrast
test("UX clarity: case-stage splits result/context/process sub-tabs and gallery clarifies badges/topo/setup/catalog", async () => {
  const stageSrc = await readFile(join(RENDERER_DIR, "case-stage.js"), "utf-8");
  for (const needle of ['data-cs-act="subtab"', 'data-cs-panel="result"', 'data-cs-panel="context"', 'data-cs-panel="process"', "最终结果", "案例与需求", "依据与过程"]) {
    assert.ok(stageSrc.includes(needle), `case-stage.js contains ${needle}`);
  }

  const wire = await loadWireframes(RENDERER_DIR);
  const html = renderGalleryHome({
    entries: [
      {
        id: "m1", name: "alpha-skill", slug: "org/repo@alpha-skill", tagline: "导语", topology: "pipeline",
        hasLiveCase: true, caseCount: 1, presetCount: 0, nodes: 4, rules: 10, tokensEntry: 500, tokensFull: 2000,
        archetype: "taste_filter", category: "taste", tags: [], summary: "摘要", hasManual: true,
        verdict: { rigor: "structured_rules", tokenCost: "medium", setup: "script_or_browser" },
        setupRequires: ["Chrome 无头渲染"], verdictHighlight: "亮点",
        hasTemplatesPage: false, templatesHref: null, heroThumb: null, heroSrc: null, lead: "主句", caseTags: [], ruleHighlights: [],
      },
      {
        id: "c1", name: "beta-cat", slug: "org/repo@beta-cat", tagline: "目录摘要", topology: "",
        hasLiveCase: false, caseCount: 0, presetCount: 0, nodes: 0, rules: 0, tokensEntry: 0, tokensFull: 0,
        archetype: null, category: "taste", tags: [], summary: "目录摘要", hasManual: false,
        gh: "https://github.com/org/repo", install: "npx skills add org/repo@beta-cat",
        verdict: { rigor: null, tokenCost: null, setup: null }, setupRequires: [], verdictHighlight: null,
        hasTemplatesPage: false, templatesHref: null, heroThumb: null, heroSrc: null, lead: null, caseTags: [], ruleHighlights: [],
      },
    ],
    title: "Atlas",
    themesCss: THEMES_CSS,
    wire,
  });
  assert.ok(html.includes('class="gh-legend"') && html.includes("能力原型") && html.includes("运行门槛"), "gallery includes collapsible legend");
  const at = html.lastIndexOf("<script>");
  const script = html.slice(at + "<script>".length, html.indexOf("</script>", at));
  const byId = Object.create(null);
  const mkEl = (id) => {
    const classes = new Set();
    return {
      id, innerHTML: "", textContent: "", value: "", hidden: false,
      classList: { toggle(c, on) { on ? classes.add(c) : classes.delete(c); }, contains: (c) => classes.has(c) },
      setAttribute() {}, getAttribute: () => null, hasAttribute: () => false, addEventListener() {},
    };
  };
  for (const id of ["ghList", "ghSearch", "ghCount", "ghApp"]) byId[id] = mkEl(id);
  const doc = { documentElement: mkEl("html"), getElementById: (id) => byId[id] || null, querySelectorAll: () => [], addEventListener() {} };
  const win = { location: { href: "" }, addEventListener() {}, getSelection: () => "", matchMedia: () => ({ matches: false, addEventListener() {} }) };
  const ls = { getItem: () => null, setItem() {} };
  vm.runInNewContext(`(function(window,document,localStorage){\n${script}\n})`, { window: win, document: doc, localStorage: ls, setTimeout, clearTimeout, console })(win, doc, ls);
  const out = byId.ghList.innerHTML;
  assert.ok(out.includes("流水线</span></span>"), "pipeline topology shows readable Chinese label instead of bare empty boxes");
  assert.ok(out.includes("Chrome 无头渲染"), "setup chip tooltip explains concrete setupRequires");
  assert.ok(out.includes("仅目录 · 无详情页") && out.includes("去 GitHub ↗"), "catalog-only row is visually distinguished and never says 打开说明书");
  const catRow = out.slice(out.indexOf("gh-row-cat"));
  assert.ok(!catRow.includes("打开说明书"), "catalog-only row never shows 打开说明书");
});

// 10. Glossary grouping/dedup, Tab 5 compaction + permission mapping, and 4-theme rich tooltips
test("glossary dedup/grouping, Tab 5 compaction + permission mapping, and 4-theme rich tooltips", async () => {
  const glossary = JSON.parse(await readFile(join(RENDERER_DIR, "builtin-glossary.json"), "utf-8")).terms;
  const termNames = glossary.map((g) => g.term);
  assert.ok(termNames.includes("Skill") && !termNames.includes("Skills") && !termNames.includes("Agent Skills"), "Skill/Skills merged into one canonical entry");
  assert.ok(termNames.includes("Token") && !termNames.includes("Tokens"), "Token/Tokens merged into one canonical entry");
  const skillEntry = glossary.find((g) => g.term === "Skill");
  assert.ok(Array.isArray(skillEntry.aliases) && skillEntry.aliases.includes("Skills") && skillEntry.aliases.includes("Agent Skills"), "Skill retains plural aliases for tooltip/validator matching");
  for (const p of ["read_fs", "write_fs", "exec_script", "exec_browser", "network", "optional_mcp"]) {
    assert.ok(termNames.includes(p), `fixed permission ${p} is included in general glossary`);
  }

  const css = await readFile(join(RENDERER_DIR, "themes.css"), "utf-8");
  assert.equal((css.match(/--tip-bg:/g) || []).length, 4, "all 4 themes define high-contrast --tip-bg");
  assert.ok(css.includes(".ps-tip") && css.includes(".perm-pill") && css.includes(".disc-more"), "tooltip, permission, and disclosure foldout styles present");

  const appJs = await readFile(join(RENDERER_DIR, "app.js"), "utf-8");
  for (const needle of ["本技能专用术语", "通用术语（含底层权限）", "PERM_META", "initRichTooltips", "展开其余"]) {
    assert.ok(appJs.includes(needle), `app.js includes ${needle}`);
  }
});

// 11. 9 mechanism-based archetypes (workflow_sop, reference_kb) + data-driven overview blocks
test("9 mechanism-based archetypes validate, render in gallery, and decouple overview blocks", async () => {
  const { ENUMS } = await import("../src/validator.mjs");
  const { ARCHETYPE_LABEL, ARCHETYPE_DESC } = await import("../src/gallery-home.mjs");
  for (const k of ["workflow_sop", "reference_kb"]) {
    assert.ok(ENUMS.archetype.has(k), `ENUMS.archetype includes ${k}`);
    assert.ok(ARCHETYPE_LABEL[k] && ARCHETYPE_DESC[k], `gallery-home defines label & desc for ${k}`);
  }
  assert.equal(ENUMS.archetype.size, 9);
  assert.equal(Object.keys(ARCHETYPE_LABEL).length, 9);
  assert.equal(ARCHETYPE_LABEL.taste_filter, "规范与审美滤镜");
});

// 12. Gallery --shared-runtime extracts CSS/JS/glossary once into _runtime/ and passes CDP audit
test("gallery --shared-runtime extracts _runtime/paintskills.{css,js}, shrinks per-page HTML, and passes audit-page", async () => {
  const { buildGallery } = await import("../src/gallery.mjs");
  const { auditPage, findChromeBinary } = await import("../src/audit-page.mjs");
  await withTmp("shared-rt", async (dir) => {
    const outInline = join(dir, "inline");
    const outShared = join(dir, "shared");
    const sampleDir = dirname(join(REPO_ROOT, "examples/paintskills"));
    await buildGallery(sampleDir, outInline);
    const res = await buildGallery(sampleDir, outShared, { sharedRuntime: true });
    assert.equal(res.sharedRuntime, true);
    assert.ok(existsSync(join(outShared, "_runtime/paintskills.css")));
    assert.ok(existsSync(join(outShared, "_runtime/paintskills.js")));

    const inlineHtml = await readFile(join(outInline, "paintskills/index.html"), "utf-8");
    const sharedHtml = await readFile(join(outShared, "paintskills/index.html"), "utf-8");
    assert.ok(sharedHtml.includes('href="../_runtime/paintskills.css"'));
    assert.ok(sharedHtml.includes('src="../_runtime/paintskills.js"'));
    assert.ok(!sharedHtml.includes('"builtinGlossary"'), "glossary moves into shared runtime JS");
    assert.ok(sharedHtml.length < inlineHtml.length * 0.35, `shared HTML (${sharedHtml.length}B) must be <35% of inline (${inlineHtml.length}B)`);

    if (findChromeBinary()) {
      const audit = await auditPage(join(outShared, "paintskills/index.html"), { widths: [1280] });
      assert.equal(audit.ok, true, `shared-runtime audit failed: ${JSON.stringify(audit.failures)}`);
    }
  });
});
