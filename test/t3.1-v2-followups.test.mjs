import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readFileSync } from "node:fs";
import { validateSkillIr } from "../src/validator.mjs";
import { generateCardSvg } from "../src/card-svg.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");

// The token_cost tier implied by meta.token_budget.full (contract 01 §1.2).
const tierFor = (n) => (n < 2500 ? "light" : n <= 8000 ? "medium" : "heavy");

// A clean v1.1 IR derived from the ui-taste example, same base as test/validator-v11.test.mjs.
function makeV11Ir() {
  const ir = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"), "utf-8"));
  ir.schema_version = "1.1";
  ir.meta.archetype = "taste_filter";
  // v1.0 items only carry the legacy `severity`; a v1.1 rule needs a level (T3.1-V4).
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

// ---- G2: source_ref.quote as a verbatim excerpt inside the declared lines ----

// The fake source document the evidence package points at (1-based line numbers).
const SOURCE_LINES = [
  "# 示例文档",
  "",
  "设计的第一原则是保持克制，避免无意义的装饰。",
  "视觉层级应该引导用户的注意力流向最重要的元素。",
  "留白不是浪费空间，  而是给内容呼吸的余地。", // two spaces inside, on purpose
  "空白本身也是一种语言，注意力的锚点。",
  "对比创造焦点，统一支撑整体感。",
];

// outline.json + fulltext/<file>.txt (numbered lines, right-aligned line numbers).
// dropLine: a 1-based line number to omit from the full text (outline still counts it).
async function writeEvidenceDir({ dropLine = null } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "ps-quote-"));
  const outline = {
    schema_version: "1.1",
    files: [{ file: "reference/quote-check.md", line_count: SOURCE_LINES.length, headings: [] }],
    unsupported: [],
  };
  await mkdir(join(dir, "fulltext"), { recursive: true });
  await writeFile(join(dir, "outline.json"), JSON.stringify(outline), "utf-8");
  const numbered = SOURCE_LINES
    .map((line, i) => `${String(i + 1).padStart(4, " ")} | ${line}`)
    .filter((_, i) => i !== dropLine - 1)
    .join("\n");
  await writeFile(join(dir, "fulltext", "reference__quote-check.md.txt"), numbered, "utf-8");
  return dir;
}

function irWithQuote(quote, lines = [3, 7]) {
  const ir = makeV11Ir();
  ir.catalog[0].items[0].source_ref = { file: "reference/quote-check.md", lines, quote };
  return ir;
}

const QUOTE_PATH = "$.catalog[0].items[0].source_ref.quote";

test("G2: source_ref.quote accepts a verbatim excerpt inside the declared lines", async () => {
  const dir = await writeEvidenceDir();
  try {
    const validate = (quote, lines) => validateSkillIr(irWithQuote(quote, lines), { evidenceDir: dir });

    // Whole-line quotes (the previously accepted shape) still pass: single line...
    let res = validate(SOURCE_LINES[2], [3, 7]);
    assert.equal(res.ok, true, JSON.stringify(res.errors));
    // ...and a run of whole lines.
    res = validate(`${SOURCE_LINES[3]}\n${SOURCE_LINES[4]}`, [3, 7]);
    assert.equal(res.ok, true, JSON.stringify(res.errors));

    // The exact content of the range's last line passes too (pins the inclusive end).
    res = validate(SOURCE_LINES[6], [3, 7]);
    assert.equal(res.ok, true, JSON.stringify(res.errors));

    // A short excerpt from the middle of one line now passes too (the gap this fixes).
    res = validate("保持克制，避免无意义", [3, 7]);
    assert.equal(res.ok, true, JSON.stringify(res.errors));

    // A contiguous excerpt spanning a line break passes.
    res = validate("避免无意义的装饰。\n视觉层级应该", [3, 7]);
    assert.equal(res.ok, true, JSON.stringify(res.errors));

    // Whitespace-only differences (space runs, tabs) normalize away.
    res = validate("留白不是浪费空间， 而是给内容呼吸的余地。", [3, 7]);
    assert.equal(res.ok, true, JSON.stringify(res.errors));
    res = validate("留白不是浪费空间，\t而是给内容呼吸的余地。", [3, 7]);
    assert.equal(res.ok, true, JSON.stringify(res.errors));

    // An empty (whitespace-only) quote stays vacuously fine.
    res = validate("  \n\t ", [3, 7]);
    assert.equal(res.ok, true, JSON.stringify(res.errors));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("G2: source_ref.quote still rejects reworded, non-contiguous or out-of-range excerpts", async () => {
  const dir = await writeEvidenceDir();
  try {
    const validate = (quote, lines) => validateSkillIr(irWithQuote(quote, lines), { evidenceDir: dir });

    // One changed word: no longer verbatim -> exactly one G2 error at the quote path.
    let res = validate("保持克制，避免无意义的缀饰", [3, 7]);
    assert.equal(res.errors.length, 1, JSON.stringify(res.errors));
    assert.equal(res.errors[0].gate, "G2");
    assert.equal(res.errors[0].path, QUOTE_PATH);
    assert.ok(res.errors[0].message.includes("Declared quote not found verbatim"));

    // Two real fragments glued together across unrelated lines.
    res = validate(`${SOURCE_LINES[2]}${SOURCE_LINES[6]}`, [3, 7]);
    assert.ok(res.errors.some((e) => e.gate === "G2" && e.path === QUOTE_PATH), JSON.stringify(res.errors));

    // Verbatim text that exists only outside the declared range is still rejected.
    res = validate(SOURCE_LINES[0], [3, 7]);
    assert.ok(res.errors.some((e) => e.gate === "G2" && e.path === QUOTE_PATH), JSON.stringify(res.errors));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("G2: a quote bridging a line missing from the full text fails", async () => {
  // Line 5 exists per outline.json but was never recorded in the full text.
  const dir = await writeEvidenceDir({ dropLine: 5 });
  try {
    const validate = (quote, lines) => validateSkillIr(irWithQuote(quote, lines), { evidenceDir: dir });

    // The excerpt spanning the dropped line must not silently pass as "contiguous".
    let res = validate(`${SOURCE_LINES[4]}\n${SOURCE_LINES[5]}`, [3, 7]);
    assert.equal(res.errors.length, 1, JSON.stringify(res.errors));
    assert.equal(res.errors[0].gate, "G2");
    assert.equal(res.errors[0].path, QUOTE_PATH);
    assert.ok(res.errors[0].message.includes("Declared quote not found verbatim"));

    // Both halves exist and only the dropped line sits between them: gluing them must still
    // fail. (This is what the missing-line sentinel is for; an empty-string fallback passes it.)
    res = validate(`${SOURCE_LINES[3]}\n${SOURCE_LINES[5]}`, [3, 7]);
    assert.equal(res.errors.length, 1, JSON.stringify(res.errors));
    assert.equal(res.errors[0].gate, "G2");
    assert.equal(res.errors[0].path, QUOTE_PATH);

    // A quote that stays clear of the dropped line still passes.
    res = validate(SOURCE_LINES[2], [3, 7]);
    assert.equal(res.ok, true, JSON.stringify(res.errors));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ---- Card header: title / id badge / right-hand stats boxes ----

// Left edge of the TOKENS stats box group (translate(880, 22) in src/card-svg.mjs).
const STATS_LEFT = 880;

// Same per-character width estimate as src/card-svg.mjs charWidth()/textWidth().
const widthOf = (str, fontSize) => {
  let w = 0;
  for (const ch of String(str)) {
    const cp = ch.codePointAt(0);
    if (cp >= 0x1f000 || (cp >= 0x2600 && cp <= 0x27bf)) w += fontSize * 1.25; // emoji
    else if (cp > 0x2e7f) w += fontSize; // full-width CJK / punctuation
    else if (cp >= 0x41 && cp <= 0x5a) w += fontSize * 0.72; // A-Z
    else w += fontSize * 0.6;
  }
  return w;
};

function cardWithName(name, slugOverride) {
  const ir = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"), "utf-8"));
  ir.meta.name = name;
  if (slugOverride !== undefined) ir.meta.slug = slugOverride;
  return generateCardSvg(ir);
}

const titleIn = (svg) => svg.match(/<text x="76" y="40"[^>]*>([^<]*)<\/text>/)[1];
const badgeTextIn = (svg) => svg.match(/<text x="[0-9.]+" y="37"[^>]*>([^<]*)<\/text>/)[1];
const badgeRectIn = (svg) => {
  const m = svg.match(/<rect x="([0-9.]+)" y="21" width="([0-9.]+)" height="24" rx="5"/);
  return { x: Number(m[1]), w: Number(m[2]) };
};

test("Card header: a short CJK name stays verbatim and the badge sits right after it", () => {
  const svg = cardWithName("图标设计");
  assert.equal(titleIn(svg), "图标设计");
  const b = badgeRectIn(svg);
  assert.ok(b.x >= 76 + widthOf("图标设计", 20) + 10, `badge x ${b.x} must clear the title`);
  assert.ok(b.x + b.w <= STATS_LEFT - 12, `badge runs into the stats boxes: ${b.x + b.w}`);
});

test("Card header: a 12-CJK-char name is kept whole and stays clear of the stats boxes", () => {
  // 76 + 12*20 + 10 + badge (<= textWidth of a 20-char slug + padding) stays well below
  // 880 - 12, so the brief's non-overlap clause holds and no ellipsis is needed.
  const name = "高端视觉设计守则完全指南";
  const svg = cardWithName(name);
  assert.equal(titleIn(svg), name);
  const b = badgeRectIn(svg);
  assert.ok(b.x >= 76 + widthOf(name, 20) + 10, `badge x ${b.x} must clear the title`);
  assert.ok(b.x + b.w <= STATS_LEFT - 12, `badge runs into the stats boxes: ${b.x + b.w}`);
});

test("Card header: a 40-ASCII-char name is kept whole and stays clear of the stats boxes", () => {
  const svg = cardWithName("A".repeat(40));
  assert.equal(titleIn(svg), "A".repeat(40));
  const b = badgeRectIn(svg);
  assert.ok(b.x + b.w <= STATS_LEFT - 12, `badge runs into the stats boxes: ${b.x + b.w}`);
});

test("Card header: a 60-uppercase-letter name is truncated and stays clear of the stats boxes", () => {
  // Uppercase letters estimate wider (0.72 em), so 60 of them overflow and get truncated.
  const svg = cardWithName("A".repeat(60));
  const title = titleIn(svg);
  assert.notEqual(title, "A".repeat(60));
  assert.ok(title.endsWith("…"), `truncated title must end with an ellipsis: ${title}`);
  const b = badgeRectIn(svg);
  assert.ok(b.x >= 76 + widthOf(title, 20) + 10, `badge x ${b.x} must clear the truncated title`);
  assert.ok(b.x + b.w <= STATS_LEFT - 12, `badge runs into the stats boxes: ${b.x + b.w}`);
});

test("Card header: an over-long name is truncated with an ellipsis and nothing overlaps", () => {
  const name = "端".repeat(40);
  const svg = cardWithName(name);
  const title = titleIn(svg);
  assert.notEqual(title, name);
  assert.ok(title.endsWith("…"), `truncated title must end with an ellipsis: ${title}`);
  const b = badgeRectIn(svg);
  assert.ok(b.x >= 76 + widthOf(title, 20) + 10, `badge x ${b.x} must clear the truncated title`);
  assert.ok(b.x + b.w <= STATS_LEFT - 12, `badge runs into the stats boxes: ${b.x + b.w}`);
});

test("Card header: empty name still shows Skill; empty slug still falls back to meta.id", () => {
  let svg = cardWithName("");
  assert.equal(titleIn(svg), "Skill");
  svg = cardWithName("图标设计", "");
  assert.equal(badgeTextIn(svg), "ui-taste");
});

test("Card header: hostile name text is escaped in the title and aria-label keeps the full name", () => {
  // Short name: title text and aria-label both carry the escaped, untruncated name.
  const svg = cardWithName("设计&<审美");
  assert.ok(titleIn(svg).includes("&amp;&lt;"), `title must escape & and <: ${titleIn(svg)}`);
  assert.ok(svg.includes(`aria-label="${"设计&amp;&lt;审美"}"`), "aria-label must carry the full escaped name");

  // Long name: the visible title truncates away the hostile tail, but aria-label
  // must still carry the complete name, not the truncated one.
  const long = `${"端".repeat(40)} & <长`;
  const longSvg = cardWithName(long);
  assert.ok(titleIn(longSvg).endsWith("…"), "long name must be truncated in the title text");
  assert.ok(longSvg.includes(`aria-label="${"端".repeat(40)} &amp; &lt;长"`), "aria-label must keep the full name even when the title truncates");
});

// ---- Regression: the nine shipped samples (5 v1.0 fixtures + 4 t3.1 prototypes) ----

test("Regression: all nine shipped sample IRs validate clean (no manifest) and render a card", async () => {
  const names = [
    ...(await readdir(join(REPO_ROOT, "test/fixtures/v1.0"), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => `v1.0/${d.name}`),
    ...(await readdir(join(REPO_ROOT, "test/fixtures/t3.1/skills"), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => `t3.1/skills/${d.name}`),
  ].sort();
  assert.deepEqual(names, [
    "t3.1/skills/frontend-design",
    "t3.1/skills/high-end-visual-design",
    "t3.1/skills/icon-design-pro",
    "t3.1/skills/paintskills",
    "v1.0/brand-discovery",
    "v1.0/design-taste-frontend",
    "v1.0/paintskills",
    "v1.0/ui-taste",
    "v1.0/web-design-guidelines",
  ], `expected the nine shipped samples, got ${names.join(", ")}`);
  for (const name of names) {
    const ir = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures", name, "skill-ir.json"), "utf-8"));
    const res = validateSkillIr(ir);
    assert.equal(res.errors.length, 0, `${name}: ${JSON.stringify(res.errors)}`);
    const svg = generateCardSvg(ir);
    assert.ok(svg.includes("<svg"), `${name}: card svg must render`);
  }
});
