import { CANVAS_H, buildBezierEdge } from "./utils.mjs";

// Loop flows put most nodes on the two rails between entry and exit, so they
// need a wider canvas than the other topologies to keep wider loops readable.
const LOOP_W = 1240;

export function layoutLoop(flow) {
  const nodes = [...(flow.nodes || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const edges = flow.edges || [];
  const nodeW = 142;
  const nodeH = 74;

  // Separate entry (first), exit (last if >=3), and loop body (upper = llm/default, lower = human)
  const positioned = [];
  const nodeMap = new Map();
  const count = nodes.length;

  nodes.forEach((node, idx) => {
    let x, y;
    if (idx === 0) {
      x = 24;
      y = Math.round((CANVAS_H - nodeH) / 2);
    } else if (idx === count - 1 && count >= 3) {
      x = LOOP_W - nodeW - 24;
      y = Math.round((CANVAS_H - nodeH) / 2);
    } else {
      const innerIdx = idx - 1;
      const innerCount = Math.max(1, count - 2);
      const isHuman = node.kind === "human" || (node.lane ?? 0) > 0;
      const spanX = LOOP_W - 2 * nodeW - 120;
      x = Math.round(nodeW + 60 + (innerCount === 1 ? spanX / 2 - nodeW / 2 : (spanX - nodeW) * (innerIdx / (innerCount - 1))));
      y = isHuman ? 255 : 68;
    }
    const box = { ...node, x, y, w: nodeW, h: nodeH, cx: Math.round(x + nodeW / 2), cy: Math.round(y + nodeH / 2) };
    positioned.push(box);
    nodeMap.set(node.id, box);
  });

  const routedEdges = edges.map((e) => buildBezierEdge(e, nodeMap)).filter(Boolean);
  const entry = positioned[0] || { cx: 95, y: 163, h: 74 };
  const rejectShield = { x: 210, y: CANVAS_H - 68, w: 164, h: 50 };
  const rejectEdge = {
    id: "__reject__",
    d: `M ${entry.cx} ${entry.y + entry.h} C ${entry.cx} ${rejectShield.y + 8}, ${rejectShield.x - 32} ${rejectShield.y + 24}, ${rejectShield.x} ${rejectShield.y + 24}`,
    shield: rejectShield,
  };

  return { viewBox: `0 0 ${LOOP_W} ${CANVAS_H}`, topology: "loop", nodes: positioned, edges: routedEdges, rejectEdge };
}
