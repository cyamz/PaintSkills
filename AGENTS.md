# PaintSkills Repository Rules

## Skill Documentation (`skill/SKILL.md`, `skill/references/*.md`, Self-IR)

- **State only the current contract**: Every document under `skill/` and the self-describing IR (`examples/paintskills/skill-ir.json`) describes only the active rules, fields, and workflow.
- **Never add process or historical prose**: Do not write version migration notes (`v1.0`/`v1.1`/`v1.2` changelogs), release transition hints, `legacy`/`retired` narratives, review/bugfix retrospectives, or specific incident stories into skill prompts or rule cards.
- **Direct constraints only**: State what to do and what not to do concisely without recounting previous implementations or why a rule was added.
- **Progressive disclosure**: Keep `skill/SKILL.md` focused on the core workflow; isolate optional catalog-import workflows in `skill/references/import-design.md`.
- **Keep docs, fixtures, and tests in sync**: Any change to `skill/` must update `test/fixtures/t3.1/skills/paintskills/` (`evidence/` + `skill-ir.json`), `examples/paintskills/skill-ir.json`, and `examples/paintskills/card.svg`, and pass `npm run validate:self` and `npm test`.
