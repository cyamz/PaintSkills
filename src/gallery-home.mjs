// Gallery home page (T2.4a).
//
// The home page is put together here on the Node side: structure, styles and script are all
// inline, the entries ride along as one JSON literal, and nothing is fetched when the page opens.
// The four themes' tokens and base rules come from renderer/themes.css, read as text at build
// time; every selector written here carries the gh- prefix and uses those tokens only.
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const HERE = dirname(fileURLToPath(import.meta.url));
void HERE;

// ---- labels (one source of truth: the page gets them as a JSON literal) ----
export const THEME_KEY = "paintskills_theme";
export const THEMES = ["paper", "archify", "blueprint", "swiss"];
export const ARCHETYPE_LABEL = {
  taste_filter: "规范与审美滤镜", template_pack: "多模板库", skill_suite: "套件总纲", media_gen: "图像视频生成",
  audit_critique: "评审诊断", tool_bridge: "工具流桥接", facilitator: "访谈引导",
  workflow_sop: "标准流水线", reference_kb: "知识速查库",
};
export const ARCHETYPE_DESC = {
  taste_filter: "用明确的红线与标准约束输出（代码规范、写作风格、安全底线、设计审美），挡掉廉价或错误写法",
  template_pack: "内置多套现成主题、版式或配方，选定方向后直接套用",
  skill_suite: "一个总入口拆成多个按阶段分工的子技能，按任务路由调用",
  media_gen: "把需求转成具体视觉或音视频产物（海报、图标、幻灯片、短片等）",
  audit_critique: "先诊后改或只审不改，按固定维度逐条挑错并给最小修正",
  tool_bridge: "把 AI 接到本地脚本、CLI、浏览器或外部 API 工具流里干活",
  facilitator: "先通过多轮追问理清模糊需求，再沉淀成可执行规格",
  workflow_sop: "按固定阶段门禁与状态顺序推进任务，前一步验过才进下一步，必要时回滚返工",
  reference_kb: "按版本、API 或模式组织的领域参考手册，用于按需检索写法与高频避坑",
};
export const DOMAIN_LABEL = {
  design: "设计审美", video: "视频与动态短片", office: "演示文稿与办公",
  writing: "文案与写作", decision: "思考与决策", gamedev: "游戏开发", engineering: "软件工程",
  tools: "工具与开发", other: "其他",
};
export const CATEGORY_DOMAIN = {
  taste: "design", web: "design", mobile: "design", systems: "design", motion: "design", critique: "design",
  typecolor: "design", brand: "design", print: "design", image: "design", spatial: "design", dataviz: "design", tools: "design",
  video_explainer: "video", video_promo: "video", video_vfx: "video", video_engine: "video", video_edit: "video", video_storyboard: "video", video_audio: "video", video_code: "video",
  slides_deck: "office", slides_web: "office", office_docs: "office", copy_office: "office",
  copy_brand: "writing", copy_content: "writing", writing_humanize: "writing", writing_docs: "writing", writing_pkm: "writing",
  dec_grill: "decision", dec_mental: "decision", dec_spec: "decision", dec_plan: "decision",
  game_engine: "gamedev", game_systems: "gamedev", game_feel_shader: "gamedev", game_assets_3d: "gamedev", game_ui: "gamedev",
  eng_arch: "engineering", eng_git: "engineering", eng_frontend: "engineering", eng_mobile: "engineering", eng_backend: "engineering", eng_review: "engineering", eng_test_debug: "engineering", eng_agent_dev: "engineering",
  coding: "tools", data: "tools", workflow: "tools", writing: "tools", automation: "tools",
  other: "other",
};
export const CATEGORY_LABEL = {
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
export const CATEGORY_DESC = {
  taste: "用明确的红线与审美准则破除 AI 默认模板味，覆盖全局视觉原则与品味约束",
  web: "营销落地页、产品官网、Web 应用页面与交互前端界面的布局与代码实现",
  mobile: "iOS、Android、HIG、Liquid Glass 及跨端移动端界面规范与交互体验",
  systems: "Design Tokens、组件库架构、设计语言文档与 Tailwind/CSS 系统规范",
  motion: "Web/App 界面的实时微交互、跟手拖拽、弹簧物理、View Transitions 与动效无障碍规范（面向交互界面，非导出视频）",
  critique: "界面诊断评审、WCAG 无障碍审计、CLS 布局抖动修复与视觉压测",
  typecolor: "字体选配、排版标尺、配色体系、暗黑模式与对比度管理",
  brand: "品牌识别体系、Logo 构思、品牌规范手册与统一视觉资产",
  print: "平面海报、广告素材创意、信息卡片、社交媒体配图与画布排版",
  image: "插画风格、算法艺术、SVG 图形与 AI 图像生成提示词及工作流",
  spatial: "Three.js、WebGL、Blender 3D 建模、材质着色的空间视觉与产品拆解",
  dataviz: "数据图表、KPI 仪表盘、信息图、架构图与交互式原理图解",
  tools: "Figma、Google Stitch、Penpot、Excalidraw 等设计工具桥接与高保真原型",
  video_explainer: "15–60 秒中文口播配画、财经/技术长文解说、数学公式推导与火柴人/剪纸科普动画",
  video_promo: "产品发布与版本更新宣传片、品牌短片、多画风 MG 动态图形与艺术短片制作",
  video_vfx: "聚光灯扫字、流体与辉光片头片尾、粒子转场特效、3D 地球、地图飞越与主体抠像",
  video_engine: "Hyperframes、Remotion、OpenMotion、MoviePy 等用前端或代码逐帧合成视频的底层框架与运行时契约",
  video_edit: "对话式粗剪、自动去静音与去口误、FFmpeg 批处理、剪映/CapCut 与 Blender 剪辑自动化",
  video_storyboard: "短剧/漫剧连戏分镜、角色设定、Seedance/可灵首尾帧提示词、运镜词典与前制脚本",
  video_audio: "电影声音设计、拟音 Foley、商业配乐监制、AI 音效/歌曲生成、原曲动画 MV 与词级字幕",
  video_code: "Remotion、Hyperframes、Canvas/WebGL、Manim 等用代码编排渲染的动态短片与多画风动画包",
  slides_deck: "原生 PowerPoint (.pptx) 生成、学术会议汇报与商业演示文稿设计",
  slides_web: "Slidev、HTML/CSS 网页演示稿与 Markdown 驱动的交互式幻灯片",
  office_docs: "PDF 审阅抽取、Word/Excel 格式化生成、电子表格公式与办公文档自动化处理",
  copy_office: "品牌命名、界面文案、营销话术与 Word/PDF 等办公文档排版",
  copy_brand: "品牌声调规范、界面微文案（UX Writing）、Slogan、命名与版本发布说明",
  copy_content: "长文叙事结构、商业故事、演讲与口播文案、多渠道内容撰写与改写",
  writing_humanize: "识别并清除文本中的 AI 模板腔、结论前置、精简表达与可读性润色",
  writing_docs: "README、API 文档、ADR 架构决策记录、协作文档与版本变更日志撰写",
  writing_pkm: "Obsidian / Markdown 知识库规范、书籍长文结构化拆解与个人知识沉淀",
  dec_grill: "通过多轮递归追问与决策树查漏补缺，在动手前消除隐含假设并压测思路",
  dec_mental: "心智模型蒸馏、多方案利弊权衡、费曼推演与结构化复盘决策方法",
  dec_spec: "把模糊想法收敛成可执行需求规格、产品发现、验收标准与工单拆分",
  dec_plan: "长周期任务分步规划、文件化进度看板、子任务编排与跨会话交接",
  game_engine: "Godot、Unity、Unreal、Three.js/WebGL 游戏工程架构、场景动画与全流程开发",
  game_systems: "有限状态机、行为树、A* 寻路、群体转向、关卡机制与核心玩法循环",
  game_feel_shader: "顿帧、震屏、挤压拉伸、镜头打击感与 2D/3D GLSL/Godot 着色器编写",
  game_assets_3d: "游戏风格圣经、精灵图与瓦片集、Blender 建模与 GLB 优化、AI 3D 生成绑骨",
  game_ui: "多分辨率锚点适配、安全区、手柄/键盘焦点导航、界面状态栈与事件驱动 HUD",
  eng_arch: "领域建模、反过度设计、代码库知识图谱、重构策略与 API 接口边界设计",
  eng_git: "规范提交、Worktree 分支管理、PR 流程、CI 排障与 Monorepo 工程治理",
  eng_frontend: "React、Next.js、TypeScript 工程最佳实践、组件组合模式与 Web 性能优化",
  eng_mobile: "Flutter、Expo、React Native、Kotlin 移动应用架构、原生构建与跨端工程",
  eng_backend: "服务端框架、GraphQL、应用层 ORM/SQL 写法与业务后端接口集成",
  eng_review: "PR 代码评审、Bug 定位、代码精简重构与代码层安全质量门禁",
  eng_test_debug: "测试驱动开发、系统性调试排障、Playwright 与浏览器自动化端到端验收",
  eng_agent_dev: "Skill 检索与编写、MCP 服务开发、Token 压缩与编码 Agent 行为约束",
  coding: "软件工程、代码重构、测试与架构实践",
  data: "数据分析、指标建模与数据工程",
  workflow: "多步骤任务编排、计划拆解与研发工作流",
  writing: "技术文档、说明文案与内容写作",
  automation: "命令行自动化与跨工具脚本串联",
  other: "尚未归入细分领域的其他技能",
};
export const TOPOLOGY_LABEL = { router: "Router 路由分流", pipeline: "Pipeline 流水线", filter: "Filter 滤镜栈", loop: "Loop 乒乓循环" };
export const TOPOLOGY_SHORT = { router: "路由分流", pipeline: "流水线", filter: "滤镜栈", loop: "自检循环" };
export const TOPOLOGY_DESC = {
  router: "按输入任务类型先判断分流，再走进对应的处理分支",
  pipeline: "固定步骤按顺序逐步推进（上一步产物喂给下一步）",
  filter: "逐条对照规则清单过滤、拦截或改写输出",
  loop: "先产出再自检，不达标就打回重做直到过关",
};
export const SETUP_LABEL = { zero_dep: "零依赖", local_script: "需脚本", script_or_browser: "需浏览器", external_service: "需外部服务" };
export const SETUP_DESC = {
  zero_dep: "纯提示词规则：不需要安装本地脚本、浏览器或外部 API，装好后 AI 直接按文档规则执行",
  local_script: "自带本地脚本：执行时会调用本地运行环境（如 Node.js / Python）运行校验或构建脚本",
  script_or_browser: "需浏览器或本地引擎：执行时会调用本机浏览器（如 Chrome/Edge 无头截图校验）或本地文档/媒体引擎",
  external_service: "需外部工具或接口：执行时会调用外部 API、MCP 服务器或特定宿主工具能力",
};
export const TOKEN_LABEL = { light: "轻", medium: "中", heavy: "重" };
export const RIGOR_LABEL = { principles_only: "仅原则", structured_rules: "硬规则", script_checked: "机检脚本", verified_loop: "自检闭环" };
export const SETUP_RANK = { zero_dep: 0, local_script: 1, script_or_browser: 2, external_service: 3 };
export const SOURCE_LABEL = {
  skills_sh: "skills.sh (find-skills)",
  github_search: "GitHub 搜索",
  org_repos: "官方旗舰仓",
  design_skills: "design-skills 精选",
  video_curated: "视频技能精选库",
  official_self: "PaintSkills 本体",
};
export const SOURCE_SHORT = {
  skills_sh: "skills.sh",
  github_search: "GitHub 搜索",
  org_repos: "官方旗舰仓",
  design_skills: "design-skills",
  video_curated: "视频精选库",
  official_self: "PaintSkills 本体",
};
export const SOURCE_DESC = {
  skills_sh: "通过 skills.sh 开放技能总榜与 npx skills find 跨设计、视频、办公、文案、决策、游戏与软件工程七大领域检索收录",
  github_search: "通过 GitHub Search API 按高星（≥ 500 ★）与 SKILL.md 结构核验跨领域检索收录",
  org_repos: "直接扫描开源官方多技能旗舰仓目录树（anthropics/skills、vercel-labs、openai/skills、flutter/skills、expo/skills、obsidianmd/obsidian-skills、remotion-dev/skills、heygen-com/hyperframes 等）",
  design_skills: "来自 design-skills 公开设计审美技能目录（经 ≥ 500 ★ 门槛与去镜像清洗）",
  video_curated: "来自开放 AI 视频技能精选库（仅收开源 GitHub 仓库，不含任何个人私有素材）",
  official_self: "PaintSkills 引擎与 Skill 本体自举说明书",
};
export const SORT_LABEL = {
  default: "默认排序",
  starsDesc: "Stars 高→低",
  starsAsc: "Stars 低→高",
  installsDesc: "安装量 高→低",
  updatedDesc: "最近更新优先",
  tokensAsc: "Token 轻→重",
  tokensDesc: "Token 重→轻",
  rulesDesc: "规则多→少",
  zeroFirst: "零依赖优先",
};
// Rank of each token tier on the three-step meter.
export const TOKEN_RANK = { light: 1, medium: 2, heavy: 3 };

const STAR_THRESHOLDS = [
  { min: 10000, label: "★ 10k+" },
  { min: 1000, label: "★ 1k+" },
  { min: 100, label: "★ 100+" },
  { min: 10, label: "★ 10+" },
];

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

export function safeMediaSrc(relPath, skillId) {
  if (typeof relPath !== "string" || typeof skillId !== "string" || !skillId) return "";
  const u = relPath.trim();
  if (!u || u.length > 2000 || /[\u0000-\u001f\u007f]/.test(u) || /["<>`]/.test(u)) return "";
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

// ---- featured cards (opt-in via showFeatured: true; omitted by default) ----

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

function commandTiles(items) {
  const tiles = items.slice(0, 8).map((item) => {
    const cmd = str(item && item.command);
    return cmd ? { cmd, name: str(item && item.name) } : null;
  }).filter(Boolean).slice(0, 4);
  return tiles.length ? `<div class="gh-cmds" aria-hidden="true">${tiles.map((t) => `<span class="gh-cmd"><code>${esc(t.cmd)}</code><em>${esc(t.name)}</em></span>`).join("")}</div>` : "";
}

function underGallery(u) {
  if (/^data:image\//i.test(u)) return true;
  return /^\.\/[^\s:]+$/.test(u) && !u.split("/").slice(1).some((p) => !p || p === "..");
}

function isCoverSrc(u) {
  return typeof u === "string" && u.length > 0 && u.length <= 2000 && !/[\u0000-\u001f\u007f"<>`]/.test(u) && underGallery(u);
}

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
export function sourceCounts(entries) {
  const out = Object.create(null);
  for (const e of entries) {
    const arr = Array.isArray(e?.sources) ? e.sources : [];
    const seen = new Set();
    for (const k of arr) {
      if (typeof k === "string" && Object.prototype.hasOwnProperty.call(SOURCE_LABEL, k) && !seen.has(k)) {
        seen.add(k);
        out[k] = (out[k] || 0) + 1;
      }
    }
  }
  return Object.keys(SOURCE_LABEL).filter((k) => out[k]).map((k) => ({ id: k, label: SOURCE_LABEL[k], count: out[k] }));
}

const hasCases = (e) => Boolean(e.hasLiveCase) && Number(e.caseCount) > 0 && e.evidenceTier !== "source_verified";
const hasPresets = (e) => Number(e.presetCount) > 0;
const isZeroDep = (e) => e.verdict?.setup === "zero_dep";
const isManualEntry = (e) => e && e.hasManual !== false;
const hasStars = (e) => typeof e?.stars === "number" && Number.isFinite(e.stars) && e.stars > 0;
const hasInstalls = (e) => typeof e?.installs === "number" && Number.isFinite(e.installs) && e.installs > 0;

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
const THEME_DOT = { paper: "#8A2E1F", archify: "#38BDF8", blueprint: "#64FFDA", swiss: "#EA580C" };
const THEME_NAME = { paper: "暖纸期刊", archify: "深空夜航", blueprint: "工程蓝图", swiss: "瑞士极简" };

const CSS = String.raw`
body.gh{--gh-m:"JetBrains Mono",ui-monospace,monospace}
.gh-sr-only{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.gh-skip{position:absolute;left:12px;top:-48px;z-index:60;padding:6px 10px;border-radius:var(--radius-sm);background:var(--ink-1);color:var(--bg-surface);font-size:12.5px;font-weight:600}
.gh-skip:focus{top:8px}
body.gh{display:flex;flex-direction:column;min-height:100vh;min-height:100svh}
:where(.gh) a{color:inherit;text-decoration:none}
.gh-header{position:sticky;top:0;z-index:40;background:var(--bg-glass);border-bottom:var(--border-w) solid var(--border)}
.gh-header-in{max-width:1420px;margin:0 auto;padding:10px 20px;display:flex;align-items:center;justify-content:space-between;gap:10px 18px;flex-wrap:wrap}
.gh-brand{display:flex;align-items:center;gap:10px;min-width:0}
.gh-home-link{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface);color:var(--ink-2);font-size:11.5px;font-weight:600;white-space:nowrap;transition:border-color 0.14s,color 0.14s}
.gh-home-link:hover{border-color:var(--accent-border);color:var(--accent-ink)}
.gh-spot{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,1fr);gap:10px 16px;align-items:start;padding:11px 14px;border:var(--border-w) solid var(--accent-border);border-left:4px solid var(--accent);border-radius:var(--radius-card);background:var(--bg-surface);box-shadow:var(--shadow-card)}
.gh-spot-head{grid-column:1 / -1;display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.gh-spot-left{display:flex;flex-direction:column;gap:7px;min-width:0}
.gh-spot-toggle{margin-left:auto;display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-subtle);color:var(--ink-2);font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap}
.gh-spot-toggle:hover{border-color:var(--accent-border);color:var(--accent-ink)}
.gh-spot-mini{display:none;align-items:center;gap:6px;flex-wrap:wrap}
.gh-spot.is-collapsed{display:block;padding:7px 12px}
.gh-spot.is-collapsed .gh-spot-sub,.gh-spot.is-collapsed .gh-spot-left,.gh-spot.is-collapsed .gh-spot-prompt{display:none}
.gh-spot.is-collapsed .gh-spot-title{font-size:14px}
.gh-spot.is-collapsed .gh-spot-mini{display:inline-flex}
.gh-spot-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:var(--radius-sm);background:var(--accent);color:var(--bg-surface);font-size:11px;font-weight:700;letter-spacing:0.02em}
.gh-spot-sub{font-size:11.5px;font-weight:600;color:var(--ink-3)}
.gh-spot-title{font-family:var(--gh-m);font-size:18px;line-height:1.25;font-weight:800;color:var(--ink-1);margin:0}
.gh-spot-desc{font-size:12.5px;line-height:1.6;color:var(--ink-2);margin:0}
.gh-spot-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:2px}
.gh-spot-prompt{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-subtle);min-width:0}
.gh-spot-phead{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11.5px;font-weight:700;color:var(--ink-2)}
.gh-spot-pbox{margin:0;font-family:var(--gh-m);font-size:11.5px;line-height:1.55;color:var(--ink-1);white-space:pre-wrap;word-break:break-word;max-height:82px;overflow-y:auto}
.gh-spot-copy{display:inline-flex;align-items:center;gap:4px;padding:4px 11px;border:1px solid var(--accent);border-radius:var(--radius-sm);background:var(--accent);color:var(--bg-surface);font-size:11.5px;font-weight:700;white-space:nowrap;cursor:pointer;transition:opacity 0.14s}
.gh-spot-copy:hover{opacity:0.9}
.gh-spot-copy.is-done{background:var(--ok,var(--ink-1));border-color:var(--ok,var(--ink-1))}
.gh-sources-strip{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-top:2px;font-size:11.5px;color:var(--ink-3)}
.gh-quick{padding:7px 11px;border:var(--border-w) solid var(--border);border-radius:var(--radius-sm);background:var(--bg-surface)}
.gh-quick-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.gh-quick-title{font-size:11.5px;font-weight:700;color:var(--ink-2);white-space:nowrap}
.gh-quick-summary{font-size:11.5px;color:var(--ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gh-quick-summary.is-active{color:var(--accent-ink);font-weight:600}
.gh-quick-body{display:flex;flex-direction:column;gap:7px;margin-top:7px;padding-top:7px;border-top:1px dashed var(--border)}
.gh-quick.is-collapsed .gh-quick-body{display:none}
.gh-src-pill{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-surface);color:var(--ink-2);font-size:11.5px;font-weight:600;cursor:pointer;transition:border-color 0.14s,color 0.14s,background-color 0.14s}
.gh-src-pill:hover{border-color:var(--accent-border);color:var(--accent-ink)}
.gh-src-pill.is-on{background:var(--ink-1);border-color:var(--ink-1);color:var(--bg-surface)}
.gh-src-pill.is-on .gh-n{color:inherit;opacity:0.85}
@media (max-width:960px){.gh-spot{grid-template-columns:minmax(0,1fr)}
}
.gh-logo{width:30px;height:30px;border-radius:var(--radius-sm);background:var(--accent);color:var(--bg-canvas);display:grid;place-items:center;flex-shrink:0}
.gh-brand strong{font-size:15px;font-weight:800;letter-spacing:-0.02em}
.gh-brand-sub{font-size:12px;color:var(--ink-2)}
.gh-search{display:flex;align-items:center;gap:8px;flex:0 1 380px;min-width:200px;height:34px;padding:0 10px;border:var(--border-w) solid var(--border);border-radius:var(--radius-sm);background:var(--bg-surface);color:var(--ink-2);transition:border-color 0.15s}
.gh-search:focus-within{border-color:var(--accent-border)}
.gh-search input{flex:1;min-width:0;height:100%;border:0;background:none;color:var(--ink-1);font:inherit;outline:none}
.gh-search input::-webkit-search-cancel-button{-webkit-appearance:none}
.gh-search-ic{flex-shrink:0}
.gh-kbd{flex-shrink:0;min-width:18px;text-align:center;font-family:var(--gh-m);font-size:11px;line-height:16px;border:1px solid var(--border-strong);border-bottom-width:2px;border-radius:var(--radius-sm);color:var(--ink-3)}
.gh-themes{display:flex;align-items:center;gap:4px;flex-wrap:wrap;padding:3px;border:var(--border-w) solid var(--border);border-radius:var(--radius-sm);background:var(--bg-subtle)}
.gh-theme{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:calc(var(--radius-sm) - 1px);font-size:11.5px;font-weight:600;color:var(--ink-2);white-space:nowrap;transition:color 0.15s,background-color 0.15s}
.gh-theme:not(.is-on):hover{color:var(--ink-1)}
.gh-theme.is-on{background:var(--ink-1);color:var(--bg-surface)}
.gh-dot{width:7px;height:7px;border-radius:50%;display:inline-block;flex-shrink:0}
.gh-app{flex:1 0 auto;box-sizing:border-box;max-width:1420px;width:100%;margin:0 auto;padding:16px 20px 44px;display:grid;grid-template-columns:212px minmax(0,1fr);gap:24px;align-items:start;background-image:var(--grid-bg);background-size:var(--grid-size)}
.gh-app.is-nav-collapsed,.gh-app.gh-no-nav{grid-template-columns:minmax(0,1fr)}
.gh-app.is-nav-collapsed .gh-side{display:none}
.gh-side{position:sticky;top:68px;max-height:calc(100vh - 86px);overflow:auto}
.gh-side-in{padding:10px;border:var(--border-w) solid var(--border);border-radius:var(--radius-card);background:var(--bg-surface);box-shadow:var(--shadow-card)}
.gh-side-head{padding:2px 8px 8px;font-size:12px;font-weight:700;letter-spacing:0.04em;color:var(--ink-2)}
.gh-nav{display:flex;flex-direction:column;gap:2px}
.gh-nav-group{display:flex;flex-direction:column;gap:2px;margin-top:8px;padding-top:8px;border-top:1px dashed var(--border)}
.gh-nav-group-head{padding:2px 8px 4px;font-size:11px;font-weight:700;letter-spacing:0.04em;color:var(--ink-3)}
.gh-nav-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:6px 8px;border-radius:var(--radius-sm);text-align:left;font-size:12.5px;color:var(--ink-2);transition:background-color 0.12s,color 0.12s}
.gh-nav-item:not(.is-on):hover{background:var(--bg-subtle);color:var(--ink-1)}
.gh-nav-item.is-on{background:var(--ink-1);color:var(--bg-surface)}
.gh-n{font-family:var(--gh-m);font-variant-numeric:tabular-nums;font-size:11px;color:var(--ink-3)}
.gh-nav-item.is-on .gh-n,.gh-pill.is-on .gh-n,.gh-btn.is-on .gh-n,.gh-domain-btn.is-on .gh-n{color:inherit;opacity:0.85}
.gh-main{min-width:0;display:flex;flex-direction:column;gap:14px}
.gh-top{display:flex;flex-direction:column;gap:8px;padding:2px 0 4px}
.gh-top-row{display:flex;align-items:baseline;justify-content:space-between;gap:10px 20px;flex-wrap:wrap}
.gh-top h1{font-size:19px;line-height:1.3;font-weight:800;letter-spacing:-0.02em}
.gh-stats{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}
.gh-stat{display:inline-flex;align-items:baseline;gap:5px}
.gh-stat dt{font-size:11.5px;color:var(--ink-3);white-space:nowrap}
.gh-stat dd{font-family:var(--gh-m);font-size:14px;font-weight:800;color:var(--ink-1);font-variant-numeric:tabular-nums}
.gh-domain-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.gh-domain-btn{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border:var(--border-w) solid var(--border);border-radius:var(--radius-sm);background:var(--bg-surface);color:var(--ink-2);font-size:12.5px;font-weight:700;white-space:nowrap;transition:border-color 0.15s,background-color 0.15s,color 0.15s}
.gh-domain-btn:not(.is-on):hover{border-color:var(--accent-border);color:var(--ink-1)}
.gh-domain-btn.is-on{background:var(--ink-1);border-color:var(--ink-1);color:var(--bg-surface)}
.gh-domain-btn.is-soon{border-style:dashed;opacity:0.85}
.gh-domain-desc{font-size:12px;color:var(--ink-2);line-height:1.45}
.gh-sec{display:flex;align-items:center;gap:9px;font-size:15px;font-weight:700;letter-spacing:-0.01em}
.gh-sec-no{width:24px;height:24px;border-radius:50%;background:var(--accent-soft);border:1px solid var(--accent-border);color:var(--accent-ink);font-family:var(--gh-m);font-size:11.5px;font-weight:700;display:grid;place-items:center}
.gh-featured{display:grid;gap:12px}
.gh-feat-grid{display:grid;gap:14px;grid-template-columns:repeat(4,minmax(0,1fr))}
.gh-feat-grid[data-n="1"]{grid-template-columns:minmax(0,380px)}
.gh-feat-grid[data-n="2"]{grid-template-columns:repeat(2,minmax(0,1fr))}
.gh-feat-grid[data-n="3"]{grid-template-columns:repeat(3,minmax(0,1fr))}
.gh-feat{display:grid;grid-template-rows:auto 1fr;overflow:hidden;border:var(--border-w) solid var(--border);border-radius:var(--radius-card);background:var(--bg-surface);box-shadow:var(--shadow-card);transition:border-color 0.15s,transform 0.15s}
.gh-feat:hover,.gh-feat:focus-visible{border-color:var(--accent-border);transform:translateY(-1px)}
.gh-feat-art{position:relative;aspect-ratio:16 / 9;max-height:200px;overflow:hidden;border-bottom:1px solid var(--border);background:var(--bg-subtle)}
.gh-feat-art > img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.gh-frame{position:absolute;left:14%;top:12%;width:72%;height:76%;color:var(--ink-2)}
.gh-feat-body{padding:12px 14px 13px;display:grid;gap:6px;align-content:start}
.gh-feat-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.gh-feat-name{font-size:14.5px;font-weight:700;letter-spacing:-0.01em}
.gh-feat-line{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12.5px;line-height:1.55;color:var(--ink-2)}
.gh-feat-go{font-size:12.5px;font-weight:600;color:var(--accent-ink)}
.gh-badge{display:inline-flex;align-items:center;padding:2px 7px;border-radius:var(--radius-sm);border:1px solid var(--accent-border);background:var(--accent-soft);color:var(--accent-ink);font-size:11px;font-weight:600;white-space:nowrap}
.gh-pals,.gh-wires{position:absolute;inset:12px;display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(0,1fr))}
.gh-pal{display:grid;grid-template-rows:minmax(0,1fr) auto;gap:6px;min-width:0}
.gh-pal-bands{display:grid;grid-template-rows:repeat(auto-fit,minmax(0,1fr));overflow:hidden;border:1px solid var(--border);border-radius:var(--radius-sm)}
.gh-pal-bands i{display:block}
.gh-pal-name{font-size:11.5px;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gh-wire{min-width:0;padding:4px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-surface)}
.gh-wire-svg{display:block;width:100%;height:100%;color:var(--ink-1)}
.gh-cmds{position:absolute;inset:12px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;align-content:center}
.gh-cmd{display:grid;gap:1px;min-width:0;padding:7px 9px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-surface)}
.gh-cmd code{padding:0;border:0;background:none;font-size:11px;color:var(--accent-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gh-cmd em{font-style:normal;font-size:11.5px;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gh-index{display:grid;gap:10px}
.gh-controls{display:grid;gap:8px;padding:9px 12px;border:var(--border-w) solid var(--border);border-radius:var(--radius-card);background:var(--bg-surface);box-shadow:var(--shadow-card)}
.gh-controls-head{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;min-width:0}
.gh-controls-head .gh-spot-toggle{margin-left:0}
.gh-controls-body{display:grid;gap:8px;padding-top:8px;border-top:1px dashed var(--border)}
.gh-controls.is-collapsed .gh-controls-body{display:none}
.gh-controls-row{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap}
.gh-controls-row + .gh-controls-row{padding-top:8px;border-top:1px solid var(--border)}
.gh-controls-domains{flex-direction:column;align-items:flex-start;gap:6px}
.gh-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-left:auto}
.gh-btn{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border:var(--border-w) solid var(--border);border-radius:var(--radius-sm);background:var(--bg-surface);color:var(--ink-1);font-size:12px;font-weight:600;white-space:nowrap;transition:border-color 0.15s,background-color 0.15s,color 0.15s}
.gh-btn:not(.is-on):hover{border-color:var(--accent-border)}
.gh-btn.is-on{background:var(--ink-1);border-color:var(--ink-1);color:var(--bg-surface)}
.gh-views{display:flex;overflow:hidden;border:var(--border-w) solid var(--border);border-radius:var(--radius-sm)}
.gh-views .gh-btn{border:0;border-radius:0}
.gh-views .gh-btn + .gh-btn{border-left:1px solid var(--border)}
.gh-pills{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.gh-pill{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border:var(--border-w) solid var(--border);border-radius:var(--radius-sm);background:var(--bg-subtle);color:var(--ink-2);font-size:12px;font-weight:600;white-space:nowrap;transition:border-color 0.15s,background-color 0.15s,color 0.15s}
.gh-pill:not(.is-on):hover{border-color:var(--border-strong);color:var(--ink-1)}
.gh-pill.is-on{background:var(--ink-1);border-color:var(--ink-1);color:var(--bg-surface)}
.gh-count{font-size:12px;color:var(--ink-2);font-variant-numeric:tabular-nums;white-space:nowrap}
.gh-selects{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap}
.gh-sel-wrap{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--ink-2);font-weight:600}
.gh-sel{height:28px;padding:0 24px 0 9px;border:var(--border-w) solid var(--border);border-radius:var(--radius-sm);background:var(--bg-subtle);color:var(--ink-1);font:inherit;font-size:12px;font-weight:600;cursor:pointer;outline:none;transition:border-color 0.15s}
.gh-sel:hover,.gh-sel:focus{border-color:var(--accent-border)}
.gh-reset-btn{color:var(--accent-ink);border-color:var(--accent-border);background:var(--accent-soft)}
.gh-legend{border-top:1px solid var(--border);padding-top:8px;font-size:12px;color:var(--ink-2)}
.gh-legend summary{cursor:pointer;font-weight:600;color:var(--ink-2);user-select:none;list-style:none;display:inline-flex;align-items:center;gap:6px}
.gh-legend summary::-webkit-details-marker{display:none}
.gh-legend summary:hover{color:var(--accent-ink)}
.gh-legend-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 18px;margin-top:8px;padding:10px 12px;border:1px dashed var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-subtle)}
.gh-legend-col h4{font-size:11.5px;font-weight:700;color:var(--ink-1);margin-bottom:5px}
.gh-legend-col ul{list-style:none;display:grid;gap:3px;font-size:11.5px;line-height:1.5;color:var(--ink-2)}
.gh-legend-col strong{color:var(--ink-1)}
.gh-star{display:inline-flex;align-items:center;gap:3px;padding:1px 7px;border-radius:var(--radius-sm);border:1px solid var(--border);background:var(--bg-subtle);color:var(--warn,var(--accent-ink));font-family:var(--gh-m);font-size:11.5px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.gh-star-shared{border-style:dashed;color:var(--ink-2)}
.gh-status{display:inline-flex;align-items:center;padding:1px 6px;border-radius:var(--radius-sm);font-size:10.5px;font-weight:700;white-space:nowrap}
.gh-status-manual{background:var(--accent-soft);color:var(--accent-ink);border:1px solid var(--accent-border)}
.gh-status-cat{background:var(--bg-elevated);color:var(--ink-3);border:1px dashed var(--border-strong)}
.gh-slug{font-family:var(--gh-m);font-size:11px;color:var(--ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px}
.gh-copy-btn{display:inline-flex;align-items:center;padding:4px 9px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface);color:var(--ink-2);font-size:11.5px;font-weight:600;white-space:nowrap;cursor:pointer;transition:border-color 0.15s,color 0.15s}
.gh-copy-btn:hover{border-color:var(--accent-border);color:var(--accent-ink)}
.gh-copy-btn.is-done{border-color:var(--ok,var(--accent));color:var(--ok,var(--accent-ink))}
.gh-list{list-style:none;overflow:hidden;border:var(--border-w) solid var(--border);border-radius:var(--radius-card);background:var(--bg-surface);box-shadow:var(--shadow-card)}
.gh-row{display:grid;grid-template-columns:minmax(0,1fr) max-content;grid-template-areas:"head end" "text text" "metrics metrics";gap:4px 14px;align-items:start;padding:11px 14px;cursor:pointer;content-visibility:auto;contain-intrinsic-size:auto 84px;transition:background-color 0.12s}
.gh-list.gh-is-mix .gh-row:not(.gh-row-cat){border-left:3px solid var(--accent)}
.gh-row-cat{background:var(--bg-subtle);border-left:3px dashed var(--border-strong)}
.gh-row-cat .gh-row-name{font-weight:600;color:var(--ink-2)}
.gh-row:hover{background:var(--bg-subtle)}
.gh-row-cat:hover{background:var(--bg-elevated)}
.gh-row + .gh-row{border-top:1px solid var(--border)}
.gh-row-head{grid-area:head;display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0}
.gh-row-name{font-family:var(--gh-m);font-size:14px;font-weight:700;letter-spacing:-0.01em}
.gh-row:hover .gh-row-name{color:var(--accent-ink)}
.gh-row-text{grid-area:text;min-width:0}
.gh-lead{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12.5px;line-height:1.55;color:var(--ink-2)}
.gh-hl{display:flex;gap:6px;margin-top:2px;min-width:0;font-size:12.5px;line-height:1.5}
.gh-hl-mark{flex:0 0 auto;width:5px;height:5px;margin-top:7px;border-radius:1px;background:var(--accent)}
.gh-hl-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gh-why{margin-top:2px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--ink-2)}
.gh-row-metrics{grid-area:metrics;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.gh-row-end{grid-area:end;display:flex;align-items:center;gap:8px}
.gh-chip{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-elevated);color:var(--ink-2);font-size:11.5px;font-weight:600;white-space:nowrap;transition:border-color 0.15s,color 0.15s}
.gh-chip-info,.gh-badge[title],.gh-topo[title]{cursor:help}
.gh-chip-info{border-style:dotted}
.gh-row:hover .gh-chip{background:var(--bg-surface)}
a.gh-chip:hover{border-color:var(--accent);color:var(--accent-ink)}
.gh-meter{display:inline-flex;gap:2px}
.gh-meter i{width:4px;height:9px;border-radius:1px;background:var(--border-strong)}
.gh-meter i.is-on{background:var(--accent)}
.gh-topo{display:inline-flex;align-items:center;gap:5px;padding:2px 7px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-subtle);color:var(--ink-2);font-size:11.5px;font-weight:600;white-space:nowrap}
.gh-topo svg{display:block;flex-shrink:0}
.gh-open{display:inline-flex;align-items:center;gap:3px;padding:4px 10px;border:1px solid var(--accent-border);border-radius:var(--radius-sm);background:var(--accent-soft);font-size:12px;font-weight:700;color:var(--accent-ink);white-space:nowrap;transition:background-color 0.15s,border-color 0.15s}
.gh-open:hover{border-color:var(--accent);background:var(--accent);color:var(--bg-surface)}
.gh-open-ext{padding:4px 9px;border:1px solid var(--border-strong);background:var(--bg-surface);color:var(--ink-2);font-weight:600}
.gh-open-ext:hover{border-color:var(--accent-border);background:var(--bg-surface);color:var(--accent-ink)}
.gh-empty{display:grid;gap:12px;justify-items:center;padding:36px 20px;color:var(--ink-2);font-size:13px}
.gh-list.gh-as-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:14px;overflow:visible;border:0;border-radius:0;background:none;box-shadow:none}
.gh-card{display:grid;grid-template-rows:auto 1fr;overflow:hidden;border:var(--border-w) solid var(--border);border-radius:var(--radius-card);background:var(--bg-surface);box-shadow:var(--shadow-card);content-visibility:auto;contain-intrinsic-size:auto 190px;transition:border-color 0.15s}
.gh-card-cat{border-style:dashed;background:var(--bg-subtle);box-shadow:none}
.gh-card:hover{border-color:var(--accent-border)}
.gh-card-art{display:block;position:relative;aspect-ratio:21 / 9;overflow:hidden;border-bottom:1px solid var(--border);background:var(--bg-subtle);color:var(--ink-2)}
.gh-card-art img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover}
.gh-frame-card{position:absolute;left:19%;top:14%;width:62%;height:72%;pointer-events:none}
.gh-card-body{padding:12px 14px 13px;display:grid;gap:6px;align-content:start}
.gh-card-head{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.gh-card-name{font-family:var(--gh-m);font-size:14px;font-weight:700;letter-spacing:-0.01em}
.gh-card-cat .gh-card-name{font-weight:600;color:var(--ink-2)}
.gh-card:hover .gh-card-name{color:var(--accent-ink)}
.gh-card .gh-lead{-webkit-line-clamp:3}
.gh-card .gh-hl-text{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.gh-card-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px;align-items:center}
.gh-card-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:4px;padding-top:8px;border-top:1px solid var(--border)}
.gh-tr-cat{background:var(--bg-subtle)}
.gh-list.gh-as-table{overflow:auto}
.gh-table-wrap{list-style:none;padding:0;margin:0}
.gh-table{width:100%;border-collapse:collapse;font-size:12.5px}
.gh-table th,.gh-table td{padding:9px 11px;border-bottom:1px solid var(--border);text-align:left;vertical-align:middle}
.gh-table th{position:sticky;top:0;background:var(--bg-subtle);color:var(--ink-2);font-size:11.5px;font-weight:700;white-space:nowrap;border-bottom-color:var(--border-strong)}
.gh-table tbody tr{cursor:pointer;transition:background-color 0.12s}
.gh-table tbody tr:hover{background:var(--bg-subtle)}
.gh-table tbody tr:last-child td{border-bottom:0}
.gh-td-name{font-family:var(--gh-m);font-weight:700;white-space:nowrap}
.gh-td-name a:hover{color:var(--accent-ink)}
.gh-td-sub{display:block;font-family:var(--gh-m);font-size:10.5px;font-weight:400;color:var(--ink-3);margin-top:1px}
.gh-td-num{font-family:var(--gh-m);font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--ink-2)}
.gh-td-hl{max-width:300px;color:var(--ink-2);line-height:1.45}
.gh-td-chips{display:flex;flex-wrap:wrap;gap:5px;align-items:center}
.gh-scenarios{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-top:2px}
.gh-sc-label{font-size:11.5px;font-weight:700;color:var(--ink-3);white-space:nowrap;margin-right:2px}
.gh-sc-btn{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border:1px dashed var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-subtle);color:var(--ink-2);font-size:12px;font-weight:600;white-space:nowrap;cursor:pointer;transition:border-color 0.14s,background-color 0.14s,color 0.14s}
.gh-sc-btn:hover{border-color:var(--accent-border);color:var(--ink-1);background:var(--bg-surface)}
.gh-sc-btn.is-on{border-style:solid;border-color:var(--accent);background:var(--accent-soft);color:var(--accent-ink)}
.gh-list.gh-as-workbench{display:block;overflow:visible;border:var(--border-w) solid var(--border);border-radius:var(--radius-card);background:var(--bg-surface);box-shadow:var(--shadow-card)}
.gh-wb-wrap{list-style:none;padding:0;margin:0}
.gh-wb{display:grid;grid-template-columns:312px minmax(0,1fr);min-height:max(580px,calc(100vh - 110px))}
.gh-wb-rail{border-right:1px solid var(--border);background:var(--bg-subtle);display:flex;flex-direction:column;max-height:calc(100vh - 170px);position:sticky;top:68px;align-self:start}
.gh-wb-rail-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-bottom:1px solid var(--border);font-size:11.5px;color:var(--ink-3);background:var(--bg-surface)}
.gh-wb-rail-list{flex:1;overflow-y:auto;padding:6px;display:flex;flex-direction:column;gap:3px}
.gh-wb-item{width:100%;text-align:left;padding:9px 10px;border:1px solid transparent;border-radius:var(--radius-sm);background:transparent;color:var(--ink-1);cursor:pointer;display:grid;gap:3px;transition:background-color 0.12s,border-color 0.12s}
.gh-wb-item:hover{background:var(--bg-surface)}
.gh-wb-item.is-on{background:var(--bg-surface);border-color:var(--accent-border);box-shadow:inset 3px 0 0 var(--accent)}
.gh-wb-itop{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}
.gh-wb-iname{font-family:var(--gh-m);font-size:13px;font-weight:700;color:var(--ink-1);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gh-wb-item.is-on .gh-wb-iname{color:var(--accent-ink)}
.gh-wb-isub{font-size:12px;color:var(--ink-2);line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.gh-wb-itags{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:2px}
.gh-wb-pill{font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:var(--radius-sm);border:1px solid var(--border);background:var(--bg-elevated);color:var(--ink-2);white-space:nowrap}
.gh-wb-pill.is-vid{border-color:var(--accent-border);background:var(--accent-soft);color:var(--accent-ink)}
.gh-wb-pill.is-case{border-color:var(--ok,var(--accent-border));color:var(--ok,var(--accent-ink));background:var(--bg-surface)}
.gh-wb-insp{padding:18px 22px 26px;min-width:0;display:flex;flex-direction:column;gap:14px;overflow-anchor:none}
.gh-wb-nav{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-bottom:10px;border-bottom:1px solid var(--border)}
.gh-wb-pos{font-size:12px;color:var(--ink-3);font-weight:600}
.gh-wb-steps{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.gh-wb-title{display:flex;align-items:center;justify-content:space-between;gap:10px 14px;flex-wrap:wrap}
.gh-wb-title-main{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;min-width:0}
.gh-wb-title h2{font-family:var(--gh-m);font-size:20px;line-height:1.25;font-weight:800;color:var(--ink-1);margin:0}
.gh-wb-enter{display:inline-flex;align-items:center;gap:5px;padding:7px 15px;border:1px solid var(--accent);border-radius:var(--radius-sm);background:var(--accent);color:var(--bg-surface);font-size:13px;font-weight:700;white-space:nowrap;flex-shrink:0;transition:opacity 0.14s,transform 0.14s}
.gh-wb-enter:hover{opacity:0.92;transform:translateY(-1px)}
.gh-wb-enter.is-ext{background:var(--ink-1);border-color:var(--ink-1);color:var(--bg-surface)}
.gh-wb-badges{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.gh-wb-lead{padding:11px 14px;border:1px solid var(--border);border-left:3px solid var(--accent);border-radius:var(--radius-sm);background:var(--bg-subtle);font-size:13.5px;line-height:1.65;color:var(--ink-1)}
.gh-wb-stage{border:1px solid var(--border);border-radius:var(--radius-card);overflow:hidden;background:var(--bg-subtle)}
.gh-wb-media{background:#090b0f;display:flex;align-items:center;justify-content:center;max-height:400px;overflow:hidden;cursor:zoom-in;position:relative}
.gh-wb-media video,.gh-wb-media img{width:100%;max-height:400px;object-fit:contain;display:block}
.gh-wb-media video{cursor:default;background:#000}
.gh-wb-cap{padding:8px 12px;border-top:1px solid var(--border);background:var(--bg-surface);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--ink-2)}
.gh-wb-cap-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.gh-wb-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.gh-wb-dates{font-size:11.5px;color:var(--ink-3);font-variant-numeric:tabular-nums;margin-left:auto;white-space:nowrap}
.gh-wb-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.gh-wb-card{padding:13px 15px;border:1px solid var(--border);border-radius:var(--radius-card);background:var(--bg-subtle);display:flex;flex-direction:column;gap:8px;min-width:0}
.gh-wb-card.is-full{grid-column:1 / -1}
.gh-wb-card h3{font-size:13px;font-weight:800;color:var(--ink-1);margin:0;display:flex;align-items:center;justify-content:space-between;gap:8px}
.gh-wb-ol{margin:0;padding-left:18px;display:grid;gap:5px;font-size:12.5px;line-height:1.6;color:var(--ink-2)}
.gh-wb-ul{margin:0;padding-left:16px;display:grid;gap:5px;font-size:12.5px;line-height:1.6;color:var(--ink-2)}
.gh-wb-prompt{margin-top:4px;padding:10px 12px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface)}
.gh-wb-prompt-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;font-size:11.5px;color:var(--ink-3)}
.gh-wb-prompt pre{margin:0;font-family:var(--gh-m);font-size:12px;line-height:1.55;color:var(--ink-1);white-space:pre-wrap;word-break:break-word}
.gh-wb-kv{font-size:12.5px;line-height:1.6;color:var(--ink-2);margin:0}
.gh-wb-kv strong{color:var(--ink-1)}
.gh-wb-kv.is-warn strong{color:var(--warn,var(--accent-ink))}
.gh-wb-tags{display:flex;flex-wrap:wrap;gap:6px}
.gh-wb-tag{padding:3px 9px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-surface);color:var(--ink-2);font-size:12px}
.gh-modal{position:fixed;inset:0;z-index:120;background:rgba(6,8,12,0.84);display:flex;align-items:center;justify-content:center;padding:20px}
.gh-modal[hidden]{display:none}
.gh-modal-box{background:var(--bg-surface);border:1px solid var(--border-strong);border-radius:var(--radius-card);max-width:1120px;width:100%;max-height:92vh;overflow:hidden;display:flex;flex-direction:column;box-shadow:var(--shadow-card)}
.gh-modal-head{padding:10px 14px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;color:var(--ink-1)}
.gh-modal-body{background:#07090d;display:flex;align-items:center;justify-content:center;padding:12px;overflow:auto}
.gh-modal-body.is-cmp{background:var(--bg-surface);display:block;padding:16px 18px}
.gh-modal-body img,.gh-modal-body video{max-width:100%;max-height:78vh;display:block}
.gh-cmp-btn{display:inline-flex;align-items:center;gap:3px;padding:3px 8px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-surface);color:var(--ink-2);font-size:11.5px;font-weight:600;white-space:nowrap;cursor:pointer;transition:border-color 0.14s,background-color 0.14s,color 0.14s}
.gh-cmp-btn:hover{border-color:var(--accent-border);color:var(--accent-ink)}
.gh-cmp-btn.is-on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-ink);font-weight:700}
.gh-cmp-bar{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:90;max-width:min(1060px,calc(100vw - 24px));width:max-content;display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:9px 14px;border:1.5px solid var(--accent-border);border-radius:var(--radius-card);background:var(--bg-surface);box-shadow:0 12px 32px rgba(0,0,0,0.22)}
.gh-cmp-bar[hidden]{display:none}
.gh-cmp-title{font-size:12px;font-weight:800;color:var(--ink-1);white-space:nowrap}
.gh-cmp-chips{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.gh-cmp-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-subtle);font-family:var(--gh-m);font-size:11.5px;font-weight:600;color:var(--ink-1)}
.gh-cmp-chip button{border:0;background:transparent;color:var(--ink-3);cursor:pointer;font-size:13px;line-height:1;padding:0 2px}
.gh-cmp-chip button:hover{color:var(--accent-ink)}
.gh-cmp-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-left:auto}
.gh-cmp-table{width:100%;border-collapse:collapse;font-size:12.5px;table-layout:fixed}
.gh-cmp-table th,.gh-cmp-table td{padding:9px 11px;border:1px solid var(--border);vertical-align:top;word-break:break-word}
.gh-cmp-table th{background:var(--bg-subtle);color:var(--ink-2);font-weight:700;text-align:left;width:116px}
.gh-cmp-table thead th{background:var(--bg-elevated);color:var(--ink-1);width:auto}
.gh-cmp-head{display:flex;align-items:center;justify-content:space-between;gap:6px}
.gh-cmp-head a{font-family:var(--gh-m);font-size:13.5px;font-weight:800;color:var(--ink-1)}
.gh-cmp-head a:hover{color:var(--accent-ink)}
.gh-cmp-batch{margin-top:14px;padding:11px 13px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg-subtle)}
.gh-cmp-batch-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:7px;font-size:12px;font-weight:700;color:var(--ink-1)}
.gh-cmp-batch pre{margin:0;padding:8px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-surface);font-family:var(--gh-m);font-size:11.5px;line-height:1.55;color:var(--ink-1);white-space:pre-wrap;word-break:break-all;max-height:160px;overflow:auto}
.gh-foot{max-width:1420px;width:100%;margin:0 auto;padding:14px 20px 28px;display:flex;justify-content:space-between;gap:6px 20px;flex-wrap:wrap;border-top:1px solid var(--border);font-size:11.5px;color:var(--ink-3)}
.gh-tip{position:fixed;z-index:95;max-width:min(350px,calc(100vw - 24px));padding:10px 13px;border-radius:var(--radius-card);background:var(--tip-bg,var(--ink-1));color:var(--tip-ink,var(--bg-surface));border:1.5px solid var(--tip-border,var(--accent));box-shadow:var(--tip-shadow,var(--shadow-card));pointer-events:none;opacity:0;transform:translateY(4px);transition:opacity 0.14s ease,transform 0.14s ease}
.gh-tip.is-show{opacity:1;transform:translateY(0)}
.gh-tip-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:6px;margin-bottom:6px;border-bottom:1px solid rgba(255,255,255,0.16)}
.gh-tip-head strong{font-size:12.5px;font-weight:800;color:var(--tip-ink,var(--bg-surface))}
.gh-tip-tag{display:inline-flex;align-items:center;padding:1px 6px;border-radius:var(--radius-sm);background:var(--tip-tag-bg,var(--accent));color:var(--tip-tag-ink,var(--bg-surface));font-size:10.5px;font-weight:700;white-space:nowrap}
.gh-tip-body{font-size:12px;line-height:1.6;color:var(--tip-muted,var(--bg-elevated));word-break:break-word}
.gh-tip-sub{margin-top:6px;padding-top:6px;border-top:1px dashed rgba(255,255,255,0.18);font-size:11.5px;line-height:1.55;color:var(--tip-ink,var(--bg-surface))}
.gh-tip-arrow{position:absolute;left:var(--tip-arrow-x,50%);bottom:-6px;width:10px;height:10px;margin-left:-5px;transform:rotate(45deg);background:var(--tip-bg,var(--ink-1));border-right:1.5px solid var(--tip-border,var(--accent));border-bottom:1.5px solid var(--tip-border,var(--accent))}
.gh-tip.is-below .gh-tip-arrow{bottom:auto;top:-6px;border-right:0;border-bottom:0;border-left:1.5px solid var(--tip-border,var(--accent));border-top:1.5px solid var(--tip-border,var(--accent))}
@media (min-width:1040px){.gh-row{grid-template-columns:minmax(0,1fr) auto max-content;grid-template-areas:"head metrics end" "text metrics end";gap:2px 16px;align-items:center}
}
@media (max-width:1180px){.gh-feat-grid:not([data-n="1"]){grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:900px){.gh-app{grid-template-columns:minmax(0,1fr);gap:16px}
.gh-side{position:static;max-height:none}
.gh-legend-grid{grid-template-columns:minmax(0,1fr)}
.gh-wb{grid-template-columns:minmax(0,1fr)}
.gh-wb-rail{position:static;max-height:270px;border-right:0;border-bottom:1px solid var(--border)}
.gh-wb-grid{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:720px){.gh-header-in{padding:10px 14px}
.gh-app{padding:14px 14px 36px}
.gh-search{flex:1 1 100%}
.gh-feat-grid[data-n]{grid-auto-flow:column;grid-template-columns:none;grid-auto-columns:min(78%,300px);overflow-x:auto;padding-bottom:6px;scroll-snap-type:x mandatory}
.gh-feat{scroll-snap-align:start}
.gh-foot{padding:14px}
}
@media (prefers-reduced-motion:reduce){.gh *{transition:none !important}
}
`;

// The page script. No template literals, no backticks, and no scheme-double-slash literals inside.
const SCRIPT = String.raw`
(function () {
"use strict";
var L = LABELS;
var RET_KEY = "paintskills_gallery_return";
var DEF_VIEW = (typeof DEFAULT_VIEW === "string" && (DEFAULT_VIEW === "workbench" || DEFAULT_VIEW === "list" || DEFAULT_VIEW === "cards" || DEFAULT_VIEW === "table")) ? DEFAULT_VIEW : "list";
var state = { q: "", domain: "all", cat: "all", has: "all", arch: "all", topo: "all", source: "all", starMin: 0, sort: "default", view: DEF_VIEW, selected: "", scenario: "" };
var list = document.getElementById("ghList");
var search = document.getElementById("ghSearch");
var count = document.getElementById("ghCount");
var app = document.getElementById("ghApp");
var navToggle = document.getElementById("ghNavToggle");
var starSel = document.getElementById("ghStarSelect");
var archSel = document.getElementById("ghArchSelect");
var topoSel = document.getElementById("ghTopoSelect");
var sourceSel = document.getElementById("ghSourceSelect");
var sortSel = document.getElementById("ghSortSelect");
var resetBtn = document.getElementById("ghResetBtn");
var modal = document.getElementById("ghModal");
var modalTitle = document.getElementById("ghModalTitle");
var modalBody = document.getElementById("ghModalBody");
var cmpBar = document.getElementById("ghCmpBar");
var CMP_KEY = "paintskills_compare";
var cmpIds = [];
var narrow = window.matchMedia ? window.matchMedia("(max-width: 900px)") : null;
var timer = 0;
var lastItems = [];
var entryById = Object.create(null);
ENTRIES.forEach(function (e) { if (e && e.id != null) entryById[String(e.id)] = e; });
var hideTip = function () {};
var FRAME = '${FRAME}';
var HAS_MIX = ENTRIES.some(function (e) { return e && e.hasManual === false; }) && ENTRIES.some(function (e) { return e && e.hasManual !== false; });
var HAS_STARS = ENTRIES.some(function (e) { return typeof e.stars === "number" && isFinite(e.stars) && e.stars > 0; });
function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
function num(v) { return typeof v === "number" && isFinite(v) ? v : 0; }
function text(v) { return typeof v === "string" ? v.trim() : ""; }
function label(table, key) { return typeof key === "string" && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : ""; }
function idOf(e) { return String(e && e.id == null ? "" : e.id); }
function isManual(e) { return !!(e && e.hasManual !== false); }
function words(v) { return Array.isArray(v) ? v.filter(function (x) { return typeof x === "string"; }).join(" ") : ""; }
function safeRel(u) {
var s = typeof u === "string" ? u.trim() : "";
if (!s || s.length > 2000 || /[\x00-\x1f\x7f]/.test(s) || /["\x3c\x3e\x60]/.test(s)) return "";
return /^\.\/[^\s:]+$/.test(s) && !s.split("/").slice(1).some(function (p) { return !p || p === ".."; }) ? s : "";
}
function videoOf(e) { return safeRel(e && e.heroVideoSrc); }
function stopVideos() {
if (!document.querySelectorAll) return;
Array.prototype.forEach.call(document.querySelectorAll("video"), function (v) { try { v.pause(); } catch (e) {} });
}
function openModal(kind, src, title) {
if (!modal || !modalBody) return;
stopVideos();
if (modalTitle) modalTitle.textContent = title || "效果预览";
modalBody.classList.toggle("is-cmp", kind === "cmp");
if (kind === "video") {
modalBody.innerHTML = '<video src="' + esc(src) + '" controls autoplay playsinline></video>';
} else if (kind === "cmp") {
modalBody.innerHTML = src;
} else {
modalBody.innerHTML = '<img src="' + esc(src) + '" alt="' + esc(title || "预览图") + '">';
}
modal.hidden = false;
}
function closeModal() {
if (!modal || modal.hidden) return;
stopVideos();
modal.hidden = true;
if (modalBody) { modalBody.classList.remove("is-cmp"); modalBody.innerHTML = ""; }
}
function cmpHas(id) { return cmpIds.indexOf(id) >= 0; }
function cmpBtnHtml(e) {
var id = idOf(e);
if (!id) return "";
var on = cmpHas(id);
return '<button type="button" class="gh-cmp-btn' + (on ? " is-on" : "") + '" data-gh-cmp="' + esc(id) + '" aria-pressed="' + (on ? "true" : "false") + '" title="加入对比篮（最多 4 个并排对比 + 批量安装）">' + (on ? "✓ 已选" : "+ 对比") + "</button>";
}
function buildBatchInstall(items) {
var lines = [];
items.forEach(function (e) {
var cmd = text(e && e.install);
if (cmd) lines.push(cmd);
else if (extUrl(e && e.gh)) lines.push("# " + text(e.name) + " (手动查看): " + extUrl(e.gh));
});
return lines.join("\n");
}
function saveCompare() {
try { localStorage.setItem(CMP_KEY, JSON.stringify(cmpIds)); } catch (e) {}
}
function syncCompareButtons() {
Array.prototype.forEach.call(document.querySelectorAll("[data-gh-cmp]"), function (b) {
var on = cmpHas(b.getAttribute("data-gh-cmp") || "");
b.classList.toggle("is-on", on);
b.setAttribute("aria-pressed", on ? "true" : "false");
b.textContent = on ? "✓ 已选" : "+ 对比";
});
}
function renderCompareBar() {
if (!cmpBar) return;
var items = cmpIds.map(function (id) { return entryById[id]; }).filter(Boolean);
if (!items.length) { cmpBar.hidden = true; cmpBar.innerHTML = ""; return; }
var batchCmd = buildBatchInstall(items);
cmpBar.hidden = false;
cmpBar.innerHTML =
'<span class="gh-cmp-title">对比篮 ' + items.length + ' / 4</span>' +
'<div class="gh-cmp-chips">' + items.map(function (e) {
return '<span class="gh-cmp-chip">' + esc(text(e.name)) + '<button type="button" data-gh-cmp-del="' + esc(idOf(e)) + '" aria-label="移除 ' + esc(text(e.name)) + '">×</button></span>';
}).join("") + '</div>' +
'<div class="gh-cmp-actions">' +
'<button type="button" class="gh-open" data-gh-cmp-open' + (items.length < 2 ? " disabled" : "") + '>并排对比 (' + items.length + ')</button>' +
(batchCmd ? '<button type="button" class="gh-copy-btn" data-gh-copy="' + esc(batchCmd) + '">复制批量安装 (' + items.length + ')</button>' : "") +
'<button type="button" class="gh-btn" data-gh-cmp-clear>清空</button></div>';
}
function toggleCompare(id) {
if (!id || !entryById[id]) return;
var i = cmpIds.indexOf(id);
if (i >= 0) cmpIds.splice(i, 1);
else {
if (cmpIds.length >= 4) cmpIds.shift();
cmpIds.push(id);
}
saveCompare();
syncCompareButtons();
renderCompareBar();
}
function openCompareModal() {
var items = cmpIds.map(function (id) { return entryById[id]; }).filter(Boolean);
if (items.length < 2) return;
var row = function (lbl, fn) {
return "<tr><th>" + esc(lbl) + "</th>" + items.map(function (e) { return "<td>" + fn(e) + "</td>"; }).join("") + "</tr>";
};
var thead = "<thead><tr><th>对比维度</th>" + items.map(function (e) {
var href = isManual(e) ? detail(e) : (extUrl(e.gh) || extUrl(e.url));
var link = href ? '<a href="' + esc(href) + '"' + (isManual(e) ? "" : ' target="_blank" rel="noopener noreferrer"') + ">" + esc(text(e.name)) + "</a>" : esc(text(e.name));
return '<th><div class="gh-cmp-head">' + link + '<button type="button" class="gh-btn" data-gh-cmp-del="' + esc(idOf(e)) + '">移除</button></div></th>';
}).join("") + "</tr></thead>";
var tbody = "<tbody>" +
row("热度 / 安装", function (e) { return (starBadge(e) || "—") + (text(e.installsText) ? ' <span class="gh-chip gh-chip-info">' + esc(text(e.installsText)) + " 安装</span>" : ""); }) +
row("状态 / 领域", function (e) {
var d = label(L.domain || {}, e.domain), c = label(L.cat, e.category);
return (statusBadge(e) || (isManual(e) ? "交互说明书" : "仅目录")) + (d || c ? "<br>" + esc(d && c ? d + " · " + c : (d || c)) : "");
}) +
row("原型 / 拓扑", function (e) { return (badge(e) || "—") + (topoBadge(e) ? " " + topoBadge(e) : ""); }) +
row("规则 / 严谨度", function (e) {
var rg = label(L.rigor, e.verdict && e.verdict.rigor);
return isManual(e) ? esc(String(num(e.rules)) + " 条" + (rg ? " · " + rg : "")) : "仅目录未解析";
}) +
row("全量 Token", function (e) {
var tier = label(L.token, e.verdict && e.verdict.tokenCost);
return num(e.tokensFull) > 0 ? esc(fmt(num(e.tokensFull)) + (tier ? " (" + tier + ")" : "")) : (esc(tier) || "—");
}) +
row("开箱门槛", function (e) {
var su = label(L.setup, e.verdict && e.verdict.setup);
var rq = Array.isArray(e.setupRequires) ? e.setupRequires.filter(Boolean).slice(0, 3) : [];
return (su ? esc(su) : "—") + (rq.length ? "<br><small>" + esc(rq.join("；")) + "</small>" : "");
}) +
row("实战 / 模板", function (e) {
var bits = [];
if (isRealCase(e)) bits.push(num(e.caseCount) + " 个真实实战");
else if (isDemoCase(e)) bits.push(num(e.caseCount) + " 个旁证示意");
if (num(e.presetCount) > 0) bits.push(num(e.presetCount) + " 套模板");
return bits.length ? esc(bits.join(" · ")) : "—";
}) +
row("最近更新", function (e) { return esc(text(e.updatedAt || e.snapshotDate) || "—"); }) +
row("一句话亮点", function (e) { return esc(text(e.verdictHighlight) || leadOf(e) || "—"); }) +
row("注意事项", function (e) { return esc(text(e.verdictCaveat) || "—"); }) +
row("安装与入口", function (e) {
var out = extUrl(e.gh) || extUrl(e.url);
return (isManual(e) ? '<a class="gh-open" href="' + esc(detail(e)) + '">打开说明书 ›</a> ' : "") + copyBtnHtml(e) + (out ? ' <a class="gh-open gh-open-ext" href="' + esc(out) + '" target="_blank" rel="noopener noreferrer">仓库 ↗</a>' : "");
}) +
"</tbody>";
var batchCmd = buildBatchInstall(items);
var batchHtml = batchCmd ? '<div class="gh-cmp-batch"><div class="gh-cmp-batch-head"><span>一键批量安装所选 ' + items.length + ' 个技能</span><button type="button" class="gh-copy-btn" data-gh-copy="' + esc(batchCmd) + '">复制全部安装命令</button></div><pre>' + esc(batchCmd) + "</pre></div>" : "";
openModal("cmp", '<div style="overflow-x:auto"><table class="gh-cmp-table">' + thead + tbody + "</table></div>" + batchHtml, "技能并排对比（" + items.length + " 项）");
}
function coverOf(e) {
var u = typeof e.heroSrc === "string" ? e.heroSrc.trim() : "";
if (!u || u.length > 2000 || /[\x00-\x1f\x7f]/.test(u) || /["\x3c\x3e\x60]/.test(u)) return "";
if (/^data:image\//i.test(u)) return u;
return /^\.\/[^\s:]+$/.test(u) && !u.split("/").slice(1).some(function (p) { return !p || p === ".."; }) ? u : "";
}
function extUrl(u) {
var s = text(u);
if (!s || s.length > 2000 || /[\x00-\x1f\x7f"\x3c\x3e\x60\s]/.test(s)) return "";
return /^https?:\x2f\x2f/i.test(s) ? s : "";
}
function detail(e, hash) { return "./" + encodeURIComponent(idOf(e)) + "/index.html" + (hash || ""); }
function templates(e) { return e.hasTemplatesPage ? "./" + encodeURIComponent(idOf(e)) + "/templates.html" : detail(e, "#tab=presets"); }
function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
function fmtStars(n) {
if (typeof n !== "number" || !isFinite(n) || n <= 0) return "";
if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
return String(Math.round(n));
}
function starBadge(e) {
var s = fmtStars(e && e.stars);
if (!s) return "";
var rc = num(e && e.repoSkillCount);
if (rc > 1) {
return '<span class="gh-star gh-star-shared" title="多技能合集仓总 Stars：' + esc(fmt(e.stars)) + '&#10;说明：同仓库共收录 ' + rc + ' 个技能共享此仓星（GitHub 仅统计整仓总星数，不单独统计单个子技能星数），请结合单技能安装量判断">合集仓 ★ ' + esc(s) + "</span>";
}
return '<span class="gh-star" title="独立仓库 GitHub Stars：' + esc(fmt(e.stars)) + '（当前仅收录此仓库中的这 1 个技能）">★ ' + esc(s) + "</span>";
}
function sourceBadge(e) {
var arr = Array.isArray(e && e.sources) ? e.sources.filter(function (k) { return typeof k === "string" && Object.prototype.hasOwnProperty.call(L.source || {}, k); }) : [];
if (!arr.length) return "";
var shortNames = arr.map(function (k) { return label(L.sourceShort || {}, k) || label(L.source || {}, k); });
var fullTip = arr.map(function (k) {
var nm = label(L.source || {}, k), ds = label(L.sourceDesc || {}, k);
return nm + (ds ? "：" + ds : "");
}).join("\n");
return '<span class="gh-chip gh-chip-info" title="搜索与收录来源&#10;' + esc(fullTip) + '">来源：' + esc(shortNames.slice(0, 2).join(" + ") + (shortNames.length > 2 ? " 等" + shortNames.length + "处" : "")) + "</span>";
}
function statusBadge(e) {
if (!HAS_MIX) return "";
if (!isManual(e)) return '<span class="gh-status gh-status-cat" title="仅保留目录索引与安装命令，尚未制作本地交互说明书；点击右侧前往 GitHub 仓库查看">仅目录 · 无详情页</span>';
var tier = text(e && e.evidenceTier);
var suffix = tier === "live_tested" ? " · 实测存证" : tier === "source_verified" ? " · 原文核验" : "";
var tip = tier === "live_tested"
? "已编译 PaintSkills 交互说明书，含原文校验与实战案例"
: "已编译 PaintSkills 交互说明书（流程画布与规则册已核验原文，暂未附实战案例）";
return '<span class="gh-status gh-status-manual" title="' + esc(tip) + '">交互说明书' + suffix + "</span>";
}
function slugNote(e) {
var s = text(e && e.slug), nm = text(e && e.name);
if (!s || s === nm) return "";
if (s.indexOf("@") > 0) s = s.slice(0, s.indexOf("@"));
else if (s.indexOf("/") < 0) return "";
return s && s !== nm ? '<span class="gh-slug">' + esc(s) + "</span>" : "";
}
function topoSvg(topo) {
var open = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
if (topo === "router") return open + '<circle cx="3.2" cy="8" r="1.7" fill="currentColor" stroke="none"/><path d="M5 8h2.6M7.6 8 12.4 3.6M7.6 8h4.8M7.6 8l4.8 4.4"/><circle cx="13.3" cy="3.2" r="1.3" fill="currentColor" stroke="none"/><circle cx="13.3" cy="8" r="1.3" fill="currentColor" stroke="none"/><circle cx="13.3" cy="12.8" r="1.3" fill="currentColor" stroke="none"/></svg>';
if (topo === "pipeline") return open + '<rect x="1.2" y="5.4" width="3.6" height="5.2" rx="1"/><rect x="6.2" y="5.4" width="3.6" height="5.2" rx="1"/><rect x="11.2" y="5.4" width="3.6" height="5.2" rx="1"/><path d="M4.8 8h1.4M9.8 8h1.4"/></svg>';
if (topo === "filter") return open + '<path d="M2 3.6h12L9.6 9.2v3.6l-3.2 1.4V9.2z"/></svg>';
if (topo === "loop") return open + '<path d="M13.2 8a5.2 5.2 0 1 1-1.5-3.7"/><path d="M13.4 2.6v2.6h-2.6"/></svg>';
return "";
}
function topoBadge(e) {
var topo = topoSvg(e.topology), full = label(L.topo, e.topology);
if (!topo || !full) return "";
var shortLbl = label(L.topoShort || {}, e.topology) || full;
var desc = label(L.topoDesc || {}, e.topology);
var tip = "执行结构：" + full + (desc ? " — " + desc : "");
return '<span class="gh-topo" role="img" aria-label="拓扑：' + esc(full) + '" title="' + esc(tip) + '">' + topo + "<span>" + esc(shortLbl) + "</span></span>";
}
function badge(e) {
var t = label(L.arch, e.archetype);
if (!t) return "";
var desc = label(L.archDesc || {}, e.archetype);
var tip = "PaintSkills 能力原型 · " + t + (desc ? "：" + desc : "");
return '<span class="gh-badge" title="' + esc(tip) + '">' + esc(t) + "</span>";
}
function setupTitle(e, setupKey) {
var base = label(L.setupDesc || {}, setupKey);
var reqs = Array.isArray(e && e.setupRequires) ? e.setupRequires.filter(function (x) { return typeof x === "string" && x.trim(); }) : [];
if (reqs.length) return (base ? base + "\n具体要求：" : "运行要求：") + reqs.join("；");
return base;
}
function leadOf(e) { return text(e.lead) || text(e.summary) || text(e.tagline); }
function hlHtml(e, extra) {
var hl = e.verdictHighlight;
return typeof hl === "string" && hl ? '<p class="gh-hl' + (extra || "") + '"><span class="gh-hl-mark" aria-hidden="true"></span><span class="gh-sr-only">亮点：</span><span class="gh-hl-text">' + esc(hl) + "</span></p>" : "";
}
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
function isRealCase(e) { return Boolean(e && e.hasLiveCase && num(e.caseCount) > 0 && e.evidenceTier !== "source_verified"); }
function isDemoCase(e) { return Boolean(e && e.hasLiveCase && num(e.caseCount) > 0 && e.evidenceTier === "source_verified"); }
function chipsHtml(e, plain) {
var s = "", v = e.verdict || {}, tier = label(L.token, v.tokenCost), setup = label(L.setup, v.setup), rank = num(L.rank[v.tokenCost]), i;
if (isManual(e)) {
if (isRealCase(e)) s += plain ? '<span class="gh-chip">含 ' + num(e.caseCount) + " 个实战</span>" : '<a class="gh-chip" href="' + esc(detail(e, "#tab=case")) + '">含 ' + num(e.caseCount) + " 个实战</a>";
else if (isDemoCase(e)) s += plain ? '<span class="gh-chip gh-chip-info" title="旁证或静态示意：因缺少外部 API/MCP/运行环境，未能完整端到端真跑，页内已如实标明边界">含 ' + num(e.caseCount) + " 个旁证示意</span>" : '<a class="gh-chip gh-chip-info" href="' + esc(detail(e, "#tab=case")) + '" title="旁证或静态示意：因缺少外部 API/MCP/运行环境，未能完整端到端真跑，页内已如实标明边界">含 ' + num(e.caseCount) + " 个旁证示意</a>";
if (num(e.presetCount) > 0) s += plain ? '<span class="gh-chip">' + num(e.presetCount) + " 套模板</span>" : '<a class="gh-chip" href="' + esc(templates(e)) + '">' + num(e.presetCount) + " 套模板</a>";
if (num(e.variantCount) > 0) s += '<span class="gh-chip gh-chip-info" title="同源衍生分支与上游原版：详情页已折叠收录 ' + num(e.variantCount) + ' 条分支或原版说明">含 ' + num(e.variantCount) + " 分支/原版</span>";
if (tier) {
s += '<span class="gh-chip"><span class="gh-sr-only">Token 量级：</span><span class="gh-meter" aria-hidden="true">';
for (i = 1; i <= 3; i++) s += '<i class="' + (i <= rank ? "is-on" : "") + '"></i>';
s += "</span>" + esc(tier) + "</span>";
} else if (num(e.tokensFull) > 0) {
s += '<span class="gh-chip">全量 ' + fmt(num(e.tokensFull)) + " tok</span>";
}
if (setup) {
var sTip = setupTitle(e, v.setup);
s += '<span class="gh-chip gh-chip-info"' + (sTip ? ' title="' + esc(sTip) + '"' : "") + ">" + esc(setup) + "</span>";
}
if ((state.sort === "installsDesc" || num(e.repoSkillCount) > 1) && text(e.installsText)) {
s += '<span class="gh-chip gh-chip-info" title="单技能安装量遥测（来自 skills.sh，可与合集仓共享星数对照参考）">' + esc(text(e.installsText)) + " 安装</span>";
}
s += sourceBadge(e);
} else {
if (text(e.installsText)) s += '<span class="gh-chip gh-chip-info" title="安装量遥测：来自 skills.sh 匿名遥测，易受刷量影响，请结合 Stars 与源码核验判断">' + esc(text(e.installsText)) + " 安装</span>";
s += sourceBadge(e);
var catLbl = label(L.cat, e.category);
if (catLbl && state.cat === "all") s += '<span class="gh-chip">' + esc(catLbl) + "</span>";
if (Array.isArray(e.tags)) {
for (i = 0; i < Math.min(2, e.tags.length); i++) {
if (typeof e.tags[i] === "string" && e.tags[i].trim()) s += '<span class="gh-chip">' + esc(e.tags[i].trim()) + "</span>";
}
}
}
return s;
}
function copyBtnHtml(e) {
var cmd = text(e && e.install);
return cmd ? '<button type="button" class="gh-copy-btn" data-gh-copy="' + esc(cmd) + '" title="' + esc(cmd) + '">复制安装</button>' : "";
}
function rowHtml(e) {
var manual = isManual(e), lead = leadOf(e);
if (manual) {
var d = detail(e);
return '<li class="gh-row" data-gh-href="' + esc(d) + '">' +
'<div class="gh-row-head"><a class="gh-row-name" href="' + esc(d) + '">' + esc(text(e.name)) + "</a>" + badge(e) + statusBadge(e) + starBadge(e) + slugNote(e) + "</div>" +
'<div class="gh-row-text">' + (lead ? '<p class="gh-lead">' + esc(lead) + "</p>" : "") + hlHtml(e) + whyHtml(e) + "</div>" +
'<div class="gh-row-metrics">' + chipsHtml(e) + topoBadge(e) + "</div>" +
'<div class="gh-row-end">' + cmpBtnHtml(e) + '<a class="gh-open" href="' + esc(d) + '">打开说明书<span aria-hidden="true"> ›</span></a></div></li>';
}
var out = extUrl(e.gh) || extUrl(e.url);
var outLabel = extUrl(e.gh) ? "去 GitHub ↗" : "外部链接 ↗";
var nameHtml = out
? '<a class="gh-row-name" href="' + esc(out) + '" target="_blank" rel="noopener noreferrer">' + esc(text(e.name)) + "</a>"
: '<span class="gh-row-name">' + esc(text(e.name)) + "</span>";
return '<li class="gh-row gh-row-cat"' + (out ? ' data-gh-ext="' + esc(out) + '"' : "") + ">" +
'<div class="gh-row-head">' + nameHtml + statusBadge(e) + starBadge(e) + slugNote(e) + "</div>" +
'<div class="gh-row-text">' + (lead ? '<p class="gh-lead">' + esc(lead) + "</p>" : "") + whyHtml(e) + "</div>" +
'<div class="gh-row-metrics">' + chipsHtml(e) + "</div>" +
'<div class="gh-row-end">' + cmpBtnHtml(e) + copyBtnHtml(e) + (out ? '<a class="gh-open gh-open-ext" href="' + esc(out) + '" target="_blank" rel="noopener noreferrer">' + outLabel + "</a>" : "") + "</div></li>";
}
function cardHtml(e) {
var manual = isManual(e), lead = leadOf(e);
if (manual) {
var d = detail(e), cover = coverOf(e);
return '<li class="gh-card" data-gh-href="' + esc(d) + '">' +
(cover ? '<a class="gh-card-art" href="' + esc(d) + '" tabindex="-1" aria-hidden="true">' + FRAME.replace("gh-frame", "gh-frame gh-frame-card") + '<img src="' + esc(cover) + '" alt="" loading="lazy" decoding="async"></a>' : "") +
'<div class="gh-card-body"><div class="gh-card-head"><a class="gh-card-name" href="' + esc(d) + '">' + esc(text(e.name)) + "</a>" + badge(e) + statusBadge(e) + starBadge(e) + "</div>" +
(lead ? '<p class="gh-lead">' + esc(lead) + "</p>" : "") + hlHtml(e) + whyHtml(e) +
'<div class="gh-card-chips">' + chipsHtml(e) + "</div>" +
'<div class="gh-card-foot">' + topoBadge(e) + '<div style="display:flex;gap:6px;align-items:center">' + cmpBtnHtml(e) + '<a class="gh-open" href="' + esc(d) + '">打开说明书<span aria-hidden="true"> ›</span></a></div></div></div></li>';
}
var out = extUrl(e.gh) || extUrl(e.url);
var outLabel = extUrl(e.gh) ? "去 GitHub ↗" : "外部链接 ↗";
var nameHtml = out
? '<a class="gh-card-name" href="' + esc(out) + '" target="_blank" rel="noopener noreferrer">' + esc(text(e.name)) + "</a>"
: '<span class="gh-card-name">' + esc(text(e.name)) + "</span>";
return '<li class="gh-card gh-card-cat"' + (out ? ' data-gh-ext="' + esc(out) + '"' : "") + ">" +
'<div class="gh-card-body"><div class="gh-card-head">' + nameHtml + statusBadge(e) + starBadge(e) + "</div>" +
(lead ? '<p class="gh-lead">' + esc(lead) + "</p>" : "") + whyHtml(e) +
'<div class="gh-card-chips">' + chipsHtml(e) + "</div>" +
'<div class="gh-card-foot">' + cmpBtnHtml(e) + copyBtnHtml(e) + (out ? '<a class="gh-open gh-open-ext" href="' + esc(out) + '" target="_blank" rel="noopener noreferrer">' + outLabel + "</a>" : "") + "</div></div></li>";
}
function tableHtml(items) {
var rows = items.map(function (e) {
var manual = isManual(e);
var d = manual ? detail(e) : (extUrl(e.gh) || extUrl(e.url));
var v = e.verdict || {}, tier = label(L.token, v.tokenCost), setup = label(L.setup, v.setup), rigor = label(L.rigor, v.rigor);
var tokTxt = manual ? (num(e.tokensFull) > 0 ? fmt(num(e.tokensFull)) + (tier ? " (" + tier + ")" : "") : (tier || "—")) : (text(e.installsText) ? text(e.installsText) + " 安装" : "—");
var extras = cmpBtnHtml(e);
if (manual) {
if (isRealCase(e)) extras += '<a class="gh-chip" href="' + esc(detail(e, "#tab=case")) + '">' + num(e.caseCount) + " 实战</a>";
else if (isDemoCase(e)) extras += '<a class="gh-chip gh-chip-info" href="' + esc(detail(e, "#tab=case")) + '" title="旁证或静态示意（未完整跑通外部依赖）">' + num(e.caseCount) + " 示意</a>";
if (num(e.presetCount) > 0) extras += '<a class="gh-chip" href="' + esc(templates(e)) + '">' + num(e.presetCount) + " 模板</a>";
extras += '<a class="gh-open" href="' + esc(d) + '">说明书 ›</a>';
} else {
extras += copyBtnHtml(e);
if (d) extras += '<a class="gh-open gh-open-ext" href="' + esc(d) + '" target="_blank" rel="noopener noreferrer">GitHub ↗</a>';
}
var domLbl = label(L.domain || {}, e.domain), catLbl = label(L.cat, e.category);
var fieldTxt = domLbl && catLbl ? domLbl + " · " + catLbl : (domLbl || catLbl || "—");
var starTxt = fmtStars(e.stars);
var repoTxt = text(e.slug).indexOf("@") > 0 ? text(e.slug).slice(0, text(e.slug).indexOf("@")) : "";
var nameCell = manual
? '<a href="' + esc(d) + '">' + esc(text(e.name)) + "</a>"
: (d ? '<a href="' + esc(d) + '" target="_blank" rel="noopener noreferrer">' + esc(text(e.name)) + " ↗</a>" : esc(text(e.name)));
var setupTip = setup ? setupTitle(e, v.setup) : "";
return "<tr" + (manual ? ' data-gh-href="' + esc(d) + '"' : ' class="gh-tr-cat"' + (d ? ' data-gh-ext="' + esc(d) + '"' : "")) + ">" +
'<td class="gh-td-name">' + nameCell + (repoTxt ? '<span class="gh-td-sub">' + esc(repoTxt) + "</span>" : "") + "</td>" +
(HAS_STARS ? '<td class="gh-td-num">' + (starBadge(e) || "—") + "</td>" : "") +
"<td>" + (manual ? (badge(e) || statusBadge(e) || "—") : statusBadge(e)) + "</td>" +
'<td style="white-space:nowrap">' + esc(fieldTxt) + "</td>" +
'<td class="gh-td-num">' + esc(tokTxt) + "</td>" +
'<td class="gh-td-num">' + (manual ? esc(String(num(e.rules))) + (rigor ? " · " + esc(rigor) : "") : "—") + "</td>" +
'<td style="white-space:nowrap">' + (setup ? '<span class="gh-chip gh-chip-info"' + (setupTip ? ' title="' + esc(setupTip) + '"' : "") + ">" + esc(setup) + "</span>" : "—") + "</td>" +
'<td><div class="gh-td-chips">' + (extras || "—") + "</div></td>" +
'<td class="gh-td-hl">' + esc(text(e.verdictHighlight) || leadOf(e)) + "</td></tr>";
}).join("");
return '<li class="gh-table-wrap"><table class="gh-table"><thead><tr><th>技能</th>' +
(HAS_STARS ? "<th>Stars</th>" : "") +
"<th>原型 / 状态</th><th>领域</th><th>" + (HAS_MIX ? "Token / 安装量" : "全量 Token") + "</th><th>规则 · 严谨度</th><th>门槛</th><th>实战 / 操作</th><th>一句话亮点</th></tr></thead><tbody>" + rows + "</tbody></table></li>";
}
function workbenchInspInnerHtml(items, idx) {
var cur = items[idx];
var prevId = idx > 0 ? idOf(items[idx - 1]) : "";
var nextId = idx < items.length - 1 ? idOf(items[idx + 1]) : "";
var manual = isManual(cur);
var d = manual ? detail(cur) : "";
var out = extUrl(cur.gh) || extUrl(cur.url);
var lead = leadOf(cur);
var vidSrc = videoOf(cur);
var cover = coverOf(cur);
var domLbl = label(L.domain || {}, cur.domain);
var catLbl = label(L.cat, cur.category);
var posCat = domLbl && catLbl ? domLbl + " · " + catLbl : (domLbl || catLbl || "全部");
var stageHtml = "";
if (vidSrc) {
stageHtml = '<div class="gh-wb-stage"><div class="gh-wb-media"><video controls preload="metadata" muted playsinline' + (cover ? ' poster="' + esc(cover) + '"' : "") + ' src="' + esc(vidSrc) + '"></video></div>' +
'<div class="gh-wb-cap"><span>' + esc(text(cur.heroSummary) || "本机实跑中性样片（不含个人视频）") + (text(cur.heroMetric) ? " · " + esc(text(cur.heroMetric)) : "") + "</span>" +
'<div class="gh-wb-cap-actions"><button type="button" class="gh-btn" data-gh-modal-vid="' + esc(vidSrc) + '" data-gh-modal-title="' + esc(text(cur.name) + " · 中性实跑样片") + '">放大播放</button></div></div></div>';
} else if (cover) {
stageHtml = '<div class="gh-wb-stage"><div class="gh-wb-media" data-gh-modal-img="' + esc(cover) + '" data-gh-modal-title="' + esc(text(cur.name) + " · 实战预览") + '"><img src="' + esc(cover) + '" alt="' + esc(text(cur.name)) + ' 效果预览" loading="lazy"></div>' +
'<div class="gh-wb-cap"><span>' + esc(text(cur.heroSummary) || "实战产物预览（点击图片放大）") + (text(cur.heroMetric) ? " · " + esc(text(cur.heroMetric)) : "") + "</span>" +
'<div class="gh-wb-cap-actions"><button type="button" class="gh-btn" data-gh-modal-img="' + esc(cover) + '" data-gh-modal-title="' + esc(text(cur.name) + " · 实战预览") + '">放大看图</button></div></div></div>';
}
var steps = Array.isArray(cur.howSteps) ? cur.howSteps.filter(function (x) { return text(x); }) : [];
var promptTxt = text(cur.samplePrompt);
var whenList = Array.isArray(cur.whenToUse) ? cur.whenToUse.filter(function (x) { return text(x); }) : [];
var reqs = Array.isArray(cur.setupRequires) ? cur.setupRequires.filter(function (x) { return text(x); }) : [];
var rules = Array.isArray(cur.ruleHighlights) ? cur.ruleHighlights.filter(function (x) { return text(x); }) : [];
var presets = Array.isArray(cur.presetPreviewNames) ? cur.presetPreviewNames.filter(function (x) { return text(x); }) : [];
var tags = Array.isArray(cur.tags) ? cur.tags.filter(function (x) { return text(x); }) : [];
var v = cur.verdict || {};
var rigorLbl = label(L.rigor, v.rigor);
var leftCard = '<div class="gh-wb-card"><h3>怎么用才对 &amp; 对话触发模板</h3>' +
(steps.length ? '<ol class="gh-wb-ol">' + steps.map(function (st) { return "<li>" + esc(st) + "</li>"; }).join("") + "</ol>" : (whenList.length ? '<ul class="gh-wb-ul">' + whenList.map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + "</ul>" : '<p class="gh-wb-kv">直接复制下方安装命令装进本机 Agent 目录，在对话中说明目标与风格即可触发。</p>')) +
(promptTxt ? '<div class="gh-wb-prompt"><div class="gh-wb-prompt-head"><span>可直接发给 AI 的对话提示词：</span><button type="button" class="gh-copy-btn" data-gh-copy="' + esc(promptTxt) + '">复制提示词</button></div><pre>' + esc(promptTxt) + "</pre></div>" : (text(cur.install) ? '<div class="gh-wb-prompt"><div class="gh-wb-prompt-head"><span>终端一键安装命令：</span><button type="button" class="gh-copy-btn" data-gh-copy="' + esc(text(cur.install)) + '">复制命令</button></div><pre>' + esc(text(cur.install)) + "</pre></div>" : "")) +
"</div>";
var rightCard = '<div class="gh-wb-card"><h3>核心亮点、边界与红线</h3>' +
(text(cur.verdictHighlight) ? '<p class="gh-wb-kv"><strong>亮点：</strong>' + esc(text(cur.verdictHighlight)) + "</p>" : "") +
(text(cur.verdictCaveat) ? '<p class="gh-wb-kv is-warn"><strong>注意：</strong>' + esc(text(cur.verdictCaveat)) + "</p>" : "") +
(reqs.length ? '<p class="gh-wb-kv"><strong>运行要求：</strong>' + esc(reqs.join("；")) + "</p>" : "") +
(rules.length ? '<ul class="gh-wb-ul">' + rules.map(function (r) { return "<li>红线：" + esc(r) + "</li>"; }).join("") + "</ul>" : "") +
(!text(cur.verdictHighlight) && !rules.length && lead ? '<p class="gh-wb-kv">' + esc(lead) + "</p>" : "") +
"</div>";
var tagItems = presets.length ? presets : tags;
var tagsCard = tagItems.length ? '<div class="gh-wb-card is-full"><h3>' + (presets.length ? "内置风格 / 模板预设（共 " + num(cur.presetCount) + " 项）" : "能力标签") + '</h3><div class="gh-wb-tags">' +
tagItems.map(function (tg) { return '<span class="gh-wb-tag">' + esc(tg) + "</span>"; }).join("") + "</div></div>" : "";
var skillDate = text(cur.updatedAt || cur.snapshotDate);
var galDate = text(L.galleryUpdatedAt);
var dateBits = [];
if (skillDate) dateBits.push("最近更新 " + skillDate);
if (galDate) dateBits.push("画廊更新 " + galDate);
var titleEnterHtml = manual
? '<a class="gh-wb-enter" href="' + esc(d) + '">进入详情说明书 ›</a>'
: (out ? '<a class="gh-wb-enter is-ext" href="' + esc(out) + '" target="_blank" rel="noopener noreferrer">' + (extUrl(cur.gh) ? "去 GitHub 查看 ↗" : "打开外部主页 ↗") + "</a>" : "");
var actionsHtml = '<div class="gh-wb-actions">' +
cmpBtnHtml(cur) +
copyBtnHtml(cur) +
(dateBits.length ? '<span class="gh-wb-dates">' + esc(dateBits.join(" · ")) + "</span>" : "") +
"</div>";
return '<div class="gh-wb-nav"><span class="gh-wb-pos">第 ' + (idx + 1) + " / " + items.length + " 项 · " + esc(posCat) + '</span>' +
'<div class="gh-wb-steps"><button type="button" class="gh-btn" data-gh-select="' + esc(prevId) + '"' + (prevId ? "" : " disabled") + '>← 上一项</button>' +
'<button type="button" class="gh-btn" data-gh-select="' + esc(nextId) + '"' + (nextId ? "" : " disabled") + '>下一项 →</button></div></div>' +
'<div class="gh-wb-title"><div class="gh-wb-title-main"><h2>' + esc(text(cur.name)) + "</h2>" + slugNote(cur) + "</div>" + titleEnterHtml + "</div>" +
'<div class="gh-wb-badges">' + starBadge(cur) + statusBadge(cur) + badge(cur) + topoBadge(cur) + (rigorLbl ? '<span class="gh-chip">' + esc(rigorLbl) + "</span>" : "") + chipsHtml(cur, true) + "</div>" +
(lead ? '<div class="gh-wb-lead">' + esc(lead) + "</div>" : "") +
stageHtml +
actionsHtml +
'<div class="gh-wb-grid">' + leftCard + rightCard + tagsCard + "</div>";
}
function workbenchHtml(items) {
if (!items.length) return emptyHtml();
var idx = -1, i;
for (i = 0; i < items.length; i++) {
if (idOf(items[i]) === state.selected) { idx = i; break; }
}
if (idx < 0) { idx = 0; state.selected = idOf(items[0]); }
var railHtml = items.map(function (e, k) {
var on = k === idx;
var vid = videoOf(e);
var pill = vid ? '<span class="gh-wb-pill is-vid">视频样片</span>'
: isRealCase(e) ? '<span class="gh-wb-pill is-case">真实实战</span>'
: isDemoCase(e) ? '<span class="gh-wb-pill">旁证示意</span>'
: isManual(e) ? '<span class="gh-wb-pill">说明书</span>'
: '<span class="gh-wb-pill">仅目录</span>';
var catLbl = label(L.cat, e.category);
var sub = text(e.verdictHighlight) || leadOf(e);
return '<button type="button" class="gh-wb-item' + (on ? " is-on" : "") + '" data-gh-select="' + esc(idOf(e)) + '" aria-pressed="' + (on ? "true" : "false") + '">' +
'<div class="gh-wb-itop"><span class="gh-wb-iname">' + esc(text(e.name)) + '</span>' + starBadge(e) + "</div>" +
(sub ? '<div class="gh-wb-isub">' + esc(sub) + "</div>" : "") +
'<div class="gh-wb-itags">' + pill + (catLbl ? '<span class="gh-wb-pill">' + esc(catLbl) + "</span>" : "") + "</div></button>";
}).join("");
return '<li class="gh-wb-wrap"><div class="gh-wb"><div class="gh-wb-rail"><div class="gh-wb-rail-head"><span>点选或按 ↑↓ 快速连切</span><span>' + items.length + ' 项</span></div><div class="gh-wb-rail-list" id="ghWbRail">' + railHtml + '</div></div><div class="gh-wb-insp" id="ghWbInsp">' + workbenchInspInnerHtml(items, idx) + "</div></div></li>";
}
function scrollRailToActive(rail, btn, center) {
if (!rail || !btn || typeof rail.scrollTop !== "number") return;
var rRect = typeof rail.getBoundingClientRect === "function" ? rail.getBoundingClientRect() : null;
var bRect = typeof btn.getBoundingClientRect === "function" ? btn.getBoundingClientRect() : null;
if (!rRect || !bRect || !rRect.height) return;
var topDiff = bRect.top - rRect.top;
var botDiff = bRect.bottom - rRect.bottom;
if (center) {
rail.scrollTop = Math.max(0, rail.scrollTop + topDiff - (rRect.height - bRect.height) / 2);
} else if (topDiff < 4) {
rail.scrollTop = Math.max(0, rail.scrollTop + topDiff - 6);
} else if (botDiff > -4) {
rail.scrollTop = Math.max(0, rail.scrollTop + botDiff + 6);
}
}
function selectWorkbenchItem(sid, opts) {
if (!sid) return;
state.selected = sid;
var idx = -1, i;
for (i = 0; i < lastItems.length; i++) {
if (idOf(lastItems[i]) === sid) { idx = i; break; }
}
var rail = document.getElementById ? document.getElementById("ghWbRail") : null;
var insp = document.getElementById ? document.getElementById("ghWbInsp") : null;
if (state.view === "workbench" && idx >= 0 && rail && insp) {
stopVideos();
hideTip();
var activeBtn = null;
if (rail.querySelectorAll) {
Array.prototype.forEach.call(rail.querySelectorAll(".gh-wb-item"), function (b) {
var on = b.getAttribute("data-gh-select") === sid;
b.classList.toggle("is-on", on);
b.setAttribute("aria-pressed", on ? "true" : "false");
if (on) activeBtn = b;
});
}
insp.innerHTML = workbenchInspInnerHtml(lastItems, idx);
if (opts && opts.ensureRailVisible && activeBtn) {
scrollRailToActive(rail, activeBtn, false);
}
} else {
render();
}
saveReturn(typeof window.scrollY === "number" ? window.scrollY : 0);
}
function sortItems(items) {
if (state.sort === "default") return items;
return items.slice().sort(function (a, b) {
if (state.sort === "starsDesc") return num(b.stars) - num(a.stars) || num(b.installs) - num(a.installs);
if (state.sort === "starsAsc") {
var sa = num(a.stars) > 0 ? num(a.stars) : 1e15;
var sb = num(b.stars) > 0 ? num(b.stars) : 1e15;
return sa - sb || num(a.installs) - num(b.installs);
}
if (state.sort === "installsDesc") return num(b.installs) - num(a.installs) || num(b.stars) - num(a.stars);
if (state.sort === "updatedDesc") {
var ua = text(a.updatedAt || a.snapshotDate), ub = text(b.updatedAt || b.snapshotDate);
if (ua !== ub) return ub.localeCompare(ua);
return num(b.stars) - num(a.stars);
}
if (state.sort === "tokensAsc") {
var ta = num(a.tokensFull) > 0 ? num(a.tokensFull) : 1e15;
var tb = num(b.tokensFull) > 0 ? num(b.tokensFull) : 1e15;
return ta - tb;
}
if (state.sort === "tokensDesc") return num(b.tokensFull) - num(a.tokensFull);
if (state.sort === "rulesDesc") return num(b.rules) - num(a.rules);
if (state.sort === "zeroFirst") {
var ra = a.verdict && Object.prototype.hasOwnProperty.call(L.setupRank, a.verdict.setup) ? L.setupRank[a.verdict.setup] : 9;
var rb = b.verdict && Object.prototype.hasOwnProperty.call(L.setupRank, b.verdict.setup) ? L.setupRank[b.verdict.setup] : 9;
var za = num(a.tokensFull) > 0 ? num(a.tokensFull) : 1e15;
var zb = num(b.tokensFull) > 0 ? num(b.tokensFull) : 1e15;
return ra - rb || za - zb;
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
var haystacks = ENTRIES.map(function (e) {
var srcWords = Array.isArray(e.sources) ? e.sources.map(function (k) { return k + " " + label(L.source || {}, k); }).join(" ") : "";
return [text(e.name), text(e.slug), text(e.lead), text(e.summary), text(e.tagline), text(e.verdictHighlight), e.archetype, label(L.arch, e.archetype),
e.domain, label(L.domain || {}, e.domain), e.category, label(L.cat, e.category),
e.topology, label(L.topo, e.topology), srcWords, words(e.tags), words(e.caseTags), words(e.ruleHighlights)].join("\n").toLowerCase();
});
function matches(e, index) {
var i, h, terms;
if (state.domain !== "all" && text(e.domain) !== state.domain) return false;
if (state.cat !== "all" && e.category !== state.cat) return false;
if (state.has === "manual" && !isManual(e)) return false;
if (state.has === "catalog" && isManual(e)) return false;
if (state.has === "case" && !isRealCase(e)) return false;
if (state.has === "presets" && !(num(e.presetCount) > 0)) return false;
if (state.has === "zero" && !(e.verdict && e.verdict.setup === "zero_dep")) return false;
if (state.has === "active30d" && !(text(L.activeCutoff) && text(e.updatedAt || e.snapshotDate) >= text(L.activeCutoff))) return false;
if (state.starMin > 0 && num(e.stars) < state.starMin) return false;
if (state.arch !== "all" && e.archetype !== state.arch) return false;
if (state.topo !== "all" && e.topology !== state.topo) return false;
if (state.source !== "all" && (!Array.isArray(e.sources) || e.sources.indexOf(state.source) < 0)) return false;
if (state.q) {
h = haystacks[index];
terms = state.q.split(/\s+/);
for (i = 0; i < terms.length; i++) if (terms[i] && h.indexOf(terms[i]) < 0) return false;
}
return true;
}
function serializeHash() {
var parts = [];
if (state.domain !== "all") parts.push("domain=" + encodeURIComponent(state.domain));
if (state.cat !== "all") parts.push("cat=" + encodeURIComponent(state.cat));
if (state.has !== "all") parts.push("has=" + encodeURIComponent(state.has));
if (state.starMin > 0) parts.push("starMin=" + String(state.starMin));
if (state.arch !== "all") parts.push("arch=" + encodeURIComponent(state.arch));
if (state.topo !== "all") parts.push("topo=" + encodeURIComponent(state.topo));
if (state.source !== "all") parts.push("source=" + encodeURIComponent(state.source));
if (state.sort !== "default") parts.push("sort=" + encodeURIComponent(state.sort));
if (state.view !== DEF_VIEW) parts.push("view=" + encodeURIComponent(state.view));
if (state.view === "workbench" && state.selected) parts.push("skill=" + encodeURIComponent(state.selected));
if (state.q) parts.push("q=" + encodeURIComponent(state.q));
return parts.length ? "#" + parts.join("&") : "";
}
function readSavedReturn() {
var raw = "";
try { if (typeof sessionStorage !== "undefined") raw = sessionStorage.getItem(RET_KEY) || ""; } catch (e) {}
try {
if (!raw && typeof window.name === "string" && window.name.indexOf(RET_KEY + ":") === 0) {
raw = window.name.slice(RET_KEY.length + 1);
}
} catch (e) {}
if (!raw) return null;
try { return JSON.parse(raw); } catch (e) { return null; }
}
function saveReturn(scrollY) {
var hash = serializeHash();
var rail = document.getElementById ? document.getElementById("ghWbRail") : null;
var railTop = rail && typeof rail.scrollTop === "number" && isFinite(rail.scrollTop) ? Math.max(0, Math.round(rail.scrollTop)) : 0;
var payload = JSON.stringify({ hash: hash, scrollY: typeof scrollY === "number" && isFinite(scrollY) ? Math.max(0, Math.round(scrollY)) : 0, railTop: railTop });
try { if (typeof sessionStorage !== "undefined") sessionStorage.setItem(RET_KEY, payload); } catch (e) {}
try { window.name = RET_KEY + ":" + payload; } catch (e) {}
try {
var loc = window.location || {};
if (window.history && typeof window.history.replaceState === "function" && typeof loc.pathname === "string") {
var next = hash || (loc.pathname + (loc.search || ""));
if ((loc.hash || "") !== hash) window.history.replaceState(null, "", next);
}
} catch (e) {}
}
function applyHashToState(rawHash) {
var h = text(rawHash);
if (h.charAt(0) === "#") h = h.slice(1);
if (!h) return false;
var applied = false;
h.split("&").forEach(function (pair) {
var eq = pair.indexOf("=");
if (eq <= 0) return;
var k = pair.slice(0, eq), v = "";
try { v = decodeURIComponent(pair.slice(eq + 1)); } catch (e) { return; }
if (k === "domain" && v) { state.domain = v; applied = true; }
else if (k === "cat" && v) { state.cat = v; applied = true; }
else if (k === "has" && v) { state.has = v; applied = true; }
else if (k === "arch" && v) { state.arch = v; applied = true; }
else if (k === "topo" && v) { state.topo = v; applied = true; }
else if (k === "source" && v) { state.source = v; applied = true; }
else if (k === "starMin") { var n = Number(v); if (isFinite(n) && n >= 0) { state.starMin = n; applied = true; } }
else if (k === "sort" && Object.prototype.hasOwnProperty.call(L.sort, v)) { state.sort = v; applied = true; }
else if (k === "view" && (v === "workbench" || v === "list" || v === "cards" || v === "table")) { state.view = v; applied = true; }
else if (k === "skill" && v) { state.selected = v; applied = true; }
else if (k === "q") { state.q = v.trim().toLowerCase(); if (search) search.value = v; applied = true; }
});
return applied;
}
function isDirty() {
return Boolean(state.q || state.domain !== "all" || state.cat !== "all" || state.has !== "all" || state.arch !== "all" || state.topo !== "all" || state.source !== "all" || state.starMin > 0 || state.sort !== "default");
}
function render() {
stopVideos();
var items = sortItems(ENTRIES.filter(matches)), wb = state.view === "workbench", cards = state.view === "cards", table = state.view === "table";
lastItems = items;
list.classList.toggle("gh-as-workbench", wb);
list.classList.toggle("gh-as-cards", cards);
list.classList.toggle("gh-as-table", table);
list.classList.toggle("gh-is-mix", HAS_MIX);
list.innerHTML = items.length ? (wb ? workbenchHtml(items) : table ? tableHtml(items) : items.map(cards ? cardHtml : rowHtml).join("")) : emptyHtml();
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
press("[data-gh-view]", "data-gh-view", state.view);
press("[data-gh-scenario]", "data-gh-scenario", state.scenario);
press("[data-gh-source]", "data-gh-source", state.source);
if (starSel) starSel.value = String(state.starMin);
if (archSel) archSel.value = state.arch;
if (topoSel) topoSel.value = state.topo;
if (sourceSel) sourceSel.value = state.source;
if (sortSel) sortSel.value = state.sort;
if (resetBtn) resetBtn.hidden = !isDirty();
var descEl = document.getElementById("ghDomainDesc");
if (descEl) {
var descTxt = state.domain === "all" ? "" : label(L.domainDesc || {}, state.domain);
descEl.textContent = descTxt;
descEl.hidden = !descTxt;
}
var qStatus = document.getElementById("ghQuickStatus");
if (qStatus) {
var actParts = [];
if (state.scenario) {
var scBtn = document.querySelector ? document.querySelector('[data-gh-scenario="' + state.scenario + '"]') : null;
if (scBtn) actParts.push("任务「" + text(scBtn.textContent) + "」");
}
if (state.source !== "all") {
actParts.push("来源「" + (label(L.sourceShort || {}, state.source) || state.source) + "」");
}
var baseSummary = qStatus.getAttribute("data-base-summary") || "";
qStatus.textContent = actParts.length ? "当前已选：" + actParts.join(" · ") : baseSummary;
qStatus.classList.toggle("is-active", actParts.length > 0);
}
var cStatus = document.getElementById("ghControlsStatus");
if (cStatus) {
var cParts = [];
if (state.domain !== "all") cParts.push(label(L.domain || {}, state.domain) || state.domain);
if (state.has !== "all") {
var hasBtn = document.querySelector ? document.querySelector('[data-gh-has="' + state.has + '"]') : null;
var hasLbl = hasBtn ? text(hasBtn.textContent).replace(/\d+$/, "").trim() : state.has;
cParts.push(hasLbl || state.has);
}
if (state.starMin > 0) cParts.push("★" + fmtStars(state.starMin) + "+");
if (state.arch !== "all") cParts.push(label(L.arch, state.arch) || state.arch);
if (state.topo !== "all") cParts.push(label(L.topoShort || L.topo, state.topo) || state.topo);
if (state.sort !== "default") cParts.push(label(L.sort, state.sort) || state.sort);
var cBase = cStatus.getAttribute("data-base-summary") || "";
cStatus.textContent = cParts.length ? "已选：" + cParts.join(" · ") : cBase;
cStatus.classList.toggle("is-active", cParts.length > 0);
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
var groups = document.querySelectorAll("[data-gh-group]");
Array.prototype.forEach.call(groups, function (g) {
var items = g.querySelectorAll ? g.querySelectorAll("[data-gh-cat]") : [];
var anyVisible = false;
for (var gi = 0; gi < items.length; gi++) if (!items[gi].hidden) { anyVisible = true; break; }
g.hidden = !anyVisible;
});
}
}
function commitState() {
syncAll();
render();
saveReturn(0);
}
function clearAll() {
state.q = "";
state.domain = state.cat = state.has = state.arch = state.topo = state.source = "all";
state.starMin = 0;
state.sort = "default";
state.scenario = "";
search.value = "";
commitState();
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
commitState();
}
function copyText(cmd, btn) {
var done = function () {
if (!btn) return;
var old = btn.textContent;
btn.textContent = "已复制";
btn.classList.add("is-done");
setTimeout(function () { btn.textContent = old; btn.classList.remove("is-done"); }, 1400);
};
if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
navigator.clipboard.writeText(cmd).then(done, done);
} else {
try {
var ta = document.createElement("textarea");
ta.value = cmd;
ta.style.position = "fixed";
ta.style.opacity = "0";
document.body.appendChild(ta);
ta.select();
document.execCommand("copy");
document.body.removeChild(ta);
} catch (e) {}
done();
}
}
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
function ensureThemeSaved() {
if (!readTheme()) {
var cur = document.documentElement.getAttribute("data-theme") || "paper";
try { localStorage.setItem(L.themeKey, L.themes.indexOf(cur) >= 0 ? cur : "paper"); } catch (e) {}
}
}
Array.prototype.forEach.call(document.querySelectorAll("[data-gh-theme]"), function (b) {
b.addEventListener("click", function () { applyTheme(b.getAttribute("data-gh-theme"), true); });
});
window.addEventListener("storage", function (ev) { if (ev.key === L.themeKey || ev.key === null) applyTheme(readTheme(), false); });
window.addEventListener("pageshow", function () { applyTheme(readTheme() || "paper", false); });
if (starSel) starSel.addEventListener("change", function () { state.starMin = Number(starSel.value) || 0; commitState(); });
if (archSel) archSel.addEventListener("change", function () { state.arch = archSel.value || "all"; commitState(); });
if (topoSel) topoSel.addEventListener("change", function () { state.topo = topoSel.value || "all"; commitState(); });
if (sourceSel) sourceSel.addEventListener("change", function () { state.source = sourceSel.value || "all"; commitState(); });
if (sortSel) sortSel.addEventListener("change", function () { state.sort = sortSel.value || "default"; commitState(); });
document.addEventListener("click", function (ev) {
var mClose = ev.target.closest ? ev.target.closest("[data-gh-modal-close]") : null;
if (mClose || (modal && ev.target === modal)) {
closeModal();
return;
}
var mImg = ev.target.closest ? ev.target.closest("[data-gh-modal-img]") : null;
if (mImg) {
ev.preventDefault();
openModal("img", mImg.getAttribute("data-gh-modal-img") || "", mImg.getAttribute("data-gh-modal-title") || "");
return;
}
var mVid = ev.target.closest ? ev.target.closest("[data-gh-modal-vid]") : null;
if (mVid) {
ev.preventDefault();
openModal("video", mVid.getAttribute("data-gh-modal-vid") || "", mVid.getAttribute("data-gh-modal-title") || "");
return;
}
var sel = ev.target.closest ? ev.target.closest("[data-gh-select]") : null;
if (sel) {
var sid = sel.getAttribute("data-gh-select") || "";
if (sid) {
var fromRail = Boolean(sel.closest && sel.closest("#ghWbRail"));
selectWorkbenchItem(sid, { ensureRailVisible: !fromRail });
}
return;
}
var sc = ev.target.closest ? ev.target.closest("[data-gh-scenario]") : null;
if (sc) {
var scId = sc.getAttribute("data-gh-scenario") || "";
if (state.scenario === scId) {
clearAll();
return;
}
state.scenario = scId;
state.domain = sc.getAttribute("data-sc-domain") || "all";
state.cat = sc.getAttribute("data-sc-cat") || "all";
state.has = sc.getAttribute("data-sc-has") || "all";
state.arch = "all";
state.topo = "all";
state.starMin = 0;
state.q = text(sc.getAttribute("data-sc-q")).toLowerCase();
if (search) search.value = text(sc.getAttribute("data-sc-q"));
commitState();
return;
}
var cp = ev.target.closest ? ev.target.closest("[data-gh-copy]") : null;
if (cp) {
ev.preventDefault();
copyText(cp.getAttribute("data-gh-copy") || "", cp);
return;
}
var cmpBtn = ev.target.closest ? ev.target.closest("[data-gh-cmp]") : null;
if (cmpBtn) {
if (ev.preventDefault) ev.preventDefault();
toggleCompare(cmpBtn.getAttribute("data-gh-cmp") || "");
return;
}
var cmpDel = ev.target.closest ? ev.target.closest("[data-gh-cmp-del]") : null;
if (cmpDel) {
if (ev.preventDefault) ev.preventDefault();
var delId = cmpDel.getAttribute("data-gh-cmp-del") || "";
var di = cmpIds.indexOf(delId);
if (di >= 0) cmpIds.splice(di, 1);
saveCompare();
syncCompareButtons();
renderCompareBar();
if (modal && !modal.hidden && modalBody && modalBody.classList.contains("is-cmp")) {
if (cmpIds.length >= 2) openCompareModal(); else closeModal();
}
return;
}
var cmpOpen = ev.target.closest ? ev.target.closest("[data-gh-cmp-open]") : null;
if (cmpOpen) {
if (ev.preventDefault) ev.preventDefault();
openCompareModal();
return;
}
var cmpClr = ev.target.closest ? ev.target.closest("[data-gh-cmp-clear]") : null;
if (cmpClr) {
if (ev.preventDefault) ev.preventDefault();
cmpIds = [];
saveCompare();
syncCompareButtons();
renderCompareBar();
return;
}
var spToggle = ev.target.closest ? ev.target.closest("[data-gh-spot-toggle]") : null;
if (spToggle) {
var spBox = document.getElementById ? document.getElementById("ghSpot") : null;
if (spBox) {
var nextCol = !spBox.classList.contains("is-collapsed");
setSpotCollapsed(nextCol, true);
}
return;
}
var qToggle = ev.target.closest ? ev.target.closest("[data-gh-quick-toggle]") : null;
if (qToggle) {
var qBox = document.getElementById ? document.getElementById("ghQuick") : null;
if (qBox) {
setQuickCollapsed(!qBox.classList.contains("is-collapsed"), true);
}
return;
}
var cToggle = ev.target.closest ? ev.target.closest("[data-gh-controls-toggle]") : null;
if (cToggle) {
var cBox = document.getElementById ? document.getElementById("ghControls") : null;
if (cBox) {
setControlsCollapsed(!cBox.classList.contains("is-collapsed"), true);
}
return;
}
var detailLink = ev.target.closest ? ev.target.closest('a[href*="/index.html"], a[href*="/templates.html"]') : null;
if (detailLink) {
ensureThemeSaved();
saveReturn(typeof window.scrollY === "number" ? window.scrollY : 0);
return;
}
var t = ev.target.closest ? ev.target.closest("[data-gh-domain],[data-gh-cat],[data-gh-has],[data-gh-source],[data-gh-view],[data-gh-clear],[data-gh-nav-toggle]") : null;
if (!t) { rowNavigate(ev); return; }
if (t.hasAttribute("data-gh-domain")) {
state.domain = t.getAttribute("data-gh-domain");
state.cat = "all";
state.scenario = "";
} else if (t.hasAttribute("data-gh-cat")) {
state.cat = t.getAttribute("data-gh-cat");
state.scenario = "";
if (narrow && narrow.matches) setNav(false);
} else if (t.hasAttribute("data-gh-has")) { state.has = t.getAttribute("data-gh-has"); state.scenario = ""; }
else if (t.hasAttribute("data-gh-source")) {
var nextSrc = t.getAttribute("data-gh-source") || "all";
state.source = state.source === nextSrc ? "all" : nextSrc;
state.scenario = "";
}
else if (t.hasAttribute("data-gh-view")) state.view = t.getAttribute("data-gh-view");
else if (t.hasAttribute("data-gh-clear")) { clearAll(); return; }
else if (t.hasAttribute("data-gh-nav-toggle")) { setNav(app.classList.contains("is-nav-collapsed")); return; }
commitState();
});
function rowNavigate(ev) {
var row, href, ext;
if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
if (ev.target.closest("a, button, input, label, select")) return;
if (String(window.getSelection && window.getSelection()) !== "") return;
row = ev.target.closest("[data-gh-href],[data-gh-ext]");
if (!row) return;
href = row.getAttribute("data-gh-href");
if (href) {
ensureThemeSaved();
saveReturn(typeof window.scrollY === "number" ? window.scrollY : 0);
window.location.href = href;
return;
}
ext = row.getAttribute("data-gh-ext");
if (ext && typeof window.open === "function") window.open(ext, "_blank", "noopener,noreferrer");
}
setNav(!(narrow && narrow.matches));
if (narrow && narrow.addEventListener) narrow.addEventListener("change", function (e) { setNav(!e.matches); });
search.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(onQuery, 80); });
search.addEventListener("keydown", function (ev) {
if (ev.key === "Escape") { if (search.value) { search.value = ""; onQuery(); } else search.blur(); }
});
document.addEventListener("keydown", function (ev) {
if (ev.key === "Escape") { closeModal(); }
var el = ev.target, typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
if (ev.key === "/" && !typing && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { ev.preventDefault(); search.focus(); search.select(); return; }
if (state.view === "workbench" && !typing && (ev.key === "ArrowDown" || ev.key === "ArrowUp") && lastItems.length > 1) {
var curIdx = -1, k;
for (k = 0; k < lastItems.length; k++) if (idOf(lastItems[k]) === state.selected) { curIdx = k; break; }
var nextIdx = ev.key === "ArrowDown" ? Math.min(lastItems.length - 1, curIdx + 1) : Math.max(0, curIdx - 1);
if (nextIdx >= 0 && nextIdx !== curIdx) {
ev.preventDefault();
selectWorkbenchItem(idOf(lastItems[nextIdx]), { ensureRailVisible: true });
}
}
});
window.addEventListener("hashchange", function () {
state.q = ""; state.domain = state.cat = state.has = state.arch = state.topo = state.source = "all"; state.starMin = 0; state.sort = "default"; state.view = DEF_VIEW; state.selected = ""; state.scenario = "";
if (search) search.value = "";
applyHashToState(window.location && window.location.hash);
syncAll();
render();
});
document.addEventListener("error", function (ev) {
var img = ev.target, box;
if (!img || img.tagName !== "IMG") return;
box = img.closest(".gh-card-art");
if (box) box.hidden = true; else img.hidden = true;
}, true);
if (document.body && typeof document.createElement === "function") {
var tipEl = document.createElement("div");
tipEl.className = "gh-tip";
tipEl.setAttribute("role", "tooltip");
tipEl.hidden = true;
document.body.appendChild(tipEl);
var tipTarget = null;
var TIP_SEL = ".gh-badge[title], .gh-chip-info[title], .gh-topo[title], .gh-status[title], .gh-star[title], .gh-copy-btn[title], .gh-nav-item[title], .gh-src-pill[title], [data-gh-orig-title]";
hideTip = function () {
if (tipTarget && tipTarget.getAttribute("data-gh-orig-title")) {
tipTarget.setAttribute("title", tipTarget.getAttribute("data-gh-orig-title"));
tipTarget.removeAttribute("data-gh-orig-title");
}
tipTarget = null;
tipEl.hidden = true;
tipEl.classList.remove("is-show", "is-below");
};
var showTip = function (el) {
var raw = el.getAttribute("title") || el.getAttribute("data-gh-orig-title") || "";
if (!raw.trim()) return;
if (tipTarget && tipTarget !== el) hideTip();
tipTarget = el;
if (el.hasAttribute("title")) {
el.setAttribute("data-gh-orig-title", raw);
el.removeAttribute("title");
}
var tag = el.classList.contains("gh-badge") ? "能力原型"
: el.classList.contains("gh-nav-item") ? "分类范围"
: el.classList.contains("gh-src-pill") ? "搜索来源"
: el.classList.contains("gh-chip-info") ? "指标说明"
: el.classList.contains("gh-topo") ? "执行结构"
: el.classList.contains("gh-status") ? "收录状态"
: el.classList.contains("gh-star") ? "GitHub 热度" : "命令预览";
var lines = raw.split("\n");
var first = lines[0] || "";
var rest = lines.slice(1).join("\n").trim();
var titleTxt = text(el.textContent) || tag;
var bodyTxt = first;
var sepIdx = first.indexOf("：");
if (sepIdx > 0 && sepIdx < 24 && (el.classList.contains("gh-badge") || el.classList.contains("gh-topo"))) {
titleTxt = first.slice(0, sepIdx);
bodyTxt = first.slice(sepIdx + 1).trim();
}
tipEl.innerHTML =
'<div class="gh-tip-head"><strong>' + esc(titleTxt) + '</strong><span class="gh-tip-tag">' + esc(tag) + "</span></div>" +
'<div class="gh-tip-body">' + esc(bodyTxt) + "</div>" +
(rest ? '<div class="gh-tip-sub">' + esc(rest).replace(/\n/g, "<br>") + "</div>" : "") +
'<i class="gh-tip-arrow" aria-hidden="true"></i>';
tipEl.hidden = false;
tipEl.classList.remove("is-below");
var r = el.getBoundingClientRect();
var tw = tipEl.offsetWidth || 280;
var th = tipEl.offsetHeight || 72;
var vw = window.innerWidth || 1280;
var gap = 10;
var below = r.top < th + gap + 12;
var top = below ? r.bottom + gap : r.top - th - gap;
var cx = r.left + r.width / 2;
var left = Math.max(12, Math.min(vw - tw - 12, cx - tw / 2));
var arrowX = Math.max(14, Math.min(tw - 14, cx - left));
tipEl.classList.toggle("is-below", below);
tipEl.style.left = Math.round(left) + "px";
tipEl.style.top = Math.round(Math.max(8, top)) + "px";
tipEl.style.setProperty("--tip-arrow-x", Math.round(arrowX) + "px");
tipEl.classList.add("is-show");
};
document.addEventListener("pointerover", function (ev) {
var t = ev.target && ev.target.closest ? ev.target.closest(TIP_SEL) : null;
if (t) showTip(t);
});
document.addEventListener("pointerout", function (ev) {
if (!tipTarget) return;
if (!ev.relatedTarget || !tipTarget.contains(ev.relatedTarget)) hideTip();
});
document.addEventListener("focusin", function (ev) {
var t = ev.target && ev.target.closest ? ev.target.closest(TIP_SEL) : null;
if (t) showTip(t);
});
document.addEventListener("focusout", function (ev) {
if (tipTarget && ev.target === tipTarget) hideTip();
});
window.addEventListener("scroll", hideTip, true);
document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") hideTip(); });
}
function setSpotCollapsed(col, remember) {
var box = document.getElementById ? document.getElementById("ghSpot") : null;
if (!box) return;
box.classList.toggle("is-collapsed", Boolean(col));
var btn = document.getElementById ? document.getElementById("ghSpotToggle") : null;
if (btn) {
btn.setAttribute("aria-expanded", col ? "false" : "true");
btn.textContent = col ? "展开简介 ▼" : "收起 ▲";
}
if (remember) { try { localStorage.setItem("paintskills_spot_collapsed", col ? "1" : "0"); } catch (e) {} }
}
function setQuickCollapsed(col, remember) {
var box = document.getElementById ? document.getElementById("ghQuick") : null;
if (!box) return;
box.classList.toggle("is-collapsed", Boolean(col));
var btn = document.getElementById ? document.getElementById("ghQuickToggle") : null;
if (btn) {
btn.setAttribute("aria-expanded", col ? "false" : "true");
btn.textContent = col ? "展开快捷筛选 ▼" : "收起 ▲";
}
if (remember) { try { localStorage.setItem("paintskills_quick_collapsed", col ? "1" : "0"); } catch (e) {} }
}
function setControlsCollapsed(col, remember) {
var box = document.getElementById ? document.getElementById("ghControls") : null;
if (!box) return;
box.classList.toggle("is-collapsed", Boolean(col));
var btn = document.getElementById ? document.getElementById("ghControlsToggle") : null;
if (btn) {
btn.setAttribute("aria-expanded", col ? "false" : "true");
btn.textContent = col ? "展开筛选 ▼" : "收起 ▲";
}
if (remember) { try { localStorage.setItem("paintskills_controls_collapsed", col ? "1" : "0"); } catch (e) {} }
}
applyTheme(readTheme(), false);
try {
var savedCmp = JSON.parse(localStorage.getItem(CMP_KEY) || "[]");
if (Array.isArray(savedCmp)) cmpIds = savedCmp.filter(function (id) { return typeof id === "string" && Boolean(entryById[id]); }).slice(0, 4);
} catch (e) {}
try { if (localStorage.getItem("paintskills_spot_collapsed") === "1") setSpotCollapsed(true, false); } catch (e) {}
try {
var qSaved = localStorage.getItem("paintskills_quick_collapsed");
setQuickCollapsed(qSaved === "0" ? false : true, false);
} catch (e) { setQuickCollapsed(true, false); }
try { if (localStorage.getItem("paintskills_controls_collapsed") === "1") setControlsCollapsed(true, false); } catch (e) {}
var initHash = window.location && typeof window.location.hash === "string" ? window.location.hash : "";
var savedRet = readSavedReturn();
if (initHash) applyHashToState(initHash);
syncAll();
render();
renderCompareBar();
if (text(L.detailsHref) && typeof fetch === "function") {
fetch(text(L.detailsHref)).then(function (r) { return r.ok ? r.json() : null; }).then(function (map) {
if (!map || typeof map !== "object") return;
ENTRIES.forEach(function (e) {
var d = e && map[idOf(e)];
if (!d || typeof d !== "object") return;
Object.keys(d).forEach(function (k) { if (e[k] == null || (Array.isArray(e[k]) && !e[k].length)) e[k] = d[k]; });
});
if (state.view === "workbench") {
var insp = document.getElementById ? document.getElementById("ghWbInsp") : null;
var curIdx = -1;
for (var mi = 0; mi < lastItems.length; mi++) if (idOf(lastItems[mi]) === state.selected) { curIdx = mi; break; }
if (insp && curIdx >= 0) insp.innerHTML = workbenchInspInnerHtml(lastItems, curIdx);
}
}).catch(function () {});
}
var sameRetHash = Boolean(savedRet && savedRet.hash === serializeHash());
if (sameRetHash && typeof savedRet.scrollY === "number" && savedRet.scrollY > 0 && typeof window.scrollTo === "function") {
setTimeout(function () { try { window.scrollTo(0, savedRet.scrollY); } catch (e) {} }, 0);
}
if (state.view === "workbench") {
setTimeout(function () {
var rail = document.getElementById ? document.getElementById("ghWbRail") : null;
if (!rail) return;
if (sameRetHash && typeof savedRet.railTop === "number" && savedRet.railTop > 0) {
rail.scrollTop = savedRet.railTop;
} else if (state.selected && rail.querySelector) {
var activeBtn = rail.querySelector(".gh-wb-item.is-on");
if (activeBtn) scrollRailToActive(rail, activeBtn, true);
}
}, 0);
}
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
 * @param {object[]} [args.domains]       top-level domain tabs (e.g. design, video)
 * @param {boolean} [args.showFeatured=false] opt-in featured card strip (disabled by default)
 */
export function renderGalleryHome({ entries, title, themesCss, wire = null, presetsById = Object.create(null), domains = [], categoryGroups = [], showFeatured = false, defaultView = "list", scenarios = [], spotlight = null, galleryUpdatedAt = null, externalDetailsHref = null, siteUrl = null }) {
  const safeView = ["workbench", "list", "cards", "table"].includes(defaultView) ? defaultView : "list";
  const galDateStr = str(galleryUpdatedAt);
  const extDetails = str(externalDetailsHref);
  const OMIT_UNUSED = new Set(["deliverables", "detailHref", "cardHref", "templatesHref", "heroThumb", "tokensEntry", "secondaryArchetypes", "tier", "presetKind", "presetTabLabel", "heroCaseId", "readOnly", "nodes"]);
  const WB_ONLY = new Set(["howSteps", "samplePrompt", "whenToUse", "presetPreviewNames", "setupRequires", "verdictCaveat", "heroSummary", "heroMetric"]);
  const embeddedEntries = extDetails ? entries.map((e, idx) => {
    if (!e || typeof e !== "object") return e;
    const out = {};
    for (const [k, v] of Object.entries(e)) {
      if (OMIT_UNUSED.has(k)) continue;
      if (idx >= 3 && WB_ONLY.has(k)) continue;
      if (v === null || v === undefined || v === "" || v === false || v === 0) {
        if (k === "hasManual" && v === false) out[k] = false;
        else if (k === "id") out[k] = v;
        continue;
      }
      if (k === "hasManual" && v === true) continue;
      if (Array.isArray(v) && v.length === 0) continue;
      if (k === "verdict" && v && typeof v === "object" && !v.rigor && !v.tokenCost && !v.setup) continue;
      if ((k === "summary" || k === "tagline") && typeof e.lead === "string" && e.lead.trim() && typeof v === "string" && e.lead.trim() === v.trim()) continue;
      out[k] = v;
    }
    return out;
  }) : entries;
  const safeEntries = JSON.stringify(embeddedEntries).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
  const t = esc(title);
  const seoBase = typeof siteUrl === "string" && /^https?:\/\//i.test(siteUrl.trim()) ? siteUrl.trim().replace(/\/+$/, "") + "/" : "";
  const allDates = entries.map((e) => str(e?.updatedAt || e?.snapshotDate)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const refDateStr = /^\d{4}-\d{2}-\d{2}$/.test(galDateStr) ? galDateStr : (allDates[allDates.length - 1] || "");
  let activeCutoff = "";
  if (refDateStr) {
    const dt = new Date(`${refDateStr}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      dt.setUTCDate(dt.getUTCDate() - 30);
      activeCutoff = dt.toISOString().slice(0, 10);
    }
  }
  const active30dCount = activeCutoff ? entries.filter((e) => str(e?.updatedAt || e?.snapshotDate) >= activeCutoff).length : 0;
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
  const sources = sourceCounts(entries);
  const stats = statsOf(entries);
  const manualCount = entries.filter(isManualEntry).length;
  const catalogCount = entries.length - manualCount;
  const hasMix = manualCount > 0 && catalogCount > 0;
  const anyStars = entries.some(hasStars);
  const anyInstalls = entries.some(hasInstalls);
  const starChoices = anyStars ? STAR_THRESHOLDS.filter((x) => entries.some((e) => hasStars(e) && e.stars >= x.min)) : [];
  const featured = showFeatured ? pickFeatured(entries, presetsById, wire) : [];
  const hasNav = cats.length > 0;

  const safeHref = (u) => {
    const s = str(u);
    if (!s || /[\u0000-\u001f\u007f"<>`\s]/.test(s)) return "";
    if (/^https?:\/\//i.test(s) || /^\.\//.test(s) || /^\//.test(s)) return s;
    return "";
  };
  const spotHomeHref = spotlight ? safeHref(spotlight.homeHref) : "";
  const spotHomeHtml = spotHomeHref
    ? `<a class="gh-home-link" href="${esc(spotHomeHref)}">${esc(str(spotlight.homeLabel) || "← 返回主页")}</a>`
    : "";
  const spotlightHtml = spotlight && str(spotlight.title) ? (() => {
    const manualHref = safeHref(spotlight.manualHref);
    const ghHref = safeHref(spotlight.ghHref);
    const shHref = safeHref(spotlight.skillsShHref);
    const installCmd = str(spotlight.installCmd);
    const promptTxt = str(spotlight.promptText);
    return `<section class="gh-spot" id="ghSpot" aria-label="关于 ${esc(str(spotlight.title))}">
<div class="gh-spot-head">
          ${str(spotlight.badge) ? `<span class="gh-spot-badge">${esc(str(spotlight.badge))}</span>` : ""}
<h2 class="gh-spot-title">${esc(str(spotlight.title))}</h2>
          ${str(spotlight.subtitle) ? `<span class="gh-spot-sub">${esc(str(spotlight.subtitle))}</span>` : ""}
<div class="gh-spot-mini">
            ${manualHref ? `<a class="gh-open" href="${esc(manualHref)}">说明书 ›</a>` : ""}
            ${promptTxt ? `<button type="button" class="gh-spot-copy" data-gh-copy="${esc(promptTxt)}">复制 AI 安装 Prompt</button>` : ""}
            ${ghHref ? `<a class="gh-open gh-open-ext" href="${esc(ghHref)}" target="_blank" rel="noopener noreferrer">GitHub ★</a>` : ""}
</div>
<button type="button" class="gh-spot-toggle" id="ghSpotToggle" data-gh-spot-toggle aria-expanded="true" aria-controls="ghSpot">收起 ▲</button>
</div>
<div class="gh-spot-left">
          ${str(spotlight.desc) ? `<p class="gh-spot-desc">${esc(str(spotlight.desc))}</p>` : ""}
<div class="gh-spot-actions">
            ${manualHref ? `<a class="gh-open" href="${esc(manualHref)}">${esc(str(spotlight.manualLabel) || "查看交互说明书 ›")}</a>` : ""}
            ${installCmd ? `<button type="button" class="gh-copy-btn" data-gh-copy="${esc(installCmd)}" title="${esc(installCmd)}">复制 npx 安装命令</button>` : ""}
            ${ghHref ? `<a class="gh-open gh-open-ext" href="${esc(ghHref)}" target="_blank" rel="noopener noreferrer">${esc(str(spotlight.ghLabel) || "GitHub / 点 Star ★")}</a>` : ""}
            ${shHref ? `<a class="gh-open gh-open-ext" href="${esc(shHref)}" target="_blank" rel="noopener noreferrer">skills.sh ↗</a>` : ""}
</div>
</div>
        ${promptTxt ? `<div class="gh-spot-prompt">
<div class="gh-spot-phead">
<span>${esc(str(spotlight.promptLabel) || "复制给 AI 助手的一键安装 Prompt")}</span>
<button type="button" class="gh-spot-copy" data-gh-copy="${esc(promptTxt)}">复制 AI 安装 Prompt</button>
</div>
<pre class="gh-spot-pbox">${esc(promptTxt)}</pre>
</div>` : ""}
      </section>`;
  })() : "";

  const sourcesStripHtml = sources.length ? `<div class="gh-sources-strip" role="group" aria-label="搜索与收录来源">
<span>搜索与收录来源（点击可筛选）：</span>
          ${sources.map((s) => `<button type="button" class="gh-src-pill" data-gh-source="${esc(s.id)}" aria-pressed="false" title="${esc(pick(SOURCE_DESC, s.id))}">${esc(pick(SOURCE_SHORT, s.id) || s.label)}<span class="gh-n">${s.count}</span></button>`).join("")}
</div>` : "";

  const pills = (attr, items, allLabel, cls = "gh-pill") =>
    [{ id: "all", label: allLabel, count: entries.length }, ...items]
      .map((c) => `<button type="button" class="${cls}" ${attr}="${esc(c.id)}" aria-pressed="${c.id === "all"}">${esc(c.label)}<span class="gh-n">${c.count}</span></button>`)
      .join("");

  const domainsHtml = domList.length ? `<div class="gh-domain-bar" role="group" aria-label="按大领域筛选">
<button type="button" class="gh-domain-btn is-on" data-gh-domain="all" aria-pressed="true">全部领域<span class="gh-n">${entries.length}</span></button>
          ${domList.map((d) => `<button type="button" class="gh-domain-btn${d.count === 0 ? " is-soon" : ""}" data-gh-domain="${esc(d.id)}" aria-pressed="false">${esc(d.label)}<span class="gh-n">${d.count > 0 ? d.count : "即将接入"}</span></button>`).join("")}
</div>
<p class="gh-domain-desc" id="ghDomainDesc" hidden></p>` : "";

  const scList = (Array.isArray(scenarios) ? scenarios : []).filter((s) => s && str(s.id) && str(s.label));
  const scenariosHtml = scList.length ? `<div class="gh-scenarios" role="group" aria-label="按任务场景快速选型">
<span class="gh-sc-label">按任务快选：</span>
          ${scList.map((s) => `<button type="button" class="gh-sc-btn" data-gh-scenario="${esc(s.id)}" data-sc-domain="${esc(str(s.domain) || "all")}" data-sc-cat="${esc(str(s.cat) || "all")}" data-sc-has="${esc(str(s.has) || "all")}" data-sc-q="${esc(str(s.q))}" aria-pressed="false"${str(s.desc) ? ` title="${esc(s.desc)}"` : ""}>${esc(s.label)}</button>`).join("")}
</div>` : "";
  const quickMetaParts = [
    ...(scList.length ? [`${scList.length} 项任务快选`] : []),
    ...(sources.length ? [`${sources.length} 个搜索来源`] : []),
  ];
  const quickSummary = quickMetaParts.join(" · ");
  const quickHtml = (scenariosHtml || sourcesStripHtml) ? `<div class="gh-quick is-collapsed" id="ghQuick">
<div class="gh-quick-head">
<span class="gh-quick-title">快捷筛选</span>
<span class="gh-quick-summary" id="ghQuickStatus" data-base-summary="${esc(quickSummary)}">${esc(quickSummary)}</span>
<button type="button" class="gh-spot-toggle" id="ghQuickToggle" data-gh-quick-toggle aria-expanded="false" aria-controls="ghQuickBody">展开快捷筛选 ▼</button>
</div>
<div class="gh-quick-body" id="ghQuickBody">${scenariosHtml}${sourcesStripHtml}</div>
</div>` : "";

  const catBtnHtml = (c) => {
    const desc = c.id === "all" ? "" : pick(CATEGORY_DESC, c.id);
    return `<button type="button" class="gh-nav-item" data-gh-cat="${esc(c.id)}" aria-pressed="${c.id === "all"}"${desc ? ` title="${esc(desc)}"` : ""}>${esc(c.label)}<span class="gh-n">${c.count}</span></button>`;
  };
  const renderNavBody = () => {
    const allBtn = catBtnHtml({ id: "all", label: "全部技能", count: entries.length });
    if (!Array.isArray(categoryGroups) || !categoryGroups.length) {
      return allBtn + cats.map(catBtnHtml).join("");
    }
    const byId = new Map(cats.map((c) => [c.id, c]));
    const placed = new Set();
    const parts = [allBtn];
    for (const grp of categoryGroups) {
      const grpCats = (Array.isArray(grp?.categories) ? grp.categories : [])
        .map((cid) => byId.get(cid))
        .filter((c) => c && !placed.has(c.id));
      if (!grpCats.length) continue;
      grpCats.forEach((c) => placed.add(c.id));
      parts.push(`<div class="gh-nav-group" data-gh-group="${esc(str(grp.id) || str(grp.label))}"><div class="gh-nav-group-head">${esc(str(grp.label))}</div>${grpCats.map(catBtnHtml).join("")}</div>`);
    }
    const rest = cats.filter((c) => !placed.has(c.id));
    if (rest.length) {
      parts.push(`<div class="gh-nav-group" data-gh-group="__other"><div class="gh-nav-group-head">其他分类</div>${rest.map(catBtnHtml).join("")}</div>`);
    }
    return parts.join("");
  };
  const navHtml = hasNav ? `<aside class="gh-side" id="ghNav" aria-label="${domList.length ? "细分分类" : "领域分类"}">
      <div class="gh-side-in">
<div class="gh-side-head">${domList.length ? "细分分类" : "领域分类"}</div>
<nav class="gh-nav" aria-label="按分类筛选">${renderNavBody()}</nav>
      </div>
    </aside>` : "";

  // Reader quick-filter pills: only offered when they narrow non-empty subsets.
  const readers = [
    ...(hasMix ? [
      { id: "manual", label: "已出说明书", count: manualCount },
      { id: "catalog", label: "仅目录", count: catalogCount },
    ] : []),
    { id: "case", label: "含真实实战", count: stats.cases },
    { id: "presets", label: "含模板图鉴", count: stats.presets },
    { id: "zero", label: "零外部依赖", count: entries.filter(isZeroDep).length },
    ...(active30dCount > 0 && active30dCount < entries.length ? [{ id: "active30d", label: "近 30 天活跃", count: active30dCount }] : []),
  ].filter((c) => c.count > 0);
  const readerHtml = readers.length ? `<div class="gh-pills" role="group" aria-label="筛选">${pills("data-gh-has", readers, "全部")}</div>` : "";

  // Visible Filter & Sort dropdowns
  const starSelHtml = starChoices.length ? `<label class="gh-sel-wrap"><span>Stars</span><select class="gh-sel" id="ghStarSelect" data-gh-star-select aria-label="按 Star 数筛选"><option value="0">全部 Stars</option>${starChoices.map((s) => `<option value="${s.min}">${esc(s.label)}</option>`).join("")}</select></label>` : "";
  const archSelHtml = archs.length ? `<label class="gh-sel-wrap"><span>原型</span><select class="gh-sel" id="ghArchSelect" data-gh-arch-select aria-label="按能力原型筛选"><option value="all">全部原型</option>${archs.map((a) => `<option value="${esc(a.id)}">${esc(a.label)} (${a.count})</option>`).join("")}</select></label>` : "";
  const topoSelHtml = topos.length > 1 ? `<label class="gh-sel-wrap"><span>拓扑</span><select class="gh-sel" id="ghTopoSelect" data-gh-topo-select aria-label="按拓扑筛选"><option value="all">全部拓扑</option>${topos.map((tp) => `<option value="${esc(tp.id)}">${esc(tp.label)} (${tp.count})</option>`).join("")}</select></label>` : "";
  const sourceSelHtml = sources.length > 0 ? `<label class="gh-sel-wrap"><span>来源</span><select class="gh-sel" id="ghSourceSelect" data-gh-source-select aria-label="按搜索来源筛选"><option value="all">全部来源</option>${sources.map((s) => `<option value="${esc(s.id)}">${esc(s.label)} (${s.count})</option>`).join("")}</select></label>` : "";
  const sortKeys = Object.keys(SORT_LABEL).filter((k) => {
    if ((k === "starsDesc" || k === "starsAsc") && !anyStars) return false;
    if (k === "installsDesc" && !anyInstalls) return false;
    if (k === "updatedDesc" && !allDates.length) return false;
    return true;
  });
  const sortSelHtml = entries.length > 1 ? `<label class="gh-sel-wrap"><span>排序</span><select class="gh-sel" id="ghSortSelect" data-gh-sort-select aria-label="排序方式">${sortKeys.map((k) => `<option value="${esc(k)}">${esc(SORT_LABEL[k])}</option>`).join("")}</select></label>` : "";
  const hasFilterRow2 = Boolean(starSelHtml || archSelHtml || topoSelHtml || sourceSelHtml || sortSelHtml);

  const themeButtons = THEMES.map((id) => `<button type="button" class="gh-theme" data-gh-theme="${id}" aria-pressed="${id === "paper"}"><span class="gh-dot" style="background:${THEME_DOT[id]}"></span>${THEME_NAME[id]}</button>`).join("");
  const featuredHtml = featured.length ? `<section class="gh-featured" aria-labelledby="ghFeatTitle">
<h2 class="gh-sec" id="ghFeatTitle"><span class="gh-sec-no" aria-hidden="true">01</span>精选推荐</h2>
<div class="gh-feat-grid" data-n="${featured.length}">${featured.map(({ entry, art }) => featuredCardHtml(entry, art)).join("")}</div>
      </section>` : "";
  const stat = (lbl, value) => `<div class="gh-stat"><dt>${lbl}</dt><dd>${value}</dd></div>`;
  const seoDesc = `${title}：收录 ${stats.total} 个开源 Agent Skills（含 ${manualCount} 份交互说明书、${stats.cases} 个真实实战存证与 ${stats.presets} 套模板图鉴），支持按领域、来源、星标、更新活跃度筛选与多技能并排对比。`;
  const firstHero = entries.find((e) => typeof e?.heroSrc === "string" && /^\.\/[^\s:]+\.(?:webp|png|jpe?g)$/i.test(e.heroSrc));
  const homeOgImage = seoBase && firstHero ? `${seoBase}${firstHero.heroSrc.replace(/^\.\//, "")}` : "";
  const homeSeoTags = [
    `<meta name="description" content="${esc(seoDesc)}">`,
    ...(seoBase ? [
      `<link rel="canonical" href="${esc(seoBase)}">`,
      `<meta property="og:type" content="website">`,
      `<meta property="og:title" content="${t} Gallery — 开源 Agent Skills 可视化说明书画廊">`,
      `<meta property="og:description" content="${esc(seoDesc)}">`,
      `<meta property="og:url" content="${esc(seoBase)}">`,
      ...(homeOgImage ? [`<meta property="og:image" content="${esc(homeOgImage)}">`] : []),
      `<meta name="twitter:card" content="${homeOgImage ? "summary_large_image" : "summary"}">`,
      `<meta name="twitter:title" content="${t} Gallery — 开源 Agent Skills 可视化说明书画廊">`,
      `<meta name="twitter:description" content="${esc(seoDesc)}">`,
      ...(homeOgImage ? [`<meta name="twitter:image" content="${esc(homeOgImage)}">`] : []),
    ] : []),
  ].join("\n");

  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="paper">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${t} Gallery — 开源 Agent Skills 可视化说明书画廊</title>
${homeSeoTags}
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
${spotHomeHtml}
</div>
<label class="gh-search">
<span class="gh-sr-only">搜索技能</span>
<svg class="gh-search-ic" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.4"/><path d="m10.4 10.4 3.2 3.2"/></svg>
<input id="ghSearch" type="search" placeholder="搜索技能原名、仓库、摘要、标签…" autocomplete="off" spellcheck="false">
<kbd class="gh-kbd" aria-hidden="true">/</kbd>
</label>
<div class="gh-themes" role="group" aria-label="视觉风格切换">${themeButtons}</div>
</div>
</header>
<div class="gh-app${hasNav ? "" : " gh-no-nav"}" id="ghApp">
${navHtml}
<main class="gh-main" id="ghMain" tabindex="-1">
<section class="gh-top" aria-label="概览">
<div class="gh-top-row">
<h1>${t} · Agent Skills 可视化说明书画廊</h1>
<dl class="gh-stats">
${stat("收录技能", stats.total)}${hasMix ? stat("交互说明书", manualCount) : ""}${stat("含真实实战", stats.cases)}${stat("含模板图鉴", stats.presets)}${stat("覆盖分类", stats.fields)}
</dl>
</div>
${spotlightHtml}
${quickHtml}
</section>
${featuredHtml}
<section class="gh-index" aria-label="全部技能">
<div class="gh-controls" id="ghControls">
<div class="gh-controls-head">
<span class="gh-quick-title">条件筛选</span>
<span class="gh-quick-summary" id="ghControlsStatus" data-base-summary="${esc([domList.length ? `${domList.length} 个领域` : "", "状态 / 星标 / 排序"].filter(Boolean).join(" · "))}">${esc([domList.length ? `${domList.length} 个领域` : "", "状态 / 星标 / 排序"].filter(Boolean).join(" · "))}</span>
<span class="gh-count" id="ghCount" aria-live="polite">显示 ${entries.length} / ${entries.length} 个技能</span>
<div class="gh-tools">
${hasNav ? '<button type="button" class="gh-btn" id="ghNavToggle" data-gh-nav-toggle aria-expanded="true" aria-controls="ghNav">收起目录</button>' : ""}
<div class="gh-views" role="group" aria-label="视图">
<button type="button" class="gh-btn" data-gh-view="workbench" aria-pressed="${safeView === "workbench"}">分栏试看台</button>
<button type="button" class="gh-btn" data-gh-view="list" aria-pressed="${safeView === "list"}">紧凑列表</button>
<button type="button" class="gh-btn" data-gh-view="cards" aria-pressed="${safeView === "cards"}">摘要卡片</button>
<button type="button" class="gh-btn" data-gh-view="table" aria-pressed="${safeView === "table"}">对比速查表</button>
</div>
<button type="button" class="gh-spot-toggle" id="ghControlsToggle" data-gh-controls-toggle aria-expanded="true" aria-controls="ghControlsBody">收起 ▲</button>
</div>
</div>
<div class="gh-controls-body" id="ghControlsBody">
${domainsHtml ? `<div class="gh-controls-row gh-controls-domains">${domainsHtml}</div>` : ""}
${readerHtml ? `<div class="gh-controls-row">${readerHtml}</div>` : ""}
${hasFilterRow2 ? `<div class="gh-controls-row">
<div class="gh-selects">${starSelHtml}${sourceSelHtml}${archSelHtml}${topoSelHtml}</div>
<div class="gh-tools">${sortSelHtml}<button type="button" class="gh-btn gh-reset-btn" id="ghResetBtn" data-gh-clear hidden>重置筛选</button></div>
</div>` : ""}
<details class="gh-legend">
<summary>ⓘ 星标含义（★ vs 合集仓 ★）、搜索来源与标签说明（悬停任意标签也可看解释）</summary>
<div class="gh-legend-grid">
<div class="gh-legend-col">
<h4>★ 与 虚线框「合集仓 ★」的区别</h4>
<ul>
<li><strong>★ 12.3k（实线框）</strong>：独立仓库技能，该 GitHub 仓库当前只收录这 1 个技能，星数即本技能热度</li>
<li><strong>合集仓 ★ 330.2k（虚线框）</strong>：多技能合集仓（Monorepo，如 anthropics/skills、impeccable 等）整仓总星数；GitHub 不统计单个子技能独立星数，请结合单技能安装量判断</li>
<li><strong>搜索来源</strong>：画廊通过 skills.sh（find-skills）、GitHub 高星搜索、官方旗舰仓树扫描、design-skills 与开放视频精选库多源聚合，统一执行 ≥ 500 ★ 准入与去纯镜像清洗</li>
</ul>
</div>
<div class="gh-legend-col">
<h4>能力原型（PaintSkills 归纳的 9 类机制角色）</h4>
<ul>
<li><strong>规范与审美滤镜</strong>：用红线与标准挡掉模板味或错误代码</li>
<li><strong>多模板库 / 套件总纲</strong>：内置多套主题版式，或拆成多阶段子技能路由</li>
<li><strong>标准流水线 / 知识速查库</strong>：按阶段门禁与回滚推进，或按版本/API 速查避坑</li>
<li><strong>工具流桥接 / 评审诊断</strong>：驱动本地脚本、CLI/MCP，或按维度查错给最小修正</li>
<li><strong>图像视频生成 / 访谈引导</strong>：产出视觉音视频成品，或先多轮追问再沉淀规格</li>
</ul>
</div>
<div class="gh-legend-col">
<h4>运行门槛（零依赖 / 需浏览器是什么意思）</h4>
<ul>
<li><strong>零依赖</strong>：纯提示词规则，不用装脚本/浏览器/API，安装即用</li>
<li><strong>需脚本</strong>：自带本地脚本，需要 Node.js 或 Python 运行</li>
<li><strong>需浏览器</strong>：会调用本机 Chrome/Edge 无头截图自检，或需本地文档/媒体引擎（如 python-pptx）</li>
<li><strong>需外部服务</strong>：需外部 API、MCP 服务器或特定宿主工具</li>
</ul>
</div>
<div class="gh-legend-col">
<h4>条目状态与执行结构</h4>
<ul>
<li><strong>交互说明书</strong>（左实线 + 打开说明书）：已编译离线可视化说明书，点进看流程与规则</li>
<li><strong>仅目录 · 无详情页</strong>（虚线灰底）：仅收录索引与安装命令，可直接复制或去 GitHub</li>
<li><strong>流水线 / 路由分流 / 滤镜栈 / 自检循环</strong>：技能内部步骤的组织拓扑</li>
</ul>
</div>
</div>
</details>
</div>
</div>
<ul class="gh-list" id="ghList"></ul>
</section>
</main>
</div>
<footer class="gh-foot">
<span>${t} · 画廊首页</span>
<span>由 PaintSkills 生成${galDateStr ? ` · 画廊更新于 ${esc(galDateStr)}` : ""}</span>
<span>条目数据见 gallery-index.json</span>
</footer>
<div class="gh-cmp-bar" id="ghCmpBar" role="region" aria-label="技能对比篮" hidden></div>
<div class="gh-modal" id="ghModal" role="dialog" aria-modal="true" hidden>
<div class="gh-modal-box">
<div class="gh-modal-head"><span id="ghModalTitle">效果预览</span><button type="button" class="gh-btn" data-gh-modal-close>关闭 (Esc)</button></div>
<div class="gh-modal-body" id="ghModalBody"></div>
</div>
</div>
<script>
const DEFAULT_VIEW = ${JSON.stringify(safeView)};
const ENTRIES = ${safeEntries};
const LABELS = ${JSON.stringify({
arch: ARCHETYPE_LABEL, archDesc: ARCHETYPE_DESC, cat: CATEGORY_LABEL, domain: domainLabels, domainDesc: domainDescs,
topo: TOPOLOGY_LABEL, topoShort: TOPOLOGY_SHORT, topoDesc: TOPOLOGY_DESC,
setup: SETUP_LABEL, setupDesc: SETUP_DESC, token: TOKEN_LABEL,
rigor: RIGOR_LABEL, setupRank: SETUP_RANK, sort: SORT_LABEL,
source: SOURCE_LABEL, sourceShort: SOURCE_SHORT, sourceDesc: SOURCE_DESC,
galleryUpdatedAt: galDateStr, activeCutoff, detailsHref: extDetails,
rank: TOKEN_RANK, themes: THEMES, themeKey: THEME_KEY,
})};
${SCRIPT}
</script>
</body>
</html>`;
}
