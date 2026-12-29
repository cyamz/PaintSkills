import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { computeLayout } from "./layout/index.mjs";
import { CANVAS_W, CANVAS_H } from "./layout/utils.mjs";

// Single source of truth, shared with the renderer (injected into the page by the builder).
const BUILTIN_GLOSSARY_PATH = resolve(dirname(fileURLToPath(import.meta.url)), "../renderer/builtin-glossary.json");
const BUILTIN_GLOSSARY = JSON.parse(readFileSync(BUILTIN_GLOSSARY_PATH, "utf-8")).terms;

// Technical terms the built-in glossary deliberately does not explain. If one shows up in
// reader-facing text, the skill's own `glossary` must explain it.
const EXTRA_JARGON = ["IR", "manifest"];

// Keys whose values are identifiers or code, not prose: never scanned for jargon.
const NON_PROSE_KEYS = new Set(["code", "id", "ref", "file", "source", "lines", "href", "url", "snippet", "example"]);

// Text a page visitor reads but that is NOT a summary written for them: original
// quotations and short labels may keep the Skill's own wording. `source_ref` quotes the
// Skill's source files verbatim (G2 checks heading/quote against the real file); `diff`
// is a code change, not reader prose.
const NOT_READER_SUMMARY_KEYS = new Set([...NON_PROSE_KEYS, "quotes", "short_title", "group_id", "source_ref", "diff"]);

// Four or more English words in a row: an untranslated sentence in reader-facing text.
// Kept non-global (no /g flag) so repeated .test() calls never carry stale lastIndex state.
const ENGLISH_RUN = /[A-Za-z][A-Za-z'’-]*(?:[ \t]+[A-Za-z][A-Za-z'’-]*){3,}/;

// A script or document file name inside reader-facing text (e.g. draw.mjs, app-screens.md).
const FILE_TOKEN = /(?<![\w/.-])[\w.-]+\.(?:mjs|cjs|js|ts|tsx|css|md|json|txt|sh|py|html?)(?![\w-])/gi;
// Product names that merely look like file names.
const NOT_A_FILE = new Set(["node.js"]);

function collectProse(value, out = []) {
  if (typeof value === "string") {
    out.push(value);
  } else if (Array.isArray(value)) {
    value.forEach((item) => collectProse(item, out));
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (!NON_PROSE_KEYS.has(key)) collectProse(child, out);
    }
  }
  return out;
}

function termUsedIn(text, term) {
  const haystack = text.toLowerCase();
  const needle = String(term).toLowerCase();
  const isWordChar = (ch) => ch !== undefined && /[a-z0-9]/.test(ch);
  let idx = 0;
  while ((idx = haystack.indexOf(needle, idx)) !== -1) {
    if (!isWordChar(haystack[idx - 1]) && !isWordChar(haystack[idx + needle.length])) return true;
    idx += needle.length;
  }
  return false;
}

// Collects every string a visitor reads as a summary, together with its JSON path,
// skipping identifiers, original quotations and short column labels.
function collectReaderProse(value, path, out, skipKeys = NOT_READER_SUMMARY_KEYS) {
  if (typeof value === "string") {
    out.push({ path, text: value });
  } else if (Array.isArray(value)) {
    value.forEach((item, idx) => collectReaderProse(item, `${path}[${idx}]`, out, skipKeys));
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (!skipKeys.has(key)) collectReaderProse(child, `${path}.${key}`, out, skipKeys);
    }
  }
  return out;
}

export const ENUMS = {
  theme_default: new Set(["archify", "paper", "blueprint", "swiss"]),
  topology: new Set(["pipeline", "router", "filter", "loop"]),
  mascot: new Set(["cat", "pulse", "none"]),
  stage: new Set(["input", "process", "output"]),
  nodeKind: new Set(["llm", "script", "ref", "gate", "human", "filter", "ext"]),
  outcome: new Set(["hit", "miss", "violation"]),
  outputKind: new Set(["ui_preview", "report", "code_diff", "bypass"]),
  severity: new Set(["rule", "route", "check", "gate"]),
  liveCaseStatus: new Set(["disabled_to_save_tokens", "optional_attached"]),
  // v1.1
  archetype: new Set(["taste_filter", "template_pack", "skill_suite", "media_gen", "audit_critique", "tool_bridge", "facilitator", "workflow_sop", "reference_kb"]),
  category: new Set([
    "taste", "web", "mobile", "systems", "typecolor", "brand", "print", "image", "spatial", "motion", "critique", "dataviz", "tools",
    "video_explainer", "video_promo", "video_vfx", "video_engine", "video_edit", "video_storyboard", "video_audio", "video_code",
    "slides_deck", "slides_web", "copy_office",
    "coding", "data", "workflow", "writing", "automation", "other",
  ]),
  variantRelation: new Set(["enhanced", "fork", "sibling", "origin_note"]),
  rigorTier: new Set(["principles_only", "structured_rules", "script_checked", "verified_loop"]),
  tokenTier: new Set(["light", "medium", "heavy"]),
  setupTier: new Set(["zero_dep", "local_script", "script_or_browser", "external_service"]),
  ruleLevel: new Set(["redline", "checked", "required", "advice"]),
  presetsKind: new Set(["theme_swatches", "layout_wireframe", "subskill_matrix"]),
  caseKind: new Set(["before_after", "artifact", "multi_variant", "critique_report", "dialogue_trace", "terminal_trace"]),
  artifactMedium: new Set(["html", "image", "svg", "video", "slides"]),
  findingSeverity: new Set(["P0", "P1", "P2", "P3"]),
  promptPartKind: new Set(["need", "skill", "ref", "negative"]),
  dialogueRole: new Set(["ai", "user"]),
  // v1.2
  profile: new Set(["compact", "standard", "suite"]),
  evidenceTier: new Set(["catalog_only", "source_verified", "live_tested"]),
};

// The fields the page actually reads, per object (dot paths; `[]` marks an array item).
// Any other key inside these objects is written but never rendered — G1 names it as such
// (v1.1 only). Single source of truth for both the check and the emitted hint; documented
// in skill/references/ir-fields.md.
export const IR_FIELDS = {
  "overview": ["lead", "what_it_does", "how_it_works", "when_to_use", "not_for", "how_to_use", "deps", "quality_and_output", "quotes"],
  "overview.how_to_use": ["inputs", "prompts", "usage_note"],
  "overview.how_to_use.inputs[]": ["name", "short", "required", "desc"],
  "overview.quality_and_output": ["deliverables", "quality_levers"],
  "overview.quality_and_output.quality_levers[]": ["factor", "impact"],
  "flow.nodes[]": ["id", "label", "sublabel", "kind", "stage", "order", "lane", "rules_preview", "assets", "source_ref", "requires_env", "disabled_label", "disabled_sublabel"],
  "flow.edges[]": ["id", "from", "to", "label", "when_env"],
  "flow.scenarios[]": ["id", "title", "prompt", "context_files", "outcome", "action_tag", "steps", "output", "reject_reason", "reject_short", "guard_refusal", "mutated_rule_id", "if_bypassed"],
  "flow.scenarios[].if_bypassed": ["title", "symptom", "severity"],
  "flow.scenarios[].steps[]": ["node", "edge", "action", "detail", "is_reject", "when_env", "skip_when_env", "edge_by_env", "env_variant"],
  "flow.scenarios[].output": ["kind", "badge", "before_label", "after_label", "before_title", "before_desc", "summary", "title", "highlights", "env_notes", "preview_states", "items", "diff"],
  "disclosure": ["simulated_capabilities", "omitted_interactive_demos", "live_case_status", "imported_from", "evidence_tier"],
  "catalog[]": ["group_id", "group_title", "short_title", "items"],
  "catalog[].items[]": ["id", "code", "title", "summary", "severity", "level", "do_dont", "source_ref"],
  "catalog[].items[].do_dont": ["do", "dont"],
  "env_toggles[]": ["id", "label", "default", "hint", "token_delta", "capability_note"],
  "glossary[]": ["term", "plain"],
};

// Old process-report markers that must not leak into the clean deliverable (G6).
const OLD_REPORT_MARKERS = [
  { re: /class="basis-bar"/, label: 'class="basis-bar"' },
  { re: /CASE ·/, label: "CASE ·" },
  { re: /01 Setup/, label: "01 Setup" },
];

const HEX_COLOR = /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

function weightedLen(str) {
  let w = 0;
  for (const ch of String(str || "")) {
    w += ch.charCodeAt(0) > 255 ? 2 : 1;
  }
  return w;
}

// The token_cost tier implied by meta.token_budget.full (contract 01 §1.2).
function tokenTierFor(full) {
  if (typeof full !== "number") return null;
  if (full < 2500) return "light";
  if (full <= 8000) return "medium";
  return "heavy";
}

// A relative asset path inside the output directory; anything else (URI schemes,
// traversal — including percent-encoded — absolute, backslash) is unsafe for the
// external assets mode (G6/G3). Image fields may carry a small inline data:image
// thumbnail; every other data:/scheme-prefixed string is rejected.
function unsafeAssetPath(p, { allowDataImage = false } = {}) {
  let s = String(p || "").trim();
  if (!s) return null;
  if (allowDataImage && /^data:image\//i.test(s)) return null;
  if (/^[a-zA-Z]:/.test(s)) return "absolute Windows path";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) return "URI scheme is not allowed — use a relative path inside the output folder";
  if (s.startsWith("//")) return "protocol-relative URL";
  // Unwrap one layer of percent-encoding before judging traversal/absolute/backslash.
  try { s = decodeURIComponent(s); } catch { /* keep the raw string */ }
  if (s.includes("\\")) return "backslash in path";
  if (s.startsWith("/")) return "absolute path";
  if (/(^|\/)\.\.(\/|$)/.test(s)) return `".." path traversal`;
  return null;
}

// A live case may carry one case (`real`) or several (`cases[]`); normalise to a list.
export function listRealCases(liveCase) {
  if (!liveCase) return [];
  if (Array.isArray(liveCase.cases) && liveCase.cases.length) return liveCase.cases.filter(Boolean);
  return liveCase.real ? [liveCase.real] : [];
}

export function validateSkillIr(ir, { manifest = null, liveCase = null, evidenceDir = null, auditRules = false } = {}) {
  const errors = [];
  const warnings = [];

  const fail = (gate, path, message) => errors.push({ gate, path, message });
  const warn = (gate, path, message) => warnings.push({ gate, path, message });

  if (!ir || typeof ir !== "object") {
    fail("G1", "$", "IR root must be a JSON object.");
    return { ok: false, errors, warnings };
  }

  // ---- G1: Schema, Enums & Metadata Integrity ----
  const isV12 = ir.schema_version === "1.2";
  const isV11 = ir.schema_version === "1.1" || isV12;
  if (ir.schema_version !== "1.0" && !isV11) {
    fail("G1", "$.schema_version", `Expected "1.0", "1.1", or "1.2", got ${JSON.stringify(ir.schema_version)}`);
  }
  if (ir.meta?.profile !== undefined && ir.meta?.profile !== null && !ENUMS.profile.has(ir.meta.profile)) {
    fail("G1", "$.meta.profile", `Invalid meta.profile "${ir.meta.profile}" (expected one of: ${[...ENUMS.profile].join("/")})`);
  }

  // ---- G1: shapes of the fields the page actually reads ----
  // A field may be omitted; if it is written it must have the shape the page reads, or that
  // part of the page silently renders blank (step titles, output cards, disclosure rows).
  const isNonEmptyStr = (v) => typeof v === "string" && v.trim().length > 0;
  // Short description of an actual value for "expected X, got Y" messages.
  const got = (v) => {
    if (v === undefined) return "undefined";
    if (v === null) return "null";
    if (Array.isArray(v)) return v.length ? "an array" : "an empty array";
    if (typeof v === "object") return "an object";
    if (typeof v === "string") return v.trim() ? "a string" : "an empty string";
    return `a ${typeof v}`;
  };
  // v1.1 files fail on a wrong shape; v1.0 files only warn (they must keep passing).
  const shapeFail = (path, message) => {
    if (isV11) fail("G1", path, message);
    else warn("G1", path, `${message} — a v1.0 file only warns; this field still misrenders on the page`);
  };
  // An array whose entries must each be a non-empty string. The array itself may be empty
  // (the field is optional and renders as nothing) — "non-empty" is required only where a
  // kind demands the member (preview_states, items, prompts, deliverables).
  const checkStrArray = (path, v, usage) => {
    if (!Array.isArray(v)) {
      shapeFail(path, `expected an array of strings, got ${got(v)} — ${usage}`);
      return;
    }
    v.forEach((item, idx) => {
      if (!isNonEmptyStr(item)) shapeFail(`${path}[${idx}]`, `expected a non-empty string, got ${got(item)} — ${usage}`);
    });
  };
  // flow.scenarios[].output: the members the page reads, per kind (bypass requires nothing).
  const checkScenarioOutput = (op, out) => {
    if (out.kind === "ui_preview") {
      const states = out.preview_states;
      if (states === undefined || states === null) {
        shapeFail(`${op}.preview_states`, `expected a non-empty array of { label, title, body } for kind "ui_preview", got ${got(states)} — without it the page falls back to the red "Skill 未触发" card.`);
      } else if (!Array.isArray(states) || !states.length) {
        // An empty array (or any other truthy non-array) passes the page's truthiness check,
        // then states[0] is undefined and reading `.is_error` throws: the output column freezes
        // on the previous scenario.
        shapeFail(`${op}.preview_states`, `expected a non-empty array of { label, title, body } for kind "ui_preview", got ${got(states)} — an empty or non-array value makes the page throw while reading states[0], so this output column stays on the previous scenario's content.`);
      } else {
        states.forEach((state, sIdx) => {
          const sp = `${op}.preview_states[${sIdx}]`;
          if (!state || typeof state !== "object" || Array.isArray(state)) {
            shapeFail(sp, `expected an object { label, title, body }, got ${got(state)} — the page renders one preview card per state (label as its tab).`);
            return;
          }
          if (!isNonEmptyStr(state.label)) shapeFail(`${sp}.label`, `expected a non-empty string, got ${got(state.label)} — this is the preview state's tab label; without it the tab renders blank.`);
          if (!isNonEmptyStr(state.title)) shapeFail(`${sp}.title`, `expected a non-empty string, got ${got(state.title)} — this is the preview card's heading; without it the card renders a blank heading.`);
          if (!isNonEmptyStr(state.body)) shapeFail(`${sp}.body`, `expected a non-empty string, got ${got(state.body)} — this is the preview card's text; without it the card renders an empty body.`);
          if (state.is_error !== undefined && typeof state.is_error !== "boolean") {
            shapeFail(`${sp}.is_error`, `expected a boolean, got ${got(state.is_error)} — the page uses it to mark the red error state.`);
          }
        });
      }
    } else if (out.kind === "report") {
      const items = out.items;
      if (!Array.isArray(items) || !items.length) {
        shapeFail(`${op}.items`, `expected a non-empty array of { title, detail } for kind "report", got ${got(items)} — without it the report card renders with no rows.`);
      } else {
        items.forEach((item, iIdx) => {
          const ip = `${op}.items[${iIdx}]`;
          if (!item || typeof item !== "object" || Array.isArray(item)) {
            shapeFail(ip, `expected an object { title, detail }, got ${got(item)} — the page reads \`title\` and \`detail\` from each report row; a plain string renders an empty row.`);
            return;
          }
          if (!isNonEmptyStr(item.title)) shapeFail(`${ip}.title`, `expected a non-empty string, got ${got(item.title)} — this is the report row's heading; without it the row renders blank.`);
          if (!isNonEmptyStr(item.detail)) shapeFail(`${ip}.detail`, `expected a non-empty string, got ${got(item.detail)} — this is the report row's body text; the page reads \`detail\`, not \`body\`.`);
          if (item.level !== undefined && item.level !== null && typeof item.level !== "string") {
            shapeFail(`${ip}.level`, `expected a string, got ${got(item.level)} — the page shows it as the row's level tag.`);
          }
        });
      }
    } else if (out.kind === "code_diff") {
      if (!isNonEmptyStr(out.diff)) {
        shapeFail(`${op}.diff`, `expected a non-empty string for kind "code_diff", got ${got(out.diff)} — the page renders it as the code diff block; without it the code_diff card is empty.`);
      }
    }
    // Optional members shared by all four kinds.
    for (const key of ["badge", "before_label", "after_label", "before_title", "before_desc", "summary", "title"]) {
      if (out[key] !== undefined && out[key] !== null && typeof out[key] !== "string") {
        shapeFail(`${op}.${key}`, `expected a string, got ${got(out[key])} — the page prints it as text on the output card.`);
      }
    }
    if (out.highlights !== undefined && out.highlights !== null) {
      checkStrArray(`${op}.highlights`, out.highlights, "the page lists these as bullet highlights on the output card.");
    }
    if (out.env_notes !== undefined && out.env_notes !== null) {
      if (!Array.isArray(out.env_notes)) {
        shapeFail(`${op}.env_notes`, `expected an array of { when, tag }, got ${got(out.env_notes)} — the page shows each note as a tagged badge when its env switches match.`);
      } else {
        out.env_notes.forEach((note, nIdx) => {
          const np = `${op}.env_notes[${nIdx}]`;
          if (!note || typeof note !== "object" || Array.isArray(note)) {
            shapeFail(np, `expected an object { when, tag }, got ${got(note)} — the page matches \`when\` against the env toggles and shows \`tag\` as its badge.`);
            return;
          }
          if (!note.when || typeof note.when !== "object" || Array.isArray(note.when)) {
            shapeFail(`${np}.when`, `expected an object mapping toggle id to boolean, got ${got(note.when)} — the page matches these switch states against the env toggles.`);
          } else {
            for (const [toggle, on] of Object.entries(note.when)) {
              if (typeof on !== "boolean") {
                shapeFail(`${np}.when.${toggle}`, `expected a boolean, got ${got(on)} — the page matches this switch state against the env toggles.`);
              }
            }
          }
          if (!isNonEmptyStr(note.tag)) shapeFail(`${np}.tag`, `expected a non-empty string, got ${got(note.tag)} — the page shows this tag when the switches match.`);
        });
      }
    }
  };
  if (!ENUMS.theme_default.has(ir.theme_default)) fail("G1", "$.theme_default", `Invalid theme_default "${ir.theme_default}" (expected one of: ${[...ENUMS.theme_default].join("/")})`);

  for (const reqKey of ["meta", "env_toggles", "flow", "overview", "catalog", "disclosure", "audit"]) {
    if (ir[reqKey] === undefined || ir[reqKey] === null) {
      fail("G1", `$.${reqKey}`, `Missing required top-level field "${reqKey}"`);
    }
  }

  // ---- G1: v1.0 upgrade hints (warnings only — a v1.0 file must keep passing) ----
  if (ir.schema_version === "1.0") {
    if (!ir.meta?.archetype) warn("G1", "$.meta.archetype", `v1.0 IR: upgrade to schema_version "1.1" and declare meta.archetype (one of the 9 capability archetypes).`);
    if (!ir.verdict) warn("G1", "$.verdict", `v1.0 IR: upgrade to schema_version "1.1" and add the verdict five-dimension quality strip (rigor/token_cost/setup/highlight/caveat/read_only).`);
    if (!ir.presets) warn("G1", "$.presets", `v1.0 IR: upgrade to schema_version "1.1" and add a presets catalogue (required for template_pack / skill_suite).`);
  }

  // ---- G1: v1.1 strong checks (meta.archetype + verdict required per schema allOf) ----
  if (isV11) {
    if (!ENUMS.archetype.has(ir.meta?.archetype)) {
      fail("G1", "$.meta.archetype", `schema_version "1.1" requires a valid meta.archetype (one of ${[...ENUMS.archetype].join("/")}), got ${JSON.stringify(ir.meta?.archetype)}`);
    }
    const v = ir.verdict;
    if (!v || typeof v !== "object") {
      fail("G1", "$.verdict", `schema_version "1.1" requires the verdict five-dimension quality strip: rigor/token_cost/setup/highlight/caveat/read_only`);
    } else {
      for (const dim of ["rigor", "token_cost", "setup"]) {
        const d = v[dim];
        if (!d || typeof d !== "object") {
          fail("G1", `$.verdict.${dim}`, `verdict.${dim} is required in v1.1 (object with tier, label${dim === "setup" ? ", requires" : dim === "rigor" ? ", evidence" : ", note"})`);
        }
      }
      if (v.rigor && typeof v.rigor === "object") {
        if (!ENUMS.rigorTier.has(v.rigor.tier)) fail("G1", "$.verdict.rigor.tier", `Invalid rigor.tier "${v.rigor.tier}" (principles_only/structured_rules/script_checked/verified_loop)`);
        if (typeof v.rigor.label !== "string" || !v.rigor.label.trim()) fail("G1", "$.verdict.rigor.label", "verdict.rigor.label is required in v1.1");
        if (typeof v.rigor.evidence !== "string" || !v.rigor.evidence.trim()) fail("G1", "$.verdict.rigor.evidence", "verdict.rigor.evidence is required in v1.1 (the scan facts behind the tier)");
      }
      if (v.token_cost && typeof v.token_cost === "object") {
        if (!ENUMS.tokenTier.has(v.token_cost.tier)) fail("G1", "$.verdict.token_cost.tier", `Invalid token_cost.tier "${v.token_cost.tier}" (light/medium/heavy)`);
        if (typeof v.token_cost.label !== "string" || !v.token_cost.label.trim()) fail("G1", "$.verdict.token_cost.label", "verdict.token_cost.label is required in v1.1");
        if (typeof v.token_cost.note !== "string" || !v.token_cost.note.trim()) fail("G1", "$.verdict.token_cost.note", "verdict.token_cost.note is required in v1.1");
      }
      if (v.setup && typeof v.setup === "object") {
        if (!ENUMS.setupTier.has(v.setup.tier)) fail("G1", "$.verdict.setup.tier", `Invalid setup.tier "${v.setup.tier}" (zero_dep/local_script/script_or_browser/external_service)`);
        if (typeof v.setup.label !== "string" || !v.setup.label.trim()) fail("G1", "$.verdict.setup.label", "verdict.setup.label is required in v1.1");
        if (!Array.isArray(v.setup.requires)) fail("G1", "$.verdict.setup.requires", "verdict.setup.requires is required in v1.1 and must be an array of strings");
      }
      if (typeof v.highlight !== "string" || !v.highlight.trim()) fail("G1", "$.verdict.highlight", "verdict.highlight is required in v1.1");
      if (typeof v.caveat !== "string" || !v.caveat.trim()) fail("G1", "$.verdict.caveat", "verdict.caveat is required in v1.1");
      if (typeof v.read_only !== "boolean") fail("G1", "$.verdict.read_only", "verdict.read_only is required in v1.1 and must be a boolean");
      // One-line budget: 42 CJK characters (= 84 weighted length).
      for (const key of ["highlight", "caveat"]) {
        if (typeof v[key] === "string" && weightedLen(v[key]) > 84) {
          warn("G1", `$.verdict.${key}`, `verdict.${key} exceeds the 42-CJK-character budget (weighted length ${weightedLen(v[key])} > 84); keep it to one honest sentence.`);
        }
      }
    }
  }

  if (ir.meta) {
    if (!ir.meta.id || typeof ir.meta.id !== "string") fail("G1", "$.meta.id", "meta.id must be a non-empty string");
    if (!ir.meta.name || typeof ir.meta.name !== "string") fail("G1", "$.meta.name", "meta.name must be a non-empty string");
    if (!ir.meta.token_budget || typeof ir.meta.token_budget.entry !== "number" || typeof ir.meta.token_budget.full !== "number") {
      fail("G1", "$.meta.token_budget", "meta.token_budget must include numeric entry and full");
    }
    if (manifest && ir.meta.token_budget) {
      if (ir.meta.token_budget.entry !== manifest.token_budget.entry || ir.meta.token_budget.full !== manifest.token_budget.full) {
        fail(
          "G1",
          "$.meta.token_budget",
          `Token budget mismatch with scan-manifest.json (IR: ${ir.meta.token_budget.entry}/${ir.meta.token_budget.full}, manifest: ${manifest.token_budget.entry}/${manifest.token_budget.full})`
        );
      }
    }
    if (ir.meta.category !== undefined && ir.meta.category !== null && !ENUMS.category.has(ir.meta.category)) {
      fail("G1", "$.meta.category", `Invalid meta.category "${ir.meta.category}" (expected one of: ${[...ENUMS.category].join("/")})`);
    }
    if (ir.meta.nested_under !== undefined && ir.meta.nested_under !== null && !isNonEmptyStr(ir.meta.nested_under)) {
      fail("G1", "$.meta.nested_under", `expected a non-empty string parent skill id, got ${got(ir.meta.nested_under)}`);
    }
    if (ir.meta.secondary_archetypes !== undefined && ir.meta.secondary_archetypes !== null) {
      const sa = ir.meta.secondary_archetypes;
      if (!Array.isArray(sa)) {
        fail("G1", "$.meta.secondary_archetypes", "meta.secondary_archetypes must be an array of archetype strings");
      } else {
        sa.forEach((a, aIdx) => {
          if (!ENUMS.archetype.has(a)) fail("G1", `$.meta.secondary_archetypes[${aIdx}]`, `Invalid secondary archetype "${a}" (expected one of: ${[...ENUMS.archetype].join("/")})`);
        });
        if (sa.length > 3) fail("G1", "$.meta.secondary_archetypes", `At most 3 secondary archetypes, got ${sa.length}`);
        if (new Set(sa).size !== sa.length) fail("G1", "$.meta.secondary_archetypes", "secondary_archetypes must not repeat the same archetype");
      }
    }
  }

  // ---- G1: Anti-boasting cross-checks — the verdict strip must match the scan facts ----
  if (manifest && ir.verdict && typeof ir.verdict === "object") {
    const perms = Array.isArray(manifest.permissions) ? manifest.permissions : [];
    const capabilityPerms = ["exec_script", "network", "exec_browser", "optional_mcp"];
    if (ir.verdict.setup?.tier === "zero_dep" && perms.some((p) => capabilityPerms.includes(p))) {
      fail(
        "G1",
        "$.verdict.setup.tier",
        `verdict.setup.tier claims "zero_dep" but the scan found capability permissions (${perms.filter((p) => capabilityPerms.includes(p)).join(", ")}); state the real setup tier.`
      );
    }
    const derivedTokenTier = tokenTierFor(ir.meta?.token_budget?.full);
    if (derivedTokenTier && ir.verdict.token_cost?.tier && ir.verdict.token_cost.tier !== derivedTokenTier) {
      fail(
        "G1",
        "$.verdict.token_cost.tier",
        `verdict.token_cost.tier "${ir.verdict.token_cost.tier}" contradicts meta.token_budget.full=${ir.meta.token_budget.full} (that is "${derivedTokenTier}": < 2500 light, 2500-8000 medium, > 8000 heavy).`
      );
    }
    // script_count: prefer verdict_signals (v1.1 manifest), fall back to counting script files (v1.0 manifest).
    const signals = manifest.verdict_signals && typeof manifest.verdict_signals === "object" ? manifest.verdict_signals : null;
    const scriptCount = signals && Number.isFinite(signals.script_count)
      ? signals.script_count
      : (manifest.files || []).filter((f) => f.role === "script").length;
    const hasBrowser = perms.includes("exec_browser");
    if (scriptCount === 0 && !hasBrowser && (ir.verdict.rigor?.tier === "script_checked" || ir.verdict.rigor?.tier === "verified_loop")) {
      warn(
        "G1",
        "$.verdict.rigor.tier",
        `verdict.rigor.tier claims "${ir.verdict.rigor.tier}" but the scan found no script and no exec_browser permission; back the tier with facts or lower it.`
      );
    }
  }

  // ---- G1: meta.permissions must mirror scan-manifest.json ----
  // The page's permission zone (tab 5) and the tool-bridge preflight checklist display
  // exactly this list; a drifting copy silently misstates what the Skill may do.
  if (isV11 && manifest && Array.isArray(manifest.permissions) && manifest.permissions.length) {
    const manifestPerms = manifest.permissions;
    const irPerms = ir.meta ? ir.meta.permissions : undefined;
    const irList = Array.isArray(irPerms) ? irPerms : null;
    const isStringList = Boolean(irList) && irList.every((p) => typeof p === "string");
    const uniq = (arr) => [...new Set(arr)].sort();
    const sameSet = isStringList && JSON.stringify(uniq(irList)) === JSON.stringify(uniq(manifestPerms));
    if (!sameSet) {
      const irPart = irPerms === undefined
        ? " (the IR has none)"
        : isStringList
          ? ` (the IR lists: ${irList.join(", ")})`
          : ` (the IR has ${got(irPerms)})`;
      warn(
        "G1",
        "$.meta.permissions",
        `meta.permissions must be copied verbatim from scan-manifest.json → permissions (the manifest lists: ${manifestPerms.join(", ")})${irPart}` +
          ` — 第 5 页签的权限区和工具流桥接原型的起飞前检查单显示的就是这份清单，照抄 scan-manifest.json → permissions.`
      );
    }
  }

  if (ir.disclosure && !ENUMS.liveCaseStatus.has(ir.disclosure.live_case_status)) {
    fail("G1", "$.disclosure.live_case_status", `Invalid live_case_status "${ir.disclosure.live_case_status}" (expected one of: ${[...ENUMS.liveCaseStatus].join("/")})`);
  }
  if (ir.disclosure?.evidence_tier !== undefined && ir.disclosure?.evidence_tier !== null && !ENUMS.evidenceTier.has(ir.disclosure.evidence_tier)) {
    fail("G1", "$.disclosure.evidence_tier", `Invalid disclosure.evidence_tier "${ir.disclosure.evidence_tier}" (expected one of: ${[...ENUMS.evidenceTier].join("/")})`);
  }

  // ---- G1: disclosure field shapes the page reads ----
  if (ir.disclosure && typeof ir.disclosure === "object" && !Array.isArray(ir.disclosure)) {
    const d = ir.disclosure;
    const dp = "$.disclosure";
    const checkRow = (key, noteKey, pageUse) => {
      const list = d[key];
      if (list === undefined || list === null) return;
      const lp = `${dp}.${key}`;
      if (!Array.isArray(list)) {
        shapeFail(lp, `expected an array of { item, ${noteKey} }, got ${got(list)} — the page renders one disclosure row per entry.`);
        return;
      }
      list.forEach((row, rIdx) => {
        const rp = `${lp}[${rIdx}]`;
        if (!row || typeof row !== "object" || Array.isArray(row)) {
          shapeFail(rp, `expected an object { item, ${noteKey} }, got ${got(row)} — ${pageUse}`);
          return;
        }
        if (!isNonEmptyStr(row.item)) shapeFail(`${rp}.item`, `expected a non-empty string, got ${got(row.item)} — the page reads \`item\` for the row's text; other key names render an empty sentence.`);
        if (!isNonEmptyStr(row[noteKey])) shapeFail(`${rp}.${noteKey}`, `expected a non-empty string, got ${got(row[noteKey])} — the page reads \`${noteKey}\` for the row's explanation; other key names render an empty sentence.`);
      });
    };
    checkRow("simulated_capabilities", "note", "each row states one simulated capability and how it is mocked.");
    checkRow("omitted_interactive_demos", "where_documented", "each row states one omitted demo and where it is documented.");
    if (d.imported_from !== undefined && d.imported_from !== null) {
      const imf = d.imported_from;
      const ip = `${dp}.imported_from`;
      if (!imf || typeof imf !== "object" || Array.isArray(imf)) {
        shapeFail(ip, `expected an object { source, skill_id?, group?, note? }, got ${got(imf)} — the page prints the provenance line from this object.`);
      } else {
        if (imf.source === undefined || imf.source === null || typeof imf.source !== "string") {
          shapeFail(`${ip}.source`, `expected a string (required when imported_from is written), got ${got(imf.source)} — the page prints the provenance line from it; without \`source\` the line renders empty.`);
        }
        for (const key of ["skill_id", "group", "note"]) {
          if (imf[key] !== undefined && imf[key] !== null && typeof imf[key] !== "string") {
            shapeFail(`${ip}.${key}`, `expected a string, got ${got(imf[key])} — the page prints it as part of the provenance line.`);
          }
        }
      }
    }
  }

  // ---- Plain-language gate: glossary shape + unexplained jargon ----
  const glossary = Array.isArray(ir.glossary) ? ir.glossary : [];
  if (ir.glossary !== undefined && !Array.isArray(ir.glossary)) {
    fail("G1", "$.glossary", "glossary must be an array of {term, plain} objects");
  }
  glossary.forEach((g, idx) => {
    if (!g || typeof g !== "object") {
      fail("G1", `$.glossary[${idx}]`, "Glossary entry must be an object");
      return;
    }
    if (!String(g.term || "").trim()) fail("G1", `$.glossary[${idx}].term`, "Glossary term must be a non-empty string");
    if (!String(g.plain || "").trim()) fail("G1", `$.glossary[${idx}].plain`, "Glossary plain explanation must be a non-empty string");
  });
  if (!glossary.length) {
    warn("G1", "$.glossary", "No glossary: technical terms will be shown without plain-language tooltips.");
  }
  // Runs with or without a glossary: an empty glossary must not hide unexplained jargon.
  const prose = collectProse({ overview: ir.overview, catalog: ir.catalog, disclosure: ir.disclosure }).join("\n");
  const explained = new Set(glossary.map((g) => String(g.term || "").toLowerCase()));
  const builtin = new Set(
    BUILTIN_GLOSSARY.flatMap((g) => [String(g.term || "").toLowerCase(), ...(Array.isArray(g.aliases) ? g.aliases.map((a) => String(a || "").toLowerCase()) : [])]).filter(Boolean),
  );
  for (const term of EXTRA_JARGON) {
    if (termUsedIn(prose, term) && !explained.has(term.toLowerCase()) && !builtin.has(term.toLowerCase())) {
      warn("G1", "$.glossary", `Jargon "${term}" is used but not explained in glossary`);
    }
  }
  if (ir.overview && !String(ir.overview.lead || "").trim()) {
    warn("G1", "$.overview.lead", "No plain-language lead sentence; add a one-sentence summary a non-expert can understand.");
  }

  // ---- G1: overview field shapes the page reads ----
  if (ir.overview && typeof ir.overview === "object" && !Array.isArray(ir.overview)) {
    const o = ir.overview;
    const op = "$.overview";
    if (o.lead !== undefined && o.lead !== null && typeof o.lead !== "string") {
      shapeFail(`${op}.lead`, `expected a string, got ${got(o.lead)} — the page shows this as the overview's lead paragraph.`);
    }
    if (o.what_it_does !== undefined && o.what_it_does !== null) {
      if (!Array.isArray(o.what_it_does)) {
        shapeFail(`${op}.what_it_does`, `expected an array of { title, body }, got ${got(o.what_it_does)} — the page renders one "它做什么" card per item.`);
      } else {
        o.what_it_does.forEach((card, cIdx) => {
          const cp = `${op}.what_it_does[${cIdx}]`;
          if (!card || typeof card !== "object" || Array.isArray(card)) {
            shapeFail(cp, `expected an object { title, body }, got ${got(card)} — the page reads \`title\` and \`body\` from each card; anything else renders a blank card.`);
            return;
          }
          if (!isNonEmptyStr(card.title)) shapeFail(`${cp}.title`, `expected a non-empty string, got ${got(card.title)} — this is the card's heading; without it the card renders a blank heading.`);
          if (!isNonEmptyStr(card.body)) shapeFail(`${cp}.body`, `expected a non-empty string, got ${got(card.body)} — this is the card's text; without it the card renders an empty body.`);
        });
      }
    }
    if (o.how_it_works !== undefined && o.how_it_works !== null) {
      checkStrArray(`${op}.how_it_works`, o.how_it_works, "the page lists these step by step in the overview tab; a string breaks the list and the rest of the tab stays blank.");
    }
    if (o.when_to_use !== undefined && o.when_to_use !== null) {
      checkStrArray(`${op}.when_to_use`, o.when_to_use, 'the page lists these as "什么时候用" (whenList.map throws on a string and the rest of the tab stays blank).');
    }
    if (o.not_for !== undefined && o.not_for !== null) {
      checkStrArray(`${op}.not_for`, o.not_for, 'the page lists these as "不适合用"; a wrong shape leaves the list blank.');
    }
    if (o.quotes !== undefined && o.quotes !== null) {
      checkStrArray(`${op}.quotes`, o.quotes, "the page renders these as original quotation blocks; a wrong shape leaves them out.");
    }
    if (o.deps !== undefined && o.deps !== null && typeof o.deps !== "string") {
      shapeFail(`${op}.deps`, `expected a string, got ${got(o.deps)} — the page prints this as the dependency line under the overview.`);
    }
    if (o.how_to_use !== undefined && o.how_to_use !== null) {
      const h = o.how_to_use;
      const hp = `${op}.how_to_use`;
      if (!h || typeof h !== "object" || Array.isArray(h)) {
        shapeFail(hp, `expected an object { inputs, prompts, usage_note }, got ${got(h)} — the page renders the whole "怎么用" tab from this object; the old [{ title, body }] array leaves the tab blank.`);
      } else {
        if (h.inputs !== undefined && h.inputs !== null) {
          if (!Array.isArray(h.inputs)) {
            shapeFail(`${hp}.inputs`, `expected an array of { name, desc }, got ${got(h.inputs)} — the page renders one input row per entry.`);
          } else {
            h.inputs.forEach((input, iIdx) => {
              const ip = `${hp}.inputs[${iIdx}]`;
              if (!input || typeof input !== "object" || Array.isArray(input)) {
                shapeFail(ip, `expected an object { name, desc }, got ${got(input)} — the page reads \`name\` and \`desc\` from each input row; anything else renders an empty row.`);
                return;
              }
              if (!isNonEmptyStr(input.name)) shapeFail(`${ip}.name`, `expected a non-empty string, got ${got(input.name)} — this is the input row's name; without it the row renders blank.`);
              if (!isNonEmptyStr(input.desc)) shapeFail(`${ip}.desc`, `expected a non-empty string, got ${got(input.desc)} — this is the input row's description text.`);
              if (input.required !== undefined && typeof input.required !== "boolean") {
                shapeFail(`${ip}.required`, `expected a boolean, got ${got(input.required)} — the page uses it to mark required inputs.`);
              }
              if (input.short !== undefined && input.short !== null && typeof input.short !== "string") {
                shapeFail(`${ip}.short`, `expected a string, got ${got(input.short)} — the page shows it as the input's short label.`);
              }
            });
          }
        }
        if (h.prompts !== undefined && h.prompts !== null) {
          checkStrArray(`${hp}.prompts`, h.prompts, 'the page shows each one as a copyable example in the "怎么用" tab.');
        }
        if (h.usage_note !== undefined && h.usage_note !== null && typeof h.usage_note !== "string") {
          shapeFail(`${hp}.usage_note`, `expected a string, got ${got(h.usage_note)} — the page prints this note under the usage examples.`);
        }
      }
    }
    if (o.quality_and_output !== undefined && o.quality_and_output !== null) {
      const q = o.quality_and_output;
      const qp = `${op}.quality_and_output`;
      if (!q || typeof q !== "object" || Array.isArray(q)) {
        shapeFail(qp, `expected an object { deliverables, quality_levers }, got ${got(q)} — the page renders the quality & deliverables section from this object; the old [{ title, body }] array leaves the section blank.`);
      } else {
        if (q.deliverables !== undefined && q.deliverables !== null) {
          checkStrArray(`${qp}.deliverables`, q.deliverables, "the page lists these as the deliverable checklist.");
        }
        if (q.quality_levers !== undefined && q.quality_levers !== null) {
          if (!Array.isArray(q.quality_levers)) {
            shapeFail(`${qp}.quality_levers`, `expected an array of { factor, impact }, got ${got(q.quality_levers)} — the page renders one lever row per item.`);
          } else {
            q.quality_levers.forEach((lever, lIdx) => {
              const lp = `${qp}.quality_levers[${lIdx}]`;
              if (!lever || typeof lever !== "object" || Array.isArray(lever)) {
                shapeFail(lp, `expected an object { factor, impact }, got ${got(lever)} — the page reads \`factor\` and \`impact\` from each lever row; anything else renders an empty row.`);
                return;
              }
              if (!isNonEmptyStr(lever.factor)) shapeFail(`${lp}.factor`, `expected a non-empty string, got ${got(lever.factor)} — this is the lever row's factor name.`);
              if (!isNonEmptyStr(lever.impact)) shapeFail(`${lp}.impact`, `expected a non-empty string, got ${got(lever.impact)} — this is the lever row's impact text.`);
            });
          }
        }
      }
    }
  }

  const flow = ir.flow || {};
  if (!ENUMS.topology.has(flow.topology)) fail("G1", "$.flow.topology", `Invalid topology "${flow.topology}" (expected one of: ${[...ENUMS.topology].join("/")})`);
  if (!ENUMS.mascot.has(flow.mascot)) fail("G1", "$.flow.mascot", `Invalid mascot "${flow.mascot}" (expected one of: ${[...ENUMS.mascot].join("/")})`);

  const nodes = Array.isArray(flow.nodes) ? flow.nodes : [];
  const edges = Array.isArray(flow.edges) ? flow.edges : [];
  const scenarios = Array.isArray(flow.scenarios) ? flow.scenarios : [];
  const envToggles = Array.isArray(ir.env_toggles) ? ir.env_toggles : [];

  // ---- G1: fields the page does not read are named as such (v1.1 only; v1.0 keeps its
  // historical fields). Keys outside IR_FIELDS render as nothing — invented fields like
  // overview.preflight or output.lines are silently dropped by the page.
  if (isV11) {
    const checkFields = (obj, fieldsKey, at) => {
      const allowed = IR_FIELDS[fieldsKey];
      if (!allowed || !obj || typeof obj !== "object" || Array.isArray(obj)) return;
      for (const key of Object.keys(obj)) {
        if (!allowed.includes(key)) {
          warn("G1", `${at}.${key}`, `the page does not read this field (allowed: ${allowed.join(", ")}) — see references/ir-fields.md in the PaintSkills Skill`);
        }
      }
    };
    checkFields(ir.overview, "overview", "$.overview");
    const ov = ir.overview && typeof ir.overview === "object" && !Array.isArray(ir.overview) ? ir.overview : {};
    if (ov.how_to_use && typeof ov.how_to_use === "object" && !Array.isArray(ov.how_to_use)) {
      checkFields(ov.how_to_use, "overview.how_to_use", "$.overview.how_to_use");
      (Array.isArray(ov.how_to_use.inputs) ? ov.how_to_use.inputs : []).forEach((input, iIdx) => {
        checkFields(input, "overview.how_to_use.inputs[]", `$.overview.how_to_use.inputs[${iIdx}]`);
      });
    }
    if (ov.quality_and_output && typeof ov.quality_and_output === "object" && !Array.isArray(ov.quality_and_output)) {
      checkFields(ov.quality_and_output, "overview.quality_and_output", "$.overview.quality_and_output");
      (Array.isArray(ov.quality_and_output.quality_levers) ? ov.quality_and_output.quality_levers : []).forEach((lever, lIdx) => {
        checkFields(lever, "overview.quality_and_output.quality_levers[]", `$.overview.quality_and_output.quality_levers[${lIdx}]`);
      });
    }
    nodes.forEach((n, nIdx) => checkFields(n, "flow.nodes[]", `$.flow.nodes[${nIdx}]`));
    edges.forEach((e, eIdx) => checkFields(e, "flow.edges[]", `$.flow.edges[${eIdx}]`));
    scenarios.forEach((sc, sIdx) => {
      checkFields(sc, "flow.scenarios[]", `$.flow.scenarios[${sIdx}]`);
      (Array.isArray(sc.steps) ? sc.steps : []).forEach((st, stIdx) => {
        checkFields(st, "flow.scenarios[].steps[]", `$.flow.scenarios[${sIdx}].steps[${stIdx}]`);
      });
      if (sc.output && typeof sc.output === "object" && !Array.isArray(sc.output)) {
        checkFields(sc.output, "flow.scenarios[].output", `$.flow.scenarios[${sIdx}].output`);
      }
      if (sc.if_bypassed && typeof sc.if_bypassed === "object" && !Array.isArray(sc.if_bypassed)) {
        checkFields(sc.if_bypassed, "flow.scenarios[].if_bypassed", `$.flow.scenarios[${sIdx}].if_bypassed`);
      }
    });
    checkFields(ir.disclosure, "disclosure", "$.disclosure");
    (Array.isArray(ir.catalog) ? ir.catalog : []).forEach((group, gIdx) => {
      checkFields(group, "catalog[]", `$.catalog[${gIdx}]`);
      (Array.isArray(group?.items) ? group.items : []).forEach((item, iIdx) => {
        checkFields(item, "catalog[].items[]", `$.catalog[${gIdx}].items[${iIdx}]`);
        if (item && typeof item === "object" && item.do_dont && typeof item.do_dont === "object" && !Array.isArray(item.do_dont)) {
          checkFields(item.do_dont, "catalog[].items[].do_dont", `$.catalog[${gIdx}].items[${iIdx}].do_dont`);
        }
      });
    });
    envToggles.forEach((toggle, tIdx) => checkFields(toggle, "env_toggles[]", `$.env_toggles[${tIdx}]`));
    glossary.forEach((entry, gIdx) => checkFields(entry, "glossary[]", `$.glossary[${gIdx}]`));
  }

  // v1.1: every env toggle needs a unique non-empty id (the Tab 2 switches key on it, and
  // every requires_env / when_env points at it) and a non-empty label (the switch's text).
  const seenToggleIds = new Set();
  envToggles.forEach((toggle, tIdx) => {
    if (!isV11 || !toggle || typeof toggle !== "object" || Array.isArray(toggle)) return;
    const tp = `$.env_toggles[${tIdx}]`;
    if (!isNonEmptyStr(toggle.id)) {
      fail("G1", `${tp}.id`, `expected a non-empty string, got ${got(toggle.id)} — the Tab 2 switches key on it, and requires_env / when_env point at it.`);
    } else if (seenToggleIds.has(toggle.id)) {
      fail("G1", `${tp}.id`, `Duplicate env toggle id "${toggle.id}"`);
    } else seenToggleIds.add(toggle.id);
    if (!isNonEmptyStr(toggle.label)) fail("G1", `${tp}.label`, `expected a non-empty string, got ${got(toggle.label)} — this is the switch's text on Tab 2; without it the switch renders blank.`);
    if (toggle.token_delta !== undefined && toggle.token_delta !== null && !Number.isInteger(toggle.token_delta)) {
      fail("G1", `${tp}.token_delta`, `expected an integer token delta, got ${got(toggle.token_delta)}`);
    }
    if (toggle.capability_note !== undefined && toggle.capability_note !== null && typeof toggle.capability_note !== "string") {
      fail("G1", `${tp}.capability_note`, `expected a string, got ${got(toggle.capability_note)}`);
    }
  });

  const envIds = new Set(envToggles.map((t) => t.id));
  const nodeIds = new Set();
  const edgeIds = new Set();

  // ---- Plain-language gate: reader-facing summaries are written for a non-expert ----
  // No untranslated English sentences; script/file names only with a plain explanation.
  const flowSkipKeys = new Set([
    ...NOT_READER_SUMMARY_KEYS,
    "node", "edge", "edge_by_env", "is_reject", "when_env", "skip_when_env", "env_variant", "context_files", "assets", "mutated_rule_id", "severity",
  ]);
  const readerProse = [
    ...collectReaderProse(ir.overview, "$.overview", []),
    ...collectReaderProse(ir.catalog, "$.catalog", []),
    ...collectReaderProse(ir.presets, "$.presets", []),
    ...collectReaderProse({ nodes, scenarios }, "$.flow", [], flowSkipKeys),
  ];
  const explainedTerms = new Set([
    ...glossary.map((g) => String(g.term || "").toLowerCase()),
    ...BUILTIN_GLOSSARY.flatMap((g) => [String(g.term || "").toLowerCase(), ...(Array.isArray(g.aliases) ? g.aliases.map((a) => String(a || "").toLowerCase()) : [])]).filter(Boolean),
  ]);
  for (const { path, text } of readerProse) {
    const run = String(text).match(ENGLISH_RUN);
    if (run) {
      fail("G1", path, `Untranslated English sentence "${run[0].slice(0, 60)}": rewrite it in the reader's language (original wording belongs in overview.quotes).`);
    }
    const fileHit = (String(text).match(FILE_TOKEN) || []).find((t) => !explainedTerms.has(t.toLowerCase()) && !NOT_A_FILE.has(t.toLowerCase()));
    if (fileHit) {
      warn("G1", path, `Script/file name "${fileHit}" in reader-facing text: keep code names in code/short_title/source_ref, or describe what the file does in plain words.`);
    }
  }

  // ---- G4: Visual & Word-Count Budget + Node Validation ----
  if (nodes.length < 3 || nodes.length > 9) {
    fail("G4", "$.flow.nodes", `Node count must be between 3 and 9, got ${nodes.length}`);
  }

  nodes.forEach((n, idx) => {
    const p = `$.flow.nodes[${idx}]`;
    // v1.1: `order`/`lane` are required — the canvas places each node at column `order`,
    // row `lane`; a node without them collapses into column 0 / row 0 on top of the others.
    if (isV11) {
      if (!Number.isInteger(n.order) || n.order < 0) {
        fail("G1", `${p}.order`, `expected a non-negative integer, got ${got(n.order)} — \`order\` is the canvas COLUMN; without it every node falls into column 0 and the nodes stack on top of each other.`);
      }
      if (!Number.isInteger(n.lane) || n.lane < 0) {
        fail("G1", `${p}.lane`, `expected a non-negative integer, got ${got(n.lane)} — \`lane\` is the ROW inside its column; without it every node falls into row 0 and the nodes stack on top of each other.`);
      }
    }
    if (!n.id) fail("G1", `${p}.id`, "Missing node id");
    else if (nodeIds.has(n.id)) fail("G1", `${p}.id`, `Duplicate node id "${n.id}"`);
    else nodeIds.add(n.id);

    if (!ENUMS.stage.has(n.stage)) fail("G1", `${p}.stage`, `Invalid stage "${n.stage}" (expected one of: ${[...ENUMS.stage].join("/")})`);
    if (!ENUMS.nodeKind.has(n.kind)) fail("G1", `${p}.kind`, `Invalid kind "${n.kind}" (expected one of: ${[...ENUMS.nodeKind].join("/")})`);

    if (!n.label) {
      fail("G4", `${p}.label`, "Node label is required");
    } else if (weightedLen(n.label) > 28) {
      fail("G4", `${p}.label`, `Node label "${n.label}" exceeds budget (<=12 CJK or 28 ASCII chars)`);
    }

    if (Array.isArray(n.rules_preview)) {
      if (n.rules_preview.length > 3) {
        fail("G4", `${p}.rules_preview`, `Max 3 rules_preview items per node, got ${n.rules_preview.length}`);
      }
      n.rules_preview.forEach((r, rIdx) => {
        if (weightedLen(r) > 48) {
          fail("G4", `${p}.rules_preview[${rIdx}]`, `Rule preview "${r}" exceeds 22 CJK char budget`);
        }
      });
    }

    if (n.requires_env && !envIds.has(n.requires_env)) {
      fail("G5", `${p}.requires_env`, `Undeclared env toggle "${n.requires_env}"`);
    }
  });

  // ---- G4: Layout fit — run the real layout; every node box must stay inside the canvas ----
  if (nodeIds.size === nodes.length && nodes.length >= 3) {
    try {
      const layout = computeLayout({ ...flow, nodes, edges });
      const vb = String(layout.viewBox || "").trim().split(/\s+/).map(Number);
      const canvasW = Number.isFinite(vb[2]) ? vb[2] : CANVAS_W;
      const canvasH = Number.isFinite(vb[3]) ? vb[3] : CANVAS_H;
      layout.nodes.forEach((box) => {
        const idx = nodes.findIndex((n) => n.id === box.id);
        const outside = box.x < -0.5 || box.y < -0.5 || box.x + box.w > canvasW + 0.5 || box.y + box.h > canvasH + 0.5;
        if (!outside) return;
        const columns = new Set(nodes.map((n) => n.order ?? 0)).size;
        fail(
          "G4",
          `$.flow.nodes[${idx}].order`,
          `Node "${box.id}" is drawn outside the canvas (x ${Math.round(box.x)}..${Math.round(box.x + box.w)}, canvas width ${canvasW}). ` +
            `\`order\` is a COLUMN and \`lane\` is a ROW: ${columns} distinct order values put the nodes in ${columns} side-by-side columns. ` +
            `Use at most 5 columns and stack related steps in one column on different lanes.`
        );
      });
      (layout.labelCollisions || []).forEach((id) => {
        const i = edges.findIndex((e) => e.id === id);
        warn("G4", `$.flow.edges[${i}].label`, `Edge "${id}" has a label that would be drawn over a node even after the layout moved it; shorten it or remove it.`);
      });
    } catch (err) {
      warn("G4", "$.flow.nodes", `Layout could not be computed: ${err.message}`);
    }
  }

  // ---- G5: Edges & Scenarios Connectivity ----
  edges.forEach((e, idx) => {
    const p = `$.flow.edges[${idx}]`;
    if (!e.id) fail("G1", `${p}.id`, "Missing edge id");
    else if (edgeIds.has(e.id)) fail("G1", `${p}.id`, `Duplicate edge id "${e.id}"`);
    else edgeIds.add(e.id);

    if (!nodeIds.has(e.from)) fail("G5", `${p}.from`, `Unknown source node "${e.from}"`);
    if (!nodeIds.has(e.to)) fail("G5", `${p}.to`, `Unknown target node "${e.to}"`);
    if (e.when_env && typeof e.when_env === "object") {
      for (const ek of Object.keys(e.when_env)) {
        if (!envIds.has(ek)) fail("G5", `${p}.when_env.${ek}`, `Undeclared env toggle "${ek}"`);
      }
    }
  });

  let hitCount = 0;
  let missCount = 0;
  let violationCount = 0;
  const catalogItemById = new Map();
  for (const g of Array.isArray(ir.catalog) ? ir.catalog : []) {
    for (const it of Array.isArray(g?.items) ? g.items : []) {
      if (it && typeof it.id === "string" && it.id) catalogItemById.set(it.id, it);
    }
  }
  const seenScenarioIds = new Set();
  scenarios.forEach((sc, sIdx) => {
    const p = `$.flow.scenarios[${sIdx}]`;
    // v1.1: a scenario needs its context files (they may be empty) and its output card —
    // without the card the right-hand "你会得到什么" column stays empty for this scenario.
    // id / title / prompt are the scenario button and the quoted request; the buttons key
    // on id, so two scenarios sharing one id would both highlight the first scenario.
    if (isV11) {
      if (!Array.isArray(sc.context_files)) {
        fail("G1", `${p}.context_files`, `expected an array of file paths (may be empty), got ${got(sc.context_files)} — the page lists these as the scenario's "附带的上下文文件".`);
      } else {
        sc.context_files.forEach((cf, cIdx) => {
          if (!isNonEmptyStr(cf)) fail("G1", `${p}.context_files[${cIdx}]`, `expected a non-empty string file path, got ${got(cf)} — the page lists each entry as a context file.`);
        });
      }
      if (!sc.output || typeof sc.output !== "object" || Array.isArray(sc.output)) {
        fail("G1", `${p}.output`, `expected an output card object, got ${got(sc.output)} — without it the right-hand card "你会得到什么" stays empty.`);
      }
      if (!isNonEmptyStr(sc.id)) {
        fail("G1", `${p}.id`, `expected a non-empty string, got ${got(sc.id)} — the scenario buttons and their selected state key on it; without it every button selects the first scenario.`);
      } else if (seenScenarioIds.has(sc.id)) {
        fail("G1", `${p}.id`, `Duplicate scenario id "${sc.id}"`);
      } else seenScenarioIds.add(sc.id);
      if (!isNonEmptyStr(sc.title)) fail("G1", `${p}.title`, `expected a non-empty string, got ${got(sc.title)} — without it the scenario button has no text.`);
      if (!isNonEmptyStr(sc.prompt)) fail("G1", `${p}.prompt`, `expected a non-empty string, got ${got(sc.prompt)} — without it the "需求引用" quote bubble is empty.`);
    }
    if (!ENUMS.outcome.has(sc.outcome)) {
      fail("G1", `${p}.outcome`, `Invalid scenario outcome "${sc.outcome}" (expected one of: ${[...ENUMS.outcome].join("/")})`);
    } else if (sc.outcome === "hit") {
      hitCount++;
    } else if (sc.outcome === "violation") {
      violationCount++;
      if (!isNonEmptyStr(sc.guard_refusal) && !isNonEmptyStr(sc.reject_reason)) {
        fail("G5", `${p}.guard_refusal`, 'violation scenario must provide non-empty "guard_refusal" explaining why the guard blocked');
      }
      if (sc.mutated_rule_id !== undefined && sc.mutated_rule_id !== null) {
        const targetRule = catalogItemById.get(sc.mutated_rule_id);
        if (!targetRule) {
          fail("G5", `${p}.mutated_rule_id`, `Unknown catalog rule id "${sc.mutated_rule_id}"`);
        } else if (targetRule.level && targetRule.level !== "redline") {
          warn("G7", `${p}.mutated_rule_id`, `mutated_rule_id "${sc.mutated_rule_id}" points to a "${targetRule.level}" rule rather than a "redline"`);
        }
      }
      if (sc.if_bypassed !== undefined && sc.if_bypassed !== null) {
        if (typeof sc.if_bypassed !== "object" || Array.isArray(sc.if_bypassed)) {
          shapeFail(`${p}.if_bypassed`, `expected an object { title, symptom, severity? }, got ${got(sc.if_bypassed)}`);
        } else {
          if (!isNonEmptyStr(sc.if_bypassed.title)) shapeFail(`${p}.if_bypassed.title`, `expected a non-empty string, got ${got(sc.if_bypassed.title)}`);
          if (!isNonEmptyStr(sc.if_bypassed.symptom)) shapeFail(`${p}.if_bypassed.symptom`, `expected a non-empty string, got ${got(sc.if_bypassed.symptom)}`);
          if (sc.if_bypassed.severity !== undefined && !ENUMS.findingSeverity.has(sc.if_bypassed.severity)) {
            fail("G1", `${p}.if_bypassed.severity`, `Invalid if_bypassed.severity "${sc.if_bypassed.severity}" (expected one of: ${[...ENUMS.findingSeverity].join("/")})`);
          }
        }
      }
    } else {
      missCount++;
      if (!sc.reject_reason || !String(sc.reject_reason).trim()) {
        fail("G5", `${p}.reject_reason`, "miss scenario must provide non-empty reject_reason");
      }
      // v1.1: the red shield on the last step shows exactly this line — without it the
      // shield falls back to its default text (or to another miss scenario's line).
      if (isV11 && !isNonEmptyStr(sc.reject_short)) {
        fail("G1", `${p}.reject_short`, `expected a non-empty string, got ${got(sc.reject_short)} — the red shield on the last step shows exactly this line; without it the shield keeps its default text "超出本 Skill 作用域", or another miss scenario's line.`);
      }
    }

    if (sc.output && !ENUMS.outputKind.has(sc.output.kind)) {
      fail("G1", `${p}.output.kind`, `Invalid output kind "${sc.output.kind}" (expected one of: ${[...ENUMS.outputKind].join("/")})`);
    }
    if (sc.output && typeof sc.output === "object" && !Array.isArray(sc.output) && ENUMS.outputKind.has(sc.output.kind)) {
      checkScenarioOutput(`${p}.output`, sc.output);
    }

    const steps = Array.isArray(sc.steps) ? sc.steps : [];
    if (!steps.length) fail("G5", `${p}.steps`, "Scenario must have at least 1 step");
    steps.forEach((st, stIdx) => {
      const sp = `${p}.steps[${stIdx}]`;
      // \`action\` is the step's title in the page timeline; a step written as { title, ... }
      // renders an empty timeline title.
      if (!st || typeof st !== "object" || Array.isArray(st)) {
        shapeFail(sp, `expected a step object, got ${got(st)} — the page renders each timeline entry (title from \`action\`, text from \`detail\`) from this object.`);
        return;
      }
      if (!isNonEmptyStr(st.action)) {
        shapeFail(`${sp}.action`, `expected a non-empty string, got ${got(st.action)} — this is the step's title in the timeline; the page reads \`action\`, not \`title\`.`);
      }
      if (st.detail !== undefined && st.detail !== null && typeof st.detail !== "string") {
        shapeFail(`${sp}.detail`, `expected a string, got ${got(st.detail)} — the page prints it as the step's detail text under the title.`);
      }
      if (st.is_reject !== undefined && typeof st.is_reject !== "boolean") {
        shapeFail(`${sp}.is_reject`, `expected a boolean, got ${got(st.is_reject)} — the page uses it to style the reject-shield step.`);
      }
      // v1.1: from the second step on the guide cat needs an arrow to walk into this step —
      // a non-empty `edge`, or a non-empty `edge_by_env` picking one by switch state. The
      // first step has no arrow to walk (edge: null is the normal shape there).
      if (isV11 && stIdx >= 1 && !isNonEmptyStr(st.edge) && !(Array.isArray(st.edge_by_env) && st.edge_by_env.length > 0)) {
        fail("G1", `${sp}.edge`, `expected a non-empty edge id (or a non-empty edge_by_env array), got ${got(st.edge)} — the guide cat walks this arrow into the step; from the second step on there is no arrow without it.`);
      }
      // v1.1: `is_reject` is the explicit "this is the rejection" marker on a "__reject__"
      // step. The last step of a miss shows the red shield anyway; without the marker the
      // shield (and the guide cat's reject position) only appear if this step IS the last.
      if (isV11 && st.edge === "__reject__" && st.is_reject !== true) {
        fail("G1", `${sp}.is_reject`, `expected true on a "__reject__" step, got ${got(st.is_reject)} — \`is_reject\` marks the rejection: without it the red shield and the guide cat's reject position only happen if this step happens to be the last one.`);
      }
      if (!nodeIds.has(st.node)) fail("G5", `${sp}.node`, `Unknown node "${st.node}"`);
      if (st.edge && st.edge !== "__reject__" && !edgeIds.has(st.edge)) {
        fail("G5", `${sp}.edge`, `Unknown edge "${st.edge}"`);
      }
      // The cat animates ALONG the step's edge INTO the step's node, so that edge must
      // end at this step's node and start at the previous step's node.
      const checkEdgePath = (eid, ePath) => {
        const edge = edges.find((e) => e.id === eid);
        if (!edge) return;
        if (edge.to !== st.node) {
          fail("G5", ePath, `Edge "${eid}" ends at node "${edge.to}" but this step is at node "${st.node}": the cat would animate along the wrong path. Use an edge whose target is "${st.node}".`);
          return;
        }
        const prev = stIdx > 0 ? steps[stIdx - 1] : null;
        const prevKnown = Boolean(prev) && ![prev, st].some((s) => s.when_env || s.skip_when_env);
        if (prevKnown && edge.from !== prev.node) {
          fail("G5", ePath, `Edge "${eid}" starts at node "${edge.from}" but the previous step is at node "${prev.node}": add an edge "${prev.node}" -> "${st.node}", or reorder the steps.`);
        } else if (!prev) {
          warn("G5", ePath, `Step 1 carries edge "${eid}" but has no previous step; set "edge": null.`);
        }
      };
      if (st.edge && st.edge !== "__reject__") checkEdgePath(st.edge, `${sp}.edge`);
      if (Array.isArray(st.edge_by_env)) {
        st.edge_by_env.forEach((rule, rIdx) => {
          const eid = rule.edge ?? rule.default;
          if (eid && eid !== "__reject__" && !edgeIds.has(eid)) {
            fail("G5", `${sp}.edge_by_env[${rIdx}]`, `Unknown conditional edge "${eid}"`);
          }
          const condEdge = edges.find((e) => e.id === eid);
          if (condEdge && condEdge.to !== st.node) {
            fail("G5", `${sp}.edge_by_env[${rIdx}]`, `Conditional edge "${eid}" ends at node "${condEdge.to}" but this step is at node "${st.node}"`);
          }
          if (rule.when) {
            for (const ek of Object.keys(rule.when)) {
              if (!envIds.has(ek)) fail("G5", `${sp}.edge_by_env[${rIdx}].when.${ek}`, `Undeclared env toggle "${ek}"`);
            }
          }
        });
      }
      if (st.when_env) {
        for (const ek of Object.keys(st.when_env)) {
          if (!envIds.has(ek)) fail("G5", `${sp}.when_env.${ek}`, `Undeclared env toggle "${ek}"`);
        }
      }
    });
  });

  if (hitCount < 1) fail("G5", "$.flow.scenarios", "Must include at least 1 outcome=\"hit\" scenario");
  if (missCount < 1) fail("G5", "$.flow.scenarios", "Must include at least 1 outcome=\"miss\" boundary scenario");

  // ---- G2 & G3: Anti-Hallucination & Zero-Omission Coverage against scan-manifest ----
  // Preset items are collected up front: their source_ref runs through checkRef below
  // (SKILL.md Ground Rule 8: a preset's source_ref counts for coverage too).
  const presetItems = Array.isArray(ir.presets?.items) ? ir.presets.items : [];
  const referencedFiles = new Set();
  const manifestMap = manifest ? new Map((manifest.files || []).map((f) => [f.path, f])) : null;

  function checkRef(filePath, lines, jsonPath) {
    if (!filePath) return;
    referencedFiles.add(filePath);
    if (!manifestMap) return;
    const entry = manifestMap.get(filePath);
    if (!entry) {
      fail("G2", jsonPath, `Hallucinated file reference "${filePath}" not found in scan-manifest.json`);
      return;
    }
    if (Array.isArray(lines) && lines.length === 2) {
      const [start, end] = lines;
      if (start < 1 || end < start || (entry.line_count > 0 && end > entry.line_count)) {
        fail("G2", `${jsonPath}.lines`, `Line range [${start}, ${end}] out of bounds for "${filePath}" (total ${entry.line_count} lines)`);
      }
    }
  }

  nodes.forEach((n, idx) => {
    (n.assets || []).forEach((a, aIdx) => checkRef(a, null, `$.flow.nodes[${idx}].assets[${aIdx}]`));
    if (n.source_ref) checkRef(n.source_ref.file, n.source_ref.lines, `$.flow.nodes[${idx}].source_ref`);
  });
  // A preset's source_ref is a citation like any other: it counts for coverage (G3)
  // and is checked against the manifest (G2) the same way.
  presetItems.forEach((p, iIdx) => {
    if (p && typeof p === "object" && p.source_ref) {
      checkRef(p.source_ref.file, p.source_ref.lines, `$.presets.items[${iIdx}].source_ref`);
    }
  });

  const manifestPaths = new Set(((manifest && manifest.files) || []).map((f) => f.path.toLowerCase()));
  const manifestBases = new Set(((manifest && manifest.files) || []).map((f) => f.path.split("/").pop().toLowerCase()));
  const seenGroupIds = new Set();
  (ir.catalog || []).forEach((g, gIdx) => {
    // v1.1: a rule group needs its filter key (unique non-empty group_id), its title and
    // its items — the page drops a group without a title or without items entirely.
    if (isV11 && g && typeof g === "object" && !Array.isArray(g)) {
      const gp = `$.catalog[${gIdx}]`;
      if (!isNonEmptyStr(g.group_id)) {
        fail("G1", `${gp}.group_id`, `expected a non-empty string, got ${got(g.group_id)} — the group filter buttons key on it; without it the group cannot be filtered.`);
      } else if (seenGroupIds.has(g.group_id)) {
        fail("G1", `${gp}.group_id`, `Duplicate group_id "${g.group_id}"`);
      } else seenGroupIds.add(g.group_id);
      if (!isNonEmptyStr(g.group_title)) fail("G1", `${gp}.group_title`, `expected a non-empty string, got ${got(g.group_title)} — the page drops a rule group without a title entirely.`);
      if (!Array.isArray(g.items) || !g.items.length) {
        fail("G1", `${gp}.items`, `expected a non-empty array of rules, got ${got(g.items)} — the page drops an empty rule group entirely.`);
      }
    }
    (g.items || []).forEach((it, iIdx) => {
      if (it.severity && !ENUMS.severity.has(it.severity)) {
        fail("G1", `$.catalog[${gIdx}].items[${iIdx}].severity`, `Invalid severity "${it.severity}" (expected one of: ${[...ENUMS.severity].join("/")})`);
      }
      if (it.level !== undefined && it.level !== null && !ENUMS.ruleLevel.has(it.level)) {
        fail("G1", `$.catalog[${gIdx}].items[${iIdx}].level`, `Invalid level "${it.level}" (redline/checked/required/advice)`);
      }
      // v1.1: title/summary/level are required — an item without them is drawn as an empty
      // rule card, and the level filter and sort skip it entirely.
      if (isV11) {
        if (!isNonEmptyStr(it.title)) fail("G1", `$.catalog[${gIdx}].items[${iIdx}].title`, `expected a non-empty string, got ${got(it.title)} — without it the rule card is drawn without a title.`);
        if (!isNonEmptyStr(it.summary)) fail("G1", `$.catalog[${gIdx}].items[${iIdx}].summary`, `expected a non-empty string, got ${got(it.summary)} — without it the rule card is drawn without text.`);
        if (it.level === undefined || it.level === null) {
          fail("G1", `$.catalog[${gIdx}].items[${iIdx}].level`, `v1.1 rules need a level (one of ${[...ENUMS.ruleLevel].join("/")}); without it the level filter and sort skip the rule.`);
        }
        if (it.level === "redline" && !(it.do_dont && typeof it.do_dont === "object" && !Array.isArray(it.do_dont))) {
          warn("G1", `$.catalog[${gIdx}].items[${iIdx}].do_dont`, "a redline without `do_dont` has no wrong-way / right-way strip; add one concrete wrong way and one right way.");
        }
        // v1.1: a written do_dont needs both halves — the "× 别这么做 / ✓ 正确做法" strip
        // renders half-empty otherwise.
        if (it.do_dont && typeof it.do_dont === "object" && !Array.isArray(it.do_dont)) {
          if (!isNonEmptyStr(it.do_dont.do)) fail("G1", `$.catalog[${gIdx}].items[${iIdx}].do_dont.do`, `expected a non-empty string, got ${got(it.do_dont.do)} — without it the "✓ 正确做法" half of the strip renders empty.`);
          if (!isNonEmptyStr(it.do_dont.dont)) fail("G1", `$.catalog[${gIdx}].items[${iIdx}].do_dont.dont`, `expected a non-empty string, got ${got(it.do_dont.dont)} — without it the "× 别这么做" half of the strip renders empty.`);
        }
      }
      if (it.source_ref) {
        checkRef(it.source_ref.file, it.source_ref.lines, `$.catalog[${gIdx}].items[${iIdx}].source_ref`);
      }
      // Tab 3 is a rulebook for readers: an item titled with a file name is not a rule.
      const title = String(it.title || "").trim();
      const lower = title.toLowerCase();
      const looksLikeFile = manifestPaths.has(lower) || manifestBases.has(lower) || /^[a-z0-9_.-]+\.(mjs|cjs|js|ts|tsx|css|md|json|txt|sh|py|html?)$/i.test(title);
      if (looksLikeFile) {
        fail(
          "G3",
          `$.catalog[${gIdx}].items[${iIdx}].title`,
          `Catalog item title "${title}" is a file name. Tab 3 lists rules in the reader's language: put the file name in \`code\` or \`source_ref.file\` and describe the rule; list helper files in disclosure.omitted_interactive_demos.`
        );
      }
    });
  });

  // ---- G1: v1.1 required shapes for audit.files / related / forks ----
  // audit.files draws the 文件构成 bars in Tab 5; related/forks are the exit strip on Tab 1.
  // A field that is absent is not demanded here (audit itself is required above); what is
  // written must have the shape the page reads. v1.0 keeps its historical shapes unchecked.
  if (isV11) {
    if (ir.audit && typeof ir.audit === "object" && !Array.isArray(ir.audit)) {
      const auditFiles = ir.audit.files;
      if (!Array.isArray(auditFiles)) {
        fail("G1", "$.audit.files", `expected an array of { path, role, tokens }, got ${got(auditFiles)} — these are the "文件构成与 AI 阅读量" bars in Tab 5; copy them verbatim from scan-manifest.json → files.`);
      } else {
        auditFiles.forEach((f, fIdx) => {
          const fp = `$.audit.files[${fIdx}]`;
          if (!f || typeof f !== "object" || Array.isArray(f)) {
            fail("G1", fp, `expected an object { path, role, tokens }, got ${got(f)} — each file bar reads path, role and tokens from this object.`);
            return;
          }
          if (!isNonEmptyStr(f.path)) fail("G1", `${fp}.path`, `expected a non-empty string, got ${got(f.path)} — this is the file bar's label.`);
          if (!isNonEmptyStr(f.role)) fail("G1", `${fp}.role`, `expected a non-empty string, got ${got(f.role)} — this is the role tag on the file bar.`);
          if (!Number.isInteger(f.tokens) || f.tokens < 0) fail("G1", `${fp}.tokens`, `expected a non-negative integer, got ${got(f.tokens)} — tokens set the bar's length and the token count.`);
          for (const key of ["bytes", "line_count"]) {
            if (f[key] !== undefined && f[key] !== null && (!Number.isInteger(f[key]) || f[key] < 0)) {
              fail("G1", `${fp}.${key}`, `expected a non-negative integer, got ${got(f[key])} — the page prints it beside the bar.`);
            }
          }
        });
      }
    } else if (ir.audit !== undefined && ir.audit !== null) {
      // A truthy non-object audit ("x" / [] / 42) slips past the required-top-level check
      // above: without this, audit.files would be missing and Tab 5's strip silently gone.
      fail("G1", "$.audit", `expected an object { files: [...] }, got ${got(ir.audit)} — the "文件构成与 AI 阅读量" bars in Tab 5 read it; in this shape the whole strip silently disappears.`);
    }

    if (ir.related !== undefined && ir.related !== null) {
      if (!Array.isArray(ir.related)) {
        fail("G1", "$.related", `expected an array of strings or { id, name?, note?, href? }, got ${got(ir.related)} — the exit strip on Tab 1 renders one chip per entry.`);
      } else {
        ir.related.forEach((r, rIdx) => {
          const rp = `$.related[${rIdx}]`;
          if (isNonEmptyStr(r)) return;
          if (!r || typeof r !== "object" || Array.isArray(r)) {
            fail("G1", rp, `expected a non-empty string or an object { id }, got ${got(r)} — each exit chip needs the related skill's id.`);
            return;
          }
          if (!isNonEmptyStr(r.id)) fail("G1", `${rp}.id`, `expected a non-empty string, got ${got(r.id)} — this is the related skill's id; the chip's text falls back to it.`);
          for (const key of ["name", "note", "href"]) {
            if (r[key] !== undefined && r[key] !== null && typeof r[key] !== "string") {
              fail("G1", `${rp}.${key}`, `expected a string, got ${got(r[key])} — the page prints it on the exit chip.`);
            }
          }
        });
      }
    }

    if (ir.forks !== undefined && ir.forks !== null) {
      if (!Array.isArray(ir.forks)) {
        fail("G1", "$.forks", `expected an array of strings, got ${got(ir.forks)} — a fork is a string \`owner/repo@skill\`; an object renders as "[object Object]" on the page.`);
      } else {
        ir.forks.forEach((fk, kIdx) => {
          if (!isNonEmptyStr(fk)) fail("G1", `$.forks[${kIdx}]`, `expected a non-empty string, got ${got(fk)} — a fork is a string \`owner/repo@skill\`; an object renders as "[object Object]" on the page.`);
        });
      }
    }

    if (ir.variants !== undefined && ir.variants !== null) {
      if (!Array.isArray(ir.variants)) {
        fail("G1", "$.variants", `expected an array of variant objects { name, relation, note, ... }, got ${got(ir.variants)}`);
      } else {
        ir.variants.forEach((vr, vIdx) => {
          const vp = `$.variants[${vIdx}]`;
          if (!vr || typeof vr !== "object" || Array.isArray(vr)) {
            fail("G1", vp, `expected an object { name, relation, note }, got ${got(vr)}`);
            return;
          }
          if (!isNonEmptyStr(vr.name)) fail("G1", `${vp}.name`, `expected a non-empty string, got ${got(vr.name)}`);
          if (!ENUMS.variantRelation.has(vr.relation)) {
            fail("G1", `${vp}.relation`, `Invalid variant relation "${vr.relation}" (expected one of: ${[...ENUMS.variantRelation].join("/")})`);
          }
          if (!isNonEmptyStr(vr.note)) fail("G1", `${vp}.note`, `expected a non-empty string, got ${got(vr.note)}`);
          for (const key of ["id", "slug", "gh", "href", "install"]) {
            if (vr[key] !== undefined && vr[key] !== null && typeof vr[key] !== "string") {
              fail("G1", `${vp}.${key}`, `expected a string, got ${got(vr[key])}`);
            }
          }
          if (vr.stars !== undefined && vr.stars !== null && (!Number.isInteger(vr.stars) || vr.stars < 0)) {
            fail("G1", `${vp}.stars`, `expected a non-negative integer, got ${got(vr.stars)}`);
          }
        });
      }
    }
  }

  if (manifestMap) {
    const manifestFiles = manifest.files || [];
    const disclosureBlob = JSON.stringify(ir.disclosure || {}).toLowerCase();
    for (const f of manifestFiles) {
      if (f.role !== "reference" && f.role !== "script") continue;
      const base = f.path.split("/").pop().toLowerCase();
      const covered = referencedFiles.has(f.path) || disclosureBlob.includes(f.path.toLowerCase()) || disclosureBlob.includes(base);
      if (!covered) {
        fail("G3", `$.catalog / $.disclosure`, `Uncovered ${f.role} file "${f.path}": cite it in flow.nodes[].assets, a catalog item's or a preset item's source_ref (catalog[].items[].source_ref / presets.items[].source_ref), or disclosure.omitted_interactive_demos`);
      }
    }
  } else {
    warn("G2", "$", "No --manifest provided: skipped G2 anti-hallucination & G3 coverage verification.");
  }

  // ---- G3: presets catalogue strong checks (template_pack / skill_suite, v1.1) ----
  // presetItems is declared with the G2/G3 coverage state above (checkRef reads it there).
  if (isV11 && ["template_pack", "skill_suite"].includes(ir.meta?.archetype) && !presetItems.length) {
    fail("G3", "$.presets", `archetype "${ir.meta.archetype}" requires a non-empty presets.items catalogue in v1.1 (the template/skill gallery tab would be empty)`);
  }
  if (ir.presets !== undefined && ir.presets !== null) {
    if (typeof ir.presets !== "object" || Array.isArray(ir.presets)) {
      fail("G3", "$.presets", "presets must be an object { kind, items[] }");
    } else {
      if (ir.presets.kind !== undefined && !ENUMS.presetsKind.has(ir.presets.kind)) {
        fail("G3", "$.presets.kind", `Invalid presets.kind "${ir.presets.kind}" (theme_swatches/layout_wireframe/subskill_matrix)`);
      }
      const seenPresetIds = new Set();
      presetItems.forEach((p, iIdx) => {
        const at = `$.presets.items[${iIdx}]`;
        if (!p || typeof p !== "object") {
          fail("G3", at, "presets item must be an object");
          return;
        }
        if (!p.id || typeof p.id !== "string") fail("G3", `${at}.id`, 'presets item needs a non-empty string "id"');
        else if (seenPresetIds.has(p.id)) fail("G3", `${at}.id`, `Duplicate presets item id "${p.id}"`);
        else seenPresetIds.add(p.id);
        if (!p.name || typeof p.name !== "string") fail("G3", `${at}.name`, 'presets item needs a non-empty "name"');
        if (!p.summary || typeof p.summary !== "string") fail("G3", `${at}.summary`, 'presets item needs a non-empty one-sentence "summary"');
        // Conditional fields per presets.kind (T0.1 ruling, value-level like the hardened schema:
        // swatches: [], preview_tokens: {} and null/"" placeholders do not count).
        const swatchesEmpty = !Array.isArray(p.swatches) || p.swatches.length === 0;
        const tokensEmpty = !p.preview_tokens || typeof p.preview_tokens !== "object" || Object.keys(p.preview_tokens).length === 0;
        if (ir.presets.kind === "theme_swatches" && swatchesEmpty && tokensEmpty) {
          fail("G3", at, `theme_swatches item "${p.id || iIdx}" needs at least one real colour: fill "swatches" (a non-empty HEX array) or "preview_tokens" (colour tokens like bg/ink/accent).`);
        }
        if (ir.presets.kind === "layout_wireframe" && !p.thumb && !p.wireframe) {
          fail("G3", at, `layout_wireframe item "${p.id || iIdx}" needs "thumb" or "wireframe"`);
        }
        if (ir.presets.kind === "subskill_matrix" && !p.command && !p.summary) {
          fail("G3", at, `subskill_matrix item "${p.id || iIdx}" needs "command" or "summary"`);
        }
        // Colours must be valid HEX: 3, 4, 6 or 8 digits, the same pattern as the hardened schema.
        (Array.isArray(p.swatches) ? p.swatches : []).forEach((c, cIdx) => {
          if (!HEX_COLOR.test(String(c))) fail("G3", `${at}.swatches[${cIdx}]`, `Invalid HEX colour "${c}"`);
        });
        if (p.preview_tokens && typeof p.preview_tokens === "object") {
          for (const key of ["bg", "surface", "ink", "muted", "accent", "border"]) {
            const v = p.preview_tokens[key];
            if (v !== undefined && v !== null && !HEX_COLOR.test(String(v))) {
              fail("G3", `${at}.preview_tokens.${key}`, `Invalid HEX colour "${v}"`);
            }
          }
        }
        // The preset thumbnail is an external asset too: same path-safety rule as G6.
        const thumbReason = unsafeAssetPath(p.thumb);
        if (thumbReason) {
          fail("G3", `${at}.thumb`, `Unsafe asset path "${p.thumb}" (${thumbReason}): use a relative path inside the output folder (no "..", no absolute/backslash paths, no external URIs).`);
        }
      });
    }
  }

  // ---- G2/G3: scan evidence package (--evidence <dir>: outline.json / coverage.json / fulltext/) ----
  const evidence = { outline: null, coverage: null };
  if (evidenceDir) {
    try { evidence.outline = JSON.parse(readFileSync(join(evidenceDir, "outline.json"), "utf-8")); } catch { /* no outline.json: skip G2 evidence checks silently */ }
    try { evidence.coverage = JSON.parse(readFileSync(join(evidenceDir, "coverage.json"), "utf-8")); } catch { /* no coverage.json: skip G3 coverage silently */ }
  }

  // Every { file, lines } provenance in the IR, in schema order.
  const sourceRefs = [];
  nodes.forEach((n, idx) => {
    if (n.source_ref && typeof n.source_ref === "object") sourceRefs.push([n.source_ref, `$.flow.nodes[${idx}].source_ref`]);
  });
  (ir.catalog || []).forEach((g, gIdx) => {
    (g.items || []).forEach((it, iIdx) => {
      if (it.source_ref && typeof it.source_ref === "object") sourceRefs.push([it.source_ref, `$.catalog[${gIdx}].items[${iIdx}].source_ref`]);
    });
  });
  presetItems.forEach((p, iIdx) => {
    if (p && typeof p === "object" && p.source_ref && typeof p.source_ref === "object") {
      sourceRefs.push([p.source_ref, `$.presets.items[${iIdx}].source_ref`]);
    }
  });

  if (evidenceDir && evidence.outline && Array.isArray(evidence.outline.files)) {
    const outlineMap = new Map(evidence.outline.files.filter((f) => f && typeof f.file === "string").map((f) => [f.file, f]));
    const fulltextCache = new Map();

    const lineCountFor = (file) => {
      const o = outlineMap.get(file);
      if (o && Number.isFinite(o.line_count) && o.line_count > 0) return { count: o.line_count, source: "per outline.json" };
      const m = manifestMap ? manifestMap.get(file) : null;
      if (m && Number.isFinite(m.line_count) && m.line_count > 0) return { count: m.line_count, source: "per scan-manifest.json line_count" };
      return null;
    };

    // Read the numbered full text (scanner --full-text output) for a file, if present.
    const fulltextFor = (file) => {
      if (fulltextCache.has(file)) return fulltextCache.get(file);
      let result = null;
      for (const name of [file.replace(/[\\/]/g, "__") + ".txt", file + ".txt"]) {
        let text;
        try { text = readFileSync(join(evidenceDir, "fulltext", name), "utf-8"); } catch { continue; }
        const lines = new Map();
        for (const line of text.split(/\r?\n/)) {
          const m = line.match(/^\s*(\d+)\s*\|\s?(.*)$/);
          if (m) lines.set(Number(m[1]), m[2]);
        }
        result = lines;
        break;
      }
      fulltextCache.set(file, result);
      return result;
    };

    const headingInLines = (lines, start, end, heading) => {
      const needle = String(heading).trim();
      if (!needle) return true;
      for (let i = start; i <= end; i++) {
        if ((lines.get(i) || "").includes(needle)) return true;
      }
      return false;
    };
    const quoteInLines = (lines, start, end, quote) => {
      // A short verbatim excerpt from inside lines (ir-extraction.md §6): collapse every
      // whitespace run into one space on both sides, then require the normalized quote
      // to be a substring of the declared range. \s deliberately also swallows
      // full-width spaces (U+3000) and NBSP: Chinese prose swaps full- and half-width
      // spaces freely when copy-pasting, so only the words themselves must be verbatim.
      // A whole-line quote is still a substring, so this only widens what is accepted.
      // A line missing from the full text becomes a NUL sentinel (\u0000) so a quote
      // can never silently bridge the gap left by evidence that failed to record it.
      const norm = (s) => String(s).replace(/\s+/g, " ").trim();
      const needle = norm(quote);
      if (!needle) return true;
      const text = [];
      for (let i = start; i <= end; i++) text.push(lines.get(i) ?? "\u0000");
      return norm(text.join("\n")).includes(needle);
    };

    for (const [ref, at] of sourceRefs) {
      const file = ref.file;
      if (!file) continue;
      const lines = ref.lines;
      if (!Array.isArray(lines) || lines.length !== 2 || !Number.isInteger(lines[0]) || !Number.isInteger(lines[1])) {
        fail("G2", `${at}.lines`, `source_ref.lines must be a [start, end] pair of integers, got ${JSON.stringify(lines)}`);
        continue;
      }
      const [start, end] = lines;
      const total = lineCountFor(file);
      if (total !== null && (start < 1 || start > end || end > total.count)) {
        fail("G2", `${at}.lines`, `Line range [${start}, ${end}] out of bounds for "${file}" (real file has ${total.count} lines ${total.source})`);
      }
      if (ref.hash !== undefined && ref.hash !== null) {
        if (typeof ref.hash !== "string" || !/^sha256:[0-9a-f]{8,64}$/i.test(ref.hash)) {
          fail("G2", `${at}.hash`, `Invalid source_ref.hash "${ref.hash}" (expected "sha256:<8..64 hex>")`);
        } else {
          const full = fulltextFor(file);
          if (full) {
            const slice = [];
            for (let i = start; i <= end; i++) slice.push(full.get(i) ?? "");
            const norm = slice.join("\n").replace(/\r\n/g, "\n").trim();
            const actual = `sha256:${createHash("sha256").update(norm, "utf-8").digest("hex").slice(0, 12)}`;
            if (!actual.toLowerCase().startsWith(ref.hash.toLowerCase()) && !ref.hash.toLowerCase().startsWith(actual.toLowerCase())) {
              warn("G2", `${at}.hash`, `source_ref.hash is stale (${ref.hash} != ${actual} for "${file}" L${start}-${end}); run \`paintskills diff-stale\`.`);
            }
          }
        }
      }
      if (ref.heading || ref.quote) {
        const full = fulltextFor(file);
        if (full) {
          if (ref.heading && !headingInLines(full, start, end, ref.heading)) {
            fail("G2", `${at}.heading`, `Declared heading "${ref.heading}" not found inside lines [${start}, ${end}] of "${file}" (checked against the numbered full text)`);
          }
          if (ref.quote && !quoteInLines(full, start, end, ref.quote)) {
            fail("G2", `${at}.quote`, `Declared quote not found verbatim inside lines [${start}, ${end}] of "${file}" (checked against the numbered full text)`);
          }
        } else {
          if (ref.heading) {
            const headings = Array.isArray(outlineMap.get(file)?.headings) ? outlineMap.get(file).headings : [];
            const inRange = headings.filter((h) => Number.isFinite(h?.line_start) && h.line_start >= start && h.line_start <= end);
            if (!inRange.some((h) => String(h.text) === String(ref.heading).trim())) {
              warn("G2", `${at}.heading`, `Declared heading "${ref.heading}" does not match any outline heading inside lines [${start}, ${end}] of "${file}" (no full text available; pass --full-text to verify verbatim).`);
            }
          }
          // v1.1: a written quote with no full text behind it is silently unverifiable —
          // name it instead of letting it pass as grounded (the heading above still falls
          // back to the outline; a quote has no outline fallback to check against).
          if (isV11 && isNonEmptyStr(ref.quote)) {
            warn("G2", `${at}.quote`, `Declared quote is NOT verified: no full text for "${file}" (scan with --full-text, or pass the evidence folder that holds fulltext/)`);
          }
        }
      }
    }
  }

  // ---- G3: section coverage — every level-2 heading must be cited or disclosed ----
  if (evidenceDir && evidence.coverage && Array.isArray(evidence.coverage.headings)) {
    const disclosureBlob = JSON.stringify(ir.disclosure || {}).toLowerCase();
    for (const h of evidence.coverage.headings) {
      if (!h || typeof h !== "object" || h.level !== 2 || !h.file || !Number.isFinite(h.line_start)) continue;
      const cited = sourceRefs.some(([ref]) => {
        if (!ref || ref.file !== h.file || !Array.isArray(ref.lines) || ref.lines.length !== 2) return false;
        const [s, e] = ref.lines;
        const hs = Number.isFinite(h.line_end) ? h.line_end : h.line_start;
        return e >= h.line_start && s <= hs;
      });
      const disclosed = disclosureBlob.includes(String(h.file).toLowerCase())
        || disclosureBlob.includes(String(h.file).split("/").pop().toLowerCase())
        || disclosureBlob.includes(String(h.text || "").toLowerCase());
      if (!cited && !disclosed) {
        warn(
          "G3",
          "$.disclosure / source_ref",
          `Uncovered section "${h.text}" (${h.file}:${h.line_start}): no source_ref cites it and disclosure does not mention it. Add a source_ref { file: "${h.file}", lines: [...] } or disclose the omission.`
        );
      }
    }
  }

  // ---- G7: rule-book integrity (v1.1 only) ----
  // Lessons from reviewing 30 migrated manuals (2026-12): every defect below passed the
  // structural gates above and was caught only by a human review. Counts are checked
  // where the prose speaks for the whole rule book (the verdict strip) and fail; the
  // prohibition-title signal has legitimate exceptions and only warns; the uncited
  // hard-rule audit is opt-in (--audit-rules) because the same rule is often written in
  // several places and a card may legitimately cite only one of them.
  if (isV11) {
    const catalogGroups = Array.isArray(ir.catalog) ? ir.catalog : [];
    const items = catalogGroups.flatMap((g) => (g && Array.isArray(g.items) ? g.items : []));
    const levelCount = { redline: 0, checked: 0, required: 0, advice: 0 };
    for (const it of items) if (it && typeof it.level === "string" && it.level in levelCount) levelCount[it.level] += 1;
    const total = items.length;
    const tally = `${total} cards (红线 ${levelCount.redline} / 机检 ${levelCount.checked} / 必做 ${levelCount.required} / 建议 ${levelCount.advice})`;

    // (a) Every count in the verdict strip equals what the catalog holds — in either order:
    // "48 条规则" / "规则 48 条", "其中 3 条红线" / "红线 3 条". An ordinal reference
    // ("第 3 条建议") is not a count.
    const COUNT_PHRASE = /(?<!第\s*)(?<n>\d+)\s*条\s*(?<w>红线|机检项|机检|必做|建议|规则|规矩)|(?<w2>红线|机检项|机检|必做|建议|规则|规矩)\s*(?<n2>\d+)\s*条/g;
    const levelWord = { 红线: "redline", 机检项: "checked", 机检: "checked", 必做: "required", 建议: "advice" };
    const walkCounts = (value, path) => {
      if (typeof value === "string") {
        for (const m of value.matchAll(COUNT_PHRASE)) {
          const word = m.groups.w ?? m.groups.w2;
          const n = Number(m.groups.n ?? m.groups.n2);
          const expected = word in levelWord ? levelCount[levelWord[word]] : total;
          if (n === expected) continue;
          fail("G7", path, `Prose says "${m[0]}" but the rule book holds ${expected} ${word} — ${tally}. Recount from the catalog after every edit: a wrong number on the first screen contradicts the rule tab. (Counting a subset is fine — just do not phrase it as "N 条规则" / "N 条红线".)`);
        }
      } else if (Array.isArray(value)) {
        value.forEach((child, i) => walkCounts(child, `${path}[${i}]`));
      } else if (value && typeof value === "object") {
        for (const [key, child] of Object.entries(value)) walkCounts(child, `${path}.${key}`);
      }
    };
    walkCounts(ir.verdict, "$.verdict");

    // (b) A title that is itself a prohibition belongs to a redline (ir-extraction.md §5.3).
    // A counted set of rules ("Lottie 四不要") names a list, not one ban: its card keeps the
    // procedure grade and states every rule of the list in its summary.
    // The signal is formal, so a description that merely starts with 不/别 is left alone:
    // a statement or a noun (不支持渐变填充, 别名表), an attributive or a condition whose
    // first word is not an action verb (不声张的质量底线, 禁止缩放的视口设置, 不滚动就见
    // offer), a noun phrase ending in 的.
    const PROHIBITION_TITLE = /^(不|别|勿|切勿|禁止|严禁|绝不|永不|Never\b|NEVER\b|Do not\b|Don't\b)|绝不|永不|严禁|不许|禁止|(?<![一二三四五六七八九十两0-9])不要|不得|切勿|\bnever\b|\bmust not\b|\bdo not\b|\bdon't\b/i;
    const DESCRIPTION_TITLE = /^(?:不(?:支持|可用|需要|要求|满|均匀|同)|别名)|^(?:不|别|勿|禁止|严禁)(?![把拿将让给向对朝往从比跟靠为要用做写加改装修抄花省跳漏删画塞堆碰动开关存传逐再只去试])[^的，,。就]{1,5}[的就]|的$/;
    const titleFlagged = new Set();
    catalogGroups.forEach((g, gIdx) => {
      (g && Array.isArray(g.items) ? g.items : []).forEach((it, iIdx) => {
        if (!it || it.level === "redline" || typeof it.title !== "string") return;
        const title = it.title.trim();
        if (!PROHIBITION_TITLE.test(title) || DESCRIPTION_TITLE.test(title)) return;
        titleFlagged.add(it);
        warn("G7", `$.catalog[${gIdx}].items[${iIdx}].title`, `Title reads as a prohibition but level is "${it.level}": "${title}". A card that states one rule carrying a prohibition is a redline with do_dont (references/ir-extraction.md §5.3). If the card is a procedure or a statement, name the procedure or the thing in the title and keep the prohibition in its summary: a reader takes a title like this for a ban.`);
      });
    });

    // (c) --audit-rules: hard-rule lines of the source that no source_ref cites.
    if (auditRules && evidenceDir && evidence.outline && Array.isArray(evidence.outline.files)) {
      const HARD_LINE = /\bNEVER\b|\bmust never\b|\bMUST NOT\b|\bmust not\b|\bnot both\b|\bnever\b|\bDo not\b|\bDon't\b|\bdo not\b|\bdon't\b|绝不|严禁|永不|不许|禁止/;
      const citedLines = new Map();
      for (const [ref] of sourceRefs) {
        if (!ref || typeof ref.file !== "string" || !Array.isArray(ref.lines) || ref.lines.length !== 2) continue;
        const [s, e] = ref.lines.map(Number);
        if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
        if (!citedLines.has(ref.file)) citedLines.set(ref.file, new Set());
        const set = citedLines.get(ref.file);
        for (let n = Math.max(1, s); n <= Math.min(e, s + 5000); n++) set.add(n);
      }
      const fulltextCache = new Map();
      const fulltextFor = (file) => {
        if (fulltextCache.has(file)) return fulltextCache.get(file);
        let result = null;
        for (const name of [file.replace(/[\\/]/g, "__") + ".txt", file + ".txt"]) {
          let text;
          try { text = readFileSync(join(evidenceDir, "fulltext", name), "utf-8"); } catch { continue; }
          const lines = new Map();
          for (const line of text.split(/\r?\n/)) {
            const m = line.match(/^\s*(\d+)\s*\|\s?(.*)$/);
            if (m) lines.set(Number(m[1]), m[2]);
          }
          result = lines;
          break;
        }
        fulltextCache.set(file, result);
        return result;
      };
      for (const f of evidence.outline.files) {
        if (!f || typeof f.file !== "string") continue;
        const lines = fulltextFor(f.file);
        if (!lines || !lines.size) continue;
        const cited = citedLines.get(f.file);
        const missing = [];
        let inCode = false;
        const last = Number.isFinite(f.line_count) && f.line_count > 0 ? f.line_count : lines.size;
        for (let n = 1; n <= last; n++) {
          const text = String(lines.get(n) ?? "").trim();
          if (/^(```|~~~)/.test(text)) { inCode = !inCode; continue; }
          if (inCode || !text || text.startsWith("|") || text.startsWith("<") || /^(import|export)\b/.test(text)) continue;
          if (!HARD_LINE.test(text) || (cited && cited.has(n))) continue;
          missing.push(n);
        }
        if (missing.length) {
          warn("G7", "$.catalog / source_ref", `${missing.length} hard-rule line(s) in "${f.file}" are cited by no source_ref: ${missing.slice(0, 12).map((n) => `${f.file}:${n}`).join(", ")}${missing.length > 12 ? ", …" : ""}. Go through each one: add a card, or confirm that an existing card states the same rule from another place it is written.`);
        }
      }

      // (d) A short card that cites a prohibition but is not a redline. §5.3 grades a card
      // that states one rule carrying a prohibition as a redline, whatever the wording; a
      // procedure keeps its level and states the prohibition in its summary. Only the cited
      // lines can tell the two apart, so this is a list to judge, not a verdict.
      catalogGroups.forEach((g, gIdx) => {
        (g && Array.isArray(g.items) ? g.items : []).forEach((it, iIdx) => {
          if (!it || it.level === "redline" || titleFlagged.has(it)) return;
          const ref = it.source_ref;
          if (!ref || typeof ref.file !== "string" || !Array.isArray(ref.lines) || ref.lines.length !== 2) return;
          const [s, e] = ref.lines.map(Number);
          if (!Number.isFinite(s) || !Number.isFinite(e) || e < s || e - s + 1 > 3) return;
          const lines = fulltextFor(ref.file);
          if (!lines) return;
          const text = Array.from({ length: e - s + 1 }, (_, k) => String(lines.get(s + k) ?? "").trim()).join(" ").replace(/\s+/g, " ");
          if (text.length > 300 || !HARD_LINE.test(text)) return;
          warn("G7", `$.catalog[${gIdx}].items[${iIdx}].level`, `Cites a one-rule prohibition but level is "${it.level}": "${text.slice(0, 90)}${text.length > 90 ? "…" : ""}". By ir-extraction.md §5.3 that is a redline with do_dont; keep the level only for a procedure step whose summary states the prohibition, or that has a redline card of its own.`);
        });
      });
    }
  }

  // ---- G6: Offline & Sandbox Safety for Live Case (v1.0 real/subtabs + v1.1 cases[]) ----
  if (liveCase) {
    const lcIsV11 = liveCase.schema_version === "1.1";
    if (liveCase.schema_version !== "1.0" && !lcIsV11) {
      fail("G6", "liveCase.schema_version", `Expected "1.0" or "1.1", got ${liveCase.schema_version}`);
    }
    const assetsMode = liveCase.assets_mode === "external" ? "external" : "inline";
    const sub = liveCase.subtabs || {};
    const hasAudit = ["before", "findings", "after", "handoff"].every((k) => Boolean(sub[k]));
    const realCases = listRealCases(liveCase);
    if (!hasAudit && !realCases.length) {
      fail("G6", "liveCase", "Live case must provide either subtabs.{before,findings,after,handoff} or a real case block (real / cases[])");
    }
    // The 3-case cap protects the single-file page; only a v1.1 file in external
    // assets mode lifts it (T0.1 ruling #5: v1.0 keeps the cap even with assets_mode).
    if (!(lcIsV11 && assetsMode === "external") && realCases.length > 3) {
      const v10Hint = !lcIsV11 && liveCase.assets_mode === "external"
        ? ` — assets_mode "external" only lifts the cap in schema_version "1.1"; upgrade the live-case file.`
        : "";
      fail("G6", "liveCase.cases", `Too many real cases (${realCases.length}); keep at most 3 so the page stays small${v10Hint}`);
    }
    if (realCases.length && !liveCase.direction_choice) {
      warn("G6", "liveCase.direction_choice", "No record of how the case direction was chosen; set direction_choice to the user's pick or \"default\"");
    }
    // Every sandbox snippet (subtabs before/after, v1.1 artifact & baseline) must stay script-free.
    const strictSandbox = (html, css, htmlPath, cssPath) => {
      if (/<script\b/i.test(html)) {
        fail("G6", htmlPath, "Inline <script> tag is forbidden inside live-case sandbox HTML");
      }
      if (/\son[a-z]+\s*=/i.test(html) || /javascript:/i.test(html)) {
        fail("G6", htmlPath, "Inline event handler or javascript: URI is forbidden inside live-case HTML");
      }
      if (/https?:\/\//i.test(html) && /<(script|link|iframe)\b/i.test(html)) {
        fail("G6", htmlPath, "External <script>/<link>/<iframe> breaks pure offline guarantee");
      }
      if (/@import\s+url\s*\(\s*['"]?https?:/i.test(css)) {
        fail("G6", cssPath, "External @import URL breaks pure offline guarantee");
      }
    };
    if (hasAudit) {
      for (const side of ["before", "after"]) {
        strictSandbox(
          String(sub[side]?.isolated_html || ""),
          String(sub[side]?.isolated_css || ""),
          `liveCase.subtabs.${side}.isolated_html`,
          `liveCase.subtabs.${side}.isolated_css`,
        );
      }
    }
    if (liveCase.hero_preview && typeof liveCase.hero_preview === "object") {
      if (!liveCase.hero_preview.case_id || typeof liveCase.hero_preview.case_id !== "string") {
        fail("G6", "liveCase.hero_preview.case_id", 'hero_preview requires a "case_id" pointing at one of the cases');
      }
      const thumbBad = unsafeAssetPath(liveCase.hero_preview.thumb, { allowDataImage: true });
      if (thumbBad) fail("G6", "liveCase.hero_preview.thumb", `Unsafe asset path "${liveCase.hero_preview.thumb}" (${thumbBad}): use a relative path inside the output folder (no "..", no absolute/backslash paths, no external URIs).`);
    }

    const seenCaseIds = new Set();
    realCases.forEach((real, idx) => {
      const at = (key) => (liveCase.cases?.length ? `liveCase.cases[${idx}].${key}` : `liveCase.real.${key}`);
      const isUnifiedCase = real && typeof real === "object" && real.kind !== undefined;

      // v1.0 only accepts realCase entries; unified cases with "kind" are a v1.1 shape (T0.1 ruling #5).
      if (!lcIsV11 && isUnifiedCase) {
        fail("G6", at("kind"), `A v1.0 live-case only accepts realCase entries; cases with "kind" require schema_version "1.1". Upgrade the live-case file.`);
        return;
      }

      if (isUnifiedCase) {
        // v1.1 unified case: id / kind (6-enum) / title required, ids unique.
        if (!real.id || typeof real.id !== "string") fail("G6", at("id"), 'A v1.1 case requires a non-empty string "id"');
        else if (seenCaseIds.has(real.id)) fail("G6", at("id"), `Duplicate case id "${real.id}"`);
        else seenCaseIds.add(real.id);
        if (!ENUMS.caseKind.has(real.kind)) fail("G6", at("kind"), `Invalid case kind "${real.kind}" (before_after/artifact/multi_variant/critique_report/dialogue_trace/terminal_trace)`);
        if (!real.title || typeof real.title !== "string") fail("G6", at("title"), 'A v1.1 case requires a non-empty "title"');

        const art = real.artifact && typeof real.artifact === "object" ? real.artifact : null;
        if (real.artifact !== undefined && real.artifact !== null && !art) {
          fail("G6", at("artifact"), "artifact must be an object");
        }
        if (art) {
          if (art.medium !== undefined && !ENUMS.artifactMedium.has(art.medium)) {
            fail("G6", at("artifact.medium"), `Invalid artifact.medium "${art.medium}" (html/image/svg/video/slides)`);
          }
          if (art.medium === "html" && !String(art.html || "").trim() && !String(art.html_src || "").trim()) {
            fail("G6", at("artifact.html"), 'artifact.medium="html" requires "html" (inline) or "html_src" (external)');
          }
          strictSandbox(String(art.isolated_html || ""), String(art.isolated_css || ""), at("artifact.isolated_html"), at("artifact.isolated_css"));
        }
        if (real.baseline && typeof real.baseline === "object") {
          strictSandbox(
            String(real.baseline.isolated_html || ""),
            String(real.baseline.isolated_css || ""),
            `${at("baseline")}.isolated_html`,
            `${at("baseline")}.isolated_css`,
          );
        }
        (Array.isArray(real.process_parts) ? real.process_parts : []).forEach((p, pi) => {
          const ppAt = `${at("process_parts")}[${pi}]`;
          if (!p || typeof p !== "object") { fail("G6", ppAt, "process part must be an object"); return; }
          if (!p.id || typeof p.id !== "string") fail("G6", `${ppAt}.id`, 'A process part needs a non-empty "id"');
          if (!p.label || typeof p.label !== "string") fail("G6", `${ppAt}.label`, 'A process part needs a non-empty "label"');
          if (!String(p.html || "").trim() && !String(p.html_src || "").trim()) fail("G6", ppAt, 'A process part needs "html" (inline) or "html_src" (external)');
        });
        (Array.isArray(real.findings) ? real.findings : []).forEach((f, fi) => {
          const fAt = `${at("findings")}[${fi}]`;
          if (!f || typeof f !== "object") { fail("G6", fAt, "finding must be an object"); return; }
          if (!f.id || typeof f.id !== "string") fail("G6", `${fAt}.id`, 'A finding needs a non-empty string "id" (baseline red-dot markers bind to it)');
          if (f.severity !== undefined && !ENUMS.findingSeverity.has(f.severity)) fail("G6", `${fAt}.severity`, `Invalid finding severity "${f.severity}" (P0/P1/P2/P3)`);
        });
        (Array.isArray(real.metrics_table) ? real.metrics_table : []).forEach((m, mi) => {
          if (!m || typeof m !== "object") return;
          for (const k of ["metric", "before", "after"]) {
            if (!m[k] || typeof m[k] !== "string") fail("G6", `${at("metrics_table")}[${mi}].${k}`, `A metrics_table row needs a non-empty "${k}"`);
          }
        });
        (Array.isArray(real.prompt_breakdown) ? real.prompt_breakdown : []).forEach((p, pi) => {
          if (!p || typeof p !== "object") return;
          if (!ENUMS.promptPartKind.has(p.kind)) fail("G6", `${at("prompt_breakdown")}[${pi}].kind`, `Invalid prompt part kind "${p.kind}" (need/skill/ref/negative)`);
          if (!p.text || typeof p.text !== "string") fail("G6", `${at("prompt_breakdown")}[${pi}].text`, 'A prompt part needs a non-empty "text"');
        });
        (Array.isArray(real.dialogue_turns) ? real.dialogue_turns : []).forEach((t, ti) => {
          if (!t || typeof t !== "object") return;
          if (!ENUMS.dialogueRole.has(t.role)) fail("G6", `${at("dialogue_turns")}[${ti}].role`, `Invalid dialogue role "${t.role}" (ai/user)`);
          if (!t.text || typeof t.text !== "string") fail("G6", `${at("dialogue_turns")}[${ti}].text`, 'A dialogue turn needs a non-empty "text"');
        });
        (Array.isArray(real.terminal_trace) ? real.terminal_trace : []).forEach((t, ti) => {
          if (!t || typeof t !== "object") return;
          if (!t.cmd || typeof t.cmd !== "string") fail("G6", `${at("terminal_trace")}[${ti}].cmd`, 'A terminal step needs a non-empty "cmd"');
        });
        if (real.baseline && typeof real.baseline === "object") {
          (Array.isArray(real.baseline.markers) ? real.baseline.markers : []).forEach((mk, mki) => {
            if (!mk || typeof mk !== "object" || !mk.finding || typeof mk.finding !== "string") {
              fail("G6", `${at("baseline")}.markers[${mki}].finding`, 'A baseline marker needs the "finding" id it explains');
            }
          });
        }
      } else {
        // v1.0 realCase checks (unchanged).
        if (!["html", "image"].includes(real.medium)) {
          fail("G6", at("medium"), `real.medium must be "html" or "image", got ${JSON.stringify(real.medium)}`);
        }
        if (real.medium === "html" && !String(real.html || "").trim()) {
          fail("G6", at("html"), 'real.medium="html" requires non-empty real.html');
        }
        if (real.medium === "image" && !Array.isArray(real.images)) {
          fail("G6", at("images"), 'real.medium="image" requires an images array');
        }
        if (real.tags !== undefined && (!Array.isArray(real.tags) || real.tags.some((t) => typeof t !== "string" || !t.trim()))) {
          fail("G6", at("tags"), "real.tags must be an array of non-empty strings");
        }
        (Array.isArray(real.parts) ? real.parts : []).forEach((p, pi) => {
          if (!p?.id || !String(p.html || "").trim()) {
            fail("G6", `${at("parts")}[${pi}]`, 'A case part needs an "id" and non-empty "html"');
          }
        });
      }

      // Shared deliverable checks (the clean result; process logs belong in parts/process_parts[]).
      const art = isUnifiedCase && real.artifact && typeof real.artifact === "object" ? real.artifact : null;
      const html = isUnifiedCase ? String(art?.html || "") : String(real.html || "");
      const htmlPath = isUnifiedCase ? at("artifact.html") : at("html");
      const inlineDeliverable = isUnifiedCase ? (!art?.medium || art.medium === "html") : real.medium === "html";
      if (inlineDeliverable && Buffer.byteLength(html, "utf-8") > 400_000) {
        warn("G6", htmlPath, "Real case HTML is over 400 KB; strip embedded images/fonts before embedding so the page stays light");
      }
      if (/https?:\/\//i.test(html) && /<(script|link|iframe)\b[^>]+(?:src|href)\s*=\s*["']https?:/i.test(html)) {
        warn("G6", htmlPath, "Real case references external script/link/iframe; offline rendering may be incomplete");
      }
      if (/data:font/i.test(html)) {
        warn("G6", htmlPath, "Inline HTML embeds a base64 font (data:font/*); inline mode forbids bundling fonts — externalise the asset or drop it so the page stays light");
      }
      const b64Image = /data:image\/[a-z0-9.+-]+;base64,/gi;
      let b64Match;
      while ((b64Match = b64Image.exec(html))) {
        let payloadEnd = b64Match.index + b64Match[0].length;
        while (payloadEnd < html.length && !/["'\s)>]/.test(html[payloadEnd])) payloadEnd++;
        if (payloadEnd - (b64Match.index + b64Match[0].length) > 100_000) {
          warn("G6", htmlPath, "Inline HTML embeds an oversized base64 image (> 100 KB payload); externalise it (assets_mode external) so the page stays light");
          break;
        }
      }
      const leak = OLD_REPORT_MARKERS.find((m) => m.re.test(html));
      if (leak) {
        warn("G6", htmlPath, `Deliverable HTML contains old process-report markers (e.g. ${leak.label}); keep the deliverable clean and move execution logs / verification tables to process_parts[].`);
      }
      // Reader-facing case text must be plain language, like the rest of the page.
      const prose = [real.brief, real.notes, real.limits, ...(real.basis || [])].filter((x) => typeof x === "string");
      prose.forEach((text, ti) => {
        if (ENGLISH_RUN.test(text)) {
          warn("G6", at(ti === 0 ? "brief" : "text"), `Case text contains an untranslated English sentence; translate it and cite the step number instead (starts: "${text.slice(0, 40)}…")`);
        }
      });

      // Path safety for every externally referenced asset (html_src / images / video / slides / files / thumb).
      // [value, jsonPath, isImageField] — image fields may carry a small data:image thumbnail.
      const pathRefs = [];
      if (art) {
        pathRefs.push([art.html_src, at("artifact.html_src"), false]);
        (Array.isArray(art.images) ? art.images : []).forEach((p, pi) => pathRefs.push([p, `${at("artifact.images")}[${pi}]`, true]));
        pathRefs.push([art.video, at("artifact.video"), false]);
        (Array.isArray(art.slides) ? art.slides : []).forEach((p, pi) => pathRefs.push([p, `${at("artifact.slides")}[${pi}]`, true]));
        (Array.isArray(art.files) ? art.files : []).forEach((f, fi) => pathRefs.push([typeof f === "string" ? f : f?.href, `${at("artifact.files")}[${fi}]`, false]));
      } else {
        (Array.isArray(real.images) ? real.images : []).forEach((p, pi) => pathRefs.push([p, `${at("images")}[${pi}]`, true]));
        (Array.isArray(real.files) ? real.files : []).forEach((f, fi) => pathRefs.push([typeof f === "string" ? f : f?.href, `${at("files")}[${fi}]`, false]));
      }
      if (real.baseline && typeof real.baseline === "object") {
        pathRefs.push([real.baseline.html_src, `${at("baseline")}.html_src`, false]);
        pathRefs.push([real.baseline.image, `${at("baseline")}.image`, true]);
      }
      (Array.isArray(real.parts) ? real.parts : []).forEach((p, pi) => pathRefs.push([p?.html_src, `${at("parts")}[${pi}].html_src`, false]));
      (Array.isArray(real.process_parts) ? real.process_parts : []).forEach((p, pi) => pathRefs.push([p?.html_src, `${at("process_parts")}[${pi}].html_src`, false]));
      pathRefs.forEach(([p, pAt, isImageField]) => {
        const reason = unsafeAssetPath(p, { allowDataImage: isImageField });
        if (reason) fail("G6", pAt, `Unsafe asset path "${p}" (${reason}): use a relative path inside the output folder (no "..", no absolute/backslash paths, no external URIs).`);
      });
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      nodes: nodes.length,
      edges: edges.length,
      scenarios: scenarios.length,
      hitScenarios: hitCount,
      missScenarios: missCount,
      violationScenarios: violationCount,
      catalogItems: (ir.catalog || []).reduce((acc, g) => acc + (g.items?.length || 0), 0),
    },
  };
}

export async function validateFiles({ irPath, manifestPath = null, casePath = null, evidenceDir = null, auditRules = false }) {
  const ir = JSON.parse(await readFile(irPath, "utf-8"));
  const manifest = manifestPath ? JSON.parse(await readFile(manifestPath, "utf-8")) : null;
  const liveCase = casePath ? JSON.parse(await readFile(casePath, "utf-8")) : null;
  return validateSkillIr(ir, { manifest, liveCase, evidenceDir, auditRules });
}
