---
name: paintskills
description: >-
  Turn any Agent Skill directory (SKILL.md + references/ + scripts/) into a
  plain-language, single-file offline interactive HTML guide and a static README
  SVG card. The AI reads the Skill and explains in everyday words what it is
  for, how to use it, how it works, and what it produces; local scripts only
  scan, validate, and render. The page opens with a five-dimension quality
  verdict and an at-a-glance result, adapts to one of seven capability
  archetypes, shows the Skill's own themes / templates / sub-commands as a
  visual catalogue (a standalone templates.html when there are more than 12),
  and presents live cases with the clean deliverable first. Use when the user
  asks to visualize, explain, diagram, or create a showcase page for an Agent
  Skill. Default mode is token-saving (no live-case execution); only run a live
  case when the user explicitly requests "--with-case" or "附带实战表现". Do NOT
  use for general codebase architecture diagrams (use archify), plain text
  summaries, or editing a skill's logic.
---

# PaintSkills — Deterministic Skill-to-Web Visualizer

You turn any plain-text Agent Skill directory into a deterministic, 5-tab
(6 with the preset catalogue), 4-theme offline HTML visual specification
(`index.html`) plus an optional 1200x520 README vector card (`card.svg`). The
page is written for a reader who
has never heard of the Skill: it answers, in order, "what can it do?", "how well
does it work?", "is it any good?", "how do I run it?", and "what was not
verified?".

## Non-Negotiable Ground Rules

1. **Never write raw HTML/CSS/SVG manually for the main page.** You only produce
   structured JSON (`skill-ir.json`, and optionally `live-case.json`). The
   local zero-dependency Node.js engine handles all layout coordinates, Bezier
   routing, animation, theming, and HTML compilation.
2. **Fail-Closed Grounding.** Every file path, line range, script name, and
   token count in `skill-ir.json` MUST match `.paintskills/scan-manifest.json`
   and `.paintskills/outline.json`. Never invent files or alter static token
   counts.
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
   Reader-facing text (`overview`, `catalog`, node labels, step text,
   `verdict`, `presets`) contains NO untranslated English sentence; original
   English wording belongs only in `overview.quotes`. Script or file names stay
   in `code` / `short_title` / `source_ref`, never in a summary.
6. **Columns, Not Sequence.** In `flow.nodes`, `order` is the canvas COLUMN and
   `lane` is the ROW inside that column. Nodes with distinct `order` values are
   drawn side by side; more than 5 columns overflow the canvas and the first and
   last box get cut off. Put steps that belong together in ONE column on
   different `lane` values (e.g. "draw" / "decide", "check" / "deliver").
7. **Steps Walk Real Edges.** A step's `edge` is the path the patrol cat
   animates along INTO that step's node. It must start at the previous step's
   node and end at this step's node. Use `null` on the first step and
   `"__reject__"` only on the final step of a `miss` scenario. A step whose
   edge starts elsewhere makes the cat jump.
8. **Rules Are Rules, Files Are Not.** Tab 3 (`catalog`) lists rules written in
   the reader's language; never title a catalog item with a file name. Helper
   scripts and assets are listed in `disclosure.omitted_interactive_demos`. A
   file counts as covered (G3) only through `flow.nodes[].assets`, a catalog
   `source_ref`, a `presets.items[].source_ref`, or the disclosure.
9. **Look Before Delivering.** Validation cannot see the rendered page. Before
   delivery, open the built HTML at a narrow width (about 740 px) and play one
   scenario: every node must be inside the canvas, the cat must follow the
   arrows step by step, and no tab may open on an untranslated wall of text.
10. **Archetype Before Diagram.** Decide the Skill's primary capability
    archetype (`meta.archetype`, exactly one of seven) BEFORE writing any JSON,
    then follow that archetype's card in `references/archetype-playbook.md`.
    Never treat a template library, a tool bridge, or an interview Skill as if
    it were a plain rulebook: the archetype decides what the first screen
    stresses, which rules get which `level`, and which stage a live case uses.
    `scan-manifest.json` → `recommended_archetype` is a hint; the target
    Skill's own words decide.
11. **Honest Verdict, Zero Hype.** `verdict` is required. Every tier must be
    backed by a fact: `rigor.tier` by the script and self-check facts in
    `scan-manifest.json` and by your rule levels, `token_cost.tier` by
    `meta.token_budget.full`, `setup.tier` by `meta.permissions`. The validator
    FAILS a verdict that contradicts the manifest (G1). Never invent scores
    such as "9.5/10". `verdict.caveat` must state one real limitation or one
    case where the reader should NOT use the Skill; empty praise is a defect.
12. **Presets Are Not Rules.** When the Skill ships four or more themes, layout
    templates, or sub-skill commands, list them in `presets` (see
    `references/presets-guide.md`) with real colours, real thumbnails, or real
    commands. Never flatten them into a pile of text rule cards with no visual
    preview. More than 12 items automatically produce a standalone
    `templates.html`. `presets` is mandatory for the `template_pack` and
    `skill_suite` archetypes (G3).
13. **Artifact First in Live Cases.** In `--with-case` mode the FIRST thing the
    stage shows is the real outcome: the deliverable (`artifact` — the page,
    image, video, deck or SVG), the dialogue, the diagnosis, or the terminal
    output. `artifact` is required only where the archetype's card lists it
    (`references/live-case-guide.md`). Whatever the stage shows must be the
    clean result itself: never splice process logs, palette worksheets, or
    execution records into the top of the deliverable HTML; they belong in
    `process_parts[]`. For taste and redesign Skills, also produce a
    same-brief baseline made WITHOUT the Skill (`baseline`) so the page can
    show an A/B curtain.

## Step-by-Step Workflow

### Step 1 — Deterministic Static Scan
Run the local scanner against the target Skill directory first:

```bash
npx paintskills scan <target-skill-dir> -o ./.paintskills
```

Read what it produced in `./.paintskills/`:
- `scan-manifest.json` — exact file paths, line counts, token budgets (`entry`
  and `full`), detected permissions, external tool signals, the recommended
  topology, `archetype_scores` with `recommended_archetype`, and
  `verdict_signals` (`preset_candidates`, `redline_hits`, `script_count`,
  `has_browser_check` / `has_network` / `has_mcp`, `recommended_token_tier`,
  `recommended_setup_tier`).
- `outline.json` — every heading of every Markdown file with its exact
  `[line_start, line_end]`. This is the ONLY source for `source_ref.lines`.
- `coverage.json` — the files and level-2 headings your IR must either cite or
  disclose.
- `snippets.json` — numbered excerpts of each file.

Add `--full-text` only when you must quote lines that `snippets.json` truncated.

### Step 2 — Read Extraction References & Target Skill
Load only the references needed for this run:
- Always read `references/ir-extraction.md`, `references/topology-selection.md`,
  and `references/archetype-playbook.md`.
- Read `references/presets-guide.md` when `verdict_signals.preset_candidates.count`
  is 4 or more, or when the archetype is `template_pack` or `skill_suite`.
- Read the target Skill's `SKILL.md` and inspect all files listed under
  `references/` and `scripts/` in `scan-manifest.json`.

You are the analyst here: understand what the Skill is for, who uses it, and
why each step exists before writing any JSON. The scanner only supplies facts
and line numbers; it cannot explain the Skill.

### Step 3 — Draft `.paintskills/skill-ir.json` (v1.1)
Produce `.paintskills/skill-ir.json` strictly following `references/ir-extraction.md`:
- Set `schema_version` to `"1.1"`.
- Decide `meta.archetype` (Rule 10), then `meta.category`, and up to three
  `meta.secondary_archetypes`.
- Write `verdict`: `rigor`, `token_cost`, `setup`, `highlight`, `caveat`,
  `read_only` — each tier backed by a fact (Rule 11).
- Copy `meta.token_budget` and `audit.files` directly from `scan-manifest.json`.
- Choose one topology (`pipeline` | `router` | `filter` | `loop`).
- Create 2–4 distinct scenarios, including **at least 1 `hit` scenario** and
  **at least 1 `miss` boundary scenario** (showing when the Skill refuses to
  trigger and saves tokens).
- If the Skill has optional external dependencies (e.g., paid MCP, image tool),
  declare them in `env_toggles` and bind conditional edges/steps so users can
  toggle them interactively.
- Write `overview.lead` as one plain sentence a non-expert can understand.
- Give every catalog item a `level` (`redline` | `checked` | `required` |
  `advice`); add `do_dont` to every redline and to the checks a reader is most
  likely to get wrong.
- Copy every `source_ref.lines` from `outline.json`; never estimate a line
  number.
- Build `presets` when Rule 12 applies.
- Add 5–15 `glossary` entries for every technical term used on the page. Terms in the
  built-in list (`renderer/builtin-glossary.json`: Token, Agent, MCP, iframe, sandbox,
  ...) are already explained on every page; do not repeat them unless this skill needs a
  different explanation.
- Write scenario titles, step titles, rule summaries, verdict text, and preset
  text in user language; keep internal code names only in `short_title` or `code`.
- Lay out nodes by column: `order` = column (max 5), `lane` = row. Every step's
  `edge` must run from the previous step's node to this step's node.
- Catalog items are rules, not file listings; helper files go to
  `disclosure.omitted_interactive_demos`.
- Fill `related` and `forks` (strings, or objects with `id` / `name` / `note` /
  `href`) so the reader can leave the page without hitting a dead end.
- Set `disclosure.live_case_status` to `"disabled_to_save_tokens"` unless
  running Step 5.

### Step 3b — Importing design data (only when `import-design` is used)
`import-design` fills meta, the SKILL.md original text, related skills and the
real case. It only fills `overview` fields that are EMPTY and never replaces a
plain-language summary you already wrote; design's own guide text is kept in
`design_guide` for cross-checking. It also writes `meta.design_id` and
`meta.category`. Design notes can be outdated: before adopting
`when_to_use` / `not_for` from design, verify them against the target SKILL.md
(a page once said "not for dashboards" while the Skill itself ships an
app-screen workflow, producing a self-contradicting page).

### Step 4 — Fail-Closed Validation Gate (Loop Until 0 Errors)
Run all 6 gates (G1–G6) with both the manifest and the evidence folder:

```bash
npx paintskills validate ./.paintskills/skill-ir.json \
  --manifest ./.paintskills/scan-manifest.json \
  --evidence ./.paintskills
```

If any error is reported, fix the exact JSON path and re-run `validate` until
exit code is `0`. Never skip validation. Gates cover: schema, enums, required
v1.1 fields, and the verdict-vs-manifest cross-checks (G1); citations inside
real line counts and headings (G2); file coverage, rule-vs-file catalog titles,
preset requirements, and uncovered level-2 headings (G3); canvas fit and word
budgets (G4); edge/scenario connectivity including step-edge continuity (G5);
live-case sandbox safety and asset-path safety (G6). Also fix every warning:
unexplained jargon, script names in reader-facing text, a missing plain-language
lead, an uncovered heading, a verdict tier that overclaims.

### Step 5 — Optional Live Case (`--with-case` ONLY)
Skip this step in default mode. If and only if the user explicitly requested a
live case:
1. Read `references/live-case-guide.md`.
2. **Let the user pick the direction.** Before executing anything, list 2–4
   candidate task directions taken from the target Skill's own branches (its
   routes, templates or style presets), one line each, as a selection question
   that includes "按技能主路径（默认）". Skip the question only when the user
   already named the task. Record the pick in `live-case.json` →
   `direction_choice` (the chosen direction, or `"default"`).
3. **Decide how many cases.** Default is ONE full case. When the Skill offers
   several styles/templates, keep that single preparation pass and add variants
   of the same brief (`live-case.json` → `cases[]`, kind `multi_variant`) only
   if they exercise different presets; otherwise just list the unpicked
   directions in `disclosure` as text. Never run two full executions for
   different directions unless the user asks. Inline mode allows at most 3
   cases; `assets_mode: "external"` lifts the cap. Cost rule: see "How many
   cases" in the guide.
4. Pick the stage from the archetype card (`cases[].kind`), execute the real
   end-to-end task following the target Skill's instructions, and package it as
   the three-piece set: clean `artifact` (where the stage has one), optional
   `baseline`, separate `process_parts[]` (Rule 13). Point
   `hero_preview.case_id` at the case that shows the effect best.
5. Update `disclosure.live_case_status` to `"optional_attached"` and re-run
   `paintskills validate` with `--case ./.paintskills/live-case.json`.
6. A case that carries pictures, film, slides or downloads is built in
   `assets_mode: "external"` — `inline` embeds media path strings as written
   and copies nothing, so a relative path would break. In `inline` mode keep
   each case page under 400 KB (strip base64 images and fonts); the validator
   warns above that size. In `external` mode put the heavy files next to
   `live-case.json` and reference them by relative path.

### Step 6 — Deterministic Build & Delivery
Compile the offline HTML and README SVG card:

```bash
npx paintskills build ./.paintskills/skill-ir.json \
  --snippets ./.paintskills/snippets.json \
  --out ./dist/<skill-id>.html \
  --card ./dist/<skill-id>-card.svg \
  --assets-mode inline
```

(Add `--case ./.paintskills/live-case.json` only if Step 5 was executed.)

- `--assets-mode inline` (default) bundles everything into one shareable file.
- `--assets-mode external` writes an `assets/` folder next to the page (artifact
  HTML, process pages, images, video, slides). Use it for gallery sites.
- When `presets.items` is longer than `presets.standalone_threshold` (default
  12), the builder also writes `templates.html` next to the page.

Then perform the visual check from Ground Rule 9 (narrow viewport, one played
scenario, every tab readable) and rebuild if anything is cut off or jumps.

Deliver the generated file paths and briefly report: chosen archetype, verdict
summary (rigor / token cost / setup), whether `templates.html` was produced,
chosen topology, total rules cataloged, validation status, glossary size, and
whether live-case mode was enabled.
