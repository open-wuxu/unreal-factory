import { ENVIRONMENT_DEFAULT } from "../../config/sceneConfig.js";

/**
 * 环境预设：只负责组合光照与天气参数，不包含任何具体景观模型。
 * 应用预设时整体替换 environment 配置，各系统会从当前状态平滑过渡到新参数。
 */
export const ENVIRONMENT_PRESETS = {
  summerAfternoon: {
    id: "summerAfternoon",
    label: "夏日午后",
    description: "晴朗通透，微风轻拂",
    config: {
      lighting: {
        mode: "sun",
        preset: "afternoon",
        intensity: 1.5,
        elevation: 45,
        azimuth: 120,
        temperature: 5800,
        shadowIntensity: 0.86,
      },
      wind: { enabled: true, speed: 0.2, direction: 45, gust: 0.06 },
      rain: { enabled: false, intensity: 0.5, wetness: 0 },
      snow: { enabled: false, intensity: 0.5, accumulation: 0 },
      frost: { enabled: false, intensity: 0.3 },
    },
  },
  springDrizzle: {
    id: "springDrizzle",
    label: "春日细雨",
    description: "晨光微暖，细雨绵绵",
    config: {
      lighting: {
        mode: "sun",
        preset: "morning",
        intensity: 1.25,
        elevation: 42,
        azimuth: 110,
        temperature: 5200,
        shadowIntensity: 0.62,
      },
      wind: { enabled: true, speed: 0.38, direction: 130, gust: 0.14 },
      rain: { enabled: true, intensity: 0.38, wetness: 0 },
      snow: { enabled: false, intensity: 0.5, accumulation: 0 },
      frost: { enabled: false, intensity: 0.3 },
    },
  },
  autumnDusk: {
    id: "autumnDusk",
    label: "秋日黄昏",
    description: "金色斜阳，落叶随风",
    config: {
      lighting: {
        mode: "sun",
        preset: "dusk",
        intensity: 1.5,
        elevation: 16,
        azimuth: 150,
        temperature: 3000,
        shadowIntensity: 0.78,
      },
      wind: { enabled: true, speed: 0.45, direction: 65, gust: 0.28 },
      rain: { enabled: false, intensity: 0.5, wetness: 0 },
      snow: { enabled: false, intensity: 0.5, accumulation: 0 },
      frost: { enabled: false, intensity: 0.3 },
    },
  },
  winterFrost: {
    id: "winterFrost",
    label: "冬日晨霜",
    description: "清冷晨光，薄霜覆地",
    config: {
      lighting: {
        mode: "sun",
        preset: "morning",
        intensity: 1.3,
        elevation: 24,
        azimuth: 75,
        temperature: 5000,
        shadowIntensity: 0.8,
      },
      wind: { enabled: true, speed: 0.15, direction: 30, gust: 0.05 },
      rain: { enabled: false, intensity: 0.5, wetness: 0 },
      snow: { enabled: false, intensity: 0.5, accumulation: 0 },
      frost: { enabled: true, intensity: 0.55 },
    },
  },
  moonSnow: {
    id: "moonSnow",
    label: "月夜飘雪",
    description: "冷月当空，雪花轻舞",
    config: {
      lighting: {
        mode: "moon",
        preset: "night",
        intensity: 1.5,
        elevation: 40,
        azimuth: 230,
        temperature: 9000,
        shadowIntensity: 0.7,
      },
      wind: { enabled: true, speed: 0.28, direction: 110, gust: 0.12 },
      rain: { enabled: false, intensity: 0.5, wetness: 0 },
      snow: { enabled: true, intensity: 0.62, accumulation: 0.65 },
      frost: { enabled: false, intensity: 0.3 },
    },
  },
  stormNight: {
    id: "stormNight",
    label: "深夜风雨",
    description: "月隐风急，大雨倾盆",
    config: {
      lighting: {
        mode: "moon",
        preset: "night",
        intensity: 1.55,
        elevation: 34,
        azimuth: 250,
        temperature: 9600,
        shadowIntensity: 0.7,
      },
      wind: { enabled: true, speed: 0.78, direction: 140, gust: 0.45 },
      rain: { enabled: true, intensity: 0.85, wetness: 0 },
      snow: { enabled: false, intensity: 0.5, accumulation: 0 },
      frost: { enabled: false, intensity: 0.3 },
    },
  },
};

export const ENVIRONMENT_PRESET_LIST = Object.values(ENVIRONMENT_PRESETS).map(
  ({ id, label, description }) => ({ id, label, description }),
);

function mergeDeep(target, patch) {
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (value && typeof value === "object" && !Array.isArray(value) && target[key] && typeof target[key] === "object") {
      mergeDeep(target[key], value);
    } else {
      target[key] = Array.isArray(value) ? [...value] : value;
    }
  }
  return target;
}

export function buildPresetConfig(presetId) {
  const preset = ENVIRONMENT_PRESETS[presetId];
  if (!preset) throw new Error(`未知的环境预设：${presetId}`);
  return JSON.parse(JSON.stringify(mergeDeep(JSON.parse(JSON.stringify(ENVIRONMENT_DEFAULT)), preset.config)));
}
