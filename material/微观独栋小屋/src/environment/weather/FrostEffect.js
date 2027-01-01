import { WeatherEffect } from "./WeatherEffect.js";

/**
 * 霜冻效果：不创建粒子与几何体，而是通过通用表面材质混合（EnvironmentMaterial）
 * 在地面、屋顶、植被等可结霜表面形成轻薄泛白与冷色调。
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
    const value = this.enabled ? context.weather.frostIntensity : 0;
    context.surfaces.setFrost(value);
    this.idle = value <= 0.001;
  }

  setParams() {}

  disable() {
    this.enabled = false;
    this.context?.surfaces.setFrost(0);
    this.idle = true;
  }

  enable() {
    this.enabled = true;
  }

  dispose() {}
}
