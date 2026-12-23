// M6: Zero-dependency Agent execution trace (.jsonl) parser & IR flow mapper.
// Maps real Claude Code / Codex / Antigravity tool-call logs onto skill-ir.json nodes,
// flagging skipped required gates and non-zero validation exits.

function normPath(p) {
  return String(p || "").replace(/\\/g, "/").replace(/^\.\//, "").trim();
}

function normalizeRawEvent(raw, idx) {
  if (!raw || typeof raw !== "object") return null;
  const ts = typeof raw.ts === "string" ? raw.ts : (typeof raw.timestamp === "string" ? raw.timestamp : "");

  // Native PaintSkills trace shape
  if (typeof raw.event === "string") {
    const ev = raw.event.toLowerCase();
    return {
      idx,
      ts,
      kind: ev === "read" || ev === "tool" || ev === "gate" || ev === "write" ? ev : "other",
      file: normPath(raw.file || raw.path || ""),
      cmd: typeof raw.cmd === "string" ? raw.cmd : "",
      exit: typeof raw.exit === "number" ? raw.exit : null,
      node: typeof raw.node === "string" ? raw.node : "",
      note: typeof raw.note === "string" ? raw.note : "",
    };
  }

  // Claude Code / Codex / generic tool_use transcript shape
  const toolName = String(raw.name || raw.tool || raw.toolName || "").toLowerCase();
  const inp = raw.input || raw.arguments || raw.args || {};
  if (toolName) {
    if (/(^read|view_file|cat)/.test(toolName)) {
      return { idx, ts, kind: "read", file: normPath(inp.file_path || inp.Path || inp.path || ""), cmd: "", exit: null, node: "", note: toolName };
    }
    if (/(write|edit|replace)/.test(toolName)) {
      return { idx, ts, kind: "write", file: normPath(inp.file_path || inp.Path || inp.path || ""), cmd: "", exit: null, node: "", note: toolName };
    }
    if (/(bash|run_command|shell|exec)/.test(toolName)) {
      const cmd = String(inp.command || inp.CommandLine || inp.cmd || "");
      return { idx, ts, kind: "tool", file: "", cmd, exit: typeof raw.exit === "number" ? raw.exit : null, node: "", note: toolName };
    }
  }
  return null;
}

export function parseTraceLines(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed);
      return Array.isArray(arr) ? arr.map(normalizeRawEvent).filter(Boolean) : [];
    } catch {
      return [];
    }
  }
  const out = [];
  const lines = trimmed.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i].trim();
    if (!ln || ln.startsWith("#")) continue;
    try {
      const ev = normalizeRawEvent(JSON.parse(ln), i);
      if (ev) out.push(ev);
    } catch { /* skip malformed lines */ }
  }
  return out;
}

function matchNode(ev, nodes) {
  if (ev.node && nodes.some((n) => n.id === ev.node)) return ev.node;

  // 1. File-based match against node.assets[] or node.source_ref.file
  if (ev.file) {
    const low = ev.file.toLowerCase();
    for (const n of nodes) {
      const refs = [
        ...(Array.isArray(n.assets) ? n.assets : []),
        n.source_ref?.file,
      ].filter(Boolean).map((x) => normPath(x).toLowerCase());
      if (refs.some((r) => low === r || low.endsWith("/" + r))) return n.id;
    }
  }

  // 2. Command/tool-based match against script/gate nodes
  if (ev.cmd) {
    const cmdLow = ev.cmd.toLowerCase();
    for (const n of nodes) {
      const bag = `${n.id} ${n.label || ""} ${n.sublabel || ""}`.toLowerCase();
      if (n.kind === "gate" && /\b(validate|check|audit|verify|lint|test)\b/.test(cmdLow)) return n.id;
      if (n.kind === "script" && /\b(scan|build|generate|render|compile|node|python|bash)\b/.test(cmdLow)) {
        if (bag.includes("scan") && cmdLow.includes("scan")) return n.id;
        if (bag.includes("build") && cmdLow.includes("build")) return n.id;
      }
    }
    const firstScript = nodes.find((n) => n.kind === "script" || n.kind === "gate");
    if (firstScript && /\b(scan|validate|build|check|audit)\b/.test(cmdLow)) return firstScript.id;
  }

  // 3. Write event -> output stage node
  if (ev.kind === "write") {
    const outNode = nodes.find((n) => n.stage === "output") || nodes[nodes.length - 1];
    if (outNode) return outNode.id;
  }
  return null;
}

/**
 * Maps raw JSONL trace text onto a skill IR's flow graph and produces replay steps + compliance findings.
 */
export function parseTraceToReplay(traceText, ir) {
  const nodes = Array.isArray(ir?.flow?.nodes) ? ir.flow.nodes : [];
  const events = parseTraceLines(traceText);
  const visitedSet = new Set();
  const visitedOrder = [];
  const steps = [];
  const violations = [];
  let sawGatePass = false;
  const hasRequiredGate = nodes.some((n) => (n.kind === "gate" || n.kind === "filter") && !n.requires_env);

  for (const ev of events) {
    const nodeId = matchNode(ev, nodes);
    const nodeObj = nodes.find((n) => n.id === nodeId);
    let status = "ok";
    let action = ev.kind === "read"
      ? `读取 ${ev.file || "文件"}`
      : ev.kind === "write"
        ? `输出 ${ev.file || "产物"}`
        : ev.cmd
          ? `执行 ${ev.cmd.slice(0, 44)}`
          : (ev.note || ev.kind);
    let detail = ev.note || ev.cmd || ev.file || "";

    if (ev.exit !== null && ev.exit !== 0) {
      status = "violation";
      violations.push({ step: steps.length + 1, node: nodeId, reason: `命令返回非零退出码 (${ev.exit})：${ev.cmd.slice(0, 80)}` });
    }
    if (nodeObj && (nodeObj.kind === "gate" || nodeObj.kind === "filter") && (ev.exit === null || ev.exit === 0)) {
      sawGatePass = true;
    }
    if (ev.kind === "write" && hasRequiredGate && !sawGatePass) {
      status = "violation";
      violations.push({ step: steps.length + 1, node: nodeId, reason: `在必经校验门禁通过前直接写入输出（${ev.file || "未命名产物"}）` });
    }

    if (nodeId) {
      if (!visitedSet.has(nodeId)) {
        visitedSet.add(nodeId);
        visitedOrder.push(nodeId);
      }
      steps.push({ idx: steps.length + 1, ts: ev.ts, node: nodeId, action, detail, status });
    }
  }

  const missedRequiredNodes = nodes
    .filter((n) => !n.requires_env && n.kind !== "human" && !visitedSet.has(n.id))
    .map((n) => ({ id: n.id, label: n.label, kind: n.kind }));

  return {
    totalEvents: events.length,
    matchedEvents: steps.length,
    visitedNodes: visitedOrder,
    missedRequiredNodes,
    violations,
    steps,
  };
}
