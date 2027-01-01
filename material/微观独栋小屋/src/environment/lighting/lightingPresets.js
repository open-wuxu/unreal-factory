import * as THREE from "three";

/**
 * 光照预设：仅包含光照参数，不涉及任何景观模型。
 *
 * - directionalIntensity：config.lighting.intensity = 1.5 时的基准方向光强度
 * - temperature：色温（K）；再按 colorTint / tintMix 叠加预设色调（例如月光冷蓝）
 * - interiorLevel：建筑内部灯光目标强度（0~1），由景观统一接口 setInteriorLightLevel 应用
 */

export const LIGHTING_PRESETS = {
  sun: {
    morning: {
      id: "morning",
      label: "清晨",
      elevation: 26,
      azimuth: 70,
      directionalIntensity: 2.35,
      temperature: 4300,
      colorTint: 0xffe2c4,
      tintMix: 0.22,
      hemiSky: 0xfff1df,
      hemiGround: 0xbcae99,
      hemiIntensity: 1.2,
      background: 0xebe6dc,
      exposure: 1.0,
      interiorLevel: 0.2,
      shadowIntensity: 0.82,
    },
    afternoon: {
      id: "afternoon",
      label: "正午",
      elevation: 45,
      azimuth: 120,
      directionalIntensity: 2.7,
      temperature: 5600,
      colorTint: 0xfff1dc,
      tintMix: 0.1,
      hemiSky: 0xfff7ea,
      hemiGround: 0xb6a88f,
      hemiIntensity: 1.25,
      background: 0xece7dc,
      exposure: 1.0,
      interiorLevel: 0.05,
      shadowIntensity: 0.86,
    },
    dusk: {
      id: "dusk",
      label: "黄昏",
      elevation: 16,
      azimuth: 150,
      directionalIntensity: 2.65,
      temperature: 3000,
      colorTint: 0xffb074,
      tintMix: 0.28,
      hemiSky: 0xffd9b8,
      hemiGround: 0x8f7868,
      hemiIntensity: 1.05,
      background: 0xe8d4be,
      exposure: 1.02,
      interiorLevel: 0.55,
      shadowIntensity: 0.78,
    },
  },
  moon: {
    night: {
      id: "night",
      label: "月夜",
      elevation: 40,
      azimuth: 230,
      directionalIntensity: 0.72,
      temperature: 9000,
      colorTint: 0x8fa9ff,
      tintMix: 0.55,
      hemiSky: 0x8fa4cc,
      hemiGround: 0x343b4f,
      hemiIntensity: 0.78,
      background: 0x2b3142,
      exposure: 1.14,
      interiorLevel: 1.0,
      shadowIntensity: 0.7,
    },
  },
};

export function resolveLightingPreset(mode, presetId) {
  const bank = LIGHTING_PRESETS[mode] ?? LIGHTING_PRESETS.sun;
  return bank[presetId] ?? (mode === "moon" ? LIGHTING_PRESETS.moon.night : LIGHTING_PRESETS.sun.afternoon);
}

/** 列出某一模式下的预设（供控制面板生成按钮）。 */
export function listPresetsForMode(mode) {
  const bank = LIGHTING_PRESETS[mode] ?? LIGHTING_PRESETS.sun;
  return Object.values(bank).map(({ id, label }) => ({ id, label }));
}

/** 根据预设 id 反查所属模式。 */
export function findModeForPreset(presetId) {
  if (LIGHTING_PRESETS.moon[presetId]) return "moon";
  if (LIGHTING_PRESETS.sun[presetId]) return "sun";
  return null;
}

/** 根据默认配置（给定模式 / 预设）生成写入 environment.lighting 的完整参数。 */
export function lightingConfigFromPreset(mode, presetId, intensity = 1.5) {
  const preset = resolveLightingPreset(mode, presetId);
  const resolvedMode = LIGHTING_PRESETS.moon[preset.id] ? "moon" : "sun";
  return {
    mode: resolvedMode,
    preset: preset.id,
    intensity,
    elevation: preset.elevation,
    azimuth: preset.azimuth,
    temperature: preset.temperature,
    shadowIntensity: preset.shadowIntensity,
  };
}

/** 黑体色温近似（Tanner Helland 拟合），返回线性工作色彩空间下的 THREE.Color。 */
export function kelvinToColor(kelvin) {
  const t = Math.min(40000, Math.max(1000, kelvin)) / 100;
  let r;
  let g;
  let b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const clamp = (v) => Math.min(255, Math.max(0, v)) / 255;
  return new THREE.Color().setRGB(clamp(r), clamp(g), clamp(b), THREE.SRGBColorSpace);
}
