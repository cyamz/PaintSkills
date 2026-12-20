// T3.1-V4: the fields that skill/references/ir-fields.md marks Required must actually fail
// the validator (v1.1 only) when missing or mis-shaped. Pure tightening: the shipped v1.0
// examples must validate exactly as before — no new error, no new warning.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { validateSkillIr } from "../src/validator.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const NO_MANIFEST = "No --manifest provided";

// A minimal but complete v1.1 IR: 3 nodes / 2 edges / one hit + one miss scenario /
// two rules (one redline with do_dont) / one audit file / related + forks.
function makeV11Ir() {
  return {
    schema_version: "1.1",
    theme_default: "paper",
    meta: {
      id: "page-polish",
      name: "页面打磨",
      tagline: "按原文规则打磨一张已有页面。",
      archetype: "taste_filter",
      token_budget: { entry: 300, full: 1200 },
    },
    verdict: {
      rigor: { tier: "principles_only", label: "纯原则", evidence: "每条规则都能对应原文小节。" },
      token_cost: { tier: "light", label: "轻", note: "一遍读完即可交付。" },
      setup: { tier: "zero_dep", label: "零依赖", requires: [] },
      highlight: "两条规则管住一次页面微调。",
      caveat: "只适合已有页面的局部打磨。",
      read_only: true,
    },
    overview: {
      lead: "先读原文，再按固定步骤打磨你的页面。",
    },
    flow: {
      topology: "pipeline",
      mascot: "cat",
      nodes: [
        { id: "n1", label: "读要求", kind: "llm", stage: "input", order: 0, lane: 0 },
        { id: "n2", label: "套标准", kind: "filter", stage: "process", order: 1, lane: 0 },
        { id: "n3", label: "出成片", kind: "gate", stage: "output", order: 2, lane: 0 },
      ],
      edges: [
        { id: "e1", from: "n1", to: "n2" },
        { id: "e2", from: "n2", to: "n3" },
      ],
      scenarios: [
        {
          id: "s_hit",
          title: "打磨一个落地页",
          prompt: "帮我把这个落地页改得更干净",
          context_files: [],
          outcome: "hit",
          action_tag: "打磨",
          steps: [
            { node: "n1", edge: null, action: "先读要求", detail: "确认页面要保留什么。" },
            { node: "n2", edge: "e1", action: "套用标准", detail: "逐条核对规则册。" },
            { node: "n3", edge: "e2", action: "核验交付", detail: "过了检查就交付。" },
          ],
          output: {
            kind: "report",
            badge: "打磨完成",
            summary: "给出一页核对过的修改清单。",
            items: [{ title: "收紧了留白与对比", detail: "按第一条规则执行。" }],
          },
        },
        {
          id: "s_miss",
          title: "让 Skill 写后端",
          prompt: "帮我写一个订单接口",
          context_files: [],
          outcome: "miss",
          action_tag: "未触发",
          reject_short: "不是页面打磨 · 不触发",
          reject_reason: "写接口不在页面打磨的范围内。",
          steps: [
            { node: "n1", edge: null, action: "判定范围", detail: "发现请求不是页面打磨。" },
            { node: "n1", edge: "__reject__", is_reject: true, action: "婉拒并说明", detail: "不强行处理。" },
          ],
          output: { kind: "bypass", badge: "未触发", title: "旁路放行 · 避免误用" },
        },
      ],
    },
    catalog: [
      {
        group_id: "g_basics",
        group_title: "基础规则",
        short_title: "基础",
        items: [
          { id: "r1", code: "R1", title: "先读原文再动手", summary: "改动前先读完对应的原文小节。", level: "required" },
          {
            id: "r2",
            code: "R2",
            title: "不发明原文没有的规则",
            summary: "规则册里没有的判断不能写进产出。",
            level: "redline",
            do_dont: { dont: "凭感觉新加一条标准", do: "引用原文小节再下判断" },
          },
        ],
      },
    ],
    glossary: [{ term: "成片", plain: "指交付给读者的最终页面成品。" }],
    env_toggles: [],
    disclosure: {
      live_case_status: "disabled_to_save_tokens",
      simulated_capabilities: [],
      omitted_interactive_demos: [],
    },
    audit: {
      files: [{ path: "SKILL.md", role: "entry", tokens: 120 }],
    },
    related: ["ui-taste"],
    forks: ["owner/repo@page-polish"],
  };
}

// Apply a mutation to a fresh baseline and validate.
const apply = (mutate) => {
  const ir = makeV11Ir();
  mutate(ir);
  return validateSkillIr(ir);
};

// The baseline is 0-error, so a break must surface as EXACTLY one G1 error at the field.
const oneError = (mutate, path, fragment) => {
  const res = apply(mutate);
  assert.equal(res.errors.length, 1, `expected exactly one error at ${path}, got: ${JSON.stringify(res.errors)}`);
  assert.equal(res.errors[0].gate, "G1");
  assert.equal(res.errors[0].path, path);
  if (fragment) assert.ok(res.errors[0].message.includes(fragment), `message must say the consequence: ${res.errors[0].message}`);
};

test("baseline: the complete v1.1 IR validates with 0 errors and only the No-manifest warning", () => {
  const res = validateSkillIr(makeV11Ir());
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.errors.length, 0, JSON.stringify(res.errors));
  assert.equal(res.warnings.length, 1, JSON.stringify(res.warnings));
  assert.ok(res.warnings[0].message.includes(NO_MANIFEST), res.warnings[0].message);
});

// ---- Rules 1 + 2: flow.nodes[].order / .lane ----
test("rule 1+2: node order/lane are required non-negative integers (v1.1)", () => {
  oneError((ir) => { delete ir.flow.nodes[0].order; }, "$.flow.nodes[0].order", "falls into column 0");
  oneError((ir) => { ir.flow.nodes[2].order = -1; }, "$.flow.nodes[2].order");
  oneError((ir) => { ir.flow.nodes[1].order = "1"; }, "$.flow.nodes[1].order");
  oneError((ir) => { ir.flow.nodes[1].order = 1.5; }, "$.flow.nodes[1].order");
  oneError((ir) => { delete ir.flow.nodes[1].lane; }, "$.flow.nodes[1].lane", "falls into row 0");
  oneError((ir) => { ir.flow.nodes[0].lane = -2; }, "$.flow.nodes[0].lane");
});

// ---- Rule 3: flow.scenarios[].context_files ----
test("rule 3: scenario context_files must be an array (possibly empty) of strings", () => {
  oneError((ir) => { delete ir.flow.scenarios[0].context_files; }, "$.flow.scenarios[0].context_files", "附带的上下文文件");
  oneError((ir) => { ir.flow.scenarios[1].context_files = 42; }, "$.flow.scenarios[1].context_files");
  oneError((ir) => { ir.flow.scenarios[0].context_files = [42]; }, "$.flow.scenarios[0].context_files[0]");
  oneError((ir) => { ir.flow.scenarios[0].context_files = [""]; }, "$.flow.scenarios[0].context_files[0]", "non-empty");
});

// ---- Rule 4: flow.scenarios[].output ----
test("rule 4: scenario output is required and must be an object", () => {
  oneError((ir) => { delete ir.flow.scenarios[1].output; }, "$.flow.scenarios[1].output", "你会得到什么");
  oneError((ir) => { ir.flow.scenarios[1].output = null; }, "$.flow.scenarios[1].output", "你会得到什么");
});

// ---- Rule 5: catalog[].items[].title / .summary ----
test("rule 5: rule title and summary are required non-empty strings", () => {
  oneError((ir) => { ir.catalog[0].items[0].title = "   "; }, "$.catalog[0].items[0].title", "without a title");
  oneError((ir) => { ir.catalog[0].items[1].title = 42; }, "$.catalog[0].items[1].title");
  oneError((ir) => { delete ir.catalog[0].items[0].summary; }, "$.catalog[0].items[0].summary", "without text");
  oneError((ir) => { ir.catalog[0].items[1].summary = ""; }, "$.catalog[0].items[1].summary");
});

// ---- Rule 6: catalog[].items[].level ----
test("rule 6: v1.1 rules need a level from the enum; missing or invalid both fail", () => {
  const missing = apply((ir) => { delete ir.catalog[0].items[0].level; });
  assert.equal(missing.errors.length, 1, JSON.stringify(missing.errors));
  assert.equal(missing.errors[0].gate, "G1");
  assert.equal(missing.errors[0].path, "$.catalog[0].items[0].level");
  assert.ok(missing.errors[0].message.includes("level filter and sort"), missing.errors[0].message);
  assert.ok(missing.errors[0].message.includes("redline/checked/required/advice"), missing.errors[0].message);

  oneError((ir) => { ir.catalog[0].items[0].level = null; }, "$.catalog[0].items[0].level");
  oneError((ir) => { ir.catalog[0].items[1].level = "mandatory"; }, "$.catalog[0].items[1].level", "Invalid level");
});

// ---- Rule 7: a redline without do_dont warns ----
test("rule 7: a redline without a do_dont object warns (not errors), others stay silent", () => {
  const res = apply((ir) => { delete ir.catalog[0].items[1].do_dont; });
  assert.equal(res.errors.length, 0, JSON.stringify(res.errors));
  const extra = res.warnings.filter((w) => !w.message.includes(NO_MANIFEST));
  assert.equal(extra.length, 1, JSON.stringify(res.warnings));
  assert.equal(extra[0].gate, "G1");
  assert.equal(extra[0].path, "$.catalog[0].items[1].do_dont");
  assert.ok(extra[0].message.includes("do_dont") && extra[0].message.includes("wrong-way"), extra[0].message);

  // A non-object do_dont is just as missing.
  const res2 = apply((ir) => { ir.catalog[0].items[1].do_dont = "别这么做"; });
  assert.equal(res2.errors.length, 0, JSON.stringify(res2.errors));
  assert.ok(res2.warnings.some((w) => w.path === "$.catalog[0].items[1].do_dont"), JSON.stringify(res2.warnings));
});

// ---- Rule 8: audit.files ----
test("rule 8: audit.files must be an array of { path, role, tokens } with optional non-negative ints", () => {
  oneError((ir) => { ir.audit.files = 3; }, "$.audit.files", "文件构成");
  oneError((ir) => { delete ir.audit.files; }, "$.audit.files");
  oneError((ir) => { ir.audit.files[0] = "SKILL.md"; }, "$.audit.files[0]");
  oneError((ir) => { ir.audit.files[0].path = ""; }, "$.audit.files[0].path");
  oneError((ir) => { ir.audit.files[0].role = "  "; }, "$.audit.files[0].role");
  oneError((ir) => { ir.audit.files[0].tokens = -1; }, "$.audit.files[0].tokens");
  oneError((ir) => { ir.audit.files[0].tokens = 1.5; }, "$.audit.files[0].tokens");
  oneError((ir) => { ir.audit.files[0].tokens = "120"; }, "$.audit.files[0].tokens");
  oneError((ir) => { ir.audit.files[0].bytes = -5; }, "$.audit.files[0].bytes");
  oneError((ir) => { ir.audit.files[0].line_count = "12"; }, "$.audit.files[0].line_count");
});

// ---- Rule 9: related ----
test("rule 9: related must be an array of non-empty strings or objects with an id", () => {
  oneError((ir) => { ir.related = "ui-taste"; }, "$.related");
  oneError((ir) => { ir.related = [42]; }, "$.related[0]");
  oneError((ir) => { ir.related = [""]; }, "$.related[0]");
  oneError((ir) => { ir.related = [{ name: "只有名字" }]; }, "$.related[0].id");
  oneError((ir) => { ir.related = [{ id: " " }]; }, "$.related[0].id");
  oneError((ir) => { ir.related = [{ id: "x", note: 42 }]; }, "$.related[0].note");
  oneError((ir) => { ir.related = [{ id: "x", href: 7 }]; }, "$.related[0].href");
  oneError((ir) => { ir.related = [{ id: "x", name: [] }]; }, "$.related[0].name");
});

// ---- Rule 10: forks ----
test("rule 10: forks must be an array of non-empty strings", () => {
  oneError((ir) => { ir.forks = "owner/repo@skill"; }, "$.forks");
  oneError((ir) => { ir.forks = [{ repo: "owner/repo" }]; }, "$.forks[0]", "[object Object]");
  oneError((ir) => { ir.forks = [""]; }, "$.forks[0]");
  oneError((ir) => { ir.forks = ["  "]; }, "$.forks[0]");
});

// ---- A1: audit itself must be a plain object in v1.1 ----
test("audit: a truthy non-object audit fails instead of silently skipping", () => {
  oneError((ir) => { ir.audit = "x"; }, "$.audit", "silently disappears");
  oneError((ir) => { ir.audit = []; }, "$.audit");
  oneError((ir) => { ir.audit = 42; }, "$.audit");
});

// ---- A3: the review's three surviving mutations, pinned ----
test("array output and null array members are caught, without throwing", () => {
  // An array output used to slip past rule 4 (only the existing kind check fired).
  const arrOut = apply((ir) => { ir.flow.scenarios[0].output = []; });
  assert.equal(arrOut.errors.filter((e) => e.path === "$.flow.scenarios[0].output").length, 1, JSON.stringify(arrOut.errors));

  // A null array member must produce a clean error, not a TypeError.
  const nullFile = apply((ir) => { ir.audit.files = [null]; });
  assert.equal(nullFile.errors.filter((e) => e.path === "$.audit.files[0]").length, 1, JSON.stringify(nullFile.errors));

  const nullRelated = apply((ir) => { ir.related = [null]; });
  assert.equal(nullRelated.errors.filter((e) => e.path === "$.related[0]").length, 1, JSON.stringify(nullRelated.errors));
});

// ---- Rule 11: a quote with no full text behind it warns (G2) ----

// outline.json only — the file is known but its full text was never recorded.
async function writeOutlineOnlyDir() {
  const dir = await mkdtemp(join(tmpdir(), "ps-v4-outline-"));
  const outline = { schema_version: "1.1", files: [{ file: "SKILL.md", line_count: 200, headings: [] }], unsupported: [] };
  await writeFile(join(dir, "outline.json"), JSON.stringify(outline), "utf-8");
  return dir;
}

// Same, plus the numbered full text the scanner records with --full-text.
async function writeFulltextDir() {
  const dir = await writeOutlineOnlyDir();
  await mkdir(join(dir, "fulltext"), { recursive: true });
  const numbered = ["  1 | 先读原文，再动手改。", "  2 | 每条规则都要对应原文。"].join("\n");
  await writeFile(join(dir, "fulltext", "SKILL.md.txt"), numbered, "utf-8");
  return dir;
}

const withQuote = (ir) => {
  ir.catalog[0].items[0].source_ref = { file: "SKILL.md", lines: [1, 2], quote: "先读原文，再动手改。" };
  return ir;
};

test("rule 11: a quote with outline but no full text warns exactly once (G2)", async () => {
  const dir = await writeOutlineOnlyDir();
  try {
    const pristine = validateSkillIr(makeV11Ir(), { evidenceDir: dir });
    assert.equal(pristine.warnings.filter((w) => !w.message.includes(NO_MANIFEST)).length, 0, JSON.stringify(pristine.warnings));

    const res = validateSkillIr(withQuote(makeV11Ir()), { evidenceDir: dir });
    assert.equal(res.errors.length, 0, JSON.stringify(res.errors));
    const extra = res.warnings.filter((w) => !w.message.includes(NO_MANIFEST));
    assert.equal(extra.length, 1, JSON.stringify(res.warnings));
    assert.equal(extra[0].gate, "G2");
    assert.equal(extra[0].path, "$.catalog[0].items[0].source_ref.quote");
    assert.ok(extra[0].message.includes("NOT verified"), extra[0].message);

    // An empty (whitespace-only) quote is not a quote: silent.
    const blankIr = makeV11Ir();
    blankIr.catalog[0].items[0].source_ref = { file: "SKILL.md", lines: [1, 2], quote: "   " };
    const blankRes = validateSkillIr(blankIr, { evidenceDir: dir });
    assert.equal(blankRes.warnings.filter((w) => !w.message.includes(NO_MANIFEST)).length, 0, JSON.stringify(blankRes.warnings));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("rule 11: with the full text the quote verifies; without evidenceDir the gate stays off", async () => {
  const dir = await writeFulltextDir();
  try {
    const res = validateSkillIr(withQuote(makeV11Ir()), { evidenceDir: dir });
    assert.equal(res.errors.length, 0, JSON.stringify(res.errors));
    assert.equal(res.warnings.filter((w) => !w.message.includes(NO_MANIFEST)).length, 0, JSON.stringify(res.warnings));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  // No evidenceDir: the whole evidence gate is skipped, quote or not.
  const noEvidence = validateSkillIr(withQuote(makeV11Ir()));
  assert.equal(noEvidence.errors.length, 0);
  assert.equal(noEvidence.warnings.length, 1);
});

// ---- Rule 12: scenario id / title / prompt ----
test("rule 12: scenario id, title and prompt are required non-empty strings; id unique", () => {
  oneError((ir) => { delete ir.flow.scenarios[0].id; }, "$.flow.scenarios[0].id", "selects the first scenario");
  oneError((ir) => { ir.flow.scenarios[1].id = ""; }, "$.flow.scenarios[1].id");
  oneError((ir) => { ir.flow.scenarios[1].id = "s_hit"; }, "$.flow.scenarios[1].id", "Duplicate");
  oneError((ir) => { delete ir.flow.scenarios[0].title; }, "$.flow.scenarios[0].title", "button has no text");
  oneError((ir) => { ir.flow.scenarios[1].prompt = "  "; }, "$.flow.scenarios[1].prompt", "quote bubble is empty");
});

// ---- Rule 13: steps from the second one need an arrow ----
test("rule 13: from step 2 on, a non-empty edge or a non-empty edge_by_env is required", () => {
  oneError((ir) => { delete ir.flow.scenarios[0].steps[1].edge; }, "$.flow.scenarios[0].steps[1].edge", "guide cat");
  oneError((ir) => { ir.flow.scenarios[0].steps[2].edge = ""; }, "$.flow.scenarios[0].steps[2].edge");
  oneError((ir) => { delete ir.flow.scenarios[0].steps[1].edge; ir.flow.scenarios[0].steps[1].edge_by_env = []; }, "$.flow.scenarios[0].steps[1].edge");
  oneError((ir) => { delete ir.flow.scenarios[1].steps[1].edge; ir.flow.scenarios[1].steps[1].edge_by_env = "e1"; }, "$.flow.scenarios[1].steps[1].edge");
});

// ---- Rule 14: rule groups ----
test("rule 14: group_id (unique), group_title and non-empty items are required", () => {
  oneError((ir) => { delete ir.catalog[0].group_id; }, "$.catalog[0].group_id", "filter buttons");
  oneError((ir) => { ir.catalog[0].group_title = "  "; }, "$.catalog[0].group_title", "drops a rule group");
  oneError((ir) => { ir.catalog[0].items = []; }, "$.catalog[0].items", "drops an empty rule group");
  oneError((ir) => {
    ir.catalog.push({ group_id: "g_basics", group_title: "重复的组", short_title: "重复", items: [{ id: "r9", title: "又一条规则", summary: "再核对一遍。", level: "checked" }] });
  }, "$.catalog[1].group_id", "Duplicate");
});

// ---- Rule 15: do_dont members ----
test("rule 15: a written do_dont needs both do and dont as non-empty strings", () => {
  oneError((ir) => { ir.catalog[0].items[1].do_dont = { dont: "只有别这么做" }; }, "$.catalog[0].items[1].do_dont.do", "正确做法");
  oneError((ir) => { ir.catalog[0].items[1].do_dont = { do: "引用原文小节", dont: "" }; }, "$.catalog[0].items[1].do_dont.dont", "别这么做");
  oneError((ir) => { ir.catalog[0].items[1].do_dont = { do: "   ", dont: "别这么做" }; }, "$.catalog[0].items[1].do_dont.do");
});

// ---- Rule 16: env toggles ----
test("rule 16: env toggle id (unique) and label are required", () => {
  oneError((ir) => { ir.env_toggles = [{ label: "没有 id 的开关" }]; }, "$.env_toggles[0].id", "switches key on it");
  oneError((ir) => { ir.env_toggles = [{ id: "mcp", label: "" }]; }, "$.env_toggles[0].label", "renders blank");
  oneError((ir) => { ir.env_toggles = [{ id: "mcp", label: "开关甲" }, { id: "mcp", label: "开关乙" }]; }, "$.env_toggles[1].id", "Duplicate");
});

// ---- Rule 17: reject_short ----
test("rule 17: a miss scenario needs a non-empty reject_short", () => {
  oneError((ir) => { delete ir.flow.scenarios[1].reject_short; }, "$.flow.scenarios[1].reject_short", 'default text "超出本 Skill 作用域"');
  oneError((ir) => { ir.flow.scenarios[1].reject_short = "  "; }, "$.flow.scenarios[1].reject_short");
});

// ---- Rule 18: __reject__ step must be marked ----
test("rule 18: a __reject__ step must carry is_reject: true", () => {
  oneError((ir) => { delete ir.flow.scenarios[1].steps[1].is_reject; }, "$.flow.scenarios[1].steps[1].is_reject", "marks the rejection");
  oneError((ir) => { ir.flow.scenarios[1].steps[1].is_reject = false; }, "$.flow.scenarios[1].steps[1].is_reject");
  // Strictly `true`, not merely truthy: "yes" is no marker. (The boolean shape check names the
  // same path, so this break is read as "rule 18 must be among the errors", not "exactly one".)
  const at = "$.flow.scenarios[1].steps[1].is_reject";
  const truthy = apply((ir) => { ir.flow.scenarios[1].steps[1].is_reject = "yes"; });
  assert.equal(truthy.errors.filter((e) => e.gate === "G1" && e.path === at && e.message.includes("marks the rejection")).length, 1, JSON.stringify(truthy.errors));
});

// ---- Well-written values stay silent: the tightening must not over-fire. ----
test("silent: lane 0, empty context_files, mixed related, empty forks, omitted bytes", () => {
  const lanes = apply((ir) => { ir.flow.nodes.forEach((n) => { n.lane = 0; }); });
  assert.equal(lanes.errors.length, 0, "lane: 0 must stay silent");

  const contexts = apply((ir) => { ir.flow.scenarios.forEach((s) => { s.context_files = []; }); });
  assert.equal(contexts.errors.length, 0, "context_files: [] must stay silent");

  const mixed = apply((ir) => {
    ir.related = ["ui-taste", { id: "brand-discovery", name: "品牌洞察", note: "同一系列", href: "https://example.com/brand" }];
    ir.forks = [];
  });
  assert.equal(mixed.errors.length, 0, JSON.stringify(mixed.errors));
  assert.equal(mixed.warnings.filter((w) => !w.message.includes(NO_MANIFEST)).length, 0, JSON.stringify(mixed.warnings));

  const bytes = apply((ir) => { ir.audit.files[0].bytes = 0; ir.audit.files[0].line_count = 0; });
  assert.equal(bytes.errors.length, 0, "bytes/line_count 0 must stay silent");
});

test("silent: rules 12-18 well-written shapes stay quiet", () => {
  // Step 1 legitimately has no arrow.
  const noFirstEdge = apply((ir) => { delete ir.flow.scenarios[0].steps[0].edge; });
  assert.equal(noFirstEdge.errors.length, 0, JSON.stringify(noFirstEdge.errors));

  // edge_by_env (with the toggle declared) replaces the edge from step 2 on.
  const byEnv = apply((ir) => {
    ir.env_toggles = [{ id: "mcp", label: "连上 MCP 时", default: true }];
    ir.flow.scenarios[0].steps[1] = { node: "n2", edge_by_env: [{ when: { mcp: true }, edge: "e1" }], action: "套用标准", detail: "逐条核对规则册。" };
  });
  assert.equal(byEnv.errors.length, 0, JSON.stringify(byEnv.errors));
  assert.equal(byEnv.warnings.filter((w) => !w.message.includes(NO_MANIFEST)).length, 0, JSON.stringify(byEnv.warnings));

  // Two groups with distinct ids and a do_dont with both members: silent. The baseline
  // miss scenario already carries reject_short and is_reject: true (see the baseline test).
  const twoGroups = apply((ir) => {
    ir.catalog.push({ group_id: "g_more", group_title: "进阶规则", short_title: "进阶", items: [{ id: "r3", title: "交付前再核一遍", summary: "对照规则册逐条过。", level: "checked" }] });
    ir.catalog[0].items[1].do_dont = { dont: "凭感觉加规则", do: "引用原文小节" };
  });
  assert.equal(twoGroups.errors.length, 0, JSON.stringify(twoGroups.errors));
  assert.equal(twoGroups.warnings.filter((w) => !w.message.includes(NO_MANIFEST)).length, 0, JSON.stringify(twoGroups.warnings));
});

// ---- v1.0 files get none of the new errors, none of the new warnings. ----
test("v1.0: ui-taste and design-taste-frontend stay at 0 errors with no new-message keywords", () => {
  const keywords = ["falls into column 0", "falls into row 0", "stays empty", "[object Object]", "do_dont", "need a level"];
  for (const name of ["ui-taste", "design-taste-frontend"]) {
    const ir = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/v1.0", name, "skill-ir.json"), "utf-8"));
    const res = validateSkillIr(ir);
    assert.equal(res.errors.length, 0, `${name}: ${JSON.stringify(res.errors)}`);
    const hits = res.warnings.filter((w) => keywords.some((k) => w.message.includes(k)));
    assert.deepEqual(hits, [], `${name}: ${JSON.stringify(hits)}`);
  }
});

// ---- A2: pin the isV11 gates — every new rule's break injected into a v1.0 file ----
// must change NO diagnostic (compared entry by entry against the untouched original).
const loadV10 = () => JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"), "utf-8"));
const diagKeys = (res) => [...res.errors, ...res.warnings].map((d) => `${d.gate} ${d.path} :: ${d.message}`);

test("v1.0 bad-field variants: none of rules 1-18 fire on a v1.0 file", () => {
  const variants = [
    ["order = -1", (ir) => { ir.flow.nodes[0].order = -1; }],
    ["lane = x", (ir) => { ir.flow.nodes[0].lane = "x"; }],
    ["audit.files bad item", (ir) => { ir.audit.files = [{ path: "", role: "", tokens: -1 }]; }],
    ["related = string", (ir) => { ir.related = "x"; }],
    ["forks = [{}]", (ir) => { ir.forks = [{}]; }],
    ["audit = string", (ir) => { ir.audit = "x"; }],
    ["scenario id missing", (ir) => { delete ir.flow.scenarios[0].id; }],
    ["scenario id duplicated", (ir) => { ir.flow.scenarios[1].id = ir.flow.scenarios[0].id; }],
    ["scenario title missing", (ir) => { delete ir.flow.scenarios[0].title; }],
    ["scenario prompt missing", (ir) => { delete ir.flow.scenarios[0].prompt; }],
    ["step edge missing", (ir) => { delete ir.flow.scenarios[0].steps[1].edge; }],
    ["group_id missing", (ir) => { delete ir.catalog[0].group_id; }],
    ["group_title missing", (ir) => { delete ir.catalog[0].group_title; }],
    ["group_id duplicated", (ir) => { ir.catalog.push({ ...ir.catalog[ir.catalog.length - 1] }); }],
    ["do_dont with dont only", (ir) => { ir.catalog[0].items[0].do_dont = { dont: "只有别这么做" }; }],
    ["toggle label missing", (ir) => { delete ir.env_toggles[0].label; }],
    ["toggle id duplicated", (ir) => { ir.env_toggles.push({ id: ir.env_toggles[0].id, label: "重复的开关" }); }],
    ["reject_short missing", (ir) => { delete ir.flow.scenarios[3].reject_short; }],
    ["reject step without is_reject", (ir) => { delete ir.flow.scenarios[3].steps[ir.flow.scenarios[3].steps.length - 1].is_reject; }],
  ];
  const pristine = diagKeys(validateSkillIr(loadV10()));
  for (const [name, mutate] of variants) {
    const ir = loadV10();
    mutate(ir);
    const res = validateSkillIr(ir);
    assert.deepEqual(diagKeys(res), pristine, `v1.0 must keep identical diagnostics for "${name}"`);
  }
});

test("v1.0: a quote with outline but no full text stays silent (rule 11 is v1.1-only)", async () => {
  const dir = await writeOutlineOnlyDir();
  try {
    // Same IR with and without a quote added to the existing source_ref; only the quote
    // differs, so any diagnostic difference would have to come from rule 11.
    const withQuoteV10 = (ir) => {
      ir.catalog[0].items[0].source_ref = { ...ir.catalog[0].items[0].source_ref, quote: "先读原文，再动手改。" };
      return ir;
    };
    const pristine = validateSkillIr(loadV10(), { evidenceDir: dir });
    const variant = validateSkillIr(withQuoteV10(loadV10()), { evidenceDir: dir });
    assert.deepEqual(diagKeys(variant), diagKeys(pristine), "v1.0 must not gain the quote warning");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("regression: all nine shipped samples keep 0 errors without a manifest", () => {
  const roots = [join(REPO_ROOT, "test/fixtures/v1.0"), join(REPO_ROOT, "test/fixtures/t3.1/skills")];
  const names = roots.flatMap((root) => readdirSync(root).filter((n) => !n.includes(".")).map((n) => join(root, n))).sort();
  assert.equal(names.length, 9, `expected nine shipped samples, got ${names.join(", ")}`);
  for (const dir of names) {
    const ir = JSON.parse(readFileSync(join(dir, "skill-ir.json"), "utf-8"));
    // buildGallery 的校验口径：目录里有 live-case.json 就带上一起校验（不传 manifest）。
    const casePath = join(dir, "live-case.json");
    const liveCase = existsSync(casePath) ? JSON.parse(readFileSync(casePath, "utf-8")) : null;
    const res = validateSkillIr(ir, liveCase ? { liveCase } : {});
    assert.equal(res.errors.length, 0, `${dir}: ${JSON.stringify(res.errors)}`);
  }
});
