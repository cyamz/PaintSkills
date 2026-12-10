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

## Security & Offline Rules (Enforced by Gate G6)
- NEVER include `<script>` tags, inline `on*="..."` handlers, or `javascript:`
  URIs inside `isolated_html`.
- NEVER reference external CDN URLs (`http://` or `https://`) in `<link>`,
  `<script>`, `<iframe>`, or CSS `@import`.
