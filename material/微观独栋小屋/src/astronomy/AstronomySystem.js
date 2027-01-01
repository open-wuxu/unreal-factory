import { computeSunPosition, formatHours, solarParams } from "./SunCalculator.js";
import { computeMoonPosition } from "./MoonCalculator.js";
import { getSolarTermInfo } from "../time/SolarTermSystem.js";

/**
 * 天文系统：根据地理坐标、时区与模拟时刻统一计算太阳、月亮、昼夜阶段与节气。
 * 所有结果写入 astronomy 状态快照，光照系统只消费该状态，不再自行重复计算。
 */
export class AstronomySystem {
  constructor() {
    this.state = null;
    this.lastKey = "";
  }

  /**
   * 每帧 / 时间跳转后调用。
   * @param {number} epochMs UTC 毫秒
   * @param {{latitude:number, longitude:number, timezone:string}} geography
   */
  update(epochMs, geography) {
    const { latitude, longitude, timezone } = geography;
    const sun = computeSunPosition(epochMs, latitude, longitude, timezone);
    const moon = computeMoonPosition(epochMs, latitude, longitude, timezone);
    const term = getSolarTermInfo(epochMs, latitude);

    this.state = {
      epochMs,
      latitude,
      longitude,
      timezone,
      sun,
      moon,
      term,
      // 扁平字段（与统一环境状态示例一致）
      sunAltitude: sun.altitude,
      sunAzimuth: sun.azimuth,
      moonAltitude: moon.altitude,
      moonAzimuth: moon.azimuth,
      moonPhase: moon.phase,
      moonIllumination: moon.illumination,
      moonPhaseName: moon.phaseName,
      daylightHours: sun.daylightHours,
      sunrise: sun.sunrise,
      sunset: sun.sunset,
      sunriseEpoch: sun.sunriseEpoch,
      sunsetEpoch: sun.sunsetEpoch,
      noonAltitude: sun.noonAltitude,
      polarDay: sun.polarDay,
      polarNight: sun.polarNight,
      dayPhase: sun.dayPhase,
      dayPhaseId: sun.dayPhaseId,
      solarTime: sun.solarTime,
      hourAngle: sun.hourAngle,
      solarTerm: term.current.name,
      solarTermIndex: term.current.index,
      seasonId: term.seasonId,
      seasonLabel: term.seasonLabel,
      hemisphere: term.hemisphere,
      moonrise: moon.moonrise,
      moonset: moon.moonset,
      twilight: sun.twilight,
    };
    return this.state;
  }

  getState() {
    return this.state;
  }

  /** 生成指定本地日期（当地 00:00 起 24 小时）的太阳轨迹采样，用于可视化。 */
  static sampleDayPath(epochMs, geography, dayStartEpoch, stepMinutes = 15) {
    const { latitude, longitude, timezone } = geography;
    const samples = [];
    const count = Math.round((24 * 60) / stepMinutes);
    for (let i = 0; i <= count; i++) {
      const t = dayStartEpoch + i * stepMinutes * 60000;
      const sun = computeSunPosition(t, latitude, longitude, timezone);
      samples.push({
        epoch: t,
        localHour: (i * stepMinutes) / 60,
        altitude: sun.altitude,
        azimuth: sun.azimuth,
      });
    }
    return samples;
  }

  /** 把小时数格式化为 HH:MM（供 UI / 调试复用）。 */
  static formatHours(hours) {
    return formatHours(hours);
  }

  /** 仅计算太阳参数（供水文等固定步长模块轻量调用）。 */
  static sunOnly(epochMs, latitude, longitude, timezone) {
    return computeSunPosition(epochMs, latitude, longitude, timezone);
  }

  static solarParams = solarParams;
}
