import test from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildSkillHtml } from "../src/builder.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const RENDERER_DIR = join(REPO_ROOT, "renderer");
const UI_TASTE_IR = join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json");
const UI_TASTE_SNIPPETS = join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/snippets.json");
const UI_TASTE_CASE = join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/live-case.json");

// Unique strings that only exist in the file they identify inside the inlined bundle.
const MARKERS = {
  sandbox: "PaintSkills Sandbox — Shadow DOM Isolation",
  animator: "PaintSkills Animator — Deterministic SVG Path Patrol Cat",
  app: "initPaintSkillsApp",
  themesCss: "[hidden] { display: none !important; }",
};

// Probe strings staged into a TEMP renderer dir (never into the repo's renderer/,
// which from T2.2/T2.3 on holds real committed module files).
const PROBES = {
  caseStageJs: "T14_PROBE_CASE_STAGE_JS",
  presetsJs: "T14_PROBE_PRESETS_JS",
  caseStageCss: "T14_PROBE_CASE_STAGE_CSS",
  presetsCss: "T14_PROBE_PRESETS_CSS",
};

// Everything buildSkillHtml needs from a renderer dir besides the optional modules.
const BASE_RENDERER_FILES = ["shell.html", "themes.css", "sandbox.js", "animator.js", "app.js", "builtin-glossary.json"];

async function buildUiTasteTo(tmp, name, rendererDir) {
  const built = await buildSkillHtml({
    irPath: UI_TASTE_IR,
    snippetsPath: UI_TASTE_SNIPPETS,
    casePath: UI_TASTE_CASE,
    outPath: join(tmp, name),
    ...(rendererDir ? { rendererDir } : {}),
  });
  return readFile(built.outPath, "utf-8");
}

// Stage a full copy of renderer/ inside tmp, plus optional probe module files. The repo's
// renderer/ is only ever read, never written or deleted.
async function stageRendererDir(tmp, probes = {}) {
  const dir = join(tmp, "renderer");
  await mkdir(dir, { recursive: true });
  for (const f of BASE_RENDERER_FILES) await copyFile(join(RENDERER_DIR, f), join(dir, f));
  if (probes.caseStageJs) await writeFile(join(dir, "case-stage.js"), probes.caseStageJs, "utf-8");
  if (probes.presetsJs) await writeFile(join(dir, "presets.js"), probes.presetsJs, "utf-8");
  if (probes.caseStageCss) await writeFile(join(dir, "case-stage.css"), probes.caseStageCss, "utf-8");
  if (probes.presetsCss) await writeFile(join(dir, "presets.css"), probes.presetsCss, "utf-8");
  return dir;
}

test("Real build carries the T1.4 mount-point skeleton (caseOffBanner / tab-presets / presetsHost)", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t14-skeleton-"));
  try {
    const html = await buildUiTasteTo(tmp, "skeleton.html");

    assert.ok(html.includes('id="caseOffBanner"'), "Bug 1: banner must carry id=caseOffBanner");
    assert.ok(html.includes('id="tab-presets"'), "B2: presets panel must exist");
    assert.ok(html.includes('id="presetsHost"'), "B2: presetsHost container must exist");

    // Tab button sits between "规则清单" and "实际效果", hidden by default, with a live badge id.
    const rulesBtn = html.indexOf('data-tab="tab-rules"');
    const presetsBtn = html.indexOf('data-tab="tab-presets"');
    const caseBtn = html.indexOf('data-tab="tab-case"');
    assert.ok(rulesBtn > -1 && presetsBtn > -1 && caseBtn > -1);
    assert.ok(presetsBtn > rulesBtn && presetsBtn < caseBtn, "presets tab must sit between rules and case tabs");
    assert.match(html, /data-tab="tab-presets"[^>]*hidden/, "presets tab button must default to hidden");
    assert.match(html, /data-tab="tab-presets"[^>]*>\s*模板图鉴/, "presets tab label defaults to 模板图鉴");
    assert.ok(html.includes('id="tabPresetsCount"'), "presets badge span must keep the tabPresetsCount id");

    // Panel order in the document mirrors the tab bar.
    const presetsPanel = html.indexOf('id="tab-presets"');
    const casePanel = html.indexOf('id="tab-case"');
    assert.ok(presetsPanel > -1 && presetsPanel < casePanel, "presets panel must come before the case panel");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("Bug 1 behavior: renderLiveCaseTab toggles caseOffBanner on LIVE_CASE presence", async () => {
  const src = await readFile(join(RENDERER_DIR, "app.js"), "utf-8");
  const fnStart = src.indexOf("function renderLiveCaseTab()");
  assert.ok(fnStart > -1);
  // End of function = the next sibling top-level (2-space indented) function declaration.
  let fnEnd = src.indexOf("\n  function ", fnStart);
  if (fnEnd === -1) fnEnd = src.length;
  const body = src.slice(fnStart, fnEnd);

  const noCaseBranch = body.slice(0, body.indexOf("// Attached live-case"));
  const withCaseBranch = body.slice(body.indexOf("// Attached live-case"));
  assert.ok(noCaseBranch.includes("offBanner.hidden = false"), "no LIVE_CASE -> banner.hidden = false");
  assert.ok(withCaseBranch.includes("offBanner.hidden = true"), "LIVE_CASE present -> banner.hidden = true");
});

test("Bug 2 regression: audit subtab wiring is scoped to #auditCasePanel, no page-wide .subtab-btn selectors", async () => {
  const src = await readFile(join(RENDERER_DIR, "app.js"), "utf-8");
  assert.ok(!src.includes('querySelectorAll(".subtab-btn")'), "unscoped .subtab-btn selector must be gone");
  assert.ok(!src.includes('querySelectorAll(".subtab-panel")'), "unscoped .subtab-panel selector must be gone");
  assert.ok(src.includes('querySelectorAll("#auditCasePanel .subtab-btn")'));
  assert.ok(src.includes('querySelectorAll("#auditCasePanel .subtab-panel")'));
  // renderRealCase keeps its own local [data-rc-tab] switching.
  assert.ok(src.includes("data-rc-tab"));

  const tmp = await mkdtemp(join(tmpdir(), "ps-t14-bug2-"));
  try {
    const html = await buildUiTasteTo(tmp, "bug2.html");
    assert.ok(html.includes("#auditCasePanel .subtab-btn"), "built bundle ships the scoped selector");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("Builder injects existing module scripts between animator and app.js, and extra CSS after themes.css", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t14-inject-"));
  try {
    const rendererDir = await stageRendererDir(tmp, {
      caseStageJs: `// T1.4 test probe.\nwindow.PaintCaseStage = { mount(host) { host.textContent = "${PROBES.caseStageJs}"; } };\n`,
      presetsJs: `// T1.4 test probe.\nwindow.PaintPresets = { mount() { /* ${PROBES.presetsJs} */ } };\n`,
      caseStageCss: `.${PROBES.caseStageCss} { color: inherit; }\n`,
      presetsCss: `.${PROBES.presetsCss} { color: inherit; }\n`,
    });

    const html = await buildUiTasteTo(tmp, "inject.html", rendererDir);
    const idx = (s) => html.indexOf(s);

    for (const probe of Object.values(PROBES)) {
      assert.ok(html.includes(probe), `built page must contain probe ${probe}`);
    }

    // JS order: sandbox -> animator -> case-stage -> presets -> app.
    const jsOrder = [MARKERS.sandbox, MARKERS.animator, PROBES.caseStageJs, PROBES.presetsJs, MARKERS.app];
    for (let i = 0; i < jsOrder.length - 1; i++) {
      assert.ok(idx(jsOrder[i]) > -1 && idx(jsOrder[i]) < idx(jsOrder[i + 1]), `order broken at ${jsOrder[i]} < ${jsOrder[i + 1]}`);
    }

    // CSS order: themes.css -> case-stage.css -> presets.css (extras appended by filename).
    assert.ok(idx(MARKERS.themesCss) > -1 && idx(MARKERS.themesCss) < idx(PROBES.caseStageCss));
    assert.ok(idx(PROBES.caseStageCss) < idx(PROBES.presetsCss));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("Builder skips missing module files silently: no errors, no placeholders", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t14-missing-"));
  try {
    // Stage a renderer dir WITHOUT any optional module files: the deterministic
    // "modules absent" scenario, independent of what the repo's renderer/ contains.
    const rendererDir = await stageRendererDir(tmp);
    const html = await buildUiTasteTo(tmp, "missing.html", rendererDir); // must not throw
    for (const probe of Object.values(PROBES)) {
      assert.ok(!html.includes(probe), `plain build must not contain module probe ${probe}`);
    }
    // All template slots still fully replaced, nothing half-injected.
    assert.ok(!html.includes("{{JS}}"));
    assert.ok(!html.includes("{{CSS}}"));
    assert.ok(!html.includes("{{DATA_JSON}}"));
    // Degraded host behavior ships with app.js: mount branch + fallback presets renderer.
    assert.ok(html.includes("window.PaintCaseStage"));
    assert.ok(html.includes("renderPresetsTab"));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
