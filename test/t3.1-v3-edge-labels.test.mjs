import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { computeLayout } from "../src/layout/index.mjs";
import { layoutRouter } from "../src/layout/router.mjs";
import { layoutPipeline } from "../src/layout/pipeline.mjs";
import { placeEdgeLabels, labelBox, textWidth10, CANVAS_W, CANVAS_H } from "../src/layout/utils.mjs";
import { validateSkillIr } from "../src/validator.mjs";
import { buildSkillHtml } from "../src/builder.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");

// Boxes that only share an edge are not overlapping (open intervals, same as the layout).
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Per-axis gap between two boxes: positive when separated on that axis, negative when the
// projections overlap. The layout treats a node box inflated by 3 as the obstacle, so a
// label that is not over a node keeps a clearance of >= 3 on at least one axis.
function axisGaps(a, b) {
  return {
    gx: Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w)),
    gy: Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h)),
  };
}

function assertLabelClearOfNodes(edgeId, box, nodes) {
  for (const node of nodes) {
    const { gx, gy } = axisGaps(box, node);
    assert.ok(
      gx >= 3 || gy >= 3,
      `label of edge "${edgeId}" is closer than 3px to node "${node.id}": label ${JSON.stringify(box)} vs node ${JSON.stringify(node)} (gapX ${gx}, gapY ${gy})`
    );
  }
}

// Every labelled edge must sit fully on the canvas, clear of all node boxes (inflated by 2,
// plus the >= 3px clearance the layout actually enforces) and of every other label; and the
// layout must not report any label it failed to move.
function assertLabelsClear(layout) {
  const vb = String(layout.viewBox || "").trim().split(/\s+/).map(Number);
  const canvasW = Number.isFinite(vb[2]) && vb[2] > 0 ? vb[2] : CANVAS_W;
  const canvasH = Number.isFinite(vb[3]) && vb[3] > 0 ? vb[3] : CANVAS_H;
  const obstacles = layout.nodes.map((n) => ({ x: n.x - 2, y: n.y - 2, w: n.w + 4, h: n.h + 4 }));
  const placed = [];
  for (const edge of layout.edges) {
    const box = labelBox(edge);
    if (!box) continue;
    const onCanvas = box.x >= 0 && box.y >= 0 && box.x + box.w <= canvasW && box.y + box.h <= canvasH;
    assert.ok(onCanvas, `label of edge "${edge.id}" must stay on the canvas (box ${JSON.stringify(box)}, canvas ${canvasW}x${canvasH})`);
    for (const node of obstacles) {
      assert.ok(!overlap(box, node), `label of edge "${edge.id}" overlaps node box: label ${JSON.stringify(box)} vs node ${JSON.stringify(node)}`);
    }
    assertLabelClearOfNodes(edge.id, box, layout.nodes);
    for (const other of placed) {
      assert.ok(!overlap(box, other), `label of edge "${edge.id}" overlaps another label: ${JSON.stringify(box)} vs ${JSON.stringify(other)}`);
    }
    placed.push(box);
  }
  assert.deepEqual(layout.labelCollisions, [], "no edge label may end up on a node");
}

const makeNode = (id, order, lane, kind, stage) => ({ id, label: id, kind, stage, order, lane });

// Router: entry -> three parallel rows -> merge -> polish -> out (7 nodes, 5 columns).
// Column gap is 36px while every 4-CJK-char label is 46px wide, so mid-gap anchors collide.
function fanoutFlow() {
  return {
    topology: "router",
    nodes: [
      makeNode("entry", 0, 0, "gate", "input"),
      makeNode("draft1", 1, 0, "llm", "process"),
      makeNode("draft2", 1, 1, "llm", "process"),
      makeNode("draft3", 1, 2, "llm", "process"),
      makeNode("merge", 2, 0, "script", "process"),
      makeNode("polish", 3, 0, "filter", "process"),
      makeNode("ship", 4, 0, "gate", "output"),
    ],
    edges: [
      { id: "f1", from: "entry", to: "draft1", label: "解析输入" },
      { id: "f2", from: "entry", to: "draft2", label: "分发任务" },
      { id: "f3", from: "entry", to: "draft3", label: "兜底处理" },
      { id: "f4", from: "draft1", to: "merge", label: "汇总结果" },
      { id: "f5", from: "draft2", to: "merge", label: "合并结果" },
      { id: "f6", from: "draft3", to: "merge", label: "收敛结果" },
      { id: "f7", from: "merge", to: "polish", label: "生成产出" },
      { id: "f8", from: "polish", to: "ship", label: "输出交付" },
    ],
  };
}

// Pipeline: 5 columns, the 4th holds two rows, plus a backward edge validate -> draft.
function pipelineFlow() {
  return {
    topology: "pipeline",
    nodes: [
      makeNode("s_draft", 0, 0, "llm", "input"),
      makeNode("s_enrich", 1, 0, "llm", "process"),
      makeNode("s_review", 2, 0, "llm", "process"),
      makeNode("s_validate", 3, 0, "script", "process"),
      makeNode("s_fix", 3, 1, "human", "process"),
      makeNode("s_ship", 4, 0, "gate", "output"),
    ],
    edges: [
      { id: "p1", from: "s_draft", to: "s_enrich", label: "补充细节" },
      { id: "p2", from: "s_enrich", to: "s_review", label: "自查一遍" },
      { id: "p3", from: "s_review", to: "s_validate", label: "提交校验" },
      { id: "p4", from: "s_review", to: "s_fix", label: "人工润色" },
      { id: "p5", from: "s_validate", to: "s_ship", label: "放行发布" },
      { id: "p6", from: "s_fix", to: "s_ship", label: "定稿交付" },
      { id: "p7", from: "s_validate", to: "s_draft", label: "打回重写" },
    ],
  };
}

test("router fan-out onto three rows: every labelled edge lands clear of the nodes", () => {
  const flow = fanoutFlow();
  const raw = layoutRouter(flow);
  const layout = computeLayout(flow);
  assertLabelsClear(layout);

  // Candidate order: entry -> middle row keeps its labelX and lifts to candidate #1,
  // (labelX, min(F.y, T.y) - 5) — not one of the ±14/±28 nudges around the default spot.
  const edge = layout.edges.find((e) => e.id === "f2");
  const original = raw.edges.find((e) => e.id === "f2");
  const F = layout.nodes.find((n) => n.id === "entry");
  const T = layout.nodes.find((n) => n.id === "draft2");
  assert.equal(edge.labelX, original.labelX, "candidate #1 keeps labelX");
  assert.equal(edge.labelY, Math.min(F.y, T.y) - 5, `candidate #1 lifts the label to min(F.y, T.y) - 5, got labelY ${edge.labelY}`);
});

test("pipeline with two-row column and backward edge: labels clear, curves untouched", () => {
  const flow = pipelineFlow();
  const raw = layoutPipeline(flow);
  const layout = computeLayout(flow);

  assertLabelsClear(layout);

  // placeEdgeLabels may move labelX/labelY but must never touch `d`: the guide cat walks
  // the original curve, so before/after d must be identical for every edge.
  const rerouted = placeEdgeLabels(layout.edges, layout.nodes);
  for (const edge of rerouted.edges) {
    const before = layout.edges.find((e) => e.id === edge.id);
    assert.equal(edge.d, before.d, `d of edge "${edge.id}" changed in placeEdgeLabels`);
  }
  for (const edge of layout.edges) {
    const original = raw.edges.find((e) => e.id === edge.id);
    assert.equal(edge.d, original.d, `d of edge "${edge.id}" differs from the raw layout`);
  }

  // The backward edge's label sits in the free band under the arcs, so it stays put.
  const back = layout.edges.find((e) => e.id === "p7");
  const backRaw = raw.edges.find((e) => e.id === "p7");
  assert.equal(back.labelX, backRaw.labelX);
  assert.equal(back.labelY, backRaw.labelY);
});

test("a short label between two adjacent nodes keeps the default anchor", () => {
  const flow = {
    topology: "router",
    nodes: [makeNode("solo_a", 0, 0, "gate", "input"), makeNode("solo_b", 1, 0, "llm", "process")],
    edges: [{ id: "short1", from: "solo_a", to: "solo_b", label: "复核" }],
  };
  const raw = layoutRouter(flow);
  const layout = computeLayout(flow);
  const edge = layout.edges.find((e) => e.id === "short1");
  const original = raw.edges.find((e) => e.id === "short1");
  assert.equal(edge.labelX, original.labelX, "2-char label (26px) fits the 36px column gap: labelX must stay");
  assert.equal(edge.labelY, original.labelY, "labelY must stay");
  assertLabelsClear(layout);
});

test("a 30-CJK-char label that fits nowhere is reported, and the validator warns at G4", () => {
  const flow = pipelineFlow();
  const longEdge = flow.edges.find((e) => e.id === "p6");
  longEdge.label = "长".repeat(30);
  const layout = computeLayout(flow);
  assert.deepEqual(layout.labelCollisions, ["p6"], "the over-long label must be reported as unmovable");

  // Same flow inside a full example IR: the validator surfaces it as a G4 warning whose
  // path points at the offending edge label.
  const ir = JSON.parse(readFileSync(join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"), "utf-8"));
  ir.flow = { ...flow, scenarios: [] };
  const res = validateSkillIr(ir);
  const idx = flow.edges.findIndex((e) => e.id === "p6");
  const hit = res.warnings.find((w) => w.gate === "G4" && w.path === `$.flow.edges[${idx}].label`);
  assert.ok(hit, `expected a G4 warning at $.flow.edges[${idx}].label, got: ${JSON.stringify(res.warnings.filter((w) => w.gate === "G4"))}`);
  assert.ok(hit.message.includes('"p6"'));
});

test("computeLayout is deterministic: same flow in, deep-equal layout out", () => {
  const flow = fanoutFlow();
  assert.deepEqual(computeLayout(flow), computeLayout(flow));
  assert.deepEqual(computeLayout(pipelineFlow()), computeLayout(pipelineFlow()));
});

test("shipped samples keep laying out without exceptions and with clear labels", () => {
  const fixtureRoots = [join(REPO_ROOT, "test/fixtures/v1.0"), join(REPO_ROOT, "test/fixtures/t3.1/skills")];
  const names = fixtureRoots.flatMap((root) =>
    readdirSync(root)
      .filter((name) => {
        try {
          JSON.parse(readFileSync(join(root, name, "skill-ir.json"), "utf-8"));
          return true;
        } catch {
          return false;
        }
      })
      .map((name) => join(root, name)),
  );
  names.sort();
  assert.ok(names.length >= 9, `expected the nine shipped samples, found: ${names.join(", ")}`);
  for (const dir of names) {
    const ir = JSON.parse(readFileSync(join(dir, "skill-ir.json"), "utf-8"));
    const layout = computeLayout(ir.flow);
    assertLabelsClear(layout);
  }
});

test("renderer draws edge labels with a canvas-coloured halo", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-edge-label-"));
  try {
    const built = await buildSkillHtml({
      irPath: join(REPO_ROOT, "test/fixtures/v1.0/ui-taste/skill-ir.json"),
      outPath: join(tmp, "ui-taste.html"),
    });
    const html = await readFile(built.outPath, "utf-8");
    assert.ok(html.includes("svg-edge-label"), "built page must contain the svg-edge-label class");
    assert.ok(html.includes('paint-order="stroke"'), "labels must paint their stroke beneath the fill");
    assert.ok(html.includes('stroke="var(--bg-canvas)"'), "the halo must use the canvas background colour");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

// Hand-built node boxes (placeEdgeLabels takes positioned boxes straight from the layout,
// so unit-level fixtures may place them anywhere). This one parks node H 1px below the
// band where candidate #1 would drop the label: with the documented ±3 obstacle inflation
// that candidate is still blocked and the label moves to candidate #2 (5px clear of H);
// with the inflation removed candidate #1 would win and sit 1px from H.
test("labels keep at least 3px clearance from node boxes (obstacles are inflated by 3)", () => {
  const nodes = [
    { id: "left", x: 0, y: 100, w: 100, h: 60 },
    { id: "right", x: 400, y: 100, w: 100, h: 60 },
    { id: "wall", x: 180, y: 98, w: 100, h: 60 },
  ];
  const edge = { id: "e1", from: "left", to: "right", label: "解析输入", labelX: 250, labelY: 130 };
  const { edges } = placeEdgeLabels([edge], nodes);
  const box = labelBox(edges[0]);
  assertLabelClearOfNodes("e1", box, nodes);
});

// Candidate order: the top-edge candidate (#1) must win over the ±14/±28 nudges (#7).
// The default anchor sits inside the source node; candidate #1 skims the inflated node top
// (usable), and so does the labelY - 14 nudge (its box bottom lands at 193 < 197, clear of
// the node) — so putting the nudge group first would move this label to the nudge instead.
test("candidate order: the top-edge candidate beats the ±14/±28 nudges", () => {
  const nodes = [
    { id: "src", x: 0, y: 200, w: 100, h: 60 },
    { id: "dst", x: 300, y: 200, w: 100, h: 60 },
  ];
  const edge = { id: "e2", from: "src", to: "dst", label: "解析输入", labelX: 50, labelY: 205 };
  const { edges } = placeEdgeLabels([edge], nodes);
  const F = nodes.find((n) => n.id === "src");
  const T = nodes.find((n) => n.id === "dst");
  assert.equal(edges[0].labelX, 50, "candidate #1 keeps labelX");
  assert.equal(edges[0].labelY, Math.min(F.y, T.y) - 5, `candidate #1 (labelY = min(F.y, T.y) - 5 = ${Math.min(F.y, T.y) - 5}) must win, got labelY ${edges[0].labelY}`);
  assertLabelClearOfNodes("e2", labelBox(edges[0]), nodes);
});

// An unmovable label still occupies the space it sits in: a second edge sharing the same
// default anchor must be routed around it. Without the reservation the second label would
// stay at the shared default spot and overlap the stuck one.
test("an unmovable label still reserves its spot: later labels route around it", () => {
  const nodes = [
    { id: "left", x: 0, y: 100, w: 100, h: 60 },
    { id: "right", x: 300, y: 100, w: 100, h: 60 },
    { id: "wall_top", x: 150, y: 60, w: 100, h: 40 },
    { id: "wall_bottom", x: 150, y: 176, w: 100, h: 40 },
  ];
  // Same default anchor for both; the walls block every candidate of the over-long label.
  const edges = [
    { id: "stuck", from: "left", to: "right", label: "长".repeat(30), labelX: 200, labelY: 130 },
    { id: "follower", from: "left", to: "right", label: "复审确认", labelX: 200, labelY: 130 },
  ];
  const { edges: placed, collisions } = placeEdgeLabels(edges, nodes);
  assert.deepEqual(collisions, ["stuck"], "the over-long label must be reported as unmovable");
  const stuckBox = labelBox(placed.find((e) => e.id === "stuck"));
  const followerBox = labelBox(placed.find((e) => e.id === "follower"));
  assert.ok(!overlap(stuckBox, followerBox), `the follower must not overlap the stuck label: ${JSON.stringify(followerBox)} vs ${JSON.stringify(stuckBox)}`);
  assertLabelClearOfNodes("follower", followerBox, nodes);
});
