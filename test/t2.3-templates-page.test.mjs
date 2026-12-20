import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, stat, rm } from "node:fs/promises";
import { existsSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildTemplatesPage } from "../src/templates-page.mjs";
import { buildSkillHtml } from "../src/builder.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..");
const REPO_RENDERER = join(REPO_ROOT, "renderer");
const TEMPLATES_MODULE_PATH = join(REPO_ROOT, "src", "templates-page.mjs");
const FIXTURE_IR_PATH = join(REPO_ROOT, "test", "fixtures", "t2.3b", "skill-ir.json");

// ---------------------------------------------------------------------------
// Stub renderer files (each test stages its own temp rendererDir).
// ---------------------------------------------------------------------------

// Each of the seven frozen placeholders appears exactly once; {{UNKNOWN_KEEP}} is a
// placeholder the module must NOT touch; exactly two "</script" occurrences come from
// the shell itself, which is the baseline the script-safety test asserts against.
const STUB_SHELL = `<!DOCTYPE html>
<html lang="zh-CN" data-theme="{{THEME}}">
<head>
<meta charset="UTF-8" />
<title>{{TITLE}}</title>
<style>{{CSS}}</style>
</head>
<body>
<header><a class="home-btn" href="{{HOME_HREF}}">{{HOME_LABEL}}</a><span>{{UNKNOWN_KEEP}}</span></header>
<main id="app"></main>
<script>window.__PAINTSKILLS_DATA__ = {{DATA_JSON}};</script>
<script>{{JS}}</script>
</body>
</html>
`;
const SHELL_OWN_SCRIPT_CLOSES = 2;

const THEMES_CSS = "/*THEMES_CSS_MARK*/\n:root { --probe: themes; }\n";
const PRESETS_CSS = "/*PRESETS_CSS_MARK*/\n.tp-probe { color: red; }\n";
const PRESETS_JS = "/*PRESETS_JS_MARK*/\nwindow.PaintPresets = { mount() {} };\n";

async function makeTempRoot(label) {
  return mkdtemp(join(tmpdir(), `paintskills-t23b-${label}-`));
}

async function writeIfMissing(dir, name, content) {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), content, "utf-8");
}

// Minimal IR shape for direct buildTemplatesPage calls (flow/catalog are bulk sections
// that must NOT reach the standalone page's payload).
function makeIr(overrides = {}) {
  return {
    meta: { name: "测试技能", slug: "demo@test", id: "test-skill" },
    presets: {
      kind: "theme_swatches",
      tab_label: "主题图鉴",
      standalone_threshold: 1,
      items: [
        { id: "p1", name: "预设一", summary: "第一句话。", swatches: ["#112233"] },
        { id: "p2", name: "预设二", summary: "第二句话。", swatches: ["#445566"] },
      ],
    },
    ...overrides,
  };
}

async function stageFullRenderer(rendererDir) {
  await writeIfMissing(rendererDir, "templates-shell.html", STUB_SHELL);
  await writeIfMissing(rendererDir, "themes.css", THEMES_CSS);
  await writeIfMissing(rendererDir, "presets.css", PRESETS_CSS);
  await writeIfMissing(rendererDir, "presets.js", PRESETS_JS);
}

function countSub(haystack, needle) {
  return haystack.split(needle).length - 1;
}

// Pulls `window.__PAINTSKILLS_DATA__ = <JSON>;` out of a compiled page. The payload text
// cannot contain "</script" (safeJsonForScript escapes every "<"), so the first ";<script"
// boundary after the assignment is the true end of the JSON literal.
function extractPayload(html) {
  const m = html.match(/window\.__PAINTSKILLS_DATA__ = ([\s\S]*?);<\/script>/);
  assert.ok(m, "payload assignment not found in output");
  return JSON.parse(m[1]);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("buildTemplatesPage (T2.3 standalone templates.html)", () => {
  test("1. happy path: page lands in outDir, all seven placeholders replaced, themes.css first, bytes = file size", async () => {
    const root = await makeTempRoot("happy");
    try {
      const rendererDir = join(root, "renderer");
      const outDir = join(root, "dist", "skill-page"); // not pre-created on purpose
      await stageFullRenderer(rendererDir);

      const res = await buildTemplatesPage({
        ir: makeIr(),
        theme: "paper",
        outDir,
        homeHref: "./index.html",
        homeLabel: null,
        rendererDir,
      });

      assert.equal(res.outPath, resolve(outDir, "templates.html"));
      assert.ok(existsSync(res.outPath), "templates.html was not written");

      const html = await readFile(res.outPath, "utf-8");
      for (const ph of ["{{TITLE}}", "{{THEME}}", "{{HOME_HREF}}", "{{HOME_LABEL}}", "{{CSS}}", "{{DATA_JSON}}", "{{JS}}"]) {
        assert.ok(!html.includes(ph), `placeholder ${ph} was not replaced`);
      }
      assert.ok(html.includes("{{UNKNOWN_KEEP}}"), "unknown placeholder must be preserved verbatim");

      // Title: name · tab_label · PaintSkills
      assert.ok(html.includes("<title>测试技能 · 主题图鉴 · PaintSkills</title>"), `title wrong: ${html.match(/<title>[^]*?<\/title>/)?.[0]}`);
      assert.ok(html.includes('data-theme="paper"'), "theme not filled");
      assert.ok(html.includes('href="./index.html"'), "homeHref not filled");
      assert.ok(html.includes(">← 返回首页</a>"), "default home label not filled");

      // CSS order: themes.css first, presets.css after.
      const iT = html.indexOf("/*THEMES_CSS_MARK*/");
      const iP = html.indexOf("/*PRESETS_CSS_MARK*/");
      assert.ok(iT !== -1 && iP !== -1, "both css files must be inlined");
      assert.ok(iT < iP, "themes.css must come before presets.css");
      // JS block: presets.js inlined raw.
      assert.ok(html.includes("/*PRESETS_JS_MARK*/"), "presets.js not inlined");

      const st = await stat(res.outPath);
      assert.equal(res.bytes, st.size, "bytes must equal the written file size");
      assert.ok(res.bytes > 0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("2. script safety: hostile strings cannot break out of the payload script", async () => {
    const root = await makeTempRoot("scriptsafe");
    try {
      const rendererDir = join(root, "renderer");
      await stageFullRenderer(rendererDir);

      const hostileName = '</script><script>alert(1)</script>';
      const hostileSummary = `摘要 <img onerror=alert(2)> 前文\u2028后文\u2029结束`;
      const ir = makeIr({
        meta: { name: hostileName, slug: "demo@test", id: "test-skill" },
        presets: {
          kind: "theme_swatches",
          tab_label: "主题图鉴",
          items: [{ id: "p1", name: "预设", summary: hostileSummary, swatches: ["#112233"] }],
        },
      });

      const res = await buildTemplatesPage({
        ir, theme: "archify", outDir: join(root, "out"),
        homeHref: "./index.html", homeLabel: null, rendererDir,
      });
      const html = await readFile(res.outPath, "utf-8");

      // Every "<" in the payload is escaped, so the only raw "</script" left are the
      // shell's own closing tags.
      assert.equal(
        countSub(html, "</script"),
        SHELL_OWN_SCRIPT_CLOSES,
        "raw </script count must equal the shell's own occurrences"
      );
      assert.ok(!html.includes("<img onerror"), "raw <img onerror=...> must not survive");
      assert.ok(!html.includes("<script>alert(1)</script>"), "injected script tag must not survive");
      assert.ok(!html.includes("\u2028") && !html.includes("\u2029"), "raw U+2028/U+2029 must be escaped");

      // The payload script must JSON.parse back to the exact original payload.
      const payload = extractPayload(html);
      assert.deepEqual(payload, {
        ir: { meta: ir.meta, presets: ir.presets },
        theme: "archify",
        homeHref: "./index.html",
        homeLabel: null,
        pageHref: "./index.html",
      });
      assert.equal(payload.ir.meta.name, hostileName, "hostile name must round-trip intact");
      assert.equal(payload.ir.presets.items[0].summary, hostileSummary, "hostile summary must round-trip intact");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("3. slim payload: flow / catalog / overview never reach the page", async () => {
    const root = await makeTempRoot("slim");
    try {
      const rendererDir = join(root, "renderer");
      await stageFullRenderer(rendererDir);

      const presets = makeIr().presets;
      const ir = makeIr({
        flow: { topology: "pipeline", secret: "FLOW_SECRET_MARKER" },
        catalog: [{ group_id: "rules", marker: "CATALOG_SECRET_MARKER" }],
        overview: { lead: "OVERVIEW_SECRET_MARKER" },
        snippetsNote: "SNIPPETS_SECRET_MARKER",
      });

      const res = await buildTemplatesPage({
        ir, theme: "paper", outDir: join(root, "out"),
        homeHref: "./index.html", homeLabel: null, rendererDir,
      });
      const html = await readFile(res.outPath, "utf-8");

      for (const marker of ["FLOW_SECRET_MARKER", "CATALOG_SECRET_MARKER", "OVERVIEW_SECRET_MARKER", "SNIPPETS_SECRET_MARKER"]) {
        assert.ok(!html.includes(marker), `bulk section marker ${marker} leaked into the page`);
      }

      const payload = extractPayload(html);
      assert.deepEqual(Object.keys(payload.ir), ["meta", "presets"], "payload.ir must carry exactly meta + presets");
      assert.deepEqual(payload.ir.presets, presets);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("4. missing shell: no write, no throw, one console.warn line, { outPath: null, bytes: 0 }", async () => {
    const root = await makeTempRoot("noshell");
    try {
      const rendererDir = join(root, "renderer");
      const outDir = join(root, "out");
      await writeIfMissing(rendererDir, "themes.css", THEMES_CSS); // shell deliberately absent

      const warnings = [];
      const origWarn = console.warn;
      console.warn = (...parts) => warnings.push(parts.map(String).join(" "));
      let res;
      try {
        res = await buildTemplatesPage({
          ir: makeIr(), theme: "paper", outDir, homeHref: "./index.html",
          homeLabel: null, rendererDir,
        });
      } finally {
        console.warn = origWarn;
      }

      assert.deepEqual(res, { outPath: null, bytes: 0 });
      assert.ok(!existsSync(join(outDir, "templates.html")), "no file must be written without a shell");
      assert.equal(warnings.length, 1, "exactly one console.warn line expected");
      assert.ok(warnings[0].includes("templates-shell.html"), `warn should name the missing shell: ${warnings[0]}`);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("5. missing presets.css / presets.js: page still produced with empty slots", async () => {
    const root = await makeTempRoot("nomodules");
    try {
      const rendererDir = join(root, "renderer");
      await writeIfMissing(rendererDir, "templates-shell.html", STUB_SHELL);
      await writeIfMissing(rendererDir, "themes.css", THEMES_CSS);

      const res = await buildTemplatesPage({
        ir: makeIr(), theme: "swiss", outDir: join(root, "out"),
        homeHref: "./index.html", homeLabel: null, rendererDir,
      });

      assert.ok(res.outPath && existsSync(res.outPath), "page must be produced without the optional module files");
      const html = await readFile(res.outPath, "utf-8");
      assert.ok(html.includes("/*THEMES_CSS_MARK*/"), "themes.css must still be inlined");
      assert.ok(!html.includes("/*PRESETS_CSS_MARK*/") && !html.includes("/*PRESETS_JS_MARK*/"));
      for (const ph of ["{{CSS}}", "{{JS}}", "{{DATA_JSON}}"]) {
        assert.ok(!html.includes(ph), `placeholder ${ph} must be replaced even when module files are missing`);
      }
      assert.ok(html.includes("<script></script>"), "empty {{JS}} must leave an empty script block");
      assert.equal(res.bytes, (await stat(res.outPath)).size);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("6. pageHref default/explicit + homeLabel fallback to default text", async () => {
    const root = await makeTempRoot("hrefs");
    try {
      const rendererDir = join(root, "renderer");
      await stageFullRenderer(rendererDir);
      const base = { theme: "paper", outDir: join(root, "out"), homeHref: "./index.html", rendererDir };

      // (a) defaults: pageHref -> ./index.html, homeLabel -> ← 返回首页
      const a = await buildTemplatesPage({ ir: makeIr(), ...base });
      let payload = extractPayload(await readFile(a.outPath, "utf-8"));
      assert.equal(payload.pageHref, "./index.html");
      assert.ok((await readFile(a.outPath, "utf-8")).includes(">← 返回首页</a>"), "default label text expected");
      assert.equal(payload.homeLabel, null);

      // (b) explicit pageHref wins
      const b = await buildTemplatesPage({ ir: makeIr(), ...base, pageHref: "./detail/skill.html" });
      payload = extractPayload(await readFile(b.outPath, "utf-8"));
      assert.equal(payload.pageHref, "./detail/skill.html");
      assert.ok((await readFile(b.outPath, "utf-8")).includes('href="./index.html"')); // home link unchanged

      // (c) explicit homeLabel lands in the back link and payload
      const c = await buildTemplatesPage({ ir: makeIr(), ...base, homeLabel: "← 返回技能列表" });
      const htmlC = await readFile(c.outPath, "utf-8");
      payload = extractPayload(htmlC);
      assert.equal(payload.homeLabel, "← 返回技能列表");
      assert.ok(htmlC.includes(">← 返回技能列表</a>"));
      assert.ok(!htmlC.includes(">← 返回首页</a>"), "default label must be overridden");

      // (d) empty-string homeLabel falls back to the default text (payload keeps "")
      const d = await buildTemplatesPage({ ir: makeIr(), ...base, homeLabel: "" });
      const htmlD = await readFile(d.outPath, "utf-8");
      payload = extractPayload(htmlD);
      assert.ok(htmlD.includes(">← 返回首页</a>"), "empty homeLabel must use the default text");
      assert.equal(payload.homeLabel, "");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("7. wired into the real hook: buildSkillHtml emits templates.html when presets exceed the threshold", async () => {
    const root = await makeTempRoot("hook");
    try {
      // Copy the repo's real renderer/ and add only the (UI-segment-owned) shell stub.
      const rendererDir = join(root, "renderer");
      cpSync(REPO_RENDERER, rendererDir, { recursive: true });
      await writeIfMissing(rendererDir, "templates-shell.html", STUB_SHELL);

      const ir = JSON.parse(await readFile(FIXTURE_IR_PATH, "utf-8")); // 3 items, threshold 1 -> fires
      const res = await buildSkillHtml({
        irPath: FIXTURE_IR_PATH,
        irObject: ir,
        outPath: join(root, "out", "index.html"),
        rendererDir,
        templatesModulePath: TEMPLATES_MODULE_PATH,
        homeHref: "../home.html",
      });

      assert.ok(res.outPath && existsSync(res.outPath), "main detail page must be built");
      assert.ok(res.templatesOutPath, "hook must report a templates page");
      assert.equal(res.templatesOutPath, join(dirname(res.outPath), "templates.html"));
      assert.ok(existsSync(res.templatesOutPath), "templates.html must exist on disk");

      // The conventional entry address ./templates.html from the detail page resolves to it...
      assert.equal(resolve(dirname(res.outPath), "./templates.html"), res.templatesOutPath);
      // ...and the standalone page's back reference (pageHref) points at the detail page. Since
      // T2.4c the hook passes the detail page's own file name (index.html in a batch build);
      // before that the module default "./index.html" held. Either way it must resolve to it.
      const tplHtml = await readFile(res.templatesOutPath, "utf-8");
      const payload = extractPayload(tplHtml);
      assert.equal(payload.pageHref, "index.html", "hook passes the detail page's file name");
      assert.equal(resolve(dirname(res.templatesOutPath), payload.pageHref), res.outPath);
      assert.equal(payload.theme, res.theme);
      assert.equal(payload.homeHref, "../home.html");
      assert.ok(tplHtml.includes('href="../home.html"'), "home href must reach the shell");
      assert.deepEqual(Object.keys(payload.ir), ["meta", "presets"]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("8. hook negative control: presets at/below threshold -> no templates page", async () => {
    const root = await makeTempRoot("nohook");
    try {
      const rendererDir = join(root, "renderer");
      cpSync(REPO_RENDERER, rendererDir, { recursive: true });
      await writeIfMissing(rendererDir, "templates-shell.html", STUB_SHELL);

      const ir = JSON.parse(await readFile(FIXTURE_IR_PATH, "utf-8"));
      ir.presets.standalone_threshold = 12; // 3 items <= 12 -> hook must not fire
      const res = await buildSkillHtml({
        irPath: FIXTURE_IR_PATH,
        irObject: ir,
        outPath: join(root, "out", "index.html"),
        rendererDir,
        templatesModulePath: TEMPLATES_MODULE_PATH,
      });

      assert.equal(res.templatesOutPath, null);
      assert.ok(!existsSync(join(root, "out", "templates.html")), "no templates.html below threshold");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
