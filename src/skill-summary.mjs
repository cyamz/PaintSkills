/**
 * T2.4b: compact, routing-friendly summary of one compiled skill.
 *
 * Consumed by `build-batch` to produce `paintskills-manifest.json` (contract 01 §3).
 * Must be safe for every v1.0 IR / live-case: any missing v1.1 field collapses to
 * null / 0 / false instead of throwing.
 *
 * @param {object} ir parsed skill-ir.json
 * @param {object|null} liveCase parsed live-case.json
 * @returns {object} summary
 * @author cy
 * @since 1.1.0
 */
export function summarizeSkill(ir, liveCase) {
  const meta = ir?.meta || {};
  const verdict = ir?.verdict || null;
  return {
    id: meta.id ?? null,
    designId: meta.design_id ?? meta.id ?? null,
    name: meta.name ?? null,
    archetype: meta.archetype ?? null,
    category: meta.category ?? null,
    topology: ir?.flow?.topology ?? null,
    hasLiveCase: Boolean(liveCase),
    // Mirrors the case stage's counting rule (renderer/case-stage.js normalizeCases):
    // v1.0 `real` entries + v1.0 `cases[]` entries without `kind` + `subtabs` (when it
    // carries a `before` or `after` part) + v1.1 `cases[]` entries — the three parts add up.
    caseCount: countCases(liveCase),
    presetCount: Array.isArray(ir?.presets?.items) ? ir.presets.items.length : 0,
    verdictHighlight: verdict?.highlight ?? null,
    verdict: {
      rigor: verdict?.rigor?.tier ?? null,
      tokenCost: verdict?.token_cost?.tier ?? null,
      setup: verdict?.setup?.tier ?? null,
    },
    tokenBudget: meta.token_budget ?? null,
    lead: ir?.overview?.lead ?? null,
  };
}

/**
 * Case counting rule, aligned with the case stage's `normalizeCases` (T2.4c):
 *  - v1.0 `real` (object) counts 1; an array of real entries counts one each;
 *  - v1.0 `cases[]` entries without `kind` count one each;
 *  - v1.0 `subtabs` counts 1 when it carries a `before` or `after` part (an
 *    array of A/B subtabs counts one per entry that has one);
 *  - v1.1 `cases[]` entries with `kind` count one each.
 * The three parts add up; anything missing collapses to 0.
 */
function countCases(liveCase) {
  if (!liveCase || typeof liveCase !== "object") return 0;
  let count = 0;
  const real = liveCase.real;
  if (Array.isArray(real)) count += real.filter(Boolean).length;
  else if (real && typeof real === "object") count += 1;
  const subtabs = liveCase.subtabs;
  if (Array.isArray(subtabs)) {
    count += subtabs.filter((t) => t && typeof t === "object" && (t.before || t.after)).length;
  } else if (subtabs && typeof subtabs === "object" && (subtabs.before || subtabs.after)) {
    count += 1;
  }
  if (Array.isArray(liveCase.cases)) count += liveCase.cases.filter(Boolean).length;
  return count;
}
