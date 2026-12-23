// M1: Zero-dependency headless Chrome/Edge CDP visual & interactive page auditor.
// Exercises every visible tab, scenario, env toggle, rule filter, and source drawer;
// asserts 0 console/runtime errors, 0 horizontal overflow, 0 out-of-bounds/overlapping
// SVG flow nodes, and optionally writes a 2-column Contact Sheet PNG (pure canvas).
import http from "node:http";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function findChromeBinary(override = null) {
  const candidates = [
    override,
    process.env.CHROME_PATH,
    process.env.CHROMIUM_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) || null;
}

export function resolveServeTarget(absHtml) {
  const dir = dirname(absHtml);
  const parent = dirname(dir);
  if (parent !== dir && existsSync(join(parent, "_runtime"))) {
    return {
      rootDir: parent,
      urlPath: `/${encodeURIComponent(basename(dir))}/${encodeURIComponent(basename(absHtml))}`,
    };
  }
  return { rootDir: dir, urlPath: `/${encodeURIComponent(basename(absHtml))}` };
}

export async function startStaticServer(rootDir) {
  const absRoot = resolve(rootDir);
  const server = http.createServer((req, res) => {
    const clean = decodeURIComponent((req.url || "/").split(/[?#]/)[0]).replace(/^\/+/, "");
    if (clean === "favicon.ico" && !existsSync(resolve(absRoot, clean))) {
      res.writeHead(204);
      res.end();
      return;
    }
    const target = resolve(absRoot, clean || "index.html");
    if (!target.startsWith(absRoot) || !existsSync(target) || statSync(target).isDirectory()) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[extname(target).toLowerCase()] || "application/octet-stream" });
    res.end(readFileSync(target));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, port: server.address().port };
}

export async function openCdpSession({ chromePath = null, width = 1280, height = 900 } = {}) {
  if (typeof WebSocket !== "function") {
    throw new Error("Node 20+ global WebSocket is required for CDP browser automation.");
  }
  const bin = findChromeBinary(chromePath);
  if (!bin) throw new Error("No Chrome/Chromium/Edge binary found (set CHROME_PATH to specify one).");

  const cdpPort = 9400 + Math.floor(Math.random() * 400);
  const profile = mkdtempSync(join(tmpdir(), "ps-cdp-"));
  const proc = spawn(
    bin,
    [
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${profile}`,
      "--headless=new",
      "--disable-gpu",
      ...(process.platform === "linux" ? ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"] : []),
      "--no-first-run",
      "--no-default-browser-check",
      `--window-size=${width},${height}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  let wsUrl = null;
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch { /* retrying */ }
    await sleep(180);
  }
  if (!wsUrl) {
    try { proc.kill(); } catch { /* ignore */ }
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
    throw new Error("Timed out waiting for headless Chrome DevTools endpoint.");
  }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let seq = 0;
  const pending = new Map();
  const consoleErrors = [];
  const exceptions = [];

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message));
      else res(m.result);
    } else if (m.method === "Runtime.exceptionThrown") {
      exceptions.push(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || "Runtime exception");
    } else if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "error") {
      consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (m.method === "Log.entryAdded" && m.params?.entry?.level === "error") {
      consoleErrors.push(m.params.entry.text || "Log error");
    }
  };

  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || "Evaluation failed");
    }
    return r.result?.value;
  };
  const setViewport = async (w, h) => {
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  };
  const navigate = async (url, waitMs = 600) => {
    await send("Page.navigate", { url });
    await sleep(waitMs);
  };
  const screenshotBase64 = async () => {
    const r = await send("Page.captureScreenshot", { format: "png", fromSurface: true });
    return r.data;
  };
  const close = async () => {
    try { ws.close(); } catch { /* ignore */ }
    try { proc.kill(); } catch { /* ignore */ }
    await sleep(250);
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  return { send, evaluate, setViewport, navigate, screenshotBase64, consoleErrors, exceptions, close };
}

async function composeContactSheet(cdp, shots, outPath) {
  if (!shots.length || !outPath) return null;
  const cols = shots.length >= 4 ? 2 : shots.length;
  const tileW = 640;
  const tileH = 420;
  const headerH = 30;
  const pad = 16;
  const rows = Math.ceil(shots.length / cols);
  const totalW = pad + cols * (tileW + pad);
  const totalH = pad + rows * (tileH + headerH + pad);

  const b64 = await cdp.evaluate(`(async () => {
    const shots = ${JSON.stringify(shots)};
    const cols = ${cols}, tileW = ${tileW}, tileH = ${tileH}, headerH = ${headerH}, pad = ${pad};
    const canvas = document.createElement("canvas");
    canvas.width = ${totalW};
    canvas.height = ${totalH};
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#18181B";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < shots.length; i++) {
      const col = i % cols, row = Math.floor(i / cols);
      const x = pad + col * (tileW + pad);
      const y = pad + row * (tileH + headerH + pad);
      ctx.fillStyle = "#27272A";
      ctx.fillRect(x, y, tileW, headerH);
      ctx.fillStyle = "#F4F4F5";
      ctx.font = "600 13px ui-monospace, SFMono-Regular, Menlo, sans-serif";
      ctx.fillText(shots[i].label, x + 10, y + 19);
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = "data:image/png;base64," + shots[i].b64; });
      const scale = Math.min(tileW / img.width, tileH / img.height);
      const dw = img.width * scale, dh = img.height * scale;
      ctx.fillStyle = "#09090B";
      ctx.fillRect(x, y + headerH, tileW, tileH);
      ctx.drawImage(img, x + (tileW - dw) / 2, y + headerH + (tileH - dh) / 2, dw, dh);
      ctx.strokeStyle = "#3F3F46";
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, tileW, tileH + headerH);
    }
    return canvas.toDataURL("image/png").split(",")[1];
  })()`);
  await mkdir(dirname(resolve(outPath)), { recursive: true });
  await writeFile(resolve(outPath), Buffer.from(b64, "base64"));
  return resolve(outPath);
}

/**
 * Audits a compiled PaintSkills detail HTML page in headless Chrome/Edge via CDP.
 *
 * @param {string} htmlPath path to compiled skill index.html
 * @param {object} [options]
 * @param {string|null} [options.outSheet=null] write a 2-column Contact Sheet PNG here
 * @param {number[]} [options.widths=[1280, 740]] viewport widths to check for horizontal overflow
 * @param {string|null} [options.chromePath=null] explicit Chrome/Edge binary path
 */
export async function auditPage(htmlPath, { outSheet = null, widths = [1280, 740], chromePath = null } = {}) {
  const absHtml = resolve(htmlPath);
  if (!existsSync(absHtml)) throw new Error(`HTML page not found: ${absHtml}`);

  const target = resolveServeTarget(absHtml);
  const { server, port } = await startStaticServer(target.rootDir);
  const cdp = await openCdpSession({ chromePath, width: widths[0] || 1280, height: 900 });
  const failures = [];
  const warnings = [];
  const shots = [];
  const metrics = { tabsVisited: [], scenariosChecked: 0, togglesChecked: 0, svgNodes: 0, widthsChecked: [] };

  try {
    const pageUrl = `http://127.0.0.1:${port}${target.urlPath}`;
    await cdp.navigate(pageUrl, 750);

    // 1. Check horizontal overflow across requested widths
    for (const w of widths) {
      await cdp.setViewport(w, 900);
      await sleep(220);
      const ov = await cdp.evaluate(`(() => ({
        innerWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        title: document.title,
      }))()`);
      metrics.widthsChecked.push({ width: w, scrollWidth: ov.scrollWidth });
      if (ov.scrollWidth > ov.innerWidth + 2) {
        failures.push(`Horizontal overflow at ${w}px: scrollWidth=${ov.scrollWidth} > innerWidth=${ov.innerWidth}`);
      }
      if (outSheet && w !== (widths[0] || 1280)) {
        shots.push({ label: `Overview (${w}px narrow)`, b64: await cdp.screenshotBase64() });
      }
    }

    // Restore primary viewport
    const mainW = widths[0] || 1280;
    await cdp.setViewport(mainW, 900);
    await sleep(200);

    // 2. Visit every visible main tab and inspect content
    const visibleTabs = await cdp.evaluate(`[...document.querySelectorAll(".main-tab")].filter(b => !b.hidden).map(b => ({ id: b.dataset.tab, label: b.textContent.trim() }))`);
    for (const tab of visibleTabs) {
      await cdp.evaluate(`document.querySelector('.main-tab[data-tab="${tab.id}"]')?.click()`);
      await sleep(260);
      const check = await cdp.evaluate(`(() => {
        const panel = document.getElementById("${tab.id}");
        const imgs = [...(panel?.querySelectorAll("img") || [])].filter(i => !i.hidden);
        const brokenImgs = imgs.filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute("src"));
        const iframes = [...(panel?.querySelectorAll("iframe") || [])].map(f => ({
          h: Math.round(f.getBoundingClientRect().height),
          src: f.getAttribute("src") || (f.hasAttribute("srcdoc") ? "[srcdoc]" : ""),
        }));
        return {
          active: panel?.classList.contains("active"),
          textLen: (panel?.textContent || "").trim().length,
          brokenImgs,
          iframes,
        };
      })()`);
      metrics.tabsVisited.push(tab.id);
      if (!check.active || check.textLen < 20) {
        failures.push(`Tab "${tab.id}" rendered empty or inactive (active=${check.active}, textLen=${check.textLen})`);
      }
      if (check.brokenImgs.length) {
        failures.push(`Tab "${tab.id}" has broken image(s): ${check.brokenImgs.join(", ")}`);
      }
      for (const f of check.iframes) {
        if (f.h < 80) warnings.push(`Tab "${tab.id}" iframe height unusually small (${f.h}px, src=${f.src})`);
      }

      // Tab 2 specific geometric & interactive exhaustion
      if (tab.id === "tab-flow") {
        const flowRes = await cdp.evaluate(`(() => {
          const svg = document.getElementById("flowSvg");
          const vb = (svg?.getAttribute("viewBox") || "0 0 760 400").trim().split(/\\s+/).map(Number);
          const vbW = vb[2] || 760, vbH = vb[3] || 400;
          const nodes = [...(svg?.querySelectorAll(".svg-node") || [])].map(g => {
            const tr = g.getAttribute("transform") || "";
            const m = /translate\\(([-\\d.]+)[,\\s]+([-\\d.]+)\\)/.exec(tr);
            const r = g.querySelector("rect.node-box");
            return {
              id: g.dataset.node,
              x: m ? Number(m[1]) : 0,
              y: m ? Number(m[2]) : 0,
              w: Number(r?.getAttribute("width") || 0),
              h: Number(r?.getAttribute("height") || 0),
            };
          });
          const outOfBounds = nodes.filter(n => n.x < -2 || n.y < -2 || n.x + n.w > vbW + 2 || n.y + n.h > vbH + 2).map(n => n.id);
          const overlaps = [];
          for (let i = 0; i < nodes.length; i++) {
            for (let j = i + 1; j < nodes.length; j++) {
              const a = nodes[i], b = nodes[j];
              const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
              const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
              if (ox > 1 && oy > 1) overlaps.push(a.id + "<->" + b.id);
            }
          }
          // Exhaust every scenario and env toggle
          const scBtns = [...document.querySelectorAll("#scenarioPills button")];
          const emptyOutputs = [];
          for (const b of scBtns) {
            b.click();
            document.getElementById("btnNext")?.click();
            const outTxt = (document.getElementById("outColumn")?.textContent || "").trim();
            if (outTxt.length < 5) emptyOutputs.push(b.textContent.trim());
          }
          if (scBtns[0]) scBtns[0].click();
          const toggles = [...document.querySelectorAll("#envTogglesHost button")];
          for (const t of toggles) { t.click(); t.click(); }
          return {
            nodeCount: nodes.length,
            outOfBounds,
            overlaps,
            scenarios: scBtns.length,
            toggles: toggles.length,
            emptyOutputs,
          };
        })()`);
        metrics.svgNodes = flowRes.nodeCount;
        metrics.scenariosChecked = flowRes.scenarios;
        metrics.togglesChecked = flowRes.toggles;
        if (flowRes.outOfBounds.length) failures.push(`Flow SVG node(s) outside viewBox: ${flowRes.outOfBounds.join(", ")}`);
        if (flowRes.overlaps.length) failures.push(`Flow SVG overlapping node(s): ${flowRes.overlaps.join(", ")}`);
        if (flowRes.emptyOutputs.length) failures.push(`Empty output card on scenario(s): ${flowRes.emptyOutputs.join(", ")}`);
      }

      // Tab 3 rule drawer smoke check
      if (tab.id === "tab-rules") {
        const drawerOk = await cdp.evaluate(`(() => {
          const btn = document.querySelector("#tab-rules [data-open-src], #tab-rules .rule-src-btn, #btnInspectCurNode");
          if (!btn) return { tested: false };
          btn.click();
          const drawer = document.getElementById("sourceDrawer");
          const opened = Boolean(drawer && drawer.classList.contains("open"));
          const codeLen = (document.getElementById("drawerCode")?.textContent || "").trim().length;
          document.getElementById("drawerClose")?.click();
          return { tested: true, opened, codeLen };
        })()`);
        if (drawerOk.tested && (!drawerOk.opened || drawerOk.codeLen === 0)) {
          failures.push("Source inspector drawer failed to open with snippet content.");
        }
      }

      if (outSheet) {
        shots.push({ label: `${tab.label} (${mainW}px)`, b64: await cdp.screenshotBase64() });
      }
    }

    if (cdp.exceptions.length) {
      failures.push(...cdp.exceptions.map((e) => `Uncaught exception: ${e}`));
    }
    if (cdp.consoleErrors.length) {
      failures.push(...cdp.consoleErrors.map((e) => `Console error: ${e}`));
    }

    const sheetPath = outSheet ? await composeContactSheet(cdp, shots, outSheet) : null;
    return {
      ok: failures.length === 0,
      htmlPath: absHtml,
      sheetPath,
      failures,
      warnings,
      metrics,
    };
  } finally {
    await cdp.close();
    server.close();
  }
}
