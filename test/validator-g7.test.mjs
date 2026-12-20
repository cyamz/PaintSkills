import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readFileSync } from "node:fs";
import { validateSkillIr } from "../src/validator.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");

// The token_cost tier implied by meta.token_budget.full (contract 01 §1.2).
const tierFor = (n) => (n < 2500 ? "light" : n <= 8000 ? "medium" : "heavy");

// The same clean v1.1 IR validator-v11.test.mjs builds: the ui-taste fixture with
// schema_version bumped, archetype + verdict added, every rule given a level.
function makeV11Ir() {
  const ir = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"), "utf-8"));
  ir.schema_version = "1.1";
  ir.meta.archetype = "taste_filter";
  for (const g of ir.catalog) for (const it of g.items) it.level = it.level || "required";
  // The fixture's one prohibition title states a single rule: by ir-extraction.md §5.3 that
  // is a redline with do_dont (G7 b warns on it otherwise).
  for (const g of ir.catalog) for (const it of g.items) {
    if (it.title === "不用 Emoji 当图标") it.level = "redline", it.do_dont = { dont: "拿 Emoji 当界面图标", do: "图标用矢量图标，保持单一强调色秩序" };
  }
  ir.verdict = {
    rigor: { tier: "principles_only", label: "纯原则与硬标准", evidence: "内置禁用清单与硬标准，纯文本无脚本。" },
    token_cost: { tier: tierFor(ir.meta.token_budget.full), label: "入口轻 · 全量偏重", note: "常驻约 420 tok。" },
    setup: { tier: "zero_dep", label: "零依赖", requires: [] },
    highlight: "用禁用清单强制破除 AI 默认审美。",
    caveat: "只适合界面类任务，后台表单不适用。",
    read_only: true,
  };
  return ir;
}

function makeManifest(ir) {
  return { token_budget: ir.meta.token_budget, permissions: ["read_fs"], files: [] };
}

// G7 (a) reports errors and (b)/(c) warnings; the tests name the finding they are about.
const g7 = (res) => [...res.errors, ...res.warnings].filter((x) => x.gate === "G7");
const g7Errors = (res) => res.errors.filter((x) => x.gate === "G7");
const titleWarn = (res, path) => res.warnings.some((x) => x.gate === "G7" && x.path === path);

test("G7 (a): a count in the verdict that disagrees with the catalog fails; the true count passes", () => {
  const ir = makeV11Ir();
  const total = ir.catalog.reduce((acc, g) => acc + g.items.length, 0);
  const red = ir.catalog.reduce((acc, g) => acc + g.items.filter((it) => it.level === "redline").length, 0);
  const req = ir.catalog.reduce((acc, g) => acc + g.items.filter((it) => it.level === "required").length, 0);
  assert.equal(g7Errors(validateSkillIr(ir, { manifest: makeManifest(ir) })).length, 0, "a verdict without counts is silent");

  ir.verdict.rigor.label = `结构化硬标准 · ${total + 1} 条规则`;
  ir.verdict.rigor.evidence = `规则清单共 ${total} 条，其中 ${red + 2} 条红线。`;
  const bad = validateSkillIr(ir, { manifest: makeManifest(ir) });
  const errs = bad.errors.filter((e) => e.gate === "G7");
  assert.equal(errs.length, 2, "one wrong total and one wrong redline count");
  assert.ok(!bad.ok, "a wrong count is an error");
  assert.ok(errs.some((e) => e.path === "$.verdict.rigor.label" && e.message.includes(`${total + 1} 条规则`)));
  assert.ok(errs.some((e) => e.path === "$.verdict.rigor.evidence" && e.message.includes(`${red + 2} 条红线`)));

  ir.verdict.rigor.label = `结构化硬标准 · ${total} 条规矩`;
  ir.verdict.rigor.evidence = `规则册 ${total} 条里 ${red} 条红线、${req} 条必做。`;
  assert.equal(g7Errors(validateSkillIr(ir, { manifest: makeManifest(ir) })).length, 0, "the truth passes in both phrasings");

  // The other order — "红线 N 条" — is checked the same way.
  ir.verdict.rigor.evidence = `规则册共 ${total} 条，红线 ${red} 条、必做 ${req} 条。`;
  assert.equal(g7Errors(validateSkillIr(ir, { manifest: makeManifest(ir) })).length, 0, "the truth passes with the word first");
  ir.verdict.rigor.evidence = `规则册共 ${total} 条，红线 ${red + 1} 条、必做 ${req} 条。`;
  const reversed = validateSkillIr(ir, { manifest: makeManifest(ir) });
  assert.equal(reversed.errors.filter((e) => e.gate === "G7").length, 1, "one wrong count with the word first");
  assert.ok(reversed.errors.some((e) => e.gate === "G7" && e.message.includes(`红线 ${red + 1} 条`)));

  // The total with the word first is checked too, and an ordinal reference is not a count.
  ir.verdict.rigor.evidence = `规则册 ${total} 条，规则 ${total} 条；先读第 3 条建议。`;
  assert.equal(g7Errors(validateSkillIr(ir, { manifest: makeManifest(ir) })).length, 0, "规则 N 条 with the truth, and 第 3 条建议 is not a count");
  ir.verdict.rigor.evidence = `规则册 ${total} 条，规则 ${total + 1} 条。`;
  assert.ok(g7Errors(validateSkillIr(ir, { manifest: makeManifest(ir) })).some((e) => e.message.includes(`规则 ${total + 1} 条`)), "a wrong total with the word first fails");

  // A count of a subset is not the rule book's size: prose outside the verdict is not checked.
  ir.verdict.rigor.evidence = `规则册 ${total} 条里 ${red} 条红线、${req} 条必做。`;
  ir.overview.lead = `入口的 12 条关键规则先读；其中 12 条红线来自另一份文件。`;
  const elsewhere = validateSkillIr(ir, { manifest: makeManifest(ir) });
  assert.ok(!elsewhere.errors.some((e) => e.gate === "G7"), "overview counts are not the verdict's");
});

test("G7 is v1.1 only: a v1.0 file gets no G7 finding", () => {
  const v10 = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"), "utf-8"));
  v10.catalog[0].items[0].title = "绝不手写圆点";
  const res = validateSkillIr(v10, { manifest: makeManifest(v10) });
  assert.equal(g7(res).length, 0);
});

test("G7 (b): a title that is itself a prohibition warns unless the card is a redline", () => {
  const ir = makeV11Ir();
  const it = ir.catalog[0].items[0];
  it.title = "绝不用手写圆点";
  it.level = "required";
  const warn = validateSkillIr(ir, { manifest: makeManifest(ir) }).warnings.find((x) => x.gate === "G7" && x.path === "$.catalog[0].items[0].title");
  assert.ok(warn, "expected a G7 warning at the card's title");
  assert.ok(warn.message.includes("redline"), "the warning points at the level to use");

  it.level = "redline";
  it.do_dont = { dont: "在文字里手打圆点", do: "每个列表项写 bullet: true" };
  assert.ok(!titleWarn(validateSkillIr(ir, { manifest: makeManifest(ir) }), "$.catalog[0].items[0].title"), "a redline with that title is what §5.3 asks for");

  // A procedure keeps its level when its title names the procedure.
  it.level = "required";
  delete it.do_dont;
  it.title = "列表项逐条打开项目符号";
  assert.ok(!titleWarn(validateSkillIr(ir, { manifest: makeManifest(ir) }), "$.catalog[0].items[0].title"));

  // English prohibitions count too, at the start of the title or inside it.
  for (const title of ["Never hand-write a slug", "Keep charts native, never as an image"]) {
    it.title = title;
    assert.ok(titleWarn(validateSkillIr(ir, { manifest: makeManifest(ir) }), "$.catalog[0].items[0].title"), `"${title}" should warn`);
  }

  // A description that merely starts with 不/别 is not a ban: a statement, a noun, an
  // attributive or a condition, a noun phrase ending in 的.
  for (const title of ["不声张的质量底线", "别名表", "不可用接口清单", "不滚动就见 offer", "禁止缩放的视口设置", "简化不许拿走的", "Lottie 四不要", "ThreeJS 五不要"]) {
    it.title = title;
    assert.ok(!titleWarn(validateSkillIr(ir, { manifest: makeManifest(ir) }), "$.catalog[0].items[0].title"), `"${title}" is a description`);
  }
  // … while the same shapes with an action verb right after 不/别 are bans.
  for (const title of ["别用系统默认的字体", "不拿现成图标凑数", "反向时混合速度，不要硬切", "媒体音量不要补间", "切勿跳过扫描", "样册不得改动"]) {
    it.title = title;
    assert.ok(titleWarn(validateSkillIr(ir, { manifest: makeManifest(ir) }), "$.catalog[0].items[0].title"), `"${title}" should warn`);
  }
});

test("G7 (c)/(d): --audit-rules lists hard-rule lines no source_ref cites and cards that cite a one-rule prohibition at another level; it is off by default", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ps-g7-"));
  try {
    const ir = makeV11Ir();
    const cited = new Map();
    let last = 0;
    const add = (ref) => {
      if (!ref || typeof ref.file !== "string" || !Array.isArray(ref.lines) || ref.lines.length !== 2) return;
      if (!cited.has(ref.file)) cited.set(ref.file, new Set());
      const set = cited.get(ref.file);
      for (let n = ref.lines[0]; n <= ref.lines[1]; n++) set.add(n);
      last = Math.max(last, ref.lines[1]);
    };
    ir.flow.nodes.forEach((n) => add(n.source_ref));
    ir.catalog.forEach((g) => g.items.forEach((it) => add(it.source_ref)));
    (ir.presets?.items || []).forEach((p) => add(p?.source_ref));
    assert.ok(cited.has("SKILL.md"), "the fixture cites SKILL.md");

    // Five consecutive uncited lines in a synthetic SKILL.md: a hard rule, a code
    // block holding another, and a table row holding a third.
    const skill = cited.get("SKILL.md");
    let n = last + 2;
    const lines = new Map([[1, "# Demo skill"]]);
    lines.set(n, "NEVER fetch raw files from GitHub manually.");
    lines.set(n + 1, "```");
    lines.set(n + 2, "Don't ship text that overflows its shape.");
    lines.set(n + 3, "```");
    lines.set(n + 4, "| NEVER in a table row |");
    await writeFile(join(dir, "outline.json"), JSON.stringify({
      schema_version: "1.1",
      files: [...cited.keys()].map((file) => ({ file, line_count: last + 40, headings: [] })),
    }), "utf-8");
    await mkdir(join(dir, "fulltext"), { recursive: true });
    await writeFile(join(dir, "fulltext", "SKILL.md.txt"), [...lines].map(([no, text]) => `${no} | ${text}`).join("\n"), "utf-8");

    const off = validateSkillIr(ir, { manifest: makeManifest(ir), evidenceDir: dir });
    assert.ok(!off.warnings.some((x) => x.gate === "G7" && x.message.includes("hard-rule line")), "off by default");

    const on = validateSkillIr(ir, { manifest: makeManifest(ir), evidenceDir: dir, auditRules: true });
    const hit = on.warnings.find((x) => x.gate === "G7" && x.message.includes("hard-rule line"));
    assert.ok(hit, "expected the audit warning");
    assert.ok(hit.message.includes(`SKILL.md:${n}`), "the uncited hard-rule line is named");
    assert.ok(!hit.message.includes(`SKILL.md:${n + 2}`), "a line inside a code block is not a rule");
    assert.ok(!hit.message.includes(`SKILL.md:${n + 4}`), "a table row is not a rule");

    assert.ok(!off.warnings.some((x) => x.gate === "G7" && x.message.includes("one-rule prohibition")), "(d) is off by default too");

    // Citing the line from a redline card silences it.
    const citedIr = makeV11Ir();
    const card = citedIr.catalog[0].items[0];
    card.source_ref = { file: "SKILL.md", lines: [n, n] };
    card.level = "redline";
    card.do_dont = { dont: "手动从 GitHub 拉原始文件", do: "走本地镜像" };
    const silenced = validateSkillIr(citedIr, { manifest: makeManifest(citedIr), evidenceDir: dir, auditRules: true });
    assert.ok(!silenced.warnings.some((x) => x.gate === "G7" && x.message.includes("hard-rule line")));

    // (d) A card that cites a one-rule prohibition is a redline; at any other level it is listed.
    const oneRule = (level) => {
      const ir2 = makeV11Ir();
      const c = ir2.catalog[0].items[0];
      c.source_ref = { file: "SKILL.md", lines: [n, n] };
      c.level = level;
      return validateSkillIr(ir2, { manifest: makeManifest(ir2), evidenceDir: dir, auditRules: true }).warnings.filter((x) => x.gate === "G7" && x.message.includes("one-rule prohibition"));
    };
    assert.equal(oneRule("required").length, 1, "a required card citing a prohibition is listed");
    assert.ok(oneRule("required")[0].message.includes("NEVER fetch raw files"), "the cited words are quoted");
    assert.equal(oneRule("redline").length, 0, "a redline is not listed");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
