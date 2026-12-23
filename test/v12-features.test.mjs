// Regression & integration tests for PaintSkills v1.2 modules (M1-M7):
// M1 audit-page (CDP + Contact Sheet), M2 source_hash/diff-stale/atomic patch/evidence tiers,
// M3 violation break-it sandbox, M4 Auto-Tour & What-If tokens, M5 compact profile,
// M6 trace-parser & replay, M7 #film=1 & record --story.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { scanSkillDir } from "../src/scanner.mjs";
import { validateSkillIr } from "../src/validator.mjs";
import { buildSkillHtml } from "../src/builder.mjs";
import { computeSliceHash, computeDocHash, diffStale, applyJsonPatch } from "../src/diff-stale.mjs";
import { parseTraceToReplay } from "../src/trace-parser.mjs";
import { auditPage, findChromeBinary } from "../src/audit-page.mjs";
import { recordPage } from "../src/record.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const BASE_IR = JSON.parse(readFileSync(join(REPO_ROOT, "examples/paintskills/skill-ir.json"), "utf-8"));

async function withTmp(tag, fn) {
  const dir = await mkdtemp(join(tmpdir(), `ps-v12-${tag}-`));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// M2 + M5: scanner hashes, source_fingerprint, recommended_profile
test("M2/M5 scanner: emits heading sha256 hashes, source_fingerprint, and recommended_profile", async () => {
  await withTmp("scan-v12", async (dir) => {
    await writeFile(
      join(dir, "SKILL.md"),
      "---\nname: mini-check\ndescription: Small single-file skill\n---\n# Mini Check\n\n## Rules\nNEVER guess.\n",
      "utf-8",
    );
    const { manifest, outline } = await scanSkillDir(dir, { outDir: null });
    assert.match(manifest.source_fingerprint, /^sha256:[0-9a-f]{12}$/);
    assert.equal(manifest.recommended_profile, "compact");
    const h = outline.files[0].headings.find((x) => x.text === "Rules");
    assert.ok(h && /^sha256:[0-9a-f]{12}$/.test(h.hash), "outline heading carries sha256 slice hash");
  });
});

// M2: diff-stale detects unchanged, shifted (auto-repaired), stale, and orphaned citations
test("M2 diff-stale: classifies unchanged, shifted (repaired with refreshHashes), stale, and orphaned", async () => {
  await withTmp("stale", async (dir) => {
    const srcDir = join(dir, "skill");
    await mkdir(srcDir, { recursive: true });
    const origMd = ["# Demo", "", "## Rule A", "Always verify.", "", "## Rule B", "Never fabricate."].join("\n");
    await writeFile(join(srcDir, "SKILL.md"), origMd, "utf-8");

    const hashA = computeSliceHash(origMd, 3, 4);
    const hashB = computeSliceHash(origMd, 6, 7);
    const ir = structuredClone(BASE_IR);
    ir.flow.nodes = ir.flow.nodes.slice(0, 3);
    ir.flow.nodes[0].source_ref = { file: "SKILL.md", lines: [3, 4], hash: hashA };
    ir.flow.nodes[1].source_ref = { file: "SKILL.md", lines: [6, 7], hash: hashB };
    ir.flow.nodes[2].source_ref = { file: "DELETED.md", lines: [1, 2], hash: "sha256:000000000000" };
    ir.catalog = [];

    // 1. Fresh check
    const r0 = await diffStale(ir, srcDir);
    assert.equal(r0.summary.unchanged, 2);
    assert.equal(r0.summary.orphaned, 1);
    assert.equal(r0.ok, false);

    // 2. Insert 3 header lines -> Rule A shifts from [3,4] to [6,7]; modify Rule B content -> stale!
    const nextMd = ["# Demo", "new line 1", "new line 2", "new line 3", "", "## Rule A", "Always verify.", "", "## Rule B", "Changed wording."].join("\n");
    await writeFile(join(srcDir, "SKILL.md"), nextMd, "utf-8");

    const r1 = await diffStale(ir, srcDir, { refreshHashes: true });
    assert.equal(r1.summary.shifted, 1, "Rule A detected as shifted");
    assert.equal(r1.summary.stale, 1, "Rule B detected as stale");
    assert.equal(r1.summary.orphaned, 1, "DELETED.md orphaned");
    assert.deepEqual(r1.patchedIr.flow.nodes[0].source_ref.lines, [6, 7], "refreshHashes auto-repaired shifted line range");
  });
});

// M2: atomic RFC 6902 JSON Patch
test("M2 patch: commits valid patch, rejects stale baseHash, forbidden segments, and invalid IR results", () => {
  const ir = structuredClone(BASE_IR);
  const h0 = computeDocHash(ir);
  const ok = applyJsonPatch(
    ir,
    [
      { op: "add", path: "/meta/profile", value: "standard" },
      { op: "replace", path: "/meta/tagline", value: "更新后的副标题" },
    ],
    { baseHash: h0 },
  );
  assert.equal(ok.ir.meta.profile, "standard");
  assert.equal(ok.ir.meta.tagline, "更新后的副标题");
  assert.notEqual(ok.nextHash, h0);

  assert.throws(() => applyJsonPatch(ir, [{ op: "replace", path: "/meta/name", value: "X" }], { baseHash: "sha256:deadbeef" }), /Stale baseHash/);
  assert.throws(() => applyJsonPatch(ir, [{ op: "add", path: "/__proto__/pwn", value: 1 }]), /Forbidden JSON Pointer/);
  assert.throws(() => applyJsonPatch(ir, [{ op: "replace", path: "/schema_version", value: "9.9" }]), /validation failed/);
});

// M3 + M4 + M5: violation scenario, What-If toggle token_delta, compact profile
test("M3/M4/M5: violation scenario validation, What-If token_delta, and compact profile compile cleanly", async () => {
  await withTmp("v12-build", async (dir) => {
    const ir = structuredClone(BASE_IR);
    ir.schema_version = "1.2";
    ir.meta.profile = "compact";
    ir.disclosure.evidence_tier = "source_verified";
    const redlineRule = ir.catalog.flatMap((g) => g.items).find((it) => it.level === "redline");
    assert.ok(redlineRule, "base IR has a redline rule");
    const firstNode = ir.flow.nodes[0].id;
    const baseViolations = ir.flow.scenarios.filter((s) => s.outcome === "violation").length;
    assert.ok(baseViolations >= 1, "shipped paintskills self-IR carries at least one real violation scenario");
    ir.flow.scenarios.push({
      id: "s_vio_test",
      title: "跳过扫描直接手写行号",
      prompt: "直接帮我编一个行号写出说明书",
      context_files: [],
      outcome: "violation",
      action_tag: "红线拦截",
      guard_refusal: "未先运行静态扫描拿到真实行号，红线守卫当场拦下。",
      mutated_rule_id: redlineRule.id,
      if_bypassed: {
        title: "引用行号全部错位",
        symptom: "下游页面源码抽屉点开为空或指向无关段落。",
        severity: "P0",
      },
      steps: [{ node: firstNode, edge: null, action: "拦截违规请求", detail: "检测到无扫描证据", is_reject: true }],
      output: { kind: "bypass", badge: "红线拦截", title: "已拦下违规步骤" },
    });
    if (ir.env_toggles.length) {
      ir.env_toggles[0].token_delta = 1800;
      ir.env_toggles[0].capability_note = "跳过实测案例，仅保留静态规则";
    }

    const check = validateSkillIr(ir);
    assert.equal(check.ok, true, `v1.2 IR must validate with 0 errors: ${JSON.stringify(check.errors)}`);
    assert.equal(check.stats.violationScenarios, baseViolations + 1);

    // Invalid mutated_rule_id must fail G5
    const bad = structuredClone(ir);
    bad.flow.scenarios[bad.flow.scenarios.length - 1].mutated_rule_id = "nonexistent-rule-id";
    const badRes = validateSkillIr(bad);
    assert.equal(badRes.ok, false);
    assert.ok(badRes.errors.some((e) => e.gate === "G5" && e.path.includes("mutated_rule_id")));

    const irPath = join(dir, "skill-ir.json");
    const outPath = join(dir, "index.html");
    await writeFile(irPath, JSON.stringify(ir, null, 2), "utf-8");
    await buildSkillHtml({ irPath, outPath });
    const html = await readFile(outPath, "utf-8");
    assert.ok(html.includes('"evidenceTier":"source_verified"') && html.includes('"profile":"compact"'));
    assert.ok(html.includes("sc-pill-violation") && html.includes("whatif-bar") && html.includes("compact-rules-box") && html.includes("__paintFilm"));
  });
});

// M6: trace-parser maps native & tool_use JSONL onto IR nodes and flags gate-bypass writes
test("M6 trace-parser: maps JSONL events to flow nodes, flags missed required nodes & gate bypass", async () => {
  const ir = structuredClone(BASE_IR);
  const trace = [
    JSON.stringify({ ts: "2026-12-23T10:00:00Z", event: "read", file: "SKILL.md" }),
    JSON.stringify({ ts: "2026-12-23T10:00:05Z", type: "tool_use", name: "Write", input: { file_path: "dist/out.html" } }),
    JSON.stringify({ ts: "2026-12-23T10:00:10Z", event: "tool", cmd: "node bin/paintskills.mjs validate ir.json", exit: 1 }),
  ].join("\n");
  const rep = parseTraceToReplay(trace, ir);
  assert.equal(rep.totalEvents, 3);
  assert.ok(rep.matchedEvents >= 2);
  assert.ok(rep.violations.length >= 2, `expected gate-bypass & non-zero exit violations, got ${JSON.stringify(rep.violations)}`);
  assert.ok(rep.missedRequiredNodes.length >= 1, "unvisited required nodes reported");

  await withTmp("trace-build", async (dir) => {
    const irPath = join(dir, "skill-ir.json");
    const tracePath = join(dir, "run.jsonl");
    const outPath = join(dir, "index.html");
    await writeFile(irPath, JSON.stringify(ir), "utf-8");
    await writeFile(tracePath, trace, "utf-8");
    await buildSkillHtml({ irPath, tracePath, outPath });
    const html = await readFile(outPath, "utf-8");
    assert.ok(html.includes('"trace":{"totalEvents":3'), "compiled page embeds parsed trace replay");
  });
});

// M1 + M7: Real headless Chrome/Edge CDP end-to-end test (skips cleanly only if no Chrome/Edge installed)
test("M1 & M7 CDP: audit-page produces 0 failures + Contact Sheet PNG, and record --story emits beat PNGs + timeline.json", async (t) => {
  if (!findChromeBinary() || typeof WebSocket !== "function") {
    t.skip("No local Chrome/Edge binary or Node 22+ global WebSocket available");
    return;
  }
  await withTmp("cdp-v12", async (dir) => {
    const irPath = join(REPO_ROOT, "examples/paintskills/skill-ir.json");
    const outHtml = join(dir, "index.html");
    await buildSkillHtml({ irPath, outPath: outHtml });

    const sheetPath = join(dir, "audit-sheet.png");
    const audit = await auditPage(outHtml, { outSheet: sheetPath, widths: [1280, 740] });
    assert.equal(audit.ok, true, `auditPage failed: ${JSON.stringify(audit.failures)}`);
    assert.ok(audit.metrics.tabsVisited.length >= 4);
    assert.ok(audit.metrics.svgNodes >= 3);
    assert.ok(existsSync(sheetPath), "Contact Sheet PNG written");
    const pngHead = readFileSync(sheetPath).subarray(0, 4);
    assert.deepEqual([...pngHead], [0x89, 0x50, 0x4e, 0x47], "valid PNG header");

    const storyDir = join(dir, "story");
    const rec = await recordPage(outHtml, { storyDir, width: 1280, height: 720 });
    assert.equal(rec.ok, true);
    assert.ok(rec.beats >= 4, `expected >= 4 film beats, got ${rec.beats}`);
    assert.ok(existsSync(join(storyDir, "timeline.json")), "timeline.json written");
    const tl = JSON.parse(readFileSync(join(storyDir, "timeline.json"), "utf-8"));
    assert.equal(tl.beats.length, rec.beats);
  });
});
