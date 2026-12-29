import { readFile, writeFile, mkdir, readdir, copyFile } from "node:fs/promises";
import { dirname, resolve, join, basename, extname, relative } from "node:path";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { computeLayout } from "./layout/index.mjs";
import { writeCardSvg } from "./card-svg.mjs";
import { parseTraceToReplay } from "./trace-parser.mjs";

const VERSION = createRequire(import.meta.url)("../package.json").version;
const __dirname = dirname(fileURLToPath(import.meta.url));
const RENDERER_DIR = resolve(__dirname, "../renderer");

// Per-snippet character cap when bundling pre-scanned snippets.json into compiled HTML.
const SNIPPET_LINE_MAX = 280;
const SNIPPET_CODE_MAX = 8000;

function collectReferencedFiles(ir) {
  const refs = new Set(["SKILL.md"]);
  const add = (f) => {
    if (typeof f === "string" && f.trim()) refs.add(f.trim());
  };
  add(ir?.meta?.skill_file);
  for (const n of Array.isArray(ir?.flow?.nodes) ? ir.flow.nodes : []) {
    add(n?.source_ref?.file);
    for (const a of Array.isArray(n?.assets) ? n.assets : []) add(a);
  }
  for (const sc of Array.isArray(ir?.flow?.scenarios) ? ir.flow.scenarios : []) {
    for (const cf of Array.isArray(sc?.context_files) ? sc.context_files : []) add(cf);
  }
  for (const g of Array.isArray(ir?.catalog) ? ir.catalog : []) {
    for (const it of Array.isArray(g?.items) ? g.items : []) add(it?.source_ref?.file);
  }
  for (const p of Array.isArray(ir?.presets?.items) ? ir.presets.items : []) {
    add(p?.source_ref?.file);
  }
  return refs;
}

function capSnippetEntry(entry) {
  if (!entry || typeof entry !== "object" || typeof entry.code !== "string") return entry;
  const lines = entry.code.split(/\r?\n/);
  const out = [];
  let total = 0;
  let truncated = false;
  for (const raw of lines) {
    const ln = raw.length > SNIPPET_LINE_MAX ? `${raw.slice(0, SNIPPET_LINE_MAX)}… (+${raw.length - SNIPPET_LINE_MAX} chars)` : raw;
    if (ln !== raw) truncated = true;
    if (total + ln.length > SNIPPET_CODE_MAX && out.length > 0) {
      truncated = true;
      break;
    }
    out.push(ln);
    total += ln.length + 1;
  }
  if (!truncated) return entry;
  const omitted = lines.length - out.length;
  const code = omitted > 0 ? `${out.join("\n")}\n... (${omitted} more lines omitted)` : out.join("\n");
  return { ...entry, code };
}

function pruneSnippets(snippets, ir) {
  if (!snippets || typeof snippets !== "object") return {};
  const keys = Object.keys(snippets);
  if (!keys.length) return {};
  const referenced = collectReferencedFiles(ir);
  const kept = {};
  for (const k of keys) {
    if (referenced.has(k)) kept[k] = capSnippetEntry(snippets[k]);
  }
  // If none of the IR's references matched any snippet key (e.g. minimal test fixture),
  // keep all entries capped so nothing disappears unexpectedly.
  if (!Object.keys(kept).length) {
    for (const k of keys) kept[k] = capSnippetEntry(snippets[k]);
  }
  return kept;
}

// Optional W2 renderer modules. Scripts are injected before app.js (so window.PaintCaseStage /
// window.PaintPresets exist when the app runtime boots); missing files are skipped silently.
const MODULES = ["case-stage", "presets", "live-case-status"];

// The standalone templates page (T2.3) is compiled when presets exceed the threshold. Its module
// may not exist yet (owned by T2.3) — in that case the hook is skipped silently.
const TEMPLATES_MODULE = resolve(__dirname, "templates-page.mjs");
const TEMPLATES_DEFAULT_THRESHOLD = 12;

// Byte size above which an inline artifact/process HTML is extracted into assets/ (external mode).
const EXTRACT_THRESHOLD = 20 * 1024;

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

function isDataUri(s) {
  return /^data:/i.test(String(s || "").trim());
}

// Any other URI scheme (https://, http://, ftp://, protocol-relative "//…") cannot be carried
// by the offline external-assets pipeline: report it as unsupported instead of treating it as
// a (bogus-looking) missing local file.
function isRemoteRef(s) {
  const raw = String(s || "").trim();
  return !isDataUri(raw) && (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("//"));
}

// Reserve a unique assets/ filename (shared table with copied media), e.g. two case ids that
// sanitise to the same string must not make their extracted files overwrite each other.
function uniqueHtmlName(plan, base) {
  let name = base;
  if (plan.usedNames.has(name.toLowerCase())) {
    const ext = extname(name);
    const stem = name.slice(0, name.length - ext.length);
    let i = 2;
    while (plan.usedNames.has(`${stem}-${i}${ext}`.toLowerCase())) i++;
    name = `${stem}-${i}${ext}`;
  }
  plan.usedNames.add(name.toLowerCase());
  return name;
}

// ---------------------------------------------------------------------------
// External assets mode (T2.4b): extract oversized inline HTML, copy referenced
// local media into <outDir>/assets/ and rewrite payload paths to ./assets/<file>.
// ---------------------------------------------------------------------------

/**
 * Rewrites one referenced local file into the assets plan. Returns the new
 * payload value ("./assets/<name>", or the original string for data: URIs),
 * or null when the source file is missing.
 */
function planAsset(plan, refValue, { baseDir, required, warningHint, warnings }) {
  const raw = String(refValue ?? "").trim();
  if (!raw || isDataUri(raw)) return refValue; // data: URIs stay verbatim — not files.
  if (isRemoteRef(raw)) {
    const msg = `does not support remote asset references in external mode: "${raw}" (offline pages must carry their assets locally)`;
    if (required) throw new Error(`[builder] ${warningHint || "payload"} ${msg}`);
    warnings.push(`${warningHint}: ${msg}; left as-is`);
    return refValue;
  }
  const absSrc = resolve(baseDir, raw);
  if (!existsSync(absSrc)) {
    if (required) throw new Error(`[builder] Missing required asset file "${raw}" (resolved: ${absSrc})`);
    warnings.push(`${warningHint}: referenced file "${raw}" was not found (resolved: ${absSrc}); left as-is`);
    return refValue;
  }
  const existing = plan.bySrc.get(absSrc);
  if (existing) return `./assets/${existing.name}`;
  let name = basename(absSrc);
  // Disambiguate same-named files from different source directories so copies never overwrite
  // each other (e.g. two cases both referencing assets/thumb.png from different folders).
  if (plan.usedNames.has(name.toLowerCase())) {
    const ext = extname(name);
    const stem = name.slice(0, name.length - ext.length);
    let i = 2;
    while (plan.usedNames.has(`${stem}-${i}${ext}`.toLowerCase())) i++;
    name = `${stem}-${i}${ext}`;
  }
  plan.usedNames.add(name.toLowerCase());
  plan.bySrc.set(absSrc, { name });
  return `./assets/${name}`;
}

function planFileRef(plan, fileRef, opts) {
  if (typeof fileRef === "string") return planAsset(plan, fileRef, opts);
  if (fileRef && typeof fileRef === "object" && typeof fileRef.href === "string") {
    const href = planAsset(plan, fileRef.href, opts);
    if (href === fileRef.href) return fileRef;
    return { ...fileRef, href };
  }
  return fileRef;
}

async function applyExternalAssets({ liveCase, ir, baseDir, outDir }) {
  const warnings = [];
  const plan = { bySrc: new Map(), usedNames: new Set() };
  const extractedHtml = []; // { relName, content }
  const externalCase = liveCase ? structuredClone(liveCase) : null;

  // 1. Extract oversized inline HTML (artifact / process_parts) of v1.1 cases[] into files.
  const cases = Array.isArray(externalCase?.cases) ? externalCase.cases : [];
  for (const c of cases) {
    if (!c || typeof c !== "object" || !c.kind) continue; // v1.0 realCase entries stay untouched.
    const caseId = String(c.id || "case").replace(/[\\/:*?"<>|\s]+/g, "-");
    const art = c.artifact;
    let artifactExtracted = false;
    if (art && art.medium === "html" && typeof art.html === "string" && Buffer.byteLength(art.html, "utf-8") > EXTRACT_THRESHOLD) {
      // Extracted filenames go through the same disambiguation table as copied media, so two
      // case ids that sanitise to the same string cannot overwrite each other's files.
      const relName = uniqueHtmlName(plan, `${caseId}-artifact.html`);
      extractedHtml.push({ relName, content: art.html });
      art.html_src = `./assets/${relName}`;
      delete art.html;
      artifactExtracted = true;
    }
    if (Array.isArray(c.process_parts)) {
      for (const part of c.process_parts) {
        if (!part || typeof part !== "object") continue;
        const partId = String(part.id || "part").replace(/[\\/:*?"<>|\s]+/g, "-");
        let partExtracted = false;
        if (typeof part.html === "string" && Buffer.byteLength(part.html, "utf-8") > EXTRACT_THRESHOLD) {
          const relName = uniqueHtmlName(plan, `${caseId}-part-${partId}.html`);
          extractedHtml.push({ relName, content: part.html });
          part.html_src = `./assets/${relName}`;
          delete part.html;
          partExtracted = true;
        }
        // Already-external process pages (html_src pointing at a source-side file) are copied
        // like any other referenced file. Skip parts this pass just extracted.
        if (!partExtracted && typeof part.html_src === "string" && part.html_src.trim() && !isDataUri(part.html_src)) {
          part.html_src = planAsset(plan, part.html_src, {
            baseDir, required: true, warningHint: `case "${caseId}" process part "${partId}"`, warnings,
          });
        }
      }
    }
    // The A/B curtain's baseline page & image: extract oversized inline HTML, copy referenced files.
    if (c.baseline && typeof c.baseline === "object") {
      let baselineExtracted = false;
      if (typeof c.baseline.html === "string" && Buffer.byteLength(c.baseline.html, "utf-8") > EXTRACT_THRESHOLD) {
        const relName = uniqueHtmlName(plan, `${caseId}-baseline.html`);
        extractedHtml.push({ relName, content: c.baseline.html });
        c.baseline.html_src = `./assets/${relName}`;
        delete c.baseline.html;
        baselineExtracted = true;
      }
      if (!baselineExtracted && typeof c.baseline.html_src === "string" && c.baseline.html_src.trim() && !isDataUri(c.baseline.html_src)) {
        c.baseline.html_src = planAsset(plan, c.baseline.html_src, {
          baseDir, required: true, warningHint: `case "${caseId}" baseline`, warnings,
        });
      }
      if (typeof c.baseline.image === "string" && c.baseline.image.trim() && !isDataUri(c.baseline.image)) {
        c.baseline.image = planAsset(plan, c.baseline.image, {
          baseDir, required: true, warningHint: `case "${caseId}" baseline.image`, warnings,
        });
      }
    }
    // Already-external deliverables are copied like any other referenced file. Skip the artifact
    // this pass just extracted (its html_src already points at the output assets/).
    if (art && !artifactExtracted && typeof art.html_src === "string" && art.html_src.trim() && !isDataUri(art.html_src)) {
      art.html_src = planAsset(plan, art.html_src, {
        baseDir, required: true, warningHint: `case "${caseId}" artifact`, warnings,
      });
    }

    if (art) {
      if (Array.isArray(art.images)) {
        art.images = art.images.map((img, i) =>
          planAsset(plan, img, { baseDir, required: true, warningHint: `case "${caseId}" artifact.images[${i}]`, warnings }));
      }
      if (typeof art.video === "string" && art.video.trim()) {
        art.video = planAsset(plan, art.video, { baseDir, required: true, warningHint: `case "${caseId}" artifact.video`, warnings });
      }
      if (typeof art.poster === "string" && art.poster.trim()) {
        art.poster = planAsset(plan, art.poster, { baseDir, required: false, warningHint: `case "${caseId}" artifact.poster`, warnings });
      }
      if (Array.isArray(art.slides)) {
        art.slides = art.slides.map((s, i) =>
          planAsset(plan, s, { baseDir, required: true, warningHint: `case "${caseId}" artifact.slides[${i}]`, warnings }));
      }
      if (Array.isArray(art.files)) {
        art.files = art.files.map((f, i) =>
          planFileRef(plan, f, { baseDir, required: true, warningHint: `case "${caseId}" artifact.files[${i}]`, warnings }));
      }
    }
  }

  // 2. hero_preview.thumb is decorative: a missing file warns instead of failing the build.
  if (externalCase?.hero_preview && typeof externalCase.hero_preview.thumb === "string") {
    externalCase.hero_preview.thumb = planAsset(plan, externalCase.hero_preview.thumb, {
      baseDir, required: false, warningHint: "hero_preview.thumb", warnings,
    });
  }

  // 3. presets.items[].thumb — same decorative treatment. Note: presets belong to the IR, not to
  //    the live-case, but path resolution deliberately uses the SAME baseDir as every other
  //    reference (the live-case.json directory). IR and live-case normally sit in the same sample
  //    folder; if they ever live apart, the case side wins so all payload paths stay consistent.
  const presetItems = Array.isArray(ir?.presets?.items) ? ir.presets.items : [];
  for (const [i, item] of presetItems.entries()) {
    if (item && typeof item.thumb === "string" && item.thumb.trim()) {
      const next = planAsset(plan, item.thumb, {
        baseDir: baseDir, required: false, warningHint: `presets.items[${i}].thumb`, warnings,
      });
      if (next !== item.thumb) item.thumb = next;
    }
  }

  // 4. Also carry over the rest of the source assets/ directory recursively (e.g. fonts or nested
  //    subfolders referenced from inside extracted HTML files). Top-level files disambiguate names
  //    against planned copies; nested files preserve their relative path under assets/.
  const sourceAssetsDir = join(baseDir, "assets");
  const nestedCopies = []; // { absSrc, relPath }
  if (existsSync(sourceAssetsDir)) {
    const walkAssets = async (dir) => {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const ent of entries) {
        const absSrc = join(dir, ent.name);
        if (ent.isDirectory()) {
          await walkAssets(absSrc);
          continue;
        }
        if (!ent.isFile() || plan.bySrc.has(absSrc)) continue;
        const rel = relative(sourceAssetsDir, absSrc).replace(/\\/g, "/");
        if (rel.includes("/")) {
          nestedCopies.push({ absSrc, relPath: rel });
          continue;
        }
        let name = ent.name;
        if (plan.usedNames.has(name.toLowerCase())) {
          const ext = extname(name);
          const stem = name.slice(0, name.length - ext.length);
          let i = 2;
          while (plan.usedNames.has(`${stem}-${i}${ext}`.toLowerCase())) i++;
          name = `${stem}-${i}${ext}`;
        }
        plan.usedNames.add(name.toLowerCase());
        plan.bySrc.set(absSrc, { name });
      }
    };
    await walkAssets(sourceAssetsDir);
  }

  // 5. Materialise everything under <outDir>/assets/ (skip creating an empty assets/ dir).
  const written = [];
  if (extractedHtml.length || plan.bySrc.size || nestedCopies.length) {
    const assetsDir = join(outDir, "assets");
    await mkdir(assetsDir, { recursive: true });
    for (const file of extractedHtml) {
      await writeFile(join(assetsDir, file.relName), file.content, "utf-8");
      written.push(`assets/${file.relName}`);
    }
    for (const [absSrc, { name }] of plan.bySrc) {
      await copyFile(absSrc, join(assetsDir, name));
      written.push(`assets/${name}`);
    }
    for (const { absSrc, relPath } of nestedCopies) {
      const dest = join(assetsDir, relPath);
      await mkdir(dirname(dest), { recursive: true });
      await copyFile(absSrc, dest);
      written.push(`assets/${relPath}`);
    }
    written.sort();
  }

  return { payloadLiveCase: externalCase, assets: written, warnings };
}

const compactBundle = (s) => s.replace(/^[ \t]+/gm, "").replace(/\n{2,}/g, "\n");
const compactCss = (s) => compactBundle(s.replace(/\/\*[\s\S]*?\*\//g, ""));
const compactJs = (s) => compactBundle(s).replace(/^\/\/[^\n]*$/gm, "").replace(/\n{2,}/g, "\n");

async function loadRendererBundle(rendererDir) {
  const [themesCss, sandboxJs, animatorJs, appJs, builtinGlossaryJson] = await Promise.all([
    readFile(resolve(rendererDir, "themes.css"), "utf-8"),
    readFile(resolve(rendererDir, "sandbox.js"), "utf-8"),
    readFile(resolve(rendererDir, "animator.js"), "utf-8"),
    readFile(resolve(rendererDir, "app.js"), "utf-8"),
    readFile(resolve(rendererDir, "builtin-glossary.json"), "utf-8"),
  ]);
  const builtinGlossary = JSON.parse(builtinGlossaryJson).terms;
  const moduleScripts = [];
  for (const name of MODULES) {
    try {
      moduleScripts.push(await readFile(resolve(rendererDir, `${name}.js`), "utf-8"));
    } catch {
      // Optional renderer module absent — skip.
    }
  }
  const extraCssFiles = (await readdir(rendererDir)).filter((f) => f.endsWith(".css") && f !== "themes.css").sort();
  const extraCss = (
    await Promise.all(extraCssFiles.map((f) => readFile(resolve(rendererDir, f), "utf-8")))
  ).join("\n\n");
  return {
    css: compactCss([themesCss, extraCss].filter(Boolean).join("\n\n")),
    js: compactJs([sandboxJs, animatorJs, ...moduleScripts, appJs].join("\n\n")),
    builtinGlossary,
  };
}

export async function writeSharedRuntime(outDir, { rendererDir = RENDERER_DIR } = {}) {
  const bundle = await loadRendererBundle(rendererDir);
  const runtimeDir = resolve(outDir, "_runtime");
  await mkdir(runtimeDir, { recursive: true });
  const cssFile = join(runtimeDir, "paintskills.css");
  const jsFile = join(runtimeDir, "paintskills.js");
  const jsWithGlossary = `window.__PAINTSKILLS_GLOSSARY__=${safeJsonForScript(bundle.builtinGlossary)};\n${bundle.js}`;
  await Promise.all([
    writeFile(cssFile, bundle.css, "utf-8"),
    writeFile(jsFile, jsWithGlossary, "utf-8"),
  ]);
  return {
    dir: runtimeDir,
    cssFile,
    jsFile,
    cssBytes: Buffer.byteLength(bundle.css, "utf-8"),
    jsBytes: Buffer.byteLength(jsWithGlossary, "utf-8"),
  };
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
  // T2.4b: "inline" | "external" (extract oversized HTML + copy referenced media into
  // <outDir>/assets/). T2.4c: the default null means "auto" — a live-case that declares
  // `assets_mode` "inline"/"external" gets exactly what it declares, anything else stays
  // "inline" (byte-for-byte identical to the pre-T2.4b behaviour). An explicit argument
  // always wins over the declaration.
  assetsMode = null,
  // T2.4b: custom back-link label (e.g. ← 返回「品味与原则」). Written into buildMeta only when
  // set, so the default payload stays byte-for-byte identical.
  homeLabel = null,
  // T2.4b: pre-parsed / pre-processed IR object (e.g. build-batch's copy with related[].href
  // backfilled). When given it replaces the file contents; irPath still anchors relative paths.
  irObject = null,
  // T2.4b: overridable path of the T2.3 templates-page module, so tests can stage a probe stub
  // in a temp dir instead of planting files into the repo's src/ (same idea as rendererDir).
  templatesModulePath = TEMPLATES_MODULE,
  // v1.2 (M6): optional Agent execution trace JSONL path for Tab 2 real-run replay.
  tracePath = null,
  // Optional shared gallery runtime: { cssHref, jsHref }. When null (default), CSS/JS stay
  // 100% inline for standalone offline single-file HTML.
  sharedRuntime = null,
  skillUpdatedAt = null,
  galleryUpdatedAt = null,
}) {
  const ir = irObject ? structuredClone(irObject) : JSON.parse(await readFile(irPath, "utf-8"));
  const rawSnippets = snippetsPath ? JSON.parse(await readFile(snippetsPath, "utf-8")) : {};
  const snippets = pruneSnippets(rawSnippets, ir);
  const liveCase = casePath ? JSON.parse(await readFile(casePath, "utf-8")) : null;
  const traceReplay = tracePath ? parseTraceToReplay(await readFile(resolve(tracePath), "utf-8"), ir) : null;

  const layout = computeLayout(ir.flow);
  const theme = themeOverride || ir.theme_default || "paper";

  const shellHtml = await readFile(resolve(rendererDir, "shell.html"), "utf-8");
  const bundle = sharedRuntime ? null : await loadRendererBundle(rendererDir);

  const resolvedOut = outPath || resolve(process.cwd(), "dist", `${ir.meta?.id || "skill"}.html`);
  const outDir = dirname(resolvedOut);

  // (T2.4c a) Resolve the effective assets mode: explicit argument wins; otherwise follow
  // the live-case's own `assets_mode` declaration; otherwise inline.
  const effectiveAssetsMode =
    assetsMode === "inline" || assetsMode === "external"
      ? assetsMode
      : liveCase?.assets_mode === "inline" || liveCase?.assets_mode === "external"
        ? liveCase.assets_mode
        : "inline";

  // External assets mode: rewrite the live-case payload and materialise assets/ before the
  // payload is serialised. Inline (default) keeps the exact same objects as before.
  let payloadLiveCase = liveCase;
  let assets = [];
  let assetWarnings = [];
  if (effectiveAssetsMode === "external") {
    const baseDir = dirname(resolve(casePath || irPath)); // paths resolve relative to the JSON sidecar
    const ext = await applyExternalAssets({ liveCase, ir, baseDir, outDir });
    payloadLiveCase = ext.payloadLiveCase;
    assets = ext.assets;
    assetWarnings = ext.warnings;
    for (const w of assetWarnings) console.warn(`  [WARN builder] ${w}`);
  }

  const explicitEvidenceTier = ir.disclosure?.evidence_tier || null;
  const explicitProfile = ir.meta?.profile || null;

  const payload = {
    ir,
    layout,
    snippets,
    liveCase: payloadLiveCase,
    ...(bundle ? { builtinGlossary: bundle.builtinGlossary } : {}),
    ...(traceReplay ? { trace: traceReplay } : {}),
    buildMeta: {
      compiler: `PaintSkills v${VERSION}`,
      hasLiveCase: Boolean(liveCase),
      theme,
      homeHref,
      ...(explicitEvidenceTier ? { evidenceTier: explicitEvidenceTier } : {}),
      ...(explicitProfile ? { profile: explicitProfile } : {}),
      ...(homeLabel ? { homeLabel } : {}),
      ...(skillUpdatedAt ? { skillUpdatedAt } : {}),
      ...(galleryUpdatedAt ? { galleryUpdatedAt } : {}),
    },
  };

  const displayName = ir.meta?.name || ir.meta?.slug || "Skill Guide";
  const title = `${displayName} · PaintSkills 交互式说明书`;
  let finalHtml = shellHtml
    .replace("{{THEME}}", escapeHtml(theme))
    .replace("{{HOME_HREF}}", escapeHtml(homeHref))
    .replace("{{TITLE}}", escapeHtml(title));
  if (sharedRuntime) {
    finalHtml = finalHtml
      .replace("<style>{{CSS}}</style>", () => `<link rel="stylesheet" href="${escapeHtml(sharedRuntime.cssHref)}" />`)
      .replace("<script>{{JS}}</script>", () => `<script src="${escapeHtml(sharedRuntime.jsHref)}"></script>`);
  } else {
    finalHtml = finalHtml
      .replace("{{CSS}}", () => bundle.css)
      .replace("{{JS}}", () => bundle.js);
  }
  finalHtml = finalHtml.replace("{{DATA_JSON}}", () => safeJsonForScript(payload));

  await mkdir(outDir, { recursive: true });

  // Standalone templates page (T2.3 owns the module): compiled only when presets exceed the
  // standalone threshold. Missing module -> skipped silently; a broken module fails loudly.
  // Runs AFTER mkdir(outDir): the module may write its file (and siblings) into outDir itself.
  let templatesOutPath = null;
  const presetCount = Array.isArray(ir.presets?.items) ? ir.presets.items.length : 0;
  const threshold = typeof ir.presets?.standalone_threshold === "number" ? ir.presets.standalone_threshold : TEMPLATES_DEFAULT_THRESHOLD;
  if (presetCount > threshold && existsSync(templatesModulePath)) {
    const mod = await import(pathToFileURL(templatesModulePath).href);
    // (T2.4c b) pageHref: filename of the main page, so the standalone page can link back to
    // it (batch builds name it index.html, single builds may name it anything).
    const res = await mod.buildTemplatesPage({ ir, theme, outDir, homeHref, homeLabel, rendererDir, pageHref: basename(resolvedOut) });
    templatesOutPath = res.outPath;
  }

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
    assetsMode: effectiveAssetsMode, // the mode that actually took effect (T2.4c a)
    assets,
    templatesOutPath,
    warnings: assetWarnings,
    // (T2.4c c) The live-case payload that actually went into the page: in external mode the
    // path-rewritten copy, in inline mode the original parsed object.
    payloadLiveCase,
  };
}
