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

/**
 * Union of every case's `tags` (v1.1 `cases[]` first, then a v1.0 `real.tags` if present),
 * deduplicated, first-occurrence order preserved.
 */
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

/**
 * Titles of the catalog rules marked `level: "redline"`, at most 3, in catalog order.
 */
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
  const stars = typeof item?.stars === "number" && Number.isFinite(item.stars)
    ? Math.round(item.stars)
    : lookupStars(gh, starMap);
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

/**
 * Validates + compiles every example into the static gallery and writes gallery-index.json
 * next to the home page. The nine v1.0 entry fields keep their exact names and values;
 * everything below is additive only.
 *
 * @param {string} examplesDir directory of sample folders (each with skill-ir.json)
 * @param {string} outDir output site directory
 * @param {object} [options]
 * @param {string} [options.title="PaintSkills"] site title used by <title>/brand/h1
 * @param {string} [options.assetsMode="external"] default build mode for every skill
 *   (contract 01 §2 puts the gallery on external); "inline"/"auto" pass through to
 *   buildSkillHtml. Any other option property is forwarded to every buildSkillHtml call.
 * @param {string} [options.rendererDir] renderer directory: its themes.css is inlined into the
 *   home page, and its presets.js supplies the layout thumbnails on featured cards.
 * @param {object[]} [options.catalogEntries] optional lightweight catalog-only skills (hasManual: false)
 *   merged after compiled manuals (deduplicated by id/design_id/slug).
 * @param {object} [options.starsByRepo] optional map of { "owner/repo": stars } (or { repos: { ... } })
 *   used to populate GitHub Stars on both compiled manuals and catalog entries.
 * @param {boolean} [options.showFeatured=false] whether to render the legacy featured strip above the list.
 * @param {boolean} [options.sortByStars=false] when true, sort compiled manuals and catalog entries
 *   by GitHub Stars descending (manuals first, then catalog entries).
 */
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
  const defaultView = typeof options.defaultView === "string" && ["workbench", "list", "cards", "table"].includes(options.defaultView) ? options.defaultView : "list";
  const scenarios = Array.isArray(options.scenarios) ? options.scenarios : [];
  const spotlight = options.spotlight && typeof options.spotlight === "object" ? options.spotlight : null;
  const sourcesById = options.sourcesById && typeof options.sourcesById === "object" ? options.sourcesById : null;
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
    defaultView: _optDefaultView,
    scenarios: _optScenarios,
    spotlight: _optSpotlight,
    sourcesById: _optSourcesById,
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

  const manualEntries = [];
  let nestedCount = 0;
  const seenManualKeys = new Set();
  const presetsById = Object.create(null);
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
    const resolvedStars = typeof meta.stars === "number" && Number.isFinite(meta.stars)
      ? Math.round(meta.stars)
      : lookupStars(meta.gh, starMap);
    const resolvedUpdatedAt = lookupPushedAt(meta.gh, pushedMap)
      || (typeof meta.updated_at === "string" && meta.updated_at.trim() ? meta.updated_at.trim().slice(0, 10) : null)
      || (typeof meta.snapshot_date === "string" && meta.snapshot_date.trim() ? meta.snapshot_date.trim().slice(0, 10) : null);
    const shouldInjectStars = resolvedStars !== null && meta.stars !== resolvedStars;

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
    });

    // 外置模式下 builder 返回的 payloadLiveCase 是路径改写后的那份：heroThumb 因此是
    // 相对详情页的 ./assets/… （data: URI 原样）；内联模式就是解析出的原对象。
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

    seenManualKeys.add(dirName.toLowerCase());
    if (typeof meta.id === "string" && meta.id.trim()) seenManualKeys.add(meta.id.trim().toLowerCase());
    if (typeof meta.design_id === "string" && meta.design_id.trim()) seenManualKeys.add(meta.design_id.trim().toLowerCase());
    if (typeof meta.slug === "string" && meta.slug.trim()) seenManualKeys.add(meta.slug.trim().toLowerCase());

    // Compiled subpages marked nested_under are built on disk for parent variants[].href links
    // and deduplicated from the catalog, but omitted from top-level gallery list rows.
    if (typeof meta.nested_under === "string" && meta.nested_under.trim()) {
      nestedCount++;
      continue;
    }

    manualEntries.push({
      // ---- 既有字段：名字与取值一个都不能变（gallery-index.json 的契约，T2.4c 的测试逐字段钉着）----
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
      // ---- T2.4c 新增（只增不改）----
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
      // 只有这次构建真的产出了 templates.html 才算有。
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
      // ---- T2.4a 新增（只增不改）----
      // 一句话人话说明；首页按 lead → summary → tagline 取第一个有的。
      lead: typeof ir.overview?.lead === "string" ? ir.overview.lead : null,
      // 封面图相对画廊首页的地址，过了与详情页同一把 URL 锁；没过或没有就是 null。
      heroSrc: safeHeroSrc(hero?.thumb, dirName) || null,
      // 中性实跑视频相对画廊首页的地址（如 ./<id>/assets/demo.mp4）；没有则为 null。
      heroVideoSrc: safeMediaSrc(rawVideo, dirName) || null,
      // 分栏试看台精读信息（全增量字段，不影响旧契约）
      howSteps,
      samplePrompt,
      whenToUse,
      deliverables,
      presetPreviewNames,
      sources: Array.isArray(meta.sources) ? meta.sources.filter((x) => typeof x === "string" && x.trim()) : [],
    });
    presetsById[dirName] = ir.presets && Array.isArray(ir.presets.items) ? ir.presets : null;
  }

  const extraEntries = [];
  for (const rawItem of catalogEntries) {
    const norm = normalizeCatalogEntry(rawItem, defaultDomain, starMap, pushedMap);
    if (!norm.id) continue;
    const idKey = norm.id.toLowerCase();
    const slugKey = norm.slug.toLowerCase();
    if (seenManualKeys.has(idKey) || seenManualKeys.has(slugKey)) continue;
    seenManualKeys.add(idKey);
    extraEntries.push(norm);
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
  for (const e of entries) {
    const rk = repoKeyFromGh(e.gh);
    if (rk && repoCounts[rk] > 1) e.repoSkillCount = repoCounts[rk];
    if (sourcesById) {
      const merged = new Set(Array.isArray(e.sources) ? e.sources : []);
      for (const k of [e.id, e.slug].filter(Boolean).map((x) => String(x).toLowerCase())) {
        const mapped = sourcesById[k];
        if (Array.isArray(mapped)) for (const s of mapped) if (typeof s === "string" && s.trim()) merged.add(s.trim());
      }
      if (merged.size) e.sources = [...merged];
    }
  }

  const [themesCss, wire] = await Promise.all([readThemesCss(rendererDir), loadWireframes(rendererDir)]);
  const html = renderGalleryHome({ entries, title: siteTitle, themesCss, wire, presetsById, domains, categoryGroups, showFeatured, defaultView, scenarios, spotlight, galleryUpdatedAt });

  const indexPath = join(absOut, "index.html");
  await writeFile(indexPath, html, "utf-8");
  await writeFile(join(absOut, "gallery-index.json"), JSON.stringify(entries, null, 2), "utf-8");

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
