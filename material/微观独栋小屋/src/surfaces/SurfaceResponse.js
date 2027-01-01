import * as THREE from "three";
import { SurfaceRegistry } from "../environment/materials/SurfaceRegistry.js";

/**
 * 地表材质响应系统：把水文/气候状态转换为视觉材质参数的平滑过渡，
 * 通过 SurfaceRegistry 统一驱动所有声明了环境能力的表面材质。
 *
 * - 湿润 / 积雪 / 霜冻 / 凝露来自 HydrologySystem 的面积统计；
 * - 季节色来自太阳黄经所决定的季节（南北半球相反）与气候的季节强度；
 * - 视觉平滑使用现实时间步长，不改变物理水文状态，保证画面过渡柔和。
 */

const SEASON_LOOKS = {
  spring: { color: 0x9fbe7c, amount: 0.36 },
  summer: { color: 0x7f9d77, amount: 0.1 },
  autumn: { color: 0xc79349, amount: 0.64 },
  winter: { color: 0x9b9588, amount: 0.5 },
};

const damp = (current, target, lambda, dt) => target + (current - target) * Math.exp(-lambda * dt);

export class SurfaceResponse {
  constructor({ surfaces = new SurfaceRegistry() } = {}) {
    this.surfaces = surfaces;
    this.visual = { wetness: 0, snow: 0, frost: 0, dew: 0, season: 0 };
    this.seasonColor = new THREE.Color(SEASON_LOOKS.spring.color);
    this.targetSeasonColor = new THREE.Color(SEASON_LOOKS.spring.color);
    this.target = { wetness: 0, snow: 0, frost: 0, dew: 0, seasonAmount: 0, seasonColor: new THREE.Color() };
    this.lastSeasonKey = "";
  }

  computeSeasonTarget(seasonId, seasonalStrength = 0.7) {
    const look = SEASON_LOOKS[seasonId] ?? SEASON_LOOKS.summer;
    const factor = Math.min(1.1, Math.max(0.12, seasonalStrength * 1.15));
    this.targetSeasonColor.setHex(look.color);
    this.target.seasonColor.copy(this.targetSeasonColor);
    this.target.seasonAmount = look.amount * factor;
    return this.target;
  }

  /** 每帧调用：把水文统计与季节信息平滑写入材质 uniform。 */
  update(dt, { hydrology = null, seasonId = "summer", seasonalStrength = 0.7 } = {}) {
    const realDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.1);
    const h = hydrology ?? {};
    const target = this.computeSeasonTarget(seasonId, seasonalStrength);

    const wetness = Math.min(1, Math.max(0, h.surfaceWetness ?? 0));
    const snow = Math.min(1, Math.max(0, h.snowCoverage ?? 0));
    const frost = Math.min(1, Math.max(0, h.frostCoverage ?? 0));
    const dew = Math.min(1, Math.max(0, h.dewCoverage ?? 0));

    const alpha = 1 - Math.exp(-2.6 * realDt);
    const v = this.visual;
    v.wetness += (wetness - v.wetness) * alpha;
    v.snow += (snow - v.snow) * (1 - Math.exp(-1.8 * realDt));
    v.frost += (frost - v.frost) * alpha;
    v.dew += (dew - v.dew) * alpha;
    v.season += (target.seasonAmount - v.season) * (1 - Math.exp(-0.9 * realDt));
    this.seasonColor.lerp(target.seasonColor, Math.max(alpha, 1 - Math.exp(-0.9 * realDt)));

    this.surfaces.setEffects({
      wetness: v.wetness,
      snow: v.snow,
      frost: v.frost,
      dew: v.dew,
      season: v.season,
      seasonColor: this.seasonColor,
    });
    return { ...v, seasonColor: `#${this.seasonColor.getHexString()}` };
  }

  /** 时间跳转 / 初始化时立即对齐目标状态。 */
  snap({ hydrology = null, seasonId = "summer", seasonalStrength = 0.7 } = {}) {
    const h = hydrology ?? {};
    const target = this.computeSeasonTarget(seasonId, seasonalStrength);
    const v = this.visual;
    v.wetness = Math.min(1, Math.max(0, h.surfaceWetness ?? 0));
    v.snow = Math.min(1, Math.max(0, h.snowCoverage ?? 0));
    v.frost = Math.min(1, Math.max(0, h.frostCoverage ?? 0));
    v.dew = Math.min(1, Math.max(0, h.dewCoverage ?? 0));
    v.season = target.seasonAmount;
    this.seasonColor.copy(target.seasonColor);
    this.surfaces.setEffects({
      wetness: v.wetness,
      snow: v.snow,
      frost: v.frost,
      dew: v.dew,
      season: v.season,
      seasonColor: this.seasonColor,
    });
    return { ...v, seasonColor: `#${this.seasonColor.getHexString()}` };
  }

  getState() {
    return {
      visual: { ...this.visual, seasonColor: `#${this.seasonColor.getHexString()}` },
      surfaces: this.surfaces.getStats(),
    };
  }
}
