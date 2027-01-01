import * as THREE from "three";
import { clamp, meteorologicalWindToWorld } from "../../geography/CoordinateSystem.js";
import { FogEffect } from "./FogEffect.js";
import { FrostEffect } from "./FrostEffect.js";
import { RainEffect } from "./RainEffect.js";
import { SnowEffect } from "./SnowEffect.js";
import { WindEffect } from "./WindEffect.js";

const DEG2RAD = Math.PI / 180;
const clamp01 = (value) => clamp(Number.isFinite(value) ? value : 0, 0, 1);
const damp = (current, target, lambda, dt) => target + (current - target) * Math.exp(-lambda * dt);

/**
 * 天气效果调度器：注册与调度所有 WeatherEffect（风 / 雨 / 雪 / 霜 / 雾），
 * 维护共享风场（由 WeatherSystem 的 m/s 风速与气象风向换算到世界坐标）
 * 与平滑后的视觉强度，负责景观切换后的粒子范围适配。
 *
 * 注意：本类是“视觉表现层”。物理气象状态由 src/weather/WeatherSystem.js 维护，
 * 地表水量与积雪 / 霜 / 露由 HydrologySystem 维护，本类只读取统一状态。
 */
export class WeatherEffects {
  constructor({ scene, camera, renderer, surfaces }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.surfaces = surfaces;

    this.root = new THREE.Group();
    this.root.name = "weather-root";
    scene.add(this.root);

    this.time = 0;
    this.initialized = false;
    this.landscape = null;
    this.bounds = new THREE.Box3(new THREE.Vector3(-6, -1.3, -6), new THREE.Vector3(6, 4.7, 6));
    this.ground = {
      minX: -6,
      maxX: 6,
      minZ: -6,
      maxZ: 6,
      y: 0,
      heightAt: () => 0,
      puddleSpots: [],
    };

    this.windField = { strength: 0, speed: 0, x: 0, z: 0, direction: 0, gust: 0 };
    this.effective = {
      windStrength: 0,
      windDirection: 0,
      windGust: 0,
      rainIntensity: 0,
      snowIntensity: 0,
      fogIntensity: 0,
      frostIntensity: 0,
      dewIntensity: 0,
      snowFlakeSize: 1,
      snowFallSpeed: 1,
    };

    this.context = {
      root: this.root,
      scene,
      camera,
      renderer,
      landscape: null,
      bounds: this.bounds,
      ground: this.ground,
      surfaces,
      windField: this.windField,
      weather: this.effective,
      weatherState: null,
      hydrology: null,
      astronomy: null,
      getPuddles: () => [],
      time: 0,
    };

    this.effects = new Map();
    for (const effect of [new WindEffect(), new RainEffect(), new SnowEffect(), new FrostEffect(), new FogEffect()]) {
      this.register(effect);
    }
  }

  /** 注册天气效果（若在系统运行后新增，也会立即初始化）。 */
  register(effect) {
    this.effects.set(effect.name, effect);
    effect.init(this.context);
    return this;
  }

  getEffect(name) {
    return this.effects.get(name) ?? null;
  }

  setEffectEnabled(name, enabled) {
    const effect = this.effects.get(name);
    if (!effect) return;
    if (enabled) effect.enable();
    else effect.disable();
  }

  setEffectParams(name, params) {
    this.effects.get(name)?.setParams(params);
  }

  /** 景观切换：按新景观的包围盒与地面范围适配所有效果（不重建效果实例）。 */
  setLandscape(landscape) {
    this.landscape = landscape;
    this.context.landscape = landscape;
    if (landscape) {
      this.bounds.copy(landscape.getBounds());
      this.ground = landscape.getGround();
      this.context.ground = this.ground;
    } else {
      this.bounds.set(new THREE.Vector3(-6, -1.3, -6), new THREE.Vector3(6, 4.7, 6));
      this.ground = {
        minX: -6,
        maxX: 6,
        minZ: -6,
        maxZ: 6,
        y: 0,
        heightAt: () => 0,
        puddleSpots: [],
      };
      this.context.ground = this.ground;
    }
    this.surfaces.setGroundY(this.ground.y ?? 0);
    for (const effect of this.effects.values()) effect.onLandscapeChanged();
    return this;
  }

  /**
   * 每帧更新视觉层。
   * @param {number} deltaTime 现实秒（视觉动画时间）
   * @param {{weather:object, hydrology:object, astronomy:object, getPuddles:Function}} environment
   */
  update(deltaTime, environment = {}) {
    const dt = clamp(deltaTime, 0, 0.1);
    this.time += dt;
    this.context.time = this.time;

    const weather = environment.weather ?? {};
    const hydrology = environment.hydrology ?? null;
    this.context.weatherState = weather;
    this.context.hydrology = hydrology;
    this.context.astronomy = environment.astronomy ?? null;
    this.context.getPuddles = environment.getPuddles ?? (() => []);

    const windSpeed = Math.max(0, weather.windSpeed ?? 0);
    const windFrom = weather.windDirection ?? 0;
    const windStrengthTarget = clamp(windSpeed / 8, 0, 1.6);
    const gustTarget = clamp01(weather.gust ?? 0);

    const precip = Math.max(0, weather.precipitation ?? 0);
    const type = weather.precipitationType ?? "none";
    let rainTarget = 0;
    let snowTarget = 0;
    if (precip > 0.001) {
      if (type === "rain") rainTarget = clamp01(precip / 16);
      else if (type === "snow") snowTarget = clamp01(precip / 8);
      else if (type === "sleet") {
        rainTarget = clamp01(precip / 16) * 0.55;
        snowTarget = clamp01(precip / 8) * 0.45;
      }
    }

    const humidity = weather.humidity ?? 60;
    const visibility = weather.visibility ?? 25;
    const visibilityFog = clamp01((8 - visibility) / 8);
    const spread = Math.max(0, (weather.temperature ?? 0) - (weather.dewPoint ?? 0));
    const humidMist =
      clamp01((humidity - 80) / 20) * clamp01(1 - windSpeed / 4) * clamp01(1 - spread / 3) * 0.55;
    const fogTarget = clamp01(Math.max(visibilityFog, humidMist));

    const snowSizeTarget = 0.85 + 0.3 * clamp01(precip / 8);
    const snowFallTarget = 0.9 + 0.25 * clamp01(precip / 10);

    const eff = this.effective;
    if (!this.initialized) {
      this.initialized = true;
      eff.windStrength = windStrengthTarget;
      eff.windDirection = windFrom;
      eff.windGust = gustTarget;
      eff.rainIntensity = rainTarget;
      eff.snowIntensity = snowTarget;
      eff.fogIntensity = fogTarget;
      eff.frostIntensity = hydrology?.frostCoverage ?? 0;
      eff.dewIntensity = hydrology?.dewCoverage ?? 0;
      eff.snowFlakeSize = snowSizeTarget;
      eff.snowFallSpeed = snowFallTarget;
    } else {
      eff.windStrength = damp(eff.windStrength, windStrengthTarget, 1.8, dt);
      let dDir = windFrom - eff.windDirection;
      dDir = Math.atan2(Math.sin(dDir * DEG2RAD), Math.cos(dDir * DEG2RAD)) / DEG2RAD;
      eff.windDirection = (((eff.windDirection + dDir * (1 - Math.exp(-1.6 * dt))) % 360) + 360) % 360;
      eff.windGust = damp(eff.windGust, gustTarget, 1.5, dt);
      eff.rainIntensity = damp(eff.rainIntensity, rainTarget, 3.6, dt);
      eff.snowIntensity = damp(eff.snowIntensity, snowTarget, 2.8, dt);
      eff.fogIntensity = damp(eff.fogIntensity, fogTarget, 2.2, dt);
      eff.frostIntensity = damp(eff.frostIntensity, hydrology?.frostCoverage ?? 0, 2.4, dt);
      eff.dewIntensity = damp(eff.dewIntensity, hydrology?.dewCoverage ?? 0, 2.4, dt);
      eff.snowFlakeSize = damp(eff.snowFlakeSize, snowSizeTarget, 2.2, dt);
      eff.snowFallSpeed = damp(eff.snowFallSpeed, snowFallTarget, 2.2, dt);

      if (windStrengthTarget === 0 && eff.windStrength < 0.0005) eff.windStrength = 0;
      if (rainTarget === 0 && eff.rainIntensity < 0.0005) eff.rainIntensity = 0;
      if (snowTarget === 0 && eff.snowIntensity < 0.0005) eff.snowIntensity = 0;
      if (fogTarget === 0 && eff.fogIntensity < 0.0005) eff.fogIntensity = 0;
    }

    // 共享风场：方向来自气象风向（来向），强度叠加平滑阵风起伏
    const gustOsc = Math.sin(this.time * 0.63 + 0.4) * 0.6 + Math.sin(this.time * 1.37 + 1.9) * 0.4;
    const gustFactor = Math.max(0.15, 1 + eff.windGust * 2.0 * gustOsc);
    const effectiveStrength = eff.windStrength > 0 ? eff.windStrength * gustFactor : 0;
    const flow = meteorologicalWindToWorld(effectiveStrength, eff.windDirection);
    this.windField.strength = effectiveStrength;
    this.windField.speed = windSpeed * gustFactor;
    this.windField.direction = flow.direction;
    this.windField.gust = eff.windGust * gustOsc;
    this.windField.x = flow.x;
    this.windField.z = flow.z;

    for (const effect of this.effects.values()) {
      effect.update(dt, this.context);
    }
  }

  getState() {
    return {
      effective: { ...this.effective },
      windField: { ...this.windField },
      effects: Object.fromEntries([...this.effects].map(([name, effect]) => [name, effect.enabled])),
    };
  }

  dispose() {
    for (const effect of this.effects.values()) effect.dispose();
    this.effects.clear();
    this.scene.remove(this.root);
  }
}
