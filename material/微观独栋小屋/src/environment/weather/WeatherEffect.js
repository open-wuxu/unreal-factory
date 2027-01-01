/**
 * 天气效果统一生命周期接口。
 * 每种天气视觉（风 / 雨 / 雪 / 霜 / 雾）都是独立的 WeatherEffect，
 * 由 WeatherEffects 统一注册、启停、传参、更新与释放。
 */
export class WeatherEffect {
  constructor(name) {
    this.name = name;
    this.enabled = true;
    this.context = null;
  }

  /** 初始化（只调用一次；粒子、网格等资源在此创建并复用）。 */
  init(context) {
    this.context = context;
    return this;
  }

  /** 每帧更新：从 context.state / context.windField 读取平滑后的有效参数。 */
  update(deltaTime, context = this.context) {}

  /** 参数调整（可选实现）。 */
  setParams(params) {}

  enable() {
    this.enabled = true;
  }

  disable() {
    this.enabled = false;
  }

  /** 景观切换：按新景观包围盒 / 地面范围适配自身资源（不重建效果实例）。 */
  onLandscapeChanged() {}

  /** 释放 GPU 资源。 */
  dispose() {}
}
