<h1 align="center">PaintSkills</h1>

<p align="center">
  <strong>Agent Skill + Zero-Dependency Compiler: Turn any <code>SKILL.md</code> directory into a multi-tab offline interactive visual guide, standalone template catalog, and README SVG card.</strong>
</p>

<p align="center">
  <a href="./README.md">简体中文</a> · <strong>English</strong> · <a href="./README.ja.md">日本語</a>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache--2.0%20%2B%20Attribution-blue.svg" alt="License: Apache-2.0 with Attribution" /></a>
  <img src="https://img.shields.io/badge/Node.js-18%2B%20Zero%20Deps-brightgreen.svg" alt="Node.js 18+ Zero Runtime Dependencies" />
  <a href="https://skills.sh/cyamz/PaintSkills/paintskills"><img src="https://img.shields.io/badge/skills.sh-npx%20skills%20add-orange.svg" alt="Install via skills.sh" /></a>
</p>

`PaintSkills` is both a **zero-runtime-dependency Node.js 18+ CLI compiler** and an **installable open-source Agent Skill** (compatible with Claude Code, Cursor, Codex, and Antigravity). Have your AI read a Skill directory and emit structured JSON; the local deterministic engine compiles a self-contained offline HTML guide (`index.html`), an automatic standalone template catalog (`templates.html`) for large preset packs, and a 1200×520 static vector card (`card.svg`).

---

## Visual Showcase

### 4 Built-in Themes × 4 Selectable Patrol Mascots (Paper / Archify / Blueprint / Swiss)

![PaintSkills 4 Themes and 4 Patrol Mascots](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-themes-4grid.png)

### Live Case Stages: Before/After & Multi-Variant Comparison (`Tab 4`)

| Before/After Stage: Default AI Output vs Skill Deliverable | Multi-Variant Stage: 3 Directions Side by Side |
| :---: | :---: |
| ![Before and After Live Case Stage](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-live-case-before-after.png) | ![Multi-Variant Live Case Stage](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-live-case-variants.png) |

### Standalone Templates Catalog (`templates.html`) & Interactive Flow Canvas (`Tab 2`)

| Standalone Full-Page Templates Catalog (auto-emitted past 12 items) | Interactive IPO Flow Studio (zoom/pan, retry loop & 4 mascots) |
| :---: | :---: |
| ![Standalone Templates Catalog](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-templates-standalone.png) | ![Interactive Flow Studio](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-flow-mascots-dark.png) |

### Overview & Five-Dimension Verdict (`Tab 1`) and Source-Grounded Rulebook (`Tab 3`)

| Overview Cards + Evidence-Backed 5-Dimension Verdict | Graded Redline Rulebook + Line-Numbered Source Drawer |
| :---: | :---: |
| ![Overview and Five-Dimension Verdict](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-overview-verdict.png) | ![Rulebook with Source Drawer](https://raw.githubusercontent.com/cyamz/PaintSkills/assets/screenshots/ps-rules-drawer-blueprint.png) |

### Static README Vector Card (`card.svg`)

![PaintSkills README Card Preview](./examples/paintskills/card.svg)

---

## Output Pages & Tab Architecture

PaintSkills adapts its output pages to the target Skill's complexity:

| Artifact | Purpose & Activation |
| :--- | :--- |
| **`index.html` (Main Interactive Guide)** | **5 core tabs**: Overview (adapts across **9 capability archetypes** with automatic preflight checklists, sub-skill navigators, and read-only boundary bars), Interactive Flow (IPO canvas, canonical `hit → violation → miss` scenarios, 4 selectable mascots), Full Rulebook (redline/checked/required/advice filtering + source drawer), Live Cases (off by default to save tokens; splits into Deliverable / Brief / Process sub-tabs when enabled), and Unverified Disclosure (simulated switches, omitted branches, permissions & token breakdown). |
| **Optional 6th Tab: Templates / Presets** | Automatically appears when a Skill ships **4 or more** themes, layout templates, or sub-commands, showing real color swatches, visual cards, or a command matrix. |
| **`templates.html` (Standalone Catalog)** | Automatically generated alongside `index.html` whenever presets exceed **12 items** (configurable threshold), providing full-screen search and filtering. |
| **`card.svg` (README Card)** | A 1200×520 static vector summary card ready to embed in any repository README. |

---

## Key Features

* **Unified IPO Canvas & 4 Deterministic Topologies**: Automatically lays out `pipeline`, `router`, `filter`, or `loop` graphs with zero hand-coded coordinates, plus mouse-wheel zoom, drag-to-pan, and maximize controls.
* **4 Selectable Patrol Mascots & 4 Instant Themes**: Switch live among **Cat / Fox / Owl / Robot** in the Flow playback bar, and toggle **Paper / Archify / Blueprint / Swiss** themes with `localStorage` persistence.
* **One-Click Single-File HTML Export**: Header **Download Full HTML** button bundles CSS, JS, snippets, and relative assets into a shareable standalone offline file.
* **General + Skill-Specific Glossary Tooltips**: Built-in common terms and all six standard permission labels with theme-matched hover tooltips and a searchable drawer.
* **Fail-Closed G1–G7 Validation & Visual Audit**: Static directory scanning + 7 validation gates block hallucinated paths, out-of-bounds line numbers, and mismatched counts; includes `--audit-rules` and headless Chrome/Edge `audit-page` Contact Sheet auditing.

---

## Install as an Agent Skill

Install globally for Claude Code, Cursor, Codex, or Antigravity via [skills.sh](https://skills.sh/cyamz/PaintSkills/paintskills):

```bash
# Install PaintSkills globally
npx skills add cyamz/PaintSkills -g -y

# Run the zero-install CLI engine directly (Node.js 18+)
npx --yes github:cyamz/PaintSkills --help
```

Or copy/symlink `skill/` into your Agent Skills directory (e.g. `~/.claude/skills/paintskills`), then prompt your agent:

* **Token-saving default (no live case execution)**: `Use PaintSkills to compile ./path/to/my-skill into an offline interactive visual guide and README card`
* **With real live case (`--with-case`)**: `Use PaintSkills on ./path/to/my-skill with --with-case to include a real execution showcase`

---

## Local CLI Quick Start (Node.js 18+, Zero Dependencies)

```bash
# 1. Scan target Skill directory (scan-manifest.json / outline.json / coverage.json / snippets.json)
node ./bin/paintskills.mjs scan ./skill -o ./.paintskills

# 2. Run Fail-Closed G1-G7 validation (--audit-rules flags uncited hard-rule lines)
node ./bin/paintskills.mjs validate ./.paintskills/skill-ir.json \
  --manifest ./.paintskills/scan-manifest.json \
  --evidence ./.paintskills --audit-rules
npm run validate:self

# 3. Compile standalone offline HTML guide + README SVG card
node ./bin/paintskills.mjs build ./examples/paintskills/skill-ir.json \
  --out ./dist/paintskills.html \
  --card ./dist/paintskills-card.svg
node ./bin/paintskills.mjs build ./examples/high-end-visual-design/skill-ir.json \
  --case ./examples/high-end-visual-design/live-case.json \
  --out ./dist/high-end-visual-design.html
npm run build:self

# 4. Automated headless Chrome/Edge visual audit (auto-detects Chrome/Edge or uses CHROME_PATH)
node ./bin/paintskills.mjs audit-page ./dist/paintskills.html --out-sheet ./dist/audit-sheet.png

# 5. Run native zero-dependency tests
npm test
```

### Maintenance & Export Commands

```bash
# Detect upstream Skill edits and auto-repair shifted line ranges
node ./bin/paintskills.mjs diff-stale ./.paintskills/skill-ir.json --source ./path/to/skill --refresh-hashes

# Apply atomic RFC 6902 JSON Patch gated by G1-G7 validation
node ./bin/paintskills.mjs patch ./.paintskills/skill-ir.json ./fix.patch.json

# Embed a real Agent JSONL execution trace into Tab 2 replay
node ./bin/paintskills.mjs build ./.paintskills/skill-ir.json --trace ./run.jsonl --out ./dist/replay.html

# Export deterministic beat storyboards or GIF/MP4 walkthroughs
node ./bin/paintskills.mjs record ./dist/paintskills.html --story ./dist/story
```

---

## License & Attribution

Licensed under the **[Apache License 2.0](./LICENSE)** with a mandatory **[NOTICE](./NOTICE)** file (Apache-2.0 Section 4(d)):

> **Author Attribution Required**: Whenever you use, cite, redistribute, modify, or publish derivative works, articles, or showcases based on PaintSkills, you MUST retain the [NOTICE](./NOTICE) file and visibly credit the original author **`cyamz`** with a link to `https://github.com/cyamz/PaintSkills`.
