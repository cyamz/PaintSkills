import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { dirname, join, resolve, basename, extname } from "node:path";
import { existsSync, readFileSync, statSync } from "node:fs";
import { renderMarkdown, extractFrontMatter } from "./markdown.mjs";

/**
 * 读取 design 站点的构建产物 data/skills.js。
 * 该文件会执行 `window.ATLAS_DATA = {...}`，这里用一个受控 window 对象承接。
 *
 * @param {string} designRoot design 仓库根目录
 * @returns {Promise<object>} ATLAS_DATA
 * @author cy
 * @since 1.0.0
 */
export async function loadDesignData(designRoot) {
  const file = resolve(designRoot, "data", "skills.js");
  const code = await readFile(file, "utf-8");
  const win = {};
  // eslint-disable-next-line no-new-func
  new Function("window", code)(win);
  if (!win.ATLAS_DATA) throw new Error(`No ATLAS_DATA found in ${file}`);
  return win.ATLAS_DATA;
}

/**
 * 展平分组下的所有技能。
 *
 * @param {object} data ATLAS_DATA
 * @returns {Array<object>} 技能数组
 * @author cy
 * @since 1.0.0
 */
export function flattenSkills(data) {
  return (data.groups || []).flatMap((g) => (g.skills || []).map((s) => ({ ...s, groupTitle: g.title })));
}

/**
 * 按 id 或 slug 查找 design 技能。
 *
 * @param {object} data ATLAS_DATA
 * @param {string} key 技能 id 或 slug
 * @returns {object|null} 技能
 * @author cy
 * @since 1.0.0
 */
export function findDesignSkill(data, key) {
  return flattenSkills(data).find((s) => s.id === key || s.slug === key) || null;
}

// design 站点给的是 HTML 上下文里的纯文本，数字/命名实体会原样漏进来（实测
// doc.title 形如 "Agent Skill: X &#x26; Y"）；页面用 esc() 再转义一次就会显示
// "&amp;#x26;"。这里只解一层：十六进制 / 十进制数字实体与五个 XML 命名实体，
// 其余原样保留。html 字段是 HTML 本体，不经此函数。
const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/**
 * 解一层 HTML 实体（&#x26; / &#38; / &amp; &lt; &gt; &quot; &apos;），其余原样保留。
 *
 * @param {string} s 含实体的文本
 * @returns {string} 解码后的文本
 * @author cy
 * @since 1.1.0
 */
export function decodeHtmlEntities(s) {
  return String(s ?? "").replace(/&#x([0-9a-fA-F]+);|&#([0-9]+);|&(amp|lt|gt|quot|apos);/g, (m, hex, dec, name) => {
    if (name !== undefined) return NAMED_ENTITIES[name];
    // design 数据是外部大文件，超范围码点（如 &#x110000;）不能让导入崩溃：原样保留这一段。
    const code = hex !== undefined ? parseInt(hex, 16) : parseInt(dec, 10);
    if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return m;
    return String.fromCodePoint(code);
  });
}

// ---------------------------------------------------------------------------
// T5.0: --source <skill-dir> —— 原文条由目标技能目录的 SKILL.md 渲染而来，
// 不再使用 design 的 skills.sh 缓存（后者可能是另一个版本）。
// ---------------------------------------------------------------------------

/**
 * 读取目标技能目录的 SKILL.md（UTF-8、去 BOM、CRLF 规范成 LF），剥离 front
 * matter 后由 src/markdown.mjs 渲染成原文条的 HTML。
 *
 * 目录不存在 SKILL.md 或它不是普通文件时抛错（调用方保证在任何写盘之前调用，
 * 因此失败时不产生任何输出文件）。
 *
 * @param {string} sourceDir 目标技能目录
 * @param {string} fallbackTitle front matter 没有 name 时的标题（design 数据里的技能名）
 * @returns {{ title: string, description: string, fetched_at: string, html: string }}
 * @author cy
 * @since 1.1.0
 */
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
  // T5.0 修复轮：BOM 与行尾（CRLF / 孤 CR）在这里归一化——extractFrontMatter 只吃归一化文本，
  // 这层剥离是唯一防线（有测试钉住）。renderMarkdown 内部还会再归一化一次，幂等。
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

/**
 * 把 design 技能数据合并进已有 IR，保留手写的 flow / catalog / overview 主体。
 * 只补充导入字段，不覆盖人工精修的内容。
 *
 * T2.4b 起同时写入 `meta.design_id = skill.id` 与 `meta.category = skill.group`
 * （build-batch 的输出目录名与 manifest 键都取 design_id）。
 *
 * T5.0 起可传 `sourceDoc`（loadSourceDoc 的结果）：此时 `doc` 始终由目标目录的
 * SKILL.md 渲染而来（title / description 取 front matter，fetched_at 为空），
 * 且 `disclosure.imported_from.note` 改写为说明原文条来源的文本；不给时行为与
 * 之前逐字节一致。
 *
 * @param {object} ir 现有 skill-ir
 * @param {object} skill design 技能
 * @param {object} data ATLAS_DATA
 * @param {{ title: string, description: string, fetched_at: string, html: string } | null} [sourceDoc] 目标 SKILL.md 渲染结果（T5.0）
 * @returns {object} 新 IR（不修改入参）
 * @author cy
 * @since 1.0.0
 */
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
  // T2.4b: design 的规范 id（slugToId）与领域分组是 build-batch / manifest 的权威键。
  out.meta.design_id = skill.id;
  out.meta.category = skill.group || out.meta.category || "";

  out.overview = out.overview || {};
  // design's guide text is technical reference material. It only fills fields the
  // hand-written IR left empty; it must never replace a plain-language summary that was
  // already written for readers (Ground Rule: Plain Language First).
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
  // Keep the full design guide beside the IR for cross-checking against the target
  // Skill's own SKILL.md (design's notes can be outdated). Not rendered.
  out.design_guide = {
    lead: guide.lead || "",
    how_it_works: guide.howItWorks || [],
    deps: guide.deps || "",
    when_to_use: skill.whenToUse || [],
    not_for: guide.notFor || [],
    quotes: guide.quotes || [],
  };

  if (sourceDoc) {
    // T5.0: --source 给了就始终由目标文件渲染，不做「和缓存像不像」的判断。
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

  // 与上面的 fillIfEmpty 同一口径：worker 手写的 related / forks（上游仓库链接）
  // 是非空数组时保留，只有空 / 缺失时才用 design 记录里的。
  const keepOwnList = (own, incoming) => (Array.isArray(own) && own.length ? own : Array.isArray(incoming) && incoming.length ? incoming : []);
  out.related = keepOwnList(out.related, skill.related);
  out.forks = keepOwnList(out.forks, skill.forks);

  out.disclosure = out.disclosure || {};
  // T5.0: --source 时 note 改写为「原文条由目标目录渲染」的说明；缓存抓取日期取
  // design 数据里 doc.fetchedAt 的日期部分，没有缓存时省略「（抓取于 …）」。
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

/**
 * 从 design 的 example 生成 PaintSkills 真实案例块（v1.0 real 形状，向后兼容保留）。
 *
 * @param {object} skill design 技能
 * @returns {object|null} live-case.real
 * @author cy
 * @since 1.0.0
 */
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

// ---------------------------------------------------------------------------
// T2.4b: v1.1 导入（剥离旧过程报告 / 剥离大 base64 字体 / 复制外置媒体）
// ---------------------------------------------------------------------------

// 旧过程报告页的标记（与 G6「日志混成品」启发式同一口径：页面若含这些，说明它不是纯成品页）。
const PROCESS_MARKERS = [
  { re: /class="basis-bar"/, label: 'class="basis-bar"' },
  { re: /CASE ·/, label: "CASE ·" },
  { re: /01 Setup/, label: "01 Setup" },
];

// 明确的内嵌交付物容器标记（简报 T2.4b §3.3.1 枚举）。
const CONTAINER_MARKERS = [
  { re: /id="demo"/, label: 'id="demo"' },
  { re: /<div[^>]*class="[^"]*\bstage\b[^"]*"/, label: '.stage' },
  { re: /snd-scope/, label: ".snd-scope" },
  { re: /<iframe\b/, label: "<iframe" },
  { re: /<!--\s*====\s*内嵌交付物/, label: "<!-- ==== 内嵌交付物" },
];

const FONT_FACE_RE = /@font-face\s*\{[^}]*\}/g;
// payload 用宽匹配（损坏的 base64 可能含任意字符），严格校验放在 stripOversizedFonts 里做。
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

/**
 * 剥离 HTML 中超过阈值的 base64 @font-face：
 * - 可解码 → 转存为独立字体文件（调用方负责写盘），CSS 引用改为同目录相对 url("<file>")；
 * - 无法解码 → 删除该 @font-face（降级为系统字体），由调用方记进案例 limits。
 *
 * @param {string} html 原始 HTML
 * @param {object} [options]
 * @param {number} [options.thresholdBytes] 阈值，默认 100 KB
 * @returns {{ html: string, fonts: Array<{ filename: string, buffer: Buffer, family: string, weight: string }>, downgraded: string[] }}
 * @author cy
 * @since 1.1.0
 */
export function stripOversizedFonts(html, { thresholdBytes = EXTERNAL_FONT_THRESHOLD } = {}) {
  const fonts = [];
  const downgraded = [];
  const usedNames = new Set();
  const out = String(html || "").replace(FONT_FACE_RE, (face) => {
    let failed = false;
    const replaced = face.replace(FONT_DATA_URL_RE, (match, fmt, b64) => {
      let buffer = null;
      try {
        // Node 的 base64 解码对非法字符宽容（静默丢弃），这里先做严格校验：
        // 含非法字符或解码为空的 payload 视为损坏 → 无法转存 → 降级系统字体。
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
      // 抽离后的成品 HTML 与字体文件同在 assets/ 目录，同目录相对引用即可。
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

/**
 * 页面是否带旧过程报告标记（basis-bar / CASE · / 01 Setup）。
 *
 * @param {string} html
 * @returns {boolean}
 * @author cy
 * @since 1.1.0
 */
export function hasProcessMarkers(html) {
  return PROCESS_MARKERS.some((m) => m.re.test(String(html || "")));
}

/**
 * 页面是否含明确的内嵌交付物容器（id="demo" / .stage / .snd-scope / <iframe / 内嵌交付物注释）。
 *
 * @param {string} html
 * @returns {boolean}
 * @author cy
 * @since 1.1.0
 */
export function hasDeliverableContainer(html) {
  return CONTAINER_MARKERS.some((m) => m.re.test(String(html || "")));
}

/**
 * 页面是否为「样稿 vs 修改后」的前后对比结构（标题同时命中两侧语义）。
 *
 * @param {string} html
 * @returns {boolean}
 * @author cy
 * @since 1.1.0
 */
export function hasBeforeAfterStructure(html) {
  const s = String(html || "");
  const before = /(样稿|未启用|启用前|对照版|before)/i.test(s);
  const after = /(修改后|启用后|优化后|polish|after)/i.test(s);
  return before && after;
}

/**
 * 从 startIdx 处的 `<tag ...>` 提取配平的 innerHTML（处理同名标签嵌套）。
 *
 * @param {string} html
 * @param {number} startIdx `<tag` 的下标
 * @param {string} tag 标签名（如 "div" / "section"）
 * @returns {{ inner: string, end: number } | null}
 * @author cy
 * @since 1.1.0
 */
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

/**
 * 从 startIdx 处的 `<div ...>` 提取配平的 innerHTML（处理嵌套 div）。
 *
 * @param {string} html
 * @param {number} startIdx `<div` 的下标
 * @returns {{ inner: string, end: number } | null}
 * @author cy
 * @since 1.1.0
 */
function extractBalancedDiv(html, startIdx) {
  return extractBalancedTag(html, startIdx, "div");
}

/**
 * 提取第一个 `.stage` 容器的内部 HTML（纯净交付物）；没有则返回 null。
 *
 * @param {string} html
 * @returns {string | null}
 * @author cy
 * @since 1.1.0
 */
export function extractStageInner(html) {
  const s = String(html || "");
  const m = s.match(/<div[^>]*class="[^"]*\bstage\b[^"]*"/);
  if (!m) return null;
  const found = extractBalancedDiv(s, m.index);
  return found ? found.inner : null;
}

/**
 * 评审裁决（修复轮 1 · C）：design 旧案例页用 `id="sample"`（样稿对照）与 `id="fixed"`
 * （修改后成品）承载前后对比的两侧交付物。两者同时存在时各自剥离为可渲染文件。
 *
 * @param {string} html
 * @returns {boolean}
 * @author cy
 * @since 1.1.0
 */
export function hasSampleFixedContainers(html) {
  const s = String(html || "");
  // 闭引号已锚定属性值结束(不会误配 id="sampleX");不要在尾部加 \b —— 它会落在
  // 闭引号与 ">" 之间(两个非词字符),永远不是词边界。
  return /\bid="sample"/.test(s) && /\bid="fixed"/.test(s);
}

/**
 * 提取页面 head 内全部 `<style>` 块内容（外壳样式与两侧成片样式都定义在那里，
 * 剥离出的独立成片文件需要带上才能真正可渲染）。
 *
 * @param {string} html
 * @returns {string} 拼接后的 CSS（无 style 块时为空串）
 * @author cy
 * @since 1.1.0
 */
export function extractHeadStyles(html) {
  const s = String(html || "");
  const head = s.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  const scope = head ? head[1] : "";
  return (scope.match(/<style\b[^>]*>([\s\S]*?)<\/style>/gi) || [])
    .map((block) => block.replace(/^<style\b[^>]*>/i, "").replace(/<\/style>$/i, ""))
    .join("\n\n");
}

/**
 * 提取 `id="<id>"` 的配平容器内部 HTML（任意标签名，按同名标签配平）。
 *
 * @param {string} html
 * @param {string} id 容器 id（如 "sample" / "fixed"）
 * @returns {string | null}
 * @author cy
 * @since 1.1.0
 */
export function extractIdContainerInner(html, id) {
  const s = String(html || "");
  const m = s.match(new RegExp(`<(\\w+)[^>]*\\bid="${id}"[^>]*>`, "i"));
  if (!m) return null;
  const found = extractBalancedTag(s, m.index, m[1]);
  return found ? found.inner : null;
}

/**
 * 把剥离出的成品片段包成可独立打开的最小 HTML 文档（样式内联在片段里时同样生效）。
 *
 * @param {string} inner 成品片段
 * @param {string} title 文档标题
 * @returns {string}
 * @author cy
 * @since 1.1.0
 */
export function wrapStandaloneHtml(inner, title) {
  const s = String(inner || "");
  // Already a complete HTML document: return verbatim so we never produce nested <!DOCTYPE html>.
  if (/^\s*(?:<!doctype\s+html\b|<html\b)/i.test(s)) return s;
  const safeTitle = String(title || "成品")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${safeTitle}</title>\n</head>\n<body>\n${s}\n</body>\n</html>\n`;
}

/**
 * 剥离 design 旧展示页自带的外壳条（`<div class="atlas-note">` 与 `<section class="record">`）：
 * 若存在 `<section class="record">`，单独提取为过程记录，避免混入纯净交付物。
 */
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

/**
 * 复制 design 仓库里该技能 example 引用的媒体（图片 / 附件）到目标 assets 目录，
 * 返回重写后的相对路径（相对 live-case.json 所在目录，如 "assets/x.jpg"）。
 * 缺失的引用文件明确报错，不静默。
 *
 * @param {object} skill design 技能
 * @param {string} designRoot design 仓库根目录
 * @param {string} assetsDir 目标 assets 目录
 * @returns {Promise<{ images: string[], files: Array<string|{href:string,label?:string}> }>}
 * @author cy
 * @since 1.1.0
 */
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

/**
 * 从 design 的 example 生成 v1.1 统一案例（含旧页过程报告剥离与大字体剥离）。
 *
 * kind 判定（简报 T2.4b §3.3.1 + 评审修复轮 1 裁决 C）：
 * - 图像类（medium=image 且带 images[]）→ "artifact" + artifact.medium="image"；
 * - HTML 类、无过程报告标记（纯成品页）→ 整页即 artifact.html，kind="artifact"；
 * - HTML 类、有过程标记且有内嵌交付物容器（id="demo"/.stage 等）→ 剥离容器内部为
 *   artifact.html，完整原过程报告保留为 process_parts[0]，kind="artifact"；
 * - HTML 类、有过程标记、有 id="sample"+id="fixed" 容器（design 旧页的前后对比两侧）→
 *   各自剥离为带页面样式的独立 HTML 文件（artifact/baseline 走 html_src），全文进
 *   process_parts[0]，kind="before_after"；
 * - HTML 类、有过程标记、无上述容器、且文案是「样稿 vs 修改后」结构 → kind="before_after"，
 *   旧页全文进 process_parts[0]（不强行剥离）；
 * - 其余（有过程标记、无容器、无前后对比）→ 整页作为 artifact 并在 limits 交代。
 *
 * @param {object} skill design 技能
 * @param {object} [options]
 * @param {string} [options.snapshotDate]
 * @param {{ images?: string[], files?: Array }} [options.media] copyExampleMedia 的结果
 * @param {string} [options.artifactHtmlOverride] 测试注入
 * @returns {object|null} { liveCasePart, fonts, extraFiles? }，无 example 时返回 null；
 *   extraFiles 为需调用方写入样例 assets/ 的独立 HTML 文件（before_after 两侧成片）
 * @author cy
 * @since 1.1.0
 */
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

  // 大字体剥离（对全文统一做一次：无论它最终进 artifact 还是 process_parts）。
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
    // 纯成品页：剥离 design 旧壳（atlas-note 提示条 / <section class="record"> 执行记录），不重复套第二层 DOCTYPE。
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
    // 过程报告 + 明确容器：剥离纯净交付物，原文保留为过程报告。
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
    // 评审裁决（修复轮 1 · C）：design 旧案例页用 id="sample"（样稿对照）与 id="fixed"
    // （修改后成品）承载前后对比两侧。各自剥离为带页面样式的独立 HTML 文件（html_src +
    // external），全文原页仍进 process_parts[0]；hero_preview 由 importDesignSkill 指向本案例。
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
    // 容器存在但配平提取失败：退回全文兜底，limits 注明（不静默）。
    case_.kind = "before_after";
    case_.process_parts = [{ id: "process", label: "完整执行记录与核验", html }];
    case_.limits = `${case_.limits}${case_.limits ? " " : ""}检测到样稿/修改后容器但配平提取失败，纯净交付物未能剥离；阅读完整执行记录查看两侧版本。${limitsNote ? ` ${limitsNote}` : ""}`;
    return { liveCasePart: case_, fonts: stripped.fonts };
  }

  if (hasBeforeAfterStructure(html)) {
    // 前后对比过程页（文案判定，无任何容器）：不强行剥离；
    // kind=before_after，全文作为「完整执行记录与核验」保留。
    case_.kind = "before_after";
    case_.process_parts = [{ id: "process", label: "完整执行记录与核验", html }];
    case_.limits = `${case_.limits}${case_.limits ? " " : ""}旧案例页为过程报告页且无独立成品容器，纯净交付物未能自动剥离；阅读完整执行记录查看样稿与修改后版本。${limitsNote ? ` ${limitsNote}` : ""}`;
    return { liveCasePart: case_, fonts: stripped.fonts };
  }

  // 有过程标记、无容器、无前后对比：整页作为 artifact 并诚实交代（不静默）。
  case_.kind = "artifact";
  case_.artifact = { medium: "html", html: wrapStandaloneHtml(html, `${skill.name} 成品`), files };
  case_.limits = `${case_.limits}${case_.limits ? " " : ""}旧案例页含过程报告标记但无明确的内嵌交付物容器，未能剥离纯净交付物，artifact 为完整原页。${limitsNote ? ` ${limitsNote}` : ""}`;
  return { liveCasePart: case_, fonts: stripped.fonts };
}

/**
 * 读取现有 IR / live-case，导入 design 数据后写回指定目录。
 *
 * T2.4b 起产出的 live-case.json 为 v1.1 形状（schema_version "1.1" +
 * assets_mode "external" + cases[] + hero_preview），并复制 example 引用的
 * 媒体与剥离的大字体到目标目录 assets/，供 `build --assets-mode external` 一步带走。
 *
 * T5.0 起可传 `sourceDir`（对应 CLI 的 `--source <skill-dir>`）：原文条由该目录
 * 的 SKILL.md 渲染而来，不用 design 缓存。校验在任何写盘之前完成——SKILL.md
 * 缺失时抛错退出，IR 与 live-case 均保持原样，不产生任何输出文件。
 *
 * @param {object} options 配置
 * @param {string} options.irPath 现有 skill-ir.json
 * @param {string|null} options.casePath 现有 live-case.json
 * @param {string} options.designRoot design 仓库根目录
 * @param {string} [options.id] 覆盖技能 id（默认取 IR meta.id）
 * @param {string} [options.outDir] 输出目录（默认覆盖原文件所在目录）
 * @param {string|null} [options.sourceDir] 目标技能目录（T5.0 --source；原文条改由该目录的 SKILL.md 渲染）
 * @returns {Promise<object>} 结果
 * @author cy
 * @since 1.1.0
 */
export async function importDesignSkill({ irPath, casePath = null, designRoot, id = null, outDir = null, sourceDir = null }) {
  const ir = JSON.parse(await readFile(irPath, "utf-8"));
  const key = id || ir.meta?.id;
  if (!key) throw new Error("Missing skill id: pass --id or set meta.id in the IR.");

  const data = await loadDesignData(designRoot);
  const skill = findDesignSkill(data, key);
  if (!skill) throw new Error(`Skill "${key}" not found in ${join(designRoot, "data", "skills.js")}`);

  // T5.0: --source 的校验与渲染在任何写盘之前完成，失败时不会写任何输出文件。
  const sourceDoc = sourceDir ? loadSourceDoc(resolve(sourceDir), skill.name || "") : null;

  const enriched = enrichIr(ir, skill, data, sourceDoc);
  const snapshotDate = data.meta?.snapshotDate || "";

  const targetDir = outDir ? resolve(outDir) : dirname(resolve(irPath));
  const assetsDir = join(targetDir, "assets");

  // 1) 复制 example 引用的媒体（缺失明确报错）。
  const media = await copyExampleMedia(skill, designRoot, assetsDir);

  // 2) 生成 v1.1 案例（含字体剥离；字体文件与 before_after 两侧成片写入 assets/）。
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

  // 3) 组装 v1.1 live-case（有手写文件则保留其字段并合并案例）。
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
