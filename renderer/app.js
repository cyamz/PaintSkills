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
    gate: { badge: "判断", title: "判断节点：在这里决定走哪条路", color: "var(--accent)" },
    llm: { badge: "AI 思考", title: "由 AI 完成的步骤", color: "var(--accent)" },
    script: { badge: "脚本", title: "由脚本自动完成", color: "var(--ok)" },
    ref: { badge: "查资料", title: "查阅参考文件", color: "var(--accent)" },
    human: { badge: "人来定", title: "需要人来确认", color: "var(--accent-2)" },
    filter: { badge: "筛选", title: "过滤或筛选内容", color: "var(--accent)" },
    ext: { badge: "可选", title: "可选的外部能力", color: "var(--accent-2)" },
  };

  // Single source of truth: renderer/builtin-glossary.json, injected by the builder.
  const BUILTIN_GLOSSARY = DATA.builtinGlossary || [];
  let GLOSSARY = [];

  function escapeRegExp(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function termPattern(term) {
    const escaped = escapeRegExp(term);
    return /^[a-z0-9][a-z0-9 .+/#_-]*$/i.test(term)
      ? `(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`
      : escaped;
  }

  function buildGlossary() {
    const map = new Map();
    BUILTIN_GLOSSARY.forEach((g) => map.set(g.term.toLowerCase(), g));
    (IR.glossary || []).forEach((g) => {
      if (g && g.term && g.plain) map.set(String(g.term).toLowerCase(), { term: String(g.term), plain: String(g.plain) });
    });
    GLOSSARY = [...map.values()].sort((a, b) => b.term.length - a.term.length);
  }

  function annotate(text) {
    // IR 里的规则文本常常直接引用源文件的实体（&ldquo;、&nbsp;），
    // 读者要看的是字符本身和它的用途，不是这串字母，所以先把已知实体换成可读写法。
    const raw = decodeEntities(String(text ?? ""));
    if (!raw || !GLOSSARY.length) return esc(raw);
    const re = new RegExp(`(${GLOSSARY.map((g) => termPattern(g.term)).join("|")})`, "gi");
    const plainByLower = new Map(GLOSSARY.map((g) => [g.term.toLowerCase(), g.plain]));
    return raw
      .split(re)
      .map((part, idx) => {
        if (idx % 2 === 0) return esc(part);
        const plain = plainByLower.get(part.toLowerCase()) || "";
        return `<abbr class="term" title="${esc(plain)}">${esc(part)}</abbr>`;
      })
      .join("");
  }

  const ENTITY_HINTS = {
    "&ldquo;": "“", "&rdquo;": "”", "&lsquo;": "‘", "&rsquo;": "’",
    "&mdash;": "—", "&ndash;": "–", "&hellip;": "…",
    "&times;": "×", "&minus;": "−", "&copy;": "©", "&trade;": "™", "&reg;": "®",
    "&sect;": "§", "&para;": "¶",
  };

  function decodeEntities(text) {
    return text.replace(/&(ldquo|rdquo|lsquo|rsquo|mdash|ndash|hellip|times|minus|copy|trade|reg|sect|para|nbsp|thin sp?);/gi, (m) => {
      const key = m.toLowerCase().replace(/\s+/g, "");
      if (key === "&nbsp;") return "␠";
      if (key === "&thinsp;") return "␣";
      return ENTITY_HINTS[key] || m;
    });
  }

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
    caseView: "",
    realIdx: 0,
    realTag: "",
    realTab: "brief",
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
    closeDrawer();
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
        note: "这一步没有单独保存原文片段（编译时可以加 --snippets 补上）。",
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
    document.getElementById("glossaryDrawer").classList.remove("open");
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
    const currentTheme = document.documentElement.getAttribute("data-theme") || "paper";
    document.querySelectorAll("[data-theme-set]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.themeSet === currentTheme);
      btn.addEventListener("click", () => {
        document.documentElement.setAttribute("data-theme", btn.dataset.themeSet);
        document.querySelectorAll("[data-theme-set]").forEach((b) => b.classList.toggle("active", b === btn));
      });
    });

    const tabCaseCount = document.getElementById("tabCaseCount");
    if (tabCaseCount) {
      const n = realCaseList().length;
      tabCaseCount.textContent = n ? String(n) : "";
      tabCaseCount.classList.toggle("show", n > 0);
      tabCaseCount.title = n ? `${n} 个实际案例` : "";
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
            <title>${esc(n.label)}：${esc(km.title)}</title>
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
      .map((s) => `<button class="sc-pill ${s.id === state.scenarioId ? "active" : ""}" data-sc="${esc(s.id)}" title="这是示例剧本，不是真实执行记录">${esc(s.title)} <span class="sc-pill-note">示例</span></button>`)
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

  // ② 怎么运转 用的是 AI 写的示例剧本，不是真实执行记录；⑤ 哪些没验证 是 AI 自述。
  function renderFlowNote() {
    const host = document.getElementById("flowNote");
    if (!host) return;
    host.innerHTML = "这一步是<strong>示例剧本</strong>：节点和走向由 AI 依据源文件解读而来，<strong>不是真实执行记录</strong>；原文出处见每个节点标注的行号。";
    host.hidden = false;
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
        <div class="col-kicker"><span>03 / 你会得到什么</span><span class="tag tag-ok">${esc(out.badge || "代码 + 存证")}</span></div>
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
        ${envBadges ? `<div style="font-size:11.5px;color:var(--ink-2);margin-top:auto;padding-top:8px;border-top:1px dashed var(--border);">当前开关状态：${envBadges}</div>` : ""}
      `;
      col.querySelectorAll("[data-cmp]").forEach((b) => b.addEventListener("click", () => { state.previewCmp = b.dataset.cmp; renderOutputColumn(sc); }));
      col.querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", () => { state.previewStateIdx = Number(b.dataset.st); renderOutputColumn(sc); }));
      return;
    }

    if (kind === "report") {
      col.innerHTML = `
        <div class="col-kicker"><span>03 / 你会得到什么</span><span class="tag tag-accent">${esc(out.badge || "只读报告")}</span></div>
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
        <div class="col-kicker"><span>03 / 你会得到什么</span><span class="tag tag-ok">${esc(out.badge || "精准直改")}</span></div>
        <pre class="code-excerpt" style="font-size:11px;padding:10px;">${esc(out.diff || "")}</pre>
        <p style="font-size:12px;color:var(--ink-2);">${esc(out.summary || "")}</p>
      `;
      return;
    }

    // bypass / miss
    col.innerHTML = `
      <div class="col-kicker"><span>03 / 你会得到什么</span><span class="tag tag-danger">${esc(out.badge || "Skill 未触发")}</span></div>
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
    document.getElementById("curStepTag").textContent = `第 ${state.stepIdx + 1} 步`;
    document.getElementById("curStepTitle").innerHTML = annotate(cur.title);
    document.getElementById("curStepDesc").innerHTML = annotate(cur.detail);

    // Expandable timeline
    const tl = document.getElementById("timelineDrawer");
    tl.classList.toggle("open", state.allStepsOpen);
    document.getElementById("btnAllSteps").textContent = state.allStepsOpen ? `收起全部步骤 (${steps.length})` : `展开全部步骤 (${steps.length})`;
    tl.innerHTML = steps
      .map((s, idx) => `
        <button class="tl-item ${idx === state.stepIdx ? "active" : ""}" data-jump="${idx}">
          <strong style="font-size:12px;">${idx + 1}. ${annotate(s.title)}</strong>
          <span style="font-size:11.5px;color:var(--ink-2);">${annotate(s.detail)}</span>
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
    renderFlowNote();
    renderEnvToggles();

    document.getElementById("inActionTag").textContent = sc.action_tag || sc.outcome;
    document.getElementById("inPromptBubble").textContent = `「${sc.prompt || ""}」`;
    const scenarioNoteEl = document.getElementById("inScenarioNote");
    if (scenarioNoteEl) scenarioNoteEl.hidden = false;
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

  function renderGlossary() {
    buildGlossary();
    const btn = document.getElementById("glossaryBtn");
    const count = document.getElementById("glossaryCount");
    if (!GLOSSARY.length) {
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    count.textContent = String(GLOSSARY.length);
    document.getElementById("glossaryList").innerHTML = GLOSSARY
      .map((g) => `<div class="glossary-item"><dt>${esc(g.term)}</dt><dd>${esc(g.plain)}</dd></div>`)
      .join("");
  }

  function openGlossary() {
    closeDrawer();
    document.getElementById("glossaryDrawer").classList.add("open");
    document.getElementById("drawerBackdrop").classList.add("open");
  }

  // ---- Tab 2: Overview ----
  function toggleHidden(id, hidden) {
    const el = document.getElementById(id);
    if (el) el.hidden = hidden;
  }

  function renderSourceStrip() {
    const m = IR.meta || {};
    const host = document.getElementById("sourceStrip");
    const install = m.install || "";
    const links = [];
    if (m.url) links.push(`<a class="source-link" href="${esc(m.url)}" target="_blank" rel="noopener">skills.sh 页面 ↗</a>`);
    if (m.gh) links.push(`<a class="source-link" href="${esc(m.gh)}" target="_blank" rel="noopener">GitHub 仓库 ↗</a>`);
    links.push(`<a class="source-link" data-open-real-source href="#">看源文件原文 ↗</a>`);
    const badges = [];
    if (m.tier) badges.push(`<span class="tag tag-accent">${esc(m.tier)}</span>`);
    if (m.installs_text) badges.push(`<span class="tag">${esc(m.installs_text)} 次安装</span>`);
    (m.tags || []).forEach((t) => badges.push(`<span class="tag">${esc(t)}</span>`));
    (m.labels || []).forEach((t) => badges.push(`<span class="tag">${esc(t)}</span>`));
    // 说清本页的来历：读的是源文件，写出来的是 AI 的解读
    badges.unshift(`<span class="tag tag-warn">本页由 AI 依据源文件解读生成·非原文</span>`);

    if (!install && !links.length && !badges.length) {
      host.hidden = true;
      return;
    }
    host.hidden = false;
    host.innerHTML = `
      <div class="source-main">
        <div class="provenance-line">①–⑤ 五页都是 AI 读源技能文件后的改写，<strong>不是原文</strong>；③ 规则清单每条都标了源文件行号，可点开核对。</div>
        ${install ? `<div class="install-line"><span class="install-code">${esc(install)}</span><button class="btn" data-copy="${esc(install)}">复制安装命令</button></div>` : ""}
        ${links.length ? `<div class="source-links">${links.join("")}</div>` : ""}
      </div>
      ${badges.length ? `<div class="source-badges">${badges.join("")}</div>` : ""}
    `;
    const realLink = host.querySelector("[data-open-real-source]");
    if (realLink) {
      realLink.addEventListener("click", (ev) => {
        ev.preventDefault();
        const firstRef =
          IR.catalog?.[0]?.items?.find((it) => it.source_ref?.file)?.source_ref ||
          IR.flow?.nodes?.find((n) => n.source_ref?.file)?.source_ref ||
          null;
        openDrawer(firstRef || {
          file: IR.meta?.skill_file || "SKILL.md",
          title: "源技能文件",
        });
      });
    }
  }

  function renderOverview() {
    const ov = IR.overview || {};

    document.getElementById("ovLead").innerHTML = annotate(ov.lead || "");

    document.getElementById("ovWhatList").innerHTML = (ov.what_it_does || [])
      .map((item) => `<li><strong>${annotate(item.title)}：</strong>${annotate(item.body)}</li>`)
      .join("");

    const howList = ov.how_it_works || [];
    toggleHidden("ovHowWrap", !howList.length);
    document.getElementById("ovHowList").innerHTML = howList.map((h) => `<li>${annotate(h)}</li>`).join("");

    const whenList = ov.when_to_use || [];
    toggleHidden("ovWhenWrap", !whenList.length);
    document.getElementById("ovWhenList").innerHTML = whenList.map((w) => `<li>${annotate(w)}</li>`).join("");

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

    const deps = ov.deps || "";
    const depsEl = document.getElementById("ovDeps");
    depsEl.hidden = !deps;
    depsEl.innerHTML = annotate(deps);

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
      .map((d) => `<p style="font-size:13px;color:var(--ink-2);margin-top:5px;">${annotate(d)}</p>`)
      .join("");

    document.getElementById("ovLevers").innerHTML = (q.quality_levers || [])
      .map((lv) => `<li><strong>${annotate(lv.factor)}：</strong>${annotate(lv.impact)}</li>`)
      .join("");

    const notFor = ov.not_for || [];
    toggleHidden("ovNotForWrap", !notFor.length);
    document.getElementById("ovNotForList").innerHTML = notFor.map((w) => `<li>${annotate(w)}</li>`).join("");

    const quotes = ov.quotes || [];
    const quoteEl = document.getElementById("ovQuotes");
    quoteEl.hidden = !quotes.length;
    quoteEl.innerHTML = quotes.map((qt) => `<p>${annotate(qt)}</p>`).join("");

    renderSourceStrip();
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
            <span class="tag">${annotate(r.groupTitle)}</span>
          </div>
          <strong style="font-size:13.5px;">${annotate(r.title)}</strong>
          <p style="font-size:12.5px;color:var(--ink-2);">${annotate(r.summary)}</p>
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

  // ---- Tab 4: Real Case (imported from design examples) ----
  function injectCaseHeight(html, id) {
    const agent = `<script>(function(){function r(){try{parent.postMessage({__paintCaseHeight:Math.ceil(document.documentElement.scrollHeight),id:${JSON.stringify(id)}},"*")}catch(e){}}addEventListener("load",r);setTimeout(r,300);setTimeout(r,1200);try{new ResizeObserver(r).observe(document.body)}catch(e){}})()<\/script>`;
    return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, agent + "</body>") : html + agent;
  }

  function realCaseList() {
    if (Array.isArray(LIVE_CASE?.cases) && LIVE_CASE.cases.length) return LIVE_CASE.cases.filter(Boolean);
    return LIVE_CASE?.real ? [LIVE_CASE.real] : [];
  }

  function renderRealCase() {
    const host = document.getElementById("realCasePanel");
    const list = realCaseList();
    if (!list.length) {
      host.hidden = true;
      host.innerHTML = "";
      return;
    }
    host.hidden = false;
    const allTags = [...new Set(list.flatMap((c) => (Array.isArray(c.tags) ? c.tags : [])).filter((t) => typeof t === "string" && t.trim()))];
    if (state.realTag && !allTags.includes(state.realTag)) state.realTag = "";
    const shown = list.map((c, i) => i).filter((i) => !state.realTag || (list[i].tags || []).includes(state.realTag));
    if (!shown.includes(state.realIdx)) state.realIdx = shown[0] ?? 0;
    const real = list[state.realIdx];

    const prompts = real.prompts || [];
    const images = real.images || [];
    const files = real.files || [];
    const medium = real.medium || (real.html ? "html" : "image");
    const isHtml = medium === "html" && Boolean(real.html);
    // Optional extra embedded pages (process log, result shots...) split out of the artifact.
    const parts = Array.isArray(real.parts) ? real.parts.filter((p) => p && p.id && p.html) : [];

    // Long texts (basis quotes, limits, source) become small badges: hover to preview, click to pin below.
    const tags = [];
    (real.basis || []).forEach((b, i) => tags.push({ id: `basis-${i}`, label: `依据 ${i + 1}`, text: b }));
    if (real.limits) tags.push({ id: "limits", label: "⚠ 限制与偏差", text: real.limits, warn: true });
    const srcText = [real.source?.label, real.source?.snapshot_date].filter(Boolean).join(" · ");
    if (srcText) tags.push({ id: "source", label: "版本来源", text: srcText });

    const tools = [];
    if (isHtml) {
      tools.push(`<button class="btn" id="btnRealTall">↕ 加高（按内容撑开）</button>`);
      tools.push(`<button class="btn" id="btnRealOpen">↗ 新窗口打开</button>`);
      tools.push(`<button class="btn" id="btnRealCode">查看页面代码</button>`);
    }
    files.forEach((f) => tools.push(`<a class="btn" href="${esc(f.href)}" download>${esc(f.label)} 下载</a>`));

    const tab = (id, label) => `<button class="subtab-btn ${state.realTab === id ? "active" : ""}" data-rc-tab="${id}">${label}</button>`;
    const panel = (id, inner) => `<div class="rc-panel ${state.realTab === id ? "active" : ""}" data-rc-panel="${id}">${inner}</div>`;

    host.innerHTML = `
      <div class="real-case">
        ${allTags.length && list.length > 1 ? `<div class="sc-pills rc-tag-filter" id="rcTagFilter" role="group" aria-label="按标签筛选案例">
          <button class="sc-pill ${state.realTag === "" ? "active" : ""}" data-rc-filter="">全部</button>
          ${allTags.map((t) => `<button class="sc-pill ${state.realTag === t ? "active" : ""}" data-rc-filter="${esc(t)}">${esc(t)}</button>`).join("")}
        </div>` : ""}
        ${list.length > 1 ? `<div class="sc-pills rc-cases" id="rcCases">${shown
          .map((i) => `<button class="sc-pill ${i === state.realIdx ? "active" : ""}" data-rc-case="${i}">${esc(list[i].title || `案例 ${i + 1}`)}</button>`)
          .join("")}</div>` : ""}
        <div class="subtab-bar" role="tablist">
          ${tab("brief", "需求与依据")}
          ${tab("page", medium === "image" ? "实际图片" : "实际页面")}
          ${parts.map((p) => tab(`part:${p.id}`, p.label || "附页")).join("")}
          ${tab("notes", "过程与注意点")}
        </div>
        ${panel(
          "brief",
          `<p class="real-brief-text">${annotate(real.brief || "")}</p>
           ${tags.length ? `<div class="rc-tags">${tags
             .map((t) => `<button class="rc-tag ${t.warn ? "warn" : ""}" data-rc-tag="${t.id}" title="${esc(t.text)}">${esc(t.label)}</button>`)
             .join("")}</div>
           <div class="rc-detail" id="rcDetail" hidden></div>
           <p class="rc-hint">角标：鼠标悬浮可预览，点击后固定显示在下方。</p>` : ""}`
        )}
        ${panel(
          "page",
          `${tools.length ? `<div class="real-tools">${tools.join("")}</div>` : ""}
           <div id="rcMedia"></div>
           ${isHtml ? `<pre class="code-excerpt real-code" id="realCaseCode" hidden>${esc(real.html)}</pre>` : ""}`
        )}
        ${parts.map((p) => panel(`part:${p.id}`, `<div class="rc-part" id="rcPart-${esc(p.id)}"></div>`)).join("")}
        ${panel(
          "notes",
          `<div class="real-col"><h3>实际怎么做、有哪些偏差</h3><p class="real-notes">${annotate(real.notes || "无")}</p></div>
           ${real.limits ? `<div class="real-notice"><strong>限制与偏差：</strong>${annotate(real.limits)}</div>` : ""}
           ${prompts.length ? `<details class="prompt"><summary>提示词原文</summary><pre class="code-excerpt">${prompts.map(esc).join("\n\n")}</pre></details>` : ""}`
        )}
      </div>
    `;

    // The embedded page is mounted on first open only, so the default view stays light.
    const mountMedia = () => {
      const box = document.getElementById("rcMedia");
      if (!box || box.dataset.mounted) return;
      box.dataset.mounted = "1";
      if (isHtml) {
        const srcdoc = injectCaseHeight(String(real.html), "real");
        box.innerHTML = `<iframe class="real-frame" id="realCaseFrame" title="${esc(real.title || "真实案例")}" sandbox="allow-scripts allow-same-origin allow-popups allow-forms" srcdoc="${esc(srcdoc)}"></iframe>`;
      } else if (images.length) {
        box.innerHTML = `
          <div class="ex-gallery ${images.length === 1 ? "single" : ""}">
            ${images.map((src, i) => `
              <figure class="ex-figure">
                ${src
                  ? `<a href="${esc(src)}" target="_blank" rel="noopener"><img class="ex-img" src="${esc(src)}" alt="案例图片 ${i + 1}" loading="lazy" /></a>`
                  : `<div class="ex-img ph">第 ${i + 1} 张 · 图片待生成</div>`}
                ${prompts[i] ? `<details class="prompt"><summary>第 ${i + 1} 张的提示词原文</summary><pre class="code-excerpt">${esc(prompts[i])}</pre></details>` : ""}
              </figure>
            `).join("")}
          </div>`;
      }
    };
    if (state.realTab === "page") mountMedia();
    const mountPart = (id) => {
      const box = document.getElementById(`rcPart-${id}`);
      const p = parts.find((x) => x.id === id);
      if (!box || !p || box.dataset.mounted) return;
      box.dataset.mounted = "1";
      const srcdoc = injectCaseHeight(String(p.html), `part-${id}`);
      box.innerHTML = `<iframe class="real-frame" title="${esc(p.label || "附页")}" sandbox="allow-scripts allow-same-origin allow-popups allow-forms" srcdoc="${esc(srcdoc)}"></iframe>`;
    };
    if (state.realTab.startsWith("part:")) mountPart(state.realTab.slice(5));

    host.querySelectorAll("[data-rc-tab]").forEach((b) => {
      b.addEventListener("click", () => {
        state.realTab = b.dataset.rcTab;
        host.querySelectorAll("[data-rc-tab]").forEach((x) => x.classList.toggle("active", x === b));
        host.querySelectorAll("[data-rc-panel]").forEach((p) => p.classList.toggle("active", p.dataset.rcPanel === state.realTab));
        if (state.realTab === "page") mountMedia();
        if (state.realTab.startsWith("part:")) mountPart(state.realTab.slice(5));
      });
    });
    host.querySelectorAll("[data-rc-tag]").forEach((b) => {
      b.addEventListener("click", () => {
        const detail = document.getElementById("rcDetail");
        const t = tags.find((x) => x.id === b.dataset.rcTag);
        if (!t || !detail) return;
        const pin = b.classList.toggle("active");
        host.querySelectorAll("[data-rc-tag]").forEach((x) => { if (x !== b) x.classList.remove("active"); });
        detail.hidden = !pin;
        detail.innerHTML = pin ? `<strong>${esc(t.label)}</strong><br>${annotate(t.text)}` : "";
      });
    });
    host.querySelectorAll("[data-rc-case]").forEach((b) => {
      b.addEventListener("click", () => {
        state.realIdx = Number(b.dataset.rcCase);
        state.realTab = "brief";
        renderRealCase();
      });
    });
    host.querySelectorAll("[data-rc-filter]").forEach((b) => {
      b.addEventListener("click", () => {
        state.realTag = b.dataset.rcFilter;
        state.realIdx = 0;
        state.realTab = "brief";
        renderRealCase();
      });
    });

    if (isHtml) {
      document.getElementById("btnRealTall")?.addEventListener("click", (e) => {
        const f = document.getElementById("realCaseFrame");
        if (!f) return;
        const tall = f.classList.toggle("tall");
        if (!tall) f.style.height = "";
        e.currentTarget.textContent = tall ? "↕ 复原高度" : "↕ 加高（按内容撑开）";
      });
      document.getElementById("btnRealOpen")?.addEventListener("click", () => {
        const blob = new Blob([real.html], { type: "text/html" });
        const url = URL.createObjectURL(blob);
        window.open(url, "_blank");
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      });
      document.getElementById("btnRealCode")?.addEventListener("click", (e) => {
        const pre = document.getElementById("realCaseCode");
        if (!pre) return;
        pre.hidden = !pre.hidden;
        e.currentTarget.textContent = pre.hidden ? "查看页面代码" : "收起代码";
      });
    }
  }

  function applyCaseView() {
    const realHost = document.getElementById("realCasePanel");
    const auditHost = document.getElementById("auditCasePanel");
    if (!realHost || !auditHost) return;
    const hasReal = realCaseList().length > 0;
    const hasAudit = Boolean(LIVE_CASE?.subtabs?.before && LIVE_CASE?.subtabs?.after);
    realHost.hidden = !hasReal || state.caseView !== "real";
    auditHost.hidden = !hasAudit || state.caseView !== "audit";
    document.querySelectorAll("[data-case-view]").forEach((b) => {
      b.classList.toggle("active", b.dataset.caseView === state.caseView);
    });
  }

  function renderCaseViewSwitch(views) {
    const wrap = document.getElementById("caseViewSwitch");
    if (views.length <= 1) {
      wrap.hidden = true;
      wrap.innerHTML = "";
      return;
    }
    wrap.hidden = false;
    wrap.innerHTML = views
      .map((v) => `<button class="sc-pill ${v.id === state.caseView ? "active" : ""}" data-case-view="${v.id}">${esc(v.label)}</button>`)
      .join("");
    wrap.querySelectorAll("[data-case-view]").forEach((b) => {
      b.addEventListener("click", () => {
        state.caseView = b.dataset.caseView;
        applyCaseView();
      });
    });
  }

  // ---- Tab 5: Imported SKILL.md original text ----
  function renderDocBox() {
    const box = document.getElementById("docBox");
    const doc = IR.doc;
    if (!doc || !doc.html) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const meta = [doc.title, doc.fetched_at ? `抓取于 ${String(doc.fetched_at).slice(0, 10)}` : ""]
      .filter(Boolean)
      .join(" · ");
    document.getElementById("docSummary").innerHTML = `SKILL.md 原文（给 AI 看的说明书） <span>${esc(meta)}</span>`;
    document.getElementById("docHtml").innerHTML = doc.html;
  }

  function renderFooter() {
    const m = IR.meta || {};
    const b = DATA.buildMeta || {};
    const bits = [];
    bits.push(`${m.name || "Skill"}${m.slug ? ` · ${m.slug}` : ""}`);
    const THEME_NAMES = { paper: "暖纸期刊", archify: "深空夜航", blueprint: "工程蓝图", swiss: "瑞士极简" };
    bits.push(`由 PaintSkills 生成 · ${THEME_NAMES[b.theme] || b.theme || ""} 主题`);
    if (m.source) bits.push("数据来自技能目录");
    if (m.snapshot_date) bits.push(`内容更新于 ${m.snapshot_date}`);
    document.getElementById("pageFoot").innerHTML = bits.map((x) => `<span>${esc(x)}</span>`).join("");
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
            <strong style="font-size:14px;">${annotate(f.title)}</strong>
            <span style="font-size:11.5px;color:var(--ink-3);margin-left:auto;">位置：${esc(f.location)}</span>
          </div>
          <div class="finding-grid">
            <div><strong>证据：</strong>${annotate(f.evidence)}<br/><strong>影响：</strong>${annotate(f.impact)}</div>
            <div><strong>依据：</strong>${annotate(f.basis)}<br/><strong>最小修正：</strong>${annotate(f.fix)}</div>
          </div>
        </article>
      `)
      .join("") || `<p style="color:var(--ink-3);">无匹配问题条目。</p>`;
  }

  function renderLiveCaseTab() {
    const onPanel = document.getElementById("caseOnPanel");
    const offBanner = document.getElementById("caseOffBanner");

    if (!LIVE_CASE) {
      if (offBanner) offBanner.hidden = false;
      onPanel.style.display = "none";
      document.getElementById("realCasePanel").hidden = true;
      document.getElementById("caseViewSwitch").hidden = true;
      document.getElementById("auditCasePanel").hidden = true;
      return;
    }

    // Attached live-case: populate everything
    if (offBanner) offBanner.hidden = true;
    onPanel.style.display = "block";

    // Host mount point (W2 contract): when the case-stage module is present it owns this tab.
    if (window.PaintCaseStage && typeof window.PaintCaseStage.mount === "function") {
      window.PaintCaseStage.mount(onPanel, LIVE_CASE, makeModuleCtx());
      return;
    }

    // Say out loud that the only real material here is the attached case.
    const modeLine = document.getElementById("caseModeLine");
    if (modeLine) {
      const n = realCaseList().length;
      modeLine.textContent = n
        ? `本页含 ${n} 个真实案例；其余内容（剧本、步骤）是 AI 依据源文件写的示例，不是真实执行记录。`
        : "本页没有真实案例：下面的剧本、步骤和产出都是 AI 写的示例，不是真实执行记录。";
    }

    document.getElementById("caseTitle").textContent = LIVE_CASE.title || "实战表现";
    document.getElementById("caseLead").textContent = LIVE_CASE.lead || "";
    const countBadge = document.getElementById("caseCountBadge");
    if (countBadge) {
      const n = realCaseList().length;
      countBadge.hidden = !n;
      countBadge.textContent = `共 ${n} 个案例`;
    }
    document.getElementById("caseMetaGrid").innerHTML = (LIVE_CASE.meta_cards || [])
      .map((m) => `
        <div class="card case-meta-box">
          <div style="font-size:11px;color:var(--ink-3);margin-bottom:2px;">${esc(m.label)}</div>
          <div style="font-size:12.5px;font-weight:600;">${esc(m.value)}</div>
        </div>
      `)
      .join("");

    const realList = realCaseList();
    const hasAudit = Boolean(LIVE_CASE.subtabs?.before && LIVE_CASE.subtabs?.after);
    const views = [];
    if (realList.length) views.push({ id: "real", label: "真实案例" });
    if (hasAudit) views.push({ id: "audit", label: "改造前后对比" });
    state.caseView = views.some((v) => v.id === state.caseView) ? state.caseView : (views[0]?.id || "");
    renderRealCase();
    renderCaseViewSwitch(views);
    applyCaseView();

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

  }

  // ---- Host mount points for optional modules (W2: case-stage.js / presets.js) ----
  // The builder injects module scripts before app.js when they exist on disk; when they
  // don't, everything below degrades to the exact previous rendering.
  function makeModuleCtx() {
    return {
      ir: IR,
      navigate(tabId, caseId) {
        // Reuse the .main-tab click wiring instead of duplicating tab-switch logic.
        const tabBtn = document.querySelector(`.main-tab[data-tab="${tabId}"]`);
        if (tabBtn) tabBtn.click();
        if (caseId) window.location.hash = `#case=${caseId}`;
      },
    };
  }

  function renderPresetsTab() {
    const btn = document.querySelector('.main-tab[data-tab="tab-presets"]');
    const panel = document.getElementById("tab-presets");
    const host = document.getElementById("presetsHost");
    if (!btn || !panel || !host) return;
    if (!IR.presets?.items?.length) {
      btn.hidden = true;
      panel.hidden = true;
      return;
    }
    const n = IR.presets.items.length;
    btn.hidden = false;
    panel.hidden = false;
    // Same badge convention as tabCaseCount in hydrateHeader: textContent + .show toggle.
    const badge = document.getElementById("tabPresetsCount");
    if (badge) {
      badge.textContent = String(n);
      badge.classList.toggle("show", n > 0);
      badge.title = `${n} 个模板`;
    }
    // Update the button's leading text node (the label) without touching the badge span.
    if (btn.firstChild && btn.firstChild.nodeType === Node.TEXT_NODE) {
      btn.firstChild.nodeValue = `${IR.presets.tab_label || "模板图鉴"} `;
    }
    if (window.PaintPresets && typeof window.PaintPresets.mount === "function") {
      window.PaintPresets.mount(host, IR.presets, makeModuleCtx());
    } else {
      host.innerHTML = IR.presets.items
        .map((p) => `<div style="padding:7px 0;border-bottom:1px dashed var(--border);font-size:12.5px;"><strong>${esc(p?.name)}</strong> — ${esc(p?.summary)}</div>`)
        .join("");
    }
  }

  // ---- Tab 5: Disclosure & Anatomy ----
  function renderDisclosureAndAnatomy() {
    const disc = IR.disclosure || {};
    const list = [];
    (disc.simulated_capabilities || []).forEach((s) => {
      list.push(`<li><strong>模拟的外部能力 · ${annotate(s.item)}：</strong>${annotate(s.note)}</li>`);
    });
    (disc.omitted_interactive_demos || []).forEach((o) => {
      list.push(`<li><strong>没有单独演示的分支 · ${annotate(o.item)}：</strong>完整说明已收录于 ${annotate(o.where_documented)}。</li>`);
    });
    list.push(
      `<li><strong>实际效果模块状态：</strong>${LIVE_CASE ? "本次编译已显式挂载 live-case.json，展示完整前后对比与 Shadow DOM 隔离渲染。" : "本次为默认省 Token 编译，未挂载实战包；需要时可追加 --case 重新编译。"}</li>`
    );
    if (disc.imported_from) {
      list.push(
        `<li><strong>数据来源 · ${annotate(disc.imported_from.source)}：</strong>${annotate(disc.imported_from.note || "")}</li>`
      );
    }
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

    // Audit-view subtabs only. The real-case view ([data-rc-tab]) wires its own local
    // switching inside renderRealCase; keeping the scopes apart stops cross-talk.
    document.querySelectorAll("#auditCasePanel .subtab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#auditCasePanel .subtab-btn").forEach((b) => b.classList.toggle("active", b === btn));
        document.querySelectorAll("#auditCasePanel .subtab-panel").forEach((p) => p.classList.toggle("active", p.id === btn.dataset.subtab));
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
    document.getElementById("glossaryBtn")?.addEventListener("click", openGlossary);
    document.getElementById("glossaryClose")?.addEventListener("click", closeDrawer);
    document.getElementById("drawerBackdrop").addEventListener("click", closeDrawer);

    document.body.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-copy]");
      if (btn && btn.dataset.copy) copyText(btn.dataset.copy);
    });

    // Embedded pages report their height; it is applied only in "tall" mode, otherwise the
    // frame stays at the capped CSS height and scrolls inside.
    window.addEventListener("message", (e) => {
      const d = e.data;
      if (!d || !d.__paintCaseHeight) return;
      const frame = [...document.querySelectorAll("iframe.real-frame")].find((f) => f.contentWindow === e.source);
      if (!frame || !frame.classList.contains("tall")) return;
      const h = Math.max(480, Math.min(12000, Number(d.__paintCaseHeight) || 720));
      frame.style.height = `${h}px`;
    });
  }

  window.addEventListener("load", () => {
    renderGlossary();
    hydrateHeader();
    buildSvgCanvas();
    renderFlowStudio();
    renderOverview();
    renderRuleFilters();
    renderRulesGrid();
    renderLiveCaseTab();
    renderPresetsTab();
    renderDisclosureAndAnatomy();
    renderDocBox();
    renderFooter();
    wireGlobalEvents();
  });
})();
