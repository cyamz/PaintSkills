import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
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
// quotations and short labels may keep the Skill's own wording.
const NOT_READER_SUMMARY_KEYS = new Set([...NON_PROSE_KEYS, "quotes", "short_title", "group_id"]);

// Four or more English words in a row: an untranslated sentence in reader-facing text.
const ENGLISH_RUN = /[A-Za-z][A-Za-z'’-]*(?:[ \t]+[A-Za-z][A-Za-z'’-]*){3,}/g;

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

const ENUMS = {
  theme_default: new Set(["archify", "paper", "blueprint", "swiss"]),
  topology: new Set(["pipeline", "router", "filter", "loop"]),
  mascot: new Set(["cat", "pulse", "none"]),
  stage: new Set(["input", "process", "output"]),
  nodeKind: new Set(["llm", "script", "ref", "gate", "human", "filter", "ext"]),
  outcome: new Set(["hit", "miss"]),
  outputKind: new Set(["ui_preview", "report", "code_diff", "bypass"]),
  severity: new Set(["rule", "route", "check", "gate"]),
  liveCaseStatus: new Set(["disabled_to_save_tokens", "optional_attached"]),
  // v1.1
  archetype: new Set(["taste_filter", "template_pack", "skill_suite", "media_gen", "audit_critique", "tool_bridge", "facilitator"]),
  category: new Set([
    "taste", "web", "mobile", "systems", "typecolor", "brand", "print", "image", "motion", "critique", "tools",
    "coding", "data", "workflow", "writing", "automation", "other",
  ]),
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

export function validateSkillIr(ir, { manifest = null, liveCase = null, evidenceDir = null } = {}) {
  const errors = [];
  const warnings = [];

  const fail = (gate, path, message) => errors.push({ gate, path, message });
  const warn = (gate, path, message) => warnings.push({ gate, path, message });

  if (!ir || typeof ir !== "object") {
    fail("G1", "$", "IR root must be a JSON object.");
    return { ok: false, errors, warnings };
  }

  // ---- G1: Schema, Enums & Metadata Integrity ----
  const isV11 = ir.schema_version === "1.1";
  if (ir.schema_version !== "1.0" && !isV11) {
    fail("G1", "$.schema_version", `Expected "1.0" or "1.1", got ${JSON.stringify(ir.schema_version)}`);
  }
  if (!ENUMS.theme_default.has(ir.theme_default)) fail("G1", "$.theme_default", `Invalid theme_default: ${ir.theme_default}`);

  for (const reqKey of ["meta", "env_toggles", "flow", "overview", "catalog", "disclosure", "audit"]) {
    if (ir[reqKey] === undefined || ir[reqKey] === null) {
      fail("G1", `$.${reqKey}`, `Missing required top-level field "${reqKey}"`);
    }
  }

  // ---- G1: v1.0 upgrade hints (warnings only — a v1.0 file must keep passing) ----
  if (ir.schema_version === "1.0") {
    if (!ir.meta?.archetype) warn("G1", "$.meta.archetype", `v1.0 IR: upgrade to schema_version "1.1" and declare meta.archetype (one of the 7 capability archetypes).`);
    if (!ir.verdict) warn("G1", "$.verdict", `v1.0 IR: upgrade to schema_version "1.1" and add the verdict five-dimension quality strip (rigor/token_cost/setup/highlight/caveat/read_only).`);
    if (!ir.presets) warn("G1", "$.presets", `v1.0 IR: upgrade to schema_version "1.1" and add a presets catalogue (required for template_pack / skill_suite).`);
  }

  // ---- G1: v1.1 strong checks (meta.archetype + verdict required per schema allOf) ----
  if (isV11) {
    if (!ENUMS.archetype.has(ir.meta?.archetype)) {
      fail("G1", "$.meta.archetype", `schema_version "1.1" requires a valid meta.archetype (one of taste_filter/template_pack/skill_suite/media_gen/audit_critique/tool_bridge/facilitator), got ${JSON.stringify(ir.meta?.archetype)}`);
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
      fail("G1", "$.meta.category", `Invalid meta.category "${ir.meta.category}" (must be one of the 17 contract categories)`);
    }
    if (ir.meta.secondary_archetypes !== undefined && ir.meta.secondary_archetypes !== null) {
      const sa = ir.meta.secondary_archetypes;
      if (!Array.isArray(sa)) {
        fail("G1", "$.meta.secondary_archetypes", "meta.secondary_archetypes must be an array of archetype strings");
      } else {
        sa.forEach((a, aIdx) => {
          if (!ENUMS.archetype.has(a)) fail("G1", `$.meta.secondary_archetypes[${aIdx}]`, `Invalid secondary archetype "${a}"`);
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

  if (ir.disclosure && !ENUMS.liveCaseStatus.has(ir.disclosure.live_case_status)) {
    fail("G1", "$.disclosure.live_case_status", `Invalid live_case_status: ${ir.disclosure.live_case_status}`);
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
  const builtin = new Set(BUILTIN_GLOSSARY.map((g) => String(g.term || "").toLowerCase()));
  for (const term of EXTRA_JARGON) {
    if (termUsedIn(prose, term) && !explained.has(term.toLowerCase()) && !builtin.has(term.toLowerCase())) {
      warn("G1", "$.glossary", `Jargon "${term}" is used but not explained in glossary`);
    }
  }
  if (ir.overview && !String(ir.overview.lead || "").trim()) {
    warn("G1", "$.overview.lead", "No plain-language lead sentence; add a one-sentence summary a non-expert can understand.");
  }

  const flow = ir.flow || {};
  if (!ENUMS.topology.has(flow.topology)) fail("G1", "$.flow.topology", `Invalid topology: ${flow.topology}`);
  if (!ENUMS.mascot.has(flow.mascot)) fail("G1", "$.flow.mascot", `Invalid mascot: ${flow.mascot}`);

  const nodes = Array.isArray(flow.nodes) ? flow.nodes : [];
  const edges = Array.isArray(flow.edges) ? flow.edges : [];
  const scenarios = Array.isArray(flow.scenarios) ? flow.scenarios : [];
  const envToggles = Array.isArray(ir.env_toggles) ? ir.env_toggles : [];

  const envIds = new Set(envToggles.map((t) => t.id));
  const nodeIds = new Set();
  const edgeIds = new Set();

  // ---- Plain-language gate: reader-facing summaries are written for a non-expert ----
  // No untranslated English sentences; script/file names only with a plain explanation.
  const flowSkipKeys = new Set([
    ...NOT_READER_SUMMARY_KEYS,
    "node", "edge", "edge_by_env", "is_reject", "when_env", "skip_when_env", "env_variant", "context_files", "assets",
  ]);
  const readerProse = [
    ...collectReaderProse(ir.overview, "$.overview", []),
    ...collectReaderProse(ir.catalog, "$.catalog", []),
    ...collectReaderProse(ir.presets, "$.presets", []),
    ...collectReaderProse({ nodes, scenarios }, "$.flow", [], flowSkipKeys),
  ];
  const explainedTerms = new Set([
    ...glossary.map((g) => String(g.term || "").toLowerCase()),
    ...BUILTIN_GLOSSARY.map((g) => String(g.term || "").toLowerCase()),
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
    if (!n.id) fail("G1", `${p}.id`, "Missing node id");
    else if (nodeIds.has(n.id)) fail("G1", `${p}.id`, `Duplicate node id "${n.id}"`);
    else nodeIds.add(n.id);

    if (!ENUMS.stage.has(n.stage)) fail("G1", `${p}.stage`, `Invalid stage "${n.stage}"`);
    if (!ENUMS.nodeKind.has(n.kind)) fail("G1", `${p}.kind`, `Invalid kind "${n.kind}"`);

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
  scenarios.forEach((sc, sIdx) => {
    const p = `$.flow.scenarios[${sIdx}]`;
    if (!ENUMS.outcome.has(sc.outcome)) {
      fail("G1", `${p}.outcome`, `Invalid scenario outcome "${sc.outcome}"`);
    } else if (sc.outcome === "hit") {
      hitCount++;
    } else {
      missCount++;
      if (!sc.reject_reason || !String(sc.reject_reason).trim()) {
        fail("G5", `${p}.reject_reason`, "miss scenario must provide non-empty reject_reason");
      }
    }

    if (sc.output && !ENUMS.outputKind.has(sc.output.kind)) {
      fail("G1", `${p}.output.kind`, `Invalid output kind "${sc.output.kind}"`);
    }

    const steps = Array.isArray(sc.steps) ? sc.steps : [];
    if (!steps.length) fail("G5", `${p}.steps`, "Scenario must have at least 1 step");
    steps.forEach((st, stIdx) => {
      const sp = `${p}.steps[${stIdx}]`;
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

  const manifestPaths = new Set(((manifest && manifest.files) || []).map((f) => f.path.toLowerCase()));
  const manifestBases = new Set(((manifest && manifest.files) || []).map((f) => f.path.split("/").pop().toLowerCase()));
  (ir.catalog || []).forEach((g, gIdx) => {
    (g.items || []).forEach((it, iIdx) => {
      if (it.severity && !ENUMS.severity.has(it.severity)) {
        fail("G1", `$.catalog[${gIdx}].items[${iIdx}].severity`, `Invalid severity "${it.severity}"`);
      }
      if (it.level !== undefined && it.level !== null && !ENUMS.ruleLevel.has(it.level)) {
        fail("G1", `$.catalog[${gIdx}].items[${iIdx}].level`, `Invalid level "${it.level}" (redline/checked/required/advice)`);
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

  if (manifestMap) {
    const manifestFiles = manifest.files || [];
    const disclosureBlob = JSON.stringify(ir.disclosure || {}).toLowerCase();
    for (const f of manifestFiles) {
      if (f.role !== "reference" && f.role !== "script") continue;
      const base = f.path.split("/").pop().toLowerCase();
      const covered = referencedFiles.has(f.path) || disclosureBlob.includes(f.path.toLowerCase()) || disclosureBlob.includes(base);
      if (!covered) {
        fail("G3", `$.catalog / $.disclosure`, `Uncovered ${f.role} file "${f.path}": cite it in flow.nodes[].assets, a catalog item's source_ref, or disclosure.omitted_interactive_demos`);
      }
    }
  } else {
    warn("G2", "$", "No --manifest provided: skipped G2 anti-hallucination & G3 coverage verification.");
  }

  // ---- G3: presets catalogue strong checks (template_pack / skill_suite, v1.1) ----
  const presetItems = Array.isArray(ir.presets?.items) ? ir.presets.items : [];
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
      const needle = String(quote).replace(/\r\n/g, "\n").split("\n").map((s) => s.trim());
      while (needle.length && !needle[0]) needle.shift();
      while (needle.length && !needle[needle.length - 1]) needle.pop();
      if (!needle.length) return true;
      for (let i = start; i + needle.length - 1 <= end; i++) {
        let ok = true;
        for (let j = 0; j < needle.length; j++) {
          const line = lines.get(i + j);
          if (line === undefined || line.trim() !== needle[j]) { ok = false; break; }
        }
        if (ok) return true;
      }
      return false;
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
      if (ref.heading || ref.quote) {
        const full = fulltextFor(file);
        if (full) {
          if (ref.heading && !headingInLines(full, start, end, ref.heading)) {
            fail("G2", `${at}.heading`, `Declared heading "${ref.heading}" not found inside lines [${start}, ${end}] of "${file}" (checked against the numbered full text)`);
          }
          if (ref.quote && !quoteInLines(full, start, end, ref.quote)) {
            fail("G2", `${at}.quote`, `Declared quote not found verbatim inside lines [${start}, ${end}] of "${file}" (checked against the numbered full text)`);
          }
        } else if (ref.heading) {
          const headings = Array.isArray(outlineMap.get(file)?.headings) ? outlineMap.get(file).headings : [];
          const inRange = headings.filter((h) => Number.isFinite(h?.line_start) && h.line_start >= start && h.line_start <= end);
          if (!inRange.some((h) => String(h.text) === String(ref.heading).trim())) {
            warn("G2", `${at}.heading`, `Declared heading "${ref.heading}" does not match any outline heading inside lines [${start}, ${end}] of "${file}" (no full text available; pass --full-text to verify verbatim).`);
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
      if (/https?:\/\//i.test(html) && /<(script|link|iframe)\b[^>]+src\s*=\s*["']https?:/i.test(html)) {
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
      catalogItems: (ir.catalog || []).reduce((acc, g) => acc + (g.items?.length || 0), 0),
    },
  };
}

export async function validateFiles({ irPath, manifestPath = null, casePath = null, evidenceDir = null }) {
  const ir = JSON.parse(await readFile(irPath, "utf-8"));
  const manifest = manifestPath ? JSON.parse(await readFile(manifestPath, "utf-8")) : null;
  const liveCase = casePath ? JSON.parse(await readFile(casePath, "utf-8")) : null;
  return validateSkillIr(ir, { manifest, liveCase, evidenceDir });
}
