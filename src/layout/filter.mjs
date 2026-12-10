import { CANVAS_W, CANVAS_H, buildBezierEdge } from "./utils.mjs";

export function layoutFilter(flow) {
  const nodes = [...(flow.nodes || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const edges = flow.edges || [];
  const count = Math.max(1, nodes.length);
  const padX = 28;
  const gap = 26;
  const nodeW = Math.min(144, Math.max(110, Math.floor((CANVAS_W - padX * 2 - gap * (count - 1)) / count)));
  const nodeH = 160;
  const totalW = nodeW * count + gap * (count - 1);
  const startX = Math.round((CANVAS_W - totalW) / 2);
  const y = Math.round((CANVAS_H - nodeH) / 2 - 10);

  const positioned = [];
  const nodeMap = new Map();
  nodes.forEach((node, idx) => {
    const x = startX + idx * (nodeW + gap);
    const box = { ...node, x, y, w: nodeW, h: nodeH, cx: Math.round(x + nodeW / 2), cy: Math.round(y + nodeH / 2), variant: "lens" };
    positioned.push(box);
    nodeMap.set(node.id, box);
  });

  const routedEdges = edges.map((e) => buildBezierEdge(e, nodeMap)).filter(Boolean);
  const entry = positioned[0] || { cx: 90, y: 110, h: 160 };
  const rejectShield = { x: Math.min(entry.cx + 120, CANVAS_W - 180), y: CANVAS_H - 66, w: 164, h: 50 };
  const rejectEdge = {
    id: "__reject__",
    d: `M ${entry.cx} ${entry.y + entry.h} C ${entry.cx} ${rejectShield.y + 8}, ${rejectShield.x - 32} ${rejectShield.y + 24}, ${rejectShield.x} ${rejectShield.y + 24}`,
    shield: rejectShield,
  };

  return { viewBox: `0 0 ${CANVAS_W} ${CANVAS_H}`, topology: "filter", nodes: positioned, edges: routedEdges, rejectEdge };
}
