import {
  ENVIRONMENT_DEFAULT,
  ENVIRONMENT_LIMITS,
  SCENE_CONFIG,
} from "../config/sceneConfig.js";
import { findModeForPreset, lightingConfigFromPreset } from "../environment/lighting/lightingPresets.js";
import { LightingSystem } from "../environment/lighting/LightingSystem.js";
import { SurfaceRegistry } from "../environment/materials/SurfaceRegistry.js";
import { buildPresetConfig, ENVIRONMENT_PRESETS } from "../environment/presets/environmentPresets.js";
import { WeatherSystem } from "../environment/weather/WeatherSystem.js";

const clone = (value) => JSON.parse(JSON.stringify(value));

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function deepMerge(target, patch) {
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (isPlainObject(value) && isPlainObject(target[key])) deepMerge(target[key], value);
    else target[key] = value;
  }
  return target;
}

const clamp = (value, [min, max], fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

const wrap360 = (value, fallback = 0) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return ((n % 360) + 360) % 360;
};

/**
 * 环境管理器：统一持有 environment 配置，协调独立的光照系统、天气系统与通用表面材质系统。
 * 两个子系统互不依赖，可自由组合（日光 + 雨、月光 + 雪等）。
 */
export class EnvironmentManager {
  constructor({ scene, camera, renderer, config = ENVIRONMENT_DEFAULT, renderConfig = SCENE_CONFIG.render }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;

    this.config = this.normalizeConfig(clone(config));
    this.activePreset = null;
    this.landscape = null;
    this.lastInteriorLevel = 0;

    this.surfaces = new SurfaceRegistry();
    this.lighting = new LightingSystem({ scene, renderConfig });
    this.weather = new WeatherSystem({ scene, camera, renderer, surfaces: this.surfaces });

    this.listeners = new Set();
  }

  /** 挂载景观：包装其表面材质、按包围盒适配光照阴影、把天气范围同步到新景观。 */
  attachLandscape(landscape) {
    this.landscape = landscape;
    if (!landscape) {
      this.surfaces.restore();
      this.weather.setLandscape(null);
      return;
    }
    this.surfaces.attach(landscape);
    this.lighting.setLandscapeBounds(landscape.getBounds());
    this.weather.setLandscape(landscape);
    if (typeof landscape.setInteriorLightLevel === "function") {
      landscape.setInteriorLightLevel(this.lastInteriorLevel);
    }
  }

  /** 卸载前还原景观原始材质并清空天气范围（由 SceneManager 在释放旧景观前调用）。 */
  detachLandscape() {
    this.weather.setLandscape(null);
    this.surfaces.restore();
    this.landscape = null;
  }

  /** 每帧更新光照与天气，并把内部灯光等级通过统一接口写给当前景观。 */
  update(deltaTime) {
    const dt = Math.min(Math.max(Number.isFinite(deltaTime) ? deltaTime : 0, 0), 0.1);

    const lightingOut = this.lighting.update(dt, this.config.lighting);
    this.renderer.toneMappingExposure = lightingOut.exposure;
    this.lastInteriorLevel = lightingOut.interiorLevel;
    if (this.landscape && typeof this.landscape.setInteriorLightLevel === "function") {
      this.landscape.setInteriorLightLevel(lightingOut.interiorLevel);
    }

    this.weather.update(dt, this.config);
  }

  /** 调试 / 截图用：以固定步长快速推进环境过渡，不依赖真实等待时间。 */
  fastForward(seconds, step = 1 / 30) {
    let remaining = Math.max(0, Number(seconds) || 0);
    while (remaining > 1e-6) {
      const dt = Math.min(step, remaining);
      this.update(dt);
      remaining -= dt;
    }
    return this;
  }

  normalizeConfig(config) {
    const limits = ENVIRONMENT_LIMITS;
    const l = config.lighting;
    const mode = l.mode === "moon" ? "moon" : "sun";
    const preset = findModeForPreset(l.preset) === mode ? l.preset : mode === "moon" ? "night" : "afternoon";
    const base = lightingConfigFromPreset(mode, preset, 1.5);

    l.mode = mode;
    l.preset = preset;
    l.intensity = clamp(l.intensity, limits.lighting.intensity, base.intensity);
    l.elevation = clamp(l.elevation, limits.lighting.elevation, base.elevation);
    l.azimuth = wrap360(l.azimuth, base.azimuth);
    l.temperature = clamp(l.temperature, limits.lighting.temperature, base.temperature);
    l.shadowIntensity = clamp(l.shadowIntensity, limits.lighting.shadowIntensity, base.shadowIntensity);

    config.wind.enabled = Boolean(config.wind.enabled);
    config.wind.speed = clamp(config.wind.speed, limits.wind.speed, ENVIRONMENT_DEFAULT.wind.speed);
    config.wind.direction = wrap360(config.wind.direction, ENVIRONMENT_DEFAULT.wind.direction);
    config.wind.gust = clamp(config.wind.gust, limits.wind.gust, ENVIRONMENT_DEFAULT.wind.gust);

    config.rain.enabled = Boolean(config.rain.enabled);
    config.rain.intensity = clamp(config.rain.intensity, limits.rain.intensity, ENVIRONMENT_DEFAULT.rain.intensity);
    config.rain.wetness = clamp(config.rain.wetness, limits.rain.wetness, 0);

    config.snow.enabled = Boolean(config.snow.enabled);
    config.snow.intensity = clamp(config.snow.intensity, limits.snow.intensity, ENVIRONMENT_DEFAULT.snow.intensity);
    config.snow.accumulation = clamp(
      config.snow.accumulation,
      limits.snow.accumulation,
      ENVIRONMENT_DEFAULT.snow.accumulation,
    );
    config.snow.flakeSize = clamp(config.snow.flakeSize, limits.snow.flakeSize, ENVIRONMENT_DEFAULT.snow.flakeSize);
    config.snow.fallSpeed = clamp(config.snow.fallSpeed, limits.snow.fallSpeed, ENVIRONMENT_DEFAULT.snow.fallSpeed);

    config.frost.enabled = Boolean(config.frost.enabled);
    config.frost.intensity = clamp(config.frost.intensity, limits.frost.intensity, ENVIRONMENT_DEFAULT.frost.intensity);
    return config;
  }

  // ---------------- 光照控制 ----------------

  setLightingMode(mode) {
    if (mode !== "sun" && mode !== "moon") return this;
    const current = this.config.lighting;
    let preset = current.preset;
    if (mode === "moon") preset = "night";
    else if (!["morning", "afternoon", "dusk"].includes(preset)) preset = "afternoon";
    return this.applyLightingPreset(preset, { mode, intensity: current.intensity });
  }

  setLightingPreset(presetId) {
    const mode = findModeForPreset(presetId);
    if (!mode) return this;
    return this.applyLightingPreset(presetId, { mode, intensity: this.config.lighting.intensity });
  }

  applyLightingPreset(presetId, { mode, intensity } = {}) {
    const resolvedMode = mode ?? findModeForPreset(presetId) ?? this.config.lighting.mode;
    const base = lightingConfigFromPreset(resolvedMode, presetId, intensity ?? this.config.lighting.intensity ?? 1.5);
    this.config.lighting = { ...base, intensity: clamp(base.intensity, ENVIRONMENT_LIMITS.lighting.intensity, 1.5) };
    this.activePreset = null;
    this.notify();
    return this;
  }

  setLightingParam(key, value) {
    if (!(key in ENVIRONMENT_LIMITS.lighting)) return this;
    const limits = ENVIRONMENT_LIMITS.lighting[key];
    this.config.lighting[key] = key === "azimuth" ? wrap360(value) : clamp(value, limits, this.config.lighting[key]);
    this.activePreset = null;
    this.notify();
    return this;
  }

  // ---------------- 天气控制 ----------------

  setWeatherParam(group, key, value) {
    const section = this.config[group];
    if (!section || !(key in section)) return this;

    if (key === "enabled") {
      const enabled = Boolean(value);
      section.enabled = enabled;
      if (group === "snow" && enabled && section.accumulation <= 0.001) {
        section.accumulation = 0.6;
      }
    } else {
      const limits = ENVIRONMENT_LIMITS[group]?.[key];
      if (!limits) return this;
      const n = clamp(value, limits, section[key]);
      section[key] = key === "direction" ? wrap360(n) : n;
    }
    this.activePreset = null;
    this.notify();
    return this;
  }

  clearWeather() {
    this.config.rain.enabled = false;
    this.config.snow.enabled = false;
    this.config.frost.enabled = false;
    this.activePreset = null;
    this.notify();
    return this;
  }

  // ---------------- 预设与整体配置 ----------------

  applyPreset(presetId) {
    if (!ENVIRONMENT_PRESETS[presetId]) throw new Error(`未知的环境预设：${presetId}`);
    this.config = this.normalizeConfig(buildPresetConfig(presetId));
    this.activePreset = presetId;
    this.notify();
    return this;
  }

  /** 运行时局部修改配置（例如 applyConfig({ rain: { enabled: true, intensity: 0.8 } })）。 */
  applyConfig(patch = {}) {
    const next = clone(this.config);
    const ppatch = clone(patch);

    if (ppatch.lighting) {
      const lp = ppatch.lighting;
      const hasSelector = "mode" in lp || "preset" in lp;
      if (hasSelector) {
        const mode = lp.mode ?? next.lighting.mode;
        const preset = lp.preset ?? (mode === "moon" ? "night" : next.lighting.preset);
        const base = lightingConfigFromPreset(mode, preset, lp.intensity ?? 1.5);
        next.lighting = { ...base, ...lp };
      } else {
        Object.assign(next.lighting, lp);
      }
    }
    for (const group of ["wind", "rain", "snow", "frost"]) {
      if (ppatch[group]) Object.assign(next[group], ppatch[group]);
    }
    if (next.snow.enabled && next.snow.accumulation <= 0.001 && ppatch.snow?.enabled === true) {
      next.snow.accumulation = 0.6;
    }

    this.config = this.normalizeConfig(next);
    this.activePreset = null;
    this.notify();
    return this;
  }

  getConfig() {
    return clone(this.config);
  }

  getState() {
    return {
      config: this.getConfig(),
      activePreset: this.activePreset,
      lighting: this.lighting.getState(),
      weather: this.weather.getState(),
      surfaces: this.surfaces.getState(),
      surfaceStats: this.surfaces.getStats(),
    };
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify() {
    for (const listener of this.listeners) listener(this);
  }

  dispose() {
    this.detachLandscape();
    this.weather.dispose();
    this.lighting.dispose();
    this.listeners.clear();
  }
}
