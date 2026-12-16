import { readdir, readFile, writeFile, mkdir, access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { buildSkillHtml } from "./builder.mjs";
import { validateSkillIr } from "./validator.mjs";
import { summarizeSkill } from "./skill-summary.mjs";

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderGalleryHtml(entries, siteTitle) {
  const safeEntries = JSON.stringify(entries).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
  const title = esc(siteTitle);
  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="paper">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} Gallery — 开源 Agent Skills 可视化说明书画廊</title>
  <style>
    :root, [data-theme="archify"] {
      --bg: #0B0E14; --surface: #131823; --subtle: #0F141E; --border: #232C3D; --border-s: #36455E;
      --ink1: #F1F5F9; --ink2: #94A3B8; --ink3: #64748B; --accent: #38BDF8; --accent-soft: rgba(56,189,248,.14);
      --ok: #34D399; --grid: radial-gradient(rgba(56,189,248,.14) 1px, transparent 1px);
    }
    [data-theme="paper"] {
      --bg: #ECEAE4; --surface: #FFFFFF; --subtle: #F4F1EA; --border: #D9D5CB; --border-s: #BDB6A8;
      --ink1: #1A1A1A; --ink2: #55534E; --ink3: #7A776F; --accent: #8A2E1F; --accent-soft: rgba(138,46,31,.1);
      --ok: #2F6B3A; --grid: radial-gradient(#D4CEC2 1px, transparent 1px);
    }
    [data-theme="blueprint"] {
      --bg: #0A192F; --surface: #112240; --subtle: #0D1F3A; --border: #233D66; --border-s: #3A5F94;
      --ink1: #E6F1FF; --ink2: #A8B2D1; --ink3: #7285A8; --accent: #64FFDA; --accent-soft: rgba(100,255,218,.12);
      --ok: #64FFDA; --grid: linear-gradient(rgba(100,255,218,.06) 1px, transparent 1px), linear-gradient(90deg, rgba(100,255,218,.06) 1px, transparent 1px);
    }
    [data-theme="swiss"] {
      --bg: #F8FAFC; --surface: #FFFFFF; --subtle: #F1F5F9; --border: #0F172A; --border-s: #0F172A;
      --ink1: #0F172A; --ink2: #334155; --ink3: #64748B; --accent: #EA580C; --accent-soft: rgba(234,88,12,.1);
      --ok: #15803D; --grid: radial-gradient(#CBD5E1 1px, transparent 1px);
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background-color: var(--bg); background-image: var(--grid); background-size: 22px 22px;
      color: var(--ink1); font-family: "Inter", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
      font-size: 14px; line-height: 1.6; min-height: 100vh;
    }
    .mono { font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; }
    a { color: inherit; text-decoration: none; }
    header {
      position: sticky; top: 0; z-index: 20; background: var(--surface); border-bottom: 1px solid var(--border);
      padding: 12px 24px; display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
    }
    .brand { display: flex; align-items: center; gap: 10px; }
    .logo { width: 30px; height: 30px; border-radius: 6px; background: var(--accent); color: var(--bg); display: grid; place-items: center; font-weight: 800; }
    .themes { display: flex; gap: 4px; background: var(--subtle); border: 1px solid var(--border); padding: 3px; border-radius: 6px; }
    .tbtn { background: none; border: 0; color: var(--ink2); padding: 4px 10px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; }
    .tbtn.active { background: var(--accent); color: var(--bg); }
    main { max-width: 1240px; margin: 0 auto; padding: 32px 20px 64px; }
    .hero { margin-bottom: 26px; display: flex; justify-content: space-between; align-items: flex-end; gap: 18px; flex-wrap: wrap; }
    .hero h1 { font-size: 28px; font-weight: 800; letter-spacing: -0.02em; margin-bottom: 6px; }
    .hero p { color: var(--ink2); max-width: 68ch; }
    .controls { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }
    .pills { display: flex; gap: 6px; flex-wrap: wrap; }
    .pill {
      padding: 6px 12px; border-radius: 6px; border: 1px solid var(--border); background: var(--surface);
      color: var(--ink2); font-size: 12.5px; font-weight: 600; cursor: pointer;
    }
    .pill.active { background: var(--accent); color: var(--bg); border-color: var(--accent); }
    .search {
      padding: 7px 12px; border-radius: 6px; border: 1px solid var(--border); background: var(--surface);
      color: var(--ink1); min-width: 240px; outline: none;
    }
    .search:focus { border-color: var(--accent); }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 18px; }
    .card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 10px; overflow: hidden;
      display: flex; flex-direction: column; transition: border-color 0.15s, transform 0.15s;
    }
    .card:hover { border-color: var(--accent); transform: translateY(-2px); }
    .card-preview { background: var(--subtle); border-bottom: 1px solid var(--border); padding: 10px; }
    .card-preview img { width: 100%; height: auto; display: block; border-radius: 6px; }
    .card-body { padding: 16px; display: flex; flex-direction: column; gap: 9px; flex: 1; }
    .tag { display: inline-block; font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 4px; background: var(--accent-soft); color: var(--accent); }
    .tag-ok { background: rgba(52,211,153,.14); color: var(--ok); }
    .card-foot { margin-top: auto; padding-top: 10px; border-top: 1px dashed var(--border); display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--ink3); }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <div class="logo">P</div>
      <strong>${title}</strong>
      <span class="mono" style="font-size:12px;color:var(--ink3);">Static Skill Atlas</span>
    </div>
    <div class="themes">
      <button class="tbtn" data-t="archify">深空夜航</button>
      <button class="tbtn active" data-t="paper">暖纸期刊</button>
      <button class="tbtn" data-t="blueprint">工程蓝图</button>
      <button class="tbtn" data-t="swiss">瑞士极简</button>
    </div>
  </header>

  <main>
    <section class="hero">
      <div>
        <h1>${title} · Agent Skills 可视化说明书画廊</h1>
        <p>每个页面均由 <code>skill-ir.json</code> 经零依赖确定性引擎编译而成：统一 IPO 流转、5 标签页零删减架构、4 套视觉主题瞬切、离线双击即开。</p>
      </div>
      <div class="mono" style="font-size:12px;color:var(--accent);">npx paintskills scan &amp;&amp; validate &amp;&amp; build</div>
    </section>

    <div class="controls">
      <div class="pills" id="topoPills">
        <button class="pill active" data-topo="all">全部拓扑</button>
        <button class="pill" data-topo="router">Router 路由分流</button>
        <button class="pill" data-topo="pipeline">Pipeline 流水线</button>
        <button class="pill" data-topo="filter">Filter 滤镜栈</button>
        <button class="pill" data-topo="loop">Loop 乒乓循环</button>
      </div>
      <input class="search" id="searchBox" type="search" placeholder="搜索 Skill 名称、标签或规则..." />
    </div>

    <div class="grid" id="galleryGrid"></div>
  </main>

  <script>
    const ENTRIES = ${safeEntries};
    let activeTopo = "all";
    let query = "";

    function esc(s) { return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

    function renderGrid() {
      const q = query.trim().toLowerCase();
      const items = ENTRIES.filter((e) => {
        const mt = activeTopo === "all" || e.topology === activeTopo;
        const mq = !q || (e.name + e.slug + e.tagline + e.topology).toLowerCase().includes(q);
        return mt && mq;
      });
      document.getElementById("galleryGrid").innerHTML = items.map((e) => \`
        <a class="card" href="./\${esc(e.id)}/index.html">
          <div class="card-preview"><img src="./\${esc(e.id)}/card.svg" alt="\${esc(e.name)} preview card" loading="lazy" /></div>
          <div class="card-body">
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <span class="tag mono">\${esc(e.topology.toUpperCase())}</span>
              <span class="tag mono">\${esc(e.slug)}</span>
              \${e.hasLiveCase ? '<span class="tag tag-ok">含实战表现</span>' : '<span class="tag">省Token默认</span>'}
            </div>
            <h2 style="font-size:16px;">\${esc(e.name)}</h2>
            <p style="font-size:13px;color:var(--ink2);">\${esc(e.tagline)}</p>
            <div class="card-foot">
              <span class="mono">\${e.nodes} 节点 · \${e.rules} 条规则 · \${e.tokensFull} tok</span>
              <span style="color:var(--accent);font-weight:700;">打开交互页 ›</span>
            </div>
          </div>
        </a>
      \`).join("") || '<p style="color:var(--ink3);">没有匹配的 Skill 案例。</p>';
    }

    document.querySelectorAll(".tbtn").forEach((b) => b.addEventListener("click", () => {
      document.documentElement.setAttribute("data-theme", b.dataset.t);
      document.querySelectorAll(".tbtn").forEach((x) => x.classList.toggle("active", x === b));
    }));
    document.querySelectorAll("[data-topo]").forEach((b) => b.addEventListener("click", () => {
      activeTopo = b.dataset.topo;
      document.querySelectorAll("[data-topo]").forEach((x) => x.classList.toggle("active", x === b));
      renderGrid();
    }));
    document.getElementById("searchBox").addEventListener("input", (e) => { query = e.target.value; renderGrid(); });

    renderGrid();
  </script>
</body>
</html>`;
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
 * for the new home page (T2.4a reads it). The nine v1.0 entry fields keep their exact
 * names and values; everything below is additive only.
 *
 * @param {string} examplesDir directory of sample folders (each with skill-ir.json)
 * @param {string} outDir output site directory
 * @param {object} [options]
 * @param {string} [options.title="PaintSkills"] site title used by <title>/brand/h1
 * @param {string} [options.assetsMode="external"] default build mode for every skill
 *   (contract 01 §2 puts the gallery on external); "inline"/"auto" pass through to
 *   buildSkillHtml. Any other option property is forwarded to every buildSkillHtml call.
 */
export async function buildGallery(examplesDir, outDir, options = {}) {
  const siteTitle = typeof options.title === "string" && options.title.trim() ? options.title : "PaintSkills";
  const assetsMode = options.assetsMode === undefined ? "external" : options.assetsMode;
  const { title: _optTitle, assetsMode: _optAssetsMode, ...buildPassthrough } = options;

  const absExamples = resolve(examplesDir);
  const absOut = resolve(outDir);
  await mkdir(absOut, { recursive: true });

  const dirents = await readdir(absExamples, { withFileTypes: true });
  const folders = dirents.filter((d) => d.isDirectory()).map((d) => d.name).sort();

  const entries = [];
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
      // ---- 既有字段：名字与取值一个都不能变（旧首页仍在读）----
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
    });
  }

  const indexPath = join(absOut, "index.html");
  await writeFile(indexPath, renderGalleryHtml(entries, siteTitle), "utf-8");
  await writeFile(join(absOut, "gallery-index.json"), JSON.stringify(entries, null, 2), "utf-8");

  return { outDir: absOut, indexPath, count: entries.length, entries, title: siteTitle, assetsMode };
}
