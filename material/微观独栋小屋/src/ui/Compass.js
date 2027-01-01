/**
 * 场景外围指南针：
 * - 固定“真北朝上”的地理罗盘，明确显示 N/E/S/W 与角度刻度；
 * - 景观朝向箭头（景观正面朝向，真北 0° 顺时针）；
 * - 太阳 / 月亮方位标记（高度角越低越淡，地平线以下隐藏）；
 * - 相机视线方向扇形，随环绕 / 拖拽实时转动。
 */
export class Compass {
  constructor(container = document.getElementById("compass")) {
    this.container = container;
    if (!this.container) return;
    this._build();
  }

  _build() {
    this.container.innerHTML = `
      <svg class="compass__svg" viewBox="0 0 120 120" aria-label="地理指南针">
        <circle class="compass__dial" cx="60" cy="60" r="46" />
        <circle class="compass__inner" cx="60" cy="60" r="37" />
        <g class="compass__ticks">
          ${Array.from({ length: 24 }, (_, i) => {
            const a = (i * 15 * Math.PI) / 180;
            const r1 = i % 6 === 0 ? 40 : i % 2 === 0 ? 42 : 43.5;
            const r2 = 46;
            return `<line x1="${(60 + Math.sin(a) * r1).toFixed(2)}" y1="${(60 - Math.cos(a) * r1).toFixed(2)}" x2="${(60 + Math.sin(a) * r2).toFixed(2)}" y2="${(60 - Math.cos(a) * r2).toFixed(2)}" />`;
          }).join("")}
        </g>
        <text class="compass__cardinal compass__cardinal--n" x="60" y="25">N</text>
        <text class="compass__cardinal" x="97" y="63.5">E</text>
        <text class="compass__cardinal" x="60" y="101">S</text>
        <text class="compass__cardinal" x="23" y="63.5">W</text>
        <g data-compass="sun" class="compass__sun">
          <circle cx="60" cy="20" r="3.4" />
          <circle cx="60" cy="20" r="6" class="compass__halo" />
        </g>
        <g data-compass="moon" class="compass__moon">
          <circle cx="60" cy="20" r="3.6" />
        </g>
        <g data-compass="orientation" class="compass__orientation">
          <path d="M60 40 L65 66 L60 62 L55 66 Z" />
        </g>
        <g data-compass="camera" class="compass__camera">
          <path d="M60 18 L66 29 L54 29 Z" />
        </g>
        <circle class="compass__hub" cx="60" cy="60" r="2.6" />
      </svg>
      <div class="compass__meta">
        <span class="compass__north">真北 0°</span>
        <span class="compass__value" data-compass-text>朝向 180°</span>
      </div>
    `;
    this.sunEl = this.container.querySelector('[data-compass="sun"]');
    this.moonEl = this.container.querySelector('[data-compass="moon"]');
    this.orientationEl = this.container.querySelector('[data-compass="orientation"]');
    this.cameraEl = this.container.querySelector('[data-compass="camera"]');
    this.textEl = this.container.querySelector("[data-compass-text]");
  }

  _point(azimuthDeg, radius) {
    const a = (azimuthDeg * Math.PI) / 180;
    return { x: 60 + Math.sin(a) * radius, y: 60 - Math.cos(a) * radius };
  }

  /**
   * @param {object} state EnvironmentManager.getState()
   * @param {{cameraAzimuth:number}} extra 相机视线方向（真北 0° 顺时针）
   */
  update(state, extra = {}) {
    if (!this.container) return;
    const controls = state?.controls ?? {};
    this.container.hidden = !controls.showCompass;
    if (!controls.showCompass) return;

    const geo = state.geography ?? {};
    const astro = state.astronomy ?? {};
    const orientation = geo.orientation ?? 0;

    this.orientationEl.setAttribute("transform", `rotate(${orientation.toFixed(1)} 60 60)`);

    const sunAz = astro.sunAzimuth ?? 0;
    const sunAlt = astro.sunAltitude ?? -90;
    if (sunAlt > -6) {
      const p = this._point(sunAz, 30);
      this.sunEl.setAttribute("transform", `translate(${(p.x - 60).toFixed(2)} ${(p.y - 60).toFixed(2)})`);
      this.sunEl.style.display = "";
      this.sunEl.style.opacity = String(Math.max(0.25, Math.min(1, (sunAlt + 6) / 18)));
    } else {
      this.sunEl.style.display = "none";
    }

    const moonAz = astro.moonAzimuth ?? 0;
    const moonAlt = astro.moonAltitude ?? -90;
    if (moonAlt > -1) {
      const p = this._point(moonAz, 36);
      this.moonEl.setAttribute("transform", `translate(${(p.x - 60).toFixed(2)} ${(p.y - 60).toFixed(2)})`);
      this.moonEl.style.display = "";
      const illum = astro.moonIllumination ?? 0.5;
      this.moonEl.style.opacity = String(Math.max(0.3, 0.35 + 0.65 * illum));
    } else {
      this.moonEl.style.display = "none";
    }

    const cameraAz = Number.isFinite(extra.cameraAzimuth) ? extra.cameraAzimuth : 0;
    this.cameraEl.setAttribute("transform", `rotate(${cameraAz.toFixed(1)} 60 60)`);
    if (this.textEl) this.textEl.textContent = `朝向 ${Math.round(orientation)}°`;
  }
}

/** 由相机位置与注视点计算视线方向的真北方位角（0~360°）。 */
export function cameraViewAzimuth(camera, target) {
  const fx = target.x - camera.position.x;
  const fz = target.z - camera.position.z;
  const deg = (Math.atan2(fx, -fz) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}
