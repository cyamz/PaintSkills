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
   arrows step by step, every step must show its title in the timeline, each
   scenario's output card must show its own content, and no tab may open on an
   untranslated wall of text or on a blank block. Open tabs by address
   (`#tab=overview`, `#tab=flow`, `#tab=rules`, `#tab=presets`, `#tab=case`,
   `#tab=disclosure`; one case: `#case=<id>`) and compare Tab 1 and Tab 5 with
   the lines you wrote: a line missing from the page is a field with the wrong
   name or shape. A headless screenshot can come back blank where a sandboxed
   frame or a large image sits, and it only shows a static frame: check those
   spots, and the playback, in a browser you can click in before you call
   anything a defect. The page has no address for "scenario X, step N", so
   drive it instead: start the local browser with a DevTools port and send
   clicks to the play button, the scenario buttons and the env switch. A page
   with an entrance animation is captured at its transparent first frame by a
   virtual-time screenshot — force reduced motion or wait for the animation.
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
- Read the target Skill's `SKILL.md` and inspect all files listed under
  `references/` and `scripts/` in `scan-manifest.json`. A file you did not need
  to read still counts for coverage (G3): read at least its headings from
  `outline.json` so you can cite them or disclose them.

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
- `env_toggles` is always present: `[]` when the Skill has no optional external
  dependency; otherwise one entry per optional tool (e.g. paid MCP, image tool),
  with conditional edges/steps bound to it so users can toggle it interactively.
- Copy `meta.permissions` from `scan-manifest.json`; the page shows that list.
- Write every field in the shape `references/ir-fields.md` gives. The page reads
  only those fields: a step's title is `action`, each scenario's `output` has
  the shape of its `kind`, and a field that is not in the reference is not shown.
- Write `overview.lead` as one plain sentence a non-expert can understand.
- Give every catalog item a `level` (`redline` | `checked` | `required` |
  `advice`); add `do_dont` to every redline and to the checks a reader is most
  likely to get wrong.
- Copy every `source_ref.lines` from `outline.json`; never estimate a line
  number.
- Build `presets` when Rule 12 applies.
- Add 5–15 `glossary` entries (`{ "term": …, "plain": … }`) for every technical
  term used on the page. Terms in the
  built-in list (`renderer/builtin-glossary.json`: Token, Agent, MCP, iframe, sandbox,
  ...) are already explained on every page; do not repeat them unless this skill needs a
  different explanation.
- Write scenario titles, step titles, rule summaries, verdict text, and preset
  text in user language; keep internal code names only in `short_title` or `code`.
- Lay out nodes by column: `order` = column (max 5), `lane` = row. Every step's
  `edge` must run from the previous step's node to this step's node.
- Catalog items are rules, not file listings; helper files go to
  `disclosure.omitted_interactive_demos`.
- Fill `related` (at least the Skill's upstream repository when it has one;
  strings, or objects with `id` / `name` / `note` / `href`) and `forks`
  (strings only) so the reader can leave the page without hitting a dead end.
- Set `disclosure.live_case_status` to `"disabled_to_save_tokens"` unless
  running Step 5.

### Step 3b — Importing design data (only when `import-design` is used)
`import-design` fills meta, the SKILL.md original text, related skills and the
real case. It only fills `overview` fields that are EMPTY and never replaces a
plain-language summary you already wrote; design's own guide text is kept in
`design_guide` for cross-checking. It also writes `meta.design_id` and
`meta.category`. Design notes can be outdated, and the cached design data can
describe an older version of the skill: before adopting design's `overview.lead`,
`how_it_works`, `deps`, `when_to_use`, `not_for`, `quotes` — and the gallery
metadata it writes (such as `meta.summary`) — verify each item against the
target SKILL.md, and fix or drop what disagrees (a page once said "not for
dashboards" while the Skill itself ships an app-screen workflow, producing a
self-contradicting page). It also writes `doc`
(the SKILL.md original text, shown as a folding strip on Tab 5) and
`disclosure.imported_from`, and fills `related` / `forks` only when yours are
empty; when the design data lists no related skills, `related` stays empty, so
check it after the import and add the upstream repository yourself. Run
`import-design` once per skill, before you hand-tune anything: rerunning it
re-exports the case into `live-case.json` (hand-written `basis`, `limits` and
thumbnails on the imported case are lost) and rewrites `doc`,
`disclosure.imported_from`, and `meta.design_id` / `meta.category` /
`meta.tags`. The case it brings is a real case the design site already
published, as `kind: "artifact"` inside the site's page shell. You may attach
it without running anything (Ground Rule 4 is about execution cost): follow
"Imported cases" in `references/live-case-guide.md`, then the packaging rules
of Step 5.
When the target skill directory is on disk and the page should show exactly
that version, pass `--source <skill-dir>`: the doc strip is then rendered from
that directory's own SKILL.md instead of the design cache, which can be an
older version of the same skill.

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
v1.1 fields, the shape of every field the page reads, and the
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

### Step 4b — Self-Review: Five Defects the Gates Cannot See
Reviewing 30 migrated manuals (2026-12) found the same defects in pages that had
passed every gate. Check each one before handing over:
1. **Recount.** The numbers in `verdict` prose ("N 条规则", "其中 N 条红线") are
written by hand. G7 fails a mismatch — but recount once more after the last edit.
2. **Grade by the rule, not by the file.** A card that states one rule carrying a
prohibition is a `redline` with `do_dont` (`references/ir-extraction.md` §5.3),
whatever the wording — "Do not …", "… ; don't …", "never …" riding on a positive
instruction. G7 sees the title, and with `--audit-rules` the cards that cite a
one-rule prohibition at another level; a prohibition buried in a long procedure
card is your call — read each card against the lines it cites.
3. **Every hard-rule line reaches a card.** Run `validate --audit-rules` and go
through its list (see Step 4).
4. **Big cards hide prohibitions.** A card citing about 40 lines or more must state
every prohibition inside that range in its summary; if it cannot, split the card.
5. **The case is evidence, not a demo.** Every `basis` sentence must check out in
both the artifact and the target's files; the artifact author's own choices are
not rules of the skill. The first screen (`hero_preview`, `lead`) must not claim
more than `verdict.caveat` and the miss scenarios allow, and must state a
constraint's direction exactly as the source does.

### Step 5 — Optional Live Case (`--with-case` ONLY)
Skip this step in default mode. If and only if the user explicitly requested a
live case (or `import-design` in Step 3b brought one):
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
  --card ./dist/<skill-id>-card.svg
```

(Add `--case ./.paintskills/live-case.json` only if Step 5 was executed. Pass
no `--assets-mode`: the build follows the `assets_mode` that `live-case.json`
declares — `import-design` writes `external` — and falls back to `inline`.)

- `--assets-mode inline` bundles everything into one shareable file.
- `--assets-mode external` writes an `assets/` folder next to the page (artifact
  HTML, process pages, images, video, slides). Use it for gallery sites.
- When `presets.items` is longer than `presets.standalone_threshold` (default
  12), the builder also writes `templates.html` next to the page.

Then perform the visual check from Ground Rule 9 (narrow viewport, one played
scenario, every tab readable) and rebuild if anything is cut off, jumps, or is
missing.

A gallery of several pages, and batch builds, are outside this workflow — see
the README (`gallery`, `build-batch`).

Deliver the generated file paths and briefly report: chosen archetype, verdict
summary (rigor / token cost / setup), whether `templates.html` was produced,
chosen topology, total rules cataloged, validation status, glossary size, and
whether live-case mode was enabled.
