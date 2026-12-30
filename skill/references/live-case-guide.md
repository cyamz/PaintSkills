# PaintSkills Live Case Execution Guide (`--with-case` ONLY)

Load this file ONLY when the user explicitly requests a real live case study
(`--with-case` / "实战表现").

## Purpose
Tab 4 presents the target Skill running on one concrete task. The FIRST thing
the reader sees is the real deliverable. Everything about how it was made is one
click away and never sits in front of it.

## Three-Piece Structure & Stage Sub-Tabs
Tab 4 splits each case into three sub-tabs so the deliverable stays pure:
- **最终结果 (`result`)** — shown first: `artifact`, `baseline`, `findings[]`,
  `metrics_table[]`, `dialogue_turns[]`, `terminal_trace[]`, `prompt_breakdown[]`.
- **案例与需求 (`context`)** — `brief`, `tags[]`, `preset_used`, `prompts[]`, `source`.
- **依据与过程 (`process`)** — `basis[]`, `notes`, `limits`, `process_parts[]`.

Keep every live case strictly separated into three parts:
1. **`artifact`** — the clean deliverable itself. Never embed report headers,
   `class="basis-bar"`, `CASE ·`, `01 Setup`, palette worksheets, or execution
   logs inside `artifact.html` (validator G6 flags these wrappers).
2. **`baseline`** (optional; mandatory for taste / redesign Skills) — the same
   brief produced WITHOUT the Skill.
3. **`process_parts[]`** — setup, dice rolls, contrast worksheets, acceptance
   screenshots, kept separate from the deliverable.

`artifact` is optional. Only `id`, `kind` and `title` are required on a case: a
`dialogue_trace` case ends in the brief the rounds produced, a `terminal_trace`
case ends in the files its commands produced (`terminal_trace[].files[]`), and a
`critique_report` case ends in the findings. Never invent an artifact to fill
the field.

## File shape (`schemas/live-case.schema.json`)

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
| `lang` | Optional BCP-47 language code for this case (e.g. `"zh"`, `"en"`). Must belong to the guide's declared `i18n.languages`. |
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
| `source` | `{ label, snapshot_date? }` — which case was run, in words the reader sees. `import-design` writes `{ "label": "design 站已发布案例" }` without the crawl date. |

### `hero_preview` (top level)
Gallery preview and Tab 4 highlight metadata: `case_id` (the case that shows the
effect best), `summary`, `metric_highlight` (one emphasised number such as
`强调色 5 → 1`), and `thumb` — a relative path in `external` mode, omitted in
`inline` mode. `thumb` should be a clean render of the artifact's first screen
(about 1200 px wide, under 200 KB). `summary` and the page `lead` must not claim
more than `verdict.caveat` and the miss scenarios allow, and must state a
constraint's direction exactly as the source does.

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
| `workflow_sop` | `terminal_trace` | `terminal_trace[]` across ordered phases/gates (or `artifact` when the pipeline produces a standalone deliverable) |
| `reference_kb` | `artifact` | minimal runnable `artifact` demonstrating the documented API/patterns (or `critique_report` diagnosing common pitfalls) |

For `multi_variant`, each variant is its OWN case: the same `brief` copied
verbatim, `kind: "multi_variant"`, a different `preset_used` and `tags`. The page
groups cases that share a brief and lays them out side by side.

## Imported cases (`import-design`)
`import-design` brings a case the design site already published: one artifact,
`kind: "artifact"`, no execution needed. Four things before it can be the stage:

1. **Inspect the stripped deliverable.** `import-design` preserves single-document
   HTML (no double `<!DOCTYPE html>`), strips `atlas-note` banners, and moves
   `<section class="record">` wrappers into `process_parts[]`. Still check the
   result against Ground Rule 13: save large inline HTML as `assets/<name>.html`
   with `artifact.html_src` if you hand-edit it, swap `artifact` / `process_parts[]`
   if the real deliverable sits in `process_parts[]`, and drop any auto-appended
   font note in `limits` if you reorganise the files by hand.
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
- Append it as a new entry at the end of `cases[]` with its own `id`, `kind`,
  `title`, `tags[]`, `brief`, `basis[]`, `notes`, `limits`, `source`, and
  `artifact`.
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

## Multi-Language Live Cases (`i18n`, Enforced by Gate G6)
Live-case languages are strictly constrained by the guide's declared languages
(`skill-ir.json` → `i18n.languages`, which defaults to `["zh"]` when omitted):

1. **Subset only (never add outside languages).** `live-case.json` →
   `i18n.languages[]` and every `cases[].lang` MUST be a non-empty subset of
   the guide's `i18n.languages`. For example, when the guide implements
   `["zh", "en"]`, the live case may implement `["zh"]`, `["en"]`, or
   `["zh", "en"]`, never a third language such as `"ja"`.
2. **Mandatory fallback when guide's default language is omitted.** If the live
   case does NOT implement the guide's default language, `live-case.json` MUST
   explicitly specify both:
   - `i18n.default` — which implemented live-case language opens first.
   - `i18n.default_case_id` — which existing `cases[].id` (matching
     `i18n.default`) opens as the default live-case page in Tab 4.
3. **Two authoring patterns:**
   - **Per-case `lang` tags**: tag each entry in `cases[]` with `lang` so Tab 4
     filters cases to the active language (falling back to `i18n.default` and
     `i18n.default_case_id` with a clear fallback banner when the active guide
     language has no live case).
   - **Shared cases + `i18n.locales`**: keep one `cases[]` list and provide
     translated `title`, `lead`, `hero_preview`, and per-case text overrides in
     `i18n.locales.<lang>`.
