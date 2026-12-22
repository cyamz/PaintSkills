// Gallery home page (T2.4a).
//
// The home page is put together here on the Node side: structure, styles and script are all
// inline, the entries ride along as one JSON literal, and nothing is fetched when the page opens.
// The four themes' tokens and base rules come from renderer/themes.css, read as text at build
// time; every selector written here carries the gh- prefix and uses those tokens only.
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const HERE = dirname(fileURLToPath(import.meta.url));

// ---- labels (one source of truth: the page gets them as a JSON literal) ----
export const THEME_KEY = "paintskills_theme";
export const THEMES = ["paper", "archify", "blueprint", "swiss"];
export const ARCHETYPE_LABEL = {
  taste_filter: "审美滤镜", template_pack: "多模板库", skill_suite: "套件总纲", media_gen: "图像视频生成",
  audit_critique: "评审诊断", tool_bridge: "工具流桥接", facilitator: "访谈引导",
};
export const DOMAIN_LABEL = {
  design: "设计审美", video: "视频剪辑", tools: "工具与开发", other: "其他",
};
export const CATEGORY_DOMAIN = {
  taste: "design", web: "design", mobile: "design", systems: "design", typecolor: "design",
  brand: "design", print: "design", image: "design", motion: "design", critique: "design",
  video: "video",
  tools: "tools", coding: "tools", data: "tools", workflow: "tools", writing: "tools", automation: "tools",
  other: "other",
};
export const CATEGORY_LABEL = {
  taste: "品味与原则", web: "网页落地页", mobile: "移动端", systems: "界面系统", typecolor: "字体色彩",
  brand: "品牌 Logo", print: "海报图文", image: "图像空间", motion: "动效演示", critique: "评审重构",
  tools: "工具流", coding: "开发工程", data: "数据", workflow: "工作流", writing: "写作",
  automation: "自动化", other: "其他",
};
export const TOPOLOGY_LABEL = { router: "Router 路由分流", pipeline: "Pipeline 流水线", filter: "Filter 滤镜栈", loop: "Loop 乒乓循环" };
export const SETUP_LABEL = { zero_dep: "零依赖", local_script: "需脚本", script_or_browser: "需浏览器", external_service: "需外部服务" };
export const TOKEN_LABEL = { light: "轻", medium: "中", heavy: "重" };
export const RIGOR_LABEL = { principles_only: "仅原则", structured_rules: "硬规则", script_checked: "机检脚本", verified_loop: "自检闭环" };
export const SETUP_RANK = { zero_dep: 0, local_script: 1, script_or_browser: 2, external_service: 3 };
export const SORT_LABEL = { default: "默认", tokensAsc: "Token 轻→重", tokensDesc: "Token 重→轻", rulesDesc: "规则多→少", zeroFirst: "零依赖优先" };
// Rank of each token tier on the three-step meter.
export const TOKEN_RANK = { light: 1, medium: 2, heavy: 3 };

const HEX = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()) : []);
function pick(table, key) {
  return typeof key === "string" && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : "";
}

export function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// Same lock as the detail pages, for a picture address: empty, control characters, quotes / angle
// brackets / backticks, a leading slash or backslash and every scheme are refused, not repaired.
// A data:image/ URI is kept as it is; anything else must be a path relative to the skill's own
// page, and is returned relative to the gallery instead (./<skill>/<path>).
export function safeHeroSrc(thumb, skillId) {
  if (typeof thumb !== "string" || typeof skillId !== "string" || !skillId) return "";
  const u = thumb.trim();
  if (!u || u.length > 2000 || /[\u0000-\u001f\u007f]/.test(u) || /["<>`]/.test(u)) return "";
  if (/^data:image\//i.test(u)) return u;
  if (/^[\\/]/.test(u) || /^[a-z][a-z0-9+.-]*:/i.test(u)) return "";
  const parts = u.replace(/^\.\//, "").split("/");
  if (parts.some((p) => !p || p === "..")) return "";
  return `./${[encodeURIComponent(skillId), ...parts.map(encodeURIComponent)].join("/")}`;
}

export async function readThemesCss(rendererDir) {
  return readFile(resolve(rendererDir, "themes.css"), "utf-8");
}

// The layout thumbnails on featured cards are the presets module's own wireframes, so the drawing
// has one source of truth. That module is a classic script that only needs a `window` to register
// on; when it is missing or unusable the gallery simply draws no wireframes.
export async function loadWireframes(rendererDir) {
  try {
    const src = await readFile(resolve(rendererDir, "presets.js"), "utf-8");
    const win = { navigator: {} };
    vm.runInNewContext(`(function (window) {\n${src}\n})`, { window: win }, { filename: "presets.js" })(win);
    const fn = win.PaintPresets && win.PaintPresets.wireframeSvg;
    if (typeof fn !== "function") return null;
    return (id) => {
      try {
        const out = fn(id);
        return typeof out === "string" ? out : "";
      } catch {
        return "";
      }
    };
  } catch {
    return null;
  }
}

// ---- featured cards ----

// The neutral picture that sits behind a cover and stays when the cover is transparent or fails.
// One plain string with no quotes but double ones: the page script embeds it too.
const FRAME = '<svg class="gh-frame" viewBox="0 0 160 100" aria-hidden="true" focusable="false">' +
  '<rect x="8" y="8" width="144" height="84" rx="4" fill="none" stroke="currentColor" stroke-opacity=".45" stroke-width="1.4"/>' +
  '<rect x="18" y="20" width="46" height="7" rx="2" fill="currentColor" fill-opacity=".55"/>' +
  '<rect x="18" y="34" width="94" height="4" rx="2" fill="currentColor" fill-opacity=".28"/>' +
  '<rect x="18" y="43" width="80" height="4" rx="2" fill="currentColor" fill-opacity=".28"/>' +
  '<rect x="18" y="58" width="30" height="11" rx="2" fill="currentColor" fill-opacity=".75"/>' +
  '<rect x="112" y="20" width="30" height="49" rx="2" fill="currentColor" fill-opacity=".14"/>' +
  "</svg>";

function neutralFrame(cls) {
  return FRAME.replace('class="gh-frame"', `class="${cls}"`);
}

// Two palettes side by side, each a stack of its colour bands: on a card barely 240px wide a
// third column would leave no room for the palette's name.
function paletteBoard(items) {
  const cols = items.slice(0, 2).map((item) => {
    const hex = list(item && item.swatches).map((h) => h.trim()).filter((h) => HEX.test(h)).slice(0, 5);
    if (!hex.length) return "";
    return `<div class="gh-pal"><div class="gh-pal-bands">${hex.map((h) => `<i style="background:${h}"></i>`).join("")}</div><span class="gh-pal-name">${esc(str(item.name))}</span></div>`;
  }).filter(Boolean);
  return cols.length ? `<div class="gh-pals" aria-hidden="true">${cols.join("")}</div>` : "";
}

function wireTiles(items, wire) {
  if (!wire) return "";
  const tiles = items.map((item) => ({ svg: wire(item && item.wireframe), name: str(item && item.name) }))
    .filter((t) => t.svg).slice(0, 3);
  return tiles.length
    ? `<div class="gh-wires" aria-hidden="true">${tiles.map((t) => `<span class="gh-wire"${t.name ? ` title="${esc(t.name)}"` : ""}>${t.svg.replace(' class="pz-wire-svg"', ' class="gh-wire-svg"')}</span>`).join("")}</div>`
    : "";
}

// Four commands in a 2 × 2 grid: a third row would not fit the card's 16:9 frame.
function commandTiles(items) {
  const tiles = items.slice(0, 8).map((item) => {
    const cmd = str(item && item.command);
    return cmd ? { cmd, name: str(item && item.name) } : null;
  }).filter(Boolean).slice(0, 4);
  return tiles.length ? `<div class="gh-cmds" aria-hidden="true">${tiles.map((t) => `<span class="gh-cmd"><code>${esc(t.cmd)}</code><em>${esc(t.name)}</em></span>`).join("")}</div>` : "";
}

// An inline image, or a path under the gallery: one folder per segment, never up a level. This is the
// builder's rule (safeHeroSrc) applied to its output, so the two ends refuse the same addresses.
function underGallery(u) {
  if (/^data:image\//i.test(u)) return true;
  return /^\.\/[^\s:]+$/.test(u) && !u.split("/").slice(1).some((p) => !p || p === "..");
}

// A cover address is only ever what safeHeroSrc produced. It is checked again here, so that a page
// assembled from hand-edited entries cannot turn one into an image source.
function isCoverSrc(u) {
  return typeof u === "string" && u.length > 0 && u.length <= 2000 && !/[\u0000-\u001f\u007f"<>`]/.test(u) && underGallery(u);
}

// The visual of a featured card: "" when the skill has nothing real to show (never card.svg).
export function featuredArt(entry, presets, wire) {
  if (isCoverSrc(entry.heroSrc)) {
    return neutralFrame("gh-frame") + `<img src="${esc(entry.heroSrc)}" alt="${esc(str(entry.name))} 实战案例封面" loading="lazy" decoding="async">`;
  }
  const items = presets && Array.isArray(presets.items) ? presets.items.filter(Boolean) : [];
  if (!items.length) return "";
  if (presets.kind === "theme_swatches") return paletteBoard(items);
  if (presets.kind === "subskill_matrix") return commandTiles(items);
  if (presets.kind === "layout_wireframe") return wireTiles(items, wire);
  return "";
}

// Covers first, then catalogue order. At most `max`; fewer qualify, fewer are shown.
export function pickFeatured(entries, presetsById, wire, max = 4) {
  return entries
    .map((entry) => ({ entry, art: featuredArt(entry, presetsById && presetsById[entry.id], wire) }))
    .filter((x) => x.art)
    .sort((a, b) => (isCoverSrc(a.entry.heroSrc) ? 0 : 1) - (isCoverSrc(b.entry.heroSrc) ? 0 : 1))
    .slice(0, max);
}

export function detailHref(skillId, hash = "") {
  return `./${encodeURIComponent(skillId)}/index.html${hash}`;
}
export function templatesHref(skillId) {
  return `./${encodeURIComponent(skillId)}/templates.html`;
}

export function featuredCardHtml(entry, art) {
  const badge = pick(ARCHETYPE_LABEL, entry.archetype);
  const line = str(entry.verdictHighlight) || str(entry.heroSummary) || str(entry.lead) || str(entry.summary) || str(entry.tagline);
  const href = detailHref(entry.id);
  return `<a class="gh-feat" href="${href}">
        <div class="gh-feat-art">${art}</div>
        <div class="gh-feat-body">
          <div class="gh-feat-head"><span class="gh-feat-name">${esc(entry.name)}</span>${badge ? `<span class="gh-badge">${esc(badge)}</span>` : ""}</div>
          <p class="gh-feat-line">${esc(line)}</p>
          <span class="gh-feat-go">看说明书 <span aria-hidden="true">›</span></span>
        </div>
      </a>`;
}

// ---- counts ----

function countBy(entries, keyOf, table) {
  const out = Object.create(null);
  for (const e of entries) {
    const k = keyOf(e);
    if (k && Object.prototype.hasOwnProperty.call(table, k)) out[k] = (out[k] || 0) + 1;
  }
  return Object.keys(table).filter((k) => out[k]).map((k) => ({ id: k, label: table[k], count: out[k] }));
}

export function domainOf(entry, defaultDomain = "") {
  const explicit = str(entry?.domain);
  if (explicit) return explicit;
  const cat = str(entry?.category);
  if (cat && Object.prototype.hasOwnProperty.call(CATEGORY_DOMAIN, cat)) return CATEGORY_DOMAIN[cat];
  return str(defaultDomain);
}
export function domainCounts(entries, declared = []) {
  const counts = Object.create(null);
  for (const e of entries) {
    const d = str(e?.domain);
    if (d) counts[d] = (counts[d] || 0) + 1;
  }
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(declared) ? declared : []) {
    const id = str(typeof item === "string" ? item : item?.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      label: str(typeof item === "object" ? item?.label : "") || pick(DOMAIN_LABEL, id) || id,
      desc: str(typeof item === "object" ? item?.desc : ""),
      count: counts[id] || 0,
    });
  }
  for (const id of Object.keys(DOMAIN_LABEL)) {
    if (counts[id] && !seen.has(id)) {
      seen.add(id);
      out.push({ id, label: DOMAIN_LABEL[id], desc: "", count: counts[id] });
    }
  }
  for (const id of Object.keys(counts)) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push({ id, label: pick(DOMAIN_LABEL, id) || id, desc: "", count: counts[id] });
    }
  }
  return out;
}
/** Categories with at least one skill, in CATEGORY_LABEL order. */
export function categoryCounts(entries) {
  return countBy(entries, (e) => e.category, CATEGORY_LABEL);
}
export function archetypeCounts(entries) {
  return countBy(entries, (e) => e.archetype, ARCHETYPE_LABEL);
}
export function topologyCounts(entries) {
  return countBy(entries, (e) => e.topology, TOPOLOGY_LABEL);
}

const hasCases = (e) => Boolean(e.hasLiveCase) && Number(e.caseCount) > 0;
const hasPresets = (e) => Number(e.presetCount) > 0;
const isZeroDep = (e) => e.verdict?.setup === "zero_dep";

export function statsOf(entries) {
  return {
    total: entries.length,
    cases: entries.filter(hasCases).length,
    presets: entries.filter(hasPresets).length,
    fields: categoryCounts(entries).length,
  };
}

// ---- page ----

const LOGO_SVG = `<svg width="17" height="17" viewBox="0 0 18 18" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="6" height="6" rx="1.2" fill="currentColor" />
            <rect x="10" y="2" width="6" height="6" rx="1.2" stroke="currentColor" stroke-width="1.6" />
            <rect x="2" y="10" width="6" height="6" rx="1.2" stroke="currentColor" stroke-width="1.6" />
            <circle cx="13" cy="13" r="3" fill="currentColor" />
          </svg>`;
// The dots name the themes by their own accent colour, as the theme switcher on the detail pages does.
const THEME_DOT = { paper: "#8A2E1F", archify: "#38BDF8", blueprint: "#64FFDA", swiss: "#EA580C" };
const THEME_NAME = { paper: "暖纸期刊", archify: "深空夜航", blueprint: "工程蓝图", swiss: "瑞士极简" };

const CSS = String.raw`
/* ---- Gallery home (T2.4a): gh- prefixed, themes.css tokens only ---- */
.gh-sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.gh-skip { position: absolute; left: 12px; top: -48px; z-index: 60; padding: 6px 10px; border-radius: var(--radius-sm); background: var(--ink-1); color: var(--bg-surface); font-size: 12.5px; font-weight: 600; }
.gh-skip:focus { top: 8px; }
/* A short gallery still ends with its footer at the foot of the window. */
body.gh { display: flex; flex-direction: column; min-height: 100vh; min-height: 100svh; }
:where(.gh) a { color: inherit; text-decoration: none; }

.gh-header { position: sticky; top: 0; z-index: 40; background: var(--bg-glass); border-bottom: var(--border-w) solid var(--border); }
.gh-header-in { max-width: 1420px; margin: 0 auto; padding: 10px 20px; display: flex; align-items: center; justify-content: space-between; gap: 10px 18px; flex-wrap: wrap; }
.gh-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
.gh-logo { width: 30px; height: 30px; border-radius: var(--radius-sm); background: var(--accent); color: var(--bg-canvas); display: grid; place-items: center; flex-shrink: 0; }
.gh-brand strong { font-size: 15px; font-weight: 800; letter-spacing: -0.02em; }
.gh-brand-sub { font-size: 12px; color: var(--ink-2); }
.gh-search { display: flex; align-items: center; gap: 8px; flex: 0 1 380px; min-width: 200px; height: 34px; padding: 0 10px; border: var(--border-w) solid var(--border); border-radius: var(--radius-sm); background: var(--bg-surface); color: var(--ink-2); transition: border-color 0.15s; }
.gh-search:focus-within { border-color: var(--accent-border); }
.gh-search input { flex: 1; min-width: 0; height: 100%; border: 0; background: none; color: var(--ink-1); font: inherit; outline: none; }
.gh-search input::-webkit-search-cancel-button { -webkit-appearance: none; }
.gh-search-ic { flex-shrink: 0; }
.gh-kbd { flex-shrink: 0; min-width: 18px; text-align: center; font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 11px; line-height: 16px; border: 1px solid var(--border-strong); border-bottom-width: 2px; border-radius: var(--radius-sm); color: var(--ink-3); }
.gh-themes { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; padding: 3px; border: var(--border-w) solid var(--border); border-radius: var(--radius-sm); background: var(--bg-subtle); }
.gh-theme { display: inline-flex; align-items: center; gap: 5px; padding: 4px 9px; border-radius: calc(var(--radius-sm) - 1px); font-size: 11.5px; font-weight: 600; color: var(--ink-2); white-space: nowrap; transition: color 0.15s, background-color 0.15s; }
.gh-theme:not(.is-on):hover { color: var(--ink-1); }
.gh-theme.is-on { background: var(--ink-1); color: var(--bg-surface); }
.gh-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; flex-shrink: 0; }

.gh-app { flex: 1 0 auto; box-sizing: border-box; max-width: 1420px; margin: 0 auto; padding: 20px 20px 44px; display: grid; grid-template-columns: 216px minmax(0, 1fr); gap: 28px; align-items: start; background-image: var(--grid-bg); background-size: var(--grid-size); }
.gh-app.is-nav-collapsed, .gh-app.gh-no-nav { grid-template-columns: minmax(0, 1fr); }
.gh-app.is-nav-collapsed .gh-side { display: none; }
.gh-side { position: sticky; top: 70px; max-height: calc(100vh - 90px); overflow: auto; }
.gh-side-in { padding: 10px; border: var(--border-w) solid var(--border); border-radius: var(--radius-card); background: var(--bg-surface); box-shadow: var(--shadow-card); }
.gh-side-head { padding: 2px 8px 8px; font-size: 12px; font-weight: 700; letter-spacing: 0.04em; color: var(--ink-2); }
.gh-nav { display: flex; flex-direction: column; gap: 2px; }
.gh-nav-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding: 6px 8px; border-radius: var(--radius-sm); text-align: left; font-size: 12.5px; color: var(--ink-2); transition: background-color 0.12s, color 0.12s; }
.gh-nav-item:not(.is-on):hover { background: var(--bg-subtle); color: var(--ink-1); }
.gh-nav-item.is-on { background: var(--ink-1); color: var(--bg-surface); }
.gh-n { font-family: "JetBrains Mono", ui-monospace, monospace; font-variant-numeric: tabular-nums; font-size: 11px; color: var(--ink-3); }
.gh-nav-item.is-on .gh-n, .gh-pill.is-on .gh-n, .gh-btn.is-on .gh-n { color: inherit; opacity: 0.85; }

.gh-main { min-width: 0; display: flex; flex-direction: column; gap: 22px; }
.gh-hero { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 16px 28px; align-items: end; padding: 18px 20px; border: var(--border-w) solid var(--border); border-radius: var(--radius-card); background: var(--bg-surface); box-shadow: var(--shadow-card); }
.gh-hero h1 { font-size: 24px; line-height: 1.25; font-weight: 800; letter-spacing: -0.02em; margin-bottom: 6px; }
.gh-hero p { max-width: 62ch; color: var(--ink-2); }
.gh-stats { display: grid; grid-template-columns: repeat(4, minmax(72px, auto)); }
.gh-stat { padding: 0 16px; border-left: 1px solid var(--border); }
.gh-stat:first-child { padding-left: 0; border-left: 0; }
.gh-stat:last-child { padding-right: 0; }
.gh-stat dt { font-size: 11.5px; color: var(--ink-2); white-space: nowrap; }
.gh-stat dd { font-size: 26px; line-height: 1.15; font-weight: 800; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }

.gh-domains { display: grid; gap: 8px; padding: 12px 16px; border: var(--border-w) solid var(--border); border-radius: var(--radius-card); background: var(--bg-surface); box-shadow: var(--shadow-card); }
.gh-domain-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.gh-domain-head { font-size: 12px; font-weight: 700; letter-spacing: 0.04em; color: var(--ink-2); margin-right: 4px; }
.gh-domain-btn { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border: var(--border-w) solid var(--border); border-radius: var(--radius-sm); background: var(--bg-subtle); color: var(--ink-2); font-size: 12.5px; font-weight: 700; white-space: nowrap; transition: border-color 0.15s, background-color 0.15s, color 0.15s; }
.gh-domain-btn:not(.is-on):hover { border-color: var(--accent-border); color: var(--ink-1); }
.gh-domain-btn.is-on { background: var(--ink-1); border-color: var(--ink-1); color: var(--bg-surface); }
.gh-domain-btn.is-on .gh-n { color: inherit; opacity: 0.85; }
.gh-domain-btn.is-soon { border-style: dashed; opacity: 0.88; }
.gh-domain-desc { font-size: 12.5px; color: var(--ink-2); line-height: 1.5; }

.gh-sec { display: flex; align-items: center; gap: 9px; font-size: 15px; font-weight: 700; letter-spacing: -0.01em; }
.gh-sec-no { width: 24px; height: 24px; border-radius: 50%; background: var(--accent-soft); border: 1px solid var(--accent-border); color: var(--accent-ink); font-family: "JetBrains Mono", monospace; font-size: 11.5px; font-weight: 700; display: grid; place-items: center; }

.gh-featured { display: grid; gap: 12px; }
.gh-feat-grid { display: grid; gap: 14px; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.gh-feat-grid[data-n="1"] { grid-template-columns: minmax(0, 380px); }
.gh-feat-grid[data-n="2"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.gh-feat-grid[data-n="3"] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.gh-feat { display: grid; grid-template-rows: auto 1fr; overflow: hidden; border: var(--border-w) solid var(--border); border-radius: var(--radius-card); background: var(--bg-surface); box-shadow: var(--shadow-card); transition: border-color 0.15s, transform 0.15s; }
.gh-feat:hover, .gh-feat:focus-visible { border-color: var(--accent-border); transform: translateY(-1px); }
.gh-feat-art { position: relative; aspect-ratio: 16 / 9; max-height: 200px; overflow: hidden; border-bottom: 1px solid var(--border); background: var(--bg-subtle); }
.gh-feat-art > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.gh-frame { position: absolute; left: 14%; top: 12%; width: 72%; height: 76%; color: var(--ink-2); }
.gh-feat-body { padding: 12px 14px 13px; display: grid; gap: 6px; align-content: start; }
.gh-feat-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.gh-feat-name { font-size: 14.5px; font-weight: 700; letter-spacing: -0.01em; }
.gh-feat-line { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 12.5px; line-height: 1.55; color: var(--ink-2); }
.gh-feat-go { font-size: 12.5px; font-weight: 600; color: var(--accent-ink); }
.gh-badge { display: inline-flex; align-items: center; padding: 2px 7px; border-radius: var(--radius-sm); border: 1px solid var(--accent-border); background: var(--accent-soft); color: var(--accent-ink); font-size: 11px; font-weight: 600; white-space: nowrap; }

.gh-pals, .gh-wires { position: absolute; inset: 12px; display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); }
.gh-pal { display: grid; grid-template-rows: minmax(0, 1fr) auto; gap: 6px; min-width: 0; }
.gh-pal-bands { display: grid; grid-template-rows: repeat(auto-fit, minmax(0, 1fr)); overflow: hidden; border: 1px solid var(--border); border-radius: var(--radius-sm); }
.gh-pal-bands i { display: block; }
.gh-pal-name { font-size: 11.5px; color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gh-wire { min-width: 0; padding: 4px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg-surface); }
.gh-wire-svg { display: block; width: 100%; height: 100%; color: var(--ink-1); }
.gh-cmds { position: absolute; inset: 12px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-content: center; }
.gh-cmd { display: grid; gap: 1px; min-width: 0; padding: 7px 9px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg-surface); }
.gh-cmd code { padding: 0; border: 0; background: none; font-size: 11px; color: var(--accent-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gh-cmd em { font-style: normal; font-size: 11.5px; color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.gh-index { display: grid; gap: 12px; }
.gh-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.gh-tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.gh-btn { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border: var(--border-w) solid var(--border); border-radius: var(--radius-sm); background: var(--bg-surface); color: var(--ink-1); font-size: 12.5px; font-weight: 600; white-space: nowrap; transition: border-color 0.15s, background-color 0.15s, color 0.15s; }
.gh-btn:not(.is-on):hover { border-color: var(--accent-border); }
.gh-btn.is-on { background: var(--ink-1); border-color: var(--ink-1); color: var(--bg-surface); }
.gh-btn b { font-weight: 700; color: var(--accent-ink); }
.gh-btn.is-on b { color: inherit; }
.gh-views { display: flex; overflow: hidden; border: var(--border-w) solid var(--border); border-radius: var(--radius-sm); }
.gh-views .gh-btn { border: 0; border-radius: 0; }
.gh-views .gh-btn + .gh-btn { border-left: 1px solid var(--border); }
.gh-filters { display: flex; align-items: center; gap: 8px 14px; flex-wrap: wrap; }
.gh-pills { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.gh-pill { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border: var(--border-w) solid var(--border); border-radius: var(--radius-sm); background: var(--bg-subtle); color: var(--ink-2); font-size: 12px; font-weight: 600; white-space: nowrap; transition: border-color 0.15s, background-color 0.15s, color 0.15s; }
.gh-pill:not(.is-on):hover { border-color: var(--border-strong); color: var(--ink-1); }
.gh-pill.is-on { background: var(--ink-1); border-color: var(--ink-1); color: var(--bg-surface); }
.gh-panel { padding: 10px 12px; border: var(--border-w) solid var(--border); border-radius: var(--radius-card); background: var(--bg-surface); }
.gh-count { font-size: 12px; color: var(--ink-2); font-variant-numeric: tabular-nums; }

.gh-list { list-style: none; overflow: hidden; border: var(--border-w) solid var(--border); border-radius: var(--radius-card); background: var(--bg-surface); box-shadow: var(--shadow-card); }
.gh-row { display: grid; grid-template-columns: minmax(0, 1fr) max-content; grid-template-areas: "head end" "text text" "metrics metrics"; gap: 4px 14px; align-items: start; padding: 12px 14px; cursor: pointer; content-visibility: auto; contain-intrinsic-size: auto 92px; transition: background-color 0.12s; }
.gh-row:hover { background: var(--bg-subtle); }
.gh-row + .gh-row { border-top: 1px solid var(--border); }
.gh-row-head { grid-area: head; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.gh-row-name { font-size: 14px; font-weight: 700; letter-spacing: -0.01em; }
.gh-row:hover .gh-row-name { color: var(--accent-ink); }
.gh-row-text { grid-area: text; min-width: 0; }
.gh-lead { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 12.5px; line-height: 1.55; color: var(--ink-2); }
.gh-hl { display: flex; gap: 6px; margin-top: 2px; min-width: 0; font-size: 12.5px; line-height: 1.5; }
.gh-hl-mark { flex: 0 0 auto; width: 5px; height: 5px; margin-top: 7px; border-radius: 1px; background: var(--accent); }
.gh-hl-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gh-why { margin-top: 2px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--ink-2); }
.gh-row-metrics { grid-area: metrics; display: flex; flex-wrap: wrap; gap: 6px; }
.gh-row-end { grid-area: end; display: flex; align-items: center; gap: 10px; }
.gh-chip { display: inline-flex; align-items: center; gap: 6px; padding: 2px 8px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg-elevated); color: var(--ink-2); font-size: 11.5px; font-weight: 600; white-space: nowrap; transition: border-color 0.15s, color 0.15s; }
.gh-row:hover .gh-chip { background: var(--bg-surface); }
a.gh-chip:hover { border-color: var(--accent); color: var(--accent-ink); }
.gh-meter { display: inline-flex; gap: 2px; }
.gh-meter i { width: 4px; height: 9px; border-radius: 1px; background: var(--border-strong); }
.gh-meter i.is-on { background: var(--accent); }
.gh-topo { display: inline-grid; place-items: center; width: 18px; height: 18px; color: var(--ink-2); }
.gh-topo svg { display: block; }
.gh-open { font-size: 12.5px; font-weight: 600; color: var(--accent-ink); white-space: nowrap; }
.gh-empty { display: grid; gap: 12px; justify-items: center; padding: 36px 20px; color: var(--ink-2); font-size: 13px; }

.gh-list.gh-as-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; overflow: visible; border: 0; border-radius: 0; background: none; box-shadow: none; }
.gh-card { display: grid; grid-template-rows: auto 1fr; overflow: hidden; border: var(--border-w) solid var(--border); border-radius: var(--radius-card); background: var(--bg-surface); box-shadow: var(--shadow-card); content-visibility: auto; contain-intrinsic-size: auto 190px; transition: border-color 0.15s; }
.gh-card:hover { border-color: var(--accent-border); }
.gh-card-art { display: block; position: relative; aspect-ratio: 21 / 9; overflow: hidden; border-bottom: 1px solid var(--border); background: var(--bg-subtle); color: var(--ink-2); }
.gh-card-art img { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; }
.gh-frame-card { position: absolute; left: 19%; top: 14%; width: 62%; height: 72%; pointer-events: none; }
.gh-card-body { padding: 12px 14px 13px; display: grid; gap: 6px; align-content: start; }
.gh-card-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.gh-card-name { font-size: 14.5px; font-weight: 700; letter-spacing: -0.01em; }
.gh-card:hover .gh-card-name { color: var(--accent-ink); }
.gh-card .gh-lead { -webkit-line-clamp: 3; }
.gh-card .gh-hl-text { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.gh-card-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }

.gh-list.gh-as-table { overflow: auto; }
.gh-table-wrap { list-style: none; padding: 0; margin: 0; }
.gh-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.gh-table th, .gh-table td { padding: 9px 12px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: middle; }
.gh-table th { position: sticky; top: 0; background: var(--bg-subtle); color: var(--ink-2); font-size: 11.5px; font-weight: 700; white-space: nowrap; border-bottom-color: var(--border-strong); }
.gh-table tbody tr { cursor: pointer; transition: background-color 0.12s; }
.gh-table tbody tr:hover { background: var(--bg-subtle); }
.gh-table tbody tr:last-child td { border-bottom: 0; }
.gh-td-name { font-weight: 700; white-space: nowrap; }
.gh-td-name a:hover { color: var(--accent-ink); }
.gh-td-num { font-family: "JetBrains Mono", ui-monospace, monospace; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--ink-2); }
.gh-td-hl { max-width: 320px; color: var(--ink-2); line-height: 1.45; }
.gh-td-chips { display: flex; flex-wrap: wrap; gap: 5px; }

.gh-foot { max-width: 1420px; margin: 0 auto; padding: 14px 20px 28px; display: flex; justify-content: space-between; gap: 6px 20px; flex-wrap: wrap; border-top: 1px solid var(--border); font-size: 11.5px; color: var(--ink-3); }

@media (min-width: 1040px) {
  .gh-row { grid-template-columns: minmax(0, 1fr) auto max-content; grid-template-areas: "head metrics end" "text metrics end"; gap: 2px 18px; align-items: center; }
}
@media (max-width: 1180px) {
  .gh-feat-grid:not([data-n="1"]) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .gh-app { grid-template-columns: minmax(0, 1fr); gap: 18px; }
  .gh-side { position: static; max-height: none; }
  .gh-hero { grid-template-columns: minmax(0, 1fr); align-items: start; }
}
@media (max-width: 720px) {
  .gh-header-in { padding: 10px 14px; }
  .gh-app { padding: 16px 14px 36px; }
  .gh-search { flex: 1 1 100%; }
  .gh-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 0; }
  .gh-stat:nth-child(3) { padding-left: 0; border-left: 0; }
  /* [data-n] keeps this rule level with the column templates above and with the 1180px rule, so every
     count turns into one scroller row: a left-over explicit track would squeeze to zero beside it. */
  .gh-feat-grid[data-n] { grid-auto-flow: column; grid-template-columns: none; grid-auto-columns: min(78%, 300px); overflow-x: auto; padding-bottom: 6px; scroll-snap-type: x mandatory; }
  .gh-feat { scroll-snap-align: start; }
  .gh-foot { padding: 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .gh * { transition: none !important; }
}
`;

// The page script. No template literals and no backticks in here: it is kept as raw text.
const SCRIPT = String.raw`
(function () {
  "use strict";
  var L = LABELS;
  var state = { q: "", domain: "all", cat: "all", has: "all", arch: "all", topo: "all", sort: "default", view: "list" };
  var list = document.getElementById("ghList");
  var search = document.getElementById("ghSearch");
  var count = document.getElementById("ghCount");
  var app = document.getElementById("ghApp");
  var navToggle = document.getElementById("ghNavToggle");
  var narrow = window.matchMedia ? window.matchMedia("(max-width: 900px)") : null;
  var timer = 0;
  // The neutral picture behind a card cover; it shows while the cover loads and if it is transparent.
  var FRAME = '${FRAME}';

  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function num(v) { return typeof v === "number" && isFinite(v) ? v : 0; }
  // Only strings are text: a number or an object in a text field prints as nothing, not as junk.
  function text(v) { return typeof v === "string" ? v.trim() : ""; }
  // Tables are keyed by data: an inherited member such as "constructor" is not a label.
  function label(table, key) { return typeof key === "string" && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : ""; }
  function idOf(e) { return String(e && e.id == null ? "" : e.id); }
  // Tag-like fields are joined for the search; whatever shape they arrive in, only strings count.
  function words(v) { return Array.isArray(v) ? v.filter(function (x) { return typeof x === "string"; }).join(" ") : ""; }
  // The cover address is built by the builder behind the URL lock; it is checked again here
  // rather than trusted: only an inline image or a path under the gallery may become a source, and a
  // path climbs no level (one folder per segment), as the builder insists. A single quote passes, as
  // on the detail pages; esc() writes it as an entity.
  function coverOf(e) {
    var u = typeof e.heroSrc === "string" ? e.heroSrc.trim() : "";
    if (!u || u.length > 2000 || /[\x00-\x1f\x7f]/.test(u) || /["\x3c\x3e\x60]/.test(u)) return "";
    if (/^data:image\//i.test(u)) return u;
    return /^\.\/[^\s:]+$/.test(u) && !u.split("/").slice(1).some(function (p) { return !p || p === ".."; }) ? u : "";
  }
  function detail(e, hash) { return "./" + encodeURIComponent(idOf(e)) + "/index.html" + (hash || ""); }
  function templates(e) { return e.hasTemplatesPage ? "./" + encodeURIComponent(idOf(e)) + "/templates.html" : detail(e, "#tab=presets"); }
  function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function topoSvg(topo) {
    var open = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
    if (topo === "router") return open + '<circle cx="3.2" cy="8" r="1.7" fill="currentColor" stroke="none"/><path d="M5 8h2.6M7.6 8 12.4 3.6M7.6 8h4.8M7.6 8l4.8 4.4"/><circle cx="13.3" cy="3.2" r="1.3" fill="currentColor" stroke="none"/><circle cx="13.3" cy="8" r="1.3" fill="currentColor" stroke="none"/><circle cx="13.3" cy="12.8" r="1.3" fill="currentColor" stroke="none"/></svg>';
    if (topo === "pipeline") return open + '<rect x="1.2" y="5.4" width="3.6" height="5.2" rx="1"/><rect x="6.2" y="5.4" width="3.6" height="5.2" rx="1"/><rect x="11.2" y="5.4" width="3.6" height="5.2" rx="1"/><path d="M4.8 8h1.4M9.8 8h1.4"/></svg>';
    if (topo === "filter") return open + '<path d="M2 3.6h12L9.6 9.2v3.6l-3.2 1.4V9.2z"/></svg>';
    if (topo === "loop") return open + '<path d="M13.2 8a5.2 5.2 0 1 1-1.5-3.7"/><path d="M13.4 2.6v2.6h-2.6"/></svg>';
    return "";
  }
  function badge(e) { var t = label(L.arch, e.archetype); return t ? '<span class="gh-badge">' + esc(t) + "</span>" : ""; }
  function leadOf(e) { return text(e.lead) || text(e.summary) || text(e.tagline); }
  function hlHtml(e, extra) {
    var hl = e.verdictHighlight;
    return typeof hl === "string" && hl ? '<p class="gh-hl' + (extra || "") + '"><span class="gh-hl-mark" aria-hidden="true"></span><span class="gh-sr-only">亮点：</span><span class="gh-hl-text">' + esc(hl) + "</span></p>" : "";
  }
  // Why a row answers the search when the typed words are not on the row: the hidden field they
  // matched is named, so a hit never looks arbitrary.
  function whyHtml(e) {
    var shown, hits = [];
    if (!state.q) return "";
    shown = [text(e.name), leadOf(e), text(e.verdictHighlight), label(L.arch, e.archetype)].join("\n").toLowerCase();
    state.q.split(/\s+/).forEach(function (t) {
      var where = [];
      var fromList = function (arr, kind) {
        if (!Array.isArray(arr)) return;
        for (var i = 0; i < arr.length; i++) if (typeof arr[i] === "string" && arr[i].toLowerCase().indexOf(t) >= 0) { where.push(kind + "「" + arr[i] + "」"); break; }
      };
      if (!t || shown.indexOf(t) >= 0 || hits.length >= 2) return;
      fromList(e.tags, "标签");
      fromList(e.caseTags, "实战标签");
      fromList(e.ruleHighlights, "规则");
      [["cat", e.category, "分类"], ["topo", e.topology, "拓扑"]].forEach(function (x) { var l = label(L[x[0]], x[1]); if (l.toLowerCase().indexOf(t) >= 0) where.push(x[2] + "「" + l + "」"); });
      if (text(e.slug).toLowerCase().indexOf(t) >= 0) where.push("标识「" + text(e.slug) + "」");
      if (where.length) hits.push(where[0]);
    });
    return hits.length ? '<p class="gh-why"><span class="gh-sr-only">匹配：</span>' + esc(hits.join(" · ")) + "</p>" : "";
  }
  function chipsHtml(e) {
    var s = "", v = e.verdict || {}, tier = label(L.token, v.tokenCost), setup = label(L.setup, v.setup), rank = num(L.rank[v.tokenCost]), i;
    if (e.hasLiveCase && num(e.caseCount) > 0) s += '<a class="gh-chip" href="' + esc(detail(e, "#tab=case")) + '">含 ' + num(e.caseCount) + " 个实战</a>";
    if (num(e.presetCount) > 0) s += '<a class="gh-chip" href="' + esc(templates(e)) + '">' + num(e.presetCount) + " 套模板</a>";
    if (tier) {
      s += '<span class="gh-chip"><span class="gh-sr-only">Token 量级：</span><span class="gh-meter" aria-hidden="true">';
      for (i = 1; i <= 3; i++) s += '<i class="' + (i <= rank ? "is-on" : "") + '"></i>';
      s += "</span>" + esc(tier) + "</span>";
    } else if (num(e.tokensFull) > 0) {
      s += '<span class="gh-chip">全量 ' + fmt(num(e.tokensFull)) + " tok</span>";
    }
    if (setup) s += '<span class="gh-chip">' + esc(setup) + "</span>";
    return s;
  }
  function rowHtml(e) {
    var d = detail(e), topo = topoSvg(e.topology), lead = leadOf(e);
    return '<li class="gh-row" data-gh-href="' + esc(d) + '">' +
      '<div class="gh-row-head"><a class="gh-row-name" href="' + esc(d) + '">' + esc(text(e.name)) + "</a>" + badge(e) + "</div>" +
      '<div class="gh-row-text">' + (lead ? '<p class="gh-lead">' + esc(lead) + "</p>" : "") + hlHtml(e) + whyHtml(e) + "</div>" +
      '<div class="gh-row-metrics">' + chipsHtml(e) + "</div>" +
      '<div class="gh-row-end">' + (topo ? '<span class="gh-topo" role="img" aria-label="拓扑：' + esc(label(L.topo, e.topology)) + '">' + topo + "</span>" : "") +
      '<a class="gh-open" href="' + esc(d) + '">打开说明书<span aria-hidden="true"> ›</span></a></div></li>';
  }
  function cardHtml(e) {
    var d = detail(e), lead = leadOf(e), cover = coverOf(e);
    return '<li class="gh-card" data-gh-href="' + esc(d) + '">' +
      (cover ? '<a class="gh-card-art" href="' + esc(d) + '" tabindex="-1" aria-hidden="true">' + FRAME.replace("gh-frame", "gh-frame gh-frame-card") + '<img src="' + esc(cover) + '" alt="" loading="lazy" decoding="async"></a>' : "") +
      '<div class="gh-card-body"><div class="gh-card-head"><a class="gh-card-name" href="' + esc(d) + '">' + esc(text(e.name)) + "</a>" + badge(e) + "</div>" +
      (lead ? '<p class="gh-lead">' + esc(lead) + "</p>" : "") + hlHtml(e) + whyHtml(e) +
      '<div class="gh-card-chips">' + chipsHtml(e) + "</div></div></li>";
  }
  function tableHtml(items) {
    var rows = items.map(function (e) {
      var d = detail(e), v = e.verdict || {}, tier = label(L.token, v.tokenCost), setup = label(L.setup, v.setup), rigor = label(L.rigor, v.rigor);
      var tokTxt = num(e.tokensFull) > 0 ? fmt(num(e.tokensFull)) + (tier ? " (" + tier + ")" : "") : (tier || "—");
      var extras = "";
      if (e.hasLiveCase && num(e.caseCount) > 0) extras += '<a class="gh-chip" href="' + esc(detail(e, "#tab=case")) + '">' + num(e.caseCount) + " 实战</a>";
      if (num(e.presetCount) > 0) extras += '<a class="gh-chip" href="' + esc(templates(e)) + '">' + num(e.presetCount) + " 模板</a>";
      var domLbl = label(L.domain || {}, e.domain), catLbl = label(L.cat, e.category);
      var fieldTxt = domLbl && catLbl ? domLbl + " · " + catLbl : (domLbl || catLbl || "—");
      return '<tr data-gh-href="' + esc(d) + '">' +
        '<td class="gh-td-name"><a href="' + esc(d) + '">' + esc(text(e.name)) + "</a></td>" +
        "<td>" + (badge(e) || "—") + "</td>" +
        '<td style="white-space:nowrap">' + esc(fieldTxt) + "</td>" +
        '<td class="gh-td-num">' + esc(tokTxt) + "</td>" +
        '<td class="gh-td-num">' + esc(String(num(e.rules))) + (rigor ? " · " + esc(rigor) : "") + "</td>" +
        '<td style="white-space:nowrap">' + esc(setup || "—") + "</td>" +
        '<td><div class="gh-td-chips">' + (extras || "—") + "</div></td>" +
        '<td class="gh-td-hl">' + esc(text(e.verdictHighlight) || leadOf(e)) + "</td></tr>";
    }).join("");
    return '<li class="gh-table-wrap"><table class="gh-table"><thead><tr><th>技能</th><th>原型</th><th>领域</th><th>全量 Token</th><th>规则 · 严谨度</th><th>门槛</th><th>实战 / 模板</th><th>一句话亮点</th></tr></thead><tbody>' + rows + "</tbody></table></li>";
  }
  function sortItems(items) {
    if (state.sort === "default") return items;
    return items.slice().sort(function (a, b) {
      if (state.sort === "tokensAsc") return num(a.tokensFull) - num(b.tokensFull);
      if (state.sort === "tokensDesc") return num(b.tokensFull) - num(a.tokensFull);
      if (state.sort === "rulesDesc") return num(b.rules) - num(a.rules);
      if (state.sort === "zeroFirst") {
        var ra = a.verdict && Object.prototype.hasOwnProperty.call(L.setupRank, a.verdict.setup) ? L.setupRank[a.verdict.setup] : 9;
        var rb = b.verdict && Object.prototype.hasOwnProperty.call(L.setupRank, b.verdict.setup) ? L.setupRank[b.verdict.setup] : 9;
        return ra - rb || num(a.tokensFull) - num(b.tokensFull);
      }
      return 0;
    });
  }
  function emptyHtml() {
    var msg = "没有符合条件的技能。";
    if (state.domain !== "all") {
      var hasAnyInDomain = ENTRIES.some(function (e) { return text(e.domain) === state.domain; });
      if (!hasAnyInDomain) {
        var domName = label(L.domain || {}, state.domain) || state.domain;
        var domDesc = label(L.domainDesc || {}, state.domain);
        msg = "「" + domName + "」领域的技能说明书正在陆续接入中" + (domDesc ? "（" + domDesc + "）" : "") + "。";
      }
    }
    return '<li class="gh-empty"><p>' + esc(msg) + '</p><button type="button" class="gh-btn" data-gh-clear>清除筛选</button></li>';
  }
  // One lowercase string per skill, built once: name, descriptions, the highlight shown on its row,
  // archetype and its label, domain, category and its label, topology and its label, tags, case tags and
  // rule highlights.
  var haystacks = ENTRIES.map(function (e) {
    return [text(e.name), text(e.slug), text(e.lead), text(e.summary), text(e.tagline), text(e.verdictHighlight), e.archetype, label(L.arch, e.archetype),
      e.domain, label(L.domain || {}, e.domain), e.category, label(L.cat, e.category),
      e.topology, label(L.topo, e.topology), words(e.tags), words(e.caseTags), words(e.ruleHighlights)].join("\n").toLowerCase();
  });
  function matches(e, index) {
    var i, h, terms;
    if (state.domain !== "all" && text(e.domain) !== state.domain) return false;
    if (state.cat !== "all" && e.category !== state.cat) return false;
    if (state.has === "case" && !(e.hasLiveCase && num(e.caseCount) > 0)) return false;
    if (state.has === "presets" && !(num(e.presetCount) > 0)) return false;
    if (state.has === "zero" && !(e.verdict && e.verdict.setup === "zero_dep")) return false;
    if (state.arch !== "all" && e.archetype !== state.arch) return false;
    if (state.topo !== "all" && e.topology !== state.topo) return false;
    if (state.q) {
      // Space-separated terms all have to match somewhere.
      h = haystacks[index];
      terms = state.q.split(/\s+/);
      for (i = 0; i < terms.length; i++) if (terms[i] && h.indexOf(terms[i]) < 0) return false;
    }
    return true;
  }
  function render() {
    var items = sortItems(ENTRIES.filter(matches)), cards = state.view === "cards", table = state.view === "table";
    list.classList.toggle("gh-as-cards", cards);
    list.classList.toggle("gh-as-table", table);
    list.innerHTML = items.length ? (table ? tableHtml(items) : items.map(cards ? cardHtml : rowHtml).join("")) : emptyHtml();
    count.textContent = "显示 " + items.length + " / " + ENTRIES.length + " 个技能";
  }
  function press(sel, attr, value) {
    Array.prototype.forEach.call(document.querySelectorAll(sel), function (b) {
      var on = b.getAttribute(attr) === value;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  function syncAll() {
    press("[data-gh-domain]", "data-gh-domain", state.domain);
    press("[data-gh-cat]", "data-gh-cat", state.cat);
    press("[data-gh-has]", "data-gh-has", state.has);
    press("[data-gh-arch]", "data-gh-arch", state.arch);
    press("[data-gh-topo]", "data-gh-topo", state.topo);
    press("[data-gh-sort]", "data-gh-sort", state.sort);
    press("[data-gh-view]", "data-gh-view", state.view);
    var descEl = document.getElementById("ghDomainDesc");
    if (descEl) {
      var descTxt = state.domain === "all" ? "" : label(L.domainDesc || {}, state.domain);
      descEl.textContent = descTxt;
      descEl.hidden = !descTxt;
    }
    var catBtns = document.querySelectorAll("[data-gh-cat]");
    if (catBtns.length && document.querySelectorAll("[data-gh-domain]").length) {
      var domItems = state.domain === "all" ? ENTRIES : ENTRIES.filter(function (e) { return text(e.domain) === state.domain; });
      var catCounts = Object.create(null);
      domItems.forEach(function (e) { if (e.category) catCounts[e.category] = (catCounts[e.category] || 0) + 1; });
      Array.prototype.forEach.call(catBtns, function (b) {
        var cid = b.getAttribute("data-gh-cat");
        var n = cid === "all" ? domItems.length : (catCounts[cid] || 0);
        b.hidden = cid !== "all" && n === 0;
        var span = b.querySelector ? b.querySelector(".gh-n") : null;
        if (span) span.textContent = String(n);
      });
    }
    var cur = document.getElementById("ghArchCur");
    if (cur) cur.textContent = state.arch === "all" ? "全部" : label(L.arch, state.arch);
    cur = document.getElementById("ghTopoCur");
    if (cur) cur.textContent = state.topo === "all" ? "全部" : label(L.topo, state.topo);
    cur = document.getElementById("ghSortCur");
    if (cur) cur.textContent = label(L.sort, state.sort) || "默认";
  }
  function clearAll() {
    state.q = "";
    state.domain = state.cat = state.has = state.arch = state.topo = "all";
    state.sort = "default";
    search.value = "";
    syncAll();
    render();
  }
  function setPanel(toggle, open) {
    var panel = document.getElementById(toggle.getAttribute("aria-controls") || "");
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (panel) panel.hidden = !open;
  }
  function setNav(open) {
    app.classList.toggle("is-nav-collapsed", !open);
    if (navToggle) {
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
      navToggle.textContent = open ? "收起目录" : "展开目录";
    }
  }
  function onQuery() {
    state.q = search.value.trim().toLowerCase();
    render();
  }

  // ---- theme: one key for the gallery, the detail pages and the standalone gallery ----
  function readTheme() {
    var t;
    try { t = localStorage.getItem(L.themeKey); } catch (e) { return ""; }
    return L.themes.indexOf(t) >= 0 ? t : "";
  }
  function applyTheme(id, remember) {
    var theme = L.themes.indexOf(id) >= 0 ? id : "paper";
    document.documentElement.setAttribute("data-theme", theme);
    press("[data-gh-theme]", "data-gh-theme", theme);
    if (remember) { try { localStorage.setItem(L.themeKey, theme); } catch (e) {} }
  }
  Array.prototype.forEach.call(document.querySelectorAll("[data-gh-theme]"), function (b) {
    b.addEventListener("click", function () { applyTheme(b.getAttribute("data-gh-theme"), true); });
  });
  window.addEventListener("storage", function (ev) { if (ev.key === L.themeKey || ev.key === null) applyTheme(readTheme(), false); });

  // ---- filters, views, panels: one delegated handler ----
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest ? ev.target.closest("[data-gh-domain],[data-gh-cat],[data-gh-has],[data-gh-arch],[data-gh-topo],[data-gh-sort],[data-gh-view],[data-gh-clear],[data-gh-panel],[data-gh-nav-toggle]") : null;
    if (!t) { rowNavigate(ev); return; }
    if (t.hasAttribute("data-gh-domain")) {
      state.domain = t.getAttribute("data-gh-domain");
      state.cat = "all";
    } else if (t.hasAttribute("data-gh-cat")) {
      state.cat = t.getAttribute("data-gh-cat");
      if (narrow && narrow.matches) setNav(false);
    } else if (t.hasAttribute("data-gh-has")) state.has = t.getAttribute("data-gh-has");
    else if (t.hasAttribute("data-gh-arch")) state.arch = t.getAttribute("data-gh-arch");
    else if (t.hasAttribute("data-gh-topo")) state.topo = t.getAttribute("data-gh-topo");
    else if (t.hasAttribute("data-gh-sort")) state.sort = t.getAttribute("data-gh-sort");
    else if (t.hasAttribute("data-gh-view")) state.view = t.getAttribute("data-gh-view");
    else if (t.hasAttribute("data-gh-clear")) { clearAll(); return; }
    else if (t.hasAttribute("data-gh-panel")) { setPanel(t, t.getAttribute("aria-expanded") !== "true"); return; }
    else if (t.hasAttribute("data-gh-nav-toggle")) { setNav(app.classList.contains("is-nav-collapsed")); return; }
    syncAll();
    render();
  });
  // A click on the row's own surface opens the skill; links and buttons inside it keep their own targets.
  function rowNavigate(ev) {
    var row;
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    if (ev.target.closest("a, button, input, label")) return;
    if (String(window.getSelection && window.getSelection()) !== "") return;
    row = ev.target.closest("[data-gh-href]");
    if (row) window.location.href = row.getAttribute("data-gh-href");
  }
  // The directory is a column on wide screens and starts folded on narrow ones.
  setNav(!(narrow && narrow.matches));
  if (narrow && narrow.addEventListener) narrow.addEventListener("change", function (e) { setNav(!e.matches); });

  // ---- search ----
  search.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(onQuery, 80); });
  search.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") { if (search.value) { search.value = ""; onQuery(); } else search.blur(); }
  });
  document.addEventListener("keydown", function (ev) {
    var el = ev.target, typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
    if (ev.key === "/" && !typing && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { ev.preventDefault(); search.focus(); search.select(); }
  });

  // ---- a picture that cannot load leaves no broken-image icon ----
  document.addEventListener("error", function (ev) {
    var img = ev.target, box;
    if (!img || img.tagName !== "IMG") return;
    box = img.closest(".gh-card-art");
    if (box) box.hidden = true; else img.hidden = true;
  }, true);

  applyTheme(readTheme(), false);
  syncAll();
  render();
})();
`;

/**
 * The whole home page as a string.
 *
 * @param {object} args
 * @param {object[]} args.entries        gallery-index entries (nine v1.0 fields + additive ones)
 * @param {string} args.title             site title (`--title`), already defaulted
 * @param {string} args.themesCss         text of renderer/themes.css, inlined as it is
 * @param {(id: string) => string} [args.wire]  the presets module's wireframeSvg, or null
 * @param {Object<string, object>} [args.presetsById]  each skill's `presets` block by folder name
 */
export function renderGalleryHome({ entries, title, themesCss, wire = null, presetsById = Object.create(null), domains = [] }) {
  const safeEntries = JSON.stringify(entries).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
  const t = esc(title);
  const domList = (Array.isArray(domains) && domains.length > 0) || entries.some((e) => str(e?.domain))
    ? domainCounts(entries, domains)
    : [];
  const domainLabels = { ...DOMAIN_LABEL };
  const domainDescs = Object.create(null);
  for (const d of domList) {
    domainLabels[d.id] = d.label;
    if (d.desc) domainDescs[d.id] = d.desc;
  }
  const cats = categoryCounts(entries);
  const archs = archetypeCounts(entries);
  const topos = topologyCounts(entries);
  const stats = statsOf(entries);
  const featured = pickFeatured(entries, presetsById, wire);
  const hasNav = cats.length > 0;
  const indexNo = featured.length ? "02" : "01";

  // `cls` is the button class: pills in the filter bar, items in the directory.
  const pills = (attr, items, allLabel, cls = "gh-pill") =>
    [{ id: "all", label: allLabel, count: entries.length }, ...items]
      .map((c) => `<button type="button" class="${cls}" ${attr}="${esc(c.id)}" aria-pressed="${c.id === "all"}">${esc(c.label)}<span class="gh-n">${c.count}</span></button>`)
      .join("");

  const domainsHtml = domList.length ? `<section class="gh-domains" aria-label="一级领域切换">
        <div class="gh-domain-bar" role="group" aria-label="按大领域筛选">
          <span class="gh-domain-head">技能领域</span>
          <button type="button" class="gh-domain-btn is-on" data-gh-domain="all" aria-pressed="true">全部领域<span class="gh-n">${entries.length}</span></button>
          ${domList.map((d) => `<button type="button" class="gh-domain-btn${d.count === 0 ? " is-soon" : ""}" data-gh-domain="${esc(d.id)}" aria-pressed="false">${esc(d.label)}<span class="gh-n">${d.count > 0 ? d.count : "即将接入"}</span></button>`).join("")}
        </div>
        <p class="gh-domain-desc" id="ghDomainDesc" hidden></p>
      </section>` : "";

  const navHtml = hasNav ? `<aside class="gh-side" id="ghNav" aria-label="${domList.length ? "细分分类" : "领域分类"}">
      <div class="gh-side-in">
        <div class="gh-side-head">${domList.length ? "细分分类" : "领域分类"}</div>
        <nav class="gh-nav" aria-label="按分类筛选">${pills("data-gh-cat", cats, "全部技能", "gh-nav-item")}</nav>
      </div>
    </aside>` : "";
  const archHtml = archs.length ? `<button type="button" class="gh-btn" id="ghArchToggle" data-gh-panel aria-expanded="false" aria-controls="ghArchPanel">原型<b id="ghArchCur">全部</b></button>
        <div class="gh-panel" id="ghArchPanel" hidden><div class="gh-pills" role="group" aria-label="按能力原型筛选">${pills("data-gh-arch", archs, "全部原型")}</div></div>` : "";
  // The topology filter only earns its toggle when there is a choice to make (one topology, or none, is no choice).
  const topoHtml = topos.length > 1 ? `<button type="button" class="gh-btn" id="ghTopoToggle" data-gh-panel aria-expanded="false" aria-controls="ghTopoPanel">拓扑<b id="ghTopoCur">全部</b></button>
        <div class="gh-panel" id="ghTopoPanel" hidden><div class="gh-pills" role="group" aria-label="按拓扑筛选">${pills("data-gh-topo", topos, "全部拓扑")}</div></div>` : "";
  const sortHtml = entries.length > 1 ? `<button type="button" class="gh-btn" id="ghSortToggle" data-gh-panel aria-expanded="false" aria-controls="ghSortPanel">排序<b id="ghSortCur">默认</b></button>
        <div class="gh-panel" id="ghSortPanel" hidden><div class="gh-pills" role="group" aria-label="排序方式">${Object.entries(SORT_LABEL).map(([k, lbl]) => `<button type="button" class="gh-pill" data-gh-sort="${k}" aria-pressed="${k === "default"}">${esc(lbl)}</button>`).join("")}</div></div>` : "";
  // A reader filter that would show nothing is not offered, like an empty category in the directory.
  const readers = [
    { id: "case", label: "含真实实战", count: stats.cases },
    { id: "presets", label: "含模板图鉴", count: stats.presets },
    { id: "zero", label: "零外部依赖", count: entries.filter(isZeroDep).length },
  ].filter((c) => c.count > 0);
  const readerHtml = readers.length ? `<div class="gh-pills" role="group" aria-label="筛选">${pills("data-gh-has", readers, "全部")}</div>` : "";

  const themeButtons = THEMES.map((id) => `<button type="button" class="gh-theme" data-gh-theme="${id}" aria-pressed="${id === "paper"}"><span class="gh-dot" style="background:${THEME_DOT[id]}"></span>${THEME_NAME[id]}</button>`).join("");
  const featuredHtml = featured.length ? `<section class="gh-featured" aria-labelledby="ghFeatTitle">
        <h2 class="gh-sec" id="ghFeatTitle"><span class="gh-sec-no" aria-hidden="true">01</span>精选推荐</h2>
        <div class="gh-feat-grid" data-n="${featured.length}">${featured.map(({ entry, art }) => featuredCardHtml(entry, art)).join("")}</div>
      </section>` : "";
  const stat = (label, value) => `<div class="gh-stat"><dt>${label}</dt><dd>${value}</dd></div>`;

  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="paper">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${t} Gallery — 开源 Agent Skills 可视化说明书画廊</title>
  <script>(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(/^(paper|archify|blueprint|swiss)$/.test(t||""))document.documentElement.setAttribute("data-theme",t)}catch(e){}})();</script>
  <style>
${themesCss}
${CSS}
  </style>
</head>
<body class="gh">
  <a class="gh-skip" href="#ghMain">跳到技能列表</a>
  <header class="gh-header">
    <div class="gh-header-in">
      <div class="gh-brand">
        <span class="gh-logo" aria-hidden="true">${LOGO_SVG}</span>
        <strong>${t}</strong>
        <span class="gh-brand-sub">Agent Skills 可视化说明书画廊</span>
      </div>
      <label class="gh-search">
        <span class="gh-sr-only">搜索技能</span>
        <svg class="gh-search-ic" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.4"/><path d="m10.4 10.4 3.2 3.2"/></svg>
        <input id="ghSearch" type="search" placeholder="搜索名称、摘要、原型、标签…" autocomplete="off" spellcheck="false">
        <kbd class="gh-kbd" aria-hidden="true">/</kbd>
      </label>
      <div class="gh-themes" role="group" aria-label="视觉风格切换">${themeButtons}</div>
    </div>
  </header>

  <div class="gh-app${hasNav ? "" : " gh-no-nav"}" id="ghApp">
    ${navHtml}
    <main class="gh-main" id="ghMain" tabindex="-1">
      <section class="gh-hero" aria-label="概览">
        <div>
          <h1>${t} · Agent Skills 可视化说明书画廊</h1>
          <p>每个 Skill 一页可视化说明书：一眼看懂它能干什么、效果怎样、优不优秀。双击即开，离线可读。</p>
        </div>
        <dl class="gh-stats">
          ${stat("收录技能", stats.total)}${stat("含真实实战", stats.cases)}${stat("含模板图鉴", stats.presets)}${stat("覆盖分类", stats.fields)}
        </dl>
      </section>
      ${domainsHtml}
      ${featuredHtml}
      <section class="gh-index" aria-labelledby="ghIdxTitle">
        <div class="gh-toolbar">
          <h2 class="gh-sec" id="ghIdxTitle"><span class="gh-sec-no" aria-hidden="true">${indexNo}</span>全部技能</h2>
          <div class="gh-tools">
            ${hasNav ? '<button type="button" class="gh-btn" id="ghNavToggle" data-gh-nav-toggle aria-expanded="true" aria-controls="ghNav">收起目录</button>' : ""}
            <div class="gh-views" role="group" aria-label="视图">
              <button type="button" class="gh-btn" data-gh-view="list" aria-pressed="true">紧凑列表</button>
              <button type="button" class="gh-btn" data-gh-view="cards" aria-pressed="false">摘要卡片</button>
              <button type="button" class="gh-btn" data-gh-view="table" aria-pressed="false">对比速查表</button>
            </div>
          </div>
        </div>
        <div class="gh-filters">
          ${readerHtml}
          ${archHtml}
          ${topoHtml}
          ${sortHtml}
        </div>
        <p class="gh-count" id="ghCount" aria-live="polite">显示 ${entries.length} / ${entries.length} 个技能</p>
        <ul class="gh-list" id="ghList"></ul>
      </section>
    </main>
  </div>
  <footer class="gh-foot">
    <span>${t} · 画廊首页</span>
    <span>由 PaintSkills 生成</span>
    <span>条目数据见 gallery-index.json</span>
  </footer>
  <script>
const ENTRIES = ${safeEntries};
const LABELS = ${JSON.stringify({
    arch: ARCHETYPE_LABEL, cat: CATEGORY_LABEL, domain: domainLabels, domainDesc: domainDescs,
    topo: TOPOLOGY_LABEL, setup: SETUP_LABEL, token: TOKEN_LABEL,
    rigor: RIGOR_LABEL, setupRank: SETUP_RANK, sort: SORT_LABEL,
    rank: TOKEN_RANK, themes: THEMES, themeKey: THEME_KEY,
  })};
${SCRIPT}
  </script>
</body>
</html>`;
}
