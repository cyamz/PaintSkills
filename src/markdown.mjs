/**
 * 零依赖小型 Markdown 渲染器（T5.0）。
 *
 * 只服务 `import-design --source`：把目标技能目录的 SKILL.md 渲染成页面
 * 「SKILL.md 原文」折叠条里的 HTML。输出只允许白名单标签
 * （h1-h6/p/ul/ol/li/strong/em/code/pre/blockquote/hr/a/table/thead/tbody/tr/
 * th/td/del/br/span），所有文本先做 HTML 转义，源文件里的裸 HTML 一律当
 * 文字显示，不透传任何标签。
 *
 * 支持的写法（契约 T5.0 §2）：front matter 剥离、ATX/setext 标题、围栏代码块、
 * 有序/无序列表（2 空格一级嵌套、续行并项、松/紧凑列表、任务列表原文保留）、
 * 引用块（递归支持嵌套）、分隔线、管道表格、行内 code/bold/em/del/链接/自动
 * 链接/图片占位/硬换行。链接只允许 http://、https://、mailto:，其余降级为
 * 「text (href)」纯文字；图片不输出 <img>，输出 doc-image-note 占位 span。
 * 任何输入都不能让 renderMarkdown 抛错或返回非字符串。
 *
 * @author cy
 * @since 1.1.0
 */

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/**
 * HTML 转义（& < > " ' 五个字符）。
 *
 * @param {string} s 任意文本
 * @returns {string} 转义后的文本
 */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/**
 * 归一化：去 BOM、CRLF/CR 统一成 LF。
 *
 * @param {string} s 原始文本
 * @returns {string} 归一化后的文本
 */
function normalizeText(s) {
  let t = String(s ?? "");
  if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
  return t.replace(/\r\n?/g, "\n");
}

// ---------------------------------------------------------------------------
// Front matter（文件开头的 --- 块）：整体剥离，不进正文；键值供 doc.title /
// doc.description 使用（name、description）。
// ---------------------------------------------------------------------------

/**
 * 解析 front matter 块的键值（纯文本行式解析，非完整 YAML）：
 * `key: value` 单行标量（去掉包裹引号），`>` / `>-` 折叠块与 `|` / `|-` 字面块
 * 收集更缩进的后续行。不认识的行原样跳过。
 *
 * @param {string} block --- 之间的内容
 * @returns {Record<string, string>} 键值表
 */
function parseFrontMatterLines(block) {
  const fm = {};
  const lines = block.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    let val = kv[2].trim();
    if (/^[>|][+-]?$/.test(val)) {
      // 块标量：收集更缩进（或空白）的后续行，直到第一条顶格内容行。
      const parts = [];
      let j = i + 1;
      for (; j < lines.length; j++) {
        const l = lines[j];
        if (!l.trim()) { parts.push(""); continue; }
        if (/^\s/.test(l)) { parts.push(l.trim()); continue; }
        break;
      }
      while (parts.length && !parts[parts.length - 1]) parts.pop();
      val = val.startsWith("|") ? parts.join("\n") : parts.join(" ").trim();
      i = j - 1;
    } else if (val.length >= 2 && ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))) {
      val = val.slice(1, -1);
    }
    fm[key] = val;
  }
  return fm;
}

/**
 * 剥离文件开头的 front matter（`---` 块），返回其键值与剩余正文。
 *
 * T5.0 修复轮起不再在内部做 BOM/CRLF 归一化：调用方（renderMarkdown、
 * loadSourceDoc）必须先传归一化（去 BOM、LF）的文本——这样每一层的归一化
 * 都是唯一防线，各自有测试钉住。
 *
 * @param {string} text 已归一化（去 BOM、LF）的文本
 * @returns {{ frontMatter: Record<string, string>, body: string }}
 * @author cy
 * @since 1.1.0
 */
export function extractFrontMatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---(?=\n|$)/);
  if (!m) return { frontMatter: {}, body: text };
  return { frontMatter: parseFrontMatterLines(m[1]), body: text.slice(m[0].length).replace(/^\n/, "") };
}

// ---------------------------------------------------------------------------
// 块级解析
// ---------------------------------------------------------------------------

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})/;
const HR_RE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const ATX_RE = /^ {0,3}(#{1,6})(\s+|$)(.*)$/;
const QUOTE_RE = /^ {0,3}>/;
const ITEM_RE = /^(\s*)([-*+]|(\d{1,9})[.)])(\s+|$)(.*)$/;
const SETEXT_EQ_RE = /^ {0,3}=+\s*$/;
const SETEXT_DASH_RE = /^ {0,3}-+\s*$/;

/**
 * 该行是否为围栏代码块的开启/关闭行。
 *
 * @param {string} line 行文本
 * @returns {{ char: string, len: number } | null} 围栏记号（字符与长度），非围栏行返回 null
 */
function fenceOf(line) {
  const m = FENCE_OPEN_RE.exec(line);
  return m ? { char: m[1][0], len: m[1].length } : null;
}

/**
 * 该行是否为列表项行（`-`、`*`、`+`、`1.`、`1)`）。
 *
 * @param {string} line 行文本
 * @returns {{ indent: number, ordered: boolean, num: number, content: string } | null}
 *   num 为有序列表项的起始编号（`3.` → 3；无序项为 0），供 <ol start> 用。
 */
function matchItem(line) {
  const m = ITEM_RE.exec(line);
  if (!m) return null;
  return {
    indent: m[1].length,
    ordered: m[3] !== undefined,
    num: m[3] !== undefined ? parseInt(m[3], 10) : 0,
    content: m[5] || "",
  };
}

/**
 * 去掉 HTML 注释（`<!-- -->`，可跨行），跳过围栏代码块——里面的注释属于
 * 代码内容，必须原样保留（T5.0 修复轮：围栏行与围栏体直接进 out，绝不进
 * 参与注释清洗的 buffer；未闭合围栏直到文末同样保留）。
 *
 * @param {string} text 已归一化的正文
 * @returns {string} 去注释后的文本
 */
function stripHtmlComments(text) {
  const lines = text.split("\n");
  const out = [];
  let buf = [];
  let fence = null; // 当前所处围栏 { char, len }
  const flushMd = () => {
    if (buf.length) {
      out.push(buf.join("\n").replace(/<!--[\s\S]*?-->/g, ""));
      buf = [];
    }
  };
  for (const line of lines) {
    const f = fenceOf(line);
    if (fence) {
      // 围栏内的行（含闭合行）原样进 out，不做注释清洗。
      out.push(line);
      if (f && f.char === fence.char && f.len >= fence.len) fence = null;
      continue;
    }
    if (f) {
      flushMd();
      fence = { char: f.char, len: f.len };
      out.push(line);
      continue;
    }
    buf.push(line);
  }
  flushMd();
  return out.join("\n");
}

/**
 * 把一段正文渲染成块级 HTML（内部入口；front matter 只在最外层剥离）。
 *
 * @param {string} text 正文
 * @returns {string} 块级 HTML
 */
function renderBlocks(text) {
  const lines = stripHtmlComments(text).split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    // 围栏代码块：内容原样（转义后）输出，不做行内解析。
    const fence = fenceOf(line);
    if (fence) {
      const info = line.slice(line.indexOf(fence.char) + fence.len).trim();
      const lang = (/^[A-Za-z0-9+#._-]+/.exec(info) || [""])[0];
      const body = [];
      i++;
      while (i < lines.length) {
        const f = fenceOf(lines[i]);
        if (f && f.char === fence.char && f.len >= fence.len) { i++; break; }
        body.push(lines[i]);
        i++;
      }
      const cls = lang ? ` class="language-${lang}"` : "";
      out.push(`<pre><code${cls}>${escapeHtml(body.join("\n"))}</code></pre>`);
      continue;
    }

    // ATX 标题。
    const atx = ATX_RE.exec(line);
    if (atx) {
      const level = atx[1].length;
      const content = (atx[3] || "").replace(/\s+#+\s*$/, "").trim();
      out.push(`<h${level}>${renderInline(content)}</h${level}>`);
      i++;
      continue;
    }

    // 分隔线。
    if (HR_RE.test(line)) {
      out.push("<hr>");
      i++;
      continue;
    }

    // 引用块：剥掉一层 `> ` 前缀后整段递归渲染（天然支持多层嵌套）。
    if (QUOTE_RE.test(line)) {
      const inner = [];
      while (i < lines.length && QUOTE_RE.test(lines[i])) {
        inner.push(lines[i].replace(/^ {0,3}> ?/, ""));
        i++;
      }
      out.push(`<blockquote>\n${renderBlocks(inner.join("\n"))}\n</blockquote>`);
      continue;
    }

    // 列表（无序 / 有序，按缩进嵌套）。
    if (matchItem(line)) {
      const { html, end } = parseList(lines, i);
      out.push(html);
      i = end;
      continue;
    }

    // 管道表格：表头行 + 分隔行，随后连续的 `|` 行为表体。
    if (/^\s*\|/.test(line) && i + 1 < lines.length && isTableDelimiter(lines[i + 1])) {
      const { html, end } = parseTable(lines, i);
      out.push(html);
      i = end;
      continue;
    }

    // 段落（含 setext 标题判定：下一行全是 = 或 -）。
    const para = [line];
    i++;
    while (i < lines.length && lines[i].trim()) {
      const l = lines[i];
      if (fenceOf(l) || ATX_RE.test(l) || QUOTE_RE.test(l) || HR_RE.test(l) || matchItem(l)) break;
      if (/^ {0,3}(=+|-+)\s*$/.test(l)) break; // setext 下划线候选行留在段落外
      if (/^\s*\|/.test(l) && i + 1 < lines.length && isTableDelimiter(lines[i + 1])) break;
      para.push(l);
      i++;
    }
    if (i < lines.length && SETEXT_EQ_RE.test(lines[i])) {
      out.push(`<h1>${renderParagraphInline(para)}</h1>`);
      i++;
      continue;
    }
    if (i < lines.length && SETEXT_DASH_RE.test(lines[i])) {
      out.push(`<h2>${renderParagraphInline(para)}</h2>`);
      i++;
      continue;
    }
    out.push(`<p>${renderParagraphInline(para)}</p>`);
  }
  return out.join("\n");
}

/**
 * 段落/标题多行内容的行内渲染：行尾两个空格或反斜杠 → <br>，其余换行原样保留
 * （HTML 渲染时等价于一个空格）。
 *
 * @param {string[]} para 段落各行
 * @returns {string} 行内 HTML
 */
function renderParagraphInline(para) {
  const pieces = [];
  for (let k = 0; k < para.length; k++) {
    let l = para[k];
    let hard = false;
    if (/\\\s*$/.test(l)) {
      hard = true;
      l = l.replace(/\\\s*$/, "");
    } else if (/\s{2,}$/.test(l)) {
      hard = true;
      l = l.replace(/\s{2,}$/, "");
    }
    if (k === para.length - 1) {
      pieces.push(renderInline(l.trim()));
    } else {
      pieces.push(renderInline(l.trimEnd()));
      if (hard) pieces.push("<br>");
    }
  }
  return pieces.join("\n");
}

// ---------------------------------------------------------------------------
// 列表
// ---------------------------------------------------------------------------

/**
 * 收集一个列表块（含嵌套与续行），返回渲染好的 HTML 与结束行号。
 * 松散列表（项之间有空行）每项包 <p>，紧凑列表不包；松散是每个列表各自的性质。
 *
 * @param {string[]} lines 全部行
 * @param {number} start 首个列表项的行号
 * @returns {{ html: string, end: number }}
 */
function parseList(lines, start) {
  const rawItems = [];
  let prevBlank = false;
  let i = start;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { prevBlank = true; i++; continue; }
    const item = matchItem(line);
    if (item) {
      rawItems.push({
        indent: item.indent,
        ordered: item.ordered,
        num: item.num,
        text: [item.content],
        afterBlank: prevBlank && rawItems.length > 0,
        looseInside: false,
      });
      prevBlank = false;
      i++;
      continue;
    }
    // 续行：非空、不是列表项、有缩进 → 并进当前项。
    if (rawItems.length && /^\s/.test(line)) {
      if (prevBlank) rawItems[rawItems.length - 1].looseInside = true;
      rawItems[rawItems.length - 1].text.push(line.trim());
      prevBlank = false;
      i++;
      continue;
    }
    break;
  }

  const tree = buildListTree(rawItems);
  return { html: renderListNodes(tree), end: i };
}

/**
 * 按缩进把扁平的列表项建成树（2 空格一级；同缩进换标记类型时另起一个列表），
 * 并按空行位置给每个列表节点标注松散。
 *
 * @param {Array<{ indent: number, ordered: boolean, num: number, text: string[], afterBlank: boolean, looseInside: boolean }>} rawItems 扁平项
 * @returns {Array<{ ordered: boolean, loose: boolean, start: number, items: Array<{ text: string[], children: Array }> }>} 顶层列表节点（start 为首项编号，<ol start> 用）
 */
function buildListTree(rawItems) {
  const root = [];
  const stack = []; // { indent, ordered, node }
  const lastItemChildren = (node) => node.items[node.items.length - 1].children;
  for (const item of rawItems) {
    while (stack.length && stack[stack.length - 1].indent > item.indent) stack.pop();
    let attach = null; // 需要另起新列表时，新节点挂进这个数组；null = 沿用栈顶列表
    if (!stack.length || stack[stack.length - 1].indent < item.indent) {
      attach = stack.length ? lastItemChildren(stack[stack.length - 1].node) : root;
    } else if (stack[stack.length - 1].ordered !== item.ordered) {
      stack.pop();
      attach = stack.length ? lastItemChildren(stack[stack.length - 1].node) : root;
    }
    if (attach) {
      const parentNode = stack.length ? stack[stack.length - 1].node : null;
      const node = { ordered: item.ordered, loose: false, items: [], start: item.num };
      attach.push(node);
      stack.push({ indent: item.indent, ordered: item.ordered, node });
      // 空行出现在父项内容里（子列表之前）→ 父列表松散。
      if (parentNode && item.afterBlank) parentNode.loose = true;
    }
    const top = stack[stack.length - 1];
    // 空行落在这个列表的两个项之间，或落在某项与其续行之间 → 该列表松散。
    if (item.afterBlank && top.node.items.length) top.node.loose = true;
    if (item.looseInside) top.node.loose = true;
    top.node.items.push({ text: item.text, children: [] });
  }
  return root;
}

/**
 * 渲染列表树为 <ul>/<ol> 嵌套 HTML。
 *
 * @param {Array} nodes 顶层列表节点
 * @returns {string} HTML
 */
function renderListNodes(nodes) {
  return nodes.map((node) => renderListNode(node)).join("\n");
}

function renderListNode(node) {
  const tag = node.ordered ? "ol" : "ul";
  // 首项编号不是 1 时写 start 属性（`3. 甲` → <ol start="3">，浏览器从 3 起数）。
  const startAttr = node.ordered && node.start && node.start !== 1 ? ` start="${node.start}"` : "";
  const items = node.items.map((it) => {
    let inner = renderInline(it.text.join(" "));
    if (node.loose) inner = `<p>${inner}</p>`;
    if (it.children.length) inner += `\n${renderListNodes(it.children)}`;
    return `<li>${inner}</li>`;
  });
  return `<${tag}${startAttr}>\n${items.join("\n")}\n</${tag}>`;
}

// ---------------------------------------------------------------------------
// 表格
// ---------------------------------------------------------------------------

/**
 * 是否为表格分隔行（`| --- | :--: |`，对齐标记可忽略）。
 *
 * @param {string} line 行文本
 * @returns {boolean}
 */
function isTableDelimiter(line) {
  const t = line.trim();
  if (!t.includes("|") && !/^-/.test(t)) return false;
  const cells = splitTableRow(t);
  if (!cells.length) return false;
  return cells.every((c) => /^:?-+:?$/.test(c));
}

/**
 * 按未转义的 `|` 切分表格行（首尾边界管道产生的空串丢弃，`\|` 还原）。
 *
 * @param {string} line 行文本
 * @returns {string[]} 单元格数组
 */
function splitTableRow(line) {
  const t = line.trim();
  const body = t.startsWith("|") ? t.slice(1) : t;
  const parts = (body.endsWith("|") ? body.slice(0, -1) : body).split(/(?<!\\)\|/);
  const cells = parts.map((c) => c.trim().replace(/\\\|/g, "|"));
  while (cells.length && !cells[0]) cells.shift();
  while (cells.length && !cells[cells.length - 1]) cells.pop();
  return cells;
}

/**
 * 解析并渲染一个管道表格（表头 + 分隔行 + 连续表体行）。
 *
 * @param {string[]} lines 全部行
 * @param {number} start 表头行号
 * @returns {{ html: string, end: number }}
 */
function parseTable(lines, start) {
  const header = splitTableRow(lines[start]);
  let i = start + 2;
  const rows = [];
  while (i < lines.length && /^\s*\|/.test(lines[i])) {
    rows.push(splitTableRow(lines[i]));
    i++;
  }
  const th = header.map((c) => `<th>${renderInline(c)}</th>`).join("\n");
  const tb = rows
    .map((r) => `<tr>\n${r.map((c) => `<td>${renderInline(c)}</td>`).join("\n")}\n</tr>`)
    .join("\n");
  return { html: `<table>\n<thead>\n<tr>\n${th}\n</tr>\n</thead>\n<tbody>\n${tb}\n</tbody>\n</table>`, end: i };
}

// ---------------------------------------------------------------------------
// 行内解析
// ---------------------------------------------------------------------------

/**
 * 从 s[at] === "[" 开始解析 `[text](href)`（不解析标题与嵌套括号）。
 *
 * @param {string} s 全文
 * @param {number} at `[` 的下标
 * @returns {{ text: string, href: string, end: number } | null}
 */
function parseLinkLike(s, at) {
  const closeBracket = s.indexOf("]", at + 1);
  if (closeBracket === -1 || s[closeBracket + 1] !== "(") return null;
  const closeParen = s.indexOf(")", closeBracket + 2);
  if (closeParen === -1) return null;
  return { text: s.slice(at + 1, closeBracket), href: s.slice(closeBracket + 2, closeParen), end: closeParen + 1 };
}

/**
 * 找强调（** / __ / ~~）的闭定界符下标。保守守卫：闭定界符前不能是空白，
 * `_` 的闭定界符后不能是字母数字（词内 snake_case 不强调）。
 *
 * @param {string} s 全文
 * @param {number} from 起始下标
 * @param {string} delim 双字符定界符（如 "**"、"~~"）
 * @param {string} openChar 定界符字符（"*" 或 "_" 或 "~"）
 * @returns {number} 闭定界符起始下标，找不到返回 -1
 */
function findEmphasisClose(s, from, delim, openChar) {
  let idx = from;
  for (;;) {
    idx = s.indexOf(delim, idx);
    if (idx === -1) return -1;
    if (/\s/.test(s[idx - 1] || " ")) { idx++; continue; }
    if (openChar === "_" && /[A-Za-z0-9]/.test(s[idx + delim.length] || "")) { idx++; continue; }
    return idx;
  }
}

/**
 * 找单字符强调（* / _）的闭定界符下标。保守守卫：内容不能为空（下标必须大于
 * 起始）、闭定界符前不能是空白、`_` 的闭定界符后不能是字母数字。
 *
 * @param {string} s 全文
 * @param {number} from 内容起始下标（开定界符后一个字符）
 * @param {string} c 定界符字符（"*" 或 "_"）
 * @returns {number} 闭定界符下标，找不到返回 -1
 */
function findEmphasisCloseSingle(s, from, c) {
  let idx = from;
  for (;;) {
    idx = s.indexOf(c, idx);
    if (idx === -1) return -1;
    if (idx <= from) { idx++; continue; }
    if (/\s/.test(s[idx - 1] || " ")) { idx++; continue; }
    if (c === "_" && /[A-Za-z0-9]/.test(s[idx + 1] || "")) { idx++; continue; }
    return idx;
  }
}

/**
 * 行内渲染：code / 图片占位 / 链接 / 自动链接 / strong / em / del，其余文本
 * 逐字符转义。裸 HTML（<script>、<img …> 等）一律当文字显示。
 *
 * @param {string} s 源文本
 * @returns {string} 行内 HTML
 */
function renderInline(s) {
  let out = "";
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i];

    // 行内代码：反引号串包裹，内容只做 HTML 转义。
    if (c === "`") {
      const run = s.slice(i).match(/^`+/)[0];
      const close = s.indexOf(run, i + run.length);
      if (close !== -1) {
        let content = s.slice(i + run.length, close);
        if (content.length >= 2 && content.startsWith(" ") && content.endsWith(" ") && content.trim()) {
          content = content.slice(1, -1);
        }
        out += `<code>${escapeHtml(content)}</code>`;
        i = close + run.length;
        continue;
      }
      out += escapeHtml(c);
      i++;
      continue;
    }

    // 图片：不输出 <img>，输出占位 span（离线单文件页不能带外链图片）。
    if (c === "!" && s[i + 1] === "[") {
      const img = parseLinkLike(s, i + 1);
      if (img) {
        out += `<span class="doc-image-note">[图片：${escapeHtml(img.text)}]（${escapeHtml(img.href)}）</span>`;
        i = img.end;
        continue;
      }
    }

    // 链接：白名单外（javascript:/data:/相对路径/#锚）降级为「text (href)」纯文字。
    if (c === "[") {
      const link = parseLinkLike(s, i);
      if (link) {
        const href = link.href.trim();
        if (/^(https?|mailto):/i.test(href)) {
          out += `<a href="${escapeHtml(href)}" rel="noopener noreferrer" target="_blank">${renderInline(link.text)}</a>`;
        } else {
          out += `${escapeHtml(link.text)} (${escapeHtml(href)})`;
        }
        i = link.end;
        continue;
      }
    }

    // 自动链接 <https://…> / <http://…> / <mailto:…>；其余 "<" 转义（裸 HTML 当文字）。
    if (c === "<") {
      const auto = /^<((?:https?|mailto):[^>\s]+)>/i.exec(s.slice(i));
      if (auto) {
        out += `<a href="${escapeHtml(auto[1])}" rel="noopener noreferrer" target="_blank">${escapeHtml(auto[1])}</a>`;
        i += auto[0].length;
        continue;
      }
      out += "&lt;";
      i++;
      continue;
    }

    // 强调 / 加粗 / 删除线。开定界符守卫：`_` 前不能是字母数字（词内不强调），
    // 单字符强调的下一个字符不能是空白或同字符。
    if (c === "*" || c === "_" || c === "~") {
      const canOpen = c !== "_" || !/[A-Za-z0-9]/.test(s[i - 1] || "");
      if (canOpen) {
        if (c !== "~" && s.startsWith(c + c, i)) {
          const close = findEmphasisClose(s, i + 2, c + c, c);
          if (close !== -1) {
            out += `<strong>${renderInline(s.slice(i + 2, close))}</strong>`;
            i = close + 2;
            continue;
          }
        }
        if (c === "~" && s.startsWith("~~", i)) {
          const close = findEmphasisClose(s, i + 2, "~~", "~");
          if (close !== -1) {
            out += `<del>${renderInline(s.slice(i + 2, close))}</del>`;
            i = close + 2;
            continue;
          }
        }
        const next = s[i + 1];
        if (c !== "~" && next !== undefined && !/\s/.test(next) && next !== c) {
          const close = findEmphasisCloseSingle(s, i + 1, c);
          if (close !== -1) {
            out += `<em>${renderInline(s.slice(i + 1, close))}</em>`;
            i = close + 1;
            continue;
          }
        }
      }
      out += escapeHtml(c);
      i++;
      continue;
    }

    if (c === "\\" && i === n - 1) {
      // 行尾反斜杠硬换行在段落层已处理；此处兜底为普通字符。
      out += "\\";
      i++;
      continue;
    }

    out += /[&<>"']/.test(c) ? escapeHtml(c) : c;
    i++;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 对外入口
// ---------------------------------------------------------------------------

/**
 * 把 Markdown 文本渲染成白名单内的 HTML。front matter 剥离；任何输入都不抛错、
 * 都返回字符串（内部异常时退回空串）。
 *
 * @param {string} text Markdown 源文本
 * @returns {string} HTML
 * @author cy
 * @since 1.1.0
 */
export function renderMarkdown(text) {
  try {
    // 渲染入口自己归一化（去 BOM、CRLF→LF）；extractFrontMatter 只吃归一化文本。
    const { body } = extractFrontMatter(normalizeText(text));
    return renderBlocks(body);
  } catch {
    return "";
  }
}
