import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { computeLayout } from "./layout/index.mjs";
import { writeCardSvg } from "./card-svg.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RENDERER_DIR = resolve(__dirname, "../renderer");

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
}) {
  const ir = JSON.parse(await readFile(irPath, "utf-8"));
  const snippets = snippetsPath ? JSON.parse(await readFile(snippetsPath, "utf-8")) : {};
  const liveCase = casePath ? JSON.parse(await readFile(casePath, "utf-8")) : null;

  const layout = computeLayout(ir.flow);
  const theme = themeOverride || ir.theme_default || "paper";

  const [shellHtml, themesCss, sandboxJs, animatorJs, appJs, builtinGlossaryJson] = await Promise.all([
    readFile(resolve(RENDERER_DIR, "shell.html"), "utf-8"),
    readFile(resolve(RENDERER_DIR, "themes.css"), "utf-8"),
    readFile(resolve(RENDERER_DIR, "sandbox.js"), "utf-8"),
    readFile(resolve(RENDERER_DIR, "animator.js"), "utf-8"),
    readFile(resolve(RENDERER_DIR, "app.js"), "utf-8"),
    readFile(resolve(RENDERER_DIR, "builtin-glossary.json"), "utf-8"),
  ]);
  const builtinGlossary = JSON.parse(builtinGlossaryJson).terms;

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
    .replace("{{CSS}}", () => themesCss)
    .replace("{{DATA_JSON}}", () => safeJsonForScript(payload))
    .replace("{{JS}}", () => [sandboxJs, animatorJs, appJs].join("\n\n"));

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
