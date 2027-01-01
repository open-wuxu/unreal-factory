import {
  ENVIRONMENT_DEFAULT,
  ENVIRONMENT_LIMITS,
  FIXED_SIM_STEP,
  GEOGRAPHY_DEFAULT,
  SCENE_CONFIG,
  TIME_DEFAULT,
} from "../config/sceneConfig.js";
import { EnvironmentState } from "./EnvironmentState.js";
import { EventBus } from "./EventBus.js";
import { SimulationClock, TIME_SPEEDS } from "./SimulationClock.js";
import { GeographySystem } from "../geography/GeographySystem.js";
import { clamp, wrap360 } from "../geography/CoordinateSystem.js";
import { TimeSystem, getZonedParts, zonedTimeToEpoch } from "../time/TimeSystem.js";
import { SOLAR_TERMS, findTermInYear } from "../time/SolarTermSystem.js";
import { AstronomySystem } from "../astronomy/AstronomySystem.js";
import { ClimateSystem } from "../climate/ClimateSystem.js";
import { WeatherSystem, WEATHER_LIMITS } from "../weather/WeatherSystem.js";
import { HydrologySystem } from "../hydrology/HydrologySystem.js";
import { SurfaceRegistry } from "../surfaces/SurfaceRegistry.js";
import { SurfaceResponse } from "../surfaces/SurfaceResponse.js";
import { EnvironmentRenderer } from "../rendering/EnvironmentRenderer.js";
import { WeatherEffects } from "../environment/weather/WeatherEffects.js";
import { findModeForPreset, lightingConfigFromPreset } from "../environment/lighting/lightingPresets.js";
import { PROCESS_PRESETS, SCENARIO_PRESETS } from "../data/environmentPresets.js";
import { CITY_PRESETS } from "../data/cityPresets.js";
import { WEATHER_PRESETS, buildWeatherPresetPatch } from "../data/weatherPresets.js";

const clone = (value) => JSON.parse(JSON.stringify(value));

function parseDateTimeString(value) {
  const m = String(value ?? "").match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
    hour: Number(m[4] ?? 0),
    minute: Number(m[5] ?? 0),
    second: Number(m[6] ?? 0),
  };
}

function normalizeManualLighting(input = {}) {
  const limits = ENVIRONMENT_LIMITS.lighting;
  const mode = input.mode === "moon" ? "moon" : "sun";
  const preset =
    findModeForPreset(input.preset) === mode ? input.preset : mode === "moon" ? "night" : "afternoon";
  const base = lightingConfigFromPreset(mode, preset, 1.5);
  return {
    mode,
    preset,
    intensity: clamp(Number(input.intensity ?? base.intensity), limits.intensity[0], limits.intensity[1]),
    elevation: clamp(Number(input.elevation ?? base.elevation), limits.elevation[0], limits.elevation[1]),
    azimuth: wrap360(input.azimuth ?? base.azimuth),
    temperature: clamp(Number(input.temperature ?? base.temperature), limits.temperature[0], limits.temperature[1]),
    shadowIntensity: clamp(
      Number(input.shadowIntensity ?? base.shadowIntensity),
      limits.shadowIntensity[0],
      limits.shadowIntensity[1],
    ),
  };
}

/**
 * 环境管理器（统一协调层）：
 * 持有地理、时间、天文、气候、气象、水文、表面材质、光照与天气效果各独立系统，
 * 在每个渲染帧按分层更新机制推进，并把唯一一份环境状态写入 EnvironmentState。
 *
 * 更新分层：
 * - 每帧：天文状态展示、光照平滑、表面视觉过渡、天气粒子、相机由主循环更新；
 * - 固定模拟步长（1 模拟秒）：气象模型与水文模型；
 * - 日期变化时才重算气候日背景（内部按日缓存）。
 *
 * 所有离散用户操作都会立即重算并通知 UI；时间跳转按明确规则重置水文。
 */
export class EnvironmentManager {
  constructor({ scene, camera, renderer, config = {}, renderConfig = SCENE_CONFIG.render }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;

    this.eventBus = new EventBus();
    this.state = new EnvironmentState();
    this.landscape = null;
    this.lastInteriorLevel = 0;
    this.onFramingDirty = null;

    // ---------- 地理 ----------
    const geoInit = { ...GEOGRAPHY_DEFAULT, ...(config.geography ?? {}) };
    if (
      config.geography &&
      ("latitude" in config.geography || "longitude" in config.geography) &&
      !config.geography.cityId
    ) {
      geoInit.cityId = null;
      geoInit.cityName = "自定义位置";
      geoInit.region = "";
    }
    this.geography = new GeographySystem(geoInit);
    const geo = this.geography.getState();

    // ---------- 时间 ----------
    const timeInit = { ...TIME_DEFAULT, ...(config.time ?? {}) };
    const initialParts = parseDateTimeString(timeInit.dateTime) ?? parseDateTimeString(TIME_DEFAULT.dateTime);
    let initialEpoch = zonedTimeToEpoch(initialParts, geo.timezone);
    this.clock = new SimulationClock({
      speed: timeInit.speed,
      paused: timeInit.paused,
      fixedStep: FIXED_SIM_STEP,
    });
    this.time = new TimeSystem({ timezone: geo.timezone, epochMs: initialEpoch, clock: this.clock });
    this.time.realTimeSync = Boolean(timeInit.realTimeSync);
    if (this.time.realTimeSync) {
      this.clock.setSpeed(1);
      this.clock.setPaused(false);
      initialEpoch = Date.now();
      this.time.setEpoch(initialEpoch);
    }

    // ---------- 独立领域系统 ----------
    this.astronomy = new AstronomySystem();
    this.climate = new ClimateSystem();
    this.weatherSystem = new WeatherSystem({ seed: geo.seed ?? GEOGRAPHY_DEFAULT.seed });
    this.hydrology = new HydrologySystem({ scene });
    this.surfaces = new SurfaceRegistry();
    this.surfaceResponse = new SurfaceResponse({ surfaces: this.surfaces });
    this.environmentRenderer = new EnvironmentRenderer({ scene, renderConfig });
    this.lighting = this.environmentRenderer.lighting;
    this.weatherEffects = new WeatherEffects({ scene, camera, renderer, surfaces: this.surfaces });

    // ---------- 控制模式 ----------
    this.lightingMode = config.lightingMode === "manual" ? "manual" : "auto";
    this.manualLighting = normalizeManualLighting(
      config.manualLighting ?? config.lighting ?? ENVIRONMENT_DEFAULT.lighting,
    );
    this.showCompass = config.showCompass !== false;
    this.showSunPath = Boolean(config.showSunPath);
    this.showHydrologyDebug = Boolean(config.showHydrologyDebug);
    this.environmentRenderer.setShowSunPath(this.showSunPath);
    this.hydrology.setShowDebug(this.showHydrologyDebug);

    this.activeScenario = null;
    this.activeWeatherPreset = null;
    this.activeProcess = null;
    this._processElapsed = 0;
    this._nextProcessStep = 0;
    this._inProcess = false;
    this._weatherDirty = true;
    this._initialized = false;

    // 初始状态计算（无景观时也要有天文 / 气候 / 气象）
    this._updateSkyAndClimate(true);
    this.weatherSystem.update(this.time.epochMs, geo, this.climate.current, this.astronomy.state);
    this._weatherDirty = false;
    this.surfaceResponse.snap({
      hydrology: this.hydrology.snapshot,
      seasonId: this.astronomy.state.seasonId,
      seasonalStrength: this.climate.current.seasonalStrength,
    });
    this.environmentRenderer.sync();
    this._applyVisualLayers(0.001);
    this._writeState();

    this.listeners = new Set();
  }

  // ============================================================
  // 景观挂载
  // ============================================================

  attachLandscape(landscape) {
    this.landscape = landscape;
    if (!landscape) {
      this.surfaces.restore();
      this.weatherEffects.setLandscape(null);
      this.hydrology.setLandscape(null, this.geography.getState());
      return;
    }
    const geo = this.geography.getState();
    landscape.setOrientation(geo.orientation);
    this.surfaces.attach(landscape);
    const ground = landscape.getGround();
    this.surfaces.setGroundY(ground.y ?? 0);
    this.hydrology.setLandscape(landscape, geo);
    this.weatherEffects.setLandscape(landscape);
    this.environmentRenderer.setLandscapeBounds(landscape.getBounds());
    if (typeof landscape.setInteriorLightLevel === "function") {
      landscape.setInteriorLightLevel(this.lastInteriorLevel);
    }
    this.surfaceResponse.snap({
      hydrology: this.hydrology.snapshot,
      seasonId: this.astronomy.state.seasonId,
      seasonalStrength: this.climate.current.seasonalStrength,
    });
    this.environmentRenderer.updateSunPath({
      epochMs: this.time.epochMs,
      astronomy: this.astronomy.state,
      geography: geo,
      bounds: landscape.getBounds(),
    });
    this._writeState();
  }

  detachLandscape() {
    this.weatherEffects.setLandscape(null);
    this.surfaces.restore();
    this.hydrology.setLandscape(null, this.geography.getState());
    this.landscape = null;
  }

  refreshLandscapeBounds(bounds) {
    this.environmentRenderer.setLandscapeBounds(bounds);
    if (this.landscape) this.weatherEffects.setLandscape(this.landscape);
  }

  // ============================================================
  // 每帧更新
  // ============================================================

  update(deltaTime) {
    const dtReal = clamp(Number.isFinite(deltaTime) ? deltaTime : 0, 0, 0.1);

    // 演示过程按现实时间推进（不依赖模拟时间倍速）
    this._advanceProcess(dtReal);

    const res = this.clock.advance(dtReal, FIXED_SIM_STEP);
    if (this.time.realTimeSync) {
      this.time.setEpoch(Date.now());
    } else {
      this.time.advanceSim(res.simDelta);
    }

    this._updateSkyAndClimate();
    const geo = this.geography.getState();

    if (res.steps > 0 || this._weatherDirty || !this.weatherSystem.state) {
      this.weatherSystem.update(this.time.epochMs, geo, this.climate.current, this.astronomy.state);
      this._weatherDirty = false;
    }

    if (res.steps > 0 && this.hydrology.initialized) {
      const weather = this.weatherSystem.state;
      const sunAltitude = this.astronomy.state.sunAltitude;
      for (let i = 0; i < res.steps; i++) {
        this.hydrology.step(res.fixedStep, { weather, sunAltitude }, { deferSnapshot: i < res.steps - 1 });
      }
      this.hydrology.refreshSnapshot();
    }

    this._applyVisualLayers(dtReal);
    this._writeState();
    this._initialized = true;
  }

  _applyVisualLayers(dtReal) {
    const geo = this.geography.getState();
    const astro = this.astronomy.state;
    const climate = this.climate.current;
    const weather = this.weatherSystem.state;
    const hydrology = this.hydrology.snapshot;

    this.surfaceResponse.update(dtReal, {
      hydrology,
      seasonId: astro.seasonId,
      seasonalStrength: climate.seasonalStrength,
    });

    const context = { astronomy: astro, weather };
    const lightingConfig = this.lightingMode === "auto" ? { mode: "auto" } : this.manualLighting;
    const out = this.environmentRenderer.update(dtReal, lightingConfig, context);
    this.renderer.toneMappingExposure = out.exposure;
    this.lastInteriorLevel = out.interiorLevel;
    if (this.landscape && typeof this.landscape.setInteriorLightLevel === "function") {
      this.landscape.setInteriorLightLevel(out.interiorLevel);
    }

    this.weatherEffects.update(dtReal, {
      weather,
      hydrology,
      astronomy: astro,
      getPuddles: () => this.hydrology.getPuddleCells(),
    });

    if (this.showHydrologyDebug) this.hydrology.updateDebugLayer();

    this.environmentRenderer.updateSunPath({
      epochMs: this.time.epochMs,
      astronomy: astro,
      geography: geo,
      bounds: this.landscape?.getBounds() ?? null,
    });
  }

  _updateSkyAndClimate(force = false) {
    const geo = this.geography.getState();
    this.astronomy.update(this.time.epochMs, geo);
    this.climate.evaluate(this.time.epochMs, geo);
    if (force) this._weatherDirty = true;
  }

  _refreshWeatherNow() {
    const geo = this.geography.getState();
    this._updateSkyAndClimate();
    this.weatherSystem.update(this.time.epochMs, geo, this.climate.current, this.astronomy.state);
    this._weatherDirty = false;
  }

  _snapVisuals({ resetSurfaces = false } = {}) {
    this.environmentRenderer.sync();
    if (resetSurfaces) {
      this.surfaceResponse.snap({
        hydrology: this.hydrology.snapshot,
        seasonId: this.astronomy.state.seasonId,
        seasonalStrength: this.climate.current.seasonalStrength,
      });
    }
    // 立即按新目标应用一帧，避免离散操作后状态快照中的光照为 null
    this._applyVisualLayers(0);
  }

  /** 调试 / 测试：以固定步长快进“模拟秒数”，同步推进时间、天文、气象与水文。 */
  fastForward(seconds, step = 1) {
    let remaining = Math.max(0, Number(seconds) || 0);
    const fixed = clamp(step, 0.1, 1);
    let guard = 0;
    while (remaining > 1e-9 && guard++ < 200000) {
      const dt = Math.min(fixed, remaining);
      remaining -= dt;
      this.time.advanceSim(dt);
      this._updateSkyAndClimate();
      const geo = this.geography.getState();
      this.weatherSystem.update(this.time.epochMs, geo, this.climate.current, this.astronomy.state);
      if (this.hydrology.initialized) {
        this.hydrology.step(
          dt,
          {
            weather: this.weatherSystem.state,
            sunAltitude: this.astronomy.state.sunAltitude,
          },
          { deferSnapshot: remaining > 1e-9 },
        );
      }
    }
    this._weatherDirty = false;
    if (this.hydrology.initialized) this.hydrology.refreshSnapshot();
    this.surfaceResponse.snap({
      hydrology: this.hydrology.snapshot,
      seasonId: this.astronomy.state.seasonId,
      seasonalStrength: this.climate.current.seasonalStrength,
    });
    this.environmentRenderer.sync();
    this.weatherEffects.initialized = false;
    this._applyVisualLayers(0.016);
    this.environmentRenderer.sync();
    this._applyVisualLayers(0.016);
    this._writeState();
    return this;
  }

  // ============================================================
  // 地理控制
  // ============================================================

  setGeography(patch = {}) {
    if (!this._inProcess) this.stopProcess(false);
    this._applyGeographyInternal(patch, { reason: "地理参数变化" });
    this._afterDiscreteChange();
    return this;
  }

  _applyGeographyInternal(patch = {}, { resetHydro = false, reason = "地理参数变化" } = {}) {
    const prev = this.geography.getState();
    const next = this.geography.update(patch);
    const tzChanged = prev.timezone !== next.timezone;
    const orientationChanged = Math.abs(prev.orientation - next.orientation) > 1e-6;
    if (tzChanged) this.time.setTimezone(next.timezone, { keepLocal: true });
    this.activeScenario = null;

    if (orientationChanged) {
      if (this.landscape) {
        this.landscape.setOrientation(next.orientation);
        this.hydrology.setLandscape(this.landscape, next);
        this.surfaceResponse.snap({
          hydrology: this.hydrology.snapshot,
          seasonId: this.astronomy.state.seasonId,
          seasonalStrength: this.climate.current.seasonalStrength,
        });
        if (this.onFramingDirty) this.onFramingDirty();
        else {
          this.environmentRenderer.setLandscapeBounds(this.landscape.getBounds());
          this.weatherEffects.setLandscape(this.landscape);
        }
      }
    }
    if (resetHydro && this.hydrology.initialized) {
      this.hydrology.reset(reason);
      this.surfaceResponse.snap({
        hydrology: this.hydrology.snapshot,
        seasonId: this.astronomy.state.seasonId,
        seasonalStrength: this.climate.current.seasonalStrength,
      });
    }
    this._refreshWeatherNow();
    this._snapVisuals({ resetSurfaces: true });
    return next;
  }

  setOrientation(orientationDeg) {
    this.setGeography({ orientation: orientationDeg });
    return this;
  }

  applyCityPreset(cityId) {
    if (!this._inProcess) this.stopProcess(false);
    this._applyCityInternal(cityId);
    this._afterDiscreteChange();
    return this;
  }

  _applyCityInternal(cityId) {
    const city = CITY_PRESETS[cityId];
    if (!city) return false;
    const prev = this.geography.getState();
    const next = this.geography.applyCity(cityId);
    if (prev.timezone !== next.timezone) this.time.setTimezone(next.timezone, { keepLocal: true });
    this.activeScenario = null;
    // 天气模式与天气参数不随城市改变（天气条件独立配置）
    this.hydrology.reset(`切换城市：${city.name}`);
    this._weatherDirty = true;
    this._refreshWeatherNow();
    this._snapVisuals({ resetSurfaces: true });
    return true;
  }

  setClimate(climateId) {
    if (!this._inProcess) this.stopProcess(false);
    const next = this.geography.setClimate(climateId);
    if (!next) return this;
    this.activeScenario = null;
    this._refreshWeatherNow();
    this._snapVisuals({ resetSurfaces: true });
    this._afterDiscreteChange();
    return this;
  }

  setClimateOverrides(climateId, overrides) {
    this.climate.setProfileOverrides(climateId, overrides);
    this._refreshWeatherNow();
    this._afterDiscreteChange();
    return this;
  }

  // ============================================================
  // 时间控制
  // ============================================================

  setDateTime(value) {
    if (!this._inProcess) this.stopProcess(false);
    this._setDateTimeInternal(value, "时间跳转");
    return this;
  }

  _setDateTimeInternal(value, reason = "时间跳转") {
    this.time.realTimeSync = false;
    this.time.setLocalDateTime(value);
    this._handleTimeJump(reason);
  }

  setLocalTimeSeconds(seconds) {
    if (!this._inProcess) this.stopProcess(false);
    this.time.realTimeSync = false;
    this.time.setLocalTimeSeconds(seconds);
    this._handleTimeJump("时间跳转");
    return this;
  }

  jumpToSolarTerm(termIndex) {
    if (!this._inProcess) this.stopProcess(false);
    const index = ((Math.round(Number(termIndex)) % 24) + 24) % 24;
    const year = getZonedParts(this.time.epochMs, this.time.timezone).year;
    const epoch = findTermInYear(index, year, this.time.timezone);
    this.time.realTimeSync = false;
    this.time.setEpoch(epoch);
    this._handleTimeJump(`节气跳转：${SOLAR_TERMS[index].name}`);
    return this;
  }

  stepTime(deltaSeconds) {
    if (!this._inProcess) this.stopProcess(false);
    this.time.realTimeSync = false;
    this.time.setEpoch(this.time.epochMs + Number(deltaSeconds || 0) * 1000);
    this._handleTimeJump(Number(deltaSeconds) >= 0 ? "时间前进" : "时间回退");
    return this;
  }

  _handleTimeJump(reason) {
    this._updateSkyAndClimate(true);
    this._refreshWeatherNow();
    if (this.hydrology.initialized) this.hydrology.reset(reason);
    this.surfaceResponse.snap({
      hydrology: this.hydrology.snapshot,
      seasonId: this.astronomy.state.seasonId,
      seasonalStrength: this.climate.current.seasonalStrength,
    });
    this.environmentRenderer.sync();
    this.weatherEffects.initialized = false; // 让粒子 / 雾强度立即对齐目标
    this._applyVisualLayers(0.016);
    this.environmentRenderer.sync();
    this._applyVisualLayers(0.016);
    this._writeState();
    this.notify();
  }

  setSpeed(speed) {
    const n = Number(speed);
    if (!TIME_SPEEDS.includes(n)) return this;
    this.clock.setSpeed(n);
    if (this.time.realTimeSync) this.time.realTimeSync = false;
    this._afterDiscreteChange(false);
    return this;
  }

  setPaused(paused) {
    const wasPaused = this.clock.paused;
    this.clock.setPaused(paused);
    if (!this.clock.paused && this.time.realTimeSync && wasPaused) {
      this.time.setEpoch(Date.now());
      this._handleTimeJump("继续实时同步");
      return this;
    }
    this._afterDiscreteChange(false);
    return this;
  }

  togglePause() {
    return this.setPaused(!this.clock.paused);
  }

  setRealTimeSync(enabled) {
    this.time.realTimeSync = Boolean(enabled);
    if (this.time.realTimeSync) {
      this.clock.setSpeed(1);
      this.clock.setPaused(false);
      this.time.setEpoch(Date.now());
      this._handleTimeJump("实时同步");
    } else {
      this._afterDiscreteChange(false);
    }
    return this;
  }

  // ============================================================
  // 气象控制
  // ============================================================

  setWeatherMode(mode) {
    if (mode !== "auto" && mode !== "manual") return this;
    if (mode === "manual") {
      this.weatherSystem.enterManual(this.weatherSystem.state);
      this.weatherSystem.mode = "manual";
    } else {
      this.weatherSystem.setMode("auto");
      this.activeWeatherPreset = null;
    }
    this._weatherDirty = true;
    this._refreshWeatherNow();
    this._snapVisuals();
    this._afterDiscreteChange();
    return this;
  }

  setWeatherParam(key, value) {
    if (!this._inProcess) this.stopProcess(false);
    if (this.weatherSystem.mode !== "manual") {
      this.weatherSystem.enterManual(this.weatherSystem.state);
      this.weatherSystem.mode = "manual";
    }
    this.weatherSystem.setManual({ [key]: value });
    this.activeWeatherPreset = null;
    this._weatherDirty = true;
    this._refreshWeatherNow();
    this._snapVisuals();
    this._afterDiscreteChange();
    return this;
  }

  _setManualWeatherPatch(patch = {}) {
    this.weatherSystem.enterManual(this.weatherSystem.state);
    this.weatherSystem.mode = "manual";
    this.weatherSystem.setManual(patch);
    this._weatherDirty = true;
    this._refreshWeatherNow();
  }

  applyWeatherPreset(presetId) {
    if (!WEATHER_PRESETS[presetId]) return this;
    if (!this._inProcess) this.stopProcess(false);
    this._setManualWeatherPatch(buildWeatherPresetPatch(presetId));
    this.activeWeatherPreset = presetId;
    this._snapVisuals();
    this._applyVisualLayers(0.016);
    this._afterDiscreteChange(false);
    return this;
  }

  clearWeather() {
    if (!this._inProcess) this.stopProcess(false);
    const cur = this.weatherSystem.state ?? {};
    this._setManualWeatherPatch({
      precipitation: 0,
      precipitationType: "auto",
      cloudCover: Math.min(cur.cloudCover ?? 20, 20),
      visibility: Math.max(cur.visibility ?? 20, 18),
      humidity: Math.min(cur.humidity ?? 60, 65),
    });
    this.activeWeatherPreset = null;
    this._snapVisuals();
    this._applyVisualLayers(0.016);
    this._afterDiscreteChange(false);
    return this;
  }

  setRealDataMode(mode) {
    if (mode === "real" && this.weatherSystem.mode !== "auto") {
      // 真实数据只在自动模式下生效：从手动覆盖切到真实数据时同步切回自动
      this.weatherSystem.setMode("auto");
      this.activeWeatherPreset = null;
    }
    this.weatherSystem.setRealDataMode(mode);
    this._weatherDirty = true;
    this._refreshWeatherNow();
    this._snapVisuals();
    this._afterDiscreteChange(false);
    return this;
  }

  setRealDataProvider(provider) {
    this.weatherSystem.setRealDataProvider(provider);
    this._weatherDirty = true;
    this._refreshWeatherNow();
    this._afterDiscreteChange(false);
    return this;
  }

  async refreshRealData() {
    const geo = this.geography.getState();
    const result = await this.weatherSystem.refreshRealData({
      latitude: geo.latitude,
      longitude: geo.longitude,
      elevation: geo.elevation,
      timezone: geo.timezone,
      epochMs: this.time.epochMs,
    });
    this._weatherDirty = true;
    this._refreshWeatherNow();
    this._snapVisuals();
    this._afterDiscreteChange(false);
    return result;
  }

  // ============================================================
  // 光照（手动覆盖 / 自动）
  // ============================================================

  setLightingMode(mode) {
    if (mode !== "auto" && mode !== "manual") return this;
    this.lightingMode = mode;
    this._snapVisuals();
    this._afterDiscreteChange(false);
    return this;
  }

  setLightingPreset(presetId) {
    const mode = findModeForPreset(presetId);
    if (!mode) return this;
    this.lightingMode = "manual";
    this.manualLighting = normalizeManualLighting(
      lightingConfigFromPreset(mode, presetId, this.manualLighting.intensity ?? 1.5),
    );
    this._snapVisuals();
    this._afterDiscreteChange(false);
    return this;
  }

  setLightingParam(key, value) {
    if (!(key in ENVIRONMENT_LIMITS.lighting)) return this;
    const limits = ENVIRONMENT_LIMITS.lighting[key];
    this.lightingMode = "manual";
    this.manualLighting[key] =
      key === "azimuth" ? wrap360(value) : clamp(Number(value), limits[0], limits[1]);
    this._snapVisuals();
    this._afterDiscreteChange(false);
    return this;
  }

  getLightingConfig() {
    return this.lightingMode === "auto" ? { mode: "auto" } : { ...this.manualLighting };
  }

  // ============================================================
  // 典型场景预设 / 演示过程 / 天气预设
  // ============================================================

  /** 应用典型场景预设：只改地理与时间，不改变天气模式或天气参数。 */
  applyScenarioPreset(presetId) {
    const preset = SCENARIO_PRESETS[presetId];
    if (!preset) return this;
    this.stopProcess(false);
    this._applyCityInternal(preset.cityId);
    this._setDateTimeInternal(preset.dateTime, `场景预设：${preset.label}`);
    this.activeScenario = presetId;
    this._snapVisuals({ resetSurfaces: true });
    this._writeState();
    this.notify();
    return this;
  }

  startProcess(processId) {
    const def = PROCESS_PRESETS[processId];
    if (!def) return this;
    this.activeScenario = null;
    this.activeWeatherPreset = null;
    this.activeProcess = processId;
    this._processElapsed = 0;
    this._nextProcessStep = 0;
    this._inProcess = true;
    try {
      this._advanceProcess(0);
    } finally {
      this._inProcess = false;
    }
    this._writeState();
    this.notify();
    return this;
  }

  stopProcess(notify = true) {
    if (!this.activeProcess) return this;
    this.activeProcess = null;
    this._processElapsed = 0;
    this._nextProcessStep = 0;
    if (notify) {
      this._afterDiscreteChange(false);
    }
    return this;
  }

  _advanceProcess(dtReal) {
    if (!this.activeProcess) return;
    const def = PROCESS_PRESETS[this.activeProcess];
    if (!def) return;
    this._processElapsed += dtReal;
    while (this._nextProcessStep < def.steps.length && this._processElapsed >= def.steps[this._nextProcessStep].at) {
      const step = def.steps[this._nextProcessStep++];
      this._applyProcessActions(step.actions ?? []);
    }
  }

  _applyProcessActions(actions) {
    const prevInProcess = this._inProcess;
    this._inProcess = true;
    try {
      for (const action of actions) {
        if (action.type === "geography") {
          this._applyGeographyInternal(action.patch ?? {}, { resetHydro: true, reason: "演示过程地理变化" });
        } else if (action.type === "city") {
          this._applyCityInternal(action.cityId);
        } else if (action.type === "datetime") {
          this._setDateTimeInternal(action.value, "演示过程时间跳转");
        } else if (action.type === "weather") {
          this._setManualWeatherPatch(action.patch ?? {});
          this.activeWeatherPreset = null;
          this._applyVisualLayers(0.016);
        } else if (action.type === "autoplay") {
          this.time.realTimeSync = false;
          if (action.speed != null) this.clock.setSpeed(Number(action.speed));
          if (action.paused != null) this.clock.setPaused(Boolean(action.paused));
        }
      }
    } finally {
      this._inProcess = prevInProcess;
    }
  }

  // ============================================================
  // 视图与水文调试
  // ============================================================

  setShowCompass(visible) {
    this.showCompass = Boolean(visible);
    this._afterDiscreteChange(false);
    return this;
  }

  setShowSunPath(visible) {
    this.showSunPath = Boolean(visible);
    this.environmentRenderer.setShowSunPath(this.showSunPath);
    this._afterDiscreteChange(false);
    return this;
  }

  setShowHydrologyDebug(visible) {
    this.showHydrologyDebug = Boolean(visible);
    this.hydrology.setShowDebug(this.showHydrologyDebug);
    this._afterDiscreteChange(false);
    return this;
  }

  resetHydrology(reason = "手动重置水文") {
    this.hydrology.reset(reason);
    this.surfaceResponse.snap({
      hydrology: this.hydrology.snapshot,
      seasonId: this.astronomy.state.seasonId,
      seasonalStrength: this.climate.current.seasonalStrength,
    });
    this._afterDiscreteChange(false);
    return this;
  }

  // ============================================================
  // 状态输出 / 订阅
  // ============================================================

  _afterDiscreteChange(resetVisualSurfaces = false) {
    this._writeState();
    this.notify();
    if (resetVisualSurfaces) {
      this.surfaceResponse.snap({
        hydrology: this.hydrology.snapshot,
        seasonId: this.astronomy.state.seasonId,
        seasonalStrength: this.climate.current.seasonalStrength,
      });
    }
  }

  _writeState() {
    const geo = this.geography.getState();
    const timeData = this.time.getData(this.clock);
    const astro = this.astronomy.state;
    const climate = this.climate.current;
    const weather = this.weatherSystem.state;
    const hydrology = this.hydrology.getState();
    const effects = this.weatherEffects.getState();
    const surface = this.surfaceResponse.getState();

    this.state
      .setSection("geography", geo)
      .setSection("time", timeData)
      .setSection("astronomy", astro)
      .setSection("climate", climate)
      .setSection("weather", weather)
      .setSection("hydrology", hydrology)
      .setSection("lighting", this.lighting.getState() ?? {})
      .setSection("effects", effects)
      .setSection("surface", surface)
      .setSection("controls", {
        lightingMode: this.lightingMode,
        manualLighting: { ...this.manualLighting },
        weatherMode: this.weatherSystem.mode,
        realDataMode: this.weatherSystem.realDataMode,
        manualWeather: this.weatherSystem.getManualConfig(),
        activeScenario: this.activeScenario,
        activeWeatherPreset: this.activeWeatherPreset,
        activeProcess: this.activeProcess,
        processElapsed: this._processElapsed,
        showCompass: this.showCompass,
        showSunPath: this.showSunPath,
        showHydrologyDebug: this.showHydrologyDebug,
        timeSpeeds: TIME_SPEEDS,
        weatherLimits: WEATHER_LIMITS,
        weatherPresets: Object.keys(WEATHER_PRESETS),
        solarTerms: SOLAR_TERMS.map((t) => ({ index: t.index, name: t.name, longitude: t.longitude })),
      });
  }

  getState() {
    return this.state.snapshot();
  }

  getConfig() {
    return {
      geography: this.geography.getState(),
      time: this.time.getData(this.clock),
      lighting: { mode: this.lightingMode, manual: { ...this.manualLighting } },
      weather: this.weatherSystem.getConfig(),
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
    this.weatherEffects.dispose();
    this.environmentRenderer.dispose();
    this.hydrology.dispose();
    this.listeners.clear();
    this.eventBus.clear();
  }
}
