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
  const v11Cases = Array.isArray(liveCase?.cases) ? liveCase.cases.filter(Boolean) : [];
  const verdict = ir?.verdict || null;
  return {
    id: meta.id ?? null,
    designId: meta.design_id ?? meta.id ?? null,
    name: meta.name ?? null,
    archetype: meta.archetype ?? null,
    category: meta.category ?? null,
    topology: ir?.flow?.topology ?? null,
    hasLiveCase: Boolean(liveCase),
    // v1.1 unified cases[]; a v1.0 file carries exactly one real case.
    caseCount: v11Cases.length ? v11Cases.length : liveCase?.real ? 1 : 0,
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
