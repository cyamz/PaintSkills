# PaintSkills IR Extraction Guide (`skill-ir.json` v1.1)

Use this checklist when drafting `.paintskills/skill-ir.json`.

## 1. Hard Budgets (Enforced by Gate G4)
- `flow.nodes`: **3 to 9 nodes** only. Never turn the canvas into a wall of text.
- `node.label`: **<= 12 Chinese characters** (or <= 28 ASCII characters).
- `node.rules_preview`: **max 3 short tags** per node, each **<= 22 Chinese chars**.
- Keep long explanations inside Tab 1 (`overview`), Tab 3 (`catalog`), and step
  `detail` fields (shown in the expandable timeline drawer).
- **Position = column + row.** `node.order` is the canvas COLUMN, `node.lane` is
  the ROW inside that column. Nodes with different `order` values are drawn side
  by side, so **use at most 5 distinct `order` values** (G4 runs the real layout
  and fails any node drawn outside the 760-wide canvas). Sequential steps that
  belong together share one column on different lanes, e.g. draw (lane 0) /
  decide (lane 1), check (lane 0) / deliver (lane 1).
- **Step edges are the cat's path.** `steps[i].edge` is animated INTO
  `steps[i].node`, so it must satisfy `edge.from === steps[i-1].node` and
  `edge.to === steps[i].node` (G5). First step: `"edge": null`. Last step of a
  `miss` scenario: `"edge": "__reject__", "is_reject": true`. To show a loop
  (check -> fix -> re-check), add another step at the earlier node using the
  backward edge.
- **Verdict lines:** `verdict.highlight` and `verdict.caveat` are each **<= 42
  Chinese characters** (validator G1 warns above that).

## 2. Five-Tab Coverage Mapping
1. **Tab 1 (`overview`) — First screen: what it is, how good it is**:
   - `lead`: one plain sentence a non-expert understands.
   - The renderer builds the quality strip and the effect-at-a-glance card from
     `verdict`, `hero_preview` (in `live-case.json`) and `presets`; you only
     supply well-written data.
   - For `tool_bridge`, put the pre-flight environment checklist (runtimes,
     keys, MCP, permissions) at the top of `how_to_use`.
2. **Tab 2 (`flow`) — IPO Interactive Canvas**:
   - Every scenario MUST have a distinct, concrete user `prompt`, realistic
     `context_files`, step-by-step `steps`, and a scenario-specific `output`
     card (`ui_preview` | `report` | `code_diff` | `bypass`). Never reuse the
     same static output across different scenarios.
   - Include at least **1 `outcome: "hit"`** and **1 `outcome: "miss"`** case.
   - For `outcome: "miss"`, set `reject_reason`, `reject_short`, and use a final
     step with `"edge": "__reject__", "is_reject": true`.
3. **Tab 3 (`catalog`) — Zero-Omission Rulebook**:
   - `catalog` is an array of groups; each group is
     `{ "group_id": "...", "group_title": "...", "short_title": "...", "items": [...] }`.
     Group all playbooks, mechanical checks, hard laws, and verification gates.
     Every item is a RULE written in the reader's language: never title an item
     with a file name (G3 fails `title: "draw.mjs"`); keep the file in `code` or
     `source_ref.file`.
   - Give every item a `level` (section 5.3); the page sorts redlines and
     machine-checked rules to the top and offers a level filter.
   - Every `reference` and `script` file from `scan-manifest.json` MUST be
     referenced either in `flow.nodes[].assets`, a catalog item's `source_ref`,
     a `presets.items[].source_ref`, or `disclosure.omitted_interactive_demos`
     (enforced by Gate G3). Helper scripts that are not rules themselves belong
     in the disclosure.
   - When `presets` exists, the page adds a preset-catalogue tab between this
     tab and the live-case tab; it reads `presets.tab_label`.
4. **Tab 4 (`live-case.json`) — Optional**:
   - Default off (`disclosure.live_case_status = "disabled_to_save_tokens"`).
5. **Tab 5 (`disclosure` + `audit`) — Honest Boundaries**:
   - `simulated_capabilities`: explain any `env_toggles` simulated in Tab 2.
   - `omitted_interactive_demos`: list any routes/branches not given a dedicated
     Tab 2 scenario button and point to Tab 3 where they are fully documented.
   - `audit.files` & `meta.token_budget`: copy verbatim from `scan-manifest.json`.

## 3. Conditional Branches (`env_toggles`)
If the Skill integrates optional tools (MCP, image generator, browser):
- Declare toggle in `env_toggles`: `{ "id": "mcp", "label": "...", "default": false }`.
- On optional nodes, set `"requires_env": "mcp"`, plus `disabled_label` and
  `disabled_sublabel`.
- On scenario steps, use `when_env`, `edge_by_env`, and `env_variant` so
  toggling the switch dynamically re-routes the patrol cat and updates output
  environment badges.

## 4. Reader-Facing Text and Imported Data
- `overview`, `catalog`, node labels, `rules_preview`, scenario prompts, step
  text, `verdict`, and `presets` are read by non-experts: write them in the
  user's language. Four or more English words in a row fail G1; original
  English wording goes only in `overview.quotes`. Script or file names in
  summaries produce a G1 warning: describe what the file does instead.
- When `import-design` is used, it only fills EMPTY `overview` fields and keeps
  design's guide in `design_guide`. Cross-check design's `when_to_use` /
  `not_for` against the target SKILL.md before keeping them; design notes can
  be outdated.

## 5. v1.1 Fields

### 5.1 Archetype and category
- `meta.archetype` — exactly one of `taste_filter` | `template_pack` |
  `skill_suite` | `media_gen` | `audit_critique` | `tool_bridge` | `facilitator`.
  Decide it with `archetype-playbook.md` before anything else.
- `meta.secondary_archetypes` — up to 3 partly-matching archetypes, no
  duplicates.
- `meta.category` — one of `taste` | `web` | `mobile` | `systems` | `typecolor`
  | `brand` | `print` | `image` | `motion` | `critique` | `tools` | `coding` |
  `data` | `workflow` | `writing` | `automation` | `other`.
- `meta.design_id` — written by `import-design`; do not type it by hand.

### 5.2 `verdict` — the five-dimension quality strip (required)
Every value is a fact with a source, never an opinion score.

| Field | Allowed values | Must be backed by |
| :--- | :--- | :--- |
| `rigor.tier` | `principles_only`（纯原则建议） / `structured_rules`（结构化硬标准） / `script_checked`（含自动检查脚本） / `verified_loop`（含脚本或真渲染自检闭环） | the rule levels you assigned and the script facts |
| `rigor.label`, `rigor.evidence` | short label — start from the bracketed Chinese name of the tier; the facts (rule count, redline count, script count) | `scan-manifest.json` |
| `token_cost.tier` | `light`（轻，< 2500） / `medium`（中，2500–8000） / `heavy`（重，> 8000） | `meta.token_budget.full` — **G1 fails a mismatch** |
| `token_cost.label`, `token_cost.note` | e.g. "入口轻 · 全量偏重"; entry vs full tokens in plain words | `meta.token_budget` |
| `setup.tier` | `zero_dep`（纯 Prompt 零外部依赖） / `local_script`（需本地脚本） / `script_or_browser`（含浏览器或媒体引擎） / `external_service`（需外部 API Key、MCP 或第三方服务） | `meta.permissions` — **G1 fails `zero_dep`** when any of `exec_script`, `network`, `exec_browser`, `optional_mcp` is present |
| `setup.label`, `setup.requires[]` | short label — start from the bracketed Chinese name; what must be installed or configured | the Skill's own install steps |
| `highlight` | one sentence, <= 42 Chinese characters | the single best reason to use it |
| `caveat` | one sentence, <= 42 Chinese characters | a real limitation, or when NOT to use it |
| `read_only` | `true` / `false` | what the Skill really does to the user's files |

`scan-manifest.json` → `verdict_signals` gives `recommended_token_tier` and
`recommended_setup_tier`; start from them and correct only with a reason you can
point to. Claiming `script_checked` or `verified_loop` without any script (and
without a browser check) draws a G1 warning.

`script_checked` vs `verified_loop`: use `script_checked` when a script checks
the INPUT or the rules (lint, a checklist runner, a schema check). Use
`verified_loop` only when the Skill checks its own RESULT — it renders, runs or
builds the output and verifies that output (a screenshot comparison, a rebuild
loop, a headless render check). "There is a validate step" is not a loop.

### 5.3 Rule levels and do / don't
`catalog[].items[].level` — one of (the bracketed Chinese is the canonical
reader-facing name of each level):
- `redline`（红线禁令） — ONLY where the source itself uses NEVER / MUST NOT /
  严禁 / 底线.
- `checked`（脚本或工具自动机检项） — something a script or tool measures
  automatically (contrast, overflow, state coverage).
- `required`（必做步骤或硬门槛） — a mandatory step or hard gate.
- `advice`（审美建议） — taste guidance; the default.

Never label everything `redline`: redlines that are really preferences make the
first screen untrustworthy. Add `do_dont: { "dont": "...", "do": "..." }` to every
redline and to the checks a reader is most likely to get wrong — one concrete
wrong way, one concrete right way, each a short phrase.

### 5.4 `presets`, `related`, `forks`
- `presets` is required when the Skill ships 4 or more themes / layouts /
  sub-skill commands, and always for `template_pack` / `skill_suite`. Shape and
  rules: `presets-guide.md`.
- `related`: strings (`owner/repo@skill`) or objects `{ id, name, note, href }`.
  `forks`: strings. Fill them so the reader can leave the page without a dead end.

## 6. Citations come from `outline.json`
- Every `source_ref` is `{ "file": "...", "lines": [start, end] }`, 1-based and
  inclusive. **Copy the numbers from `outline.json`; never estimate.** G2 fails
  a range that runs past the file's real line count.
- Optional `heading`: the heading text that must sit inside `lines` (G2 checks
  it). Optional `quote`: a short verbatim excerpt from inside `lines`.
- Coverage (G3): every level-2 heading of the Skill's Markdown —
  `coverage.json` → `headings[]` — must be touched by some `source_ref` range
  or be explained in `disclosure`. An untouched heading produces a warning that
  names `file:line`; fix it by citing the heading or disclosing why it is not
  on the page.
