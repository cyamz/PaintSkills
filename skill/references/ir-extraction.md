# PaintSkills IR Extraction Guide (`skill-ir.json`)

Use this checklist when drafting `.paintskills/skill-ir.json`. The name and
exact shape of every field are in `ir-fields.md`; this file is about budgets,
coverage and how to decide values.

## 1. Hard Budgets (Enforced by Gate G4)
- `flow.nodes`: **3 to 9 nodes** only. Never turn the canvas into a wall of text.
- `node.label`: **<= 12 Chinese characters** (or <= 28 ASCII characters).
- `node.rules_preview`: **max 3 short tags** per node, each **<= 22 Chinese chars**.
- Keep long explanations inside Tab 1 (`overview`), Tab 3 (`catalog`), and step
  `action` / `detail` fields (the timeline title and its line under the canvas).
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
  backward edge. After that loop-back step, continue through an edge that
  really exists in the Skill: usually one more step back on the check node,
  reusing its entry edge. Add a direct edge past the check only when the
  Skill itself allows skipping it.
- **Verdict lines:** `verdict.highlight` and `verdict.caveat` are each **<= 42
  Chinese characters** (validator G1 warns above that).

## 2. Five-Tab Coverage Mapping
1. **Tab 1 (`overview`) — First screen: what it is, how to use it, and quality verdict**:
   - `lead`: one plain sentence a non-expert understands. The shape of every
     other `overview` field is in `ir-fields.md` §3; the page reads only those.
   - Tab 1 places the core overview cards first (what it does, how it works,
     when to use / not for, how to use, deliverables) and renders the
     five-dimension `verdict` strip below them. `hero_preview` (in
     `live-case.json`) feeds gallery cards and Tab 4 navigation.
   - The pre-flight environment checklist (runtimes, keys, MCP, permissions)
     renders automatically for any Skill declaring `verdict.setup.requires`,
     non-`zero_dep` setup tier, or permissions beyond `read_fs`. Fill
     `verdict.setup.requires`, `meta.permissions`, and `overview.deps`; there is
     no separate checklist field.
2. **Tab 2 (`flow`) — IPO Interactive Canvas**:
   - Every scenario MUST have a distinct, concrete user `prompt`, realistic
     `context_files`, genuinely distinct `steps` (`{ node, edge, action, detail }` —
     `action` is the title the timeline shows; when including multiple `hit`
     scenarios, make them walk different paths such as happy path vs retry/branch
     rather than repeating an identical linear trace), and a scenario-specific
     `output` card (`ui_preview` | `report` | `code_diff` | `bypass`, each with
     its own members — `ir-fields.md` §4.4). Never reuse the same static output
     across different scenarios.
   - Order scenarios cleanly: `hit` scenarios first, then `violation`, then
     `miss` last (the renderer also sorts tabs in `hit → violation → miss`
     order). Include at least **1 `outcome: "hit"`** and **1 `outcome: "miss"`**
     case. When the Skill defines `redline` rules, also add **1
     `outcome: "violation"`** scenario with `guard_refusal`, `mutated_rule_id`,
     and `if_bypassed` to show how a redline guard intercepts an unsafe request.
   - A `miss` must be a request this Skill really declines or passes over:
     check it against the Skill's own text. Never show it refusing a request
     its instructions tell it to accept.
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
   - `simulated_capabilities`: explain any `env_toggles` simulated in Tab 2
     (each entry `{ "item": …, "note": … }`).
   - `omitted_interactive_demos`: list any routes/branches without a dedicated
     Tab 2 scenario button and helper scripts/assets that are not rules
     (`{ "item": short label, "where_documented": catalog group name }`). Keep
     each `item` concise; lists longer than 6 items fold automatically, and the
     six fixed permissions (`meta.permissions`) automatically map to setup tiers
     and appear in the built-in general glossary.
   - `audit.files` & `meta.token_budget`: copy verbatim from `scan-manifest.json`
     (long file lists automatically display the top 10 and fold the rest).

## 3. Conditional Branches (`env_toggles`)
`env_toggles` is always present — `[]` when the Skill has no optional tool.
If the Skill integrates optional tools (MCP, image generator, browser):
- Declare toggle in `env_toggles`: `{ "id": "mcp", "label": "...", "default": false, "hint": "..." }`.
- A capability the scanner flagged by keyword alone, which the Skill's own
  instructions never call, is not a toggle: leave `env_toggles` empty, say so
  in `disclosure`, and state the real prerequisites in `verdict.setup.requires`.
- On optional nodes, set `"requires_env": "mcp"`, plus `disabled_label` and
  `disabled_sublabel`.
- On scenario steps, use `when_env`, `edge_by_env`, and `env_variant` so
  toggling the switch dynamically re-routes the patrol mascot and updates output
  environment badges.

## 4. Reader-Facing Text and Imported Data
- `overview`, `catalog`, node labels, `rules_preview`, scenario prompts, step
  text, `verdict`, and `presets` are read by non-experts: write them in the
  user's language. Four or more English words in a row fail G1; original
  English wording goes only in `overview.quotes`. That is the one exemption
  quotes get: a technical term inside a quote still needs a `glossary` entry
  (G1 warns), so explain the term or pick another quote. Script or file names in
  summaries produce a G1 warning: describe what the file does instead.
- For `import-design` catalog imports and cross-checking rules, see
  `references/import-design.md`.

## 5. Classification, Verdict, Rule Levels & Presets
Shapes and enums for every field in this section: `ir-fields.md`.

### 5.1 Archetype and category
- `meta.archetype` — exactly one of `taste_filter` | `template_pack` |
  `skill_suite` | `media_gen` | `audit_critique` | `tool_bridge` |
  `facilitator` | `workflow_sop` | `reference_kb`.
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
| `rigor.tier` | `principles_only`（纯原则建议） / `structured_rules`（结构化硬标准） / `script_checked`（含自动检查脚本） / `verified_loop`（含脚本或浏览器自检闭环） | the rule levels you assigned and the script facts |
| `rigor.label`, `rigor.evidence` | short label — start from the bracketed Chinese name of the tier; the facts (rule count, redline count, script count) | `scan-manifest.json` |
| `token_cost.tier` | `light`（轻，< 2500） / `medium`（中，2500–8000） / `heavy`（重，> 8000） | `meta.token_budget.full` — **G1 fails a mismatch** |
| `token_cost.label`, `token_cost.note` | e.g. "入口轻 · 全量偏重"; entry vs full tokens in plain words | `meta.token_budget` |
| `setup.tier` | `zero_dep`（纯 Prompt 零外部依赖） / `local_script`（需本地脚本） / `script_or_browser`（含浏览器或媒体引擎） / `external_service`（需外部 API Key、MCP 或第三方服务） | `meta.permissions` — **G1 fails `zero_dep`** when any of `exec_script`, `network`, `exec_browser`, `optional_mcp` is present |
| `setup.label`, `setup.requires[]` | short label — start from the bracketed Chinese name; what must be installed or configured | the Skill's own install steps |
| `highlight` | one sentence, <= 42 Chinese characters | the single best reason to use it |
| `caveat` | one sentence, <= 42 Chinese characters | a real limitation, or when NOT to use it |
| `read_only` | `true` / `false` | what the Skill really does to the user's files: `true` when it never modifies an existing file (reviews, interviews, generators that only write new output files); `false` when it edits or deletes the user's files |

`scan-manifest.json` → `verdict_signals` gives `recommended_token_tier` and
`recommended_setup_tier`; start from them and correct only with a reason you can
point to. The setup hint over-reads: a web address in a licence file counts as
network, an optional MCP server as an external service. When the Skill's own
instructions do not need it on the main path (an optional MCP that is off by
default, no network), pick the lower tier, declare the optional part in
`env_toggles`, and say why in the reader's words. Claiming `script_checked` or `verified_loop` without any script (and
without a browser check) draws a G1 warning.

`script_checked` vs `verified_loop`: use `script_checked` when a script checks
the INPUT or the rules (lint, a checklist runner, a schema check). Use
`verified_loop` only when the Skill checks its own RESULT — it renders, runs or
builds the output and verifies that output (a screenshot comparison, a rebuild
loop, a headless render check). "There is a validate step" is not a loop.

What the manifest can back decides the tier. `verified_loop` has a mechanical
precondition: `scan-manifest.json` must show `verdict_signals.script_count > 0`
or an `exec_browser` permission. When `verdict_signals.script_count` is absent,
the check counts `role: "script"` files. A skill whose own words merely demand a
render-and-check loop — no script in the scan, no browser check — records
`structured_rules`, and `rigor.evidence` carries the demanded loop and its
conditions in the reader's words; G1 warns on a `verified_loop` (or
`script_checked`) tier the manifest cannot back. A self-check the Skill makes
conditional ("if your environment supports it") counts as `verified_loop` only
when the manifest can back the tier AND `rigor.evidence` says so in the
reader's words. `rigor.evidence` is read by
people who do not have the file open: state the fact, never a line number.

### 5.3 Rule levels and do / don't
`catalog[].items[].level` — one of (the bracketed Chinese is the canonical
reader-facing name of each level):
- `redline`（红线禁令） — a card that states one rule and that rule carries a
  prohibition, whatever the wording (NEVER / must never / MUST NOT / Don't / Do
  not / not both / 绝不 / 严禁 / 不许 / 底线) and whether the whole sentence
  forbids or the prohibition rides on a positive instruction ("One instance per
  output file — never reuse an instance"). The same prohibition stated in
  several places is ONE card citing one of them.
- `checked`（脚本或工具自动机检项） — something a script or tool measures
  automatically (contrast, overflow, state coverage).
- `required`（必做步骤或硬门槛） — a mandatory step or hard gate.
- `advice`（审美建议） — taste guidance; the default.

Grading the rest, in this order:
1. A card that explains a procedure, or an imperative step / gate the reader must
   pass → `required`. A procedure card may carry prohibitions along the way; its
   summary must state every one of them — never only the positive half. Split a
   prohibition out as its own `redline` card when it would otherwise be buried.
2. A script or tool measures it → `checked` — only then; "could be checked" is
   not enough.
3. Everything else — taste guidance, a declarative scope statement ("New projects
   do not require these files"), a reference fact ("the current release does not
   ask for confirmation") → `advice`.

A card citing a long range (about 40 lines or more) must state every prohibition
inside that range in its summary: a prohibition the reader cannot see on the card
does not exist for them. If the summary cannot hold them all, split the card.

G7 (validator) fails a count in `verdict` prose that disagrees with the catalog
("N 条规则", "其中 N 条红线") and warns when a card's title is itself a
prohibition but its level is not `redline`; with `validate --audit-rules` it also
lists the source's hard-rule lines that no card cites, and the cards that cite a
one-rule prohibition at another level.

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
- Optional `heading`: a heading copied verbatim from `outline.json`; it must sit
  inside `lines` (G2 checks it), so start `lines` at the heading's own line —
  the `line_start` that `outline.json` records — never at the line after it: a
  range starting below the heading makes the heading unfindable and fails the
  same check. Optional `quote`: a short verbatim excerpt from inside `lines`,
  copied from the Markdown source — the backticks of inline code, the asterisks
  of bold text and such are part of the text and stay exactly as written. Both
  are source text in the source's language: they are never
  checked for untranslated English, so copy an English heading as it is written.
- Coverage (G3): every level-2 heading of the Skill's Markdown —
  `coverage.json` → `headings[]` — must be touched by some `source_ref` range
  or be explained in `disclosure`. The entry `SKILL.md` counts through its
  headings. An untouched heading produces a warning that
  names `file:line`; fix it by citing the heading or disclosing why it is not
  on the page.
