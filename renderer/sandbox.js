/* ==========================================================================
   PaintSkills Sandbox — Shadow DOM Isolation for Live Case HTML/CSS
   ========================================================================== */
function mountShadowSandbox(hostEl, cssText, htmlText, onMarkerClick) {
  if (!hostEl) return;
  const shadow = hostEl.shadowRoot || hostEl.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${cssText || ""}</style>${htmlText || ""}`;

  if (typeof onMarkerClick === "function") {
    const markers = shadow.querySelectorAll("[data-mk]");
    markers.forEach((btn) => {
      btn.addEventListener("click", () => {
        markers.forEach((m) => m.classList.toggle("selected", m === btn));
        onMarkerClick(Number(btn.getAttribute("data-mk")));
      });
    });
  }
}
