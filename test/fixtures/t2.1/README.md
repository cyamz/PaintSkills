# T2.1 fixtures — v1.1 skills for the detail-page host

Synthetic data for the host runtime (`renderer/app.js` + `shell.html` + `themes.css`). Nothing here comes
from a real skill run. All three pass `paintskills validate` with 0 errors (the one warning is the skipped
G2/G3 check that needs `--manifest`).

| dir      | archetype         | live case | what it exercises                                                                                     |
| :------- | :---------------- | :-------- | :---------------------------------------------------------------------------------------------------- |
| `full/`  | `tool_bridge`     | yes       | verdict strip, pre-flight checklist, hero preview, rules with all four `level` values + `do_dont`, `related` in three shapes (string / object with href / hostile href), `forks`, nodes with `rules_preview` |
| `audit/` | `audit_critique` | no        | read-only boundary bar + review dimensions; no hero, so the presets mini row shows instead            |
| `suite/` | `skill_suite`    | no        | sub-skill stage nav built from `presets.filter_groups`                                                 |

`full/` is derived from `test/fixtures/t2.2` (same assets); `suite/` is a copy of the T2.3a matrix fixture.

```
node bin/paintskills.mjs build test/fixtures/t2.1/full/skill-ir.json --case test/fixtures/t2.1/full/live-case.json --out dist/t21-full.html --assets-mode external
node bin/paintskills.mjs build test/fixtures/t2.1/audit/skill-ir.json --out dist/t21-audit.html --assets-mode external
node bin/paintskills.mjs build test/fixtures/t2.1/suite/skill-ir.json --out dist/t21-suite.html --assets-mode external
```
