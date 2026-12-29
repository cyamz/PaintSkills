/* ==========================================================================
   PaintSkills Presets — the template gallery module (W2 · T2.3)
   --------------------------------------------------------------------------
   Three visual cards (colour themes, layout templates, a sub-skill matrix), a
   detail-page tab that shrinks to a featured selection once the catalogue
   outgrows the page, and a standalone gallery that searches and filters the
   full list.

   Classic script (no ES module) so a page opens from file://. Registers
     window.PaintPresets = { mount, mountStandalone, mountThemes, ...pure helpers }
   mount / mountStandalone own host.innerHTML and never touch DOM outside it; the
   standalone page's theme switcher is the one exception — it fills the container
   the shell hands over. ctx = { ir, navigate }.
   ========================================================================== */
(function () {
  "use strict";

  var KINDS = ["theme_swatches", "layout_wireframe", "subskill_matrix"];
  var WIREFRAMES = ["split_hero", "editorial_grid", "poster_center", "cards_3col", "timeline", "matrix"];
  var WIREFRAME_LABEL = {
    split_hero: "左文右图分栏",
    editorial_grid: "杂志式多栏网格",
    poster_center: "居中海报",
    cards_3col: "三栏卡片",
    timeline: "时间轴",
    matrix: "矩阵",
  };
  // Same shape as the schema's hexColor: what may reach an inline style must match it.
  var HEX = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
  // A plain length: a number with an optional px / rem / em unit. Nothing else reaches a style.
  var LENGTH = /^(\d*\.?\d+)(px|rem|em)?$/;
  var TOKEN_KEYS = ["bg", "surface", "ink", "muted", "accent", "border"];
  var OTHER = "其他";
  var DEFAULT_THRESHOLD = 12;
  var FEATURED_MAX = 8;
  var STANDALONE_HREF = "./templates.html";
  var THEME_KEY = "paintskills_theme";
  var THEMES = [["paper", "暖纸期刊"], ["archify", "深空夜航"], ["blueprint", "工程蓝图"], ["swiss", "瑞士极简"]];
  var COPY_DONE_MS = 2000;

  var SAMPLE_TITLE = "版式标题 Heading";
  var SAMPLE_LINE_1 = "正文第一行：预览正文字色与行距。";
  var SAMPLE_LINE_2 = "正文第二行：次级文字用弱化色。";

  // Fixed glyphs (currentColor, numeric attributes only — nothing from the data can enter them).
  var ICON_SEARCH =
    '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<circle cx="7" cy="7" r="4.5" stroke="currentColor" stroke-width="1.6"></circle>' +
    '<path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></path></svg>';
  var ICON_ALONE =
    '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">' +
    '<rect x="1" y="1" width="8" height="8" rx="1.5" fill="currentColor"></rect></svg>';
  var ICON_CHAIN =
    '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">' +
    '<circle cx="3.2" cy="6.8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.4"></circle>' +
    '<circle cx="6.8" cy="3.2" r="2.2" fill="none" stroke="currentColor" stroke-width="1.4"></circle></svg>';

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
  // Second lock in front of every href that comes from the data (G6 is the first). Browsers ignore
  // tabs and newlines inside URLs, and read "\" as "/". Refused outright rather than cleaned
  // ("fail closed"): a control character; anything that starts with a slash or a backslash —
  // "\/\/host", "/\/host" and "\\host" all become "//host", a foreign host (a root-relative path
  // than the link schemes. Same rules as case-stage.js, plus one: a quote, an angle bracket or a
  // backtick never occurs in a real address — such a string is data that wandered into an href.
  var URL_CTRL = /[\u0000-\u001f\u007f]/;
  var URL_JUNK = /["<>`]/;
  function safeUrl(u) {
    var s = text(u).trim();
    var c0 = s.charAt(0);
    if (!s || URL_CTRL.test(s) || URL_JUNK.test(s) || c0 === "/" || c0 === "\\") return "";
    var m = /^([a-z][a-z0-9+.-]*):/i.exec(s);
    if (!m) return s;
    var scheme = m[1].toLowerCase();
    return scheme === "http" || scheme === "https" || scheme === "mailto" ? s : "";
  }
  // Pictures may additionally be a data:image/ URL: as an img source an SVG never runs scripts.
  function safePic(u) {
    var s = text(u).trim();
    return /^data:image\//i.test(s) && !URL_CTRL.test(s) ? s : safeUrl(s);
  }

  // ---- pure helpers ---------------------------------------------------------
  function itemsOf(presets) {
    return list(presets && presets.items).filter(function (it) { return it && typeof it === "object"; });
  }

  // "mixed" is v1.0 data: no kind, so every card is typed from its own fields.
  function kindOf(presets) {
    var k = presets && presets.kind;
    if (KINDS.indexOf(k) >= 0) return k;
    return itemsOf(presets).length ? "mixed" : "none";
  }

  function cardType(item, kind) {
    if (kind === "mixed") {
      if (strList(item.swatches).length || (item.preview_tokens && typeof item.preview_tokens === "object")) return "theme_swatches";
      if (text(item.wireframe).trim()) return "layout_wireframe";
      if (text(item.command).trim()) return "subskill_matrix";
      return "plain";
    }
    return kind === "none" ? "plain" : kind;
  }

  function groupOrder(presets) {
    return uniq(strList(presets && presets.filter_groups));
  }
  function groupName(item) {
    return norm(item && item.group) || OTHER;
  }
  // Declared groups in their declared order, then groups met in the data but not declared (in
  // first-met order), and "其他" — the items with no group — always last.
  function groupItems(items, presets) {
    // A group may be called "constructor" or "__proto__": a null-prototype map keeps those keys
    // ordinary, so a hostile name is just a name and never a crash or a phantom group.
    var order = groupOrder(presets), met = [], byName = Object.create(null);
    items.forEach(function (it) {
      var g = groupName(it);
      if (!byName[g]) { byName[g] = []; met.push(g); }
      byName[g].push(it);
    });
    var names = order.filter(function (g) { return byName[g] && g !== OTHER; });
    met.forEach(function (g) { if (g !== OTHER && names.indexOf(g) < 0) names.push(g); });
    if (byName[OTHER]) names.push(OTHER);
    return names.map(function (g) { return { name: g, items: byName[g] }; });
  }

  function haystack(item) {
    return [item.name, item.summary, item.group, item.command, item.prompt_tpl, item.id]
      .concat(strList(item.tags)).join("\n").toLowerCase();
  }
  // Every space-separated word must appear somewhere in name / summary / group / command /
  // prompt_tpl / id / tags.
  function searchItems(items, query) {
    var words = norm(query).toLowerCase().split(" ").filter(Boolean);
    if (!words.length) return items.slice();
    return items.filter(function (it) {
      var h = haystack(it);
      return words.every(function (w) { return h.indexOf(w) >= 0; });
    });
  }

  // One card per group per round, in group order, so every group is represented before any
  // group gets a second card.
  function pickFeatured(items, presets, max) {
    var limit = typeof max === "number" && max >= 0 ? Math.floor(max) : FEATURED_MAX;
    var groups = groupItems(items, presets), out = [], round = 0;
    while (out.length < limit) {
      var took = false;
      for (var g = 0; g < groups.length && out.length < limit; g++) {
        if (round < groups[g].items.length) { out.push(groups[g].items[round]); took = true; }
      }
      if (!took) break;
      round++;
    }
    return out;
  }

  // preview_tokens goes into an inline style, so every colour must be a HEX value and the radius
  // a plain length. A key that is present but malformed drops the whole sample; bg and ink are
  // the minimum for a readable one, the rest fall back to what is there.
  function previewTokens(item) {
    var raw = item && item.preview_tokens;
    if (!raw || typeof raw !== "object") return null;
    var out = {}, bad = false;
    for (var i = 0; i < TOKEN_KEYS.length; i++) {
      var k = TOKEN_KEYS[i], v = text(raw[k]).trim();
      if (!v) continue;
      if (!HEX.test(v)) { bad = true; break; }
      out[k] = v;
    }
    if (bad || !out.bg || !out.ink) return null;
    out.surface = out.surface || out.bg;
    out.muted = out.muted || out.ink;
    out.border = out.border || out.muted;
    out.accent = out.accent || out.ink;
    var rr = text(raw.radius).trim(), m = LENGTH.exec(rr);
    if (rr && !m) return null;
    out.radius = rr ? (m[2] ? rr : rr + "px") : "0px";
    return out;
  }
  function swatchesOf(item) {
    return uniq(strList(item && item.swatches).map(function (s) { return s.trim(); }).filter(function (s) { return HEX.test(s); }));
  }

  function lum(hex) {
    var h = hex.slice(1);
    if (h.length < 5) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    function lin(c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    return 0.2126 * lin(parseInt(h.slice(0, 2), 16)) + 0.7152 * lin(parseInt(h.slice(2, 4), 16)) + 0.0722 * lin(parseInt(h.slice(4, 6), 16));
  }
  function contrast(a, b) {
    var x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  // Which of the theme's own two colours reads better on its accent: the page or the ink.
  function onAccent(t) {
    return contrast(t.accent, t.bg) >= contrast(t.accent, t.ink) ? t.bg : t.ink;
  }
  // Label colour for a swatch: the black or white that contrasts more with it.
  function onColour(hex) {
    return contrast(hex, "#FFFFFF") >= contrast(hex, "#000000") ? "#FFFFFF" : "#000000";
  }

  // ---- wireframes: six monochrome skeletons, currentColor, numeric attributes only ---------
  // Ink levels, so the sheet reads as one drawing: structure darkest, text bars lighter.
  var INK = { title: ".68", head: ".58", body: ".38", faint: ".3", axis: ".6", line: ".44", frame: ".62", mark: ".46", wash: ".09", cell: ".3", link: ".16" };
  function rect(x, y, w, h, rad, attrs) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + rad + '" ' + attrs + "></rect>";
  }
  function bar(x, y, w, h, o) {
    return rect(x, y, w, h, Math.min(1.5, h / 2), 'fill="currentColor" opacity="' + o + '"');
  }
  function frame(x, y, w, h, rad) {
    return rect(x, y, w, h, rad, 'fill="none" stroke="currentColor" stroke-opacity="' + INK.frame + '"');
  }
  function picture(x, y, w, h, rad) {
    var k = Math.min(16, w / 3, h / 3);
    return rect(x, y, w, h, rad, 'fill="currentColor" opacity="' + INK.wash + '"') +
      '<path d="M' + x + " " + (y + k) + "v-" + k + "h" + k + 'z" fill="currentColor" opacity="' + INK.mark + '"></path>' +
      '<path d="M' + (x + w) + " " + (y + h - k) + "v" + k + "h-" + k + 'z" fill="currentColor" opacity="' + INK.mark + '"></path>' +
      rect(x, y, w, h, rad, 'fill="none" stroke="currentColor" stroke-opacity="' + INK.frame + '" stroke-dasharray="4 3"');
  }
  function rule(x1, y1, x2, y2, o) {
    return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="currentColor" stroke-opacity="' + o + '"></line>';
  }
  function ring(cx, cy, r, o, filled) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" ' +
      (filled ? 'fill="currentColor" opacity="' + o + '"' : 'fill="none" stroke="currentColor" stroke-opacity="' + o + '"') + "></circle>";
  }
  var WIRE_ART = {
    split_hero: function () {
      return [
        bar(16, 14, 40, 5, INK.head), bar(196, 15, 24, 4, INK.body), bar(228, 15, 24, 4, INK.body), bar(260, 15, 28, 4, INK.body),
        rule(16, 30, 304, 30, INK.line),
        bar(16, 54, 104, 13, INK.title), bar(16, 73, 76, 13, INK.title),
        bar(16, 98, 122, 5, INK.body), bar(16, 108, 112, 5, INK.body), bar(16, 118, 100, 5, INK.body),
        bar(16, 138, 60, 20, INK.faint),
        picture(168, 46, 136, 138, 4),
      ].join("");
    },
    editorial_grid: function () {
      return [
        bar(16, 12, 128, 11, INK.title), bar(262, 16, 42, 5, INK.body), rule(16, 32, 304, 32, INK.axis),
        picture(16, 44, 176, 82, 3), bar(16, 134, 144, 7, INK.head), bar(16, 146, 116, 5, INK.body), bar(16, 155, 100, 5, INK.body),
        picture(204, 44, 100, 52, 3), bar(204, 104, 86, 6, INK.head), bar(204, 114, 96, 4, INK.body), bar(204, 121, 84, 4, INK.body),
        rule(204, 136, 304, 136, INK.line), bar(204, 146, 72, 5, INK.head), bar(204, 156, 96, 4, INK.faint), bar(204, 163, 88, 4, INK.faint),
        rule(16, 172, 304, 172, INK.line),
        bar(16, 180, 36, 5, INK.head), bar(92, 180, 36, 5, INK.head), bar(168, 180, 36, 5, INK.head), bar(244, 180, 36, 5, INK.head),
      ].join("");
    },
    poster_center: function () {
      return [
        rule(40, 24, 40, 176, INK.line), rule(280, 24, 280, 176, INK.line),
        bar(138, 30, 44, 4, INK.body),
        bar(78, 50, 164, 18, INK.title), bar(100, 74, 120, 18, INK.title),
        ring(160, 122, 26, INK.frame, false), ring(160, 122, 9, INK.faint, true),
        bar(104, 164, 112, 5, INK.body), bar(126, 174, 68, 5, INK.body),
      ].join("");
    },
    cards_3col: function () {
      var s = "";
      [16, 116, 216].forEach(function (x) {
        s += frame(x, 20, 88, 160, 4) + picture(x + 8, 28, 72, 52, 3) +
          bar(x + 8, 90, 60, 6, INK.head) + bar(x + 8, 102, 72, 4, INK.body) + bar(x + 8, 110, 64, 4, INK.body) + bar(x + 8, 156, 36, 13, INK.faint);
      });
      return s;
    },
    timeline: function () {
      var s = rule(24, 118, 296, 118, INK.axis);
      [52, 124, 196, 268].forEach(function (x, i) {
        var up = i % 2 === 0, y = up ? 58 : 142;
        s += up ? rule(x, 96, x, 112, INK.line) : rule(x, 124, x, 140, INK.line);
        s += bar(x - 24, y, 52, 7, INK.head) + bar(x - 24, y + 12, 60, 4, INK.body) + bar(x - 24, y + 20, 46, 4, INK.body);
        s += ring(x, 118, 6, INK.frame, false) + ring(x, 118, 2.5, INK.title, true);
      });
      return s;
    },
    matrix: function () {
      var s = "", i, j;
      for (i = 0; i < 4; i++) s += bar(16, 52 + i * 34, 34, 5, INK.head);
      for (j = 0; j < 4; j++) s += bar(78 + j * 60, 26, 22, 5, INK.head);
      for (i = 0; i < 4; i++) {
        for (j = 0; j < 4; j++) {
          var x = 64 + j * 60, y = 44 + i * 34;
          s += frame(x, y, 50, 26, 2);
          if (i === j || Math.abs(i - j) === 1) {
            s += rect(x + 4, y + 4, 42, 18, 1, 'fill="currentColor" opacity="' + (i === j ? INK.cell : INK.link) + '"');
          }
        }
      }
      return s;
    },
  };
  // The sheet: a hairline border with corner ticks, as on a drafting sheet.
  var WIRE_SHEET = rect(6, 6, 308, 188, 2, 'fill="none" stroke="currentColor" stroke-opacity="' + INK.line + '"') +
    rule(6, 14, 6, 22, INK.frame) + rule(14, 6, 22, 6, INK.frame) + rule(314, 186, 314, 178, INK.frame) + rule(306, 194, 298, 194, INK.frame);
  function wireframeSvg(id) {
    var key = typeof id === "string" ? id : "";
    var draw = Object.prototype.hasOwnProperty.call(WIRE_ART, key) ? WIRE_ART[key] : null;
    if (!draw) return "";
    return '<svg class="pz-wire-svg" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid meet" role="img" aria-label="版式线框：' +
      WIREFRAME_LABEL[key] + '">' + WIRE_SHEET + draw() + "</svg>";
  }

  // ---- rendering: cards -----------------------------------------------------
  function srcLine(item) {
    var r = item && item.source_ref, file = norm(r && r.file);
    if (!file) return "";
    var l = list(r.lines).map(Number), range = "";
    if (l.length >= 2 && isFinite(l[0]) && isFinite(l[1])) range = " · L" + l[0] + "–" + l[1];
    else if (l.length === 1 && isFinite(l[0])) range = " · L" + l[0];
    return file + range;
  }
  function actBtn(value, label) {
    return '<button type="button" class="pz-act" data-pz-copy="' + esc(value) + '"><span class="pz-act-label" data-pz-flash>' + esc(label) + "</span></button>";
  }
  function actLink(href, label, attrs) {
    return '<a class="pz-act" href="' + esc(href) + '"' + (attrs || "") + "><span>" + esc(label) + "</span></a>";
  }
  // No source line and nothing to do: no foot at all (not an empty strip).
  function footHtml(item, acts) {
    var src = srcLine(item);
    if (!src && !acts.length) return "";
    return '<div class="pz-foot">' +
      (src ? '<span class="pz-src" title="' + esc(src) + '">' + esc(src) + "</span>" : "") +
      (acts.length ? '<div class="pz-acts">' + acts.join("") + "</div>" : "") +
      "</div>";
  }
  function tagsHtml(item) {
    var tags = uniq(strList(item.tags));
    if (!tags.length) return "";
    return '<div class="pz-tags">' + tags.map(function (t) {
      return '<span class="pz-tag' + (/^\d{1,2}:\d{1,2}$/.test(t) ? " is-ratio" : "") + '">' + esc(t) + "</span>";
    }).join("") + "</div>";
  }
  function bodyHtml(item) {
    var summary = norm(item.summary);
    return '<div class="pz-body">' +
      '<h3 class="pz-name">' + esc(norm(item.name) || text(item.id)) + "</h3>" +
      (summary ? '<p class="pz-summary" title="' + esc(summary) + '">' + esc(summary) + "</p>" : "") +
      tagsHtml(item) +
      "</div>";
  }

  // The miniature UI: every colour inside comes from the card's own preview tokens (set as
  // custom properties on .pz-sample), so the page theme cannot bleed into it.
  function sampleHtml(t) {
    var vars =
      "--pz-bg:" + t.bg + ";--pz-surface:" + t.surface + ";--pz-ink:" + t.ink + ";--pz-muted:" + t.muted +
      ";--pz-accent:" + t.accent + ";--pz-border:" + t.border + ";--pz-on:" + onAccent(t) + ";--pz-radius:" + t.radius;
    return '<div class="pz-sample" style="' + vars + '">' +
      '<div class="pz-sample-nav"><i class="pz-sample-logo"></i><span class="pz-sample-links"><i></i><i></i><i></i></span></div>' +
      '<div class="pz-sample-main">' +
      '<div class="pz-sample-title">' + SAMPLE_TITLE + "</div>" +
      '<p class="pz-sample-text">' + SAMPLE_LINE_1 + "</p>" +
      '<p class="pz-sample-text pz-sample-muted">' + SAMPLE_LINE_2 + "</p>" +
      '<div class="pz-sample-actions"><span class="pz-sample-btn">主按钮</span><span class="pz-sample-chip">描边标签</span></div>' +
      "</div></div>";
  }
  function swatchesHtml(colours) {
    return '<div class="pz-swatches" role="group" aria-label="色板，点击复制色值">' + colours.map(function (c) {
      return '<button type="button" class="pz-swatch" style="background:' + c + ";color:" + onColour(c) + '" data-pz-copy="' + c + '" aria-label="复制色值 ' + c + '" title="' + c + '">' +
        '<span class="pz-swatch-hex">' + c + '</span><span class="pz-swatch-done" data-pz-flash></span></button>';
    }).join("") + "</div>";
  }

  function themeCard(item) {
    var t = previewTokens(item), sw = swatchesOf(item), top = "";
    if (t) top += sampleHtml(t);
    if (sw.length) top += swatchesHtml(sw);
    var tpl = text(item.prompt_tpl).trim();
    return '<article class="pz-card pz-card-theme">' +
      (top ? '<div class="pz-card-top">' + top + "</div>" : "") +
      bodyHtml(item) + footHtml(item, tpl ? [actBtn(tpl, "复制此主题指令")] : []) + "</article>";
  }

  function stageHtml(item, zoom) {
    var thumb = safePic(item.thumb);
    var wire = WIREFRAMES.indexOf(item.wireframe) >= 0 ? item.wireframe : "";
    if (thumb) {
      // data-pz-fallback: the wireframe to draw instead if the sample fails to load.
      return '<div class="pz-stage pz-stage-thumb"' + (wire ? ' data-pz-fallback="' + wire + '"' : "") + '><img class="pz-thumb" src="' + esc(thumb) + '" alt="' + esc(norm(item.name) || "模板") + ' 样图" loading="lazy" decoding="async"' + (zoom ? ' data-pz-zoom="1"' : "") + "></div>";
    }
    if (wire) {
      return '<div class="pz-stage pz-stage-wire" data-pz-wire="' + wire + '">' + wireframeSvg(wire) + '<span class="pz-wire-badge">版式线框示意 · 非实拍图</span></div>';
    }
    return '<div class="pz-stage"><span class="pz-stage-empty">未提供样图</span></div>';
  }
  function layoutCard(item, opts) {
    var acts = [], tpl = text(item.prompt_tpl).trim(), caseId = norm(item.case_id);
    // The hash stays the host's documented deep link, so the address is shareable and a host that
    // routes by hash gets there even when navigate() is absent; navigate() is the direct way.
    if (caseId && typeof opts.navigate === "function") {
      acts.push(actLink("#tab=case&case=" + encodeURIComponent(caseId), "看此模板实跑 →", ' data-pz-case="' + esc(caseId) + '"'));
    }
    if (tpl) acts.push(actBtn(tpl, "复制触发指令"));
    return '<article class="pz-card pz-card-layout">' + stageHtml(item, true) + bodyHtml(item) + footHtml(item, acts) + "</article>";
  }

  function matrixCard(item) {
    var cmd = norm(item.command), alone = item.standalone_usable !== false, acts = [], href = safeUrl(item.href);
    if (cmd) acts.push(actBtn(cmd, "复制调用命令"));
    if (href) acts.push(actLink(href, "打开独立说明书 ↗", ' target="_blank" rel="noopener noreferrer"'));
    return '<article class="pz-card pz-card-cmd">' +
      '<div class="pz-cmd">' +
      (cmd ? '<code class="pz-cmd-badge">' + esc(cmd) + "</code>" : "") +
      '<span class="pz-usable ' + (alone ? "is-alone" : "is-chained") + '">' + (alone ? ICON_ALONE : ICON_CHAIN) + "<span>" + (alone ? "可单用" : "建议串联") + "</span></span>" +
      "</div>" + bodyHtml(item) + footHtml(item, acts) + "</article>";
  }

  // v1.0 item with nothing visual to show: name, summary, tags — a sample only when there is one.
  function plainCard(item) {
    var acts = [], tpl = text(item.prompt_tpl).trim(), thumb = safePic(item.thumb);
    if (tpl) acts.push(actBtn(tpl, "复制触发指令"));
    return '<article class="pz-card pz-card-plain">' + (thumb ? stageHtml(item, true) : "") + bodyHtml(item) + footHtml(item, acts) + "</article>";
  }

  // One card. opts.navigate (the host's ctx.navigate) switches on the "看此模板实跑" link.
  function cardHtml(item, kind, opts) {
    opts = opts || {};
    var type = cardType(item, kind);
    if (type === "theme_swatches") return themeCard(item);
    if (type === "layout_wireframe") return layoutCard(item, opts);
    if (type === "subskill_matrix") return matrixCard(item);
    return plainCard(item);
  }
  function cardsHtml(items, kind, opts) {
    return items.map(function (it) { return cardHtml(it, kind, opts); }).join("");
  }
  function unitOf(kind) {
    return kind === "subskill_matrix" ? "条命令" : "个模板";
  }
  function labelOf(presets, kind) {
    return norm(presets && presets.tab_label) || (kind === "subskill_matrix" ? "子命令矩阵" : "模板图鉴");
  }
  // A sub-skill matrix is laid out by stage (filter_groups is the order people use them in).
  function listHtml(groups, kind, opts) {
    if (kind !== "subskill_matrix") return '<div class="pz-grid">' + cardsHtml(groups.reduce(function (all, g) { return all.concat(g.items); }, []), kind, opts) + "</div>";
    return groups.map(function (g, i) {
      return '<section class="pz-section"><h3 class="pz-stage-name"><span class="pz-stage-idx">' + ("0" + (i + 1)).slice(-2) + "</span>" + esc(g.name) +
        '<span class="pz-stage-count">' + g.items.length + "</span></h3>" +
        '<div class="pz-grid">' + cardsHtml(g.items, kind, opts) + "</div></section>";
    }).join("");
  }
  function pillHtml(name, n, on) {
    return '<button type="button" class="pz-pill' + (on ? " is-on" : "") + '" data-pz-group="' + esc(name) + '" aria-pressed="' + (on ? "true" : "false") + '">' +
      esc(name || "全部") + '<span class="pz-pill-n">' + n + "</span></button>";
  }
  function pillsHtml(groups, active) {
    var total = groups.reduce(function (n, g) { return n + g.items.length; }, 0);
    return '<div class="pz-pills" role="group" aria-label="按分组筛选">' + pillHtml("", total, !active) +
      groups.map(function (g) { return pillHtml(g.name, g.items.length, active === g.name); }).join("") + "</div>";
  }
  function introHtml(presets) {
    var s = norm(presets && presets.intro);
    return s ? '<p class="pz-intro">' + esc(s) + "</p>" : "";
  }
  function thresholdOf(presets) {
    var n = presets && presets.standalone_threshold;
    return typeof n === "number" && isFinite(n) && n >= 1 ? n : DEFAULT_THRESHOLD;
  }

  // ---- clipboard -------------------------------------------------------------
  // navigator.clipboard first; on file:// and in old browsers it is missing or refuses, then a
  // hidden textarea + execCommand. The textarea goes into the module's own tree (inside an open
  // lightbox when there is one — the rest of the page is inert under showModal).
  function fallbackCopy(value, holder, back) {
    var ta = document.createElement("textarea");
    ta.value = value;
    ta.setAttribute("readonly", "");
    ta.className = "pz-clip";
    (holder || document.documentElement).appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    ta.remove();
    if (back && back.focus) { try { back.focus({ preventScroll: true }); } catch (e) { back.focus(); } }
    return ok;
  }
  function copyText(value, root, back) {
    return new Promise(function (resolve) {
      var fb = function () { resolve(fallbackCopy(value, root, back)); };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(value).then(function () { resolve(true); }, fb);
        else fb();
      } catch (e) { fb(); }
    });
  }
  // "已复制" in place of the label for two seconds; "复制失败" when both ways refused.
  function flash(el, ok) {
    var f = el.querySelector("[data-pz-flash]");
    var prev = f ? f.textContent : null;
    if (f) f.textContent = ok ? "已复制" : "复制失败";
    el.classList.remove("is-done", "is-fail");
    el.classList.add(ok ? "is-done" : "is-fail");
    clearTimeout(el.pzFlash);
    el.pzFlash = setTimeout(function () {
      el.classList.remove("is-done", "is-fail");
      if (f) f.textContent = prev;
    }, COPY_DONE_MS);
  }

  // ---- lightbox ----------------------------------------------------------------
  var openDialog = null;
  function closeStale() {
    if (openDialog && !openDialog.isConnected) openDialog = null;
  }
  function openZoom(root, img) {
    var src = img.getAttribute("src");
    if (!src) return;
    var dlg = document.createElement("dialog");
    dlg.className = "pz-dialog";
    dlg.setAttribute("aria-label", "样图放大");
    var caption = esc(img.getAttribute("alt") || "");
    dlg.innerHTML = '<button type="button" class="pz-dialog-close" data-pz-close aria-label="关闭">✕</button>' +
      '<img class="pz-dialog-img" alt="' + caption + '">' +
      '<p class="pz-dialog-cap">' + caption + "</p>";
    dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("close", function () {
      dlg.querySelector("img").removeAttribute("src");
      if (openDialog === dlg) openDialog = null;
      dlg.remove();
    });
    root.appendChild(dlg);
    var big = dlg.querySelector("img");
    // A small sample is enlarged to fill most of the viewport (never beyond 2.5x); a large one is
    // only shrunk to fit — the stylesheet caps it at 92vw / 92vh.
    big.addEventListener("load", function () {
      var w = big.naturalWidth, h = big.naturalHeight;
      if (!w || !h) return;
      var fit = Math.min((window.innerWidth * 0.92 - 8) / w, (window.innerHeight * 0.92 - 48) / h);
      if (fit > 1) big.style.width = Math.round(w * Math.min(fit, 2.5)) + "px";
    });
    big.src = src;
    if (typeof dlg.showModal === "function") {
      try { dlg.showModal(); } catch (e) { dlg.setAttribute("open", ""); }
    } else dlg.setAttribute("open", "");
    openDialog = dlg;
  }

  // ---- events (all delegated on the module's own root) ---------------------------
  function wire(root, ctx, ui) {
    // "error" does not bubble, so it is caught on the way down. A sample that fails to load (the
    // file was not carried along by the build) gives way to the item's wireframe, or to a quiet
    // line, instead of a broken image.
    root.addEventListener("error", function (e) {
      var img = e.target, stage = img && img.parentNode;
      if (!img || img.tagName !== "IMG" || !img.hasAttribute("data-pz-zoom") || !stage) return;
      var fallback = stage.getAttribute("data-pz-fallback");
      stage.classList.remove("pz-stage-thumb");
      if (fallback && WIREFRAMES.indexOf(fallback) >= 0) {
        stage.classList.add("pz-stage-wire");
        stage.innerHTML = wireframeSvg(fallback);
      } else {
        stage.innerHTML = '<span class="pz-stage-empty">样图未能加载</span>';
      }
    }, true);
    root.addEventListener("click", function (e) {
      var el = e.target.closest ? e.target.closest("[data-pz-copy],[data-pz-group],[data-pz-zoom],[data-pz-case],[data-pz-clear],[data-pz-density],[data-pz-close]") : null;
      if (!el || !root.contains(el)) return;
      if (el.hasAttribute("data-pz-copy")) { copyText(el.getAttribute("data-pz-copy"), openDialog && openDialog.isConnected ? openDialog : root, el).then(function (ok) { flash(el, ok); }); return; }
      if (el.hasAttribute("data-pz-group")) { ui.setGroup(el.getAttribute("data-pz-group")); return; }
      if (el.hasAttribute("data-pz-zoom")) { openZoom(root, el); return; }
      if (el.hasAttribute("data-pz-case")) {
        // The link's own default (the hash deep link) is left alone; navigate() is called on top.
        if (ctx && typeof ctx.navigate === "function") ctx.navigate("case", el.getAttribute("data-pz-case"));
        return;
      }
      if (el.hasAttribute("data-pz-clear")) { ui.clear(); return; }
      if (el.hasAttribute("data-pz-density")) { ui.setDensity(el.getAttribute("data-pz-density")); return; }
      if (el.hasAttribute("data-pz-close")) { var d = el.closest("dialog"); if (d) d.close(); }
    });
  }

  // ---- detail-page tab -------------------------------------------------------------
  function mount(host, presets, ctx) {
    ctx = ctx || {};
    closeStale();
    var items = itemsOf(presets), kind = kindOf(presets), groups = groupItems(items, presets);
    var over = items.length > thresholdOf(presets);
    var opts = { navigate: ctx.navigate };
    var h = introHtml(presets);

    if (over) {
      // Too many for the tab: counts, the way to the full gallery, and a balanced selection.
      var featured = pickFeatured(items, presets, FEATURED_MAX), unit = unitOf(kind);
      h += '<p class="pz-strip">' +
        "<span>" + esc(kind === "subskill_matrix" ? "全部命令" : "全部模板") + " <b>" + items.length + "</b></span>" +
        groups.map(function (g) { return "<span>" + esc(g.name) + " <b>" + g.items.length + "</b></span>"; }).join("") + "</p>";
      h += '<a class="pz-banner" href="' + STANDALONE_HREF + '">' +
        '<span class="pz-banner-text">浏览全部 ' + items.length + " " + unit + '与完整筛选</span>' +
        '<span class="pz-banner-cta">打开独立图鉴 →</span></a>';
      h += '<h3 class="pz-sub">精选' + (featured.length < items.length ? " " + featured.length + " / " + items.length : "") + "</h3>";
      h += '<div class="pz-grid">' + cardsHtml(featured, kind, opts) + "</div>";
    } else {
      // A sub-skill matrix is already laid out by stage, so it gets no filter pills here.
      if (groups.length > 1 && kind !== "subskill_matrix") h += '<div class="pz-toolbar">' + pillsHtml(groups, "") + "</div>";
      h += '<div data-pz-list>' + listHtml(groups, kind, opts) + "</div>";
    }

    host.innerHTML = "";
    var root = document.createElement("div");
    root.className = "pz-root" + (over ? " pz-over" : "");
    root.setAttribute("data-pz-kind", kind);
    root.innerHTML = h;
    var state = { group: "" };
    wire(root, ctx, {
      setGroup: function (g) {
        state.group = g;
        Array.prototype.forEach.call(root.querySelectorAll("[data-pz-group]"), function (b) {
          var on = b.getAttribute("data-pz-group") === g;
          b.classList.toggle("is-on", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        var shown = items.filter(function (it) { return !g || groupName(it) === g; });
        root.querySelector("[data-pz-list]").innerHTML = listHtml(groupItems(shown, presets), kind, opts);
      },
    });
    host.appendChild(root);
    return { root: root };
  }

  // ---- standalone gallery ---------------------------------------------------------------
  // "/" focuses the search box of the standalone page. One window listener serves every
  // standalone root that is still in the document.
  var searchable = [], keysWired = false;
  function wireKeys() {
    if (keysWired) return;
    keysWired = true;
    window.addEventListener("keydown", function (e) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      var a = document.activeElement;
      if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return;
      for (var i = searchable.length; i--;) {
        if (!searchable[i].input.isConnected) { searchable.splice(i, 1); continue; }
        e.preventDefault();
        searchable[i].input.focus();
        return;
      }
    });
  }

  function mountStandalone(host, presets, ctx) {
    ctx = ctx || {};
    closeStale();
    var items = itemsOf(presets), kind = kindOf(presets), groups = groupItems(items, presets);
    var opts = { navigate: ctx.navigate };
    var state = { q: "", group: "", density: "cozy" };
    var unit = unitOf(kind);

    host.innerHTML = "";
    var root = document.createElement("div");
    root.className = "pz-root pz-standalone";
    root.setAttribute("data-pz-kind", kind);
    root.setAttribute("data-pz-density", state.density);
    root.innerHTML =
      '<header class="pz-head"><h1 class="pz-title">' + esc(labelOf(presets, kind)) + '<span class="pz-title-n">' + items.length + "</span></h1>" + introHtml(presets) + "</header>" +
      '<div class="pz-toolbar">' +
        '<label class="pz-search"><span class="pz-search-icon">' + ICON_SEARCH + '</span>' +
          '<input class="pz-search-input" type="search" placeholder="搜索名称、说明、标签、命令…" aria-label="搜索' + unit.slice(1) + '" autocomplete="off" spellcheck="false">' +
          '<kbd class="pz-kbd" aria-hidden="true">/</kbd></label>' +
        (groups.length > 1 ? pillsHtml(groups, "") : "") +
        '<div class="pz-density" role="group" aria-label="卡片密度"><button type="button" class="pz-density-btn is-on" data-pz-density="cozy" aria-pressed="true">舒适</button>' +
        '<button type="button" class="pz-density-btn" data-pz-density="compact" aria-pressed="false">紧凑</button></div>' +
      "</div>" +
      '<p class="pz-result" data-pz-result aria-live="polite"></p>' +
      '<div data-pz-list></div>' +
      '<p class="pz-empty" data-pz-empty hidden>没有符合条件的' + unit.slice(1) + '。<button type="button" class="pz-act" data-pz-clear><span>清除搜索与筛选</span></button></p>';

    var input = root.querySelector(".pz-search-input"), list = root.querySelector("[data-pz-list]");
    var result = root.querySelector("[data-pz-result]"), empty = root.querySelector("[data-pz-empty]");

    // Only the list is redrawn, and only when a filter changed — the toolbar keeps its focus.
    function render() {
      var shown = searchItems(items, state.q);
      if (state.group) shown = shown.filter(function (it) { return groupName(it) === state.group; });
      var g = groupItems(shown, presets);
      list.innerHTML = shown.length ? listHtml(g, kind, opts) : "";
      result.textContent = shown.length === items.length
        ? "共 " + items.length + " " + unit
        : "显示 " + shown.length + " / " + items.length + " " + unit;
      empty.hidden = shown.length > 0;
    }
    var ui = {
      setGroup: function (g) {
        state.group = g;
        Array.prototype.forEach.call(root.querySelectorAll("[data-pz-group]"), function (b) {
          var on = b.getAttribute("data-pz-group") === g;
          b.classList.toggle("is-on", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        render();
      },
      clear: function () {
        state.q = "";
        input.value = "";
        ui.setGroup("");
        input.focus();
      },
      setDensity: function (d) {
        state.density = d === "compact" ? "compact" : "cozy";
        root.setAttribute("data-pz-density", state.density);
        Array.prototype.forEach.call(root.querySelectorAll("[data-pz-density]"), function (b) {
          var on = b.getAttribute("data-pz-density") === state.density;
          b.classList.toggle("is-on", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
      },
    };
    var timer = 0;
    input.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () { state.q = input.value; render(); }, 80);
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && input.value) { e.stopPropagation(); ui.clear(); }
    });
    wire(root, ctx, ui);
    render();
    host.appendChild(root);
    wireKeys();
    searchable.push({ root: root, input: input });
    return { root: root };
  }

  // ---- theme switcher for the standalone page --------------------------------
  // Fills the container the shell provides; same markup as the host header's switcher.
  function rememberedTheme(fallback) {
    var t = null;
    try { t = localStorage.getItem(THEME_KEY); } catch (e) { t = null; }
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i][0] === t) return t;
    return fallback || THEMES[0][0];
  }
  function setTheme(id) {
    for (var i = 0; i < THEMES.length; i++) {
      if (THEMES[i][0] !== id) continue;
      document.documentElement.setAttribute("data-theme", id);
      try { localStorage.setItem(THEME_KEY, id); } catch (e) { /* private mode, file:// — nothing to remember */ }
      return true;
    }
    return false;
  }
  function mountThemes(container, opts) {
    if (!container) return;
    opts = opts || {};
    var current = document.documentElement.getAttribute("data-theme") || opts.theme || THEMES[0][0];
    container.innerHTML = THEMES.map(function (t) {
      var on = t[0] === current;
      return '<button type="button" class="theme-btn' + (on ? " active" : "") + '" data-pz-theme="' + t[0] + '" aria-pressed="' + on + '">' +
        '<span class="pz-theme-dot" data-theme="' + t[0] + '" aria-hidden="true"></span>' + t[1] + "</button>";
    }).join("");
    if (container.pzThemesWired) return;
    container.pzThemesWired = true;
    container.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-pz-theme]") : null;
      if (!b || !container.contains(b) || !setTheme(b.getAttribute("data-pz-theme"))) return;
      Array.prototype.forEach.call(container.querySelectorAll("[data-pz-theme]"), function (x) {
        var on = x === b;
        x.classList.toggle("active", on);
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
    });
  }

  window.PaintPresets = {
    mount: mount,
    mountStandalone: mountStandalone,
    mountThemes: mountThemes,
    // pure helpers, for tests and for the shell
    kindOf: kindOf,
    cardType: cardType,
    groupItems: groupItems,
    searchItems: searchItems,
    pickFeatured: pickFeatured,
    wireframeSvg: wireframeSvg,
    previewTokens: previewTokens,
    swatchesOf: swatchesOf,
    cardHtml: cardHtml,
    srcLine: srcLine,
    safeUrl: safeUrl,
    rememberedTheme: rememberedTheme,
    setTheme: setTheme,
  };
})();
