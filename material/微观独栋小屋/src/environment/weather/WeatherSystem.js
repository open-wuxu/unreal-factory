import * as THREE from "three";
import { ENVIRONMENT_LIMITS } from "../../config/sceneConfig.js";
import { FrostEffect } from "./FrostEffect.js";
import { RainEffect } from "./RainEffect.js";
import { SnowEffect } from "./SnowEffect.js";
import { WindEffect } from "./WindEffect.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const clamp = (value, [min, max]) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0));
const clamp01 = (value) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
const damp = (current, target, lambda, dt) => target + (current - target) * Math.exp(-lambda * dt);

/**
 * 天气系统：注册与调度所有 WeatherEffect，维护共享风场与平滑后的天气状态，
 * 负责天气切换过渡、参数更新、粒子资源管理与景观切换后的范围适配。
 *
 * 雨雪粒子的空间范围始终取自当前景观的 getBounds() / getGround()，
 * 不包含任何针对具体景观的坐标。
 */
export class WeatherSystem {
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

    this.windField = { strength: 0, x: 0, z: 0, direction: 0, gust: 0 };
    this.effective = {
      windStrength: 0,
      windDirection: 0,
      windGust: 0,
      rainIntensity: 0,
      snowIntensity: 0,
      frostIntensity: 0,
      wetness: 0,
      snowAccumulation: 0,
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
      time: 0,
    };

    this.effects = new Map();
    for (const effect of [new WindEffect(), new RainEffect(), new SnowEffect(), new FrostEffect()]) {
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
   * 每帧更新：把配置转换为目标值并平滑过渡，维护共享风场，再驱动各效果。
   * @param {number} deltaTime
   * @param {object} config environment 配置对象
   */
  update(deltaTime, config) {
    const dt = Math.min(Math.max(deltaTime, 0), 0.1);
    const limits = ENVIRONMENT_LIMITS;
    this.time += dt;
    this.context.time = this.time;

    const windEnabled = Boolean(config.wind.enabled);
    const windTarget = {
      strength: windEnabled ? clamp(config.wind.speed, limits.wind.speed) : 0,
      direction: ((Number.isFinite(config.wind.direction) ? config.wind.direction : 0) % 360 + 360) % 360,
      gust: windEnabled ? clamp(config.wind.gust, limits.wind.gust) : 0,
    };
    const rainTarget = config.rain.enabled ? clamp(config.rain.intensity, limits.rain.intensity) : 0;
    const snowTarget = config.snow.enabled ? clamp(config.snow.intensity, limits.snow.intensity) : 0;
    const frostTarget = config.frost.enabled ? clamp(config.frost.intensity, limits.frost.intensity) : 0;

    // 湿润度随降雨积累并缓慢蒸发；积雪程度随降雪积累并缓慢融化
    const wetnessTarget = config.rain.enabled
      ? clamp01(Math.max(config.rain.wetness ?? 0, 0.35 + 0.65 * rainTarget))
      : 0;
    const accumulationTarget = config.snow.enabled
      ? clamp(config.snow.accumulation ?? 0, limits.snow.accumulation)
      : 0;
    const snowFlakeSizeTarget = clamp(config.snow.flakeSize ?? 1, limits.snow.flakeSize);
    const snowFallSpeedTarget = clamp(config.snow.fallSpeed ?? 1, limits.snow.fallSpeed);

    const eff = this.effective;
    if (!this.initialized) {
      this.initialized = true;
      eff.windStrength = windTarget.strength;
      eff.windDirection = windTarget.direction;
      eff.windGust = windTarget.gust;
      eff.rainIntensity = rainTarget;
      eff.snowIntensity = snowTarget;
      eff.frostIntensity = frostTarget;
      eff.wetness = wetnessTarget;
      eff.snowAccumulation = accumulationTarget;
      eff.snowFlakeSize = snowFlakeSizeTarget;
      eff.snowFallSpeed = snowFallSpeedTarget;
    } else {
      eff.windStrength = damp(eff.windStrength, windTarget.strength, 1.8, dt);
      let dDir = windTarget.direction - eff.windDirection;
      dDir = Math.atan2(Math.sin(dDir * DEG2RAD), Math.cos(dDir * DEG2RAD)) * RAD2DEG;
      eff.windDirection = ((eff.windDirection + dDir * (1 - Math.exp(-1.6 * dt))) % 360 + 360) % 360;
      eff.windGust = damp(eff.windGust, windTarget.gust, 1.5, dt);
      eff.rainIntensity = damp(eff.rainIntensity, rainTarget, 2.6, dt);
      eff.snowIntensity = damp(eff.snowIntensity, snowTarget, 2.2, dt);
      eff.frostIntensity = damp(eff.frostIntensity, frostTarget, 2.2, dt);
      eff.wetness = damp(eff.wetness, wetnessTarget, wetnessTarget > eff.wetness ? 0.55 : 0.5, dt);
      eff.snowAccumulation = damp(eff.snowAccumulation, accumulationTarget, 0.38, dt);
      eff.snowFlakeSize = damp(eff.snowFlakeSize, snowFlakeSizeTarget, 2.2, dt);
      eff.snowFallSpeed = damp(eff.snowFallSpeed, snowFallSpeedTarget, 2.2, dt);

      // 目标为零且已衰减到视觉阈值以下时直接归零，停止后续计算
      if (windTarget.strength === 0 && eff.windStrength < 0.0005) eff.windStrength = 0;
      if (rainTarget === 0 && eff.rainIntensity < 0.0005) eff.rainIntensity = 0;
      if (snowTarget === 0 && eff.snowIntensity < 0.0005) eff.snowIntensity = 0;
      if (frostTarget === 0 && eff.frostIntensity < 0.0005) eff.frostIntensity = 0;
      if (wetnessTarget === 0 && eff.wetness < 0.0005) eff.wetness = 0;
      if (accumulationTarget === 0 && eff.snowAccumulation < 0.0005) eff.snowAccumulation = 0;
    }

    // 未降雨时把残余湿润度回写到配置（便于外部读取 / 重新开启时衔接）；
    // 降雨期间 rain.wetness 保留为手动设定值，目标湿润度取它与强度推导值的较大者
    if (!config.rain.enabled) config.rain.wetness = eff.wetness;

    // 共享风场：方向固定，强度叠加平滑阵风起伏
    const gustOsc = Math.sin(this.time * 0.63 + 0.4) * 0.6 + Math.sin(this.time * 1.37 + 1.9) * 0.4;
    const gustFactor = Math.max(0.12, 1 + eff.windGust * 2.2 * gustOsc);
    const strength = eff.windStrength > 0 ? eff.windStrength * gustFactor : 0;
    const dirRad = eff.windDirection * DEG2RAD;
    this.windField.strength = strength;
    this.windField.direction = dirRad;
    this.windField.gust = eff.windGust * gustOsc;
    this.windField.x = Math.cos(dirRad) * strength;
    this.windField.z = Math.sin(dirRad) * strength;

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
