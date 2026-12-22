import { readdir, readFile, writeFile, mkdir, access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSkillHtml } from "./builder.mjs";
import { validateSkillIr } from "./validator.mjs";
import { summarizeSkill } from "./skill-summary.mjs";
import { renderGalleryHome, readThemesCss, loadWireframes, safeHeroSrc } from "./gallery-home.mjs";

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
 */
export async function buildGallery(examplesDir, outDir, options = {}) {
  const siteTitle = typeof options.title === "string" && options.title.trim() ? options.title : "PaintSkills";
  const assetsMode = options.assetsMode === undefined ? "external" : options.assetsMode;
  const domains = Array.isArray(options.domains) ? options.domains : [];
  const defaultDomain = typeof options.defaultDomain === "string" && options.defaultDomain.trim() ? options.defaultDomain.trim() : "";
  const { title: _optTitle, assetsMode: _optAssetsMode, domains: _optDomains, defaultDomain: _optDefaultDomain, ...buildPassthrough } = options;
  const rendererDir = resolve(typeof options.rendererDir === "string" ? options.rendererDir : DEFAULT_RENDERER_DIR);

  const absExamples = resolve(examplesDir);
  const absOut = resolve(outDir);
  await mkdir(absOut, { recursive: true });

  const dirents = await readdir(absExamples, { withFileTypes: true });
  const folders = dirents.filter((d) => d.isDirectory()).map((d) => d.name).sort();

  const entries = [];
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

    const itemOutDir = join(absOut, dirName);
    const result = await buildSkillHtml({
      ...buildPassthrough,
      irPath,
      snippetsPath,
      casePath,
      outPath: join(itemOutDir, "index.html"),
      cardPath: join(itemOutDir, "card.svg"),
      homeHref: "../index.html",
      assetsMode,
    });

    // 外置模式下 builder 返回的 payloadLiveCase 是路径改写后的那份：heroThumb 因此是
    // 相对详情页的 ./assets/… （data: URI 原样）；内联模式就是解析出的原对象。
    const builtLiveCase = result.payloadLiveCase ?? liveCase;
    const summary = summarizeSkill(ir, liveCase);
    const meta = ir.meta || {};
    const verdict = ir.verdict || null;
    const hero = builtLiveCase?.hero_preview || null;

    entries.push({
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
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      summary: meta.summary ?? null,
      snapshotDate: meta.snapshot_date ?? null,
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
      // ---- T2.4a 新增（只增不改）----
      // 一句话人话说明；首页按 lead → summary → tagline 取第一个有的。
      lead: typeof ir.overview?.lead === "string" ? ir.overview.lead : null,
      // 封面图相对画廊首页的地址，过了与详情页同一把 URL 锁；没过或没有就是 null。
      heroSrc: safeHeroSrc(hero?.thumb, dirName) || null,
    });
    presetsById[dirName] = ir.presets && Array.isArray(ir.presets.items) ? ir.presets : null;
  }

  const [themesCss, wire] = await Promise.all([readThemesCss(rendererDir), loadWireframes(rendererDir)]);
  const html = renderGalleryHome({ entries, title: siteTitle, themesCss, wire, presetsById, domains });

  const indexPath = join(absOut, "index.html");
  await writeFile(indexPath, html, "utf-8");
  await writeFile(join(absOut, "gallery-index.json"), JSON.stringify(entries, null, 2), "utf-8");

  return { outDir: absOut, indexPath, count: entries.length, entries, title: siteTitle, assetsMode };
}
