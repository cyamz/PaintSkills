import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

// T2.3: compiles the standalone templates gallery page (<outDir>/templates.html) from the
// renderer shell + themes + the optional presets module files. Called by the hook in
// builder.mjs (T2.4b) when presets.items.length exceeds presets.standalone_threshold.
//
// Degradation contract (w2-ui-contract §3 / brief t2.3b §3.4):
//   - renderer/templates-shell.html missing  -> no file written, no throw, one console.warn
//     line, returns { outPath: null, bytes: 0 } (the UI segment may not have landed yet).
//   - presets.css / presets.js missing       -> treated as empty; the page is still produced.
//   - anything else (unreadable shell, unwritable outDir, ...) -> throws normally: the hook's
//     deal is "a broken module fails loudly".

// Same two small helpers as builder.mjs — kept local so this module stays self-contained
// (builder.mjs does not export them) and the escaping behaviour cannot drift apart silently.
function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Builds <outDir>/templates.html: the shell with themes.css (+ presets.css when present)
 * inlined into {{CSS}}, presets.js (when present) into {{JS}}, and a slim inline payload
 * into {{DATA_JSON}}. Unknown placeholders in the shell are left untouched.
 *
 * @param {object} opts
 * @param {object} opts.ir            Parsed skill IR (only meta + presets reach the page).
 * @param {string} opts.theme         Theme id (e.g. "paper").
 * @param {string} opts.outDir        Directory the page is written into (created if needed).
 * @param {string} opts.homeHref      Href of the home page for the back link.
 * @param {string|null} [opts.homeLabel]  Back-link label; empty/absent -> "← 返回首页".
 * @param {string} opts.rendererDir   Renderer directory holding the shell / css / js files.
 * @param {string} [opts.pageHref="./index.html"]  Relative href of the sibling detail page
 *   (batch builds use ./index.html). The hook in builder.mjs passes the detail page's own
 *   file name; the default only serves direct callers.
 * @returns {Promise<{outPath: string|null, bytes: number}>} Absolute output path and byte
 *   size; { outPath: null, bytes: 0 } when the shell is missing.
 */
export async function buildTemplatesPage({
  ir,
  theme,
  outDir,
  homeHref,
  homeLabel,
  rendererDir,
  pageHref = "./index.html",
}) {
  const shellPath = resolve(rendererDir, "templates-shell.html");
  if (!existsSync(shellPath)) {
    console.warn(
      `[templates-page] ${shellPath} not found — skipping the standalone templates page (UI segment not landed yet).`
    );
    return { outPath: null, bytes: 0 };
  }

  const shellHtml = await readFile(shellPath, "utf-8");
  const themesCss = await readFile(resolve(rendererDir, "themes.css"), "utf-8");

  // Optional module files: absent -> empty string, the page still compiles. Only a missing file
  // counts as absent — anything else (a directory where the file should be, no read permission)
  // is a broken renderer and throws, like an unreadable shell does.
  const readOptional = async (name) => {
    try {
      return await readFile(resolve(rendererDir, name), "utf-8");
    } catch (err) {
      if (err && err.code === "ENOENT") return "";
      throw err;
    }
  };
  const presetsCss = await readOptional("presets.css");
  const presetsJs = await readOptional("presets.js");

  const title = `${ir.meta?.name || ir.meta?.slug || "Skill"} · ${ir.presets?.tab_label || "模板图鉴"} · PaintSkills`;
  const homeLabelText = homeLabel || "← 返回首页";

  // Slim payload: only what the standalone page needs — no flow / catalog / other bulk.
  const payload = {
    ir: { meta: ir.meta, presets: ir.presets },
    theme,
    homeHref,
    homeLabel: homeLabel ?? null,
    pageHref,
  };

  const finalHtml = shellHtml
    .replace("{{THEME}}", () => escapeHtml(theme))
    .replace("{{HOME_HREF}}", () => escapeHtml(homeHref))
    .replace("{{TITLE}}", () => escapeHtml(title))
    .replace("{{HOME_LABEL}}", () => escapeHtml(homeLabelText))
    .replace("{{CSS}}", () => [themesCss, presetsCss].filter(Boolean).join("\n\n"))
    .replace("{{DATA_JSON}}", () => safeJsonForScript(payload))
    .replace("{{JS}}", () => presetsJs);

  await mkdir(outDir, { recursive: true });
  const outPath = resolve(outDir, "templates.html");
  await writeFile(outPath, finalHtml, "utf-8");
  return { outPath, bytes: Buffer.byteLength(finalHtml, "utf-8") };
}
