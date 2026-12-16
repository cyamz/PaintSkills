import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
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
};

function weightedLen(str) {
  let w = 0;
  for (const ch of String(str || "")) {
    w += ch.charCodeAt(0) > 255 ? 2 : 1;
  }
  return w;
}

// A live case may carry one case (`real`) or several (`cases[]`); normalise to a list.
export function listRealCases(liveCase) {
  if (!liveCase) return [];
  if (Array.isArray(liveCase.cases) && liveCase.cases.length) return liveCase.cases.filter(Boolean);
  return liveCase.real ? [liveCase.real] : [];
}

export function validateSkillIr(ir, { manifest = null, liveCase = null } = {}) {
  const errors = [];
  const warnings = [];

  const fail = (gate, path, message) => errors.push({ gate, path, message });
  const warn = (gate, path, message) => warnings.push({ gate, path, message });

  if (!ir || typeof ir !== "object") {
    fail("G1", "$", "IR root must be a JSON object.");
    return { ok: false, errors, warnings };
  }

  // ---- G1: Schema, Enums & Metadata Integrity ----
  if (ir.schema_version !== "1.0") fail("G1", "$.schema_version", `Expected "1.0", got ${JSON.stringify(ir.schema_version)}`);
  if (!ENUMS.theme_default.has(ir.theme_default)) fail("G1", "$.theme_default", `Invalid theme_default: ${ir.theme_default}`);

  for (const reqKey of ["meta", "env_toggles", "flow", "overview", "catalog", "disclosure", "audit"]) {
    if (ir[reqKey] === undefined || ir[reqKey] === null) {
      fail("G1", `$.${reqKey}`, `Missing required top-level field "${reqKey}"`);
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

  // ---- G6: Offline & Sandbox Safety for Live Case ----
  if (liveCase) {
    if (liveCase.schema_version !== "1.0") {
      fail("G6", "liveCase.schema_version", `Expected "1.0", got ${liveCase.schema_version}`);
    }
    const sub = liveCase.subtabs || {};
    const hasAudit = ["before", "findings", "after", "handoff"].every((k) => Boolean(sub[k]));
    const realCases = listRealCases(liveCase);
    if (!hasAudit && !realCases.length) {
      fail("G6", "liveCase", "Live case must provide either subtabs.{before,findings,after,handoff} or a real case block (real / cases[])");
    }
    if (realCases.length > 3) {
      fail("G6", "liveCase.cases", `Too many real cases (${realCases.length}); keep at most 3 so the page stays small`);
    }
    if (realCases.length && !liveCase.direction_choice) {
      warn("G6", "liveCase.direction_choice", "No record of how the case direction was chosen; set direction_choice to the user's pick or \"default\"");
    }
    if (hasAudit) {
      for (const side of ["before", "after"]) {
        const html = String(sub[side]?.isolated_html || "");
        const css = String(sub[side]?.isolated_css || "");
        if (/<script\b/i.test(html)) {
          fail("G6", `liveCase.subtabs.${side}.isolated_html`, "Inline <script> tag is forbidden inside live-case sandbox HTML");
        }
        if (/\son[a-z]+\s*=/i.test(html) || /javascript:/i.test(html)) {
          fail("G6", `liveCase.subtabs.${side}.isolated_html`, "Inline event handler or javascript: URI is forbidden inside live-case HTML");
        }
        if (/https?:\/\//i.test(html) && /<(script|link|iframe)\b/i.test(html)) {
          fail("G6", `liveCase.subtabs.${side}.isolated_html`, "External <script>/<link>/<iframe> breaks pure offline guarantee");
        }
        if (/@import\s+url\s*\(\s*['"]?https?:/i.test(css)) {
          fail("G6", `liveCase.subtabs.${side}.isolated_css`, "External @import URL breaks pure offline guarantee");
        }
      }
    }
    realCases.forEach((real, idx) => {
      const at = (key) => (liveCase.cases?.length ? `liveCase.cases[${idx}].${key}` : `liveCase.real.${key}`);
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
      if (real.medium === "html" && Buffer.byteLength(String(real.html || ""), "utf-8") > 400_000) {
        warn("G6", at("html"), "Real case HTML is over 400 KB; strip embedded images/fonts before embedding so the page stays light");
      }
      const html = String(real.html || "");
      if (/https?:\/\//i.test(html) && /<(script|link|iframe)\b[^>]+src\s*=\s*["']https?:/i.test(html)) {
        warn("G6", at("html"), "Real case references external script/link/iframe; offline rendering may be incomplete");
      }
      (Array.isArray(real.parts) ? real.parts : []).forEach((p, pi) => {
        if (!p?.id || !String(p.html || "").trim()) {
          fail("G6", `${at("parts")}[${pi}]`, 'A case part needs an "id" and non-empty "html"');
        }
      });
      // Reader-facing case text must be plain language, like the rest of the page.
      const prose = [real.brief, real.notes, real.limits, ...(real.basis || [])].filter((x) => typeof x === "string");
      prose.forEach((text, ti) => {
        if (ENGLISH_RUN.test(text)) {
          warn("G6", at(ti === 0 ? "brief" : "text"), `Case text contains an untranslated English sentence; translate it and cite the step number instead (starts: "${text.slice(0, 40)}…")`);
        }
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

export async function validateFiles({ irPath, manifestPath = null, casePath = null }) {
  const ir = JSON.parse(await readFile(irPath, "utf-8"));
  const manifest = manifestPath ? JSON.parse(await readFile(manifestPath, "utf-8")) : null;
  const liveCase = casePath ? JSON.parse(await readFile(casePath, "utf-8")) : null;
  return validateSkillIr(ir, { manifest, liveCase });
}
