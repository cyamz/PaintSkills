---
name: paintskills
description: >-
  Turn any Agent Skill directory (SKILL.md + references/ + scripts/) into a
  plain-language, single-file offline interactive HTML guide and a static README
  SVG card. Opens with plain-language overview cards and a fact-backed
  five-dimension verdict, adapts to nine capability archetypes, supports single
  or multi-language output (defaults to Chinese-only; renders a language
  switcher when 2+ languages are chosen), renders themes / templates /
  sub-commands as a visual catalogue (standalone templates.html past 12 items),
  and splits optional live cases into clean deliverable, brief, and process
  sub-tabs. Use when the user asks to visualize, explain, diagram, or create a
  showcase page for an Agent Skill. Default mode is token-saving (no live-case
  execution); only run a live case when the user explicitly requests
  "--with-case" or "附带实战表现". Do NOT use for general codebase architecture
  diagrams (use archify), plain text summaries, or editing a skill's logic.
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
5. **Plain Language & Language Selection (`zh-CN` default, optional multi-language).**
   When the user does not specify output languages, generate **Chinese (`zh-CN`)
   only** and omit `i18n` (no language switcher is shown). When the user selects
   one or more languages, configure top-level `i18n` (`languages[]`, optional
   `default`, `labels`, and `locales` overlays for every non-default language
   when `languages.length >= 2`); the renderer automatically adds a header
   language switcher when 2 or more languages are declared. Keep `meta.name` as
   the Skill's original canonical name (e.g. `brand-guidelines`), and put the
   plain-language summary in `tagline` and `overview.lead`. Use everyday words
   and concrete examples instead of internal codenames. Every unavoidable
   Skill-specific technical term MUST have a `glossary` entry with a plain
   explanation; do NOT repeat built-in general terms from
   `renderer/builtin-glossary.json` (which already covers `Skill`/`Token`
   variants and the six standard permission tags `read_fs`, `write_fs`,
   `exec_script`, `exec_browser`, `network`, `optional_mcp`). Inside Chinese
   (`zh`) default text or any `zh` locale overlay, reader-facing fields
   (`overview`, `catalog`, node labels, step text, `verdict`, `presets`) contain
   NO untranslated English sentence (4+ English words in a row fail G1);
   original English wording belongs only in `overview.quotes`. Script or file
   names stay in `code` / `short_title` / `source_ref`, never in a summary.
6. **Columns, Not Sequence.** In `flow.nodes`, `order` is the canvas COLUMN and
   `lane` is the ROW inside that column. Nodes with distinct `order` values are
   drawn side by side; more than 5 columns overflow the canvas and the first and
   last box get cut off. Put steps that belong together in ONE column on
   different `lane` values (e.g. "draw" / "decide", "check" / "deliver").
7. **Steps Walk Real Edges.** A step's `edge` is the path the patrol mascot
   (`cat` / `fox` / `owl` / `bot`, switchable in the Tab 2 playback bar)
   animates along INTO that step's node. It must start at the previous step's
   node and end at this step's node. Use `null` on the first step and
   `"__reject__"` only on the final step of a `miss` scenario. A step whose
   edge starts elsewhere makes the mascot jump.
8. **Rules Are Rules, Files Are Not.** Tab 3 (`catalog`) lists rules written in
   the reader's language; never title a catalog item with a file name. Helper
   scripts and assets are listed in `disclosure.omitted_interactive_demos`. A
   file counts as covered (G3) only through `flow.nodes[].assets`, a catalog
   `source_ref`, a `presets.items[].source_ref`, or the disclosure.
9. **Look Before Delivering (`audit-page`).** Validation cannot see the rendered
   page. Before delivery, run `npx paintskills audit-page ./dist/<skill-id>.html --out-sheet ./dist/audit-sheet.png`
   (or open at 1280px and 740px) and inspect the Contact Sheet PNG: every tab
   must open cleanly with zero console errors, zero horizontal overflow, every
   SVG node inside the canvas with zero overlap, every scenario producing its
   own output card, and no untranslated wall of text or blank block.
10. **Archetype Before Diagram.** Decide the Skill's primary capability
    archetype (`meta.archetype`, exactly one of nine mechanism-based archetypes)
    BEFORE writing any JSON, then follow that archetype's card in
    `references/archetype-playbook.md`. Domain and industry belong in
    `meta.domain`, `meta.category`, and `meta.tags`, never as custom archetypes.
    Overview blocks (pre-flight checklist, sub-skill navigator, read/write
    boundary) activate automatically from data (`setup.requires`, `permissions`,
    `presets.kind`, `read_only`). `scan-manifest.json` → `recommended_archetype`
    is a hint; the target Skill's own words decide.
11. **Honest Verdict, Zero Hype.** `verdict` is required. Every tier must be
    backed by a fact: `rigor.tier` by the script and self-check facts in
    `scan-manifest.json` and by your rule levels, `token_cost.tier` by
    `meta.token_budget.full`, `setup.tier` by `meta.permissions`. The validator
    FAILS a verdict that contradicts the manifest (G1). Never invent scores
    such as "9.5/10". `verdict.caveat` must state one real limitation or one
    case where the reader should NOT use the Skill; empty praise is a defect.
12. **Presets Are Not Rules.** When the Skill ships four or more themes, layout
    templates, or sub-skill commands, list them in `presets` (what counts as a
    preset is defined in `references/presets-guide.md`; the manifest's
    `preset_candidates` count only looks at folder and file names; count each
    family on its own — three themes and three layouts are two families of
    three, not one catalogue of six; a tool's own knobs, such as the themes a
    renderer ships with, are not presets) with real
    colours, real thumbnails, or real commands. Never flatten them into a pile
    of text rule cards with no visual
    preview. More than 12 items automatically produce a standalone
    `templates.html`. `presets` is mandatory for the `template_pack` and
    `skill_suite` archetypes (G3).
13. **Artifact First in Live Cases.** In `--with-case` mode Tab 4 splits each
    case into three sub-tabs: **最终结果** (the clean deliverable / dialogue /
    diagnosis / terminal trace), **案例与需求** (brief, tags, prompt record),
    and **依据与过程** (`basis`, `notes`, `limits`, `process_parts[]`). The
    FIRST view is always the real outcome itself: never splice briefs, process
    logs, palette worksheets, or execution records into the deliverable HTML.
    `artifact` is required only where the archetype's card lists it
    (`references/live-case-guide.md`). For taste and redesign Skills, also
    produce a same-brief baseline made WITHOUT the Skill (`baseline`) so the
    stage can show an A/B curtain.

## Step-by-Step Workflow

> **Running the CLI (`paintskills`):** Run zero-install via
> `npx --yes github:cyamz/PaintSkills <command>` (or substitute
> `node <paintskills-repo>/bin/paintskills.mjs` / `$PAINTSKILLS_BIN` from a local
> PaintSkills checkout) wherever `npx paintskills` appears below.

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
It writes `fulltext/`: one file per source file, named `<path with "/" as
"__">.txt`, every line prefixed with its line number and ` | `. G2 checks a
declared `source_ref.quote` against this text.

### Step 2 — Read Extraction References & Target Skill
Load only the references needed for this run:
- Always read `references/ir-extraction.md`, `references/topology-selection.md`,
  and `references/archetype-playbook.md`.
- Keep `references/ir-fields.md` at hand from Step 3 to the end of Step 4. It
  lists every field the page reads and the exact shape of each; the page shows
  nothing else.
- Read `references/presets-guide.md` when `verdict_signals.preset_candidates.count`
  is 4 or more, when the Skill ships four or more themes / layouts / sub-commands
  (the count only looks at folder and file names), or when the archetype is
  `template_pack` or `skill_suite`.
- Read `references/import-design.md` ONLY when importing metadata or a published
  case from a local `design-skills` catalog via `import-design`.
- Read the target Skill's `SKILL.md` and inspect all files listed under
  `references/` and `scripts/` in `scan-manifest.json`. A file you did not need
  to read still counts for coverage (G3): read at least its headings from
  `outline.json` so you can cite them or disclose them.

You are the analyst here: understand what the Skill is for, who uses it, and
why each step exists before writing any JSON. The scanner only supplies facts
and line numbers; it cannot explain the Skill.

### Step 3 — Draft `.paintskills/skill-ir.json`
Draft `.paintskills/skill-ir.json` following `references/ir-extraction.md` and
the exact field shapes in `references/ir-fields.md` (the page reads ONLY those
fields — e.g. step titles are `action`, each scenario's `output` matches its
`kind`, and unlisted fields are ignored):
- **Header & Classification:** `schema_version: "1.1"` (or `"1.2"`); keep
  `meta.name` as the original Skill name; decide `meta.archetype` (Rule 10),
  `meta.category`, up to 3 `meta.secondary_archetypes`; copy
  `meta.token_budget`, `meta.permissions`, and `audit.files` verbatim from
  `scan-manifest.json`.
- **Languages (`i18n`, optional):** omit `i18n` when the user does not specify
  languages (defaults to Chinese-only with no switcher). When the user requests
  one non-Chinese language or multiple languages (e.g. `["zh", "en"]`), write
  top-level `i18n` (`languages[]`, `default`, optional `labels`, and `locales`
  translations for every non-default language).
- **Verdict & Overview:** write factual `verdict` (Rule 11) and plain-language
  `overview.lead` (Rule 5).
- **Flow:** choose one `topology` (`pipeline` | `router` | `filter` | `loop`)
  and default `mascot` (`cat` default; also supports `fox` | `owl` | `bot` |
  `pulse` | `none`, and readers can switch among the four character mascots in
  Tab 2); place nodes by column (`order`, max 5) and row (`lane`) (Rule 6);
  build 2–4 scenarios ordered `hit` → `violation` → `miss` with at least 1
  `hit` and 1 `miss` whose steps walk real edges (Rule 7), giving each `hit`
  scenario a distinct path, realistic `context_files`, and full scenario-specific
  output; when the Skill defines `redline` rules, add 1 `outcome: "violation"`
  scenario (`guard_refusal`, `mutated_rule_id`, `if_bypassed`) to demonstrate
  redline blocking; always include `env_toggles` (`[]` if no optional tool,
  else bind conditional nodes/edges/steps).
- **Catalog, Presets & Glossary:** write rule cards in plain Chinese (Rule 8)
  with `level` (`redline` | `checked` | `required` | `advice`), `do_dont` on
  every redline, and `source_ref.lines` copied verbatim from `outline.json`;
  add `presets` when Rule 12 applies; add 5–12 Skill-specific `glossary`
  entries (omit built-in general terms and the 6 fixed permissions already in
  `renderer/builtin-glossary.json`).
- **Exit & Disclosure:** fill `related` (at least the upstream repo when one
  exists; strings or `{ id, name, note, href }`) and `forks` (strings only);
  list helper scripts / undemoed branches concisely in
  `disclosure.omitted_interactive_demos` (`item`: short label,
  `where_documented`: catalog group name; items past 6 collapse automatically);
  set `disclosure.live_case_status` to `"disabled_to_save_tokens"` unless
  running Step 5.

### Step 4 — Fail-Closed Validation Gate (Loop Until 0 Errors)
Run all gates (G1–G7) with the manifest and the evidence folder. Add `--audit-rules`
once before delivery: G7 then also lists every hard-rule line of the source that no
card cites, and every card that cites a one-rule prohibition without being a
`redline`.

```bash
npx paintskills validate ./.paintskills/skill-ir.json \
  --manifest ./.paintskills/scan-manifest.json \
  --evidence ./.paintskills --audit-rules
```

If any error is reported, fix the exact JSON path and re-run `validate` until
exit code is `0`. Never skip validation. Gates cover: schema, enums, required
fields, the shape of every field the page reads, and the
verdict-vs-manifest cross-checks (G1); citations inside real line counts and
headings (G2); file coverage, rule-vs-file catalog titles, preset requirements,
and uncovered level-2 headings (G3); canvas fit and word budgets (G4);
edge/scenario connectivity including step-edge continuity (G5); live-case
sandbox safety and asset-path safety (G6); rule-book integrity (G7: every count in
the `verdict` prose must equal the catalog, a title that is itself a prohibition
must be a `redline`, and with `--audit-rules` the hard-rule lines nobody cites). An enum error lists the legal
values; a shape error names the shape the page expects (all of them:
`references/ir-fields.md`). Never work around an error by renaming or inventing
a field. Also fix every warning: unexplained jargon, script names in
reader-facing text, a missing plain-language lead, an uncovered heading, a
verdict tier that overclaims, a field the page does not read, `meta.permissions`
that differ from the manifest, a prohibition title that is not a `redline`.
The `--audit-rules` list is a review aid, not a gate: go through every line it
names and either add a card or confirm that an existing card states the same rule
from another place it is written.

### Step 4b — Self-Review: Five Defects Automated Gates Cannot See
Check these five semantic items before delivery:
1. **Recount.** The numbers in `verdict` prose ("N 条规则", "其中 N 条红线") are
   written by hand. G7 fails a mismatch — recount once more after the last edit.
2. **Grade by the rule, not by the file.** A card that states one rule carrying a
   prohibition is a `redline` with `do_dont` (`references/ir-extraction.md` §5.3),
   whatever the wording — "Do not …", "… ; don't …", "never …" riding on a positive
   instruction. Read each card against the lines it cites.
3. **Every hard-rule line reaches a card.** Run `validate --audit-rules` and go
   through its list (see Step 4).
4. **Big cards hide prohibitions.** A card citing about 40 lines or more must state
   every prohibition inside that range in its summary; if it cannot, split the card.
5. **The case is evidence, not a demo.** Every `basis` sentence must check out in
   both the artifact and the target's files; the artifact author's own choices are
   not rules of the skill. `overview.lead` and `hero_preview.summary` must not claim
   more than `verdict.caveat` and the miss scenarios allow, and must state a
   constraint's direction exactly as the source does.

### Step 5 — Optional Live Case (`--with-case` ONLY)
Skip this step in default mode. If and only if the user explicitly requested a
live case (or `import-design` attached one per `references/import-design.md`):
1. Read `references/live-case-guide.md`.
2. **Let the user pick the direction.** Before executing anything, list 2–4
   candidate task directions taken from the target Skill's own branches (its
   routes, templates or style presets), one line each, as a selection question
   that includes "按技能主路径（默认）". Skip the question only when the user
   already named the task. Record the pick in `live-case.json` →
   `direction_choice` (the chosen direction, or `"default"`).
3. **Match live-case languages to the guide (G6 constraint).** Live cases may
   implement any non-empty subset of the guide's declared `i18n.languages` (one
   or more of them) and MUST NOT introduce any language absent from the guide.
   If the live case does NOT implement the guide's default language, you MUST
   explicitly set `live-case.json` → `i18n.default` and `i18n.default_case_id`
   to designate the fallback default live-case page shown in Tab 4.
4. **Decide how many cases.** Default is ONE full case. When the Skill offers
   several styles/templates, keep that single preparation pass and add variants
   of the same brief (`live-case.json` → `cases[]`, kind `multi_variant`) only
   if they exercise different presets; otherwise just list the unpicked
   directions in `disclosure` as text. Never run two full executions for
   different directions unless the user asks. Inline mode allows at most 3
   cases; `assets_mode: "external"` lifts the cap. Cost rule: see "How many
   cases" in the guide.
5. Pick the stage from the archetype card (`cases[].kind`), execute the real
   end-to-end task following the target Skill's instructions, and package it as
   the three-piece set: clean `artifact` (where the stage has one), optional
   `baseline`, separate `process_parts[]` (Rule 13). Point
   `hero_preview.case_id` at the case that shows the effect best.
6. Update `disclosure.live_case_status` to `"optional_attached"` and re-run
   `paintskills validate` with `--case ./.paintskills/live-case.json`.
7. A case that carries pictures, film, slides or downloads is built in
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
  --card ./dist/<skill-id>-card.svg
```

(Add `--case ./.paintskills/live-case.json` only if Step 5 was executed. Pass
no `--assets-mode`: the build follows the `assets_mode` that `live-case.json`
declares — `import-design` writes `external` — and falls back to `inline`.)

- `--assets-mode inline` bundles everything into one shareable file.
- `--assets-mode external` writes an `assets/` folder next to the page (artifact
  HTML, process pages, images, video, slides).
- `--site-url <url>` injects canonical / Open Graph tags and binds the header's
  **下载整页 HTML** button so exported single-file HTML pages inline styles,
  scripts, snippets, and relative case assets while keeping the top-left home
  link pointed at the online URL.
- When `presets.items` is longer than `presets.standalone_threshold` (default
  12), the builder also writes `templates.html` next to the page.

Then run the automated visual audit from Ground Rule 9:

```bash
npx paintskills audit-page ./dist/<skill-id>.html --out-sheet ./dist/audit-sheet.png
```

Read the generated Contact Sheet PNG and fix any cutoff, overlap, or blank block.

### Maintenance & Export Commands
- `npx paintskills diff-stale <ir.json> --source <skill-dir> --refresh-hashes` — detect upstream drift and auto-repair shifted line ranges.
- `npx paintskills patch <ir.json> <patch.json>` — apply atomic RFC 6902 edits gated by G1–G7 validation.
- `npx paintskills build <ir.json> --trace <run.jsonl>` — embed real Agent execution replay into Tab 2.
- `npx paintskills record ./dist/<skill-id>.html --story ./dist/story` (or `--out ./dist/demo.gif`) — export deterministic beat storyboards or GIF/MP4 walkthroughs.

Deliver the generated file paths and briefly report: chosen archetype, verdict
summary (rigor / token cost / setup), whether `templates.html` was produced,
chosen topology, total rules cataloged, validation status, glossary size, and
whether live-case mode was enabled.
