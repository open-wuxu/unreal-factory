import {
  CLIMATE_PROFILES,
  CLIMATE_PROFILE_LIST,
  resolveClimateProfile,
} from "./ClimateProfiles.js";
import { getZonedParts, dateKeyFromParts, dayOfYearFromParts } from "../time/TimeSystem.js";
import { getSolarTermInfo } from "../time/SolarTermSystem.js";
import { clamp } from "../geography/CoordinateSystem.js";

const YEAR_DAYS = 365.2422;
const DAY_MS = 86400000;

/**
 * 轻量级气候系统：
 * - 根据气候区域参数、经纬度、海拔、季节与日期计算当日气候背景；
 * - 输出年平均气温、季节温度趋势、昼夜温差、湿度、降水季节权重、风速、云量；
 * - 仅提供“气候平均态”，具体逐日天气由 WeatherSystem 用确定性随机种子叠加。
 * - 不宣称依据经纬度获得真实实时天气。
 */
export class ClimateSystem {
  constructor() {
    this.overrides = new Map();
    this.current = null;
    this.lastKey = "";
    this.lastDayKey = "";
  }

  /** 通过配置覆盖某气候区的参数（可解释模型的显式入口）。 */
  setProfileOverrides(climateId, overrides = {}) {
    if (!CLIMATE_PROFILES[climateId]) return this;
    this.overrides.set(climateId, { ...(overrides ?? {}) });
    this.lastKey = "";
    return this;
  }

  clearProfileOverrides(climateId) {
    if (climateId) this.overrides.delete(climateId);
    else this.overrides.clear();
    this.lastKey = "";
    return this;
  }

  getProfile(climateId, geoOverrides = {}) {
    const runtime = this.overrides.get(climateId) ?? {};
    return resolveClimateProfile(climateId, { ...runtime, ...geoOverrides });
  }

  /**
   * 计算当前时刻对应的气候日背景（按日缓存；日期或地理参数变化时重算）。
   * @param {number} epochMs
   * @param {object} geography GeographySystem.getState()
   */
  evaluate(epochMs, geography) {
    const parts = getZonedParts(epochMs, geography.timezone);
    const dayKey = dateKeyFromParts(parts);
    const key = `${dayKey}|${geography.latitude.toFixed(3)}|${geography.longitude.toFixed(3)}|${geography.elevation}|${geography.climateId}|${JSON.stringify(geography.climateOverrides ?? {})}`;
    if (this.current && key === this.lastKey) return this.current;

    const profile = this.getProfile(geography.climateId, geography.climateOverrides);
    const dayOfYear = dayOfYearFromParts(parts);
    const south = geography.latitude < 0;
    const peakDoy = south ? 200 + YEAR_DAYS / 2 - YEAR_DAYS : 200;
    const seasonalFactor = Math.cos((2 * Math.PI * (dayOfYear - peakDoy)) / YEAR_DAYS);

    // 降水月份权重：南半球翻转季节相位（只对具有明显冬夏差异的气候型）
    const monthIndex =
      (parts.month - 1 + (south && profile.flipSeasons ? 6 : 0) + 12) % 12;
    const precipMonthly = profile.precipMonthly;
    const maxWeight = Math.max(...precipMonthly, 1e-6);
    const precipWeight = precipMonthly[monthIndex] ?? 1;
    const precipFactor = clamp(precipWeight / maxWeight, 0.05, 1);

    const elevationAdjustment =
      (-6.5 * (geography.elevation - (profile.referenceElevation ?? 0))) / 1000;
    const seasonalMean =
      profile.annualMean + profile.seasonalAmplitude * seasonalFactor + elevationAdjustment;
    const diurnalRange = profile.diurnalRange * (1 + 0.12 * seasonalFactor);
    const humidityBase = clamp(profile.humidityBase + profile.humiditySeasonal * seasonalFactor, 10, 100);
    const term = getSolarTermInfo(epochMs, geography.latitude);

    this.current = {
      dateKey: dayKey,
      month: parts.month,
      dayOfYear,
      hemisphere: south ? "south" : "north",
      seasonId: term.seasonId,
      seasonLabel: term.seasonLabel,
      profileId: profile.id,
      profileName: profile.name,
      annualMean: profile.annualMean + elevationAdjustment,
      seasonalAmplitude: profile.seasonalAmplitude,
      seasonalFactor,
      seasonalMean,
      dailyMean: seasonalMean,
      diurnalRange,
      humidityBase,
      cloudBase: profile.cloudBase,
      windBase: profile.windBase,
      precipFactor,
      precipWeight,
      precipMonthly,
      seasonalStrength: profile.seasonalStrength ?? 0.6,
      snowFactor: profile.snowFactor ?? 1,
      referenceElevation: profile.referenceElevation ?? 0,
      elevationAdjustment,
      lapseRate: 6.5,
      months: precipMonthly,
      units: {
        temperature: "°C",
        humidity: "%",
        windBase: "m/s",
        cloudBase: "%",
      },
    };
    this.lastKey = key;
    this.lastDayKey = dayKey;
    return this.current;
  }

  getState() {
    return this.current;
  }

  static listProfiles() {
    return CLIMATE_PROFILE_LIST;
  }
}
