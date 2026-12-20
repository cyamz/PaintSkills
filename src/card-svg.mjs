import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { createRequire } from "node:module";
import { computeLayout } from "./layout/index.mjs";

// The footer names the running version and the real tab count (5, plus the presets tab when the Skill ships presets).
const VERSION = createRequire(import.meta.url)("../package.json").version;

const CARD_THEMES = {
  archify: {
    bg: "#0B0E14",
    surface: "#131823",
    subtle: "#0F141E",
    border: "#232C3D",
    borderStrong: "#36455E",
    ink1: "#F1F5F9",
    ink2: "#94A3B8",
    ink3: "#64748B",
    accent: "#38BDF8",
    accent2: "#F59E0B",
    accentSoft: "#112436",
    ok: "#34D399",
    gridDot: "#1E293B",
  },
  paper: {
    bg: "#ECEAE4",
    surface: "#FFFFFF",
    subtle: "#F5F2EC",
    border: "#D9D5CB",
    borderStrong: "#BDB6A8",
    ink1: "#1A1A1A",
    ink2: "#55534E",
    ink3: "#7A776F",
    accent: "#8A2E1F",
    accent2: "#A85A14",
    accentSoft: "#F5E8E5",
    ok: "#2F6B3A",
    gridDot: "#D4CEC2",
  },
  blueprint: {
    bg: "#0A192F",
    surface: "#112240",
    subtle: "#0D1F3A",
    border: "#233D66",
    borderStrong: "#3A5F94",
    ink1: "#E6F1FF",
    ink2: "#A8B2D1",
    ink3: "#7285A8",
    accent: "#64FFDA",
    accent2: "#FBBF24",
    accentSoft: "#13354A",
    ok: "#64FFDA",
    gridDot: "#1B3458",
  },
  swiss: {
    bg: "#F8FAFC",
    surface: "#FFFFFF",
    subtle: "#F1F5F9",
    border: "#0F172A",
    borderStrong: "#0F172A",
    ink1: "#0F172A",
    ink2: "#334155",
    ink3: "#64748B",
    accent: "#EA580C",
    accent2: "#0F172A",
    accentSoft: "#FFEDD5",
    ok: "#15803D",
    gridDot: "#CBD5E1",
  },
};

function escXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function truncate(str, max) {
  const s = String(str ?? "");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// Like truncate(), but counts code points so a surrogate pair is never split in half.
function truncateCodePoints(str, max) {
  const s = String(str ?? "");
  const chars = Array.from(s);
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : s;
}

// ---- Card header layout (title + id badge + right-hand stats boxes) ----
// x where the header title text starts.
const HEADER_TITLE_X = 76;
// Left edge of the right-hand stats box group (TOKENS / TOPOLOGY boxes).
const HEADER_STATS_X = 880;
// Breathing room the badge must keep from the stats boxes.
const HEADER_STATS_GAP = 12;
// Gap between the title text and the id badge.
const BADGE_GAP = 10;
// Inner padding of the badge text inside its rect, on each side.
const BADGE_PAD = 10;
// Codepoints above this are full-width (CJK / fullwidth punctuation) and count as a full em.
const FULLWIDTH_MIN = 0x2e7f;

function charWidth(ch, fontSize) {
  const cp = ch.codePointAt(0);
  // Emoji common blocks render clearly wider than a plain glyph.
  if (cp >= 0x1f000 || (cp >= 0x2600 && cp <= 0x27bf)) return fontSize * 1.25;
  // Full-width (CJK / fullwidth punctuation): one em.
  if (cp > FULLWIDTH_MIN) return fontSize;
  // Uppercase Latin runs visibly wider than lowercase.
  if (cp >= 0x41 && cp <= 0x5a) return fontSize * 0.72;
  return fontSize * 0.6;
}

// Rough per-character rendered width: full-width chars one em, everything else 0.6 em.
function textWidth(str, fontSize) {
  let w = 0;
  for (const ch of String(str ?? "")) w += charWidth(ch, fontSize);
  return Math.round(w * 100) / 100;
}

// Truncate str with an ellipsis so its rendered width fits maxWidth.
function fitWidth(str, fontSize, maxWidth) {
  const ell = "…";
  const ellW = textWidth(ell, fontSize);
  let out = "";
  let w = 0;
  for (const ch of String(str ?? "")) {
    const cw = charWidth(ch, fontSize);
    if (w + cw > maxWidth - ellW) break;
    out += ch;
    w += cw;
  }
  return { text: out + ell, width: Math.round((w + ellW) * 100) / 100 };
}

export function generateCardSvg(ir, { theme = null } = {}) {
  const themeKey = theme || ir.theme_default || "paper";
  const t = CARD_THEMES[themeKey] || CARD_THEMES.paper;
  const layout = computeLayout(ir.flow);
  const tabs = Array.isArray(ir?.presets?.items) && ir.presets.items.length ? 6 : 5;

  const W = 1200;
  const H = 520;

  // Map 760x400 process layout into center zone (x: 248..952, y: 108..452)
  const scale = 0.86;
  const offsetX = 273;
  const offsetY = 108;

  const edgesSvg = (layout.edges || [])
    .map((e) => {
      const isCond = Boolean(e.when_env);
      return `<path d="${e.d}" fill="none" stroke="${isCond ? t.accent2 : t.accent}" stroke-width="${isCond ? 1.8 : 2.1}" ${isCond ? 'stroke-dasharray="6 4"' : ""} marker-end="url(#card-arr)" opacity="${isCond ? 0.85 : 0.95}" />`;
    })
    .join("\n      ");

  const nodesSvg = (layout.nodes || [])
    .map((n, idx) => {
      const sub = (n.rules_preview && n.rules_preview[0]) || "";
      const tagText = n.requires_env ? `OPT · ${n.requires_env.toUpperCase()}` : `${String(idx + 1).padStart(2, "0")} · ${(n.kind || "LLM").toUpperCase()}`;
      return `
      <g transform="translate(${n.x}, ${n.y})">
        <rect width="${n.w}" height="${n.h}" rx="8" fill="${t.surface}" stroke="${n.requires_env ? t.accent2 : t.borderStrong}" stroke-width="1.6" ${n.requires_env ? 'stroke-dasharray="4 3"' : ""} />
        <text x="10" y="20" font-family="ui-monospace, Menlo, monospace" font-size="9.5" font-weight="700" fill="${n.requires_env ? t.accent2 : t.accent}">${escXml(tagText)}</text>
        <text x="10" y="40" font-family="-apple-system, PingFang SC, Microsoft YaHei, sans-serif" font-size="12.5" font-weight="700" fill="${t.ink1}">${escXml(truncate(n.label, 12))}</text>
        <text x="10" y="58" font-family="-apple-system, PingFang SC, Microsoft YaHei, sans-serif" font-size="10" fill="${t.ink2}">${escXml(truncate(sub, 15))}</text>
      </g>`;
    })
    .join("");

  const inputs = (ir.overview?.how_to_use?.inputs || []).slice(0, 4);
  const inputCards = inputs
    .map((inp, idx) => {
      const y = 148 + idx * 72;
      return `
    <g transform="translate(36, ${y})">
      <rect width="194" height="58" rx="7" fill="${t.surface}" stroke="${inp.required ? t.accent : t.border}" stroke-width="1.3" />
      <text x="11" y="21" font-family="ui-monospace, Menlo, monospace" font-size="10" font-weight="700" fill="${inp.required ? t.accent : t.ink3}">${inp.required ? "必需 · REQUIRED" : "可选 · OPTIONAL"}</text>
      <text x="11" y="41" font-family="-apple-system, PingFang SC, Microsoft YaHei, sans-serif" font-size="12.5" font-weight="700" fill="${t.ink1}">${escXml(truncate(inp.short || inp.name, 13))}</text>
    </g>`;
    })
    .join("");

  const outputs = (ir.flow?.scenarios || []).filter((s) => s.outcome === "hit").slice(0, 3);
  const outputCards = outputs
    .map((sc, idx) => {
      const y = 148 + idx * 96;
      return `
    <g transform="translate(970, ${y})">
      <rect width="194" height="82" rx="7" fill="${t.surface}" stroke="${t.borderStrong}" stroke-width="1.3" />
      <text x="11" y="21" font-family="ui-monospace, Menlo, monospace" font-size="10" font-weight="700" fill="${t.ok}">${escXml(truncate(sc.output?.badge || sc.action_tag || "OUTPUT", 16))}</text>
      <text x="11" y="42" font-family="-apple-system, PingFang SC, Microsoft YaHei, sans-serif" font-size="12.5" font-weight="700" fill="${t.ink1}">${escXml(truncate(sc.title, 14))}</text>
      <text x="11" y="63" font-family="-apple-system, PingFang SC, Microsoft YaHei, sans-serif" font-size="10.5" fill="${t.ink2}">${escXml(truncate(sc.output?.summary || (sc.output?.highlights || []).join(" · "), 17))}</text>
    </g>`;
    })
    .join("");

  const tokEntry = ir.meta?.token_budget?.entry ?? 0;
  const tokFull = ir.meta?.token_budget?.full ?? 0;
  const totalRules = (ir.catalog || []).reduce((a, g) => a + (g.items?.length || 0), 0);

  // Header: size the id badge from its real text width, sit it right after the title,
  // and truncate the title with an ellipsis when the pair would run into the stats boxes.
  const title = ir.meta?.name || "Skill";
  const badgeText = truncateCodePoints(ir.meta?.slug || ir.meta?.id, 20);
  const badgeW = textWidth(badgeText, 11.5) + BADGE_PAD * 2;
  let headerTitle = title;
  let titleW = textWidth(title, 20);
  const maxTitleW = HEADER_STATS_X - HEADER_STATS_GAP - badgeW - BADGE_GAP - HEADER_TITLE_X;
  if (titleW > maxTitleW) {
    const fitted = fitWidth(title, 20, maxTitleW);
    headerTitle = fitted.text;
    titleW = fitted.width;
  }
  const badgeX = HEADER_TITLE_X + titleW + BADGE_GAP;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escXml(ir.meta?.name || "PaintSkills Card")}">
  <defs>
    <pattern id="ps-grid" width="22" height="22" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1" fill="${t.gridDot}" />
    </pattern>
    <marker id="card-arr" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="${t.accent}" />
    </marker>
  </defs>

  <!-- Outer Frame -->
  <rect width="${W}" height="${H}" rx="14" fill="${t.bg}" />
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="13" fill="none" stroke="${t.border}" stroke-width="2" />

  <!-- Top Header Bar -->
  <rect x="2" y="2" width="${W - 4}" height="82" rx="12" fill="${t.surface}" />
  <line x1="2" y1="84" x2="${W - 2}" y2="84" stroke="${t.border}" stroke-width="1.5" />

  <g transform="translate(26, 22)">
    <rect width="36" height="36" rx="8" fill="${t.accent}" />
    <rect x="7" y="7" width="9" height="9" rx="1.8" fill="${t.bg}" />
    <rect x="20" y="7" width="9" height="9" rx="1.8" fill="none" stroke="${t.bg}" stroke-width="2" />
    <rect x="7" y="20" width="9" height="9" rx="1.8" fill="none" stroke="${t.bg}" stroke-width="2" />
    <circle cx="24.5" cy="24.5" r="4.5" fill="${t.bg}" />
  </g>

  <text x="${HEADER_TITLE_X}" y="40" font-family="-apple-system, PingFang SC, Microsoft YaHei, sans-serif" font-size="20" font-weight="800" fill="${t.ink1}">${escXml(headerTitle)}</text>
  <rect x="${badgeX}" y="21" width="${badgeW}" height="24" rx="5" fill="${t.accentSoft}" stroke="${t.accent}" stroke-width="1" />
  <text x="${badgeX + BADGE_PAD}" y="37" font-family="ui-monospace, Menlo, monospace" font-size="11.5" font-weight="700" fill="${t.accent}">${escXml(badgeText)}</text>
  <text x="76" y="64" font-family="-apple-system, PingFang SC, Microsoft YaHei, sans-serif" font-size="13" fill="${t.ink2}">${escXml(truncate(ir.meta?.tagline || "", 58))}</text>

  <!-- Right Header Badges -->
  <g transform="translate(${HEADER_STATS_X}, 22)">
    <rect width="142" height="38" rx="6" fill="${t.subtle}" stroke="${t.border}" />
    <text x="12" y="16" font-family="ui-monospace, Menlo, monospace" font-size="9.5" fill="${t.ink3}">TOKENS (ENTRY / FULL)</text>
    <text x="12" y="31" font-family="ui-monospace, Menlo, monospace" font-size="12" font-weight="700" fill="${t.ink1}">${tokEntry} / ${tokFull}</text>
  </g>
  <g transform="translate(1034, 22)">
    <rect width="140" height="38" rx="6" fill="${t.subtle}" stroke="${t.border}" />
    <text x="12" y="16" font-family="ui-monospace, Menlo, monospace" font-size="9.5" fill="${t.ink3}">TOPOLOGY · RULES</text>
    <text x="12" y="31" font-family="ui-monospace, Menlo, monospace" font-size="12" font-weight="700" fill="${t.accent}">${escXml((layout.topology || "router").toUpperCase())} · ${totalRules} 条</text>
  </g>

  <!-- IPO Three Columns -->
  <!-- Left: Input Column -->
  <rect x="22" y="102" width="222" height="360" rx="10" fill="${t.subtle}" stroke="${t.border}" />
  <text x="36" y="128" font-family="ui-monospace, Menlo, monospace" font-size="11" font-weight="700" fill="${t.ink3}">01 / INPUT 输入</text>
  ${inputCards}

  <!-- Center: Process Canvas -->
  <rect x="256" y="102" width="688" height="360" rx="10" fill="${t.bg}" stroke="${t.border}" />
  <rect x="256" y="102" width="688" height="360" rx="10" fill="url(#ps-grid)" />
  <text x="272" y="128" font-family="ui-monospace, Menlo, monospace" font-size="11" font-weight="700" fill="${t.ink3}">02 / PROCESS 核心流转 (${escXml((layout.topology || "router").toUpperCase())})</text>
  <g transform="translate(${offsetX}, ${offsetY}) scale(${scale})">
      ${edgesSvg}
      ${nodesSvg}
  </g>

  <!-- Right: Output Column -->
  <rect x="956" y="102" width="222" height="360" rx="10" fill="${t.subtle}" stroke="${t.border}" />
  <text x="970" y="128" font-family="ui-monospace, Menlo, monospace" font-size="11" font-weight="700" fill="${t.ink3}">03 / OUTPUT 产物形态</text>
  ${outputCards}

  <!-- Footer -->
  <text x="26" y="496" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="${t.ink3}">Generated by PaintSkills v${VERSION} · Deterministic Zero-Dependency Skill Visualizer</text>
  <text x="${W - 26}" y="496" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="${t.accent}">Interactive ${tabs}-Tab HTML · 4 Themes · Fail-Closed Verified</text>
</svg>
`;
}

export async function writeCardSvg(ir, outPath, opts = {}) {
  const svg = generateCardSvg(ir, opts);
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, svg, "utf-8");
  return { outPath, bytes: Buffer.byteLength(svg, "utf-8") };
}
