// T5.1-V: a preset's `source_ref` must count for G3 file coverage and run through the
// G2 manifest checks like every other citation. Ground Rule 8 and ir-extraction.md §2.3
// always said so; the validator only filled `referencedFiles` from nodes / catalog items,
// so files cited only from `presets.items[].source_ref` were reported as Uncovered.
import test from "node:test";
import assert from "node:assert/strict";
import { validateSkillIr } from "../src/validator.mjs";

// A minimal but complete v1.1 IR (same baseline shape as test/t3.1-v4-required.test.mjs),
// plus one preset whose source_ref cites the palette file.
const PALETTE = "reference/palette.md";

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
    overview: { lead: "先读原文，再按固定步骤打磨你的页面。" },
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
    presets: {
      kind: "theme_swatches",
      tab_label: "配色图鉴",
      items: [
        {
          id: "warm-sand",
          name: "暖沙",
          summary: "取自原文配色小节的暖色沙滩配色。",
          swatches: ["#AA8866"],
          source_ref: { file: PALETTE, lines: [2, 6] },
        },
      ],
    },
    disclosure: {
      live_case_status: "disabled_to_save_tokens",
      simulated_capabilities: [],
      omitted_interactive_demos: [],
    },
    audit: {
      files: [
        { path: "SKILL.md", role: "entry", tokens: 120 },
        { path: PALETTE, role: "reference", tokens: 80 },
      ],
    },
    related: [],
    forks: [],
  };
}

// The manifest backs exactly the files the IR cites; PALETTE is a reference file,
// so G3 demands coverage for it and nothing else in the IR mentions it.
function makeManifest(ir) {
  return {
    token_budget: ir.meta.token_budget,
    permissions: [],
    files: [
      { path: "SKILL.md", role: "entry", tokens: 120, line_count: 120 },
      { path: PALETTE, role: "reference", tokens: 80, line_count: 40 },
    ],
  };
}

const validate = (ir) => validateSkillIr(ir, { manifest: makeManifest(ir) });
const uncovered = (res) => res.errors.filter((e) => e.gate === "G3" && e.message.includes("Uncovered"));

test("a file cited only from presets.items[].source_ref counts as covered (G3)", () => {
  const res = validate(makeV11Ir());
  assert.deepEqual(res.errors, [], JSON.stringify(res.errors));
  assert.deepEqual(uncovered(res), [], "the palette file must not be reported as Uncovered");
  assert.deepEqual(res.warnings, [], JSON.stringify(res.warnings));
});

test("drop the preset citation and the file is Uncovered again, with the preset path named", () => {
  const ir = makeV11Ir();
  delete ir.presets.items[0].source_ref;
  const res = validate(ir);
  const hits = uncovered(res);
  assert.equal(hits.length, 1, JSON.stringify(res.errors));
  assert.ok(hits[0].message.includes(PALETTE), hits[0].message);
  assert.ok(hits[0].message.includes("presets.items[].source_ref"), `the message must name the preset path: ${hits[0].message}`);
});

test("a preset citing a file the manifest does not know is a G2 hallucinated reference", () => {
  const ir = makeV11Ir();
  ir.presets.items[0].source_ref.file = "reference/ghost.md";
  const res = validate(ir);
  const hit = res.errors.find((e) => e.gate === "G2" && e.path === "$.presets.items[0].source_ref");
  assert.ok(hit, JSON.stringify(res.errors));
  assert.ok(hit.message.includes("Hallucinated file reference"), hit.message);
});

test("the existing G2 checks keep working on a preset's source_ref (line bounds)", () => {
  const ir = makeV11Ir();
  ir.presets.items[0].source_ref.lines = [1000, 2000];
  const res = validate(ir);
  const hit = res.errors.find((e) => e.gate === "G2" && e.path === "$.presets.items[0].source_ref.lines");
  assert.ok(hit, JSON.stringify(res.errors));
  assert.ok(hit.message.includes("out of bounds") && hit.message.includes("(total 40 lines)"), hit.message);
  // The (bogus) citation still counts as coverage: no Uncovered error on top of it.
  assert.deepEqual(uncovered(res), [], JSON.stringify(res.errors));
});
