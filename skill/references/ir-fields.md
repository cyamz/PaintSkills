# PaintSkills IR Field Reference (`skill-ir.json`)

Every field the page reads, with the exact shape it expects. Load this while
drafting (Step 3) and whenever `validate` names a path you do not recognise.

**The rule this file exists for:** the page reads ONLY the fields listed here,
with ONLY these shapes. A missing required field or wrong shape fails validation;
any field not listed here is ignored and must not be invented. Budgets, coverage,
and value guidelines are in `ir-extraction.md`; this file is the lookup table.

Every table below whose first column is `Field` is checked against the
validator by a test: a field listed here is allowed, and every field the
validator allows is listed here. "Required" says what `validate` does without
the field: `yes` fails; `no` says nothing, unless the cell itself names a
warning; `redlines` warns. A few cells use other words (`copy it`,
`import-design only`, …) and promise nothing about the validator. A field that
is not `yes` may be omitted, but if it is written it must have the shape given.

## 1. Top level

| Field | Shape | Required | Notes |
| :--- | :--- | :--- | :--- |
| `schema_version` | `"1.1"` / `"1.2"` | yes | Schema version (`"1.1"` or `"1.2"`). |
| `theme_default` | `paper` / `archify` / `blueprint` / `swiss` | yes | The theme the page opens in (暖纸期刊 / 深空夜航 / 工程蓝图 / 瑞士极简). The reader can switch at any time. |
| `meta` | object | yes | Section 2. |
| `verdict` | object | yes | The five-dimension strip. Values and evidence rules: `ir-extraction.md` §5.2. |
| `overview` | object | yes | Section 3. Tab 1 text. |
| `flow` | object | yes | Section 4. Tab 2. |
| `catalog` | array of groups | yes | Section 5. Tab 3. |
| `glossary` | array | no (expected; warns when empty) | Section 6. 5–15 entries. |
| `env_toggles` | array | yes, always | Section 7. Write `[]` when the Skill has no optional external dependency. |
| `presets` | object | when Rule 12 applies | Shape and rules: `presets-guide.md`. |
| `disclosure` | object | yes | Section 8. Tab 5. |
| `audit` | object | yes | Section 9. |
| `related` | array | no | Section 10. |
| `forks` | array | no | Section 10. |
| `variants` | array | no | Section 10. High-star derivative branches or upstream origin notes nested inside the subpage. |
| `i18n` | object | no | Section 10b. Optional multi-language output (`1..N` languages). Omit for Chinese-only default; renders a header language switcher when `languages` has 2+ entries. |
| `doc` | object | never by hand | Written by `import-design`; with `--source <skill-dir>` the strip is rendered from the target directory's SKILL.md instead of the design cache. |
| `design_guide` | object | never by hand | Written by `import-design`: an archive of the design cache's own guide, never rendered on the page. When the cached text is wrong, fix what readers see (`overview.*`, `verdict.*`) and leave the archive; if you do bring an archive field in line with the corrected `overview`, note it in the change log. |

## 2. `meta`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `id` | string | yes | File name (`<id>.html`) and the id the gallery uses. |
| `name` | string | yes | Canonical original Skill name (e.g. `brand-guidelines`) for page title, gallery list, footer, and README card; put the Chinese summary in `tagline`. Keep short so the README card title does not truncate. |
| `archetype` | one of the 9 archetypes | yes | First verdict cell (能力原型). Decide it in `archetype-playbook.md`. |
| `secondary_archetypes` | array of archetype names, max 3, no repeat of the primary | no | "兼 …" tags beside the archetype. |
| `domain` | string | no | Top-level gallery domain (e.g. `design`, `video`, `office`, `tools`); groups subcategories in multi-domain galleries. |
| `category` | one of the 53 categories | no | Gallery classification. |
| `nested_under` | string | no | Parent skill id when this compiled subpage is folded under a primary skill's `variants[]` instead of listing as a separate top-level row. |
| `profile` | `compact` / `standard` / `suite` | no | Layout density profile (`scanner` suggests `recommended_profile`; default `standard`). |
| `stars` | integer ≥ 0 | no | GitHub repository stargazer count shown on the source strip and gallery list. |
| `source_fingerprint` | string (`sha256:…`) | no | Aggregate source directory fingerprint written by `scan` / `diff-stale --refresh-hashes`. |
| `token_budget` | `{ "entry": <int>, "full": <int> }` | yes | Copy verbatim from `scan-manifest.json` → `token_budget`. The validator fails a mismatch. |
| `permissions` | array of strings | copy it | Tab 5 "需要的权限" and the `tool_bridge` pre-flight list. Copy verbatim from `scan-manifest.json` → `permissions`. The validator warns when they differ. |
| `tagline` | string | no | Header subtitle. One line. |
| `slug` | string | no | Header badge and footer. |
| `install` | string | no | Install command shown with a copy button. |
| `url` | `https://…` string | no | Source link (skills.sh page). Only `http(s)` and `mailto:` links are kept. |
| `gh` | `https://…` string | no | Source link (GitHub repository). Only `http(s)` and `mailto:` links are kept. |
| `tags` | array of strings | no | Badges beside the links. |
| `skill_file` | string | no | The file the "看源文件原文 ↗" link opens when neither the first rule group nor any node carries a `source_ref` (default `SKILL.md`). |
| `design_id` | string | import-design only | Written by `import-design`. Do not type it. |
| `summary` | string | import-design only | Not shown on the page; gallery metadata. |
| `owner` | string | import-design only | Not shown on the page; gallery metadata. |
| `group` | string | import-design only | Not shown on the page; gallery metadata. |
| `tier` | string | import-design only | Badge beside the links. |
| `installs` | integer | import-design only | Not shown on the page; gallery metadata. |
| `installs_text` | string | import-design only | Badge beside the links ("<n> 次安装"). |
| `labels` | array of strings | import-design only | Badges beside the links. |
| `source` | string | import-design only | Not shown on the page; gallery metadata. |
| `snapshot_date` | string | import-design only | Shown: every tab's footer prints 「内容更新于 <snapshot_date>」, so readers take it for the date of the version the page describes. `import-design` fills in the design cache's crawl date — after it runs, replace that with the upstream Skill's version date (with `--source`, the date of that directory's version); never leave the crawl date there. |
| `repo_url` | string | import-design only | Not shown on the page; gallery metadata. |

`import-design` writes the rows marked "import-design only". The validator does
not check `meta` for unknown fields, so they pass as they are; keep them as written — only
`snapshot_date` is corrected afterwards, as its row says.

## 3. `overview` — Tab 1 "一眼看懂"

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `lead` | string | no (expected; warns when missing) | One plain sentence a non-expert understands, under "它是干嘛的". |
| `what_it_does` | array of `{ "title": string, "body": string }` | no | "它是干嘛的" list: a bold title and one sentence each. |
| `how_it_works` | array of strings | no | "执行顺序": one short line per stage. |
| `when_to_use` | array of strings | no | "什么时候用". |
| `not_for` | array of strings | no | "什么时候别用". |
| `how_to_use` | object | no | "怎么用才对". Next table. |
| `deps` | string | no | One sentence on what must be installed; hidden when empty. Also read by the `tool_bridge` pre-flight list. |
| `quality_and_output` | object | no | "产出与质量". Below. |
| `quotes` | array of strings | no | "原文引用": the Skill's own wording, in the original language. The only place English sentences are allowed. Copy complete sentences; the page shows them as plain text, so no list numbers, bold markers or line breaks. |

### `overview.how_to_use`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `inputs` | array of objects (next table) | no | "怎么用才对" inputs (必需 / 可选), echoed on Tab 2, and the INPUT column of the README card (first 4). |
| `prompts` | array of strings | no | Copyable example prompts, one sentence each. |
| `usage_note` | string | no | One line under the prompts. |

### `overview.how_to_use.inputs[]`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `name` | string | yes | The input's name. |
| `desc` | string | yes | One sentence on what to put in. |
| `required` | `true` / `false` | no | 必需 (accent tag) or 可选. |
| `short` | string | no | A short input name: the scenario header on Tab 2 shows `short` when it is present and falls back to `name`. Omit it when the name is already short. |

### `overview.quality_and_output`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `deliverables` | array of strings | no | "产出与质量": what the reader gets. |
| `quality_levers` | array of objects (next table) | no | What decides the quality, and how. |

### `overview.quality_and_output.quality_levers[]`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `factor` | string | yes | What decides the quality. |
| `impact` | string | yes | How it shows in the result. |

There is no `steps`, `preflight`, `what_it_is` or `deliverables` directly under
`overview`: write `how_it_works`, `verdict.setup.requires`, `what_it_does` and
`quality_and_output.deliverables` instead.

**The pre-flight checklist is data-driven, not a separate field.** The page
builds it automatically from `verdict.setup.requires[]`, `meta.permissions[]`,
and `overview.deps` whenever prerequisites or active permissions beyond `read_fs`
exist, placing it at the top of the "怎么用才对" section of Tab 1.

## 4. `flow` — Tab 2 "怎么运转"

| Field | Shape | Required | Notes |
| :--- | :--- | :--- | :--- |
| `topology` | `pipeline` / `router` / `filter` / `loop` | yes | `topology-selection.md`. |
| `mascot` | `cat` / `fox` / `owl` / `bot` / `pulse` / `none` | yes | Default patrol mascot while a scenario plays: `cat` (小猫), `fox` (小狐狸), `owl` (猫头鹰), `bot` (机器人), a pulse, or nothing; readers can switch among the four character mascots directly in Tab 2. |
| `nodes` | array of objects, 3–9 items | yes | Next table. |
| `edges` | array of objects | yes | Below. |
| `scenarios` | array of objects, 2–4 items | yes | Below. At least 1 `hit` and 1 `miss`. |

### 4.1 `flow.nodes[]`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `id` | string, unique | yes | Used by edges and steps. |
| `label` | string, ≤ 12 CJK or 28 ASCII characters | yes | Node title on the canvas. |
| `sublabel` | string | no | The line under the label; shown only when `rules_preview` is empty. |
| `kind` | `llm` / `script` / `ref` / `gate` / `human` / `filter` / `ext` | yes | The badge after the number (`01 · AI 思考`). Table below. |
| `stage` | `input` / `process` / `output` | yes | Required by the validator; the page does not draw it. Fill it truthfully. |
| `order` | integer ≥ 0 | yes | The COLUMN on the canvas. Nodes with the same value share a column; columns stand side by side in ascending order, at most 5. |
| `lane` | integer ≥ 0 | yes | The ROW inside the column. |
| `rules_preview` | array of strings, max 3, each ≤ 22 CJK characters | no | Tags in the node hover card. The first tag is also the line under the label. |
| `source_ref` | `{ "file": string, "lines": [start, end] }` | no | Where the node comes from; the hover card opens the excerpt. |
| `assets` | array of file paths | no | Files this node stands for (counts for coverage, G3). |
| `requires_env` | an `env_toggles[].id` | no | The node only runs when that switch is on; its number becomes `可选 · <TOGGLE>`. |
| `disabled_label` | string | no (write it with `requires_env`) | The node's title while the switch is off; without it the page shows the normal title followed by "(已关)". |
| `disabled_sublabel` | string | no (write it with `requires_env`) | The line under the title while the switch is off; without it the page shows "条件关闭·自动降级". |

### 4.2 `flow.nodes[].kind` — who does the step

| Value | Badge | Use for |
| :--- | :--- | :--- |
| `llm` | AI 思考 | A step the model does itself: read, judge, write. The normal kind for a pure-prompt Skill. |
| `script` | 脚本 | A step a script runs by itself. |
| `ref` | 查资料 | Looking something up in a reference file. |
| `gate` | 判断 | A decision point: pass, retry, or branch. |
| `human` | 人来定 | The reader must confirm or answer. |
| `filter` | 筛选 | Keeping or cutting content by a rule. |
| `ext` | 可选 | An optional external capability (pair with `requires_env`). |

### 4.3 `flow.edges[]`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `id` | string, unique | yes | Used by steps. |
| `from` | node id | yes | Where the arrow starts. |
| `to` | node id | yes | Where the arrow ends. |
| `label` | string | no | Short text on the arrow (2 to 6 Chinese characters read best). The layout keeps it off the node boxes; when it cannot, G4 warns — shorten it or drop it. |
| `when_env` | `{ "<toggle id>": true \| false }` | no | The arrow applies only in that switch state. |

### 4.4 `flow.scenarios[]`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `id` | string, unique | yes | Scenario button. |
| `title` | string | yes | Scenario button text. |
| `prompt` | string | yes | "需求引用": the user's request, quoted. |
| `context_files` | array of file paths | yes (may be `[]`) | "附带的上下文文件": the user's own files for this scenario, named as they would name them. Not checked against the manifest (Ground Rule 2 covers citations, not these). |
| `outcome` | `hit` / `miss` / `violation` | yes | HIT / MISS / ⚡ 踩红线 badge. `miss` = out-of-scope decline; `violation` = redline guard block & Mutant break-it demo. |
| `action_tag` | string | no | Short word beside the badge (defaults to the outcome). |
| `steps` | array of objects, at least 1 | yes | Next table. The timeline under the canvas. |
| `output` | object | yes | The right-hand card "你会得到什么". One per scenario, never reused. Tables below. |
| `reject_reason` | string | yes for `miss` | Full reason, shown in the output card. |
| `reject_short` | string | yes for `miss` | Short reason on the red shield at the last step. Without it the shield keeps its default line ("超出本 Skill 作用域") or the line of another `miss` scenario. |
| `guard_refusal` | string | yes for `violation` | Plain-language explanation of why the redline guard blocked the action. |
| `mutated_rule_id` | string | no | Catalog `redline` rule `id` linked to this violation scenario (checked by G5). |
| `if_bypassed` | object (next table) | no | Mutant failure preview: what breaks if this redline guard is removed. |

### 4.4b `flow.scenarios[].if_bypassed`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `title` | string | yes | Headline of the Mutant failure consequence card. |
| `symptom` | string | yes | Plain-language description of how the deliverable breaks without the guard. |
| `severity` | `P0` / `P1` / `P2` / `P3` | no | Severity badge on the Mutant card. |

### 4.5 `flow.scenarios[].steps[]`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `node` | node id | yes | The node this step stops at. |
| `edge` | edge id | yes (from the 2nd step) | The arrow the mascot walks INTO this node. `null` on the first step, where it may be omitted; `"__reject__"` on the last step of a `miss`. From the second step on it must be there (or be chosen by `edge_by_env`) and run from the previous step's node to this one (G5). |
| `action` | string, one short line | yes | **The step's title in the timeline.** The page reads `action`, not `title`. |
| `detail` | string | no | The longer line under the title. |
| `is_reject` | `true` | yes with `"__reject__"` | Marks the step as the rejection: it shows the red shield and puts the mascot beside it. On the last step of a `miss` both happen either way; write it always, so a reject step that is not last shows the shield too. |
| `when_env` | `{ "<toggle id>": true \| false }` | no | The step exists only in that switch state. |
| `skip_when_env` | `{ "<toggle id>": true \| false }` | no | The step is skipped in that switch state. |
| `edge_by_env` | array of `{ "when": { … }, "edge": <edge id>, "default": <edge id> }` | no | Picks the edge by switch state. The rules are read in order: the first `when` that matches picks that rule's `edge`; until then the step uses the `default` of the latest rule read. `default` is a member of EACH rule object, not a field of the step: with one rule the whole value is `[ { "when": …, "edge": …, "default": … } ]`. |
| `env_variant` | `{ "<toggle id>:true\|false": <string> or { "action": …, "detail": … } }` | no | Overrides the step's text by switch state: a string replaces `detail`, an object replaces the members it names. |

### 4.6 `flow.scenarios[].output`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `kind` | `ui_preview` / `report` / `code_diff` / `bypass` | yes | Which card is drawn. Table below. |
| `preview_states` | array of `{ "label": string, "title": string, "body": string, "is_error"?: true \| false }` | yes for `ui_preview` | One tab per state; the active state's `title` + `body`. |
| `items` | array of `{ "level": string, "title": string, "detail": string }` | yes for `report` | One row per item; `level` is a tag (P0 / P1 in red). |
| `diff` | string | yes for `code_diff` | The diff in a code block. Code, any language. |
| `title` | string | no | The heading of the `bypass` card (default "旁路放行 · 0 额外 Token 消耗"). |
| `badge` | string | no | The tag on the card (each `kind` has its own default). |
| `summary` | string, one line | no | A line under the card. The README card prints it for `hit` scenarios. |
| `before_label` | string | no | `ui_preview`: the "before" tab text (default 启用前). |
| `after_label` | string | no | `ui_preview`: the "after" tab text (default 启用后). |
| `before_title` | string | no | `ui_preview`: heading of the "before" pane (default 未启用 Skill 默认输出). |
| `before_desc` | string | no | `ui_preview`: text of the "before" pane. |
| `highlights` | array of short strings | no | Drawn as ✓ tags under the card. |
| `env_notes` | array of `{ "when": { "<toggle id>": true \| false }, "tag": string }` | no | A tag shown while the switches are in that state. |

What each `kind` needs:

| `kind` | Required members | What the card shows |
| :--- | :--- | :--- |
| `ui_preview` | `preview_states` (non-empty) | An 启用后 / 启用前 switch. After: one button per state (`label`) and the active state's `title` + `body`. Without `preview_states` the page would fall back to the red "Skill 未触发" card — the validator stops that. |
| `report` | `items` (non-empty) | A list of rows. |
| `code_diff` | `diff` (non-empty) | The diff in a code block. |
| `bypass` | none | A red card: `title` and the scenario's `reject_reason`. |

Never reuse the same output card for two scenarios. There is no `lines`,
`points`, `caption`, `before`, `after`, `reason` or `redirect` member: put a
list in `report.items` or `ui_preview.preview_states`, a comparison in
`before_title` / `before_desc` / `preview_states`, and a refusal in
`reject_reason`.

The README card's OUTPUT column lists the first three `hit` scenarios by
`output.badge`, the scenario `title` and `output.summary`: write a `summary`
for every `hit` scenario.

## 5. `catalog[]` — Tab 3 "规则清单"

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `group_id` | string, unique | yes | The group's filter key. |
| `group_title` | string | yes | The group's full name. |
| `short_title` | string | no | The filter pill and the tag on each card; falls back to `group_title`. |
| `items` | array of rule objects | yes | Next table. |

### 5.1 `catalog[].items[]`

An item is a RULE in the reader's language.

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `id` | string | no | Stable id. |
| `title` | string | yes | Card title. Never a file name (G3). |
| `summary` | string | yes | Card text. |
| `level` | `redline` / `checked` / `required` / `advice` | yes | Level badge, filter and sort order. Definitions: `ir-extraction.md` §5.3. |
| `do_dont` | object (next table) | redlines — a redline without it draws a G1 warning | The "× 别这么做 / ✓ 正确做法" strip. |
| `code` | string | no | Small tag on the card (a rule number such as `R3`). |
| `source_ref` | `{ "file": string, "lines": [start, end] }` | no (expected on every rule) | Click opens the excerpt. The main proof of grounding. May also carry `heading` and `quote`, copied verbatim from the source in the source's language (checked against the file by G2, never for language). |
| `severity` | — | legacy | Reserved; omit and use `level`. |

### 5.2 `catalog[].items[].do_dont`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `do` | string, one short phrase | yes | "✓ 正确做法". |
| `dont` | string, one short phrase | yes | "× 别这么做". |

## 6. `glossary[]`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `term` | string | yes | Gets a dotted underline. |
| `plain` | string, one plain sentence | yes | The tooltip. |

Include only Skill-specific terms (5–12 entries). The glossary drawer splits
Skill-specific terms and built-in general terms automatically; do NOT repeat
terms already in `renderer/builtin-glossary.json` (including `Skill`/`Token`
variants and the six fixed permissions `read_fs`, `write_fs`, `exec_script`,
`exec_browser`, `network`, `optional_mcp`).

## 7. `env_toggles[]`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `id` | string, unique | yes | Used by `requires_env`, `when_env`, … |
| `label` | string | yes | The switch's text on Tab 2. |
| `default` | `true` / `false` | no | The state the page opens in. |
| `hint` | string | no | The switch's hover text. |
| `token_delta` | integer | no | Extra tokens loaded when this toggle is ON (used by Tab 2 What-If bar; auto-estimated from node `assets` if omitted). |
| `capability_note` | string | no | Short sentence shown in the What-If bar describing what degrades when this toggle is OFF. |

With an empty array the page shows "零外部可选依赖".

## 8. `disclosure` — Tab 5 "哪些没验证"

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `live_case_status` | `disabled_to_save_tokens` / `optional_attached` | yes | The live-case status bar. |
| `simulated_capabilities` | array of `{ "item": string, "note": string }` | no | Grouped under "模拟的外部能力" (`item` + `note`). Explain every switch whose off-state is only simulated. |
| `omitted_interactive_demos` | array of `{ "item": string, "where_documented": string }` | no | Compact grouped list under "未单独演示的分支（原文已收录）" (items past 6 fold automatically). Keep `item` to a short label and `where_documented` to the target catalog group name. |
| `imported_from` | `{ "source": string, "skill_id"?: string, "group"?: string, "note"?: string }` | import-design only | Collapsed source details. Written by `import-design`; do not type it. |
| `evidence_tier` | `catalog_only` / `source_verified` / `live_tested` | no | Three-state provenance badge shown on the source strip and gallery (auto-derived if omitted). |

There is no free-text note field here. A limitation belongs where the reader
will see it: `verdict.caveat` (one sentence on the first screen),
`overview.not_for`, or — for a live case — the case's `limits`.

## 9. `audit`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `files` | array of objects (next table) | yes | The "文件构成与 AI 阅读量" bars in Tab 5. Copy verbatim from `scan-manifest.json` → `files`. |

### 9.1 `audit.files[]`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `path` | string | yes | File path. |
| `role` | string | yes | `entry` / `reference` / `script` / … |
| `bytes` | integer ≥ 0 | no | From the manifest. |
| `tokens` | integer ≥ 0 | yes | The bar's length and the token count. |
| `line_count` | integer ≥ 0 | no | From the manifest. |

## 10. `related`, `forks`

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `id` | string | yes (objects) | The related Skill's id. |
| `name` | string | no | The exit chip's text (falls back to `id`). |
| `note` | string | no | One line beside the chip. |
| `href` | `https://…` string | no | Makes the chip a link. Only `http(s)` and `mailto:` links are kept. |

`related` is an array of strings or of these objects; `forks` is an array of
strings only (the page prints a fork as it is, so an object would read
"[object Object]"). `variants` is an array of `{ name, relation, note, id?, slug?, gh?, stars?, href?, install? }`
rendered as the structured "优秀分支与上游原版" block ahead of `related`/`forks`.
Shown as the exit strip on Tab 1. `import-design` fills `related`/`forks` only when yours are empty.

## 10b. `i18n` — Optional Multi-Language Output

Omit `i18n` when the user does not specify output languages (the page defaults
to Chinese `zh` only and hides the language switcher). When `languages` lists 2
or more BCP-47 language codes, the header displays a live language switcher.

| Field | Shape | Required | Where it shows |
| :--- | :--- | :--- | :--- |
| `languages` | non-empty array of unique BCP-47 codes (e.g. `["zh", "en"]`) | yes | Declares all implemented languages of this guide. With 2+ codes, renders the header switcher buttons. |
| `default` | language code in `languages` | no | Initial active language on load (defaults to `languages[0]`). Root IR prose is written in this language. |
| `labels` | `{ "<lang>": "<display label>" }` | no | Optional custom button text per language (defaults: `zh` → `中文`, `en` → `English`, `ja` → `日本語`, etc.). |
| `locales` | `{ "<lang>": { meta?, verdict?, overview?, flow?, catalog?, env_toggles?, presets?, glossary?, disclosure?, related? } }` | yes (when 2+ languages) | Translated overlay objects for every non-default language in `languages`. `flow.nodes`/`edges`/`scenarios`, `catalog.groups`/`items`, `env_toggles`, and `presets.items` are keyed by their stable ids. |

## 11. Enums in one table

The validator's legal values, exactly. An enum error from `validate` lists them
too.

| Enum | Values |
| :--- | :--- |
| `theme_default` | `archify` / `paper` / `blueprint` / `swiss` |
| `meta.archetype` | `taste_filter` / `template_pack` / `skill_suite` / `media_gen` / `audit_critique` / `tool_bridge` / `facilitator` / `workflow_sop` / `reference_kb` |
| `meta.secondary_archetypes[]` | `taste_filter` / `template_pack` / `skill_suite` / `media_gen` / `audit_critique` / `tool_bridge` / `facilitator` / `workflow_sop` / `reference_kb` |
| `meta.category` | `taste` / `web` / `mobile` / `systems` / `typecolor` / `brand` / `print` / `image` / `spatial` / `motion` / `critique` / `dataviz` / `tools` / `video_explainer` / `video_promo` / `video_vfx` / `video_engine` / `video_edit` / `video_storyboard` / `video_audio` / `video_code` / `slides_deck` / `slides_web` / `office_docs` / `copy_office` / `copy_brand` / `copy_content` / `writing_humanize` / `writing_docs` / `writing_pkm` / `dec_grill` / `dec_mental` / `dec_spec` / `dec_plan` / `game_engine` / `game_systems` / `game_feel_shader` / `game_assets_3d` / `game_ui` / `eng_arch` / `eng_git` / `eng_frontend` / `eng_mobile` / `eng_backend` / `eng_review` / `eng_test_debug` / `eng_agent_dev` / `coding` / `data` / `workflow` / `writing` / `automation` / `other` |
| `variants[].relation` | `enhanced` / `fork` / `sibling` / `origin_note` |
| `meta.profile` | `compact` / `standard` / `suite` |
| `verdict.rigor.tier` | `principles_only` / `structured_rules` / `script_checked` / `verified_loop` |
| `verdict.token_cost.tier` | `light` / `medium` / `heavy` |
| `verdict.setup.tier` | `zero_dep` / `local_script` / `script_or_browser` / `external_service` |
| `flow.topology` | `pipeline` / `router` / `filter` / `loop` |
| `flow.mascot` | `cat` / `fox` / `owl` / `bot` / `pulse` / `none` |
| `flow.nodes[].stage` | `input` / `process` / `output` |
| `flow.nodes[].kind` | `llm` / `script` / `ref` / `gate` / `human` / `filter` / `ext` |
| `flow.scenarios[].outcome` | `hit` / `miss` / `violation` |
| `flow.scenarios[].output.kind` | `ui_preview` / `report` / `code_diff` / `bypass` |
| `catalog[].items[].level` | `redline` / `checked` / `required` / `advice` |
| `disclosure.live_case_status` | `disabled_to_save_tokens` / `optional_attached` |
| `disclosure.evidence_tier` | `catalog_only` / `source_verified` / `live_tested` |
| `presets.kind` | `theme_swatches` / `layout_wireframe` / `subskill_matrix` |

Live-case enums (`cases[].kind`, `artifact.medium`, `findings[].severity`,
`prompt_breakdown[].kind`, `dialogue_turns[].role`) are in `live-case-guide.md`.

## 12. Minimal skeleton

Illustration of the shapes only, with the enum values filled in as one valid
combination. Replace every line number with one copied from `outline.json`,
every token count with the manifest's, and the bracketed text with your own.

```json
{
  "schema_version": "1.1",
  "theme_default": "paper",
  "meta": {
    "id": "[skill-id]", "name": "[Skill 名]", "tagline": "[一句话副标题]",
    "archetype": "taste_filter", "secondary_archetypes": [], "category": "taste",
    "token_budget": { "entry": 0, "full": 0 }, "permissions": ["[照抄清单]"]
  },
  "verdict": {
    "rigor": { "tier": "structured_rules", "label": "[短标签]", "evidence": "[支撑这一档的事实]" },
    "token_cost": { "tier": "light", "label": "[短标签]", "note": "[入口与全量的白话]" },
    "setup": { "tier": "zero_dep", "label": "[短标签]", "requires": [] },
    "highlight": "[≤ 42 字的一句亮点]", "caveat": "[≤ 42 字的一句真实局限]", "read_only": true
  },
  "overview": {
    "lead": "[一句人话]",
    "what_it_does": [{ "title": "[小标题]", "body": "[一句话]" }],
    "how_it_works": ["[第一步]", "[第二步]"],
    "when_to_use": ["[什么时候用]"], "not_for": ["[什么时候别用]"],
    "how_to_use": {
      "inputs": [{ "name": "[输入名]", "desc": "[一句话说明]", "required": true }],
      "prompts": ["[可直接复制的指令]"], "usage_note": "[一句提醒]"
    },
    "deps": "[要装什么；没有就留空字符串]",
    "quality_and_output": {
      "deliverables": ["[读者会拿到什么]"],
      "quality_levers": [{ "factor": "[什么决定效果]", "impact": "[怎么影响]" }]
    },
    "quotes": []
  },
  "flow": {
    "topology": "pipeline", "mascot": "cat",
    "nodes": [
      { "id": "n1", "label": "[≤ 12 字]", "sublabel": "[一行小字]", "kind": "llm", "stage": "input", "order": 0, "lane": 0,
        "rules_preview": [], "source_ref": { "file": "SKILL.md", "lines": [1, 1] } },
      { "id": "n2", "label": "[≤ 12 字]", "kind": "script", "stage": "process", "order": 1, "lane": 0,
        "rules_preview": ["[规则短标签]"], "source_ref": { "file": "SKILL.md", "lines": [1, 1] } },
      { "id": "n3", "label": "[≤ 12 字]", "kind": "gate", "stage": "output", "order": 2, "lane": 0, "rules_preview": [] }
    ],
    "edges": [
      { "id": "e1", "from": "n1", "to": "n2", "label": "" },
      { "id": "e2", "from": "n2", "to": "n3", "label": "" }
    ],
    "scenarios": [
      { "id": "s_hit", "title": "[一个具体场景]", "prompt": "[用户会怎么说]", "context_files": [], "outcome": "hit", "action_tag": "[短词]",
        "steps": [
          { "node": "n1", "edge": null, "action": "[步骤标题]", "detail": "[这一步做什么]" },
          { "node": "n2", "edge": "e1", "action": "[步骤标题]", "detail": "[这一步做什么]" },
          { "node": "n3", "edge": "e2", "action": "[步骤标题]", "detail": "[这一步做什么]" }
        ],
        "output": { "kind": "report", "badge": "[徽标]", "summary": "[一句话]",
          "items": [{ "level": "P1", "title": "[条目标题]", "detail": "[条目说明]" }] } },
      { "id": "s_miss", "title": "[一个会被婉拒的请求]", "prompt": "[用户会怎么说]", "context_files": [], "outcome": "miss",
        "reject_reason": "[为什么不做，以及该用什么]", "reject_short": "[拒绝横幅上的短句]",
        "steps": [
          { "node": "n1", "edge": null, "action": "[步骤标题]", "detail": "[这一步做什么]" },
          { "node": "n1", "edge": "__reject__", "action": "[婉拒并转介]", "detail": "[一句话]", "is_reject": true }
        ],
        "output": { "kind": "bypass", "badge": "[徽标]", "title": "[卡片标题]" } }
    ]
  },
  "catalog": [
    { "group_id": "[组 id]", "group_title": "[组全名]", "short_title": "[组短名]",
      "items": [
        { "id": "r1", "code": "R1", "title": "[用读者的话写的一条规则]", "summary": "[一两句说明]", "level": "required",
          "source_ref": { "file": "SKILL.md", "lines": [1, 1] } },
        { "id": "r2", "code": "R2", "title": "[一条红线]", "summary": "[一两句说明]", "level": "redline",
          "do_dont": { "dont": "[一个具体的错法]", "do": "[一个具体的对法]" },
          "source_ref": { "file": "SKILL.md", "lines": [1, 1] } }
      ] }
  ],
  "glossary": [{ "term": "[术语]", "plain": "[一句大白话]" }],
  "env_toggles": [],
  "disclosure": {
    "live_case_status": "disabled_to_save_tokens",
    "simulated_capabilities": [],
    "omitted_interactive_demos": [{ "item": "[没有单独演示的分支或辅助文件]", "where_documented": "[规则册的哪一组]" }]
  },
  "audit": { "files": [{ "path": "SKILL.md", "role": "entry", "bytes": 0, "tokens": 0, "line_count": 0 }] },
  "related": [], "forks": []
}
```
