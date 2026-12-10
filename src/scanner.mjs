import { readdir, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { join, relative, extname, basename, resolve } from "node:path";

const IGNORE_DIRS = new Set([".git", "node_modules", ".paintskills", "dist", "site", "__pycache__", ".DS_Store"]);
const TEXT_EXTS = new Set([
  ".md", ".txt", ".json", ".yaml", ".yml", ".toml",
  ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
  ".py", ".sh", ".ps1", ".rb", ".go", ".rs",
  ".html", ".css", ".svg", ".xml", ".sql",
]);

export function estimateTokens(text) {
  if (!text) return 0;
  let cjk = 0;
  let other = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if ((code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3000 && code <= 0x303f) || (code >= 0xff00 && code <= 0xffef)) {
      cjk++;
    } else {
      other++;
    }
  }
  return Math.max(1, Math.ceil(cjk / 1.6 + other / 4));
}

export function parseFrontmatter(mdText) {
  const fm = {};
  const match = mdText.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return fm;
  const lines = match[1].split(/\r?\n/);
  let currentKey = null;
  for (const line of lines) {
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (kv) {
      currentKey = kv[1];
      let val = kv[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      fm[currentKey] = val;
    } else if (currentKey && /^\s+/.test(line) && line.trim()) {
      fm[currentKey] = `${fm[currentKey] ? fm[currentKey] + " " : ""}${line.trim()}`;
    }
  }
  return fm;
}

function classifyRole(relPath) {
  const norm = relPath.replace(/\\/g, "/");
  const base = basename(norm).toLowerCase();
  if (base === "skill.md") return "entry";
  if (norm.startsWith("scripts/") || norm.includes("/scripts/") || [".mjs", ".js", ".py", ".sh", ".ts", ".ps1"].includes(extname(base))) {
    return "script";
  }
  if (norm.startsWith("references/") || norm.startsWith("reference/") || norm.includes("/references/") || norm.includes("/reference/") || base.endsWith(".md")) {
    return "reference";
  }
  return "asset";
}

async function walkFiles(dir, rootDir, acc = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const ent of entries) {
    if (IGNORE_DIRS.has(ent.name)) continue;
    const full = join(dir, ent.name);
    if (ent.isDirectory()) {
      await walkFiles(full, rootDir, acc);
    } else if (ent.isFile()) {
      const rel = relative(rootDir, full).replace(/\\/g, "/");
      acc.push({ full, rel });
    }
  }
  return acc;
}

function detectSignals(fileRecords) {
  const perms = new Set(["read_fs"]);
  const risks = [];
  const envCandidates = [];
  const scores = { pipeline: 1, router: 1, filter: 1, loop: 1 };

  const allText = fileRecords.map((f) => f._text || "").join("\n");
  const lower = allText.toLowerCase();

  const refCount = fileRecords.filter((f) => f.role === "reference").length;
  const scriptCount = fileRecords.filter((f) => f.role === "script").length;

  if (scriptCount > 0) {
    perms.add("exec_script");
    scores.pipeline += 3;
    risks.push({ level: "medium", type: "exec_script", detail: `包含 ${scriptCount} 个可执行脚本文件` });
  }
  if (/\b(writefile|write_file|fs\.write|mkdir|outpath|output\s+file|生成.*文件|写入)\b/i.test(allText)) {
    perms.add("write_fs");
  }
  if (/\b(playwright|puppeteer|headless|chrome|screenshot|截图核对|真渲染)\b/i.test(allText)) {
    perms.add("exec_browser");
    risks.push({ level: "low", type: "exec_browser", detail: "涉及无头浏览器或页面渲染截图校验" });
  }
  if (/\b(fetch\(|axios|curl\s|https?:\/\/api\.|webhook)\b/i.test(allText)) {
    perms.add("network");
    risks.push({ level: "medium", type: "network", detail: "文本或脚本中检测到外部网络请求关键词" });
  }
  if (/\bmcp\b/i.test(allText)) {
    perms.add("optional_mcp");
    envCandidates.push({ id: "mcp", label: "可选外部 MCP", default: false, hint: "检测到 MCP 相关扩展能力" });
  }
  if (/\b(image-first|image_gen|generate_image|图像生成|出图)\b/i.test(allText)) {
    envCandidates.push({ id: "img_tool", label: "授权图像工具", default: false, hint: "检测到图像生成工具分支" });
  }

  // Topology heuristics
  if (refCount >= 3 || /\b(route|routing|playbook|switch|dispatch|按动作路由|分流)\b/i.test(lower)) {
    scores.router += 3 + Math.min(3, refCount);
  }
  if (/\b(step\s*1|phase\s*1|validate|verify|compile|pipeline|fail-closed|校验|回退)\b/i.test(lower)) {
    scores.pipeline += 3;
  }
  if ((allText.match(/\b(NEVER|DO NOT|ALWAYS|MUST NOT|anti-pattern|禁止|严禁)\b/g) || []).length >= 5) {
    scores.filter += 3;
    if (scriptCount === 0 && refCount <= 2) scores.filter += 2;
  }
  if (/\b(ask the user|wait for confirmation|clarify|interview|提问|等待确认|多轮)\b/i.test(lower)) {
    scores.loop += 4;
  }

  const recommended = Object.entries(scores).sort((a, b) => b[1] - a[1])[0][0];
  return {
    permissions: [...perms],
    risks,
    env_candidates: envCandidates,
    topology_scores: scores,
    recommended_topology: recommended,
  };
}

function buildNumberedExcerpt(text, maxLines = 48) {
  const lines = text.split(/\r?\n/);
  const slice = lines.slice(0, maxLines);
  const pad = String(slice.length).length;
  const formatted = slice.map((ln, idx) => `${String(idx + 1).padStart(pad, " ")} | ${ln}`).join("\n");
  if (lines.length > maxLines) {
    return `${formatted}\n... (${lines.length - maxLines} more lines omitted)`;
  }
  return formatted;
}

export async function scanSkillDir(targetDir, { outDir = null } = {}) {
  const absTarget = resolve(targetDir);
  const rawFiles = await walkFiles(absTarget, absTarget);
  if (!rawFiles.length) {
    throw new Error(`No files found in target directory: ${absTarget}`);
  }

  const files = [];
  const snippets = {};
  let frontmatter = {};
  let entryTokens = 0;
  let fullTokens = 0;

  for (const item of rawFiles) {
    const st = await stat(item.full);
    const ext = extname(item.rel).toLowerCase();
    const role = classifyRole(item.rel);
    const isText = TEXT_EXTS.has(ext) && st.size <= 2 * 1024 * 1024;
    let text = "";
    let lineCount = 0;
    let tokens = 0;

    if (isText) {
      text = await readFile(item.full, "utf-8");
      lineCount = text.split(/\r?\n/).length;
      tokens = estimateTokens(text);
      if (role === "entry") {
        frontmatter = parseFrontmatter(text);
        entryTokens += tokens;
      }
      fullTokens += tokens;
      snippets[item.rel] = {
        file: item.rel,
        title: `${item.rel} (${role})`,
        note: `共 ${lineCount} 行 · 估算 ${tokens} tokens`,
        code: buildNumberedExcerpt(text),
      };
    }

    files.push({
      path: item.rel,
      role,
      bytes: st.size,
      line_count: lineCount,
      tokens,
      _text: text,
    });
  }

  const signals = detectSignals(files);
  const cleanFiles = files.map(({ _text, ...rest }) => rest);

  const manifest = {
    schema_version: "1.0",
    scanned_at: new Date().toISOString(),
    target_dir: absTarget,
    skill_id: (frontmatter.name || basename(absTarget)).toLowerCase().replace(/[^a-z0-9-_]+/g, "-"),
    frontmatter,
    token_budget: {
      entry: entryTokens,
      full: fullTokens,
    },
    files: cleanFiles,
    ...signals,
  };

  let manifestPath = null;
  let snippetsPath = null;
  if (outDir) {
    const absOut = resolve(outDir);
    await mkdir(absOut, { recursive: true });
    manifestPath = join(absOut, "scan-manifest.json");
    snippetsPath = join(absOut, "snippets.json");
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");
    await writeFile(snippetsPath, JSON.stringify(snippets, null, 2), "utf-8");
  }

  return { manifest, snippets, manifestPath, snippetsPath };
}
