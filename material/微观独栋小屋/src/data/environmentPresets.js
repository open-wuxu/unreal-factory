import { ALL_CITY_PRESETS } from "./cityPresets.js";
import { buildWeatherPresetPatch } from "./weatherPresets.js";

/**
 * 典型场景预设：只组合“地理 + 时间”，不绑定天气效果。
 * 天气条件由 weatherPresets.js 单独配置（可自由叠加在任意场景上）。
 */
export const SCENARIO_PRESETS = {
  tianjinSummerNoon: {
    id: "tianjinSummerNoon",
    label: "天津 · 夏至 · 正午",
    description: "北半球夏至正午，太阳高度接近一年中最高",
    cityId: "tianjin",
    dateTime: "2027-06-22T12:00:00",
  },
  tianjinWinterMorning: {
    id: "tianjinWinterMorning",
    label: "天津 · 冬至 · 清晨",
    description: "冬至日出不久，低角度暖阳与长影",
    cityId: "tianjin",
    dateTime: "2027-12-23T07:40:00",
  },
  tokyoEquinoxSunset: {
    id: "tokyoEquinoxSunset",
    label: "东京 · 春分 · 日落",
    description: "春分时太阳从正西附近落下",
    cityId: "tokyo",
    dateTime: "2027-03-21T17:55:00",
  },
  hainanSummerAfternoon: {
    id: "hainanSummerAfternoon",
    label: "海南 · 大暑 · 午后",
    description: "低纬度高太阳高度角，白昼长",
    cityId: "hainan",
    dateTime: "2027-07-23T15:00:00",
  },
  harbinWinterNight: {
    id: "harbinWinterNight",
    label: "哈尔滨 · 大雪 · 深夜",
    description: "高纬度冬夜，长夜与寒冷气候背景",
    cityId: "harbin",
    dateTime: "2027-12-07T23:00:00",
  },
  lhasaAutumnDusk: {
    id: "lhasaAutumnDusk",
    label: "拉萨 · 秋分 · 黄昏",
    description: "高原强日照与稀薄大气，昼夜温差大",
    cityId: "lhasa",
    dateTime: "2027-09-23T20:00:00",
  },
  singaporeSummerAfternoon: {
    id: "singaporeSummerAfternoon",
    label: "新加坡 · 夏至 · 午后",
    description: "赤道附近，太阳近乎直射，昼长变化极小",
    cityId: "singapore",
    dateTime: "2027-06-22T15:00:00",
  },
  sydneyJanuaryMorning: {
    id: "sydneyJanuaryMorning",
    label: "悉尼 · 一月 · 清晨",
    description: "南半球盛夏清晨，与北半球季节相反",
    cityId: "sydney",
    dateTime: "2027-01-15T07:00:00",
  },
};

export const SCENARIO_PRESET_LIST = Object.values(SCENARIO_PRESETS).map(
  ({ id, label, description }) => ({ id, label, description }),
);

/**
 * 典型环境过程演示：按现实秒数推进的轻量演示脚本。
 * steps[].at 为演示开始后的现实秒数；actions 由 EnvironmentManager 执行。
 * 时间倍速与天气只属于演示本身，不绑定到任何城市预设。
 */
export const PROCESS_PRESETS = {
  dayNight: {
    id: "dayNight",
    label: "从清晨到深夜",
    description: "3600× 倍速观察太阳高度、天空与室内灯光的完整昼夜变化",
    speed: 3600,
    steps: [
      {
        at: 0,
        actions: [
          { type: "geography", patch: { latitude: 39.12, longitude: 117.2, elevation: 10, timezone: "Asia/Shanghai", climateId: "temperateMonsoon", cityId: "tianjin", cityName: "天津" } },
          { type: "datetime", value: "2027-06-21T04:30:00" },
          { type: "weather", patch: buildWeatherPresetPatch("clear") },
          { type: "autoplay", speed: 3600, paused: false },
        ],
      },
    ],
  },
  clearToRain: {
    id: "clearToRain",
    label: "从晴朗到降雨",
    description: "云量增加、降雨增强，随后转晴并缓慢蒸发",
    speed: 60,
    steps: [
      {
        at: 0,
        actions: [
          { type: "datetime", value: "2027-06-21T14:00:00" },
          { type: "weather", patch: { temperature: 27, humidity: 55, cloudCover: 10, precipitation: 0, precipitationType: "auto", windSpeed: 2, windDirection: 60, gust: 0.1, visibility: 25 } },
          { type: "autoplay", speed: 60, paused: false },
        ],
      },
      {
        at: 3,
        actions: [{ type: "weather", patch: { cloudCover: 70, humidity: 72, windSpeed: 3.5, windDirection: 110, visibility: 16 } }],
      },
      {
        at: 7,
        actions: [{ type: "weather", patch: { cloudCover: 92, humidity: 88, precipitation: 2.5, precipitationType: "rain", visibility: 7 } }],
      },
      {
        at: 14,
        actions: [{ type: "weather", patch: { cloudCover: 100, humidity: 96, precipitation: 14, precipitationType: "rain", windSpeed: 5.5, gust: 0.45, visibility: 3.5 } }],
      },
      {
        at: 30,
        actions: [{ type: "weather", patch: { precipitation: 0, humidity: 84, cloudCover: 70, visibility: 10 } }],
      },
      {
        at: 38,
        actions: [{ type: "weather", patch: { cloudCover: 25, humidity: 62, visibility: 22 } }],
      },
    ],
  },
  rainToClear: {
    id: "rainToClear",
    label: "从降雨到雨后放晴",
    description: "强降雨后雨停，积水与湿润度逐渐消退",
    speed: 60,
    steps: [
      {
        at: 0,
        actions: [
          { type: "datetime", value: "2027-06-21T15:00:00" },
          { type: "weather", patch: buildWeatherPresetPatch("rain") },
          { type: "autoplay", speed: 60, paused: false },
        ],
      },
      {
        at: 12,
        actions: [{ type: "weather", patch: { precipitation: 0, cloudCover: 55, humidity: 78, visibility: 14 } }],
      },
      {
        at: 20,
        actions: [{ type: "weather", patch: { cloudCover: 20, humidity: 58, visibility: 24 } }],
      },
    ],
  },
  snowToMelt: {
    id: "snowToMelt",
    label: "从降雪到积雪融化",
    description: "降雪逐渐形成积雪，升温后融雪进入地表水文",
    speed: 3600,
    steps: [
      {
        at: 0,
        actions: [
          { type: "datetime", value: "2027-01-15T08:00:00" },
          { type: "weather", patch: { temperature: -5, humidity: 88, cloudCover: 95, precipitation: 6, precipitationType: "snow", windSpeed: 2.5, windDirection: 30, gust: 0.2, visibility: 2.5 } },
          { type: "autoplay", speed: 3600, paused: false },
        ],
      },
      {
        at: 6,
        actions: [{ type: "weather", patch: { precipitation: 0, temperature: -4, cloudCover: 80 } }],
      },
      {
        at: 10,
        actions: [{ type: "weather", patch: { temperature: 4, humidity: 68, cloudCover: 40, visibility: 18 } }],
      },
      {
        at: 24,
        actions: [{ type: "weather", patch: { temperature: 8, cloudCover: 25, humidity: 55 } }],
      },
    ],
  },
  nightFrost: {
    id: "nightFrost",
    label: "从夜间降温到清晨结霜",
    description: "晴夜辐射降温，水汽在低温表面凝华成薄霜",
    speed: 3600,
    steps: [
      {
        at: 0,
        actions: [
          { type: "datetime", value: "2027-01-15T22:00:00" },
          { type: "weather", patch: { temperature: 4, humidity: 76, cloudCover: 12, precipitation: 0, precipitationType: "auto", windSpeed: 1.0, windDirection: 20, gust: 0.05, visibility: 22 } },
          { type: "autoplay", speed: 3600, paused: false },
        ],
      },
      {
        at: 3,
        actions: [{ type: "weather", patch: { temperature: 0.5, humidity: 84 } }],
      },
      {
        at: 6,
        actions: [{ type: "weather", patch: { temperature: -4, humidity: 90 } }],
      },
      {
        at: 10,
        actions: [{ type: "weather", patch: { temperature: -2, humidity: 86, cloudCover: 18 } }],
      },
    ],
  },
  equinoxToSolstice: {
    id: "equinoxToSolstice",
    label: "从春分到冬至的日照变化",
    description: "依次跳到春分、夏至、秋分、冬至正午，比较太阳高度与昼长",
    speed: 1,
    steps: [
      {
        at: 0,
        actions: [
          { type: "city", cityId: "tianjin" },
          { type: "datetime", value: "2027-03-21T12:00:00" },
          { type: "autoplay", speed: 1, paused: true },
        ],
      },
      {
        at: 5,
        actions: [{ type: "datetime", value: "2027-06-22T12:00:00" }],
      },
      {
        at: 10,
        actions: [{ type: "datetime", value: "2027-09-24T12:00:00" }],
      },
      {
        at: 15,
        actions: [{ type: "datetime", value: "2027-12-22T12:00:00" }],
      },
    ],
  },
};

export const PROCESS_PRESET_LIST = Object.values(PROCESS_PRESETS).map(
  ({ id, label, description }) => ({ id, label, description }),
);

export function getCityPreset(id) {
  return ALL_CITY_PRESETS[id] ?? null;
}
