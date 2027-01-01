/**
 * 轻量级区域气候模型参数表（可解释的近似模型，不是真实气象观测）。
 *
 * 字段说明：
 * - annualMean：参考海拔处的年平均气温（°C）
 * - seasonalAmplitude：季节振幅（°C），北半球约 7 月下旬最暖
 * - diurnalRange：平均昼夜温差（°C）
 * - humidityBase：基准相对湿度（%），humiditySeasonal：夏季相对湿度增量（%）
 * - cloudBase：基准云量（%）
 * - windBase：基准风速（m/s）
 * - precipMonthly：12 个月降水相对权重（1 月…12 月，北半球）
 * - flipSeasons：南半球是否把月份相位平移半年
 * - referenceElevation：该气候型所对应的参考海拔（米），海拔每升高 1000 m 降温 6.5°C
 * - seasonalStrength：植被季节变化强度（0~1）
 * - snowFactor：降雪/积雪倾向修正
 */
export const CLIMATE_PROFILES = {
  temperateContinental: {
    id: "temperateContinental",
    name: "温带大陆性气候",
    annualMean: 8.0,
    seasonalAmplitude: 16.0,
    diurnalRange: 12.0,
    humidityBase: 52,
    humiditySeasonal: 8,
    cloudBase: 34,
    windBase: 3.0,
    precipMonthly: [0.4, 0.4, 0.6, 0.8, 1.0, 1.4, 2.0, 1.8, 1.1, 0.7, 0.5, 0.4],
    flipSeasons: true,
    referenceElevation: 0,
    seasonalStrength: 0.9,
    snowFactor: 1.0,
  },
  temperateMonsoon: {
    id: "temperateMonsoon",
    name: "温带季风气候",
    annualMean: 11.5,
    seasonalAmplitude: 14.0,
    diurnalRange: 10.0,
    humidityBase: 58,
    humiditySeasonal: 12,
    cloudBase: 38,
    windBase: 2.8,
    precipMonthly: [0.2, 0.25, 0.4, 0.7, 1.2, 1.8, 2.4, 2.2, 1.2, 0.5, 0.3, 0.2],
    flipSeasons: true,
    referenceElevation: 0,
    seasonalStrength: 0.85,
    snowFactor: 0.9,
  },
  subtropicalMonsoon: {
    id: "subtropicalMonsoon",
    name: "亚热带季风气候",
    annualMean: 17.5,
    seasonalAmplitude: 11.0,
    diurnalRange: 8.0,
    humidityBase: 70,
    humiditySeasonal: 8,
    cloudBase: 48,
    windBase: 2.4,
    precipMonthly: [0.5, 0.7, 1.1, 1.4, 1.8, 2.2, 2.0, 1.8, 1.2, 0.7, 0.5, 0.4],
    flipSeasons: true,
    referenceElevation: 0,
    seasonalStrength: 0.65,
    snowFactor: 0.35,
  },
  tropical: {
    id: "tropical",
    name: "热带气候",
    annualMean: 27.0,
    seasonalAmplitude: 1.8,
    diurnalRange: 7.0,
    humidityBase: 80,
    humiditySeasonal: 2,
    cloudBase: 52,
    windBase: 2.2,
    precipMonthly: [1.4, 1.2, 1.5, 1.8, 1.9, 1.7, 1.5, 1.5, 1.6, 1.8, 2.0, 1.7],
    flipSeasons: false,
    referenceElevation: 0,
    seasonalStrength: 0.12,
    snowFactor: 0,
  },
  plateau: {
    id: "plateau",
    name: "高原气候",
    annualMean: 7.0,
    seasonalAmplitude: 8.5,
    diurnalRange: 15.0,
    humidityBase: 42,
    humiditySeasonal: 12,
    cloudBase: 28,
    windBase: 3.2,
    precipMonthly: [0.1, 0.15, 0.3, 0.5, 0.9, 1.6, 2.2, 2.0, 1.1, 0.4, 0.15, 0.1],
    flipSeasons: true,
    referenceElevation: 3500,
    seasonalStrength: 0.55,
    snowFactor: 1.1,
  },
  mediterranean: {
    id: "mediterranean",
    name: "地中海气候",
    annualMean: 15.5,
    seasonalAmplitude: 9.0,
    diurnalRange: 10.0,
    humidityBase: 58,
    humiditySeasonal: -6,
    cloudBase: 30,
    windBase: 3.0,
    precipMonthly: [1.6, 1.3, 1.0, 0.7, 0.4, 0.2, 0.1, 0.15, 0.4, 0.9, 1.3, 1.6],
    flipSeasons: true,
    referenceElevation: 0,
    seasonalStrength: 0.6,
    snowFactor: 0.3,
  },
  polar: {
    id: "polar",
    name: "寒带气候",
    annualMean: -4.0,
    seasonalAmplitude: 12.0,
    diurnalRange: 7.0,
    humidityBase: 68,
    humiditySeasonal: 4,
    cloudBase: 54,
    windBase: 3.8,
    precipMonthly: [0.7, 0.6, 0.6, 0.5, 0.5, 0.5, 0.6, 0.7, 0.8, 0.8, 0.8, 0.8],
    flipSeasons: true,
    referenceElevation: 0,
    seasonalStrength: 0.35,
    snowFactor: 1.4,
  },
  // 悉尼等温带海洋性城市可借用此档（通过城市气候覆盖微调）
  oceanic: {
    id: "oceanic",
    name: "温带海洋性气候",
    annualMean: 13.0,
    seasonalAmplitude: 7.0,
    diurnalRange: 8.0,
    humidityBase: 66,
    humiditySeasonal: 2,
    cloudBase: 50,
    windBase: 3.2,
    precipMonthly: [1.0, 0.9, 1.0, 0.9, 0.9, 0.8, 0.8, 0.8, 0.8, 1.0, 1.0, 1.0],
    flipSeasons: true,
    referenceElevation: 0,
    seasonalStrength: 0.55,
    snowFactor: 0.35,
  },
};

export const CLIMATE_PROFILE_LIST = Object.values(CLIMATE_PROFILES).map((p) => ({
  id: p.id,
  name: p.name,
}));

export function resolveClimateProfile(climateId, overrides = {}) {
  const base = CLIMATE_PROFILES[climateId] ?? CLIMATE_PROFILES.temperateMonsoon;
  return { ...base, ...overrides, precipMonthly: overrides.precipMonthly ?? base.precipMonthly };
}
