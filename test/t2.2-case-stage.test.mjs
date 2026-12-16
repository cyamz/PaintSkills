import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { buildSkillHtml } from "../src/builder.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const RENDERER_DIR = join(REPO_ROOT, "renderer");
const FIXTURE = join(REPO_ROOT, "test/fixtures/t2.2");
const FIXTURE_IR = join(FIXTURE, "skill-ir.json");
const FIXTURE_CASE = join(FIXTURE, "live-case.json");
const THEMES_MARKER = "[hidden] { display: none !important; }";
const APP_MARKER = "initPaintSkillsApp";
const STAGE_MARKER = "PaintSkills Case Stage";

const source = () => readFile(join(RENDERER_DIR, "case-stage.js"), "utf-8");

// The adapter is a pure function in a classic script. Run the script in THIS realm (so arrays it
// creates compare cleanly) with a bare `window` object to catch the registration; no DOM is touched
// at load time — mount() is the only function that needs a document, and it is not called here.
async function loadStage() {
  const win = {};
  vm.runInThisContext(`(function (window) {\n${await source()}\n})`, { filename: "case-stage.js" })(win);
  return win.PaintCaseStage;
}

const clone = (v) => JSON.parse(JSON.stringify(v));

async function buildFixture(tmp, name) {
  const built = await buildSkillHtml({ irPath: FIXTURE_IR, casePath: FIXTURE_CASE, outPath: join(tmp, name) });
  return readFile(built.outPath, "utf-8");
}

// ---- the page the builder produces -----------------------------------------------------------------------------

test("Built page carries the case-stage module: script before app.js, stylesheet after themes.css", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t22-order-"));
  try {
    const html = await buildFixture(tmp, "fixture.html");
    const idx = (s) => html.indexOf(s);
    assert.ok(idx(THEMES_MARKER) > -1 && idx(".cs-root {") > idx(THEMES_MARKER), "case-stage.css must follow themes.css");
    assert.ok(idx(STAGE_MARKER) > -1 && idx(STAGE_MARKER) < idx(APP_MARKER), "case-stage.js must precede app.js");
    // Only a closing tag can end the bundle early; the module writes its own as <\/script>. (app.js still
    // carries one literal opening tag in its own height agent, so opening tags are counted per source below.)
    assert.equal((html.match(/<\/script>/g) || []).length, 2, "no stray </script> inside the bundle");
    assert.ok(html.includes("window.PaintCaseStage.mount(onPanel"), "host still mounts the module through the W2 contract");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("Every stage is wired into the bundle (six kinds, curtain, device, drawer, lightbox)", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t22-hooks-"));
  try {
    const html = await buildFixture(tmp, "fixture.html");
    for (const hook of [
      'data-cs-stage', 'data-cs-curtain', 'data-cs-shadow', 'data-cs-device-box', 'data-cs-desk',
      'data-cs-term', 'data-cs-dlg>', 'data-cs-findings', 'data-cs-slides', 'data-cs-svg-view',
      'data-cs-drawer', 'data-cs-zoom', 'class="cs-dialog is-drawer"', 'class="cs-hero"',
    ]) {
      assert.ok(html.includes(hook), `bundle must contain ${hook}`);
    }
    for (const kind of ["before_after", "artifact", "multi_variant", "critique_report", "dialogue_trace", "terminal_trace"]) {
      assert.ok(html.includes(`${kind}: "`), `kind label for ${kind} must be declared`);
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("Artifact pages only ever run inside a sandboxed frame (allow-scripts, never allow-same-origin)", async () => {
  const src = await source();
  assert.ok(src.includes('sandbox="allow-scripts"'), "frames are sandboxed with scripts allowed");
  assert.ok(!src.includes("allow-same-origin"), "artifact frames never get the host origin");
  assert.ok(!/<\/script/i.test(src), "the module never holds a literal </script> (it is written <\\/script>)");
  assert.ok(!/<script/i.test(src), "the height agent is assembled from two pieces, so no <script tag sits inside the bundle");
  // Data text goes through esc() before it reaches innerHTML.
  assert.ok(src.includes("function esc("));
  const css = await readFile(join(RENDERER_DIR, "case-stage.css"), "utf-8");
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(css), "case-stage.css writes no literal colour");
});

test("case-stage.css is scoped: every selector carries the cs- namespace, and the host never uses it", async () => {
  const css = await readFile(join(RENDERER_DIR, "case-stage.css"), "utf-8");
  // The stylesheet is not nested under .cs-root; it is namespaced. That holds only while the host owns
  // no class with the same prefix, which is the other half of the contract.
  for (const file of ["shell.html", "themes.css", "app.js"]) {
    const text = await readFile(join(RENDERER_DIR, file), "utf-8");
    assert.doesNotMatch(text, /\bcs-[a-z0-9]/, `${file} must not use cs- classes (the stage owns that prefix)`);
  }

  // Strip comments and at-rule preludes; whatever sits between a `}` (or the start) and a `{` is a selector.
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@[a-z-]+[^{]*\{/g, "");
  const selectors = [...body.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter(Boolean);
  assert.ok(selectors.length > 60, `expected a full stylesheet, found ${selectors.length} rules`);
  const parts = selectors.flatMap((sel) => sel.split(",").map((p) => p.trim()));
  for (const part of parts) {
    assert.match(part, /\.cs-[a-z]/, `un-namespaced selector: ${part}`);
  }
  // A reset that reaches every element of a type under the root must carry no specificity, or it outranks
  // the component classes (.cs-root button would beat .cs-btn).
  const withoutWhere = parts.map((p) => p.replace(/:where\([^)]*\)/g, ""));
  const resets = withoutWhere.filter((p) => /^\.cs-root\s*[>+~]\s*[a-z]/i.test(p) || /^\.cs-root\s+[a-z]/i.test(p));
  assert.deepEqual(resets, [], `root-wide element resets must use :where(): ${resets.join(" | ")}`);
});

// ---- normalizeCases ----------------------------------------------------------------------------------------------

test("v1.0 subtabs become one before_after case (baseline, findings, metrics, handoff)", async () => {
  const { normalizeCases } = await loadStage();
  const input = {
    schema_version: "1.0", title: "睡眠追踪首页", lead: "按 SKILL.md 真实执行一次",
    subtabs: {
      before: { caption: "点红点", isolated_css: ".a{}", isolated_html: '<button data-mk="1"></button>', markers: [{ no: 1, finding_id: "f1" }] },
      findings: [{ id: "f1", no: 1, priority: "P1", title: "渐变", location: "主卡", evidence: "三色渐变", fix: "换中性面" }],
      after: { isolated_css: ".b{}", isolated_html: "<p>after</p>", metrics_table: [{ metric: "强调色", target: "= 1", before: "5", after: "1", how: "只留一种" }] },
      handoff: { changed: ["删了渐变"], verified: ["对比度实算"], limitations: ["没做用户测试"] },
    },
  };
  const out = normalizeCases(input);
  assert.equal(out.length, 1);
  const c = out[0];
  assert.equal(c.kind, "before_after");
  assert.equal(c.brief, "睡眠追踪首页");
  assert.equal(c.baseline.isolated_html, '<button data-mk="1"></button>');
  assert.deepEqual(c.baseline.markers, [{ no: 1, finding_id: "f1" }]);
  assert.equal(c.baseline.caption, "点红点");
  assert.equal(c.findings[0].severity, "P1");
  assert.equal(c.findings[0].no, 1);
  assert.match(c.findings[0].note, /位置：主卡/);
  assert.match(c.findings[0].note, /证据：三色渐变/);
  assert.equal(c.findings[0].fix, "换中性面");
  assert.equal(c.artifact.isolated_html, "<p>after</p>");
  assert.deepEqual(c.metrics_table[0], { metric: "强调色", before: "5", after: "1", target: "= 1", how: "只留一种" });
  assert.deepEqual(c.basis, ["对比度实算"]);
  assert.match(c.notes, /按 SKILL\.md 真实执行一次/);
  assert.match(c.notes, /删了渐变/);
  assert.equal(c.limits, "没做用户测试");
});

test("v1.0 real becomes an artifact case; its parts[] become process_parts[]", async () => {
  const { normalizeCases } = await loadStage();
  const input = {
    schema_version: "1.0",
    real: {
      title: "真实案例", brief: "做一页", medium: "html", html: "<p>page</p>", prompts: ["提示词"],
      files: [{ href: "a.zip", label: "附件" }], basis: ["依据"], limits: "没验证",
      parts: [{ id: "run", label: "执行过程", html: "<p>log</p>" }],
    },
  };
  const [c] = normalizeCases(input);
  assert.equal(c.kind, "artifact");
  assert.equal(c.id, "real-1");
  assert.equal(c.artifact.html, "<p>page</p>");
  assert.equal(c.artifact.medium, "html");
  assert.deepEqual(c.artifact.files, [{ href: "a.zip", label: "附件" }]);
  assert.deepEqual(c.prompts, ["提示词"]);
  assert.deepEqual(c.process_parts, [{ id: "run", label: "执行过程", html: "<p>log</p>" }]);
  assert.deepEqual(c.basis, ["依据"]);
  assert.equal(c.limits, "没验证");
});

test("v1.0 image case keeps the per-image prompt lines next to the pictures", async () => {
  const { normalizeCases } = await loadStage();
  const [c] = normalizeCases({ schema_version: "1.0", real: { title: "图", medium: "image", images: ["a.png", "b.png"], prompts: ["p-a", "p-b"] } });
  assert.equal(c.kind, "artifact");
  assert.equal(c.artifact.medium, "image");
  assert.deepEqual(c.artifact.images, ["a.png", "b.png"]);
  assert.deepEqual(c.artifact.image_prompts, ["p-a", "p-b"]);
});

test("real and subtabs side by side: real cases first, then the before/after case (ui-taste layout)", async () => {
  const { normalizeCases } = await loadStage();
  const uiTaste = JSON.parse(await readFile(join(REPO_ROOT, "examples/ui-taste/live-case.json"), "utf-8"));
  const before = clone(uiTaste);
  const out = normalizeCases(uiTaste);
  assert.deepEqual(uiTaste, before, "normalizeCases must not mutate its input");
  assert.deepEqual(out.map((c) => c.kind), ["artifact", "before_after"]);
  assert.equal(out[0].artifact.html.length, uiTaste.real.html.length);
  assert.equal(out[1].findings.length, uiTaste.subtabs.findings.length);
  assert.equal(out[1].metrics_table.length, uiTaste.subtabs.after.metrics_table.length);

  const dtf = JSON.parse(await readFile(join(REPO_ROOT, "examples/design-taste-frontend/live-case.json"), "utf-8"));
  const [one] = normalizeCases(dtf);
  assert.equal(out.length, 2);
  assert.equal(one.kind, "artifact");
  assert.equal(one.process_parts.length, 2, "the 1.5 MB sample keeps its two process pages apart from the deliverable");
});

test("v1.1 cases pass through untouched; a case without kind defaults to artifact; ids stay unique", async () => {
  const { normalizeCases } = await loadStage();
  const input = {
    schema_version: "1.1",
    cases: [
      { id: "a", kind: "terminal_trace", title: "命令" },
      { id: "b", kind: "dialogue_trace", title: "访谈" },
    ],
  };
  const before = clone(input);
  assert.deepEqual(normalizeCases(input), input.cases);
  assert.deepEqual(input, before);

  const defaulted = normalizeCases({ schema_version: "1.1", cases: [{ id: "x", title: "无类型" }] });
  assert.equal(defaulted[0].kind, "artifact");

  const dupes = normalizeCases({ schema_version: "1.1", cases: [{ id: "same", kind: "artifact", title: "1" }, { id: "same", kind: "artifact", title: "2" }] });
  assert.deepEqual(dupes.map((c) => c.id), ["same", "same-2"]);

  assert.deepEqual(normalizeCases(null), []);
  assert.deepEqual(normalizeCases({ schema_version: "1.1" }), []);
});

// ---- the fixture itself ------------------------------------------------------------------------------------------

test("Fixture is a v1.1 pair: every case kind present, built page inlines the module and the data", async () => {
  const lc = JSON.parse(await readFile(FIXTURE_CASE, "utf-8"));
  assert.equal(lc.schema_version, "1.1");
  assert.equal(lc.assets_mode, "external");
  assert.ok(lc.hero_preview.case_id);
  assert.deepEqual(
    [...new Set(lc.cases.map((c) => c.kind))].sort(),
    ["artifact", "before_after", "critique_report", "dialogue_trace", "multi_variant", "terminal_trace"],
  );
  const tmp = await mkdtemp(join(tmpdir(), "ps-t22-fixture-"));
  try {
    const html = await buildFixture(tmp, "fixture.html");
    assert.ok(html.includes("&quot;schema_version&quot;:&quot;1.1&quot;") || html.includes('"schema_version":"1.1"'), "v1.1 live case is in the payload");
    assert.ok(html.includes("assets/night-dashboard.html"));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
