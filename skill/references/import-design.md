# PaintSkills Design Catalog Import (`import-design`)

Load this reference ONLY when importing metadata, source text, or an existing
published live case from a local `design-skills` catalog via `import-design`.

## Command

```bash
npx paintskills import-design <ir.json> --design-root <design-skills-dir> --id <design-id> --source <skill-dir>
```

Pass `--source <skill-dir>` whenever the target Skill directory is on disk so
the `doc` strip renders from that directory's `SKILL.md` rather than a cached
snapshot.

## What `import-design` writes

- Populates catalog metadata (`meta.design_id`, `meta.category`, `meta.tags`,
  `meta.summary`, `meta.installs`, `meta.installs_text`, `meta.snapshot_date`,
  `disclosure.imported_from`) and the `doc` / `design_guide` archive blocks.
- Fills only EMPTY fields under `overview`, `related`, and `forks`; it never
  overwrites hand-written summaries.
- Exports the catalog's published example into `live-case.json` in
  `assets_mode: "external"` with `kind: "artifact"`.

## Required checks after importing

1. **Run once before hand-tuning.** Re-running overwrites `live-case.json`
   (losing hand-written `basis`, `limits`, and thumbnails) and rewrites `doc`
   and imported `meta.*` fields.
2. **Verify against the target `SKILL.md`.** Imported `overview.*`,
   `meta.summary`, `when_to_use`, `not_for`, and `quotes` may be outdated; fix
   or drop anything that contradicts the target Skill's own text.
3. **Fix `meta.snapshot_date`.** Replace the catalog crawl date with the target
   Skill's actual version date (displayed in every tab footer).
4. **Check `related`.** If the catalog lists no related skills, add at least the
   upstream repository link manually.
5. **Audit the imported live case.** Follow "Imported cases" in
   `references/live-case-guide.md` and Ground Rule 13 before building.
