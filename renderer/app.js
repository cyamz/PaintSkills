/* ==========================================================================
   PaintSkills Generic Runtime — 100% Data-Driven Renderer
   ========================================================================== */
(function initPaintSkillsApp() {
  const DATA = window.__PAINTSKILLS_DATA__ || {};
  const IR = DATA.ir || {};
  const LAYOUT = DATA.layout || { viewBox: "0 0 760 400", nodes: [], edges: [] };
  const SNIPPETS = DATA.snippets || {};
  const LIVE_CASE = DATA.liveCase || null;

  const KIND_META = {
    gate: { badge: "GATE", color: "var(--accent)" },
    llm: { badge: "LLM", color: "var(--accent)" },
    script: { badge: "SCRIPT", color: "var(--ok)" },
    ref: { badge: "REF", color: "var(--accent)" },
    human: { badge: "HUMAN", color: "var(--accent-2)" },
    filter: { badge: "FILTER", color: "var(--accent)" },
    ext: { badge: "OPTIONAL", color: "var(--accent-2)" },
  };

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Runtime state
  const envState = {};
  (IR.env_toggles || []).forEach((t) => {
    envState[t.id] = Boolean(t.default);
  });

  const state = {
    scenarioId: (IR.flow?.scenarios?.[0]?.id) || "",
    stepIdx: 0,
    isPlaying: false,
    speedMs: 1600,
    allStepsOpen: false,
    timerId: null,
    previewCmp: "after",
    previewStateIdx: 0,
    ruleGroup: "all",
    ruleQuery: "",
    auditPri: "all",
    auditQuery: "",
  };

  const nodeBoxMap = new Map((LAYOUT.nodes || []).map((n) => [n.id, n]));

  function matchesEnv(cond) {
    if (!cond) return true;
    return Object.entries(cond).every(([k, v]) => Boolean(envState[k]) === Boolean(v));
  }

  function showToast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    setTimeout(() => t.classList.remove("show"), 1800);
  }

  function copyText(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast("已复制到剪贴板");
    } catch {
      showToast("复制失败，请手动复制");
    }
    document.body.removeChild(ta);
  }

  function openDrawer(keyOrRef) {
    let info = null;
    if (typeof keyOrRef === "string") {
      info = SNIPPETS[keyOrRef];
    } else if (keyOrRef && keyOrRef.file) {
      info = SNIPPETS[keyOrRef.file];
    }
    if (!info) {
      const node = nodeBoxMap.get(keyOrRef);
      if (node && node.source_ref && SNIPPETS[node.source_ref.file]) {
        info = SNIPPETS[node.source_ref.file];
      }
    }
    if (!info) {
      info = {
        file: String(typeof keyOrRef === "string" ? keyOrRef : keyOrRef?.file || "SKILL.md"),
        title: "源码切片",
        note: "未附带该条目的独立源码切片（可在编译时传入 --snippets 补全）。",
        code: "// No snippet attached for this reference.",
      };
    }
    document.getElementById("drawerFile").textContent = info.file || "";
    document.getElementById("drawerTitle").textContent = info.title || "源码检查器";
    document.getElementById("drawerNote").textContent = info.note || "";
    document.getElementById("drawerCode").textContent = info.code || "";
    document.getElementById("drawerBackdrop").classList.add("open");
    document.getElementById("sourceDrawer").classList.add("open");
  }

  function closeDrawer() {
    document.getElementById("drawerBackdrop").classList.remove("open");
    document.getElementById("sourceDrawer").classList.remove("open");
  }

  const animator = createFlowAnimator({
    getSvg: () => document.getElementById("flowSvg"),
    getNodeCenter: (nodeId) => {
      const b = nodeBoxMap.get(nodeId);
      return b ? { x: b.cx, y: b.y - 6 } : { x: 85, y: 160 };
    },
    getRejectPos: () => {
      const sh = LAYOUT.rejectEdge?.shield || { x: 220, y: 330 };
      return { x: sh.x, y: sh.y + 24 };
    },
    getSpeedMs: () => state.speedMs,
  });

  function stopPlayback() {
    if (state.timerId) {
      clearTimeout(state.timerId);
      state.timerId = null;
    }
    animator.stop();
  }

  function getScenario() {
    const list = IR.flow?.scenarios || [];
    return list.find((s) => s.id === state.scenarioId) || list[0] || null;
  }

  function resolveSteps(sc) {
    if (!sc) return [];
    const out = [];
    for (const raw of sc.steps || []) {
      if (raw.when_env && !matchesEnv(raw.when_env)) continue;
      if (raw.skip_when_env && matchesEnv(raw.skip_when_env)) continue;

      let edge = raw.edge || null;
      if (Array.isArray(raw.edge_by_env)) {
        for (const rule of raw.edge_by_env) {
          if (rule.when && matchesEnv(rule.when)) {
            edge = rule.edge;
            break;
          }
          if (rule.default !== undefined) {
            edge = rule.default;
          }
        }
      }

      let title = raw.action || "";
      let detail = raw.detail || "";
      if (raw.env_variant) {
        for (const [expr, override] of Object.entries(raw.env_variant)) {
          const [ek, ev] = expr.split(":");
          if (String(Boolean(envState[ek])) === ev) {
            if (typeof override === "string") {
              detail = override;
            } else {
              if (override.action) title = override.action;
              if (override.detail) detail = override.detail;
            }
          }
        }
      }

      out.push({
        node: raw.node,
        edge,
        title,
        detail,
        isReject: Boolean(raw.is_reject),
      });
    }
    return out;
  }

  // ---- Header Hydration ----
  function hydrateHeader() {
    document.getElementById("hdrSkillBadge").textContent = IR.meta?.slug || IR.meta?.name || "Skill";
    document.getElementById("hdrTagline").textContent = IR.meta?.tagline || "";
    const currentTheme = document.documentElement.getAttribute("data-theme") || "archify";
    document.querySelectorAll("[data-theme-set]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.themeSet === currentTheme);
      btn.addEventListener("click", () => {
        document.documentElement.setAttribute("data-theme", btn.dataset.themeSet);
        document.querySelectorAll("[data-theme-set]").forEach((b) => b.classList.toggle("active", b === btn));
      });
    });

    const casePill = document.getElementById("tabCasePill");
    if (casePill) {
      casePill.textContent = LIVE_CASE ? "已挂载实战" : "可选 · 省Token";
    }
  }

  // ---- Build Generic SVG Graph from Deterministic LAYOUT ----
  function buildSvgCanvas() {
    const svg = document.getElementById("flowSvg");
    svg.setAttribute("viewBox", LAYOUT.viewBox || "0 0 760 400");

    const edgesMarkup = (LAYOUT.edges || [])
      .map((e) => {
        const label = e.label
          ? `<text x="${e.labelX}" y="${e.labelY}" text-anchor="middle" font-size="10" fill="var(--ink-3)">${esc(e.label)}</text>`
          : "";
        return `<path id="edge_${esc(e.id)}" data-edge="${esc(e.id)}" class="svg-edge" d="${e.d}" marker-end="url(#arr-idle)" />${label}`;
      })
      .join("");

    const rEdge = LAYOUT.rejectEdge;
    const rejectEdgeMarkup = rEdge
      ? `<path id="edge___reject__" data-edge="__reject__" class="svg-edge" d="${rEdge.d}" marker-end="url(#arr-danger)" style="display:none;" />`
      : "";
    const rejectShieldMarkup = rEdge
      ? `<g id="rejectShield" transform="translate(${rEdge.shield.x}, ${rEdge.shield.y})" style="display:none;">
           <rect x="0" y="0" width="${rEdge.shield.w}" height="${rEdge.shield.h}" rx="8" fill="var(--danger-soft)" stroke="var(--danger)" stroke-width="1.8" />
           <text x="12" y="21" font-size="11.5" font-weight="700" fill="var(--danger)">⊘ 未触发拦截盾牌</text>
           <text id="rejectShieldReason" x="12" y="38" font-size="10" fill="var(--ink-2)">超出本 Skill 作用域</text>
         </g>`
      : "";

    const nodesMarkup = (LAYOUT.nodes || [])
      .map((n, idx) => {
        const km = KIND_META[n.kind] || KIND_META.llm;
        const sub = (n.rules_preview && n.rules_preview[0]) || n.sublabel || "";
        const numPrefix = n.requires_env ? `可选 · ${n.requires_env.toUpperCase()}` : `${String(idx + 1).padStart(2, "0")} · ${km.badge}`;
        return `
          <g class="svg-node" id="node_${esc(n.id)}" data-node="${esc(n.id)}" transform="translate(${n.x}, ${n.y})">
            <rect class="node-box" width="${n.w}" height="${n.h}" />
            <text x="10" y="20" class="mono" font-size="9.5" font-weight="700" fill="${km.color}">${esc(numPrefix)}</text>
            <text id="ntitle_${esc(n.id)}" x="10" y="40" font-size="12" font-weight="700" fill="var(--ink-1)">${esc(n.label)}</text>
            <text id="nsub_${esc(n.id)}" x="10" y="58" font-size="10.2" fill="var(--ink-2)">${esc(sub.slice(0, 18))}</text>
          </g>
        `;
      })
      .join("");

    const mascotType = IR.flow?.mascot || "cat";
    const mascotMarkup = mascotType === "none" ? "" : mascotType === "pulse"
      ? `<g id="patrolMascot" transform="translate(85, 160)">
           <circle r="13" fill="var(--accent)" opacity="0.22"><animate attributeName="r" values="10;18;10" dur="1.4s" repeatCount="indefinite"/></circle>
           <circle r="6" fill="var(--accent)" stroke="var(--bg-canvas)" stroke-width="2" />
         </g>`
      : `<g id="patrolMascot" transform="translate(85, 160)">
           <circle r="16" fill="var(--accent)" opacity="0.18">
             <animate attributeName="r" values="12;20;12" dur="1.5s" repeatCount="indefinite" />
             <animate attributeName="opacity" values="0.24;0.05;0.24" dur="1.5s" repeatCount="indefinite" />
           </circle>
           <polygon points="-8,-5 -10,-14 -2,-9" fill="#F59E0B" stroke="#0B0E14" stroke-width="1.2" />
           <polygon points="8,-5 10,-14 2,-9" fill="#F59E0B" stroke="#0B0E14" stroke-width="1.2" />
           <ellipse cx="0" cy="-1" rx="10" ry="8.5" fill="#FDE68A" stroke="#0B0E14" stroke-width="1.3" />
           <circle cx="-3.5" cy="-2" r="1.4" fill="#0B0E14" />
           <circle cx="3.5" cy="-2" r="1.4" fill="#0B0E14" />
           <polygon points="-1.5,1 1.5,1 0,2.5" fill="#EA580C" />
           <rect x="-5" y="6.5" width="10" height="2.4" rx="1" fill="var(--accent)" />
         </g>`;

    svg.innerHTML = `
      <defs>
        <marker id="arr-idle" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
          <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="var(--edge-idle)" />
        </marker>
        <marker id="arr-active" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="var(--accent)" />
        </marker>
        <marker id="arr-danger" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="var(--danger)" />
        </marker>
      </defs>
      <g id="edgesLayer">${edgesMarkup}${rejectEdgeMarkup}</g>
      <g id="nodesLayer">${nodesMarkup}</g>
      ${rejectShieldMarkup}
      ${mascotMarkup}
    `;

    svg.querySelectorAll(".svg-node").forEach((el) => {
      el.addEventListener("click", () => openDrawer(el.dataset.node));
    });
  }

  // ---- Tab 1 Rendering ----
  function renderEnvToggles() {
    const host = document.getElementById("envTogglesHost");
    const toggles = IR.env_toggles || [];
    if (!toggles.length) {
      host.innerHTML = `<span class="tag">零外部可选依赖</span>`;
      return;
    }
    host.innerHTML = toggles
      .map((t) => `
        <button class="env-switch ${envState[t.id] ? "on" : ""}" data-env-toggle="${esc(t.id)}" role="switch" aria-checked="${Boolean(envState[t.id])}" title="${esc(t.hint || "")}">
          <span>${esc(t.label)}</span>
          <span class="sw-track"><span class="sw-thumb"></span></span>
        </button>
      `)
      .join("");
    host.querySelectorAll("[data-env-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        stopPlayback();
        state.isPlaying = false;
        const id = btn.dataset.envToggle;
        envState[id] = !envState[id];
        state.stepIdx = 0;
        renderFlowStudio();
      });
    });
  }

  function renderScenarioPills() {
    const host = document.getElementById("scenarioPills");
    host.innerHTML = (IR.flow?.scenarios || [])
      .map((s) => `<button class="sc-pill ${s.id === state.scenarioId ? "active" : ""}" data-sc="${esc(s.id)}">${esc(s.title)}</button>`)
      .join("");
    host.querySelectorAll(".sc-pill").forEach((b) => {
      b.addEventListener("click", () => {
        stopPlayback();
        state.isPlaying = false;
        state.scenarioId = b.dataset.sc;
        state.stepIdx = 0;
        state.previewCmp = "after";
        state.previewStateIdx = 0;
        renderFlowStudio();
      });
    });
  }

  function renderOutputColumn(sc) {
    const col = document.getElementById("outColumn");
    const out = sc?.output || {};
    const kind = out.kind || "report";

    const envBadges = (out.env_notes || [])
      .filter((n) => matchesEnv(n.when))
      .map((n) => `<span class="tag">${esc(n.tag)}</span>`)
      .join(" ");

    if (kind === "ui_preview" && out.preview_states) {
      const states = out.preview_states;
      const activeSt = states[state.previewStateIdx] || states[0];
      col.innerHTML = `
        <div class="col-kicker"><span>03 / OUTPUT 产物</span><span class="tag tag-ok">${esc(out.badge || "代码 + 存证")}</span></div>
        <div style="display:flex;gap:4px;">
          <button class="sc-pill ${state.previewCmp === "after" ? "active" : ""}" style="flex:1;padding:4px 6px;font-size:11px;" data-cmp="after">${esc(out.after_label || "启用后")}</button>
          <button class="sc-pill ${state.previewCmp === "before" ? "active" : ""}" style="flex:1;padding:4px 6px;font-size:11px;" data-cmp="before">${esc(out.before_label || "启用前")}</button>
        </div>
        ${state.previewCmp === "after" ? `
          <div style="background:var(--bg-surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px;">
            <div style="display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap;">
              ${states.map((st, idx) => `<button class="tag ${idx === state.previewStateIdx ? "tag-accent" : ""}" data-st="${idx}">${esc(st.label)}</button>`).join("")}
            </div>
            <div style="font-size:12px;color:var(--ink-2);line-height:1.55;">
              <strong style="color:${activeSt.is_error ? "var(--danger)" : "var(--ink-1)"};">${esc(activeSt.title)}</strong><br/>
              ${esc(activeSt.body)}
            </div>
          </div>
        ` : `
          <div style="padding:12px;border-radius:8px;background:linear-gradient(135deg,#6D5DFC,#EC4899);color:#fff;font-size:12px;">
            <strong>${esc(out.before_title || "未启用 Skill 默认输出")}：</strong>${esc(out.before_desc || "")}
          </div>
        `}
        ${(out.highlights && out.highlights.length) ? `<div style="display:flex;flex-wrap:wrap;gap:5px;">${out.highlights.map((h) => `<span class="tag tag-ok">✓ ${esc(h)}</span>`).join("")}</div>` : ""}
        ${envBadges ? `<div style="font-size:11.5px;color:var(--ink-2);margin-top:auto;padding-top:8px;border-top:1px dashed var(--border);">环境状态：${envBadges}</div>` : ""}
      `;
      col.querySelectorAll("[data-cmp]").forEach((b) => b.addEventListener("click", () => { state.previewCmp = b.dataset.cmp; renderOutputColumn(sc); }));
      col.querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", () => { state.previewStateIdx = Number(b.dataset.st); renderOutputColumn(sc); }));
      return;
    }

    if (kind === "report") {
      col.innerHTML = `
        <div class="col-kicker"><span>03 / OUTPUT 产物</span><span class="tag tag-accent">${esc(out.badge || "只读报告")}</span></div>
        <div style="background:var(--bg-surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px;display:flex;flex-direction:column;gap:8px;font-size:12px;">
          ${(out.items || []).map((it) => `
            <div>
              <span class="tag ${it.level === "P1" || it.level === "P0" ? "tag-danger" : "tag-accent"}">${esc(it.level)}</span>
              <strong>${esc(it.title)}</strong><br/>
              <span style="color:var(--ink-2);">${esc(it.detail)}</span>
            </div>
          `).join("")}
        </div>
        <p style="font-size:11.5px;color:var(--ink-3);margin-top:auto;">${esc(out.summary || "")}</p>
      `;
      return;
    }

    if (kind === "code_diff") {
      col.innerHTML = `
        <div class="col-kicker"><span>03 / OUTPUT 产物</span><span class="tag tag-ok">${esc(out.badge || "精准直改")}</span></div>
        <pre class="code-excerpt" style="font-size:11px;padding:10px;">${esc(out.diff || "")}</pre>
        <p style="font-size:12px;color:var(--ink-2);">${esc(out.summary || "")}</p>
      `;
      return;
    }

    // bypass / miss
    col.innerHTML = `
      <div class="col-kicker"><span>03 / OUTPUT 产物</span><span class="tag tag-danger">${esc(out.badge || "Skill 未触发")}</span></div>
      <div style="background:var(--danger-soft);border:1px solid var(--danger);border-radius:var(--radius-sm);padding:12px;font-size:12.5px;">
        <strong style="color:var(--danger);">⊘ ${esc(out.title || "旁路放行 · 0 额外 Token 消耗")}</strong>
        <p style="color:var(--ink-2);margin-top:5px;">${esc(sc.reject_reason || out.summary || "")}</p>
      </div>
    `;
  }

  function syncStepVisuals(animateEdge) {
    const sc = getScenario();
    const steps = resolveSteps(sc);
    if (!steps.length) return;
    if (state.stepIdx >= steps.length) state.stepIdx = steps.length - 1;

    const cur = steps[state.stepIdx];
    const isMiss = sc.outcome === "miss";
    const showReject = isMiss && (cur.isReject || state.stepIdx === steps.length - 1);

    // Update optional env node labels dynamically
    (LAYOUT.nodes || []).forEach((n) => {
      if (!n.requires_env) return;
      const enabled = Boolean(envState[n.requires_env]);
      const tEl = document.getElementById(`ntitle_${n.id}`);
      const sEl = document.getElementById(`nsub_${n.id}`);
      if (tEl) tEl.textContent = enabled ? n.label : (n.disabled_label || `${n.label} (已关)`);
      if (sEl) sEl.textContent = enabled ? ((n.rules_preview && n.rules_preview[0]) || n.sublabel || "") : (n.disabled_sublabel || "条件关闭·自动降级");
    });

    // Reject shield visibility
    const rEdgeEl = document.getElementById("edge___reject__");
    const rShieldEl = document.getElementById("rejectShield");
    const rReasonEl = document.getElementById("rejectShieldReason");
    if (rEdgeEl) rEdgeEl.style.display = isMiss ? "block" : "none";
    if (rShieldEl) rShieldEl.style.display = showReject ? "block" : "none";
    if (rReasonEl && sc.reject_short) rReasonEl.textContent = sc.reject_short;

    // Nodes styling
    const routeSet = new Set(steps.map((s) => s.node));
    const passedSet = new Set(steps.slice(0, state.stepIdx + 1).map((s) => s.node));
    document.querySelectorAll("#flowSvg .svg-node").forEach((el) => {
      const nid = el.dataset.node;
      const nData = nodeBoxMap.get(nid);
      const envOff = nData && nData.requires_env && !envState[nData.requires_env];
      el.classList.remove("active", "passed", "dimmed", "bypassed");
      if (nid === cur.node && !showReject) el.classList.add("active");
      else if (passedSet.has(nid)) el.classList.add("passed");
      else if (!routeSet.has(nid) || envOff) el.classList.add("dimmed", "bypassed");
    });

    // Edges styling
    document.querySelectorAll("#flowSvg .svg-edge").forEach((el) => {
      el.classList.remove("traversed", "flowing", "rejected");
      if (el.dataset.edge !== "__reject__") el.setAttribute("marker-end", "url(#arr-idle)");
    });
    for (let i = 0; i <= state.stepIdx; i++) {
      const eid = steps[i].edge;
      if (!eid) continue;
      const edgeEl = document.getElementById(`edge_${eid}`);
      if (!edgeEl) continue;
      if (eid === "__reject__") {
        edgeEl.classList.add("rejected");
      } else {
        edgeEl.setAttribute("marker-end", "url(#arr-active)");
        edgeEl.classList.add(i === state.stepIdx ? "flowing" : "traversed");
      }
    }

    if (animateEdge && cur.edge) animator.animateAlongEdge(cur.edge, cur.node, showReject);
    else animator.placeMascot(cur.node, showReject);

    // Controls & Narration
    document.getElementById("stepCounter").textContent = `${state.stepIdx + 1} / ${steps.length}`;
    document.getElementById("btnPrev").disabled = state.stepIdx === 0;
    document.getElementById("btnNext").disabled = state.stepIdx === steps.length - 1;
    document.getElementById("btnPlay").textContent = state.isPlaying ? "⏸ 暂停" : "▶ 播放";
    document.getElementById("curStepTag").textContent = `STEP ${state.stepIdx + 1}`;
    document.getElementById("curStepTitle").textContent = cur.title;
    document.getElementById("curStepDesc").textContent = cur.detail;

    // Expandable timeline
    const tl = document.getElementById("timelineDrawer");
    tl.classList.toggle("open", state.allStepsOpen);
    document.getElementById("btnAllSteps").textContent = state.allStepsOpen ? `收起全部步骤 (${steps.length})` : `展开全部步骤 (${steps.length})`;
    tl.innerHTML = steps
      .map((s, idx) => `
        <button class="tl-item ${idx === state.stepIdx ? "active" : ""}" data-jump="${idx}">
          <strong style="font-size:12px;">${idx + 1}. ${esc(s.title)}</strong>
          <span style="font-size:11.5px;color:var(--ink-2);">${esc(s.detail)}</span>
        </button>
      `)
      .join("");
    tl.querySelectorAll("[data-jump]").forEach((b) => {
      b.addEventListener("click", () => {
        stopPlayback();
        state.isPlaying = false;
        state.stepIdx = Number(b.dataset.jump);
        syncStepVisuals(true);
      });
    });
  }

  function renderFlowStudio() {
    const sc = getScenario();
    if (!sc) return;
    renderScenarioPills();
    renderEnvToggles();

    document.getElementById("inActionTag").textContent = sc.action_tag || sc.outcome;
    document.getElementById("inPromptBubble").textContent = `「${sc.prompt || ""}」`;
    document.getElementById("inFilesList").innerHTML = (sc.context_files || [])
      .map((f) => `
        <button class="file-chip" data-open-src="${esc(f)}">
          <span class="mono">${esc(f)}</span>
          <span style="font-size:11px;color:var(--accent);">查看 ›</span>
        </button>
      `)
      .join("");
    document.querySelectorAll("[data-open-src]").forEach((b) => {
      b.addEventListener("click", () => openDrawer(b.dataset.openSrc));
    });

    const inputSummaryHost = document.getElementById("inRequirementsTags");
    inputSummaryHost.innerHTML = (IR.overview?.how_to_use?.inputs || [])
      .slice(0, 3)
      .map((inp) => `<span class="tag ${inp.required ? "tag-accent" : ""}">${inp.required ? "必需" : "可选"}: ${esc(inp.short || inp.name)}</span>`)
      .join("");

    renderOutputColumn(sc);
    syncStepVisuals(false);
  }

  function autoAdvance() {
    if (!state.isPlaying) return;
    const steps = resolveSteps(getScenario());
    if (state.stepIdx >= steps.length - 1) {
      state.isPlaying = false;
      syncStepVisuals(false);
      return;
    }
    state.timerId = setTimeout(() => {
      state.stepIdx++;
      syncStepVisuals(true);
      autoAdvance();
    }, state.speedMs);
  }

  // ---- Tab 2: Overview ----
  function renderOverview() {
    const ov = IR.overview || {};
    document.getElementById("ovWhatList").innerHTML = (ov.what_it_does || [])
      .map((item) => `<li><strong>${esc(item.title)}：</strong>${esc(item.body)}</li>`)
      .join("");

    const how = ov.how_to_use || {};
    document.getElementById("ovInputsList").innerHTML = (how.inputs || [])
      .map((inp) => `
        <div>
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px;">
            <strong>${esc(inp.name)}</strong>
            <span class="tag ${inp.required ? "tag-accent" : ""}">${inp.required ? "必需" : "可选"}</span>
          </div>
          <p style="font-size:12.5px;color:var(--ink-2);">${esc(inp.desc)}</p>
        </div>
      `)
      .join("");

    document.getElementById("ovPromptsList").innerHTML = (how.prompts || [])
      .map((p) => `
        <button class="copy-prompt-btn" data-copy="${esc(p)}">
          <span>「${esc(p)}」</span>
          <span class="tag">复制</span>
        </button>
      `)
      .join("");
    if (how.usage_note) {
      document.getElementById("ovUsageNote").textContent = how.usage_note;
    }

    const q = ov.quality_and_output || {};
    document.getElementById("ovDeliverables").innerHTML = (q.deliverables || [])
      .map((d) => `<p style="font-size:13px;color:var(--ink-2);margin-top:5px;">${esc(d)}</p>`)
      .join("");
    document.getElementById("ovLevers").innerHTML = (q.quality_levers || [])
      .map((lv) => `<li><strong>${esc(lv.factor)}：</strong>${esc(lv.impact)}</li>`)
      .join("");
  }

  // ---- Tab 3: Complete Rulebook ----
  function renderRuleFilters() {
    const groups = IR.catalog || [];
    const total = groups.reduce((acc, g) => acc + (g.items?.length || 0), 0);
    const host = document.getElementById("ruleFilterPills");
    host.innerHTML = [
      `<button class="sc-pill ${state.ruleGroup === "all" ? "active" : ""}" data-rg="all">全部 (${total})</button>`,
      ...groups.map((g) => `<button class="sc-pill ${state.ruleGroup === g.group_id ? "active" : ""}" data-rg="${esc(g.group_id)}">${esc(g.group_title)} (${g.items.length})</button>`),
    ].join("");
    host.querySelectorAll("[data-rg]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.ruleGroup = btn.dataset.rg;
        renderRuleFilters();
        renderRulesGrid();
      });
    });
  }

  function renderRulesGrid() {
    const q = state.ruleQuery.trim().toLowerCase();
    const flat = [];
    for (const g of IR.catalog || []) {
      if (state.ruleGroup !== "all" && g.group_id !== state.ruleGroup) continue;
      for (const item of g.items || []) {
        const hay = `${item.code || ""} ${item.title || ""} ${item.summary || ""} ${g.group_title || ""}`.toLowerCase();
        if (!q || hay.includes(q)) {
          flat.push({ ...item, groupTitle: g.short_title || g.group_title });
        }
      }
    }
    const grid = document.getElementById("rulesGrid");
    grid.innerHTML = flat
      .map((r, idx) => `
        <div class="card rule-card ${r.source_ref ? "clickable" : ""}" data-rule-idx="${idx}">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span class="tag tag-accent mono">${esc(r.code)}</span>
            <span class="tag">${esc(r.groupTitle)}</span>
          </div>
          <strong style="font-size:13.5px;">${esc(r.title)}</strong>
          <p style="font-size:12.5px;color:var(--ink-2);">${esc(r.summary)}</p>
        </div>
      `)
      .join("") || `<p style="color:var(--ink-3);">未找到匹配的规则条目。</p>`;

    grid.querySelectorAll(".rule-card.clickable").forEach((el) => {
      el.addEventListener("click", () => {
        const item = flat[Number(el.dataset.ruleIdx)];
        if (item && item.source_ref) openDrawer(item.source_ref);
      });
    });
  }

  // ---- Tab 4: Live Case Study (Optional / Token-Saving) ----
  function renderAuditFindings() {
    const findings = LIVE_CASE?.subtabs?.findings || [];
    const q = state.auditQuery.trim().toLowerCase();
    const filtered = findings.filter((f) => {
      const matchPri = state.auditPri === "all" || f.priority === state.auditPri;
      const hay = `${f.title} ${f.location} ${f.evidence} ${f.fix}`.toLowerCase();
      return matchPri && (!q || hay.includes(q));
    });
    document.getElementById("auditFindingsList").innerHTML = filtered
      .map((f) => `
        <article class="card finding-item" id="finding_${esc(f.id)}">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="tag mono">#${esc(f.no)}</span>
            <span class="tag ${f.priority === "P1" || f.priority === "P0" ? "tag-danger" : f.priority === "P2" ? "tag-accent" : ""}">${esc(f.priority)}</span>
            <strong style="font-size:14px;">${esc(f.title)}</strong>
            <span style="font-size:11.5px;color:var(--ink-3);margin-left:auto;">位置：${esc(f.location)}</span>
          </div>
          <div class="finding-grid">
            <div><strong>证据：</strong>${esc(f.evidence)}<br/><strong>影响：</strong>${esc(f.impact)}</div>
            <div><strong>依据：</strong>${esc(f.basis)}<br/><strong>最小修正：</strong>${esc(f.fix)}</div>
          </div>
        </article>
      `)
      .join("") || `<p style="color:var(--ink-3);">无匹配问题条目。</p>`;
  }

  function renderLiveCaseTab() {
    const slug = IR.meta?.id || "target-skill";
    const cliCmd = `npx paintskills build ./examples/${slug}/skill-ir.json --case ./examples/${slug}/live-case.json`;
    const copyBtn = document.getElementById("btnCopyCaseCmd");
    if (copyBtn) {
      copyBtn.dataset.copy = cliCmd;
      document.getElementById("caseCmdText").textContent = cliCmd;
    }

    const onPanel = document.getElementById("caseOnPanel");
    const offPanel = document.getElementById("caseOffPanel");
    const switchWrap = document.getElementById("caseModeSwitchWrap");

    if (!LIVE_CASE) {
      onPanel.style.display = "none";
      offPanel.style.display = "block";
      switchWrap.innerHTML = `<span class="tag tag-ok">当前编译未挂载 --case（省 Token 模式）</span>`;
      return;
    }

    // Attached live-case: populate everything + allow toggling preview of token-saving mode
    onPanel.style.display = "block";
    offPanel.style.display = "none";

    document.getElementById("caseTitle").textContent = LIVE_CASE.title || "实战表现";
    document.getElementById("caseLead").textContent = LIVE_CASE.lead || "";
    document.getElementById("caseMetaGrid").innerHTML = (LIVE_CASE.meta_cards || [])
      .map((m) => `
        <div class="card case-meta-box">
          <div style="font-size:11px;color:var(--ink-3);margin-bottom:2px;">${esc(m.label)}</div>
          <div style="font-size:12.5px;font-weight:600;">${esc(m.value)}</div>
        </div>
      `)
      .join("");

    const sub = LIVE_CASE.subtabs || {};
    document.getElementById("beforeCaption").textContent = sub.before?.caption || "";
    document.getElementById("afterCaption").textContent = sub.after?.caption || "";

    // Mount Before & After inside Shadow DOM (100% isolated from outer theme!)
    mountShadowSandbox(
      document.getElementById("beforeSandbox"),
      sub.before?.isolated_css || "",
      sub.before?.isolated_html || "",
      (markerNo) => {
        const f = (sub.findings || []).find((x) => Number(x.no) === Number(markerNo));
        if (!f) return;
        const pop = document.getElementById("markerPopover");
        pop.classList.add("open");
        pop.innerHTML = `
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
            <span class="tag tag-danger">${esc(f.priority)} · 标注 #${esc(f.no)}</span>
            <strong>${esc(f.title)}</strong>
            <span style="font-size:11.5px;color:var(--ink-3);margin-left:auto;">${esc(f.location)}</span>
          </div>
          <p style="font-size:12.5px;color:var(--ink-2);"><strong>证据：</strong>${esc(f.evidence)} &nbsp;|&nbsp; <strong>依据：</strong>${esc(f.basis)}</p>
          <p style="font-size:12.5px;color:var(--ink-1);margin-top:4px;"><strong>最小修正：</strong>${esc(f.fix)}</p>
        `;
      }
    );

    mountShadowSandbox(
      document.getElementById("afterSandbox"),
      sub.after?.isolated_css || "",
      sub.after?.isolated_html || "",
      null
    );

    // Metrics table
    const metrics = sub.after?.metrics_table || [];
    document.getElementById("metricsTableBody").innerHTML = metrics
      .map((m) => `
        <tr>
          <td class="mono">${esc(m.metric)}</td>
          <td>${esc(m.target)}</td>
          <td style="color:var(--danger);font-weight:700;">${esc(m.before)}</td>
          <td style="color:var(--ok);font-weight:700;">${esc(m.after)}</td>
          <td>${esc(m.how)}</td>
        </tr>
      `)
      .join("");

    // Audit filters
    const counts = { P1: 0, P2: 0, P3: 0 };
    (sub.findings || []).forEach((f) => { if (counts[f.priority] !== undefined) counts[f.priority]++; });
    const afHost = document.getElementById("auditFilterPills");
    afHost.innerHTML = [
      `<button class="sc-pill active" data-af="all">全部 (${(sub.findings || []).length})</button>`,
      `<button class="sc-pill" data-af="P1">P1 严重 (${counts.P1})</button>`,
      `<button class="sc-pill" data-af="P2">P2 中等 (${counts.P2})</button>`,
      `<button class="sc-pill" data-af="P3">P3 次要 (${counts.P3})</button>`,
    ].join("");
    afHost.querySelectorAll("[data-af]").forEach((b) => {
      b.addEventListener("click", () => {
        state.auditPri = b.dataset.af;
        afHost.querySelectorAll("[data-af]").forEach((x) => x.classList.toggle("active", x === b));
        renderAuditFindings();
      });
    });
    renderAuditFindings();

    // Handoff
    const ho = sub.handoff || {};
    document.getElementById("hoChanged").innerHTML = (ho.changed || []).map((x) => `<li>${esc(x)}</li>`).join("");
    document.getElementById("hoVerified").innerHTML = (ho.verified || []).map((x) => `<li>${esc(x)}</li>`).join("");
    document.getElementById("hoLimits").innerHTML = (ho.limitations || []).map((x) => `<li>${esc(x)}</li>`).join("");

    // Toggle buttons to preview default token-saving mode
    document.getElementById("btnCaseOn")?.addEventListener("click", () => {
      document.getElementById("btnCaseOn").classList.add("active");
      document.getElementById("btnCaseOff").classList.remove("active");
      onPanel.style.display = "block";
      offPanel.style.display = "none";
    });
    document.getElementById("btnCaseOff")?.addEventListener("click", () => {
      document.getElementById("btnCaseOff").classList.add("active");
      document.getElementById("btnCaseOn").classList.remove("active");
      onPanel.style.display = "none";
      offPanel.style.display = "block";
    });
  }

  // ---- Tab 5: Disclosure & Anatomy ----
  function renderDisclosureAndAnatomy() {
    const disc = IR.disclosure || {};
    const list = [];
    (disc.simulated_capabilities || []).forEach((s) => {
      list.push(`<li><strong>模拟外部能力 · ${esc(s.item)}：</strong>${esc(s.note)}</li>`);
    });
    (disc.omitted_interactive_demos || []).forEach((o) => {
      list.push(`<li><strong>未单开动态案例的分支 · ${esc(o.item)}：</strong>完整规范已收录于 ${esc(o.where_documented)}。</li>`);
    });
    list.push(
      `<li><strong>实战表现模块状态：</strong>${LIVE_CASE ? "本次编译已显式挂载 live-case.json，展示完整前后对比与 Shadow DOM 隔离渲染。" : "本次为默认省 Token 编译，未挂载实战包；需要时可追加 --case 重新编译。"}</li>`
    );
    document.getElementById("disclosureList").innerHTML = list.join("");

    const perms = IR.meta?.permissions || [];
    document.getElementById("permTags").innerHTML = perms.map((p) => `<span class="tag">${esc(p)}</span>`).join("");

    const files = IR.audit?.files || [];
    const totalTok = files.reduce((a, f) => a + (f.tokens || 0), 0) || 1;
    document.getElementById("anatomyList").innerHTML = files
      .map((f) => {
        const pct = Math.min(100, Math.round(((f.tokens || 0) / totalTok) * 100));
        return `
          <div>
            <div style="display:flex;justify-content:space-between;font-size:12px;gap:8px;">
              <span class="mono">${esc(f.path)}</span>
              <span style="color:var(--ink-3);">${esc(f.role)} · ${esc(f.tokens)} tok (${pct}%)</span>
            </div>
            <div class="token-bar-bg"><div class="token-bar-fill" style="width:${Math.max(4, pct)}%"></div></div>
          </div>
        `;
      })
      .join("");
  }

  // ---- Event Wiring ----
  function wireGlobalEvents() {
    document.querySelectorAll(".main-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".main-tab").forEach((t) => {
          t.classList.toggle("active", t === tab);
          t.setAttribute("aria-selected", String(t === tab));
        });
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === tab.dataset.tab));
      });
    });

    document.querySelectorAll(".subtab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".subtab-btn").forEach((b) => b.classList.toggle("active", b === btn));
        document.querySelectorAll(".subtab-panel").forEach((p) => p.classList.toggle("active", p.id === btn.dataset.subtab));
      });
    });

    document.getElementById("btnPlay").addEventListener("click", () => {
      if (state.isPlaying) {
        stopPlayback();
        state.isPlaying = false;
        syncStepVisuals(false);
      } else {
        const steps = resolveSteps(getScenario());
        if (state.stepIdx >= steps.length - 1) state.stepIdx = 0;
        state.isPlaying = true;
        syncStepVisuals(false);
        autoAdvance();
      }
    });
    document.getElementById("btnNext").addEventListener("click", () => {
      stopPlayback();
      state.isPlaying = false;
      const steps = resolveSteps(getScenario());
      if (state.stepIdx < steps.length - 1) {
        state.stepIdx++;
        syncStepVisuals(true);
      }
    });
    document.getElementById("btnPrev").addEventListener("click", () => {
      stopPlayback();
      state.isPlaying = false;
      if (state.stepIdx > 0) {
        state.stepIdx--;
        syncStepVisuals(false);
      }
    });
    document.getElementById("btnReplay").addEventListener("click", () => {
      stopPlayback();
      state.stepIdx = 0;
      state.isPlaying = true;
      syncStepVisuals(false);
      autoAdvance();
    });
    document.querySelectorAll(".speed-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.speedMs = Number(b.dataset.speed);
        document.querySelectorAll(".speed-btn").forEach((x) => x.classList.toggle("active", x === b));
      });
    });
    document.getElementById("btnAllSteps").addEventListener("click", () => {
      state.allStepsOpen = !state.allStepsOpen;
      syncStepVisuals(false);
    });
    document.getElementById("btnInspectCurNode").addEventListener("click", () => {
      const steps = resolveSteps(getScenario());
      const cur = steps[state.stepIdx];
      openDrawer(cur ? cur.node : LAYOUT.nodes?.[0]?.id);
    });

    document.getElementById("ruleSearchInput").addEventListener("input", (e) => {
      state.ruleQuery = e.target.value;
      renderRulesGrid();
    });
    document.getElementById("auditSearchInput")?.addEventListener("input", (e) => {
      state.auditQuery = e.target.value;
      renderAuditFindings();
    });

    document.getElementById("drawerClose").addEventListener("click", closeDrawer);
    document.getElementById("drawerBackdrop").addEventListener("click", closeDrawer);

    document.body.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-copy]");
      if (btn && btn.dataset.copy) copyText(btn.dataset.copy);
    });
  }

  window.addEventListener("load", () => {
    hydrateHeader();
    buildSvgCanvas();
    renderFlowStudio();
    renderOverview();
    renderRuleFilters();
    renderRulesGrid();
    renderLiveCaseTab();
    renderDisclosureAndAnatomy();
    wireGlobalEvents();
  });
})();
