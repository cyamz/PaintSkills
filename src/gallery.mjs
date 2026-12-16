import { readdir, readFile, writeFile, mkdir, access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { buildSkillHtml } from "./builder.mjs";
import { validateSkillIr } from "./validator.mjs";

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderGalleryHtml(entries) {
  const safeEntries = JSON.stringify(entries).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="paper">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PaintSkills Gallery — 开源 Agent Skills 可视化说明书画廊</title>
  <style>
    :root, [data-theme="archify"] {
      --bg: #0B0E14; --surface: #131823; --subtle: #0F141E; --border: #232C3D; --border-s: #36455E;
      --ink1: #F1F5F9; --ink2: #94A3B8; --ink3: #64748B; --accent: #38BDF8; --accent-soft: rgba(56,189,248,.14);
      --ok: #34D399; --grid: radial-gradient(rgba(56,189,248,.14) 1px, transparent 1px);
    }
    [data-theme="paper"] {
      --bg: #ECEAE4; --surface: #FFFFFF; --subtle: #F4F1EA; --border: #D9D5CB; --border-s: #BDB6A8;
      --ink1: #1A1A1A; --ink2: #55534E; --ink3: #7A776F; --accent: #8A2E1F; --accent-soft: rgba(138,46,31,.1);
      --ok: #2F6B3A; --grid: radial-gradient(#D4CEC2 1px, transparent 1px);
    }
    [data-theme="blueprint"] {
      --bg: #0A192F; --surface: #112240; --subtle: #0D1F3A; --border: #233D66; --border-s: #3A5F94;
      --ink1: #E6F1FF; --ink2: #A8B2D1; --ink3: #7285A8; --accent: #64FFDA; --accent-soft: rgba(100,255,218,.12);
      --ok: #64FFDA; --grid: linear-gradient(rgba(100,255,218,.06) 1px, transparent 1px), linear-gradient(90deg, rgba(100,255,218,.06) 1px, transparent 1px);
    }
    [data-theme="swiss"] {
      --bg: #F8FAFC; --surface: #FFFFFF; --subtle: #F1F5F9; --border: #0F172A; --border-s: #0F172A;
      --ink1: #0F172A; --ink2: #334155; --ink3: #64748B; --accent: #EA580C; --accent-soft: rgba(234,88,12,.1);
      --ok: #15803D; --grid: radial-gradient(#CBD5E1 1px, transparent 1px);
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background-color: var(--bg); background-image: var(--grid); background-size: 22px 22px;
      color: var(--ink1); font-family: "Inter", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
      font-size: 14px; line-height: 1.6; min-height: 100vh;
    }
    .mono { font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; }
    a { color: inherit; text-decoration: none; }
    header {
      position: sticky; top: 0; z-index: 20; background: var(--surface); border-bottom: 1px solid var(--border);
      padding: 12px 24px; display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
    }
    .brand { display: flex; align-items: center; gap: 10px; }
    .logo { width: 30px; height: 30px; border-radius: 6px; background: var(--accent); color: var(--bg); display: grid; place-items: center; font-weight: 800; }
    .themes { display: flex; gap: 4px; background: var(--subtle); border: 1px solid var(--border); padding: 3px; border-radius: 6px; }
    .tbtn { background: none; border: 0; color: var(--ink2); padding: 4px 10px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; }
    .tbtn.active { background: var(--accent); color: var(--bg); }
    main { max-width: 1240px; margin: 0 auto; padding: 32px 20px 64px; }
    .hero { margin-bottom: 26px; display: flex; justify-content: space-between; align-items: flex-end; gap: 18px; flex-wrap: wrap; }
    .hero h1 { font-size: 28px; font-weight: 800; letter-spacing: -0.02em; margin-bottom: 6px; }
    .hero p { color: var(--ink2); max-width: 68ch; }
    .controls { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }
    .pills { display: flex; gap: 6px; flex-wrap: wrap; }
    .pill {
      padding: 6px 12px; border-radius: 6px; border: 1px solid var(--border); background: var(--surface);
      color: var(--ink2); font-size: 12.5px; font-weight: 600; cursor: pointer;
    }
    .pill.active { background: var(--accent); color: var(--bg); border-color: var(--accent); }
    .search {
      padding: 7px 12px; border-radius: 6px; border: 1px solid var(--border); background: var(--surface);
      color: var(--ink1); min-width: 240px; outline: none;
    }
    .search:focus { border-color: var(--accent); }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 18px; }
    .card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 10px; overflow: hidden;
      display: flex; flex-direction: column; transition: border-color 0.15s, transform 0.15s;
    }
    .card:hover { border-color: var(--accent); transform: translateY(-2px); }
    .card-preview { background: var(--subtle); border-bottom: 1px solid var(--border); padding: 10px; }
    .card-preview img { width: 100%; height: auto; display: block; border-radius: 6px; }
    .card-body { padding: 16px; display: flex; flex-direction: column; gap: 9px; flex: 1; }
    .tag { display: inline-block; font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 4px; background: var(--accent-soft); color: var(--accent); }
    .tag-ok { background: rgba(52,211,153,.14); color: var(--ok); }
    .card-foot { margin-top: auto; padding-top: 10px; border-top: 1px dashed var(--border); display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--ink3); }
    .dropzone {
      margin-top: 32px; background: var(--surface); border: 1.5px dashed var(--border-s); border-radius: 10px;
      padding: 20px; text-align: center; color: var(--ink2); transition: border-color 0.15s, background 0.15s;
    }
    .dropzone.over { border-color: var(--accent); background: var(--accent-soft); }
    .drop-result { margin-top: 12px; text-align: left; display: none; background: var(--subtle); border: 1px solid var(--border); border-radius: 8px; padding: 14px; font-size: 12.5px; }
    .drop-result.open { display: block; }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <div class="logo">P</div>
      <strong>PaintSkills</strong>
      <span class="mono" style="font-size:12px;color:var(--ink3);">Static Skill Atlas</span>
    </div>
    <div class="themes">
      <button class="tbtn" data-t="archify">深空夜航</button>
      <button class="tbtn active" data-t="paper">暖纸期刊</button>
      <button class="tbtn" data-t="blueprint">工程蓝图</button>
      <button class="tbtn" data-t="swiss">瑞士极简</button>
    </div>
  </header>

  <main>
    <section class="hero">
      <div>
        <h1>Agent Skills 可视化说明书画廊</h1>
        <p>每个页面均由 <code>skill-ir.json</code> 经零依赖确定性引擎编译而成：统一 IPO 流转、5 标签页零删减架构、4 套视觉主题瞬切、离线双击即开。</p>
      </div>
      <div class="mono" style="font-size:12px;color:var(--accent);">npx paintskills scan &amp;&amp; validate &amp;&amp; build</div>
    </section>

    <div class="controls">
      <div class="pills" id="topoPills">
        <button class="pill active" data-topo="all">全部拓扑</button>
        <button class="pill" data-topo="router">Router 路由分流</button>
        <button class="pill" data-topo="pipeline">Pipeline 流水线</button>
        <button class="pill" data-topo="filter">Filter 滤镜栈</button>
        <button class="pill" data-topo="loop">Loop 乒乓循环</button>
      </div>
      <input class="search" id="searchBox" type="search" placeholder="搜索 Skill 名称、标签或规则..." />
    </div>

    <div class="grid" id="galleryGrid"></div>

    <section class="dropzone" id="dropzone">
      <strong>拖入本地 <code>skill-ir.json</code> 即时体检（读取字段、给提示）</strong>
      <p style="font-size:12.5px;margin-top:4px;">纯前端本地解析，不上传任何数据；不跑 G1–G6 校验，字体与画布边界要等 <code>npx paintskills validate</code> 才查得到。</p>
      <input type="file" id="irFileInput" accept=".json" style="margin-top:10px;" />
      <div class="drop-result" id="dropResult"></div>
    </section>
  </main>

  <script>
    const ENTRIES = ${safeEntries};
    let activeTopo = "all";
    let query = "";

    function esc(s) { return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

    function renderGrid() {
      const q = query.trim().toLowerCase();
      const items = ENTRIES.filter((e) => {
        const mt = activeTopo === "all" || e.topology === activeTopo;
        const mq = !q || (e.name + e.slug + e.tagline + e.topology).toLowerCase().includes(q);
        return mt && mq;
      });
      document.getElementById("galleryGrid").innerHTML = items.map((e) => \`
        <a class="card" href="./\${esc(e.id)}/index.html">
          <div class="card-preview"><img src="./\${esc(e.id)}/card.svg" alt="\${esc(e.name)} preview card" loading="lazy" /></div>
          <div class="card-body">
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <span class="tag mono">\${esc(e.topology.toUpperCase())}</span>
              <span class="tag mono">\${esc(e.slug)}</span>
              \${e.hasLiveCase ? '<span class="tag tag-ok">含实战表现</span>' : '<span class="tag">省Token默认</span>'}
            </div>
            <h2 style="font-size:16px;">\${esc(e.name)}</h2>
            <p style="font-size:13px;color:var(--ink2);">\${esc(e.tagline)}</p>
            <div class="card-foot">
              <span class="mono">\${e.nodes} 节点 · \${e.rules} 条规则 · \${e.tokensFull} tok</span>
              <span style="color:var(--accent);font-weight:700;">打开交互页 ›</span>
            </div>
          </div>
        </a>
      \`).join("") || '<p style="color:var(--ink3);">没有匹配的 Skill 案例。</p>';
    }

    document.querySelectorAll(".tbtn").forEach((b) => b.addEventListener("click", () => {
      document.documentElement.setAttribute("data-theme", b.dataset.t);
      document.querySelectorAll(".tbtn").forEach((x) => x.classList.toggle("active", x === b));
    }));
    document.querySelectorAll("[data-topo]").forEach((b) => b.addEventListener("click", () => {
      activeTopo = b.dataset.topo;
      document.querySelectorAll("[data-topo]").forEach((x) => x.classList.toggle("active", x === b));
      renderGrid();
    }));
    document.getElementById("searchBox").addEventListener("input", (e) => { query = e.target.value; renderGrid(); });

    function inspectLocalIr(text) {
      const box = document.getElementById("dropResult");
      box.classList.add("open");
      try {
        const ir = JSON.parse(text);
        const nodes = ir.flow?.nodes?.length || 0;
        const scs = ir.flow?.scenarios?.length || 0;
        const rules = (ir.catalog || []).reduce((a, g) => a + (g.items?.length || 0), 0);
        const hits = (ir.flow?.scenarios || []).filter((s) => s.outcome === "hit").length;
        const misses = (ir.flow?.scenarios || []).filter((s) => s.outcome === "miss").length;
        const entry = Number(ir.meta?.token_budget?.entry ?? 0);
        const full = Number(ir.meta?.token_budget?.full ?? 0);
        const notes = [];
        if (!ir.meta?.id || !ir.meta?.slug) notes.push("缺 meta.id / meta.slug，build 会直接拒绝。");
        if (!["router", "pipeline", "filter", "loop"].includes(ir.flow?.topology)) notes.push("flow.topology 必须是 router / pipeline / filter / loop。");
        if (nodes < 3) notes.push("节点少于 3 个，G4 布局检查不执行。");
        if (!hits || !misses) notes.push("场景必须同时有 hit 和 miss 各至少 1 个（G5）。");
        if (entry > full) notes.push("token_budget.entry 大于 full，和扫描口径矛盾。");
        if (!rules) notes.push("catalog 为空，第 3 个标签页会是空白。");
        box.innerHTML = \`
          <strong>✓ 已解析本地 IR：\${esc(ir.meta?.name || "Unnamed")} (\${esc(ir.meta?.slug || ir.meta?.id)})</strong><br/>
          拓扑：<code>\${esc(ir.flow?.topology)}</code> · 节点：<code>\${nodes}</code> · 场景：<code>\${scs}</code> · 全量规则：<code>\${rules}</code> · 入口/全量 Token：<code>\${ir.meta?.token_budget?.entry ?? 0} / \${ir.meta?.token_budget?.full ?? 0}</code><br/>
          \${notes.length ? \`<div style="margin-top:8px;">逐项检查发现 <strong>\${notes.length}</strong> 处要补：<ul style="margin:6px 0 0 18px;">\${notes.map((n) => \`<li>\${esc(n)}</li>\`).join("")}</ul></div>\` : '<div style="margin-top:8px;color:#4ADE80;">逐项检查没发现问题；完整校验仍需在本地跑一次 validate。</div>'}
          <span style="color:var(--ink3);">结果仅为现场读出的字段，不代表校验通过。本地执行 <code>npx paintskills validate &lt;ir.json&gt; --manifest .scan/scan-manifest.json</code>，再 <code>npx paintskills build &lt;ir.json&gt;</code> 生成完整单文件离线交互页。</span>
        \`;
      } catch (err) {
        box.innerHTML = \`<strong style="color:#F87171;">JSON 解析失败：</strong>\${esc(err.message)}\`;
      }
    }

    const dz = document.getElementById("dropzone");
    dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("over"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("over"));
    dz.addEventListener("drop", (e) => {
      e.preventDefault(); dz.classList.remove("over");
      const file = e.dataTransfer.files?.[0];
      if (file) file.text().then(inspectLocalIr);
    });
    document.getElementById("irFileInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) file.text().then(inspectLocalIr);
    });

    renderGrid();
  </script>
</body>
</html>`;
}

export async function buildGallery(examplesDir, outDir) {
  const absExamples = resolve(examplesDir);
  const absOut = resolve(outDir);
  await mkdir(absOut, { recursive: true });

  const dirents = await readdir(absExamples, { withFileTypes: true });
  const folders = dirents.filter((d) => d.isDirectory()).map((d) => d.name).sort();

  const entries = [];
  for (const dirName of folders) {
    const dirPath = join(absExamples, dirName);
    const irPath = join(dirPath, "skill-ir.json");
    if (!(await exists(irPath))) continue;

    const snippetsPath = (await exists(join(dirPath, "snippets.json"))) ? join(dirPath, "snippets.json") : null;
    const casePath = (await exists(join(dirPath, "live-case.json"))) ? join(dirPath, "live-case.json") : null;

    const ir = JSON.parse(await readFile(irPath, "utf-8"));
    const liveCase = casePath ? JSON.parse(await readFile(casePath, "utf-8")) : null;
    const check = validateSkillIr(ir, { liveCase });
    if (!check.ok) {
      const msg = check.errors.map((e) => `[${e.gate}] ${e.path}: ${e.message}`).join("\n");
      throw new Error(`Example "${dirName}" failed validation:\n${msg}`);
    }

    const itemOutDir = join(absOut, dirName);
    await buildSkillHtml({
      irPath,
      snippetsPath,
      casePath,
      outPath: join(itemOutDir, "index.html"),
      cardPath: join(itemOutDir, "card.svg"),
      homeHref: "../index.html",
    });

    entries.push({
      id: dirName,
      name: ir.meta?.name || dirName,
      slug: ir.meta?.slug || dirName,
      tagline: ir.meta?.tagline || "",
      topology: ir.flow?.topology || "router",
      hasLiveCase: Boolean(liveCase),
      nodes: check.stats.nodes,
      rules: check.stats.catalogItems,
      tokensEntry: ir.meta?.token_budget?.entry ?? 0,
      tokensFull: ir.meta?.token_budget?.full ?? 0,
    });
  }

  const indexPath = join(absOut, "index.html");
  await writeFile(indexPath, renderGalleryHtml(entries), "utf-8");
  await writeFile(join(absOut, "gallery-index.json"), JSON.stringify(entries, null, 2), "utf-8");

  return { outDir: absOut, indexPath, count: entries.length, entries };
}
