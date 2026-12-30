import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { validateSkillIr, ENUMS, IR_FIELDS } from "../src/validator.mjs";

// T3.1: the Skill's documentation and the engine must say the same thing. A model that has only
// read skill/ wrote forty-odd wrong field shapes into every IR while `validate` stayed green,
// because the shapes lived only in the renderer. These tests pin the field reference
// (skill/references/ir-fields.md) to the validator both ways, and keep the four bootstrap
// samples (test/fixtures/t3.1) validating and building exactly as the Skill documents.

const REPO_ROOT = resolve(import.meta.dirname, "..");
const SKILL_DIR = join(REPO_ROOT, "skill");
const FIXTURE_DIR = join(REPO_ROOT, "test", "fixtures", "t3.1");

// Line endings differ between a fresh checkout and this working tree (core.autocrlf).
const readText = (file) => readFileSync(file, "utf-8").replace(/\r\n/g, "\n");
const FIELDS_MD = readText(join(SKILL_DIR, "references", "ir-fields.md"));
const LIVE_CASE_MD = readText(join(SKILL_DIR, "references", "live-case-guide.md"));
const SKILL_MD = readText(join(SKILL_DIR, "SKILL.md"));

// ---- markdown table reader: a table is a `|` line, a `|---|` line, then `|` rows ----
const cells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
function parseTables(text) {
  const out = [];
  const lines = text.split("\n");
  let heading = "";
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^(#{2,4})\s+(.*)$/);
    if (h) heading = h[2].trim();
    if (/^\|/.test(lines[i]) && i + 1 < lines.length && /^\|\s*:?-{2,}/.test(lines[i + 1])) {
      const header = cells(lines[i]);
      const rows = [];
      let j = i + 2;
      for (; j < lines.length && /^\|/.test(lines[j]); j++) rows.push(cells(lines[j]));
      out.push({ heading, header, rows });
      i = j - 1;
    }
  }
  return out;
}
// A section is named by its first backticked token (`overview.how_to_use`), or by its title.
const sectionKey = (heading) => (heading.match(/`([^`]+)`/)?.[1] || heading.replace(/^\d+(\.\d+)*\.?\s+/, "")).trim();
const ticked = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
const sorted = (a) => [...a].sort();

// Objects the validator deliberately does not check for unknown fields; their allowed keys are
// pinned here instead, so the reference is complete for them too.
const PINNED_FIELDS = {
  "Top level": ["schema_version", "theme_default", "meta", "verdict", "overview", "flow", "catalog", "glossary", "env_toggles", "presets", "disclosure", "audit", "related", "forks", "variants", "i18n", "doc", "design_guide"],
  meta: ["id", "name", "archetype", "secondary_archetypes", "domain", "category", "nested_under", "profile", "stars", "source_fingerprint", "token_budget", "permissions", "tagline", "slug", "install", "url", "gh", "tags", "skill_file", "design_id", "summary", "owner", "group", "tier", "installs", "installs_text", "labels", "source", "snapshot_date", "repo_url"],
  flow: ["topology", "mascot", "nodes", "edges", "scenarios"],
  audit: ["files"],
  "audit.files[]": ["path", "role", "bytes", "tokens", "line_count"],
  related: ["id", "name", "note", "href"],
  i18n: ["languages", "default", "labels", "locales"],
};

// Compares every `| Field | … |` table with the keys allowed for that object. Returns the
// problems, so the same logic can prove it catches a drift.
function fieldTableProblems(markdown) {
  const problems = [];
  const seen = new Set();
  for (const t of parseTables(markdown).filter((x) => x.header[0] === "Field")) {
    const key = sectionKey(t.heading);
    const allowed = IR_FIELDS[key] ?? PINNED_FIELDS[key];
    if (!allowed) {
      problems.push(`${t.heading}: no allowed-key list for "${key}"`);
      continue;
    }
    if (seen.has(key)) problems.push(`${key}: two Field tables`);
    seen.add(key);
    const documented = sorted(new Set(t.rows.flatMap((r) => ticked(r[0]))));
    for (const name of documented.filter((n) => !allowed.includes(n))) problems.push(`${key}: documented "${name}" is not allowed by the validator`);
    for (const name of allowed.filter((n) => !documented.includes(n))) problems.push(`${key}: allowed "${name}" is not documented`);
  }
  for (const key of Object.keys(IR_FIELDS)) if (!seen.has(key)) problems.push(`${key}: no Field table`);
  return problems;
}

test("T3.1 docs: every Field table in ir-fields.md matches the validator's allowed keys, both ways", () => {
  const problems = fieldTableProblems(FIELDS_MD);
  assert.deepEqual(problems, [], problems.join("\n"));
  // Seventeen of the tables come straight from the validator; the rest are pinned above.
  assert.equal(Object.keys(IR_FIELDS).length, 17);
  assert.equal(parseTables(FIELDS_MD).filter((x) => x.header[0] === "Field").length, Object.keys(IR_FIELDS).length + Object.keys(PINNED_FIELDS).length);
});

test("T3.1 docs: the Field-table check itself catches a drift (mutation)", () => {
  const renamed = FIELDS_MD.replace("| `action` |", "| `title` |");
  assert.notEqual(renamed, FIELDS_MD, "the reference must contain the step `action` row");
  const p1 = fieldTableProblems(renamed);
  assert.ok(p1.some((p) => p.includes('documented "title" is not allowed')), p1.join("\n"));
  assert.ok(p1.some((p) => p.includes('allowed "action" is not documented')), p1.join("\n"));
  const invented = FIELDS_MD.replace("| `deps` | string |", "| `deps` | string |\n| `preflight` | array |");
  const p2 = fieldTableProblems(invented);
  assert.ok(p2.some((p) => p.includes('documented "preflight" is not allowed')), p2.join("\n"));

  const dropped = FIELDS_MD.replace(/\| `quotes` \|[^\n]*\n/, "");
  const p3 = fieldTableProblems(dropped);
  assert.ok(p3.some((p) => p.includes('overview: allowed "quotes" is not documented')), p3.join("\n"));
});

// Which ENUMS set each documented enum path belongs to.
const ENUM_KEY = {
  theme_default: "theme_default",
  "meta.archetype": "archetype",
  "meta.secondary_archetypes[]": "archetype",
  "meta.category": "category",
  "variants[].relation": "variantRelation",
  "meta.profile": "profile",
  "verdict.rigor.tier": "rigorTier",
  "verdict.token_cost.tier": "tokenTier",
  "verdict.setup.tier": "setupTier",
  "flow.topology": "topology",
  "flow.mascot": "mascot",
  "flow.nodes[].stage": "stage",
  "flow.nodes[].kind": "nodeKind",
  "flow.scenarios[].outcome": "outcome",
  "flow.scenarios[].output.kind": "outputKind",
  "catalog[].items[].level": "ruleLevel",
  "disclosure.live_case_status": "liveCaseStatus",
  "disclosure.evidence_tier": "evidenceTier",
  "presets.kind": "presetsKind",
  "cases[].kind": "caseKind",
  "artifact.medium": "artifactMedium",
  "findings[].severity": "findingSeverity",
  "prompt_breakdown[].kind": "promptPartKind",
  "dialogue_turns[].role": "dialogueRole",
};

function enumProblems(...markdowns) {
  const problems = [];
  const tables = markdowns.flatMap(parseTables).filter((x) => x.header[0] === "Enum");
  const covered = new Set();
  for (const row of tables.flatMap((t) => t.rows)) {
    const name = ticked(row[0])[0];
    const key = ENUM_KEY[name];
    if (!key) {
      problems.push(`${name}: not a validator enum`);
      continue;
    }
    covered.add(key);
    const documented = sorted(ticked(row[1])).join("|");
    const allowed = sorted(ENUMS[key]).join("|");
    if (documented !== allowed) problems.push(`${name}: documented [${documented}] != validator [${allowed}]`);
  }
  // `severity` is the v1.0 rule tag that `level` replaced; it is undocumented on purpose.
  for (const key of Object.keys(ENUMS)) {
    if (key !== "severity" && !covered.has(key)) problems.push(`ENUMS.${key} is in no Enum table`);
  }
  return problems;
}

test("T3.1 docs: the Enum tables list exactly the validator's legal values, and every enum is documented", () => {
  const problems = enumProblems(FIELDS_MD, LIVE_CASE_MD);
  assert.deepEqual(problems, [], problems.join("\n"));
});

test("T3.1 docs: the enum check catches a value that drifts (mutation)", () => {
  const kindRow = "| `flow.nodes[].kind` | `llm` / `script` / `ref` / `gate` / `human` / `filter` / `ext` |";
  const shortened = FIELDS_MD.replace(kindRow, "| `flow.nodes[].kind` | `llm` / `script` |");
  assert.notEqual(shortened, FIELDS_MD, "the reference must contain the node kind enum row");
  const p1 = enumProblems(shortened, LIVE_CASE_MD);
  assert.ok(p1.some((p) => p.startsWith("flow.nodes[].kind:")), p1.join("\n"));

  const mascotRow = "| `flow.mascot` | `cat` / `fox` / `owl` / `bot` / `pulse` / `none` |\n";
  const dropped = FIELDS_MD.replace(mascotRow, "");
  assert.notEqual(dropped, FIELDS_MD);
  const p2 = enumProblems(dropped, LIVE_CASE_MD);
  assert.ok(p2.some((p) => p.includes("ENUMS.mascot is in no Enum table")), p2.join("\n"));
});

test("T3.1 docs: the minimal skeleton in ir-fields.md validates with 0 errors", () => {
  const blocks = [...FIELDS_MD.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1]);
  assert.equal(blocks.length, 1, "one skeleton block");
  const skeleton = JSON.parse(blocks[0]);
  const res = validateSkillIr(skeleton);
  assert.deepEqual(res.errors, [], res.errors.map((e) => `${e.path}: ${e.message}`).join("\n"));
  // Without a manifest the only warning is that G2/G3 were skipped.
  assert.deepEqual(res.warnings.filter((w) => !w.message.startsWith("No --manifest")), []);
});

// ---- The Required column tells the truth, row by row ----
// For every row whose Required cell says "yes", delete the field from the minimal skeleton (with
// the row's condition set up first) and the validator MUST report an error. For every row marked
// "no" that the skeleton carries, deleting it must not add an error. A row may promise neither
// more nor less than the validator does — this is what keeps the reference honest after a
// validator change, and the validator complete after a documentation change.
const skeletonIr = () => JSON.parse([...FIELDS_MD.matchAll(/```json\n([\s\S]*?)```/g)][0][1]);
const OBJECT_OF = {
  "Top level": (ir) => ir,
  meta: (ir) => ir.meta,
  overview: (ir) => ir.overview,
  "overview.how_to_use": (ir) => ir.overview.how_to_use,
  "overview.how_to_use.inputs[]": (ir) => ir.overview.how_to_use.inputs[0],
  "overview.quality_and_output": (ir) => ir.overview.quality_and_output,
  "overview.quality_and_output.quality_levers[]": (ir) => ir.overview.quality_and_output.quality_levers[0],
  flow: (ir) => ir.flow,
  "flow.nodes[]": (ir) => ir.flow.nodes[0],
  "flow.edges[]": (ir) => ir.flow.edges[0],
  "flow.scenarios[]": (ir) => ir.flow.scenarios[0],
  "flow.scenarios[].steps[]": (ir) => ir.flow.scenarios[0].steps[0],
  "flow.scenarios[].output": (ir) => ir.flow.scenarios[0].output,
  "catalog[]": (ir) => ir.catalog[0],
  "catalog[].items[]": (ir) => ir.catalog[0].items[0],
  "catalog[].items[].do_dont": (ir) => ir.catalog[0].items[1].do_dont,
  "glossary[]": (ir) => ir.glossary[0],
  "env_toggles[]": (ir) => ir.env_toggles[0],
  disclosure: (ir) => ir.disclosure,
  audit: (ir) => ir.audit,
  "audit.files[]": (ir) => ir.audit.files[0],
  related: (ir) => ir.related[0],
};
// Rows whose condition the minimal skeleton does not show by default: set it up, return the object.
const CONDITION_SETUP = {
  "flow.scenarios[]|reject_reason": (ir) => ir.flow.scenarios[1],
  "flow.scenarios[]|reject_short": (ir) => ir.flow.scenarios[1],
  "flow.scenarios[]|guard_refusal": (ir) => {
    const vio = {
      id: "s_vio", title: "踩红线", prompt: "违规请求", context_files: [], outcome: "violation",
      guard_refusal: "红线拦截说明",
      steps: [{ node: ir.flow.nodes[0].id, edge: null, action: "拦截", detail: "原因", is_reject: true }],
      output: { kind: "bypass", badge: "拦截", title: "已拦截" },
    };
    ir.flow.scenarios.push(vio);
    return vio;
  },
  "flow.scenarios[].if_bypassed|title": (ir) => {
    const vio = {
      id: "s_vio", title: "踩红线", prompt: "违规请求", context_files: [], outcome: "violation",
      guard_refusal: "红线拦截说明",
      if_bypassed: { title: "崩坏标题", symptom: "具体崩坏现象", severity: "P0" },
      steps: [{ node: ir.flow.nodes[0].id, edge: null, action: "拦截", detail: "原因", is_reject: true }],
      output: { kind: "bypass", badge: "拦截", title: "已拦截" },
    };
    ir.flow.scenarios.push(vio);
    return vio.if_bypassed;
  },
  "flow.scenarios[].if_bypassed|symptom": (ir) => {
    const vio = {
      id: "s_vio", title: "踩红线", prompt: "违规请求", context_files: [], outcome: "violation",
      guard_refusal: "红线拦截说明",
      if_bypassed: { title: "崩坏标题", symptom: "具体崩坏现象", severity: "P0" },
      steps: [{ node: ir.flow.nodes[0].id, edge: null, action: "拦截", detail: "原因", is_reject: true }],
      output: { kind: "bypass", badge: "拦截", title: "已拦截" },
    };
    ir.flow.scenarios.push(vio);
    return vio.if_bypassed;
  },
  "flow.scenarios[].steps[]|edge": (ir) => ir.flow.scenarios[0].steps[1],
  "flow.scenarios[].steps[]|is_reject": (ir) => ir.flow.scenarios[1].steps[1],
  "flow.scenarios[].output|preview_states": (ir) => {
    const o = ir.flow.scenarios[0].output;
    o.kind = "ui_preview";
    o.preview_states = [{ label: "默认", title: "标题", body: "正文" }];
    return o;
  },
  "flow.scenarios[].output|diff": (ir) => {
    const o = ir.flow.scenarios[0].output;
    o.kind = "code_diff";
    o.diff = "- 旧\n+ 新";
    return o;
  },
  "catalog[].items[]|do_dont": (ir) => ir.catalog[0].items[1],
  "env_toggles[]|id": (ir) => { ir.env_toggles = [{ id: "browser", label: "浏览器", default: false, hint: "提示" }]; return ir.env_toggles[0]; },
  "env_toggles[]|label": (ir) => { ir.env_toggles = [{ id: "browser", label: "浏览器", default: false, hint: "提示" }]; return ir.env_toggles[0]; },
  "related|id": (ir) => { ir.related = ["ui-taste", { id: "brand-discovery", name: "品牌洞察" }]; return ir.related[1]; },
  "i18n|languages": (ir) => { ir.i18n = { default: "zh", languages: ["zh", "en"], labels: { zh: "中文", en: "English" }, locales: { en: { meta: { tagline: "English guide" } } } }; return ir.i18n; },
  "i18n|locales": (ir) => { ir.i18n = { default: "zh", languages: ["zh", "en"], labels: { zh: "中文", en: "English" }, locales: { en: { meta: { tagline: "English guide" } } } }; return ir.i18n; },
  "i18n|default": (ir) => { ir.i18n = { default: "zh", languages: ["zh", "en"], labels: { zh: "中文", en: "English" }, locales: { en: { meta: { tagline: "English guide" } } } }; return ir.i18n; },
  "i18n|labels": (ir) => { ir.i18n = { default: "zh", languages: ["zh", "en"], labels: { zh: "中文", en: "English" }, locales: { en: { meta: { tagline: "English guide" } } } }; return ir.i18n; },
};
// Cells that say neither yes / no / redlines. They may not promise validator behaviour (that is
// what the words are for), so each one is listed here on purpose; a new one has to be added.
const FREE_WORDED = new Set([
  "Top level.presets|when Rule 12 applies",
  "Top level.doc|never by hand",
  "Top level.design_guide|never by hand",
  "meta.permissions|copy it",
  "meta.design_id|import-design only",
  "meta.summary|import-design only",
  "meta.owner|import-design only",
  "meta.group|import-design only",
  "meta.tier|import-design only",
  "meta.installs|import-design only",
  "meta.installs_text|import-design only",
  "meta.labels|import-design only",
  "meta.source|import-design only",
  "meta.snapshot_date|import-design only",
  "meta.repo_url|import-design only",
  "catalog[].items[].severity|legacy",
  "disclosure.imported_from|import-design only",
]);

function requiredColumnProblems(markdown) {
  const problems = [];
  const seen = [];
  for (const t of parseTables(markdown).filter((x) => x.header[0] === "Field")) {
    const key = sectionKey(t.heading);
    for (const row of t.rows) {
      const field = row[0].match(/`([^`]+)`/)?.[1];
      if (!field) continue;
      const req = (row[2] || "").trim();
      const id = `${key}.${field}`;
      if (!/^(yes|no|redlines)/i.test(req)) {
        if (!FREE_WORDED.has(`${id}|${req}`)) {
          problems.push(`${id}: Required says "${req}" — neither yes / no / redlines nor a listed free-worded cell; word it as yes / no / redlines, or add it to FREE_WORDED on purpose`);
        }
        continue;
      }
      const ir = structuredClone(skeletonIr());
      // A row with a condition (a miss scenario, a ui_preview card, …) is tried on an object that
      // satisfies it; every other row on the section's first object of the plain skeleton.
      let target = CONDITION_SETUP[`${key}|${field}`]?.(ir);
      if (!target) {
        try { target = OBJECT_OF[key]?.(ir); } catch { target = undefined; }
      }
      if (!target || !(field in target)) {
        if (!/^no\b/i.test(req)) problems.push(`${id}: Required says "${req}" but the skeleton has no such field to delete (add it to the skeleton or to CONDITION_SETUP)`);
        continue;
      }
      seen.push(`${id} [${req}]`);
      const container = target[field] !== null && typeof target[field] === "object";
      delete target[field];
      const res = validateSkillIr(ir);
      const errors = res.errors; // the baseline skeleton has none, so every error is new
      const warnings = res.warnings.filter((w) => !w.message.startsWith("No --manifest")); // and no real warning
      // A leaf must be named in the error; a container (array / object) counts if anything fails.
      const named = (list) => (container ? list : list.filter((x) => String(x.path).includes(field)));
      if (/^yes/i.test(req) && !named(errors).length) {
        problems.push(`${id}: Required says "${req}" but deleting it reports no error (${named(warnings).length ? `only a warning: ${named(warnings)[0].message}` : "0 errors, 0 warnings"})`);
      }
      if (/^redlines/i.test(req) && !res.warnings.some((x) => x.path.includes("do_dont"))) {
        problems.push(`${id}: Required says "${req}" but deleting it from a redline reports no warning`);
      }
      if (/^no\b/i.test(req)) {
        // "no" promises silence: no error, and no warning either unless the cell itself names one
        // (otherwise a "redlines" row could be quietly rewritten as "no" and pass).
        if (errors.length) problems.push(`${id}: Required says "${req}" but deleting it fails: ${errors.map((x) => `[${x.gate}] ${x.path}`).join("; ")}`);
        else if (warnings.length && !/warn/i.test(req)) {
          problems.push(`${id}: Required says "${req}" but deleting it draws a warning the cell does not mention: ${warnings[0].message}`);
        }
      }
    }
  }
  return { problems, seen };
}

test("T3.1 docs: every Required cell in ir-fields.md matches what the validator does without that field", () => {
  const { problems, seen } = requiredColumnProblems(FIELDS_MD);
  assert.deepEqual(problems, [], problems.join("\n"));
  // The check must have actually tried every kind of row, or an empty run would pass too.
  assert.ok(seen.filter((s) => /\[yes/.test(s)).length >= 65, `only ${seen.length} rows tried`);
  assert.ok(seen.some((s) => s.startsWith("flow.scenarios[].reject_short")), "conditional yes rows are set up and tried");
  assert.ok(seen.some((s) => s.startsWith("related.id")), "yes (objects) rows are set up and tried");
  assert.ok(seen.some((s) => s.startsWith("flow.nodes[].sublabel")), "no rows are tried");
  // What a Required cell promises in words is tried too: the first step may omit `edge`.
  const first = skeletonIr();
  first.flow.scenarios.forEach((sc) => { delete sc.steps[0].edge; });
  assert.deepEqual(validateSkillIr(first).errors, [], "edge may be omitted on the first step");
});

test("T3.1 docs: the Required-column check itself catches a drift (mutation)", () => {
  // A row that promises an error the validator never raises…
  const overstated = FIELDS_MD.replace("| `sublabel` | string | no |", "| `sublabel` | string | yes |");
  const p1 = requiredColumnProblems(overstated).problems;
  assert.ok(p1.some((p) => p.includes('flow.nodes[].sublabel: Required says "yes" but deleting it reports no error')), p1.join("\n"));
  // …and a row that calls optional what the validator demands.
  const understated = FIELDS_MD.replace("| `mascot` | `cat` / `fox` / `owl` / `bot` / `pulse` / `none` | yes |", "| `mascot` | `cat` / `fox` / `owl` / `bot` / `pulse` / `none` | no |");
  const p2 = requiredColumnProblems(understated).problems;
  assert.ok(p2.some((p) => p.includes('flow.mascot: Required says "no" but deleting it fails')), p2.join("\n"));
  // …a row that hides a warning behind "no" (the re-review's surviving mutation)…
  const silenced = FIELDS_MD.replace(/\| `do_dont` \| object \(next table\) \| redlines —[^|]*\|/, "| `do_dont` | object (next table) | no |");
  const p3 = requiredColumnProblems(silenced).problems;
  assert.ok(p3.some((p) => p.includes('catalog[].items[].do_dont: Required says "no" but deleting it draws a warning the cell does not mention')), p3.join("\n"));
  // …and a cell that slips out of the vocabulary without being listed.
  const vague = FIELDS_MD.replace("| `sublabel` | string | no |", "| `sublabel` | string | when you like |");
  const p4 = requiredColumnProblems(vague).problems;
  assert.ok(p4.some((p) => p.includes('flow.nodes[].sublabel: Required says "when you like" — neither yes / no / redlines nor a listed free-worded cell')), p4.join("\n"));
});

test("T3.1 docs: SKILL.md points at every reference file, and at the field reference from Step 2", () => {
  for (const file of readdirSync(join(SKILL_DIR, "references")).filter((f) => f.endsWith(".md"))) {
    assert.ok(SKILL_MD.includes(`references/${file}`), `SKILL.md never mentions references/${file}`);
  }
  assert.match(SKILL_MD, /Step 2[\s\S]*?references\/ir-fields\.md/, "Step 2 must load ir-fields.md");
});

test("T3.1 docs: every document that describes `forks` says strings, and none offers it the object shape", () => {
  // The page prints a fork as it is, so an object reads "[object Object]". The branch review caught
  // SKILL.md offering `related`'s object shape for `forks` as well — a sentence no table test sees.
  const EXTRACTION_MD = readText(join(SKILL_DIR, "references", "ir-extraction.md"));
  assert.doesNotMatch(SKILL_MD, /`forks`[^.(]*?\(\s*strings\s*,\s*or\s+objects/, "SKILL.md must not offer the object shape for `forks`");
  assert.match(SKILL_MD, /`forks`[^.(]*?\(\s*strings only\s*\)/, "SKILL.md: `forks` (strings only)");
  assert.match(EXTRACTION_MD, /`forks`: strings\./, "ir-extraction.md §5.4: `forks`: strings.");
  assert.match(FIELDS_MD, /`forks` is an array of\s+strings only/, "ir-fields.md §10: `forks` is an array of strings only");
});

// ---- Part D: the four bootstrap samples (test/fixtures/t3.1/skills) ----
// Four fresh models wrote these IRs with nothing but the finished Skill documentation, after the
// field reference and the validator were fixed. They are the baseline for "what the docs produce":
// each one must keep validating with 0 errors and 0 warnings against its own evidence, build, and
// sit in one gallery. When a documentation change is meant to change them, regenerate on purpose
// and update the fixture — never loosen these tests.
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { buildSkillHtml } from "../src/builder.mjs";
import { buildGallery } from "../src/gallery.mjs";
import { generateCardSvg } from "../src/card-svg.mjs";
import { computeLayout } from "../src/layout/index.mjs";

const SKILLS_DIR = join(FIXTURE_DIR, "skills");
const SAMPLES = {
  "icon-design-pro": { archetype: "template_pack", topology: "router", liveCase: false, presets: 12 },
  "high-end-visual-design": { archetype: "taste_filter", topology: "pipeline", liveCase: true, presets: 0 },
  paintskills: { archetype: "tool_bridge", topology: "pipeline", liveCase: false, presets: 0 },
  "frontend-design": { archetype: "taste_filter", topology: "pipeline", liveCase: true, presets: 0 },
};
const NAMES = Object.keys(SAMPLES);
const loadJson = (file) => JSON.parse(readText(file));
const loadSample = (name) => {
  const dir = join(SKILLS_DIR, name);
  return {
    dir,
    expect: SAMPLES[name],
    ir: loadJson(join(dir, "skill-ir.json")),
    manifest: loadJson(join(dir, "evidence", "scan-manifest.json")),
    liveCase: SAMPLES[name].liveCase ? loadJson(join(dir, "live-case.json")) : null,
  };
};
// Every { file, lines } provenance in an IR with its path, in the validator's order (nodes,
// catalog items, preset items), so a test can reach the same object the validator reports.
const sourceRefsOf = (ir) => {
  const out = [];
  (ir.flow?.nodes || []).forEach((n, i) => { if (n?.source_ref && typeof n.source_ref === "object") out.push([n.source_ref, `$.flow.nodes[${i}].source_ref`]); });
  (ir.catalog || []).forEach((g, gIdx) => {
    (g?.items || []).forEach((it, iIdx) => { if (it?.source_ref && typeof it.source_ref === "object") out.push([it.source_ref, `$.catalog[${gIdx}].items[${iIdx}].source_ref`]); });
  });
  (ir.presets?.items || []).forEach((p, iIdx) => { if (p?.source_ref && typeof p.source_ref === "object") out.push([p.source_ref, `$.presets.items[${iIdx}].source_ref`]); });
  return out;
};
const fulltextPath = (dir, file) => join(dir, "evidence", "fulltext", `${file.replace(/[\\/]/g, "__")}.txt`);
// Sets `path` (a validator path such as $.catalog[0].items[3].source_ref.quote) on a copy.
const setAt = (root, path, value) => {
  const keys = [...path.matchAll(/\.([A-Za-z_]+)|\[(\d+)\]/g)].map((m) => m[1] || Number(m[2]));
  let o = root;
  for (const k of keys.slice(0, -1)) o = o[k];
  o[keys.at(-1)] = value;
};

test("T3.1 samples: the fixture holds the four bootstrap samples, nothing else", () => {
  assert.deepEqual(readdirSync(SKILLS_DIR).sort(), sorted(NAMES));
  for (const name of NAMES) {
    for (const file of ["skill-ir.json", "evidence/scan-manifest.json", "evidence/outline.json", "evidence/coverage.json"]) {
      assert.ok(existsSync(join(SKILLS_DIR, name, file)), `${name}: ${file} missing`);
    }
    assert.equal(existsSync(join(SKILLS_DIR, name, "snippets.json")), false, `${name}: snippets are not part of the fixture`);
    // G2 checks a heading / quote against the numbered full text and says nothing when that file is
    // absent: the fixture must carry it, or the 0-error result below would prove nothing.
    for (const [ref, at] of sourceRefsOf(loadJson(join(SKILLS_DIR, name, "skill-ir.json")))) {
      if (ref.heading || ref.quote) {
        assert.ok(existsSync(fulltextPath(join(SKILLS_DIR, name), ref.file)), `${name}: full text of ${ref.file} (${at} is checked against it)`);
      }
    }
  }
});

test("T3.1 samples: each validates with 0 errors and 0 warnings against its own evidence", () => {
  let quoted = 0;
  for (const name of NAMES) {
    const s = loadSample(name);
    const res = validateSkillIr(s.ir, { manifest: s.manifest, liveCase: s.liveCase, evidenceDir: join(s.dir, "evidence") });
    assert.deepEqual(res.errors, [], `${name}\n${res.errors.map((e) => `[${e.gate}] ${e.path}: ${e.message}`).join("\n")}`);
    assert.deepEqual(res.warnings, [], `${name}\n${res.warnings.map((w) => `[${w.gate}] ${w.path}: ${w.message}`).join("\n")}`);

    // Negative control: the quotes and headings are really read from that full text. Break the
    // first of each on a copy, and exactly one G2 error must appear on the broken field.
    const withText = (key) => sourceRefsOf(s.ir).filter(([ref]) => ref[key]);
    quoted += withText("quote").length;
    for (const key of ["heading", "quote"]) {
      const found = withText(key);
      if (!found.length) continue;
      const [ref, at] = found[0];
      const broken = structuredClone(s.ir);
      setAt(broken, `${at}.${key}`, `${ref[key]} 原文里没有这一句`);
      const res2 = validateSkillIr(broken, { manifest: s.manifest, liveCase: s.liveCase, evidenceDir: join(s.dir, "evidence") });
      assert.deepEqual(res2.errors.map((e) => [e.gate, e.path]), [["G2", `${at}.${key}`]], `${name}: a ${key} that is not in the source must fail G2`);
    }
  }
  assert.ok(quoted >= 4, `the samples exercise quotes (${quoted} found); the negative control needs them`);
});

test("T3.1 samples: every v1.1 field the page reads is present with the documented shape", () => {
  const isStrings = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string" && x.trim());
  for (const name of NAMES) {
    const { ir, expect } = loadSample(name);
    assert.equal(ir.schema_version, "1.1", name);
    assert.equal(ir.meta.archetype, expect.archetype, `${name}: archetype`);
    assert.equal(ir.flow.topology, expect.topology, `${name}: topology`);
    assert.ok(ENUMS.category.has(ir.meta.category), `${name}: category`);
    for (const [tier, key] of [["rigor", "rigorTier"], ["token_cost", "tokenTier"], ["setup", "setupTier"]]) {
      assert.ok(ENUMS[key].has(ir.verdict?.[tier]?.tier), `${name}: verdict.${tier}.tier`);
      assert.ok(typeof ir.verdict[tier].label === "string" && ir.verdict[tier].label.trim(), `${name}: verdict.${tier}.label`);
    }
    assert.equal(typeof ir.verdict.read_only, "boolean", `${name}: verdict.read_only`);
    assert.ok(Array.isArray(ir.verdict.setup.requires), `${name}: verdict.setup.requires`);
    assert.ok(Array.isArray(ir.env_toggles), `${name}: env_toggles is always present`);
    const o = ir.overview;
    assert.ok(isStrings([o?.lead]), `${name}: overview.lead`);
    for (const key of ["how_it_works", "when_to_use", "not_for"]) assert.ok(isStrings(o?.[key]), `${name}: overview.${key}`);
    assert.ok(Array.isArray(o?.what_it_does) && o.what_it_does.every((x) => typeof x?.title === "string" && typeof x?.body === "string"), `${name}: overview.what_it_does[]`);
    assert.ok(isStrings(o?.how_to_use?.prompts), `${name}: overview.how_to_use.prompts`);
    assert.ok(Array.isArray(o?.how_to_use?.inputs) && o.how_to_use.inputs.every((x) => typeof x?.name === "string" && typeof x?.desc === "string"), `${name}: overview.how_to_use.inputs[]`);
    assert.ok(isStrings(o?.quality_and_output?.deliverables), `${name}: overview.quality_and_output.deliverables`);
    for (const group of ir.catalog) {
      for (const item of group.items) {
        assert.ok(ENUMS.ruleLevel.has(item.level), `${name}: catalog item "${item.title}" has no legal level`);
        assert.ok(typeof item.summary === "string" && item.summary.trim(), `${name}: catalog item "${item.title}" has no summary`);
      }
    }
    for (const scenario of ir.flow.scenarios) {
      assert.ok(ENUMS.outcome.has(scenario.outcome), `${name}: ${scenario.id} outcome`);
      assert.ok(ENUMS.outputKind.has(scenario.output?.kind), `${name}: ${scenario.id} output kind`);
      for (const step of scenario.steps) {
        assert.ok(typeof step.action === "string" && step.action.trim(), `${name}: ${scenario.id} step at ${step.node} has no action (the timeline title)`);
        // `title` on a step is the shape mistake of the first run: the page reads `action`, so a
        // step carrying it is a sign that someone hand-edited the fixture.
        assert.ok(!("title" in step), `${name}: ${scenario.id} step at ${step.node} still carries a legacy \`title\``);
      }
    }
    assert.ok(ir.flow.scenarios.some((x) => x.outcome === "hit") && ir.flow.scenarios.some((x) => x.outcome === "miss"), `${name}: needs a hit and a miss scenario`);
  }
});

test("T3.1 samples: the archetype-specific blocks are there", () => {
  const icon = loadSample("icon-design-pro");
  assert.ok(icon.ir.presets?.items?.length >= 4, "a template_pack ships a preset catalogue");
  assert.equal(icon.ir.presets.items.length, icon.expect.presets);
  for (const item of icon.ir.presets.items) {
    assert.ok(typeof item.id === "string" && typeof item.name === "string" && typeof item.summary === "string", `preset ${item.id}`);
  }
  for (const name of ["high-end-visual-design", "frontend-design"]) {
    const s = loadSample(name);
    assert.equal(s.ir.disclosure.live_case_status, "optional_attached", `${name}: an attached case says so`);
    assert.ok(s.ir.disclosure.imported_from?.source, `${name}: a case brought in by import-design names its source`);
    assert.equal(s.liveCase.assets_mode, "external", `${name}: the case declares external assets`);
    const assets = new Set();
    for (const c of s.liveCase.cases) {
      assert.ok(ENUMS.caseKind.has(c.kind), `${name}: case ${c.id} kind`);
      assert.ok(ENUMS.artifactMedium.has(c.artifact?.medium), `${name}: case ${c.id} artifact.medium`);
      for (const v of [c.artifact?.html_src, ...(c.process_parts || []).map((p) => p.html_src)]) if (typeof v === "string") assets.add(v);
    }
    if (typeof s.liveCase.hero_preview?.thumb === "string") assets.add(s.liveCase.hero_preview.thumb);
    assert.ok(assets.size > 0, `${name}: the case must reference its own artifact`);
    for (const a of assets) assert.ok(existsSync(join(s.dir, a)), `${name}: ${a} is not in the fixture`);
  }
  const fe = loadSample("frontend-design");
  assert.deepEqual(fe.ir.env_toggles.map((t) => t.id), ["browser"], "the optional screenshot step is declared as a toggle");
  const toggleIds = new Set(fe.ir.env_toggles.map((t) => t.id));
  for (const node of fe.ir.flow.nodes) if (node.requires_env) assert.ok(toggleIds.has(node.requires_env), `node ${node.id} requires an undeclared toggle`);
  // A step that depends on a switch names it in `skip_when_env` or in `edge_by_env[].when`.
  for (const scenario of fe.ir.flow.scenarios) {
    for (const step of scenario.steps) {
      for (const cond of [step.skip_when_env, ...(step.edge_by_env || []).map((v) => v.when)]) {
        if (cond) for (const id of Object.keys(cond)) assert.ok(toggleIds.has(id), `${scenario.id} step at ${step.node} depends on the undeclared toggle "${id}"`);
      }
    }
  }
  assert.ok(fe.ir.flow.scenarios.some((s) => s.steps.some((st) => st.skip_when_env)), "a step really is skipped when the switch is off");
});

test("T3.1 samples: the lessons of the regression run stay true (quotes, canvas labels, card header)", () => {
  for (const name of NAMES) {
    const { ir } = loadSample(name);
    // `overview.quotes` is shown as plain text: whole sentences, never Markdown source.
    for (const q of ir.overview.quotes || []) {
      assert.ok(!/\*\*|^\s*\d+\.\s|\n/.test(q), `${name}: quote is not a clean sentence: ${q.slice(0, 40)}`);
    }
    // Every labelled arrow sits off the node boxes (T3.1-V3).
    assert.deepEqual(computeLayout(ir.flow).labelCollisions, [], `${name}: an edge label is drawn over a node`);
    // README card: the id badge starts after the title text, never on top of it (T3.1-V2).
    const svg = generateCardSvg(ir);
    const titleX = Number(svg.match(/<text x="([\d.]+)" y="40" [^>]*font-size="20"/)?.[1]);
    const badgeX = Number(svg.match(/<rect x="([\d.]+)" y="21" width="[\d.]+" height="24"/)?.[1]);
    const title = ir.meta.name || "Skill";
    let titleW = 0;
    for (const ch of title) titleW += ch.codePointAt(0) > 0x2e7f ? 20 : 12;
    assert.equal(titleX, 76, `${name}: card title x`);
    assert.ok(badgeX >= 76 + titleW + 10 - 0.01, `${name}: card id badge at ${badgeX} overlaps the title (${titleW}px wide)`);
  }
});

test("T3.1 samples: each builds, and the four make one gallery", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-t31-samples-"));
  try {
    for (const name of NAMES) {
      const s = loadSample(name);
      const casePath = s.liveCase ? join(s.dir, "live-case.json") : undefined;
      const built = await buildSkillHtml({
        irPath: join(s.dir, "skill-ir.json"),
        ...(casePath ? { casePath } : {}),
        outPath: join(tmp, `${name}.html`),
        cardPath: join(tmp, `${name}-card.svg`),
      });
      const html = readText(join(tmp, `${name}.html`));
      assert.ok(html.length > 200_000, `${name}: the page is a self-contained guide`);
      assert.ok(html.includes(`<title>`) && html.includes("flowSvg"), `${name}: page shell`);
      assert.ok(existsSync(join(tmp, `${name}-card.svg`)), `${name}: README card`);
      if (s.liveCase) {
        assert.equal(built.assetsMode, "external", `${name}: the case's declared mode is followed`);
        for (const c of s.liveCase.cases) assert.ok(existsSync(join(tmp, c.artifact.html_src)), `${name}: ${c.artifact.html_src} copied next to the page`);
      }
    }
    const site = await buildGallery(SKILLS_DIR, join(tmp, "site"));
    assert.equal(site.count, NAMES.length);
    assert.ok(existsSync(join(site.outDir, "index.html")), "gallery home");
    const index = loadJson(join(site.outDir, "gallery-index.json"));
    assert.deepEqual(index.map((e) => e.id).sort(), sorted(NAMES));
    for (const name of NAMES) {
      assert.ok(existsSync(join(site.outDir, name, "index.html")), `${name}: gallery page`);
      assert.ok(existsSync(join(site.outDir, name, "card.svg")), `${name}: gallery card`);
    }
    for (const name of NAMES) {
      const entry = site.entries.find((e) => e.id === name);
      assert.ok(entry, `${name}: has a gallery-index entry`);
      assert.equal(entry.archetype, SAMPLES[name].archetype, `${name}: gallery entry archetype`);
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
