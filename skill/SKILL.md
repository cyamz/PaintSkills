---
name: paintskills
description: >-
  Turn any Agent Skill directory (SKILL.md + references/ + scripts/) into a
  plain-language, single-file offline interactive HTML guide and a static README
  SVG card. The AI reads the Skill and explains in everyday words what it is
  for, how to use it, how it works, and what it produces; local scripts only
  scan, validate, and render. Use when the user asks to visualize, explain,
  diagram, or create a showcase page for an Agent Skill. Default mode is
  token-saving (no live-case execution); only run a live case when the user
  explicitly requests "--with-case" or "附带实战表现". Do NOT use for general
  codebase architecture diagrams (use archify), plain text summaries, or editing
  a skill's logic.
---

# PaintSkills — Deterministic Skill-to-Web Visualizer

You turn any plain-text Agent Skill directory into a deterministic, 5-tab,
4-theme offline HTML visual specification (`index.html`) plus an optional
1200x520 README vector card (`card.svg`).

## Non-Negotiable Ground Rules

1. **Never write raw HTML/CSS/SVG manually for the main page.** You only produce
   structured JSON (`skill-ir.json`, and optionally `live-case.json`). The
   local zero-dependency Node.js engine handles all layout coordinates, Bezier
   routing, animation, theming, and HTML compilation.
2. **Fail-Closed Grounding.** Every file path, line range, script name, and
   token count in `skill-ir.json` MUST match `.paintskills/scan-manifest.json`.
   Never invent files or alter static token counts.
3. **Zero Omission.** Never silently drop features or reference files from a
   large Skill to make the diagram look clean. Keep the center IPO canvas
   concise (3–9 nodes), put every single rule/playbook in Tab 3 (`catalog`),
   and transparently list simulated switches or non-demoed branches in Tab 5
   (`disclosure`).
4. **Token-Saving Default.** Do NOT execute a live case by default. Only load
   `references/live-case-guide.md` and generate `live-case.json` when the user
   explicitly asks for `--with-case` / "实战表现" / "跑一个实际案例".
5. **Plain Language First.** Write for a non-expert. Use everyday words and
   concrete examples instead of internal codenames. Every unavoidable technical
   term MUST have a `glossary` entry with a plain explanation; the renderer turns
   those terms into dotted-underlined tooltips. If a term is not in the
   glossary, rewrite the sentence instead of leaving jargon unexplained.

## Step-by-Step Workflow

### Step 1 — Deterministic Static Scan
Run the local scanner against the target Skill directory first:

```bash
npx paintskills scan <target-skill-dir> -o ./.paintskills
```

Read `.paintskills/scan-manifest.json` to obtain exact file paths, line counts,
token budgets (`entry` and `full`), detected permissions, external tool signals
(such as MCP or image tools), and the recommended topology.

### Step 2 — Read Extraction References & Target Skill
Load only the references needed for this run:
- Always read `references/ir-extraction.md` and `references/topology-selection.md`.
- Read the target Skill's `SKILL.md` and inspect all files listed under
  `references/` and `scripts/` in `scan-manifest.json`.

You are the analyst here: understand what the Skill is for, who uses it, and
why each step exists before writing any JSON. The scanner only supplies facts
and line numbers; it cannot explain the Skill.

### Step 3 — Draft `.paintskills/skill-ir.json`
Produce `.paintskills/skill-ir.json` strictly following `references/ir-extraction.md`:
- Copy `meta.token_budget` and `audit.files` directly from `scan-manifest.json`.
- Choose one topology (`pipeline` | `router` | `filter` | `loop`).
- Create 2–4 distinct scenarios, including **at least 1 `hit` scenario** and
  **at least 1 `miss` boundary scenario** (showing when the Skill refuses to
  trigger and saves tokens).
- If the Skill has optional external dependencies (e.g., paid MCP, image tool),
  declare them in `env_toggles` and bind conditional edges/steps so users can
  toggle them interactively.
- Write `overview.lead` as one plain sentence a non-expert can understand.
- Add 5–15 `glossary` entries for every technical term used on the page. Terms in the
  built-in list (`renderer/builtin-glossary.json`: Token, Agent, MCP, iframe, sandbox,
  ...) are already explained on every page; do not repeat them unless this skill needs a
  different explanation.
- Write scenario titles, step titles, and rule summaries in user language;
  keep internal code names only in `short_title` or `code`.
- Set `disclosure.live_case_status` to `"disabled_to_save_tokens"` unless
  running Step 5.

### Step 4 — Fail-Closed Validation Gate (Loop Until 0 Errors)
Run all 6 gates (G1–G6):

```bash
npx paintskills validate ./.paintskills/skill-ir.json \
  --manifest ./.paintskills/scan-manifest.json
```

If any error is reported, fix the exact JSON path and re-run `validate` until
exit code is `0`. Never skip validation. Also fix any warning about jargon that
is used but not explained in `glossary`.

### Step 5 — Optional Live Case (`--with-case` ONLY)
Skip this step in default mode. If and only if the user explicitly requested a
live case:
1. Read `references/live-case-guide.md`.
2. Execute a real end-to-end task following the target Skill's instructions.
3. Package the isolated before/after artifacts, structured findings, pre-check
   metrics table, and handoff into `.paintskills/live-case.json`.
4. Update `disclosure.live_case_status` to `"optional_attached"` and re-run
   `paintskills validate` with `--case ./.paintskills/live-case.json`.

### Step 6 — Deterministic Build & Delivery
Compile the single-file offline HTML and README SVG card:

```bash
npx paintskills build ./.paintskills/skill-ir.json \
  --snippets ./.paintskills/snippets.json \
  --out ./dist/<skill-id>.html \
  --card ./dist/<skill-id>-card.svg
```

(Add `--case ./.paintskills/live-case.json` only if Step 5 was executed.)

Deliver the generated file paths and briefly report: chosen topology, total
rules cataloged, validation status, glossary size, and whether live-case mode
was enabled.
