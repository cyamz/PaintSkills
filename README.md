<h1 align="center">PaintSkills</h1>

<p align="center">
  <strong>Agent Skill + 零依赖编译器：把任意 <code>SKILL.md</code> 目录编译为多页签离线交互说明书、独立模板图鉴页与 README 矢量卡片。</strong>
</p>

<p align="center">
  <strong>简体中文</strong> · <a href="./README.en.md">English</a> · <a href="./README.ja.md">日本語</a>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache--2.0%20%2B%20Attribution-blue.svg" alt="License: Apache-2.0 with Attribution" /></a>
  <img src="https://img.shields.io/badge/Node.js-18%2B%20零运行时依赖-brightgreen.svg" alt="Node.js 18+ Zero Runtime Dependencies" />
  <a href="https://skills.sh/cyamz/PaintSkills/paintskills"><img src="https://img.shields.io/badge/skills.sh-npx%20skills%20add-orange.svg" alt="Install via skills.sh" /></a>
</p>

`PaintSkills` 既是**零运行时依赖的 Node.js 18+ CLI 编译引擎**，也是一个**可直接安装的开源 Agent Skill**（支持 Claude Code / Cursor / Codex / Antigravity）。你只需让 AI 阅读目标技能目录并产出结构化数据，本地引擎即可确定性地编译出单文件离线交互说明书（`index.html`）、超量自动拆出的独立模板图鉴页（`templates.html`）以及 1200×520 静态矢量卡片（`card.svg`）。

---

## 视觉效果一览

### 4 套视觉主题 × 4 种可选巡检形象（暖纸期刊 / 深空夜航 / 工程蓝图 / 瑞士极简）

![PaintSkills 4 Themes and 4 Patrol Mascots](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-themes-4grid.png)

### 真实效果对比与多风格实战舞台（`④ 实际效果`）

| 前后对比舞台：默认 AI 模板 vs 启用 Skill 成品 | 同题多风格舞台：三套设计方向并排比较 |
| :---: | :---: |
| ![Before and After Live Case Stage](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-live-case-before-after.png) | ![Multi-Variant Live Case Stage](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-live-case-variants.png) |

### 独立模板图鉴页（`templates.html`）与交互流程图（`② 怎么运转`）

| 独立全屏模板图鉴（超 12 项自动生成，支持检索与一键复制指令） | 交互 IPO 流程画布（缩放/拖拽、红线打回闭环与 4 形象切换） |
| :---: | :---: |
| ![Standalone Templates Catalog](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-templates-standalone.png) | ![Interactive Flow Studio](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-flow-mascots-dark.png) |

### 全景首屏（`① 一眼看懂`）与原文溯源规则册（`③ 规则清单`）

| ① 一眼看懂：大白话导读 + 五维事实速判条 | ③ 规则清单：红线分级 + 行号级原文抽屉（工程蓝图主题） |
| :---: | :---: |
| ![Overview and Five-Dimension Verdict](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-overview-verdict.png) | ![Rulebook with Source Drawer](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-rules-drawer-blueprint.png) |

### 同步输出 README 矢量能力卡片（`card.svg`）

![PaintSkills README Card Preview](./examples/paintskills/card.svg)

---

## 产出页面与标签结构

PaintSkills 按目标 Skill 的体量自动组织页面，而不是固定套壳：

| 产物文件 | 内容与启用条件 |
| :--- | :--- |
| **`index.html`（主交互说明书）** | 固定 **5 大核心页签**：`① 一眼看懂`（按 **9 类能力原型**自动启用检查单 / 子技能导航 / 只读边界条）、`② 怎么运转`（IPO 交互画布 + 示例/红线拦截/婉拒有序剧本 + 4 种巡检形象）、`③ 规则清单`（红线 / 机检 / 必做 / 建议分级检索与原文溯源）、`④ 实际效果`（默认省 Token 关闭；开启后按「最终结果 / 案例与需求 / 依据与过程」三栏拆分）、`⑤ 哪些没验证`（模拟项、省略分支、权限与 Token 占比）。 |
| **可选第 6 页签「模板图鉴」** | 当目标 Skill 内置 **4 套及以上**主题、版式或子命令时自动启用，展示真实色板、预览卡或子命令矩阵。 |
| **`templates.html`（独立图鉴页）** | 当模板/风格/子命令超过 **12 项**（可配阈值）时自动在同目录另出全屏独立检索页，避免主页面拥挤。 |
| **`card.svg`（README 矢量卡）** | 同步输出 1200×520 静态 SVG 能力卡片，零外链可直接嵌进仓库 README。 |

---

## 核心特性

* **统一 IPO 视觉主轴 + 4 种确定性拓扑**：以「左：输入 → 中：流转 → 右：输出」展开，按技能机制匹配 `pipeline` / `router` / `filter` / `loop` 自动布局，支持滚轮缩放、拖拽平移与一键最大化。
* **4 种可选巡检形象 + 4 套主题瞬切**：`② 怎么运转` 内置 **小猫 / 小狐狸 / 猫头鹰 / 机器人** 实时切换；全页支持 **暖纸期刊 / 深空夜航 / 工程蓝图 / 瑞士极简** 四套主题并自动记忆。
* **一键下载完整单文件 HTML**：页眉提供 **下载整页 HTML** 按钮，可将样式、脚本、源码片段与相对资源内联打包为完全离线的单文件分享。
* **通用 + 专用术语气泡**：内置常见术语与 6 项标准权限解释，正文自动标出悬浮提示，右上角抽屉可翻查全表。
* **Fail-Closed G1–G7 硬校验 + 自动目检**：先静态扫描生成目录事实底账，再执行 7 道闸门拦截虚构路径、越界行号与计数偏差；支持 `--audit-rules` 排查漏记禁令及 `audit-page` 无头浏览器生成桌面/窄屏 Contact Sheet 目检图。

---

## 作为 Agent Skill 安装使用

通过 `skills` CLI（[skills.sh](https://skills.sh/cyamz/PaintSkills/paintskills)）一行安装到本机 Claude Code / Cursor / Codex / Antigravity 等 Agent：

```bash
# 一键全局安装 PaintSkills 技能
npx skills add cyamz/PaintSkills -g -y

# 零安装直接调用 CLI 引擎（需要 Node.js 18+）
npx --yes github:cyamz/PaintSkills --help
```

也可直接将本仓库的 `skill/` 目录软链接或复制到你的 Agent Skills 目录（如 `~/.claude/skills/paintskills` 或项目 `.cursor/skills/paintskills`），然后对 Agent 说：

* **默认省 Token 模式（不执行实战案例）**：`用 PaintSkills 把 ./path/to/my-skill 做成离线交互讲解页和 README 卡片`
* **附带实战表现模式（先让你挑方向，再真跑 1 个案例）**：`用 PaintSkills 解析 ./path/to/my-skill，开启 --with-case 附带实战表现`

---

## 本地 CLI 快速开始（Node.js 18+，零依赖）

```bash
# 1. 静态扫描目标 Skill 目录（产出 scan-manifest.json / outline.json / coverage.json / snippets.json）
node ./bin/paintskills.mjs scan ./skill -o ./.paintskills

# 2. 执行 G1–G7 Fail-Closed 校验（--audit-rules 额外核对未收录的硬规则行）
node ./bin/paintskills.mjs validate ./.paintskills/skill-ir.json \
  --manifest ./.paintskills/scan-manifest.json \
  --evidence ./.paintskills --audit-rules
npm run validate:self

# 3. 编译单文件离线交互页 + README 矢量卡片
node ./bin/paintskills.mjs build ./examples/paintskills/skill-ir.json \
  --out ./dist/paintskills.html \
  --card ./dist/paintskills-card.svg
node ./bin/paintskills.mjs build ./examples/high-end-visual-design/skill-ir.json \
  --case ./examples/high-end-visual-design/live-case.json \
  --out ./dist/high-end-visual-design.html
npm run build:self

# 4. 无头浏览器自动目检（自动探测本机 Chrome / Edge / Chromium，或用 CHROME_PATH 指定）
node ./bin/paintskills.mjs audit-page ./dist/paintskills.html --out-sheet ./dist/audit-sheet.png

# 5. 运行零依赖原生单测
npm test
```

### 常用维护与导出命令

```bash
# 检测目标 Skill 源文件变动并自动修复偏移行号
node ./bin/paintskills.mjs diff-stale ./.paintskills/skill-ir.json --source ./path/to/skill --refresh-hashes

# 以 G1–G7 校验为闸门，应用原子 JSON Patch 修改
node ./bin/paintskills.mjs patch ./.paintskills/skill-ir.json ./fix.patch.json

# 将真实 Agent 执行日志（JSONL）嵌入「② 怎么运转」回放
node ./bin/paintskills.mjs build ./.paintskills/skill-ir.json --trace ./run.jsonl --out ./dist/replay.html

# 导出多节拍故事板截图或 GIF/MP4 演示
node ./bin/paintskills.mjs record ./dist/paintskills.html --story ./dist/story
```

---

## 开源协议与署名要求

本项目采用 **[Apache License 2.0](./LICENSE)** 协议并附带 **[NOTICE](./NOTICE)** 署名声明（Apache-2.0 第 4(d) 条）：

> **引用与二次使用必须注明原作者**：无论用于开源项目、商业产品、文章介绍、二次修改或衍生展示页，凡使用或引用 PaintSkills 的代码、Skill 规范或编译成果，均须保留 [NOTICE](./NOTICE) 文件并在显著位置注明原作者 **`cyamz`** 及项目链接 `https://github.com/cyamz/PaintSkills`。
