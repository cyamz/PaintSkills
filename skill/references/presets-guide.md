# PaintSkills Presets Guide (`presets`, v1.1)

Load this when the target Skill ships several themes, layout templates, or
sub-skill commands (Ground Rule 12).

## When `presets` is required

- The Skill has **4 or more** parallel themes / layouts / sub-skill commands
  (`scan-manifest.json` → `verdict_signals.preset_candidates.count` is the
  hint; count the real options in the source).
- Or `meta.archetype` is `template_pack` / `skill_suite` — the validator fails
  without `presets` (G3).
- Fewer than 4 options: describe them as ordinary `advice` rules instead.

**What counts as a preset:** a choice the Skill offers ITS users over what it
produces — a theme, a layout, a style, a sub-command. A tool's own
configuration knobs (CLI flags, verbosity levels, the page themes a renderer
ships with, internal modes) are NOT presets; they belong in `overview.how_to_use`
or `env_toggles`. Options listed inside the text ("pick one of these three")
count like folder-based ones, family by family: a family with fewer than four
options the user can choose is not a catalogue. A mode the Skill picks by
itself, silently, is not a choice and therefore not a preset.

**Threshold:** when `items` is longer than `standalone_threshold` (default
`12`), the builder also writes a standalone `templates.html`. You do nothing
extra for that — just keep every item complete.

## Three kinds — pick exactly one `presets.kind`

| `kind` | 中文 | Use for | Each item must carry |
| :--- | :--- | :--- | :--- |
| `theme_swatches` | 色板 / 主题 / 排版预设 | Colour palettes, themes, typography presets | `swatches` (HEX) or `preview_tokens` |
| `layout_wireframe` | 海报 / 封面 / 版式模板 | Posters, covers, page layouts, diagrams | `thumb` (real image) or `wireframe` (controlled id) |
| `subskill_matrix` | 套件子命令矩阵 | A suite's sub-skills / slash commands | `command` (or a `summary` that says what it does) |

Common fields for every item: `id`, `name`, `summary` (required), `group`,
`tags`, `prompt_tpl`, `source_ref`.

**One `kind` per Skill.** `presets` is a single object. A Skill that ships more
than one family (themes AND sub-commands, say) still picks ONE `kind`: the
family its archetype names — `skill_suite` → `subskill_matrix`, `template_pack`
→ the style or layout family — otherwise the family the reader asks about
first (the larger one on a tie). Never add a second `presets`. The other family
is described in a few lines of `overview.how_to_use`, and its options become
`advice` rules in the catalog when they are rules; nothing is dropped (Ground
Rule 3).

## `theme_swatches`

```json
{
  "kind": "theme_swatches",
  "tab_label": "模板图鉴",
  "intro": "内置 10 套开箱即用的视觉主题，点选任意主题可复制对应触发指令。",
  "standalone_threshold": 12,
  "filter_groups": ["全部", "浅色印刷", "深色科技", "高对比极简"],
  "items": [
    {
      "id": "swiss-editorial",
      "name": "瑞士网格期刊",
      "group": "浅色印刷",
      "summary": "高反差黑白红网格、严格基线对齐，适合长文与技术文档。",
      "tags": ["浅色", "网格", "高可读"],
      "swatches": ["#F8FAFC", "#FFFFFF", "#0F172A", "#EA580C"],
      "preview_tokens": {
        "bg": "#F8FAFC", "surface": "#FFFFFF", "ink": "#0F172A",
        "muted": "#475569", "accent": "#EA580C", "border": "#0F172A", "radius": "2px"
      },
      "prompt_tpl": "请用 theme-factory 的「瑞士网格期刊」主题，为我设计……",
      "source_ref": { "file": "themes/swiss-editorial.md", "lines": [1, 45] }
    }
  ]
}
```

Rules:
- **Colours come from the target Skill's own files.** The HEX values above are
  an illustration of the shape only. Copy real values from the Skill's theme /
  token files; never invent a palette. If the Skill names a colour without a
  HEX value, omit that swatch rather than guess.
- `preview_tokens` has seven keys: `bg`, `surface`, `ink`, `muted`, `accent`,
  `border` (HEX) and `radius` (CSS value). The page renders a miniature UI
  sample from them, isolated inside the card so the page theme never bleeds in.
- `swatches`: 3–6 colours that identify the theme at a glance.
- `filter_groups` are the family names; every item's `group` is one of them.

## `layout_wireframe`

- Prefer `thumb`: a relative path to a REAL sample image of that layout. In
  `external` assets mode the builder copies it next to the page.
- No image? Set `thumb` to `null` and pick the `wireframe` id whose skeleton
  matches: `split_hero` | `editorial_grid` | `poster_center` | `cards_3col` |
  `timeline` | `matrix`. The page draws a monochrome architectural wireframe
  from it. Never pick one "to look nice" — it must match the layout. The six
  skeletons are page-level; for a component-level template (a button, a card,
  a badge) take the nearest one and say what the template really is in `summary`
  and `tags`. A workable mapping: card / grid / tile families → `cards_3col`;
  stacked rows, forms, lists → `timeline`; a single control or a hero-like
  block → `split_hero`; one centred object (an icon button, a badge) →
  `poster_center`; tables, mappings, matrices → `matrix`; two-pane layouts →
  `split_hero` or `editorial_grid`.
- Name the medium and ratio in `tags` (e.g. `16:9`, `竖版海报`, `封面`).
- If a live case was produced with this template, set `case_id` to that case's
  `id`; the page then offers "看此模板实跑".

## `subskill_matrix`

- Order `filter_groups` by the stage people USE them in (初始化 / 创建 / 打磨 /
  评审), never alphabetically.
- Each item: `command` in its real form (`/impeccable critique`), a one-line
  `summary`, and `standalone_usable` — `true` when the sub-skill works on its
  own (可单用), `false` when it should be chained (建议串联).
- When a sub-skill has its own PaintSkills page, set `href` to it; otherwise
  `null`.
- `preset_used` on a case points at the `id` of the sub-skill that produced it.

## Writing `prompt_tpl`

One natural sentence the reader can paste to select this preset, with the
Skill's own name for it: 「请用 <Skill 名> 的「<预设名>」帮我 ……」. Keep it
short; do not stuff it with placeholders.

## Citations

Every item carries a `source_ref` whose `lines` are copied from
`outline.json` — where in the Skill this preset is defined. Unverifiable items
do not belong in the catalogue.
