/**
 * 全局场景配置：渲染、相机、默认地理 / 时间 / 手动光照参数。
 *
 * 环境几何与气象状态由 EnvironmentManager 统一维护，本文件只提供初始默认值与取值范围。
 *
 * 角度约定（新）：
 * - 世界坐标 Y 向上，真北 = -Z，真东 = +X。
 * - 天文方位角、气候风向、景观朝向均以真北为 0°，顺时针增加（0 北 / 90 东 / 180 南 / 270 西）。
 * - lighting.azimuth（仅手动覆盖模式）沿用旧约定：从 +X 起朝 +Z，内部加 90° 换算。
 */

/** 固定模拟步长（模拟秒）：气象与水文模型按此步长推进，与渲染帧率无关。 */
export const FIXED_SIM_STEP = 1;

/** 默认地理：天津（39.12°N, 117.20°E），景观正面朝南（180°）。 */
export const GEOGRAPHY_DEFAULT = {
  latitude: 39.12,
  longitude: 117.2,
  elevation: 10,
  orientation: 180,
  timezone: "Asia/Shanghai",
  terrainSlope: 0,
  terrainAspect: 180,
  surfaceType: "grass",
  climateId: "temperateMonsoon",
  climateOverrides: { annualMean: 12.6, seasonalAmplitude: 14.6 },
  cityId: "tianjin",
  cityName: "天津",
  region: "中国 · 华北",
  seed: 20260101,
};

/** 默认模拟时间：2027-01-01 08:00（Asia/Shanghai），1× 倍速运行。 */
export const TIME_DEFAULT = {
  dateTime: "2027-01-01T08:00:00",
  speed: 1,
  paused: false,
  realTimeSync: false,
};

export const SCENE_CONFIG = {
  defaultLandscape: "cottage",
  render: {
    pixelRatioCap: 2,
    antialias: true,
    toneMapping: "Neutral",
    toneMappingExposure: 1.0,
    shadowMapSize: 2048,
    shadowBlurRadius: 3,
  },
  camera: {
    /** 默认 45° 等距俯视：视线方向 (1, 1, 1) */
    direction: [1, 1, 1],
    minPolarAngle: 0.68,
    maxPolarAngle: 1.18,
    minZoom: 1,
    maxZoom: 3.4,
    autoRotateSpeed: 0.75,
    /** 正交视锥相对投影轮廓的留白系数 */
    fitMarginWidth: 1.07,
    fitMarginHeight: 1.14,
    /** 正交相机与轨道中心距离 = max(16, 包围球半径 × 2.4)（仅影响裁剪面，不影响正交比例） */
    distanceFactor: 2.4,
    minDistance: 16,
    resetDuration: 850,
    autoRotateResumeDelay: 2600,
  },
};

/** 默认环境状态（与提示词第九节一致，数值均在 ENVIRONMENT_LIMITS 内）。 */
export const ENVIRONMENT_DEFAULT = {
  lighting: {
    mode: "sun",
    preset: "afternoon",
    intensity: 1.5,
    elevation: 45,
    azimuth: 120,
    temperature: 5600,
    shadowIntensity: 0.86,
  },
  wind: {
    enabled: true,
    speed: 0.3,
    direction: 45,
    gust: 0.1,
  },
  rain: {
    enabled: false,
    intensity: 0.5,
    wetness: 0,
  },
  snow: {
    enabled: false,
    intensity: 0.5,
    accumulation: 0,
    flakeSize: 1,
    fallSpeed: 1,
  },
  frost: {
    enabled: false,
    intensity: 0.3,
  },
};

/** 各参数的取值范围（闭区间 [min, max]）。 */
export const ENVIRONMENT_LIMITS = {
  lighting: {
    intensity: [0.3, 3.0],
    elevation: [8, 85],
    azimuth: [0, 360],
    temperature: [2500, 10000],
    shadowIntensity: [0, 1],
  },
  wind: {
    speed: [0, 1],
    direction: [0, 360],
    gust: [0, 1],
  },
  rain: {
    intensity: [0, 1],
    wetness: [0, 1],
  },
  snow: {
    intensity: [0, 1],
    accumulation: [0, 1],
    flakeSize: [0.5, 1.6],
    fallSpeed: [0.4, 1.8],
  },
  frost: {
    intensity: [0, 1],
  },
};

export const LIGHTING_MODES = {
  sun: { id: "sun", label: "日光" },
  moon: { id: "moon", label: "月光" },
};
