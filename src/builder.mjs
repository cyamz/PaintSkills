import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { computeLayout } from "./layout/index.mjs";
import { writeCardSvg } from "./card-svg.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RENDERER_DIR = resolve(__dirname, "../renderer");

// Optional W2 renderer modules. Scripts are injected before app.js (so window.PaintCaseStage /
// window.PaintPresets exist when the app runtime boots); missing files are skipped silently.
const MODULES = ["case-stage", "presets"];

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

export async function buildSkillHtml({
  irPath,
  snippetsPath = null,
  casePath = null,
  themeOverride = null,
  outPath = null,
  cardPath = null,
  homeHref = "../index.html",
  // Overridable so tests can stage probe modules in a temp dir instead of writing into the
  // repo's renderer/ (which from T2.2/T2.3 on holds real committed module files).
  rendererDir = RENDERER_DIR,
}) {
  const ir = JSON.parse(await readFile(irPath, "utf-8"));
  const snippets = snippetsPath ? JSON.parse(await readFile(snippetsPath, "utf-8")) : {};
  const liveCase = casePath ? JSON.parse(await readFile(casePath, "utf-8")) : null;

  const layout = computeLayout(ir.flow);
  const theme = themeOverride || ir.theme_default || "paper";

  const [shellHtml, themesCss, sandboxJs, animatorJs, appJs, builtinGlossaryJson] = await Promise.all([
    readFile(resolve(rendererDir, "shell.html"), "utf-8"),
    readFile(resolve(rendererDir, "themes.css"), "utf-8"),
    readFile(resolve(rendererDir, "sandbox.js"), "utf-8"),
    readFile(resolve(rendererDir, "animator.js"), "utf-8"),
    readFile(resolve(rendererDir, "app.js"), "utf-8"),
    readFile(resolve(rendererDir, "builtin-glossary.json"), "utf-8"),
  ]);
  const builtinGlossary = JSON.parse(builtinGlossaryJson).terms;

  // Module scripts (case-stage.js, presets.js, ...) that actually exist on disk, in MODULES order.
  const moduleScripts = [];
  for (const name of MODULES) {
    try {
      moduleScripts.push(await readFile(resolve(rendererDir, `${name}.js`), "utf-8"));
    } catch {
      // Not built yet (W2 tasks own those files) — skip, no placeholder.
    }
  }
  // Any extra stylesheet in renderer/ (e.g. module CSS) goes after themes.css, sorted by filename.
  const extraCssFiles = (await readdir(rendererDir)).filter((f) => f.endsWith(".css") && f !== "themes.css").sort();
  const extraCss = (
    await Promise.all(extraCssFiles.map((f) => readFile(resolve(rendererDir, f), "utf-8")))
  ).join("\n\n");

  const payload = {
    ir,
    layout,
    snippets,
    liveCase,
    builtinGlossary,
    buildMeta: {
      compiler: "PaintSkills v1.0.0",
      hasLiveCase: Boolean(liveCase),
      theme,
      homeHref,
    },
  };

  const displayName = ir.meta?.name || ir.meta?.slug || "Skill Guide";
  const title = `${displayName} · PaintSkills 交互式说明书`;
  const finalHtml = shellHtml
    .replace("{{THEME}}", escapeHtml(theme))
    .replace("{{HOME_HREF}}", escapeHtml(homeHref))
    .replace("{{TITLE}}", escapeHtml(title))
    .replace("{{CSS}}", () => [themesCss, extraCss].filter(Boolean).join("\n\n"))
    .replace("{{DATA_JSON}}", () => safeJsonForScript(payload))
    .replace("{{JS}}", () => [sandboxJs, animatorJs, ...moduleScripts, appJs].join("\n\n"));

  const resolvedOut = outPath || resolve(process.cwd(), "dist", `${ir.meta?.id || "skill"}.html`);
  await mkdir(dirname(resolvedOut), { recursive: true });
  await writeFile(resolvedOut, finalHtml, "utf-8");

  let cardResult = null;
  if (cardPath) {
    cardResult = await writeCardSvg(ir, resolve(cardPath), { theme });
  }

  return {
    outPath: resolvedOut,
    cardOutPath: cardResult ? cardResult.outPath : null,
    skillName: ir.meta?.slug || ir.meta?.name || "skill",
    topology: layout.topology,
    theme,
    hasLiveCase: Boolean(liveCase),
    bytes: Buffer.byteLength(finalHtml, "utf-8"),
  };
}
