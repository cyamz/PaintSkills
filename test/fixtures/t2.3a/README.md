# T2.3a fixtures — one v1.1 IR per presets kind

Synthetic data for the template gallery module (`renderer/presets.js`). Nothing here comes from a
real skill: the palettes, layouts, commands and source references are made up to exercise the
module, and every file passes `paintskills validate` with 0 errors (the one warning is the skipped
G2/G3 check that needs `--manifest`).

| dir         | archetype      | `presets.kind`     | items | what it exercises                                                                                               |
| :---------- | :------------- | :----------------- | :---- | :--------------------------------------------------------------------------------------------------------------- |
| `theme/`    | `template_pack` | `theme_swatches`  | 5     | every item has `preview_tokens` + `swatches`; three groups; `standalone_threshold: 4`, so 5 items over it — the tab shows the featured selection and the banner, and the build also writes `templates.html` |
| `layout/`   | `template_pack` | `layout_wireframe` | 6     | two real samples (`assets/*.svg`, hand-drawn) and four wireframe enums (`editorial_grid`, `cards_3col`, `timeline`, `matrix`); `poster-center` carries a `case_id`                                              |
| `matrix/`   | `skill_suite`  | `subskill_matrix` | 7     | three stage groups in use order, one item with no group (lands in 其他), a mix of `standalone_usable`, three items with an `href`                                                |

Each directory holds only `skill-ir.json` (plus `layout/assets/`); there is no live case.

Build (external mode copies the layout samples next to the page):

```
node bin/paintskills.mjs build test/fixtures/t2.3a/theme/skill-ir.json  --out dist/theme.html  --assets-mode external
node bin/paintskills.mjs build test/fixtures/t2.3a/layout/skill-ir.json --out dist/layout.html --assets-mode external
node bin/paintskills.mjs build test/fixtures/t2.3a/matrix/skill-ir.json --out dist/matrix.html --assets-mode external
```

The other six combinations the module has to survive — v1.0 data without `kind`, hostile strings,
a sample that fails to load, an invalid `preview_tokens`, 60–100 items, the standalone page without
its module — are covered by the unit tests and by verification pages that are generated into the
git-ignored `dist/`, not committed.
