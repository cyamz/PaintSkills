# PaintSkills

**Agent Skill + 零依赖编译器：把任意纯文本 `SKILL.md` 目录编译为 5/6 标签页离线交互说明书与 README 矢量能力卡片。**

`PaintSkills` 既是**零运行时依赖的 Node.js 18+ CLI 编译引擎**，也是一个**可直接安装的开源 Agent Skill**（支持 Claude Code / Cursor / Codex / Antigravity）。你只需让 AI 阅读目标技能目录并产出结构化数据，本地引擎即可确定性地编译出单文件离线网页（`index.html`）与 1200×520 静态矢量卡片（`card.svg`）。

![PaintSkills Card Preview](./examples/paintskills/card.svg)

---

## 核心特性

* **统一 IPO 视觉主轴 + 4 种确定性拓扑**：以「左：输入 → 中：流转 → 右：输出」展开，按技能内部机制匹配 `pipeline` / `router` / `filter` / `loop` 四套自动布局，支持鼠标滚轮缩放、拖拽平移与一键最大化，零手写坐标。
* **5/6 标签页零删减架构**：
  * `① 一眼看懂`：大白话导读、使用说明与五维事实速判条，按 **9 类能力原型** 自动启用起飞前检查单、子技能导航或只读边界条。
  * `② 怎么运转`：按「正常示例 → 红线拦截 → 超范围婉拒」有序排列的交互剧本；支持 **4 种可选巡检形象（小猫 / 小狐狸 / 猫头鹰 / 机器人）**、变速播放、单步演练、展开全步骤与外部能力模拟开关。
  * `③ 规则清单`：红线 / 机检 / 必做 / 建议四级筛选与搜索，点击卡片直接查看带行号的原文片段。
  * 可选 **`模板图鉴`**：内置 4 项及以上主题、版式或子命令时自动启用，超过 12 项另出独立 `templates.html`。
  * `④ 实际效果`：默认省 Token 关闭；开启 `--with-case` / `--case` 后按 **「最终结果 / 案例与需求 / 依据与过程」** 三栏拆分展示，支持 A/B 卷帘对比、多案例切换与标签筛选。
  * `⑤ 哪些没验证`：如实披露模拟能力、未演示分支、权限说明与文件 Token 占比解剖。
* **通用 + 专用术语气泡与抽屉**：内置常见基础术语与 6 项标准权限解释，技能可补充专用术语；正文自动标出悬浮提示，右上角可随时翻查完整术语表。
* **4 套视觉主题 + 一键下载离线整页**：内置 **暖纸期刊（默认）**、**深空夜航**、**工程蓝图**、**瑞士极简** 四套主题并自动记忆；页眉提供 **下载整页 HTML** 按钮，可一键打包为完全自包含的离线单文件。
* **Fail-Closed G1–G7 硬校验与自动目检**：先用本地扫描脚本生成目录事实底账，再执行 7 道校验闸门拦截虚构路径、越界行号、漏记规则与计数偏差；支持 `validate --audit-rules` 排查遗漏禁令，以及 `audit-page` 无头浏览器生成桌面/窄屏 Contact Sheet 目检图。
* **纯离线单文件 + README 卡片**：零 CDN 外链，双击即可在任意浏览器打开；同步输出 1200×520 静态矢量 `card.svg`。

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

## 本地 CLI 快速开始（Node.js 18+，零依赖无需 `npm install`）

```bash
# 1. 静态扫描目标 Skill 目录（产出 scan-manifest.json / outline.json / coverage.json / snippets.json）
node ./bin/paintskills.mjs scan ./skill -o ./.paintskills

# 2. 执行 G1–G7 Fail-Closed 校验（--audit-rules 额外核对是否有未收录的硬规则行）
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

## License

MIT
