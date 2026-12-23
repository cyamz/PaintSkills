import { readdir, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, relative, extname, basename, resolve } from "node:path";

const IGNORE_DIRS = new Set([".git", "node_modules", ".paintskills", "dist", "site", "__pycache__", ".DS_Store", ".worktrees", ".scan", ".superpowers"]);
const TEXT_EXTS = new Set([
  ".md", ".mdx", ".txt", ".json", ".yaml", ".yml", ".toml",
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
  // Only the root SKILL.md is the skill entry; nested sub-skill SKILL.md files (in a skill_suite)
  // are classified as references so they do not overwrite root frontmatter or inflate entry tokens.
  if (norm.toLowerCase() === "skill.md") return "entry";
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

// 强禁令词口径（scores.filter 与 verdict_signals.redline_hits 必须共用这一个常量）：
// 英文备选保持 \b 词边界（与 v1.0 scores.filter 一致，nevertheless 等词不误计）；
// JS 的 \b 基于 ASCII \w，纯中文语境计不到，中文备选（严禁/禁止/底线）用无边界分支。
const REDLINE_RE = /\b(?:NEVER|DO NOT|ALWAYS|MUST NOT|anti-pattern)\b|严禁|禁止|底线/g;

export function parseMarkdownHeadings(text) {
  const lines = text.split(/\r?\n/);
  const headings = [];
  let fenceChar = null;
  let fenceLen = 0;
  let inComment = false;
  let startIdx = 0;

  // Skip leading YAML frontmatter so `# comment` lines inside frontmatter are not parsed as H1 headings.
  if (lines.length >= 3 && lines[0].trim() === "---") {
    for (let k = 1; k < lines.length; k++) {
      if (lines[k].trim() === "---") {
        startIdx = k + 1;
        break;
      }
    }
  }

  const opensUnclosedComment = (raw, from) => {
    let idx = raw.indexOf("<!--", from);
    while (idx !== -1) {
      const close = raw.indexOf("-->", idx + 4);
      if (close === -1) return true;
      idx = raw.indexOf("<!--", close + 3);
    }
    return false;
  };

  for (let i = startIdx; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (fenceChar) {
      const close = trimmed.match(/^(`{3,}|~{3,})$/);
      if (close && close[1][0] === fenceChar && close[1].length >= fenceLen) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }
    if (inComment) {
      const end = raw.indexOf("-->");
      if (end === -1) continue;
      inComment = opensUnclosedComment(raw, end + 3);
      continue; // 注释内的续行不在行首，不可能是 ATX 标题
    }
    const fenceOpen = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceOpen) {
      fenceChar = fenceOpen[1][0];
      fenceLen = fenceOpen[1].length;
      continue;
    }
    if (raw.startsWith("<!--")) {
      inComment = raw.indexOf("-->", 4) === -1;
      continue; // 以 <!-- 开头的行不是标题
    }
    const m = raw.match(/^(#{1,4})[ \t]+(.*)$/);
    if (m) {
      const headingText = m[2].replace(/[ \t]+#+[ \t]*$/, "").trimEnd();
      headings.push({ level: m[1].length, text: headingText, line_start: i + 1, line_end: i + 1 });
      if (opensUnclosedComment(raw, 0)) inComment = true;
      continue;
    }
    if (opensUnclosedComment(raw, 0)) inComment = true;
  }

  const total = lines.length;
  for (let i = 0; i < headings.length; i++) {
    headings[i].line_end = total;
    for (let j = i + 1; j < headings.length; j++) {
      if (headings[j].level <= headings[i].level) {
        headings[i].line_end = headings[j].line_start - 1;
        break;
      }
    }
    const sectionText = lines.slice(headings[i].line_start - 1, headings[i].line_end).join("\n").trim();
    headings[i].hash = `sha256:${createHash("sha256").update(sectionText, "utf-8").digest("hex").slice(0, 12)}`;
  }
  return { lineCount: total, headings };
}

function buildEvidence({ fileRecords, outlineFiles, signals, tokenFull }) {
  const allText = fileRecords.map((f) => f._text || "").join("\n");
  const perms = new Set(signals.permissions);
  const scriptCount = fileRecords.filter((f) => f.role === "script").length;
  const mdLineTotal = Math.max(1, outlineFiles.reduce((s, f) => s + f.line_count, 0));
  const hitCount = (re) => (allText.match(re) || []).length;

  // preset 候选：templates/themes/presets/styles 目录 + 含这些词的文件名
  const PRESET_DIR_RE = /^(templates|themes|presets|styles)$/i;
  const presetDirs = new Set();
  const presetLooseFiles = new Set();
  let filesInPresetDirs = 0;
  for (const f of fileRecords) {
    const segs = f.path.split("/");
    const dirParts = segs.slice(0, -1);
    if (dirParts.some((s) => PRESET_DIR_RE.test(s))) {
      presetDirs.add(`${dirParts.join("/")}/`);
      filesInPresetDirs++;
    } else if (/(?:^|[-_. ])(styles|themes|templates|presets)(?:[-_. ]|$)/i.test(segs[segs.length - 1])) {
      presetLooseFiles.add(f.path);
    }
  }

  // 并列模板/主题小节（2–3 级标题命中模板词）与大枚举表
  const THEME_RE = /(theme|style|template|preset|variant|风格|主题|模板|版式|预设)/i;
  const themeHeadingCount = outlineFiles.reduce(
    (s, f) => s + f.headings.filter((h) => h.level >= 2 && h.level <= 3 && THEME_RE.test(h.text)).length,
    0
  );
  let maxTableRows = 0;
  for (const f of fileRecords) {
    if (!f._text || !/\.(md|mdx)$/i.test(f.path)) continue;
    let run = 0;
    for (const line of f._text.split(/\r?\n/)) {
      if (/^\s*\|.*\|\s*$/.test(line)) {
        run++;
        if (run > maxTableRows) maxTableRows = run;
      } else {
        run = 0;
      }
    }
  }

  // 关键词命中次数（中文词不用 \b，保证在中文文本里可计数）
  const mediaHits =
    hitCount(/\b(imagegen|image_gen|generate_image|ffmpeg|python-pptx|libreoffice|pptx|svg|poster|cover)\b/gi) +
    hitCount(/(生图|视频生成|海报|封面|配图)/g);
  const auditHits =
    hitCount(/\b(audit|critique|review|findings?|p0|p1|p2|read-only|read_only)\b/gi) +
    hitCount(/(只读|诊断|评审)/g);
  const toolHits =
    hitCount(/\b(mcp|api[_-]?key|env|npx|cli)\b/gi) +
    hitCount(/\b(npm install|pip install|brew install|cargo install)\b/gi) +
    hitCount(/(环境变量|命令行工具|外部依赖)/g);
  const facilitatorHits =
    hitCount(/\b(ask the user|ask user|wait for confirmation|clarify|interview)\b/gi) +
    hitCount(/(提问|访谈|多轮|问卷)/g);
  const workflowHits =
    hitCount(/\b(phase\s*[1-9]|step\s*[1-9]|rollback|checkpoint|gate|tdd|red[- ]green[- ]refactor|post[- ]?mortem|runbook|pipeline|verify before)\b/gi) +
    hitCount(/(阶段门禁|回滚|检查清单|标准流程|流水线|逐步执行|验证通过后再)/g);
  const referenceHits =
    hitCount(/\b(api reference|cheat ?sheet|cookbook|quick reference|troubleshooting|gotchas?|common pitfalls?|migration guide|syntax reference|parameters?)\b/gi) +
    hitCount(/(参考手册|速查|常见坑|参数说明|用法对照|最佳实践)/g);
  const refDocCount = fileRecords.filter((f) => f.role === "reference").length;
  const slashCommandHits = hitCount(/(?:^|[^\w./-])\/[a-z][a-z0-9_-]{3,}/g);
  const redlineHits = hitCount(REDLINE_RE);
  const subSkillMd = fileRecords.filter(
    (f) => basename(f.path).toLowerCase() === "skill.md" && f.path.includes("/")
  ).length;
  const suiteDirs = new Set();
  for (const f of fileRecords) {
    for (const seg of f.path.split("/").slice(0, -1)) {
      if (/^(commands|subskills|skills)$/i.test(seg)) suiteDirs.add(seg);
    }
  }

  const scores = {
    taste_filter: 0,
    template_pack: 0,
    skill_suite: 0,
    media_gen: 0,
    audit_critique: 0,
    tool_bridge: 0,
    facilitator: 0,
    workflow_sop: 0,
    reference_kb: 0,
  };

  // template_pack：模板目录 + 模板文件 + 并列主题小节 + 大枚举表
  if (presetDirs.size > 0) scores.template_pack += 4;
  scores.template_pack += Math.min(4, filesInPresetDirs + presetLooseFiles.size);
  if (themeHeadingCount >= 4) scores.template_pack += 4;
  else if (themeHeadingCount >= 2) scores.template_pack += 1;
  if (maxTableRows >= 8) scores.template_pack += 2;

  // skill_suite：子 SKILL.md + commands/subskills/skills 目录 + /command 路由
  if (subSkillMd > 0) scores.skill_suite += 3 + Math.min(3, subSkillMd);
  if (suiteDirs.size > 0) scores.skill_suite += 4;
  if (slashCommandHits >= 5) scores.skill_suite += 3;
  else if (slashCommandHits >= 2) scores.skill_suite += 1;

  scores.media_gen += Math.min(5, mediaHits);
  scores.audit_critique += Math.min(5, auditHits);
  if (perms.has("optional_mcp")) scores.tool_bridge += 4;
  if (perms.has("network")) scores.tool_bridge += 2;
  scores.tool_bridge += Math.min(4, toolHits);
  scores.facilitator += Math.min(5, facilitatorHits);

  // workflow_sop：多阶段顺序 + 门禁 / 回滚 / 校验闭环信号
  if (workflowHits >= 3) scores.workflow_sop += Math.min(6, workflowHits);
  else if (workflowHits >= 1) scores.workflow_sop += workflowHits;

  // reference_kb：文档/API/速查信号 + 多参考文档且低脚本、低红线密度
  if (referenceHits >= 2) scores.reference_kb += Math.min(5, referenceHits);
  if (refDocCount >= 3 && scriptCount === 0 && redlineHits < 5) scores.reference_kb += 3;
  else if (refDocCount >= 2 && referenceHits >= 2) scores.reference_kb += 2;

  // taste_filter：脚本少 + 强禁令词密度高
  if (redlineHits >= 5) scores.taste_filter += 2;
  if (redlineHits >= 10) scores.taste_filter += 2;
  if (scriptCount === 0 && redlineHits >= 5) scores.taste_filter += 2;
  if (redlineHits / mdLineTotal > 0.02) scores.taste_filter += 1;

  let recommended = "taste_filter";
  let best = -1;
  for (const [key, value] of Object.entries(scores)) {
    if (value > best) {
      best = value;
      recommended = key;
    }
  }

  const tokenTier = tokenFull > 8000 ? "heavy" : tokenFull >= 2500 ? "medium" : "light";
  let setupTier = "zero_dep";
  if (perms.has("exec_script")) setupTier = "local_script";
  if (perms.has("exec_browser")) setupTier = "script_or_browser";
  if (perms.has("network") || perms.has("optional_mcp") || signals.env_candidates.some((e) => e.id === "img_tool")) {
    setupTier = "external_service";
  }

  return {
    archetype_scores: scores,
    recommended_archetype: recommended,
    verdict_signals: {
      preset_candidates: {
        dirs: [...presetDirs].sort(),
        files: [...presetLooseFiles].sort(),
        count: filesInPresetDirs + presetLooseFiles.size,
      },
      redline_hits: redlineHits,
      has_scripts: scriptCount > 0,
      script_count: scriptCount,
      has_browser_check: perms.has("exec_browser"),
      has_network: perms.has("network"),
      has_mcp: perms.has("optional_mcp"),
      recommended_token_tier: tokenTier,
      recommended_setup_tier: setupTier,
    },
  };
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
  if ((allText.match(REDLINE_RE) || []).length >= 5) {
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

function buildNumberedExcerpt(text, maxLines = 48, maxLineChars = 240, maxTotalChars = 6000) {
  const lines = text.split(/\r?\n/);
  const slice = lines.slice(0, maxLines);
  const pad = String(slice.length).length;
  const formattedLines = [];
  let total = 0;
  let omittedByChars = false;
  for (let idx = 0; idx < slice.length; idx++) {
    let ln = slice[idx];
    if (ln.length > maxLineChars) {
      ln = `${ln.slice(0, maxLineChars)}… (+${ln.length - maxLineChars} chars)`;
    }
    const row = `${String(idx + 1).padStart(pad, " ")} | ${ln}`;
    if (total + row.length > maxTotalChars && formattedLines.length > 0) {
      omittedByChars = true;
      break;
    }
    formattedLines.push(row);
    total += row.length + 1;
  }
  const formatted = formattedLines.join("\n");
  const remaining = lines.length - formattedLines.length;
  if (remaining > 0 || omittedByChars) {
    return `${formatted}\n... (${remaining} more lines omitted)`;
  }
  return formatted;
}

export async function scanSkillDir(targetDir, { outDir = null, fullText = false } = {}) {
  const absTarget = resolve(targetDir);
  const rawFiles = await walkFiles(absTarget, absTarget);
  if (!rawFiles.length) {
    throw new Error(`No files found in target directory: ${absTarget}`);
  }

  const files = [];
  const snippets = {};
  const outlineFiles = [];
  const outlineUnsupported = [];
  const coverageFiles = [];
  const coverageHeadings = [];
  const fulltextFiles = [];
  let frontmatter = {};
  let entryTokens = 0;
  let fullTokens = 0;

  for (const item of rawFiles) {
    const st = await stat(item.full);
    const ext = extname(item.rel).toLowerCase();
    const role = classifyRole(item.rel);
    const isMd = ext === ".md" || ext === ".mdx";
    const isText = TEXT_EXTS.has(ext) && st.size <= 2 * 1024 * 1024;
    let text = "";
    let lineCount = 0;
    let tokens = 0;

    if (isText) {
      text = await readFile(item.full, "utf-8");
      if (text.startsWith("\uFEFF")) text = text.slice(1); // 剥 UTF-8 BOM：不影响行数口径，保证首行标题可解析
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
      if (fullText) {
        const pad = String(lineCount).length;
        const numbered = text
          .split(/\r?\n/)
          .map((ln, idx) => `${String(idx + 1).padStart(pad, " ")} | ${ln}`)
          .join("\n");
        fulltextFiles.push({ name: `${item.rel.replace(/\//g, "__")}.txt`, content: numbered });
      }
    }

    files.push({
      path: item.rel,
      role,
      bytes: st.size,
      line_count: lineCount,
      tokens,
      _text: text,
    });

    if (!TEXT_EXTS.has(ext)) {
      outlineUnsupported.push({ file: item.rel, reason: "binary or non-text file" });
    } else if (st.size > 2 * 1024 * 1024) {
      // 文本扩展名但超过 2 MB：不读入内容，仅记 unsupported
      outlineUnsupported.push({ file: item.rel, reason: "text file over 2 MB" });
    } else if (isMd) {
      const parsed = parseMarkdownHeadings(text);
      outlineFiles.push({ file: item.rel, line_count: parsed.lineCount, headings: parsed.headings });
      if (role === "entry" || role === "reference") {
        coverageFiles.push({ file: item.rel, role, line_count: parsed.lineCount, covered: false, covered_by: [] });
        for (const h of parsed.headings) {
          if (h.level !== 2) continue;
          coverageHeadings.push({
            file: item.rel,
            level: h.level,
            text: h.text,
            line_start: h.line_start,
            line_end: h.line_end,
            covered: false,
            covered_by: [],
          });
        }
      }
    } else {
      outlineUnsupported.push({ file: item.rel, reason: "non-markdown file" });
    }
  }

  // Fallback if a directory has no root SKILL.md but ships nested SKILL.md files:
  // pick the shallowest SKILL.md for frontmatter and entry token budget.
  if (entryTokens === 0) {
    const nested = files
      .filter((f) => basename(f.path).toLowerCase() === "skill.md" && f._text)
      .sort((a, b) => a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path));
    if (nested.length) {
      frontmatter = parseFrontmatter(nested[0]._text);
      entryTokens = nested[0].tokens;
    }
  }

  const signals = detectSignals(files);
  const evidence = buildEvidence({ fileRecords: files, outlineFiles, signals, tokenFull: fullTokens });
  const fpLines = files.map((f) => {
    const h = createHash("sha256").update(String(f._text || "").replace(/\r\n/g, "\n"), "utf-8").digest("hex").slice(0, 12);
    return `${f.path}:${f.line_count}:${h}`;
  });
  const sourceFingerprint = `sha256:${createHash("sha256").update(fpLines.join("\n"), "utf-8").digest("hex").slice(0, 12)}`;
  const presetCand = evidence.verdict_signals?.preset_candidates?.count || 0;
  const recommendedProfile =
    evidence.recommended_archetype === "skill_suite" ||
    (evidence.recommended_archetype === "template_pack" && presetCand >= 8) ||
    files.length >= 10
      ? "suite"
      : files.length <= 2 && fullTokens <= 2500 && presetCand < 4 && (signals.permissions || []).length <= 2
        ? "compact"
        : "standard";
  const cleanFiles = files.map(({ _text, ...rest }) => rest);

  const outline = { schema_version: "1.1", files: outlineFiles, unsupported: outlineUnsupported };
  const coverage = {
    schema_version: "1.1",
    files: coverageFiles,
    headings: coverageHeadings,
    summary: { files_total: coverageFiles.length, headings_total: coverageHeadings.length },
  };

  const manifest = {
    schema_version: "1.1",
    scanned_at: new Date().toISOString(),
    target_dir: absTarget,
    skill_id: (frontmatter.name || basename(absTarget)).toLowerCase().replace(/[^a-z0-9-_]+/g, "-"),
    source_fingerprint: sourceFingerprint,
    recommended_profile: recommendedProfile,
    frontmatter,
    token_budget: {
      entry: entryTokens,
      full: fullTokens,
    },
    files: cleanFiles,
    ...signals,
    archetype_scores: evidence.archetype_scores,
    recommended_archetype: evidence.recommended_archetype,
    verdict_signals: evidence.verdict_signals,
  };

  let manifestPath = null;
  let snippetsPath = null;
  let outlinePath = null;
  let coveragePath = null;
  if (outDir) {
    const absOut = resolve(outDir);
    await mkdir(absOut, { recursive: true });
    manifestPath = join(absOut, "scan-manifest.json");
    snippetsPath = join(absOut, "snippets.json");
    outlinePath = join(absOut, "outline.json");
    coveragePath = join(absOut, "coverage.json");
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");
    await writeFile(snippetsPath, JSON.stringify(snippets, null, 2), "utf-8");
    await writeFile(outlinePath, JSON.stringify(outline, null, 2), "utf-8");
    await writeFile(coveragePath, JSON.stringify(coverage, null, 2), "utf-8");
    if (fullText && fulltextFiles.length) {
      const ftDir = join(absOut, "fulltext");
      await mkdir(ftDir, { recursive: true });
      for (const ft of fulltextFiles) {
        await writeFile(join(ftDir, ft.name), ft.content, "utf-8");
      }
    }
  }

  return { manifest, snippets, outline, coverage, manifestPath, snippetsPath, outlinePath, coveragePath };
}
