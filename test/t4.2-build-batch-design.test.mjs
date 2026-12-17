// T4.2: build-batch 的 --design-root 集成 —— design 站接入混合渐进路由的引擎侧契约。
// design 的 data/skills.js 里分组对象的键是 id（不是 group）：分组中文名按 g.id 取；
// design 数据里没有的 design_id 只产生一行 [WARN]，批次照常构建、退出码 0。
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const REPO_ROOT = resolve(import.meta.dirname, "..");

// v1.1 最小 IR：meta.design_id / meta.category + verdict.highlight + 3 节点 flow +
// hit/miss 两个场景（G5 硬性要求两类场景各至少一个）+ 一条规则 + 一个 audit file。
// 形状对照 test/t3.1-v4-required.test.mjs 的 makeV11Ir()（无 manifest 时 0 error）。
function makeV11Ir(designId) {
  return {
    schema_version: "1.1",
    theme_default: "paper",
    meta: {
      id: `t42-src-${designId}`,
      design_id: designId,
      category: "taste",
      name: "T4.2 演示",
      tagline: "验证 build-batch 的 design-root 集成。",
      archetype: "taste_filter",
      token_budget: { entry: 300, full: 1200 },
    },
    verdict: {
      rigor: { tier: "principles_only", label: "纯原则", evidence: "每条规则都能对应原文小节。" },
      token_cost: { tier: "light", label: "轻", note: "一遍读完即可交付。" },
      setup: { tier: "zero_dep", label: "零依赖", requires: [] },
      highlight: "先读原文，再按规则册逐条核对。",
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
        ],
      },
    ],
    env_toggles: [],
    disclosure: {
      live_case_status: "disabled_to_save_tokens",
      simulated_capabilities: [],
      omitted_interactive_demos: [],
    },
    audit: {
      files: [{ path: "SKILL.md", role: "entry", tokens: 120 }],
    },
  };
}

function payloadOf(html) {
  const m = html.match(/window\.__PAINTSKILLS_DATA__ = (.*?);<\/script>/s);
  assert.ok(m, "built page must embed the data payload");
  // \u003c / \u2028 等 JSON 转义由 JSON.parse 原生还原，无需手动替换。
  return JSON.parse(m[1]);
}

test("build-batch：分组中文名按 g.id 取（返回按钮与链接）、manifest 键是 design_id、缺失的 id 只警告不中止", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t42-batch-"));
  try {
    // 最小 design root：data/skills.js 的分组对象键是 id，与 design 站真实数据一致
    //（loadDesignData 只要求 window.ATLAS_DATA = {...}）。
    const designRoot = join(tmp, "design-root");
    await mkdir(join(designRoot, "data"), { recursive: true });
    const atlasData = {
      meta: { snapshotDate: "2026-12-17" },
      groups: [{ id: "taste", title: "品味与原则", skills: [{ id: "t42-in-site" }] }],
    };
    await writeFile(join(designRoot, "data", "skills.js"), `window.ATLAS_DATA = ${JSON.stringify(atlasData)};\n`);

    // 两个样例：design_id 一个在 design 数据里、一个不在；meta.id 与 design_id 不同，
    // 顺带验证 manifest 键优先取 design_id。
    const irRoot = join(tmp, "ir");
    for (const designId of ["t42-in-site", "t42-not-in-site"]) {
      const dir = join(irRoot, designId);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "skill-ir.json"), JSON.stringify(makeV11Ir(designId), null, 2));
    }

    const outDir = join(designRoot, "skills");
    const manifestOut = join(designRoot, "data", "paintskills-manifest.json");
    const res = spawnSync(process.execPath, [
      join(REPO_ROOT, "bin/paintskills.mjs"),
      "build-batch", irRoot,
      "--out", outDir,
      "--manifest-out", manifestOut,
      "--design-root", designRoot,
      "--assets-mode", "external",
      "--home-template", "../../index.html#{group}",
    ], { encoding: "utf-8" });
    assert.equal(res.status, 0, `build-batch should succeed:\n${res.stdout}\n${res.stderr}`);

    // design 数据里没有的 id 只产生一行 [WARN]，批次照常；站内已有的 id 不警告。
    assert.ok(res.stderr.includes("[WARN build-batch] t42-not-in-site is not in the design data"), `missing id must warn:\n${res.stderr}`);
    assert.ok(!res.stderr.includes("t42-in-site is not in the design data"), "an id present in the design data must not warn");

    // 返回按钮：文案按 g.id → title 解析（← 返回「分组中文名」），链接按 meta.category 替换 {group}。
    const pageHtml = await readFile(join(outDir, "t42-in-site", "index.html"), "utf-8");
    const payload = payloadOf(pageHtml);
    assert.equal(payload.buildMeta.homeLabel, "← 返回「品味与原则」");
    assert.equal(payload.buildMeta.homeHref, "../../index.html#taste");
    assert.ok(pageHtml.includes("← 返回「品味与原则」"), "the back label text must appear on the page");
    assert.ok(pageHtml.includes('href="../../index.html#taste"'), "the back link must point at the group anchor");

    // manifest（契约 01 §3）：键是 meta.design_id；汇总字段取值正确（样例无 live-case.json）。
    const manifest = JSON.parse(await readFile(manifestOut, "utf-8"));
    assert.equal(manifest.schema_version, "1.0");
    assert.deepEqual(Object.keys(manifest.skills).sort(), ["t42-in-site", "t42-not-in-site"]);
    const entry = manifest.skills["t42-in-site"];
    assert.equal(entry.href, "skills/t42-in-site/index.html");
    assert.equal(entry.archetype, "taste_filter");
    assert.equal(entry.verdictHighlight, "先读原文，再按规则册逐条核对。");
    assert.equal(entry.caseCount, 0, "the sample dir carries no live-case.json");
    assert.equal(entry.hasLiveCase, false);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
