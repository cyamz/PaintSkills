/* ==========================================================================
   PaintSkills Animator — Deterministic SVG Path Patrol Cat & Playback FSM
   ========================================================================== */
function createFlowAnimator({ getSvg, getNodeCenter, getRejectPos, getSpeedMs }) {
  let rafId = null;

  function stop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function placeMascot(nodeId, isRejected) {
    const svg = getSvg();
    if (!svg) return;
    const mascot = svg.querySelector("#patrolMascot");
    if (!mascot) return;
    if (isRejected) {
      const rp = getRejectPos();
      mascot.setAttribute("transform", `translate(${rp.x}, ${rp.y})`);
      return;
    }
    const pos = getNodeCenter(nodeId);
    if (pos) {
      mascot.setAttribute("transform", `translate(${pos.x}, ${pos.y})`);
    }
  }

  function animateAlongEdge(edgeId, targetNodeId, isRejected) {
    stop();
    const svg = getSvg();
    if (!svg) return;
    const mascot = svg.querySelector("#patrolMascot");
    const path = edgeId ? svg.querySelector(`#edge_${CSS.escape(edgeId)}`) : null;
    if (!mascot || !path || typeof path.getTotalLength !== "function") {
      placeMascot(targetNodeId, isRejected);
      return;
    }

    const totalLen = path.getTotalLength();
    if (!totalLen) {
      placeMascot(targetNodeId, isRejected);
      return;
    }

    const dur = Math.min(720, Math.max(280, getSpeedMs() * 0.45));
    const start = performance.now();

    function frame(now) {
      const t = Math.min(1, (now - start) / dur);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const pt = path.getPointAtLength(ease * totalLen);
      const bounce = Math.sin(t * Math.PI * 3) * 3.5;
      mascot.setAttribute("transform", `translate(${pt.x}, ${pt.y - 8 + bounce})`);
      if (t < 1) {
        rafId = requestAnimationFrame(frame);
      } else {
        rafId = null;
        placeMascot(targetNodeId, isRejected);
      }
    }
    rafId = requestAnimationFrame(frame);
  }

  return { stop, placeMascot, animateAlongEdge };
}
