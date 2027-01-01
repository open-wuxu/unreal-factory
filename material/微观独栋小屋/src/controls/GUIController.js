import { LIGHTING_MODES } from "../config/sceneConfig.js";
import { listPresetsForMode } from "../environment/lighting/lightingPresets.js";
import { ALL_CITY_PRESET_LIST } from "../data/cityPresets.js";
import { CLIMATE_PROFILE_LIST } from "../climate/ClimateProfiles.js";
import { GEOGRAPHY_SURFACE_TYPES } from "../geography/GeographySystem.js";
import { PROCESS_PRESET_LIST, SCENARIO_PRESET_LIST } from "../data/environmentPresets.js";
import { WEATHER_PRESET_LIST } from "../data/weatherPresets.js";
import { SOLAR_TERMS } from "../time/SolarTermSystem.js";
import { PRECIPITATION_TYPE_SETTINGS } from "../weather/WeatherSystem.js";
import { Compass, cameraViewAzimuth } from "../ui/Compass.js";
import { EnvironmentDashboard } from "../ui/EnvironmentDashboard.js";

const MOBILE_BREAKPOINT = 900;
const TABS = [
  { id: "scene", label: "场景" },
  { id: "geo", label: "地理" },
  { id: "time", label: "时间" },
  { id: "weather", label: "天气" },
  { id: "hydro", label: "水文" },
  { id: "view", label: "视角" },
];

const WEATHER_SLIDERS = [
  { key: "temperature", label: "空气温度", min: -40, max: 45, step: 0.5, digits: 1, unit: "°C" },
  { key: "surfaceTemperature", label: "地表温度", min: -50, max: 60, step: 0.5, digits: 1, unit: "°C" },
  { key: "humidity", label: "相对湿度", min: 0, max: 100, step: 1, digits: 0, unit: "%" },
  { key: "pressure", label: "气压", min: 850, max: 1080, step: 1, digits: 0, unit: "hPa" },
  { key: "windSpeed", label: "风速", min: 0, max: 30, step: 0.1, digits: 1, unit: "m/s" },
  { key: "windDirection", label: "风向（来向）", min: 0, max: 360, step: 5, digits: 0, unit: "°" },
  { key: "gust", label: "阵风强度", min: 0, max: 1, step: 0.01, digits: 2 },
  { key: "cloudCover", label: "云量", min: 0, max: 100, step: 1, digits: 0, unit: "%" },
  { key: "precipitation", label: "降水强度", min: 0, max: 60, step: 0.1, digits: 1, unit: "mm/h" },
  { key: "visibility", label: "能见度", min: 0.05, max: 30, step: 0.05, digits: 2, unit: "km" },
];

const LIGHTING_SLIDERS = [
  { key: "intensity", label: "光照强度", min: 0.3, max: 3, step: 0.05, digits: 2 },
  { key: "elevation", label: "高度角", min: 8, max: 85, step: 1, digits: 0, unit: "°" },
  { key: "azimuth", label: "方位角（真北）", min: 0, max: 360, step: 1, digits: 0, unit: "°" },
  { key: "temperature", label: "色温", min: 2500, max: 10000, step: 100, digits: 0, unit: "K" },
  { key: "shadowIntensity", label: "阴影强度", min: 0, max: 1, step: 0.01, digits: 2 },
];

const wrap360 = (v) => ((Number(v) % 360) + 360) % 360;
const pad2 = (n) => String(n).padStart(2, "0");
const hoursToClock = (h) => {
  if (!Number.isFinite(h)) return "—";
  const total = Math.round((((h % 24) + 24) % 24) * 60);
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
};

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

function numberFieldHtml(key, label, step, attrs = "") {
  return `
    <label class="mini-field">
      <span>${label}</span>
      <input type="number" data-geo="${key}" step="${step}" ${attrs} />
    </label>
  `;
}

function infoHtml(rows) {
  return rows
    .map(
      ([label, value]) =>
        `<div class="info-item"><span class="info-item__label">${label}</span><span class="info-item__value">${value}</span></div>`,
    )
    .join("");
}

/**
 * 控制面板（自定义 HTML UI）：
 * 场景 / 地理 / 时间 / 天气 / 水文 / 视角 六个分页，全部只通过 EnvironmentManager、
 * SceneManager、CameraController 的公开接口读写状态，不访问任何景观内部对象。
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
    this.activeTab = "scene";
    this._renderedPresetMode = null;
    this._syncAccumulator = 0;

    this.compass = new Compass(document.getElementById("compass"));
    this.dashboard = new EnvironmentDashboard(document.getElementById("dashboard"));

    this._buildPanel();
    this._bindEvents();

    this.env.subscribe(() => this.sync());
    this.sceneManager.onLandscapeChange(() => this.sync());

    this.setPanelOpen(!this.lastMobile);
    this.sync();
  }

  _buildPanel() {
    const scenarioButtons = SCENARIO_PRESET_LIST.map(
      (p) => `<button type="button" class="preset-chip" data-scenario="${p.id}" title="${p.description}">${p.label}</button>`,
    ).join("");
    const processButtons = PROCESS_PRESET_LIST.map(
      (p) => `<button type="button" class="preset-chip" data-process="${p.id}" title="${p.description}">${p.label}</button>`,
    ).join("");
    const weatherButtons = WEATHER_PRESET_LIST.map(
      (p) => `<button type="button" class="preset-chip" data-weather-preset="${p.id}" title="${p.description}">${p.label}</button>`,
    ).join("");
    const cityOptions = [
      `<option value="">自定义位置</option>`,
      ...ALL_CITY_PRESET_LIST.map((c) => `<option value="${c.id}">${c.name} · ${c.region}</option>`),
    ].join("");
    const climateOptions = CLIMATE_PROFILE_LIST.map((c) => `<option value="${c.id}">${c.name}</option>`).join("");
    const surfaceOptions = GEOGRAPHY_SURFACE_TYPES.map((s) => `<option value="${s.id}">${s.name}</option>`).join("");
    const termOptions = SOLAR_TERMS.map((t) => `<option value="${t.index}">${t.name}</option>`).join("");
    const precipTypeOptions = PRECIPITATION_TYPE_SETTINGS.map(
      (t) => `<option value="${t.id}">${t.name}</option>`,
    ).join("");
    const modeButtons = Object.values(LIGHTING_MODES)
      .map((mode) => `<button type="button" class="seg-btn" data-lighting-mode="${mode.id}">${mode.label}</button>`)
      .join("");
    const weatherBlock = WEATHER_SLIDERS.map((p) => sliderHtml(`weather.${p.key}`, p.label, p)).join("");
    const lightingSliders = LIGHTING_SLIDERS.map((p) => sliderHtml(`lighting.${p.key}`, p.label, p)).join("");
    const tabsHtml = TABS.map(
      (t) =>
        `<button type="button" class="tab-btn${t.id === this.activeTab ? " is-active" : ""}" role="tab" data-tab="${t.id}" aria-selected="${t.id === this.activeTab}">${t.label}</button>`,
    ).join("");

    this.panel.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>环境控制</h2>
          <p>地理 · 天文 · 气象 · 水文</p>
        </div>
        <button type="button" class="panel-close" data-action="close-panel" aria-label="收起面板">×</button>
      </div>
      <div class="panel-tabs" role="tablist" aria-label="控制面板分页">${tabsHtml}</div>
      <div class="panel-scroll">
        <section class="tab-panel is-active" data-tab-panel="scene">
          <div class="ctrl-section">
            <h3>典型场景预设</h3>
            <p class="section-note">只组合地理与时间；天气条件请在「天气」中单独设置。</p>
            <div class="preset-grid preset-grid--wide" data-control="scenarios">${scenarioButtons}</div>
          </div>
          <div class="ctrl-section">
            <div class="section-head">
              <h3>环境过程演示</h3>
              <button type="button" class="link-btn" data-action="stop-process" hidden>停止</button>
            </div>
            <p class="section-note">按现实秒数自动推进参数变化，可随时停止。</p>
            <div class="preset-grid preset-grid--wide" data-control="processes">${processButtons}</div>
            <p class="process-status" data-process-status></p>
          </div>
        </section>

        <section class="tab-panel" data-tab-panel="geo">
          <div class="ctrl-section">
            <h3>城市预设</h3>
            <label class="field-row">
              <span>快速定位</span>
              <select class="select" data-control="city" aria-label="城市地理预设">${cityOptions}</select>
            </label>
          </div>
          <div class="ctrl-section">
            <h3>地理坐标</h3>
            <div class="field-grid">
              ${numberFieldHtml("latitude", "纬度 °", 0.01, 'min="-90" max="90"')}
              ${numberFieldHtml("longitude", "经度 °", 0.01, 'min="-180" max="180"')}
              ${numberFieldHtml("elevation", "海拔 m", 1, 'min="-500" max="9000"')}
              ${numberFieldHtml("terrainSlope", "坡度 °", 1, 'min="0" max="60"')}
              ${numberFieldHtml("terrainAspect", "坡向 °", 1, 'min="0" max="360"')}
            </div>
            <label class="field-row">
              <span>时区</span>
              <input class="text-input" type="text" data-geo="timezone" aria-label="IANA 时区" />
            </label>
            <label class="field-row">
              <span>气候区域</span>
              <select class="select" data-control="climate" aria-label="气候区域">${climateOptions}</select>
            </label>
            <label class="field-row">
              <span>地表类型</span>
              <select class="select" data-control="surface-type" aria-label="地表类型">${surfaceOptions}</select>
            </label>
          </div>
          <div class="ctrl-section">
            <h3>景观朝向 <output class="heading-value" data-value="geo.orientation"></output></h3>
            <input type="range" data-geo-range="orientation" min="0" max="360" step="1" aria-label="景观朝向" />
            <p class="section-note">0° 正面朝真北，90° 朝东，180° 朝南，270° 朝西；旋转景观不改变太阳真实方位。</p>
          </div>
          <div class="ctrl-section">
            <h3>地理信息</h3>
            <div class="info-grid" data-geo-info></div>
          </div>
        </section>

        <section class="tab-panel" data-tab-panel="time">
          <div class="ctrl-section">
            <h3>日期与时间</h3>
            <div class="field-grid field-grid--time">
              <label class="mini-field">
                <span>日期</span>
                <input type="date" data-time="date" aria-label="日期" />
              </label>
              <label class="mini-field">
                <span>本地时间</span>
                <input type="time" data-time="time" step="1" aria-label="本地时间" />
              </label>
            </div>
            <div class="slider-row">
              <span class="slider-row__head">
                <span class="slider-row__label">当日进度</span>
                <output class="slider-row__value" data-value="time.day"></output>
              </span>
              <input type="range" data-time-range="day" min="0" max="86340" step="60" aria-label="当日时间进度" />
            </div>
            <div class="transport-row">
              <button type="button" class="btn btn--sm" data-action="step-back" title="回退 1 小时">−1h</button>
              <button type="button" class="btn btn--sm btn--primary" data-action="toggle-pause">暂停</button>
              <button type="button" class="btn btn--sm" data-action="step-forward" title="前进 1 小时">+1h</button>
              <button type="button" class="btn btn--sm btn--toggle" data-action="toggle-sync" aria-pressed="false">实时同步</button>
            </div>
            <div class="segmented segmented--sub" data-control="speed" role="group" aria-label="时间倍速">
              <button type="button" class="seg-btn" data-speed="1">1×</button>
              <button type="button" class="seg-btn" data-speed="10">10×</button>
              <button type="button" class="seg-btn" data-speed="60">60×</button>
              <button type="button" class="seg-btn" data-speed="3600">3600×</button>
            </div>
            <p class="data-source" data-time-meta></p>
          </div>
          <div class="ctrl-section">
            <h3>二十四节气</h3>
            <label class="field-row">
              <span>跳转到节气</span>
              <select class="select" data-control="solar-term" aria-label="选择节气">${termOptions}</select>
            </label>
            <div class="info-grid" data-term-info></div>
          </div>
          <div class="ctrl-section">
            <h3>天文信息</h3>
            <div class="info-grid" data-astro-info></div>
          </div>
        </section>

        <section class="tab-panel" data-tab-panel="weather">
          <div class="ctrl-section">
            <div class="section-head">
              <h3>气象来源</h3>
              <button type="button" class="link-btn" data-action="clear-weather" title="停止降水并转晴">转晴</button>
            </div>
            <div class="segmented" data-control="weather-mode" role="group" aria-label="气象模式">
              <button type="button" class="seg-btn" data-weather-mode="auto">自动模拟</button>
              <button type="button" class="seg-btn" data-weather-mode="manual">手动覆盖</button>
            </div>
            <div class="segmented segmented--sub" data-control="real-data" role="group" aria-label="数据来源">
              <button type="button" class="seg-btn" data-reald="offline">离线模拟</button>
              <button type="button" class="seg-btn" data-reald="real">真实数据</button>
            </div>
            <p class="data-source" data-weather-source></p>
          </div>
          <div class="ctrl-section">
            <h3>天气条件预设</h3>
            <div class="preset-grid" data-control="weather-presets">${weatherButtons}</div>
          </div>
          <div class="ctrl-section">
            <h3>气象参数 <span class="heading-hint">改动任一滑块即进入手动覆盖</span></h3>
            <div class="param-list">${weatherBlock}</div>
            <label class="field-row field-row--spaced">
              <span>降水类型</span>
              <select class="select" data-control="precip-type" aria-label="降水类型">${precipTypeOptions}</select>
            </label>
          </div>
        </section>

        <section class="tab-panel" data-tab-panel="hydro">
          <div class="ctrl-section">
            <div class="section-head">
              <h3>水文状态</h3>
              <button type="button" class="link-btn" data-action="reset-hydro" title="重置土壤含水与积水">重置水文</button>
            </div>
            <p class="section-note">固定 1 模拟秒步长的网格水量平衡；时间跳转与切换景观会重置。</p>
            <div class="info-grid" data-hydro-info></div>
          </div>
          <div class="ctrl-section">
            <h3>水量平衡</h3>
            <div class="info-grid" data-balance-info></div>
          </div>
        </section>

        <section class="tab-panel" data-tab-panel="view">
          <div class="ctrl-section">
            <h3>景观</h3>
            <label class="field-row">
              <span>当前景观</span>
              <select class="select" data-control="landscape" aria-label="选择景观"></select>
            </label>
          </div>
          <div class="ctrl-section">
            <h3>视角与叠加层</h3>
            <div class="view-actions">
              <button type="button" class="btn btn--toggle is-active" data-action="toggle-orbit" aria-pressed="true">
                <span class="btn__dot" aria-hidden="true"></span><span>自动环绕</span>
              </button>
              <button type="button" class="btn" data-action="reset">重置视角</button>
            </div>
            <div class="toggle-list">
              <button type="button" class="toggle-row" data-toggle-view="showCompass" aria-pressed="true">
                <span>显示指南针</span><span class="toggle-dot"></span>
              </button>
              <button type="button" class="toggle-row" data-toggle-view="showSunPath" aria-pressed="false">
                <span>显示太阳轨迹</span><span class="toggle-dot"></span>
              </button>
              <button type="button" class="toggle-row" data-toggle-view="showHydrologyDebug" aria-pressed="false">
                <span>显示水文调试层</span><span class="toggle-dot"></span>
              </button>
            </div>
          </div>
          <div class="ctrl-section">
            <h3>光照（艺术调试）</h3>
            <div class="segmented" data-control="lighting-mode" role="group" aria-label="光照模式">
              <button type="button" class="seg-btn" data-light-mode="auto">天文自动</button>
              <button type="button" class="seg-btn" data-light-mode="manual">手动覆盖</button>
            </div>
            <div class="segmented segmented--sub" data-control="lighting-presets" role="group" aria-label="光照预设"></div>
            <div class="param-list">${lightingSliders}</div>
            <p class="section-note">手动覆盖仅用于艺术调试；默认由太阳 / 月亮高度角、云量与能见度自动推导。</p>
          </div>
        </section>
      </div>
    `;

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
      const paramInput = event.target.closest("[data-param]");
      if (paramInput) {
        const path = paramInput.dataset.param;
        const value = Number(paramInput.value);
        const [group, key] = path.split(".");
        if (group === "lighting") {
          this.env.setLightingParam(key, key === "azimuth" ? wrap360(value + 90) : value);
        } else if (group === "weather") {
          this.env.setWeatherParam(key, value);
        }
        return;
      }
      const orientation = event.target.closest('[data-geo-range="orientation"]');
      if (orientation) {
        this.env.setOrientation(Number(orientation.value));
        return;
      }
      const dayRange = event.target.closest('[data-time-range="day"]');
      if (dayRange) {
        const total = Number(dayRange.value);
        const output = this.panel.querySelector('[data-value="time.day"]');
        if (output) output.textContent = `${pad2(Math.floor(total / 3600))}:${pad2(Math.floor((total % 3600) / 60))}`;
      }
    });

    this.panel.addEventListener("change", (event) => {
      const el = event.target;
      const select = el.closest('[data-control="landscape"]');
      if (select) {
        if (select.value !== this.sceneManager.getLandscapeId()) this.onLandscapeRequest?.(select.value);
        return;
      }
      const city = el.closest('[data-control="city"]');
      if (city) {
        if (city.value) this.env.applyCityPreset(city.value);
        return;
      }
      const climate = el.closest('[data-control="climate"]');
      if (climate) {
        this.env.setClimate(climate.value);
        return;
      }
      const surface = el.closest('[data-control="surface-type"]');
      if (surface) {
        this.env.setGeography({ surfaceType: surface.value });
        return;
      }
      const solarTerm = el.closest('[data-control="solar-term"]');
      if (solarTerm) {
        this.env.jumpToSolarTerm(Number(solarTerm.value));
        return;
      }
      const precipType = el.closest('[data-control="precip-type"]');
      if (precipType) {
        this.env.setWeatherParam("precipitationType", precipType.value);
        return;
      }
      const geoInput = el.closest("[data-geo]");
      if (geoInput) {
        const key = geoInput.dataset.geo;
        if (key === "timezone") {
          const tz = geoInput.value.trim();
          try {
            new Intl.DateTimeFormat("en-US", { timeZone: tz });
          } catch {
            this.sync();
            return;
          }
          this.env.setGeography({ timezone: tz });
        } else if (key !== "orientation") {
          this.env.setGeography({ [key]: Number(geoInput.value) });
        }
        return;
      }
      const dateInput = el.closest('[data-time="date"]');
      const timeInput = el.closest('[data-time="time"]');
      if (dateInput || timeInput) {
        const date = this.panel.querySelector('[data-time="date"]').value;
        const time = this.panel.querySelector('[data-time="time"]').value;
        if (date && time) this.env.setDateTime(`${date}T${time.length === 5 ? `${time}:00` : time}`);
        return;
      }
      const dayRange = el.closest('[data-time-range="day"]');
      if (dayRange) {
        this.env.setLocalTimeSeconds(Number(dayRange.value));
      }
    });

    this.panel.addEventListener("click", (event) => {
      const el = event.target.closest("button");
      if (!el) return;

      if (el.dataset.tab) {
        this._selectTab(el.dataset.tab);
        return;
      }
      const action = el.dataset.action;
      if (action === "close-panel") this.setPanelOpen(false);
      else if (action === "clear-weather") this.env.clearWeather();
      else if (action === "toggle-orbit") this.camera.toggleAutoOrbit();
      else if (action === "reset") this.camera.reset(true);
      else if (action === "toggle-pause") this.env.togglePause();
      else if (action === "step-back") this.env.stepTime(-3600);
      else if (action === "step-forward") this.env.stepTime(3600);
      else if (action === "toggle-sync") this.env.setRealTimeSync(!this.env.time.realTimeSync);
      else if (action === "reset-hydro") this.env.resetHydrology("手动重置水文");
      else if (action === "stop-process") this.env.stopProcess();
      else if (el.dataset.scenario) this.env.applyScenarioPreset(el.dataset.scenario);
      else if (el.dataset.process) this.env.startProcess(el.dataset.process);
      else if (el.dataset.speed) this.env.setSpeed(Number(el.dataset.speed));
      else if (el.dataset.weatherMode) this.env.setWeatherMode(el.dataset.weatherMode);
      else if (el.dataset.reald) {
        this.env.setRealDataMode(el.dataset.reald);
        if (el.dataset.reald === "real") {
          Promise.resolve(this.env.refreshRealData?.()).finally(() => this.sync());
        }
      } else if (el.dataset.weatherPreset) this.env.applyWeatherPreset(el.dataset.weatherPreset);
      else if (el.dataset.lightMode) this.env.setLightingMode(el.dataset.lightMode);
      else if (el.dataset.lightingPreset) this.env.setLightingPreset(el.dataset.lightingPreset);
      else if (el.dataset.toggleView) {
        const key = el.dataset.toggleView;
        const state = this.env.getState();
        this.env[`set${key.charAt(0).toUpperCase()}${key.slice(1)}`](!state.controls[key]);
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

  _selectTab(tabId) {
    this.activeTab = tabId;
    this.panel.querySelectorAll("[data-tab]").forEach((btn) => {
      const active = btn.dataset.tab === tabId;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    this.panel.querySelectorAll("[data-tab-panel]").forEach((panel) => {
      panel.classList.toggle("is-active", panel.dataset.tabPanel === tabId);
    });
    this.updateInsets();
  }

  _setValue(el, value) {
    if (!el) return;
    if (document.activeElement === el) return;
    const next = String(value);
    if (el.value !== next) el.value = next;
  }

  _renderLightingPresetButtons(mode, activeId) {
    const holder = this.panel.querySelector('[data-control="lighting-presets"]');
    const presets = listPresetsForMode(mode === "moon" ? "moon" : "sun");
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

  _syncPanel(state) {
    const geo = state.geography;
    const time = state.time;
    const astro = state.astronomy;
    const climate = state.climate;
    const weather = state.weather;
    const hydro = state.hydrology;
    const controls = state.controls;
    const lighting = state.lighting;

    // ---------- 场景 ----------
    this.panel.querySelectorAll("[data-scenario]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.scenario === controls.activeScenario);
    });
    this.panel.querySelectorAll("[data-process]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.process === controls.activeProcess);
    });
    const processStatus = this.panel.querySelector("[data-process-status]");
    const stopProcessBtn = this.panel.querySelector('[data-action="stop-process"]');
    if (processStatus) {
      if (controls.activeProcess) {
        const def = PROCESS_PRESET_LIST.find((p) => p.id === controls.activeProcess);
        processStatus.textContent = `演示中：${def?.label ?? controls.activeProcess} · 已运行 ${controls.processElapsed.toFixed(1)}s`;
        processStatus.classList.add("is-active");
      } else {
        processStatus.textContent = "未运行演示过程";
        processStatus.classList.remove("is-active");
      }
    }
    if (stopProcessBtn) stopProcessBtn.hidden = !controls.activeProcess;

    // ---------- 地理 ----------
    this.panel.querySelectorAll("[data-geo]").forEach((input) => {
      const key = input.dataset.geo;
      if (key === "timezone" || key === "orientation") return;
      const value = geo[key];
      this._setValue(input, typeof value === "number" ? Number(value.toFixed(2)) : value ?? "");
    });
    const orientationRange = this.panel.querySelector('[data-geo-range="orientation"]');
    if (orientationRange) orientationRange.value = String(Math.round(geo.orientation));
    const orientationOut = this.panel.querySelector('[data-value="geo.orientation"]');
    if (orientationOut) orientationOut.textContent = `${Math.round(geo.orientation)}°`;
    this._setValue(this.panel.querySelector('[data-geo="timezone"]'), geo.timezone);
    this._setValue(this.panel.querySelector('[data-control="city"]'), geo.cityId ?? "");
    this._setValue(this.panel.querySelector('[data-control="climate"]'), geo.climateId);
    this._setValue(this.panel.querySelector('[data-control="surface-type"]'), geo.surfaceType);

    const geoInfo = this.panel.querySelector("[data-geo-info]");
    if (geoInfo) {
      const northDir = lightSourceDirection(state);
      geoInfo.innerHTML = infoHtml([
        ["经纬度", `${geo.latitudeLabel} · ${geo.longitudeLabel}`],
        ["海拔 / 时区", `${Math.round(geo.elevation)} m · ${time.timezoneOffset}`],
        ["所属半球", geo.hemisphereLabel],
        ["正北方向", "世界 −Z 轴（罗盘 N）"],
        ["当前季节", `${astro.seasonLabel} · ${climate.profileName}`],
        ["当前节气", `${astro.solarTerm}（${astro.term?.progressPercent?.toFixed(0) ?? 0}%）`],
        ["景观朝向", `${Math.round(geo.orientation)}°（${directionName(geo.orientation)}）`],
        ["地形坡度 / 坡向", `${Number(geo.terrainSlope ?? 0).toFixed(0)}° / ${Math.round(geo.terrainAspect ?? 0)}°`],
        ["气候年均温", `${climate.annualMean?.toFixed(1) ?? "—"} °C（海拔修正 ${climate.elevationAdjustment >= 0 ? "+" : ""}${climate.elevationAdjustment?.toFixed(1) ?? "0"} °C）`],
        ["太阳方位参考", `${Math.round(astro.sunAzimuth ?? 0)}°（${directionName(astro.sunAzimuth ?? 0)}）${northDir ? ` · ${northDir}` : ""}`],
      ]);
    }

    // ---------- 时间 / 节气 / 天文 ----------
    this._setValue(this.panel.querySelector('[data-time="date"]'), time.date);
    this._setValue(this.panel.querySelector('[data-time="time"]'), time.time);
    const dayRange = this.panel.querySelector('[data-time-range="day"]');
    if (dayRange && document.activeElement !== dayRange) dayRange.value = String(Math.min(86340, Math.round(time.daySeconds / 60) * 60));
    const dayOut = this.panel.querySelector('[data-value="time.day"]');
    if (dayOut) dayOut.textContent = `${pad2(time.hour)}:${pad2(time.minute)}`;
    const pauseBtn = this.panel.querySelector('[data-action="toggle-pause"]');
    if (pauseBtn) pauseBtn.textContent = time.paused ? "继续" : "暂停";
    const syncBtn = this.panel.querySelector('[data-action="toggle-sync"]');
    if (syncBtn) {
      syncBtn.classList.toggle("is-active", time.realTimeSync);
      syncBtn.setAttribute("aria-pressed", String(time.realTimeSync));
    }
    this.panel.querySelectorAll("[data-speed]").forEach((btn) => {
      const active = Number(btn.dataset.speed) === time.speed && !time.realTimeSync;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    const timeMeta = this.panel.querySelector("[data-time-meta]");
    if (timeMeta) {
      timeMeta.textContent = `${time.timezone}（${time.timezoneOffset}）· ${time.paused ? "已暂停" : `${time.realTimeSync ? "实时同步" : `${time.speed}× 倍速`}`} · 模拟累计 ${(time.simElapsed ?? 0).toFixed(0)}s · 渲染帧 ${time.renderFrames ?? 0}`;
    }

    this._setValue(this.panel.querySelector('[data-control="solar-term"]'), astro.solarTermIndex);
    const termInfo = this.panel.querySelector("[data-term-info]");
    if (termInfo && astro.term) {
      const t = astro.term;
      termInfo.innerHTML = infoHtml([
        ["当前节气", `${t.current.name} · ${astro.seasonLabel}`],
        ["上一节气", t.previous.name],
        ["下一节气", `${t.next.name}（${t.daysToNext.toFixed(1)} 天后）`],
        ["节气进度", `${t.progressPercent.toFixed(1)}%`],
        ["太阳黄经", `${t.sunLongitude.toFixed(2)}°`],
        ["节气内已过", `${t.daysSinceStart.toFixed(2)} 天`],
      ]);
    }
    const astroInfo = this.panel.querySelector("[data-astro-info]");
    if (astroInfo) {
      astroInfo.innerHTML = infoHtml([
        ["太阳高度角", `${(astro.sunAltitude ?? 0).toFixed(1)}°`],
        ["太阳方位角", `${(astro.sunAzimuth ?? 0).toFixed(1)}°（${directionName(astro.sunAzimuth ?? 0)}）`],
        ["太阳时 / 时角", `${astro.solarTime ?? "—"} · ${(astro.hourAngle ?? 0).toFixed(1)}°`],
        ["昼夜阶段", `${astro.dayPhase} · 光照源 ${sourceName(lighting?.lightSource)}`],
        ["日出 / 日落", `${astro.sunrise} / ${astro.sunset}${astro.polarDay ? "（极昼）" : astro.polarNight ? "（极夜）" : ""}`],
        ["白昼时长", `${(astro.daylightHours ?? 0).toFixed(2)} h`],
        ["正午太阳高度", `${(astro.noonAltitude ?? 0).toFixed(1)}°`],
        ["月亮高度 / 方位", `${(astro.moonAltitude ?? 0).toFixed(1)}° / ${(astro.moonAzimuth ?? 0).toFixed(0)}°（${directionName(astro.moonAzimuth ?? 0)}）`],
        ["月相", `${astro.moonPhaseName} · 照明 ${Math.round((astro.moonIllumination ?? 0) * 100)}%`],
        ["月出 / 月落", `${astro.moonrise ?? "—"} / ${astro.moonset ?? "—"}`],
      ]);
    }

    // ---------- 天气 ----------
    this.panel.querySelectorAll("[data-weather-mode]").forEach((btn) => {
      const active = btn.dataset.weatherMode === controls.weatherMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    this.panel.querySelectorAll("[data-reald]").forEach((btn) => {
      const active = btn.dataset.reald === controls.realDataMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    this.panel.querySelectorAll("[data-weather-preset]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.weatherPreset === controls.activeWeatherPreset);
    });
    const manualWeather = controls.manualWeather;
    const weatherValues = {
      ...weather,
      surfaceTemperature: weather.surfaceTemperature,
      ...(controls.weatherMode === "manual" && manualWeather ? manualWeather : {}),
    };
    if (controls.weatherMode === "manual" && manualWeather?.surfaceTemperatureOverride == null) {
      weatherValues.surfaceTemperature = weather.surfaceTemperature;
    }
    this.panel.querySelectorAll('[data-param^="weather."]').forEach((input) => {
      const key = input.dataset.param.split(".")[1];
      const value = Number(weatherValues[key]);
      if (!Number.isFinite(value)) return;
      if (document.activeElement !== input) input.value = value;
      const out = this.panel.querySelector(`[data-value="weather.${key}"]`);
      if (!out) return;
      const def = WEATHER_SLIDERS.find((p) => p.key === key);
      out.textContent = `${value.toFixed(def?.digits ?? 1)}${def?.unit ?? ""}`;
    });
    this._setValue(
      this.panel.querySelector('[data-control="precip-type"]'),
      controls.weatherMode === "manual"
        ? manualWeather?.precipitationTypeSetting ?? "auto"
        : "auto",
    );
    const weatherSource = this.panel.querySelector("[data-weather-source]");
    if (weatherSource) {
      const fallback = weather?.fallbackReason ? ` · ${weather.fallbackReason}` : "";
      weatherSource.textContent = `来源：${weather?.dataSource ?? "—"}${fallback} · 更新 ${weather?.updatedAt ?? "—"}`;
      weatherSource.classList.toggle("is-warning", Boolean(weather?.fallbackReason));
    }

    // ---------- 水文 ----------
    const hydroInfo = this.panel.querySelector("[data-hydro-info]");
    if (hydroInfo && hydro) {
      hydroInfo.innerHTML = infoHtml([
        ["地表湿润度", `${Math.round((hydro.surfaceWetness ?? 0) * 100)}%`],
        ["土壤含水量", `${Math.round((hydro.soilMoisture ?? 0) * 100)}%`],
        ["平均积水深度", `${(hydro.pondingDepth ?? 0).toFixed(3)} mm`],
        ["最大积水 / 水洼", `${(hydro.pondingMax ?? 0).toFixed(2)} mm · ${hydro.puddleCount ?? 0} 处`],
        ["积雪覆盖率", `${Math.round((hydro.snowCoverage ?? 0) * 100)}%`],
        ["等效积雪水量", `${(hydro.snowWaterEquivalent ?? 0).toFixed(2)} mm`],
        ["霜冻覆盖率", `${Math.round((hydro.frostCoverage ?? 0) * 100)}%`],
        ["凝露覆盖率", `${Math.round((hydro.dewCoverage ?? 0) * 100)}%`],
        ["累计降水", `${(hydro.cumulativePrecipitation ?? 0).toFixed(2)} mm`],
        ["累计蒸发", `${(hydro.cumulativeEvaporation ?? 0).toFixed(2)} mm`],
        ["累计径流", `${(hydro.cumulativeRunoff ?? 0).toFixed(2)} mm`],
        ["蓄水量", `${(hydro.storageMm ?? 0).toFixed(2)} mm`],
        ["重置原因", hydro.resetReason ?? "—"],
      ]);
    }
    const balanceInfo = this.panel.querySelector("[data-balance-info]");
    if (balanceInfo && hydro?.balance) {
      const b = hydro.balance;
      balanceInfo.innerHTML = infoHtml([
        ["累计输入", `${b.input.toFixed(3)} mm`],
        ["蒸发 + 径流", `${(b.evaporation + b.runoff).toFixed(3)} mm`],
        ["蓄水变化", `${b.deltaStorage >= 0 ? "+" : ""}${b.deltaStorage.toFixed(3)} mm`],
        ["闭合误差", `${b.imbalance.toFixed(5)} mm · ${b.balanced ? "平衡" : "超限"}`],
      ]);
    }

    // ---------- 视角 / 光照 ----------
    const landscapeSelect = this.panel.querySelector('[data-control="landscape"]');
    if (landscapeSelect) {
      const currentId = this.sceneManager.getLandscapeId();
      if (currentId && landscapeSelect.value !== currentId) landscapeSelect.value = currentId;
    }
    this.panel.querySelectorAll("[data-toggle-view]").forEach((btn) => {
      const on = Boolean(controls[btn.dataset.toggleView]);
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
    this.panel.querySelectorAll("[data-light-mode]").forEach((btn) => {
      const active = btn.dataset.lightMode === controls.lightingMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    const manualLighting = controls.manualLighting;
    const presetMode = manualLighting.mode === "moon" ? "moon" : "sun";
    this._renderLightingPresetButtons(presetMode, manualLighting.preset);
    this.panel.querySelectorAll('[data-param^="lighting."]').forEach((input) => {
      const key = input.dataset.param.split(".")[1];
      let value = Number(manualLighting[key]);
      if (key === "azimuth") value = wrap360(value - 90);
      if (Number.isFinite(value) && document.activeElement !== input) input.value = value;
      const out = this.panel.querySelector(`[data-value="lighting.${key}"]`);
      if (!out) return;
      const def = LIGHTING_SLIDERS.find((p) => p.key === key);
      out.textContent = `${value.toFixed(def?.digits ?? 2)}${def?.unit ?? ""}`;
    });
    this.syncView();
  }

  /** 把统一状态同步到面板、指南针与仪表盘。 */
  sync() {
    if (!this.panel) return;
    const state = this.env.getState();
    this._syncPanel(state);
    this.compass.update(state, {
      cameraAzimuth: cameraViewAzimuth(this.camera.camera, this.camera.target),
    });
    this.dashboard.update(state);
    // 仪表盘内容换行 / 指南针显隐 / 面板标签切换都会改变悬浮层尺寸，重新选择无遮挡安全区
    this.updateInsets();
  }

  /** 主循环每帧调用：按 ~5Hz 刷新连续变化的状态文本与指示器。 */
  tick(dt) {
    this._syncAccumulator += Math.min(Math.max(dt || 0, 0), 0.1);
    if (this._syncAccumulator < 0.2) return;
    this._syncAccumulator = 0;
    this.sync();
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
    document.body.classList.toggle("panel-open", this.panelOpen);
    this.panel.setAttribute("aria-hidden", String(!this.panelOpen));
    if (this.toggleButton) {
      this.toggleButton.setAttribute("aria-expanded", String(this.panelOpen));
      this.toggleButton.classList.toggle("is-active", this.panelOpen);
      const label = this.toggleButton.querySelector(".panel-toggle__label");
      if (label) label.textContent = this.panelOpen ? "收起参数" : "环境参数";
    }
    this.updateInsets();
  }

  /** 读取一个悬浮图层的可见矩形；useLayoutBox=true 时忽略 CSS transform（面板展开动画）。 */
  _measureOverlay(target, useLayoutBox = false) {
    const el = typeof target === "string" ? document.querySelector(target) : target;
    if (!el) return null;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.02) return null;
    if (useLayoutBox) {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (!w || !h) return null;
      return { left: el.offsetLeft, top: el.offsetTop, right: el.offsetLeft + w, bottom: el.offsetTop + h };
    }
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  }

  /**
   * 相机安全区：在所有可见悬浮图层（品牌 / 仪表盘 / 指南针 / 提示条 / 面板开关 / 控制面板）
   * 之外寻找一个不与之相交的矩形区域，并选择能让当前景观显示最大（scale 最小）的候选，
   * 让沙盘始终居中在真正无遮挡的区域，避免被仪表盘或面板压住。
   */
  _computeCameraInsets() {
    const W = Math.max(1, window.innerWidth);
    const H = Math.max(1, window.innerHeight);
    const gap = this.isMobile() ? 10 : 14;

    const stack = this._measureOverlay(".hud-left");
    const compass = this._measureOverlay("#compass");
    const hint = this._measureOverlay(".hint");
    const toggle = this._measureOverlay(".panel-toggle");
    const panel = this.panelOpen ? this._measureOverlay(this.panel, true) : null;
    const bottomSheet = panel ? panel.right - panel.left >= W * 0.9 : false;
    const overlays = [stack, compass, hint, toggle, panel].filter(Boolean);

    const leftSet = new Set([0]);
    if (stack) leftSet.add(stack.right + gap);
    if (compass) leftSet.add(compass.right + gap);
    if (stack && compass) leftSet.add(Math.max(stack.right, compass.right) + gap);

    const topSet = new Set([0]);
    if (stack) topSet.add(stack.bottom + gap);
    if (toggle) topSet.add(toggle.bottom + gap);
    if (stack && toggle) topSet.add(Math.max(stack.bottom, toggle.bottom) + gap);

    const rightSet = new Set([0]);
    if (panel && !bottomSheet) rightSet.add(W - panel.left + gap);
    if (toggle) rightSet.add(W - toggle.left + gap);

    const bottomSet = new Set([0]);
    if (hint) bottomSet.add(H - hint.top + gap);
    if (compass) bottomSet.add(H - compass.top + gap);
    if (panel && bottomSheet) bottomSet.add(H - panel.top + gap);

    const fitW = Math.max(1, this.camera.fitWidth || 1);
    const fitH = Math.max(1, this.camera.fitHeight || 1);
    let best = null;
    for (const left of leftSet) {
      for (const right of rightSet) {
        for (const top of topSet) {
          for (const bottom of bottomSet) {
            const safeW = W - left - right;
            const safeH = H - top - bottom;
            if (safeW < 160 || safeH < 140) continue;
            const safe = { left, top, right: W - right, bottom: H - bottom };
            let blocked = false;
            for (const r of overlays) {
              if (safe.left < r.right - 0.5 && safe.right > r.left + 0.5 && safe.top < r.bottom - 0.5 && safe.bottom > r.top + 0.5) {
                blocked = true;
                break;
              }
            }
            if (blocked) continue;
            const scale = Math.max(fitW / safeW, fitH / safeH);
            const area = safeW * safeH;
            if (!best || scale < best.scale - 1e-9 || (Math.abs(scale - best.scale) <= 1e-9 && area > best.area)) {
              best = { left, right, top, bottom, scale, area };
            }
          }
        }
      }
    }

    if (!best) {
      const fallback = { left: 0, right: 0, top: 0, bottom: 0 };
      if (panel) {
        if (bottomSheet) fallback.bottom = Math.min(H * 0.56, Math.max(0, H - panel.top + gap));
        else fallback.right = Math.min(W * 0.45, Math.max(0, W - panel.left + gap));
      }
      return fallback;
    }
    return {
      left: Math.round(best.left),
      right: Math.round(best.right),
      top: Math.round(best.top),
      bottom: Math.round(best.bottom),
    };
  }

  updateInsets() {
    if (this.uiHidden) {
      this._insetSignature = "";
      this.camera.setInsets({});
      return;
    }
    const insets = this._computeCameraInsets();
    const signature = [
      window.innerWidth,
      window.innerHeight,
      Math.round(this.camera.fitWidth || 0),
      Math.round(this.camera.fitHeight || 0),
      insets.left,
      insets.right,
      insets.top,
      insets.bottom,
    ].join("|");
    if (signature === this._insetSignature) return;
    this._insetSignature = signature;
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
      document.body.classList.remove("panel-open");
      this.updateInsets();
    } else {
      this.setPanelOpen(!this.isMobile());
    }
  }
}

function directionName(deg) {
  const names = ["北", "东北", "东", "东南", "南", "西南", "西", "西北"];
  return names[Math.round(wrap360(deg) / 45) % 8];
}

function sourceName(source) {
  if (source === "sun") return "太阳";
  if (source === "moon") return "月亮";
  if (source === "sun-manual") return "太阳（手动）";
  if (source === "moon-manual") return "月亮（手动）";
  return "环境光";
}

function lightSourceDirection(state) {
  return "";
}

// 复用的时钟格式化工具（供调试 / 扩展）
export { hoursToClock };
