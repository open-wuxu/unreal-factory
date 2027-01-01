import { WeatherEffect } from "./WeatherEffect.js";

/**
 * 霜冻效果：不创建粒子与几何体。
 * 霜覆盖率由 HydrologySystem 根据气温、地表温度、湿度与露点估算，
 * 再由 SurfaceResponse 通过通用表面材质形成轻薄泛白与冷色调。
 * 本效果保留在效果注册表中，用于状态追踪与独立启停。
 */
export class FrostEffect extends WeatherEffect {
  constructor() {
    super("frost");
    this.idle = true;
  }

  init(context) {
    super.init(context);
    return this;
  }

  onLandscapeChanged() {
    this.idle = true;
  }

  update(dt, context = this.context) {
    this.context = context;
    const value = this.enabled ? context.hydrology?.frostCoverage ?? context.weather.frostIntensity ?? 0 : 0;
    this.idle = value <= 0.001;
  }

  setParams() {}

  disable() {
    this.enabled = false;
    this.idle = true;
  }

  enable() {
    this.enabled = true;
  }

  dispose() {}
}
