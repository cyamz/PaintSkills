# PaintSkills IR Extraction Guide (`skill-ir.json` v1.0)

Use this checklist when drafting `.paintskills/skill-ir.json`.

## 1. Hard Budgets (Enforced by Gate G4)
- `flow.nodes`: **3 to 9 nodes** only. Never turn the canvas into a wall of text.
- `node.label`: **<= 12 Chinese characters** (or <= 28 ASCII characters).
- `node.rules_preview`: **max 3 short tags** per node, each **<= 22 Chinese chars**.
- Keep long explanations inside Tab 2 (`overview`), Tab 3 (`catalog`), and step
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

## 2. Five-Tab Coverage Mapping
1. **Tab 1 (`flow`) — IPO Interactive Canvas**:
   - Every scenario MUST have a distinct, concrete user `prompt`, realistic
     `context_files`, step-by-step `steps`, and a scenario-specific `output`
     card (`ui_preview` | `report` | `code_diff` | `bypass`). Never reuse the
     same static output across different scenarios.
   - Include at least **1 `outcome: "hit"`** and **1 `outcome: "miss"`** case.
   - For `outcome: "miss"`, set `reject_reason`, `reject_short`, and use a final
     step with `"edge": "__reject__", "is_reject": true`.
2. **Tab 2 (`overview`) — 3-Column Panoramic Summary**:
   - `what_it_does`: 3–6 crisp capability bullets.
   - `how_to_use`: split `inputs` into `required: true` vs `required: false`,
     provide 2–4 copyable trigger `prompts`, plus a short `usage_note`.
   - `quality_and_output`: list concrete `deliverables` and the 2–4
     `quality_levers` that determine output quality.
3. **Tab 3 (`catalog`) — Zero-Omission Rulebook**:
   - Group all playbooks, mechanical checks, hard laws, and verification gates.
     Every item is a RULE written in the reader's language: never title an item
     with a file name (G3 fails `title: "draw.mjs"`); keep the file in `code` or
     `source_ref.file`.
   - Every `reference` and `script` file from `scan-manifest.json` MUST be
     referenced either in `flow.nodes[].assets`, a catalog item's `source_ref`,
     or `disclosure.omitted_interactive_demos` (enforced by Gate G3). Helper
     scripts that are not rules themselves belong in the disclosure.
4. **Tab 4 (`live-case.json`) — Optional**:
   - Default off (`disclosure.live_case_status = "disabled_to_save_tokens"`).
5. **Tab 5 (`disclosure` + `audit`) — Honest Boundaries**:
   - `simulated_capabilities`: explain any `env_toggles` simulated in Tab 1.
   - `omitted_interactive_demos`: list any routes/branches not given a dedicated
     Tab 1 scenario button and point to Tab 3 where they are fully documented.
   - `audit.files` & `meta.token_budget`: copy verbatim from `scan-manifest.json`.

## 3. Conditional Branches (`env_toggles`)If the Skill integrates optional tools (MCP, image generator, browser):
- Declare toggle in `env_toggles`: `{ "id": "mcp", "label": "...", "default": false }`.
- On optional nodes, set `"requires_env": "mcp"`, plus `disabled_label` and
  `disabled_sublabel`.
- On scenario steps, use `when_env`, `edge_by_env`, and `env_variant` so
  toggling the switch dynamically re-routes the patrol cat and updates output
  environment badges.

## 4. Reader-Facing Text and Imported Data
- `overview`, `catalog`, node labels, `rules_preview`, scenario prompts and step
  text are read by non-experts: write them in the user's language. Four or more
  English words in a row fail G1; original English wording goes only in
  `overview.quotes`. Script or file names in summaries produce a G1 warning:
  describe what the file does instead.
- When `import-design` is used, it only fills EMPTY `overview` fields and keeps
  design's guide in `design_guide`. Cross-check design's `when_to_use` /
  `not_for` against the target SKILL.md before keeping them; design notes can
  be outdated.
