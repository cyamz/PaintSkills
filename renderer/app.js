(function initPaintSkillsApp() {
const DATA = window.__PAINTSKILLS_DATA__ || {};
const BASE_IR = DATA.ir || {};
let IR = BASE_IR;
const BASE_LAYOUT = DATA.layout || { viewBox: "0 0 760 400", nodes: [], edges: [] };
let LAYOUT = BASE_LAYOUT;
const SNIPPETS = DATA.snippets || {};
let snippetsReady = !DATA.buildMeta?.snippetsHref || Object.keys(SNIPPETS).length > 0;
let snippetsLoading = null;
function ensureSnippets() {
if (snippetsReady || !DATA.buildMeta?.snippetsHref || typeof fetch !== "function") return Promise.resolve();
if (!snippetsLoading) {
snippetsLoading = fetch(DATA.buildMeta.snippetsHref)
.then((r) => (r.ok ? r.json() : null))
.then((json) => { if (json && typeof json === "object") Object.assign(SNIPPETS, json); snippetsReady = true; })
.catch(() => { snippetsReady = true; });
}
return snippetsLoading;
}
const BASE_LIVE_CASE = DATA.liveCase || null;
let LIVE_CASE = BASE_LIVE_CASE;
let ACTIVE_CASE_LANG_INFO = null;
const DEFAULT_LANG_LABELS = {
zh: "中文", "zh-cn": "中文", "zh-tw": "繁體中文",
en: "English", "en-us": "English",
ja: "日本語", ko: "한국어", fr: "Français", de: "Deutsch", es: "Español",
};
function normLangCode(v) {
return typeof v === "string" ? v.trim().toLowerCase() : "";
}
function langDisplayLabel(code, customLabels) {
const k = normLangCode(code);
if (customLabels && typeof customLabels === "object") {
for (const [ck, cv] of Object.entries(customLabels)) {
if (normLangCode(ck) === k && typeof cv === "string" && cv.trim()) return cv.trim();
}
}
return DEFAULT_LANG_LABELS[k] || String(code || "").toUpperCase();
}
function resolvePageI18n(ir) {
const cfg = ir && typeof ir.i18n === "object" && !Array.isArray(ir.i18n) ? ir.i18n : null;
const rawLangs = Array.isArray(cfg?.languages) ? cfg.languages.map(normLangCode).filter(Boolean) : [];
const languages = rawLangs.length ? [...new Set(rawLangs)] : ["zh"];
const defCand = normLangCode(cfg?.default);
const def = defCand && languages.includes(defCand) ? defCand : languages[0];
const labels = Object.create(null);
languages.forEach((l) => { labels[l] = langDisplayLabel(l, cfg?.labels); });
return { default: def, languages, labels };
}
function lookupLocaleEntry(map, lang) {
if (!map || typeof map !== "object") return null;
const want = normLangCode(lang);
for (const [k, v] of Object.entries(map)) {
if (normLangCode(k) === want && v && typeof v === "object") return v;
}
return null;
}
function buildLocalizedIr(baseIr, lang) {
const info = resolvePageI18n(baseIr);
const want = normLangCode(lang) || info.default;
if (want === info.default) return baseIr;
const loc = lookupLocaleEntry(baseIr?.i18n?.locales, want);
if (!loc) return baseIr;
const out = JSON.parse(JSON.stringify(baseIr));
if (loc.meta && typeof loc.meta === "object") {
out.meta = { ...(out.meta || {}), ...loc.meta };
}
if (loc.verdict && typeof loc.verdict === "object") {
const bv = out.verdict || {};
const lv = loc.verdict;
out.verdict = {
...bv,
...lv,
rigor: lv.rigor ? { ...(bv.rigor || {}), ...lv.rigor } : bv.rigor,
token_cost: lv.token_cost ? { ...(bv.token_cost || {}), ...lv.token_cost } : bv.token_cost,
setup: lv.setup ? { ...(bv.setup || {}), ...lv.setup } : bv.setup,
};
}
if (loc.overview && typeof loc.overview === "object") {
const bo = out.overview || {};
const lo = loc.overview;
out.overview = {
...bo,
...lo,
how_to_use: lo.how_to_use ? { ...(bo.how_to_use || {}), ...lo.how_to_use } : bo.how_to_use,
quality_and_output: lo.quality_and_output ? { ...(bo.quality_and_output || {}), ...lo.quality_and_output } : bo.quality_and_output,
};
}
if (loc.flow && typeof loc.flow === "object" && out.flow) {
const lf = loc.flow;
if (lf.nodes && typeof lf.nodes === "object" && Array.isArray(out.flow.nodes)) {
out.flow.nodes = out.flow.nodes.map((n) => (n && lf.nodes[n.id] ? { ...n, ...lf.nodes[n.id] } : n));
}
if (lf.edges && typeof lf.edges === "object" && Array.isArray(out.flow.edges)) {
out.flow.edges = out.flow.edges.map((e) => (e && lf.edges[e.id] ? { ...e, ...lf.edges[e.id] } : e));
}
if (lf.scenarios && typeof lf.scenarios === "object" && Array.isArray(out.flow.scenarios)) {
out.flow.scenarios = out.flow.scenarios.map((sc) => {
const lsc = sc && lf.scenarios[sc.id];
if (!lsc || typeof lsc !== "object") return sc;
const mergedSteps = Array.isArray(lsc.steps) && Array.isArray(sc.steps)
? sc.steps.map((st, idx) => (lsc.steps[idx] && typeof lsc.steps[idx] === "object" ? { ...st, ...lsc.steps[idx] } : st))
: sc.steps;
return {
...sc,
...lsc,
steps: mergedSteps,
output: lsc.output && typeof lsc.output === "object" ? { ...(sc.output || {}), ...lsc.output } : sc.output,
if_bypassed: lsc.if_bypassed && typeof lsc.if_bypassed === "object" ? { ...(sc.if_bypassed || {}), ...lsc.if_bypassed } : sc.if_bypassed,
};
});
}
}
if (loc.catalog && typeof loc.catalog === "object" && Array.isArray(out.catalog)) {
const lg = loc.catalog.groups && typeof loc.catalog.groups === "object" ? loc.catalog.groups : {};
const li = loc.catalog.items && typeof loc.catalog.items === "object" ? loc.catalog.items : {};
out.catalog = out.catalog.map((g) => {
const gOver = g && lg[g.group_id] ? lg[g.group_id] : null;
const items = Array.isArray(g.items) ? g.items.map((it) => {
const over = it && (li[it.id] || (it.code && li[it.code]));
if (!over || typeof over !== "object") return it;
return { ...it, ...over, do_dont: over.do_dont ? { ...(it.do_dont || {}), ...over.do_dont } : it.do_dont };
}) : g.items;
return { ...g, ...(gOver || {}), items };
});
}
if (loc.env_toggles && typeof loc.env_toggles === "object" && Array.isArray(out.env_toggles)) {
out.env_toggles = out.env_toggles.map((t) => (t && loc.env_toggles[t.id] ? { ...t, ...loc.env_toggles[t.id] } : t));
}
if (loc.presets && typeof loc.presets === "object" && out.presets) {
const lp = loc.presets;
const pItems = lp.items && typeof lp.items === "object" && Array.isArray(out.presets.items)
? out.presets.items.map((p) => (p && lp.items[p.id] ? { ...p, ...lp.items[p.id] } : p))
: out.presets.items;
out.presets = { ...out.presets, ...lp, items: pItems };
}
if (Array.isArray(loc.glossary)) out.glossary = loc.glossary;
if (loc.disclosure && typeof loc.disclosure === "object") {
out.disclosure = { ...(out.disclosure || {}), ...loc.disclosure };
}
if (loc.related && typeof loc.related === "object" && Array.isArray(out.related)) {
out.related = out.related.map((r) => {
if (typeof r === "string") return loc.related[r] ? { id: r, ...loc.related[r] } : r;
return r && loc.related[r.id] ? { ...r, ...loc.related[r.id] } : r;
});
}
return out;
}
function buildLocalizedLayout(baseLayout, localizedIr) {
if (!baseLayout || !localizedIr?.flow) return baseLayout;
const nMap = new Map((localizedIr.flow.nodes || []).map((n) => [n.id, n]));
const eMap = new Map((localizedIr.flow.edges || []).map((e) => [e.id, e]));
return {
...baseLayout,
nodes: (baseLayout.nodes || []).map((bn) => {
const ln = nMap.get(bn.id);
if (!ln) return bn;
return {
...bn,
label: ln.label ?? bn.label,
sublabel: ln.sublabel ?? bn.sublabel,
rules_preview: ln.rules_preview ?? bn.rules_preview,
disabled_label: ln.disabled_label ?? bn.disabled_label,
disabled_sublabel: ln.disabled_sublabel ?? bn.disabled_sublabel,
};
}),
edges: (baseLayout.edges || []).map((be) => {
const le = eMap.get(be.id);
return le ? { ...be, label: le.label ?? be.label } : be;
}),
};
}
function mergeLc(base, over) {
if (Array.isArray(over)) return Array.isArray(base) ? base.map((v, i) => (i < over.length ? mergeLc(v, over[i]) : v)) : over;
if (over && typeof over === "object") {
if (!base || typeof base !== "object" || Array.isArray(base)) return over;
const r = { ...base };
for (const k of Object.keys(over)) r[k] = mergeLc(base[k], over[k]);
return r;
}
return over;
}
function resolveLiveCaseForLang(baseLc, activeLang, pageI18n, forcedCaseLang) {
if (!baseLc || typeof baseLc !== "object") return { liveCase: null, info: null };
const lcI18n = baseLc.i18n && typeof baseLc.i18n === "object" ? baseLc.i18n : null;
const rawCases = Array.isArray(baseLc.cases) ? baseLc.cases.filter(Boolean) : [];
const taggedLangs = [...new Set(rawCases.map((c) => normLangCode(c?.lang)).filter(Boolean))];
const declaredLangs = Array.isArray(lcI18n?.languages) ? [...new Set(lcI18n.languages.map(normLangCode).filter(Boolean))] : [];
const availableLangs = declaredLangs.length ? declaredLangs : (taggedLangs.length ? taggedLangs : [pageI18n.default]);
const lcDefault = (normLangCode(lcI18n?.default) && availableLangs.includes(normLangCode(lcI18n.default)))
? normLangCode(lcI18n.default)
: (availableLangs.includes(pageI18n.default) ? pageI18n.default : availableLangs[0]);
const wantPageLang = normLangCode(activeLang) || pageI18n.default;
const forced = normLangCode(forcedCaseLang);
let chosenLang = forced && availableLangs.includes(forced)
? forced
: (availableLangs.includes(wantPageLang) ? wantPageLang : lcDefault);
const isFallback = !availableLangs.includes(wantPageLang);
const defaultCaseId = (isFallback && typeof lcI18n?.default_case_id === "string" && lcI18n.default_case_id.trim())
? lcI18n.default_case_id.trim()
: null;
const out = JSON.parse(JSON.stringify(baseLc));
const lcLoc = lookupLocaleEntry(lcI18n?.locales, chosenLang);
if (lcLoc) {
if (typeof lcLoc.title === "string") out.title = lcLoc.title;
if (typeof lcLoc.lead === "string") out.lead = lcLoc.lead;
if (typeof lcLoc.direction_choice === "string") out.direction_choice = lcLoc.direction_choice;
if (lcLoc.hero_preview && typeof lcLoc.hero_preview === "object") {
out.hero_preview = { ...(out.hero_preview || {}), ...lcLoc.hero_preview };
}
if (lcLoc.cases && typeof lcLoc.cases === "object" && Array.isArray(out.cases)) {
out.cases = out.cases.map((c) => (c && lcLoc.cases[c.id] ? mergeLc(c, lcLoc.cases[c.id]) : c));
}
}
if (Array.isArray(out.cases) && taggedLangs.length) {
const filtered = out.cases.filter((c) => {
const cl = normLangCode(c?.lang);
if (cl) return cl === chosenLang;
return chosenLang === lcDefault;
});
if (filtered.length) out.cases = filtered;
}
const langLabels = Object.create(null);
[...new Set([...pageI18n.languages, ...availableLangs])].forEach((code) => {
langLabels[code] = pageI18n.labels[code] || langDisplayLabel(code);
});
return {
liveCase: out,
info: {
pageLang: wantPageLang,
activeCaseLang: chosenLang,
isFallback,
availableLangs,
langLabels,
defaultCaseId,
},
};
}
const PAGE_I18N = resolvePageI18n(BASE_IR);
const LANG_KEY = "paintskills_page_lang";
const GLK = "paintskills_gallery_lang";
let activeLang = PAGE_I18N.default;
const EN_PACK = () => window.__PAINTSKILLS_EN__ || null;
function isEnUi() { return normLangCode(activeLang).startsWith("en"); }
function tr(zh, keyOrEn) {
if (!isEnUi()) return zh;
const p = EN_PACK();
if (p && p.s && Object.prototype.hasOwnProperty.call(p.s, keyOrEn)) return p.s[keyOrEn];
return keyOrEn || zh;
}
const KIND_META_ZH = {
gate: { badge: "判断", title: "判断节点：在这里决定走哪条路", color: "var(--accent-ink)" },
llm: { badge: "AI 思考", title: "由 AI 完成的步骤", color: "var(--accent-ink)" },
script: { badge: "脚本", title: "由脚本自动完成", color: "var(--ok)" },
ref: { badge: "查资料", title: "查阅参考文件", color: "var(--accent-ink)" },
human: { badge: "人来定", title: "需要人来确认", color: "var(--accent-2-ink)" },
filter: { badge: "筛选", title: "过滤或筛选内容", color: "var(--accent-ink)" },
ext: { badge: "可选", title: "可选的外部能力", color: "var(--accent-2-ink)" },
};
function kindMeta() { return (isEnUi() && EN_PACK()?.kind) || KIND_META_ZH; }
const KIND_META = KIND_META_ZH;
const BUILTIN_GLOSSARY = DATA.builtinGlossary || window.__PAINTSKILLS_GLOSSARY__ || [];
let GLOSSARY_SPECIAL = [];
let GLOSSARY_GENERAL = [];
let GLOSSARY_MATCHERS = [];
let GLOSSARY_FILTER = "all";
const PERM_META = {
read_fs: { label: "读取文件", mapsTo: "零依赖基础", desc: "只读项目目录与参考文档，不会修改你的任何文件；纯提示词（零依赖）技能默认仅含此项。" },
write_fs: { label: "写入文件", mapsTo: "改动本地文件", desc: "允许新建或改写本地代码、文档或产出文件，执行时会实际修改磁盘内容。" },
exec_script: { label: "执行本地脚本", mapsTo: "对应：需脚本", desc: "调用技能自带的本地脚本（如 Node.js / Python）做校验或构建；对应外部门槛「需脚本」。" },
exec_browser: { label: "调用无头浏览器", mapsTo: "对应：需浏览器", desc: "拉起本机 Chrome / Edge 无头渲染真实页面并截图校验；对应外部门槛「需浏览器」。" },
network: { label: "访问外部网络", mapsTo: "对应：需外部服务", desc: "允许发起外部网络请求（如搜图、拉取图标或调用接口）；对应外部门槛「需外部服务」或可选联网。" },
optional_mcp: { label: "可选 MCP 工具", mapsTo: "对应：需外部服务", desc: "支持或可选接入外部 MCP 工具服务器；归入外部门槛「需外部服务」类别。" },
};
function escapeRegExp(str) {
return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function termPattern(term) {
const escaped = escapeRegExp(term);
return /^[a-z0-9][a-z0-9 .+/#_-]*$/i.test(term)
? `(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`
: escaped;
}
function buildGlossary() {
const generalMap = new Map();
const generalLookup = new Map();
BUILTIN_GLOSSARY.forEach((g) => {
if (!g || !g.term || !g.plain) return;
const term = String(g.term).trim();
const plain = String(g.plain).trim();
if (!term || !plain) return;
const aliases = Array.isArray(g.aliases) ? g.aliases.map((a) => String(a || "").trim()).filter(Boolean) : [];
const item = { term, plain, aliases, scope: "general" };
generalMap.set(term.toLowerCase(), item);
generalLookup.set(term.toLowerCase(), item);
aliases.forEach((a) => generalLookup.set(a.toLowerCase(), item));
});
const specialMap = new Map();
(IR.glossary || []).forEach((g) => {
if (!g || !g.term || !g.plain) return;
const term = String(g.term).trim();
const plain = String(g.plain).trim();
if (!term || !plain) return;
const key = term.toLowerCase();
const built = generalLookup.get(key);
if (built) {
if (key !== built.term.toLowerCase() || norm(plain) === norm(built.plain)) return;
generalMap.delete(built.term.toLowerCase());
}
specialMap.set(key, { term, plain, aliases: [], scope: "special" });
});
GLOSSARY_SPECIAL = [...specialMap.values()];
GLOSSARY_GENERAL = [...generalMap.values()];
const matchMap = new Map();
const addMatcher = (item) => {
matchMap.set(item.term.toLowerCase(), { match: item.term, canonical: item.term, plain: item.plain, scope: item.scope });
(item.aliases || []).forEach((a) => {
if (!matchMap.has(a.toLowerCase())) {
matchMap.set(a.toLowerCase(), { match: a, canonical: item.term, plain: item.plain, scope: item.scope });
}
});
};
GLOSSARY_SPECIAL.forEach(addMatcher);
GLOSSARY_GENERAL.forEach(addMatcher);
GLOSSARY_MATCHERS = [...matchMap.values()].sort((a, b) => b.match.length - a.match.length);
}
function annotate(text) {
const raw = decodeEntities(String(text ?? ""));
if (!raw || !GLOSSARY_MATCHERS.length) return esc(raw);
const re = new RegExp(`(${GLOSSARY_MATCHERS.map((g) => termPattern(g.match)).join("|")})`, "gi");
const byLower = new Map(GLOSSARY_MATCHERS.map((g) => [g.match.toLowerCase(), g]));
return raw
.split(re)
.map((part, idx) => {
if (idx % 2 === 0) return esc(part);
const hit = byLower.get(part.toLowerCase());
if (!hit) return esc(part);
const tag = hit.scope === "special" ? "本技能专用" : "通用术语";
return `<abbr class="term term-${hit.scope}" tabindex="0" data-tip-title="${esc(hit.canonical)}" data-tip-tag="${tag}" data-tip="${esc(hit.plain)}">${esc(part)}</abbr>`;
})
.join("");
}
const ENTITY_HINTS = {
"&ldquo;": "“", "&rdquo;": "”", "&lsquo;": "‘", "&rsquo;": "’",
"&mdash;": "—", "&ndash;": "–", "&hellip;": "…",
"&times;": "×", "&minus;": "−", "&copy;": "©", "&trade;": "™", "&reg;": "®",
"&sect;": "§", "&para;": "¶",
};
function decodeEntities(text) {
return text.replace(/&(ldquo|rdquo|lsquo|rsquo|mdash|ndash|hellip|times|minus|copy|trade|reg|sect|para|nbsp|thin sp?);/gi, (m) => {
const key = m.toLowerCase().replace(/\s+/g, "");
if (key === "&nbsp;") return "␠";
if (key === "&thinsp;") return "␣";
return ENTITY_HINTS[key] || m;
});
}
function esc(str) {
return String(str ?? "")
.replace(/&/g, "&amp;")
.replace(/</g, "&lt;")
.replace(/>/g, "&gt;")
.replace(/"/g, "&quot;");
}
const THEME_KEY = "paintskills_theme";
const THEMES = ["paper", "archify", "blueprint", "swiss"];
const TAB_IDS = ["overview", "flow", "rules", "presets", "case", "disclosure"];
const ARCHETYPE = {
taste_filter: "规范与审美滤镜", template_pack: "多模板库", skill_suite: "套件总纲", media_gen: "图像视频生成",
audit_critique: "评审诊断", tool_bridge: "工具流桥接", facilitator: "访谈引导",
workflow_sop: "标准流水线", reference_kb: "知识速查库",
};
const ARCHETYPE_DESC = {
taste_filter: "按明确红线与标准约束输出（代码规范、写作风格、安全底线、设计审美），挡掉廉价或错误写法。",
template_pack: "内置多套现成主题、版式或配方，选定方向后直接套用。",
skill_suite: "一个总入口拆成多个按阶段分工的子技能，按任务路由调用。",
media_gen: "把需求转成具体视觉或音视频产物（海报、图标、幻灯片、短片等）。",
audit_critique: "先诊后改或只审不改，按固定维度逐条挑错并给最小修正。",
tool_bridge: "把 AI 接到本地脚本、CLI、浏览器或外部 API 工具流里干活。",
facilitator: "先通过多轮追问理清模糊需求，再沉淀成可执行规格。",
workflow_sop: "按固定阶段门禁与状态顺序推进任务，前一步验过才进下一步，必要时回滚返工。",
reference_kb: "按版本、API 或模式组织的领域参考手册，用于按需检索写法与高频避坑。",
};
const CATEGORY = {
taste: "审美总纲与去 AI 味", web: "前端页面与落地页", mobile: "移动端与多端规范",
systems: "设计系统与组件架构", motion: "UI 交互动效与手势", critique: "设计评审与无障碍",
typecolor: "字体排版与色彩系统", brand: "品牌识别与 Logo", print: "平面海报与广告营销",
image: "插画视觉与 AI 生图", spatial: "3D 与空间视觉", dataviz: "图表与信息图解",
tools: "设计工具流与原型",
video_explainer: "口播与科普解说", video_promo: "产品宣传与 MG 短片", video_vfx: "特效、片头与视觉镜头",
video_engine: "前端视频引擎与框架", video_edit: "视频剪辑与后期工具",
video_storyboard: "分镜脚本与短剧漫剧", video_audio: "配乐、音效与字幕",
video_code: "代码视频与多画风",
slides_deck: "原生 PPTX 与演讲", slides_web: "网页与 MD 幻灯片", office_docs: "PDF / Word / 表格处理", copy_office: "品牌文案与办公文档",
copy_brand: "品牌语调与产品文案", copy_content: "内容写作与口播文案",
writing_humanize: "去 AI 味与文风打磨", writing_docs: "技术文档与说明手册", writing_pkm: "笔记排版与知识整理",
dec_grill: "深度追问与方案压测", dec_mental: "思维模型与决策框架",
dec_spec: "需求定义、PRD 与规格收敛", dec_plan: "多步计划与任务追踪",
game_engine: "游戏引擎与项目架构", game_systems: "游戏 AI、玩法系统与数值",
game_feel_shader: "手感反馈与着色器", game_assets_3d: "游戏美术与 3D 资产管线", game_ui: "游戏 HUD 与交互菜单",
eng_arch: "架构设计、重构与代码图谱", eng_git: "Git 协作、Monorepo 与工作流",
eng_frontend: "前端框架与 Web 性能工程", eng_mobile: "移动端与跨端开发工程", eng_backend: "后端服务、接口与数据层编码",
eng_review: "代码审查与质量门禁", eng_test_debug: "TDD、自动化测试与排障", eng_agent_dev: "编码 Agent 提效与 Skill/MCP 开发",
coding: "开发工程", data: "数据", workflow: "工作流", writing: "写作",
automation: "自动化", other: "其他",
};
const VARIANT_RELATION = {
enhanced: "高星衍生版",
fork: "社区高星分支",
sibling: "同题独立实现",
origin_note: "上游原版说明",
};
const RULE_LEVELS = [["redline", "红线禁令", "红线"], ["checked", "机检项", "机检"], ["required", "必做", "必做"], ["advice", "建议", "建议"]];
const RIGOR_TIERS = ["principles_only", "structured_rules", "script_checked", "verified_loop"];
const RIGOR_CAPTION = { principles_only: "仅原则", structured_rules: "结构化规则", script_checked: "带机检脚本", verified_loop: "自检闭环" };
const TOKEN_TIERS = ["light", "medium", "heavy"];
const TOKEN_CAPTION = { light: "轻", medium: "中", heavy: "重" };
const SETUP_CAPTION = { zero_dep: "零依赖", local_script: "需本地脚本", script_or_browser: "需浏览器或媒体引擎", external_service: "需外部服务" };
const SETUP_DESC = {
zero_dep: "纯提示词技能：不需要装脚本、浏览器或外部接口，安装后 AI 直接按规则执行。",
local_script: "自带本地脚本：执行时会调用本地运行环境（如 Node.js / Python）跑校验或生成脚本。",
script_or_browser: "需浏览器或本地引擎：会调用本机浏览器（如 Chrome/Edge 无头截图校验）或本地文档/媒体引擎。",
external_service: "需外部工具或接口：依赖外部 API、MCP 服务器或特定宿主能力。",
};
const HEX = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
function text(v) { return typeof v === "string" ? v : v == null ? "" : String(v); }
function norm(v) { return text(v).replace(/\s+/g, " ").trim(); }
function strList(v) { return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()) : []; }
function pick(table, key) {
return typeof key === "string" && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}
const URL_CTRL = /[\u0000-\u001f\u007f]/;
const URL_JUNK = /["<>`]/;
// Fail closed, never repair. The WHATWG parser reads a leading "\" as "/", so "\/\/host" and
// "/\/host" would become cross-origin; a quote in the address becomes a garbage link.
function safeUrl(u) {
if (typeof u !== "string") return "";
const s = u.trim();
const c0 = s.charAt(0);
if (!s || URL_CTRL.test(s) || URL_JUNK.test(s) || c0 === "/" || c0 === "\\") return "";
const m = /^([a-z][a-z0-9+.-]*):/i.exec(s);
if (!m) return s;
const scheme = m[1].toLowerCase();
return scheme === "http" || scheme === "https" || scheme === "mailto" ? s : "";
}
// Pictures may additionally be data: URIs, but only the image kind.
function safePic(u) {
if (typeof u !== "string") return "";
const s = u.trim();
return /^data:image\//i.test(s) && !URL_CTRL.test(s) ? s : safeUrl(s);
}
// Schema numbers are numbers; "36697" in quotes is malformed data, not a number.
function num(v) {
return typeof v === "number" && Number.isFinite(v) ? v : NaN;
}

// "#tab=case&case=night", "#case=night" and "#tab=rules" all parse; anything else is ignored.
function parseHash(hash) {
const out = { tab: "", case: "" };
let raw = text(hash);
if (raw.charAt(0) === "#") raw = raw.slice(1);
if (!raw || raw.length > 2000) return out;
for (const part of raw.split("&")) {
const i = part.indexOf("=");
if (i <= 0) continue;
const key = part.slice(0, i).trim().toLowerCase();
if ((key !== "tab" && key !== "case") || out[key]) continue;
let val = part.slice(i + 1).trim().replace(/\+/g, " ");
try { val = decodeURIComponent(val); } catch { val = ""; }
if (val) out[key] = val.slice(0, 200);
}
return out;
}

// A rule's enforcement level; anything missing or unknown reads as plain advice.
function ruleLevel(item) {
const l = text(item && item.level).trim().toLowerCase();
return RULE_LEVELS.some(([id]) => id === l) ? l : "advice";
}
function ruleRank(level) {
const i = RULE_LEVELS.findIndex(([id]) => id === level);
return i < 0 ? RULE_LEVELS.length : i;
}
// What a level pill counts: exactly the rules filterRules() shows for that level.
function levelCount(items, level) {
return items.filter((r) => r.level === level).length;
}

// Runtime state
// Toggle ids come from the data; a null-prototype object keeps an id like "__proto__" ordinary.
const envState = Object.create(null);
(IR.env_toggles || []).forEach((t) => {
envState[t.id] = Boolean(t.default);
});

const OUTCOME_RANK = { hit: 0, violation: 1, miss: 2 };
function sortScenarios(list) {
if (!Array.isArray(list)) return [];
return list
.map((s, idx) => ({
s,
idx,
rank: Object.prototype.hasOwnProperty.call(OUTCOME_RANK, s?.outcome) ? OUTCOME_RANK[s.outcome] : 1,
}))
.sort((a, b) => (a.rank - b.rank) || (a.idx - b.idx))
.map((x) => x.s);
}
let SORTED_SCENARIOS = sortScenarios(IR.flow?.scenarios || []);

const MASCOT_KEY = "paintskills_mascot";
const MASCOTS = ["cat", "fox", "owl", "bot"];
function mascotHaloSvg() {
return `<circle r="16" fill="var(--accent)" opacity="0.18"><animate attributeName="r" values="12;20;12" dur="1.5s" repeatCount="indefinite" /><animate attributeName="opacity" values="0.24;0.05;0.24" dur="1.5s" repeatCount="indefinite" /></circle>`;
}
function mascotInnerSvg(kind) {
if (kind === "pulse") {
return `<circle r="13" fill="var(--accent)" opacity="0.22"><animate attributeName="r" values="10;18;10" dur="1.4s" repeatCount="indefinite"/></circle><circle r="6" fill="var(--accent)" stroke="var(--bg-canvas)" stroke-width="2" />`;
}
if (kind === "fox") {
return `${mascotHaloSvg()}`
+ `<polygon points="-9,-4 -12,-15 -2,-8" fill="#EA580C" stroke="#0B0E14" stroke-width="1.2" stroke-linejoin="round" />`
+ `<polygon points="9,-4 12,-15 2,-8" fill="#EA580C" stroke="#0B0E14" stroke-width="1.2" stroke-linejoin="round" />`
+ `<polygon points="-8.5,-5.5 -10,-12 -4,-8" fill="#FEF3C7" />`
+ `<polygon points="8.5,-5.5 10,-12 4,-8" fill="#FEF3C7" />`
+ `<path d="M -10.5,-1 C -10.5,-8.5 10.5,-8.5 10.5,-1 C 10.5,4.2 4.5,7.2 0,8.2 C -4.5,7.2 -10.5,4.2 -10.5,-1 Z" fill="#F97316" stroke="#0B0E14" stroke-width="1.3" />`
+ `<path d="M -9.2,1.2 C -6.5,0.2 -3.5,2.5 0,7.4 C 3.5,2.5 6.5,0.2 9.2,1.2 C 8,5 3.8,7.3 0,8 C -3.8,7.3 -8,5 -9.2,1.2 Z" fill="#FFFBEB" />`
+ `<circle cx="-3.6" cy="-1.4" r="1.4" fill="#0B0E14" />`
+ `<circle cx="3.6" cy="-1.4" r="1.4" fill="#0B0E14" />`
+ `<circle cx="0" cy="3" r="1.5" fill="#0B0E14" />`
+ `<rect x="-4.5" y="7.4" width="9" height="2.2" rx="1" fill="var(--accent)" />`;
}
if (kind === "owl") {
return `${mascotHaloSvg()}`
+ `<polygon points="-8,-6 -11,-13.5 -3,-9" fill="#4338CA" stroke="#0B0E14" stroke-width="1.2" stroke-linejoin="round" />`
+ `<polygon points="8,-6 11,-13.5 3,-9" fill="#4338CA" stroke="#0B0E14" stroke-width="1.2" stroke-linejoin="round" />`
+ `<ellipse cx="0" cy="-0.5" rx="10.2" ry="9" fill="#6366F1" stroke="#0B0E14" stroke-width="1.3" />`
+ `<circle cx="-4" cy="-1.5" r="4" fill="#F8FAFC" stroke="#0B0E14" stroke-width="1.1" />`
+ `<circle cx="4" cy="-1.5" r="4" fill="#F8FAFC" stroke="#0B0E14" stroke-width="1.1" />`
+ `<circle cx="-3.8" cy="-1.5" r="1.6" fill="#0B0E14" />`
+ `<circle cx="3.8" cy="-1.5" r="1.6" fill="#0B0E14" />`
+ `<circle cx="-4.3" cy="-2.1" r="0.55" fill="#FFFFFF" />`
+ `<circle cx="3.3" cy="-2.1" r="0.55" fill="#FFFFFF" />`
+ `<polygon points="-2,1.6 2,1.6 0,4.6" fill="#F59E0B" stroke="#0B0E14" stroke-width="0.9" stroke-linejoin="round" />`
+ `<rect x="-5" y="7.2" width="10" height="2.3" rx="1" fill="var(--accent)" />`;
}
if (kind === "bot") {
return `${mascotHaloSvg()}`
+ `<line x1="0" y1="-9" x2="0" y2="-13.5" stroke="#0B0E14" stroke-width="1.5" stroke-linecap="round" />`
+ `<circle cx="0" cy="-14.5" r="2.2" fill="var(--accent)" stroke="#0B0E14" stroke-width="1.1" />`
+ `<rect x="-12" y="-3" width="2.4" height="5" rx="1" fill="#94A3B8" stroke="#0B0E14" stroke-width="1" />`
+ `<rect x="9.6" y="-3" width="2.4" height="5" rx="1" fill="#94A3B8" stroke="#0B0E14" stroke-width="1" />`
+ `<rect x="-9.8" y="-9" width="19.6" height="15.5" rx="4.5" fill="#E2E8F0" stroke="#0B0E14" stroke-width="1.3" />`
+ `<rect x="-7.2" y="-6.2" width="14.4" height="8.2" rx="2.5" fill="#0F172A" />`
+ `<circle cx="-3.2" cy="-2.2" r="1.6" fill="#38BDF8" />`
+ `<circle cx="3.2" cy="-2.2" r="1.6" fill="#38BDF8" />`
+ `<path d="M -2.6,3.4 Q 0,5 2.6,3.4" fill="none" stroke="#0F172A" stroke-width="1.2" stroke-linecap="round" />`
+ `<rect x="-5" y="6.8" width="10" height="2.4" rx="1" fill="var(--accent)" />`;
}
return `${mascotHaloSvg()}`
+ `<polygon points="-8,-5 -10,-14 -2,-9" fill="#F59E0B" stroke="#0B0E14" stroke-width="1.2" />`
+ `<polygon points="8,-5 10,-14 2,-9" fill="#F59E0B" stroke="#0B0E14" stroke-width="1.2" />`
+ `<ellipse cx="0" cy="-1" rx="10" ry="8.5" fill="#FDE68A" stroke="#0B0E14" stroke-width="1.3" />`
+ `<circle cx="-3.5" cy="-2" r="1.4" fill="#0B0E14" />`
+ `<circle cx="3.5" cy="-2" r="1.4" fill="#0B0E14" />`
+ `<polygon points="-1.5,1 1.5,1 0,2.5" fill="#EA580C" />`
+ `<rect x="-5" y="6.5" width="10" height="2.4" rx="1" fill="var(--accent)" />`;
}
function resolveActiveMascot() {
const irMascot = norm(IR.flow?.mascot) || "cat";
if (irMascot === "none") return "none";
let saved = "";
try { saved = localStorage.getItem(MASCOT_KEY) || ""; } catch { saved = ""; }
if (MASCOTS.includes(saved)) return saved;
const metaMascot = norm(DATA.buildMeta?.mascot);
if (MASCOTS.includes(metaMascot)) return metaMascot;
if (MASCOTS.includes(irMascot) || irMascot === "pulse") return irMascot;
return "cat";
}

const state = {
scenarioId: (SORTED_SCENARIOS[0]?.id) || "",
mascot: resolveActiveMascot(),
forcedCaseLang: "",
stepIdx: 0,
isPlaying: false,
speedMs: 1600,
allStepsOpen: false,
timerId: null,
previewCmp: "after",
previewStateIdx: 0,
violationView: "guard",
autoTourRan: false,
autoTourActive: false,
activeTrace: DATA.trace || null,
caseView: "",
realIdx: 0,
realTag: "",
realTab: "brief",
ruleGroup: "all",
ruleLevel: "all",
ruleQuery: "",
auditPri: "all",
auditQuery: "",
tab: "overview",
};

// The case stage's { show(caseId) } handle, kept from renderLiveCaseTab() so that
// navigate() and the address bar can pick a case without reaching into the module's DOM.
let caseStageShow = null;
const nodeBoxMap = new Map((LAYOUT.nodes || []).map((n) => [n.id, n]));

function matchesEnv(cond) {
if (!cond) return true;
return Object.entries(cond).every(([k, v]) => Boolean(envState[k]) === Boolean(v));
}

function showToast(msg) {
const t = document.getElementById("toast");
if (!t) return;
t.textContent = msg;
t.classList.add("show");
setTimeout(() => t.classList.remove("show"), 1800);
}

function copyText(value, done) {
const finish = (ok) => {
showToast(ok ? tr("已复制到剪贴板", "copied") : tr("复制失败，请手动复制", "copyFail"));
if (typeof done === "function") done(ok);
};
// Same two roads as the modules: the async Clipboard API, then a hidden textarea.
const legacy = () => {
const ta = document.createElement("textarea");
const prev = document.activeElement;
ta.value = value;
ta.setAttribute("readonly", "");
ta.style.position = "fixed";
ta.style.opacity = "0";
document.body.appendChild(ta);
ta.select();
let ok = false;
try { ok = document.execCommand("copy"); } catch { ok = false; }
document.body.removeChild(ta);
if (prev && typeof prev.focus === "function") prev.focus({ preventScroll: true });
finish(ok);
};
if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
navigator.clipboard.writeText(value).then(() => finish(true), legacy);
} else {
legacy();
}
}

// ---- Tabs: one door for clicks, the address bar and the modules' navigate() ----
// The router takes the document-like objects it touches, so the routing logic can be driven
// against a fake in tests; the app builds exactly one with the real ones.
function createTabRouter(env) {
const doc = env.document;
const win = env.window;
const showCase = typeof env.showCase === "function" ? env.showCase : () => false;

function tabButton(tabId) {
if (!TAB_IDS.includes(tabId)) return null;
const btn = doc.querySelector(`.main-tab[data-tab="tab-${tabId}"]`);
return btn && !btn.hidden ? btn : null;
}

function writeHash(tabId, caseId) {
const isEmbed = Boolean(doc.documentElement && doc.documentElement.classList && doc.documentElement.classList.contains("is-embed"));
const prefix = isEmbed ? "#embed&tab=" : "#tab=";
const h = prefix + tabId + (tabId === "case" && caseId ? "&case=" + encodeURIComponent(caseId) : "");
try { win.history.replaceState(null, "", h); } catch { /* 个别环境不允许改地址：地址栏只是锦上添花 */ }
}

function activateTab(tabId, opts = {}) {
const btn = tabButton(tabId);
if (!btn) return false;
doc.querySelectorAll(".main-tab").forEach((t) => {
const on = t === btn;
t.classList.toggle("active", on);
t.setAttribute("aria-selected", String(on));
t.tabIndex = on ? 0 : -1;
});
doc.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === btn.dataset.tab));
// 切到一个更短的标签页时浏览器会停在原来的滚动位置，读者看到的是页面中段。
if (win.scrollY > 0) win.scrollTo(0, 0);
if (opts.hash !== false) writeHash(tabId, opts.caseId);
if (typeof env.onChange === "function") env.onChange(tabId);
return true;
}

// navigate("case", "night") = the case tab, that case selected. Unknown or hidden tabs: no-op.
function navigate(tabId, caseId) {
if (!activateTab(tabId, { caseId })) return false;
return caseId ? Boolean(showCase(caseId)) : true;
}

function applyHash() {
const h = parseHash(win.location.hash);
// A tab named in the address decides, even when this page does not have it: #tab=presets&case=x
// means the same on every page. Only a bare #case=<id> asks for the case tab.
const tab = h.tab ? (tabButton(h.tab) ? h.tab : "") : (h.case && tabButton("case") ? "case" : "");
if (!tab) return false;
activateTab(tab, { hash: false });
// A case id only means something on the case tab (#tab=presets&case=x is not a case request).
if (h.case && tab === "case") showCase(h.case);
return true;
}

return { tabButton, activateTab, navigate, applyHash };
}
// Embedded & Film protocols (#embed / #film=1)
let reportEmbedHeight = () => {};
const IS_EMBED = Boolean(typeof document !== "undefined" && document && document.documentElement && document.documentElement.classList && document.documentElement.classList.contains("is-embed"));
const IS_FILM = Boolean(typeof window !== "undefined" && window.location && /(^|[#?&])film=1(&|$)/i.test((window.location.hash || "") + "&" + (window.location.search || "")));
if (IS_FILM && typeof document !== "undefined" && document?.documentElement?.classList) {
document.documentElement.classList.add("is-film");
}
function notifyParent(msg) {
if (!IS_EMBED || !window.parent || window.parent === window) return;
try { window.parent.postMessage(msg, "*"); } catch { /* ignore */ }
}

function cancelAutoTour() {
if (!state.autoTourActive) return;
state.autoTourActive = false;
const hint = document.getElementById("tourHint");
if (hint) hint.hidden = true;
}

function maybeStartAutoTour() {
if (state.autoTourRan || IS_EMBED || IS_FILM || state.activeTrace) return;
if (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
const steps = resolveSteps(getScenario());
if (steps.length < 2) return;
state.autoTourRan = true;
state.autoTourActive = true;
state.isPlaying = true;
state.stepIdx = 0;
const hint = document.getElementById("tourHint");
if (hint) hint.hidden = false;
syncStepVisuals(false);
autoAdvance();
}

// The app's one router: the real document and window, and the case stage's show() once mounted.
const tabs = createTabRouter({
document,
window,
showCase: (id) => Boolean(caseStageShow && caseStageShow(id)),
onChange: (tabId) => {
hideNodePop();
state.tab = tabId;
if (tabId === "flow") {
if (flowViewportCtrl) flowViewportCtrl.onTabShown();
maybeStartAutoTour();
} else if (state.autoTourActive) {
stopPlayback();
state.isPlaying = false;
cancelAutoTour();
}
if (tabId !== "flow" && flowViewportCtrl) flowViewportCtrl.setMaximized(false);
notifyParent({ __paintTabChanged: tabId });
reportEmbedHeight();
},
});

function setTheme(id, remember = true) {
if (!THEMES.includes(id)) return;
document.documentElement.setAttribute("data-theme", id);
document.querySelectorAll("[data-theme-set]").forEach((b) => {
const on = b.dataset.themeSet === id;
b.classList.toggle("active", on);
b.setAttribute("aria-pressed", String(on));
});
if (remember) {
try { localStorage.setItem(THEME_KEY, id); } catch { /* 隐私模式 / file:// 下可能禁写 */ }
}
if (document.getElementById("pageFoot")) renderFooter();
}

function resolveSnippet(keyOrRef) {
let info = null;
if (typeof keyOrRef === "string") {
info = SNIPPETS[keyOrRef];
} else if (keyOrRef && keyOrRef.file) {
info = SNIPPETS[keyOrRef.file];
}
if (!info) {
const node = nodeBoxMap.get(keyOrRef);
if (node && node.source_ref && SNIPPETS[node.source_ref.file]) {
info = SNIPPETS[node.source_ref.file];
}
}
return info;
}
function paintDrawer(info) {
document.getElementById("drawerFile").textContent = info.file || "";
document.getElementById("drawerTitle").textContent = info.title || tr("源码检查器", "srcInsp");
document.getElementById("drawerNote").textContent = info.note || "";
document.getElementById("drawerCode").textContent = info.code || "";
}
function openDrawer(keyOrRef) {
closeDrawer();
const info = resolveSnippet(keyOrRef);
const fallbackFile = String(typeof keyOrRef === "string" ? keyOrRef : keyOrRef?.file || "SKILL.md");
if (!info && !snippetsReady) {
paintDrawer({ file: fallbackFile, title: tr("源码切片", "srcExc"), note: tr("正在加载外置源码切片…", "srcLoad"), code: "// Loading snippets..." });
document.getElementById("drawerBackdrop").classList.add("open");
document.getElementById("sourceDrawer").classList.add("open");
ensureSnippets().then(() => {
if (!document.getElementById("sourceDrawer").classList.contains("open")) return;
const loaded = resolveSnippet(keyOrRef) || {
file: fallbackFile,
title: tr("源码切片", "srcExc"),
note: tr("这一步没有单独保存原文片段（编译时可以加 --snippets 补上）。", "srcNone"),
code: "// No snippet attached for this reference.",
};
paintDrawer(loaded);
});
return;
}
paintDrawer(info || {
file: fallbackFile,
title: tr("源码切片", "srcExc"),
note: tr("这一步没有单独保存原文片段（编译时可以加 --snippets 补上）。", "srcNone"),
code: "// No snippet attached for this reference.",
});
document.getElementById("drawerBackdrop").classList.add("open");
document.getElementById("sourceDrawer").classList.add("open");
}

function closeDrawer() {
document.getElementById("drawerBackdrop").classList.remove("open");
document.getElementById("sourceDrawer").classList.remove("open");
document.getElementById("glossaryDrawer").classList.remove("open");
}

const animator = createFlowAnimator({
getSvg: () => document.getElementById("flowSvg"),
getNodeCenter: (nodeId) => {
const b = nodeBoxMap.get(nodeId);
return b ? { x: b.cx, y: b.y - 6 } : { x: 85, y: 160 };
},
getRejectPos: () => {
const sh = LAYOUT.rejectEdge?.shield || { x: 220, y: 330 };
return { x: sh.x, y: sh.y + 24 };
},
getSpeedMs: () => state.speedMs,
});

function stopPlayback() {
if (state.timerId) {
clearTimeout(state.timerId);
state.timerId = null;
}
animator.stop();
}

function getScenario() {
return SORTED_SCENARIOS.find((s) => s.id === state.scenarioId) || SORTED_SCENARIOS[0] || null;
}

function resolveSteps(sc) {
if (!sc) return [];
const out = [];
for (const raw of sc.steps || []) {
if (raw.when_env && !matchesEnv(raw.when_env)) continue;
if (raw.skip_when_env && matchesEnv(raw.skip_when_env)) continue;

let edge = raw.edge || null;
if (Array.isArray(raw.edge_by_env)) {
for (const rule of raw.edge_by_env) {
if (rule.when && matchesEnv(rule.when)) {
edge = rule.edge;
break;
}
if (rule.default !== undefined) {
edge = rule.default;
}
}
}

let title = raw.action || "";
let detail = raw.detail || "";
if (raw.env_variant) {
for (const [expr, override] of Object.entries(raw.env_variant)) {
const [ek, ev] = expr.split(":");
if (String(Boolean(envState[ek])) === ev) {
if (typeof override === "string") {
detail = override;
} else {
if (override.action) title = override.action;
if (override.detail) detail = override.detail;
}
}
}
}

out.push({
node: raw.node,
edge,
title,
detail,
isReject: Boolean(raw.is_reject),
});
}
return out;
}

// ---- Header Hydration ----
// Case count with the same rule the case stage uses (v1.1 cases[] first), so the tab badge
// never disagrees with what the stage shows.
function caseCount() {
if (!LIVE_CASE) return 0;
const stage = window.PaintCaseStage;
if (stage && typeof stage.normalizeCases === "function") {
const list = stage.normalizeCases(LIVE_CASE);
if (Array.isArray(list)) return list.length;
}
return realCaseList().length;
}

// The case an id points at, looked up the way the stage lists cases: through the stage's
// normaliser first (a v1.0 subtabs pair only exists as a case after normalisation), then the
// raw cases[] when the stage module is absent. Null when nothing matches.
function caseById(liveCase, id) {
if (!liveCase || typeof liveCase !== "object" || !id) return null;
const stage = window.PaintCaseStage;
if (stage && typeof stage.normalizeCases === "function") {
const list = stage.normalizeCases(liveCase);
const hit = Array.isArray(list) ? list.find((c) => c && c.id === id) : null;
if (hit) return hit;
}
return (Array.isArray(liveCase.cases) ? liveCase.cases : []).find((c) => c && c.id === id) || null;
}

// The Tab 5 "实际效果模块状态" sentence: the status module's when it is loaded; otherwise a
// fallback that still tells the truth about whether a case is attached.
function statusSentenceFor(statusModule, liveCase) {
if (statusModule && typeof statusModule.statusSentence === "function") return statusModule.statusSentence(liveCase, activeLang);
return liveCase
? tr("本次编译已显式挂载 live-case.json；展示内容见「④ 实际效果」页签。", "lcOnFallback")
: tr("本次为默认省 Token 编译，未挂载实战包；需要时可追加 --case 重新编译。", "lcOffFallback");
}

function resolveGalleryOnlineUrl() {
const explicit = norm(DATA.buildMeta?.galleryUrl);
if (explicit && /^https?:\/\//i.test(explicit)) return explicit;
const rawHome = norm(DATA.buildMeta?.homeHref || document.getElementById("homeBtn")?.getAttribute("href") || "../index.html");
if (/^https?:\/\//i.test(rawHome)) return rawHome;
if (typeof location !== "undefined" && /^https?:$/i.test(location.protocol || "")) {
try { return new URL(rawHome, location.href).href; } catch { /* ignore */ }
}
return rawHome || "../index.html";
}

function safeJsonForExport(obj) {
return JSON.stringify(obj)
.replace(/</g, "\\u003c")
.replace(/>/g, "\\u003e")
.replace(/\u2028/g, "\\u2028")
.replace(/\u2029/g, "\\u2029");
}

function isRelativeLocalRef(u) {
const s = norm(u);
return Boolean(s && !/^data:/i.test(s) && !/^[a-z][a-z0-9+.-]*:/i.test(s) && !s.startsWith("//") && !s.startsWith("#"));
}

function blobToDataUrl(blob) {
return new Promise((resolve, reject) => {
const reader = new FileReader();
reader.onload = () => resolve(String(reader.result || ""));
reader.onerror = reject;
reader.readAsDataURL(blob);
});
}

async function inlineExportLiveCase(liveCase, baseHref) {
if (!liveCase || typeof liveCase !== "object" || typeof fetch !== "function") return liveCase;
const copy = JSON.parse(JSON.stringify(liveCase));
const toAbs = (rel) => { try { return new URL(rel, baseHref).href; } catch { return rel; } };
const inlineImg = async (rel) => {
if (!isRelativeLocalRef(rel)) return rel;
const abs = toAbs(rel);
try {
const res = await fetch(abs);
if (!res.ok) return abs;
const blob = await res.blob();
if (blob.size <= 768 * 1024) return await blobToDataUrl(blob);
return abs;
} catch { return abs; }
};
const inlineHtmlRef = async (obj) => {
if (!obj || typeof obj !== "object" || !isRelativeLocalRef(obj.html_src)) return;
const abs = toAbs(obj.html_src);
try {
const res = await fetch(abs);
if (res.ok) {
obj.html = await res.text();
delete obj.html_src;
return;
}
} catch { /* fallback to absolute URL */ }
obj.html_src = abs;
};
if (copy.hero_preview && isRelativeLocalRef(copy.hero_preview.thumb)) {
copy.hero_preview.thumb = await inlineImg(copy.hero_preview.thumb);
}
const cases = Array.isArray(copy.cases) ? copy.cases : [];
for (const c of cases) {
if (!c || typeof c !== "object") continue;
if (c.artifact && typeof c.artifact === "object") {
await inlineHtmlRef(c.artifact);
if (isRelativeLocalRef(c.artifact.thumb)) c.artifact.thumb = await inlineImg(c.artifact.thumb);
if (isRelativeLocalRef(c.artifact.poster)) c.artifact.poster = await inlineImg(c.artifact.poster);
if (Array.isArray(c.artifact.images)) {
for (let i = 0; i < c.artifact.images.length; i++) {
const it = c.artifact.images[i];
if (typeof it === "string") c.artifact.images[i] = await inlineImg(it);
else if (it && typeof it === "object" && isRelativeLocalRef(it.src)) it.src = await inlineImg(it.src);
}
}
if (Array.isArray(c.artifact.slides)) {
for (let i = 0; i < c.artifact.slides.length; i++) {
const it = c.artifact.slides[i];
if (typeof it === "string") c.artifact.slides[i] = await inlineImg(it);
else if (it && typeof it === "object" && isRelativeLocalRef(it.src)) it.src = await inlineImg(it.src);
}
}
if (isRelativeLocalRef(c.artifact.video)) c.artifact.video = toAbs(c.artifact.video);
if (isRelativeLocalRef(c.artifact.pdf)) c.artifact.pdf = toAbs(c.artifact.pdf);
if (Array.isArray(c.artifact.files)) {
for (let i = 0; i < c.artifact.files.length; i++) {
const f = c.artifact.files[i];
if (typeof f === "string" && isRelativeLocalRef(f)) c.artifact.files[i] = toAbs(f);
else if (f && typeof f === "object" && isRelativeLocalRef(f.href)) f.href = toAbs(f.href);
}
}
}
if (c.baseline && typeof c.baseline === "object") await inlineHtmlRef(c.baseline);
if (Array.isArray(c.process_parts)) {
for (const pp of c.process_parts) await inlineHtmlRef(pp);
}
}
return copy;
}

async function buildStandaloneHtmlString() {
await ensureSnippets();
const onlineHome = resolveGalleryOnlineUrl();
const activeTheme = document.documentElement.getAttribute("data-theme") || DATA.buildMeta?.theme || "paper";
const isHttp = typeof location !== "undefined" && /^https?:$/i.test(location.protocol || "");
const pageBase = isHttp ? location.href.split("#")[0] : "";
const exportMeta = { ...(DATA.buildMeta || {}), theme: activeTheme, homeHref: onlineHome };
if (MASCOTS.includes(state.mascot)) exportMeta.mascot = state.mascot;
delete exportMeta.snippetsHref;
if (/^https?:\/\//i.test(onlineHome)) exportMeta.galleryUrl = onlineHome;
const exportLiveCase = isHttp ? await inlineExportLiveCase(DATA.liveCase, pageBase) : DATA.liveCase;
const exportData = {
...DATA,
snippets: SNIPPETS,
liveCase: exportLiveCase,
buildMeta: exportMeta,
};
const dataLiteral = `window.__PAINTSKILLS_DATA__ = ${safeJsonForExport(exportData)};`;
if (isHttp && typeof fetch === "function") {
try {
const res = await fetch(pageBase);
if (res.ok) {
let html = await res.text();
const cssMatch = html.match(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+paintskills\.css[^"']*)["'][^>]*\/?>/i);
if (cssMatch) {
const cssRes = await fetch(new URL(cssMatch[1], pageBase).href);
if (cssRes.ok) {
const cssText = await cssRes.text();
const idx = html.indexOf(cssMatch[0]);
html = html.slice(0, idx) + `<style>${cssText}</style>` + html.slice(idx + cssMatch[0].length);
}
}
const closeTag = "</" + "script>";
const jsRe = new RegExp('<script\\b[^>]*src=["\']([^"\']+paintskills\\.js[^"\']*)["\'][^>]*>' + closeTag, "i");
const jsMatch = html.match(jsRe);
if (jsMatch) {
const jsRes = await fetch(new URL(jsMatch[1], pageBase).href);
if (jsRes.ok) {
const jsText = await jsRes.text();
const idx = html.indexOf(jsMatch[0]);
html = html.slice(0, idx) + "<script>" + jsText + closeTag + html.slice(idx + jsMatch[0].length);
}
}
html = html.replace(/(<html\b[^>]*\bdata-theme=")[^"]*(")/i, `$1${esc(activeTheme)}$2`);
html = html.replace(/(<a\b[^>]*\bid="homeBtn"[^>]*\bhref=")[^"]*(")/i, `$1${esc(onlineHome)}$2`);
html = html.replace(/(<a\b[^>]*\bhref=")[^"]*("[^>]*\bid="homeBtn")/i, `$1${esc(onlineHome)}$2`);
const marker = "window.__PAINTSKILLS_DATA__ = ";
const start = html.indexOf(marker);
if (start >= 0) {
const endTag = html.indexOf(closeTag, start);
if (endTag > start) {
html = html.slice(0, start) + dataLiteral + "\n  " + html.slice(endTag);
}
}
return html;
}
} catch { /* fall through to DOM serialization */ }
}
const clone = document.documentElement.cloneNode(true);
clone.setAttribute("data-theme", activeTheme);
const cloneHome = clone.querySelector("#homeBtn");
if (cloneHome) cloneHome.setAttribute("href", onlineHome);
return `<!DOCTYPE html>\n${clone.outerHTML}`;
}

async function downloadStandaloneHtml(btn) {
if (!btn || btn.disabled) return;
const oldText = btn.textContent;
btn.disabled = true;
btn.textContent = tr("打包中…", "Packaging…");
try {
const html = await buildStandaloneHtmlString();
const rawName = norm(IR.meta?.id || IR.meta?.name || "skill")
.replace(/[^a-zA-Z0-9._-]+/g, "-")
.replace(/^-+|-+$/g, "") || "skill";
const fileName = `${rawName}-paintskills.html`;
const blob = new Blob([html], { type: "text/html;charset=utf-8" });
const url = URL.createObjectURL(blob);
const a = document.createElement("a");
a.href = url;
a.download = fileName;
a.style.display = "none";
document.body.appendChild(a);
a.click();
document.body.removeChild(a);
setTimeout(() => URL.revokeObjectURL(url), 4000);
btn.textContent = tr("已下载 HTML", "HTML Saved");
setTimeout(() => { btn.textContent = oldText; btn.disabled = false; }, 1800);
} catch {
btn.textContent = tr("下载失败", "Download Failed");
setTimeout(() => { btn.textContent = oldText; btn.disabled = false; }, 1800);
}
}

let headerEventsWired = false;
function applyStaticChromeI18n() {
const en = isEnUi(), p = EN_PACK();
const htmlLang = normLangCode(activeLang) === "zh" ? "zh-CN" : activeLang;
document.documentElement.setAttribute("lang", htmlLang);
const name = IR.meta?.name || IR.meta?.slug || "Skill Guide";
document.title = en ? `${name} · PaintSkills Interactive Guide` : `${name} · PaintSkills 交互式说明书`;
const setBi = (el, enVal) => {
if (!el) return;
if (el.dataset.zh == null) el.dataset.zh = el.textContent;
el.textContent = en && enVal ? enVal : el.dataset.zh;
};
for (const [sel, enVal] of p?.staticSel || []) setBi(document.querySelector(sel), enVal);
const dl = document.getElementById("downloadHtmlBtn");
if (dl && !dl.disabled) {
setBi(dl, p?.s?.dlBtn);
if (dl.dataset.zhT == null) dl.dataset.zhT = dl.title;
dl.title = en && p?.s?.dlTip ? p.s.dlTip : dl.dataset.zhT;
}
document.querySelectorAll("[data-theme-set]").forEach((b) => {
const k = b.dataset.themeSet, dot = b.querySelector(".theme-dot");
if (!dot) return;
if (b.dataset.zh == null) b.dataset.zh = b.textContent.trim();
const lbl = (en && p?.themes?.[k]) || b.dataset.zh;
b.innerHTML = "";
b.appendChild(dot);
b.appendChild(document.createTextNode(lbl));
});
for (const id of ["tabbtn-overview", "tabbtn-flow", "tabbtn-rules", "tabbtn-case", "tabbtn-disclosure"]) {
const b = document.getElementById(id);
if (!b) continue;
const cur = b.firstChild && b.firstChild.nodeType === Node.TEXT_NODE ? b.firstChild.nodeValue : b.textContent;
if (b.dataset.zh == null) b.dataset.zh = cur.trim();
const val = (en && p?.tabs?.[id]) || b.dataset.zh;
if (b.firstChild && b.firstChild.nodeType === Node.TEXT_NODE) b.firstChild.nodeValue = val + (b.children.length ? " " : "");
else b.textContent = val;
}
document.querySelectorAll("#tab-overview .ov-card .ov-head h2").forEach((el, i) => setBi(el, p?.ovHeads?.[i]));
const ovCards = document.querySelectorAll("#tab-overview .ov-card");
setBi(ovCards[1]?.querySelector("strong"), p?.s?.promptsLabel);
const oTags = ovCards[2]?.querySelectorAll(":scope > div > div > .tag") || [];
setBi(oTags[0], p?.s?.deliv);
setBi(oTags[1], p?.s?.levers);
document.querySelectorAll("[data-mascot-set]").forEach((b) => setBi(b, p?.mascots?.[b.dataset.mascotSet]));
const cLbls = document.querySelectorAll("#tab-flow .ctrl-label");
setBi(cLbls[0], p?.s?.mascotLbl);
setBi(cLbls[1], p?.s?.speedLbl);
const rs = document.getElementById("ruleSearchInput");
if (rs) {
if (rs.dataset.zhPh == null) rs.dataset.zhPh = rs.placeholder;
rs.placeholder = (en && p?.s?.searchRules) || rs.dataset.zhPh;
}
document.querySelectorAll("#tab-disclosure .ov-head h2").forEach((el, i) => setBi(el, p?.discHeads?.[i]));
}
function renderLangSwitcher() {
const host = document.getElementById("langSwitcher");
if (!host) return;
if (PAGE_I18N.languages.length < 2) {
host.hidden = true;
host.innerHTML = "";
return;
}
host.hidden = false;
host.setAttribute("aria-label", tr("语言切换", "Language Switcher"));
host.innerHTML = PAGE_I18N.languages.map((code) => {
const on = code === activeLang;
const lbl = PAGE_I18N.labels[code] || code.toUpperCase();
return `<button type="button" class="lang-btn${on ? " active" : ""}" data-lang-set="${esc(code)}" aria-pressed="${on}">${esc(lbl)}</button>`;
}).join("");
host.querySelectorAll("[data-lang-set]").forEach((btn) => {
btn.addEventListener("click", () => setLang(btn.dataset.langSet, true));
});
}
function applyActiveLanguageData() {
IR = buildLocalizedIr(BASE_IR, activeLang);
LAYOUT = buildLocalizedLayout(BASE_LAYOUT, IR);
nodeBoxMap.clear();
(LAYOUT.nodes || []).forEach((n) => nodeBoxMap.set(n.id, n));
SORTED_SCENARIOS = sortScenarios(IR.flow?.scenarios || []);
if (!SORTED_SCENARIOS.some((s) => s.id === state.scenarioId)) {
state.scenarioId = SORTED_SCENARIOS[0]?.id || "";
state.stepIdx = 0;
}
const resolvedLc = resolveLiveCaseForLang(BASE_LIVE_CASE, activeLang, PAGE_I18N, state.forcedCaseLang);
LIVE_CASE = resolvedLc.liveCase;
ACTIVE_CASE_LANG_INFO = resolvedLc.info;
}
function setLang(nextLang, remember = true) {
const code = normLangCode(nextLang);
if (!PAGE_I18N.languages.includes(code)) return;
activeLang = code;
state.forcedCaseLang = "";
if (remember) {
try { localStorage.setItem(LANG_KEY, activeLang); localStorage.setItem(GLK, activeLang); } catch { /* ignore */ }
}
try { const h = location.hash || ""; if (/[#&]lang=/i.test(h)) { const n = h.replace(/([#&]lang=)[^&]*/i, "$1" + activeLang); if (n !== h) history.replaceState(null, "", location.pathname + location.search + n); } } catch { /* ignore */ }
stopPlayback();
state.isPlaying = false;
cancelAutoTour();
applyActiveLanguageData();
applyStaticChromeI18n();
renderLangSwitcher();
renderGlossary();
hydrateHeader();
buildSvgCanvas();
if (flowViewportCtrl && state.tab === "flow") flowViewportCtrl.onTabShown();
renderFlowStudio();
renderOverview();
const oldCompact = document.getElementById("compactRulesBox");
if (oldCompact) oldCompact.remove();
renderCompactInlineRules();
renderRuleFilters();
renderRulesGrid();
renderLiveCaseTab();
renderPresetsTab();
renderDisclosureAndAnatomy();
renderFooter();
}
function hydrateHeader() {
document.getElementById("hdrSkillBadge").textContent = IR.meta?.name || IR.meta?.slug || "Skill";
document.getElementById("hdrTagline").textContent = IR.meta?.tagline || "";
setTheme(document.documentElement.getAttribute("data-theme") || "paper", false);
if (!headerEventsWired) {
headerEventsWired = true;
document.querySelectorAll("[data-theme-set]").forEach((btn) => {
btn.addEventListener("click", () => setTheme(btn.dataset.themeSet));
});
const dlBtn = document.getElementById("downloadHtmlBtn");
if (dlBtn) dlBtn.addEventListener("click", () => downloadStandaloneHtml(dlBtn));
}

// Top-left logo/brand is the return-to-gallery control; preserve the gallery's active
// filter, domain, search, sort, and scroll position when returning.
const home = document.getElementById("homeBtn");
const homeLabelEl = document.getElementById("homeLabel");
const homeLabel = norm(DATA.buildMeta?.homeLabel);
if (home && homeLabel) {
if (homeLabelEl) homeLabelEl.textContent = homeLabel;
else home.textContent = homeLabel;
home.title = homeLabel;
home.setAttribute("aria-label", homeLabel);
}
if (home && !IS_EMBED && !home.dataset.wired) {
home.dataset.wired = "1";
const rawHref = home.getAttribute("href") || "";
if (!/^https?:\/\//i.test(rawHref)) {
let savedHash = "";
try {
let raw = "";
if (typeof sessionStorage !== "undefined") raw = sessionStorage.getItem("paintskills_gallery_return") || "";
if (!raw && typeof window !== "undefined" && typeof window.name === "string" && window.name.startsWith("paintskills_gallery_return:")) {
raw = window.name.slice("paintskills_gallery_return:".length);
}
if (raw) {
const parsed = JSON.parse(raw);
if (parsed && typeof parsed.hash === "string" && parsed.hash.startsWith("#") && parsed.hash.length > 1) {
savedHash = parsed.hash;
}
}
} catch { /* ignore */ }
if (savedHash && rawHref && !rawHref.includes("#")) {
home.setAttribute("href", rawHref + savedHash);
}
}
home.addEventListener("click", (ev) => {
if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
// Prefer history.back() when we arrived directly from the gallery page so both
// http(s) and file:// restore the gallery's exact hash, filters, sort, and scroll.
try {
if (document.referrer && window.history.length > 1) {
const refUrl = new URL(document.referrer);
const targetUrl = new URL(rawHref, window.location.href);
const refPath = refUrl.pathname.replace(/\/index\.html$/i, "/");
const tgtPath = targetUrl.pathname.replace(/\/index\.html$/i, "/");
if (refUrl.origin === targetUrl.origin && refPath === tgtPath) {
ev.preventDefault();
window.history.back();
}
}
} catch { /* fall through to href (which already carries savedHash when available) */ }
});
}

const tabCaseCount = document.getElementById("tabCaseCount");
if (tabCaseCount) {
const n = caseCount();
tabCaseCount.textContent = n ? String(n) : "";
tabCaseCount.classList.toggle("show", n > 0);
tabCaseCount.title = n ? tr(`${n} 个实际案例`, `${n} live case(s)`) : "";
}
}

// ---- Pure pan/zoom viewport clamp math (exported for unit tests) ----
function clampFlowViewport(scale, tx, ty, vbW, vbH, vpW, vpH, minScale = 0.55, maxScale = 2.6) {
const s = Math.max(minScale, Math.min(maxScale, Number.isFinite(scale) ? scale : 1));
const sw = vbW * s;
const sh = vbH * s;
const padX = 36;
const padY = 28;
let x = Number.isFinite(tx) ? tx : 0;
let y = Number.isFinite(ty) ? ty : 0;
if (sw <= vpW - 24) {
const minX = Math.min(12, vpW - sw - 12);
const maxX = Math.max(12, vpW - sw - 12);
x = Math.max(minX, Math.min(maxX, x));
} else {
x = Math.max(vpW - sw - padX, Math.min(padX, x));
}
if (sh <= vpH - 24) {
const minY = Math.min(12, vpH - sh - 12);
const maxY = Math.max(12, vpH - sh - 12);
y = Math.max(minY, Math.min(maxY, y));
} else {
y = Math.max(vpH - sh - padY, Math.min(padY, y));
}
return { scale: s, tx: Math.round(x * 10) / 10, ty: Math.round(y * 10) / 10 };
}

let flowViewportCtrl = null;

function initFlowViewport() {
const col = document.getElementById("flowCanvasCol");
const vp = document.getElementById("flowViewport");
const stage = document.getElementById("flowStage");
const svg = document.getElementById("flowSvg");
if (!col || !vp || !stage || !svg) return null;

const vbParts = String(LAYOUT.viewBox || "0 0 760 400").trim().split(/\s+/).map(Number);
const vbW = Number.isFinite(vbParts[2]) && vbParts[2] > 0 ? vbParts[2] : 760;
const vbH = Number.isFinite(vbParts[3]) && vbParts[3] > 0 ? vbParts[3] : 400;
svg.style.width = `${vbW}px`;
svg.style.height = `${vbH}px`;

const btnOut = document.getElementById("fzOut");
const btnIn = document.getElementById("fzIn");
const btnReset = document.getElementById("fzReset");
const btnFit = document.getElementById("fzFit");
const btnMax = document.getElementById("fzMax");

const MAX_SCALE = 2.6;
let minScale = 0.55;
let cam = { scale: 1, tx: 0, ty: 0 };
let isMax = false;
let userMoved = false;
let dragging = false;
let pointerId = null;
let startX = 0;
let startY = 0;
let origTx = 0;
let origTy = 0;
let suppressClickUntil = 0;

function dims() {
const w = vp.clientWidth || 720;
const h = vp.clientHeight || 418;
const fit = Math.min((w - 24) / vbW, (h - 24) / vbH, 1.35);
minScale = Math.min(0.6, Math.max(0.32, Math.floor(fit * 90) / 100));
return { w, h, fit };
}

function apply(next) {
const { w, h } = dims();
cam = clampFlowViewport(next.scale, next.tx, next.ty, vbW, vbH, w, h, minScale, MAX_SCALE);
stage.style.transform = `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.scale})`;
const pct = Math.round(cam.scale * 100);
if (btnReset) btnReset.textContent = `${pct}%`;
if (btnOut) btnOut.disabled = cam.scale <= minScale + 0.005;
if (btnIn) btnIn.disabled = cam.scale >= MAX_SCALE - 0.005;
}

function fitView({ preferReadable = false } = {}) {
const { w, h, fit } = dims();
let s = fit;
let tx = (w - vbW * s) / 2;
let ty = (h - vbH * s) / 2;
if (preferReadable && vbW > 900 && fit < 0.86 && !isMax) {
s = Math.min(MAX_SCALE, 0.88);
tx = 18;
ty = (h - vbH * s) / 2;
}
apply({ scale: s, tx, ty });
}

function zoomAt(factor, cx, cy) {
const { w, h } = dims();
const targetScale = Math.max(minScale, Math.min(MAX_SCALE, cam.scale * factor));
if (Math.abs(targetScale - cam.scale) < 0.0005) return;
const anchorX = Number.isFinite(cx) ? cx : w / 2;
const anchorY = Number.isFinite(cy) ? cy : h / 2;
const ratio = targetScale / cam.scale;
const tx = anchorX - (anchorX - cam.tx) * ratio;
const ty = anchorY - (anchorY - cam.ty) * ratio;
userMoved = true;
hideNodePop();
apply({ scale: targetScale, tx, ty });
}

function setMaximized(on) {
const next = Boolean(on);
if (next === isMax) return;
isMax = next;
col.classList.toggle("is-maximized", isMax);
if (btnMax) {
btnMax.setAttribute("aria-pressed", isMax ? "true" : "false");
btnMax.textContent = isMax ? tr("还原", "Restore") : tr("最大化", "Maximize");
}
hideNodePop();
userMoved = false;
requestAnimationFrame(() => fitView({ preferReadable: false }));
}

vp.addEventListener("wheel", (ev) => {
ev.preventDefault();
const rect = vp.getBoundingClientRect();
const factor = Math.exp(-ev.deltaY * 0.0018);
zoomAt(factor, ev.clientX - rect.left, ev.clientY - rect.top);
}, { passive: false });

vp.addEventListener("pointerdown", (ev) => {
if (ev.button !== 0 && ev.pointerType === "mouse") return;
pointerId = ev.pointerId;
startX = ev.clientX;
startY = ev.clientY;
origTx = cam.tx;
origTy = cam.ty;
dragging = false;
});

vp.addEventListener("pointermove", (ev) => {
if (pointerId === null || ev.pointerId !== pointerId) return;
const dx = ev.clientX - startX;
const dy = ev.clientY - startY;
if (!dragging && Math.hypot(dx, dy) > 4) {
dragging = true;
userMoved = true;
vp.classList.add("is-panning");
hideNodePop();
try { vp.setPointerCapture(pointerId); } catch { /* ignore */ }
}
if (dragging) {
apply({ scale: cam.scale, tx: origTx + dx, ty: origTy + dy });
}
});

const endDrag = (ev) => {
if (pointerId === null || ev.pointerId !== pointerId) return;
if (dragging) {
suppressClickUntil = Date.now() + 90;
vp.classList.remove("is-panning");
try { vp.releasePointerCapture(pointerId); } catch { /* ignore */ }
}
dragging = false;
pointerId = null;
};
vp.addEventListener("pointerup", endDrag);
vp.addEventListener("pointercancel", endDrag);

vp.addEventListener("click", (ev) => {
if (Date.now() < suppressClickUntil) {
ev.preventDefault();
ev.stopPropagation();
}
}, true);

vp.addEventListener("dblclick", (ev) => {
if (ev.target.closest && ev.target.closest(".svg-node")) return;
userMoved = false;
fitView({ preferReadable: false });
});

btnOut?.addEventListener("click", () => zoomAt(1 / 1.22));
btnIn?.addEventListener("click", () => zoomAt(1.22));
btnReset?.addEventListener("click", () => { userMoved = false; fitView({ preferReadable: false }); });
btnFit?.addEventListener("click", () => { userMoved = false; fitView({ preferReadable: false }); });
btnMax?.addEventListener("click", () => setMaximized(!isMax));

document.addEventListener("keydown", (ev) => {
if (ev.key === "Escape" && isMax) setMaximized(false);
});
window.addEventListener("resize", () => {
if (state.tab === "flow") {
if (!userMoved) fitView({ preferReadable: !isMax });
else apply(cam);
}
});

fitView({ preferReadable: true });

return {
onTabShown() {
requestAnimationFrame(() => {
if (!userMoved) fitView({ preferReadable: !isMax });
else apply(cam);
});
},
fit: fitView,
zoomAt,
setMaximized,
getState: () => ({ ...cam, isMax, minScale, maxScale: MAX_SCALE }),
};
}

// ---- Build Generic SVG Graph from Deterministic LAYOUT ----
function buildSvgCanvas() {
const svg = document.getElementById("flowSvg");
svg.setAttribute("viewBox", LAYOUT.viewBox || "0 0 760 400");

const edgesMarkup = (LAYOUT.edges || [])
.map((e) => {
const label = e.label
? `<text class="svg-edge-label" x="${e.labelX}" y="${e.labelY}" text-anchor="middle" font-size="10" paint-order="stroke" stroke="var(--bg-canvas)" stroke-width="3" stroke-linejoin="round" fill="var(--ink-3)">${esc(e.label)}</text>`
: "";
return `<path id="edge_${esc(e.id)}" data-edge="${esc(e.id)}" class="svg-edge" d="${e.d}" marker-end="url(#arr-idle)" />${label}`;
})
.join("");

const rEdge = LAYOUT.rejectEdge;
const rejectEdgeMarkup = rEdge
? `<path id="edge___reject__" data-edge="__reject__" class="svg-edge" d="${rEdge.d}" marker-end="url(#arr-danger)" style="display:none;" />`
: "";
const rejectShieldMarkup = rEdge
? `<g id="rejectShield" transform="translate(${rEdge.shield.x}, ${rEdge.shield.y})" style="display:none;">
<rect x="0" y="0" width="${rEdge.shield.w}" height="${rEdge.shield.h}" rx="8" fill="var(--danger-soft)" stroke="var(--danger)" stroke-width="1.8" />
<text x="12" y="21" font-size="11.5" font-weight="700" fill="var(--danger)">${tr("⊘ 未触发拦截盾牌", "⊘ Blocked / Bypassed")}</text>
<text id="rejectShieldReason" x="12" y="38" font-size="10" fill="var(--ink-2)">${tr("超出本 Skill 作用域", "Out of skill scope")}</text>
</g>`
: "";

const nodesMarkup = (LAYOUT.nodes || [])
.map((n, idx) => {
const km = pick(kindMeta(), n.kind) || kindMeta().llm;
const sub = (n.rules_preview && n.rules_preview[0]) || n.sublabel || "";
const numPrefix = n.requires_env ? `${tr("可选", "OPT")} · ${n.requires_env.toUpperCase()}` : `${String(idx + 1).padStart(2, "0")} · ${km.badge}`;
return `
<g class="svg-node" id="node_${esc(n.id)}" data-node="${esc(n.id)}" transform="translate(${n.x}, ${n.y})">
<title>${esc(n.label)}：${esc(km.title)}</title>
<rect class="node-box" width="${n.w}" height="${n.h}" />
<text x="10" y="20" class="mono" font-size="9.5" font-weight="700" fill="${km.color}">${esc(numPrefix)}</text>
<text id="ntitle_${esc(n.id)}" x="10" y="40" font-size="12" font-weight="700" fill="var(--ink-1)">${esc(n.label)}</text>
<text id="nsub_${esc(n.id)}" x="10" y="58" font-size="10.2" fill="var(--ink-2)">${esc(sub.slice(0, 18))}</text>
</g>
`;
})
.join("");

const mascotType = state.mascot || resolveActiveMascot();
const mascotMarkup = mascotType === "none" ? "" : `<g id="patrolMascot" data-mascot="${esc(mascotType)}" transform="translate(85, 160)">${mascotInnerSvg(mascotType)}</g>`;

svg.innerHTML = `
<defs>
<marker id="arr-idle" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
<path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="var(--edge-idle)" />
</marker>
<marker id="arr-active" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto">
<path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="var(--accent)" />
</marker>
<marker id="arr-danger" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto">
<path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="var(--danger)" />
</marker>
</defs>
<g id="edgesLayer">${edgesMarkup}${rejectEdgeMarkup}</g>
<g id="nodesLayer">${nodesMarkup}</g>
${rejectShieldMarkup}
${mascotMarkup}
`;

svg.querySelectorAll(".svg-node").forEach((el) => {
el.addEventListener("click", () => {
hideNodePop();
openDrawer(el.dataset.node);
});
// The node body keeps its 18-character preview; the full rules show on hover.
el.addEventListener("mouseenter", () => showNodePop(el));
el.addEventListener("mouseleave", hideNodePop);
});
}

// ---- Node hover card: the node's full rules_preview + where they come from ----
function hideNodePop() {
const pop = document.getElementById("nodePop");
if (pop) pop.hidden = true;
}

function showNodePop(el) {
const pop = document.getElementById("nodePop");
const n = nodeBoxMap.get(el.dataset.node);
const col = el.closest(".svg-canvas-col");
if (!pop || !n || !col) return;
const km = pick(kindMeta(), n.kind) || kindMeta().llm;
const rules = strList(n.rules_preview).map(norm).filter(Boolean);
const file = n.source_ref && typeof n.source_ref.file === "string" ? n.source_ref.file : "";
const lines = Array.isArray(n.source_ref?.lines) ? n.source_ref.lines.map(Number) : [];
const src = file && lines.length === 2 && lines.every(Number.isFinite)
? `${file} · L${lines[0]}–L${lines[1]}`
: file;
pop.innerHTML = `
<strong class="np-title">${esc(n.label)}</strong>
<span class="np-kind">${esc(km.title)}</span>
${rules.length
? `<ul class="np-rules">${rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>`
: `<p class="np-none">${tr("这个节点没有单独的规则条目。", "noNodeRules")}</p>`}
${src ? `<span class="np-src mono">${esc(src)}</span>` : ""}
<span class="np-hint">${tr("点击节点可以看原文 ›", "clickSrc")}</span>
`;
pop.hidden = false;
// Below the node, centred on it, and always inside the column (the column clips overflow).
const c = col.getBoundingClientRect();
const b = el.getBoundingClientRect();
const p = pop.getBoundingClientRect();
const left = Math.max(8, Math.min(b.left - c.left + col.scrollLeft + b.width / 2 - p.width / 2, col.scrollLeft + c.width - p.width - 8));
let top = b.bottom - c.top + col.scrollTop + 10;
if (top + p.height > col.scrollTop + c.height - 8) top = Math.max(8, b.top - c.top + col.scrollTop - p.height - 10);
pop.style.left = `${left}px`;
pop.style.top = `${top}px`;
}

// ---- Tab 1 Rendering ----
function toggleTokenDelta(t) {
if (typeof t.token_delta === "number" && Number.isFinite(t.token_delta)) return t.token_delta;
const filesMap = new Map((IR.audit?.files || []).map((f) => [f.path, Number(f.tokens) || 0]));
let sum = 0;
const seen = new Set();
for (const n of IR.flow?.nodes || []) {
if (n.requires_env !== t.id) continue;
for (const a of n.assets || []) {
if (filesMap.has(a) && !seen.has(a)) {
seen.add(a);
sum += filesMap.get(a);
}
}
}
return sum;
}

function renderWhatIfBar() {
const topbar = document.querySelector("#tab-flow .flow-topbar");
if (!topbar) return;
let bar = document.getElementById("whatIfBar");
const toggles = IR.env_toggles || [];
if (!toggles.length) {
if (bar) bar.hidden = true;
return;
}
if (!bar) {
bar = document.createElement("div");
bar.id = "whatIfBar";
bar.className = "whatif-bar";
topbar.insertAdjacentElement("afterend", bar);
}
const allNodes = IR.flow?.nodes || [];
const activeNodes = allNodes.filter((n) => !n.requires_env || Boolean(envState[n.requires_env])).length;
const fullTok = Number(IR.meta?.token_budget?.full) || 0;
let savedTok = 0;
const degraded = [];
for (const t of toggles) {
const delta = toggleTokenDelta(t);
if (!envState[t.id]) {
savedTok += Math.max(0, delta);
const note = norm(t.capability_note) || norm(allNodes.find((n) => n.requires_env === t.id)?.disabled_sublabel) || norm(t.hint) || `关闭「${t.label}」`;
degraded.push(note);
}
}
const estTok = Math.max(Number(IR.meta?.token_budget?.entry) || 0, fullTok - savedTok);
bar.hidden = false;
bar.innerHTML = `
<span>${tr("What-If 实时推演：有效节点", "What-If Preview · Active nodes")} <strong>${activeNodes}/${allNodes.length}</strong>${fullTok > 0 ? ` · ${tr("预计上下文", "Est. context")} <strong>${estTok.toLocaleString("en-US")} tok</strong>` : ""}${savedTok > 0 ? ` <span class="whatif-saved">(${tr("已省", "saved")} ${savedTok.toLocaleString("en-US")} tok)</span>` : ""}</span>
<span>${degraded.length ? `${tr("当前降级：", "Degraded: ")}${esc(degraded.join(tr("；", "; ")))}` : tr("全能力开启", "All capabilities enabled")}</span>
`;
}

function renderEnvToggles() {
const host = document.getElementById("envTogglesHost");
const toggles = IR.env_toggles || [];
if (!toggles.length) {
host.innerHTML = `<span class="tag">${tr("零外部可选依赖", "Zero optional external deps")}</span>`;
renderWhatIfBar();
return;
}
host.innerHTML = toggles
.map((t) => `
<button class="env-switch ${envState[t.id] ? "on" : ""}" data-env-toggle="${esc(t.id)}" role="switch" aria-checked="${Boolean(envState[t.id])}" title="${esc(t.hint || "")}">
<span>${esc(t.label)}</span>
<span class="sw-track"><span class="sw-thumb"></span></span>
</button>
`)
.join("");
host.querySelectorAll("[data-env-toggle]").forEach((btn) => {
btn.addEventListener("click", () => {
cancelAutoTour();
stopPlayback();
state.isPlaying = false;
const id = btn.dataset.envToggle;
envState[id] = !envState[id];
state.stepIdx = 0;
const tObj = toggles.find((x) => x.id === id);
if (tObj) {
showToast(envState[id] ? `已开启：${tObj.label}` : `已关闭：${tObj.label}${tObj.hint ? `（${tObj.hint}）` : ""}`);
}
renderFlowStudio();
});
});
renderWhatIfBar();
}

function renderScenarioPills() {
const host = document.getElementById("scenarioPills");
host.innerHTML = SORTED_SCENARIOS
.map((s) => {
const isVio = s.outcome === "violation";
const isMiss = s.outcome === "miss";
const cls = isVio ? "sc-pill-violation" : isMiss ? "sc-pill-miss" : "";
const note = isVio ? tr("⚡ 踩红线", "⚡ Redline") : (isEnUi() ? (isMiss ? "Bypass" : "Example") : (isMiss ? "婉拒" : "示例"));
const tip = isVio ? tr("红线违规拦截与 Mutant 反例推演（示例剧本）", "tipVio") : isMiss ? tr("超范围婉拒示例剧本，不是真实执行记录", "tipMiss") : tr("正常命中示例剧本，不是真实执行记录", "tipHit");
return `<button class="sc-pill ${cls} ${s.id === state.scenarioId ? "active" : ""}" data-sc="${esc(s.id)}" title="${tip}">${esc(s.title)} <span class="sc-pill-note">${note}</span></button>`;
})
.join("");
host.querySelectorAll(".sc-pill").forEach((b) => {
b.addEventListener("click", () => {
cancelAutoTour();
stopPlayback();
state.isPlaying = false;
state.scenarioId = b.dataset.sc;
state.stepIdx = 0;
state.previewCmp = "after";
state.previewStateIdx = 0;
state.violationView = "guard";
renderFlowStudio();
});
});
}

// ② 怎么运转 用的是 AI 写的示例剧本，不是真实执行记录；⑤ 哪些没验证 是 AI 自述。
function renderFlowNote() {
const host = document.getElementById("flowNote");
if (!host) return;
host.innerHTML = tr("这一步是<strong>示例剧本</strong>：节点和走向由 AI 依据源文件解读而来，<strong>不是真实执行记录</strong>；原文出处见每个节点标注的行号。", "flowNote");
host.hidden = false;
}

function findCatalogRuleById(ruleId) {
if (!ruleId) return null;
for (const g of IR.catalog || []) {
for (const it of g.items || []) {
if (it.id === ruleId) return it;
}
}
return null;
}

function renderOutputColumn(sc) {
const col = document.getElementById("outColumn");
const out = sc?.output || {};
const kind = out.kind || "report";

const envBadges = (out.env_notes || [])
.filter((n) => matchesEnv(n.when))
.map((n) => `<span class="tag">${esc(n.tag)}</span>`)
.join(" ");

if (sc?.outcome === "violation") {
const rule = findCatalogRuleById(sc.mutated_rule_id);
const bypass = sc.if_bypassed || null;
const hasMutant = Boolean(bypass || rule?.do_dont);
const mode = hasMutant && state.violationView === "mutant" ? "mutant" : "guard";
col.innerHTML = `
<div class="col-kicker"><span>${tr("03 / 红线拦截与破坏推演", "kVio")}</span><span class="tag tag-danger">${esc(out.badge || tr("⚡ 红线守卫", "guardBadge"))}</span></div>
${hasMutant ? `
<div style="display:flex;gap:4px;">
<button class="sc-pill ${mode === "guard" ? "active" : ""}" style="flex:1;padding:4px 6px;font-size:11px;" data-vio-mode="guard">${tr("守卫拦截（默认）", "guardBtn")}</button>
<button class="sc-pill sc-pill-violation ${mode === "mutant" ? "active" : ""}" style="flex:1;padding:4px 6px;font-size:11px;" data-vio-mode="mutant">${tr("假设删掉红线 (Mutant)", "mutBtn")}</button>
</div>
` : ""}
${mode === "guard" ? `
<div class="vio-box vio-guard">
<strong style="color:var(--danger-ink);">${tr("⊘ 守卫当场拦下违规操作", "guardHit")}</strong>
<p style="color:var(--ink-2);">${annotate(sc.guard_refusal || sc.reject_reason || out.summary || "")}</p>
${rule ? `<button type="button" class="vio-jump" data-jump-rule="${esc(rule.id)}">${tr("查看关联红线：", "inspectRedline")}${esc(rule.code || rule.id)} ${esc(rule.title)} ›</button>` : ""}
</div>
` : `
<div class="vio-box vio-mutant">
<strong style="color:var(--danger-ink);">${tr("⚠ 若移除该红线（Mutant 失效后果）", "mutTitle")}${bypass?.severity ? ` · ${esc(bypass.severity)}` : ""}</strong>
${bypass?.title ? `<div style="font-weight:700;color:var(--ink-1);">${esc(bypass.title)}</div>` : ""}
${bypass?.symptom ? `<p style="color:var(--ink-2);">${annotate(bypass.symptom)}</p>` : ""}
${rule?.do_dont ? `
<div class="dd-strip">
<p class="dd-dont"><span>${tr("✗ 绕过后（违规反例）", "mutDont")}</span>${esc(rule.do_dont.dont)}</p>
<p class="dd-do"><span>${tr("✓ 守卫生效（正确做法）", "mutDo")}</span>${esc(rule.do_dont.do)}</p>
</div>
` : ""}
</div>
`}
`;
col.querySelectorAll("[data-vio-mode]").forEach((b) => {
b.addEventListener("click", () => {
cancelAutoTour();
state.violationView = b.dataset.vioMode;
renderOutputColumn(sc);
});
});
col.querySelectorAll("[data-jump-rule]").forEach((b) => {
b.addEventListener("click", () => {
const r = findCatalogRuleById(b.dataset.jumpRule);
state.ruleGroup = "all";
state.ruleLevel = "redline";
state.ruleQuery = r?.title || b.dataset.jumpRule;
const inp = document.getElementById("ruleSearchInput");
if (inp) inp.value = state.ruleQuery;
renderRuleFilters();
renderRulesGrid();
tabs.activateTab("rules");
});
});
return;
}

if (kind === "ui_preview" && out.preview_states) {
const states = out.preview_states;
const activeSt = states[state.previewStateIdx] || states[0];
col.innerHTML = `
<div class="col-kicker"><span>${tr("03 / 你会得到什么", "03 / What You Get")}</span><span class="tag tag-ok">${esc(out.badge || tr("代码 + 存证", "Output"))}</span></div>
<div style="display:flex;gap:4px;">
<button class="sc-pill ${state.previewCmp === "after" ? "active" : ""}" style="flex:1;padding:4px 6px;font-size:11px;" data-cmp="after">${esc(out.after_label || tr("启用后", "After"))}</button>
<button class="sc-pill ${state.previewCmp === "before" ? "active" : ""}" style="flex:1;padding:4px 6px;font-size:11px;" data-cmp="before">${esc(out.before_label || tr("启用前", "Before"))}</button>
</div>
${state.previewCmp === "after" ? `
<div style="background:var(--bg-surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px;">
<div style="display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap;">
${states.map((st, idx) => `<button class="tag ${idx === state.previewStateIdx ? "tag-accent" : ""}" data-st="${idx}">${esc(st.label)}</button>`).join("")}
</div>
<div style="font-size:12px;color:var(--ink-2);line-height:1.55;">
<strong style="color:${activeSt.is_error ? "var(--danger)" : "var(--ink-1)"};">${esc(activeSt.title)}</strong><br/>
${esc(activeSt.body)}
</div>
</div>
` : `
<div style="padding:12px;border-radius:8px;background:linear-gradient(135deg,#6D5DFC,#EC4899);color:#fff;font-size:12px;">
<strong>${esc(out.before_title || tr("未启用 Skill 默认输出", "Default Output Without Skill"))}${tr("：", ": ")}</strong>${esc(out.before_desc || "")}
</div>
`}
${(out.highlights && out.highlights.length) ? `<div style="display:flex;flex-wrap:wrap;gap:5px;">${out.highlights.map((h) => `<span class="tag tag-ok">✓ ${esc(h)}</span>`).join("")}</div>` : ""}
${envBadges ? `<div style="font-size:11.5px;color:var(--ink-2);margin-top:auto;padding-top:8px;border-top:1px dashed var(--border);">${tr("当前开关状态：", "Active toggles: ")}${envBadges}</div>` : ""}
`;
col.querySelectorAll("[data-cmp]").forEach((b) => b.addEventListener("click", () => { state.previewCmp = b.dataset.cmp; renderOutputColumn(sc); }));
col.querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", () => { state.previewStateIdx = Number(b.dataset.st); renderOutputColumn(sc); }));
return;
}

if (kind === "report") {
col.innerHTML = `
<div class="col-kicker"><span>${tr("03 / 你会得到什么", "03 / What You Get")}</span><span class="tag tag-accent">${esc(out.badge || tr("只读报告", "Report"))}</span></div>
<div style="background:var(--bg-surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px;display:flex;flex-direction:column;gap:8px;font-size:12px;">
${(out.items || []).map((it) => `
<div>
<span class="tag ${it.level === "P1" || it.level === "P0" ? "tag-danger" : "tag-accent"}">${esc(it.level)}</span>
<strong>${esc(it.title)}</strong><br/>
<span style="color:var(--ink-2);">${esc(it.detail)}</span>
</div>
`).join("")}
</div>
<p style="font-size:11.5px;color:var(--ink-3);margin-top:auto;">${esc(out.summary || "")}</p>
`;
return;
}

if (kind === "code_diff") {
col.innerHTML = `
<div class="col-kicker"><span>${tr("03 / 你会得到什么", "03 / What You Get")}</span><span class="tag tag-ok">${esc(out.badge || tr("精准直改", "Targeted Diff"))}</span></div>
<pre class="code-excerpt" style="font-size:11px;padding:10px;">${esc(out.diff || "")}</pre>
<p style="font-size:12px;color:var(--ink-2);">${esc(out.summary || "")}</p>
`;
return;
}

// bypass / miss
col.innerHTML = `
<div class="col-kicker"><span>${tr("03 / 你会得到什么", "03 / What You Get")}</span><span class="tag tag-danger">${esc(out.badge || tr("Skill 未触发", "Not Triggered"))}</span></div>
<div style="background:var(--danger-soft);border:1px solid var(--danger);border-radius:var(--radius-sm);padding:12px;font-size:12.5px;">
<strong style="color:var(--danger);">⊘ ${esc(out.title || tr("旁路放行 · 0 额外 Token 消耗", "Bypassed · 0 Extra Token Cost"))}</strong>
<p style="color:var(--ink-2);margin-top:5px;">${esc(sc.reject_reason || out.summary || "")}</p>
</div>
`;
}

function syncStepVisuals(animateEdge) {
const sc = getScenario();
const steps = resolveSteps(sc);
if (!steps.length) return;
if (state.stepIdx >= steps.length) state.stepIdx = steps.length - 1;

const cur = steps[state.stepIdx];
const isMiss = sc.outcome === "miss" || sc.outcome === "violation";
const showReject = isMiss && (cur.isReject || state.stepIdx === steps.length - 1);

// Update optional env node labels dynamically
(LAYOUT.nodes || []).forEach((n) => {
if (!n.requires_env) return;
const enabled = Boolean(envState[n.requires_env]);
const tEl = document.getElementById(`ntitle_${n.id}`);
const sEl = document.getElementById(`nsub_${n.id}`);
if (tEl) tEl.textContent = enabled ? n.label : (n.disabled_label || `${n.label} (已关)`);
if (sEl) sEl.textContent = enabled ? ((n.rules_preview && n.rules_preview[0]) || n.sublabel || "") : (n.disabled_sublabel || "条件关闭·自动降级");
});

// Reject shield visibility
const rEdgeEl = document.getElementById("edge___reject__");
const rShieldEl = document.getElementById("rejectShield");
const rReasonEl = document.getElementById("rejectShieldReason");
if (rEdgeEl) rEdgeEl.style.display = isMiss ? "block" : "none";
if (rShieldEl) rShieldEl.style.display = showReject ? "block" : "none";
if (rReasonEl) {
rReasonEl.textContent = sc.reject_short || (sc.outcome === "violation" ? "红线守卫拦截" : "超出本 Skill 作用域");
}

// Nodes styling
const routeSet = new Set(steps.map((s) => s.node));
const passedSet = new Set(steps.slice(0, state.stepIdx + 1).map((s) => s.node));
const trace = state.activeTrace;
const traceVisited = new Set(trace?.visitedNodes || []);
const traceMissed = new Set((trace?.missedRequiredNodes || []).map((m) => m.id));
const traceVio = new Set((trace?.violations || []).map((v) => v.node).filter(Boolean));
document.querySelectorAll("#flowSvg .svg-node").forEach((el) => {
const nid = el.dataset.node;
const nData = nodeBoxMap.get(nid);
const envOff = nData && nData.requires_env && !envState[nData.requires_env];
el.classList.remove("active", "passed", "dimmed", "bypassed", "trace-visited", "trace-missed", "trace-violation");
if (trace) {
if (traceVio.has(nid)) el.classList.add("trace-violation");
else if (traceVisited.has(nid)) el.classList.add("trace-visited");
else if (traceMissed.has(nid)) el.classList.add("trace-missed");
else el.classList.add("dimmed");
} else if (nid === cur.node && !showReject) el.classList.add("active");
else if (passedSet.has(nid)) el.classList.add("passed");
else if (!routeSet.has(nid) || envOff) el.classList.add("dimmed", "bypassed");
});

// Edges styling
document.querySelectorAll("#flowSvg .svg-edge").forEach((el) => {
el.classList.remove("traversed", "flowing", "rejected");
if (el.dataset.edge !== "__reject__") el.setAttribute("marker-end", "url(#arr-idle)");
});
for (let i = 0; i <= state.stepIdx; i++) {
const eid = steps[i].edge;
if (!eid) continue;
const edgeEl = document.getElementById(`edge_${eid}`);
if (!edgeEl) continue;
if (eid === "__reject__") {
edgeEl.classList.add("rejected");
} else {
edgeEl.setAttribute("marker-end", "url(#arr-active)");
edgeEl.classList.add(i === state.stepIdx ? "flowing" : "traversed");
}
}

if (animateEdge && cur.edge) animator.animateAlongEdge(cur.edge, cur.node, showReject);
else animator.placeMascot(cur.node, showReject);

// Controls & Narration
document.getElementById("stepCounter").textContent = `${state.stepIdx + 1} / ${steps.length}`;
document.getElementById("btnPrev").disabled = state.stepIdx === 0;
document.getElementById("btnNext").disabled = state.stepIdx === steps.length - 1;
document.getElementById("btnPlay").textContent = state.isPlaying ? tr("⏸ 暂停", "⏸ Pause") : tr("▶ 播放", "▶ Play");
document.getElementById("curStepTag").textContent = tr(`第 ${state.stepIdx + 1} 步`, `Step ${state.stepIdx + 1}`);
document.getElementById("curStepTitle").innerHTML = annotate(cur.title);
document.getElementById("curStepDesc").innerHTML = annotate(cur.detail);

// Expandable timeline
const tl = document.getElementById("timelineDrawer");
tl.classList.toggle("open", state.allStepsOpen);
document.getElementById("btnAllSteps").textContent = state.allStepsOpen
? tr(`收起全部步骤 (${steps.length})`, `Hide All Steps (${steps.length})`)
: tr(`展开全部步骤 (${steps.length})`, `Show All Steps (${steps.length})`);
tl.innerHTML = steps
.map((s, idx) => `
<button class="tl-item ${idx === state.stepIdx ? "active" : ""}" data-jump="${idx}">
<strong style="font-size:12px;">${idx + 1}. ${annotate(s.title)}</strong>
<span style="font-size:11.5px;color:var(--ink-2);">${annotate(s.detail)}</span>
</button>
`)
.join("");
tl.querySelectorAll("[data-jump]").forEach((b) => {
b.addEventListener("click", () => {
stopPlayback();
state.isPlaying = false;
state.stepIdx = Number(b.dataset.jump);
syncStepVisuals(true);
});
});
}

function renderFlowStudio() {
const sc = getScenario();
if (!sc) return;
renderScenarioPills();
renderFlowNote();
renderEnvToggles();

document.getElementById("inActionTag").textContent = sc.action_tag || sc.outcome;
document.getElementById("inPromptBubble").textContent = `「${sc.prompt || ""}」`;
const scenarioNoteEl = document.getElementById("inScenarioNote");
if (scenarioNoteEl) scenarioNoteEl.hidden = false;
document.getElementById("inFilesList").innerHTML = (sc.context_files || [])
.map((f) => `
<button class="file-chip" data-open-src="${esc(f)}">
<span class="mono">${esc(f)}</span>
<span style="font-size:11px;color:var(--accent-ink);">${tr("查看 ›", "Inspect ›")}</span>
</button>
`)
.join("");
document.querySelectorAll("[data-open-src]").forEach((b) => {
b.addEventListener("click", () => openDrawer(b.dataset.openSrc));
});

const inputSummaryHost = document.getElementById("inRequirementsTags");
inputSummaryHost.innerHTML = (IR.overview?.how_to_use?.inputs || [])
.slice(0, 3)
.map((inp) => `<span class="tag ${inp.required ? "tag-accent" : ""}">${inp.required ? tr("必需", "Required") : tr("可选", "Optional")}: ${esc(inp.short || inp.name)}</span>`)
.join("");

renderOutputColumn(sc);
syncStepVisuals(false);
renderTraceBar();
}

// Client-side trace parser (mirrors src/trace-parser.mjs for offline .jsonl drop-in replay)
function parseClientTrace(rawText) {
const nodes = IR.flow?.nodes || [];
const lines = String(rawText || "").trim().split(/\r?\n/);
const rawEvents = [];
if (String(rawText || "").trim().startsWith("[")) {
try {
const arr = JSON.parse(rawText);
if (Array.isArray(arr)) rawEvents.push(...arr);
} catch { /* ignore */ }
} else {
for (const ln of lines) {
const s = ln.trim();
if (!s || s.startsWith("#")) continue;
try { rawEvents.push(JSON.parse(s)); } catch { /* ignore */ }
}
}
const normP = (p) => String(p || "").replace(/\\/g, "/").replace(/^\.\//, "").trim();
const visited = [];
const visitedSet = new Set();
const steps = [];
const violations = [];
let sawGatePass = false;
const hasReqGate = nodes.some((n) => (n.kind === "gate" || n.kind === "filter") && !n.requires_env);

for (const r of rawEvents) {
if (!r || typeof r !== "object") continue;
let kind = typeof r.event === "string" ? r.event.toLowerCase() : "";
let file = normP(r.file || r.path || "");
let cmd = typeof r.cmd === "string" ? r.cmd : "";
const exit = typeof r.exit === "number" ? r.exit : null;
if (!kind && (r.name || r.tool)) {
const tn = String(r.name || r.tool).toLowerCase();
const inp = r.input || r.arguments || {};
if (/(^read|view_file)/.test(tn)) { kind = "read"; file = normP(inp.file_path || inp.Path || inp.path || ""); }
else if (/(write|edit)/.test(tn)) { kind = "write"; file = normP(inp.file_path || inp.Path || inp.path || ""); }
else if (/(bash|run_command|shell)/.test(tn)) { kind = "tool"; cmd = String(inp.command || inp.CommandLine || inp.cmd || ""); }
}
if (!kind) continue;
let nid = r.node && nodes.some((n) => n.id === r.node) ? r.node : null;
if (!nid && file) {
const fl = file.toLowerCase();
const hit = nodes.find((n) => [...(n.assets || []), n.source_ref?.file].filter(Boolean).some((a) => {
const al = normP(a).toLowerCase();
return fl === al || fl.endsWith("/" + al);
}));
if (hit) nid = hit.id;
}
if (!nid && cmd) {
const cl = cmd.toLowerCase();
const hit = nodes.find((n) => (n.kind === "gate" && /\b(validate|check|audit|verify|test)\b/.test(cl)) || (n.kind === "script" && /\b(scan|build|render|compile)\b/.test(cl)));
if (hit) nid = hit.id;
}
if (!nid && kind === "write") nid = (nodes.find((n) => n.stage === "output") || nodes[nodes.length - 1])?.id || null;
if (!nid) continue;
const nObj = nodes.find((n) => n.id === nid);
let status = "ok";
if (exit !== null && exit !== 0) {
status = "violation";
violations.push({ step: steps.length + 1, node: nid, reason: `退出码 ${exit}：${cmd.slice(0, 60)}` });
}
if (nObj && (nObj.kind === "gate" || nObj.kind === "filter") && (exit === null || exit === 0)) sawGatePass = true;
if (kind === "write" && hasReqGate && !sawGatePass) {
status = "violation";
violations.push({ step: steps.length + 1, node: nid, reason: `未过校验门禁即写入 ${file || "产物"}` });
}
if (!visitedSet.has(nid)) { visitedSet.add(nid); visited.push(nid); }
steps.push({ idx: steps.length + 1, node: nid, action: kind === "read" ? `读取 ${file}` : kind === "write" ? `输出 ${file}` : (cmd.slice(0, 40) || kind), detail: r.note || cmd || file, status });
}
const missedRequiredNodes = nodes.filter((n) => !n.requires_env && n.kind !== "human" && !visitedSet.has(n.id)).map((n) => ({ id: n.id, label: n.label }));
return { totalEvents: rawEvents.length, matchedEvents: steps.length, visitedNodes: visited, missedRequiredNodes, violations, steps };
}

function renderTraceBar() {
const footer = document.querySelector("#tab-flow .playback-footer");
if (!footer) return;
let host = document.getElementById("traceBar");
if (!host) {
host = document.createElement("div");
host.id = "traceBar";
host.className = "trace-bar";
footer.appendChild(host);
}
const tr = state.activeTrace;
if (!tr) {
host.innerHTML = `
<span>${isEnUi() ? "Trace replay (offline, never uploaded):" : "真实轨迹复盘（离线解析，不上传数据）："}</span>
<label class="btn" style="cursor:pointer;">${isEnUi() ? "Import Trace (.jsonl)" : "导入执行日志 (.jsonl)"}<input type="file" id="traceFileInput" accept=".jsonl,.json,.log,.txt" hidden></label>
`;
const inp = document.getElementById("traceFileInput");
if (inp) {
inp.addEventListener("change", (ev) => {
const f = ev.target.files?.[0];
if (!f) return;
const reader = new FileReader();
reader.onload = () => {
cancelAutoTour();
stopPlayback();
state.isPlaying = false;
state.activeTrace = parseClientTrace(String(reader.result || ""));
syncStepVisuals(false);
renderTraceBar();
showToast(`已导入 ${state.activeTrace.matchedEvents} 条轨迹事件`);
};
reader.readAsText(f);
});
}
return;
}
const vioHtml = (tr.violations || []).length
? `<span class="tag tag-danger">违规 ${tr.violations.length} 处</span>`
: `<span class="tag tag-ok">0 跳步违规</span>`;
const missHtml = (tr.missedRequiredNodes || []).length
? `<span class="tag">漏走必经节点 ${tr.missedRequiredNodes.length} 个</span>`
: `<span class="tag tag-ok">必经节点全覆盖</span>`;
host.innerHTML = `
<div style="width:100%;display:flex;flex-direction:column;gap:6px;">
<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
<strong>真实执行轨迹复盘</strong>
<span class="tag">匹配 ${tr.matchedEvents}/${tr.totalEvents} 事件</span>
<span class="tag">经过 ${tr.visitedNodes.length} 节点</span>
${missHtml}${vioHtml}
</div>
<button type="button" class="btn" id="btnClearTrace">退出复盘</button>
</div>
${(tr.violations || []).length ? `<div style="font-size:11.5px;color:var(--danger-ink);">${tr.violations.map((v) => `• 第 ${v.step} 步：${esc(v.reason)}`).join("<br>")}</div>` : ""}
<div class="trace-pills">
${(tr.steps || []).slice(0, 14).map((s) => `<button type="button" class="trace-step ${s.status === "violation" ? "is-vio" : ""}" data-trace-node="${esc(s.node)}" title="${esc(s.detail || "")}">${s.idx}. ${esc(s.action)}</button>`).join("")}
</div>
</div>
`;
document.getElementById("btnClearTrace")?.addEventListener("click", () => {
state.activeTrace = null;
syncStepVisuals(false);
renderTraceBar();
});
host.querySelectorAll("[data-trace-node]").forEach((b) => {
b.addEventListener("click", () => openDrawer(b.dataset.traceNode));
});
}

function autoAdvance() {
if (!state.isPlaying) return;
const steps = resolveSteps(getScenario());
if (state.stepIdx >= steps.length - 1) {
state.isPlaying = false;
cancelAutoTour();
syncStepVisuals(false);
return;
}
state.timerId = setTimeout(() => {
state.stepIdx++;
syncStepVisuals(true);
autoAdvance();
}, state.speedMs);
}

function paintGlossaryList() {
const host = document.getElementById("glossaryList");
const tabsHost = document.getElementById("glossaryTabs");
if (!host) return;
const sp = GLOSSARY_SPECIAL;
const gn = GLOSSARY_GENERAL;
const total = sp.length + gn.length;
if (tabsHost) {
const choices = [
{ id: "all", label: `${tr("全部", "All")} (${total})` },
...(sp.length ? [{ id: "special", label: `${tr("本技能专用", "Skill-Specific")} (${sp.length})` }] : []),
...(gn.length ? [{ id: "general", label: `${tr("通用术语", "General")} (${gn.length})` }] : []),
];
if (!choices.some((c) => c.id === GLOSSARY_FILTER)) GLOSSARY_FILTER = "all";
tabsHost.innerHTML = choices
.map((c) => `<button type="button" class="gl-tab ${GLOSSARY_FILTER === c.id ? "is-on" : ""}" role="tab" aria-selected="${GLOSSARY_FILTER === c.id}" data-gl-filter="${c.id}">${esc(c.label)}</button>`)
.join("");
}
const section = (title, tag, items, cls) => {
if (!items.length) return "";
return `
<section class="gl-sec">
<div class="gl-sec-head"><strong>${esc(title)}</strong><span class="gl-sec-count">${items.length} ${tr("条", "items")}</span></div>
<dl class="glossary-list">
${items.map((g) => `
<div class="glossary-item">
<dt><span>${esc(g.term)}</span><span class="gl-badge ${cls}">${esc(tag)}</span></dt>
<dd>${esc(g.plain)}</dd>
</div>
`).join("")}
</dl>
</section>`;
};
const showSp = GLOSSARY_FILTER === "all" || GLOSSARY_FILTER === "special";
const showGn = GLOSSARY_FILTER === "all" || GLOSSARY_FILTER === "general";
host.innerHTML =
(showSp ? section(tr("本技能专用术语", "Skill-Specific Terms"), tr("专用", "Skill"), sp, "gl-badge-special") : "") +
(showGn ? section(tr("通用术语（含底层权限）", "General Terms & Permissions"), tr("通用", "General"), gn, "gl-badge-general") : "");
}

function renderGlossary() {
buildGlossary();
const btn = document.getElementById("glossaryBtn");
const count = document.getElementById("glossaryCount");
const total = GLOSSARY_SPECIAL.length + GLOSSARY_GENERAL.length;
if (!total) {
btn.hidden = true;
return;
}
btn.hidden = false;
count.textContent = String(total);
paintGlossaryList();
}

function openGlossary() {
closeDrawer();
document.getElementById("glossaryDrawer").classList.add("open");
document.getElementById("drawerBackdrop").classList.add("open");
}

// ---- Tab 2: Overview ----
function toggleHidden(id, hidden) {
const el = document.getElementById(id);
if (el) el.hidden = hidden;
}

function buildTryPrompt(meta, samplePrompt, lang) {
const m = meta || {};
const url = safeUrl(m.url);
const gh = safeUrl(m.gh);
const primary = url || gh;
if (!primary) return "";
const fallback = gh && gh !== primary ? gh : "";
const name = norm(m.name) || norm(m.id) || "Skill";
const sample = norm(samplePrompt);
const isEn = typeof lang === "string" ? lang.toLowerCase().startsWith("en") : isEnUi();
if (isEn) {
const src = fallback ? `${primary}, or GitHub: ${fallback}` : primary;
return sample
? `Please fetch and read the open-source Agent Skill "${name}" online (${src}) without installing it or modifying my local skill setup. Follow its rules and workflow strictly to complete this task (replace with your own brief if needed): ${sample}`
: `Please fetch and read the open-source Agent Skill "${name}" online (${src}) without installing it or modifying my local skill setup. Follow its rules and workflow strictly for this task: [Paste your specific request here]`;
}
const src = fallback ? `${primary}，或 GitHub 源码：${fallback}` : primary;
return sample
? `请先联网阅读开源 Skill「${name}」的完整说明（${src}），无需在本机下载安装，也不要改动我的本地技能配置。读完后严格遵循其中的流程与红线，帮我完成这个任务（可将下方需求替换为你的实际需求）：${sample}`
: `请先联网阅读开源 Skill「${name}」的完整说明（${src}），无需在本机下载安装，也不要改动我的本地技能配置。读完后严格遵循其中的流程与红线，帮我完成下面的任务：【在此替换为你的具体需求】`;
}

// ---- Source strip: install command, outbound links, badges, and one quiet provenance badge ----
function renderSourceStrip() {
const m = IR.meta || {};
const host = document.getElementById("sourceStrip");
const install = norm(m.install);
const url = safeUrl(m.url);
const gh = safeUrl(m.gh);
const samplePrompt = (IR.overview?.how_to_use?.prompts || []).find((x) => norm(x)) || "";
const tryPrompt = buildTryPrompt(m, samplePrompt, activeLang);
const links = [];
if (url) links.push(`<a class="source-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${tr("skills.sh 页面 ↗", "shLink")}</a>`);
if (gh) links.push(`<a class="source-link" href="${esc(gh)}" target="_blank" rel="noopener noreferrer">${tr("GitHub 仓库 ↗", "ghLink")}</a>`);
links.push(`<a class="source-link" data-open-real-source href="#">${tr("看源文件原文 ↗", "rawLink")}</a>`);
const badges = [];
const evTier = DATA.buildMeta?.evidenceTier || IR.disclosure?.evidence_tier || (LIVE_CASE ? "live_tested" : "source_verified");
if (evTier === "live_tested") badges.push(`<span class="tag tag-ok" title="${tr("已通过 G1–G7 原文校验并附真实运行产物存证", "liveTested")}">${tr("✓ 实测存证", "liveTested")}</span>`);
else if (evTier === "source_verified") badges.push(`<span class="tag tag-accent" title="${tr("已通过 G1–G7 静态扫描与原文行号校验", "srcVerified")}">${tr("✓ 原文核验", "srcVerified")}${LIVE_CASE ? tr(" · 含旁证示意", "demoTag") : ""}</span>`);
else if (evTier === "catalog_only") badges.push(`<span class="tag">${tr("静态目录", "catOnly")}</span>`);
if ((DATA.buildMeta?.profile || IR.meta?.profile) === "compact") {
badges.push(`<span class="tag">${tr("轻量单屏", "compact")}</span>`);
}
if (typeof m.stars === "number" && m.stars > 0) {
const st = m.stars >= 1000 ? `${(m.stars / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(m.stars);
badges.push(`<span class="tag tag-accent">★ ${esc(st)} Stars</span>`);
}
if (norm(m.tier)) badges.push(`<span class="tag tag-accent">${esc(norm(m.tier))}</span>`);
if (norm(m.installs_text)) badges.push(`<span class="tag" title="skills.sh">${esc(norm(m.installs_text))} ${tr("次安装", "installs")}</span>`);
strList(m.tags).forEach((t) => badges.push(`<span class="tag">${esc(t)}</span>`));
strList(m.labels).forEach((t) => badges.push(`<span class="tag">${esc(t)}</span>`));

const b = DATA.buildMeta || {};
const skillDate = norm(b.skillUpdatedAt || m.updated_at || m.snapshot_date);
const galleryDate = norm(b.galleryUpdatedAt);
const dateBits = [];
if (skillDate) dateBits.push(tr(`最近更新 ${skillDate}`, `Updated ${skillDate}`));
if (galleryDate) dateBits.push(tr(`画廊更新 ${galleryDate}`, `Gallery ${galleryDate}`));
const datesHtml = dateBits.length ? `<span class="source-dates">${esc(dateBits.join(" · "))}</span>` : "";

host.hidden = false;
host.innerHTML = `
<div class="source-main">
${(install || tryPrompt) ? `<div class="install-line">${install ? `<span class="install-code">${esc(install)}</span><button class="btn" data-copy="${esc(install)}">${tr("复制安装命令", "copyInst")}</button>` : ""}${tryPrompt ? `<button class="btn btn-try" type="button" data-copy="${esc(tryPrompt)}" data-tip-title="${tr("免安装联网试用 Prompt", "Try Without Installing")}" data-tip-tag="${tr("零下载体验", "Zero Install")}" data-tip="${esc(tryPrompt)}">${tr("免安装试用 Prompt", "Try Online Prompt")}</button>` : ""}</div>` : ""}
<div class="source-links">${links.join("")}${datesHtml}</div>
</div>
<div class="source-badges">
${badges.join("")}
<div class="pv">
<button class="pv-badge" type="button" data-pv-toggle aria-expanded="false" title="${tr("本页的来历", "provTip")}">${tr("ⓘ AI 解读", "aiSummary")}</button>
<div class="pv-note" role="note">${tr("①–⑤ 五页都是 AI 读源技能文件后的改写，<strong>不是原文</strong>；③ 规则清单每条都标了源文件行号，可点开核对。", "provNote")}</div>
</div>
</div>
`;
const realLink = host.querySelector("[data-open-real-source]");
if (realLink) {
realLink.addEventListener("click", (ev) => {
ev.preventDefault();
const firstRef =
IR.catalog?.[0]?.items?.find((it) => it.source_ref?.file)?.source_ref ||
IR.flow?.nodes?.find((n) => n.source_ref?.file)?.source_ref ||
null;
openDrawer(firstRef || {
file: IR.meta?.skill_file || "SKILL.md",
title: "源技能文件",
});
});
}
}

// ---- Verdict strip (v1.1): four fact cells + highlight vs caveat ----
// Pure: every cell is left out when its data is missing, so a v1.0 IR yields no cells at all.
function verdictCells(ir) {
const m = ir?.meta || {};
const v = ir?.verdict || {};
const en = isEnUi(), p = EN_PACK();
const archTbl = (en && p?.arch) || ARCHETYPE;
const archDescTbl = (en && p?.archDesc) || ARCHETYPE_DESC;
const rigorCapTbl = (en && p?.rigor) || RIGOR_CAPTION;
const tokCapTbl = (en && p?.token) || TOKEN_CAPTION;
const setupCapTbl = (en && p?.setup) || SETUP_CAPTION;
const setupDescTbl = (en && p?.setupDesc) || SETUP_DESC;
const cells = [];
const arch = pick(archTbl, m.archetype);
if (arch) {
const tags = [];
const cat = pick((en && p?.cat) || CATEGORY, m.category) || pick(CATEGORY, m.category);
if (cat) tags.push(cat);
if (norm(m.tier)) tags.push(norm(m.tier));
if (norm(m.installs_text)) tags.push(en ? `${norm(m.installs_text)} installs` : `${norm(m.installs_text)} 次安装`);
strList(m.secondary_archetypes).forEach((s) => { const a = pick(archTbl, s); if (a) tags.push(en ? `+ ${a}` : `兼 ${a}`); });
cells.push({ id: "archetype", label: en ? "Archetype" : "能力原型", value: arch, tags, note: pick(archDescTbl, m.archetype) || "" });
}
const rigor = v.rigor || {};
if (RIGOR_TIERS.includes(rigor.tier) && norm(rigor.label)) {
cells.push({ id: "rigor", label: en ? "Rigor" : "规则硬核度", tier: rigor.tier, caption: rigorCapTbl[rigor.tier], value: norm(rigor.label), note: norm(rigor.evidence) });
}
const entry = num(m.token_budget?.entry);
const full = num(m.token_budget?.full);
const tc = v.token_cost || {};
if (Number.isFinite(entry) && Number.isFinite(full) && TOKEN_TIERS.includes(tc.tier)) {
const note = norm(tc.note);
cells.push({
id: "token", label: en ? "Token Cost" : "上下文负担", tier: tc.tier, caption: tokCapTbl[tc.tier],
value: norm(tc.label), entry, full,
note: en
? `Entry ${fmtTok(entry)} tok · Full ${fmtTok(full)} tok${note ? ". " + note : ""}`
: `入口 ${fmtTok(entry)} tok · 全量 ${fmtTok(full)} tok${note ? "。" + note : ""}`,
});
}
const setup = v.setup || {};
const setupCaption = pick(setupCapTbl, setup.tier);
if (setupCaption && norm(setup.label)) {
cells.push({
id: "setup", label: en ? "Setup" : "开箱门槛", tier: setup.tier, caption: setupCaption, value: norm(setup.label),
note: pick(setupDescTbl, setup.tier) || "",
requires: [...new Set(strList(setup.requires).map(norm).filter(Boolean))].slice(0, 6),
readOnly: v.read_only === true,
modifies: v.read_only === false && (m.archetype === "audit_critique" || m.archetype === "workflow_sop" || strList(m.permissions).includes("write_fs")),
});
}
return { cells, highlight: norm(v.highlight), caveat: norm(v.caveat) };
}

function fmtTok(n) {
return Number.isFinite(n) ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",") : "";
}

// Shape icons for the four rigor tiers: the tier is readable without colour.
function rigorIcon(tier) {
const open = '<svg class="vd-ico" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false">';
if (tier === "principles_only") return `${open}<circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
if (tier === "structured_rules") return `${open}<rect x="2.6" y="2.6" width="8.8" height="8.8" rx="1" fill="currentColor"/></svg>`;
if (tier === "script_checked") return `${open}<rect x="2" y="2" width="10" height="10" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4.5 7.2l1.9 1.9 3.2-3.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
if (tier === "verified_loop") return `${open}<circle cx="7" cy="7" r="5.2" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="7" cy="7" r="2" fill="currentColor"/></svg>`;
return "";
}

// The strip's markup, or "" when the IR has nothing to judge (every v1.0 page).
function verdictHtml(ir) {
const { cells, highlight, caveat } = verdictCells(ir);
if (!cells.length && !highlight && !caveat) return "";
const html = cells.map((c) => {
let body = "";
if (c.id === "archetype") {
body = `${c.tags.length ? `<div class="vd-tags">${c.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}${c.note ? `<p class="vd-note">${esc(c.note)}</p>` : ""}`;
} else if (c.id === "rigor") {
// The tier tag repeats the icon's meaning; it is dropped when the label already says it.
body = `${c.caption !== c.value ? `<span class="tag vd-tier">${esc(c.caption)}</span>` : ""}${c.note ? `<p class="vd-note">${esc(c.note)}</p>` : ""}`;
} else if (c.id === "token") {
const lit = TOKEN_TIERS.indexOf(c.tier) + 1;
body = `<span class="vd-bar" role="img" aria-label="${tr("上下文负担：", "Token Cost: ")}${esc(c.caption)}">${TOKEN_TIERS.map((t, i) => `<i class="${i < lit ? "is-on" : ""}"></i>`).join("")}</span>
<p class="vd-note">${esc(c.note)}</p>`;
} else if (c.id === "setup") {
body = `<div class="vd-tags">${c.caption !== c.value ? `<span class="tag vd-tier">${esc(c.caption)}</span>` : ""}${c.readOnly ? `<span class="tag vd-ro">${shieldIcon()}${tr("只读安全", "Read-Only")}</span>` : ""}${c.modifies ? `<span class="tag vd-write">${warnIcon()}${tr("会修改代码", "Modifies Files")}</span>` : ""}</div>
${c.note ? `<p class="vd-note">${esc(c.note)}</p>` : ""}
${c.requires.length ? `<div class="vd-req">${c.requires.map((r) => `<span class="vd-chip">${esc(r)}</span>`).join("")}</div>` : ""}`;
}
return `<div class="vd-cell vd-${c.id}"><span class="vd-kicker">${esc(c.label)}</span><strong class="vd-value">${c.id === "rigor" ? rigorIcon(c.tier) : ""}${esc(c.value)}</strong>${body}</div>`;
}).join("");
const pair = highlight || caveat
? `<div class="vd-pair">
${highlight ? `<p class="vd-good"><span class="vd-mark">${tr("✓ 亮点", "✓ Highlight")}</span><span>${esc(highlight)}</span></p>` : ""}
${caveat ? `<p class="vd-warn"><span class="vd-mark">${tr("! 注意", "! Caveat")}</span><span>${esc(caveat)}</span></p>` : ""}
</div>`
: "";
return `<div class="vd-grid">${html}</div>${pair}`;
}

function renderVerdictStrip() {
const host = document.getElementById("verdictStrip");
const html = verdictHtml(IR);
host.hidden = !html;
host.innerHTML = html;
}

function shieldIcon() {
return '<svg class="vd-ico" viewBox="0 0 14 14" width="12" height="12" aria-hidden="true" focusable="false"><path d="M7 1.4l4.6 1.7v3.4c0 2.9-1.9 5-4.6 6.1-2.7-1.1-4.6-3.2-4.6-6.1V3.1z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M4.8 6.9l1.6 1.6 2.8-3.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function warnIcon() {
return '<svg class="vd-ico" viewBox="0 0 14 14" width="12" height="12" aria-hidden="true" focusable="false"><path d="M7 1.8l5.6 10.1H1.4z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M7 5.4v3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="7" cy="10.2" r=".9" fill="currentColor"/></svg>';
}

// ---- Hero preview card: the effect at a glance, or the first presets ----
// The card's markup, or "" when there is nothing to show (no hero case and no presets).
function heroHtml(ir, liveCase) {
const hero = liveCase && liveCase.hero_preview ? liveCase.hero_preview : null;
const caseId = norm(hero?.case_id);
const presets = Array.isArray(ir.presets?.items) ? ir.presets.items.filter(Boolean) : [];
if (caseId) {
const thumb = safePic(hero.thumb);
const metric = norm(hero.metric_highlight);
const summary = norm(hero.summary);
// Same per-case rule as the Tab 5 line (module fn): only the case the card opens
// may promise 对比, and only when it really carries comparison material. The card opens
// the case as the stage lists it, so the lookup goes through the stage's normaliser too.
const heroCase = caseById(liveCase, caseId);
// Without the status module the card still must not promise a comparison it may not have.
const goLabel = window.PaintLiveCaseStatus?.caseButtonLabel
? window.PaintLiveCaseStatus.caseButtonLabel(heroCase, activeLang)
: tr("查看完整实战 →", "View Full Live Case →");
return `
<div class="card hv-card">
<div class="hv-thumb${thumb ? "" : " is-blank"}">
${thumb
? `<img src="${esc(thumb)}" alt="${esc(norm(ir.meta?.name) || "Skill")} ${tr("实战案例缩略图", "live case thumbnail")}" loading="lazy" decoding="async">`
: neutralFrame()}
</div>
<div class="hv-body">
<span class="hv-kicker">${tr("效果一瞥", "At a Glance")}</span>
${metric ? `<strong class="hv-metric">${esc(metric)}</strong>` : ""}
${summary ? `<p class="hv-summary">${esc(summary)}</p>` : ""}
<button class="btn btn-primary" type="button" data-go-tab="case" data-go-case="${esc(caseId)}">${goLabel}</button>
</div>
</div>`;
}
if (presets.length) {
return `
<div class="card hv-presets">
<span class="hv-kicker">${tr("效果一瞥 · 内置模板", "At a Glance · Built-in Presets")}</span>
<div class="hv-row">${presets.slice(0, 4).map((item) => miniPreset(item, ir.presets.kind)).join("")}</div>
<button class="btn" type="button" data-go-tab="presets">${isEnUi() ? `Browse all ${presets.length} presets →` : `浏览全部 ${presets.length} 个模板 →`}</button>
</div>`;
}
return "";
}

function renderHeroCard() {
const host = document.getElementById("heroCard");
const html = heroHtml(IR, LIVE_CASE);
host.hidden = !html;
host.innerHTML = html;
}

// An abstract page frame in the theme's own colours: stands in for a missing hero thumbnail.
function neutralFrame() {
return `<svg class="hv-frame" viewBox="0 0 160 100" aria-hidden="true" focusable="false">
<rect x="8" y="8" width="144" height="84" rx="4" fill="none" stroke="currentColor" stroke-opacity=".45" stroke-width="1.4"/>
<rect x="18" y="20" width="46" height="7" rx="2" fill="currentColor" fill-opacity=".55"/>
<rect x="18" y="34" width="94" height="4" rx="2" fill="currentColor" fill-opacity=".28"/>
<rect x="18" y="43" width="80" height="4" rx="2" fill="currentColor" fill-opacity=".28"/>
<rect x="18" y="58" width="30" height="11" rx="2" fill="currentColor" fill-opacity=".75"/>
<rect x="112" y="20" width="30" height="49" rx="2" fill="currentColor" fill-opacity=".14"/>
</svg>`;
}

// A thumb-sized tile for the hero row. The wireframe comes from the presets module when it is
// there; nothing here reaches into that module's DOM.
function miniPreset(item, kind) {
const name = norm(item?.name) || "模板";
const label = `<span class="hv-name">${esc(name)}</span>`;
let art = "";
if (kind === "theme_swatches") {
const hex = strList(item?.swatches).map((s) => s.trim()).filter((s) => HEX.test(s)).slice(0, 5);
art = hex.length ? `<span class="hv-sw">${hex.map((h) => `<i style="background:${h}"></i>`).join("")}</span>` : "";
} else if (kind === "subskill_matrix") {
const cmd = norm(item?.command);
art = cmd ? `<code class="hv-cmd">${esc(cmd)}</code>` : "";
} else {
const thumb = safePic(item?.thumb);
const wire = typeof item?.wireframe === "string" ? item.wireframe : "";
const svg = window.PaintPresets && typeof window.PaintPresets.wireframeSvg === "function" ? window.PaintPresets.wireframeSvg(wire) : "";
art = thumb
? `<img src="${esc(thumb)}" alt="" loading="lazy" decoding="async">`
: (svg || `<span class="hv-blank"></span>`);
}
return `<button class="hv-tile" type="button" data-go-tab="presets" title="打开${esc(norm(IR.presets?.tab_label) || "模板图鉴")}"><span class="hv-art">${art}</span>${label}</button>`;
}

function permTagHtml(raw) {
const key = norm(raw);
const meta = pick((isEnUi() && EN_PACK()?.perm) || PERM_META, key) || pick(PERM_META, key);
if (!meta) return `<span class="tag">${esc(key)}</span>`;
return `<span class="perm-pill" tabindex="0" data-tip-title="${tr("底层权限", "Permission")} · ${esc(key)}" data-tip-tag="${esc(meta.mapsTo)}" data-tip="${esc(meta.desc)}"><strong>${esc(meta.label)}</strong><code class="perm-code">${esc(key)}</code><em class="perm-map">${esc(meta.mapsTo)}</em></span>`;
}

// ---- Feature-driven overview blocks: unlocked by data, not locked to a single archetype. ----
// Pre-flight checklist: shown whenever a Skill declares setup prerequisites or active external/script permissions.
function preflightHtml(ir) {
const requires = [...new Set(strList(ir.verdict?.setup?.requires).map(norm).filter(Boolean))];
const perms = [...new Set(strList(ir.meta?.permissions).map(norm).filter(Boolean))];
const deps = norm(ir.overview?.deps);
const hasActivePerms = perms.some((p) => p !== "read_fs");
const setupNonZero = Boolean(ir.verdict?.setup?.tier && ir.verdict.setup.tier !== "zero_dep");
const needsPreflight = requires.length > 0 || hasActivePerms || setupNonZero || ir.meta?.archetype === "tool_bridge";
if (!needsPreflight || (!requires.length && !perms.length && !deps)) return "";
return `
<div class="pf-head"><span class="tag tag-accent">${tr("前置环境检查单", "preflight")}</span><span class="pf-hint">${tr("出发前先确认，缺一项它就跑不起来", "pfHint")}</span></div>
${requires.length ? `<ul class="pf-items">${requires.map((r) => `<li><span class="pf-box" aria-hidden="true"></span><span>${esc(r)}</span></li>`).join("")}</ul>` : ""}
${perms.length ? `<div class="pf-perms"><span class="pf-sub">${tr("会用到的权限", "permsUsed")}</span>${perms.map((p) => permTagHtml(p)).join("")}</div>` : ""}
${deps ? `<p class="pf-deps">${esc(deps)}</p>` : ""}`;
}

function renderPreflight() {
const host = document.getElementById("preflight");
const html = preflightHtml(IR);
host.hidden = !html;
host.innerHTML = html;
}

// Sub-skill stage navigator: shown for skill_suite or any Skill shipping a subskill_matrix preset catalogue.
function suiteNavHtml(ir) {
const p = ir.presets;
const items = Array.isArray(p?.items) ? p.items.filter(Boolean) : [];
const isSubskillMatrix = p?.kind === "subskill_matrix" || ir.meta?.archetype === "skill_suite";
if (!isSubskillMatrix || !items.length) return "";
const declared = strList(p.filter_groups).map(norm).filter(Boolean);
const counts = new Map();
items.forEach((it) => {
const g = norm(it?.group) || OTHER;
counts.set(g, (counts.get(g) || 0) + 1);
});
// Declared order first, then groups met but not declared, 其他 always last.
const order = [...declared.filter((g) => counts.has(g)), ...[...counts.keys()].filter((g) => !declared.includes(g) && g !== OTHER)];
if (counts.has(OTHER)) order.push(OTHER);
return `
<span class="sq-kicker">子技能阶段导览</span>
<div class="sq-row">${order.map((g, i) => `
<button class="sq-step" type="button" data-go-tab="presets" title="打开${esc(norm(p.tab_label) || "模板图鉴")}">
<b class="mono">${String(i + 1).padStart(2, "0")}</b>
<span>${esc(g)}</span>
<span class="sq-n mono">${counts.get(g)}</span>
</button>`).join("")}
</div>`;
}

function renderSuiteNav() {
const host = document.getElementById("suiteNav");
const html = suiteNavHtml(IR);
host.hidden = !html;
host.innerHTML = html;
}

const OTHER = "其他";

// Read/write boundary & quick-jump dimension strip: shown for audit_critique, workflow_sop, reference_kb,
// or any Skill that declares write_fs while read_only is explicitly false.
function boundaryHtml(ir) {
const arch = ir.meta?.archetype;
const perms = strList(ir.meta?.permissions);
const writesLocal = ir.verdict?.read_only === false && perms.includes("write_fs");
if (arch !== "audit_critique" && arch !== "workflow_sop" && arch !== "reference_kb" && !writesLocal) return "";
const ro = ir.verdict?.read_only === true;
const groups = (Array.isArray(ir.catalog) ? ir.catalog : []).filter((g) => g && Array.isArray(g.items) && g.items.length && norm(g.group_title));
const badgeText = ro ? (arch === "reference_kb" ? tr("纯参考文档", "refOnly") : tr("只读安全", "roSafe")) : tr("会修改代码", "modifies");
const bodyText = ro
? (arch === "reference_kb"
? tr("这个 Skill 只提供只读的 API、写法与避坑速查，不改动你的任何文件。", "bodyRef")
: tr("这个 Skill 只读你的文件：给出评审意见和诊断，不改动任何代码。", "bodyRo"))
: (arch === "workflow_sop"
? tr("这个 Skill 按阶段推进时会直接改写本地文件：请确认前置条件并用版本管理留好回滚点。", "bodySop")
: tr("这个 Skill 会直接改写你的文件：先看它的规则清单，并用版本管理留好退路。", "bodyWr"));
const kicker = arch === "workflow_sop" ? tr("阶段门禁", "stageGates") : arch === "reference_kb" ? tr("速查主题", "refTopics") : tr("检查维度", "checkDims");
return `
<div class="bb-main ${ro ? "is-ro" : "is-write"}">
<span class="bb-badge">${ro ? `${shieldIcon()}${badgeText}` : `${warnIcon()}${badgeText}`}</span>
<p>${bodyText}</p>
</div>
${groups.length ? `
<div class="bb-dims">
<span class="bb-kicker">${kicker}</span>
${groups.map((g) => `<button class="bb-dim" type="button" data-rule-group="${esc(g.group_id)}" title="在规则清单里只看这一组">${esc(g.short_title || g.group_title)} <span class="mono">${g.items.length}</span></button>`).join("")}
</div>` : ""}`;
}

function renderBoundaryBar() {
const host = document.getElementById("boundaryBar");
const html = boundaryHtml(IR);
host.hidden = !html;
host.classList.toggle("is-write", Boolean(html) && IR.verdict?.read_only !== true);
host.innerHTML = html;
}

// related / forks / variants: structured variant cards + exit chips. Only a href that survives safeUrl links.
function relatedModel(ir) {
const variants = (Array.isArray(ir?.variants) ? ir.variants : []).map((v) => {
if (!v || typeof v !== "object") return null;
const name = norm(v.name) || norm(v.id);
const relation = pick(VARIANT_RELATION, v.relation) ? v.relation : "fork";
if (!name) return null;
return {
id: norm(v.id),
name,
slug: norm(v.slug),
gh: safeUrl(v.gh),
stars: typeof v.stars === "number" && Number.isFinite(v.stars) && v.stars > 0 ? Math.round(v.stars) : 0,
relation,
relationLabel: ((isEnUi() && EN_PACK()?.variant) || VARIANT_RELATION)[relation] || VARIANT_RELATION[relation],
note: norm(v.note),
href: safeUrl(v.href),
install: norm(v.install),
};
}).filter(Boolean);
const related = (Array.isArray(ir?.related) ? ir.related : []).map((r) => {
if (typeof r === "string") return { name: norm(r), href: "" };
if (!r || typeof r !== "object") return { name: "", href: "" };
return { name: norm(r.name) || norm(r.id), note: norm(r.note), href: safeUrl(r.href) };
}).filter((r) => r.name);
const forks = (Array.isArray(ir?.forks) ? ir.forks : []).map((f) => norm(f)).filter(Boolean);
return { variants, related, forks };
}

function fmtCompactStars(n) {
if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return "";
return n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(Math.round(n));
}

function relatedHtml(ir) {
const { variants, related, forks } = relatedModel(ir);
if (!variants.length && !related.length && !forks.length) return "";
const list = (rows) => `<ul class="rel-list">${rows.join("")}</ul>`;
const vars = variants.length ? `
<section class="rel-group rel-variants">
<span class="rel-kicker">${tr("优秀分支与上游原版", "Notable Forks & Upstream")}</span>
<ul class="rel-var-list">${variants.map((v) => {
const st = fmtCompactStars(v.stars);
const primaryHref = v.href || v.gh;
const isExt = !v.href && Boolean(v.gh);
const nameEl = primaryHref
? `<a class="rel-var-name" href="${esc(primaryHref)}"${isExt ? ' target="_blank" rel="noopener noreferrer"' : ""}>${esc(v.name)}${isExt ? " ↗" : " ›"}</a>`
: `<strong class="rel-var-name">${esc(v.name)}</strong>`;
const extGh = v.href && v.gh ? `<a class="rel-var-ext" href="${esc(v.gh)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>` : "";
const copyBtn = v.install ? `<button class="btn rel-var-copy" type="button" data-copy="${esc(v.install)}" title="${esc(v.install)}">复制安装</button>` : "";
return `
<li class="rel-var-card">
<div class="rel-var-head">
<span class="rel-var-tag is-${esc(v.relation)}">${esc(v.relationLabel)}</span>
${nameEl}
${st ? `<span class="tag tag-accent">★ ${esc(st)}</span>` : ""}
${v.slug ? `<span class="rel-var-slug mono">${esc(v.slug)}</span>` : ""}
<span class="rel-var-actions">${extGh}${copyBtn}</span>
</div>
${v.note ? `<p class="rel-var-note">${esc(v.note)}</p>` : ""}
</li>`;
}).join("")}</ul>
</section>` : "";
const rel = related.length ? `
<section class="rel-group">
<span class="rel-kicker">${tr("相关技能", "Related Skills")}</span>
${list(related.map((r) => `
<li>${r.href
? `<a class="rel-link" href="${esc(r.href)}">${esc(r.name)} ›</a>`
: `<span class="rel-chip">${esc(r.name)}</span>`}${r.note ? `<span class="rel-note">${esc(r.note)}</span>` : ""}</li>`))}
</section>` : "";
const fork = forks.length ? `
<section class="rel-group">
<span class="rel-kicker">${tr("同源分叉", "Related Forks")}</span>
${list(forks.map((f) => `<li><span class="rel-chip">${esc(f)}</span></li>`))}
</section>` : "";
return vars + rel + fork;
}

function collectionColor(repo) {
const palette = ["#8A2E1F", "#1D4ED8", "#0F766E", "#7C3AED", "#B45309", "#BE185D", "#0369A1", "#4D7C0F", "#9333EA", "#C2410C"];
let h = 0;
const s = String(repo || "");
for (let i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) >>> 0;
return palette[h % palette.length];
}

function collectionHtml(col) {
if (!col || !col.repo || !Array.isArray(col.siblings) || col.siblings.length < 2) return "";
const en = isEnUi();
const title = en ? (norm(col.titleEn) || norm(col.title) || col.repo) : (norm(col.title) || col.repo);
const summary = en ? (norm(col.summaryEn) || norm(col.summary)) : norm(col.summary);
const more = en && Array.isArray(col.moreSkillsEn) && col.moreSkillsEn.length ? col.moreSkillsEn : (Array.isArray(col.moreSkills) ? col.moreSkills : []);
const dotColor = collectionColor(col.repo);
const galHref = safeUrl(col.galleryHref) || (typeof col.galleryHref === "string" && /^\.\.\//.test(col.galleryHref) ? col.galleryHref : "");
const ghHref = safeUrl(col.gh);
const countNote = en
? `${col.totalIndexed} indexed (${col.manualCount} guides${col.upstreamTotal ? ` · ${col.upstreamTotal} upstream` : ""})`
: `画廊已收 ${col.totalIndexed} 项（${col.manualCount} 份说明书${col.upstreamTotal ? ` · 上游共 ${col.upstreamTotal} 技能` : ""}）`;
const sibs = col.siblings.map((s) => {
const isSelf = Boolean(s.isSelf);
const href = s.hasManual ? (typeof s.href === "string" && /^\.\.\//.test(s.href) ? s.href : "") : safeUrl(s.href);
const tip = (en ? (norm(s.taglineEn) || norm(s.tagline)) : norm(s.tagline)) || (s.hasManual ? tr("打开交互说明书", "Open guide") : tr("仅目录条目，点击前往源页面", "Catalog entry — open source"));
const star = s.flagship ? `<span class="col-sib-star">${tr("★ 代表", "★ Core")}</span>` : "";
const inst = s.installsText ? `<span class="col-sib-inst">${esc(s.installsText)}</span>` : "";
const cls = `col-sib${isSelf ? " is-self" : ""}${s.hasManual ? "" : " is-cat"}`;
if (isSelf || !href) {
return `<span class="${cls}" title="${esc(tip)}">${star}${esc(s.name)}${inst}${isSelf ? ` <span>${tr("(当前)", "(here)")}</span>` : ""}</span>`;
}
const extAttr = s.hasManual ? "" : ' target="_blank" rel="noopener noreferrer"';
return `<a class="${cls}" href="${esc(href)}"${extAttr} title="${esc(tip)}">${star}${esc(s.name)}${inst}${s.hasManual ? "" : " ↗"}</a>`;
}).join("");
const moreHtml = more.length
? `<div class="col-more"><strong>${tr("合集上游还有：", "More in upstream repo: ")}</strong>${esc(more.join(" · "))}${ghHref ? ` · <a class="source-link" href="${esc(ghHref)}" target="_blank" rel="noopener noreferrer">${tr("去仓库看全部 ↗", "Browse all on GitHub ↗")}</a>` : ""}</div>`
: "";
return `
<div class="col-head">
<div class="col-title-wrap">
<span class="col-dot" style="background:${dotColor}" aria-hidden="true"></span>
<span class="col-title">${tr("所属合集：", "Collection: ")}${esc(title)}</span>
${title !== col.repo ? `<span class="col-repo">${esc(col.repo)}</span>` : ""}
<span class="tag">${esc(countNote)}</span>
</div>
<div class="col-actions">
${galHref ? `<a class="btn" href="${esc(galHref)}">${tr("在画廊看本合集全部 ›", "View Collection in Gallery ›")}</a>` : ""}
${ghHref ? `<a class="source-link" href="${esc(ghHref)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>` : ""}
</div>
</div>
${summary ? `<p class="col-summary">${esc(summary)}</p>` : ""}
<div class="col-siblings">${sibs}</div>
${moreHtml}`;
}

function renderCollectionStrip() {
const rel = document.getElementById("relatedStrip");
if (!rel) return;
let host = document.getElementById("collectionStrip");
const html = collectionHtml(DATA.buildMeta?.collection);
if (!html) {
if (host) host.hidden = true;
return;
}
if (!host) {
host = document.createElement("section");
host.id = "collectionStrip";
host.className = "col-strip";
host.setAttribute("aria-label", tr("所属技能合集", "Skill Collection"));
rel.insertAdjacentElement("beforebegin", host);
}
host.hidden = false;
host.innerHTML = html;
}

function renderRelated() {
renderCollectionStrip();
const host = document.getElementById("relatedStrip");
const html = relatedHtml(IR);
host.hidden = !html;
host.innerHTML = html;
}

function renderOverview() {
const ov = IR.overview || {};

document.getElementById("ovLead").innerHTML = annotate(ov.lead || "");

document.getElementById("ovWhatList").innerHTML = (ov.what_it_does || [])
.map((item) => `<li><strong>${annotate(item.title)}${tr("：", ": ")}</strong>${annotate(item.body)}</li>`)
.join("");

const howList = ov.how_it_works || [];
toggleHidden("ovHowWrap", !howList.length);
document.getElementById("ovHowList").innerHTML = howList.map((h) => `<li>${annotate(h)}</li>`).join("");

const whenList = ov.when_to_use || [];
toggleHidden("ovWhenWrap", !whenList.length);
document.getElementById("ovWhenList").innerHTML = whenList.map((w) => `<li>${annotate(w)}</li>`).join("");

const how = ov.how_to_use || {};
document.getElementById("ovInputsList").innerHTML = (how.inputs || [])
.map((inp) => `
<div>
<div style="display:flex;align-items:center;gap:6px;margin-bottom:2px;">
<strong>${esc(inp.name)}</strong>
<span class="tag ${inp.required ? "tag-accent" : ""}">${inp.required ? tr("必需", "Required") : tr("可选", "Optional")}</span>
</div>
<p style="font-size:12.5px;color:var(--ink-2);">${esc(inp.desc)}</p>
</div>
`)
.join("");

const deps = ov.deps || "";
const depsEl = document.getElementById("ovDeps");
depsEl.hidden = !deps;
depsEl.innerHTML = annotate(deps);

const firstPrompt = (how.prompts || []).find((x) => norm(x)) || "";
const tryPromptCard = buildTryPrompt(IR.meta, firstPrompt, activeLang);
const tryBlockHtml = tryPromptCard ? `
<div class="try-prompt-box">
<div class="try-prompt-head">
<span>${tr("免安装联网试用（不下载，直接发给 AI 即可按本技能执行）", "Try Online Without Installing (send directly to AI)")}</span>
<button class="btn btn-try" type="button" data-copy="${esc(tryPromptCard)}">${tr("复制试用 Prompt", "Copy Try Prompt")}</button>
</div>
<pre class="try-prompt-code">${esc(tryPromptCard)}</pre>
</div>` : "";
document.getElementById("ovPromptsList").innerHTML = tryBlockHtml + (how.prompts || [])
.map((p) => `
<button class="copy-prompt-btn" data-copy="${esc(p)}">
<span>${isEnUi() ? `“${esc(p)}”` : `「${esc(p)}」`}</span>
<span class="tag">${tr("复制", "Copy")}</span>
</button>
`)
.join("");
if (how.usage_note) {
document.getElementById("ovUsageNote").textContent = how.usage_note;
}

const q = ov.quality_and_output || {};
document.getElementById("ovDeliverables").innerHTML = (q.deliverables || [])
.map((d) => `<p style="font-size:13px;color:var(--ink-2);margin-top:5px;">${annotate(d)}</p>`)
.join("");

document.getElementById("ovLevers").innerHTML = (q.quality_levers || [])
.map((lv) => `<li><strong>${annotate(lv.factor)}${tr("：", ": ")}</strong>${annotate(lv.impact)}</li>`)
.join("");

const notFor = ov.not_for || [];
toggleHidden("ovNotForWrap", !notFor.length);
document.getElementById("ovNotForList").innerHTML = notFor.map((w) => `<li>${annotate(w)}</li>`).join("");

const quotes = ov.quotes || [];
const quoteEl = document.getElementById("ovQuotes");
quoteEl.hidden = !quotes.length;
quoteEl.innerHTML = quotes.map((qt) => `<p>${annotate(qt)}</p>`).join("");

// v1.1 blocks. Hero preview card stays hidden on Tab 1 (real cases live in Tab 4).
renderVerdictStrip();
renderBoundaryBar();
renderSourceStrip();
renderPreflight();
renderSuiteNav();
renderRelated();
}

// ---- Tab 3: Complete Rulebook ----
// Every rule flattened with its level and its original position (the stable part of the sort).
function ruleItems(ir) {
const out = [];
let order = 0;
for (const g of Array.isArray(ir?.catalog) ? ir.catalog : []) {
for (const item of Array.isArray(g?.items) ? g.items : []) {
if (!item) continue;
const raw = text(item.level).trim().toLowerCase();
out.push({
...item,
level: ruleLevel(item),
explicit: RULE_LEVELS.some(([id]) => id === raw),
group: text(g.group_id),
groupTitle: g.short_title || g.group_title,
order: order++,
});
}
}
return out;
}

// The rules that pass the group / level / text filters, in the default order: redlines and
// machine checks first, then required, then advice; the catalog's own order breaks ties.
function filterRules(items, f) {
const q = norm(f?.query).toLowerCase();
// A rule without a level reads as advice (ruleLevel), so it also answers the advice filter.
return items
.filter((r) => (f?.group === "all" || r.group === f?.group) && (f?.level === "all" || r.level === f?.level))
.filter((r) => {
if (!q) return true;
return `${r.code || ""} ${r.title || ""} ${r.summary || ""} ${r.groupTitle || ""} ${r.do_dont?.do || ""} ${r.do_dont?.dont || ""}`.toLowerCase().includes(q);
})
.sort((a, b) => ruleRank(a.level) - ruleRank(b.level) || a.order - b.order);
}

// One rule card: level badge (shape + word), code, group, text, and the do / don't pair.
function ruleCardHtml(r, idx) {
const dont = norm(r.do_dont?.dont);
const do_ = norm(r.do_dont?.do);
const lvList = (isEnUi() && EN_PACK()?.ruleLevels) || RULE_LEVELS;
const badge = lvList.find(([id]) => id === r.level);
return `
<div class="card rule-card ${r.source_ref ? "clickable" : ""}" data-rule-idx="${idx}">
<div class="rule-top">
${r.explicit ? `<span class="rl-badge rl-${r.level}">${levelIcon(r.level)}${badge ? badge[2] : ""}</span>` : ""}
<span class="tag tag-accent mono">${esc(r.code)}</span>
<span class="tag">${annotate(r.groupTitle)}</span>
</div>
<strong class="rule-title">${annotate(r.title)}</strong>
<p class="rule-sum">${annotate(r.summary)}</p>
${dont || do_ ? `
<div class="dd-strip">
${dont ? `<p class="dd-dont"><span>${tr("× 别这么做", "× Don't")}</span>${esc(dont)}</p>` : ""}
${do_ ? `<p class="dd-do"><span>${tr("✓ 正确做法", "✓ Do")}</span>${esc(do_)}</p>` : ""}
</div>` : ""}
</div>
`;
}

function renderRuleFilters() {
const items = ruleItems(IR);
const groupHost = document.getElementById("ruleFilterPills");
const groups = [...new Set(items.map((r) => r.group))];
groupHost.innerHTML = [
`<button class="sc-pill ${state.ruleGroup === "all" ? "active" : ""}" data-rg="all" aria-pressed="${state.ruleGroup === "all"}">${tr("全部", "All")} (${items.length})</button>`,
...groups.map((gid) => {
const n = items.filter((r) => r.group === gid).length;
const title = items.find((r) => r.group === gid)?.groupTitle || gid;
return `<button class="sc-pill ${state.ruleGroup === gid ? "active" : ""}" data-rg="${esc(gid)}" aria-pressed="${state.ruleGroup === gid}">${annotate(title)} (${n})</button>`;
}),
].join("");

// The level row only exists when some rule states its level (v1.1); a v1.0 page never shows it.
const levelHost = document.getElementById("ruleLevelPills");
const explicit = items.some((r) => r.explicit);
levelHost.hidden = !explicit;
if (!explicit) return;
const lvList = (isEnUi() && EN_PACK()?.ruleLevels) || RULE_LEVELS;
levelHost.innerHTML = [
`<button class="sc-pill rl-pill ${state.ruleLevel === "all" ? "active" : ""}" data-rl="all" aria-pressed="${state.ruleLevel === "all"}">${tr("全部级别", "All Levels")} (${items.length})</button>`,
...lvList.map(([id, long]) => {
const n = levelCount(items, id);
return n ? `<button class="sc-pill rl-pill rl-${id} ${state.ruleLevel === id ? "active" : ""}" data-rl="${id}" aria-pressed="${state.ruleLevel === id}">${levelIcon(id)}${long} (${n})</button>` : "";
}),
].join("");
}

// Shape + word for a rule level, so the level never depends on colour alone.
function levelIcon(level) {
const open = '<svg class="rl-ico" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" focusable="false">';
if (level === "redline") return `${open}<path d="M6 1.2l5 9H1z" fill="currentColor"/></svg>`;
if (level === "checked") return `${open}<rect x="1.2" y="1.2" width="9.6" height="9.6" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.4 6.2l1.8 1.8 3.4-3.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
if (level === "required") return `${open}<rect x="1.6" y="1.6" width="8.8" height="8.8" rx="1.2" fill="currentColor"/></svg>`;
return `${open}<circle cx="6" cy="6" r="4.4" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`;
}

// The page state names the three filters ruleGroup / ruleLevel / ruleQuery; filterRules() takes
// { group, level, query }. One mapping, in one place (passing `state` straight through once
// emptied the whole rulebook).
function ruleFilter(s) {
return { group: s?.ruleGroup ?? "all", level: s?.ruleLevel ?? "all", query: s?.ruleQuery ?? "" };
}

function renderRulesGrid() {
const flat = filterRules(ruleItems(IR), ruleFilter(state));
const grid = document.getElementById("rulesGrid");
grid.innerHTML = flat.map((r, idx) => ruleCardHtml(r, idx)).join("") || `<p class="rule-empty">${tr("未找到匹配的规则条目。", "No matching rules found.")}</p>`;

grid.querySelectorAll(".rule-card.clickable").forEach((el) => {
el.addEventListener("click", () => {
const item = flat[Number(el.dataset.ruleIdx)];
if (item && item.source_ref) openDrawer(item.source_ref);
});
});
}

// ---- Tab 4: Real Case (imported from design examples) ----
function injectCaseHeight(html, id) {
const agent = `<script>(function(){function r(){try{parent.postMessage({__paintCaseHeight:Math.ceil(document.documentElement.scrollHeight),id:${JSON.stringify(id)}},"*")}catch(e){}}addEventListener("load",r);setTimeout(r,300);setTimeout(r,1200);try{new ResizeObserver(r).observe(document.body)}catch(e){}})()<\/script>`;
return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, agent + "</body>") : html + agent;
}

function realCaseList() {
if (Array.isArray(LIVE_CASE?.cases) && LIVE_CASE.cases.length) return LIVE_CASE.cases.filter(Boolean);
return LIVE_CASE?.real ? [LIVE_CASE.real] : [];
}

function renderRealCase() {
const host = document.getElementById("realCasePanel");
const list = realCaseList();
if (!list.length) {
host.hidden = true;
host.innerHTML = "";
return;
}
host.hidden = false;
const allTags = [...new Set(list.flatMap((c) => (Array.isArray(c.tags) ? c.tags : [])).filter((t) => typeof t === "string" && t.trim()))];
if (state.realTag && !allTags.includes(state.realTag)) state.realTag = "";
const shown = list.map((c, i) => i).filter((i) => !state.realTag || (list[i].tags || []).includes(state.realTag));
if (!shown.includes(state.realIdx)) state.realIdx = shown[0] ?? 0;
const real = list[state.realIdx];

const prompts = real.prompts || [];
const images = real.images || [];
const files = real.files || [];
const medium = real.medium || (real.html ? "html" : "image");
const isHtml = medium === "html" && Boolean(real.html);
// Optional extra embedded pages (process log, result shots...) split out of the artifact.
const parts = Array.isArray(real.parts) ? real.parts.filter((p) => p && p.id && p.html) : [];

// Long texts (basis quotes, limits, source) become small badges: hover to preview, click to pin below.
const tags = [];
(real.basis || []).forEach((b, i) => tags.push({ id: `basis-${i}`, label: `依据 ${i + 1}`, text: b }));
if (real.limits) tags.push({ id: "limits", label: "⚠ 限制与偏差", text: real.limits, warn: true });
const srcText = [real.source?.label, real.source?.snapshot_date].filter(Boolean).join(" · ");
if (srcText) tags.push({ id: "source", label: "版本来源", text: srcText });

const tools = [];
if (isHtml) {
tools.push(`<button class="btn" id="btnRealTall">↕ 加高（按内容撑开）</button>`);
tools.push(`<button class="btn" id="btnRealOpen">↗ 新窗口打开</button>`);
tools.push(`<button class="btn" id="btnRealCode">查看页面代码</button>`);
}
files.forEach((f) => tools.push(`<a class="btn" href="${esc(f.href)}" download>${esc(f.label)} 下载</a>`));

const tab = (id, label) => `<button class="subtab-btn ${state.realTab === id ? "active" : ""}" data-rc-tab="${id}">${label}</button>`;
const panel = (id, inner) => `<div class="rc-panel ${state.realTab === id ? "active" : ""}" data-rc-panel="${id}">${inner}</div>`;

host.innerHTML = `
<div class="real-case">
${allTags.length && list.length > 1 ? `<div class="sc-pills rc-tag-filter" id="rcTagFilter" role="group" aria-label="按标签筛选案例">
<button class="sc-pill ${state.realTag === "" ? "active" : ""}" data-rc-filter="">全部</button>
${allTags.map((t) => `<button class="sc-pill ${state.realTag === t ? "active" : ""}" data-rc-filter="${esc(t)}">${esc(t)}</button>`).join("")}
</div>` : ""}
${list.length > 1 ? `<div class="sc-pills rc-cases" id="rcCases">${shown
.map((i) => `<button class="sc-pill ${i === state.realIdx ? "active" : ""}" data-rc-case="${i}">${esc(list[i].title || `案例 ${i + 1}`)}</button>`)
.join("")}</div>` : ""}
<div class="subtab-bar" role="tablist">
${tab("brief", "需求与依据")}
${tab("page", medium === "image" ? "实际图片" : "实际页面")}
${parts.map((p) => tab(`part:${p.id}`, p.label || "附页")).join("")}
${tab("notes", "过程与注意点")}
</div>
${panel(
"brief",
`<p class="real-brief-text">${annotate(real.brief || "")}</p>
${tags.length ? `<div class="rc-tags">${tags
.map((t) => `<button class="rc-tag ${t.warn ? "warn" : ""}" data-rc-tag="${t.id}" title="${esc(t.text)}">${esc(t.label)}</button>`)
.join("")}</div>
<div class="rc-detail" id="rcDetail" hidden></div>
<p class="rc-hint">角标：鼠标悬浮可预览，点击后固定显示在下方。</p>` : ""}`
)}
${panel(
"page",
`${tools.length ? `<div class="real-tools">${tools.join("")}</div>` : ""}
<div id="rcMedia"></div>
${isHtml ? `<pre class="code-excerpt real-code" id="realCaseCode" hidden>${esc(real.html)}</pre>` : ""}`
)}
${parts.map((p) => panel(`part:${p.id}`, `<div class="rc-part" id="rcPart-${esc(p.id)}"></div>`)).join("")}
${panel(
"notes",
`<div class="real-col"><h3>实际怎么做、有哪些偏差</h3><p class="real-notes">${annotate(real.notes || "无")}</p></div>
${real.limits ? `<div class="real-notice"><strong>限制与偏差：</strong>${annotate(real.limits)}</div>` : ""}
${prompts.length ? `<details class="prompt"><summary>提示词原文</summary><pre class="code-excerpt">${prompts.map(esc).join("\n\n")}</pre></details>` : ""}`
)}
</div>
`;

// The embedded page is mounted on first open only, so the default view stays light.
const mountMedia = () => {
const box = document.getElementById("rcMedia");
if (!box || box.dataset.mounted) return;
box.dataset.mounted = "1";
if (isHtml) {
const srcdoc = injectCaseHeight(String(real.html), "real");
box.innerHTML = `<iframe class="real-frame" id="realCaseFrame" title="${esc(real.title || "真实案例")}" sandbox="allow-scripts allow-same-origin allow-popups allow-forms" srcdoc="${esc(srcdoc)}"></iframe>`;
} else if (images.length) {
box.innerHTML = `
<div class="ex-gallery ${images.length === 1 ? "single" : ""}">
${images.map((src, i) => {
const pic = safePic(src);
return `
<figure class="ex-figure">
${pic
? `<a href="${esc(pic)}" target="_blank" rel="noopener noreferrer"><img class="ex-img" src="${esc(pic)}" alt="案例图片 ${i + 1}" loading="lazy" /></a>`
: `<div class="ex-img ph">第 ${i + 1} 张 · 图片待生成</div>`}
${prompts[i] ? `<details class="prompt"><summary>第 ${i + 1} 张的提示词原文</summary><pre class="code-excerpt">${esc(prompts[i])}</pre></details>` : ""}
</figure>
`;
}).join("")}
</div>`;
}
};
if (state.realTab === "page") mountMedia();
const mountPart = (id) => {
const box = document.getElementById(`rcPart-${id}`);
const p = parts.find((x) => x.id === id);
if (!box || !p || box.dataset.mounted) return;
box.dataset.mounted = "1";
const srcdoc = injectCaseHeight(String(p.html), `part-${id}`);
box.innerHTML = `<iframe class="real-frame" title="${esc(p.label || "附页")}" sandbox="allow-scripts allow-same-origin allow-popups allow-forms" srcdoc="${esc(srcdoc)}"></iframe>`;
};
if (state.realTab.startsWith("part:")) mountPart(state.realTab.slice(5));

host.querySelectorAll("[data-rc-tab]").forEach((b) => {
b.addEventListener("click", () => {
state.realTab = b.dataset.rcTab;
host.querySelectorAll("[data-rc-tab]").forEach((x) => x.classList.toggle("active", x === b));
host.querySelectorAll("[data-rc-panel]").forEach((p) => p.classList.toggle("active", p.dataset.rcPanel === state.realTab));
if (state.realTab === "page") mountMedia();
if (state.realTab.startsWith("part:")) mountPart(state.realTab.slice(5));
});
});
host.querySelectorAll("[data-rc-tag]").forEach((b) => {
b.addEventListener("click", () => {
const detail = document.getElementById("rcDetail");
const t = tags.find((x) => x.id === b.dataset.rcTag);
if (!t || !detail) return;
const pin = b.classList.toggle("active");
host.querySelectorAll("[data-rc-tag]").forEach((x) => { if (x !== b) x.classList.remove("active"); });
detail.hidden = !pin;
detail.innerHTML = pin ? `<strong>${esc(t.label)}</strong><br>${annotate(t.text)}` : "";
});
});
host.querySelectorAll("[data-rc-case]").forEach((b) => {
b.addEventListener("click", () => {
state.realIdx = Number(b.dataset.rcCase);
state.realTab = "brief";
renderRealCase();
});
});
host.querySelectorAll("[data-rc-filter]").forEach((b) => {
b.addEventListener("click", () => {
state.realTag = b.dataset.rcFilter;
state.realIdx = 0;
state.realTab = "brief";
renderRealCase();
});
});

if (isHtml) {
document.getElementById("btnRealTall")?.addEventListener("click", (e) => {
const f = document.getElementById("realCaseFrame");
if (!f) return;
const tall = f.classList.toggle("tall");
if (!tall) f.style.height = "";
e.currentTarget.textContent = tall ? "↕ 复原高度" : "↕ 加高（按内容撑开）";
});
document.getElementById("btnRealOpen")?.addEventListener("click", () => {
const blob = new Blob([real.html], { type: "text/html" });
const url = URL.createObjectURL(blob);
window.open(url, "_blank");
setTimeout(() => URL.revokeObjectURL(url), 60_000);
});
document.getElementById("btnRealCode")?.addEventListener("click", (e) => {
const pre = document.getElementById("realCaseCode");
if (!pre) return;
pre.hidden = !pre.hidden;
e.currentTarget.textContent = pre.hidden ? "查看页面代码" : "收起代码";
});
}
}

function applyCaseView() {
const realHost = document.getElementById("realCasePanel");
const auditHost = document.getElementById("auditCasePanel");
if (!realHost || !auditHost) return;
const hasReal = realCaseList().length > 0;
const hasAudit = Boolean(LIVE_CASE?.subtabs?.before && LIVE_CASE?.subtabs?.after);
realHost.hidden = !hasReal || state.caseView !== "real";
auditHost.hidden = !hasAudit || state.caseView !== "audit";
document.querySelectorAll("[data-case-view]").forEach((b) => {
b.classList.toggle("active", b.dataset.caseView === state.caseView);
});
}

function renderCaseViewSwitch(views) {
const wrap = document.getElementById("caseViewSwitch");
if (views.length <= 1) {
wrap.hidden = true;
wrap.innerHTML = "";
return;
}
wrap.hidden = false;
wrap.innerHTML = views
.map((v) => `<button class="sc-pill ${v.id === state.caseView ? "active" : ""}" data-case-view="${v.id}">${esc(v.label)}</button>`)
.join("");
wrap.querySelectorAll("[data-case-view]").forEach((b) => {
b.addEventListener("click", () => {
state.caseView = b.dataset.caseView;
applyCaseView();
});
});
}

// ---- Tab 5: Imported SKILL.md original text ----
function renderDocBox() {
const box = document.getElementById("docBox");
const doc = IR.doc;
if (!doc || !doc.html) {
box.hidden = true;
return;
}
box.hidden = false;
const meta = [doc.title, doc.fetched_at ? `抓取于 ${String(doc.fetched_at).slice(0, 10)}` : ""]
.filter(Boolean)
.join(" · ");
document.getElementById("docSummary").innerHTML = `SKILL.md 原文（给 AI 看的说明书） <span>${esc(meta)}</span>`;
document.getElementById("docHtml").innerHTML = doc.html;
}

function renderFooter() {
const m = IR.meta || {};
const b = DATA.buildMeta || {};
const bits = [];
bits.push(`${m.name || "Skill"}${m.slug ? ` · ${m.slug}` : ""}`);
const THEME_NAMES = (isEnUi() && EN_PACK()?.themes) || { paper: "暖纸期刊", archify: "深空夜航", blueprint: "工程蓝图", swiss: "瑞士极简" };
const activeTheme = document.documentElement.getAttribute("data-theme") || b.theme || "paper";
bits.push(isEnUi()
? `Built with PaintSkills · ${pick(THEME_NAMES, activeTheme) || text(activeTheme)} Theme`
: `由 PaintSkills 生成 · ${pick(THEME_NAMES, activeTheme) || text(activeTheme)} 主题`);
if (m.source) bits.push(tr("数据来自技能目录", "Sourced from Skill Catalog"));
const skillDate = norm(b.skillUpdatedAt || m.updated_at || m.snapshot_date);
const galleryDate = norm(b.galleryUpdatedAt);
if (skillDate) bits.push(galleryDate ? tr(`技能更新 ${skillDate}`, `Skill updated ${skillDate}`) : tr(`内容更新于 ${skillDate}`, `Updated ${skillDate}`));
if (galleryDate) bits.push(tr(`画廊更新 ${galleryDate}`, `Gallery updated ${galleryDate}`));
document.getElementById("pageFoot").innerHTML = bits.map((x) => `<span>${esc(x)}</span>`).join("");
}

// ---- Tab 4: Live Case Study (Optional / Token-Saving) ----
function renderAuditFindings() {
const findings = LIVE_CASE?.subtabs?.findings || [];
const q = state.auditQuery.trim().toLowerCase();
const filtered = findings.filter((f) => {
const matchPri = state.auditPri === "all" || f.priority === state.auditPri;
const hay = `${f.title} ${f.location} ${f.evidence} ${f.fix}`.toLowerCase();
return matchPri && (!q || hay.includes(q));
});
document.getElementById("auditFindingsList").innerHTML = filtered
.map((f) => `
<article class="card finding-item" id="finding_${esc(f.id)}">
<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
<span class="tag mono">#${esc(f.no)}</span>
<span class="tag ${f.priority === "P1" || f.priority === "P0" ? "tag-danger" : f.priority === "P2" ? "tag-accent" : ""}">${esc(f.priority)}</span>
<strong style="font-size:14px;">${annotate(f.title)}</strong>
<span style="font-size:11.5px;color:var(--ink-3);margin-left:auto;">位置：${esc(f.location)}</span>
</div>
<div class="finding-grid">
<div><strong>证据：</strong>${annotate(f.evidence)}<br/><strong>影响：</strong>${annotate(f.impact)}</div>
<div><strong>依据：</strong>${annotate(f.basis)}<br/><strong>最小修正：</strong>${annotate(f.fix)}</div>
</div>
</article>
`)
.join("") || `<p style="color:var(--ink-3);">无匹配问题条目。</p>`;
}

function renderLiveCaseTab() {
const onPanel = document.getElementById("caseOnPanel");
const offBanner = document.getElementById("caseOffBanner");

if (!LIVE_CASE) {
if (offBanner) offBanner.hidden = false;
onPanel.style.display = "none";
document.getElementById("realCasePanel").hidden = true;
document.getElementById("caseViewSwitch").hidden = true;
document.getElementById("auditCasePanel").hidden = true;
return;
}

// Attached live-case: populate everything
if (offBanner) offBanner.hidden = true;
onPanel.style.display = "block";

// Host mount point (W2 contract): when the case-stage module is present it owns this tab.
if (window.PaintCaseStage && typeof window.PaintCaseStage.mount === "function") {
const handle = window.PaintCaseStage.mount(onPanel, LIVE_CASE, makeModuleCtx());
// The host owns the address bar: it calls show() for #case=<id> and for navigate().
// The module's own hashchange listener stays; show() is idempotent, so two calls are harmless.
caseStageShow = handle && typeof handle.show === "function" ? (id) => Boolean(handle.show(id)) : null;
return;
}

// Say out loud that the only real material here is the attached case.
const modeLine = document.getElementById("caseModeLine");
if (modeLine) {
const n = realCaseList().length;
modeLine.textContent = n
? `本页含 ${n} 个真实案例；其余内容（剧本、步骤）是 AI 依据源文件写的示例，不是真实执行记录。`
: "本页没有真实案例：下面的剧本、步骤和产出都是 AI 写的示例，不是真实执行记录。";
}

document.getElementById("caseTitle").textContent = LIVE_CASE.title || "实战表现";
document.getElementById("caseLead").textContent = LIVE_CASE.lead || "";
const countBadge = document.getElementById("caseCountBadge");
if (countBadge) {
const n = realCaseList().length;
countBadge.hidden = !n;
countBadge.textContent = `共 ${n} 个案例`;
}
document.getElementById("caseMetaGrid").innerHTML = (LIVE_CASE.meta_cards || [])
.map((m) => `
<div class="card case-meta-box">
<div style="font-size:11px;color:var(--ink-3);margin-bottom:2px;">${esc(m.label)}</div>
<div style="font-size:12.5px;font-weight:600;">${esc(m.value)}</div>
</div>
`)
.join("");

const realList = realCaseList();
const hasAudit = Boolean(LIVE_CASE.subtabs?.before && LIVE_CASE.subtabs?.after);
const views = [];
if (realList.length) views.push({ id: "real", label: "真实案例" });
if (hasAudit) views.push({ id: "audit", label: "改造前后对比" });
state.caseView = views.some((v) => v.id === state.caseView) ? state.caseView : (views[0]?.id || "");
renderRealCase();
renderCaseViewSwitch(views);
applyCaseView();

const sub = LIVE_CASE.subtabs || {};
document.getElementById("beforeCaption").textContent = sub.before?.caption || "";
document.getElementById("afterCaption").textContent = sub.after?.caption || "";

// Mount Before & After inside Shadow DOM (100% isolated from outer theme!)
mountShadowSandbox(
document.getElementById("beforeSandbox"),
sub.before?.isolated_css || "",
sub.before?.isolated_html || "",
(markerNo) => {
const f = (sub.findings || []).find((x) => Number(x.no) === Number(markerNo));
if (!f) return;
const pop = document.getElementById("markerPopover");
pop.classList.add("open");
pop.innerHTML = `
<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
<span class="tag tag-danger">${esc(f.priority)} · 标注 #${esc(f.no)}</span>
<strong>${esc(f.title)}</strong>
<span style="font-size:11.5px;color:var(--ink-3);margin-left:auto;">${esc(f.location)}</span>
</div>
<p style="font-size:12.5px;color:var(--ink-2);"><strong>证据：</strong>${esc(f.evidence)} &nbsp;|&nbsp; <strong>依据：</strong>${esc(f.basis)}</p>
<p style="font-size:12.5px;color:var(--ink-1);margin-top:4px;"><strong>最小修正：</strong>${esc(f.fix)}</p>
`;
}
);

mountShadowSandbox(
document.getElementById("afterSandbox"),
sub.after?.isolated_css || "",
sub.after?.isolated_html || "",
null
);

// Metrics table
const metrics = sub.after?.metrics_table || [];
document.getElementById("metricsTableBody").innerHTML = metrics
.map((m) => `
<tr>
<td class="mono">${esc(m.metric)}</td>
<td>${esc(m.target)}</td>
<td style="color:var(--danger);font-weight:700;">${esc(m.before)}</td>
<td style="color:var(--ok);font-weight:700;">${esc(m.after)}</td>
<td>${esc(m.how)}</td>
</tr>
`)
.join("");

// Audit filters
const counts = { P1: 0, P2: 0, P3: 0 };
(sub.findings || []).forEach((f) => { if (counts[f.priority] !== undefined) counts[f.priority]++; });
const afHost = document.getElementById("auditFilterPills");
afHost.innerHTML = [
`<button class="sc-pill active" data-af="all">全部 (${(sub.findings || []).length})</button>`,
`<button class="sc-pill" data-af="P1">P1 严重 (${counts.P1})</button>`,
`<button class="sc-pill" data-af="P2">P2 中等 (${counts.P2})</button>`,
`<button class="sc-pill" data-af="P3">P3 次要 (${counts.P3})</button>`,
].join("");
afHost.querySelectorAll("[data-af]").forEach((b) => {
b.addEventListener("click", () => {
state.auditPri = b.dataset.af;
afHost.querySelectorAll("[data-af]").forEach((x) => x.classList.toggle("active", x === b));
renderAuditFindings();
});
});
renderAuditFindings();

// Handoff
const ho = sub.handoff || {};
document.getElementById("hoChanged").innerHTML = (ho.changed || []).map((x) => `<li>${esc(x)}</li>`).join("");
document.getElementById("hoVerified").innerHTML = (ho.verified || []).map((x) => `<li>${esc(x)}</li>`).join("");
document.getElementById("hoLimits").innerHTML = (ho.limitations || []).map((x) => `<li>${esc(x)}</li>`).join("");

}

// ---- Host mount points for optional modules (W2: case-stage.js / presets.js) ----
// The builder injects module scripts before app.js when they exist on disk; when they
// don't, everything below degrades to the exact previous rendering. The legacy case
// renderer that follows (renderRealCase … renderAuditFindings) is that fallback only.
function makeModuleCtx() {
return {
ir: IR,
lang: activeLang,
caseLangInfo: ACTIVE_CASE_LANG_INFO ? {
...ACTIVE_CASE_LANG_INFO,
onSelectCaseLang(nextCode) {
state.forcedCaseLang = normLangCode(nextCode);
const resolvedLc = resolveLiveCaseForLang(BASE_LIVE_CASE, activeLang, PAGE_I18N, state.forcedCaseLang);
LIVE_CASE = resolvedLc.liveCase;
ACTIVE_CASE_LANG_INFO = resolvedLc.info;
renderLiveCaseTab();
},
} : null,
// tabId is the short id from the address bar (case / presets), not the panel id.
navigate(tabId, caseId) {
return tabs.navigate(text(tabId), norm(caseId) || undefined);
},
};
}

function renderPresetsTab() {
const btn = document.querySelector('.main-tab[data-tab="tab-presets"]');
const panel = document.getElementById("tab-presets");
const host = document.getElementById("presetsHost");
if (!btn || !panel || !host) return;
if (!IR.presets?.items?.length) {
btn.hidden = true;
panel.hidden = true;
return;
}
const n = IR.presets.items.length;
btn.hidden = false;
panel.hidden = false;
// Same badge convention as tabCaseCount in hydrateHeader: textContent + .show toggle.
const badge = document.getElementById("tabPresetsCount");
if (badge) {
badge.textContent = String(n);
badge.classList.toggle("show", n > 0);
badge.title = `${n} 个模板`;
}
// Same label rule as PaintPresets (labelOf): tab_label, else the kind's own name.
const presetsLabel = norm(IR.presets.tab_label) || (IR.presets.kind === "subskill_matrix" ? "子命令矩阵" : "模板图鉴");
const presetsUnit = IR.presets.kind === "subskill_matrix" ? "命令" : "模板";
// Update the button's leading text node (the label) without touching the badge span; the hover tip follows.
if (btn.firstChild && btn.firstChild.nodeType === Node.TEXT_NODE) {
btn.firstChild.nodeValue = `${presetsLabel} `;
}
btn.title = `${presetsLabel}：该 Skill 内置的${presetsUnit}与选项一览`;
if (window.PaintPresets && typeof window.PaintPresets.mount === "function") {
window.PaintPresets.mount(host, IR.presets, makeModuleCtx());
} else {
host.innerHTML = IR.presets.items
.map((p) => `<div style="padding:7px 0;border-bottom:1px dashed var(--border);font-size:12.5px;"><strong>${esc(p?.name)}</strong> — ${esc(p?.summary)}</div>`)
.join("");
}
}

// ---- Tab 5: Disclosure & Anatomy ----
function renderDisclosureAndAnatomy() {
const disc = IR.disclosure || {};
const sims = (disc.simulated_capabilities || []).filter((s) => s && (norm(s.item) || norm(s.note)));
const omits = [];
const seenOmit = new Set();
(disc.omitted_interactive_demos || []).forEach((o) => {
if (!o || !norm(o.item)) return;
const k = norm(o.item).toLowerCase();
if (seenOmit.has(k)) return;
seenOmit.add(k);
omits.push(o);
});
const statusLine = statusSentenceFor(window.PaintLiveCaseStatus, LIVE_CASE);
const parts = [];

// Compact summary badges
parts.push(`
<div class="disc-summary">
<span class="tag">${sims.length ? tr(`模拟能力 ${sims.length} 项`, `${sims.length} Simulated`) : tr("无模拟能力", "noSims")}</span>
<span class="tag">${omits.length ? tr(`省略演示 ${omits.length} 项`, `${omits.length} Omitted`) : tr("无省略演示", "noOmits")}</span>
<span class="tag ${LIVE_CASE ? "tag-ok" : "tag-accent"}">${LIVE_CASE ? tr("已附实战包", "lcAttached") : tr("默认未附实战包", "lcOff")}</span>
</div>
`);

if (sims.length) {
parts.push(`
<section class="disc-sec">
<h3 class="disc-sec-title">${tr("模拟的外部能力", "simH")} <span>${sims.length}</span></h3>
<div class="disc-cards">
${sims.map((s) => `
<div class="disc-row">
<strong class="disc-item">${annotate(s.item)}</strong>
<p class="disc-note">${annotate(s.note)}</p>
</div>
`).join("")}
</div>
</section>
`);
}

if (omits.length) {
const renderOmitRow = (o) => `
<div class="disc-omit-row">
<span class="disc-omit-item">${annotate(o.item)}</span>
${norm(o.where_documented) ? `<span class="disc-omit-where">${tr("见：", "see")}${annotate(o.where_documented)}</span>` : ""}
</div>`;
const visible = omits.slice(0, 6);
const rest = omits.slice(6);
parts.push(`
<section class="disc-sec">
<h3 class="disc-sec-title">${tr("未单独演示的分支（原文已收录）", "omitH")} <span>${omits.length}</span></h3>
<div class="disc-omit-list">${visible.map(renderOmitRow).join("")}</div>
${rest.length ? `<details class="disc-more"><summary>${tr(`展开其余 ${rest.length} 项未演示分支`, `Show ${rest.length} more`)}</summary><div class="disc-omit-list">${rest.map(renderOmitRow).join("")}</div></details>` : ""}
</section>
`);
}

parts.push(`
<details class="disc-meta">
<summary><span>${tr("实战状态与数据来源", "lcMetaH")}</span><em>${LIVE_CASE ? tr("已挂载实测", "lcMetaOn") : tr("省 Token 模式", "lcMetaOff")}</em></summary>
<div class="disc-meta-body">
<p><strong>${tr("实战状态：", "lcLabel")}</strong>${esc(statusLine)}</p>
${disc.imported_from ? `<p><strong>${tr("来源说明", "impFrom")} (${esc(disc.imported_from.source || tr("导入", "imp"))})${tr("：", ": ")}</strong>${annotate(disc.imported_from.note || "")}</p>` : ""}
</div>
</details>
`);

document.getElementById("disclosureList").innerHTML = parts.join("");

// Permissions mapped to external setup tier
const perms = [...new Set((IR.meta?.permissions || []).map(norm).filter(Boolean))];
const setupTier = IR.verdict?.setup?.tier || "";
const setupCap = pick((isEnUi() && EN_PACK()?.setup) || SETUP_CAPTION, setupTier);
const setupLinkEl = document.getElementById("permSetupLink");
if (setupLinkEl) {
setupLinkEl.innerHTML = setupCap
? `<span class="tag tag-accent" tabindex="0" data-tip-title="${tr("外部运行门槛", "setupTier")} · ${esc(setupCap)}" data-tip-tag="${tr("与左侧权限对应", "mappedPerms")}" data-tip="${esc(pick((isEnUi() && EN_PACK()?.setupDesc) || SETUP_DESC, setupTier) || "")}">${tr("归档门槛：", "tierLabel")}${esc(setupCap)}</span>`
: "";
}
const permHost = document.getElementById("permTags");
if (permHost) {
permHost.innerHTML = perms.length
? perms.map((p) => permTagHtml(p)).join("")
: `<span class="tag">${tr("无特殊权限声明（仅读取本技能说明）", "noPerms")}</span>`;
}

// Compact file anatomy (role summary + top 10 files + collapsible rest)
const files = IR.audit?.files || [];
const totalTok = files.reduce((a, f) => a + (f.tokens || 0), 0) || 1;
const roleNames = (isEnUi() && EN_PACK()?.roles) || { entry: "入口", reference: "参考文档", script: "脚本", asset: "素材", template: "模板" };
const roleCounts = new Map();
files.forEach((f) => {
const r = norm(f.role) || "other";
roleCounts.set(r, (roleCounts.get(r) || 0) + 1);
});
const sumEl = document.getElementById("anatomySummary");
if (sumEl) {
const roleStr = [...roleCounts.entries()].map(([k, v]) => `${roleNames[k] || k} ${v}`).join(" · ");
sumEl.innerHTML = `<span>${isEnUi() ? `<strong>${files.length}</strong> files${roleStr ? ` (${esc(roleStr)})` : ""}` : `共 <strong>${files.length}</strong> 个文件${roleStr ? `（${esc(roleStr)}）` : ""}`}</span><span class="mono">${tr("合计", "Total")} ${fmtTok(totalTok)} tok</span>`;
}
const sortedFiles = [...files].sort((a, b) => ((a.role === "entry" ? 0 : 1) - (b.role === "entry" ? 0 : 1)) || ((b.tokens || 0) - (a.tokens || 0)));
const fileRow = (f) => {
const pct = Math.min(100, Math.round(((f.tokens || 0) / totalTok) * 100));
return `
<div>
<div style="display:flex;justify-content:space-between;font-size:12px;gap:8px;">
<span class="mono" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(f.path)}</span>
<span style="color:var(--ink-3);white-space:nowrap;">${esc(roleNames[f.role] || f.role)} · ${fmtTok(f.tokens || 0)} tok (${pct}%)</span>
</div>
<div class="token-bar-bg"><div class="token-bar-fill" style="width:${Math.max(3, pct)}%"></div></div>
</div>`;
};
const topFiles = sortedFiles.slice(0, 10);
const moreFiles = sortedFiles.slice(10, 50);
const hiddenRest = Math.max(0, sortedFiles.length - 50);
document.getElementById("anatomyList").innerHTML =
topFiles.map(fileRow).join("") +
(moreFiles.length
? `<details class="disc-more"><summary>展开其余 ${sortedFiles.length - topFiles.length} 个文件（按阅读量排序）</summary><div class="anatomy-list">${moreFiles.map(fileRow).join("")}${hiddenRest ? `<p class="disc-note">其余 ${hiddenRest} 个低占比素材或小文件已省略渲染以保持流畅。</p>` : ""}</div></details>`
: "");
}

// ---- Event Wiring ----
function wireGlobalEvents() {
// Tabs: a click activates and mirrors the tab into the address bar (#tab=…). The address
// bar and the modules' navigate() go through the same activateTab().
document.querySelectorAll(".main-tab").forEach((tab) => {
tab.addEventListener("click", () => tabs.activateTab(tab.dataset.tab.slice(4)));
});
// Left / Right / Home / End walk the visible tabs (the tablist roving-tabindex pattern).
document.querySelector(".tab-bar").addEventListener("keydown", (e) => {
if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
const list = [...document.querySelectorAll(".main-tab")].filter((t) => !t.hidden);
const i = list.indexOf(document.activeElement);
if (i < 0) return;
e.preventDefault();
const next = e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + list.length) % list.length;
list[next].focus({ preventScroll: true });
tabs.activateTab(list[next].dataset.tab.slice(4));
});
window.addEventListener("hashchange", tabs.applyHash);
function setMascot(kind, remember = true) {
if (!MASCOTS.includes(kind)) return;
if (norm(IR.flow?.mascot) === "none") return;
state.mascot = kind;
const el = document.getElementById("patrolMascot");
if (el) {
el.setAttribute("data-mascot", kind);
el.innerHTML = mascotInnerSvg(kind);
}
document.querySelectorAll("[data-mascot-set]").forEach((btn) => {
const on = btn.dataset.mascotSet === kind;
btn.classList.toggle("active", on);
btn.setAttribute("aria-pressed", String(on));
});
if (remember) {
try { localStorage.setItem(MASCOT_KEY, kind); } catch { /* ignore */ }
}
}
const mascotCluster = document.getElementById("mascotCluster");
if (mascotCluster) {
if (norm(IR.flow?.mascot) === "none") {
mascotCluster.hidden = true;
} else {
mascotCluster.hidden = false;
document.querySelectorAll("[data-mascot-set]").forEach((btn) => {
const on = btn.dataset.mascotSet === state.mascot;
btn.classList.toggle("active", on);
btn.setAttribute("aria-pressed", String(on));
btn.addEventListener("click", () => setMascot(btn.dataset.mascotSet, true));
});
}
}

// Another page of the same site (gallery, templates.html) switched the theme or mascot: follow it.
window.addEventListener("storage", (e) => {
if (e.key === THEME_KEY && THEMES.includes(e.newValue)) setTheme(e.newValue, false);
if (e.key === MASCOT_KEY && MASCOTS.includes(e.newValue)) setMascot(e.newValue, false);
});
window.addEventListener("pageshow", () => {
let saved = "";
try { saved = localStorage.getItem(THEME_KEY) || ""; } catch { saved = ""; }
if (THEMES.includes(saved) && document.documentElement.getAttribute("data-theme") !== saved) {
setTheme(saved, false);
}
let savedMascot = "";
try { savedMascot = localStorage.getItem(MASCOT_KEY) || ""; } catch { savedMascot = ""; }
if (MASCOTS.includes(savedMascot) && state.mascot !== savedMascot) {
setMascot(savedMascot, false);
}
if (PAGE_I18N.languages.length > 1) { let l = ""; try { l = normLangCode(localStorage.getItem(LANG_KEY) || localStorage.getItem(GLK) || ""); } catch {} if (l && PAGE_I18N.languages.includes(l) && l !== activeLang) setLang(l, false); }
});

// One delegated handler for everything the v1.1 blocks add: tab jumps, dimension → rule group,
// and the provenance badge.
document.body.addEventListener("click", (e) => {
const go = e.target.closest("[data-go-tab]");
if (go) {
e.preventDefault();
tabs.navigate(go.dataset.goTab, norm(go.dataset.goCase) || undefined);
return;
}
const dim = e.target.closest("[data-rule-group]");
if (dim) {
state.ruleGroup = dim.dataset.ruleGroup;
state.ruleLevel = "all";
renderRuleFilters();
renderRulesGrid();
tabs.activateTab("rules");
return;
}
const pv = e.target.closest("[data-pv-toggle]");
if (pv) {
const open = pv.closest(".pv").classList.toggle("open");
pv.setAttribute("aria-expanded", String(open));
return;
}
// A tap elsewhere closes the provenance note that a tap opened (there is no hover to end).
if (!e.target.closest(".pv")) {
document.querySelectorAll(".pv.open").forEach((box) => {
box.classList.remove("open");
box.querySelector("[data-pv-toggle]")?.setAttribute("aria-expanded", "false");
});
}
});

// Rule filters are re-rendered on every click, so they are delegated too.
for (const [id, key] of [["ruleFilterPills", "ruleGroup"], ["ruleLevelPills", "ruleLevel"]]) {
document.getElementById(id).addEventListener("click", (e) => {
const btn = e.target.closest("[data-rg], [data-rl]");
if (!btn) return;
state[key] = btn.dataset.rg || btn.dataset.rl;
renderRuleFilters();
renderRulesGrid();
});
}

// Audit-view subtabs only. The real-case view ([data-rc-tab]) wires its own local
// switching inside renderRealCase; keeping the scopes apart stops cross-talk.
document.querySelectorAll("#auditCasePanel .subtab-btn").forEach((btn) => {
btn.addEventListener("click", () => {
document.querySelectorAll("#auditCasePanel .subtab-btn").forEach((b) => b.classList.toggle("active", b === btn));
document.querySelectorAll("#auditCasePanel .subtab-panel").forEach((p) => p.classList.toggle("active", p.id === btn.dataset.subtab));
});
});

document.getElementById("btnPlay").addEventListener("click", () => {
if (state.isPlaying) {
stopPlayback();
state.isPlaying = false;
syncStepVisuals(false);
} else {
const steps = resolveSteps(getScenario());
if (state.stepIdx >= steps.length - 1) state.stepIdx = 0;
state.isPlaying = true;
syncStepVisuals(false);
autoAdvance();
}
});
document.getElementById("btnNext").addEventListener("click", () => {
stopPlayback();
state.isPlaying = false;
const steps = resolveSteps(getScenario());
if (state.stepIdx < steps.length - 1) {
state.stepIdx++;
syncStepVisuals(true);
}
});
document.getElementById("btnPrev").addEventListener("click", () => {
stopPlayback();
state.isPlaying = false;
if (state.stepIdx > 0) {
state.stepIdx--;
syncStepVisuals(false);
}
});
document.getElementById("btnReplay").addEventListener("click", () => {
stopPlayback();
state.stepIdx = 0;
state.isPlaying = true;
syncStepVisuals(false);
autoAdvance();
});
document.querySelectorAll(".speed-btn").forEach((b) => {
b.addEventListener("click", () => {
state.speedMs = Number(b.dataset.speed);
document.querySelectorAll(".speed-btn").forEach((x) => x.classList.toggle("active", x === b));
});
});
document.getElementById("btnAllSteps").addEventListener("click", () => {
state.allStepsOpen = !state.allStepsOpen;
syncStepVisuals(false);
});
document.getElementById("btnInspectCurNode").addEventListener("click", () => {
const steps = resolveSteps(getScenario());
const cur = steps[state.stepIdx];
openDrawer(cur ? cur.node : LAYOUT.nodes?.[0]?.id);
});

document.getElementById("ruleSearchInput").addEventListener("input", (e) => {
state.ruleQuery = e.target.value;
renderRulesGrid();
});
document.getElementById("auditSearchInput")?.addEventListener("input", (e) => {
state.auditQuery = e.target.value;
renderAuditFindings();
});

document.getElementById("drawerClose").addEventListener("click", closeDrawer);
document.getElementById("glossaryBtn")?.addEventListener("click", openGlossary);
document.getElementById("glossaryClose")?.addEventListener("click", closeDrawer);
document.getElementById("drawerBackdrop").addEventListener("click", closeDrawer);
document.getElementById("glossaryTabs")?.addEventListener("click", (e) => {
const btn = e.target.closest("[data-gl-filter]");
if (!btn) return;
GLOSSARY_FILTER = btn.dataset.glFilter || "all";
paintGlossaryList();
});
initRichTooltips();

document.body.addEventListener("click", (e) => {
const btn = e.target.closest("[data-copy]");
if (btn && btn.dataset.copy) copyText(btn.dataset.copy);
});

// A hero or preset picture that fails to load must not leave a broken-image icon behind.
document.getElementById("tab-overview").addEventListener("error", (e) => {
const img = e.target;
if (!(img instanceof HTMLImageElement)) return;
const box = img.parentElement;
if (!box) return;
if (box.classList.contains("hv-thumb")) box.innerHTML = neutralFrame();
else if (box.classList.contains("hv-art")) box.innerHTML = '<span class="hv-blank"></span>';
}, true);

// Embedded pages report their height; it is applied only in "tall" mode, otherwise the
// frame stays at the capped CSS height and scrolls inside.
window.addEventListener("message", (e) => {
const d = e.data;
if (!d || typeof d !== "object") return;
if (d.__paintCaseHeight) {
const frame = [...document.querySelectorAll("iframe.real-frame")].find((f) => f.contentWindow === e.source);
if (!frame || !frame.classList.contains("tall")) return;
const h = Math.max(480, Math.min(12000, Number(d.__paintCaseHeight) || 720));
frame.style.height = `${h}px`;
reportEmbedHeight();
return;
}
if (!IS_EMBED) return;
if (d.__paintAsk) {
reportEmbedHeight();
return;
}
if (typeof d.__paintTab === "string" && TAB_IDS.includes(d.__paintTab)) {
tabs.activateTab(d.__paintTab);
return;
}
if (d.__paintScheme === "dark" || d.__paintScheme === "light") {
let saved = "";
try { saved = localStorage.getItem(THEME_KEY) || ""; } catch { saved = ""; }
if (!THEMES.includes(saved)) {
setTheme(d.__paintScheme === "dark" ? "archify" : (DATA.buildMeta?.theme || "paper"), false);
}
}
});
}

function initEmbedBridge() {
if (!IS_EMBED || !window.parent || window.parent === window) return;
let last = -1;
let raf = 0;
let settledTimer = 0;
function contentHeight() {
const b = document.body;
if (!b) return 0;
let n = 0;
for (let i = 0; i < b.children.length; i++) {
const c = b.children[i];
if (!c.offsetHeight || getComputedStyle(c).position === "fixed") continue;
n = Math.max(n, c.getBoundingClientRect().bottom + window.scrollY);
}
const bs = getComputedStyle(b);
n += (parseFloat(bs.paddingBottom) || 0) + (parseFloat(bs.marginBottom) || 0);
return Math.ceil(n);
}
function flush() {
raf = 0;
const n = contentHeight();
if (n > 0 && n !== last) {
last = n;
notifyParent({ __paintHeight: n });
}
}
function schedule() {
if (!raf) raf = requestAnimationFrame(flush);
clearTimeout(settledTimer);
settledTimer = setTimeout(flush, 260);
}
reportEmbedHeight = schedule;
window.addEventListener("resize", schedule);
if ("ResizeObserver" in window) {
const ro = new ResizeObserver(schedule);
for (const sel of [".app-header", ".workspace", ".page-foot"]) {
const el = document.querySelector(sel);
if (el) ro.observe(el);
}
}
// Also react to <details> toggle (e.g. SKILL.md foldout) without observing attribute animations.
document.addEventListener("toggle", schedule, true);
schedule();
notifyParent({ __paintReady: true, tab: state.tab });
}

function initRichTooltips() {
if (!document.body || document.getElementById("psTip")) return;
const tip = document.createElement("div");
tip.id = "psTip";
tip.className = "ps-tip";
tip.setAttribute("role", "tooltip");
tip.hidden = true;
document.body.appendChild(tip);

let activeEl = null;
const SEL = "[data-tip], .tag[title], .env-switch[title], .sc-pill[title]";

function hideTip() {
if (activeEl && activeEl.dataset.origTitle) {
activeEl.setAttribute("title", activeEl.dataset.origTitle);
delete activeEl.dataset.origTitle;
}
activeEl = null;
tip.hidden = true;
tip.classList.remove("is-show", "is-below");
}

function showTip(el) {
if (!el) return;
const body = el.getAttribute("data-tip") || el.getAttribute("title") || el.dataset.origTitle || "";
if (!body.trim()) return;
if (activeEl && activeEl !== el) hideTip();
activeEl = el;
if (el.hasAttribute("title")) {
el.dataset.origTitle = el.getAttribute("title") || "";
el.removeAttribute("title");
}
const title = el.getAttribute("data-tip-title") || "";
const tag = el.getAttribute("data-tip-tag") || "";
tip.innerHTML =
(title || tag
? `<div class="ps-tip-head">${title ? `<strong>${esc(title)}</strong>` : ""}${tag ? `<span class="ps-tip-tag">${esc(tag)}</span>` : ""}</div>`
: "") +
`<div class="ps-tip-body">${esc(body).replace(/\n/g, "<br>")}</div><i class="ps-tip-arrow" aria-hidden="true"></i>`;
tip.hidden = false;
tip.classList.remove("is-below");
const r = el.getBoundingClientRect();
const tw = tip.offsetWidth;
const th = tip.offsetHeight;
const vw = window.innerWidth || 1280;
const gap = 10;
const below = r.top < th + gap + 12;
const top = below ? r.bottom + gap : r.top - th - gap;
const cx = r.left + r.width / 2;
const left = Math.max(12, Math.min(vw - tw - 12, cx - tw / 2));
const arrowX = Math.max(14, Math.min(tw - 14, cx - left));
tip.classList.toggle("is-below", below);
tip.style.left = `${Math.round(left)}px`;
tip.style.top = `${Math.round(Math.max(8, top))}px`;
tip.style.setProperty("--tip-arrow-x", `${Math.round(arrowX)}px`);
tip.classList.add("is-show");
}

document.addEventListener("pointerover", (e) => {
const t = e.target.closest ? e.target.closest(SEL) : null;
if (t) showTip(t);
});
document.addEventListener("pointerout", (e) => {
if (!activeEl) return;
if (!e.relatedTarget || !activeEl.contains(e.relatedTarget)) hideTip();
});
document.addEventListener("focusin", (e) => {
const t = e.target.closest ? e.target.closest(SEL) : null;
if (t) showTip(t);
});
document.addEventListener("focusout", (e) => {
if (activeEl && e.target === activeEl) hideTip();
});
window.addEventListener("scroll", hideTip, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
}

function renderCompactInlineRules() {
const profile = DATA.buildMeta?.profile || IR.meta?.profile || "standard";
if (profile !== "compact") return;
document.documentElement.classList.add("is-compact");
const ov = document.getElementById("tab-overview");
if (!ov || document.getElementById("compactRulesBox")) return;
const allRules = (IR.catalog || []).flatMap((g) => g.items || []);
if (!allRules.length) return;
const box = document.createElement("section");
box.id = "compactRulesBox";
box.className = "compact-rules-box";
box.innerHTML = `
<h3>核心规则速览（${allRules.length} 条）</h3>
<div class="compact-rules-list">
${allRules.slice(0, 8).map((r) => `
<div class="compact-rule-row">
<span class="rl-badge rl-${esc(ruleLevel(r))}">${esc(r.code || r.id || "规则")}</span>
<span><strong>${esc(r.title)}</strong>：${esc(r.summary || "")}</span>
</div>
`).join("")}
</div>
`;
const grid = ov.querySelector(".overview-grid");
if (grid) grid.insertAdjacentElement("afterend", box);
}

function initFilmProtocol() {
const scenarios = SORTED_SCENARIOS;
const hitSc = scenarios.find((s) => s.outcome === "hit") || scenarios[0];
const vioSc = scenarios.find((s) => s.outcome === "violation") || scenarios.find((s) => s.outcome === "miss");
const hitSteps = hitSc ? resolveSteps(hitSc) : [];
const hasCase = Boolean(LIVE_CASE);
const beats = [
{ id: "overview", t: 0, label: "一眼看懂", tab: "overview" },
...(hitSc ? [
{ id: "flow-start", t: 3, label: "流程起点", tab: "flow", scenarioId: hitSc.id, stepIdx: 0 },
{ id: "flow-mid", t: 5.5, label: "核心执行", tab: "flow", scenarioId: hitSc.id, stepIdx: Math.floor(Math.max(0, hitSteps.length - 1) / 2) },
{ id: "flow-end", t: 8, label: "产出交付", tab: "flow", scenarioId: hitSc.id, stepIdx: Math.max(0, hitSteps.length - 1) },
] : []),
...(vioSc ? [{ id: "guard", t: 10.5, label: vioSc.outcome === "violation" ? "红线拦截" : "边界拦截", tab: "flow", scenarioId: vioSc.id, stepIdx: Math.max(0, resolveSteps(vioSc).length - 1) }] : []),
{ id: hasCase ? "live-case" : "rules", t: 13, label: hasCase ? "实际效果" : "规则清单", tab: hasCase ? "case" : "rules" },
];
const duration = 16;
const seek = (sec) => {
const t = Math.max(0, Math.min(duration, Number(sec) || 0));
let cur = beats[0];
for (const b of beats) {
if (t >= b.t) cur = b;
}
stopPlayback();
state.isPlaying = false;
cancelAutoTour();
if (cur.tab === "flow" && cur.scenarioId) {
state.scenarioId = cur.scenarioId;
state.stepIdx = cur.stepIdx || 0;
renderFlowStudio();
}
tabs.activateTab(cur.tab, { hash: false });
return cur;
};
window.__paintFilm = { duration, beats, seek };
if (IS_FILM) seek(0);
}

window.addEventListener("load", () => {
if (PAGE_I18N.languages.length > 1) {
let initLang = "";
try { const m = /[#&]lang=([^&]+)/i.exec(location.hash || ""); if (m) initLang = normLangCode(decodeURIComponent(m[1])); } catch {}
if (!initLang || !PAGE_I18N.languages.includes(initLang)) { try { const saved = normLangCode(localStorage.getItem(LANG_KEY) || ""); if (saved && PAGE_I18N.languages.includes(saved)) initLang = saved; } catch {} }
activeLang = initLang && PAGE_I18N.languages.includes(initLang) ? initLang : PAGE_I18N.default;
} else {
activeLang = PAGE_I18N.default;
}
applyActiveLanguageData();
applyStaticChromeI18n();
renderLangSwitcher();
renderGlossary();
hydrateHeader();
buildSvgCanvas();
flowViewportCtrl = initFlowViewport();
renderFlowStudio();
renderOverview();
renderCompactInlineRules();
renderRuleFilters();
renderRulesGrid();
renderLiveCaseTab();
renderPresetsTab();
renderDisclosureAndAnatomy();
renderDocBox();
renderFooter();
wireGlobalEvents();
const ctrl = document.querySelector("#tab-flow .ctrl-cluster");
if (ctrl && !document.getElementById("tourHint")) {
const sp = document.createElement("span");
sp.id = "tourHint";
sp.className = "tour-hint";
sp.hidden = true;
sp.textContent = "自动导览中 · 点击接管";
ctrl.appendChild(sp);
}
document.getElementById("tab-flow")?.addEventListener("pointerdown", () => {
if (state.autoTourActive) {
cancelAutoTour();
stopPlayback();
state.isPlaying = false;
syncStepVisuals(false);
}
}, true);
// Last: the address bar may ask for a tab and a case (#tab=case&case=…).
tabs.applyHash();
initEmbedBridge();
initFilmProtocol();
if (!snippetsReady) setTimeout(ensureSnippets, 600);
});

// Pure helpers, frozen: the tests (and later other pages of the site) reuse the host's
// own address parsing and URL lock instead of re-implementing them.
window.PaintSkillsHost = Object.freeze({
parseHash, safeUrl, safePic, ruleLevel, ruleRank, levelCount, verdictCells, verdictHtml, heroHtml, preflightHtml, suiteNavHtml,
statusSentenceFor, clampFlowViewport,
boundaryHtml, relatedModel, relatedHtml, ruleItems, filterRules, ruleFilter, ruleCardHtml, createTabRouter,
resolvePageI18n, buildLocalizedIr, resolveLiveCaseForLang,
TAB_IDS: Object.freeze([...TAB_IDS]), THEMES: Object.freeze([...THEMES]),
MASCOTS: Object.freeze([...MASCOTS]), sortScenarios, mascotInnerSvg,
ARCHETYPE: Object.freeze({ ...ARCHETYPE }), CATEGORY: Object.freeze({ ...CATEGORY }),
resolveGalleryOnlineUrl, buildStandaloneHtmlString, buildTryPrompt, collectionHtml,
});
})();

