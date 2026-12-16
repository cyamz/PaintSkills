#!/usr/bin/env node
import { resolve } from "node:path";
import { scanSkillDir } from "../src/scanner.mjs";
import { validateFiles } from "../src/validator.mjs";
import { buildSkillHtml } from "../src/builder.mjs";
import { buildGallery } from "../src/gallery.mjs";
import { importDesignSkill } from "../src/design-import.mjs";

function printHelp() {
  console.log(`
PaintSkills CLI v1.0.0 — Zero-Dependency Agent Skill Visualizer

Commands:
  paintskills scan <skill-dir> [-o <out-dir>] [--full-text]
      Static directory scanner: extracts Frontmatter, token budgets, permissions,
      topology recommendation, archetype scores and verdict signals. Writes
      scan-manifest.json, snippets.json, outline.json and coverage.json.
      --full-text also writes fulltext/<safe-path>.txt (line-numbered full text).

  paintskills validate <skill-ir.json> [--manifest <scan-manifest.json>] [--case <live-case.json>] [--evidence <dir>]
      Fail-Closed G1-G6 validator: schema, anti-hallucination file/line bounds,
      zero-omission coverage, visual budgets, connectivity, and sandbox safety.
      --evidence <dir> reads scan output (outline.json, coverage.json, fulltext/)
      to verify source_ref line numbers, headings and section coverage.

  paintskills build <skill-ir.json> [options]
      Compile single-file offline HTML (and optional 1200x520 README SVG card).
      Options:
        --snippets <path>   Source snippets JSON for Inspector Drawer
        --case <path>       Optional live-case.json for Tab 4 (off by default)
        --theme <name>      paper | archify | blueprint | swiss (default: paper)
        --out <path>        Output HTML path (default: ./dist/<id>.html)
        --home <href>       "返回首页" target (default: ../index.html)
        --card <path>       Optional static README card SVG path

  paintskills gallery <examples-dir> [--out <site-dir>]
      Validate and compile all examples into a static GitHub Pages gallery.

  paintskills import-design <skill-ir.json> [options]
      Merge design-site data (install/links, guide, SKILL.md HTML, real case)
      into an existing IR and live-case. Keeps hand-authored flow/catalog.
      Options:
        --design <dir>      design repo root (default: ../design)
        --id <id>           skill id or slug (default: IR meta.id)
        --case <path>       existing live-case.json to merge the real case into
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
    } else if (token === "--full-text") {
      flags["full-text"] = true;
    } else if (token === "-o") {
      flags.out = argv[++i];
    } else if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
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
    const result = await buildSkillHtml({
      irPath: resolve(irPath),
      snippetsPath: flags.snippets ? resolve(flags.snippets) : null,
      casePath: flags.case ? resolve(flags.case) : null,
      themeOverride: typeof flags.theme === "string" ? flags.theme : null,
      outPath: flags.out ? resolve(flags.out) : null,
      cardPath: flags.card ? resolve(flags.card) : null,
      homeHref: typeof flags.home === "string" ? flags.home : "../index.html",
    });
    console.log(`[PaintSkills] Built offline guide -> ${result.outPath}`);
    if (result.cardOutPath) console.log(`[PaintSkills] Built README card  -> ${result.cardOutPath}`);
    console.log(`  Skill    : ${result.skillName} (${result.topology})`);
    console.log(`  Theme    : ${result.theme}`);
    console.log(`  LiveCase : ${result.hasLiveCase ? "attached (--case)" : "disabled (token-saving default)"}`);
    console.log(`  Size     : ${(result.bytes / 1024).toFixed(1)} KB`);
    return;
  }

  if (cmd === "import-design") {
    const irPath = positionals[1];
    if (!irPath) {
      console.error("[PaintSkills] Error: missing <skill-ir.json>.");
      process.exit(1);
    }
    const result = await importDesignSkill({
      irPath: resolve(irPath),
      casePath: flags.case ? resolve(flags.case) : null,
      designRoot: resolve(typeof flags.design === "string" ? flags.design : "../design"),
      id: typeof flags.id === "string" ? flags.id : null,
      outDir: flags.out ? resolve(flags.out) : null,
    });
    console.log(`[PaintSkills] Imported design data for ${result.skill.id} (${result.skill.tier})`);
    console.log(`  IR       : ${result.irPath}`);
    if (result.casePath) console.log(`  LiveCase : ${result.casePath}${result.hasRealCase ? " (real case attached)" : ""}`);
    console.log(`  Doc      : ${result.docBytes ? `${(result.docBytes / 1024).toFixed(1)} KB SKILL.md HTML` : "none"}`);
    return;
  }

  if (cmd === "gallery") {
    const examplesDir = positionals[1] || "./examples";
    const outDir = flags.out || "./site";
    const res = await buildGallery(examplesDir, outDir);
    console.log(`[PaintSkills] Built static gallery (${res.count} skills) -> ${res.indexPath}`);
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
