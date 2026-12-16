# PaintSkills Live Case Execution Guide (`--with-case` ONLY)

Load this file ONLY when the user explicitly requests a real live case study
(`--with-case` / "实战表现").

## Purpose
Instead of a lightweight summary card, Tab 4 (`live-case.json`) presents an
authentic, verifiable before-and-after execution trace of the target Skill on a
concrete task.

## Required Structure (`schemas/live-case.schema.json`)
1. `title`, `lead`, and 4 `meta_cards` (Skill route, target object, coverage,
   real verification method).
2. `subtabs.before`:
   - `isolated_css` & `isolated_html`: self-contained HTML/CSS snippet mounted
     inside a **Shadow DOM** so outer PaintSkills theme switches never distort
     colors or contrast.
   - Optional clickable markers (`<button class="mk" data-mk="1">1</button>`)
     linked to `findings` by `no`.
3. `subtabs.findings`:
   - Array of `P0–P3` findings with `id`, `no`, `priority`, `title`, `location`,
     `evidence`, `impact`, `basis`, and `fix`.
4. `subtabs.after`:
   - `isolated_css` & `isolated_html`: the post-Skill artifact mounted in
     Shadow DOM.
   - `metrics_table`: quantitative before-vs-after comparison rows (`metric`,
     `target`, `before`, `after`, `how`).
5. `subtabs.handoff`:
   - `changed[]`, `verified[]`, and honest `limitations[]` (explicitly state
     any disconnected optional tools or unverified dimensions).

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
- Each embedded page also adds its own byte size to the final HTML, so keep
  each case page under 400 KB (strip base64 images/fonts) and at most 3 cases
  (validator error above 3).
- Default: 1 case. Multi-style Skill: 1 case + up to 2 variants in `cases[]`.
  Unpicked directions are listed as plain text in `disclosure`, not executed.

## Real-case block (`real` or `cases[]`)
The page shows one case per button; inside a case, three sub-tabs: 需求与依据 /
实际页面 / 过程与注意点. Keep each text short — the renderer turns long items
into hover badges, so write them as self-contained quotes.
**Write for the reader, not for the auditor.** Every text below (including text
imported from design) must be plain language: translate the Skill's English
rule into one Chinese sentence and cite the step number instead of pasting the
quote; name a script by what it does ("抽方向的脚本"), not by file name; keep
each `basis` item to 2–3 sentences; put execution trivia (seeds, checksums,
byte sizes, exit codes) in the embedded process page, not in these texts.
- `title` (for `cases[]`), `tags[]` (short filter labels for `cases[]`, e.g. style or
  template name), `brief` (the request given to the Skill, one paragraph)
- `basis[]` (each item = one rule or quote the Skill followed, with its source)
- `notes` (what actually happened, deviations), `limits` (what was not verified)
- `medium` (`"html"` | `"image"`), `html` or `images[]`, `prompts[]`, `files[]`
- `source{label, snapshot_date}` (which version of the Skill was run)

## Adding a case the user ran later

When the user says a result they got after using the Skill is good and asks to add
it to the page, do NOT re-run the Skill:
- Append that real output as a new entry at the end of `live-case.json` → `cases[]`.
  If the file only has `real`, move it unchanged to `cases[0]` and append after it
  (still at most 3). Each entry also needs its own `title`.
- Give the entry its own `title`, `tags[]`, `brief`, `basis[]`, `notes`, `limits`,
  `source{label, snapshot_date}` and its `medium` / `html` / `images[]`.
- `tags[]` are short filter labels (for example 网页 / 海报 / 深色). With 2+ cases
  that carry tags the page shows a tag selector; a tag filters to the cases whose
  `tags` include it.
- Validate and build again; never rewrite the existing cases' text.

## Security & Offline Rules (Enforced by Gate G6)
- NEVER include `<script>` tags, inline `on*="..."` handlers, or `javascript:`
  URIs inside `isolated_html`.
- NEVER reference external CDN URLs (`http://` or `https://`) in `<link>`,
  `<script>`, `<iframe>`, or CSS `@import`.
