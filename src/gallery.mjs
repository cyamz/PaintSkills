import { readdir, readFile, writeFile, mkdir, access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSkillHtml, writeSharedRuntime } from "./builder.mjs";
import { validateSkillIr } from "./validator.mjs";
import { summarizeSkill } from "./skill-summary.mjs";
import { renderGalleryHome, readThemesCss, loadWireframes, safeHeroSrc, safeMediaSrc } from "./gallery-home.mjs";
const DEFAULT_RENDERER_DIR = fileURLToPath(new URL("../renderer", import.meta.url));
async function exists(p) {
try {
await access(p);
return true;
} catch {
return false;
}
}
function collectCaseTags(liveCase) {
const tags = [];
const push = (v) => {
if (!tags.includes(v)) tags.push(v);
};
for (const c of Array.isArray(liveCase?.cases) ? liveCase.cases : []) {
if (c && Array.isArray(c.tags)) for (const t of c.tags) push(t);
}
if (liveCase && Array.isArray(liveCase.real?.tags)) for (const t of liveCase.real.tags) push(t);
return tags;
}
function collectRuleHighlights(ir) {
const highlights = [];
for (const group of Array.isArray(ir?.catalog) ? ir.catalog : []) {
for (const item of Array.isArray(group?.items) ? group.items : []) {
if (item?.level === "redline" && typeof item.title === "string" && item.title) {
highlights.push(item.title);
if (highlights.length >= 3) return highlights;
}
}
}
return highlights;
}
function collectRuleHighlightsEn(ir, en) {
const highlights = [];
const items = en?.catalog?.items && typeof en.catalog.items === "object" ? en.catalog.items : {};
for (const group of Array.isArray(ir?.catalog) ? ir.catalog : []) {
for (const item of Array.isArray(group?.items) ? group.items : []) {
if (item?.level !== "redline") continue;
const key = item.id || item.code;
const title = (key && items[key] && typeof items[key].title === "string" && items[key].title) || (typeof item.title === "string" ? item.title : "");
if (title) {
highlights.push(title);
if (highlights.length >= 3) return highlights;
}
}
}
return highlights;
}
function buildEnEntry(ir, presetPreviewNames) {
const en = ir?.i18n?.locales?.en;
if (!en || typeof en !== "object") return null;
const out = {};
const putStr = (k, v) => { if (typeof v === "string" && v.trim()) out[k] = v.trim(); };
const putArr = (k, v, limit) => {
if (!Array.isArray(v)) return;
const arr = v.filter((x) => typeof x === "string" && x.trim());
if (arr.length) out[k] = limit ? arr.slice(0, limit) : arr;
};
putStr("lead", en.overview?.lead);
putStr("tagline", en.meta?.tagline);
putStr("summary", en.meta?.summary);
putArr("tags", en.meta?.tags);
putStr("verdictHighlight", en.verdict?.highlight);
putStr("verdictCaveat", en.verdict?.caveat);
putArr("setupRequires", Array.isArray(en.verdict?.setup?.requires) ? [...new Set(en.verdict.setup.requires)] : null);
putArr("howSteps", en.overview?.how_it_works, 4);
const prompt = (Array.isArray(en.overview?.how_to_use?.prompts) ? en.overview.how_to_use.prompts : [])
.find((x) => typeof x === "string" && x.trim()) || null;
if (prompt) out.samplePrompt = prompt;
putArr("whenToUse", en.overview?.when_to_use, 2);
const localizedPresets = (Array.isArray(ir.presets?.items) ? ir.presets.items : []).map((p) => {
const e = en.presets?.items && p?.id ? en.presets.items[p.id] : null;
return typeof e?.name === "string" && e.name.trim() ? e.name.trim() : (typeof p?.name === "string" ? p.name.trim() : "");
}).filter(Boolean).slice(0, 12);
if (localizedPresets.length) out.presetPreviewNames = localizedPresets;
const rules = collectRuleHighlightsEn(ir, en);
if (rules.length) out.ruleHighlights = rules;
if (typeof en.presets?.tab_label === "string" && en.presets.tab_label.trim()) out.presetTabLabel = en.presets.tab_label.trim();
return Object.keys(out).length ? out : null;
}
function repoKeyFromGh(gh) {
if (typeof gh !== "string") return "";
const m = gh.trim().match(/github\.com\/([^/?#]+\/[^/?#]+)/i);
if (!m) return "";
return m[1].replace(/\.git$/i, "").toLowerCase();
}
function buildStarLookup(starsByRepo) {
const map = new Map();
if (!starsByRepo || typeof starsByRepo !== "object") return map;
const source = starsByRepo.repos && typeof starsByRepo.repos === "object" ? starsByRepo.repos : starsByRepo;
for (const [k, v] of Object.entries(source)) {
if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
map.set(k.trim().toLowerCase(), Math.round(v));
}
}
return map;
}
function lookupStars(gh, starMap) {
if (!starMap || !starMap.size) return null;
const key = repoKeyFromGh(gh);
return key && starMap.has(key) ? starMap.get(key) : null;
}
function buildPushedAtLookup(starsByRepo) {
const map = new Map();
const health = starsByRepo && typeof starsByRepo.repoHealth === "object" ? starsByRepo.repoHealth : null;
if (!health) return map;
for (const [k, v] of Object.entries(health)) {
const d = typeof v?.pushedAt === "string" ? v.pushedAt.trim().slice(0, 10) : "";
if (d) map.set(k.trim().toLowerCase(), d);
}
return map;
}
function lookupPushedAt(gh, pushedMap) {
if (!pushedMap || !pushedMap.size) return null;
const key = repoKeyFromGh(gh);
return key && pushedMap.has(key) ? pushedMap.get(key) : null;
}
function normalizeCatalogEntry(item, defaultDomain, starMap, pushedMap) {
const id = typeof item?.id === "string" ? item.id.trim() : "";
const name = (typeof item?.name === "string" && item.name.trim()) ? item.name.trim() : id;
const slug = (typeof item?.slug === "string" && item.slug.trim()) ? item.slug.trim() : id;
const gh = typeof item?.gh === "string" && item.gh.trim() ? item.gh.trim() : null;
const stars = lookupStars(gh, starMap)
?? (typeof item?.stars === "number" && Number.isFinite(item.stars) ? Math.round(item.stars) : null);
const updatedAt = lookupPushedAt(gh, pushedMap)
|| (typeof item?.updatedAt === "string" && item.updatedAt.trim() ? item.updatedAt.trim().slice(0, 10) : null)
|| (typeof item?.pushedAt === "string" && item.pushedAt.trim() ? item.pushedAt.trim().slice(0, 10) : null)
|| (typeof item?.snapshotDate === "string" && item.snapshotDate.trim() ? item.snapshotDate.trim().slice(0, 10) : null);
const dom = (typeof item?.domain === "string" && item.domain.trim()) ? item.domain.trim() : (defaultDomain || null);
return {
id,
name,
slug,
tagline: typeof item?.tagline === "string" ? item.tagline : (typeof item?.summary === "string" ? item.summary : ""),
topology: typeof item?.topology === "string" && item.topology.trim() ? item.topology.trim() : "",
hasLiveCase: false,
nodes: 0,
rules: 0,
tokensEntry: 0,
tokensFull: 0,
archetype: typeof item?.archetype === "string" && item.archetype.trim() ? item.archetype.trim() : null,
secondaryArchetypes: [],
domain: dom,
category: typeof item?.category === "string" && item.category.trim() ? item.category.trim() : null,
tier: typeof item?.tier === "string" && item.tier.trim() ? item.tier.trim() : null,
installs: typeof item?.installs === "number" && Number.isFinite(item.installs) ? item.installs : null,
installsText: typeof item?.installsText === "string" && item.installsText.trim() ? item.installsText.trim() : null,
stars,
gh,
url: typeof item?.url === "string" && item.url.trim() ? item.url.trim() : null,
install: typeof item?.install === "string" && item.install.trim() ? item.install.trim() : null,
hasManual: false,
evidenceTier: "catalog_only",
tags: Array.isArray(item?.tags) ? item.tags.filter((x) => typeof x === "string" && x.trim()) : [],
summary: typeof item?.summary === "string" && item.summary.trim() ? item.summary.trim() : null,
en: item?.en && typeof item.en === "object" ? item.en : null,
snapshotDate: typeof item?.snapshotDate === "string" ? item.snapshotDate : null,
updatedAt,
verdict: { rigor: null, tokenCost: null, setup: null },
verdictHighlight: null,
verdictCaveat: null,
readOnly: false,
setupRequires: [],
caseCount: 0,
presetCount: 0,
presetKind: null,
presetTabLabel: null,
hasTemplatesPage: false,
templatesHref: null,
detailHref: null,
cardHref: null,
heroThumb: null,
heroSummary: null,
heroMetric: null,
heroCaseId: null,
caseTags: [],
ruleHighlights: [],
lead: typeof item?.lead === "string" && item.lead.trim() ? item.lead.trim() : null,
heroSrc: null,
heroVideoSrc: null,
howSteps: [],
samplePrompt: null,
whenToUse: [],
deliverables: [],
presetPreviewNames: [],
sources: Array.isArray(item?.sources) ? item.sources.filter((x) => typeof x === "string" && x.trim()) : [],
};
}
export async function buildGallery(examplesDir, outDir, options = {}) {
const siteTitle = typeof options.title === "string" && options.title.trim() ? options.title : "PaintSkills";
const assetsMode = options.assetsMode === undefined ? "external" : options.assetsMode;
const domains = Array.isArray(options.domains) ? options.domains : [];
const categoryGroups = Array.isArray(options.categoryGroups) ? options.categoryGroups : [];
const defaultDomain = typeof options.defaultDomain === "string" && options.defaultDomain.trim() ? options.defaultDomain.trim() : "";
const catalogEntries = Array.isArray(options.catalogEntries) ? options.catalogEntries : [];
const starMap = buildStarLookup(options.starsByRepo);
const pushedMap = buildPushedAtLookup(options.starsByRepo);
const galleryUpdatedAt = (typeof options.galleryUpdatedAt === "string" && options.galleryUpdatedAt.trim())
? options.galleryUpdatedAt.trim().slice(0, 10)
: (typeof options.starsByRepo?.updatedAt === "string" && options.starsByRepo.updatedAt.trim()
? options.starsByRepo.updatedAt.trim().slice(0, 10)
: null);
const showFeatured = options.showFeatured === true;
const sortByStars = options.sortByStars === true;
const useSharedRuntime = options.sharedRuntime === true;
const detailNewTab = options.detailNewTab === true;
const defaultView = typeof options.defaultView === "string" && ["workbench", "list", "cards", "table"].includes(options.defaultView) ? options.defaultView : "list";
const scenarios = Array.isArray(options.scenarios) ? options.scenarios : [];
const spotlight = options.spotlight && typeof options.spotlight === "object" ? options.spotlight : null;
const sourcesById = options.sourcesById && typeof options.sourcesById === "object" ? options.sourcesById : null;
const rawCollections = options.collections && typeof options.collections === "object" ? options.collections : null;
const collectionsMap = Object.create(null);
if (rawCollections) {
for (const [k, v] of Object.entries(rawCollections)) {
if (v && typeof v === "object") collectionsMap[String(k).trim().toLowerCase()] = v;
}
}
const siteUrl = typeof options.siteUrl === "string" && /^https?:\/\//i.test(options.siteUrl.trim())
? options.siteUrl.trim().replace(/\/+$/, "") + "/"
: null;
const {
title: _optTitle,
assetsMode: _optAssetsMode,
domains: _optDomains,
categoryGroups: _optCategoryGroups,
defaultDomain: _optDefaultDomain,
catalogEntries: _optCatalog,
starsByRepo: _optStars,
galleryUpdatedAt: _optGalleryUpdatedAt,
showFeatured: _optShowFeatured,
sortByStars: _optSortByStars,
sharedRuntime: _optSharedRuntime,
detailNewTab: _optDetailNewTab,
defaultView: _optDefaultView,
scenarios: _optScenarios,
spotlight: _optSpotlight,
sourcesById: _optSourcesById,
collections: _optCollections,
siteUrl: _optSiteUrl,
...buildPassthrough
} = options;
const rendererDir = resolve(typeof options.rendererDir === "string" ? options.rendererDir : DEFAULT_RENDERER_DIR);
const absExamples = resolve(examplesDir);
const absOut = resolve(outDir);
await mkdir(absOut, { recursive: true });
const runtimeInfo = useSharedRuntime ? await writeSharedRuntime(absOut, { rendererDir }) : null;
const sharedRuntime = runtimeInfo
? { cssHref: "../_runtime/paintskills.css", jsHref: "../_runtime/paintskills.js" }
: null;
const dirents = await readdir(absExamples, { withFileTypes: true });
const folders = dirents.filter((d) => d.isDirectory()).map((d) => d.name).sort();
const preloaded = [];
const preSeenKeys = new Set();
const preMembersByRepo = Object.create(null);
const pushPreMember = (rk, item) => {
if (!rk) return;
if (!preMembersByRepo[rk]) preMembersByRepo[rk] = [];
preMembersByRepo[rk].push(item);
};
for (const dirName of folders) {
const dirPath = join(absExamples, dirName);
const irPath = join(dirPath, "skill-ir.json");
if (!(await exists(irPath))) continue;
const snippetsPath = (await exists(join(dirPath, "snippets.json"))) ? join(dirPath, "snippets.json") : null;
const casePath = (await exists(join(dirPath, "live-case.json"))) ? join(dirPath, "live-case.json") : null;
const ir = JSON.parse(await readFile(irPath, "utf-8"));
const liveCase = casePath ? JSON.parse(await readFile(casePath, "utf-8")) : null;
const check = validateSkillIr(ir, { liveCase });
if (!check.ok) {
const msg = check.errors.map((e) => `[${e.gate}] ${e.path}: ${e.message}`).join("\n");
throw new Error(`Example "${dirName}" failed validation:\n${msg}`);
}
const meta = ir.meta || {};
preSeenKeys.add(dirName.toLowerCase());
if (typeof meta.id === "string" && meta.id.trim()) preSeenKeys.add(meta.id.trim().toLowerCase());
if (typeof meta.design_id === "string" && meta.design_id.trim()) preSeenKeys.add(meta.design_id.trim().toLowerCase());
if (typeof meta.slug === "string" && meta.slug.trim()) preSeenKeys.add(meta.slug.trim().toLowerCase());
const nested = typeof meta.nested_under === "string" && meta.nested_under.trim();
const rk = repoKeyFromGh(meta.gh);
if (!nested && rk) {
pushPreMember(rk, {
id: dirName,
name: meta.name || dirName,
hasManual: true,
installs: typeof meta.installs === "number" && Number.isFinite(meta.installs) ? meta.installs : 0,
installsText: typeof meta.installs_text === "string" ? meta.installs_text.trim() : "",
url: typeof meta.url === "string" ? meta.url.trim() : "",
gh: typeof meta.gh === "string" ? meta.gh.trim() : "",
tagline: typeof meta.tagline === "string" && meta.tagline.trim() ? meta.tagline.trim() : (typeof ir.overview?.lead === "string" ? ir.overview.lead.trim() : ""),
taglineEn: typeof ir.i18n?.locales?.en?.meta?.tagline === "string" ? ir.i18n.locales.en.meta.tagline.trim() : (typeof ir.i18n?.locales?.en?.overview?.lead === "string" ? ir.i18n.locales.en.overview.lead.trim() : ""),
});
}
preloaded.push({ dirName, dirPath, irPath, snippetsPath, casePath, ir, liveCase, check, rk });
}
const extraEntries = [];
for (const rawItem of catalogEntries) {
const norm = normalizeCatalogEntry(rawItem, defaultDomain, starMap, pushedMap);
if (!norm.id) continue;
const idKey = norm.id.toLowerCase();
const slugKey = norm.slug.toLowerCase();
if (preSeenKeys.has(idKey) || preSeenKeys.has(slugKey)) continue;
preSeenKeys.add(idKey);
extraEntries.push(norm);
const rk = repoKeyFromGh(norm.gh);
if (rk) {
pushPreMember(rk, {
id: norm.id,
name: norm.name,
hasManual: false,
installs: typeof norm.installs === "number" && Number.isFinite(norm.installs) ? norm.installs : 0,
installsText: norm.installsText || "",
url: norm.url || "",
gh: norm.gh || "",
tagline: norm.lead || norm.summary || norm.tagline || "",
taglineEn: norm.en?.lead || norm.en?.summary || norm.en?.tagline || "",
});
}
}
const flagshipSetsByRepo = Object.create(null);
const collectionDetailByRepo = Object.create(null);
for (const [rk, rawMembers] of Object.entries(preMembersByRepo)) {
if (rawMembers.length < 2) continue;
const cm = collectionsMap[rk] || null;
const fSet = new Set();
if (Array.isArray(cm?.flagships) && cm.flagships.length) {
for (const fn of cm.flagships) if (typeof fn === "string" && fn.trim()) fSet.add(fn.trim().toLowerCase());
} else {
const repoTail = rk.split("/")[1] || "";
const rootHit = rawMembers.find((m) => m.name.toLowerCase() === repoTail || m.id.toLowerCase() === repoTail);
if (rootHit) fSet.add(rootHit.name.toLowerCase());
const topByInst = rawMembers.filter((m) => m.installs > 0).sort((a, b) => b.installs - a.installs).slice(0, 2);
for (const ti of topByInst) fSet.add(ti.name.toLowerCase());
}
flagshipSetsByRepo[rk] = fSet;
const sortedMembers = rawMembers.slice().sort((a, b) => {
const fa = fSet.has(a.name.toLowerCase()) || fSet.has(a.id.toLowerCase()) ? 1 : 0;
const fb = fSet.has(b.name.toLowerCase()) || fSet.has(b.id.toLowerCase()) ? 1 : 0;
return (fb - fa) || ((b.hasManual ? 1 : 0) - (a.hasManual ? 1 : 0)) || (b.installs - a.installs) || a.name.localeCompare(b.name);
});
collectionDetailByRepo[rk] = {
repo: rk,
title: typeof cm?.title === "string" && cm.title.trim() ? cm.title.trim() : rk,
titleEn: typeof cm?.titleEn === "string" && cm.titleEn.trim() ? cm.titleEn.trim() : (typeof cm?.title === "string" && cm.title.trim() ? cm.title.trim() : rk),
summary: typeof cm?.summary === "string" ? cm.summary.trim() : "",
summaryEn: typeof cm?.summaryEn === "string" ? cm.summaryEn.trim() : "",
upstreamTotal: typeof cm?.upstreamTotal === "string" ? cm.upstreamTotal.trim() : "",
moreSkills: Array.isArray(cm?.moreSkills) ? cm.moreSkills.filter((x) => typeof x === "string" && x.trim()).slice(0, 10) : [],
moreSkillsEn: Array.isArray(cm?.moreSkillsEn) ? cm.moreSkillsEn.filter((x) => typeof x === "string" && x.trim()).slice(0, 10) : [],
totalIndexed: sortedMembers.length,
manualCount: sortedMembers.filter((m) => m.hasManual).length,
galleryHref: `../index.html#domain=all&repo=${encodeURIComponent(rk)}`,
gh: sortedMembers[0]?.gh || `https://github.com/${rk}`,
siblings: sortedMembers.slice(0, 18).map((m) => ({
id: m.id,
name: m.name,
hasManual: m.hasManual,
href: m.hasManual ? `../${encodeURIComponent(m.id)}/index.html` : (m.url || m.gh || ""),
flagship: fSet.has(m.name.toLowerCase()) || fSet.has(m.id.toLowerCase()),
installsText: m.installsText || "",
tagline: (m.tagline || "").slice(0, 68),
taglineEn: (m.taglineEn || "").slice(0, 78),
})),
};
}
const manualEntries = [];
const sitemapUrls = [];
let nestedCount = 0;
const presetsById = Object.create(null);
for (const { dirName, irPath, snippetsPath, casePath, ir, liveCase, check, rk } of preloaded) {
const meta = ir.meta || {};
const resolvedStars = lookupStars(meta.gh, starMap)
?? (typeof meta.stars === "number" && Number.isFinite(meta.stars) ? Math.round(meta.stars) : null);
const resolvedUpdatedAt = lookupPushedAt(meta.gh, pushedMap)
|| (typeof meta.updated_at === "string" && meta.updated_at.trim() ? meta.updated_at.trim().slice(0, 10) : null)
|| (typeof meta.snapshot_date === "string" && meta.snapshot_date.trim() ? meta.snapshot_date.trim().slice(0, 10) : null);
const shouldInjectStars = resolvedStars !== null && meta.stars !== resolvedStars;
const colBase = rk && collectionDetailByRepo[rk] ? collectionDetailByRepo[rk] : null;
const collectionInfo = colBase ? {
...colBase,
siblings: colBase.siblings.map((s) => (s.id === dirName ? { ...s, isSelf: true } : s)),
} : null;
const itemOutDir = join(absOut, dirName);
const result = await buildSkillHtml({
...buildPassthrough,
irPath,
irObject: shouldInjectStars ? { ...ir, meta: { ...meta, stars: resolvedStars } } : null,
snippetsPath,
casePath,
outPath: join(itemOutDir, "index.html"),
cardPath: join(itemOutDir, "card.svg"),
homeHref: "../index.html",
assetsMode,
sharedRuntime,
skillUpdatedAt: resolvedUpdatedAt,
galleryUpdatedAt,
siteUrl,
pageDir: dirName,
collectionInfo,
});
if (siteUrl) {
sitemapUrls.push({ loc: `${siteUrl}${encodeURIComponent(dirName)}/index.html`, lastmod: resolvedUpdatedAt || galleryUpdatedAt || "", priority: "0.8" });
if (result.templatesOutPath) {
sitemapUrls.push({ loc: `${siteUrl}${encodeURIComponent(dirName)}/templates.html`, lastmod: resolvedUpdatedAt || galleryUpdatedAt || "", priority: "0.6" });
}
}
const builtLiveCase = result.payloadLiveCase ?? liveCase;
const summary = summarizeSkill(ir, liveCase);
const verdict = ir.verdict || null;
const hero = builtLiveCase?.hero_preview || null;
const caseList = Array.isArray(builtLiveCase?.cases) ? builtLiveCase.cases : [];
const heroCaseObj = (hero?.case_id ? caseList.find((c) => c && c.id === hero.case_id) : null) || caseList[0] || null;
const rawVideo = heroCaseObj?.artifact?.video || caseList.find((c) => typeof c?.artifact?.video === "string" && c.artifact.video.trim())?.artifact?.video || "";
const howSteps = (Array.isArray(ir.overview?.how_it_works) ? ir.overview.how_it_works : [])
.filter((x) => typeof x === "string" && x.trim()).slice(0, 4);
const samplePrompt = (Array.isArray(ir.overview?.how_to_use?.prompts) ? ir.overview.how_to_use.prompts : [])
.find((x) => typeof x === "string" && x.trim()) || null;
const whenToUse = (Array.isArray(ir.overview?.when_to_use) ? ir.overview.when_to_use : [])
.filter((x) => typeof x === "string" && x.trim()).slice(0, 2);
const deliverables = (Array.isArray(ir.overview?.quality_and_output?.deliverables) ? ir.overview.quality_and_output.deliverables : [])
.filter((x) => typeof x === "string" && x.trim()).slice(0, 3);
const presetPreviewNames = (Array.isArray(ir.presets?.items) ? ir.presets.items : [])
.map((p) => (typeof p?.name === "string" ? p.name.trim() : ""))
.filter(Boolean).slice(0, 12);
if (typeof meta.nested_under === "string" && meta.nested_under.trim()) {
nestedCount++;
continue;
}
manualEntries.push({
id: dirName,
name: ir.meta?.name || dirName,
slug: ir.meta?.slug || dirName,
tagline: ir.meta?.tagline || "",
topology: ir.flow?.topology || "router",
hasLiveCase: Boolean(liveCase),
nodes: check.stats.nodes,
rules: check.stats.catalogItems,
tokensEntry: ir.meta?.token_budget?.entry ?? 0,
tokensFull: ir.meta?.token_budget?.full ?? 0,
archetype: meta.archetype ?? null,
secondaryArchetypes: Array.isArray(meta.secondary_archetypes) ? meta.secondary_archetypes : [],
domain: (typeof meta.domain === "string" && meta.domain.trim()) ? meta.domain.trim() : (defaultDomain || null),
category: meta.category ?? null,
tier: meta.tier ?? null,
installs: meta.installs ?? null,
installsText: meta.installs_text ?? null,
stars: resolvedStars,
gh: typeof meta.gh === "string" && meta.gh.trim() ? meta.gh.trim() : null,
url: typeof meta.url === "string" && meta.url.trim() ? meta.url.trim() : null,
install: typeof meta.install === "string" && meta.install.trim() ? meta.install.trim() : null,
hasManual: true,
evidenceTier: ir.disclosure?.evidence_tier || (Boolean(liveCase) && summary.caseCount > 0 ? "live_tested" : "source_verified"),
tags: Array.isArray(meta.tags) ? meta.tags : [],
summary: meta.summary ?? null,
snapshotDate: meta.snapshot_date ?? null,
updatedAt: resolvedUpdatedAt,
verdict: {
rigor: verdict?.rigor?.tier ?? null,
tokenCost: verdict?.token_cost?.tier ?? null,
setup: verdict?.setup?.tier ?? null,
},
verdictHighlight: verdict?.highlight ?? null,
verdictCaveat: verdict?.caveat ?? null,
readOnly: verdict?.read_only === true,
setupRequires: Array.isArray(verdict?.setup?.requires) ? [...new Set(verdict.setup.requires)] : [],
caseCount: summary.caseCount,
presetCount: summary.presetCount,
presetKind: ir.presets?.kind ?? null,
presetTabLabel: ir.presets?.tab_label ?? null,
en: buildEnEntry(ir, presetPreviewNames),
hasTemplatesPage: Boolean(result.templatesOutPath),
templatesHref: result.templatesOutPath ? `./${dirName}/templates.html` : null,
detailHref: `./${dirName}/index.html`,
cardHref: `./${dirName}/card.svg`,
heroThumb: hero?.thumb ?? null,
heroSummary: hero?.summary ?? null,
heroMetric: hero?.metric_highlight ?? null,
heroCaseId: hero?.case_id ?? null,
caseTags: collectCaseTags(builtLiveCase),
ruleHighlights: collectRuleHighlights(ir),
variantCount: Array.isArray(ir.variants) ? ir.variants.length : 0,
lead: typeof ir.overview?.lead === "string" ? ir.overview.lead : null,
heroSrc: safeHeroSrc(hero?.thumb, dirName) || null,
heroVideoSrc: safeMediaSrc(rawVideo, dirName) || null,
howSteps,
samplePrompt,
whenToUse,
deliverables,
presetPreviewNames,
sources: Array.isArray(meta.sources) ? meta.sources.filter((x) => typeof x === "string" && x.trim()) : [],
});
presetsById[dirName] = ir.presets && Array.isArray(ir.presets.items) ? ir.presets : null;
}
if (sortByStars) {
const cmpStars = (a, b) => (b.stars ?? -1) - (a.stars ?? -1) || (b.installs ?? -1) - (a.installs ?? -1) || a.name.localeCompare(b.name);
manualEntries.sort(cmpStars);
extraEntries.sort(cmpStars);
}
const entries = [...manualEntries, ...extraEntries];
const repoCounts = Object.create(null);
for (const e of entries) {
const rk = repoKeyFromGh(e.gh);
if (rk) repoCounts[rk] = (repoCounts[rk] || 0) + 1;
}
const collectionsMeta = Object.create(null);
for (const e of entries) {
const rk = repoKeyFromGh(e.gh);
if (rk && repoCounts[rk] > 1) {
e.repo = rk;
e.repoSkillCount = repoCounts[rk];
const fSet = flagshipSetsByRepo[rk];
if (fSet && (fSet.has(String(e.name || "").toLowerCase()) || fSet.has(String(e.id || "").toLowerCase()))) {
e.isFlagship = true;
}
if (!collectionsMeta[rk]) {
const cm = collectionsMap[rk] || null;
collectionsMeta[rk] = {
repo: rk,
title: typeof cm?.title === "string" && cm.title.trim() ? cm.title.trim() : rk,
titleEn: typeof cm?.titleEn === "string" && cm.titleEn.trim() ? cm.titleEn.trim() : (typeof cm?.title === "string" && cm.title.trim() ? cm.title.trim() : rk),
summary: typeof cm?.summary === "string" ? cm.summary.trim() : "",
summaryEn: typeof cm?.summaryEn === "string" ? cm.summaryEn.trim() : "",
upstreamTotal: typeof cm?.upstreamTotal === "string" ? cm.upstreamTotal.trim() : "",
moreSkills: Array.isArray(cm?.moreSkills) ? cm.moreSkills.filter((x) => typeof x === "string" && x.trim()).slice(0, 10) : [],
moreSkillsEn: Array.isArray(cm?.moreSkillsEn) ? cm.moreSkillsEn.filter((x) => typeof x === "string" && x.trim()).slice(0, 10) : [],
gh: e.gh || `https://github.com/${rk}`,
};
}
}
if (sourcesById) {
const merged = new Set(Array.isArray(e.sources) ? e.sources : []);
for (const k of [e.id, e.slug].filter(Boolean).map((x) => String(x).toLowerCase())) {
const mapped = sourcesById[k];
if (Array.isArray(mapped)) for (const s of mapped) if (typeof s === "string" && s.trim()) merged.add(s.trim());
}
if (merged.size) e.sources = [...merged];
}
}
let externalDetailsHref = null;
if (useSharedRuntime) {
const wbDetails = Object.create(null);
for (const e of entries) {
const d = {};
for (const k of ["howSteps", "samplePrompt", "whenToUse", "presetPreviewNames", "setupRequires", "verdictCaveat", "heroSummary", "heroMetric"]) {
const v = e[k];
if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) continue;
d[k] = v;
}
if (e.en && typeof e.en === "object") {
const enWb = {};
for (const k of ["howSteps", "samplePrompt", "whenToUse", "presetPreviewNames"]) {
const v = e.en[k];
if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) continue;
enWb[k] = v;
}
if (Object.keys(enWb).length) d.en = enWb;
}
if (Object.keys(d).length) wbDetails[e.id] = d;
}
await writeFile(join(absOut, "workbench-details.json"), JSON.stringify(wbDetails), "utf-8");
externalDetailsHref = "./workbench-details.json";
}
const [themesCss, wire] = await Promise.all([readThemesCss(rendererDir), loadWireframes(rendererDir)]);
const html = renderGalleryHome({ entries, title: siteTitle, themesCss, wire, presetsById, domains, categoryGroups, showFeatured, defaultView, scenarios, spotlight, galleryUpdatedAt, externalDetailsHref, siteUrl, detailNewTab, collections: collectionsMeta });
const indexPath = join(absOut, "index.html");
await writeFile(indexPath, html, "utf-8");
await writeFile(join(absOut, "gallery-index.json"), JSON.stringify(entries, null, 2), "utf-8");
if (siteUrl) {
const escXml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const rows = [
{ loc: siteUrl, lastmod: galleryUpdatedAt || "", priority: "1.0" },
...sitemapUrls,
].map((u) => `  <url><loc>${escXml(u.loc)}</loc>${u.lastmod ? `<lastmod>${escXml(u.lastmod)}</lastmod>` : ""}<priority>${u.priority}</priority></url>`).join("\n");
await writeFile(join(absOut, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows}\n</urlset>\n`, "utf-8");
await writeFile(join(absOut, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${siteUrl}sitemap.xml\n`, "utf-8");
}
return {
outDir: absOut,
indexPath,
count: entries.length,
manualCount: manualEntries.length,
nestedCount,
catalogCount: extraEntries.length,
entries,
title: siteTitle,
assetsMode,
sharedRuntime: useSharedRuntime,
runtimeDir: runtimeInfo ? runtimeInfo.dir : null,
};
}
