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
var KIND_LABEL_EN = {
before_after: "Before & After",
artifact: "Deliverable",
multi_variant: "Multi-Variant",
critique_report: "Critique Report",
dialogue_trace: "Dialogue Trace",
terminal_trace: "Terminal Trace",
};
var VIEWPORTS = { desktop: 1280, tablet: 800, mobile: 390 };
var VIEWPORT_H = { desktop: 640, tablet: 720, mobile: 720, auto: 640 };
var SEVERITIES = ["P0", "P1", "P2", "P3"];
var PBD_LABEL = { need: "用户需求", skill: "Skill 注入", ref: "参考", negative: "排除" };
var PBD_LABEL_EN = { need: "User Need", skill: "Skill Injection", ref: "Reference", negative: "Excluded" };
var MAX_SRC = 400000;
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
function hashCase() {
var m = /[#&]case=([^&]+)/.exec(window.location.hash || "");
if (!m) return "";
try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
}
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
function lastCloseBody(html) {
var re = /<\/body(?=[\s>\/])/gi, m, at = -1;
while ((m = re.exec(html))) at = m.index;
return at;
}
function injectHeightAgent(html, id) {
var agent = "<scr" + "ipt>(function(){function r(){try{parent.postMessage({__paintCaseHeight:Math.ceil(document.documentElement.scrollHeight),id:" +
JSON.stringify(id) + '},"*")}catch(e){}}addEventListener("load",r);setTimeout(r,300);setTimeout(r,1200);try{new ResizeObserver(r).observe(document.body)}catch(e){}})()<\/script>';
var at = lastCloseBody(html);
if (at < 0) at = html.length;
return html.slice(0, at) + agent + html.slice(at);
}
var withHeightAgent = injectHeightAgent;
function deltaKind(r, en) {
var b = num(r.before), a = num(r.after);
if (b === null || a === null || a === b) return null;
var up = a > b;
var improved = r.better === "higher" ? up : r.better === "lower" ? !up : null;
return { up: up, improved: improved, cls: improved === null ? "is-neut" : improved ? "is-ok" : "is-bad", word: en ? (improved === null ? "changed" : improved ? "better" : "worse") : (improved === null ? "变化" : improved ? "更好" : "变差") };
}
function uniqueId(wanted, fallback, used) {
var base = norm(wanted) || fallback;
var id = base;
var n = 2;
while (used[id]) id = base + "-" + n++;
used[id] = 1;
return id;
}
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
function mount(host, liveCase, ctx) {
if (!host) return { show: function () { return false; } };
var ir = (ctx && ctx.ir) || {};
var lc = liveCase && typeof liveCase === "object" ? liveCase : {};
var isEn = Boolean(ctx && typeof ctx.lang === "string" && /^en\b/i.test(ctx.lang.trim()));
function L(zh, en) { return isEn ? en : zh; }
var caseLangInfo = (ctx && ctx.caseLangInfo) || null;
var kindTable = isEn ? KIND_LABEL_EN : KIND_LABEL;
var cases = normalizeCases(lc);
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
var langBannerHtml = "";
if (caseLangInfo && (caseLangInfo.isFallback || (Array.isArray(caseLangInfo.availableLangs) && caseLangInfo.availableLangs.length >= 2 && caseLangInfo.activeCaseLang !== caseLangInfo.pageLang))) {
var lblOf = function (code) { return (caseLangInfo.langLabels && caseLangInfo.langLabels[code]) || code; };
var msg = isEn
? "No live case is implemented for " + lblOf(caseLangInfo.pageLang) + "; showing the default live-case page (" + lblOf(caseLangInfo.activeCaseLang) + ")."
: "当前实战未提供「" + lblOf(caseLangInfo.pageLang) + "」版本，已展示默认实战页面（" + lblOf(caseLangInfo.activeCaseLang) + "）。";
var pillsHtml = Array.isArray(caseLangInfo.availableLangs) && caseLangInfo.availableLangs.length >= 2
? '<div class="cs-lang-banner-pills">' + caseLangInfo.availableLangs.map(function (code) {
var on = code === caseLangInfo.activeCaseLang;
return '<button type="button" class="cs-lang-pill' + (on ? " is-on" : "") + '" data-cs-act="case-lang" data-cs-val="' + esc(code) + '" aria-pressed="' + on + '">' + esc(lblOf(code)) + "</button>";
}).join("") + "</div>"
: "";
langBannerHtml = '<div class="cs-lang-banner" data-cs-lang-banner><span>' + esc(msg) + "</span>" + pillsHtml + "</div>";
}
host.innerHTML =
'<div class="cs-root" data-cs-root>' +
'<header class="cs-bar">' +
'<div class="cs-bar-main">' +
'<div class="cs-bar-text">' +
'<h2 class="cs-title">' + esc((pageLevel ? text(lc.title) : "") || (isEn ? "Live Cases" : "实战表现")) + '</h2>' +
'</div>' +
'<div class="cs-bar-actions">' +
'<span class="cs-count" data-cs-count></span>' +
'</div>' +
'</div>' +
langBannerHtml +
'<div class="cs-bar-nav" data-cs-nav-row hidden>' +
'<div class="cs-pills" data-cs-tags hidden></div>' +
'<div class="cs-pills" data-cs-nav></div>' +
'</div>' +
'</header>' +
'<button class="cs-hero" data-cs-hero data-cs-act="hero" hidden></button>' +
'<section class="cs-stage" data-cs-stage></section>' +
'<p class="cs-foot" data-cs-foot></p>' +
'<dialog class="cs-dialog is-drawer" data-cs-drawer aria-label="' + (isEn ? "Process Pages" : "执行过程页") + '"></dialog>' +
'<dialog class="cs-dialog" data-cs-zoom aria-label="' + (isEn ? "Zoom Image" : "查看大图") + '"></dialog>' +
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
function visual(view, o) {
var v = view && typeof view === "object" ? view : {};
o = o || {};
var cls = o.cls ? " " + o.cls : "";
var label = o.label || L("成品", "Deliverable");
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
return '<div class="cs-empty' + cls + '">' + esc(o.empty || L("这里没有可展示的内容", "Nothing to display here.")) + "</div>";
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
function stageHead(c, item) {
var group = item.ids.length > 1;
var shown = group ? mvVisibleIds(item).length : 1;
var tags = group ? "" : strList(c.tags).map(function (t) { return '<span class="cs-tag">' + esc(t) + "</span>"; }).join("");
var preset = group ? "" : presetName(c.preset_used);
var title = group
? (S.tag && shown < item.ids.length
? (isEn ? "Filtered by \"" + S.tag + "\": " + shown + " / " + item.ids.length + " variants" : "已按「" + S.tag + "」筛出 " + shown + " / " + item.ids.length + " 个版本")
: L("同一个需求的 " + item.ids.length + " 个版本", item.ids.length + " variants for the same brief"))
: c.title;
return '<header class="cs-stage-head">' +
'<div class="cs-stage-title"><span class="cs-kind">' + esc(kindTable[c.kind] || (isEn ? "Case" : "案例")) + "</span><h3>" + esc(title) + "</h3>" +
(preset ? '<span class="cs-tag is-preset">' + esc(preset) + "</span>" : "") + tags + "</div>" +
"</header>";
}
function subtabBar(c, showCtx, showProc) {
if (!showCtx && !showProc) return "";
var mCount = list(c.metrics_table).filter(function (r) { return r && typeof r === "object"; }).length;
var bCount = strList(c.basis).length;
var pCount = processPartsOf(c).length;
var tabs = [{ id: "result", label: isEn ? "Result" : "最终结果", badge: "" }];
if (showCtx) {
tabs.push({ id: "context", label: isEn ? "Brief & Context" : "案例与需求", badge: mCount ? (isEn ? mCount + " metrics" : mCount + " 指标") : "" });
}
if (showProc) {
var pb = pCount ? (isEn ? "Process pages" : "含过程页") : (bCount ? (isEn ? bCount + " basis" : bCount + " 条依据") : "");
tabs.push({ id: "process", label: isEn ? "Basis & Process" : "依据与过程", badge: pb });
}
return '<div class="cs-subtabs" role="tablist" aria-label="' + (isEn ? "Case sections" : "案例内容分区") + '">' +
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
blocks.push('<div class="cs-ctx-card cs-ctx-wide"><h4>' + L("任务简报 / 案例题目", "Task Brief / Case Prompt") + '</h4><p class="cs-brief is-open" data-cs-brief>' + esc(c.brief) + "</p></div>");
}
if (pageLevel && text(lc.lead)) {
blocks.push('<div class="cs-ctx-card cs-ctx-wide"><h4>' + L("案例说明与口径", "Case Notes & Scope") + '</h4><p class="cs-prewrap">' + esc(lc.lead) + "</p></div>");
}
var prompts = strList(c.prompts);
if (prompts.length) {
blocks.push('<div class="cs-ctx-card cs-ctx-wide"><h4>' + L("提示词原文", "Original Prompts") + ' <span>' + prompts.length + L(" 条", prompts.length === 1 ? " prompt" : " prompts") + "</span></h4>" +
prompts.map(function (p, i) {
return '<details class="cs-details"' + (prompts.length === 1 ? " open" : "") + '><summary>' + L("第 " + (i + 1) + " 条提示词", "Prompt " + (i + 1)) + '</summary><pre class="cs-code">' + esc(p) + "</pre></details>";
}).join("") + "</div>");
}
var cards = list(lc.meta_cards).filter(function (m) { return m && typeof m === "object"; });
if (cards.length) {
blocks.push('<div class="cs-ctx-card"><h4>' + L("案例信息", "Case Info") + '</h4><dl class="cs-meta">' +
cards.map(function (m) { return "<dt>" + esc(m.label) + "</dt><dd>" + esc(m.value) + "</dd>"; }).join("") + "</dl></div>");
}
if (text(lc.direction_choice) && lc.direction_choice !== "default") {
blocks.push('<div class="cs-ctx-card"><h4>' + L("案例方向", "Case Direction") + '</h4><p class="cs-prewrap">' + esc(lc.direction_choice) + "</p></div>");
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
blocks.push('<div class="cs-evidence-block"><h4>' + L("为什么这样做", "Why This Approach") + ' <span>' + basis.length + L(" 条", basis.length === 1 ? " item" : " items") + '</span></h4><ol class="cs-basis">' +
basis.map(function (b) { return "<li>" + esc(b) + "</li>"; }).join("") + "</ol></div>");
}
if (text(c.notes)) {
blocks.push('<div class="cs-evidence-block"><h4>' + L("实际怎么做", "How It Was Actually Done") + '</h4><p class="cs-prewrap">' + esc(c.notes) + "</p></div>");
}
if (text(c.limits)) {
blocks.push('<div class="cs-evidence-block is-warn"><h4><span class="cs-sev is-P1">' + L("限制", "Limits") + "</span>" + L("没有验证的部分", "What Was Not Verified") + '</h4><p class="cs-prewrap">' + esc(c.limits) + "</p></div>");
}
var src = c.source || {};
var srcLine = [text(src.label), text(src.snapshot_date) ? L("快照 " + text(src.snapshot_date), "Snapshot " + text(src.snapshot_date)) : ""].filter(Boolean).join(" · ");
if (srcLine) {
blocks.push('<div class="cs-evidence-block"><h4>' + L("用的是哪个版本", "Which Version Was Used") + '</h4><p class="cs-prewrap">' + esc(srcLine) + "</p></div>");
}
var parts = processPartsOf(c);
var procSection = "";
if (parts.length) {
procSection = '<div class="cs-proc-box">' +
'<div class="cs-proc-head"><strong>' + L("执行过程页", "Process Pages") + ' <span>' + parts.length + L(" 页", parts.length === 1 ? " page" : " pages") + '</span></strong>' +
'<div class="cs-tabs">' +
parts.map(function (p, i) {
return '<button type="button" class="cs-tab' + (i === S.part ? " is-on" : "") + '" data-cs-act="inline-part" data-cs-val="' + i + '">' + esc(text(p.label) || L("过程 " + (i + 1), "Process " + (i + 1))) + "</button>";
}).join("") +
'</div>' +
'<button type="button" class="cs-btn cs-btn-sm" data-cs-act="process">' + L("抽屉放大查看", "Open in Drawer") + '</button>' +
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
' aria-label="' + L("问题 " + (i + 1), "Finding " + (i + 1)) + '">' + (i + 1) + "</button>";
}).join("");
var fit = typeof b.isolated_html === "string" || (!safeUrl(b.html_src) && !(typeof b.html === "string")) ? " is-fit" : "";
var view = '<div class="cs-ab-view' + fit + '"><div class="cs-visual" data-cs-visual>' +
visual(b, { key: "baseline", label: L("改造前", "Before"), empty: standalone ? L("没有附上被评对象。", "No object under review was attached.") : L("没有附上改造前的样稿。", "No before draft was attached.") }) +
(dots ? '<div class="cs-dots">' + dots + "</div>" : "") + "</div></div>";
return '<div class="cs-audit-obj">' + pane(b.label || (standalone ? L("被评对象", "Object Under Review") : L("无 Skill 默认输出", "Default Output Without Skill")), false, null, b.caption, { wrap: view }) + "</div>";
}
function markerNo(c, f) {
var i = list(c.baseline && c.baseline.markers).findIndex(function (m) { return m && text(m.finding) === f.id; });
return i >= 0 ? i + 1 : (f.no != null ? Number(f.no) : 0);
}
function sevFilter(c) {
var fs = findingsOf(c);
if (fs.length < 2) return "";
var count = function (s) { return fs.filter(function (f) { return sevOf(f.severity) === s; }).length; };
return '<div class="cs-seg" role="group" aria-label="' + L("按严重程度筛选", "Filter by severity") + '">' + seg("sev", "all", L("全部 " + fs.length, "All " + fs.length)) +
SEVERITIES.filter(function (s) { return count(s); }).map(function (s) { return seg("sev", s, s + " " + count(s)); }).join("") + "</div>";
}
function findingsBlock(c) {
var fs = findingsOf(c);
if (!fs.length) return '<div class="cs-empty" style="min-height:120px">' + L("没有附上诊断清单。", "No critique checklist was attached.") + "</div>";
return '<ol class="cs-findings" data-cs-findings>' + fs.map(function (f) {
var sev = sevOf(f.severity);
var no = markerNo(c, f);
return '<li><button class="cs-finding" data-cs-act="finding" data-cs-val="' + esc(f.id) + '" data-sev="' + sev + '">' +
'<span class="cs-sev is-' + sev + '">' + sev + "</span>" +
'<span class="cs-finding-body"><span class="cs-finding-title">' + (no ? '<span class="cs-finding-no">#' + no + "</span>" : "") + esc(f.title) + "</span>" +
(text(f.note) ? '<span class="cs-finding-note">' + esc(f.note) + "</span>" : "") +
(text(f.fix) ? '<span class="cs-fix"><span class="cs-fix-label">' + L("最小修正", "Minimal Fix") + '</span>' + esc(f.fix) + "</span>" : "") +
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
var d = deltaKind(r, isEn);
if (d) {
delta = ' <span class="cs-delta ' + d.cls + '">' + (d.up ? "↑" : "↓") + " " + d.word + "</span>";
if (d.improved === false) afterCls = "cs-num-after is-worse";
} else if (num(r.before) !== null && num(r.after) !== null) afterCls = "cs-num-same";
return "<tr><td>" + esc(r.metric) + (r.target != null ? '<span class="cs-cell-sub">' + L("要求：", "Target: ") + esc(r.target) + "</span>" : "") + "</td>" +
'<td class="num cs-num-before">' + esc(r.before) + "</td>" + '<td class="cs-arrow">→</td>' +
'<td class="num ' + afterCls + '">' + esc(r.after) + delta + "</td>" +
(hasHow ? "<td>" + (r.how != null ? '<span class="cs-cell-sub">' + esc(r.how) + "</span>" : "") + "</td>" : "") + "</tr>";
}).join("");
return '<section class="cs-sec"><h4 class="cs-sec-title">' + L("关键数字的对比", "Key Metric Comparison") + ' <span>' + rows.length + L(" 项", rows.length === 1 ? " item" : " items") + '</span></h4>' +
'<div class="cs-table-wrap"><table class="cs-table"><thead><tr><th>' + L("指标", "Metric") + "</th><th>" + L("改造前", "Before") + "</th><th></th><th>" + L("改造后", "After") + "</th>" + (hasHow ? "<th>" + L("怎么做到的", "How") + "</th>" : "") +
"</tr></thead><tbody>" + body + "</tbody></table></div></section>";
}
function beforeAfterBlock(c) {
var hasBase = hasVisual(c.baseline);
var b = c.baseline || {};
var modes = [["side", L("并排对比", "Side by Side")], ["curtain", L("卷帘拖动", "Curtain Slider")], ["after", L("仅看改造后", "After Only")]];
if (hasBase) modes.push(["audit", L("改造前诊断", "Before Audit")]);
var tools = hasBase
? '<div class="cs-ab-tools"><div class="cs-seg" role="group" aria-label="' + L("对比方式", "Comparison mode") + '">' + modes.map(function (m) { return seg("mode", m[0], m[1]); }).join("") + "</div>" +
'<button class="cs-btn" data-cs-act="tall" aria-pressed="' + S.tall + '">' + (S.tall ? L("复原高度", "Reset Height") : L("加高", "Taller")) + "</button></div>"
: "";
var ab;
if (!hasBase || S.mode === "after") {
ab = '<div class="cs-ab is-single">' + pane(L("启用 Skill 后", "With Skill Enabled"), true, c.artifact, null, { key: "after", empty: L("没有附上改造后的成品。", "No after deliverable was attached.") }) + "</div>";
} else if (S.mode === "curtain") {
ab = '<div class="cs-curtain" data-cs-curtain style="--cs-split:50%">' +
'<div class="cs-curtain-layer is-after">' + visual(c.artifact, { key: "after", label: L("启用 Skill 后", "With Skill Enabled"), empty: L("没有附上改造后的成品。", "No after deliverable was attached.") }) + "</div>" +
'<div class="cs-curtain-layer is-before">' + visual(b, { key: "before", label: L("无 Skill 默认输出", "Default Output Without Skill") }) + "</div>" +
'<span class="cs-curtain-tag is-l">' + L("无 Skill", "No Skill") + '</span><span class="cs-curtain-tag is-r">' + L("启用 Skill", "With Skill") + "</span>" +
'<div class="cs-curtain-line" data-cs-line><button class="cs-curtain-grip" role="slider" aria-label="' + L("拖动对比改造前后", "Drag to compare before and after") + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-valuetext="' + L("改造前占一半", "Before takes half") + '"></button></div>' +
"</div>";
} else if (S.mode === "audit") {
ab = auditBlock(c, false);
} else {
ab = '<div class="cs-ab">' +
pane(b.label || L("无 Skill 默认输出", "Default Output Without Skill"), false, b, b.caption, { key: "before", empty: L("没有附上改造前的样稿。", "No before draft was attached.") }) +
pane(L("启用 Skill 后", "With Skill Enabled"), true, c.artifact, null, { key: "after", empty: L("没有附上改造后的成品。", "No after deliverable was attached.") }) +
"</div>";
}
return tools + ab;
}
function downloads(a, extra) {
var items = filesOf(a).concat(extra || []);
if (!items.length) return "";
return '<div class="cs-files">' + items.map(function (f) {
return '<a class="cs-btn" href="' + esc(f.href) + '" download>' + L("下载 ", "Download ") + esc(f.label) + "</a>";
}).join("") + "</div>";
}
function htmlStage(a, c) {
var inline = typeof a.html === "string" && a.html.trim();
var src = inline ? "" : safeUrl(a.html_src);
if (!inline && !src) return '<div class="cs-empty">' + L("这个案例没有附上页面成品。", "No HTML deliverable was attached to this case.") + "</div>";
var auto = S.vp === "auto";
var frame = '<iframe class="cs-frame cs-device" sandbox="allow-scripts"' + (inline ? ' srcdoc="' + esc(withHeightAgent(a.html, S.heightId + ":page")) + '"' : ' src="' + esc(src) + '" loading="lazy"') +
' title="' + esc(c.title || L("成品页面", "Deliverable Page")) + '"></iframe>';
return '<div class="cs-vp-bar">' +
'<div class="cs-seg" role="group" aria-label="' + L("预览宽度", "Preview width") + '">' + seg("vp", "desktop", L("桌面 1280", "Desktop 1280")) + seg("vp", "tablet", L("平板 800", "Tablet 800")) + seg("vp", "mobile", L("手机 390", "Mobile 390")) + seg("vp", "auto", L("自适应", "Auto")) + "</div>" +
'<div class="cs-tools">' +
'<button class="cs-btn" data-cs-act="tall" aria-pressed="' + S.tall + '">' + (S.tall ? L("复原高度", "Reset Height") : L("加高", "Taller")) + "</button>" +
(inline ? '<button class="cs-btn" data-cs-act="fit" aria-pressed="' + S.fit + '">' + (S.fit ? L("固定高度", "Fixed Height") : L("按内容撑开", "Fit Content")) + "</button>" : "") +
'<button class="cs-btn" data-cs-act="open">' + L("新窗口打开", "Open in New Window") + '</button>' +
'<button class="cs-btn" data-cs-act="source" aria-expanded="false">' + L("查看源码", "View Source") + '</button>' +
"</div></div>" +
'<div class="cs-desk" data-cs-desk><div class="cs-device-box' + (auto ? " is-auto" : "") + '" data-cs-device-box data-w="' + (auto ? 0 : VIEWPORTS[S.vp]) + '">' + frame + "</div></div>" +
'<pre class="cs-src" data-cs-src hidden></pre>';
}
function pbdBlock(c) {
var rows = list(c.prompt_breakdown).filter(function (r) { return r && text(r.text); });
if (!rows.length) return "";
var pbdTable = isEn ? PBD_LABEL_EN : PBD_LABEL;
return '<section class="cs-sec"><h4 class="cs-sec-title">' + L("提示词是怎么拼出来的", "How the Prompt Was Assembled") + ' <span>' + rows.length + L(" 段", rows.length === 1 ? " part" : " parts") + '</span></h4><ol class="cs-pbd">' +
rows.map(function (r) {
var k = PBD_LABEL[r.kind] ? r.kind : "ref";
var label = text(r.label) && text(r.label) !== pbdTable[k] ? text(r.label) + L("：", ": ") : "";
return '<li class="cs-pbd-row"><span class="cs-pbd-chip is-' + k + '">' + pbdTable[k] + '</span><span class="cs-pbd-text">' +
esc(label) + esc(r.text) + "</span></li>";
}).join("") + "</ol></section>";
}
function imageStage(a, c) {
var imgs = list(a.images).map(safePic).filter(Boolean);
if (!imgs.length) return '<div class="cs-empty">' + L("图片还没有生成。", "Images have not been generated yet.") + "</div>";
var caps = list(a.image_prompts);
var cls = imgs.length === 1 ? " is-1" : imgs.length >= 3 ? " is-3up" : "";
return '<div class="cs-gallery' + cls + '">' + imgs.map(function (u, i) {
return '<figure class="cs-figure"><button class="cs-fig-btn" data-cs-act="img" data-cs-val="' + i + '" aria-label="' + L("放大第 " + (i + 1) + " 张图片", "Enlarge image " + (i + 1)) + '">' +
'<img class="cs-img" src="' + esc(u) + '" alt="' + esc(c.title || L("生成结果", "Generated Result")) + " " + (i + 1) + '" loading="lazy"></button>' +
(caps[i] ? '<details class="cs-details"><summary>' + L("第 " + (i + 1) + " 张的提示词原文", "Prompt for image " + (i + 1)) + '</summary><pre class="cs-code">' + esc(caps[i]) + "</pre></details>" : "") +
"</figure>";
}).join("") + "</div>" + downloads(a);
}
function svgStage(a) {
var inline = typeof a.html === "string" && a.html.trim();
var picks = list(a.images).concat(filesOf(a).map(function (f) { return f.href; })).filter(function (u) { return /\.svg(\?|#|$)/i.test(text(u)); });
var fileSrc = picks.map(safeUrl).filter(Boolean)[0] || "";
var src = inline ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(a.html) : picks.map(safePic).filter(Boolean)[0] || "";
if (!src) return '<div class="cs-empty">' + L("这个案例没有附上 SVG 文件。", "No SVG file was attached to this case.") + "</div>";
return '<div class="cs-svg-stage"><div class="cs-tools">' +
'<div class="cs-seg" role="group" aria-label="' + L("底色", "Background") + '">' + seg("bg", "checker", L("透明棋盘格", "Transparent Checker")) + seg("bg", "light", L("浅色底", "Light")) + seg("bg", "dark", L("深色底", "Dark")) + "</div>" +
'<button class="cs-btn cs-btn-sm" data-cs-act="zoom-out">' + L("缩小", "Zoom Out") + '</button><span class="cs-zoom-val" data-cs-zoom-val>100%</span><button class="cs-btn cs-btn-sm" data-cs-act="zoom-in">' + L("放大", "Zoom In") + '</button>' +
'<button class="cs-btn cs-btn-sm" data-cs-act="zoom-reset">' + L("复位", "Reset") + '</button>' +
'<button class="cs-btn cs-btn-sm" data-cs-act="svg-code" aria-expanded="false">' + L("查看源码", "View Source") + '</button>' +
(inline || fileSrc ? '<a class="cs-btn" href="' + esc(inline ? src : fileSrc) + '" download="artifact.svg">' + L("下载 SVG", "Download SVG") + '</a>' : "") + "</div>" +
'<div class="cs-svg-view is-checker" data-cs-svg-view><img src="' + esc(src) + '" alt="' + L("SVG 成品", "SVG Deliverable") + '"></div>' +
'<pre class="cs-src" data-cs-svg-src' + (fileSrc ? ' data-src="' + esc(fileSrc) + '"' : "") + " hidden></pre></div>";
}
function videoStage(a) {
var v = safeUrl(a.video);
if (!v) return '<div class="cs-empty">' + L("这个案例没有附上视频。", "No video was attached to this case.") + "</div>";
var p = safePic(a.poster);
return '<video class="cs-video" controls preload="metadata" playsinline' + (p ? ' poster="' + esc(p) + '"' : "") + ' src="' + esc(v) + '"></video>' + downloads(a, [{ href: v, label: L("视频", "Video") }]);
}
function slidesStage(a) {
var slides = list(a.slides).map(safePic).filter(Boolean);
if (!slides.length) return '<div class="cs-empty">' + L("这个案例没有附上幻灯片预览。", "No slide preview was attached to this case.") + "</div>" + downloads(a);
return '<div class="cs-slides" data-cs-slides><div class="cs-slide-main" data-cs-slide-main></div>' +
'<div class="cs-slide-nav"><button class="cs-btn" data-cs-act="slide-prev">' + L("上一页", "Previous") + '</button><span class="cs-slide-count" data-cs-slide-count></span><button class="cs-btn" data-cs-act="slide-next">' + L("下一页", "Next") + "</button></div>" +
'<div class="cs-slide-dots">' + slides.map(function (_, i) {
return '<button class="cs-slide-dot" data-cs-act="slide-to" data-cs-val="' + i + '" aria-label="' + L("第 " + (i + 1) + " 页", "Slide " + (i + 1)) + '"></button>';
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
else body = '<div class="cs-empty">' + L("暂不支持这种展示媒介。", "This media type is not supported yet.") + "</div>";
return body;
}
function miniPreview(v) {
var a = v || {};
if (typeof a.isolated_html === "string") return visual(a, { key: "mv", cls: "mv" });
if (typeof a.html === "string" && a.html.trim() || safeUrl(a.html_src)) {
var inline = typeof a.html === "string" && a.html.trim();
return '<span class="cs-device-box" data-cs-mini-box><iframe class="cs-frame cs-device" sandbox="allow-scripts"' +
(inline ? ' srcdoc="' + esc(a.html) + '"' : ' src="' + esc(safeUrl(a.html_src)) + '"') + ' loading="lazy" title="' + esc(text(v.title) || L("预览", "Preview")) + '" tabindex="-1"></iframe></span>';
}
var img = safePic(a.image || list(a.images)[0]);
if (img) return '<img class="cs-img" src="' + esc(img) + '" alt="" loading="lazy">';
return '<div class="cs-empty">' + L("没有可预览的成品", "No deliverable to preview") + "</div>";
}
function multiVariantBlock(c, item) {
var ids = mvVisibleIds(item);
var vs = ids.map(function (i) { return S.cases[i]; });
var cls = vs.length === 1 ? " is-1" : vs.length === 2 ? " is-2" : "";
return '<div class="cs-mv' + cls + '">' + vs.map(function (v, i) {
var preset = presetName(v.preset_used);
return '<div class="cs-mv-card" role="button" tabindex="0" data-cs-act="mv" data-cs-val="' + ids[i] + '" aria-label="' + L("放大查看：", "Enlarge: ") + esc(v.title) + '">' +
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
if (!turns.length) return '<div class="cs-empty">' + L("没有附上访谈记录。", "No interview transcript was attached.") + "</div>";
var hasDoc = turns.some(function (t) { return text(t.doc_delta).trim(); });
var list_ = '<ol class="cs-turns" data-cs-turns>' + turns.map(function (t, i) {
var user = t.role === "user";
var round = Math.floor(i / 2) + 1;
return '<li><button class="cs-turn' + (user ? " is-user" : "") + (i === S.turn ? " is-on" : "") + '" data-cs-act="turn" data-cs-val="' + i + '">' +
'<span class="cs-turn-no">' + round + "</span>" +
'<span class="cs-turn-body"><span class="cs-turn-role">' + (user ? L("用户回答", "User Answer") : L("AI 追问", "AI Follow-up")) + L(" · 第 " + round + " 轮", " · Round " + round) + '</span>' +
'<span class="cs-turn-text">' + esc(t.text) + "</span>" +
(text(t.doc_delta).trim() ? '<span class="cs-turn-delta">' + L("这一轮写进文档：", "Added to the document this round: ") + esc(firstLine(t.doc_delta)) + "</span>" : "") +
"</span></button></li>";
}).join("") + "</ol>";
var doc = '<div class="cs-dlg-doc" data-cs-doc><div class="cs-dlg-doc-head"><strong>' + L("逐步成形的文档", "Document Taking Shape") + "</strong>" +
(hasDoc ? '<span class="cs-dlg-progress">' + L("第 " + (S.turn + 1) + " / " + turns.length + " 条", "Turn " + (S.turn + 1) + " / " + turns.length) + '</span><div class="cs-tools">' +
'<button class="cs-btn cs-btn-sm" data-cs-act="turn-prev"' + (S.turn <= 0 ? " disabled" : "") + ">" + L("上一条", "Previous") + "</button>" +
'<button class="cs-btn cs-btn-sm" data-cs-act="turn-next"' + (S.turn >= turns.length - 1 ? " disabled" : "") + ">" + L("下一条", "Next") + "</button></div>" : "") +
(hasVisual(c.artifact) ? '<button class="cs-btn cs-btn-sm" data-cs-act="doc">' + L("查看完整文档", "View Full Document") + "</button>" : "") +
'</div><div class="cs-dlg-doc-body">' +
(hasDoc ? turns.slice(0, S.turn + 1).map(function (t, i) { return docParas(t.doc_delta, i === S.turn); }).join("") : L("访谈过程中还没有沉淀出文档内容。", "No document content has been produced during the interview yet.")) +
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
if (!steps.length) return '<div class="cs-empty">' + L("没有附上命令执行记录。", "No command execution trace was attached.") + "</div>";
return '<div class="cs-term" data-cs-term><div class="cs-term-bar"><span class="cs-term-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
"<span>" + L("命令执行记录 · " + steps.length + " 步", "Command Trace · " + steps.length + (steps.length === 1 ? " step" : " steps")) + '</span><button class="cs-term-btn" data-cs-act="replay">' + L("逐步重放", "Replay Step by Step") + "</button></div>" +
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
var fixed = hasVisual(c.artifact) ? '<div class="cs-ab is-single" style="margin-top:16px">' + pane(L("修正后", "After Fix"), true, c.artifact, null, { key: "fixed", empty: "" }) + "</div>" : "";
return auditBlock(c, true) + fixed;
}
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
body.innerHTML = visual(p, { key: "inline-part-" + i, label: text(p.label) || L("执行过程页", "Process Page"), empty: L("这一页还没有内容。", "This page has no content yet.") });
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
stage.innerHTML = '<div class="cs-empty">' + L("这个页面没有附上实战案例。", "No live case was attached to this page.") + "</div>";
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
return names.length ? names.join(" / ") : L("同题多风格", "Multi-Variant");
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
'<span class="cs-hero-text"><span class="cs-hero-kicker">' + L("效果最好的案例 · 点击查看", "Best-Result Case · Click to View") + "</span>" +
(text(hp.summary) ? '<span class="cs-hero-summary">' + esc(hp.summary) + "</span>" : "") + "</span>" +
(text(hp.metric_highlight) ? '<span class="cs-hero-metric">' + esc(hp.metric_highlight) + "</span>" : "");
}
function syncBar() {
var allTags = uniq([].concat.apply([], S.cases.map(function (x) { return strList(x.tags); })));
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
'<button class="cs-pill' + (S.tag ? "" : " is-on") + '" data-cs-act="tag" data-cs-val="">' + L("全部", "All") + "</button>" +
filterTags.map(function (t) { return '<button class="cs-pill' + (S.tag === t ? " is-on" : "") + '" data-cs-act="tag" data-cs-val="' + esc(t) + '"><span>' + esc(t) + "</span></button>"; }).join("");
navEl.innerHTML = !showNav ? "" : vis.map(function (i) {
var n = S.nav[i].ids.length;
return '<button class="cs-pill' + (i === S.navIndex ? " is-on" : "") + '" data-cs-act="nav" data-cs-val="' + i + '"><span>' + esc(navTitle(S.nav[i])) + "</span>" +
(n > 1 ? '<span class="cs-pill-num">' + n + "</span>" : "") + "</button>";
}).join("");
countEl.textContent = S.cases.length ? L("共 " + S.cases.length + " 个案例", S.cases.length + (S.cases.length === 1 ? " case" : " cases") + " in total") : "";
renderHero();
footEl.textContent = S.cases.length ? L("本页含 " + S.cases.length + " 个真实案例；其余内容（剧本、步骤）是 AI 依据源文件写的示例，不是真实执行记录。", "This page contains " + S.cases.length + " real case(s); the remaining content (scripts, steps) is an AI-written example based on the source files, not a real execution record.") : "";
}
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
grip.setAttribute("aria-valuetext", L("改造前占 " + pct + "%", "Before takes " + pct + "%"));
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
if (main) main.innerHTML = '<img src="' + esc(slides[S.slide]) + '" alt="' + L("第 " + (S.slide + 1) + " 页", "Slide " + (S.slide + 1)) + '" loading="lazy">';
var count = host.querySelector("[data-cs-slide-count]");
if (count) count.textContent = S.slide + 1 + " / " + slides.length;
host.querySelectorAll(".cs-slide-dot").forEach(function (d, k) { d.classList.toggle("is-on", k === S.slide); });
}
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
function openDialog(d) { if (!d.open) d.showModal(); }
function closeDialog(d) { if (d === zoomDlg) S.lb = null; if (d.open) d.close(); }
[drawer, zoomDlg].forEach(function (d) {
d.addEventListener("click", function (e) { if (e.target === d) closeDialog(d); });
});
zoomDlg.addEventListener("close", function () { S.lb = null; });
zoomDlg.addEventListener("keydown", function (e) {
if (!S.lb || S.lb.images.length < 2) return;
if (e.key === "ArrowLeft") stepLightbox(-1);
else if (e.key === "ArrowRight") stepLightbox(1);
});
function renderLightbox() {
var lb = S.lb;
zoomDlg.innerHTML = '<div class="cs-lb"><img class="cs-lb-img" src="' + esc(lb.images[lb.index]) + '" alt="' + esc(lb.title) + " " + (lb.index + 1) + '">' +
'<div class="cs-lb-nav"><button class="cs-lb-btn cs-lb-prev" data-cs-act="lb-prev" aria-label="' + L("上一张", "Previous image") + '"' + (lb.images.length < 2 ? " hidden" : "") + "></button>" +
'<button class="cs-lb-btn cs-lb-next" data-cs-act="lb-next" aria-label="' + L("下一张", "Next image") + '"' + (lb.images.length < 2 ? " hidden" : "") + "></button></div>" +
'<span class="cs-lb-count">' + (lb.index + 1) + " / " + lb.images.length + '</span><button class="cs-btn cs-close" data-cs-act="dialog-close">' + L("关闭", "Close") + "</button></div>";
zoomDlg.focus();
}
function stepLightbox(d) {
if (!S.lb) return;
var n = S.lb.images.length;
S.lb.index = (S.lb.index + d + n) % n;
renderLightbox();
}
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
'<button class="cs-btn cs-close" data-cs-act="dialog-close">' + L("关闭", "Close") + '</button></div><div class="cs-dialog-body">' + visual(view, { key: "zoom", label: title }) + "</div></div>";
zoomDlg.focus();
openDialog(zoomDlg);
}
function openProcess() {
var parts = list(cur().process_parts).filter(function (p) { return p && (p.html || safeUrl(p.html_src)); });
if (!parts.length) return;
S.part = 0;
drawer.innerHTML = '<div class="cs-dialog-box"><div class="cs-dialog-head"><strong class="cs-dialog-title">' + L("执行过程页", "Process Pages") + '</strong><div class="cs-tabs">' +
parts.map(function (p, i) { return '<button class="cs-tab' + (i === 0 ? " is-on" : "") + '" data-cs-act="part" data-cs-val="' + i + '">' + esc(text(p.label) || L("过程 " + (i + 1), "Process " + (i + 1))) + "</button>"; }).join("") +
'</div><button class="cs-btn cs-close" data-cs-act="dialog-close">' + L("关闭", "Close") + '</button></div><div class="cs-dialog-body" data-cs-drawer-body></div></div>';
mountPart(0);
openDialog(drawer);
}
function mountPart(i) {
var p = list(cur().process_parts)[i];
var body = drawer.querySelector("[data-cs-drawer-body]");
if (!p || !body || body.dataset.mounted === String(i)) return;
body.dataset.mounted = String(i);
body.innerHTML = visual(p, { key: "part-" + i, label: text(p.label) || L("执行过程页", "Process Page"), empty: L("这一页还没有内容。", "This page has no content yet.") });
hydrateShadows(body);
drawer.querySelectorAll('[data-cs-act="part"]').forEach(function (b) { b.classList.toggle("is-on", Number(b.getAttribute("data-cs-val")) === i); });
}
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
function sourceText(c) {
var a = c.artifact || {};
if (typeof a.html === "string" && a.html.trim()) {
var h = String(a.html);
return h.length > MAX_SRC ? h.slice(0, MAX_SRC) + L("\n\n……源码过长，已截断。完整源码请用「新窗口打开」后另存。", "\n\n...Source is too long and was truncated. Use \"Open in New Window\" to save the full source.") : h;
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
b.textContent = S.tall ? L("复原高度", "Reset Height") : L("加高", "Taller");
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
el.textContent = S.fit ? L("固定高度", "Fixed Height") : L("按内容撑开", "Fit Content");
applyAllDevices();
break;
}
case "open": {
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
el.textContent = showing ? L("收起源码", "Hide Source") : L("查看源码", "View Source");
if (showing && !pre.dataset.loaded) {
pre.dataset.loaded = "1";
var body = sourceText(c);
if (body) pre.textContent = body;
else {
pre.textContent = L("正在读取源码…", "Loading source...");
fetch(safeUrl(a.html_src)).then(function (r) { return r.text(); }).then(function (t) {
pre.textContent = t.length > MAX_SRC ? t.slice(0, MAX_SRC) + L("\n\n……源码过长，已截断。", "\n\n...Source is too long and was truncated.") : t;
}).catch(function () {
pre.textContent = L("当前浏览器不允许脚本读取本地文件。请用「新窗口打开」查看，或直接打开该文件。", "The browser does not allow scripts to read local files. Use \"Open in New Window\" or open the file directly.");
});
}
}
break;
}
case "img": {
var imgs = list(a.images).map(safePic).filter(Boolean);
if (imgs.length) { S.lb = { images: imgs, index: Math.max(0, Math.min(imgs.length - 1, Number(val) || 0)), title: c.title || L("生成结果", "Generated Result") }; renderLightbox(); openDialog(zoomDlg); }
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
el.textContent = show ? L("收起源码", "Hide Source") : L("查看源码", "View Source");
if (show && !sp.dataset.loaded) {
sp.dataset.loaded = "1";
if (typeof a.html === "string" && a.html.trim()) sp.textContent = String(a.html).slice(0, MAX_SRC);
else {
sp.textContent = L("正在读取源码…", "Loading source...");
fetch(safeUrl(sp.dataset.src)).then(function (r) { return r.text(); }).then(function (t) { sp.textContent = t.slice(0, MAX_SRC); })
.catch(function () { sp.textContent = L("当前浏览器不允许脚本读取本地文件。请用「下载 SVG」保存后查看。", "The browser does not allow scripts to read local files. Use \"Download SVG\" to save and inspect it."); });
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
case "doc": enlarge(c.title + L(" · 文档", " · Document"), a); break;
case "finding": selectFinding(val, "list"); break;
case "dot": selectFinding(val, "dot"); break;
case "sev": { S.sev = val; paintSeg("sev"); paintFindings(); break; }
case "turn": { S.turn = Number(val) || 0; paintDialogue(); break; }
case "turn-prev": { if (S.turn > 0) { S.turn--; paintDialogue(); } break; }
case "turn-next": { if (S.turn < list(c.dialogue_turns).length - 1) { S.turn++; paintDialogue(); } break; }
case "replay": playTerminal(root.querySelector("[data-cs-term]")); break;
case "subtab": activateSubtab(val || "result"); break;
case "case-lang": {
if (caseLangInfo && typeof caseLangInfo.onSelectCaseLang === "function" && val) {
caseLangInfo.onSelectCaseLang(val);
}
break;
}
case "inline-part": mountInlinePart(Number(val) || 0); break;
case "process": openProcess(); break;
case "part": mountPart(Number(val)); break;
case "dialog-close": { var d = el.closest("dialog"); if (d) closeDialog(d); break; }
case "brief": {
var b = root.querySelector("[data-cs-brief]");
if (b) { var open = b.classList.toggle("is-open"); el.textContent = open ? L("收起", "Collapse") : L("展开", "Expand"); }
break;
}
default: break;
}
});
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
pruneLive();
live.push({
root: root, ro: ro, heightId: S.heightId, show: showCase,
wantsHeight: function () { return S.fit && root.isConnected; },
fit: function (h) { S.fitH = Math.max(240, Math.min(6000, h)); applyAllDevices(); },
});
wireWindow();
var start = 0;
var hid = hashCase();
var defCid = caseLangInfo && text(caseLangInfo.defaultCaseId);
var defIdx = defCid ? S.cases.map(function (c) { return c.id; }).indexOf(defCid) : -1;
var heroIdx = S.cases.map(function (c) { return c.id; }).indexOf(text(lc.hero_preview && lc.hero_preview.case_id));
if (hid) {
var idx = S.cases.map(function (c) { return c.id; }).indexOf(hid);
var ni = S.nav.map(function (it) { return it.ids.indexOf(idx) >= 0; }).indexOf(true);
if (ni >= 0) start = ni;
} else if (defIdx >= 0) {
start = S.nav.map(function (it) { return it.ids.indexOf(defIdx) >= 0; }).indexOf(true);
if (start < 0) start = 0;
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
safeUrl: safeUrl,
safePic: safePic,
injectHeightAgent: injectHeightAgent,
deltaKind: deltaKind,
};
})();
