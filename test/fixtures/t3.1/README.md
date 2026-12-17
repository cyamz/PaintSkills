# T3.1 bootstrap samples (v1.1)

Four IRs written from nothing but the Skill documentation (`skill/`), after the
field reference (`skill/references/ir-fields.md`) and the validator were fixed
on 2026-12-17. They are the baseline for "what the docs produce": a model that
has only read `skill/` must be able to write IRs like these, and the engine must
keep validating, building and laying them out exactly as it does now.

| Sample | Archetype | Topology | What it pins |
| :--- | :--- | :--- | :--- |
| `icon-design-pro` | `template_pack` | `router` | a preset catalogue (12 items), three lanes fanning out of one node, a `miss` scenario |
| `high-end-visual-design` | `taste_filter` | `pipeline` | an imported case (`import-design`) with external assets, `disclosure.imported_from` |
| `paintskills` | `tool_bridge` | `pipeline` | the self-hosted Skill: two lanes in one column, backward edges with labels, a `miss` scenario |
| `frontend-design` | `taste_filter` | `pipeline` | an env toggle (`browser`) that disables a node and re-routes steps, an imported case with a process part |

## Layout

```
skills/<name>/
  skill-ir.json             the IR, byte-for-byte as the worker wrote it
  live-case.json            only for the two samples with a case
  assets/                   the case's external files (artifact pages, thumbnail)
  evidence/
    scan-manifest.json      what `scan` reported (token budget, permissions, files)
    outline.json            headings and line counts, for G2 / G3
    coverage.json           level-2 headings, for G3
    fulltext/               numbered text, ONLY for files whose source_ref declares a heading or a quote
```

Left out on purpose: `snippets.json` (build-time only, covered by other tests),
screenshots, and the full-text of files nobody quotes (the validator opens the
full text only for a `heading` or a `quote`).

The only thing edited after the run: `evidence/scan-manifest.json → target_dir`,
which held this machine's absolute path, is the placeholder `<skill-dir>` (no
code reads that field).

## How they are used

`test/t3.1-bootstrap.test.mjs` (Part D) validates each sample with
`--manifest --evidence` (and the case) and expects 0 errors and 0 warnings,
checks the v1.1 field shapes and the archetype-specific blocks, builds each page
and the gallery of the four, and pins the fixes the regression run forced
(quotes are clean sentences, no edge label on a node box, the README card's id
badge after the title).

## Changing them

When a documentation change is *meant* to change these pages, regenerate a
sample on purpose (run the Skill's workflow again, or edit the IR by hand),
re-run `validate` with the evidence in this folder until it is 0 / 0, and update
the fixture together with the test that pins it. Never loosen a test to keep an
old fixture passing.
