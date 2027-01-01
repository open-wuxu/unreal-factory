/**
 * 全局场景配置：渲染、相机与默认环境状态。
 *
 * 环境配置（environment）是所有光照 / 天气效果的唯一输入，
 * 运行时通过 EnvironmentManager 修改并平滑过渡，无需重建景观。
 *
 * 角度约定：
 * - lighting.azimuth：光源水平方位角（度），从 +X 轴起朝 +Z 方向计量，0~360。
 * - wind.direction：风水平来向（度），与方位角同一约定，0~360。
 */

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
