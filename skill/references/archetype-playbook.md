# PaintSkills Archetype Playbook (`meta.archetype`)

Decide the archetype BEFORE drafting any JSON (Ground Rule 10). Exactly one
primary archetype goes to `meta.archetype`; up to three partly-matching ones go
to `meta.secondary_archetypes`.

## How to decide

1. Read the target `SKILL.md` first. The archetype is what the Skill IS, not
   what its folder happens to contain.
2. `scan-manifest.json` → `archetype_scores` and `recommended_archetype` are a
   hint computed from folder names and keywords. They are evidence, not a
   verdict. When the Skill's own words disagree with the hint, the words win.
   When every `archetype_scores` entry is 0, `recommended_archetype` is only
   the fallback default after a keyword miss — it is not a hint at all: decide
   the archetype by comparing the Skill's own text against the cards below.
3. Ask the reader's question (the "Reader asks" column below). The archetype
   whose question the reader would ask FIRST is the primary one.
4. On a tie, pick the archetype whose live-case stage you can really produce,
   and record the runner-up in `secondary_archetypes`.
5. Never blend two archetypes into one page. A rulebook that also ships a
   script is still `taste_filter` with a `checked` level; surface the script as
   a rule level and a `setup.requires` entry, not as a second archetype.
6. Every card below ends its Detect line with "Not this archetype when …" — the
   neighbour it is most often confused with. When two cards fit, read those
   boundary lines before choosing.

## The nine archetypes at a glance

| `archetype` | 中文 | Reader asks | Default stage (`cases[].kind`) | First-screen emphasis |
| :--- | :--- | :--- | :--- | :--- |
| `taste_filter` | 规范约束 / 审美滤镜 | What is forbidden? How different is the result with it? | `before_after` | Redline grading + `do_dont` + A/B curtain |
| `template_pack` | 多模板 / 风格库 | Which styles or layouts are built in? How do I pick? | `multi_variant` | Preset catalogue tab + same-brief style comparison |
| `skill_suite` | 套件 / 总纲型 | How many sub-skills hang under it? In what order? | `artifact` | Sub-skill matrix tab (grouped by stage) |
| `media_gen` | 图像 / 视频 / PPT / SVG 生成 | How good is the output? Which external engine does it need? | `artifact` | Native media stage + prominent external-engine label |
| `audit_critique` | 评审 / 诊断 / 重构 | Is it read-only? Which dimensions does it check? | `critique_report` | Read-only / rewrite boundary + dimensions overview |
| `tool_bridge` | 工具流 / MCP / CLI 桥接 | What must I install (env / key / MCP)? What are the permission risks? | `terminal_trace` | Pre-flight environment checklist at the top |
| `facilitator` | 访谈 / 引导 / 策略共创 | How many rounds of questions? What document comes out? | `dialogue_trace` | Flow highlights human / AI turns |
| `workflow_sop` | 标准流水线 / 门禁执行 | What are the phases, gates, and rollback checkpoints? | `terminal_trace` | Stage gate boundary + sequential verification loop |
| `reference_kb` | 知识速查库 / API 与模式手册 | Which stack/version does it cover? What are the key gotchas? | `artifact` | Read-only topic quick-jump + indexed rules |

---

## 1. `taste_filter` — 规范约束 / 审美滤镜

- **Detect:** few or no scripts; dense `NEVER / DO NOT / ALWAYS / MUST NOT /
  严禁`; a coding discipline (YAGNI, minimalism, security guardrails), writing
  standard, persona, or design-taste rulebook.
  Not this archetype when the main content is a set of ready-made styles to
  pick from (that is `template_pack`), when its rules exist to judge work
  the reader already has rather than to guide new work (that is
  `audit_critique`), or when it enforces phased execution gates and rollbacks
  (that is `workflow_sop`).
- **First screen (`overview` / `verdict`):** state the three core anti-patterns
  it forbids, in plain words. `verdict.rigor.tier` is `structured_rules` (or
  `script_checked` / `verified_loop` only when scripts really check something);
  `verdict.read_only` is usually `true`. `verdict.caveat` names the task where
  the full process is overkill (e.g. changing one button on an admin form).
- **`miss` scenario:** a rulebook rarely refuses outright; its boundary is the
  task the caveat names — the Skill declines the full process there and points
  to the light fix.
- **Rule levels:** `redline` only for the source's own NEVER / MUST NOT /
  严禁 / 底线 lines; `checked` for anything a script measures (contrast,
  overflow, state coverage); `required` for mandatory steps; everything else
  `advice`. Add `do_dont` to every redline — one concrete wrong way, one
  concrete right way.
- **Live case stage:** `before_after`. The baseline (same brief, no Skill) is
  mandatory here: it is the whole proof. Produce it by running the same brief
  without the Skill — never write a baseline by hand. An imported case has none:
  see `live-case-guide.md` → "Imported cases". Tie `baseline.markers` to
  `findings` and fill `metrics_table` with numbers a reader can verify (colours,
  contrast ratios, emoji count).
- **Pitfall:** labelling every rule `redline`. Redlines that are merely
  preferences destroy the reader's trust in the first screen.

## 2. `template_pack` — 多模板 / 风格库

- **Detect:** a `templates/`, `themes/`, `presets/` or `styles/` folder; four
  or more parallel style or layout sections; an enumeration table of options.
  `verdict_signals.preset_candidates.count >= 4` confirms it — the count only
  looks at folder and file names, so count the real options in the source.
  Not this
  archetype when the options are sub-commands that do different jobs rather
  than looks to pick from (that is `skill_suite`), or when the folder offers
  only one way of doing things (plain rules — `taste_filter`).
- **First screen:** say how many presets there are and what distinguishes the
  families (light print / dark tech / high-contrast minimal). `presets` is
  MANDATORY (validator G3 fails without it).
- **Rule levels:** `advice` for taste notes, `required` for the steps every
  template needs (e.g. "pick one heading scale"), `checked` for what the build
  verifies.
- **Live case stage:** `multi_variant` — two or three cases sharing one `brief`,
  each with its own `preset_used`, so the reader sees the same task in
  different styles.
- **Pitfall:** describing presets as text rule cards. Each preset needs real
  `swatches` / `preview_tokens` / `thumb` / `wireframe` (see
  `presets-guide.md`).

## 3. `skill_suite` — 套件 / 总纲型

- **Detect:** several sub `SKILL.md` files, a `commands/` or `subskills/`
  folder, slash-command routing (`/x critique`, `/x polish`), a table of
  sub-skills. Not this archetype when the "sub-skills" are numbered stages of
  ONE workflow that nobody runs on its own — that is a single Skill with a
  `pipeline` topology (usually `taste_filter` or `media_gen`); nor when the
  options are looks to pick from (`template_pack`).
- **First screen:** how many sub-skills, which stage each belongs to, and
  which can be used alone. `presets` with `kind: "subskill_matrix"` is
  MANDATORY.
- **Rule levels:** `required` for the orchestration order (what must run
  before what), `advice` for the overall taste doctrine, `redline` only for
  the suite's own hard bans.
- **Live case stage:** `artifact` — run the whole suite on one brief and show
  the final deliverable; list the sub-skills actually invoked in `basis`.
- **Pitfall:** drawing every sub-skill as a node. Keep the canvas to the
  suite's own flow (3–9 nodes); the matrix tab carries the full list.

## 4. `media_gen` — 图像 / 视频 / PPT / SVG 生成

- **Detect:** image / video / slide / SVG engines in the text (`imagegen`,
  `ffmpeg`, `python-pptx`, `LibreOffice`, `poster`, `cover`, `svg`). Not this
  archetype when the tool only CHECKS a result (a screenshot compared, a
  contrast ratio measured) — that is a `checked` rule on another archetype —
  or when what comes out is a page or code rather than media.
- **First screen:** the quality bar of the output and WHICH external engine it
  needs — say it prominently. `verdict.setup.tier` is usually
  `external_service` or `script_or_browser`; list every key, binary and
  runtime in `setup.requires`.
- **Rule levels:** `required` for prompt-structure rules, `checked` for what a
  script verifies (dimensions, duration, slide count), `advice` for style
  guidance.
- **Live case stage:** `artifact` with the native medium: `images[]` plus a
  `prompt_breakdown` (need / skill / ref / negative) for pictures; `video` for
  film; `slides[]` plus the `.pptx` in `files[]` for decks. A case that
  carries pictures, film, slides or downloads is built in `assets_mode:
  "external"` (`live-case-guide.md`).
- **Pitfall:** showing the prompt as one blob. The reader learns from seeing
  which part came from the user and which part the Skill injected.

## 5. `audit_critique` — 评审 / 诊断 / 重构

- **Detect:** `audit`, `critique`, `review`, `finding`, `P0 / P1 / P2`,
  read-only diagnosis, redesign of an existing project. Not this archetype
  when the Skill coaches NEW work instead of judging work the reader already
  has (that is `taste_filter`). When it audits and then rewrites, keep this
  archetype but set `verdict.read_only: false` and say where the rewrite
  begins.
- **First screen:** the read-only / rewrite boundary, stated in one line
  (`verdict.read_only` plus the overview) and the dimensions it checks.
- **Rule levels:** `required` for the dimensions that must always be checked,
  `checked` for automated checks, `advice` for severity judgement.
- **Live case stage:** `critique_report` — the reviewed object on one side
  (`baseline` with `markers`), the P0–P3 findings on the other
  (`findings[]`, each `{ id, severity, note, fix }`). No `artifact`.
- **Pitfall:** claiming `read_only: true` for a Skill that rewrites code.
  Check what it actually does to the user's files.

## 6. `tool_bridge` — 工具流 / MCP / CLI 桥接

- **Detect:** MCP servers, CLI tool commands, `API_KEY` / env variables,
  downloads or calls of external binaries. Not this archetype when the
  external engine produces the picture / video / deck itself (that is
  `media_gen`), or when a tool is only mentioned in passing — then it is an
  `env_toggles` entry and a `setup.requires` item on another archetype.
- **First screen:** a pre-flight environment checklist — what to install, which
  key to set, which MCP to enable, what permissions it asks for. This block
  sits at the top of "how to use it correctly" and is drawn from
  `verdict.setup.requires`, `meta.permissions` and `overview.deps`; fill those.
- **Rule levels:** `required` for setup and auth steps, `checked` for what the
  tool reports back, `redline` for the Skill's own safety bans.
- **Live case stage:** `terminal_trace` — real commands with real
  `exit_code`, trimmed `output`, and the `files` each step produced. No
  `artifact`.
- **Pitfall:** hiding the cost. An optional paid dependency must appear in
  `env_toggles` AND in `verdict.setup.requires`.

## 7. `facilitator` — 访谈 / 引导 / 策略共创

- **Detect:** `ask the user`, `interview`, `wait for confirmation`, 提问, 访谈,
  多轮; a loop topology with `human` nodes. Not this archetype when it asks at
  most one clarifying question and delivers in the same run, or when the
  document comes out the same whatever is answered — decide those by what the
  Skill delivers.
- **First screen:** how many rounds it asks and what document comes out at the
  end. `verdict.read_only: true` unless it writes files. `verdict.rigor.tier`
  is usually `structured_rules` (`principles_only` for free-form coaching).
- **Rule levels:** `required` for the questions that must be asked, `advice`
  for how to probe deeper, `redline` rarely.
- **Live case stage:** `dialogue_trace` — three to six distilled
  `dialogue_turns` (`role`, `text`, `doc_delta`); the `doc_delta` lines add up
  to the finished brief shown on the right. Add `artifact` with
  `medium: "html"` only when that brief exists as a real page.
- **Pitfall:** pasting the whole transcript. Distil; the point is how the
  document grew, not the small talk.

## 8. `workflow_sop` — 标准流水线 / 门禁执行

- **Detect:** strict ordered phases, verification gates, pass/fail loops,
  rollback or recovery rules (TDD red-green-refactor, systematic debugging,
  release/migration runbooks, multi-stage production pipelines). Not this
  archetype when the Skill's main job is bridging an external API/MCP
  (`tool_bridge`), or when it states static preferences without phased state
  transitions (`taste_filter`).
- **First screen:** the ordered phases, hard exit gates, and whether the
  workflow writes or mutates local files (`verdict.read_only`).
- **Rule levels:** `required` for mandatory phases and gates, `checked` for
  automated test/build/lint verification, `redline` for forbidden shortcuts
  (e.g. skipping tests or mutating production without backup), `advice` for
  heuristics.
- **Live case stage:** `terminal_trace` (real commands, exit codes, and files
  across phases) or `artifact` (when the pipeline yields a tangible output).
- **Pitfall:** hiding retry or rollback loops. Show where failures route back
  in the `flow` diagram.

## 9. `reference_kb` — 知识速查库 / API 与模式手册

- **Detect:** multi-topic reference files, SDK/framework usage manuals, shader
  or API syntax tables, version compatibility notes, and common-pitfall
  indexes (e.g. Three.js, Godot, Netlify, Gemini API guides). Not this
  archetype when the files are selectable visual presets (`template_pack`) or
  strictly sequential runbook stages (`workflow_sop`).
- **First screen:** target stack/version scope, read-only nature
  (`verdict.read_only: true`), and topic index for rapid lookup.
- **Rule levels:** `redline` for breaking API traps and deprecated patterns,
  `required` for mandatory setup/configuration contracts, `advice` for idiomatic
  patterns and performance tips.
- **Live case stage:** `artifact` (minimal runnable example) or
  `critique_report` (diagnosing broken usage against the reference).
- **Pitfall:** turning reference lookup topics into forced redlines. Reserve
  `redline` for genuine breaking traps.

---

## Mechanism Cap & Data-Driven Blocks

The nine archetypes classify **how a Skill interacts and delivers**, never its
industry or domain. Domain differences (`design`, `video`, `tools`, etc.) belong
in `meta.domain`, `meta.category`, and `meta.tags`.

Overview blocks activate automatically from structured data rather than being
locked to a single archetype:
- **Pre-flight checklist (`preflight`):** renders whenever `verdict.setup.requires`
  is non-empty, `verdict.setup.tier !== "zero_dep"`, or `meta.permissions`
  includes any capability beyond `read_fs`.
- **Sub-skill stage navigator (`suiteNav`):** renders for `skill_suite` or any
  Skill whose `presets.kind` is `"subskill_matrix"`.
- **Boundary & quick-jump strip (`boundaryBar`):** renders for `audit_critique`,
  `workflow_sop`, `reference_kb`, or any Skill that declares `write_fs` with
  `verdict.read_only: false`.

## Archetype × topology

The archetype decides content emphasis and default live-case stage; the topology
(`pipeline` | `router` | `filter` | `loop`) only decides how the flow diagram
is drawn. They are independent judgements — see `topology-selection.md`.
