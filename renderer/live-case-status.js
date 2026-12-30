/* ==========================================================================
   PaintSkills Live-Case Status — the "实际效果模块状态" disclosure line
   --------------------------------------------------------------------------
   The host app (Tab 5) used to hard-code "展示完整前后对比" for every attached
   live-case, and the first-screen card "查看完整实战与对比 →" for every case. Most
   imported cases (import-design) carry no skill-less baseline, so those sentences
   described material the page does not show. The pure functions here look at the case
   data and word both accordingly.

   Classic script (no ES module) so a page opens from file://; the builder
   inlines it with the other renderer modules (see src/builder.mjs MODULES).
   Registers
     window.PaintLiveCaseStatus = {
       statusSentence(liveCase),  // the Tab 5 "实际效果模块状态" line
       hasComparison(liveCase),   // does ANY case in the file carry comparison material
       caseHasComparison(c),      // the same judgement for ONE case object
       caseButtonLabel(c),        // the first-screen "查看完整实战…" button text
     }
   Pure data in, string out; nothing here touches a DOM.
   ========================================================================== */
(function () {
  "use strict";

  // A before/after curtain needs real material: a case that carries a baseline,
  // or whose declared kind is itself a comparison / multi-variant layout. The
  // v1.0 subtabs pair is the same thing pre-normalisation (normalizeCases turns
  // it into one before_after case), so it counts too.
  function hasComparison(liveCase) {
    var lc = liveCase && typeof liveCase === "object" ? liveCase : {};
    var cases = Array.isArray(lc.cases) ? lc.cases : [];
    for (var i = 0; i < cases.length; i++) {
      var c = cases[i];
      if (!c || typeof c !== "object") continue;
      if (c.baseline) return true;
      if (c.kind === "before_after" || c.kind === "multi_variant") return true;
    }
    var sub = lc.subtabs;
    if (sub && typeof sub === "object" && sub.before && sub.after) return true;
    return false;
  }

  function isEn(lang) {
    return typeof lang === "string" && /^en\b/i.test(lang.trim());
  }

  function statusSentence(liveCase, lang) {
    if (!liveCase || typeof liveCase !== "object") {
      return isEn(lang)
        ? "Built in token-saving default mode with no live-case attached; pass --case to include a live run."
        : "本次为默认省 Token 编译，未挂载实战包；需要时可追加 --case 重新编译。";
    }
    if (isEn(lang)) {
      return hasComparison(liveCase)
        ? "Live-case sidecar attached (--case), displaying full before/after comparison with Shadow DOM isolation."
        : "Live-case sidecar attached (--case), displaying real deliverable output with Shadow DOM isolation.";
    }
    return hasComparison(liveCase)
      ? "本次编译已显式挂载 live-case.json，展示完整前后对比与 Shadow DOM 隔离渲染。"
      : "本次编译已显式挂载 live-case.json，展示真实案例与 Shadow DOM 隔离渲染。";
  }

  // The per-case form of the same judgement: what one case object carries.
  function caseHasComparison(c) {
    if (!c || typeof c !== "object") return false;
    if (c.baseline) return true;
    return c.kind === "before_after" || c.kind === "multi_variant";
  }

  // The first-screen card's main button: only a case with real comparison
  // material may promise 对比 on it.
  function caseButtonLabel(c, lang) {
    if (isEn(lang)) return caseHasComparison(c) ? "View Live Case & Comparison →" : "View Live Case →";
    return caseHasComparison(c) ? "查看完整实战与对比 →" : "查看完整实战 →";
  }

  window.PaintLiveCaseStatus = {
    statusSentence: statusSentence,
    hasComparison: hasComparison,
    caseHasComparison: caseHasComparison,
    caseButtonLabel: caseButtonLabel,
  };
})();
