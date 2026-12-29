import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { dirname, join, resolve, basename, extname } from "node:path";
import { existsSync, readFileSync, statSync } from "node:fs";
import { renderMarkdown, extractFrontMatter } from "./markdown.mjs";
export async function loadDesignData(designRoot) {
const file = resolve(designRoot, "data", "skills.js");
const code = await readFile(file, "utf-8");
const win = {};
new Function("window", code)(win);
if (!win.ATLAS_DATA) throw new Error(`No ATLAS_DATA found in ${file}`);
return win.ATLAS_DATA;
}
export function flattenSkills(data) {
return (data.groups || []).flatMap((g) => (g.skills || []).map((s) => ({ ...s, groupTitle: g.title })));
}
export function findDesignSkill(data, key) {
return flattenSkills(data).find((s) => s.id === key || s.slug === key) || null;
}
const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export function decodeHtmlEntities(s) {
return String(s ?? "").replace(/&#x([0-9a-fA-F]+);|&#([0-9]+);|&(amp|lt|gt|quot|apos);/g, (m, hex, dec, name) => {
if (name !== undefined) return NAMED_ENTITIES[name];
const code = hex !== undefined ? parseInt(hex, 16) : parseInt(dec, 10);
if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return m;
return String.fromCodePoint(code);
});
}
export function loadSourceDoc(sourceDir, fallbackTitle = "") {
const file = resolve(sourceDir, "SKILL.md");
let stat = null;
try {
stat = statSync(file);
} catch {
stat = null;
}
if (!stat || !stat.isFile()) {
throw new Error(`--source: no SKILL.md under ${sourceDir}`);
}
let text = readFileSync(file, "utf-8");
if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
text = text.replace(/\r\n?/g, "\n");
const { frontMatter, body } = extractFrontMatter(text);
return {
title: String(frontMatter.name ?? "").trim() || fallbackTitle,
description: String(frontMatter.description ?? "").trim(),
fetched_at: "",
html: renderMarkdown(body),
};
}
export function enrichIr(ir, skill, data, sourceDoc = null) {
const out = structuredClone(ir);
const guide = skill.guide || {};
out.meta = out.meta || {};
Object.assign(out.meta, {
summary: skill.summary || out.meta.summary || "",
install: skill.install || "",
url: skill.url || "",
gh: skill.gh || "",
owner: skill.owner || "",
group: skill.group || "",
tier: skill.tier || "",
installs: skill.installs || 0,
installs_text: skill.installsText || "",
tags: skill.tags || [],
labels: skill.labels || [],
source: skill.source || "",
snapshot_date: data.meta?.snapshotDate || "",
});
if (!out.meta.repo_url && skill.gh) out.meta.repo_url = skill.gh;
out.meta.design_id = skill.id;
out.meta.category = skill.group || out.meta.category || "";
out.overview = out.overview || {};
const fillIfEmpty = (key, value) => {
const current = out.overview[key];
const isEmpty = current === undefined || current === null || current === "" || (Array.isArray(current) && !current.length);
if (isEmpty && value) out.overview[key] = value;
};
fillIfEmpty("lead", guide.lead);
fillIfEmpty("how_it_works", Array.isArray(guide.howItWorks) && guide.howItWorks.length ? guide.howItWorks : null);
fillIfEmpty("deps", guide.deps);
fillIfEmpty("when_to_use", Array.isArray(skill.whenToUse) && skill.whenToUse.length ? skill.whenToUse : null);
fillIfEmpty("not_for", Array.isArray(guide.notFor) && guide.notFor.length ? guide.notFor : null);
fillIfEmpty("quotes", Array.isArray(guide.quotes) && guide.quotes.length ? guide.quotes : null);
out.design_guide = {
lead: guide.lead || "",
how_it_works: guide.howItWorks || [],
deps: guide.deps || "",
when_to_use: skill.whenToUse || [],
not_for: guide.notFor || [],
quotes: guide.quotes || [],
};
if (sourceDoc) {
out.doc = {
title: sourceDoc.title,
description: sourceDoc.description,
fetched_at: "",
html: sourceDoc.html,
};
} else if (skill.doc && skill.doc.html) {
out.doc = {
title: decodeHtmlEntities(skill.doc.title || ""),
description: decodeHtmlEntities(skill.doc.description || ""),
fetched_at: skill.doc.fetchedAt || "",
html: skill.doc.html,
};
}
const keepOwnList = (own, incoming) => (Array.isArray(own) && own.length ? own : Array.isArray(incoming) && incoming.length ? incoming : []);
out.related = keepOwnList(out.related, skill.related);
out.forks = keepOwnList(out.forks, skill.forks);
out.disclosure = out.disclosure || {};
let note;
if (sourceDoc) {
const fetchedDate = skill?.doc?.fetchedAt ? String(skill.doc.fetchedAt).slice(0, 10) : "";
const cacheClause = fetchedDate
? `design 的 skills.sh 缓存（抓取于 ${fetchedDate}）未用于原文条`
: "design 的 skills.sh 缓存未用于原文条";
note = `本页原文条由目标技能目录的 SKILL.md 渲染而来（用于展示而非行级溯源）；${cacheClause}。flow/catalog 依据目标目录的文件整理。`;
} else {
note = out.doc
? "本页原文来自 design 的 skills.sh 缓存（HTML），用于展示而非行级溯源；flow/catalog 由人工或 AI 依据原文整理。"
: "未导入 SKILL.md 原文，仅使用 design 的结构化摘要。";
}
out.disclosure.imported_from = {
source: "design",
skill_id: skill.id,
group: skill.group,
note,
};
return out;
}
export function buildRealCase(skill, snapshotDate = "") {
const ex = skill.example;
if (!ex) return null;
return {
title: `${skill.name} · 真实案例`,
brief: ex.brief || "",
basis: ex.basis || [],
notes: ex.notes || "",
limits: ex.limits || "",
prompts: ex.prompts || (ex.prompt ? [ex.prompt] : []),
medium: ex.medium || (ex.html ? "html" : "image"),
html: ex.html || "",
images: ex.images || [],
files: ex.files || [],
source: {
label: `design/${skill.source || ""}`,
snapshot_date: snapshotDate,
},
};
}
const PROCESS_MARKERS = [
{ re: /class="basis-bar"/, label: 'class="basis-bar"' },
{ re: /CASE ·/, label: "CASE ·" },
{ re: /01 Setup/, label: "01 Setup" },
];
const CONTAINER_MARKERS = [
{ re: /id="demo"/, label: 'id="demo"' },
{ re: /<div[^>]*class="[^"]*\bstage\b[^"]*"/, label: '.stage' },
{ re: /snd-scope/, label: ".snd-scope" },
{ re: /<iframe\b/, label: "<iframe" },
{ re: /<!--\s*====\s*内嵌交付物/, label: "<!-- ==== 内嵌交付物" },
];
const FONT_FACE_RE = /@font-face\s*\{[^}]*\}/g;
const FONT_DATA_URL_RE = /url\(\s*["']?data:font\/([a-z0-9.+-]+);base64,([^)"']*)["']?\s*\)/g;
export const EXTERNAL_FONT_THRESHOLD = 100 * 1024; // 超过 100 KB 的 base64 字体才剥离
function slugifyName(s) {
return String(s || "font")
.toLowerCase()
.replace(/[^a-z0-9]+/g, "-")
.replace(/^-+|-+$/g, "") || "font";
}
function extForFontFormat(fmt) {
const map = { woff2: ".woff2", woff: ".woff", ttf: ".ttf", truetype: ".ttf", otf: ".otf", opentype: ".otf" };
return map[String(fmt || "").toLowerCase()] || ".woff2";
}
export function stripOversizedFonts(html, { thresholdBytes = EXTERNAL_FONT_THRESHOLD } = {}) {
const fonts = [];
const downgraded = [];
const usedNames = new Set();
const out = String(html || "").replace(FONT_FACE_RE, (face) => {
let failed = false;
const replaced = face.replace(FONT_DATA_URL_RE, (match, fmt, b64) => {
let buffer = null;
try {
if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) throw new Error("corrupt base64 payload");
buffer = Buffer.from(b64, "base64");
if (!buffer.length) throw new Error("empty payload");
} catch {
failed = true;
return match;
}
if (buffer.length <= thresholdBytes) return match; // 小字体保留内嵌
const family = (face.match(/font-family\s*:\s*["']?([^"';]+)["']?/) || [])[1] || "font";
const weight = (face.match(/font-weight\s*:\s*(\d+)/) || [])[1] || "400";
let filename = `${slugifyName(family)}-${weight}${extForFontFormat(fmt)}`;
let i = 2;
while (usedNames.has(filename.toLowerCase())) {
filename = `${slugifyName(family)}-${weight}-${i++}${extForFontFormat(fmt)}`;
}
usedNames.add(filename.toLowerCase());
fonts.push({ filename, buffer, family: family.trim(), weight });
return `url("${filename}")`;
});
if (failed) {
const family = (face.match(/font-family\s*:\s*["']?([^"';]+)["']?/) || [])[1] || "未知字体";
downgraded.push(String(family).trim());
return ""; // 无法转存 → 降级为系统字体
}
return replaced;
});
return { html: out, fonts, downgraded };
}
export function hasProcessMarkers(html) {
return PROCESS_MARKERS.some((m) => m.re.test(String(html || "")));
}
export function hasDeliverableContainer(html) {
return CONTAINER_MARKERS.some((m) => m.re.test(String(html || "")));
}
export function hasBeforeAfterStructure(html) {
const s = String(html || "");
const before = /(样稿|未启用|启用前|对照版|before)/i.test(s);
const after = /(修改后|启用后|优化后|polish|after)/i.test(s);
return before && after;
}
function extractBalancedTag(html, startIdx, tag) {
const innerStart = html.indexOf(">", startIdx);
if (innerStart === -1) return null;
const tagRe = new RegExp(`</?${tag}\\b[^>]*>`, "gi");
tagRe.lastIndex = innerStart;
let depth = 1;
let m;
while ((m = tagRe.exec(html))) {
depth += m[0][1] === "/" ? -1 : 1;
if (depth === 0) {
return { inner: html.slice(innerStart + 1, m.index), end: m.index + m[0].length };
}
}
return null;
}
function extractBalancedDiv(html, startIdx) {
return extractBalancedTag(html, startIdx, "div");
}
export function extractStageInner(html) {
const s = String(html || "");
const m = s.match(/<div[^>]*class="[^"]*\bstage\b[^"]*"/);
if (!m) return null;
const found = extractBalancedDiv(s, m.index);
return found ? found.inner : null;
}
export function hasSampleFixedContainers(html) {
const s = String(html || "");
return /\bid="sample"/.test(s) && /\bid="fixed"/.test(s);
}
export function extractHeadStyles(html) {
const s = String(html || "");
const head = s.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
const scope = head ? head[1] : "";
return (scope.match(/<style\b[^>]*>([\s\S]*?)<\/style>/gi) || [])
.map((block) => block.replace(/^<style\b[^>]*>/i, "").replace(/<\/style>$/i, ""))
.join("\n\n");
}
export function extractIdContainerInner(html, id) {
const s = String(html || "");
const m = s.match(new RegExp(`<(\\w+)[^>]*\\bid="${id}"[^>]*>`, "i"));
if (!m) return null;
const found = extractBalancedTag(s, m.index, m[1]);
return found ? found.inner : null;
}
export function wrapStandaloneHtml(inner, title) {
const s = String(inner || "");
if (/^\s*(?:<!doctype\s+html\b|<html\b)/i.test(s)) return s;
const safeTitle = String(title || "成品")
.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
return `<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${safeTitle}</title>\n</head>\n<body>\n${s}\n</body>\n</html>\n`;
}
export function stripDesignShell(html) {
let clean = String(html || "");
let recordHtml = "";
const noteMatch = clean.match(/<div\b[^>]*class="[^"]*\batlas-note\b[^"]*"[^>]*>/i);
if (noteMatch) {
const found = extractBalancedTag(clean, noteMatch.index, "div");
if (found) clean = clean.slice(0, noteMatch.index) + clean.slice(found.end);
}
const recMatch = clean.match(/<section\b[^>]*class="[^"]*\brecord\b[^"]*"[^>]*>/i);
if (recMatch) {
const found = extractBalancedTag(clean, recMatch.index, "section");
if (found) {
recordHtml = clean.slice(recMatch.index, found.end);
clean = clean.slice(0, recMatch.index) + clean.slice(found.end);
}
}
return { html: clean, recordHtml };
}
export async function copyExampleMedia(skill, designRoot, assetsDir) {
const ex = skill.example || {};
const usedNames = new Set();
const copied = new Map(); // 源绝对路径 -> 目标文件名
const targetNameFor = (absSrc) => {
if (copied.has(absSrc)) return copied.get(absSrc);
let name = basename(absSrc);
if (usedNames.has(name.toLowerCase())) {
const ext = extname(name);
const stem = name.slice(0, name.length - ext.length);
let i = 2;
while (usedNames.has(`${stem}-${i}${ext}`.toLowerCase())) i++;
name = `${stem}-${i}${ext}`;
}
usedNames.add(name.toLowerCase());
copied.set(absSrc, name);
return name;
};
const rewrite = (ref, kind) => {
const raw = typeof ref === "string" ? ref : ref?.href;
if (!raw || /^data:/i.test(raw)) return { value: ref, name: null };
const absSrc = resolve(designRoot, raw);
if (!existsSync(absSrc)) {
throw new Error(`[design-import] Missing ${kind} file "${raw}" for skill "${skill.id}" (resolved: ${absSrc})`);
}
const name = targetNameFor(absSrc);
const value = typeof ref === "string" ? `assets/${name}` : { ...ref, href: `assets/${name}` };
return { value, name };
};
const images = [];
for (const img of Array.isArray(ex.images) ? ex.images : []) {
images.push(rewrite(img, "example image").value);
}
const files = [];
for (const f of Array.isArray(ex.files) ? ex.files : []) {
files.push(rewrite(f, "example file").value);
}
if (copied.size) {
await mkdir(assetsDir, { recursive: true });
for (const [absSrc, name] of copied) {
await copyFile(absSrc, join(assetsDir, name));
}
}
return { images, files };
}
export function buildV11Case(skill, { snapshotDate = "", media = null, artifactHtmlOverride = null } = {}) {
const ex = skill.example;
if (!ex) return null;
const prompts = ex.prompts || (ex.prompt ? [ex.prompt] : []);
const files = media?.files ?? ex.files ?? [];
const caseId = "example";
const source = { label: "design 站已发布案例" };
const base = {
id: caseId,
title: `${skill.name} · 真实案例`,
brief: ex.brief || "",
basis: ex.basis || [],
notes: ex.notes || "",
limits: ex.limits || "",
prompts,
source,
};
const fullHtml = artifactHtmlOverride ?? String(ex.html || "");
const medium = ex.medium || (ex.html ? "html" : "image");
const isImageKind = medium === "image" && Array.isArray(ex.images) && ex.images.length > 0;
const stripped = stripOversizedFonts(fullHtml);
let html = stripped.html;
let limitsNote = "";
if (stripped.downgraded.length) {
limitsNote += `以下内嵌字体无法转存为独立文件，已降级为系统字体：${stripped.downgraded.join("、")}。`;
}
if (stripped.fonts.length) {
limitsNote += `超过 100 KB 的内嵌 base64 字体已转存为 assets/ 下的独立文件并改写引用（共 ${stripped.fonts.length} 个）。`;
}
const hasProcess = hasProcessMarkers(html);
const hasContainer = hasDeliverableContainer(html);
const case_ = { ...base };
if (isImageKind) {
case_.kind = "artifact";
case_.artifact = { medium: "image", images: media?.images ?? ex.images ?? [], files };
if (html.trim()) case_.process_parts = [{ id: "process", label: "完整执行记录与核验", html }];
if (limitsNote) case_.limits = `${case_.limits}${case_.limits ? " " : ""}${limitsNote}`;
return { liveCasePart: case_, fonts: stripped.fonts };
}
if (!hasProcess) {
const shelled = stripDesignShell(html);
case_.kind = "artifact";
case_.artifact = { medium: "html", html: wrapStandaloneHtml(shelled.html, `${skill.name} 成品`), files };
if (shelled.recordHtml) {
const styles = extractHeadStyles(html);
const styleBlock = styles ? `<style>\n${styles}\n</style>\n` : "";
case_.process_parts = [{ id: "record", label: "执行记录与核验", html: wrapStandaloneHtml(`${styleBlock}${shelled.recordHtml}`, `${skill.name} 执行记录`) }];
}
if (limitsNote) case_.limits = `${case_.limits}${case_.limits ? " " : ""}${limitsNote}`;
return { liveCasePart: case_, fonts: stripped.fonts };
}
if (hasContainer) {
const inner = extractStageInner(html);
case_.kind = "artifact";
case_.artifact = {
medium: "html",
html: inner != null
? wrapStandaloneHtml(inner, `${skill.name} 成品`)
: wrapStandaloneHtml(html, `${skill.name} 成品`), // 容器配平失败时退回整页，不静默
files,
};
if (inner == null) {
case_.limits = `${case_.limits}${case_.limits ? " " : ""}内嵌交付物容器未能配平提取，成品 HTML 退回为完整原页。`;
}
case_.process_parts = [{ id: "process", label: "完整执行记录与核验", html }];
if (limitsNote) case_.limits = `${case_.limits}${case_.limits ? " " : ""}${limitsNote}`;
return { liveCasePart: case_, fonts: stripped.fonts };
}
if (hasSampleFixedContainers(html)) {
const styles = extractHeadStyles(html);
const sampleInner = extractIdContainerInner(html, "sample");
const fixedInner = extractIdContainerInner(html, "fixed");
if (sampleInner != null && fixedInner != null) {
const styleBlock = styles ? `<style>\n${styles}\n</style>\n` : "";
const toStandalone = (inner, label) =>
`<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${skill.name} ${label}</title>\n${styleBlock}</head>\n<body>\n${inner}\n</body>\n</html>\n`;
case_.kind = "before_after";
case_.artifact = { medium: "html", html_src: `assets/${caseId}-artifact.html`, files };
case_.baseline = {
label: "样稿（启用前对照）",
html_src: `assets/${caseId}-baseline.html`,
};
case_.process_parts = [{ id: "process", label: "完整执行记录与核验", html }];
if (limitsNote) case_.limits = `${case_.limits}${case_.limits ? " " : ""}${limitsNote}`;
return {
liveCasePart: case_,
fonts: stripped.fonts,
extraFiles: [
{ filename: `${caseId}-artifact.html`, content: toStandalone(fixedInner, "修改后成品") },
{ filename: `${caseId}-baseline.html`, content: toStandalone(sampleInner, "样稿对照") },
],
};
}
case_.kind = "before_after";
case_.process_parts = [{ id: "process", label: "完整执行记录与核验", html }];
case_.limits = `${case_.limits}${case_.limits ? " " : ""}检测到样稿/修改后容器但配平提取失败，纯净交付物未能剥离；阅读完整执行记录查看两侧版本。${limitsNote ? ` ${limitsNote}` : ""}`;
return { liveCasePart: case_, fonts: stripped.fonts };
}
if (hasBeforeAfterStructure(html)) {
case_.kind = "before_after";
case_.process_parts = [{ id: "process", label: "完整执行记录与核验", html }];
case_.limits = `${case_.limits}${case_.limits ? " " : ""}旧案例页为过程报告页且无独立成品容器，纯净交付物未能自动剥离；阅读完整执行记录查看样稿与修改后版本。${limitsNote ? ` ${limitsNote}` : ""}`;
return { liveCasePart: case_, fonts: stripped.fonts };
}
case_.kind = "artifact";
case_.artifact = { medium: "html", html: wrapStandaloneHtml(html, `${skill.name} 成品`), files };
case_.limits = `${case_.limits}${case_.limits ? " " : ""}旧案例页含过程报告标记但无明确的内嵌交付物容器，未能剥离纯净交付物，artifact 为完整原页。${limitsNote ? ` ${limitsNote}` : ""}`;
return { liveCasePart: case_, fonts: stripped.fonts };
}
export async function importDesignSkill({ irPath, casePath = null, designRoot, id = null, outDir = null, sourceDir = null }) {
const ir = JSON.parse(await readFile(irPath, "utf-8"));
const key = id || ir.meta?.id;
if (!key) throw new Error("Missing skill id: pass --id or set meta.id in the IR.");
const data = await loadDesignData(designRoot);
const skill = findDesignSkill(data, key);
if (!skill) throw new Error(`Skill "${key}" not found in ${join(designRoot, "data", "skills.js")}`);
const sourceDoc = sourceDir ? loadSourceDoc(resolve(sourceDir), skill.name || "") : null;
const enriched = enrichIr(ir, skill, data, sourceDoc);
const snapshotDate = data.meta?.snapshotDate || "";
const targetDir = outDir ? resolve(outDir) : dirname(resolve(irPath));
const assetsDir = join(targetDir, "assets");
const media = await copyExampleMedia(skill, designRoot, assetsDir);
let importedCase = null;
let fontFiles = [];
let extraFiles = [];
const built = buildV11Case(skill, { snapshotDate, media });
if (built) {
importedCase = built.liveCasePart;
fontFiles = built.fonts;
extraFiles = built.extraFiles || [];
if (fontFiles.length || extraFiles.length) {
await mkdir(assetsDir, { recursive: true });
for (const f of fontFiles) {
await writeFile(join(assetsDir, f.filename), f.buffer);
}
for (const f of extraFiles) {
await writeFile(join(assetsDir, f.filename), f.content, "utf-8");
}
}
}
let liveCase = null;
if (importedCase || casePath) {
if (casePath && existsSync(casePath)) {
liveCase = JSON.parse(await readFile(casePath, "utf-8"));
} else if (casePath) {
liveCase = {};
} else {
liveCase = {};
}
liveCase.schema_version = "1.1";
liveCase.assets_mode = "external";
if (!liveCase.direction_choice) liveCase.direction_choice = "default";
if (importedCase) {
liveCase.title = liveCase.title || `${skill.name} 实战检验`;
liveCase.lead = liveCase.lead || importedCase.brief || "";
const cases = Array.isArray(liveCase.cases) ? liveCase.cases.filter(Boolean) : [];
const idx = cases.findIndex((c) => c && c.id === importedCase.id);
if (idx >= 0) cases[idx] = importedCase; else cases.push(importedCase);
liveCase.cases = cases;
if (!liveCase.hero_preview) {
liveCase.hero_preview = { case_id: importedCase.id, summary: importedCase.brief || "" };
}
}
}
await mkdir(targetDir, { recursive: true });
const outIrPath = resolve(targetDir, "skill-ir.json");
await writeFile(outIrPath, `${JSON.stringify(enriched, null, 2)}\n`, "utf-8");
let outCasePath = null;
if (liveCase) {
outCasePath = resolve(targetDir, "live-case.json");
await writeFile(outCasePath, `${JSON.stringify(liveCase, null, 2)}\n`, "utf-8");
}
return {
skill,
irPath: outIrPath,
casePath: outCasePath,
hasRealCase: Boolean(importedCase),
caseKind: importedCase?.kind ?? null,
docBytes: enriched.doc?.html?.length || 0,
assetsDir: (media.images.length || media.files.length || fontFiles.length || extraFiles.length) ? assetsDir : null,
assets: [
...media.images,
...media.files.map((f) => (typeof f === "string" ? f : f.href)),
...fontFiles.map((f) => `assets/${f.filename}`),
...extraFiles.map((f) => `assets/${f.filename}`),
],
};
}
