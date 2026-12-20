# PaintSkills Live Case Execution Guide (`--with-case` ONLY)

Load this file ONLY when the user explicitly requests a real live case study
(`--with-case` / "实战表现").

## Purpose
Tab 4 presents the target Skill running on one concrete task. The FIRST thing
the reader sees is the real deliverable. Everything about how it was made is one
click away and never sits in front of it.

## The retired pattern — do not write this
Older pages put a process report and the deliverable into one long HTML: "01
Setup", palette tables, a `basis-bar`, and only then the artifact at the bottom.
That pattern is retired. Validator G6 warns when an `artifact.html` still
contains report wrappers such as `class="basis-bar"`, `CASE ·`, or `01 Setup`.
It does not see every wrapper (the design site's shell below, for one), so
judge the artifact with Ground Rule 13, not with the validator's silence.

Every live case is a three-piece set instead:
1. **`artifact`** — the clean deliverable itself.
2. **`baseline`** (optional, mandatory for taste / redesign Skills) — the same
   brief produced WITHOUT the Skill.
3. **`process_parts[]`** — setup, dice rolls, contrast worksheets, acceptance
   screenshots: the evidence, kept apart from the first impression.

`artifact` is optional. Only `id`, `kind` and `title` are required on a case: a
`dialogue_trace` case ends in the brief the rounds produced, a `terminal_trace`
case ends in the files its commands produced (`terminal_trace[].files[]`), and a
`critique_report` case ends in the findings. Never invent an artifact to fill
the field.

## File shape (`schemas/live-case.schema.json`, v1.1)

```json
{
  "schema_version": "1.1",
  "title": "…",
  "lead": "…",
  "assets_mode": "inline",
  "direction_choice": "default",
  "hero_preview": { "case_id": "night-dashboard", "summary": "…", "thumb": "…", "metric_highlight": "强调色 5 → 1" },
  "cases": [ { "id": "night-dashboard", "kind": "before_after", "title": "…", "brief": "…", "artifact": { }, "baseline": { }, "findings": [], "metrics_table": [] } ]
}
```

The top-level `lead` introduces the whole tab in one line — what was run and how to read it. The page prints it above the case list and then each case's own `brief`, so never copy a brief into it.

The enums of this file, exactly (the same list an enum error from
`validate` prints):

| Enum | Values |
| :--- | :--- |
| `cases[].kind` | `before_after` / `artifact` / `multi_variant` / `critique_report` / `dialogue_trace` / `terminal_trace` |
| `artifact.medium` | `html` / `image` / `svg` / `video` / `slides` |
| `findings[].severity` | `P0` / `P1` / `P2` / `P3` |
| `prompt_breakdown[].kind` | `need` / `skill` / `ref` / `negative` |
| `dialogue_turns[].role` | `ai` / `user` |

### One case

| Field | What it is |
| :--- | :--- |
| `id` | Unique in this file. `hero_preview.case_id`, `presets.items[].case_id` and the `#case=<id>` link use it. |
| `kind` | The stage: `before_after` / `artifact` / `multi_variant` / `critique_report` / `dialogue_trace` / `terminal_trace`. |
| `title`, `tags[]`, `brief` | What was asked, in one or two lines. |
| `preset_used` | `presets.items[].id` when a preset produced it, else `null`. |
| `artifact` | The deliverable (below). Not needed for `dialogue_trace` / `terminal_trace` / `critique_report`. |
| `baseline` | The no-Skill output (below). |
| `findings[]` | `{ id, severity: P0–P3, title, note, fix }` — what is wrong, in plain words, and the smallest fix. |
| `metrics_table[]` | `{ metric, before, after, better: "higher" | "lower" }` — numbers a reader can verify. |
| `prompt_breakdown[]` | `{ kind: need / skill / ref / negative, label, text }` — which part of a prompt came from the user and which the Skill injected. 2–4 parts, one line each. |
| `dialogue_turns[]` | `{ role: ai / user, text, doc_delta }` — 3–6 distilled turns; `doc_delta` is what the round added to the document. |
| `terminal_trace[]` | `{ cmd, exit_code, output, files[], note }` — real commands with their real exit code and a trimmed output. |
| `basis[]`, `notes`, `limits`, `prompts[]` | Why each choice was made; what actually happened; what was not verified; `prompts[]` are strings — the prompts the case was run with. Every `basis` sentence must check out in both the artifact and the target's files: the artifact author's own choices (a ratio, a palette, a structure they picked themselves) are not rules of the skill — attribute them to the author or leave them out. |
| `process_parts[]` | `{ id, label, html (inline) or html_src (external) }` — the process pages. |
| `source` | `{ label, snapshot_date? }` — which case was run, in words the reader sees. For cases published on the design site use the label `design 站已发布案例` and omit `snapshot_date` (the crawl date says nothing about the case). `import-design` still writes `design/<file>` plus the crawl date — rewrite it afterwards. |

### `hero_preview` (top level)
The first-screen effect card: `case_id` (the case that shows the effect best),
`summary`, `metric_highlight` (one emphasised number such as `强调色 5 → 1`),
and `thumb` — a relative path in `external` mode, omitted in `inline` mode.
`thumb` is a thumbnail the page loads on first screen: a small screenshot
(about 1200 px wide, well under 200 KB), never a full-resolution capture.
Give it a real render of the artifact's first screen: without `thumb` the
first-screen card keeps a neutral placeholder frame instead of a picture.
`summary` and the page `lead` must not claim more than `verdict.caveat` and the
miss scenarios allow — a case that only illustrates, or was made on an older
version, says so in its first words — and must state a constraint's direction
exactly as the source does.

### `artifact`

| Field | Use |
| :--- | :--- |
| `medium` | `html` / `image` / `svg` / `video` / `slides` |
| `html` (inline) or `html_src` (external) | The deliverable page itself. |
| `default_viewport` | `desktop` (1280) / `tablet` (800) / `mobile` (390) — the width the stage opens at. |
| `images[]` | Generated pictures. `external` mode: relative paths from the folder that holds `live-case.json`. `inline` mode: small data URIs only (see "`inline` vs `external`"). |
| `video` | Relative path to an `.mp4`, or `null`. |
| `slides[]` | Per-slide PNG previews, in order. |
| `files[]` | Downloadable originals (`.pptx`, `.svg`, `.png`): a relative path or `{ href, label }`. |

### `baseline`
`label`, `caption`, then `isolated_css` + `isolated_html` (script-free snippet),
or `html_src`, or `image`. Add `markers[]` (`{ finding, x, y, selector }`) to
put numbered red dots on the picture; each marker points at a `findings[].id`.

## Pick the stage from the archetype

| Archetype | `kind` | What you must fill |
| :--- | :--- | :--- |
| `taste_filter` | `before_after` | `baseline` (with `markers`), `artifact`, `findings[]`, `metrics_table[]` |
| `template_pack` | `multi_variant` | 2–3 cases sharing one `brief`, each with its own `preset_used` and `tags` |
| `skill_suite` | `artifact` | run the whole suite on one brief; name the sub-skills actually invoked in `basis[]` |
| `media_gen` | `artifact` | `artifact` in its native medium; `prompt_breakdown[]` for pictures; `video` for film; `slides[]` + the `.pptx` in `files[]` for decks |
| `audit_critique` | `critique_report` | the reviewed object in `baseline` with `markers`, the P0–P3 list in `findings[]`; no `artifact` needed |
| `tool_bridge` | `terminal_trace` | `terminal_trace[]` with real commands, exit codes, outputs, and the `files[]` each step produced; no `artifact` needed |
| `facilitator` | `dialogue_trace` | `dialogue_turns[]` (3–6); the `doc_delta` lines add up to the finished brief. Add `artifact` with `medium: "html"` only when that brief exists as a real page |

For `multi_variant`, each variant is its OWN case: the same `brief` copied
verbatim, `kind: "multi_variant"`, a different `preset_used` and `tags`. The page
groups cases that share a brief and lays them out side by side.

## Imported cases (`import-design`)
`import-design` brings a case the design site already published: one artifact,
`kind: "artifact"`, no execution needed. Four things before it can be the stage:

1. **Strip the site's shell.** The imported `artifact.html` is wrapped in the
   design site's own page: a second `<!DOCTYPE html>`, an `atlas-note` banner on
   top, and an execution-record `<section class="record">` at the bottom. Keep
   only the deliverable's own document (Ground Rule 13). The execution record is
   evidence, not a deliverable: move it into `process_parts[]` or drop it.
   `import-design` writes the artifact inline (`artifact.html`) while declaring
   `assets_mode: "external"`: save the stripped deliverable as
   `assets/<name>.html` next to `live-case.json` and point
   `artifact.html_src` at it. Then judge which piece really is the deliverable:
   when `artifact` holds only one fragment (say a bare SVG) while the complete
   deliverable page sits in `process_parts[]`, swap the two — and do not keep a
   second copy of the deliverable in `process_parts[]`. The `kind` the import
   assigns can outrank the material it actually brings (it once wrote
   `before_after` with no no-Skill counterpart anywhere): lower such a case
   back to `kind: "artifact"` per item 2 and say so in `limits`. The sentence
   the import appends to `limits` itself (externalised fonts, and the like)
   goes stale once you have reorganised the case by hand: delete it and write
   your own.
2. **Set the stage honestly.** The archetype card names a stage the import
   cannot deliver by itself: a no-Skill `baseline`, a `critique_report`'s
   findings, a `terminal_trace`'s commands, the other `multi_variant` variants.
   Produce them by really running the Skill, or — when that was not asked for —
   keep `kind: "artifact"` and say so in the case's `limits`. Never write a
   baseline, a finding list or a terminal output by hand: the page presents
   them as real runs.
3. **Write for the reader.** `basis[]`, `notes`, `findings` and `limits` come in
   the source's language: translate each into one sentence and cite the section
   (G6 warns on an untranslated English sentence).
4. **Fill what the import leaves empty:** `default_viewport`, `tags[]`,
   `preset_used` (`null` when no preset produced it), `prompts[]`,
   `hero_preview`, and `disclosure.live_case_status: "optional_attached"`.

## Step 0 — Let the user choose the case direction
Before executing, show a selection question with 2–4 directions taken from the
target Skill's own branches (routes, templates, style presets). Each option is
one line: what will be built + which branch it exercises. Always include
"按技能主路径（默认）". Do not ask when the user already named the task.
Write the outcome to `live-case.direction_choice` (chosen label or `"default"`).

## How many cases — token cost rule
- Cost of the **first** case ≈ one full read of the Skill's references (the
  scanned `token_budget.full`) + tool output + writing the case block.
- A **variant** (same brief, different template/style) reuses that read; it
  only costs generating the new output — a small fraction of the first case.
- A **different direction** costs another full run. Do not start one unless the
  user asks.
- Default: 1 case. Multi-style Skill: 1 case + up to 2 variants (`multi_variant`).
  Unpicked directions are listed as plain text in `disclosure`, not executed.
- `inline` mode allows at most 3 cases; `assets_mode: "external"` lifts the cap.

## `inline` vs `external`
- **`inline`** (default — one shareable file): the artifact HTML is embedded in
  `artifact.html`. Keep each case page under 400 KB; the validator warns above
  that size, on an embedded base64 font, and on a base64 image over 100 KB.
  The builder embeds the `images[]` / `video` / `slides[]` / `files[]` strings
  UNCHANGED and copies nothing, so a relative path breaks as soon as the single
  file moves. An inline page therefore carries no media beyond a few small
  thumbnails written as data URIs; a case with real pictures, film, slides or
  downloads uses `external`.
- **`external`** (gallery sites such as PaintSkills-Atlas or
  `design-skills/skills/<id>/`): keep the heavy files beside `live-case.json`
  (an `assets/` folder) and point at them with relative paths, resolved from the
  folder that holds `live-case.json` —
  `artifact.html_src`, `process_parts[].html_src`, `images[]`, `video`,
  `slides[]`, `files[]`, `hero_preview.thumb`. Build with
  `--assets-mode external`: the builder copies them next to the page and
  rewrites the paths. Every path must stay inside the output folder: no `..`,
  no `http(s)://`, no absolute path (G6 fails them).

## Write for the reader, not for the auditor
Every text must be plain language: translate the Skill's English rule into one
sentence and cite the step number instead of pasting the quote; name a script by
what it does ("抽方向的脚本"), not by file name; keep each `basis` item to 2–3
sentences; put execution trivia (seeds, checksums, byte sizes, exit codes) in
`process_parts[]` or `terminal_trace[]`, not in these texts. `limits` states
honestly what was not verified — including any optional tool that was
disconnected. When you cite a section of the source files, use its translated
name; at most a short form (an abbreviation) of the English original goes in
brackets — a full English section name of four or more words, or any whole
English sentence or passage, reads as an untranslated
sentence to G6. `prompts[]` is the verbatim record of what was sent to the
external tool: keep it in its original language; G6 does not check it.

## Adding a case the user ran later
When the user says a result they got after using the Skill is good and asks to
add it to the page, do NOT re-run the Skill:
- Append it as a new v1.1 entry at the end of `cases[]` with its own `id`,
  `kind`, `title`, `tags[]`, `brief`, `basis[]`, `notes`, `limits`, `source` and
  its artifact. An existing v1.0 `real` block can stay as it is.
- `tags[]` are short filter labels (for example 网页 / 海报 / 深色); with 2+ tagged
  cases the page shows a tag filter.
- Validate and build again; never rewrite the existing cases' text.

## Security & Offline Rules (Enforced by Gate G6)
- NEVER include `<script>` tags, inline `on*="..."` handlers, or `javascript:`
  URIs inside `isolated_html` or `baseline`.
- NEVER reference external CDN URLs (`http://` or `https://`) in `<link>`,
  `<script>`, `<iframe>`, or CSS `@import` — in the isolated snippets or in the
  artifact. The page must work offline.
- The artifact page MAY contain its own scripts: it is shown inside a sandboxed
  iframe, never injected into the guide itself.

## Legacy shape
v1.0 files (`real`, `subtabs`, and the `parts[]` process pages inside `real`)
still validate and still render. Do not write new files in that shape.
