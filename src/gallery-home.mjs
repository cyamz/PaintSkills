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
export const NEW_TAB_KEY = "paintskills_detail_new_tab";
export const GALLERY_LANG_KEY = "paintskills_gallery_lang";
export const THEMES = ["paper", "archify", "blueprint", "swiss"];
export const ARCHETYPE_LABEL_EN = {
  taste_filter: "Taste & Rule Filter", template_pack: "Template Pack", skill_suite: "Skill Suite", media_gen: "Media Generator",
  audit_critique: "Audit & Critique", tool_bridge: "Tool Bridge", facilitator: "Facilitator",
  workflow_sop: "Workflow SOP", reference_kb: "Reference KB",
};
export const ARCHETYPE_DESC_EN = {
  taste_filter: "Enforces clear redlines and craft standards (code, writing, safety, design) to block generic or broken outputs",
  template_pack: "Ships built-in themes, layouts, or recipes selected before generation",
  skill_suite: "Routes one entry point across specialized stage sub-skills",
  media_gen: "Produces concrete visual, audio, slide, or video deliverables",
  audit_critique: "Diagnoses issues across structured dimensions with minimal targeted fixes",
  tool_bridge: "Connects AI to local scripts, CLIs, headless browsers, or external APIs/MCP",
  facilitator: "Clarifies ambiguous goals through multi-turn Q&A before writing a spec",
  workflow_sop: "Advances through ordered stage gates and verification loops before shipping",
  reference_kb: "Versioned domain reference consulted on demand for APIs and common pitfalls",
};
export const DOMAIN_LABEL_EN = {
  design: "Design & Craft", video: "Video & Motion", office: "Slides & Office",
  writing: "Writing & Copy", decision: "Thinking & Decision", gamedev: "Game Dev", engineering: "Software Eng",
  tools: "Tools & Dev", other: "Other",
};
export const CATEGORY_LABEL_EN = {
  taste: "Taste & Anti-Slop", web: "Web & Landing Pages", mobile: "Mobile & Cross-Platform",
  systems: "Design Systems & Tokens", motion: "UI Motion & Gestures", critique: "Design Audit & A11y",
  typecolor: "Typography & Color", brand: "Brand & Logo", print: "Posters & Print",
  image: "Illustration & Image AI", spatial: "3D & Spatial", dataviz: "Charts & Diagrams",
  tools: "Design Tools & Prototypes",
  video_explainer: "Explainer Video", video_promo: "Promo & Motion Graphics", video_vfx: "VFX & Titles",
  video_engine: "Code Video Engines", video_edit: "Video Editing",
  video_storyboard: "Storyboarding", video_audio: "Audio & Music", video_code: "Code Video",
  slides_deck: "PPTX & Decks", slides_web: "Web Slides", office_docs: "PDF / Office Docs", copy_office: "Brand Copy & Office",
  copy_brand: "Brand & UX Copy", copy_content: "Content Writing",
  writing_humanize: "Humanize & Polish", writing_docs: "Tech Docs & Manuals", writing_pkm: "PKM & Notes",
  dec_grill: "Grilling & Stress-Test", dec_mental: "Mental Models",
  dec_spec: "Specs & PRD", dec_plan: "Planning & Tracking",
  game_engine: "Game Engines", game_systems: "Game AI & Systems",
  game_feel_shader: "Game Feel & Shaders", game_assets_3d: "Game Art & 3D Pipeline", game_ui: "Game HUD & UI",
  eng_arch: "Architecture & Graphs", eng_git: "Git & Monorepo",
  eng_frontend: "Frontend Engineering", eng_mobile: "Mobile Engineering", eng_backend: "Backend & Data",
  eng_review: "Code Review", eng_test_debug: "TDD, Testing & Debug", eng_agent_dev: "Coding Agents & Skills/MCP",
  coding: "Coding", data: "Data", workflow: "Workflow", writing: "Writing",
  automation: "Automation", other: "Other",
};
export const CATEGORY_DESC_EN = {
  taste: "Clear redlines and craft criteria that eliminate generic AI template look",
  web: "Marketing landing pages, product sites, and interactive web UI layouts",
  mobile: "iOS, Android, HIG, Liquid Glass, and cross-platform mobile UI guidelines",
  systems: "Design tokens, component libraries, and Tailwind/CSS architecture",
  motion: "Real-time UI micro-interactions, springs, gestures, and View Transitions",
  critique: "UI critique, WCAG accessibility audits, CLS fixes, and visual checks",
  typecolor: "Font pairing, typographic scale, palettes, dark mode, and contrast",
  brand: "Brand identity systems, logo concepts, and visual guidelines",
  print: "Posters, ad creatives, cards, social visuals, and print layouts",
  image: "Illustration styles, generative art, SVG graphics, and image prompting",
  spatial: "Three.js, WebGL, Blender 3D modeling, shaders, and spatial visuals",
  dataviz: "Charts, KPI dashboards, infographics, and architecture diagrams",
  tools: "Figma, Stitch, Penpot, Excalidraw bridges and interactive prototypes",
  video_explainer: "Short narrated explainers, technical breakdowns, and animated walkthroughs",
  video_promo: "Product launches, brand films, and multi-style motion graphics",
  video_vfx: "Titles, particle transitions, 3D globes, map flyovers, and keying",
  video_engine: "Code-driven video frameworks like Hyperframes, Remotion, and MoviePy",
  video_edit: "Conversational rough cuts, silence removal, FFmpeg, and editor automation",
  video_storyboard: "Continuity storyboards, character sheets, and keyframe prompts",
  video_audio: "Film sound design, Foley, music scoring, AI SFX, and timed captions",
  video_code: "Code-rendered motion pieces with Remotion, Canvas/WebGL, and Manim",
  slides_deck: "Native PowerPoint (.pptx) generation and executive/academic decks",
  slides_web: "Slidev, HTML/CSS decks, and Markdown-driven interactive slides",
  office_docs: "PDF review, Word/Excel formatting, spreadsheet formulas, and office docs",
  copy_office: "Naming, UI copy, messaging, and office document layouts",
  copy_brand: "Brand voice, UX microcopy, slogans, naming, and release notes",
  copy_content: "Long-form narrative, business storytelling, and spoken scripts",
  writing_humanize: "Remove AI clichés, front-load conclusions, and sharpen prose",
  writing_docs: "READMEs, API docs, ADRs, RFCs, and changelogs",
  writing_pkm: "Obsidian/Markdown vaults, structured book breakdowns, and note systems",
  dec_grill: "Multi-turn recursive questioning and decision trees before building",
  dec_mental: "Mental models, trade-off frameworks, and structured retrospectives",
  dec_spec: "Turn vague ideas into crisp PRDs, acceptance criteria, and slices",
  dec_plan: "Multi-step planning, file-backed progress boards, and handoffs",
  game_engine: "Godot, Unity, Unreal, and Three.js game architecture and animation",
  game_systems: "FSMs, behavior trees, A* pathfinding, steering, and core loops",
  game_feel_shader: "Hit-stop, screen shake, squash-and-stretch, and 2D/3D shaders",
  game_assets_3d: "Style bibles, sprites/tilesets, Blender/GLB pipelines, and 3D rigging",
  game_ui: "Responsive game HUDs, safe areas, focus navigation, and menu stacks",
  eng_arch: "Domain modeling, code graphs, refactoring, and clean API boundaries",
  eng_git: "Clean commits, git worktrees, PR workflows, CI fixes, and monorepos",
  eng_frontend: "React, Next.js, TypeScript patterns, and Web performance engineering",
  eng_mobile: "Flutter, Expo, React Native, and Kotlin mobile app architecture",
  eng_backend: "Backend frameworks, GraphQL, ORM/SQL patterns, and API services",
  eng_review: "PR reviews, bug hunting, simplification, and code-level security gates",
  eng_test_debug: "TDD, systematic debugging, Playwright, and browser E2E verification",
  eng_agent_dev: "Skill discovery/authoring, MCP servers, token tuning, and coding agents",
  coding: "Software engineering, refactoring, testing, and architecture",
  data: "Data analysis, metrics modeling, and data engineering",
  workflow: "Multi-step orchestration, planning, and engineering workflows",
  writing: "Technical docs, copywriting, and content craft",
  automation: "CLI automation and cross-tool scripting",
  other: "Other uncategorized skills",
};
export const TOPOLOGY_LABEL_EN = { router: "Router", pipeline: "Pipeline", filter: "Filter Stack", loop: "Verification Loop" };
export const TOPOLOGY_SHORT_EN = { router: "Router", pipeline: "Pipeline", filter: "Filter", loop: "Loop" };
export const TOPOLOGY_DESC_EN = {
  router: "Classifies the request first and dispatches to the matching branch",
  pipeline: "Runs ordered stages where each step feeds the next",
  filter: "Checks and rewrites output against a structured rule checklist",
  loop: "Generates, verifies, and retries until quality gates pass",
};
export const SETUP_LABEL_EN = { zero_dep: "Zero-Dep", local_script: "Local Script", script_or_browser: "Browser / Engine", external_service: "External Service" };
export const SETUP_DESC_EN = {
  zero_dep: "Pure prompt rules: no local scripts, browsers, or external APIs required",
  local_script: "Ships local scripts requiring a runtime such as Node.js or Python",
  script_or_browser: "Uses a local headless browser (Chrome/Edge) or local document/media engine",
  external_service: "Requires external APIs, MCP servers, or specific host capabilities",
};
export const TOKEN_LABEL_EN = { light: "Light", medium: "Med", heavy: "Heavy" };
export const RIGOR_LABEL_EN = { principles_only: "Principles", structured_rules: "Hard Rules", script_checked: "Script-Checked", verified_loop: "Verified Loop" };
export const SOURCE_LABEL_EN = {
  skills_sh: "skills.sh (find-skills)",
  github_search: "GitHub Search",
  org_repos: "Official Flagships",
  design_skills: "design-skills Curated",
  video_curated: "Video Curated",
  official_self: "PaintSkills Core",
};
export const SOURCE_SHORT_EN = {
  skills_sh: "skills.sh",
  github_search: "GitHub Search",
  org_repos: "Official Repos",
  design_skills: "design-skills",
  video_curated: "Video Curated",
  official_self: "PaintSkills",
};
export const SOURCE_DESC_EN = {
  skills_sh: "Discovered via skills.sh open leaderboards and npx skills find across all 7 domains",
  github_search: "Discovered via GitHub Search API (≥ 500 ★ and verified SKILL.md structure)",
  org_repos: "Scanned directly from official open-source multi-skill flagship repositories",
  design_skills: "Curated from open design-skills listings (≥ 500 ★, deduplicated)",
  video_curated: "Curated open-source AI video repositories",
  official_self: "PaintSkills engine & self-describing interactive guide",
};
export const SORT_LABEL_EN = {
  default: "Default Order",
  starsDesc: "Stars High→Low",
  starsAsc: "Stars Low→High",
  installsDesc: "Installs High→Low",
  updatedDesc: "Recently Updated",
  tokensAsc: "Tokens Light→Heavy",
  tokensDesc: "Tokens Heavy→Light",
  rulesDesc: "Most Rules",
  zeroFirst: "Zero-Dep First",
};
const THEME_NAME_EN = { paper: "Paper", archify: "Dark", blueprint: "Blueprint", swiss: "Swiss" };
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
      labelEn: str(typeof item === "object" ? item?.labelEn : "") || pick(DOMAIN_LABEL_EN, id) || id,
      desc: str(typeof item === "object" ? item?.desc : ""),
      descEn: str(typeof item === "object" ? item?.descEn : ""),
      count: counts[id] || 0,
    });
  }
  for (const id of Object.keys(DOMAIN_LABEL)) {
    if (counts[id] && !seen.has(id)) {
      seen.add(id);
      out.push({ id, label: DOMAIN_LABEL[id], labelEn: pick(DOMAIN_LABEL_EN, id) || id, desc: "", descEn: "", count: counts[id] });
    }
  }
  for (const id of Object.keys(counts)) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push({ id, label: pick(DOMAIN_LABEL, id) || id, labelEn: pick(DOMAIN_LABEL_EN, id) || id, desc: "", descEn: "", count: counts[id] });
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
body.gh{--gh-m:"JetBrains Mono","Cascadia Mono",Consolas,ui-monospace,Menlo,monospace}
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
.gh-header-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.gh-themes{display:flex;align-items:center;gap:4px;flex-wrap:wrap;padding:3px;border:var(--border-w) solid var(--border);border-radius:var(--radius-sm);background:var(--bg-subtle)}
.gh-theme{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:calc(var(--radius-sm) - 1px);font-size:11.5px;font-weight:600;color:var(--ink-2);white-space:nowrap;transition:color 0.15s,background-color 0.15s}
.gh-theme:not(.is-on):hover{color:var(--ink-1)}
.gh-theme.is-on{background:var(--ink-1);color:var(--bg-surface)}
.gh-prefs{display:inline-flex;align-items:center;gap:3px;padding:3px;border:var(--border-w) solid var(--border);border-radius:var(--radius-sm);background:var(--bg-subtle)}
.gh-pref-btn{display:inline-flex;align-items:center;justify-content:center;gap:3px;height:24px;padding:0 7px;border:1px solid transparent;border-radius:calc(var(--radius-sm) - 1px);background:transparent;color:var(--ink-3);font-size:11px;font-weight:600;line-height:1;cursor:pointer;white-space:nowrap;transition:color 0.14s,background-color 0.14s,border-color 0.14s}
.gh-pref-btn:hover{color:var(--ink-1);background:var(--bg-surface)}
.gh-newtab-btn{width:26px;padding:0}
.gh-newtab-btn.is-on{color:var(--accent-ink);background:var(--accent-soft);border-color:var(--accent-border)}
.gh-lang-btn{font-family:var(--gh-m);letter-spacing:0.01em}
.gh-lang-btn .gh-lang-sep{opacity:0.4;margin:0 1px}
.gh-lang-btn[data-lang="zh"] .gh-lang-zh,.gh-lang-btn[data-lang="en"] .gh-lang-en{color:var(--ink-1);font-weight:800}
.gh-lang-btn[data-lang="zh"] .gh-lang-en,.gh-lang-btn[data-lang="en"] .gh-lang-zh{color:var(--ink-3);font-weight:500}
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
.gh-controls-row.gh-controls-filters{height:37px;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;scrollbar-width:none}
.gh-controls-filters::-webkit-scrollbar{display:none}
.gh-controls-filters .gh-selects{flex:1 1 auto;min-width:0;flex-wrap:nowrap}
.gh-controls-filters .gh-sel-wrap{flex:0 1 auto;min-width:72px}
.gh-controls-filters .gh-sel-wrap>span{flex:0 0 auto;white-space:nowrap}
.gh-controls-filters .gh-sel{flex:0 1 auto;min-width:0;max-width:100%;text-overflow:ellipsis}
#ghRepoSelect{max-width:175px}
.gh-controls-filters .gh-tools{flex:0 0 auto;min-width:0;flex-wrap:nowrap}
.gh-controls-filters .gh-tools .gh-sel-wrap{flex:0 1 auto;min-width:72px}
@media(max-width:860px){
.gh-controls-filters .gh-sel-wrap>span{display:none}
.gh-controls-filters .gh-selects{flex:0 0 auto}
.gh-controls-filters .gh-sel-wrap{flex:0 0 auto;min-width:72px}
.gh-controls-filters .gh-sel{width:72px}
.gh-controls-filters .gh-tools .gh-sel{width:96px}
}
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
.gh-flagship{display:inline-flex;align-items:center;gap:3px;padding:1px 6px;border-radius:999px;background:var(--accent-soft);border:1px solid var(--accent-border);color:var(--accent-ink);font-size:10.5px;font-weight:800;white-space:nowrap}
.gh-repo-pill{display:inline-flex;align-items:center;gap:5px;padding:2px 7px;border-radius:var(--radius-sm);border:1px solid var(--border);background:var(--bg-subtle);color:var(--ink-2);font-family:var(--gh-m);font-size:11px;font-weight:600;white-space:nowrap;cursor:pointer;transition:border-color 0.14s,background-color 0.14s,color 0.14s}
.gh-repo-pill:hover{border-color:var(--accent-border);background:var(--accent-soft);color:var(--accent-ink)}
.gh-repo-dot{width:7px;height:7px;border-radius:50%;flex:none;display:inline-block}
.gh-try-btn{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border:1px solid var(--accent-border);border-radius:var(--radius-sm);background:var(--accent-soft);color:var(--accent-ink);font-size:11.5px;font-weight:700;white-space:nowrap;cursor:pointer;transition:background-color 0.14s,color 0.14s,border-color 0.14s}
.gh-try-btn:hover{background:var(--accent);border-color:var(--accent);color:var(--bg-surface)}
.gh-try-btn.is-done{background:var(--ok,var(--accent));border-color:var(--ok,var(--accent));color:var(--bg-surface)}
.gh-repo-banner{margin:0 0 12px;padding:13px 16px;border:1.5px solid var(--accent-border);border-left:4px solid var(--accent);border-radius:var(--radius-card);background:var(--bg-surface);box-shadow:var(--shadow-card);display:flex;flex-direction:column;gap:8px;scroll-margin-top:72px}
.gh-repo-banner[hidden]{display:none}
.gh-rb-head{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap}
.gh-rb-title{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.gh-rb-title h3{margin:0;font-size:14.5px;font-weight:800;color:var(--ink-1)}
.gh-rb-slug{font-family:var(--gh-m);font-size:12px;color:var(--ink-3)}
.gh-rb-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.gh-rb-desc{margin:0;font-size:12.5px;line-height:1.6;color:var(--ink-2)}
.gh-rb-more{font-size:11.5px;color:var(--ink-3);line-height:1.55}
.gh-wb-col{padding:13px 15px;border:1px solid var(--border);border-left:3px solid var(--accent);border-radius:var(--radius-card);background:var(--bg-subtle);display:flex;flex-direction:column;gap:8px}
.gh-wb-col-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.gh-wb-col-sibs{display:flex;flex-wrap:wrap;gap:6px}
.gh-wb-sib{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-surface);color:var(--ink-1);font-family:var(--gh-m);font-size:11.5px;cursor:pointer;transition:border-color 0.14s,color 0.14s}
.gh-wb-sib:hover{border-color:var(--accent);color:var(--accent-ink)}
.gh-wb-sib.is-self{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-ink);font-weight:700}
.gh-wb-sib.is-cat{border-style:dashed;color:var(--ink-2)}
.gh-list.gh-as-collections{display:flex;flex-direction:column;gap:14px}
.gh-col-card{list-style:none;border:var(--border-w) solid var(--border);border-radius:var(--radius-card);background:var(--bg-surface);box-shadow:var(--shadow-card);padding:15px 18px;display:flex;flex-direction:column;gap:10px;scroll-margin-top:72px}
.gh-col-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-bottom:9px;border-bottom:1px solid var(--border)}
.gh-col-title-wrap{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.gh-col-title{margin:0;font-size:15.5px;font-weight:800;color:var(--ink-1)}
.gh-col-repo{font-family:var(--gh-m);font-size:12px;color:var(--ink-3)}
.gh-col-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.gh-col-desc{margin:0;font-size:13px;line-height:1.6;color:var(--ink-2)}
.gh-col-items{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:8px}
.gh-col-item{padding:9px 11px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-subtle);display:flex;flex-direction:column;gap:5px;min-width:0}
.gh-col-item.is-cat{border-style:dashed}
.gh-col-item.is-flagship{border-color:var(--accent-border);background:var(--bg-surface)}
.gh-col-itop{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.gh-col-iname{font-family:var(--gh-m);font-size:12.5px;font-weight:700;color:var(--ink-1)}
.gh-col-iname:hover{color:var(--accent-ink)}
.gh-col-isub{margin:0;font-size:11.5px;line-height:1.5;color:var(--ink-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.gh-col-ifoot{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:4px}
.gh-col-more{font-size:11.5px;color:var(--ink-3);line-height:1.55;padding-top:6px;border-top:1px dashed var(--border)}
.gh-col-standalone{list-style:none;border:1px dashed var(--border-strong);border-radius:var(--radius-card);background:var(--bg-subtle);padding:13px 16px}
.gh-col-standalone summary{cursor:pointer;font-size:13px;font-weight:700;color:var(--ink-1)}
.gh-col-standalone-grid{margin-top:10px;display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px}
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
var NEW_TAB_KEY = L.newTabKey || "paintskills_detail_new_tab";
var LANG_KEY = L.langKey || "paintskills_gallery_lang";
var PAGE_LANG_KEY = "paintskills_page_lang";
var DEF_VIEW = (typeof DEFAULT_VIEW === "string" && (DEFAULT_VIEW === "workbench" || DEFAULT_VIEW === "list" || DEFAULT_VIEW === "cards" || DEFAULT_VIEW === "table" || DEFAULT_VIEW === "collections")) ? DEFAULT_VIEW : "list";
var state = { q: "", domain: "all", cat: "all", has: "all", arch: "all", topo: "all", source: "all", repo: "all", starMin: 0, sort: "default", view: DEF_VIEW, selected: "", scenario: "", newTab: Boolean(L.detailNewTabDefault), lang: "zh" };
var COLS = L.collections || {};
function isEn() { return state.lang === "en"; }
function t(zh, en) { return state.lang === "en" ? en : zh; }
function dict(key) { return (state.lang === "en" && L.en && L.en[key]) ? L.en[key] : (L[key] || {}); }
function detailTarget() { return state.newTab ? ' target="_blank" rel="noopener noreferrer"' : ""; }
var list = document.getElementById("ghList");
var search = document.getElementById("ghSearch");
var count = document.getElementById("ghCount");
var app = document.getElementById("ghApp");
var navToggle = document.getElementById("ghNavToggle");
var starSel = document.getElementById("ghStarSelect");
var archSel = document.getElementById("ghArchSelect");
var topoSel = document.getElementById("ghTopoSelect");
var sourceSel = document.getElementById("ghSourceSelect");
var repoSel = document.getElementById("ghRepoSelect");
var repoBanner = document.getElementById("ghRepoBanner");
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
var repoEntriesMap = Object.create(null);
function repoOf(e) {
if (!e) return "";
if (typeof e.repo === "string" && e.repo.trim()) return e.repo.trim().toLowerCase();
var gh = text(e.gh);
var m = /github\.com\/([^/?#]+\/[^/?#]+)/i.exec(gh);
return m ? m[1].replace(/\.git$/i, "").toLowerCase() : "";
}
ENTRIES.forEach(function (e) {
if (e && e.id != null) entryById[String(e.id)] = e;
var rk = repoOf(e);
if (rk) {
if (!repoEntriesMap[rk]) repoEntriesMap[rk] = [];
repoEntriesMap[rk].push(e);
}
});
function repoColor(rk) {
var pal = ["#8A2E1F", "#1D4ED8", "#0F766E", "#7C3AED", "#B45309", "#BE185D", "#0369A1", "#4D7C0F", "#9333EA", "#C2410C"];
var h = 0, s = String(rk || ""), i;
for (i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) >>> 0;
return pal[h % pal.length];
}
function colInfoOf(rk) {
var meta = (rk && Object.prototype.hasOwnProperty.call(COLS, rk)) ? COLS[rk] : null;
var mem = (rk && repoEntriesMap[rk]) ? repoEntriesMap[rk] : [];
var manuals = mem.filter(isManual).length;
return {
repo: rk,
title: isEn() ? (text(meta && meta.titleEn) || text(meta && meta.title) || rk) : (text(meta && meta.title) || rk),
summary: isEn() ? (text(meta && meta.summaryEn) || text(meta && meta.summary)) : text(meta && meta.summary),
upstreamTotal: text(meta && meta.upstreamTotal),
moreSkills: isEn() && Array.isArray(meta && meta.moreSkillsEn) && meta.moreSkillsEn.length ? meta.moreSkillsEn : (Array.isArray(meta && meta.moreSkills) ? meta.moreSkills : []),
gh: extUrl(meta && meta.gh) || extUrl(mem[0] && mem[0].gh) || ("https:\x2f\x2fgithub.com/" + rk),
stars: num(mem[0] && mem[0].stars),
count: mem.length,
manualCount: manuals,
members: mem,
};
}
function flagshipBadge(e) {
if (!e || !e.isFlagship) return "";
return '<span class="gh-flagship" title="' + esc(t("该合集仓中最常用 / 核心代表技能", "Flagship / most frequently used skill in this collection")) + '">' + t("★ 代表", "★ Core") + "</span>";
}
function repoPillHtml(e) {
var rk = repoOf(e);
var rc = num(e && e.repoSkillCount) || (rk && repoEntriesMap[rk] ? repoEntriesMap[rk].length : 0);
if (!rk || rc < 2) return "";
var info = colInfoOf(rk);
var tip = t("点击只看「" + info.title + "」合集全部 " + rc + " 项技能", 'Click to filter all ' + rc + ' skills in "' + info.title + '"') + (info.summary ? "\n" + info.summary : "");
return '<button type="button" class="gh-repo-pill" data-gh-repo="' + esc(rk) + '" title="' + esc(tip) + '"><span class="gh-repo-dot" style="background:' + repoColor(rk) + '" aria-hidden="true"></span>' + esc(rk) + " · " + rc + t("项", "") + "</button>";
}
function buildTryPrompt(e) {
if (!e) return "";
var u = extUrl(e.url), g = extUrl(e.gh);
var primary = u || g;
if (!primary) return "";
var fallback = g && g !== primary ? g : "";
var nm = text(e.name) || idOf(e) || "Skill";
var sample = text(lv(e, "samplePrompt"));
if (isEn()) {
var srcEn = fallback ? (primary + ", or GitHub: " + fallback) : primary;
return sample
? ('Please fetch and read the open-source Agent Skill "' + nm + '" online (' + srcEn + ') without installing it or modifying my local skill setup. Follow its rules and workflow strictly to complete this task (replace with your own brief if needed): ' + sample)
: ('Please fetch and read the open-source Agent Skill "' + nm + '" online (' + srcEn + ') without installing it or modifying my local skill setup. Follow its rules and workflow strictly for this task: [Paste your specific request here]');
}
var srcZh = fallback ? (primary + "，或 GitHub 源码：" + fallback) : primary;
return sample
? ("请先联网阅读开源 Skill「" + nm + "」的完整说明（" + srcZh + "），无需在本机下载安装，也不要改动我的本地技能配置。读完后严格遵循其中的流程与红线，帮我完成这个任务（可将下方需求替换为你的实际需求）：" + sample)
: ("请先联网阅读开源 Skill「" + nm + "」的完整说明（" + srcZh + "），无需在本机下载安装，也不要改动我的本地技能配置。读完后严格遵循其中的流程与红线，帮我完成下面的任务：【在此替换为你的具体需求】");
}
function tryBtnHtml(e, longLabel) {
var p = buildTryPrompt(e);
if (!p) return "";
var lbl = longLabel ? t("免安装试用 Prompt", "Try Online Prompt") : t("免安装试用", "Try Online");
return '<button type="button" class="gh-try-btn" data-gh-copy="' + esc(p) + '" title="' + esc(t("无需下载安装，直接复制发给 AI 联网按此 Skill 执行：\n", "Try without installing — copy & paste to any web-enabled AI:\n") + p) + '">' + lbl + "</button>";
}
var hideTip = function () {};
var FRAME = '${FRAME}';
var HAS_MIX = ENTRIES.some(function (e) { return e && e.hasManual === false; }) && ENTRIES.some(function (e) { return e && e.hasManual !== false; });
var HAS_STARS = ENTRIES.some(function (e) { return typeof e.stars === "number" && isFinite(e.stars) && e.stars > 0; });
function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
function num(v) { return typeof v === "number" && isFinite(v) ? v : 0; }
function text(v) { return typeof v === "string" ? v.trim() : ""; }
function lv(e, key) {
if (!e) return undefined;
if (isEn() && e.en && typeof e.en === "object" && e.en[key] != null) return e.en[key];
return e[key];
}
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
if (modalTitle) modalTitle.textContent = title || t("效果预览", "Preview");
modalBody.classList.toggle("is-cmp", kind === "cmp");
if (kind === "video") {
modalBody.innerHTML = '<video src="' + esc(src) + '" controls autoplay playsinline></video>';
} else if (kind === "cmp") {
modalBody.innerHTML = src;
} else {
modalBody.innerHTML = '<img src="' + esc(src) + '" alt="' + esc(title || t("预览图", "Preview")) + '">';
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
return '<button type="button" class="gh-cmp-btn' + (on ? " is-on" : "") + '" data-gh-cmp="' + esc(id) + '" aria-pressed="' + (on ? "true" : "false") + '" title="' + esc(t("加入对比篮（最多 4 个并排对比 + 批量安装）", "Add to compare basket (up to 4 side-by-side + batch install)")) + '">' + (on ? t("✓ 已选", "✓ Added") : t("+ 对比", "+ Compare")) + "</button>";
}
function buildBatchInstall(items) {
var lines = [];
items.forEach(function (e) {
var cmd = text(e && e.install);
if (cmd) lines.push(cmd);
else if (extUrl(e && e.gh)) lines.push("# " + text(e.name) + " (manual): " + extUrl(e.gh));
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
b.textContent = on ? t("✓ 已选", "✓ Added") : t("+ 对比", "+ Compare");
});
}
function renderCompareBar() {
if (!cmpBar) return;
var items = cmpIds.map(function (id) { return entryById[id]; }).filter(Boolean);
if (!items.length) { cmpBar.hidden = true; cmpBar.innerHTML = ""; return; }
var batchCmd = buildBatchInstall(items);
cmpBar.hidden = false;
cmpBar.innerHTML =
'<span class="gh-cmp-title">' + t("对比篮 ", "Compare ") + items.length + ' / 4</span>' +
'<div class="gh-cmp-chips">' + items.map(function (e) {
return '<span class="gh-cmp-chip">' + esc(text(e.name)) + '<button type="button" data-gh-cmp-del="' + esc(idOf(e)) + '" aria-label="' + esc(t("移除 ", "Remove ") + text(e.name)) + '">×</button></span>';
}).join("") + '</div>' +
'<div class="gh-cmp-actions">' +
'<button type="button" class="gh-open" data-gh-cmp-open' + (items.length < 2 ? " disabled" : "") + '>' + t("并排对比", "Compare") + ' (' + items.length + ')</button>' +
(batchCmd ? '<button type="button" class="gh-copy-btn" data-gh-copy="' + esc(batchCmd) + '">' + t("复制批量安装", "Copy Batch Install") + ' (' + items.length + ')</button>' : "") +
'<button type="button" class="gh-btn" data-gh-cmp-clear>' + t("清空", "Clear") + '</button></div>';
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
var thead = "<thead><tr><th>" + esc(t("对比维度", "Dimension")) + "</th>" + items.map(function (e) {
var href = isManual(e) ? detail(e) : (extUrl(e.gh) || extUrl(e.url));
var link = href ? '<a href="' + esc(href) + '"' + (isManual(e) ? detailTarget() : ' target="_blank" rel="noopener noreferrer"') + ">" + esc(text(e.name)) + "</a>" : esc(text(e.name));
return '<th><div class="gh-cmp-head">' + link + '<button type="button" class="gh-btn" data-gh-cmp-del="' + esc(idOf(e)) + '">' + t("移除", "Remove") + '</button></div></th>';
}).join("") + "</tr></thead>";
var tbody = "<tbody>" +
row(t("热度 / 安装", "Stars / Installs"), function (e) { return (starBadge(e) || "—") + (text(e.installsText) ? ' <span class="gh-chip gh-chip-info">' + esc(text(e.installsText)) + t(" 安装", " installs") + "</span>" : ""); }) +
row(t("状态 / 领域", "Status / Domain"), function (e) {
var d = label(dict("domain"), e.domain), c = label(dict("cat"), e.category);
return (statusBadge(e) || (isManual(e) ? t("交互说明书", "Interactive Guide") : t("仅目录", "Catalog Only"))) + (d || c ? "<br>" + esc(d && c ? d + " · " + c : (d || c)) : "");
}) +
row(t("原型 / 拓扑", "Archetype / Topology"), function (e) { return (badge(e) || "—") + (topoBadge(e) ? " " + topoBadge(e) : ""); }) +
row(t("规则 / 严谨度", "Rules / Rigor"), function (e) {
var rg = label(dict("rigor"), e.verdict && e.verdict.rigor);
return isManual(e) ? esc(String(num(e.rules)) + t(" 条", " rules") + (rg ? " · " + rg : "")) : t("仅目录未解析", "Catalog only");
}) +
row(t("全量 Token", "Full Tokens"), function (e) {
var tier = label(dict("token"), e.verdict && e.verdict.tokenCost);
return num(e.tokensFull) > 0 ? esc(fmt(num(e.tokensFull)) + (tier ? " (" + tier + ")" : "")) : (esc(tier) || "—");
}) +
row(t("开箱门槛", "Setup Tier"), function (e) {
var su = label(dict("setup"), e.verdict && e.verdict.setup);
var rqArr = lv(e, "setupRequires");
var rq = Array.isArray(rqArr) ? rqArr.filter(Boolean).slice(0, 3) : [];
return (su ? esc(su) : "—") + (rq.length ? "<br><small>" + esc(rq.join(t("；", "; "))) + "</small>" : "");
}) +
row(t("实战 / 模板", "Cases / Presets"), function (e) {
var bits = [];
if (isRealCase(e)) bits.push(num(e.caseCount) + t(" 个真实实战", " live cases"));
else if (isDemoCase(e)) bits.push(num(e.caseCount) + t(" 个旁证示意", " demos"));
if (num(e.presetCount) > 0) bits.push(num(e.presetCount) + t(" 套模板", " presets"));
return bits.length ? esc(bits.join(" · ")) : "—";
}) +
row(t("最近更新", "Updated"), function (e) { return esc(text(e.updatedAt || e.snapshotDate) || "—"); }) +
row(t("一句话亮点", "Highlight"), function (e) { return esc(text(lv(e, "verdictHighlight")) || leadOf(e) || "—"); }) +
row(t("注意事项", "Caveat"), function (e) { return esc(text(lv(e, "verdictCaveat")) || "—"); }) +
row(t("安装与入口", "Actions"), function (e) {
var out = extUrl(e.gh) || extUrl(e.url);
return (isManual(e) ? '<a class="gh-open" href="' + esc(detail(e)) + '"' + detailTarget() + '>' + t("打开说明书 ›", "Open Guide ›") + '</a> ' : "") + tryBtnHtml(e) + " " + copyBtnHtml(e) + (out ? ' <a class="gh-open gh-open-ext" href="' + esc(out) + '" target="_blank" rel="noopener noreferrer">' + t("仓库 ↗", "Repo ↗") + '</a>' : "");
}) +
"</tbody>";
var batchCmd = buildBatchInstall(items);
var batchHtml = batchCmd ? '<div class="gh-cmp-batch"><div class="gh-cmp-batch-head"><span>' + t("一键批量安装所选 " + items.length + " 个技能", "Batch install " + items.length + " selected skills") + '</span><button type="button" class="gh-copy-btn" data-gh-copy="' + esc(batchCmd) + '">' + t("复制全部安装命令", "Copy All Commands") + '</button></div><pre>' + esc(batchCmd) + "</pre></div>" : "";
openModal("cmp", '<div style="overflow-x:auto"><table class="gh-cmp-table">' + thead + tbody + "</table></div>" + batchHtml, t("技能并排对比（" + items.length + " 项）", "Side-by-Side Comparison (" + items.length + ")"));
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
function withLangHash(href) {
var s = typeof href === "string" ? href : "";
if (!/^\.\/[^#]*index\.html(?:[?#]|$)/.test(s)) return s;
var hi = s.indexOf("#"), base = hi >= 0 ? s.slice(0, hi) : s, hash = hi >= 0 ? s.slice(hi + 1) : "";
var parts = hash ? hash.split("&").filter(function (p) { return p && !/^lang=/i.test(p); }) : [];
if (state.lang === "en") parts.push("lang=en");
return parts.length ? base + "#" + parts.join("&") : base;
}
function detail(e, hash) { return withLangHash("./" + encodeURIComponent(idOf(e)) + "/index.html" + (hash || "")); }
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
return '<span class="gh-star gh-star-shared" title="' + esc(t("多技能合集仓总 Stars：" + fmt(e.stars) + "\n说明：同仓库共收录 " + rc + " 个技能共享此仓星（GitHub 仅统计整仓总星数，不单独统计单个子技能星数），请结合单技能安装量判断", "Monorepo total GitHub Stars: " + fmt(e.stars) + "\nShared across " + rc + " skills in this repo; compare with per-skill installs")) + '">' + t("合集仓 ★ ", "Monorepo ★ ") + esc(s) + "</span>";
}
return '<span class="gh-star" title="' + esc(t("独立仓库 GitHub Stars：" + fmt(e.stars) + "（当前仅收录此仓库中的这 1 个技能）", "Single-skill repo GitHub Stars: " + fmt(e.stars))) + '">★ ' + esc(s) + "</span>";
}
function sourceBadge(e) {
var arr = Array.isArray(e && e.sources) ? e.sources.filter(function (k) { return typeof k === "string" && Object.prototype.hasOwnProperty.call(L.source || {}, k); }) : [];
if (!arr.length) return "";
var shortNames = arr.map(function (k) { return label(dict("sourceShort"), k) || label(dict("source"), k); });
var fullTip = arr.map(function (k) {
var nm = label(dict("source"), k), ds = label(dict("sourceDesc"), k);
return nm + (ds ? t("：", ": ") + ds : "");
}).join("\n");
return '<span class="gh-chip gh-chip-info" title="' + esc(t("搜索与收录来源\n", "Discovery sources\n") + fullTip) + '">' + t("来源：", "Source: ") + esc(shortNames.slice(0, 2).join(" + ") + (shortNames.length > 2 ? t(" 等" + shortNames.length + "处", " +" + (shortNames.length - 2)) : "")) + "</span>";
}
function statusBadge(e) {
if (!HAS_MIX) return "";
if (!isManual(e)) return '<span class="gh-status gh-status-cat" title="' + esc(t("仅保留目录索引与安装命令，尚未制作本地交互说明书；点击右侧前往 GitHub 仓库查看", "Catalog index & install command only; click GitHub to view repository")) + '">' + t("仅目录 · 无详情页", "Catalog Only") + "</span>";
var tier = text(e && e.evidenceTier);
var suffix = tier === "live_tested" ? t(" · 实测存证", " · Live Tested") : tier === "source_verified" ? t(" · 原文核验", " · Verified") : "";
var tip = tier === "live_tested"
? t("已编译 PaintSkills 交互说明书，含原文校验与实战案例", "Compiled PaintSkills interactive guide with source checks & live cases")
: t("已编译 PaintSkills 交互说明书（流程画布与规则册已核验原文，暂未附实战案例）", "Compiled PaintSkills interactive guide (verified flow & rules; no live case attached)");
return '<span class="gh-status gh-status-manual" title="' + esc(tip) + '">' + t("交互说明书", "Guide") + suffix + "</span>";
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
var topo = topoSvg(e.topology), full = label(dict("topo"), e.topology);
if (!topo || !full) return "";
var shortLbl = label(dict("topoShort"), e.topology) || full;
var desc = label(dict("topoDesc"), e.topology);
var tip = t("执行结构：", "Topology: ") + full + (desc ? " — " + desc : "");
return '<span class="gh-topo" role="img" aria-label="' + esc(t("拓扑：", "Topology: ") + full) + '" title="' + esc(tip) + '">' + topo + "<span>" + esc(shortLbl) + "</span></span>";
}
function badge(e) {
var tName = label(dict("arch"), e.archetype);
if (!tName) return "";
var desc = label(dict("archDesc"), e.archetype);
var tip = t("PaintSkills 能力原型 · ", "Archetype · ") + tName + (desc ? t("：", ": ") + desc : "");
return '<span class="gh-badge" title="' + esc(tip) + '">' + esc(tName) + "</span>";
}
function setupTitle(e, setupKey) {
var base = label(dict("setupDesc"), setupKey);
var reqsArr = lv(e, "setupRequires");
var reqs = Array.isArray(reqsArr) ? reqsArr.filter(function (x) { return typeof x === "string" && x.trim(); }) : [];
if (reqs.length) return (base ? base + t("\n具体要求：", "\nRequires: ") : t("运行要求：", "Requires: ")) + reqs.join(t("；", "; "));
return base;
}
function leadOf(e) { return text(lv(e, "lead")) || text(lv(e, "summary")) || text(lv(e, "tagline")); }
function hlHtml(e, extra) {
var hl = lv(e, "verdictHighlight");
return typeof hl === "string" && hl ? '<p class="gh-hl' + (extra || "") + '"><span class="gh-hl-mark" aria-hidden="true"></span><span class="gh-sr-only">' + t("亮点：", "Highlight: ") + '</span><span class="gh-hl-text">' + esc(hl) + "</span></p>" : "";
}
function whyHtml(e) {
var shown, hits = [];
if (!state.q) return "";
shown = [text(e.name), leadOf(e), text(lv(e, "verdictHighlight")), label(dict("arch"), e.archetype)].join("\n").toLowerCase();
state.q.split(/\s+/).forEach(function (term) {
var where = [];
var fromList = function (arr, kind) {
if (!Array.isArray(arr)) return;
for (var i = 0; i < arr.length; i++) if (typeof arr[i] === "string" && arr[i].toLowerCase().indexOf(term) >= 0) { where.push(kind + t("「" + arr[i] + "」", ' "' + arr[i] + '"')); break; }
};
if (!term || shown.indexOf(term) >= 0 || hits.length >= 2) return;
fromList(lv(e, "tags"), t("标签", "Tag"));
fromList(lv(e, "caseTags"), t("实战标签", "Case tag"));
fromList(lv(e, "ruleHighlights"), t("规则", "Rule"));
[["cat", e.category, t("分类", "Category")], ["topo", e.topology, t("拓扑", "Topology")]].forEach(function (x) {
var l = label(dict(x[0]), x[1]);
var lZh = label(L[x[0]] || {}, x[1]);
if (l.toLowerCase().indexOf(term) >= 0 || lZh.toLowerCase().indexOf(term) >= 0) where.push(x[2] + t("「" + l + "」", ' "' + l + '"'));
});
if (text(e.slug).toLowerCase().indexOf(term) >= 0) where.push(t("标识「" + text(e.slug) + "」", 'Slug "' + text(e.slug) + '"'));
if (where.length) hits.push(where[0]);
});
return hits.length ? '<p class="gh-why"><span class="gh-sr-only">' + t("匹配：", "Match: ") + '</span>' + esc(hits.join(" · ")) + "</p>" : "";
}
function isRealCase(e) { return Boolean(e && e.hasLiveCase && num(e.caseCount) > 0 && e.evidenceTier !== "source_verified"); }
function isDemoCase(e) { return Boolean(e && e.hasLiveCase && num(e.caseCount) > 0 && e.evidenceTier === "source_verified"); }
function chipsHtml(e, plain) {
var s = "", v = e.verdict || {}, tier = label(dict("token"), v.tokenCost), setup = label(dict("setup"), v.setup), rank = num(L.rank[v.tokenCost]), i, dt = detailTarget();
if (isManual(e)) {
if (isRealCase(e)) s += plain ? '<span class="gh-chip">' + t("含 " + num(e.caseCount) + " 个实战", num(e.caseCount) + " Live Cases") + "</span>" : '<a class="gh-chip" href="' + esc(detail(e, "#tab=case")) + '"' + dt + '>' + t("含 " + num(e.caseCount) + " 个实战", num(e.caseCount) + " Live Cases") + "</a>";
else if (isDemoCase(e)) s += plain ? '<span class="gh-chip gh-chip-info" title="' + esc(t("旁证或静态示意：因缺少外部 API/MCP/运行环境，未能完整端到端真跑，页内已如实标明边界", "Illustrative demo: external API/MCP/runtime unavailable; boundaries disclosed inside")) + '">' + t("含 " + num(e.caseCount) + " 个旁证示意", num(e.caseCount) + " Demo") + "</span>" : '<a class="gh-chip gh-chip-info" href="' + esc(detail(e, "#tab=case")) + '"' + dt + ' title="' + esc(t("旁证或静态示意：因缺少外部 API/MCP/运行环境，未能完整端到端真跑，页内已如实标明边界", "Illustrative demo: external API/MCP/runtime unavailable; boundaries disclosed inside")) + '">' + t("含 " + num(e.caseCount) + " 个旁证示意", num(e.caseCount) + " Demo") + "</a>";
if (num(e.presetCount) > 0) s += plain ? '<span class="gh-chip">' + num(e.presetCount) + t(" 套模板", " Presets") + "</span>" : '<a class="gh-chip" href="' + esc(templates(e)) + '"' + dt + '>' + num(e.presetCount) + t(" 套模板", " Presets") + "</a>";
if (num(e.variantCount) > 0) s += '<span class="gh-chip gh-chip-info" title="' + esc(t("同源衍生分支与上游原版：详情页已折叠收录 " + num(e.variantCount) + " 条分支或原版说明", "Includes " + num(e.variantCount) + " folded fork / upstream entries inside")) + '">' + t("含 " + num(e.variantCount) + " 分支/原版", num(e.variantCount) + " Variants") + "</span>";
if (tier) {
s += '<span class="gh-chip"><span class="gh-sr-only">' + t("Token 量级：", "Tokens: ") + '</span><span class="gh-meter" aria-hidden="true">';
for (i = 1; i <= 3; i++) s += '<i class="' + (i <= rank ? "is-on" : "") + '"></i>';
s += "</span>" + esc(tier) + "</span>";
} else if (num(e.tokensFull) > 0) {
s += '<span class="gh-chip">' + t("全量 ", "Full ") + fmt(num(e.tokensFull)) + " tok</span>";
}
if (setup) {
var sTip = setupTitle(e, v.setup);
s += '<span class="gh-chip gh-chip-info"' + (sTip ? ' title="' + esc(sTip) + '"' : "") + ">" + esc(setup) + "</span>";
}
if ((state.sort === "installsDesc" || num(e.repoSkillCount) > 1) && text(e.installsText)) {
s += '<span class="gh-chip gh-chip-info" title="' + esc(t("单技能安装量遥测（来自 skills.sh，可与合集仓共享星数对照参考）", "Per-skill install telemetry from skills.sh")) + '">' + esc(text(e.installsText)) + t(" 安装", " installs") + "</span>";
}
s += sourceBadge(e);
} else {
if (text(e.installsText)) s += '<span class="gh-chip gh-chip-info" title="' + esc(t("安装量遥测：来自 skills.sh 匿名遥测，易受刷量影响，请结合 Stars 与源码核验判断", "Anonymous install telemetry from skills.sh; evaluate alongside GitHub Stars")) + '">' + esc(text(e.installsText)) + t(" 安装", " installs") + "</span>";
s += sourceBadge(e);
var catLbl = label(dict("cat"), e.category);
if (catLbl && state.cat === "all") s += '<span class="gh-chip">' + esc(catLbl) + "</span>";
var tagList = lv(e, "tags");
if (Array.isArray(tagList)) {
for (i = 0; i < Math.min(2, tagList.length); i++) {
if (typeof tagList[i] === "string" && tagList[i].trim()) s += '<span class="gh-chip">' + esc(tagList[i].trim()) + "</span>";
}
}
}
return s;
}
function copyBtnHtml(e) {
var cmd = text(e && e.install);
return cmd ? '<button type="button" class="gh-copy-btn" data-gh-copy="' + esc(cmd) + '" title="' + esc(cmd) + '">' + t("复制安装", "Copy Install") + "</button>" : "";
}
function rowHtml(e) {
var manual = isManual(e), lead = leadOf(e), dt = detailTarget(), rp = repoPillHtml(e);
if (manual) {
var d = detail(e);
return '<li class="gh-row" data-gh-href="' + esc(d) + '">' +
'<div class="gh-row-head"><a class="gh-row-name" href="' + esc(d) + '"' + dt + '>' + esc(text(e.name)) + "</a>" + flagshipBadge(e) + badge(e) + statusBadge(e) + starBadge(e) + (rp || slugNote(e)) + "</div>" +
'<div class="gh-row-text">' + (lead ? '<p class="gh-lead">' + esc(lead) + "</p>" : "") + hlHtml(e) + whyHtml(e) + "</div>" +
'<div class="gh-row-metrics">' + chipsHtml(e) + topoBadge(e) + "</div>" +
'<div class="gh-row-end">' + tryBtnHtml(e) + cmpBtnHtml(e) + '<a class="gh-open" href="' + esc(d) + '"' + dt + '>' + t("打开说明书", "Open Guide") + '<span aria-hidden="true"> ›</span></a></div></li>';
}
var out = extUrl(e.gh) || extUrl(e.url);
var outLabel = extUrl(e.gh) ? t("去 GitHub ↗", "GitHub ↗") : t("外部链接 ↗", "External ↗");
var nameHtml = out
? '<a class="gh-row-name" href="' + esc(out) + '" target="_blank" rel="noopener noreferrer">' + esc(text(e.name)) + "</a>"
: '<span class="gh-row-name">' + esc(text(e.name)) + "</span>";
return '<li class="gh-row gh-row-cat"' + (out ? ' data-gh-ext="' + esc(out) + '"' : "") + ">" +
'<div class="gh-row-head">' + nameHtml + flagshipBadge(e) + statusBadge(e) + starBadge(e) + (rp || slugNote(e)) + "</div>" +
'<div class="gh-row-text">' + (lead ? '<p class="gh-lead">' + esc(lead) + "</p>" : "") + whyHtml(e) + "</div>" +
'<div class="gh-row-metrics">' + chipsHtml(e) + "</div>" +
'<div class="gh-row-end">' + tryBtnHtml(e) + cmpBtnHtml(e) + copyBtnHtml(e) + (out ? '<a class="gh-open gh-open-ext" href="' + esc(out) + '" target="_blank" rel="noopener noreferrer">' + outLabel + "</a>" : "") + "</div></li>";
}
function cardHtml(e) {
var manual = isManual(e), lead = leadOf(e), dt = detailTarget(), rp = repoPillHtml(e);
if (manual) {
var d = detail(e), cover = coverOf(e);
return '<li class="gh-card" data-gh-href="' + esc(d) + '">' +
(cover ? '<a class="gh-card-art" href="' + esc(d) + '"' + dt + ' tabindex="-1" aria-hidden="true">' + FRAME.replace("gh-frame", "gh-frame gh-frame-card") + '<img src="' + esc(cover) + '" alt="" loading="lazy" decoding="async"></a>' : "") +
'<div class="gh-card-body"><div class="gh-card-head"><a class="gh-card-name" href="' + esc(d) + '"' + dt + '>' + esc(text(e.name)) + "</a>" + flagshipBadge(e) + badge(e) + statusBadge(e) + starBadge(e) + rp + "</div>" +
(lead ? '<p class="gh-lead">' + esc(lead) + "</p>" : "") + hlHtml(e) + whyHtml(e) +
'<div class="gh-card-chips">' + chipsHtml(e) + "</div>" +
'<div class="gh-card-foot">' + topoBadge(e) + '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">' + tryBtnHtml(e) + cmpBtnHtml(e) + '<a class="gh-open" href="' + esc(d) + '"' + dt + '>' + t("打开说明书", "Open Guide") + '<span aria-hidden="true"> ›</span></a></div></div></div></li>';
}
var out = extUrl(e.gh) || extUrl(e.url);
var outLabel = extUrl(e.gh) ? t("去 GitHub ↗", "GitHub ↗") : t("外部链接 ↗", "External ↗");
var nameHtml = out
? '<a class="gh-card-name" href="' + esc(out) + '" target="_blank" rel="noopener noreferrer">' + esc(text(e.name)) + "</a>"
: '<span class="gh-card-name">' + esc(text(e.name)) + "</span>";
return '<li class="gh-card gh-card-cat"' + (out ? ' data-gh-ext="' + esc(out) + '"' : "") + ">" +
'<div class="gh-card-body"><div class="gh-card-head">' + nameHtml + flagshipBadge(e) + statusBadge(e) + starBadge(e) + rp + "</div>" +
(lead ? '<p class="gh-lead">' + esc(lead) + "</p>" : "") + whyHtml(e) +
'<div class="gh-card-chips">' + chipsHtml(e) + "</div>" +
'<div class="gh-card-foot">' + tryBtnHtml(e) + cmpBtnHtml(e) + copyBtnHtml(e) + (out ? '<a class="gh-open gh-open-ext" href="' + esc(out) + '" target="_blank" rel="noopener noreferrer">' + outLabel + "</a>" : "") + "</div></div></li>";
}
function tableHtml(items) {
var dt = detailTarget();
var rows = items.map(function (e) {
var manual = isManual(e);
var d = manual ? detail(e) : (extUrl(e.gh) || extUrl(e.url));
var v = e.verdict || {}, tier = label(dict("token"), v.tokenCost), setup = label(dict("setup"), v.setup), rigor = label(dict("rigor"), v.rigor);
var tokTxt = manual ? (num(e.tokensFull) > 0 ? fmt(num(e.tokensFull)) + (tier ? " (" + tier + ")" : "") : (tier || "—")) : (text(e.installsText) ? text(e.installsText) + t(" 安装", " inst") : "—");
var extras = tryBtnHtml(e) + cmpBtnHtml(e);
if (manual) {
if (isRealCase(e)) extras += '<a class="gh-chip" href="' + esc(detail(e, "#tab=case")) + '"' + dt + '>' + num(e.caseCount) + t(" 实战", " Cases") + "</a>";
else if (isDemoCase(e)) extras += '<a class="gh-chip gh-chip-info" href="' + esc(detail(e, "#tab=case")) + '"' + dt + ' title="' + esc(t("旁证或静态示意（未完整跑通外部依赖）", "Illustrative demo")) + '">' + num(e.caseCount) + t(" 示意", " Demo") + "</a>";
if (num(e.presetCount) > 0) extras += '<a class="gh-chip" href="' + esc(templates(e)) + '"' + dt + '>' + num(e.presetCount) + t(" 模板", " Presets") + "</a>";
extras += '<a class="gh-open" href="' + esc(d) + '"' + dt + '>' + t("说明书 ›", "Guide ›") + "</a>";
} else {
extras += copyBtnHtml(e);
if (d) extras += '<a class="gh-open gh-open-ext" href="' + esc(d) + '" target="_blank" rel="noopener noreferrer">GitHub ↗</a>';
}
var domLbl = label(dict("domain"), e.domain), catLbl = label(dict("cat"), e.category);
var fieldTxt = domLbl && catLbl ? domLbl + " · " + catLbl : (domLbl || catLbl || "—");
var repoTxt = text(e.slug).indexOf("@") > 0 ? text(e.slug).slice(0, text(e.slug).indexOf("@")) : "";
var rp = repoPillHtml(e);
var nameCell = manual
? '<a href="' + esc(d) + '"' + dt + '>' + esc(text(e.name)) + "</a>"
: (d ? '<a href="' + esc(d) + '" target="_blank" rel="noopener noreferrer">' + esc(text(e.name)) + " ↗</a>" : esc(text(e.name)));
var setupTip = setup ? setupTitle(e, v.setup) : "";
return "<tr" + (manual ? ' data-gh-href="' + esc(d) + '"' : ' class="gh-tr-cat"' + (d ? ' data-gh-ext="' + esc(d) + '"' : "")) + ">" +
'<td class="gh-td-name">' + nameCell + (flagshipBadge(e) ? " " + flagshipBadge(e) : "") + (rp ? '<div style="margin-top:3px">' + rp + "</div>" : (repoTxt ? '<span class="gh-td-sub">' + esc(repoTxt) + "</span>" : "")) + "</td>" +
(HAS_STARS ? '<td class="gh-td-num">' + (starBadge(e) || "—") + "</td>" : "") +
"<td>" + (manual ? (badge(e) || statusBadge(e) || "—") : statusBadge(e)) + "</td>" +
'<td style="white-space:nowrap">' + esc(fieldTxt) + "</td>" +
'<td class="gh-td-num">' + esc(tokTxt) + "</td>" +
'<td class="gh-td-num">' + (manual ? esc(String(num(e.rules))) + (rigor ? " · " + esc(rigor) : "") : "—") + "</td>" +
'<td style="white-space:nowrap">' + (setup ? '<span class="gh-chip gh-chip-info"' + (setupTip ? ' title="' + esc(setupTip) + '"' : "") + ">" + esc(setup) + "</span>" : "—") + "</td>" +
'<td><div class="gh-td-chips">' + (extras || "—") + "</div></td>" +
'<td class="gh-td-hl">' + esc(text(lv(e, "verdictHighlight")) || leadOf(e)) + "</td></tr>";
}).join("");
return '<li class="gh-table-wrap"><table class="gh-table"><thead><tr><th>' + t("技能", "Skill") + '</th>' +
(HAS_STARS ? "<th>Stars</th>" : "") +
"<th>" + t("原型 / 状态", "Archetype / Status") + "</th><th>" + t("领域", "Domain") + "</th><th>" + (HAS_MIX ? t("Token / 安装量", "Tokens / Installs") : t("全量 Token", "Full Tokens")) + "</th><th>" + t("规则 · 严谨度", "Rules · Rigor") + "</th><th>" + t("门槛", "Setup") + "</th><th>" + t("实战 / 操作", "Actions") + "</th><th>" + t("一句话亮点", "Highlight") + "</th></tr></thead><tbody>" + rows + "</tbody></table></li>";
}
function workbenchInspInnerHtml(items, idx) {
var cur = items[idx], dt = detailTarget();
var prevId = idx > 0 ? idOf(items[idx - 1]) : "";
var nextId = idx < items.length - 1 ? idOf(items[idx + 1]) : "";
var manual = isManual(cur);
var d = manual ? detail(cur) : "";
var out = extUrl(cur.gh) || extUrl(cur.url);
var lead = leadOf(cur);
var vidSrc = videoOf(cur);
var cover = coverOf(cur);
var domLbl = label(dict("domain"), cur.domain);
var catLbl = label(dict("cat"), cur.category);
var posCat = domLbl && catLbl ? domLbl + " · " + catLbl : (domLbl || catLbl || t("全部", "All"));
var stageHtml = "";
if (vidSrc) {
stageHtml = '<div class="gh-wb-stage"><div class="gh-wb-media"><video controls preload="metadata" muted playsinline' + (cover ? ' poster="' + esc(cover) + '"' : "") + ' src="' + esc(vidSrc) + '"></video></div>' +
'<div class="gh-wb-cap"><span>' + esc(text(cur.heroSummary) || t("本机实跑中性样片（不含个人视频）", "Neutral locally rendered sample clip")) + (text(cur.heroMetric) ? " · " + esc(text(cur.heroMetric)) : "") + "</span>" +
'<div class="gh-wb-cap-actions"><button type="button" class="gh-btn" data-gh-modal-vid="' + esc(vidSrc) + '" data-gh-modal-title="' + esc(text(cur.name) + t(" · 中性实跑样片", " · Sample Clip")) + '">' + t("放大播放", "Expand Video") + '</button></div></div></div>';
} else if (cover) {
stageHtml = '<div class="gh-wb-stage"><div class="gh-wb-media" data-gh-modal-img="' + esc(cover) + '" data-gh-modal-title="' + esc(text(cur.name) + t(" · 实战预览", " · Live Preview")) + '"><img src="' + esc(cover) + '" alt="' + esc(text(cur.name) + t(" 效果预览", " preview")) + '" loading="lazy"></div>' +
'<div class="gh-wb-cap"><span>' + esc(text(cur.heroSummary) || t("实战产物预览（点击图片放大）", "Live output preview (click to enlarge)")) + (text(cur.heroMetric) ? " · " + esc(text(cur.heroMetric)) : "") + "</span>" +
'<div class="gh-wb-cap-actions"><button type="button" class="gh-btn" data-gh-modal-img="' + esc(cover) + '" data-gh-modal-title="' + esc(text(cur.name) + t(" · 实战预览", " · Live Preview")) + '">' + t("放大看图", "Enlarge") + '</button></div></div></div>';
}
var stepsArr = lv(cur, "howSteps");
var steps = Array.isArray(stepsArr) ? stepsArr.filter(function (x) { return text(x); }) : [];
var promptTxt = text(lv(cur, "samplePrompt"));
var whenArr = lv(cur, "whenToUse");
var whenList = Array.isArray(whenArr) ? whenArr.filter(function (x) { return text(x); }) : [];
var reqsArr = lv(cur, "setupRequires");
var reqs = Array.isArray(reqsArr) ? reqsArr.filter(function (x) { return text(x); }) : [];
var rulesArr = lv(cur, "ruleHighlights");
var rules = Array.isArray(rulesArr) ? rulesArr.filter(function (x) { return text(x); }) : [];
var presetsArr = lv(cur, "presetPreviewNames");
var presets = Array.isArray(presetsArr) ? presetsArr.filter(function (x) { return text(x); }) : [];
var tagsArr = lv(cur, "tags");
var tags = Array.isArray(tagsArr) ? tagsArr.filter(function (x) { return text(x); }) : [];
var v = cur.verdict || {};
var rigorLbl = label(dict("rigor"), v.rigor);
var tryPromptTxt = buildTryPrompt(cur);
var tryBoxHtml = tryPromptTxt
? '<div class="gh-wb-prompt" style="border-color:var(--accent-border);background:var(--accent-soft)"><div class="gh-wb-prompt-head"><span style="color:var(--accent-ink);font-weight:700">' + t("免安装联网试用 Prompt（不下载直接发给 AI）：", "Try Online Prompt (no install needed):") + '</span><button type="button" class="gh-try-btn" data-gh-copy="' + esc(tryPromptTxt) + '">' + t("复制试用 Prompt", "Copy Try Prompt") + '</button></div><pre>' + esc(tryPromptTxt) + "</pre></div>"
: "";
var leftCard = '<div class="gh-wb-card"><h3>' + t("怎么用才对 &amp; 对话触发模板", "How to Use &amp; Prompt") + '</h3>' +
(steps.length ? '<ol class="gh-wb-ol">' + steps.map(function (st) { return "<li>" + esc(st) + "</li>"; }).join("") + "</ol>" : (whenList.length ? '<ul class="gh-wb-ul">' + whenList.map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + "</ul>" : '<p class="gh-wb-kv">' + t("既可以直接复制下方「免安装联网试用 Prompt」发给 AI 快速体验，也可以安装到本地 Agent 目录长期复用。", "Try it immediately with the online prompt below (no install), or install it locally for reuse.") + '</p>')) +
tryBoxHtml +
(promptTxt ? '<div class="gh-wb-prompt"><div class="gh-wb-prompt-head"><span>' + t("安装后可直接发给 AI 的对话提示词：", "Example prompt after installing:") + '</span><button type="button" class="gh-copy-btn" data-gh-copy="' + esc(promptTxt) + '">' + t("复制提示词", "Copy Prompt") + '</button></div><pre>' + esc(promptTxt) + "</pre></div>" : (text(cur.install) ? '<div class="gh-wb-prompt"><div class="gh-wb-prompt-head"><span>' + t("终端一键安装命令：", "Install command:") + '</span><button type="button" class="gh-copy-btn" data-gh-copy="' + esc(text(cur.install)) + '">' + t("复制命令", "Copy Cmd") + '</button></div><pre>' + esc(text(cur.install)) + "</pre></div>" : "")) +
"</div>";
var rightCard = '<div class="gh-wb-card"><h3>' + t("核心亮点、边界与红线", "Highlights, Caveats &amp; Redlines") + '</h3>' +
(text(lv(cur, "verdictHighlight")) ? '<p class="gh-wb-kv"><strong>' + t("亮点：", "Highlight: ") + '</strong>' + esc(text(lv(cur, "verdictHighlight"))) + "</p>" : "") +
(text(lv(cur, "verdictCaveat")) ? '<p class="gh-wb-kv is-warn"><strong>' + t("注意：", "Caveat: ") + '</strong>' + esc(text(lv(cur, "verdictCaveat"))) + "</p>" : "") +
(reqs.length ? '<p class="gh-wb-kv"><strong>' + t("运行要求：", "Requires: ") + '</strong>' + esc(reqs.join(t("；", "; "))) + "</p>" : "") +
(rules.length ? '<ul class="gh-wb-ul">' + rules.map(function (r) { return "<li>" + t("红线：", "Redline: ") + esc(r) + "</li>"; }).join("") + "</ul>" : "") +
(!text(lv(cur, "verdictHighlight")) && !rules.length && lead ? '<p class="gh-wb-kv">' + esc(lead) + "</p>" : "") +
"</div>";
var tagItems = presets.length ? presets : tags;
var tagsCard = tagItems.length ? '<div class="gh-wb-card is-full"><h3>' + (presets.length ? t("内置风格 / 模板预设（共 " + num(cur.presetCount) + " 项）", "Built-in Presets (" + num(cur.presetCount) + ")") : t("能力标签", "Tags")) + '</h3><div class="gh-wb-tags">' +
tagItems.map(function (tg) { return '<span class="gh-wb-tag">' + esc(tg) + "</span>"; }).join("") + "</div></div>" : "";
var skillDate = text(cur.updatedAt || cur.snapshotDate);
var galDate = text(L.galleryUpdatedAt);
var dateBits = [];
if (skillDate) dateBits.push(t("最近更新 ", "Updated ") + skillDate);
if (galDate) dateBits.push(t("画廊更新 ", "Gallery ") + galDate);
var titleEnterHtml = manual
? '<a class="gh-wb-enter" href="' + esc(d) + '"' + dt + '>' + t("进入详情说明书 ›", "Open Full Guide ›") + '</a>'
: (out ? '<a class="gh-wb-enter is-ext" href="' + esc(out) + '" target="_blank" rel="noopener noreferrer">' + (extUrl(cur.gh) ? t("去 GitHub 查看 ↗", "View on GitHub ↗") : t("打开外部主页 ↗", "Open External ↗")) + "</a>" : "");
var actionsHtml = '<div class="gh-wb-actions">' +
tryBtnHtml(cur, true) +
cmpBtnHtml(cur) +
copyBtnHtml(cur) +
(dateBits.length ? '<span class="gh-wb-dates">' + esc(dateBits.join(" · ")) + "</span>" : "") +
"</div>";
var colCardHtml = "";
var curRepo = repoOf(cur);
if (curRepo && repoEntriesMap[curRepo] && repoEntriesMap[curRepo].length > 1) {
var ci = colInfoOf(curRepo);
var sortedSibs = ci.members.slice().sort(function (a, b) {
return ((b.isFlagship ? 1 : 0) - (a.isFlagship ? 1 : 0)) || ((isManual(b) ? 1 : 0) - (isManual(a) ? 1 : 0)) || (num(b.installs) - num(a.installs));
});
var sibBtns = sortedSibs.slice(0, 14).map(function (s) {
var isSelf = idOf(s) === idOf(cur);
var inCurList = items.some(function (x) { return idOf(x) === idOf(s); });
var cls = "gh-wb-sib" + (isSelf ? " is-self" : "") + (isManual(s) ? "" : " is-cat");
var lbl = (s.isFlagship ? "★ " : "") + text(s.name) + (text(s.installsText) ? " (" + text(s.installsText) + ")" : "");
if (isSelf) return '<span class="' + cls + '">' + esc(lbl) + "</span>";
if (inCurList) return '<button type="button" class="' + cls + '" data-gh-select="' + esc(idOf(s)) + '">' + esc(lbl) + "</button>";
return '<button type="button" class="' + cls + '" data-gh-repo="' + esc(curRepo) + '" data-gh-pick="' + esc(idOf(s)) + '">' + esc(lbl) + "</button>";
}).join("");
colCardHtml = '<div class="gh-wb-col"><div class="gh-wb-col-head"><div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap"><span class="gh-repo-dot" style="background:' + repoColor(curRepo) + '"></span><strong>' + t("所属合集：", "Collection: ") + esc(ci.title) + '</strong><span class="gh-chip">' + t("已收 " + ci.count + " 项 · " + ci.manualCount + " 说明书" + (ci.upstreamTotal ? " · 上游 " + ci.upstreamTotal + " 技能" : ""), ci.count + " indexed · " + ci.manualCount + " guides" + (ci.upstreamTotal ? " · " + ci.upstreamTotal + " upstream" : "")) + '</span></div>' +
'<button type="button" class="gh-btn" data-gh-repo="' + esc(curRepo) + '">' + t("查看本合集全部 ›", "Filter Entire Collection ›") + "</button></div>" +
(ci.summary ? '<p class="gh-wb-kv">' + esc(ci.summary) + "</p>" : "") +
'<div class="gh-wb-col-sibs">' + sibBtns + "</div>" +
(ci.moreSkills.length ? '<div class="gh-rb-more"><strong>' + t("合集上游还有：", "More in upstream repo: ") + '</strong>' + esc(ci.moreSkills.join(" · ")) + ' · <a href="' + esc(ci.gh) + '" target="_blank" rel="noopener noreferrer" style="color:var(--accent-ink)">GitHub ↗</a></div>' : "") +
"</div>";
}
var curRp = repoPillHtml(cur);
return '<div class="gh-wb-nav"><span class="gh-wb-pos">' + t("第 " + (idx + 1) + " / " + items.length + " 项", "Item " + (idx + 1) + " / " + items.length) + " · " + esc(posCat) + '</span>' +
'<div class="gh-wb-steps"><button type="button" class="gh-btn" data-gh-select="' + esc(prevId) + '"' + (prevId ? "" : " disabled") + '>' + t("← 上一项", "← Prev") + '</button>' +
'<button type="button" class="gh-btn" data-gh-select="' + esc(nextId) + '"' + (nextId ? "" : " disabled") + '>' + t("下一项 →", "Next →") + '</button></div></div>' +
'<div class="gh-wb-title"><div class="gh-wb-title-main"><h2>' + esc(text(cur.name)) + "</h2>" + flagshipBadge(cur) + (curRp || slugNote(cur)) + "</div>" + titleEnterHtml + "</div>" +
'<div class="gh-wb-badges">' + starBadge(cur) + statusBadge(cur) + badge(cur) + topoBadge(cur) + (rigorLbl ? '<span class="gh-chip">' + esc(rigorLbl) + "</span>" : "") + chipsHtml(cur, true) + "</div>" +
(lead ? '<div class="gh-wb-lead">' + esc(lead) + "</div>" : "") +
stageHtml +
actionsHtml +
colCardHtml +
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
var pill = vid ? '<span class="gh-wb-pill is-vid">' + t("视频样片", "Video") + '</span>'
: isRealCase(e) ? '<span class="gh-wb-pill is-case">' + t("真实实战", "Live Case") + '</span>'
: isDemoCase(e) ? '<span class="gh-wb-pill">' + t("旁证示意", "Demo") + '</span>'
: isManual(e) ? '<span class="gh-wb-pill">' + t("说明书", "Guide") + '</span>'
: '<span class="gh-wb-pill">' + t("仅目录", "Catalog") + '</span>';
var catLbl = label(dict("cat"), e.category);
var sub = text(lv(e, "verdictHighlight")) || leadOf(e);
var rkRail = repoOf(e);
var railRepoDot = (rkRail && num(e.repoSkillCount) > 1) ? '<span class="gh-repo-dot" style="background:' + repoColor(rkRail) + '" title="' + esc(rkRail) + '"></span>' : "";
return '<button type="button" class="gh-wb-item' + (on ? " is-on" : "") + '" data-gh-select="' + esc(idOf(e)) + '" aria-pressed="' + (on ? "true" : "false") + '">' +
'<div class="gh-wb-itop"><span class="gh-wb-iname">' + railRepoDot + (e.isFlagship ? "★ " : "") + esc(text(e.name)) + '</span>' + starBadge(e) + "</div>" +
(sub ? '<div class="gh-wb-isub">' + esc(sub) + "</div>" : "") +
'<div class="gh-wb-itags">' + pill + (catLbl ? '<span class="gh-wb-pill">' + esc(catLbl) + "</span>" : "") + (rkRail && num(e.repoSkillCount) > 1 ? '<span class="gh-wb-pill">' + esc(rkRail.split("/")[1] || rkRail) + "</span>" : "") + "</div></button>";
}).join("");
return '<li class="gh-wb-wrap"><div class="gh-wb"><div class="gh-wb-rail"><div class="gh-wb-rail-head"><span>' + t("点选或按 ↑↓ 快速连切", "Click or use ↑↓ to browse") + '</span><span>' + items.length + t(" 项", " items") + '</span></div><div class="gh-wb-rail-list" id="ghWbRail">' + railHtml + '</div></div><div class="gh-wb-insp" id="ghWbInsp">' + workbenchInspInnerHtml(items, idx) + "</div></div></li>";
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
var msg = t("没有符合条件的技能。", "No matching skills found.");
if (state.domain !== "all") {
var hasAnyInDomain = ENTRIES.some(function (e) { return text(e.domain) === state.domain; });
if (!hasAnyInDomain) {
var domName = label(dict("domain"), state.domain) || state.domain;
var domDesc = label(dict("domainDesc"), state.domain);
msg = t("「" + domName + "」领域的技能说明书正在陆续接入中" + (domDesc ? "（" + domDesc + "）" : "") + "。", 'Skills for "' + domName + '" are coming soon' + (domDesc ? " (" + domDesc + ")" : "") + ".");
}
}
return '<li class="gh-empty"><p>' + esc(msg) + '</p><button type="button" class="gh-btn" data-gh-clear>' + t("清除筛选", "Clear Filters") + "</button></li>";
}
var haystacks = ENTRIES.map(function (e) {
var en = L.en || {};
var srcWords = Array.isArray(e.sources) ? e.sources.map(function (k) { return k + " " + label(L.source || {}, k) + " " + label(en.source || {}, k); }).join(" ") : "";
var enWords = "";
if (e.en && typeof e.en === "object") {
enWords = Object.keys(e.en).map(function (k) {
var v = e.en[k];
if (Array.isArray(v)) return v.filter(function (x) { return typeof x === "string"; }).join(" ");
return typeof v === "string" ? v : "";
}).join(" ");
}
return [text(e.name), text(e.slug), text(e.lead), text(e.summary), text(e.tagline), text(e.verdictHighlight),
e.archetype, label(L.arch, e.archetype), label(en.arch || {}, e.archetype),
e.domain, label(L.domain || {}, e.domain), label(en.domain || {}, e.domain),
e.category, label(L.cat, e.category), label(en.cat || {}, e.category),
e.topology, label(L.topo, e.topology), label(en.topo || {}, e.topology),
srcWords, words(e.tags), words(e.caseTags), words(e.ruleHighlights), enWords].join("\n").toLowerCase();
});
function collectionsHtml(items) {
if (!items.length) return emptyHtml();
var dt = detailTarget();
var byRepo = Object.create(null);
var repoOrder = [];
var standalone = [];
items.forEach(function (e) {
var rk = repoOf(e);
var totalInRepo = rk && repoEntriesMap[rk] ? repoEntriesMap[rk].length : 0;
if (rk && totalInRepo >= 2) {
if (!byRepo[rk]) { byRepo[rk] = []; repoOrder.push(rk); }
byRepo[rk].push(e);
} else {
standalone.push(e);
}
});
repoOrder.sort(function (a, b) {
return (num(byRepo[b][0] && byRepo[b][0].stars) - num(byRepo[a][0] && byRepo[a][0].stars)) || (byRepo[b].length - byRepo[a].length) || a.localeCompare(b);
});
var renderItem = function (e) {
var manual = isManual(e);
var href = manual ? detail(e) : (extUrl(e.gh) || extUrl(e.url));
var lead = leadOf(e);
var domLbl = label(dict("domain"), e.domain);
var catLbl = label(dict("cat"), e.category);
var cls = "gh-col-item" + (manual ? "" : " is-cat") + (e.isFlagship ? " is-flagship" : "");
var nameEl = href
? '<a class="gh-col-iname" href="' + esc(href) + '"' + (manual ? dt : ' target="_blank" rel="noopener noreferrer"') + ">" + esc(text(e.name)) + (manual ? "" : " ↗") + "</a>"
: '<span class="gh-col-iname">' + esc(text(e.name)) + "</span>";
return '<div class="' + cls + '">' +
'<div class="gh-col-itop"><div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;min-width:0">' + nameEl + flagshipBadge(e) + '</div>' +
(text(e.installsText) ? '<span class="gh-chip gh-chip-info">' + esc(text(e.installsText)) + "</span>" : "") + "</div>" +
(lead ? '<p class="gh-col-isub">' + esc(lead) + "</p>" : "") +
'<div class="gh-col-ifoot"><div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap">' +
'<span class="gh-wb-pill">' + (manual ? t("说明书", "Guide") : t("仅目录", "Catalog")) + "</span>" +
(catLbl ? '<span class="gh-wb-pill">' + esc(catLbl) + "</span>" : (domLbl ? '<span class="gh-wb-pill">' + esc(domLbl) + "</span>" : "")) +
'</div><div style="display:flex;gap:5px;align-items:center">' + tryBtnHtml(e) +
(manual ? '<a class="gh-open" href="' + esc(href) + '"' + dt + '>' + t("详情 ›", "Guide ›") + "</a>" : copyBtnHtml(e)) + "</div></div></div>";
};
var html = repoOrder.map(function (rk) {
var mem = byRepo[rk].slice().sort(function (a, b) {
return ((b.isFlagship ? 1 : 0) - (a.isFlagship ? 1 : 0)) || ((isManual(b) ? 1 : 0) - (isManual(a) ? 1 : 0)) || (num(b.installs) - num(a.installs));
});
var info = colInfoOf(rk);
var st = fmtStars(info.stars);
var countTxt = t("当前显示 " + mem.length + " 项（合集共收 " + info.count + " 项 · " + info.manualCount + " 份说明书" + (info.upstreamTotal ? " · 上游 " + info.upstreamTotal + " 技能" : "") + "）",
"Showing " + mem.length + " (" + info.count + " indexed · " + info.manualCount + " guides" + (info.upstreamTotal ? " · " + info.upstreamTotal + " upstream" : "") + ")");
return '<li class="gh-col-card">' +
'<div class="gh-col-head"><div class="gh-col-title-wrap"><span class="gh-repo-dot" style="width:10px;height:10px;background:' + repoColor(rk) + '"></span>' +
'<h3 class="gh-col-title">' + esc(info.title) + "</h3>" +
(info.title !== rk ? '<span class="gh-col-repo">' + esc(rk) + "</span>" : "") +
(st ? '<span class="gh-star gh-star-shared">★ ' + esc(st) + "</span>" : "") +
'<span class="gh-chip">' + esc(countTxt) + "</span></div>" +
'<div class="gh-col-actions"><button type="button" class="gh-btn" data-gh-repo="' + esc(rk) + '" data-gh-repo-open="workbench">' + t("在试看台逐个浏览 ›", "Browse in Workbench ›") + '</button>' +
'<a class="gh-open gh-open-ext" href="' + esc(info.gh) + '" target="_blank" rel="noopener noreferrer">GitHub ↗</a></div></div>' +
(info.summary ? '<p class="gh-col-desc">' + esc(info.summary) + "</p>" : "") +
'<div class="gh-col-items">' + mem.map(renderItem).join("") + "</div>" +
(info.moreSkills.length ? '<div class="gh-col-more"><strong>' + t("合集上游还有其他技能：", "More skills in upstream repo: ") + '</strong>' + esc(info.moreSkills.join(" · ")) + ' · <a href="' + esc(info.gh) + '" target="_blank" rel="noopener noreferrer" style="color:var(--accent-ink)">' + t("去仓库看完整列表 ↗", "View full repo ↗") + "</a></div>" : "") +
"</li>";
}).join("");
if (standalone.length) {
html += '<li class="gh-col-standalone"><details' + (repoOrder.length === 0 ? " open" : "") + '><summary>' + t("独立单仓库技能（" + standalone.length + " 项）", "Standalone Single-Skill Repositories (" + standalone.length + ")") + '</summary><div class="gh-col-standalone-grid">' + standalone.map(renderItem).join("") + "</div></details></li>";
}
return html;
}
function renderRepoBanner() {
if (!repoBanner) return;
if (state.repo === "all") { repoBanner.hidden = true; repoBanner.innerHTML = ""; return; }
var info = colInfoOf(state.repo);
var st = fmtStars(info.stars);
var flagships = info.members.filter(function (m) { return m.isFlagship; });
var flagHtml = flagships.length
? '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px"><strong>' + t("代表 / 最常用：", "Flagship / Core: ") + '</strong>' + flagships.map(function (f) {
return '<button type="button" class="gh-wb-sib is-self" data-gh-select="' + esc(idOf(f)) + '">★ ' + esc(text(f.name)) + (text(f.installsText) ? " (" + esc(text(f.installsText)) + ")" : "") + "</button>";
}).join("") + "</div>"
: "";
repoBanner.hidden = false;
repoBanner.innerHTML =
'<div class="gh-rb-head"><div class="gh-rb-title"><span class="gh-repo-dot" style="width:10px;height:10px;background:' + repoColor(state.repo) + '"></span>' +
'<h3>' + t("当前合集仓：", "Collection: ") + esc(info.title) + "</h3>" +
(info.title !== state.repo ? '<span class="gh-rb-slug">' + esc(state.repo) + "</span>" : "") +
(st ? '<span class="gh-star gh-star-shared">★ ' + esc(st) + "</span>" : "") +
'<span class="gh-chip">' + t("共收 " + info.count + " 项（" + info.manualCount + " 说明书" + (info.upstreamTotal ? " · 上游 " + info.upstreamTotal + " 技能" : "") + "）", info.count + " indexed (" + info.manualCount + " guides" + (info.upstreamTotal ? " · " + info.upstreamTotal + " upstream" : "") + ")") + "</span></div>" +
'<div class="gh-rb-actions"><a class="gh-open gh-open-ext" href="' + esc(info.gh) + '" target="_blank" rel="noopener noreferrer">GitHub ↗</a>' +
'<button type="button" class="gh-btn" data-gh-repo-clear>' + t("退出合集筛选", "Exit Collection Filter") + "</button></div></div>" +
(info.summary ? '<p class="gh-rb-desc">' + esc(info.summary) + "</p>" : "") +
flagHtml +
(info.moreSkills.length ? '<div class="gh-rb-more"><strong>' + t("合集上游还包含：", "More in upstream repo: ") + '</strong>' + esc(info.moreSkills.join(" · ")) + "</div>" : "");
}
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
if (state.repo !== "all" && repoOf(e) !== state.repo) return false;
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
if (state.repo !== "all") parts.push("repo=" + encodeURIComponent(state.repo));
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
else if (k === "repo" && v) { state.repo = v.toLowerCase(); applied = true; }
else if (k === "starMin") { var n = Number(v); if (isFinite(n) && n >= 0) { state.starMin = n; applied = true; } }
else if (k === "sort" && Object.prototype.hasOwnProperty.call(L.sort, v)) { state.sort = v; applied = true; }
else if (k === "view" && (v === "workbench" || v === "list" || v === "cards" || v === "table" || v === "collections")) { state.view = v; applied = true; }
else if (k === "skill" && v) { state.selected = v; applied = true; }
else if (k === "q") { state.q = v.trim().toLowerCase(); if (search) search.value = v; applied = true; }
});
return applied;
}
function isDirty() {
return Boolean(state.q || state.domain !== "all" || state.cat !== "all" || state.has !== "all" || state.arch !== "all" || state.topo !== "all" || state.source !== "all" || state.repo !== "all" || state.starMin > 0 || state.sort !== "default");
}
function render() {
stopVideos();
var items = sortItems(ENTRIES.filter(matches)), wb = state.view === "workbench", cards = state.view === "cards", table = state.view === "table", cols = state.view === "collections";
lastItems = items;
renderRepoBanner();
list.classList.toggle("gh-as-workbench", wb);
list.classList.toggle("gh-as-cards", cards);
list.classList.toggle("gh-as-table", table);
list.classList.toggle("gh-as-collections", cols);
list.classList.toggle("gh-is-mix", HAS_MIX);
list.innerHTML = items.length ? (cols ? collectionsHtml(items) : wb ? workbenchHtml(items) : table ? tableHtml(items) : items.map(cards ? cardHtml : rowHtml).join("")) : emptyHtml();
count.textContent = isEn() ? ("Showing " + items.length + " / " + ENTRIES.length + " skills") : ("显示 " + items.length + " / " + ENTRIES.length + " 个技能");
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
if (repoSel) repoSel.value = state.repo;
if (sortSel) sortSel.value = state.sort;
if (resetBtn) resetBtn.hidden = !isDirty();
var descEl = document.getElementById("ghDomainDesc");
if (descEl) {
var descTxt = state.domain === "all" ? "" : label(dict("domainDesc"), state.domain);
descEl.textContent = descTxt;
descEl.hidden = !descTxt;
}
var qStatus = document.getElementById("ghQuickStatus");
if (qStatus) {
var actParts = [];
if (state.scenario) {
var scBtn = document.querySelector ? document.querySelector('[data-gh-scenario="' + state.scenario + '"]') : null;
if (scBtn) actParts.push(t("任务「" + text(scBtn.textContent) + "」", 'Task "' + text(scBtn.textContent) + '"'));
}
if (state.source !== "all") {
actParts.push(t("来源「" + (label(dict("sourceShort"), state.source) || state.source) + "」", 'Source "' + (label(dict("sourceShort"), state.source) || state.source) + '"'));
}
var baseSummary = qStatus.getAttribute(isEn() ? "data-base-summary-en" : "data-base-summary") || qStatus.getAttribute("data-base-summary") || "";
qStatus.textContent = actParts.length ? t("当前已选：", "Active: ") + actParts.join(" · ") : baseSummary;
qStatus.classList.toggle("is-active", actParts.length > 0);
}
var cStatus = document.getElementById("ghControlsStatus");
if (cStatus) {
var cParts = [];
if (state.domain !== "all") cParts.push(label(dict("domain"), state.domain) || state.domain);
if (state.has !== "all") {
var hasBtn = document.querySelector ? document.querySelector('[data-gh-has="' + state.has + '"]') : null;
var hasLbl = hasBtn ? text(hasBtn.textContent).replace(/\d+$/, "").trim() : state.has;
cParts.push(hasLbl || state.has);
}
if (state.starMin > 0) cParts.push("★" + fmtStars(state.starMin) + "+");
if (state.arch !== "all") cParts.push(label(dict("arch"), state.arch) || state.arch);
if (state.topo !== "all") cParts.push(label(dict("topoShort") || dict("topo"), state.topo) || state.topo);
if (state.repo !== "all") cParts.push(t("合集：", "Repo: ") + state.repo);
if (state.sort !== "default") cParts.push(label(dict("sort"), state.sort) || state.sort);
var cBase = cStatus.getAttribute(isEn() ? "data-base-summary-en" : "data-base-summary") || cStatus.getAttribute("data-base-summary") || "";
cStatus.textContent = cParts.length ? t("已选：", "Active: ") + cParts.join(" · ") : cBase;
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
state.domain = state.cat = state.has = state.arch = state.topo = state.source = state.repo = "all";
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
navToggle.textContent = open ? t("收起目录", "Hide Sidebar") : t("展开目录", "Show Sidebar");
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
btn.textContent = t("已复制", "Copied");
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
function readNewTab() {
var v;
try { v = localStorage.getItem(NEW_TAB_KEY); } catch (e) { return Boolean(L.detailNewTabDefault); }
if (v === "1") return true;
if (v === "0") return false;
return Boolean(L.detailNewTabDefault);
}
function syncStaticDetailTargets() {
if (!document.querySelectorAll) return;
var links = document.querySelectorAll('#ghSpot a[href^="./"], .gh-feat[href^="./"], a[href^="./"][href*="index.html"]');
Array.prototype.forEach.call(links, function (a) {
if (!a || typeof a.setAttribute !== "function") return;
if (state.newTab) {
a.setAttribute("target", "_blank");
a.setAttribute("rel", "noopener noreferrer");
} else if (typeof a.removeAttribute === "function") {
a.removeAttribute("target");
a.removeAttribute("rel");
}
var href = a.getAttribute("href") || "";
var next = withLangHash(href);
if (next && next !== href) a.setAttribute("href", next);
});
}
function syncNewTabUi() {
var tip = state.newTab
? t("详情页在新标签页打开：已开启（点击改为当前页打开）", "Open detail links in new tab: ON (click for same tab)")
: t("详情页在当前页打开（点击改为新标签页打开）", "Open detail links in new tab: OFF (click for new tab)");
Array.prototype.forEach.call(document.querySelectorAll("[data-gh-newtab]"), function (b) {
b.classList.toggle("is-on", state.newTab);
b.setAttribute("aria-pressed", state.newTab ? "true" : "false");
b.setAttribute("title", tip);
b.setAttribute("aria-label", tip);
if (typeof b.removeAttribute === "function") b.removeAttribute("data-gh-orig-title");
});
syncStaticDetailTargets();
}
function setNewTab(on, remember) {
state.newTab = Boolean(on);
if (remember) { try { localStorage.setItem(NEW_TAB_KEY, state.newTab ? "1" : "0"); } catch (e) {} }
hideTip();
syncNewTabUi();
render();
}
function readLang() {
var v = null;
try { v = localStorage.getItem(LANG_KEY); } catch (e) { v = null; }
if (v !== "en" && v !== "zh") {
try { v = localStorage.getItem(PAGE_LANG_KEY); } catch (e2) { v = null; }
}
return v === "en" ? "en" : "zh";
}
function setFirstText(el, val) {
if (!el || val == null) return;
if (el.childNodes && el.childNodes.length) {
for (var i = 0; i < el.childNodes.length; i++) {
if (el.childNodes[i].nodeType === 3) { el.childNodes[i].nodeValue = val; return; }
}
}
el.textContent = val;
}
function setAttrTip(el, val) {
if (!el) return;
if (val) el.setAttribute("title", val);
else if (typeof el.removeAttribute === "function") el.removeAttribute("title");
if (typeof el.removeAttribute === "function") el.removeAttribute("data-gh-orig-title");
}
function applyGalleryLang(lang, remember) {
state.lang = lang === "en" ? "en" : "zh";
if (remember) {
try {
localStorage.setItem(LANG_KEY, state.lang);
localStorage.setItem(PAGE_LANG_KEY, state.lang);
} catch (e) {}
}
hideTip();
if (document.documentElement) document.documentElement.setAttribute("lang", isEn() ? "en" : "zh-CN");
if (typeof document.title === "string" && L.siteTitle) {
document.title = isEn()
? (L.siteTitle + " Gallery — Open Agent Skills Visual Guides")
: (L.siteTitle + " Gallery — 开源 Agent Skills 可视化说明书画廊");
}
Array.prototype.forEach.call(document.querySelectorAll("[data-gh-lang]"), function (b) {
b.setAttribute("data-lang", state.lang);
b.setAttribute("aria-pressed", isEn() ? "true" : "false");
setAttrTip(b, isEn() ? "Switch gallery UI language to Chinese (中文)" : "切换画廊界面语言为英文 (English)");
});
if (search) search.placeholder = t("搜索技能原名、仓库、摘要、标签…", "Search skills, repos, summaries, tags…");
if (document.querySelectorAll) {
var en = isEn();
var i18nMap = {
skip: t("跳到技能列表", "Skip to skills"),
brandSub: t("Agent Skills 可视化说明书画廊", "Agent Skills Visual Guides"),
h1: (L.siteTitle || "PaintSkills") + t(" · Agent Skills 可视化说明书画廊", " · Open Agent Skills Visual Guides"),
statTotal: t("收录技能", "Total Skills"),
statManual: t("交互说明书", "Interactive Guides"),
statCases: t("含真实实战", "Live Cases"),
statPresets: t("含模板图鉴", "Preset Packs"),
statFields: t("覆盖分类", "Categories"),
quickTitle: t("快捷筛选", "Quick Filters"),
scLabel: t("按任务快选：", "By Task:"),
srcLabel: t("搜索与收录来源（点击可筛选）：", "Discovery Sources (click to filter):"),
sideHead: L.hasDomains ? t("细分分类", "Categories") : t("领域分类", "Categories"),
controlsTitle: t("条件筛选", "Filters"),
lblStars: "Stars",
lblSource: t("来源", "Source"),
lblRepo: t("合集仓", "Collection"),
lblArch: t("原型", "Archetype"),
lblTopo: t("拓扑", "Topology"),
lblSort: t("排序", "Sort"),
resetBtn: t("重置筛选", "Reset"),
legendSummary: t("ⓘ 星标含义（★ vs 合集仓 ★）、搜索来源与标签说明（悬停任意标签也可看解释）", "ⓘ Star badges (★ vs Monorepo ★), discovery sources & tag legend"),
footLeft: (L.siteTitle || "PaintSkills") + t(" · 画廊首页", " · Gallery Home"),
footMid: t("由 PaintSkills 生成" + (L.galleryUpdatedAt ? " · 画廊更新于 " + L.galleryUpdatedAt : ""), "Built with PaintSkills" + (L.galleryUpdatedAt ? " · Updated " + L.galleryUpdatedAt : "")),
footRight: t("条目数据见 gallery-index.json", "Index data in gallery-index.json"),
modalClose: t("关闭 (Esc)", "Close (Esc)"),
featTitle: t("精选推荐", "Featured"),
};
if (document.querySelector) {
var skipEl = document.querySelector(".gh-skip");
if (skipEl) skipEl.textContent = t("跳到技能列表", "Skip to skills");
var h1El = document.querySelector(".gh-top h1");
if (h1El) h1El.textContent = (L.siteTitle || "PaintSkills") + t(" · Agent Skills 可视化说明书画廊", " · Open Agent Skills Visual Guides");
var brandSubEl = document.querySelector(".gh-brand-sub");
if (brandSubEl) brandSubEl.textContent = t("Agent Skills 可视化说明书画廊", "Agent Skills Visual Guides");
var sideHeadEl = document.querySelector(".gh-side-head");
if (sideHeadEl) sideHeadEl.textContent = L.hasDomains ? t("细分分类", "Categories") : t("领域分类", "Categories");
}
Array.prototype.forEach.call(document.querySelectorAll("[data-i18n]"), function (el) {
var key = el.getAttribute("data-i18n");
if (key && Object.prototype.hasOwnProperty.call(i18nMap, key)) el.textContent = i18nMap[key];
});
var themeNames = en ? (L.en && L.en.themeNames || {}) : (L.themeNames || {});
Array.prototype.forEach.call(document.querySelectorAll("[data-gh-theme]"), function (b) {
var k = b.getAttribute("data-gh-theme");
if (k && themeNames[k]) {
var last = b.lastChild;
if (last && last.nodeType === 3) last.nodeValue = themeNames[k];
}
});
var viewLabels = en
? { workbench: "Workbench", list: "List", cards: "Cards", table: "Table", collections: "Collections" }
: { workbench: "分栏试看台", list: "紧凑列表", cards: "摘要卡片", table: "对比速查表", collections: "合集仓" };
Array.prototype.forEach.call(document.querySelectorAll("[data-gh-view]"), function (b) {
var v = b.getAttribute("data-gh-view");
if (v && viewLabels[v]) b.textContent = viewLabels[v];
});
var hasLabels = en
? { all: "All", manual: "Interactive Guides", catalog: "Catalog Only", case: "Live Cases", presets: "Presets", zero: "Zero-Dep", active30d: "Active 30d" }
: (L.hasZh || { all: "全部" });
Array.prototype.forEach.call(document.querySelectorAll("[data-gh-has]"), function (b) {
var h = b.getAttribute("data-gh-has");
if (h && hasLabels[h]) setFirstText(b, hasLabels[h]);
});
Array.prototype.forEach.call(document.querySelectorAll("[data-gh-domain]"), function (b) {
var d = b.getAttribute("data-gh-domain");
if (!d) return;
setFirstText(b, d === "all" ? t("全部领域", "All Domains") : (label(dict("domain"), d) || d));
var nSpan = b.querySelector ? b.querySelector(".gh-n") : null;
if (nSpan && (nSpan.textContent === "即将接入" || nSpan.textContent === "Soon")) nSpan.textContent = t("即将接入", "Soon");
});
Array.prototype.forEach.call(document.querySelectorAll("[data-gh-cat]"), function (b) {
var c = b.getAttribute("data-gh-cat");
if (!c) return;
setFirstText(b, c === "all" ? t("全部技能", "All Skills") : (label(dict("cat"), c) || c));
if (c !== "all") setAttrTip(b, label(dict("catDesc"), c));
});
var grpLabels = en ? (L.en && L.en.groups || {}) : (L.groups || {});
Array.prototype.forEach.call(document.querySelectorAll("[data-gh-group]"), function (g) {
var gid = g.getAttribute("data-gh-group");
var hd = g.querySelector ? g.querySelector(".gh-nav-group-head") : null;
if (!hd) return;
if (gid === "__other") hd.textContent = t("其他分类", "Other");
else if (gid && grpLabels[gid]) hd.textContent = grpLabels[gid];
});
var scMeta = en ? (L.en && L.en.scenarios || {}) : (L.scenarios || {});
Array.prototype.forEach.call(document.querySelectorAll("[data-gh-scenario]"), function (b) {
var sid = b.getAttribute("data-gh-scenario");
var item = sid && scMeta[sid];
if (item && item.label) b.textContent = item.label;
if (item && item.desc) setAttrTip(b, item.desc);
});
Array.prototype.forEach.call(document.querySelectorAll("[data-gh-source]"), function (b) {
var sid = b.getAttribute("data-gh-source");
if (!sid) return;
setFirstText(b, label(dict("sourceShort"), sid) || label(dict("source"), sid) || sid);
setAttrTip(b, label(dict("sourceDesc"), sid));
});
if (starSel && starSel.options && starSel.options[0]) starSel.options[0].textContent = t("全部 Stars", "All Stars");
var updSelect = function (sel, allLbl, map) {
if (!sel || !sel.options) return;
for (var oi = 0; oi < sel.options.length; oi++) {
var opt = sel.options[oi], val = opt.value;
if (val === "all") { opt.textContent = allLbl; continue; }
var cntM = /\s*\((\d+)\)$/.exec(opt.textContent || "");
var base = label(map, val);
if (base) opt.textContent = base + (cntM ? " (" + cntM[1] + ")" : "");
}
};
updSelect(sourceSel, t("全部来源", "All Sources"), dict("source"));
if (repoSel && repoSel.options && repoSel.options[0]) repoSel.options[0].textContent = t("全部合集仓", "All Collections");
updSelect(archSel, t("全部原型", "All Archetypes"), dict("arch"));
updSelect(topoSel, t("全部拓扑", "All Topologies"), dict("topo"));
if (sortSel && sortSel.options) {
var sMap = dict("sort");
for (var si = 0; si < sortSel.options.length; si++) {
var so = sortSel.options[si];
if (sMap[so.value]) so.textContent = sMap[so.value];
}
}
var sp = en ? (L.en && L.en.spotlight) : L.spotlight;
if (sp) {
var setEl = function (id, val) { var el = document.getElementById(id); if (el && val) el.textContent = val; };
setEl("ghHomeLink", sp.homeLabel);
setEl("ghSpotBadge", sp.badge);
setEl("ghSpotSub", sp.subtitle);
setEl("ghSpotDesc", sp.desc);
setEl("ghSpotManualLink", sp.manualLabel);
setEl("ghSpotManualMini", t("说明书 ›", "Guide ›"));
setEl("ghSpotGhLink", sp.ghLabel);
setEl("ghSpotInstallBtn", t("复制 npx 安装命令", "Copy npx Install"));
setEl("ghSpotPromptLabel", sp.promptLabel);
var pBox = document.getElementById("ghSpotPromptBox");
if (pBox && sp.promptText) pBox.textContent = sp.promptText;
Array.prototype.forEach.call(document.querySelectorAll("[data-spot-prompt-copy]"), function (b) {
b.textContent = t("复制 AI 安装 Prompt", "Copy AI Install Prompt");
if (sp.promptText) b.setAttribute("data-gh-copy", sp.promptText);
});
}
var legZh = document.getElementById("ghLegendZh"), legEn = document.getElementById("ghLegendEn");
if (legZh && legEn) { legZh.hidden = en; legEn.hidden = !en; }
}
var spBox = document.getElementById ? document.getElementById("ghSpot") : null;
if (spBox) setSpotCollapsed(spBox.classList.contains("is-collapsed"), false);
var qBox = document.getElementById ? document.getElementById("ghQuick") : null;
if (qBox) setQuickCollapsed(qBox.classList.contains("is-collapsed"), false);
var cBox = document.getElementById ? document.getElementById("ghControls") : null;
if (cBox) setControlsCollapsed(cBox.classList.contains("is-collapsed"), false);
setNav(!app.classList.contains("is-nav-collapsed"));
syncNewTabUi();
syncAll();
render();
renderCompareBar();
}
function readTheme() {
var tName;
try { tName = localStorage.getItem(L.themeKey); } catch (e) { return ""; }
return L.themes.indexOf(tName) >= 0 ? tName : "";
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
window.addEventListener("storage", function (ev) {
if (ev.key === L.themeKey || ev.key === null) applyTheme(readTheme(), false);
if (ev.key === NEW_TAB_KEY || ev.key === null) setNewTab(readNewTab(), false);
if (ev.key === LANG_KEY || ev.key === PAGE_LANG_KEY || ev.key === null) {
var nextLang = ev.key === null ? readLang() : (ev.newValue === "en" ? "en" : ev.newValue === "zh" ? "zh" : readLang());
if (nextLang !== state.lang) applyGalleryLang(nextLang, false);
}
});
window.addEventListener("pageshow", function () {
applyTheme(readTheme() || "paper", false);
var nt = readNewTab();
if (nt !== state.newTab) setNewTab(nt, false);
var lg = readLang();
if (lg !== state.lang) applyGalleryLang(lg, false);
});
if (starSel) starSel.addEventListener("change", function () { state.starMin = Number(starSel.value) || 0; commitState(); });
if (archSel) archSel.addEventListener("change", function () { state.arch = archSel.value || "all"; commitState(); });
if (topoSel) topoSel.addEventListener("change", function () { state.topo = topoSel.value || "all"; commitState(); });
if (sourceSel) sourceSel.addEventListener("change", function () { state.source = sourceSel.value || "all"; commitState(); });
if (repoSel) repoSel.addEventListener("change", function () {
state.repo = repoSel.value || "all";
if (state.repo !== "all") { state.domain = "all"; state.cat = "all"; state.scenario = ""; }
commitState();
});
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
var ntBtn = ev.target.closest ? ev.target.closest("[data-gh-newtab]") : null;
if (ntBtn) {
setNewTab(!state.newTab, true);
return;
}
var langBtn = ev.target.closest ? ev.target.closest("[data-gh-lang]") : null;
if (langBtn) {
applyGalleryLang(state.lang === "en" ? "zh" : "en", true);
return;
}
var detailLink = ev.target.closest ? ev.target.closest('a[href*="/index.html"], a[href*="/templates.html"]') : null;
if (detailLink) {
ensureThemeSaved();
saveReturn(typeof window.scrollY === "number" ? window.scrollY : 0);
return;
}
var repoClr = ev.target.closest ? ev.target.closest("[data-gh-repo-clear]") : null;
if (repoClr) {
if (ev.preventDefault) ev.preventDefault();
state.repo = "all";
commitState();
return;
}
var repoBtn = ev.target.closest ? ev.target.closest("[data-gh-repo]") : null;
if (repoBtn) {
if (ev.preventDefault) ev.preventDefault();
var nextRepo = (repoBtn.getAttribute("data-gh-repo") || "").toLowerCase();
var pickId = repoBtn.getAttribute("data-gh-pick") || "";
var openView = repoBtn.getAttribute("data-gh-repo-open") || "";
if (nextRepo) {
state.repo = (state.repo === nextRepo && !pickId && !openView) ? "all" : nextRepo;
if (state.repo !== "all") {
state.domain = "all";
state.cat = "all";
state.scenario = "";
if (pickId) state.selected = pickId;
if (openView) state.view = openView;
else if (state.view === "collections") state.view = "workbench";
}
commitState();
}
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
if (state.newTab && typeof window.open === "function") window.open(href, "_blank", "noopener,noreferrer");
else window.location.href = href;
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
state.q = ""; state.domain = state.cat = state.has = state.arch = state.topo = state.source = state.repo = "all"; state.starMin = 0; state.sort = "default"; state.view = DEF_VIEW; state.selected = ""; state.scenario = "";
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
var TIP_SEL = ".gh-badge[title], .gh-chip-info[title], .gh-topo[title], .gh-status[title], .gh-star[title], .gh-copy-btn[title], .gh-try-btn[title], .gh-repo-pill[title], .gh-flagship[title], .gh-nav-item[title], .gh-src-pill[title], .gh-pref-btn[title], [data-gh-orig-title]";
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
var tag = el.classList.contains("gh-badge") ? t("能力原型", "Archetype")
: el.classList.contains("gh-try-btn") ? t("免安装试用", "Try Online")
: el.classList.contains("gh-repo-pill") ? t("所属合集仓", "Collection")
: el.classList.contains("gh-flagship") ? t("核心代表", "Flagship")
: el.classList.contains("gh-nav-item") ? t("分类范围", "Category")
: el.classList.contains("gh-src-pill") ? t("搜索来源", "Source")
: el.classList.contains("gh-pref-btn") ? t("浏览设置", "Preference")
: el.classList.contains("gh-chip-info") ? t("指标说明", "Metric")
: el.classList.contains("gh-topo") ? t("执行结构", "Topology")
: el.classList.contains("gh-status") ? t("收录状态", "Status")
: el.classList.contains("gh-star") ? t("GitHub 热度", "GitHub Stars") : t("命令预览", "Command");
var lines = raw.split("\n");
var first = lines[0] || "";
var rest = lines.slice(1).join("\n").trim();
var titleTxt = el.classList.contains("gh-pref-btn") ? tag : (text(el.textContent) || tag);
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
btn.textContent = col ? t("展开简介 ▼", "Expand ▼") : t("收起 ▲", "Collapse ▲");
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
btn.textContent = col ? t("展开快捷筛选 ▼", "Show Quick Filters ▼") : t("收起 ▲", "Collapse ▲");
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
btn.textContent = col ? t("展开筛选 ▼", "Show Filters ▼") : t("收起 ▲", "Collapse ▲");
}
if (remember) { try { localStorage.setItem("paintskills_controls_collapsed", col ? "1" : "0"); } catch (e) {} }
}
applyTheme(readTheme(), false);
state.newTab = readNewTab();
state.lang = readLang();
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
if (state.lang === "en") {
applyGalleryLang("en", false);
} else {
syncNewTabUi();
syncAll();
render();
renderCompareBar();
}
if (text(L.detailsHref) && typeof fetch === "function") {
fetch(text(L.detailsHref)).then(function (r) { return r.ok ? r.json() : null; }).then(function (map) {
if (!map || typeof map !== "object") return;
ENTRIES.forEach(function (e) {
var d = e && map[idOf(e)];
if (!d || typeof d !== "object") return;
Object.keys(d).forEach(function (k) {
if (k === "en" && d.en && typeof d.en === "object") {
e.en = Object.assign({}, e.en || {}, d.en);
return;
}
if (e[k] == null || (Array.isArray(e[k]) && !e[k].length)) e[k] = d[k];
});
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
export function renderGalleryHome({ entries, title, themesCss, wire = null, presetsById = Object.create(null), domains = [], categoryGroups = [], showFeatured = false, defaultView = "list", scenarios = [], spotlight = null, galleryUpdatedAt = null, externalDetailsHref = null, siteUrl = null, detailNewTab = false, collections = null }) {
  const safeView = ["workbench", "list", "cards", "table", "collections"].includes(defaultView) ? defaultView : "list";
  const galDateStr = str(galleryUpdatedAt);
  const extDetails = str(externalDetailsHref);
  const OMIT_UNUSED = new Set(["deliverables", "detailHref", "cardHref", "templatesHref", "heroThumb", "tokensEntry", "secondaryArchetypes", "tier", "presetKind", "presetTabLabel", "heroCaseId", "readOnly", "nodes"]);
  const WB_ONLY = new Set(["howSteps", "samplePrompt", "whenToUse", "presetPreviewNames", "setupRequires", "verdictCaveat", "heroSummary", "heroMetric"]);
  const WB_EN_ONLY = new Set(["howSteps", "samplePrompt", "whenToUse", "presetPreviewNames"]);
  const embeddedEntries = extDetails ? entries.map((e, idx) => {
    if (!e || typeof e !== "object") return e;
    const out = {};
    for (const [k, v] of Object.entries(e)) {
      if (OMIT_UNUSED.has(k)) continue;
      if (idx >= 3 && WB_ONLY.has(k)) continue;
      if (k === "en" && idx >= 3 && v && typeof v === "object") {
        const enOut = {};
        for (const [ek, ev] of Object.entries(v)) {
          if (WB_EN_ONLY.has(ek)) continue;
          if (ev === null || ev === undefined || ev === "" || (Array.isArray(ev) && !ev.length)) continue;
          enOut[ek] = ev;
        }
        if (Object.keys(enOut).length) out.en = enOut;
        continue;
      }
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
  const domainLabelsEn = { ...DOMAIN_LABEL_EN };
  const domainDescs = Object.create(null);
  const domainDescsEn = Object.create(null);
  for (const d of domList) {
    domainLabels[d.id] = d.label;
    domainLabelsEn[d.id] = d.labelEn || pick(DOMAIN_LABEL_EN, d.id) || d.label;
    if (d.desc) domainDescs[d.id] = d.desc;
    if (d.descEn) domainDescsEn[d.id] = d.descEn;
  }
  const groupLabels = Object.create(null);
  const groupLabelsEn = Object.create(null);
  for (const grp of Array.isArray(categoryGroups) ? categoryGroups : []) {
    const gid = str(grp?.id) || str(grp?.label);
    if (!gid) continue;
    if (str(grp?.label)) groupLabels[gid] = str(grp.label);
    if (str(grp?.labelEn)) groupLabelsEn[gid] = str(grp.labelEn);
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
    ? `<a class="gh-home-link" id="ghHomeLink" href="${esc(spotHomeHref)}">${esc(str(spotlight.homeLabel) || "← 返回主页")}</a>`
    : "";
  const detailLinkTargetInit = detailNewTab ? ' target="_blank" rel="noopener noreferrer"' : "";
  const spotlightHtml = spotlight && str(spotlight.title) ? (() => {
    const manualHref = safeHref(spotlight.manualHref);
    const ghHref = safeHref(spotlight.ghHref);
    const shHref = safeHref(spotlight.skillsShHref);
    const installCmd = str(spotlight.installCmd);
    const promptTxt = str(spotlight.promptText);
    return `<section class="gh-spot" id="ghSpot" aria-label="关于 ${esc(str(spotlight.title))}">
<div class="gh-spot-head">
          ${str(spotlight.badge) ? `<span class="gh-spot-badge" id="ghSpotBadge">${esc(str(spotlight.badge))}</span>` : ""}
<h2 class="gh-spot-title">${esc(str(spotlight.title))}</h2>
          ${str(spotlight.subtitle) ? `<span class="gh-spot-sub" id="ghSpotSub">${esc(str(spotlight.subtitle))}</span>` : ""}
<div class="gh-spot-mini">
            ${manualHref ? `<a class="gh-open" id="ghSpotManualMini" href="${esc(manualHref)}"${detailLinkTargetInit}>说明书 ›</a>` : ""}
            ${promptTxt ? `<button type="button" class="gh-spot-copy" data-spot-prompt-copy data-gh-copy="${esc(promptTxt)}">复制 AI 安装 Prompt</button>` : ""}
            ${ghHref ? `<a class="gh-open gh-open-ext" href="${esc(ghHref)}" target="_blank" rel="noopener noreferrer">GitHub ★</a>` : ""}
</div>
<button type="button" class="gh-spot-toggle" id="ghSpotToggle" data-gh-spot-toggle aria-expanded="true" aria-controls="ghSpot">收起 ▲</button>
</div>
<div class="gh-spot-left">
          ${str(spotlight.desc) ? `<p class="gh-spot-desc" id="ghSpotDesc">${esc(str(spotlight.desc))}</p>` : ""}
<div class="gh-spot-actions">
            ${manualHref ? `<a class="gh-open" id="ghSpotManualLink" href="${esc(manualHref)}"${detailLinkTargetInit}>${esc(str(spotlight.manualLabel) || "查看交互说明书 ›")}</a>` : ""}
            ${installCmd ? `<button type="button" class="gh-copy-btn" id="ghSpotInstallBtn" data-gh-copy="${esc(installCmd)}" title="${esc(installCmd)}">复制 npx 安装命令</button>` : ""}
            ${ghHref ? `<a class="gh-open gh-open-ext" id="ghSpotGhLink" href="${esc(ghHref)}" target="_blank" rel="noopener noreferrer">${esc(str(spotlight.ghLabel) || "GitHub / 点 Star ★")}</a>` : ""}
            ${shHref ? `<a class="gh-open gh-open-ext" href="${esc(shHref)}" target="_blank" rel="noopener noreferrer">skills.sh ↗</a>` : ""}
</div>
</div>
        ${promptTxt ? `<div class="gh-spot-prompt">
<div class="gh-spot-phead">
<span id="ghSpotPromptLabel">${esc(str(spotlight.promptLabel) || "复制给 AI 助手的一键安装 Prompt")}</span>
<button type="button" class="gh-spot-copy" data-spot-prompt-copy data-gh-copy="${esc(promptTxt)}">复制 AI 安装 Prompt</button>
</div>
<pre class="gh-spot-pbox" id="ghSpotPromptBox">${esc(promptTxt)}</pre>
</div>` : ""}
      </section>`;
  })() : "";

  const sourcesStripHtml = sources.length ? `<div class="gh-sources-strip" role="group" aria-label="搜索与收录来源">
<span data-i18n="srcLabel">搜索与收录来源（点击可筛选）：</span>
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
  const scenariosMeta = Object.create(null);
  const scenariosMetaEn = Object.create(null);
  for (const s of scList) {
    scenariosMeta[s.id] = { label: str(s.label), desc: str(s.desc) };
    scenariosMetaEn[s.id] = { label: str(s.labelEn) || str(s.label), desc: str(s.descEn) || str(s.desc) };
  }
  const scenariosHtml = scList.length ? `<div class="gh-scenarios" role="group" aria-label="按任务场景快速选型">
<span class="gh-sc-label" data-i18n="scLabel">按任务快选：</span>
          ${scList.map((s) => `<button type="button" class="gh-sc-btn" data-gh-scenario="${esc(s.id)}" data-sc-domain="${esc(str(s.domain) || "all")}" data-sc-cat="${esc(str(s.cat) || "all")}" data-sc-has="${esc(str(s.has) || "all")}" data-sc-q="${esc(str(s.q))}" aria-pressed="false"${str(s.desc) ? ` title="${esc(s.desc)}"` : ""}>${esc(s.label)}</button>`).join("")}
</div>` : "";
  const quickMetaParts = [
    ...(scList.length ? [`${scList.length} 项任务快选`] : []),
    ...(sources.length ? [`${sources.length} 个搜索来源`] : []),
  ];
  const quickMetaPartsEn = [
    ...(scList.length ? [`${scList.length} task presets`] : []),
    ...(sources.length ? [`${sources.length} sources`] : []),
  ];
  const quickSummary = quickMetaParts.join(" · ");
  const quickSummaryEn = quickMetaPartsEn.join(" · ");
  const quickHtml = (scenariosHtml || sourcesStripHtml) ? `<div class="gh-quick is-collapsed" id="ghQuick">
<div class="gh-quick-head">
<span class="gh-quick-title" data-i18n="quickTitle">快捷筛选</span>
<span class="gh-quick-summary" id="ghQuickStatus" data-base-summary="${esc(quickSummary)}" data-base-summary-en="${esc(quickSummaryEn)}">${esc(quickSummary)}</span>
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
  const hasZh = Object.fromEntries([["all", "全部"], ...readers.map((r) => [r.id, r.label])]);
  const readerHtml = readers.length ? `<div class="gh-pills" role="group" aria-label="筛选">${pills("data-gh-has", readers, "全部")}</div>` : "";

  // Visible Filter & Sort dropdowns
  const repoCountMap = new Map();
  const repoStarsMap = new Map();
  for (const e of entries) {
    const rk = str(e?.repo).toLowerCase() || (typeof e?.gh === "string" ? ((e.gh.match(/github\.com\/([^/?#]+\/[^/?#]+)/i)?.[1] || "").replace(/\.git$/i, "").toLowerCase()) : "");
    if (!rk) continue;
    repoCountMap.set(rk, (repoCountMap.get(rk) || 0) + 1);
    const st = hasStars(e) ? e.stars : 0;
    if (st > (repoStarsMap.get(rk) || 0)) repoStarsMap.set(rk, st);
  }
  const multiRepos = [...repoCountMap.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => ((repoStarsMap.get(b[0]) || 0) - (repoStarsMap.get(a[0]) || 0)) || (b[1] - a[1]) || a[0].localeCompare(b[0]));
  const repoSelHtml = multiRepos.length > 0 ? `<label class="gh-sel-wrap"><span data-i18n="lblRepo">合集仓</span><select class="gh-sel" id="ghRepoSelect" data-gh-repo-select aria-label="按合集仓筛选"><option value="all">全部合集仓</option>${multiRepos.map(([rk, n]) => `<option value="${esc(rk)}">${esc(rk)} (${n})</option>`).join("")}</select></label>` : "";
  const starSelHtml = starChoices.length ? `<label class="gh-sel-wrap"><span data-i18n="lblStars">Stars</span><select class="gh-sel" id="ghStarSelect" data-gh-star-select aria-label="按 Star 数筛选"><option value="0">全部 Stars</option>${starChoices.map((s) => `<option value="${s.min}">${esc(s.label)}</option>`).join("")}</select></label>` : "";
  const archSelHtml = archs.length ? `<label class="gh-sel-wrap"><span data-i18n="lblArch">原型</span><select class="gh-sel" id="ghArchSelect" data-gh-arch-select aria-label="按能力原型筛选"><option value="all">全部原型</option>${archs.map((a) => `<option value="${esc(a.id)}">${esc(a.label)} (${a.count})</option>`).join("")}</select></label>` : "";
  const topoSelHtml = topos.length > 1 ? `<label class="gh-sel-wrap"><span data-i18n="lblTopo">拓扑</span><select class="gh-sel" id="ghTopoSelect" data-gh-topo-select aria-label="按拓扑筛选"><option value="all">全部拓扑</option>${topos.map((tp) => `<option value="${esc(tp.id)}">${esc(tp.label)} (${tp.count})</option>`).join("")}</select></label>` : "";
  const sourceSelHtml = sources.length > 0 ? `<label class="gh-sel-wrap"><span data-i18n="lblSource">来源</span><select class="gh-sel" id="ghSourceSelect" data-gh-source-select aria-label="按搜索来源筛选"><option value="all">全部来源</option>${sources.map((s) => `<option value="${esc(s.id)}">${esc(s.label)} (${s.count})</option>`).join("")}</select></label>` : "";
  const sortKeys = Object.keys(SORT_LABEL).filter((k) => {
    if ((k === "starsDesc" || k === "starsAsc") && !anyStars) return false;
    if (k === "installsDesc" && !anyInstalls) return false;
    if (k === "updatedDesc" && !allDates.length) return false;
    return true;
  });
  const sortSelHtml = entries.length > 1 ? `<label class="gh-sel-wrap"><span data-i18n="lblSort">排序</span><select class="gh-sel" id="ghSortSelect" data-gh-sort-select aria-label="排序方式">${sortKeys.map((k) => `<option value="${esc(k)}">${esc(SORT_LABEL[k])}</option>`).join("")}</select></label>` : "";
  const hasFilterRow2 = Boolean(starSelHtml || archSelHtml || topoSelHtml || sourceSelHtml || repoSelHtml || sortSelHtml);

  const themeButtons = THEMES.map((id) => `<button type="button" class="gh-theme" data-gh-theme="${id}" aria-pressed="${id === "paper"}"><span class="gh-dot" style="background:${THEME_DOT[id]}"></span>${THEME_NAME[id]}</button>`).join("");
  const newTabTipInit = detailNewTab
    ? "详情页在新标签页打开：已开启（点击改为当前页打开）"
    : "详情页在当前页打开（点击改为新标签页打开）";
  const prefsHtml = `<div class="gh-prefs" role="group" aria-label="浏览偏好与语言">
<button type="button" class="gh-pref-btn gh-newtab-btn${detailNewTab ? " is-on" : ""}" id="ghNewTabToggle" data-gh-newtab aria-pressed="${detailNewTab ? "true" : "false"}" aria-label="${esc(newTabTipInit)}" title="${esc(newTabTipInit)}"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2.5h4v4"/><path d="M13.5 2.5 7 9"/><path d="M12.5 9.5v3a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3"/></svg></button>
<button type="button" class="gh-pref-btn gh-lang-btn" id="ghLangToggle" data-gh-lang data-lang="zh" aria-pressed="false" aria-label="切换画廊界面语言为英文 (English)" title="切换画廊界面语言为英文 (English)"><span class="gh-lang-zh">中</span><span class="gh-lang-sep">/</span><span class="gh-lang-en">EN</span></button>
</div>`;
  const featuredHtml = featured.length ? `<section class="gh-featured" aria-labelledby="ghFeatTitle">
<h2 class="gh-sec" id="ghFeatTitle"><span class="gh-sec-no" aria-hidden="true">01</span><span data-i18n="featTitle">精选推荐</span></h2>
<div class="gh-feat-grid" data-n="${featured.length}">${featured.map(({ entry, art }) => featuredCardHtml(entry, art)).join("")}</div>
      </section>` : "";
  const stat = (lbl, value, i18nKey) => `<div class="gh-stat"><dt data-i18n="${i18nKey}">${lbl}</dt><dd>${value}</dd></div>`;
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
<div class="gh-header-right">
<div class="gh-themes" role="group" aria-label="视觉风格切换">${themeButtons}</div>
${prefsHtml}
</div>
</div>
</header>
<div class="gh-app${hasNav ? "" : " gh-no-nav"}" id="ghApp">
${navHtml}
<main class="gh-main" id="ghMain" tabindex="-1">
<section class="gh-top" aria-label="概览">
<div class="gh-top-row">
<h1>${t} · Agent Skills 可视化说明书画廊</h1>
<dl class="gh-stats">
${stat("收录技能", stats.total, "statTotal")}${hasMix ? stat("交互说明书", manualCount, "statManual") : ""}${stat("含真实实战", stats.cases, "statCases")}${stat("含模板图鉴", stats.presets, "statPresets")}${stat("覆盖分类", stats.fields, "statFields")}
</dl>
</div>
${spotlightHtml}
${quickHtml}
</section>
${featuredHtml}
<section class="gh-index" aria-label="全部技能">
<div class="gh-controls" id="ghControls">
<div class="gh-controls-head">
<span class="gh-quick-title" data-i18n="controlsTitle">条件筛选</span>
<span class="gh-quick-summary" id="ghControlsStatus" data-base-summary="${esc([domList.length ? `${domList.length} 个领域` : "", "状态 / 星标 / 排序"].filter(Boolean).join(" · "))}" data-base-summary-en="${esc([domList.length ? `${domList.length} domains` : "", "Status / Stars / Sort"].filter(Boolean).join(" · "))}">${esc([domList.length ? `${domList.length} 个领域` : "", "状态 / 星标 / 排序"].filter(Boolean).join(" · "))}</span>
<span class="gh-count" id="ghCount" aria-live="polite">显示 ${entries.length} / ${entries.length} 个技能</span>
<div class="gh-tools">
${hasNav ? '<button type="button" class="gh-btn" id="ghNavToggle" data-gh-nav-toggle aria-expanded="true" aria-controls="ghNav">收起目录</button>' : ""}
<div class="gh-views" role="group" aria-label="视图">
<button type="button" class="gh-btn" data-gh-view="workbench" aria-pressed="${safeView === "workbench"}">分栏试看台</button>
<button type="button" class="gh-btn" data-gh-view="list" aria-pressed="${safeView === "list"}">紧凑列表</button>
<button type="button" class="gh-btn" data-gh-view="cards" aria-pressed="${safeView === "cards"}">摘要卡片</button>
<button type="button" class="gh-btn" data-gh-view="table" aria-pressed="${safeView === "table"}">对比速查表</button>
${multiRepos.length > 0 ? `<button type="button" class="gh-btn" data-gh-view="collections" aria-pressed="${safeView === "collections"}">合集仓</button>` : ""}
</div>
<button type="button" class="gh-spot-toggle" id="ghControlsToggle" data-gh-controls-toggle aria-expanded="true" aria-controls="ghControlsBody">收起 ▲</button>
</div>
</div>
<div class="gh-controls-body" id="ghControlsBody">
${domainsHtml ? `<div class="gh-controls-row gh-controls-domains">${domainsHtml}</div>` : ""}
${readerHtml ? `<div class="gh-controls-row">${readerHtml}</div>` : ""}
${hasFilterRow2 ? `<div class="gh-controls-row gh-controls-filters">
<div class="gh-selects">${starSelHtml}${repoSelHtml}${sourceSelHtml}${archSelHtml}${topoSelHtml}</div>
<div class="gh-tools">${sortSelHtml}<button type="button" class="gh-btn gh-reset-btn" id="ghResetBtn" data-gh-clear data-i18n="resetBtn" hidden>重置筛选</button></div>
</div>` : ""}
<details class="gh-legend">
<summary data-i18n="legendSummary">ⓘ 星标含义（★ vs 合集仓 ★）、搜索来源与标签说明（悬停任意标签也可看解释）</summary>
<div class="gh-legend-grid" id="ghLegendZh">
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
<div class="gh-legend-grid" id="ghLegendEn" hidden>
<div class="gh-legend-col">
<h4>★ vs Dashed "Monorepo ★"</h4>
<ul>
<li><strong>★ 12.3k (solid)</strong>: Single-skill repository where the GitHub star count reflects this skill directly</li>
<li><strong>Monorepo ★ 330.2k (dashed)</strong>: Multi-skill monorepo (e.g. anthropics/skills) sharing repository stars; compare with per-skill installs</li>
<li><strong>Discovery Sources</strong>: Aggregated from skills.sh, GitHub Search, official flagship repos, design-skills, and open video curated lists (≥ 500 ★, deduplicated)</li>
</ul>
</div>
<div class="gh-legend-col">
<h4>9 Capability Archetypes</h4>
<ul>
<li><strong>Taste &amp; Rule Filter</strong>: Enforces redlines and standards to block slop or bugs</li>
<li><strong>Template Pack / Skill Suite</strong>: Ships preset styles/layouts or routes stage sub-skills</li>
<li><strong>Workflow SOP / Reference KB</strong>: Ordered stage gates with retries, or on-demand API/pitfall lookup</li>
<li><strong>Tool Bridge / Audit &amp; Critique</strong>: Connects scripts/CLI/MCP, or critiques with targeted fixes</li>
<li><strong>Media Generator / Facilitator</strong>: Produces visual/audio assets, or clarifies specs via Q&amp;A</li>
</ul>
</div>
<div class="gh-legend-col">
<h4>Setup Tiers</h4>
<ul>
<li><strong>Zero-Dep</strong>: Pure prompt rules — install and run with no scripts or APIs</li>
<li><strong>Local Script</strong>: Bundles Node.js or Python scripts executed locally</li>
<li><strong>Browser / Engine</strong>: Uses local headless Chrome/Edge or local media/document engines</li>
<li><strong>External Service</strong>: Requires external APIs, MCP servers, or host integrations</li>
</ul>
</div>
<div class="gh-legend-col">
<h4>Entry Status &amp; Topologies</h4>
<ul>
<li><strong>Interactive Guide</strong> (solid accent bar): Offline visual guide with flow canvas, rules, and source refs</li>
<li><strong>Catalog Only</strong> (dashed muted row): Index metadata &amp; install command linking to GitHub</li>
<li><strong>Pipeline / Router / Filter / Loop</strong>: How internal steps are orchestrated</li>
</ul>
</div>
</div>
</details>
</div>
</div>
<div class="gh-repo-banner" id="ghRepoBanner" hidden></div>
<ul class="gh-list" id="ghList"></ul>
</section>
</main>
</div>
<footer class="gh-foot">
<span data-i18n="footLeft">${t} · 画廊首页</span>
<span data-i18n="footMid">由 PaintSkills 生成${galDateStr ? ` · 画廊更新于 ${esc(galDateStr)}` : ""}</span>
<span data-i18n="footRight">条目数据见 gallery-index.json</span>
</footer>
<div class="gh-cmp-bar" id="ghCmpBar" role="region" aria-label="技能对比篮" hidden></div>
<div class="gh-modal" id="ghModal" role="dialog" aria-modal="true" hidden>
<div class="gh-modal-box">
<div class="gh-modal-head"><span id="ghModalTitle">效果预览</span><button type="button" class="gh-btn" data-gh-modal-close data-i18n="modalClose">关闭 (Esc)</button></div>
<div class="gh-modal-body" id="ghModalBody"></div>
</div>
</div>
<script>
const DEFAULT_VIEW = ${JSON.stringify(safeView)};
const ENTRIES = ${safeEntries};
const LABELS = ${JSON.stringify({
siteTitle: title,
hasDomains: domList.length > 0,
hasZh,
detailNewTabDefault: Boolean(detailNewTab),
newTabKey: NEW_TAB_KEY,
langKey: GALLERY_LANG_KEY,
arch: ARCHETYPE_LABEL, archDesc: ARCHETYPE_DESC, cat: CATEGORY_LABEL, catDesc: CATEGORY_DESC, domain: domainLabels, domainDesc: domainDescs,
groups: groupLabels, scenarios: scenariosMeta,
topo: TOPOLOGY_LABEL, topoShort: TOPOLOGY_SHORT, topoDesc: TOPOLOGY_DESC,
setup: SETUP_LABEL, setupDesc: SETUP_DESC, token: TOKEN_LABEL,
rigor: RIGOR_LABEL, setupRank: SETUP_RANK, sort: SORT_LABEL,
source: SOURCE_LABEL, sourceShort: SOURCE_SHORT, sourceDesc: SOURCE_DESC,
themeNames: THEME_NAME,
...(spotlight ? {
  spotlight: {
    badge: str(spotlight.badge), subtitle: str(spotlight.subtitle), desc: str(spotlight.desc),
    manualLabel: str(spotlight.manualLabel) || "查看交互说明书 ›",
    ghLabel: str(spotlight.ghLabel) || "GitHub / 点 Star ★",
    homeLabel: str(spotlight.homeLabel) || "← 返回主页",
    promptLabel: str(spotlight.promptLabel) || "复制给 AI 助手的一键安装 Prompt",
    promptText: str(spotlight.promptText),
  },
} : {}),
en: {
  arch: ARCHETYPE_LABEL_EN, archDesc: ARCHETYPE_DESC_EN, cat: CATEGORY_LABEL_EN, catDesc: CATEGORY_DESC_EN,
  domain: domainLabelsEn, domainDesc: domainDescsEn,
  groups: groupLabelsEn, scenarios: scenariosMetaEn,
  topo: TOPOLOGY_LABEL_EN, topoShort: TOPOLOGY_SHORT_EN, topoDesc: TOPOLOGY_DESC_EN,
  setup: SETUP_LABEL_EN, setupDesc: SETUP_DESC_EN, token: TOKEN_LABEL_EN,
  rigor: RIGOR_LABEL_EN, sort: SORT_LABEL_EN,
  source: SOURCE_LABEL_EN, sourceShort: SOURCE_SHORT_EN, sourceDesc: SOURCE_DESC_EN,
  themeNames: THEME_NAME_EN,
  ...(spotlight ? {
    spotlight: {
      badge: str(spotlight.badgeEn) || str(spotlight.badge),
      subtitle: str(spotlight.subtitleEn) || str(spotlight.subtitle),
      desc: str(spotlight.descEn) || str(spotlight.desc),
      manualLabel: str(spotlight.manualLabelEn) || "Open Guide ›",
      ghLabel: str(spotlight.ghLabelEn) || "GitHub / Star ★",
      homeLabel: str(spotlight.homeLabelEn) || "← Home",
      promptLabel: str(spotlight.promptLabelEn) || "Copy AI Install Prompt",
      promptText: str(spotlight.promptTextEn) || str(spotlight.promptText),
    },
  } : {}),
},
galleryUpdatedAt: galDateStr, activeCutoff, detailsHref: extDetails,
...(collections && typeof collections === "object" && Object.keys(collections).length ? { collections } : {}),
rank: TOKEN_RANK, themes: THEMES, themeKey: THEME_KEY,
})};
${SCRIPT}
</script>
</body>
</html>`;
}
