# T2.2 fixture — a v1.1 skill pair with every case kind

Synthetic data for the case stage (`renderer/case-stage.js`). Nothing here comes from a real
skill run: the pictures and the clip are gradients, the pages are small hand-written HTML files.

- `skill-ir.json` — v1.1 IR derived from `examples/impeccable` (archetype `taste_filter`, three
  `theme_swatches` presets with `level` on every item).
- `live-case.json` — v1.1, `assets_mode: "external"`, eleven cases: `artifact` × html / inline SVG /
  video / slides, `before_after`, `multi_variant` (three poster cases that share one brief, so the stage
  shows them as one navigation item), `critique_report`, `dialogue_trace`, `terminal_trace`. Nine
  navigation items in all. `hero_preview` points at `night-dashboard`.
- `assets/` — the files the cases reference. `night-dashboard.html`, `landing-after.html` and
  `night-process.html` are loaded through `html_src`, so a build needs external mode to copy them:

  `node bin/paintskills.mjs build test/fixtures/t2.2/skill-ir.json --case test/fixtures/t2.2/live-case.json --out dist/t22-fixture.html --assets-mode external`

`node bin/paintskills.mjs validate test/fixtures/t2.2/skill-ir.json --case test/fixtures/t2.2/live-case.json`
passes with 0 errors (the one warning is the skipped G2/G3 check that needs `--manifest`).
