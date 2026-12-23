// T3.1-V: the validator must check the shapes of the fields the page actually reads,
// name fields it does not read, and list enum values in error messages.
// Brief: .sdd/briefs/t3.1-va.md (plus errata: disclosure has no live_case_notes;
// design-import decodes one layer of HTML entities in doc.title/description).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { validateSkillIr, ENUMS, IR_FIELDS } from "../src/validator.mjs";
import { enrichIr, decodeHtmlEntities } from "../src/design-import.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");

// A clean v1.1 IR derived from the ui-taste example: schema_version bumped,
// archetype + verdict added, everything else untouched (same recipe as validator-v11.test.mjs).
const tierFor = (n) => (n < 2500 ? "light" : n <= 8000 ? "medium" : "heavy");
function makeV11Ir() {
  const ir = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"), "utf-8"));
  ir.schema_version = "1.1";
  ir.meta.archetype = "taste_filter";
  ir.verdict = {
    rigor: { tier: "principles_only", label: "纯原则与硬标准", evidence: "内置 14 条红线与 38 条规则，纯文本无脚本。" },
    token_cost: { tier: tierFor(ir.meta.token_budget.full), label: "入口轻 · 全量偏重", note: "常驻约 420 tok。" },
    setup: { tier: "zero_dep", label: "零依赖", requires: [] },
    highlight: "用禁用清单强制破除 AI 默认审美。",
    caveat: "只适合界面类任务，后台表单不适用。",
    read_only: true,
  };
  return ir;
}

const makeV10Ir = () => JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"), "utf-8"));

const enumValues = (name) => [...ENUMS[name]].join("/");

// ---------------------------------------------------------------------------
// 1. Enum error messages list every legal value, generated from ENUMS.
// ---------------------------------------------------------------------------
test("#1 enum errors list all legal values from ENUMS (no hand-copied lists)", () => {
  const cases = [
    ["theme_default", (ir) => { ir.theme_default = "nope"; }, "$.theme_default"],
    ["category", (ir) => { ir.meta.category = "fashion"; }, "$.meta.category"],
    ["archetype", (ir) => { ir.meta.secondary_archetypes = ["nope"]; }, "$.meta.secondary_archetypes[0]"],
    ["liveCaseStatus", (ir) => { ir.disclosure.live_case_status = "nope"; }, "$.disclosure.live_case_status"],
    ["topology", (ir) => { ir.flow.topology = "nope"; }, "$.flow.topology"],
    ["mascot", (ir) => { ir.flow.mascot = "nope"; }, "$.flow.mascot"],
    ["stage", (ir) => { ir.flow.nodes[0].stage = "nope"; }, "$.flow.nodes[0].stage"],
    ["nodeKind", (ir) => { ir.flow.nodes[0].kind = "nope"; }, "$.flow.nodes[0].kind"],
    ["outcome", (ir) => { ir.flow.scenarios[0].outcome = "nope"; }, "$.flow.scenarios[0].outcome"],
    ["outputKind", (ir) => { ir.flow.scenarios[0].output.kind = "nope"; }, "$.flow.scenarios[0].output.kind"],
    ["severity", (ir) => { ir.catalog[0].items[0].severity = "nope"; }, "$.catalog[0].items[0].severity"],
  ];
  for (const [enumName, apply, path] of cases) {
    const ir = makeV11Ir();
    apply(ir);
    const hit = validateSkillIr(ir).errors.find((e) => e.path === path);
    assert.ok(hit, `expected an error at ${path}`);
    assert.ok(hit.message.startsWith("Invalid"), `${path} keeps the Invalid prefix: ${hit.message}`);
    assert.ok(hit.message.includes(enumValues(enumName)), `${path} must list ${enumName}: ${hit.message}`);
  }

  // Messages that already listed their values keep doing so.
  const verdictCases = [
    ["archetype", (ir) => { ir.meta.archetype = "nope"; }, "$.meta.archetype"],
    ["rigorTier", (ir) => { ir.verdict.rigor.tier = "nope"; }, "$.verdict.rigor.tier"],
    ["tokenTier", (ir) => { ir.verdict.token_cost.tier = "nope"; }, "$.verdict.token_cost.tier"],
    ["setupTier", (ir) => { ir.verdict.setup.tier = "nope"; }, "$.verdict.setup.tier"],
    ["ruleLevel", (ir) => { ir.catalog[0].items[0].level = "nope"; }, "$.catalog[0].items[0].level"],
    ["presetsKind", (ir) => { ir.presets = { kind: "nope", items: [] }; }, "$.presets.kind"],
  ];
  for (const [enumName, apply, path] of verdictCases) {
    const ir = makeV11Ir();
    apply(ir);
    const hit = validateSkillIr(ir).errors.find((e) => e.path === path);
    assert.ok(hit, `expected an error at ${path}`);
    assert.ok(hit.message.includes(enumValues(enumName)), `${path} must list ${enumName}: ${hit.message}`);
  }

  const liveBad = {
    schema_version: "1.1",
    direction_choice: "default",
    cases: [{
      id: "c1",
      kind: "hologram",
      title: "案例",
      artifact: { medium: "hologram" },
      findings: [{ id: "f1", severity: "P9" }],
      prompt_breakdown: [{ kind: "nope", text: "x" }],
      dialogue_turns: [{ role: "robot", text: "x" }],
    }],
  };
  const resLive = validateSkillIr(makeV11Ir(), { liveCase: liveBad });
  const liveCases = [
    ["caseKind", "liveCase.cases[0].kind"],
    ["artifactMedium", "liveCase.cases[0].artifact.medium"],
    ["findingSeverity", "liveCase.cases[0].findings[0].severity"],
    ["promptPartKind", "liveCase.cases[0].prompt_breakdown[0].kind"],
    ["dialogueRole", "liveCase.cases[0].dialogue_turns[0].role"],
  ];
  for (const [enumName, path] of liveCases) {
    const hit = resLive.errors.find((e) => e.path === path);
    assert.ok(hit, `expected an error at ${path}`);
    assert.ok(hit.message.includes(enumValues(enumName)), `${path} must list ${enumName}: ${hit.message}`);
  }
});

// ---------------------------------------------------------------------------
// 2. Shape checks, field by field: correct shape -> silent; wrong shape -> exactly one
//    G1 error containing "expected"; the same wrong shape in a v1.0 IR -> one warning.
// ---------------------------------------------------------------------------
const SHAPE_CASES = [
  ["$.overview.lead", (ir) => { ir.overview.lead = 42; }],
  ["$.overview.what_it_does", (ir) => { ir.overview.what_it_does = "两步出页"; }],
  ["$.overview.how_it_works", (ir) => { ir.overview.how_it_works = "第一步"; }],
  ["$.overview.when_to_use", (ir) => { ir.overview.when_to_use = "想做界面时"; }],
  ["$.overview.not_for", (ir) => { ir.overview.not_for = "仪表盘"; }],
  ["$.overview.quotes", (ir) => { ir.overview.quotes = "原文引用"; }],
  ["$.overview.deps", (ir) => { ir.overview.deps = 42; }],
  ["$.overview.how_to_use", (ir) => { ir.overview.how_to_use = [{ title: "选模板", body: "挑一套。" }]; }],
  ["$.overview.how_to_use.prompts", (ir) => { ir.overview.how_to_use.prompts = "第一步"; }],
  ["$.overview.how_to_use.inputs[0].name", (ir) => { delete ir.overview.how_to_use.inputs[0].name; }],
  ["$.overview.quality_and_output", (ir) => { ir.overview.quality_and_output = [{ title: "核验", body: "过一遍。" }]; }],
  ["$.overview.quality_and_output.deliverables", (ir) => { ir.overview.quality_and_output.deliverables = "修改过的代码"; }],
  ["$.overview.quality_and_output.quality_levers[0].impact", (ir) => { delete ir.overview.quality_and_output.quality_levers[0].impact; }],
  ["$.disclosure.simulated_capabilities[0].note", (ir) => { delete ir.disclosure.simulated_capabilities[0].note; }],
  ["$.disclosure.omitted_interactive_demos[0].where_documented", (ir) => { delete ir.disclosure.omitted_interactive_demos[0].where_documented; }],
  ["$.disclosure.imported_from.source", (ir) => { delete ir.disclosure.imported_from.source; }],
  ["$.flow.scenarios[0].output.badge", (ir) => { ir.flow.scenarios[0].output.badge = 42; }],
  ["$.flow.scenarios[0].output.highlights", (ir) => { ir.flow.scenarios[0].output.highlights = "单强调色锁定"; }],
  ["$.flow.scenarios[0].output.env_notes[0].when", (ir) => { delete ir.flow.scenarios[0].output.env_notes[0].when; }],
  ["$.flow.scenarios[0].steps[1].action", (ir) => { delete ir.flow.scenarios[0].steps[1].action; }],
  ["$.overview.what_it_does[0].title", (ir) => { delete ir.overview.what_it_does[0].title; }],
  ["$.overview.what_it_does[0].body", (ir) => { delete ir.overview.what_it_does[0].body; }],
  ["$.overview.how_to_use.usage_note", (ir) => { ir.overview.how_to_use.usage_note = 42; }],
  ["$.overview.how_to_use.inputs[0].required", (ir) => { ir.overview.how_to_use.inputs[0].required = "yes"; }],
  ["$.overview.how_to_use.inputs[0].short", (ir) => { ir.overview.how_to_use.inputs[0].short = 42; }],
  ["$.flow.scenarios[0].output.preview_states[0].label", (ir) => { ir.flow.scenarios[0].output.preview_states[0].label = 42; }],
  ["$.flow.scenarios[0].output.preview_states[0].title", (ir) => { ir.flow.scenarios[0].output.preview_states[0].title = 42; }],
  ["$.flow.scenarios[0].output.preview_states[0].is_error", (ir) => { ir.flow.scenarios[0].output.preview_states[0].is_error = "yes"; }],
  ["$.flow.scenarios[1].output.items[0].title", (ir) => { delete ir.flow.scenarios[1].output.items[0].title; }],
  ["$.flow.scenarios[1].output.items[0].level", (ir) => { ir.flow.scenarios[1].output.items[0].level = 42; }],
  ["$.flow.scenarios[0].output.env_notes[0].tag", (ir) => { delete ir.flow.scenarios[0].output.env_notes[0].tag; }],
  ["$.flow.scenarios[0].output.env_notes[0].when.mcp", (ir) => { ir.flow.scenarios[0].output.env_notes[0].when = { mcp: "yes" }; }],
  ["$.flow.scenarios[0].steps[1].detail", (ir) => { ir.flow.scenarios[0].steps[1].detail = 42; }],
  ["$.flow.scenarios[0].steps[1].is_reject", (ir) => { ir.flow.scenarios[0].steps[1].is_reject = "yes"; }],
];

test("#2 shape checks: correct shape is silent, wrong shape fails with 'expected'", () => {
  for (const [path] of SHAPE_CASES) {
    // (a) The pristine v1.1 IR has no shape message at any of these paths. (Other gates
    //     may warn at the same path on the raw example — e.g. a file name in the prose —
    //     so filter by the shape phrasing instead of counting everything.)
    const clean = validateSkillIr(makeV11Ir());
    assert.equal(clean.errors.filter((e) => e.path === path).length, 0, `${path} must be silent on a clean IR (errors)`);
    assert.equal(clean.warnings.filter((w) => w.path === path && w.message.includes("expected")).length, 0, `${path} must have no shape warning on a clean IR`);
  }

  for (const [path, apply] of SHAPE_CASES) {
    // (b) v1.1: exactly one G1 error at the path, phrased as "expected ...".
    const ir = makeV11Ir();
    apply(ir);
    const res = validateSkillIr(ir);
    const hits = res.errors.filter((e) => e.path === path);
    assert.equal(hits.length, 1, `${path}: expected exactly one error, got ${JSON.stringify(res.errors.map((e) => e.path))}`);
    assert.equal(hits[0].gate, "G1");
    assert.ok(hits[0].message.includes("expected"), `${path} message says "expected": ${hits[0].message}`);

    // (c) The same wrong shape in a v1.0 IR: 0 errors, exactly one shape warning at the path.
    const v10 = makeV10Ir();
    apply(v10);
    const res10 = validateSkillIr(v10);
    assert.equal(res10.errors.filter((e) => e.path === path).length, 0, `${path} must not error on a v1.0 file`);
    const warns = res10.warnings.filter((w) => w.path === path && w.message.includes("expected"));
    assert.equal(warns.length, 1, `${path}: expected exactly one v1.0 shape warning`);
    assert.equal(warns[0].gate, "G1");
    assert.ok(warns[0].message.includes("a v1.0 file only warns"), `${path} v1.0 warning keeps the suffix: ${warns[0].message}`);
  }

  // Omitted (or empty) prompts / deliverables are fine: only what is written must have the
  // right shape — nothing but preview_states / items is required per kind.
  const omitted = makeV11Ir();
  delete omitted.overview.how_to_use.prompts;
  delete omitted.overview.quality_and_output.deliverables;
  omitted.overview.how_to_use.inputs = [];
  const resOmitted = validateSkillIr(omitted);
  assert.equal(resOmitted.errors.filter((e) => e.path === "$.overview.how_to_use.prompts").length, 0, "omitted prompts must not error");
  assert.equal(resOmitted.errors.filter((e) => e.path === "$.overview.quality_and_output.deliverables").length, 0, "omitted deliverables must not error");
  const emptied = makeV11Ir();
  emptied.overview.how_to_use.prompts = [];
  emptied.overview.quality_and_output.deliverables = [];
  assert.equal(validateSkillIr(emptied).errors.filter((e) => e.path.includes(".prompts") || e.path.includes(".deliverables")).length, 0, "empty prompts/deliverables arrays are legal");
});

// ---------------------------------------------------------------------------
// 3. Per-kind required members of flow.scenarios[].output.
// ---------------------------------------------------------------------------
test("#3 output kind required members (ui_preview / report / code_diff / bypass)", () => {
  const at = (ir) => validateSkillIr(ir).errors;

  let ir = makeV11Ir();
  delete ir.flow.scenarios[0].output.preview_states;
  let missing = at(ir).filter((e) => e.path === "$.flow.scenarios[0].output.preview_states");
  assert.equal(missing.length, 1, "ui_preview without preview_states fails");
  assert.ok(missing[0].message.includes("falls back"), "a missing preview_states is what falls back to the red card");

  ir = makeV11Ir();
  ir.flow.scenarios[0].output.preview_states = [];
  let emptied = at(ir).filter((e) => e.path === "$.flow.scenarios[0].output.preview_states");
  assert.equal(emptied.length, 1, "empty preview_states fails");
  assert.ok(!emptied[0].message.includes("falls back"), "the empty-array message must not claim the red-card fallback");
  assert.ok(emptied[0].message.includes("states[0]"), "the empty-array message names the page crash: " + emptied[0].message);

  ir = makeV11Ir();
  delete ir.flow.scenarios[0].output.preview_states[0].body;
  assert.equal(at(ir).filter((e) => e.path === "$.flow.scenarios[0].output.preview_states[0].body").length, 1, "preview state without body fails");

  ir = makeV11Ir();
  delete ir.flow.scenarios[1].output.items;
  assert.equal(at(ir).filter((e) => e.path === "$.flow.scenarios[1].output.items").length, 1, "report without items fails");

  ir = makeV11Ir();
  ir.flow.scenarios[1].output.items = [];
  assert.equal(at(ir).filter((e) => e.path === "$.flow.scenarios[1].output.items").length, 1, "empty report items fail");

  ir = makeV11Ir();
  delete ir.flow.scenarios[1].output.items[0].detail;
  assert.equal(at(ir).filter((e) => e.path === "$.flow.scenarios[1].output.items[0].detail").length, 1, "report item without detail fails");

  ir = makeV11Ir();
  delete ir.flow.scenarios[2].output.diff;
  assert.equal(at(ir).filter((e) => e.path === "$.flow.scenarios[2].output.diff").length, 1, "code_diff without diff fails");

  // bypass: no required members at all.
  ir = makeV11Ir();
  ir.flow.scenarios[3].output = { kind: "bypass" };
  assert.equal(at(ir).filter((e) => e.path.startsWith("$.flow.scenarios[3].output")).length, 0, "bypass requires nothing");
});

// ---------------------------------------------------------------------------
// 4. Step \`action\` is the timeline title; \`title\` is not read.
// ---------------------------------------------------------------------------
test("#4 a step with title but no action fails, and the message names the mistake", () => {
  const ir = makeV11Ir();
  const step = ir.flow.scenarios[0].steps[1];
  delete step.action;
  step.title = "套用品牌令牌";
  const hit = validateSkillIr(ir).errors.find((e) => e.path === "$.flow.scenarios[0].steps[1].action");
  assert.ok(hit, "expected an error at steps[1].action");
  assert.ok(hit.message.includes("not `title`"), `message must point at the title mistake: ${hit.message}`);
});

// ---------------------------------------------------------------------------
// 5. Fields the page does not read are named (v1.1 only).
// ---------------------------------------------------------------------------
test("#5 unknown fields warn once each in v1.1 and stay silent in v1.0", () => {
  const ir = makeV11Ir();
  ir.overview.preflight = "预检";
  ir.overview.how_to_use.steps = ["第一步"];
  ir.flow.scenarios[0].output.lines = ["第一行"];
  ir.flow.scenarios[0].output.caption = "图注";
  ir.flow.scenarios[0].steps[1].title = "多余的标题";
  ir.disclosure.live_case_notes = "页面上没有这个字段";
  ir.flow.nodes[0].desc = "节点描述";
  const res = validateSkillIr(ir);
  for (const path of [
    "$.overview.preflight",
    "$.overview.how_to_use.steps",
    "$.flow.scenarios[0].output.lines",
    "$.flow.scenarios[0].output.caption",
    "$.flow.scenarios[0].steps[1].title",
    "$.disclosure.live_case_notes",
    "$.flow.nodes[0].desc",
  ]) {
    const hits = res.warnings.filter((w) => w.path === path);
    assert.equal(hits.length, 1, `${path}: expected exactly one unknown-field warning`);
    assert.equal(hits[0].gate, "G1");
    assert.ok(hits[0].message.includes("the page does not read"), `${path}: ${hits[0].message}`);
  }

  // The same stray fields in a v1.0 file produce no unknown-field warnings.
  const v10 = makeV10Ir();
  v10.overview.preflight = "预检";
  v10.disclosure.live_case_notes = "页面上没有这个字段";
  v10.flow.scenarios[0].output.lines = ["第一行"];
  assert.equal(validateSkillIr(v10).warnings.filter((w) => w.message.includes("the page does not read")).length, 0);
});

// ---------------------------------------------------------------------------
// 6. IR_FIELDS is deduped, non-empty, and is the same object the check reads.
// ---------------------------------------------------------------------------
test("#6 IR_FIELDS arrays are deduped non-empty strings and shared with the check", () => {
  const keys = Object.keys(IR_FIELDS);
  assert.equal(keys.length, 17, "IR_FIELDS has one entry per allowlist row");
  for (const key of keys) {
    const fields = IR_FIELDS[key];
    assert.ok(Array.isArray(fields) && fields.length > 0, `${key} is a non-empty array`);
    assert.equal(new Set(fields).size, fields.length, `${key} has no duplicate keys`);
    for (const field of fields) {
      assert.equal(typeof field, "string");
      assert.ok(field.length > 0, `${key} has no empty keys`);
    }
  }

  // The emitted hint is generated from IR_FIELDS, not a hand copy.
  const ir = makeV11Ir();
  ir.overview.preflight = "x";
  const hit = validateSkillIr(ir).warnings.find((w) => w.path === "$.overview.preflight");
  assert.ok(hit, "expected an unknown-field warning at $.overview.preflight");
  assert.ok(hit.message.includes(`(allowed: ${IR_FIELDS.overview.join(", ")})`), hit.message);

  // Placing every allowed key (and nothing else) at each path triggers no unknown-field warning.
  const sample = (field) => {
    if (["required", "default", "is_reject"].includes(field)) return true;
    if (field === "token_delta") return 0;
    if (["how_to_use", "quality_and_output", "imported_from", "do_dont", "output", "if_bypassed", "when_env", "source_ref", "when"].includes(field)) return {};
    if (["what_it_does", "how_it_works", "when_to_use", "not_for", "quotes", "inputs", "prompts", "deliverables", "quality_levers", "rules_preview", "assets", "context_files", "steps", "highlights", "env_notes", "preview_states", "items"].includes(field)) return [];
    return "x";
  };
  const setters = {
    "overview": (ir2, obj) => { ir2.overview = obj; },
    "overview.how_to_use": (ir2, obj) => { ir2.overview.how_to_use = obj; },
    "overview.how_to_use.inputs[]": (ir2, obj) => { ir2.overview.how_to_use = { inputs: [obj], prompts: ["p"], usage_note: "" }; },
    "overview.quality_and_output": (ir2, obj) => { ir2.overview.quality_and_output = obj; },
    "overview.quality_and_output.quality_levers[]": (ir2, obj) => { ir2.overview.quality_and_output = { deliverables: ["d"], quality_levers: [obj] }; },
    "flow.nodes[]": (ir2, obj) => { ir2.flow.nodes = [obj]; },
    "flow.edges[]": (ir2, obj) => { ir2.flow.edges = [obj]; },
    "flow.scenarios[]": (ir2, obj) => { ir2.flow.scenarios = [obj]; },
    "flow.scenarios[].if_bypassed": (ir2, obj) => { ir2.flow.scenarios[0].if_bypassed = obj; },
    "flow.scenarios[].steps[]": (ir2, obj) => { ir2.flow.scenarios[0].steps = [obj]; },
    "flow.scenarios[].output": (ir2, obj) => { ir2.flow.scenarios[0].output = obj; },
    "disclosure": (ir2, obj) => { ir2.disclosure = obj; },
    "catalog[]": (ir2, obj) => { ir2.catalog = [obj]; },
    "catalog[].items[]": (ir2, obj) => { ir2.catalog = [{ items: [obj] }]; },
    "catalog[].items[].do_dont": (ir2, obj) => { ir2.catalog = [{ items: [{ do_dont: obj }] }]; },
    "env_toggles[]": (ir2, obj) => { ir2.env_toggles = [obj]; },
    "glossary[]": (ir2, obj) => { ir2.glossary = [obj]; },
  };
  for (const key of keys) {
    const obj = {};
    for (const field of IR_FIELDS[key]) obj[field] = sample(field);
    const ir2 = makeV11Ir();
    setters[key](ir2, obj);
    const res2 = validateSkillIr(ir2);
    assert.equal(
      res2.warnings.filter((w) => w.message.includes("the page does not read")).length,
      0,
      `${key}: an object with only allowed keys must not warn`
    );
  }
});

// ---------------------------------------------------------------------------
// 7. source_ref headings and output.diff are original text, not reader prose.
// ---------------------------------------------------------------------------
test("#7 source_ref.heading and output.diff are not scanned as reader prose", () => {
  // The scan is still on: an English lead keeps failing.
  const lead = makeV11Ir();
  lead.overview.lead = "Do these in order and fix every FAIL.";
  const resLead = validateSkillIr(lead);
  assert.ok(
    resLead.errors.some((e) => e.gate === "G1" && e.path === "$.overview.lead" && e.message.includes("Untranslated English sentence")),
    "an English lead must still fail the plain-language gate"
  );

  // English source headings and English-ish diffs do not.
  const ir = makeV11Ir();
  ir.flow.nodes[1].source_ref = { file: "reference/extra.md", lines: [1, 4], heading: "Render the hero panel before shipping" };
  ir.flow.scenarios[2].output.diff = "+ this is a real english change summary line";
  const res = validateSkillIr(ir);
  assert.equal(
    res.errors.filter((e) => e.message.includes("Untranslated English sentence")).length,
    0,
    JSON.stringify(res.errors.filter((e) => e.message.includes("Untranslated")))
  );
});

// ---------------------------------------------------------------------------
// 8. meta.permissions mirrors a non-empty manifest permissions list (warn only).
// ---------------------------------------------------------------------------
test("#8 meta.permissions vs manifest: missing/mismatched warns, copied passes, empty skips", () => {
  const ir = makeV11Ir(); // ui-taste carries no meta.permissions
  const manifest = { token_budget: ir.meta.token_budget, permissions: ["read_fs"], files: [] };

  let res = validateSkillIr(ir, { manifest });
  let hits = res.warnings.filter((w) => w.gate === "G1" && w.path === "$.meta.permissions");
  assert.equal(hits.length, 1, "missing meta.permissions warns once");
  assert.ok(hits[0].message.includes("read_fs"), hits[0].message);
  assert.ok(hits[0].message.includes("scan-manifest.json"), hits[0].message);

  ir.meta.permissions = ["read_fs"];
  assert.equal(validateSkillIr(ir, { manifest }).warnings.filter((w) => w.path === "$.meta.permissions").length, 0, "copied list does not warn");

  ir.meta.permissions = ["exec_script"];
  res = validateSkillIr(ir, { manifest });
  assert.ok(res.warnings.some((w) => w.path === "$.meta.permissions" && w.message.includes("exec_script")), "mismatched list warns and names both sides");

  ir.meta.permissions = "read_fs";
  assert.ok(validateSkillIr(ir, { manifest }).warnings.some((w) => w.path === "$.meta.permissions"), "a non-array permissions value warns");

  // An empty manifest list (or no manifest at all) is not checked.
  delete ir.meta.permissions;
  const empty = { token_budget: ir.meta.token_budget, permissions: [], files: [] };
  assert.equal(validateSkillIr(ir, { manifest: empty }).warnings.filter((w) => w.path === "$.meta.permissions").length, 0, "empty manifest permissions skip");
  assert.equal(validateSkillIr(ir).warnings.filter((w) => w.path === "$.meta.permissions").length, 0, "no manifest skips");

  // The permissions hint is a v1.1-only check: a v1.0 file is exempt.
  const v10 = makeV10Ir();
  const v10Manifest = { token_budget: v10.meta.token_budget, permissions: ["read_fs"], files: [] };
  assert.equal(validateSkillIr(v10, { manifest: v10Manifest }).warnings.filter((w) => w.path === "$.meta.permissions").length, 0, "v1.0 files are exempt from the permissions warning");
});

// ---------------------------------------------------------------------------
// 9. import-design: related/forks survive when the IR wrote them.
// ---------------------------------------------------------------------------
test("#9 enrichIr keeps hand-written related/forks and fills only empty ones", () => {
  const base = () => ({ meta: {}, overview: {} });
  const skill = { related: ["https://design.example/upstream"], forks: ["https://design.example/fork"] };

  let out = enrichIr({ ...base(), related: ["https://github.com/own/upstream"], forks: [] }, skill, { meta: {} });
  assert.deepEqual(out.related, ["https://github.com/own/upstream"], "a non-empty IR related survives the import");
  assert.deepEqual(out.forks, ["https://design.example/fork"], "an empty IR forks is filled from design");

  out = enrichIr({ ...base(), forks: ["https://github.com/own/fork"] }, skill, { meta: {} });
  assert.deepEqual(out.forks, ["https://github.com/own/fork"], "a non-empty IR forks survives the import");

  out = enrichIr(base(), skill, { meta: {} });
  assert.deepEqual(out.related, ["https://design.example/upstream"], "a missing IR related falls back to design");
  assert.deepEqual(out.forks, ["https://design.example/fork"]);

  out = enrichIr(base(), {}, { meta: {} });
  assert.deepEqual(out.related, [], "nothing to fill from stays an empty array");
  assert.deepEqual(out.forks, []);
});

// ---------------------------------------------------------------------------
// 10. Regression: the nine shipped samples (5 v1.0 fixtures + 4 t3.1 prototypes)
// keep validating with zero errors.
// ---------------------------------------------------------------------------
test("#10 the nine shipped samples stay at zero errors without a manifest", () => {
  const dirs = [
    ...readdirSync(join(REPO_ROOT, "test/fixtures/v1.0")).map((d) => `v1.0/${d}`),
    ...readdirSync(join(REPO_ROOT, "test/fixtures/t3.1/skills")).map((d) => `t3.1/skills/${d}`),
  ].sort();
  assert.equal(dirs.length, 9, `expected nine shipped samples, got: ${dirs.join(", ")}`);
  assert.deepEqual(dirs, [
    "t3.1/skills/frontend-design",
    "t3.1/skills/high-end-visual-design",
    "t3.1/skills/icon-design-pro",
    "t3.1/skills/paintskills",
    "v1.0/brand-discovery",
    "v1.0/design-taste-frontend",
    "v1.0/paintskills",
    "v1.0/ui-taste",
    "v1.0/web-design-guidelines",
  ], "the shipped sample id list is pinned");
  for (const dir of dirs) {
    const ir = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures", dir, "skill-ir.json"), "utf-8"));
    const res = validateSkillIr(ir);
    assert.equal(res.errors.length, 0, `${dir} must keep 0 errors: ${JSON.stringify(res.errors)}`);
  }
});

// ---------------------------------------------------------------------------
// 11. decodeHtmlEntities: one layer, numeric + XML named entities only.
// ---------------------------------------------------------------------------
test("#11 decodeHtmlEntities decodes exactly one layer; enrichIr applies it to doc text", () => {
  assert.equal(decodeHtmlEntities("&#x26;"), "&");
  assert.equal(decodeHtmlEntities("&#38;"), "&");
  assert.equal(decodeHtmlEntities("&amp;"), "&");
  assert.equal(decodeHtmlEntities("&amp;amp;"), "&amp;", "only one layer: &amp;amp; stays &amp;");
  assert.equal(decodeHtmlEntities("&lt;b&gt;"), "<b>");
  assert.equal(decodeHtmlEntities("&quot;x&quot; &apos;y&apos;"), '"x" \'y\'');
  assert.equal(decodeHtmlEntities("&#x110000;"), "&#x110000;", "out-of-range code points stay as written");
  assert.equal(decodeHtmlEntities("&#99999999999;"), "&#99999999999;", "out-of-range decimal entities stay as written");
  assert.equal(decodeHtmlEntities("a &#x110000; b &amp; c"), "a &#x110000; b & c", "out-of-range entities do not block the rest");
  assert.equal(decodeHtmlEntities("Agent Skill: Principal UI/UX Architect (Awwwards-Tier)"), "Agent Skill: Principal UI/UX Architect (Awwwards-Tier)");
  assert.equal(decodeHtmlEntities(""), "");
  assert.equal(decodeHtmlEntities(null), "");

  const ir = { meta: {}, overview: {} };
  const skill = {
    doc: {
      title: "Agent Skill: A &#x26; B (Awwwards-Tier)",
      description: "Uses &lt;b&gt; tags &amp; more",
      html: "<p>&amp;raw body stays verbatim</p>",
    },
  };
  const out = enrichIr(ir, skill, { meta: {} });
  assert.equal(out.doc.title, "Agent Skill: A & B (Awwwards-Tier)");
  assert.equal(out.doc.description, "Uses <b> tags & more");
  assert.equal(out.doc.html, "<p>&amp;raw body stays verbatim</p>", "the html body is not decoded");
});
