# 设计与进度

本文件记录 PaintSkills 的设计取舍、当前进度、已知边界与下一步计划。
面向两类读者：接手这个仓库的人，以及要给新技能写 `skill-ir.json` 的 AI。

最后更新：2026-12-23 · v1.1.0 加固与双向借鉴升级

---

## 1. 定位

把任意 Agent Skill 目录（`SKILL.md` + `references/` + `scripts/`）编译成一个**离线单文件网页**和一张**静态能力卡片**。
网页要回答四个问题：这个技能是干什么的、怎么用、内部怎么运转、哪些话有据可查。

它不是"把 Markdown 排版好看"，也不是"自动生成架构图"。它的产出是一份**给非专家看的说明书**。

## 2. 三条不变量

改动这个项目时，以下三条优先于任何局部便利。

1. **数据源是 skill 目录本身**，不是旧 design 站点。旧成果只能作为补充材料并入，不能成为主数据。
2. **AI 负责语义，脚本只做取证、校验、渲染。** 脚本读不懂含义，让它"自动生成流程"只能产出似是而非的东西；AI 读得懂含义，但会写出技能里没有的内容。两者互为约束。
3. **让人简单看懂，专业词必须能被解释。** 术语不能靠读者自备背景知识；解释不是善意，是硬规则加校验。

## 3. 架构

```
skill 目录
   │  scan（脚本：只取证）
   ▼
scan-manifest.json + snippets.json
   │  AI：读技能，写语义拆解
   ▼
skill-ir.json  ──live-case.json（可选实战样本）
   │  validate（脚本：G1–G7 + 术语门）
   ▼
build（脚本：布局 + 模板 + 主题）
   ▼
dist/<id>.html + dist/<id>-card.svg
   │  gallery（可选）
   ▼
site/index.html
```

| 目录 | 职责 |
| --- | --- |
| `bin/paintskills.mjs` | CLI 入口：`scan` / `validate` / `build` / `gallery` / `import-design` |
| `src/scanner.mjs` | 目录扫描：文件清单、角色判定、Token 估算、权限与拓扑信号 |
| `src/validator.mjs` | G1–G7 校验 + 术语门（glossary 结构、缺导语、未解释术语）；G1 另查读者正文中的英文长句与脚本文件名；G3 查规则清单标题是否为文件名；G4 跑真实布局查节点是否超出画布；G5 查步骤连线是否从上一步节点连到本步节点；G7 查结论条计数句与规则册是否一致、标题是禁令的卡是否红线，`--audit-rules` 另列没被引用的硬规则行 |
| `src/builder.mjs` | 组装单文件页面，注入 IR、布局、切片、案例与内建术语表 |
| `src/design-import.mjs` | 把旧 design 数据合并进 IR 与 live-case（只补空的 overview 字段，不覆盖手写内容；design 导读另存 `design_guide` 供核对） |
| `src/layout/` `src/card-svg.mjs` `src/gallery.mjs` | 拓扑坐标计算、README 卡片、静态画廊 |
| `renderer/` | 页面骨架、运行时渲染、主题、内建术语表 `builtin-glossary.json` |
| `schemas/skill-ir.schema.json` | IR 字段契约 |
| `skill/` | 本工具自身的 Agent Skill 说明与参考文档 |
| `examples/` | 两个 v1.1 自家样例（`paintskills`、`high-end-visual-design`），第三方样例在 PaintSkills-Atlas |
| `test/fixtures/v1.0/` | 五个 v1.0 样例的冻结兼容性基线（原样搬迁；`design-taste-frontend/live-case.json` 只裁体积、不改形状） |
| `test/fixtures/t3.1/` | 四类原型样板（v1.1）与各自的证据包，契约测试的底座 |
| `test/` | 原生单测（`node:test`），17 个测试文件，条数见 §5 |

## 4. 已完成（M1）

### 4.1 说人话层

- 五个标签页改为**一眼看懂 / 怎么运转 / 规则清单 / 实际效果 / 哪些没验证**，技术原名放进 tooltip。
- 「实际效果」里的真实案例拆成子页签：**需求与依据**（依据、限制、版本做成角标，悬浮预览、点击固定）→ **实际页面**（嵌入框限高、打开时才加载、可加高或新窗口打开）→ 可选的附页（执行过程、结果与报告，`real.parts[]`）→ **过程与注意点**。多个案例用按钮切换（`live-case.cases[]`，最多 3 个；`tags[]` 可按标签筛选，标签页与案例标题区显示案例数量）。
- 实战页打磨：iframe 内嵌页留 14px 内边距（不再贴边）；「过程与注意点」的「限制与偏差」与正文留出间距；使用者后来自己跑出的好例子可追加到 `cases[]`（`tags[]` 加标签）。
- 流程图节点类型改为**判断 / AI 思考 / 脚本 / 查资料 / 人来定 / 筛选 / 可选**，每个类型带解释。
- 正文去掉 `INPUT/OUTPUT`、`Audit`、`Shadow DOM` 一类生硬说法。

### 4.2 术语表

- IR 新增 `glossary: [{ term, plain }]`；页面右上角"术语表"抽屉汇总全部术语。
- 正文中出现的术语自动加虚线下划线，悬停出解释（ui-taste 实测 66 处）。
- 内建 22 条常用词（Token、Agent、MCP、iframe、sandbox 等），IR 可补充技能专属词，同名时以 IR 为准。

### 4.3 design 旧成果吸收（打样）

`import-design` 把旧 design 的安装命令、来源链接、中文导读、执行顺序、何时用/别用、完整原文 HTML、真实案例合并进现有 IR 与 live-case，**不覆盖手写的 flow 与 catalog**。
页面因此多了：来源与安装区、导读与执行顺序、真实案例（内嵌 / 新窗口 / 查看代码）、完整原文折叠区、数据来源声明、页脚。

### 4.4 内建术语表单一来源

内建术语表原本在 `renderer/app.js` 里硬编码，校验器另有一份手抄列表，两边已经不一致。
现在唯一来源是 `renderer/builtin-glossary.json`：builder 读它注入页面数据，`app.js` 通过 `DATA.builtinGlossary` 读取，validator 读同一个文件。

### 4.5 术语检查修复

原检查的判定词表与内建集合完全相同，导致"用了术语但没解释"的警告**永远不会触发**。现改为：

- 只检查内建表之外、需要各技能自己解释的词（`EXTRA_JARGON`，当前为 `IR`、`manifest`）；
- 按词边界匹配（`manifests` 不再误报）；
- 只扫描给人看的文字，跳过 `code` / `id` / `ref` / `file` 等标识符字段；
- 术语表为空时同样执行，不再因"没有术语表"而跳过。

## 5. 当前状态

| 项目 | 状态 | 核对方式 |
| --- | --- | --- |
| 分支 | `upgrade/v1.1` 集成分支 | `git branch --show-current` |
| 测试 | 全部通过，0 失败（条数随测试增减，以命令输出为准） | `npm test` |
| `examples/` 两个 v1.1 样例 | `paintskills`、`high-end-visual-design` 0 error（`paintskills` 1 warning：未传 manifest，预期） | `npm run validate:self`；两个样例由 `npm test`（`test/t4.1-split.test.mjs`）钉住 |
| 四类原型样板（v1.1） | 四份 0 错 0 警（带各自的证据包），单页与四页画廊都能构建 | `npm test`（`test/fixtures/t3.1/`，由只读 `skill/` 文档的四个模型写出） |
| 字段参考 ↔ 校验器契约一致 | `skill/references/ir-fields.md` 的每张字段表、每个枚举与校验器逐项一致，骨架 0 error；Required 列逐行为真——写「yes」的字段删掉必报 error，写「no」的删掉不得报 | `npm test` |
| v1.0 兼容性基线 | 五个 v1.0 夹具原样冻结，不带 manifest 0 error，只报升级警告 | `npm test` |
| `paintskills` 校验 | 0 errors，1 warning（未传 manifest，预期） | `npm run validate:self` |
| 产物 | `dist/paintskills.html` 379KB，零外链 | `npm run build:self` |
| 页面实测 | 66 处术语悬停，术语抽屉正常，无脚本报错 | 无头 Chrome 检查 DOM |

## 6. 已知边界与风险

1. **`dist/` 被 git 忽略**，页面只存在于本机，线上要另建发布流程。
2. **"返回首页"默认指向 `../index.html`**，单独打开 `dist/` 里的页面会失效；需要 `--home` 指定或用 `gallery` 生成首页。
3. **只有 HTML 案例是真嵌入的**，6 个图片案例的资源复制还没做。
4. **完整原文区没有行级溯源**：来自旧 design 的 HTML 缓存，页面已明确标注这一点。
5. **v1.0 样例已移到 `test/fixtures/v1.0/` 与 PaintSkills-Atlas，原样冻结**（`design-taste-frontend/live-case.json` 只裁过体积，形状未动）；W5 会按 v1.1 重写。
6. **本机 `bun` 不在 PATH**，项目脚本一律用 `node`；不要在 shell 里内联带反斜杠或反引号的脚本，改 JSON 请用独立 `.mjs` 文件（历史上曾因此写坏数据并引入语法错误）。

## 7. 进度

| 里程碑 | 内容 | 状态 |
| --- | --- | --- |
| M1 | 说人话层、术语表、design 导入、内建术语单一来源 | 完成 |
| M2 | 证据包、批量构建、外置资产、design 混合路由接入（已在 v1.1 落地） | 完成 |

M2 候选与依赖：

| 项 | 内容 | 依赖 |
| --- | --- | --- |
| 1 | Scanner 证据包 | 无（是第 2 项的输入） |
| 2 | AI 逐技能写 IR | 1 |
| 3 | `build-all` 批量构建 + 分组索引 | 2 |
| 4 | 资源复制（图片/文件随页面产出） | 无 |
| 5 | 统一输出 ID 与路径，替换旧 design 详情页 | 3 |

## 8. 下一项设计草案：Scanner 证据包

### 8.1 要解决的问题

现有 `scan` 产出够写清单，不够写引用：

- `snippets.json` 每个文件只给**前 48 行**，后面的内容无从引用；
- 没有标题大纲，AI 写 `source_ref` 的行号只能估；
- 没有"必须覆盖哪些文件与章节"的清单，G3 只能按文件算覆盖率，`references/` 里一整节没提也查不出来。

### 8.2 产物结构

```
<outDir>/
  scan-manifest.json     文件清单、角色、行数、Token、权限与风险（保持不变）
  snippets.json          前 48 行摘录（保留，供轻量预览）
  outline.json           标题大纲：文件 → 标题层级、文本、起止行号
  fulltext/<file>.txt    逐行编号全文（仅在开启时产出）
  coverage.json          必覆盖清单：文件与标题，初始全部标记未引用
```

`outline.json` 形态（示意）：

```json
{
  "files": [
    { "path": "SKILL.md", "lines": 118,
      "headings": [
        { "level": 2, "text": "什么时候用", "start": 12, "end": 25 },
        { "level": 2, "text": "怎么运转", "start": 26, "end": 61 }
      ] }
  ],
  "unsupported": ["references/appendix.txt"]
}
```

### 8.3 命令与开关

- `scan <dir> -o <out>`：默认产出 manifest、snippets、outline、coverage（体积小）；
- 追加 `--full-text`：再产出 `fulltext/`，供 AI 引用任意行；
- `unsupported` 记录无法解析标题的文件（非 Markdown），避免静默漏掉。

### 8.4 校验器如何使用

- `validate <ir> --evidence <outDir>`：
  - **G2 升级**：引用的行号区间必须落在该文件真实行数内；若同时声明了标题，该标题区间必须包含引用区间。
  - **G3 升级**：`coverage.json` 中既未被节点、规则引用、也未在"哪些没验证"里交代的标题 → 先记为**警告**，稳定后再考虑升为错误。
- 不传 `--evidence` 时保持现有行为，向后兼容。

### 8.5 待定问题

1. 覆盖粒度按标题还是按段落——按标题成本低，但可能放过"一节里漏了三条规则"。
2. 标题解析只支持 Markdown 与 `#` 开头；代码块内的 `#` 需要排除。
3. 全文本会让扫描产物接近原文件体积，收益是 AI 不必再逐个读原文件，总量大致持平；轻量模式必须保留。

## 9. 决策记录

| 决策 | 理由 |
| --- | --- |
| 文件被脚本写坏时选择"重新导入"而非 `git checkout` | 恢复命令会丢掉当前工作区里更好的版本；先核实再动手 |
| M1 成果按层拆两个提交 | 功能改动交织在同一文件内，按功能拆需要切 hunk，风险高于收益 |
| 内建术语表放独立 JSON，不放代码里 | 渲染层与校验层是两份消费者，任何一份手抄都会漂移 |
| 术语检查只覆盖内建表之外的词 | 内建词渲染层一定会解释，重复检查只会产生噪音 |
| design 只做补充材料 | 旧 design 回答"是什么、怎么装"，本工具回答"怎么运转"，问题不同 |
| v1.1 的「必填」只在 `schema_version` 为 `"1.1"` 时生效 | 现有 v1.0 文件一个字节都不能改；必填与兼容只能靠条件表达两全 |
| live-case schema 的 v1.0 必填从 5 个放宽到只剩 `schema_version` | 旧 schema 要求的 `title` / `lead` / `meta_cards` / `subtabs` 在 3 份真实样例里有 2 份没有；过严的 schema 没人能用，手写的校验器才是真正的闸门 |

## 10. v1.1 契约与拆仓定案（2026-12-16 定案，2026-12-17 落 schema）

总控计划在另一个仓 `paintskills-upgrade-plan`（不随本仓发布），契约正文见其 `01-contract-v1.1.md`。本节只记结论。

### 10.1 IR / LiveCase v1.1 要点

| 主题 | 定案 |
| --- | --- |
| 能力原型 | `meta.archetype` 七选一：`taste_filter` / `template_pack` / `skill_suite` / `media_gen` / `audit_critique` / `tool_bridge` / `facilitator`；v1.1 必填，决定页面强化哪一块 |
| 领域分类 | `meta.category`：前 11 个取值对齐 design 站的 11 个分组，另有 6 个通用工程 / 效率类 |
| 五维速判 | `verdict`：硬核度、上下文负担、开箱门槛三组档位枚举，加一句话亮点、一句话注意、是否只读；v1.1 必填，每个档位必须有扫描事实或原文依据，禁止主观打分 |
| 规则分级 | `catalog[].items[].level`：`redline` / `checked` / `required` / `advice`；关键规则补 `do_dont` 正反例 |
| 模板图鉴 | `presets`：`theme_swatches` / `layout_wireframe` / `subskill_matrix` 三种；原型为 `template_pack` 或 `skill_suite` 时必填；超过 12 项另出独立 `templates.html` |
| 统一实战 | `live-case.json` 收敛为 `cases[]`，`kind` 六选一决定舞台；`assets_mode` 为 `external` 时解除 3 案例上限并外置资源 |
| 兼容 | 全部新增字段对 v1.0 可选；`schema_version` 允许 `"1.0"` 与 `"1.1"`；v1.1 的必填用 `if / then` 表达，只在 `"1.1"` 时生效 |

Schema 位置不变：`schemas/skill-ir.schema.json`、`schemas/live-case.schema.json`（draft 2020-12）。现有 8 个样例原样通过。校验逻辑仍由 `src/validator.mjs` 手写实现，schema 是它的对照物，不参与运行时。

### 10.2 方案 A 拆仓

- `PaintSkills` 瘦身为「Skill 本体 + 零依赖编译器」，只留 2 个轻量样例，体积 < 1 MB。
- 外部案例、实战包与画廊站迁入新仓 `PaintSkills-Atlas`，通过消费 `paintskills` CLI 编译发布。

### 10.3 design-skills 混合路由清单

`design-skills/data/paintskills-manifest.json` 由 `paintskills build-batch` 自动产出：键为 design 的 `skill.id`，值为独立页地址、模板页地址、原型、案例数、模板数、亮点与更新日期。命中的技能在原详情页的位置嵌入独立页（同源 iframe，站内地址 `#<group>/<id>[/<tab>]`），未命中的回退站内详情页，随时可发布、零死链。

## 11. v1.1 变更摘要（2026-12-17 → 2026-12-21，`upgrade/v1.1`）

`package.json` 随本分支升到 1.1.0。对外可见的变化：

- **IR / LiveCase v1.1**（第 10.1 节）：`archetype` 与速判 `verdict`、规则分级 `level`（红线 / 机检 / 必做 / 建议）与「别这么做 / 正确做法」、`cases[]` 多案例与六种案例舞台、`presets` v1.1、环境开关、披露块；v1.0 文件仍能校验与渲染。
- **校验器 G1–G7**：v1.0 的 G1–G6 升级到 v1.1 字段（速判交叉校验、证据行号与引文、章节覆盖含预设、值级预设、路径安全），新增 G7 规则册完整性——结论条计数句与规则册不符报错，标题是禁令却不是红线告警；`validate --audit-rules` 按需列出没被任何卡引用的硬规则行，和引用了一句禁令却不是红线的短卡。
- **渲染器**：首屏速判条与效果一瞥、规则页分级筛选、统一实战舞台（成果优先、对照稿卷帘、多案例与标签筛选）、模板图鉴页签（有预设时是第 6 个页签）、外置资源模式（`--assets-mode external`）、嵌入友好（`PaintCaseStage` / `PaintPresets` 挂载点）。
- **CLI**：`scan` 产出证据包（`outline.json` / `coverage.json` / 原型打分 / 全文切片）；`build-batch` 批量编译并产出 manifest；`import-design`（`--source` 时由目标目录渲染原文条）；`gallery` 画廊首页。
- **Skill 文档**：`skill/SKILL.md` 与 5 份参考手册按 v1.1 重写（`archetype-playbook.md`、`presets-guide.md`、`ir-fields.md`、`live-case-guide.md`、`ir-extraction.md`），`SKILL.md` 第 4b 节「自查五条」。
- **拆仓**（第 10.2 节）：样例库与画廊站迁到 `PaintSkills-Atlas`，本仓只留两个 v1.1 自家样例。
- **design-skills 接入**（第 10.3 节）：说明书嵌在站内，不整页跳转。

## 12. v1.1 工程加固与双向借鉴升级（2026-12-23）

- **单页体积治理**：`scanner.mjs` 限制单行与单文件摘录上限，修复子 `SKILL.md` 覆写根 frontmatter 与 YAML 注释误判标题；`builder.mjs` 按 IR 引用按需裁剪 `snippets`（5.2 MB 页面可压回 ~500 KB），补全 `baseline.image` 外置复制与源 `assets/` 递归复制，避免生成空 `assets/`。
- **校验器与 CLI 修复**：修复 `validator.mjs` `ENGLISH_RUN` 带 `/g` 导致 G6 `.test()` 漏检、补齐 `<link href>` 外链检测；CLI 帮助与 `buildMeta.compiler` 动态读取 `package.json` 版本号，修复 `--audit-rules` 布尔标志吞位置参数；`design-import.mjs` 避免双层 `<!DOCTYPE html>`、自动剥离 `atlas-note`/`section.record` 并统一来源标签。
- **原生 `#embed` 协议**：`renderer/` 原生识别 `#embed[&tab=...][&scheme=dark]`，在 `http://` 与真实双击 `file://` 下均无需访问 `contentDocument` 即可自适应高度、同步页签与暗黑偏好，并保留术语表抽屉与四主题切换。
- **画廊增强**：`gallery-home.mjs` 新增「对比速查表」视图与多维排序（Token 轻/重、规则数、零依赖优先）。
