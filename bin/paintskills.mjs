#!/usr/bin/env node
import { resolve, relative, dirname } from "node:path";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { scanSkillDir } from "../src/scanner.mjs";
import { validateFiles } from "../src/validator.mjs";
import { buildSkillHtml } from "../src/builder.mjs";
import { buildGallery } from "../src/gallery.mjs";
import { importDesignSkill, loadDesignData } from "../src/design-import.mjs";
import { summarizeSkill } from "../src/skill-summary.mjs";
import { auditPage } from "../src/audit-page.mjs";
import { diffStale, patchIrFile } from "../src/diff-stale.mjs";
import { recordPage } from "../src/record.mjs";

const VERSION = createRequire(import.meta.url)("../package.json").version;
const BOOL_FLAGS = new Set(["help", "full-text", "audit-rules", "strict", "json", "refresh-hashes", "dry-run", "shared-runtime"]);

function printHelp() {
  console.log(`
PaintSkills CLI v${VERSION} — Zero-Dependency Agent Skill Visualizer

Commands:
  paintskills scan <skill-dir> [-o <out-dir>] [--full-text]
      Static directory scanner: extracts Frontmatter, token budgets, permissions,
      topology recommendation, archetype scores and verdict signals. Writes
      scan-manifest.json, snippets.json, outline.json and coverage.json.
      --full-text also writes fulltext/<safe-path>.txt (line-numbered full text).

  paintskills validate <skill-ir.json> [--manifest <scan-manifest.json>] [--case <live-case.json>] [--evidence <dir>]
      Fail-Closed G1-G7 validator: schema, anti-hallucination file/line bounds,
      zero-omission coverage, visual budgets, connectivity, sandbox safety, and
      rule-book integrity (counts in the verdict, prohibition titles).
      --evidence <dir> reads scan output (outline.json, coverage.json, fulltext/)
      to verify source_ref line numbers, headings and section coverage.
      --audit-rules       also list the source's hard-rule lines that no source_ref cites,
                          and the cards that cite a one-rule prohibition but are not redlines
                          (G7 review aid; needs --evidence with fulltext/, i.e. scan --full-text).

  paintskills build <skill-ir.json> [options]
      Compile single-file offline HTML (and optional 1200x520 README SVG card).
      Options:
        --snippets <path>     Source snippets JSON for Inspector Drawer
        --case <path>         Optional live-case.json for Tab 4 (off by default)
        --theme <name>        paper | archify | blueprint | swiss (default: paper)
        --out <path>          Output HTML path (default: ./dist/<id>.html)
        --home <href>         "返回首页" target (default: ../index.html)
        --card <path>         Optional static README card SVG path
        --assets-mode <mode>  inline | external — external copies oversized case HTML and
                              referenced media into <out>/assets/. Default: follow the
                              assets_mode the live-case itself declares, else inline.
        --home-label <text>   Custom back-link label written into buildMeta
        --trace <jsonl>       Optional Agent execution trace JSONL for Tab 2 replay

  paintskills audit-page <html-path> [--out-sheet <png>] [--widths 1280,740] [--strict]
      Headless Chrome/Edge CDP visual & interactive audit: checks every tab, scenario,
      env toggle, source drawer, SVG node bounds/overlaps, horizontal overflow, and
      console errors; optionally writes a 2-column Contact Sheet PNG.

  paintskills diff-stale <skill-ir.json> --source <skill-dir> [--refresh-hashes] [--json]
      Check all source_ref line ranges & sha256 hashes against live source files;
      classifies each citation as unchanged / shifted / stale / orphaned / unhashed.
      --refresh-hashes repairs shifted line ranges and backfills hashes in place.

  paintskills patch <skill-ir.json> <patch.json> [--base-hash <sha256:...>] [--dry-run]
      Apply an atomic RFC 6902 JSON Patch and run G1-G7 validation before writing.

  paintskills record <html-path> [--story <dir>] [--out <file.mp4|file.gif>] [--size 1280x720] [--fps <n>]
      Deterministic storyboard PNGs (--story) or GIF/MP4 video (--out, needs ffmpeg)
      driven by the #film=1 beat script (window.__paintFilm).

  paintskills build-batch <ir-root-dir> [options]
      Validate and compile every <ir-root-dir>/*/ containing skill-ir.json, then emit
      the design-site routing manifest (contract 01 §3). Fails the whole batch (exit 1)
      without writing a manifest when any example has validation errors.
      Options:
        --out <dir>             Output root; each skill goes to <out>/<design_id>/index.html
        --manifest-out <path>   paintskills-manifest.json target path
        --design-root <dir>     design repo root: manifest hrefs are relative to it and the
                                back-link label becomes ← 返回「<分组中文名>」
        --assets-mode <mode>    inline | external (default: external)
        --home-template <tmpl>  Back-link href template; "{group}" is replaced with
                                meta.category (default: "../../index.html#{group}")

  paintskills gallery <examples-dir> [options]
      Validate and compile all examples into a static GitHub Pages gallery
      (assets-mode external by default; writes gallery-index.json for the home page).
      Options:
        --out <dir>           Output site directory (default: ./site)
        --title <text>        Site title for <title>/brand/h1 (default: PaintSkills)
        --assets-mode <mode>  external (default) | inline | auto — passed to every build
        --shared-runtime      Share _runtime/paintskills.{css,js} across detail pages

  paintskills import-design <skill-ir.json> [options]
      Merge design-site data (install/links, guide, SKILL.md HTML, real case)
      into an existing IR and live-case. Keeps hand-authored flow/catalog.
      Since T2.4b the live-case is written as v1.1 (assets_mode external, unified
      cases[]) and example media/fonts are copied into <out-dir>/assets/.
      Options:
        --design <dir>      design repo root (default: ../design)
        --id <id>           skill id or slug (default: IR meta.id)
        --case <path>       existing live-case.json to merge the real case into
        --source <dir>      render the doc strip from <dir>/SKILL.md instead of the
                            design cache — use it when the target skill directory is
                            on disk and the page should show exactly that version
                            (the skills.sh cache can be an older one)
        --out <dir>         output directory (default: directory of the IR)
`);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "-h" || token === "--help") {
      flags.help = true;
    } else if (token === "-o") {
      flags.out = argv[++i];
    } else if (token.startsWith("--")) {
      const key = token.slice(2);
      if (BOOL_FLAGS.has(key)) {
        flags[key] = true;
      } else {
        const next = argv[i + 1];
        if (next && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const cmd = positionals[0];

  if (flags.help || !cmd) {
    printHelp();
    process.exit(0);
  }

  if (cmd === "scan") {
    const targetDir = positionals[1];
    if (!targetDir) {
      console.error("[PaintSkills] Error: missing <skill-dir>.");
      process.exit(1);
    }
    const outDir = flags.out || "./.paintskills";
    const fullText = flags["full-text"] === true;
    const res = await scanSkillDir(targetDir, { outDir, fullText });
    console.log(`[PaintSkills] Scanned ${res.manifest.files.length} files -> ${res.manifestPath}`);
    console.log(`  Skill ID  : ${res.manifest.skill_id}`);
    console.log(`  Tokens    : entry=${res.manifest.token_budget.entry}, full=${res.manifest.token_budget.full}`);
    console.log(`  Profile   : recommended=${res.manifest.recommended_profile} | fingerprint=${res.manifest.source_fingerprint}`);
    console.log(`  Topology  : recommended=${res.manifest.recommended_topology} (${JSON.stringify(res.manifest.topology_scores)})`);
    console.log(`  Archetype : recommended=${res.manifest.recommended_archetype} (${JSON.stringify(res.manifest.archetype_scores)})`);
    console.log(`  Perms     : ${res.manifest.permissions.join(", ")}`);
    console.log(`  Snippets  : ${res.snippetsPath}`);
    console.log(`  Outline   : ${res.outlinePath} (${res.outline.files.length} md files, ${res.outline.unsupported.length} unsupported)`);
    console.log(`  Coverage  : ${res.coveragePath} (${res.coverage.summary.files_total} files, ${res.coverage.summary.headings_total} headings)`);
    if (fullText) {
      console.log(`  FullText  : ${resolve(outDir, "fulltext")}`);
    }
    return;
  }

  if (cmd === "validate") {
    const irPath = positionals[1];
    if (!irPath) {
      console.error("[PaintSkills] Error: missing <skill-ir.json>.");
      process.exit(1);
    }
    const res = await validateFiles({
      irPath: resolve(irPath),
      manifestPath: flags.manifest ? resolve(flags.manifest) : null,
      casePath: flags.case ? resolve(flags.case) : null,
      evidenceDir: flags.evidence ? resolve(flags.evidence) : null,
      auditRules: flags["audit-rules"] === true,
    });
    for (const w of res.warnings) {
      console.warn(`  [WARN ${w.gate}] ${w.path}: ${w.message}`);
    }
    if (!res.ok) {
      console.error(`[PaintSkills] Validation FAILED (${res.errors.length} error(s)):`);
      for (const e of res.errors) {
        console.error(`  [FAIL ${e.gate}] ${e.path}: ${e.message}`);
      }
      process.exit(1);
    }
    console.log(`[PaintSkills] Validation PASSED (0 errors, ${res.warnings.length} warnings)`);
    console.log(`  Stats: ${res.stats.nodes} nodes, ${res.stats.edges} edges, ${res.stats.scenarios} scenarios (${res.stats.hitScenarios} hit / ${res.stats.missScenarios} miss), ${res.stats.catalogItems} rules`);
    return;
  }

  if (cmd === "build") {
    const irPath = positionals[1];
    if (!irPath) {
      console.error("[PaintSkills] Error: missing <skill-ir.json>.");
      process.exit(1);
    }
    // 缺省不传模式：builder 自动跟随 live-case 自己声明的 assets_mode，否则 inline。
    const assetsMode = flags["assets-mode"] === "external" ? "external" : flags["assets-mode"] === "inline" ? "inline" : undefined;
    const result = await buildSkillHtml({
      irPath: resolve(irPath),
      snippetsPath: flags.snippets ? resolve(flags.snippets) : null,
      casePath: flags.case ? resolve(flags.case) : null,
      themeOverride: typeof flags.theme === "string" ? flags.theme : null,
      outPath: flags.out ? resolve(flags.out) : null,
      cardPath: flags.card ? resolve(flags.card) : null,
      homeHref: typeof flags.home === "string" ? flags.home : "../index.html",
      assetsMode,
      homeLabel: typeof flags["home-label"] === "string" ? flags["home-label"] : null,
      tracePath: typeof flags.trace === "string" ? resolve(flags.trace) : null,
    });
    console.log(`[PaintSkills] Built offline guide -> ${result.outPath}`);
    if (result.cardOutPath) console.log(`[PaintSkills] Built README card  -> ${result.cardOutPath}`);
    if (result.templatesOutPath) console.log(`[PaintSkills] Built templates page -> ${result.templatesOutPath}`);
    console.log(`  Skill    : ${result.skillName} (${result.topology})`);
    console.log(`  Theme    : ${result.theme}`);
    console.log(`  LiveCase : ${result.hasLiveCase ? "attached (--case)" : "disabled (token-saving default)"}`);
    console.log(`  Assets   : ${result.assetsMode}${result.assets.length ? ` (${result.assets.length} files under assets/)` : ""}`);
    console.log(`  Size     : ${(result.bytes / 1024).toFixed(1)} KB`);
    return;
  }

  if (cmd === "build-batch") {
    const irRoot = positionals[1];
    if (!irRoot) {
      console.error("[PaintSkills] Error: missing <ir-root-dir>.");
      process.exit(1);
    }
    const rootDir = resolve(irRoot);
    const outRoot = resolve(typeof flags.out === "string" ? flags.out : "./site");
    const manifestOut = resolve(typeof flags["manifest-out"] === "string" ? flags["manifest-out"] : "./site/paintskills-manifest.json");
    const designRoot = typeof flags["design-root"] === "string" ? resolve(flags["design-root"]) : null;
    const assetsMode = flags["assets-mode"] === "inline" ? "inline" : "external"; // batch 默认 external
    const homeTemplate = typeof flags["home-template"] === "string" ? flags["home-template"] : "../../index.html#{group}";

    const dirents = await readdir(rootDir, { withFileTypes: true });
    const sampleDirs = dirents.filter((d) => d.isDirectory() && existsSync(resolve(rootDir, d.name, "skill-ir.json"))).map((d) => d.name).sort();
    if (!sampleDirs.length) {
      console.error(`[PaintSkills] No sample directory with skill-ir.json under ${rootDir}.`);
      process.exit(1);
    }

    // --- Pass 1: validate everything first; any error aborts the whole batch (no half manifest).
    const samples = [];
    const validationFailures = [];
    for (const name of sampleDirs) {
      const dirPath = resolve(rootDir, name);
      const irPath = resolve(dirPath, "skill-ir.json");
      const casePath = existsSync(resolve(dirPath, "live-case.json")) ? resolve(dirPath, "live-case.json") : null;
      const check = await validateFiles({ irPath, casePath });
      if (!check.ok) validationFailures.push({ name, errors: check.errors });
      samples.push({ name, dirPath, irPath, casePath, check });
    }
    if (validationFailures.length) {
      console.error(`[PaintSkills] Batch aborted: ${validationFailures.length} sample(s) failed validation:`);
      for (const f of validationFailures) {
        for (const e of f.errors) {
          console.error(`  [FAIL ${e.gate}] ${f.name} ${e.path}: ${e.message}`);
        }
      }
      process.exit(1);
    }

    // --- 分组中文名（--design-root 存在时返回文案写成 ← 返回「<分组中文名>」）。
    // design 的 data/skills.js 里分组对象的键是 id（没有 group 键）。
    let groupTitles = null;
    let designSkillIds = null;
    if (designRoot && existsSync(resolve(designRoot, "data", "skills.js"))) {
      try {
        const data = await loadDesignData(designRoot);
        groupTitles = new Map((data.groups || []).map((g) => [g.id, g.title]));
        designSkillIds = new Set((data.groups || []).flatMap((g) => (g.skills || []).map((s) => s.id)));
      } catch (err) {
        console.warn(`  [WARN build-batch] Could not load design data for group titles: ${err.message}`);
      }
    }

    // --- 同批 id 索引：related[].href 回填用。身份键（meta.id / design_id）命中才算指向同批的某个技能；
    // slug 只是别名（多技能仓库里常常是 "owner/repo"），单独放一张表：只靠它命中时不覆盖条目里已写明的链接。
    const irs = new Map();
    for (const s of samples) {
      irs.set(s.name, JSON.parse(await readFile(s.irPath, "utf-8")));
    }
    const batchIds = new Map(); // 身份键（id / design_id）-> design_id（输出目录名）
    for (const [name, ir] of irs) {
      const designId = ir.meta?.design_id || ir.meta?.id || name;
      for (const k of [ir.meta?.id, ir.meta?.design_id]) {
        if (k) batchIds.set(k, designId);
      }
    }
    const slugIds = new Map(); // slug -> design_id；与身份键撞车的 slug 不收（身份键优先）
    for (const ir of irs.values()) {
      const slug = ir.meta?.slug;
      if (slug && !batchIds.has(slug)) slugIds.set(slug, ir.meta?.design_id || ir.meta?.id);
    }

    const manifest = { schema_version: "1.0", generated_at: new Date().toISOString(), skills: {} };
    const hrefBase = designRoot || dirname(outRoot); // manifest href 相对 design-root（或 out 的父目录）
    const today = new Date().toISOString().slice(0, 10);
    let builtCount = 0;

    for (const s of samples) {
      const ir = irs.get(s.name);
      const designId = ir.meta?.design_id || ir.meta?.id || s.name;
      const category = ir.meta?.category || "other";
      if (designRoot && designSkillIds && !designSkillIds.has(designId)) {
        console.warn(`[WARN build-batch] ${designId} is not in the design data`);
      }

      // --- related[].href 回填：只作用于构建时的 IR 副本，不改写源文件。
      const buildIr = structuredClone(ir);
      if (Array.isArray(buildIr.related)) {
        buildIr.related = buildIr.related.map((r) => {
          const key = typeof r === "string" ? r : r?.id;
          if (!key || key === (ir.meta?.design_id || ir.meta?.id)) return r;
          const targetDesignId = batchIds.get(key) ?? slugIds.get(key);
          if (!targetDesignId) return r;
          // 只靠 slug 命中、而条目自己写了链接：多半是别名撞车（related 指向上游仓库 "owner/repo"，
          // 同批另一个技能的 slug 恰好也是它）——保留作者写明的链接；条目没写链接的照样回填。
          if (!batchIds.has(key) && typeof r !== "string" && typeof r.href === "string" && r.href.trim()) return r;
          const href = `../${targetDesignId}/index.html`;
          return typeof r === "string" ? { id: r, href } : { ...r, href };
        });
      }

      const homeHref = homeTemplate.replace(/\{group\}/g, category);
      let homeLabel = typeof flags["home-label"] === "string" ? flags["home-label"] : null;
      if (!homeLabel && groupTitles) {
        const title = groupTitles.get(category);
        if (title) homeLabel = `← 返回「${title}」`;
      }

      const itemOutDir = resolve(outRoot, designId);
      const result = await buildSkillHtml({
        irPath: s.irPath,
        irObject: buildIr, // related[].href 已回填的副本；源文件不回写
        snippetsPath: existsSync(resolve(s.dirPath, "snippets.json")) ? resolve(s.dirPath, "snippets.json") : null,
        casePath: s.casePath,
        outPath: resolve(itemOutDir, "index.html"),
        homeHref,
        homeLabel,
        assetsMode,
      });

      const summary = summarizeSkill(ir, s.casePath ? JSON.parse(await readFile(s.casePath, "utf-8")) : null);
      const toPosix = (p) => p.split("\\").join("/");
      const entry = {
        href: toPosix(relative(hrefBase, result.outPath)),
        templatesHref: result.templatesOutPath ? toPosix(relative(hrefBase, result.templatesOutPath)) : null,
        archetype: summary.archetype,
        hasLiveCase: summary.hasLiveCase,
        caseCount: summary.caseCount,
        presetCount: summary.presetCount,
        verdictHighlight: summary.verdictHighlight,
        updatedAt: today,
      };
      manifest.skills[designId] = entry;
      builtCount++;
      console.log(`[PaintSkills] Batch: ${designId} -> ${result.outPath}${result.templatesOutPath ? ` (+templates.html)` : ""} (${result.assets.length} asset files)`);
    }

    await mkdir(dirname(manifestOut), { recursive: true });
    await writeFile(manifestOut, `${JSON.stringify(manifest, null, 2)}\n`, "utf-8");
    console.log(`[PaintSkills] Batch complete: ${builtCount} skill(s) -> ${outRoot}`);
    console.log(`[PaintSkills] Manifest (design_id 键,契约 01 §3): ${manifestOut} (${Object.keys(manifest.skills).length} entries)`);
    return;
  }

  if (cmd === "import-design") {
    const irPath = positionals[1];
    if (!irPath) {
      console.error("[PaintSkills] Error: missing <skill-ir.json>.");
      process.exit(1);
    }
    const defaultDesign = existsSync(resolve("../design-skills")) ? "../design-skills" : "../design";
    const result = await importDesignSkill({
      irPath: resolve(irPath),
      casePath: flags.case ? resolve(flags.case) : null,
      designRoot: resolve(typeof flags.design === "string" ? flags.design : defaultDesign),
      id: typeof flags.id === "string" ? flags.id : null,
      outDir: flags.out ? resolve(flags.out) : null,
      sourceDir: typeof flags.source === "string" ? flags.source : null,
    });
    console.log(`[PaintSkills] Imported design data for ${result.skill.id} (${result.skill.tier})`);
    console.log(`  IR       : ${result.irPath}`);
    if (result.casePath) {
      console.log(`  LiveCase : ${result.casePath}${result.hasRealCase ? ` (v1.1 case attached, kind=${result.caseKind})` : ""}`);
    }
    if (result.assetsDir) console.log(`  Assets   : ${result.assetsDir} (${result.assets.length} files)`);
    console.log(`  Doc      : ${result.docBytes ? `${(result.docBytes / 1024).toFixed(1)} KB SKILL.md HTML` : "none"}`);
    return;
  }

  if (cmd === "gallery") {
    const examplesDir = positionals[1] || "./examples";
    const outDir = flags.out || "./site";
    const title = typeof flags.title === "string" ? flags.title : undefined;
    const rawMode = flags["assets-mode"];
    const assetsMode = rawMode === "external" || rawMode === "inline" || rawMode === "auto" ? rawMode : undefined;
    const sharedRuntime = flags["shared-runtime"] === true;
    const res = await buildGallery(examplesDir, outDir, { title, assetsMode, sharedRuntime });
    console.log(`[PaintSkills] Built static gallery (${res.count} skills${sharedRuntime ? ", shared runtime" : ""}) -> ${res.indexPath}`);
    return;
  }

  if (cmd === "audit-page") {
    const htmlPath = positionals[1];
    if (!htmlPath) {
      console.error("[PaintSkills] Error: missing <html-path>.");
      process.exit(1);
    }
    const widths = typeof flags.widths === "string"
      ? flags.widths.split(",").map((n) => Number(n.trim())).filter((n) => Number.isFinite(n) && n >= 320)
      : [1280, 740];
    const res = await auditPage(htmlPath, {
      outSheet: typeof flags["out-sheet"] === "string" ? flags["out-sheet"] : null,
      widths: widths.length ? widths : [1280, 740],
      chromePath: typeof flags.chrome === "string" ? flags.chrome : null,
    });
    if (flags.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(`[PaintSkills] Page audit ${res.ok ? "PASSED" : "FAILED"}: ${res.htmlPath}`);
      console.log(`  Tabs: ${res.metrics.tabsVisited.join(", ")} | SVG nodes: ${res.metrics.svgNodes} | Scenarios: ${res.metrics.scenariosChecked} | Toggles: ${res.metrics.togglesChecked}`);
      if (res.sheetPath) console.log(`  Contact sheet: ${res.sheetPath}`);
      for (const w of res.warnings) console.warn(`  [WARN] ${w}`);
      for (const f of res.failures) console.error(`  [FAIL] ${f}`);
    }
    if (!res.ok || (flags.strict && res.warnings.length > 0)) process.exit(1);
    return;
  }

  if (cmd === "diff-stale") {
    const irPath = positionals[1];
    const sourceDir = typeof flags.source === "string" ? flags.source : null;
    if (!irPath || !sourceDir) {
      console.error("[PaintSkills] Error: usage `paintskills diff-stale <skill-ir.json> --source <skill-dir>`.");
      process.exit(1);
    }
    const refreshHashes = flags["refresh-hashes"] === true;
    const res = await diffStale(irPath, sourceDir, { refreshHashes });
    if (refreshHashes && res.patchedIr) {
      await writeFile(resolve(irPath), JSON.stringify(res.patchedIr, null, 2) + "\n", "utf-8");
    }
    if (flags.json) {
      const { patchedIr: _drop, ...pub } = res;
      console.log(JSON.stringify(pub, null, 2));
    } else {
      const s = res.summary;
      console.log(`[PaintSkills] diff-stale (${res.ok ? "FRESH" : "STALE"}): total=${s.total}, unchanged=${s.unchanged}, shifted=${s.shifted}, unhashed=${s.unhashed}, stale=${s.stale}, orphaned=${s.orphaned}`);
      console.log(`  Fingerprint: ${res.sourceFingerprint}`);
      for (const it of res.items.filter((x) => x.status !== "unchanged")) {
        console.log(`  [${it.status.toUpperCase()}] ${it.kind}:${it.id} (${it.ref.file}) ${it.reason || (it.newLines ? `L${it.oldLines.join("-")} -> L${it.newLines.join("-")}` : it.actualHash || "")}`);
      }
      if (refreshHashes) console.log(`  Updated hashes/shifted lines in ${resolve(irPath)}`);
    }
    if (!res.ok) process.exit(1);
    return;
  }

  if (cmd === "patch") {
    const irPath = positionals[1];
    const patchPath = positionals[2];
    if (!irPath || !patchPath) {
      console.error("[PaintSkills] Error: usage `paintskills patch <skill-ir.json> <patch.json>`.");
      process.exit(1);
    }
    const res = await patchIrFile(irPath, patchPath, {
      baseHash: typeof flags["base-hash"] === "string" ? flags["base-hash"] : null,
      dryRun: flags["dry-run"] === true,
    });
    console.log(`[PaintSkills] Atomic patch ${flags["dry-run"] ? "verified (dry-run)" : "committed"}: ${res.baseHash} -> ${res.nextHash} (0 validation errors)`);
    return;
  }

  if (cmd === "record") {
    const htmlPath = positionals[1];
    if (!htmlPath) {
      console.error("[PaintSkills] Error: missing <html-path>.");
      process.exit(1);
    }
    let width = 1280;
    let height = 720;
    if (typeof flags.size === "string" && /^\d+x\d+$/i.test(flags.size)) {
      const [w, h] = flags.size.toLowerCase().split("x").map(Number);
      width = w;
      height = h;
    }
    const res = await recordPage(htmlPath, {
      outPath: typeof flags.out === "string" ? flags.out : null,
      storyDir: typeof flags.story === "string" ? flags.story : null,
      width,
      height,
      fps: flags.fps ? Number(flags.fps) : null,
      chromePath: typeof flags.chrome === "string" ? flags.chrome : null,
    });
    console.log(`[PaintSkills] Recorded film (${res.duration}s, ${res.beats} beats)`);
    if (res.storyFiles.length) console.log(`  Story : ${res.storyFiles.length} file(s) -> ${dirname(res.storyFiles[0])}`);
    if (res.videoPath) console.log(`  Video : ${res.videoPath}`);
    return;
  }

  console.error(`[PaintSkills] Unknown command: ${cmd}`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  console.error("[PaintSkills] Error:", err.message || err);
  process.exit(1);
});
