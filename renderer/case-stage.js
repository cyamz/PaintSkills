/* ==========================================================================
   PaintSkills Case Stage — the unified live-case stage (W2 · T2.2)
   --------------------------------------------------------------------------
   The reader opens "实际效果" and the FIRST thing on screen is the real
   outcome. Everything about how it was made sits one click away (evidence
   panel below the stage, process pages in a drawer) and never in front of it.

   Classic script (no ES module) so a page opens from file://. Registers
     window.PaintCaseStage = { normalizeCases(liveCase), mount(host, liveCase, ctx), …pure helpers }
   normalizeCases turns v1.0 data (real / subtabs) into v1.1 cases[]; mount owns
   host.innerHTML and never touches DOM outside host. ctx = { ir, navigate }.
   ========================================================================== */
(function () {
  "use strict";

  var KIND_LABEL = {
    before_after: "改造前后",
    artifact: "实际成品",
    multi_variant: "同题多风格",
    critique_report: "评审诊断",
    dialogue_trace: "访谈演进",
    terminal_trace: "工具执行",
  };
  var VIEWPORTS = { desktop: 1280, tablet: 800, mobile: 390 };
  var VIEWPORT_H = { desktop: 640, tablet: 720, mobile: 720, auto: 640 };
  var SEVERITIES = ["P0", "P1", "P2", "P3"];
  var PBD_LABEL = { need: "用户需求", skill: "Skill 注入", ref: "参考", negative: "排除" };
  var MAX_SRC = 400000;

  // ---- small helpers -------------------------------------------------------
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (ch) {
      return ch === "&" ? "&amp;" : ch === "<" ? "&lt;" : ch === ">" ? "&gt;" : "&quot;";
    });
  }
  function text(v) {
    return v == null ? "" : typeof v === "string" ? v : String(v);
  }
  function list(v) {
    return Array.isArray(v) ? v.filter(function (x) { return x != null; }) : [];
  }
  function strList(v) {
    return list(v).map(text).filter(function (s) { return s.trim(); });
  }
  function norm(s) {
    return text(s).replace(/\s+/g, " ").trim();
  }
  function uniq(arr) {
    var out = [];
    arr.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
    return out;
  }
  // The case the URL names: "#case=<id>", also as a second parameter ("#tab=case&case=<id>").
  function hashCase() {
    var m = /[#&]case=([^&]+)/.exec(window.location.hash || "");
    if (!m) return "";
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
  }
  // Every stage that is still in the document, served by ONE set of window listeners: a host may
  // mount again after re-rendering its page. Stages whose root left the document are dropped and
  // their observer disconnected. Height messages carry the stage's own random id — the frames are
  // opaque-origin, so e.source is not a reliable way to tell them apart.
  var live = [];
  var wired = false;
  function pruneLive() {
    for (var i = live.length; i--;) {
      if (live[i].root.isConnected) continue;
      if (live[i].ro) live[i].ro.disconnect();
      live.splice(i, 1);
    }
  }
  function wireWindow() {
    if (wired) return;
    wired = true;
    window.addEventListener("message", function (e) {
      var d = e.data;
      if (!d || typeof d !== "object" || !d.__paintCaseHeight) return;
      var h = Number(d.__paintCaseHeight);
      if (!isFinite(h) || h <= 0) return;
      pruneLive();
      for (var i = 0; i < live.length; i++) {
        if (live[i].wantsHeight() && String(d.id || "").indexOf(live[i].heightId + ":") === 0) live[i].fit(h);
      }
    });
    // Every stage still in the document hears the id; one that does not know it stays put. A host
    // mounts a single stage — if two were alive they would both follow the hash, which is this
    // contract, not cross-talk.
    window.addEventListener("hashchange", function () {
      var id = hashCase();
      if (!id) return;
      pruneLive();
      for (var i = 0; i < live.length; i++) live[i].show(id);
    });
  }
  function num(v) {
    if (typeof v === "number") return isFinite(v) ? v : null;
    if (typeof v !== "string" || !v.trim()) return null;
    var n = Number(v.replace(/[%,\s]/g, ""));
    return isFinite(n) ? n : null;
  }
  // Second lock in front of every src / href that comes from the data (G6 is the first).
  // Browsers ignore tabs and newlines inside URLs, so "java\tscript:" IS javascript: to them.
  // Refused outright rather than cleaned ("fail closed": nothing is repaired): a control
  // character; anything that starts with a slash or a backslash — the URL parser reads "\" as
  // "/", so "\/\/host", "/\/host" and "\\host" all become "//host", a foreign host (a
  // root-relative path has no business in a page that opens from file:// either; G6 asks for
  // the same); and any scheme other than the link schemes.
  var URL_CTRL = /[\u0000-\u001f\u007f]/;
  function safeUrl(u) {
    var s = text(u).trim();
    var c0 = s.charAt(0);
    if (!s || URL_CTRL.test(s) || c0 === "/" || c0 === "\\") return "";
    var m = /^([a-z][a-z0-9+.-]*):/i.exec(s);
    if (!m) return s;
    var scheme = m[1].toLowerCase();
    return scheme === "http" || scheme === "https" || scheme === "mailto" ? s : "";
  }
  // Pictures may additionally be a data:image/ URL (R-R): as an <img> source an SVG never runs
  // scripts and never fetches anything. Frames and links never take it.
  function safePic(u) {
    var s = text(u).trim();
    return /^data:image\//i.test(s) && !URL_CTRL.test(s) ? s : safeUrl(s);
  }
  function baseName(u) {
    var m = /([^\/\\#?]+)(?:[?#].*)?$/.exec(text(u));
    return m ? m[1] : text(u);
  }
  function sevOf(v) {
    var s = text(v).toUpperCase();
    if (SEVERITIES.indexOf(s) >= 0) return s;
    if (s === "HIGH" || s === "严重") return "P1";
    if (s === "MEDIUM" || s === "MID" || s === "中等") return "P2";
    return "P2";
  }
  // Offset of the LAST closing body tag, matched on the original string: lower-casing first
  // would move the index whenever a letter changes length when lower-cased.
  function lastCloseBody(html) {
    var re = /<\/body(?=[\s>\/])/gi, m, at = -1;
    while ((m = re.exec(html))) at = m.index;
    return at;
  }
  function injectHeightAgent(html, id) {
    // The agent only reports the document height; it is injected into srcdoc frames
    // so "fit to content" can size the device. Assembled in two pieces so the module never
    // holds a literal script tag (and the closing tag is written <\/script> on purpose).
    var agent = "<scr" + "ipt>(function(){function r(){try{parent.postMessage({__paintCaseHeight:Math.ceil(document.documentElement.scrollHeight),id:" +
      JSON.stringify(id) + '},"*")}catch(e){}}addEventListener("load",r);setTimeout(r,300);setTimeout(r,1200);try{new ResizeObserver(r).observe(document.body)}catch(e){}})()<\/script>';
    // Insert before the LAST </body>: an artifact's own scripts may hold that literal in a string.
    var at = lastCloseBody(html);
    if (at < 0) at = html.length;
    return html.slice(0, at) + agent + html.slice(at);
  }
  var withHeightAgent = injectHeightAgent;
  // How a metric row changed: { cls, word, up } or null when the numbers do not differ.
  // Without `better` the direction says nothing about quality, so it only says "changed".
  function deltaKind(r) {
    var b = num(r.before), a = num(r.after);
    if (b === null || a === null || a === b) return null;
    var up = a > b;
    var improved = r.better === "higher" ? up : r.better === "lower" ? !up : null;
    return { up: up, improved: improved, cls: improved === null ? "is-neut" : improved ? "is-ok" : "is-bad", word: improved === null ? "变化" : improved ? "更好" : "变差" };
  }

  // ---- normalizeCases ------------------------------------------------------
  function uniqueId(wanted, fallback, used) {
    var base = norm(wanted) || fallback;
    var id = base;
    var n = 2;
    while (used[id]) id = base + "-" + n++;
    used[id] = 1;
    return id;
  }

  // v1.0 real case -> v1.1 artifact case
  function fromReal(real, idx, used) {
    var medium = real.medium || (real.html || real.html_src ? "html" : list(real.images).length ? "image" : "html");
    var art = { medium: medium };
    ["html", "html_src", "images", "video", "slides", "files", "default_viewport"].forEach(function (k) {
      if (real[k] != null) art[k] = real[k];
    });
    var prompts = strList(real.prompts);
    if (prompts.length && medium === "image") art.image_prompts = prompts; // legacy per-image prompt line
    var c = { id: uniqueId(real.id, "real-" + (idx + 1), used), kind: "artifact", title: text(real.title) || "真实案例", brief: text(real.brief), artifact: art };
    ["tags", "basis", "notes", "limits", "source"].forEach(function (k) {
      if (real[k] != null) c[k] = real[k];
    });
    if (prompts.length) c.prompts = prompts;
    var parts = list(real.parts).map(function (p, i) {
      var o = { id: text(p && p.id) || "part-" + (i + 1), label: text(p && p.label) || "附页 " + (i + 1) };
      if (p && p.html != null) o.html = p.html;
      if (p && p.html_src != null) o.html_src = p.html_src;
      return o;
    });
    if (parts.length) c.process_parts = parts;
    return c;
  }

  // v1.0 subtabs -> v1.1 before_after case
  function fromSubtabs(sub, lc, used) {
    var before = sub.before || {};
    var after = sub.after || {};
    var findings = list(sub.findings).map(function (f, i) {
      var o = { id: text(f.id) || "f" + (f.no != null ? f.no : i + 1), severity: sevOf(f.priority != null ? f.priority : f.severity), title: text(f.title) || "问题 " + (i + 1) };
      var bits = [];
      if (text(f.location)) bits.push("位置：" + text(f.location));
      if (text(f.evidence)) bits.push("证据：" + text(f.evidence));
      if (bits.length) o.note = bits.join("　");
      if (f.fix != null) o.fix = text(f.fix);
      if (f.no != null) o.no = f.no;
      return o;
    });
    var baseline = { label: "无 Skill 默认输出" };
    if (before.isolated_html != null) { baseline.isolated_css = text(before.isolated_css); baseline.isolated_html = before.isolated_html; }
    ["html_src", "image"].forEach(function (k) { if (before[k] != null) baseline[k] = before[k]; });
    if (Array.isArray(before.markers)) {
      // v1.0 markers are { no, finding_id }; v1.1 reads `finding`. Map, keep the geometry.
      baseline.markers = list(before.markers).filter(function (m) { return m && typeof m === "object"; }).map(function (m) {
        var o = {};
        ["x", "y", "selector"].forEach(function (k) { if (m[k] != null) o[k] = m[k]; });
        if (m.no != null) o.no = m.no;
        var fid = m.finding_id != null ? m.finding_id : m.finding;
        if (fid != null) o.finding = fid;
        return o;
      });
    }
    if (before.caption != null) baseline.caption = before.caption;
    var artifact = { medium: "html" };
    if (after.isolated_html != null) { artifact.isolated_css = text(after.isolated_css); artifact.isolated_html = after.isolated_html; }
    ["html", "html_src", "images"].forEach(function (k) { if (after[k] != null) artifact[k] = after[k]; });

    var c = { id: uniqueId("before-after", "before-after", used), kind: "before_after", title: "改造前后对比", brief: norm(lc.title) || norm(before.caption), baseline: baseline, artifact: artifact };
    if (findings.length) c.findings = findings;
    var metrics = list(after.metrics_table);
    if (metrics.length) {
      c.metrics_table = metrics.map(function (m) {
        var row = { metric: m.metric, before: m.before, after: m.after };
        ["better", "target", "how"].forEach(function (k) { if (m[k] != null) row[k] = m[k]; });
        return row;
      });
    }
    var ho = sub.handoff || {};
    if (strList(ho.verified).length) c.basis = strList(ho.verified);
    var notes = [];
    if (norm(lc.lead)) notes.push(norm(lc.lead));
    strList(ho.changed).forEach(function (x) { notes.push("· " + x); });
    if (notes.length) c.notes = notes.join("\n");
    if (strList(ho.limitations).length) c.limits = strList(ho.limitations).join("；");
    return c;
  }

  // Pure: never mutates liveCase. Returns v1.1-shaped cases (real cases first, then subtabs).
  function normalizeCases(liveCase) {
    if (!liveCase || typeof liveCase !== "object") return [];
    var raw = Array.isArray(liveCase.cases) ? list(liveCase.cases) : [];
    var unified = [];
    var legacy = [];
    raw.forEach(function (c) {
      if (!c || typeof c !== "object") return;
      if (typeof c.kind === "string") unified.push(c); else legacy.push(c);
    });
    if (!legacy.length && liveCase.real && typeof liveCase.real === "object") legacy.push(liveCase.real);
    var used = {};
    var out = legacy.map(function (real, i) { return fromReal(real, i, used); });
    if (liveCase.subtabs && typeof liveCase.subtabs === "object" && (liveCase.subtabs.before || liveCase.subtabs.after)) {
      out.push(fromSubtabs(liveCase.subtabs, liveCase, used));
    }
    unified.forEach(function (c) {
      var o = {};
      Object.keys(c).forEach(function (k) { o[k] = c[k]; });
      o.id = uniqueId(c.id, "case", used);
      o.kind = KIND_LABEL[c.kind] ? c.kind : "artifact";
      out.push(o);
    });
    return out;
  }

  // ---- mount ----------------------------------------------------------------
  function mount(host, liveCase, ctx) {
    if (!host) return { show: function () { return false; } };
    var ir = (ctx && ctx.ir) || {};
    var lc = liveCase && typeof liveCase === "object" ? liveCase : {};
    var cases = normalizeCases(lc);

    // nav items: one per case; multi_variant cases that share a brief become one item
    var nav = [];
    var groups = {};
    cases.forEach(function (c, i) {
      if (c.kind === "multi_variant") {
        var key = norm(c.brief) || "#" + i;
        if (groups[key]) { groups[key].ids.push(i); return; }
        groups[key] = { ids: [i] };
        nav.push(groups[key]);
        return;
      }
      nav.push({ ids: [i] });
    });

    var unified = Array.isArray(lc.cases) && lc.cases.some(function (c) { return c && typeof c.kind === "string"; });
    var pageLevel = unified || (!lc.subtabs && !lc.real);

    var S = {
      cases: cases, nav: nav, navIndex: 0, tag: "", subtab: "result",
      mode: "side", tall: false, vp: "desktop", fit: false, fitH: 0,
      bg: "checker", zoom: 100, finding: "", sev: "all", turn: 0, slide: 0, part: 0,
      lb: null,
      shadowReg: [], replayTimers: [],
      heightId: "cs-" + Math.random().toString(36).slice(2, 8),
    };

    host.innerHTML =
      '<div class="cs-root" data-cs-root>' +
        '<header class="cs-bar">' +
          '<div class="cs-bar-main">' +
            '<div class="cs-bar-text">' +
              '<h2 class="cs-title">' + esc((pageLevel ? text(lc.title) : "") || "实战表现") + '</h2>' +
            '</div>' +
            '<div class="cs-bar-actions">' +
              '<span class="cs-count" data-cs-count></span>' +
            '</div>' +
          '</div>' +
          '<div class="cs-bar-nav" data-cs-nav-row hidden>' +
            '<div class="cs-pills" data-cs-tags hidden></div>' +
            '<div class="cs-pills" data-cs-nav></div>' +
          '</div>' +
        '</header>' +
        '<button class="cs-hero" data-cs-hero data-cs-act="hero" hidden></button>' +
        '<section class="cs-stage" data-cs-stage></section>' +
        '<p class="cs-foot" data-cs-foot></p>' +
        '<dialog class="cs-dialog is-drawer" data-cs-drawer aria-label="执行过程页"></dialog>' +
        '<dialog class="cs-dialog" data-cs-zoom aria-label="查看大图"></dialog>' +
      '</div>';

    var root = host.querySelector("[data-cs-root]");
    var stage = root.querySelector("[data-cs-stage]");
    var navRow = root.querySelector("[data-cs-nav-row]");
    var tagsEl = root.querySelector("[data-cs-tags]");
    var navEl = root.querySelector("[data-cs-nav]");
    var countEl = root.querySelector("[data-cs-count]");
    var heroEl = root.querySelector("[data-cs-hero]");
    var footEl = root.querySelector("[data-cs-foot]");
    var drawer = root.querySelector("[data-cs-drawer]");
    var zoomDlg = root.querySelector("[data-cs-zoom]");

    function cur() {
      var item = S.nav[S.navIndex] || { ids: [] };
      return S.cases[item.ids[0]] || {};
    }
    function presetName(id) {
      if (!id) return "";
      var items = Array.isArray(ir.presets && ir.presets.items) ? ir.presets.items : [];
      var hit = items.filter(function (p) { return p && p.id === id; })[0];
      return hit ? (text(hit.name) || text(id)) : text(id);
    }
    function findingsOf(c) { return list(c.findings).filter(function (f) { return f && typeof f === "object"; }); }
    function filesOf(a) {
      return list(a && a.files).map(function (f) {
        if (typeof f === "string") return { href: safeUrl(f), label: baseName(f) };
        if (f && typeof f === "object") return { href: safeUrl(f.href), label: text(f.label) || baseName(text(f.href)) };
        return null;
      }).filter(function (f) { return f && f.href; });
    }
    function hasVisual(v) {
      return Boolean(v && (typeof v.isolated_html === "string" || safeUrl(v.html_src) || (typeof v.html === "string" && v.html.trim()) || safePic(v.image) || list(v.images).length));
    }
    function processPartsOf(c) {
      return list(c && c.process_parts).filter(function (p) { return p && (p.html || safeUrl(p.html_src)); });
    }
    function hasContext(c) {
      return Boolean(
        text(c && c.brief) ||
        (pageLevel && text(lc.lead)) ||
        strList(c && c.prompts).length ||
        list(c && c.prompt_breakdown).filter(function (r) { return r && text(r.text); }).length ||
        list(c && c.metrics_table).filter(function (r) { return r && typeof r === "object"; }).length ||
        list(lc.meta_cards).filter(function (m) { return m && typeof m === "object"; }).length ||
        (text(lc.direction_choice) && lc.direction_choice !== "default")
      );
    }
    function hasProcess(c) {
      return Boolean(
        strList(c && c.basis).length ||
        text(c && c.notes) ||
        text(c && c.limits) ||
        (c && c.source && (text(c.source.label) || text(c.source.snapshot_date))) ||
        processPartsOf(c).length
      );
    }

    // One visual box for any of the supported shapes (isolated snippet, page, picture).
    function visual(view, o) {
      var v = view && typeof view === "object" ? view : {};
      o = o || {};
      var cls = o.cls ? " " + o.cls : "";
      var label = o.label || "成品";
      if (typeof v.isolated_html === "string") {
        S.shadowReg.push({ css: text(v.isolated_css), html: v.isolated_html });
        return '<div class="cs-sandbox' + cls + '" data-cs-shadow="' + (S.shadowReg.length - 1) + '"></div>';
      }
      var src = safeUrl(v.html_src);
      if (src) return '<iframe class="cs-frame' + cls + '" src="' + esc(src) + '" sandbox="allow-scripts" loading="lazy" title="' + esc(label) + '"></iframe>';
      if (typeof v.html === "string" && v.html.trim()) {
        return '<iframe class="cs-frame' + cls + '" sandbox="allow-scripts" srcdoc="' + esc(withHeightAgent(v.html, S.heightId + ":" + (o.key || "page"))) + '" title="' + esc(label) + '"></iframe>';
      }
      var img = safePic(v.image || list(v.images)[0]);
      if (img) return '<img class="cs-img' + cls + '" src="' + esc(img) + '" alt="' + esc(label) + '" loading="lazy">';
      return '<div class="cs-empty' + cls + '">' + esc(o.empty || "这里没有可展示的内容") + "</div>";
    }

    function seg(act, val, label) {
      var on = S[act] === val;
      return '<button class="cs-seg-btn' + (on ? " is-on" : "") + '" data-cs-act="' + act + '" data-cs-val="' + esc(val) + '" aria-pressed="' + on + '">' + esc(label) + "</button>";
    }
    function paintSeg(act) {
      root.querySelectorAll('[data-cs-act="' + act + '"]').forEach(function (b) {
        var on = b.getAttribute("data-cs-val") === String(S[act]);
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-pressed", String(on));
      });
    }
    function defaultVp(a) {
      return a && VIEWPORTS[a.default_viewport] ? a.default_viewport : "desktop";
    }

    function mvVisibleIds(item) {
      if (!S.tag || !item || !Array.isArray(item.ids)) return item ? item.ids : [];
      var hits = item.ids.filter(function (i) { return strList(S.cases[i].tags).indexOf(S.tag) >= 0; });
      return hits.length ? hits : item.ids;
    }

    // ---- stage pieces ----
    function stageHead(c, item) {
      var group = item.ids.length > 1;
      var shown = group ? mvVisibleIds(item).length : 1;
      var tags = group ? "" : strList(c.tags).map(function (t) { return '<span class="cs-tag">' + esc(t) + "</span>"; }).join("");
      var preset = group ? "" : presetName(c.preset_used);
      var title = group
        ? (S.tag && shown < item.ids.length
            ? "已按「" + S.tag + "」筛出 " + shown + " / " + item.ids.length + " 个版本"
            : "同一个需求的 " + item.ids.length + " 个版本")
        : c.title;
      return '<header class="cs-stage-head">' +
        '<div class="cs-stage-title"><span class="cs-kind">' + esc(KIND_LABEL[c.kind] || "案例") + "</span><h3>" + esc(title) + "</h3>" +
          (preset ? '<span class="cs-tag is-preset">' + esc(preset) + "</span>" : "") + tags + "</div>" +
      "</header>";
    }

    function subtabBar(c, showCtx, showProc) {
      if (!showCtx && !showProc) return "";
      var mCount = list(c.metrics_table).filter(function (r) { return r && typeof r === "object"; }).length;
      var bCount = strList(c.basis).length;
      var pCount = processPartsOf(c).length;
      var tabs = [{ id: "result", label: "最终结果", badge: "" }];
      if (showCtx) {
        tabs.push({ id: "context", label: "案例与需求", badge: mCount ? mCount + " 指标" : "" });
      }
      if (showProc) {
        var pb = pCount ? "含过程页" : (bCount ? bCount + " 条依据" : "");
        tabs.push({ id: "process", label: "依据与过程", badge: pb });
      }
      return '<div class="cs-subtabs" role="tablist" aria-label="案例内容分区">' +
        tabs.map(function (t) {
          var on = S.subtab === t.id;
          return '<button type="button" class="cs-subtab' + (on ? " is-on" : "") + '" role="tab" aria-selected="' + on +
            '" data-cs-act="subtab" data-cs-val="' + t.id + '">' + esc(t.label) +
            (t.badge ? '<span class="cs-subtab-badge">' + esc(t.badge) + "</span>" : "") + "</button>";
        }).join("") +
      "</div>";
    }

    function contextPanelHtml(c) {
      var blocks = [];
      if (text(c.brief)) {
        blocks.push('<div class="cs-ctx-card cs-ctx-wide"><h4>任务简报 / 案例题目</h4><p class="cs-brief is-open" data-cs-brief>' + esc(c.brief) + "</p></div>");
      }
      if (pageLevel && text(lc.lead)) {
        blocks.push('<div class="cs-ctx-card cs-ctx-wide"><h4>案例说明与口径</h4><p class="cs-prewrap">' + esc(lc.lead) + "</p></div>");
      }
      var prompts = strList(c.prompts);
      if (prompts.length) {
        blocks.push('<div class="cs-ctx-card cs-ctx-wide"><h4>提示词原文 <span>' + prompts.length + " 条</span></h4>" +
          prompts.map(function (p, i) {
            return '<details class="cs-details"' + (prompts.length === 1 ? " open" : "") + '><summary>第 ' + (i + 1) + ' 条提示词</summary><pre class="cs-code">' + esc(p) + "</pre></details>";
          }).join("") + "</div>");
      }
      var cards = list(lc.meta_cards).filter(function (m) { return m && typeof m === "object"; });
      if (cards.length) {
        blocks.push('<div class="cs-ctx-card"><h4>案例信息</h4><dl class="cs-meta">' +
          cards.map(function (m) { return "<dt>" + esc(m.label) + "</dt><dd>" + esc(m.value) + "</dd>"; }).join("") + "</dl></div>");
      }
      if (text(lc.direction_choice) && lc.direction_choice !== "default") {
        blocks.push('<div class="cs-ctx-card"><h4>案例方向</h4><p class="cs-prewrap">' + esc(lc.direction_choice) + "</p></div>");
      }
      var pbd = pbdBlock(c);
      var met = metricsBlock(c);
      return '<div class="cs-ctx-stack">' +
        (blocks.length ? '<div class="cs-evidence-grid">' + blocks.join("") + "</div>" : "") +
        pbd + met +
      "</div>";
    }

    function processPanelHtml(c) {
      var blocks = [];
      var basis = strList(c.basis);
      if (basis.length) {
        blocks.push('<div class="cs-evidence-block"><h4>为什么这样做 <span>' + basis.length + ' 条</span></h4><ol class="cs-basis">' +
          basis.map(function (b) { return "<li>" + esc(b) + "</li>"; }).join("") + "</ol></div>");
      }
      if (text(c.notes)) {
        blocks.push('<div class="cs-evidence-block"><h4>实际怎么做</h4><p class="cs-prewrap">' + esc(c.notes) + "</p></div>");
      }
      if (text(c.limits)) {
        blocks.push('<div class="cs-evidence-block is-warn"><h4><span class="cs-sev is-P1">限制</span>没有验证的部分</h4><p class="cs-prewrap">' + esc(c.limits) + "</p></div>");
      }
      var src = c.source || {};
      var srcLine = [text(src.label), text(src.snapshot_date) ? "快照 " + text(src.snapshot_date) : ""].filter(Boolean).join(" · ");
      if (srcLine) {
        blocks.push('<div class="cs-evidence-block"><h4>用的是哪个版本</h4><p class="cs-prewrap">' + esc(srcLine) + "</p></div>");
      }
      var parts = processPartsOf(c);
      var procSection = "";
      if (parts.length) {
        procSection = '<div class="cs-proc-box">' +
          '<div class="cs-proc-head"><strong>执行过程页 <span>' + parts.length + ' 页</span></strong>' +
            '<div class="cs-tabs">' +
              parts.map(function (p, i) {
                return '<button type="button" class="cs-tab' + (i === S.part ? " is-on" : "") + '" data-cs-act="inline-part" data-cs-val="' + i + '">' + esc(text(p.label) || "过程 " + (i + 1)) + "</button>";
              }).join("") +
            '</div>' +
            '<button type="button" class="cs-btn cs-btn-sm" data-cs-act="process">抽屉放大查看</button>' +
          '</div>' +
          '<div class="cs-proc-body" data-cs-inline-part></div>' +
        '</div>';
      }
      return '<div class="cs-ctx-stack">' +
        (blocks.length ? '<div class="cs-evidence-grid">' + blocks.join("") + "</div>" : "") +
        procSection +
      "</div>";
    }

    function pane(label, isAfter, view, cap, o) {
      o = o || {};
      return '<div class="cs-ab-pane' + (o.cls ? " " + o.cls : "") + '">' +
        '<span class="cs-ab-label' + (isAfter ? " is-after" : "") + '">' + esc(label) + "</span>" +
        (o.wrap || '<div class="cs-ab-view" data-cs-sync>' + visual(view, { key: o.key, label: label, empty: o.empty }) + "</div>") +
        (text(cap) ? '<p class="cs-cap">' + esc(cap) + "</p>" : "") +
      "</div>";
    }

    // The reviewed object with red dots. v1.0 snippets carry their own [data-mk] buttons;
    // v1.1 data gives markers[] (x / y in % of the picture, or a selector inside the snippet).
    function auditObject(c, standalone) {
      var b = c.baseline || {};
      var markers = list(b.markers).filter(function (m) { return m && typeof m === "object"; });
      var fs = findingsOf(c);
      var dots = markers.map(function (m, i) {
        var f = fs.filter(function (x) { return x.id === text(m.finding); })[0] || fs[i];
        var style = "";
        if (typeof m.x === "number" && typeof m.y === "number") {
          style = "left:" + Math.max(0, Math.min(100, m.x)) + "%;top:" + Math.max(0, Math.min(100, m.y)) + "%;";
        }
        return '<button class="cs-dot" data-cs-act="dot" data-cs-val="' + esc(f ? f.id : "") + '"' + (style ? ' style="' + style + '"' : ' data-cs-sel="' + esc(text(m.selector)) + '" hidden') +
          ' aria-label="问题 ' + (i + 1) + '">' + (i + 1) + "</button>";
      }).join("");
      // An isolated snippet or a picture shrinks to its content (capped); a page keeps the fixed pane height.
      var fit = typeof b.isolated_html === "string" || (!safeUrl(b.html_src) && !(typeof b.html === "string")) ? " is-fit" : "";
      var view = '<div class="cs-ab-view' + fit + '"><div class="cs-visual" data-cs-visual>' +
        visual(b, { key: "baseline", label: "改造前", empty: standalone ? "没有附上被评对象。" : "没有附上改造前的样稿。" }) +
        (dots ? '<div class="cs-dots">' + dots + "</div>" : "") + "</div></div>";
      return '<div class="cs-audit-obj">' + pane(b.label || (standalone ? "被评对象" : "无 Skill 默认输出"), false, null, b.caption, { wrap: view }) + "</div>";
    }
    function markerNo(c, f) {
      var i = list(c.baseline && c.baseline.markers).findIndex(function (m) { return m && text(m.finding) === f.id; });
      return i >= 0 ? i + 1 : (f.no != null ? Number(f.no) : 0);
    }
    function sevFilter(c) {
      var fs = findingsOf(c);
      if (fs.length < 2) return "";
      var count = function (s) { return fs.filter(function (f) { return sevOf(f.severity) === s; }).length; };
      return '<div class="cs-seg" role="group" aria-label="按严重程度筛选">' + seg("sev", "all", "全部 " + fs.length) +
        SEVERITIES.filter(function (s) { return count(s); }).map(function (s) { return seg("sev", s, s + " " + count(s)); }).join("") + "</div>";
    }
    function findingsBlock(c) {
      var fs = findingsOf(c);
      if (!fs.length) return '<div class="cs-empty" style="min-height:120px">没有附上诊断清单。</div>';
      return '<ol class="cs-findings" data-cs-findings>' + fs.map(function (f) {
        var sev = sevOf(f.severity);
        var no = markerNo(c, f);
        return '<li><button class="cs-finding" data-cs-act="finding" data-cs-val="' + esc(f.id) + '" data-sev="' + sev + '">' +
          '<span class="cs-sev is-' + sev + '">' + sev + "</span>" +
          '<span class="cs-finding-body"><span class="cs-finding-title">' + (no ? '<span class="cs-finding-no">#' + no + "</span>" : "") + esc(f.title) + "</span>" +
          (text(f.note) ? '<span class="cs-finding-note">' + esc(f.note) + "</span>" : "") +
          (text(f.fix) ? '<span class="cs-fix"><span class="cs-fix-label">最小修正</span>' + esc(f.fix) + "</span>" : "") +
          "</span></button></li>";
      }).join("") + "</ol>";
    }
    function auditBlock(c, standalone) {
      return '<div class="cs-audit">' + auditObject(c, standalone) + '<aside class="cs-audit-side">' + sevFilter(c) + findingsBlock(c) + "</aside></div>";
    }

    function metricsBlock(c) {
      var rows = list(c.metrics_table).filter(function (r) { return r && typeof r === "object"; });
      if (!rows.length) return "";
      var hasHow = rows.some(function (r) { return r.how != null; });
      var body = rows.map(function (r) {
        var afterCls = "cs-num-after";
        var delta = "";
        var d = deltaKind(r);
        if (d) {
          delta = ' <span class="cs-delta ' + d.cls + '">' + (d.up ? "↑" : "↓") + " " + d.word + "</span>";
          if (d.improved === false) afterCls = "cs-num-after is-worse";
        } else if (num(r.before) !== null && num(r.after) !== null) afterCls = "cs-num-same";
        return "<tr><td>" + esc(r.metric) + (r.target != null ? '<span class="cs-cell-sub">要求：' + esc(r.target) + "</span>" : "") + "</td>" +
          '<td class="num cs-num-before">' + esc(r.before) + "</td>" + '<td class="cs-arrow">→</td>' +
          '<td class="num ' + afterCls + '">' + esc(r.after) + delta + "</td>" +
          (hasHow ? "<td>" + (r.how != null ? '<span class="cs-cell-sub">' + esc(r.how) + "</span>" : "") + "</td>" : "") + "</tr>";
      }).join("");
      return '<section class="cs-sec"><h4 class="cs-sec-title">关键数字的对比 <span>' + rows.length + ' 项</span></h4>' +
        '<div class="cs-table-wrap"><table class="cs-table"><thead><tr><th>指标</th><th>改造前</th><th></th><th>改造后</th>' + (hasHow ? "<th>怎么做到的</th>" : "") +
        "</tr></thead><tbody>" + body + "</tbody></table></div></section>";
    }

    function beforeAfterBlock(c) {
      var hasBase = hasVisual(c.baseline);
      var b = c.baseline || {};
      var modes = [["side", "并排对比"], ["curtain", "卷帘拖动"], ["after", "仅看改造后"]];
      if (hasBase) modes.push(["audit", "改造前诊断"]);
      var tools = hasBase
        ? '<div class="cs-ab-tools"><div class="cs-seg" role="group" aria-label="对比方式">' + modes.map(function (m) { return seg("mode", m[0], m[1]); }).join("") + "</div>" +
          '<button class="cs-btn" data-cs-act="tall" aria-pressed="' + S.tall + '">' + (S.tall ? "复原高度" : "加高") + "</button></div>"
        : "";
      var ab;
      if (!hasBase || S.mode === "after") {
        ab = '<div class="cs-ab is-single">' + pane("启用 Skill 后", true, c.artifact, null, { key: "after", empty: "没有附上改造后的成品。" }) + "</div>";
      } else if (S.mode === "curtain") {
        ab = '<div class="cs-curtain" data-cs-curtain style="--cs-split:50%">' +
          '<div class="cs-curtain-layer is-after">' + visual(c.artifact, { key: "after", label: "启用 Skill 后", empty: "没有附上改造后的成品。" }) + "</div>" +
          '<div class="cs-curtain-layer is-before">' + visual(b, { key: "before", label: "无 Skill 默认输出" }) + "</div>" +
          '<span class="cs-curtain-tag is-l">无 Skill</span><span class="cs-curtain-tag is-r">启用 Skill</span>' +
          '<div class="cs-curtain-line" data-cs-line><button class="cs-curtain-grip" role="slider" aria-label="拖动对比改造前后" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-valuetext="改造前占一半"></button></div>' +
        "</div>";
      } else if (S.mode === "audit") {
        ab = auditBlock(c, false);
      } else {
        ab = '<div class="cs-ab">' +
          pane(b.label || "无 Skill 默认输出", false, b, b.caption, { key: "before", empty: "没有附上改造前的样稿。" }) +
          pane("启用 Skill 后", true, c.artifact, null, { key: "after", empty: "没有附上改造后的成品。" }) +
        "</div>";
      }
      return tools + ab;
    }

    function downloads(a, extra) {
      var items = filesOf(a).concat(extra || []);
      if (!items.length) return "";
      return '<div class="cs-files">' + items.map(function (f) {
        return '<a class="cs-btn" href="' + esc(f.href) + '" download>下载 ' + esc(f.label) + "</a>";
      }).join("") + "</div>";
    }

    function htmlStage(a, c) {
      var inline = typeof a.html === "string" && a.html.trim();
      var src = inline ? "" : safeUrl(a.html_src);
      if (!inline && !src) return '<div class="cs-empty">这个案例没有附上页面成品。</div>';
      var auto = S.vp === "auto";
      var frame = '<iframe class="cs-frame cs-device" sandbox="allow-scripts"' + (inline ? ' srcdoc="' + esc(withHeightAgent(a.html, S.heightId + ":page")) + '"' : ' src="' + esc(src) + '" loading="lazy"') +
        ' title="' + esc(c.title || "成品页面") + '"></iframe>';
      return '<div class="cs-vp-bar">' +
          '<div class="cs-seg" role="group" aria-label="预览宽度">' + seg("vp", "desktop", "桌面 1280") + seg("vp", "tablet", "平板 800") + seg("vp", "mobile", "手机 390") + seg("vp", "auto", "自适应") + "</div>" +
          '<div class="cs-tools">' +
            '<button class="cs-btn" data-cs-act="tall" aria-pressed="' + S.tall + '">' + (S.tall ? "复原高度" : "加高") + "</button>" +
            (inline ? '<button class="cs-btn" data-cs-act="fit" aria-pressed="' + S.fit + '">' + (S.fit ? "固定高度" : "按内容撑开") + "</button>" : "") +
            '<button class="cs-btn" data-cs-act="open">新窗口打开</button>' +
            '<button class="cs-btn" data-cs-act="source" aria-expanded="false">查看源码</button>' +
          "</div></div>" +
        '<div class="cs-desk" data-cs-desk><div class="cs-device-box' + (auto ? " is-auto" : "") + '" data-cs-device-box data-w="' + (auto ? 0 : VIEWPORTS[S.vp]) + '">' + frame + "</div></div>" +
        '<pre class="cs-src" data-cs-src hidden></pre>';
    }

    function pbdBlock(c) {
      var rows = list(c.prompt_breakdown).filter(function (r) { return r && text(r.text); });
      if (!rows.length) return "";
      return '<section class="cs-sec"><h4 class="cs-sec-title">提示词是怎么拼出来的 <span>' + rows.length + ' 段</span></h4><ol class="cs-pbd">' +
        rows.map(function (r) {
          var k = PBD_LABEL[r.kind] ? r.kind : "ref";
          var label = text(r.label) && text(r.label) !== PBD_LABEL[k] ? text(r.label) + "：" : "";
          return '<li class="cs-pbd-row"><span class="cs-pbd-chip is-' + k + '">' + PBD_LABEL[k] + '</span><span class="cs-pbd-text">' +
            esc(label) + esc(r.text) + "</span></li>";
        }).join("") + "</ol></section>";
    }

    function imageStage(a, c) {
      var imgs = list(a.images).map(safePic).filter(Boolean);
      if (!imgs.length) return '<div class="cs-empty">图片还没有生成。</div>';
      var caps = list(a.image_prompts);
      var cls = imgs.length === 1 ? " is-1" : imgs.length >= 3 ? " is-3up" : "";
      return '<div class="cs-gallery' + cls + '">' + imgs.map(function (u, i) {
        return '<figure class="cs-figure"><button class="cs-fig-btn" data-cs-act="img" data-cs-val="' + i + '" aria-label="放大第 ' + (i + 1) + ' 张图片">' +
          '<img class="cs-img" src="' + esc(u) + '" alt="' + esc(c.title || "生成结果") + " " + (i + 1) + '" loading="lazy"></button>' +
          (caps[i] ? '<details class="cs-details"><summary>第 ' + (i + 1) + ' 张的提示词原文</summary><pre class="cs-code">' + esc(caps[i]) + "</pre></details>" : "") +
        "</figure>";
      }).join("") + "</div>" + downloads(a);
    }

    function svgStage(a) {
      var inline = typeof a.html === "string" && a.html.trim();
      var picks = list(a.images).concat(filesOf(a).map(function (f) { return f.href; })).filter(function (u) { return /\.svg(\?|#|$)/i.test(text(u)); });
      // The download link only ever points at a file; a data: picture is fine for the <img>, where
      // an SVG's scripts never run, but is not something to navigate to.
      var fileSrc = picks.map(safeUrl).filter(Boolean)[0] || "";
      var src = inline ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(a.html) : picks.map(safePic).filter(Boolean)[0] || "";
      if (!src) return '<div class="cs-empty">这个案例没有附上 SVG 文件。</div>';
      return '<div class="cs-svg-stage"><div class="cs-tools">' +
          '<div class="cs-seg" role="group" aria-label="底色">' + seg("bg", "checker", "透明棋盘格") + seg("bg", "light", "浅色底") + seg("bg", "dark", "深色底") + "</div>" +
          '<button class="cs-btn cs-btn-sm" data-cs-act="zoom-out">缩小</button><span class="cs-zoom-val" data-cs-zoom-val>100%</span><button class="cs-btn cs-btn-sm" data-cs-act="zoom-in">放大</button>' +
          '<button class="cs-btn cs-btn-sm" data-cs-act="zoom-reset">复位</button>' +
          '<button class="cs-btn cs-btn-sm" data-cs-act="svg-code" aria-expanded="false">查看源码</button>' +
          (inline || fileSrc ? '<a class="cs-btn" href="' + esc(inline ? src : fileSrc) + '" download="artifact.svg">下载 SVG</a>' : "") + "</div>" +
        '<div class="cs-svg-view is-checker" data-cs-svg-view><img src="' + esc(src) + '" alt="SVG 成品"></div>' +
        '<pre class="cs-src" data-cs-svg-src' + (fileSrc ? ' data-src="' + esc(fileSrc) + '"' : "") + " hidden></pre></div>";
    }

    function videoStage(a) {
      var v = safeUrl(a.video);
      if (!v) return '<div class="cs-empty">这个案例没有附上视频。</div>';
      var p = safePic(a.poster);
      return '<video class="cs-video" controls preload="metadata" playsinline' + (p ? ' poster="' + esc(p) + '"' : "") + ' src="' + esc(v) + '"></video>' + downloads(a, [{ href: v, label: "视频" }]);
    }

    function slidesStage(a) {
      var slides = list(a.slides).map(safePic).filter(Boolean);
      if (!slides.length) return '<div class="cs-empty">这个案例没有附上幻灯片预览。</div>' + downloads(a);
      return '<div class="cs-slides" data-cs-slides><div class="cs-slide-main" data-cs-slide-main></div>' +
        '<div class="cs-slide-nav"><button class="cs-btn" data-cs-act="slide-prev">上一页</button><span class="cs-slide-count" data-cs-slide-count></span><button class="cs-btn" data-cs-act="slide-next">下一页</button></div>' +
        '<div class="cs-slide-dots">' + slides.map(function (_, i) {
          return '<button class="cs-slide-dot" data-cs-act="slide-to" data-cs-val="' + i + '" aria-label="第 ' + (i + 1) + ' 页"></button>';
        }).join("") + "</div></div>" + downloads(a);
    }

    function artifactBlock(c) {
      var a = c.artifact || {};
      var medium = a.medium || (a.html || a.html_src ? "html" : list(a.images).length ? "image" : "html");
      var body;
      if (medium === "image") body = imageStage(a, c);
      else if (medium === "svg") body = svgStage(a);
      else if (medium === "video") body = videoStage(a);
      else if (medium === "slides") body = slidesStage(a);
      else if (medium === "html") body = htmlStage(a, c);
      else body = '<div class="cs-empty">暂不支持这种展示媒介。</div>';
      return body;
    }

    // Same brief, several presets: one card per variant, side by side.
    function miniPreview(v) {
      var a = v || {};
      if (typeof a.isolated_html === "string") return visual(a, { key: "mv", cls: "mv" });
      if (typeof a.html === "string" && a.html.trim() || safeUrl(a.html_src)) {
        var inline = typeof a.html === "string" && a.html.trim();
        return '<span class="cs-device-box" data-cs-mini-box><iframe class="cs-frame cs-device" sandbox="allow-scripts"' +
          (inline ? ' srcdoc="' + esc(a.html) + '"' : ' src="' + esc(safeUrl(a.html_src)) + '"') + ' loading="lazy" title="' + esc(text(v.title) || "预览") + '" tabindex="-1"></iframe></span>';
      }
      var img = safePic(a.image || list(a.images)[0]);
      if (img) return '<img class="cs-img" src="' + esc(img) + '" alt="" loading="lazy">';
      return '<div class="cs-empty">没有可预览的成品</div>';
    }
    function multiVariantBlock(c, item) {
      var ids = mvVisibleIds(item);
      var vs = ids.map(function (i) { return S.cases[i]; });
      var cls = vs.length === 1 ? " is-1" : vs.length === 2 ? " is-2" : "";
      return '<div class="cs-mv' + cls + '">' + vs.map(function (v, i) {
        var preset = presetName(v.preset_used);
        return '<div class="cs-mv-card" role="button" tabindex="0" data-cs-act="mv" data-cs-val="' + ids[i] + '" aria-label="放大查看：' + esc(v.title) + '">' +
          '<span class="cs-mv-view" data-cs-mv-view>' + miniPreview(v.artifact) + "</span>" +
          '<span class="cs-mv-head">' + (preset ? '<span class="cs-mv-preset">' + esc(preset) + "</span>" : "") +
            strList(v.tags).map(function (t) { return '<span class="cs-tag">' + esc(t) + "</span>"; }).join("") + "</span>" +
          (text(v.title) && text(v.title) !== preset ? '<span class="cs-mv-title">' + esc(v.title) + "</span>" : "") +
          (text(v.summary) ? '<span class="cs-mv-summary">' + esc(v.summary) + "</span>" : "") +
        "</div>";
      }).join("") + "</div>";
    }

    function firstLine(s) {
      var t = text(s).trim();
      return t.length > 64 ? t.slice(0, 64) + "…" : t;
    }
    function docParas(delta, active) {
      return text(delta).split(/\n+/).map(function (p) { return p.trim(); }).filter(Boolean).map(function (p) {
        return active ? '<mark class="cs-mark">' + esc(p) + "</mark>" : "<p>" + esc(p) + "</p>";
      }).join("");
    }
    function dialogueBlock(c) {
      var turns = list(c.dialogue_turns).filter(function (t) { return t && text(t.text); });
      if (!turns.length) return '<div class="cs-empty">没有附上访谈记录。</div>';
      var hasDoc = turns.some(function (t) { return text(t.doc_delta).trim(); });
      var list_ = '<ol class="cs-turns" data-cs-turns>' + turns.map(function (t, i) {
        var user = t.role === "user";
        var round = Math.floor(i / 2) + 1;
        return '<li><button class="cs-turn' + (user ? " is-user" : "") + (i === S.turn ? " is-on" : "") + '" data-cs-act="turn" data-cs-val="' + i + '">' +
          '<span class="cs-turn-no">' + round + "</span>" +
          '<span class="cs-turn-body"><span class="cs-turn-role">' + (user ? "用户回答" : "AI 追问") + " · 第 " + round + ' 轮</span>' +
          '<span class="cs-turn-text">' + esc(t.text) + "</span>" +
          (text(t.doc_delta).trim() ? '<span class="cs-turn-delta">这一轮写进文档：' + esc(firstLine(t.doc_delta)) + "</span>" : "") +
          "</span></button></li>";
      }).join("") + "</ol>";
      var doc = '<div class="cs-dlg-doc" data-cs-doc><div class="cs-dlg-doc-head"><strong>逐步成形的文档</strong>' +
        (hasDoc ? '<span class="cs-dlg-progress">第 ' + (S.turn + 1) + " / " + turns.length + ' 条</span><div class="cs-tools">' +
          '<button class="cs-btn cs-btn-sm" data-cs-act="turn-prev"' + (S.turn <= 0 ? " disabled" : "") + ">上一条</button>" +
          '<button class="cs-btn cs-btn-sm" data-cs-act="turn-next"' + (S.turn >= turns.length - 1 ? " disabled" : "") + ">下一条</button></div>" : "") +
        (hasVisual(c.artifact) ? '<button class="cs-btn cs-btn-sm" data-cs-act="doc">查看完整文档</button>' : "") +
        '</div><div class="cs-dlg-doc-body">' +
        (hasDoc ? turns.slice(0, S.turn + 1).map(function (t, i) { return docParas(t.doc_delta, i === S.turn); }).join("") : "访谈过程中还没有沉淀出文档内容。") +
        "</div></div>";
      return '<div class="cs-dlg" data-cs-dlg>' + list_ + doc + "</div>";
    }

    function exitBadge(s) {
      var fail = s.exit_code != null && Number(s.exit_code) !== 0;
      return '<span class="cs-exit' + (fail ? " is-fail" : "") + '">exit ' + esc(s.exit_code == null ? 0 : s.exit_code) + "</span>";
    }
    function fileChip(f, c) {
      var dl = filesOf(c.artifact).filter(function (x) { return x.href === f || x.label === f; })[0];
      return dl ? '<a class="cs-chip" href="' + esc(dl.href) + '" download>' + esc(f) + "</a>" : '<span class="cs-chip">' + esc(f) + "</span>";
    }
    function terminalBlock(c) {
      var steps = list(c.terminal_trace).filter(function (s) { return s && (text(s.cmd) || text(s.output)); });
      if (!steps.length) return '<div class="cs-empty">没有附上命令执行记录。</div>';
      return '<div class="cs-term" data-cs-term><div class="cs-term-bar"><span class="cs-term-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
        "<span>命令执行记录 · " + steps.length + ' 步</span><button class="cs-term-btn" data-cs-act="replay">逐步重放</button></div>' +
        '<ol class="cs-term-steps">' + steps.map(function (s) {
          var files = strList(s.files);
          return '<li class="cs-term-step" data-cs-step><div class="cs-term-cmd"><span class="cs-term-prompt">$</span><code>' + esc(s.cmd) + "</code>" + exitBadge(s) + "</div>" +
            (text(s.output).trim() ? '<pre class="cs-term-out">' + esc(s.output) + "</pre>" : "") +
            (files.length ? '<div class="cs-term-files">' + files.map(function (f) { return fileChip(f, c); }).join("") + "</div>" : "") +
            (text(s.note) ? '<p class="cs-term-note">' + esc(s.note) + "</p>" : "") +
          "</li>";
        }).join("") + "</ol></div>" + downloads(c.artifact);
    }

    function critiqueBlock(c) {
      var fixed = hasVisual(c.artifact) ? '<div class="cs-ab is-single" style="margin-top:16px">' + pane("修正后", true, c.artifact, null, { key: "fixed", empty: "" }) + "</div>" : "";
      return auditBlock(c, true) + fixed;
    }

    // ---- rendering ----
    function resetCaseState(c) {
      S.subtab = "result";
      S.part = 0;
      S.mode = c.kind === "before_after" && hasVisual(c.baseline) ? "side" : "after";
      S.tall = false;
      S.vp = c.kind === "artifact" ? defaultVp(c.artifact) : "desktop";
      S.fit = false;
      S.fitH = 0;
      S.finding = "";
      S.sev = "all";
      S.bg = "checker";
      S.zoom = 100;
      S.slide = 0;
      S.turn = list(c.dialogue_turns).reduce(function (acc, t, i) { return text(t && t.doc_delta).trim() ? i : acc; }, 0);
    }

    function mountInlinePart(i) {
      var parts = processPartsOf(cur());
      var p = parts[i];
      var body = root.querySelector("[data-cs-inline-part]");
      if (!p || !body) return;
      S.part = i;
      if (body.dataset.mounted !== String(i)) {
        body.dataset.mounted = String(i);
        body.innerHTML = visual(p, { key: "inline-part-" + i, label: text(p.label) || "执行过程页", empty: "这一页还没有内容。" });
        hydrateShadows(body);
      }
      root.querySelectorAll('[data-cs-act="inline-part"]').forEach(function (b) {
        b.classList.toggle("is-on", Number(b.getAttribute("data-cs-val")) === i);
      });
    }

    function activateSubtab(id) {
      var panels = [].slice.call(root.querySelectorAll("[data-cs-panel]"));
      if (!panels.length) return;
      var target = panels.some(function (p) { return p.getAttribute("data-cs-panel") === id; }) ? id : "result";
      S.subtab = target;
      panels.forEach(function (p) {
        p.hidden = p.getAttribute("data-cs-panel") !== target;
      });
      root.querySelectorAll('[data-cs-act="subtab"]').forEach(function (b) {
        var on = b.getAttribute("data-cs-val") === target;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-selected", String(on));
      });
      if (target === "result") {
        applyAllDevices();
        root.querySelectorAll("[data-cs-mv-view]").forEach(fitMini);
        root.querySelectorAll("[data-cs-visual]").forEach(placeDots);
      } else if (target === "process") {
        mountInlinePart(S.part);
      }
    }

    function renderStage() {
      S.shadowReg.length = 0;
      var item = S.nav[S.navIndex] || { ids: [] };
      var c = S.cases[item.ids[0]];
      if (!c) {
        stage.innerHTML = '<div class="cs-empty">这个页面没有附上实战案例。</div>';
        syncBar();
        return;
      }
      var body;
      if (c.kind === "before_after") body = beforeAfterBlock(c);
      else if (c.kind === "multi_variant") body = multiVariantBlock(c, item);
      else if (c.kind === "critique_report") body = critiqueBlock(c);
      else if (c.kind === "dialogue_trace") body = dialogueBlock(c);
      else if (c.kind === "terminal_trace") body = terminalBlock(c);
      else body = artifactBlock(c);
      var showCtx = hasContext(c);
      var showProc = hasProcess(c);
      if ((S.subtab === "context" && !showCtx) || (S.subtab === "process" && !showProc)) S.subtab = "result";
      var panelsHtml =
        '<div class="cs-subpanel" role="tabpanel" data-cs-panel="result"' + (S.subtab === "result" ? "" : " hidden") + ">" + body + "</div>" +
        (showCtx ? '<div class="cs-subpanel" role="tabpanel" data-cs-panel="context"' + (S.subtab === "context" ? "" : " hidden") + ">" + contextPanelHtml(c) + "</div>" : "") +
        (showProc ? '<div class="cs-subpanel" role="tabpanel" data-cs-panel="process"' + (S.subtab === "process" ? "" : " hidden") + ">" + processPanelHtml(c) + "</div>" : "");
      stage.innerHTML = '<div class="cs-case' + (S.tall ? " is-tall" : "") + '" data-cs-case="' + esc(c.id) + '" data-kind="' + esc(c.kind) + '">' +
        stageHead(c, item) + subtabBar(c, showCtx, showProc) + panelsHtml + "</div>";
      hydrate(stage);
      if (S.subtab === "process") mountInlinePart(S.part);
      syncBar();
    }

    function navTitle(item) {
      if (item.ids.length > 1) {
        var names = uniq(item.ids.map(function (i) { return presetName(S.cases[i].preset_used); }).filter(Boolean));
        return names.length ? names.join(" / ") : "同题多风格";
      }
      return S.cases[item.ids[0]].title;
    }
    function visibleNav() {
      return S.nav.map(function (it, i) { return i; }).filter(function (i) {
        return !S.tag || S.nav[i].ids.some(function (ci) { return strList(S.cases[ci].tags).indexOf(S.tag) >= 0; });
      });
    }
    function renderHero() {
      var hp = lc.hero_preview || {};
      var heroIdx = S.cases.map(function (c) { return c.id; }).indexOf(text(hp.case_id));
      var item = S.nav[S.navIndex] || { ids: [] };
      if (heroIdx < 0 || item.ids.indexOf(heroIdx) >= 0 || !(text(hp.summary) || text(hp.metric_highlight) || safePic(hp.thumb))) {
        heroEl.hidden = true;
        heroEl.innerHTML = "";
        return;
      }
      var thumb = safePic(hp.thumb);
      heroEl.hidden = false;
      heroEl.innerHTML = (thumb ? '<img class="cs-hero-thumb" src="' + esc(thumb) + '" alt="">' : "") +
        '<span class="cs-hero-text"><span class="cs-hero-kicker">效果最好的案例 · 点击查看</span>' +
        (text(hp.summary) ? '<span class="cs-hero-summary">' + esc(hp.summary) + "</span>" : "") + "</span>" +
        (text(hp.metric_highlight) ? '<span class="cs-hero-metric">' + esc(hp.metric_highlight) + "</span>" : "");
    }
    function syncBar() {
      var allTags = uniq([].concat.apply([], S.cases.map(function (x) { return strList(x.tags); })));
      // Only offer tags that actually partition the cases; a universal tag present on every case is a no-op button.
      var filterTags = allTags.filter(function (t) {
        var n = S.cases.filter(function (x) { return strList(x.tags).indexOf(t) >= 0; }).length;
        return n > 0 && n < S.cases.length;
      });
      if (S.tag && filterTags.indexOf(S.tag) < 0) S.tag = "";
      var multi = S.cases.length > 1;
      var vis = visibleNav();
      var showTags = multi && filterTags.length >= 2;
      var showNav = S.nav.length > 1;
      navRow.hidden = !showTags && !showNav;
      tagsEl.hidden = !showTags;
      navEl.hidden = !showNav;
      tagsEl.innerHTML = !showTags ? "" :
        '<button class="cs-pill' + (S.tag ? "" : " is-on") + '" data-cs-act="tag" data-cs-val="">全部</button>' +
        filterTags.map(function (t) { return '<button class="cs-pill' + (S.tag === t ? " is-on" : "") + '" data-cs-act="tag" data-cs-val="' + esc(t) + '"><span>' + esc(t) + "</span></button>"; }).join("");
      navEl.innerHTML = !showNav ? "" : vis.map(function (i) {
        var n = S.nav[i].ids.length;
        return '<button class="cs-pill' + (i === S.navIndex ? " is-on" : "") + '" data-cs-act="nav" data-cs-val="' + i + '"><span>' + esc(navTitle(S.nav[i])) + "</span>" +
          (n > 1 ? '<span class="cs-pill-num">' + n + "</span>" : "") + "</button>";
      }).join("");
      countEl.textContent = S.cases.length ? "共 " + S.cases.length + " 个案例" : "";
      renderHero();
      footEl.textContent = S.cases.length ? "本页含 " + S.cases.length + " 个真实案例；其余内容（剧本、步骤）是 AI 依据源文件写的示例，不是真实执行记录。" : "";
    }

    // ---- hydrate: things that need a laid-out DOM ----
    function padOf(el) { return parseFloat(getComputedStyle(el).paddingLeft) || 20; }
    function deviceHeight() { return S.fit && S.fitH ? S.fitH : S.tall ? 1100 : VIEWPORT_H[S.vp] || 640; }
    function fitDevice(box) {
      var frame = box.querySelector(".cs-device");
      if (!frame) return;
      var desk = box.parentElement;
      var W = Number(box.dataset.w) || 0;
      var H = deviceHeight();
      if (!W || box.classList.contains("is-auto")) {
        box.style.width = box.classList.contains("is-auto") ? "" : Math.max(120, desk.clientWidth - padOf(desk) * 2) + "px";
        box.style.height = H + "px";
        frame.style.width = "100%";
        frame.style.height = H + "px";
        frame.style.transform = "";
        return;
      }
      var avail = Math.max(120, desk.clientWidth - padOf(desk) * 2);
      var k = Math.min(1, avail / W);
      box.style.width = Math.round(W * k) + "px";
      box.style.height = Math.round(H * k) + "px";
      frame.style.width = W + "px";
      frame.style.height = H + "px";
      frame.style.transform = "scale(" + k + ")";
    }
    function fitMini(view) {
      var W = 960, H = 540;
      var w = view.clientWidth || 0;
      var k = w / W;
      var box = view.querySelector("[data-cs-mini-box]");
      if (box) {
        box.style.width = w + "px";
        box.style.height = H * k + "px";
        var f = box.querySelector(".cs-device");
        f.style.width = W + "px";
        f.style.height = H + "px";
        f.style.transform = "scale(" + k + ")";
      }
      var sb = view.querySelector(".cs-sandbox");
      if (sb) sb.style.transform = "scale(" + k + ")";
    }
    function applyAllDevices() { root.querySelectorAll("[data-cs-device-box]").forEach(fitDevice); }

    function selectFinding(id, from) {
      S.finding = from === "list" && S.finding === id ? "" : id;
      paintFindings();
      if (!S.finding) return;
      var item = [].slice.call(root.querySelectorAll('[data-cs-act="finding"]')).filter(function (n) { return n.getAttribute("data-cs-val") === S.finding; })[0];
      var box = root.querySelector("[data-cs-findings]");
      if (from === "dot") {
        if (item && box) box.scrollTop = item.offsetTop - box.offsetTop - box.clientHeight / 2 + item.offsetHeight / 2;
      } else if (item) {
        var target = null;
        root.querySelectorAll(".cs-dot").forEach(function (d) { if (!target && d.getAttribute("data-cs-val") === S.finding) target = d; });
        if (!target) {
          var f = findingsOf(cur()).filter(function (x) { return x.id === S.finding; })[0];
          var hostEl = root.querySelector("[data-cs-visual] .cs-sandbox");
          var mk = f && hostEl && hostEl.shadowRoot ? hostEl.shadowRoot.querySelector('[data-mk="' + Number(f.no) + '"]') : null;
          target = mk;
        }
        if (target && target.scrollIntoView) target.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
    function paintFindings() {
      var box = root.querySelector("[data-cs-findings]");
      if (!box) return;
      [].slice.call(box.querySelectorAll('[data-cs-act="finding"]')).forEach(function (n) {
        var li = n.closest("li") || n;
        li.hidden = S.sev !== "all" && n.getAttribute("data-sev") !== S.sev;
        n.classList.toggle("is-on", n.getAttribute("data-cs-val") === S.finding);
      });
      root.querySelectorAll(".cs-dot").forEach(function (d) { d.classList.toggle("is-on", d.getAttribute("data-cs-val") === S.finding); });
      var hostEl = root.querySelector("[data-cs-visual] .cs-sandbox");
      var c = cur();
      var f = S.finding ? findingsOf(c).filter(function (x) { return x.id === S.finding; })[0] : null;
      if (hostEl && hostEl.shadowRoot) {
        [].slice.call(hostEl.shadowRoot.querySelectorAll("[data-mk]")).forEach(function (m) {
          m.classList.toggle("selected", Boolean(f) && String(m.getAttribute("data-mk")) === String(f.no));
        });
      }
    }

    function hydrateShadows(scope) {
      [].slice.call(scope.querySelectorAll("[data-cs-shadow]")).forEach(function (el) {
        if (el.shadowRoot) return;
        var reg = S.shadowReg[Number(el.getAttribute("data-cs-shadow"))] || { css: "", html: "" };
        var sh = el.attachShadow({ mode: "open" });
        sh.innerHTML = "<style>" + reg.css + "</style>" + reg.html;
        // v1.0 snippets carry their own red buttons; wire them to the findings list.
        if (el.closest("[data-cs-visual]")) {
          var mks = [].slice.call(sh.querySelectorAll("[data-mk]"));
          mks.forEach(function (mk) {
            mk.addEventListener("click", function (ev) {
              ev.stopPropagation();
              var no = mk.getAttribute("data-mk");
              var fs = findingsOf(cur());
              var hit = fs.filter(function (x) { return String(x.no) === String(no); })[0] || fs[Number(no) - 1];
              mks.forEach(function (m) { m.classList.remove("selected"); });
              if (hit && S.finding !== hit.id) { mk.classList.add("selected"); S.finding = hit.id; } else { S.finding = ""; }
              paintFindings();
              if (S.finding) selectFinding(S.finding, "dot");
            });
          });
        }
      });
    }
    function placeDots(visualEl) {
      var hostEl = visualEl.querySelector(".cs-sandbox");
      if (!hostEl || !hostEl.shadowRoot) return;
      [].slice.call(visualEl.querySelectorAll(".cs-dot[data-cs-sel]")).forEach(function (dot) {
        if (dot.dataset.placed) return;
        var t = null;
        try { t = hostEl.shadowRoot.querySelector(dot.getAttribute("data-cs-sel")); } catch (e) { t = null; }
        if (!t) return;
        var a = t.getBoundingClientRect();
        var b = hostEl.getBoundingClientRect();
        dot.style.left = a.left - b.left + a.width / 2 + "px";
        dot.style.top = a.top - b.top + a.height / 2 + "px";
        dot.dataset.placed = "1";
        dot.hidden = false;
      });
    }
    function wireCurtain(el) {
      var line = el.querySelector("[data-cs-line]");
      var grip = el.querySelector(".cs-curtain-grip");
      if (!line || !grip || line.dataset.wired) return;
      line.dataset.wired = "1";
      function set(clientX) {
        var r = el.getBoundingClientRect();
        var p = Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width)));
        var pct = Math.round(p * 100);
        el.style.setProperty("--cs-split", pct + "%");
        grip.setAttribute("aria-valuenow", String(pct));
        grip.setAttribute("aria-valuetext", "改造前占 " + pct + "%");
      }
      var active = -1;
      line.addEventListener("pointerdown", function (e) {
        active = e.pointerId;
        try { line.setPointerCapture(active); } catch (err) { /* capture is best effort */ }
        set(e.clientX);
        e.preventDefault();
      });
      line.addEventListener("pointermove", function (e) { if (e.pointerId === active) set(e.clientX); });
      function end(e) {
        if (e.pointerId !== active) return;
        active = -1;
        try { line.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
      }
      line.addEventListener("pointerup", end);
      line.addEventListener("pointercancel", end);
      grip.addEventListener("keydown", function (e) {
        var cur_ = Number(grip.getAttribute("aria-valuenow")) || 0;
        var step = e.shiftKey ? 10 : 2;
        var next = null;
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = cur_ - step;
        else if (e.key === "ArrowRight" || e.key === "ArrowUp") next = cur_ + step;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = 100;
        if (next === null) return;
        e.preventDefault();
        var r = el.getBoundingClientRect();
        set(r.left + (Math.max(0, Math.min(100, next)) / 100) * r.width);
      });
    }
    function wireSync(views) {
      if (views[0].dataset.synced) return;
      var last = 0;
      views.forEach(function (v) {
        v.dataset.synced = "1";
        v.addEventListener("scroll", function () {
          var now = Date.now();
          if (now - last < 80) return;
          last = now;
          views.forEach(function (o) { if (o !== v) o.scrollTop = v.scrollTop; });
        }, { passive: true });
      });
    }
    function checkBrief() {
      var b = root.querySelector("[data-cs-brief]");
      var link = root.querySelector('[data-cs-act="brief"]');
      if (b && link) link.hidden = b.scrollHeight <= b.clientHeight + 2;
    }
    function showSlide(i) {
      var host = root.querySelector("[data-cs-slides]");
      if (!host) return;
      var c = cur();
      var slides = list(c.artifact && c.artifact.slides).map(safePic).filter(Boolean);
      S.slide = Math.max(0, Math.min(slides.length - 1, i));
      var main = host.querySelector("[data-cs-slide-main]");
      if (main) main.innerHTML = '<img src="' + esc(slides[S.slide]) + '" alt="第 ' + (S.slide + 1) + ' 页" loading="lazy">';
      var count = host.querySelector("[data-cs-slide-count]");
      if (count) count.textContent = S.slide + 1 + " / " + slides.length;
      host.querySelectorAll(".cs-slide-dot").forEach(function (d, k) { d.classList.toggle("is-on", k === S.slide); });
    }
    // 100% is the graphic's own size; other steps scale from that natural size (the view scrolls).
    function applySvgZoom() {
      var view = root.querySelector("[data-cs-svg-view]");
      var img = view && view.querySelector("img");
      if (!img) return;
      var zv = root.querySelector("[data-cs-zoom-val]");
      if (zv) zv.textContent = S.zoom + "%";
      var apply = function () {
        var nw = img.naturalWidth || 200;
        view.classList.toggle("is-zoomed", S.zoom !== 100);
        img.style.setProperty("--cs-svg-w", Math.round((nw * S.zoom) / 100) + "px");
      };
      if (img.complete) apply();
      else img.addEventListener("load", apply, { once: true });
    }
    function hydrate(scope) {
      hydrateShadows(scope);
      if (ro) scope.querySelectorAll("[data-cs-desk], [data-cs-mv-view]").forEach(function (el) { ro.observe(el); });
      applyAllDevices();
      scope.querySelectorAll("[data-cs-mv-view]").forEach(fitMini);
      scope.querySelectorAll("[data-cs-curtain]").forEach(wireCurtain);
      var views = scope.querySelectorAll("[data-cs-sync]");
      if (views.length > 1) wireSync([].slice.call(views));
      if (scope.querySelector("[data-cs-slides]")) showSlide(S.slide);
      scope.querySelectorAll("[data-cs-visual]").forEach(placeDots);
      checkBrief();
    }

    // The stage is built while its tab may still be display:none (zero width); this observer
    // re-measures when the tab becomes visible and whenever the window is resized.
    var ro = "ResizeObserver" in window
      ? new ResizeObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.target === root) {
              checkBrief();
              applyAllDevices();
              root.querySelectorAll("[data-cs-mv-view]").forEach(fitMini);
            } else if (en.target.hasAttribute("data-cs-mv-view")) fitMini(en.target);
            else {
              var box = en.target.querySelector("[data-cs-device-box]");
              if (box) fitDevice(box);
            }
          });
        })
      : null;

    // ---- dialogs ----
    function openDialog(d) { if (!d.open) d.showModal(); }
    // The lightbox state goes with the close, not with the (asynchronous) close event: nothing
    // can step through pictures of a dialog that is being shut.
    function closeDialog(d) { if (d === zoomDlg) S.lb = null; if (d.open) d.close(); }
    [drawer, zoomDlg].forEach(function (d) {
      d.addEventListener("click", function (e) { if (e.target === d) closeDialog(d); });
    });
    // Esc closes natively; this is the path that catches it.
    zoomDlg.addEventListener("close", function () { S.lb = null; });
    zoomDlg.addEventListener("keydown", function (e) {
      if (!S.lb || S.lb.images.length < 2) return;
      if (e.key === "ArrowLeft") stepLightbox(-1);
      else if (e.key === "ArrowRight") stepLightbox(1);
    });
    function renderLightbox() {
      var lb = S.lb;
      zoomDlg.innerHTML = '<div class="cs-lb"><img class="cs-lb-img" src="' + esc(lb.images[lb.index]) + '" alt="' + esc(lb.title) + " " + (lb.index + 1) + '">' +
        '<div class="cs-lb-nav"><button class="cs-lb-btn cs-lb-prev" data-cs-act="lb-prev" aria-label="上一张"' + (lb.images.length < 2 ? " hidden" : "") + "></button>" +
        '<button class="cs-lb-btn cs-lb-next" data-cs-act="lb-next" aria-label="下一张"' + (lb.images.length < 2 ? " hidden" : "") + "></button></div>" +
        '<span class="cs-lb-count">' + (lb.index + 1) + " / " + lb.images.length + '</span><button class="cs-btn cs-close" data-cs-act="dialog-close">关闭</button></div>';
      zoomDlg.focus();
    }
    function stepLightbox(d) {
      if (!S.lb) return;
      var n = S.lb.images.length;
      S.lb.index = (S.lb.index + d + n) % n;
      renderLightbox();
    }
    // Pictures (and an inline SVG) open in the centred lightbox; anything else in the large dialog box.
    function enlarge(title, view) {
      var imgs = list(view && view.images).map(safePic).filter(Boolean);
      var one = view ? safePic(view.image) : "";
      if (one) imgs.unshift(one);
      if (view && typeof view.html === "string" && /^\s*<svg[\s>]/i.test(view.html)) {
        imgs.unshift("data:image/svg+xml;charset=utf-8," + encodeURIComponent(view.html));
      }
      if (imgs.length) {
        S.lb = { images: imgs, index: 0, title: title };
        renderLightbox();
        openDialog(zoomDlg);
        return;
      }
      openZoom(title, view, { fill: true });
    }
    function openZoom(title, view, o) {
      o = o || {};
      zoomDlg.innerHTML = '<div class="cs-dialog-box' + (o.fill ? " is-fill" : "") + '"><div class="cs-dialog-head"><strong class="cs-dialog-title">' + esc(title) + '</strong>' +
        '<button class="cs-btn cs-close" data-cs-act="dialog-close">关闭</button></div><div class="cs-dialog-body">' + visual(view, { key: "zoom", label: title }) + "</div></div>";
      zoomDlg.focus();
      openDialog(zoomDlg);
    }
    function openProcess() {
      var parts = list(cur().process_parts).filter(function (p) { return p && (p.html || safeUrl(p.html_src)); });
      if (!parts.length) return;
      S.part = 0;
      drawer.innerHTML = '<div class="cs-dialog-box"><div class="cs-dialog-head"><strong class="cs-dialog-title">执行过程页</strong><div class="cs-tabs">' +
        parts.map(function (p, i) { return '<button class="cs-tab' + (i === 0 ? " is-on" : "") + '" data-cs-act="part" data-cs-val="' + i + '">' + esc(text(p.label) || "过程 " + (i + 1)) + "</button>"; }).join("") +
        '</div><button class="cs-btn cs-close" data-cs-act="dialog-close">关闭</button></div><div class="cs-dialog-body" data-cs-drawer-body></div></div>';
      mountPart(0);
      openDialog(drawer);
    }
    function mountPart(i) {
      var p = list(cur().process_parts)[i];
      var body = drawer.querySelector("[data-cs-drawer-body]");
      if (!p || !body || body.dataset.mounted === String(i)) return;
      body.dataset.mounted = String(i);
      body.innerHTML = visual(p, { key: "part-" + i, label: text(p.label) || "执行过程页", empty: "这一页还没有内容。" });
      hydrateShadows(body);
      drawer.querySelectorAll('[data-cs-act="part"]').forEach(function (b) { b.classList.toggle("is-on", Number(b.getAttribute("data-cs-val")) === i); });
    }

    // ---- navigation ----
    function showCase(id) {
      var idx = S.cases.map(function (c) { return c.id; }).indexOf(text(id));
      if (idx < 0) return false;
      if (S.tag && strList(S.cases[idx].tags).indexOf(S.tag) < 0) S.tag = "";
      var navIdx = S.nav.map(function (it) { return it.ids.indexOf(idx) >= 0; }).indexOf(true);
      if (navIdx >= 0 && navIdx !== S.navIndex) {
        S.navIndex = navIdx;
        resetCaseState(S.cases[idx]);
        renderStage();
      }
      return true;
    }
    // ---- one delegated click handler for every [data-cs-act] ----
    function sourceText(c) {
      var a = c.artifact || {};
      if (typeof a.html === "string" && a.html.trim()) {
        var h = String(a.html);
        return h.length > MAX_SRC ? h.slice(0, MAX_SRC) + "\n\n……源码过长，已截断。完整源码请用「新窗口打开」后另存。" : h;
      }
      return "";
    }
    root.addEventListener("click", function (e) {
      var el = e.target.closest("[data-cs-act]");
      if (!el || !root.contains(el)) return;
      var act = el.getAttribute("data-cs-act");
      var val = el.getAttribute("data-cs-val");
      var c = cur();
      var a = c.artifact || {};
      switch (act) {
        case "tag": {
          S.tag = val || "";
          var vis = visibleNav();
          var curItem = S.nav[S.navIndex];
          if (vis.indexOf(S.navIndex) < 0) { S.navIndex = vis.length ? vis[0] : 0; resetCaseState(cur()); renderStage(); }
          else if (curItem && curItem.ids.length > 1) { renderStage(); }
          else syncBar();
          break;
        }
        case "nav": {
          var i = Number(val);
          if (isFinite(i) && i !== S.navIndex && S.nav[i]) { S.navIndex = i; resetCaseState(cur()); renderStage(); }
          break;
        }
        case "hero": {
          if (showCase(lc.hero_preview && lc.hero_preview.case_id)) stage.scrollIntoView({ block: "start", behavior: "smooth" });
          break;
        }
        case "mode": { S.mode = val; renderStage(); break; }
        case "tall": {
          S.tall = !S.tall;
          root.querySelectorAll('[data-cs-act="tall"]').forEach(function (b) {
            b.setAttribute("aria-pressed", String(S.tall));
            b.textContent = S.tall ? "复原高度" : "加高";
          });
          var cs = root.querySelector("[data-cs-case]");
          if (cs) cs.classList.toggle("is-tall", S.tall);
          applyAllDevices();
          break;
        }
        case "vp": {
          S.vp = val;
          var box = root.querySelector("[data-cs-device-box]");
          if (box) {
            var auto = S.vp === "auto";
            box.dataset.w = auto ? 0 : VIEWPORTS[S.vp];
            box.classList.toggle("is-auto", auto);
          }
          paintSeg("vp");
          applyAllDevices();
          break;
        }
        case "fit": {
          S.fit = !S.fit;
          el.setAttribute("aria-pressed", String(S.fit));
          el.textContent = S.fit ? "固定高度" : "按内容撑开";
          applyAllDevices();
          break;
        }
        case "open": {
          // The artifact is untrusted: it only ever runs in a sandboxed frame, and a copy opened in
          // its own tab gets no handle back to this page.
          if (typeof a.html === "string" && a.html.trim()) {
            var url = URL.createObjectURL(new Blob([String(a.html)], { type: "text/html" }));
            window.open(url, "_blank", "noopener");
            setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
          } else if (safeUrl(a.html_src)) {
            window.open(safeUrl(a.html_src), "_blank", "noopener");
          }
          break;
        }
        case "source": {
          var pre = root.querySelector("[data-cs-src]");
          if (!pre) break;
          var showing = pre.hidden;
          pre.hidden = !showing;
          el.setAttribute("aria-expanded", String(showing));
          el.textContent = showing ? "收起源码" : "查看源码";
          if (showing && !pre.dataset.loaded) {
            pre.dataset.loaded = "1";
            var body = sourceText(c);
            if (body) pre.textContent = body;
            else {
              pre.textContent = "正在读取源码…";
              fetch(safeUrl(a.html_src)).then(function (r) { return r.text(); }).then(function (t) {
                pre.textContent = t.length > MAX_SRC ? t.slice(0, MAX_SRC) + "\n\n……源码过长，已截断。" : t;
              }).catch(function () {
                pre.textContent = "当前浏览器不允许脚本读取本地文件。请用「新窗口打开」查看，或直接打开该文件。";
              });
            }
          }
          break;
        }
        case "img": {
          var imgs = list(a.images).map(safePic).filter(Boolean);
          if (imgs.length) { S.lb = { images: imgs, index: Math.max(0, Math.min(imgs.length - 1, Number(val) || 0)), title: c.title || "生成结果" }; renderLightbox(); openDialog(zoomDlg); }
          break;
        }
        case "lb-prev": stepLightbox(-1); break;
        case "lb-next": stepLightbox(1); break;
        case "bg": {
          if (["checker", "light", "dark"].indexOf(val) < 0) break;
          S.bg = val;
          var view = root.querySelector("[data-cs-svg-view]");
          if (view) view.className = "cs-svg-view is-" + val;
          paintSeg("bg");
          break;
        }
        case "zoom-in": case "zoom-out": case "zoom-reset": {
          S.zoom = act === "zoom-reset" ? 100 : Math.max(25, Math.min(400, S.zoom + (act === "zoom-in" ? 25 : -25)));
          applySvgZoom();
          break;
        }
        case "svg-code": {
          var sp = root.querySelector("[data-cs-svg-src]");
          if (!sp) break;
          var show = sp.hidden;
          sp.hidden = !show;
          el.setAttribute("aria-expanded", String(show));
          el.textContent = show ? "收起源码" : "查看源码";
          if (show && !sp.dataset.loaded) {
            sp.dataset.loaded = "1";
            if (typeof a.html === "string" && a.html.trim()) sp.textContent = String(a.html).slice(0, MAX_SRC);
            else {
              sp.textContent = "正在读取源码…";
              fetch(safeUrl(sp.dataset.src)).then(function (r) { return r.text(); }).then(function (t) { sp.textContent = t.slice(0, MAX_SRC); })
                .catch(function () { sp.textContent = "当前浏览器不允许脚本读取本地文件。请用「下载 SVG」保存后查看。"; });
            }
          }
          break;
        }
        case "slide-prev": showSlide(S.slide - 1); break;
        case "slide-next": showSlide(S.slide + 1); break;
        case "slide-to": showSlide(Number(val) || 0); break;
        case "mv": {
          var v = S.cases[Number(val)];
          if (v) enlarge(v.title, v.artifact);
          break;
        }
        case "doc": enlarge(c.title + " · 文档", a); break;
        case "finding": selectFinding(val, "list"); break;
        case "dot": selectFinding(val, "dot"); break;
        case "sev": { S.sev = val; paintSeg("sev"); paintFindings(); break; }
        case "turn": { S.turn = Number(val) || 0; paintDialogue(); break; }
        case "turn-prev": { if (S.turn > 0) { S.turn--; paintDialogue(); } break; }
        case "turn-next": { if (S.turn < list(c.dialogue_turns).length - 1) { S.turn++; paintDialogue(); } break; }
        case "replay": playTerminal(root.querySelector("[data-cs-term]")); break;
        case "subtab": activateSubtab(val || "result"); break;
        case "inline-part": mountInlinePart(Number(val) || 0); break;
        case "process": openProcess(); break;
        case "part": mountPart(Number(val)); break;
        case "dialog-close": { var d = el.closest("dialog"); if (d) closeDialog(d); break; }
        case "brief": {
          var b = root.querySelector("[data-cs-brief]");
          if (b) { var open = b.classList.toggle("is-open"); el.textContent = open ? "收起" : "展开"; }
          break;
        }
        default: break;
      }
    });
    // Enter / Space on the multi-variant cards (they are divs because they hold iframes)
    root.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var el = e.target.closest('[data-cs-act="mv"]');
      if (!el) return;
      e.preventDefault();
      var v = S.cases[Number(el.getAttribute("data-cs-val"))];
      if (v) enlarge(v.title, v.artifact);
    });
    function paintDialogue() {
      var c = cur();
      var old = root.querySelector("[data-cs-dlg]");
      if (!old) return;
      var wrap = document.createElement("div");
      wrap.innerHTML = dialogueBlock(c);
      old.parentNode.replaceChild(wrap.firstChild, old);
    }
    function playTerminal(el) {
      if (!el) return;
      S.replayTimers.forEach(clearTimeout);
      S.replayTimers = [];
      var steps = [].slice.call(el.querySelectorAll("[data-cs-step]"));
      var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      steps.forEach(function (s) { s.classList.remove("is-pending"); });
      if (reduce) return;
      steps.forEach(function (s) { s.classList.add("is-pending"); });
      steps.forEach(function (s, i) {
        S.replayTimers.push(setTimeout(function () { s.classList.remove("is-pending"); }, 260 * (i + 1)));
      });
    }

    if (ro) ro.observe(root);
    // Registered with the shared window listeners (see wireWindow).
    pruneLive();
    live.push({
      root: root, ro: ro, heightId: S.heightId, show: showCase,
      wantsHeight: function () { return S.fit && root.isConnected; },
      fit: function (h) { S.fitH = Math.max(240, Math.min(6000, h)); applyAllDevices(); },
    });
    wireWindow();

    // First screen: the case the hash names, else the case hero_preview points at, else the first.
    var start = 0;
    var hid = hashCase();
    var heroIdx = S.cases.map(function (c) { return c.id; }).indexOf(text(lc.hero_preview && lc.hero_preview.case_id));
    if (hid) {
      var idx = S.cases.map(function (c) { return c.id; }).indexOf(hid);
      var ni = S.nav.map(function (it) { return it.ids.indexOf(idx) >= 0; }).indexOf(true);
      if (ni >= 0) start = ni;
    } else if (heroIdx >= 0) {
      start = S.nav.map(function (it) { return it.ids.indexOf(heroIdx) >= 0; }).indexOf(true);
      if (start < 0) start = 0;
    }
    S.navIndex = start;
    if (S.cases.length) resetCaseState(cur());
    renderStage();

    return { show: showCase, cases: cases };
  }

  window.PaintCaseStage = {
    normalizeCases: normalizeCases,
    mount: mount,
    // Pure helpers, exported so the tests can reach them and the host can reuse the same gates.
    safeUrl: safeUrl,
    safePic: safePic,
    injectHeightAgent: injectHeightAgent,
    deltaKind: deltaKind,
  };
})();
