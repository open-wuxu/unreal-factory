/** HUD 绑定：自动环绕开关与重置视角按钮。 */
export function createUI({ onToggleOrbit, onReset }) {
  const toggle = document.querySelector('[data-action="toggle-orbit"]');
  const reset = document.querySelector('[data-action="reset"]');

  toggle?.addEventListener("click", () => onToggleOrbit());
  reset?.addEventListener("click", () => onReset());

  return {
    setOrbit(on) {
      if (!toggle) return;
      toggle.classList.toggle("is-active", on);
      toggle.setAttribute("aria-pressed", String(on));
    },
  };
}

export function showFallback() {
  const fallback = document.getElementById("fallback");
  const canvas = document.getElementById("scene");
  if (fallback) fallback.hidden = false;
  if (canvas) canvas.hidden = true;
  document.querySelectorAll(".hud, .hint").forEach((el) => {
    el.hidden = true;
  });
}
