import { LIGHTING_MODES } from "../config/sceneConfig.js";
import { listPresetsForMode } from "../environment/lighting/lightingPresets.js";
import { ENVIRONMENT_PRESET_LIST } from "../environment/presets/environmentPresets.js";

const MOBILE_BREAKPOINT = 900;

const LIGHTING_SLIDERS = [
  { key: "intensity", label: "光照强度", min: 0.3, max: 3, step: 0.05, digits: 2 },
  { key: "elevation", label: "高度角", min: 8, max: 85, step: 1, digits: 0, unit: "°" },
  { key: "azimuth", label: "方位角", min: 0, max: 360, step: 1, digits: 0, unit: "°" },
  { key: "temperature", label: "色温", min: 2500, max: 10000, step: 100, digits: 0, unit: "K" },
  { key: "shadowIntensity", label: "阴影强度", min: 0, max: 1, step: 0.01, digits: 2 },
];

const WEATHER_BLOCKS = [
  {
    group: "wind",
    label: "风",
    params: [
      { key: "speed", label: "风速", min: 0, max: 1, step: 0.01, digits: 2 },
      { key: "direction", label: "风向", min: 0, max: 360, step: 5, digits: 0, unit: "°" },
      { key: "gust", label: "阵风", min: 0, max: 1, step: 0.01, digits: 2 },
    ],
  },
  {
    group: "rain",
    label: "降雨",
    params: [{ key: "intensity", label: "雨量", min: 0, max: 1, step: 0.01, digits: 2, word: "rain" }],
  },
  {
    group: "snow",
    label: "降雪",
    params: [
      { key: "intensity", label: "雪量", min: 0, max: 1, step: 0.01, digits: 2, word: "snow" },
      { key: "accumulation", label: "积雪程度", min: 0, max: 1, step: 0.01, digits: 2 },
      { key: "flakeSize", label: "雪花大小", min: 0.5, max: 1.6, step: 0.05, digits: 2 },
      { key: "fallSpeed", label: "下落速度", min: 0.4, max: 1.8, step: 0.05, digits: 2 },
    ],
  },
  {
    group: "frost",
    label: "霜冻",
    params: [{ key: "intensity", label: "强度", min: 0, max: 1, step: 0.01, digits: 2 }],
  },
];

function rainWord(value) {
  if (value < 0.05) return "无";
  if (value < 0.3) return "小雨";
  if (value < 0.65) return "中雨";
  return "大雨";
}

function snowWord(value) {
  if (value < 0.05) return "无";
  if (value < 0.3) return "小雪";
  if (value < 0.65) return "中雪";
  return "大雪";
}

function windWord(speed) {
  if (speed < 0.05) return "无风";
  if (speed < 0.35) return "微风";
  if (speed < 0.6) return "和风";
  if (speed < 0.85) return "强风";
  return "大风";
}

function sliderHtml(path, label, param) {
  return `
    <label class="slider-row">
      <span class="slider-row__head">
        <span class="slider-row__label">${label}</span>
        <output class="slider-row__value" data-value="${path}"></output>
      </span>
      <input
        type="range"
        data-param="${path}"
        min="${param.min}"
        max="${param.max}"
        step="${param.step}"
        aria-label="${label}"
      />
    </label>
  `;
}

function weatherBlockHtml(block) {
  const params = block.params.map((p) => sliderHtml(`${block.group}.${p.key}`, p.label, p)).join("");
  return `
    <div class="weather-block" data-block="${block.group}">
      <div class="weather-head">
        <button
          type="button"
          class="switch"
          role="switch"
          aria-checked="false"
          aria-label="${block.label}开关"
          data-toggle="${block.group}.enabled"
        ><span class="switch__knob"></span></button>
        <span class="weather-title">${block.label}</span>
        <span class="weather-note" data-note="${block.group}"></span>
      </div>
      <div class="weather-params">${params}</div>
    </div>
  `;
}

/**
 * 控制面板（自定义 HTML UI）：景观选择、环境预设、光照、天气与视角控制。
 * 只通过 EnvironmentManager / SceneManager / CameraController 的公开接口操纵状态，
 * 不直接访问任何景观内部对象。
 */
export class GUIController {
  constructor({ registry, sceneManager, environmentManager, cameraController, onLandscapeRequest }) {
    this.registry = registry;
    this.sceneManager = sceneManager;
    this.env = environmentManager;
    this.camera = cameraController;
    this.onLandscapeRequest = onLandscapeRequest;

    this.panel = document.getElementById("environment-panel");
    this.toggleButton = document.querySelector('[data-action="toggle-panel"]');
    this.panelOpen = false;
    this.lastMobile = window.innerWidth < MOBILE_BREAKPOINT;
    this.uiHidden = false;
    this._renderedPresetMode = null;

    this._buildPanel();
    this._bindEvents();

    this.env.subscribe(() => this.sync());
    this.sceneManager.onLandscapeChange(() => this.sync());

    this.setPanelOpen(!this.lastMobile);
    this.sync();
  }

  _buildPanel() {
    const presetButtons = ENVIRONMENT_PRESET_LIST.map(
      (preset) =>
        `<button type="button" class="preset-chip" data-preset="${preset.id}" title="${preset.description}">${preset.label}</button>`,
    ).join("");

    const modeButtons = Object.values(LIGHTING_MODES)
      .map((mode) => `<button type="button" class="seg-btn" data-mode="${mode.id}">${mode.label}</button>`)
      .join("");

    const weatherBlocks = WEATHER_BLOCKS.map(weatherBlockHtml).join("");
    const lightingSliders = LIGHTING_SLIDERS.map((p) => sliderHtml(`lighting.${p.key}`, p.label, p)).join("");

    this.panel.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>环境控制</h2>
          <p>光照 · 天气 · 相机</p>
        </div>
        <button type="button" class="panel-close" data-action="close-panel" aria-label="收起面板">×</button>
      </div>
      <div class="panel-scroll">
        <section class="ctrl-section">
          <h3>景观</h3>
          <label class="field-row">
            <span>当前景观</span>
            <select class="select" data-control="landscape" aria-label="选择景观"></select>
          </label>
        </section>

        <section class="ctrl-section">
          <h3>快捷预设</h3>
          <div class="preset-grid" data-control="presets">${presetButtons}</div>
        </section>

        <section class="ctrl-section">
          <h3>光照</h3>
          <div class="segmented" data-control="lighting-mode" role="group" aria-label="光照模式">${modeButtons}</div>
          <div class="segmented segmented--sub" data-control="lighting-presets" role="group" aria-label="光照预设"></div>
          <div class="param-list">${lightingSliders}</div>
        </section>

        <section class="ctrl-section">
          <div class="section-head">
            <h3>天气</h3>
            <button type="button" class="link-btn" data-action="clear-weather" title="关闭降雨、降雪与霜冻">转晴</button>
          </div>
          ${weatherBlocks}
        </section>

        <section class="ctrl-section">
          <h3>视角</h3>
          <div class="view-actions">
            <button type="button" class="btn btn--toggle is-active" data-action="toggle-orbit" aria-pressed="true">
              <span class="btn__dot" aria-hidden="true"></span><span>自动环绕</span>
            </button>
            <button type="button" class="btn" data-action="reset">重置视角</button>
          </div>
        </section>
      </div>
    `;

    // 景观下拉框
    const select = this.panel.querySelector('[data-control="landscape"]');
    select.innerHTML = this.registry
      .list()
      .map((item) => `<option value="${item.id}">${item.name}</option>`)
      .join("");
  }

  _bindEvents() {
    if (this.toggleButton) {
      this.toggleButton.addEventListener("click", () => this.setPanelOpen(!this.panelOpen));
    }

    this.panel.addEventListener("input", (event) => {
      const input = event.target.closest("[data-param]");
      if (!input) return;
      const path = input.dataset.param;
      const value = Number(input.value);
      const [group, key] = path.split(".");
      if (group === "lighting") this.env.setLightingParam(key, value);
      else this.env.setWeatherParam(group, key, value);
    });

    this.panel.addEventListener("change", (event) => {
      const select = event.target.closest('[data-control="landscape"]');
      if (!select) return;
      const id = select.value;
      if (id !== this.sceneManager.getLandscapeId()) this.onLandscapeRequest?.(id);
    });

    this.panel.addEventListener("click", (event) => {
      const el = event.target.closest("button");
      if (!el) return;

      if (el.dataset.action === "close-panel") {
        this.setPanelOpen(false);
      } else if (el.dataset.action === "clear-weather") {
        this.env.clearWeather();
      } else if (el.dataset.action === "toggle-orbit") {
        this.camera.toggleAutoOrbit();
      } else if (el.dataset.action === "reset") {
        this.camera.reset(true);
      } else if (el.dataset.preset) {
        this.env.applyPreset(el.dataset.preset);
      } else if (el.dataset.mode) {
        this.env.setLightingMode(el.dataset.mode);
      } else if (el.dataset.lightingPreset) {
        this.env.setLightingPreset(el.dataset.lightingPreset);
      } else if (el.dataset.toggle) {
        const [group, key] = el.dataset.toggle.split(".");
        const current = Boolean(this.env.config[group]?.[key]);
        this.env.setWeatherParam(group, key, !current);
      }
    });

    window.addEventListener("keydown", (event) => {
      const tag = event.target instanceof HTMLElement ? event.target.tagName : "";
      if (/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(tag) || event.target?.isContentEditable) return;
      if (event.code === "Space") {
        event.preventDefault();
        this.camera.toggleAutoOrbit();
      } else if (event.code === "KeyR") {
        this.camera.reset(true);
      }
    });
  }

  _renderLightingPresetButtons(mode, activeId) {
    const holder = this.panel.querySelector('[data-control="lighting-presets"]');
    const presets = listPresetsForMode(mode);
    const signature = `${mode}:${presets.map((p) => p.id).join(",")}`;
    if (this._renderedPresetMode !== signature) {
      this._renderedPresetMode = signature;
      holder.innerHTML = presets
        .map(
          (preset) =>
            `<button type="button" class="seg-btn" data-lighting-preset="${preset.id}">${preset.label}</button>`,
        )
        .join("");
    }
    holder.querySelectorAll("[data-lighting-preset]").forEach((btn) => {
      const active = btn.dataset.lightingPreset === activeId;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  _formatValue(group, key, value, digits, unit, word) {
    const num = Number(value);
    if (word === "rain") return `${num.toFixed(digits)} · ${rainWord(num)}`;
    if (word === "snow") return `${num.toFixed(digits)} · ${snowWord(num)}`;
    return `${num.toFixed(digits)}${unit ?? ""}`;
  }

  /** 把配置状态同步到所有控件（外部修改状态、应用预设后也会刷新）。 */
  sync() {
    if (!this.panel) return;
    const config = this.env.getConfig();
    const l = config.lighting;

    // 景观选择
    const select = this.panel.querySelector('[data-control="landscape"]');
    if (select) {
      const currentId = this.sceneManager.getLandscapeId();
      if (currentId && select.value !== currentId) select.value = currentId;
    }

    // 环境预设
    this.panel.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.preset === this.env.activePreset);
    });

    // 光照模式与时段预设
    this.panel.querySelectorAll("[data-mode]").forEach((btn) => {
      const active = btn.dataset.mode === l.mode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    this._renderLightingPresetButtons(l.mode, l.preset);

    // 所有滑块与数值显示
    this.panel.querySelectorAll("[data-param]").forEach((input) => {
      const [group, key] = input.dataset.param.split(".");
      const value = config[group]?.[key];
      if (value === undefined) return;
      if (Number(input.value) !== Number(value)) input.value = value;
      const output = this.panel.querySelector(`[data-value="${group}.${key}"]`);
      if (!output) return;
      if (group === "lighting") {
        const def = LIGHTING_SLIDERS.find((p) => p.key === key);
        output.textContent = `${Number(value).toFixed(def?.digits ?? 2)}${def?.unit ?? ""}`;
      } else {
        const block = WEATHER_BLOCKS.find((b) => b.group === group);
        const def = block?.params.find((p) => p.key === key);
        output.textContent = this._formatValue(group, key, value, def?.digits ?? 2, def?.unit, def?.word);
      }
    });

    // 天气开关与状态说明
    for (const block of WEATHER_BLOCKS) {
      const section = config[block.group];
      const el = this.panel.querySelector(`[data-block="${block.group}"]`);
      if (!el) continue;
      el.classList.toggle("is-off", !section.enabled);
      const toggle = el.querySelector("[data-toggle]");
      if (toggle) {
        toggle.classList.toggle("is-on", section.enabled);
        toggle.setAttribute("aria-checked", String(section.enabled));
      }
      const note = el.querySelector(`[data-note="${block.group}"]`);
      if (note) {
        if (block.group === "wind") note.textContent = section.enabled ? windWord(section.speed) : "已关闭";
        else if (block.group === "rain") note.textContent = section.enabled ? rainWord(section.intensity) : "已关闭";
        else if (block.group === "snow") note.textContent = section.enabled ? snowWord(section.intensity) : "已关闭";
        else if (block.group === "frost") note.textContent = section.enabled ? `强度 ${section.intensity.toFixed(2)}` : "已关闭";
      }
    }

    // 视角
    this.syncView();
  }

  syncView() {
    const btn = this.panel?.querySelector('[data-action="toggle-orbit"]');
    if (!btn) return;
    const on = this.camera.getAutoOrbit();
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-pressed", String(on));
  }

  isMobile() {
    return window.innerWidth < MOBILE_BREAKPOINT;
  }

  setPanelOpen(open) {
    this.panelOpen = Boolean(open) && !this.uiHidden;
    this.panel.classList.toggle("is-open", this.panelOpen);
    this.panel.setAttribute("aria-hidden", String(!this.panelOpen));
    if (this.toggleButton) {
      this.toggleButton.setAttribute("aria-expanded", String(this.panelOpen));
      this.toggleButton.classList.toggle("is-active", this.panelOpen);
      const label = this.toggleButton.querySelector(".panel-toggle__label");
      if (label) label.textContent = this.panelOpen ? "收起参数" : "环境参数";
    }
    this.updateInsets();
  }

  /** 根据面板实际占用区域更新相机安全区，让沙盘始终居中在未遮挡区域。 */
  updateInsets() {
    if (this.uiHidden) {
      this.camera.setInsets({});
      return;
    }
    const W = window.innerWidth;
    const H = window.innerHeight;
    const insets = { left: 0, right: 0, top: 0, bottom: 0 };
    if (this.panelOpen) {
      const left = this.panel.offsetLeft;
      const top = this.panel.offsetTop;
      if (this.isMobile()) {
        insets.bottom = Math.min(H * 0.56, Math.max(0, H - top + 8));
      } else {
        insets.right = Math.min(W * 0.45, Math.max(0, W - left + 12));
      }
    }
    this.camera.setInsets(insets);
  }

  handleResize() {
    const mobile = this.isMobile();
    if (mobile !== this.lastMobile) {
      this.lastMobile = mobile;
      this.setPanelOpen(!mobile);
      return;
    }
    this.updateInsets();
  }

  /** ?ui=0 截图模式：隐藏并禁用全部界面，相机使用整幅视口。 */
  setVisible(visible) {
    this.uiHidden = !visible;
    document.body.classList.toggle("ui-hidden", this.uiHidden);
    if (this.uiHidden) {
      this.panelOpen = false;
      this.panel.classList.remove("is-open");
      this.updateInsets();
    } else {
      this.setPanelOpen(!this.isMobile());
    }
  }
}
