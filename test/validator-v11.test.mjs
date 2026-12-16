import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readFile, readFileSync } from "node:fs";
import { validateSkillIr } from "../src/validator.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");

// The token_cost tier implied by meta.token_budget.full (contract 01 §1.2).
const tierFor = (n) => (n < 2500 ? "light" : n <= 8000 ? "medium" : "heavy");

// A clean v1.1 IR derived from the ui-taste example: schema_version bumped,
// archetype + verdict added, everything else untouched.
function makeV11Ir({ archetype = "taste_filter", verdictOverrides = {} } = {}) {
  const ir = JSON.parse(readFileSync(join(REPO_ROOT, "examples/ui-taste/skill-ir.json"), "utf-8"));
  ir.schema_version = "1.1";
  ir.meta.archetype = archetype;
  ir.verdict = {
    rigor: { tier: "principles_only", label: "纯原则与硬标准", evidence: "内置 14 条红线与 38 条规则，纯文本无脚本。" },
    token_cost: { tier: tierFor(ir.meta.token_budget.full), label: "入口轻 · 全量偏重", note: "常驻约 420 tok。" },
    setup: { tier: "zero_dep", label: "零依赖", requires: [] },
    highlight: "用禁用清单强制破除 AI 默认审美。",
    caveat: "只适合界面类任务，后台表单不适用。",
    read_only: true,
    ...verdictOverrides,
  };
  return ir;
}

function makeManifest(ir, overrides = {}) {
  return { token_budget: ir.meta.token_budget, permissions: ["read_fs"], files: [], ...overrides };
}

function v11Case(i, { htmlSrc = `assets/case-${i}.html` } = {}) {
  return {
    id: `case-${i}`,
    kind: "artifact",
    title: `实战案例 ${i}`,
    artifact: { medium: "html", html_src: htmlSrc },
    process_parts: [{ id: "process", label: "执行日志", html_src: `assets/process-${i}.html` }],
  };
}

test("G1: verdict must not lie about setup (permissions vs zero_dep)", () => {
  const ir = makeV11Ir();
  const lying = makeManifest(ir, { permissions: ["read_fs", "exec_script"] });
  const res = validateSkillIr(ir, { manifest: lying });
  const hit = res.errors.find((e) => e.gate === "G1" && e.path === "$.verdict.setup.tier");
  assert.ok(hit, "expected a G1 error at $.verdict.setup.tier");
  assert.ok(hit.message.includes("zero_dep"));

  // Also trips for network / exec_browser / optional_mcp.
  for (const perm of ["network", "exec_browser", "optional_mcp"]) {
    const res2 = validateSkillIr(ir, { manifest: makeManifest(ir, { permissions: [perm] }) });
    assert.ok(res2.errors.some((e) => e.gate === "G1" && e.path === "$.verdict.setup.tier"), `perm ${perm} must break zero_dep`);
  }

  // Consistent claim: exec_script permission + honest local_script tier -> no such error.
  const honest = makeV11Ir({ verdictOverrides: { setup: { tier: "local_script", label: "需本地 Node", requires: ["Node.js 18+"] } } });
  const okRes = validateSkillIr(honest, { manifest: makeManifest(honest, { permissions: ["read_fs", "exec_script"] }) });
  assert.ok(!okRes.errors.some((e) => e.path === "$.verdict.setup.tier"), JSON.stringify(okRes.errors));
});

test("G1: verdict token tier must match meta.token_budget.full", () => {
  const ir = makeV11Ir();
  ir.meta.token_budget = { entry: 400, full: 6000 }; // medium territory
  ir.verdict.token_cost.tier = "heavy"; // lie
  const lying = { token_budget: ir.meta.token_budget, permissions: ["read_fs"], files: [] };
  const res = validateSkillIr(ir, { manifest: lying });
  const hit = res.errors.find((e) => e.gate === "G1" && e.path === "$.verdict.token_cost.tier");
  assert.ok(hit, "expected a G1 error at $.verdict.token_cost.tier");
  assert.ok(hit.message.includes("medium"));

  // Boundaries: 2499 light / 2500 medium / 8000 medium / 8001 heavy.
  for (const [full, tier] of [[2499, "light"], [2500, "medium"], [8000, "medium"], [8001, "heavy"]]) {
    const b = makeV11Ir();
    b.meta.token_budget = { entry: 10, full };
    b.verdict.token_cost.tier = tier;
    const r = validateSkillIr(b, { manifest: makeManifest(b) });
    assert.ok(!r.errors.some((e) => e.path === "$.verdict.token_cost.tier"), `full=${full} should be ${tier}: ${JSON.stringify(r.errors)}`);
  }
});

test("G1: rigor tier without scripts warns, verdict_signals.script_count wins over file roles", () => {
  const boasting = makeV11Ir({ verdictOverrides: { rigor: { tier: "verified_loop", label: "带闭环", evidence: "有脚本核对。" } } });

  // Old manifest: script_count derived from files role === "script" (none here).
  const oldManifest = makeManifest(boasting, { files: [{ path: "SKILL.md", role: "entry", line_count: 100 }] });
  const rWarn = validateSkillIr(boasting, { manifest: oldManifest });
  assert.ok(rWarn.warnings.some((w) => w.gate === "G1" && w.path === "$.verdict.rigor.tier"));

  // New manifest: verdict_signals.script_count = 2 overrides the (empty) file list.
  const newManifest = makeManifest(boasting, { files: [], verdict_signals: { script_count: 2 } });
  const rOk = validateSkillIr(boasting, { manifest: newManifest });
  assert.ok(!rOk.warnings.some((w) => w.gate === "G1" && w.path === "$.verdict.rigor.tier"));

  // exec_browser without scripts is enough for a machine-check claim.
  const browser = makeManifest(boasting, { permissions: ["read_fs", "exec_browser"] });
  assert.ok(!validateSkillIr(boasting, { manifest: browser }).warnings.some((w) => w.path === "$.verdict.rigor.tier"));
});

test("G1: verdict highlight/caveat budget is 42 CJK characters (weightedLen)", () => {
  const atLimit = makeV11Ir({ verdictOverrides: { highlight: "汉".repeat(42) } });
  assert.ok(!validateSkillIr(atLimit).warnings.some((w) => w.path === "$.verdict.highlight"));

  const tooLong = makeV11Ir({ verdictOverrides: { highlight: "汉".repeat(43) } });
  const res = validateSkillIr(tooLong);
  const hit = res.warnings.find((w) => w.gate === "G1" && w.path === "$.verdict.highlight");
  assert.ok(hit, "expected a G1 warning at $.verdict.highlight");
  assert.ok(hit.message.includes("42"));
});

test("G1: v1.1 requires archetype + verdict; enum fields are validated when filled", () => {
  const noArchetype = makeV11Ir();
  delete noArchetype.meta.archetype;
  const r1 = validateSkillIr(noArchetype);
  assert.ok(r1.errors.some((e) => e.gate === "G1" && e.path === "$.meta.archetype"));

  const noVerdict = makeV11Ir();
  delete noVerdict.verdict;
  assert.ok(validateSkillIr(noVerdict).errors.some((e) => e.gate === "G1" && e.path === "$.verdict"));

  const badSub = makeV11Ir({ verdictOverrides: { rigor: { tier: "super_hard", label: "x", evidence: "y" } } });
  assert.ok(validateSkillIr(badSub).errors.some((e) => e.gate === "G1" && e.path === "$.verdict.rigor.tier"));

  const badCategory = makeV11Ir();
  badCategory.meta.category = "fashion";
  assert.ok(validateSkillIr(badCategory).errors.some((e) => e.gate === "G1" && e.path === "$.meta.category"));

  const badSecondary = makeV11Ir();
  badSecondary.meta.secondary_archetypes = ["taste_filter", "taste_filter", "media_gen", "tool_bridge"];
  const r4 = validateSkillIr(badSecondary);
  assert.ok(r4.errors.some((e) => e.path === "$.meta.secondary_archetypes" && e.message.includes("repeat")), "duplicate archetype must fail");
  assert.ok(r4.errors.some((e) => e.path === "$.meta.secondary_archetypes" && e.message.includes("At most 3")), "4 secondary archetypes must fail");

  const badLevel = makeV11Ir();
  badLevel.catalog[0].items[0].level = "mandatory";
  assert.ok(validateSkillIr(badLevel).errors.some((e) => e.gate === "G1" && e.path === "$.catalog[0].items[0].level"));
  const okLevel = makeV11Ir();
  okLevel.catalog[0].items[0].level = "redline";
  assert.ok(!validateSkillIr(okLevel).errors.some((e) => e.path === "$.catalog[0].items[0].level"));
});

test("G1: presets human text goes through the plain-language gate", () => {
  const ir = makeV11Ir({ archetype: "template_pack" });
  ir.presets = {
    kind: "theme_swatches",
    tab_label: "模板图鉴",
    intro: "Please just use one of our beautiful premade themes for your next project.",
    items: [{ id: "t1", name: "瑞士网格", summary: "高反差黑白红网格。", swatches: ["#FFFFFF"] }],
  };
  const res = validateSkillIr(ir);
  const hit = res.errors.find((e) => e.gate === "G1" && e.path === "$.presets.intro");
  assert.ok(hit, "expected a G1 plain-language error at $.presets.intro");
  assert.ok(hit.message.includes("Untranslated English sentence"));

  const translated = makeV11Ir({ archetype: "template_pack" });
  translated.presets = { ...ir.presets, intro: "内置 10 套开箱即用的视觉主题，点选可复制触发指令。" };
  assert.equal(validateSkillIr(translated).errors.filter((e) => e.path.startsWith("$.presets")).length, 0);
});

test("G3: template_pack / skill_suite require a non-empty presets catalogue", () => {
  for (const archetype of ["template_pack", "skill_suite"]) {
    const missing = makeV11Ir({ archetype });
    const rMiss = validateSkillIr(missing);
    const hitMiss = rMiss.errors.find((e) => e.gate === "G3" && e.path === "$.presets");
    assert.ok(hitMiss, `${archetype} without presets must fail G3`);
    assert.ok(hitMiss.message.includes(archetype));

    const empty = makeV11Ir({ archetype });
    empty.presets = { kind: "theme_swatches", items: [] };
    assert.ok(validateSkillIr(empty).errors.some((e) => e.gate === "G3" && e.path === "$.presets"));

    const filled = makeV11Ir({ archetype });
    filled.presets = {
      kind: "theme_swatches",
      items: [{ id: "t1", name: "主题一", summary: "一句话摘要。", swatches: ["#0F172A", "#EA580C"] }],
    };
    assert.equal(validateSkillIr(filled).errors.filter((e) => e.gate === "G3").length, 0, JSON.stringify(validateSkillIr(filled).errors));
  }

  // Other archetypes stay optional.
  const taste = makeV11Ir({ archetype: "taste_filter" });
  assert.equal(validateSkillIr(taste).errors.filter((e) => e.gate === "G3" && e.path === "$.presets").length, 0);
});

test("G3: presets item required fields, per-kind fields, unique ids and HEX colours", () => {
  const mk = () => {
    const ir = makeV11Ir({ archetype: "template_pack" });
    ir.presets = { kind: "theme_swatches", items: [{ id: "t1", name: "主题一", summary: "摘要。", swatches: ["#0F172A"] }] };
    return ir;
  };

  let ir = mk();
  delete ir.presets.items[0].summary;
  assert.ok(validateSkillIr(ir).errors.some((e) => e.gate === "G3" && e.path === "$.presets.items[0].summary"));

  ir = mk();
  delete ir.presets.items[0].swatches; // theme_swatches needs swatches or preview_tokens
  assert.ok(validateSkillIr(ir).errors.some((e) => e.gate === "G3" && e.message.includes("preview_tokens")));

  ir = mk();
  ir.presets.items[0].swatches = ["#0F172A", "orange"];
  assert.ok(validateSkillIr(ir).errors.some((e) => e.gate === "G3" && e.path === "$.presets.items[0].swatches[1]"));

  ir = mk();
  ir.presets.items[0].preview_tokens = { bg: "#FFF", accent: "#GGGGGG" };
  assert.ok(validateSkillIr(ir).errors.some((e) => e.gate === "G3" && e.path === "$.presets.items[0].preview_tokens.accent"));

  ir = mk();
  ir.presets.items.push({ id: "t1", name: "重复", summary: "重复 id。", swatches: ["#000000"] });
  assert.ok(validateSkillIr(ir).errors.some((e) => e.gate === "G3" && e.path === "$.presets.items[1].id" && e.message.includes("Duplicate")));

  // subskill_matrix needs command or summary.
  ir = mk();
  ir.presets = { kind: "subskill_matrix", items: [{ id: "s1", name: "评审", summary: "跑一次评审。" }] };
  assert.equal(validateSkillIr(ir).errors.filter((e) => e.gate === "G3").length, 0);

  // layout_wireframe needs thumb or wireframe.
  ir = mk();
  ir.presets = { kind: "layout_wireframe", items: [{ id: "w1", name: "海报", summary: "中线海报。" }] };
  assert.ok(validateSkillIr(ir).errors.some((e) => e.gate === "G3" && e.message.includes("wireframe")));
  ir.presets.items[0].wireframe = "poster_center";
  assert.equal(validateSkillIr(ir).errors.filter((e) => e.gate === "G3").length, 0);
});

test("G6: external assets mode lifts the 3-case cap, inline still blocks the 4th case", () => {
  const ir = makeV11Ir();
  const external = {
    schema_version: "1.1",
    title: "多案例实战",
    direction_choice: "default",
    assets_mode: "external",
    hero_preview: { case_id: "case-1", thumb: "assets/hero-preview.png" },
    cases: [1, 2, 3, 4].map((i) => v11Case(i)),
  };
  const rExt = validateSkillIr(ir, { liveCase: external });
  assert.equal(rExt.errors.filter((e) => e.gate === "G6").length, 0, JSON.stringify(rExt.errors.filter((e) => e.gate === "G6")));

  const inline = { ...external, assets_mode: undefined };
  delete inline.assets_mode;
  const rInline = validateSkillIr(ir, { liveCase: inline });
  const hit = rInline.errors.find((e) => e.gate === "G6" && e.message.includes("Too many real cases (4)"));
  assert.ok(hit, "inline mode must still cap cases at 3");
});

test("G6: v1.1 case structure (id/kind/title unique) and unsafe asset paths fail", () => {
  const ir = makeV11Ir();
  const badCase = {
    schema_version: "1.1",
    direction_choice: "default",
    cases: [
      { kind: "artifact", title: "缺 id" }, // no id
      v11Case(2),
      { ...v11Case(2) }, // duplicate id
      { id: "case-4", kind: "hologram", title: "坏 kind" }, // invalid kind
      { id: "case-5", kind: "artifact", title: "" }, // empty title
    ],
  };
  const res = validateSkillIr(ir, { liveCase: badCase });
  assert.ok(res.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[0].id"));
  assert.ok(res.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[2].id" && e.message.includes("Duplicate")));
  assert.ok(res.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[3].kind"));
  assert.ok(res.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[4].title"));

  // Unsafe paths in external-mode asset references.
  const mkLive = (htmlSrc, images) => ({
    schema_version: "1.1",
    direction_choice: "default",
    assets_mode: "external",
    cases: [{ id: "c1", kind: "artifact", title: "成品", artifact: { medium: "html", html_src: htmlSrc, images } }],
  });
  for (const bad of ["assets/../secret.html", "https://cdn.example.com/x.html", "//cdn.example.com/x.html", "C:\\evil.html", "/abs/path.html"]) {
    const res2 = validateSkillIr(ir, { liveCase: mkLive(bad, []) });
    const hit = res2.errors.find((e) => e.gate === "G6" && e.path === "liveCase.cases[0].artifact.html_src");
    assert.ok(hit, `path "${bad}" must be rejected`);
  }
  const urlImages = validateSkillIr(ir, { liveCase: mkLive("assets/ok.html", ["https://evil.com/pic.png"]) });
  assert.ok(urlImages.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[0].artifact.images[0]"));

  // Safe relative paths pass, and video/slides/files/process_parts are checked too.
  const good = {
    schema_version: "1.1",
    direction_choice: "default",
    assets_mode: "external",
    cases: [{
      id: "c1",
      kind: "artifact",
      title: "成品",
      artifact: { medium: "html", html_src: "assets/case.html", video: "assets/demo.mp4", slides: ["assets/s1.png"], files: [{ href: "assets/deck.pptx", label: "下载" }] },
      process_parts: [{ id: "p", label: "日志", html_src: "assets/process.html" }],
    }],
  };
  assert.equal(validateSkillIr(ir, { liveCase: good }).errors.filter((e) => e.gate === "G6").length, 0);
});

test("G6: v1.1 element structures (findings/metrics/dialogue/terminal) are enforced", () => {
  const ir = makeV11Ir();
  const live = {
    schema_version: "1.1",
    direction_choice: "default",
    cases: [{
      id: "c1",
      kind: "critique_report",
      title: "诊断",
      findings: [{ severity: "P0", title: "没有 id 的诊断" }, { id: "1", severity: "P9" }],
      metrics_table: [{ metric: "对比度", before: "2.31" }],
      prompt_breakdown: [{ kind: "user_input", text: "x" }],
      dialogue_turns: [{ role: "robot", text: "x" }],
      terminal_trace: [{ exit_code: 0 }],
      baseline: { markers: [{ x: 1, y: 2 }] },
      process_parts: [{ id: "p" }],
    }],
  };
  const res = validateSkillIr(ir, { liveCase: live });
  assert.ok(res.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[0].findings[0].id"));
  assert.ok(res.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[0].findings[1].severity"));
  assert.ok(res.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[0].metrics_table[0].after"));
  assert.ok(res.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[0].prompt_breakdown[0].kind"));
  assert.ok(res.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[0].dialogue_turns[0].role"));
  assert.ok(res.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[0].terminal_trace[0].cmd"));
  assert.ok(res.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[0].baseline.markers[0].finding"));
  assert.ok(res.errors.some((e) => e.gate === "G6" && e.path === "liveCase.cases[0].process_parts[0].label"));
});

test("G6: isolated_html stays script-free for v1.1 artifact and baseline; inline bloat + log leakage warn", () => {
  const ir = makeV11Ir();
  const base = {
    schema_version: "1.1",
    direction_choice: "default",
    cases: [{ id: "c1", kind: "before_after", title: "对比", artifact: { medium: "html", html: "<p>成品</p>" }, baseline: { isolated_html: "<p>基线</p>" } }],
  };

  const scripted = JSON.parse(JSON.stringify(base));
  scripted.cases[0].artifact.isolated_html = "<p>ok</p><script>alert(1)</script>";
  assert.ok(validateSkillIr(ir, { liveCase: scripted }).errors.some((e) => e.gate === "G6" && e.message.includes("<script>")));

  const baselineScripted = JSON.parse(JSON.stringify(base));
  baselineScripted.cases[0].baseline.isolated_html = "<div onclick=\"x()\">y</div>";
  assert.ok(validateSkillIr(ir, { liveCase: baselineScripted }).errors.some((e) => e.gate === "G6" && e.message.includes("event handler")));

  // Inline deliverable: base64 font warns.
  const fonted = JSON.parse(JSON.stringify(base));
  fonted.cases[0].artifact.html = "<style>@font-face{src:url(data:font/woff2;base64,AAAA)}</style>";
  assert.ok(validateSkillIr(ir, { liveCase: fonted }).warnings.some((w) => w.gate === "G6" && w.message.includes("base64 font")));

  // Old process-report markers inside the deliverable warn (move to process_parts).
  const leaked = JSON.parse(JSON.stringify(base));
  leaked.cases[0].artifact.html = '<div class="basis-bar">CASE · demo · 01 Setup</div>';
  const leakedRes = validateSkillIr(ir, { liveCase: leaked });
  const leakWarn = leakedRes.warnings.find((w) => w.gate === "G6" && w.message.includes("process-report markers"));
  assert.ok(leakWarn, "expected an old-report-marker warning");
  assert.ok(leakedRes.errors.filter((e) => e.gate === "G6").length === 0, "log leakage is a warning, not an error");
});

test("G2: outline.json line bounds and heading/quote verification via --evidence", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ps-evidence-"));
  try {
    const outline = {
      schema_version: "1.1",
      files: [
        { file: "SKILL.md", line_count: 200, headings: [] },
        { file: "reference/new-work.md", line_count: 240, headings: [{ level: 2, text: "新作品的做法", line_start: 5, line_end: 30 }] },
      ],
      unsupported: [],
    };
    await mkdir(join(dir, "fulltext"), { recursive: true });
    await writeFile(join(dir, "outline.json"), JSON.stringify(outline), "utf-8");
    const numbered = Array.from({ length: 240 }, (_, i) => `${String(i + 1).padStart(3, " ")} | ${i === 4 ? "## 新作品的做法" : `第 ${i + 1} 行内容`}`).join("\n");
    await writeFile(join(dir, "fulltext", "reference__new-work.md.txt"), numbered, "utf-8");

    const ir = makeV11Ir();

    // Out-of-bounds range -> FAIL (G2).
    const over = makeV11Ir();
    over.catalog[0].items[0].source_ref = { file: "SKILL.md", lines: [10, 99999] };
    const rOver = validateSkillIr(over, { evidenceDir: dir });
    const hit = rOver.errors.find((e) => e.gate === "G2" && e.path === "$.catalog[0].items[0].source_ref.lines");
    assert.ok(hit, "expected a G2 out-of-bounds error");
    assert.ok(hit.message.includes("200 lines"));

    // In-bounds single line and a correct heading -> clean pass.
    const ok = makeV11Ir();
    ok.catalog[0].items[0].source_ref = { file: "SKILL.md", lines: [5, 5] };
    const okNode = ok.flow.nodes.find((n) => n.id === "n_img");
    okNode.source_ref = { file: "reference/new-work.md", lines: [5, 30], heading: "新作品的做法", quote: "## 新作品的做法" };
    const rOk = validateSkillIr(ok, { evidenceDir: dir });
    assert.equal(rOk.ok, true, JSON.stringify(rOk.errors));

    // Wrong heading -> FAIL (G2) when full text is available.
    const wrongHeading = makeV11Ir();
    wrongHeading.flow.nodes.find((n) => n.id === "n_img").source_ref = { file: "reference/new-work.md", lines: [5, 30], heading: "不存在的标题" };
    const rWrong = validateSkillIr(wrongHeading, { evidenceDir: dir });
    assert.ok(rWrong.errors.some((e) => e.gate === "G2" && e.path === "$.flow.nodes[3].source_ref.heading"));

    // Malformed lines -> FAIL (G2).
    const malformed = makeV11Ir();
    malformed.catalog[0].items[0].source_ref = { file: "SKILL.md", lines: [5] };
    assert.ok(validateSkillIr(malformed, { evidenceDir: dir }).errors.some((e) => e.gate === "G2" && e.message.includes("[start, end]")));

    // Without full text, a heading mismatch inside outline range is only a warning.
    const noFulltextDir = await mkdtemp(join(tmpdir(), "ps-evidence2-"));
    try {
      await writeFile(join(noFulltextDir, "outline.json"), JSON.stringify(outline), "utf-8");
      const softWrong = makeV11Ir();
      softWrong.flow.nodes.find((n) => n.id === "n_img").source_ref = { file: "reference/new-work.md", lines: [5, 30], heading: "不存在的标题" };
      const rSoft = validateSkillIr(softWrong, { evidenceDir: noFulltextDir });
      assert.ok(rSoft.warnings.some((w) => w.gate === "G2" && w.path === "$.flow.nodes[3].source_ref.heading"));
      assert.ok(!rSoft.errors.some((e) => e.gate === "G2" && e.path.includes("heading")));
    } finally {
      await rm(noFulltextDir, { recursive: true, force: true });
    }

    // No evidenceDir -> no evidence checks at all.
    const rNone = validateSkillIr(over);
    assert.ok(!rNone.errors.some((e) => e.gate === "G2" && e.path.includes("source_ref.lines")));

    // evidenceDir without outline.json is silently ignored.
    const emptyDir = await mkdtemp(join(tmpdir(), "ps-evidence3-"));
    try {
      const rEmpty = validateSkillIr(over, { evidenceDir: emptyDir });
      assert.ok(!rEmpty.errors.some((e) => e.gate === "G2" && e.path.includes("source_ref.lines")));
    } finally {
      await rm(emptyDir, { recursive: true, force: true });
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("G3: coverage.json unclosed level-2 headings warn until cited or disclosed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ps-coverage-"));
  try {
    const coverage = {
      schema_version: "1.1",
      files: [],
      headings: [
        { file: "reference/new-work.md", level: 2, text: "被遗忘的小节", line_start: 200, line_end: 230, covered: false, covered_by: [] },
        { file: "reference/new-work.md", level: 2, text: "MCP 模拟说明", line_start: 90, line_end: 120, covered: false, covered_by: [] },
      ],
      summary: { files_total: 1, headings_total: 2 },
    };
    await writeFile(join(dir, "coverage.json"), JSON.stringify(coverage), "utf-8");

    const ir = makeV11Ir();
    const res = validateSkillIr(ir, { evidenceDir: dir });
    const hit = res.warnings.find((w) => w.gate === "G3" && w.message.includes("被遗忘的小节"));
    assert.ok(hit, "expected a G3 coverage warning");
    assert.ok(hit.message.includes("reference/new-work.md:200"));
    // The heading that disclosure mentions never warns.
    ir.disclosure.omitted_interactive_demos.push({ item: "MCP 模拟说明", where_documented: "标签页 ③" });
    const res2 = validateSkillIr(ir, { evidenceDir: dir });
    assert.ok(!res2.warnings.some((w) => w.gate === "G3" && w.message.includes("MCP 模拟说明")));

    // Cite the forgotten section with an intersecting source_ref -> warning disappears.
    const cited = makeV11Ir();
    cited.catalog[0].items[0].source_ref = { file: "reference/new-work.md", lines: [200, 210] };
    const rCited = validateSkillIr(cited, { evidenceDir: dir });
    assert.ok(!rCited.warnings.some((w) => w.gate === "G3" && w.message.includes("被遗忘的小节")));

    // No coverage.json / no evidenceDir -> no coverage warnings.
    const rNoCoverage = validateSkillIr(ir);
    assert.ok(!rNoCoverage.warnings.some((w) => w.gate === "G3" && w.message.includes("Uncovered section")));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("v1.0 compatibility: an untouched v1.0 IR only gets upgrade warnings, never errors", () => {
  const ir = JSON.parse(readFileSync(join(REPO_ROOT, "examples/ui-taste/skill-ir.json"), "utf-8"));
  const res = validateSkillIr(ir);
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.errors.length, 0);
  for (const field of ["meta.archetype", "verdict", "presets"]) {
    assert.ok(res.warnings.some((w) => w.gate === "G1" && w.path === `$.${field}`), `expected an upgrade warning for ${field}`);
  }
  // And a v1.0 live case with subtabs keeps validating through the same gate.
  const live = JSON.parse(readFileSync(join(REPO_ROOT, "examples/ui-taste/live-case.json"), "utf-8"));
  assert.equal(validateSkillIr(ir, { liveCase: live }).ok, true);
});
