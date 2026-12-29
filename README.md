# PaintSkills

**Agent Skill + 零依赖编译器：把任意纯文本 `SKILL.md` 编译为 5/6 标签页离线交互说明书与 README 矢量能力卡片。**

`PaintSkills` 既是**零运行时依赖的 Node.js 18+ CLI 工具**，也是一个**可直接安装的开源 Agent Skill**（支持 Claude Code / Cursor / Codex）与 **多领域静态画廊生成器**。本仓专注工具与 Skill 本体；第三方技能样例与在线展示画廊在独立仓库 [PaintSkills-Atlas](https://github.com/cyamz/PaintSkills-Atlas)（在线访问：[cyamz.top/PaintSkills-Atlas](https://cyamz.top/PaintSkills-Atlas/)）。

![PaintSkills Card Preview](./examples/paintskills/card.svg)

---

## 核心特性

* **统一 IPO 视觉主轴 + 4 种确定性拓扑**：无论什么类型的 Skill，均以「左：输入 → 中：流转 → 右：输出」展开，并根据内部机制自动匹配 `router` / `pipeline` / `filter` / `loop` 四套自动布局，零手写坐标。
* **5/6 标签页零删减架构**：`① 一眼看懂`（首屏五维速判条 + 效果一瞥 + 7 类能力原型差异化强化）、`② 怎么运转`（巡检小猫 + 变速/手动单步/展开全步骤 + 外部能力模拟开关）、`③ 规则清单`（红线/机检/必做/建议分级筛选与搜索）、可选 **`模板图鉴`**（超过 12 项自动另出 `templates.html`）、`④ 实际效果`（默认省 Token 关闭，开启 `--case` 后呈现纯净交付物舞台、A/B 卷帘对比、多案例与标签筛选）、`⑤ 哪些没验证`。技术原名保留在 tooltip 中。
* **原生嵌入协议（`#embed`）与多领域画廊**：独立页支持 `#embed[&tab=...][&scheme=dark]` 原生嵌入宿主站（`http://` 与直接双击 `file://` 均通过 `postMessage` 自适应高度与同步页签，保留术语表与主题切换）；`gallery` 首页支持**一级领域切换（设计审美 / 视频与动态短片 / 演示文稿与办公等）+ 细分分类联动 + 按任务快选**、**分栏试看台 / 紧凑列表 / 摘要卡片 / 对比速查表**四视图与多维排序。
* **术语表 + 悬停解释**：内建 22 条常用词，技能可用 `glossary` 补充；正文术语自动加虚线下划线与解释，右上角抽屉可查全表。
* **4 套视觉主题瞬切**：内置 **暖纸期刊（默认）**、**深空夜航**、**工程蓝图**、**瑞士极简**。
* **Fail-Closed G1–G7 硬校验**：先用本地脚本静态扫描目录真相，再对 AI 生成的 `skill-ir.json` 执行 7 道硬闸门，拦截幻觉路径、越界行号、偷懒删减，以及结论条里与规则册对不上的计数；`validate --audit-rules` 另按需列出没被任何卡引用的硬规则行，和引用了一句禁令却不是红线的短卡。
* **纯离线单文件 + README 卡片**：零 CDN 外链，双击即可打开；同步输出 1200×520 静态矢量 `card.svg`。

---

## 快速开始（Node.js 18+，零依赖无需 `npm install`）

```bash
# 1. 静态扫描目标 Skill 目录（产出 scan-manifest.json 与源码切片 snippets.json）
node ./bin/paintskills.mjs scan ./skill -o ./.paintskills

# 2. 执行 G1-G7 Fail-Closed 校验
npm run validate:self

# 3. 编译单文件离线交互页 + README 矢量卡片
node ./bin/paintskills.mjs build ./examples/high-end-visual-design/skill-ir.json --case ./examples/high-end-visual-design/live-case.json --out ./dist/high-end-visual-design.html   # 挂载 --case 实战包
node ./bin/paintskills.mjs build ./examples/paintskills/skill-ir.json --out ./dist/paintskills.html   # 默认省 Token 版
npm run build:self            # 自举案例：PaintSkills 拆解自己

# 4. 编译静态画廊（输出至 ./site/index.html）
npm run gallery

# 5. 运行零依赖原生单测
npm test
```

## 作为 Agent Skill 安装使用

通过 `skills` CLI（[skills.sh](https://skills.sh/cyamz/PaintSkills/paintskills)）一行安装到本机 Claude Code / Cursor / Codex / Antigravity 等 Agent：

```bash
# 一键全局安装 PaintSkills 技能
npx skills add cyamz/PaintSkills -g -y

# 零安装直接调用 CLI 引擎（Node.js 18+）
npx --yes github:cyamz/PaintSkills --help
```

也可直接将本仓库的 `skill/` 目录软链接或复制到你的 Agent Skills 目录（如 `~/.claude/skills/paintskills` 或项目 `.cursor/skills/paintskills`），然后对 Agent 说：

* 默认省 Token 模式：`用 PaintSkills 把 ./path/to/my-skill 编译成可视化介绍页和 README 卡片`
* 附带实战表现模式：`用 PaintSkills 解析 ./path/to/my-skill，开启 --with-case 附带一个真实执行对比案例`

## 持续集成与画廊部署分工

本仓定位为纯 Skill + 编译引擎，GitHub Actions 工作流（`.github/workflows/ci.yml`）在推送与 PR 时运行全量单测与自检；公开展示画廊的构建与 GitHub Pages 发布已独立迁至 [PaintSkills-Atlas](https://github.com/cyamz/PaintSkills-Atlas)（[在线地址](https://cyamz.top/PaintSkills-Atlas/)）。

## 吸收 design 站点数据（详情页迁移）

PaintSkills 可以把 `design` 站点已经整理好的技能数据合并进现有 IR，用生成的独立页替换 design 的 skill 详情页。合并内容包括：安装命令与来源链接、中文导读、何时用/别用、依赖、原文、相关技能，以及最直接的 **真实案例**（直接进入 ④ 实战表现，作为「真实案例」视图与原有前后对比并存）。

```bash
# 把 design 的数据合并进现有 IR 与 live-case（--source 指向目标技能目录时，
# 原文条改由该目录的 SKILL.md 渲染，不用 design 缓存——缓存可能是旧版本）
node ./bin/paintskills.mjs import-design ./examples/high-end-visual-design/skill-ir.json \
  --design ../design-skills --id <design-skill-id> \
  --source ./<skill-dir> \
  --case ./examples/high-end-visual-design/live-case.json

# 再按原流程编译独立页
node ./bin/paintskills.mjs build ./examples/high-end-visual-design/skill-ir.json \
  --case ./examples/high-end-visual-design/live-case.json \
  --out ./dist/high-end-visual-design.html

# 若页面放在 design/skills/<id>/ 下，可把“返回首页”指回 design 首页
node ./bin/paintskills.mjs build ./examples/high-end-visual-design/skill-ir.json \
  --case ./examples/high-end-visual-design/live-case.json \
  --out ../design/skills/<id>/index.html --home ../../index.html
```

`import-design` 只补充导入字段，不覆盖手写的 `flow` / `catalog`；默认原文来自 design 的 skills.sh 缓存（HTML），页面 ⑤ 透明交代会注明“非行级溯源”；给了 `--source <skill-dir>` 时，原文条由目标技能目录里的 SKILL.md 渲染而来，页面讲的就是这个版本。真实案例为 HTML 时直接内嵌并自动测高，为图片时按 prompts 渲染图集。

## 投稿约定

第三方技能样例与展示画廊在独立仓库 [PaintSkills-Atlas](https://github.com/cyamz/PaintSkills-Atlas)：在它的 `skills-ir/<your-skill>/` 下提交轻量 `skill-ir.json`（及可选的 `snippets.json`、`live-case.json`），Atlas 的 GitHub Actions 会自动执行全量 `validate` 并实时编译发布到 GitHub Pages 展示画廊。本仓只收 PaintSkills 自家的两个样例（`examples/paintskills/` 与 `examples/high-end-visual-design/`）。

### 提交前自检（贡献者专用）

画廊首页的读者只是想读懂一个 Skill，所以那里不放工具。自检请走命令行（在 PaintSkills-Atlas 仓库里）：

```bash
# 结构 + 预算 + 布局 + 规则册（G1–G7，Fail-Closed，唯一可信的校验口径）
npx paintskills validate ./skills-ir/<your-skill>/skill-ir.json --manifest .scan/scan-manifest.json

# 编译单文件离线页，本地打开看四个主题和五个标签页
npx paintskills build ./skills-ir/<your-skill>/skill-ir.json
```

只为看字段而想快速扫一眼 IR？直接在编辑器里看 JSON 即可；别把半成品 IR 拖进画廊首页，那既不是校验，也没有读者需要它。

## License

MIT
