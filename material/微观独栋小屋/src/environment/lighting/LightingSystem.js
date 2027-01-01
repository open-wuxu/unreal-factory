import * as THREE from "three";
import { ENVIRONMENT_LIMITS, SCENE_CONFIG } from "../../config/sceneConfig.js";
import { DEG2RAD, clamp, wrap360 } from "../../geography/CoordinateSystem.js";
import { kelvinToColor, resolveLightingPreset } from "./lightingPresets.js";

/**
 * 独立光照系统：负责全局方向光（日光 / 月光共用一盏灯）、半球环境光、背景色与建筑内部灯光等级。
 *
 * 两种输入模式：
 * - 自动（天文驱动）：读取 AstronomySystem 的太阳 / 月亮高度与方位、WeatherSystem 的云量 /
 *   降水 / 能见度，动态推导方向、强度、色温、天空与环境光、曝光与室内灯光。
 *   太阳位于地平线以下时不产生直接日光；月亮位于地平线以下时不产生直接月光。
 * - 手动覆盖：读取 environment.lighting 的传统预设（清晨 / 正午 / 黄昏 / 月夜）与滑块参数，
 *   便于艺术调试。手动方位角沿用“+X 起朝 +Z”的旧约定，内部换算到真北 0° 顺时针。
 *
 * 所有方位角输出统一为真北 0° 顺时针；方向向量按世界坐标 Y 向上、-Z 为北计算。
 */

const TIME_CONSTANT_MANUAL = 2.2;
const TIME_CONSTANT_AUTO = 3.4;

const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

const lerp = (a, b, t) => a + (b - a) * t;

const SKY_STOPS = [
  {
    alt: -90,
    background: 0x252b3a,
    hemiSky: 0x7f92bb,
    hemiGround: 0x2f3546,
    hemiIntensity: 0.62,
    tint: 0x8fa9ff,
    tintMix: 0.55,
    exposure: 1.14,
  },
  {
    alt: -18,
    background: 0x272d3d,
    hemiSky: 0x8093bc,
    hemiGround: 0x30374a,
    hemiIntensity: 0.64,
    tint: 0x8fa9ff,
    tintMix: 0.55,
    exposure: 1.13,
  },
  {
    alt: -6,
    background: 0x4a4d6b,
    hemiSky: 0x9a9ec4,
    hemiGround: 0x494657,
    hemiIntensity: 0.74,
    tint: 0xffb48a,
    tintMix: 0.32,
    exposure: 1.1,
  },
  {
    alt: -1,
    background: 0x9c8793,
    hemiSky: 0xd0a9a2,
    hemiGround: 0x6f6264,
    hemiIntensity: 0.88,
    tint: 0xffa06a,
    tintMix: 0.45,
    exposure: 1.05,
  },
  {
    alt: 3,
    background: 0xdbb896,
    hemiSky: 0xffd7b4,
    hemiGround: 0x9a8372,
    hemiIntensity: 1.0,
    tint: 0xff9d5c,
    tintMix: 0.5,
    exposure: 1.02,
  },
  {
    alt: 12,
    background: 0xe7d8c6,
    hemiSky: 0xffedd8,
    hemiGround: 0xb5a48f,
    hemiIntensity: 1.12,
    tint: 0xffd0a0,
    tintMix: 0.28,
    exposure: 1.0,
  },
  {
    alt: 30,
    background: 0xe9e7df,
    hemiSky: 0xf7f2e8,
    hemiGround: 0xbbae98,
    hemiIntensity: 1.2,
    tint: 0xfff1dc,
    tintMix: 0.1,
    exposure: 1.0,
  },
  {
    alt: 60,
    background: 0xe4ebef,
    hemiSky: 0xeef5ff,
    hemiGround: 0xc2b6a3,
    hemiIntensity: 1.26,
    tint: 0xfff6ea,
    tintMix: 0.05,
    exposure: 1.0,
  },
].map((s) => ({
  ...s,
  backgroundColor: new THREE.Color(s.background),
  hemiSkyColor: new THREE.Color(s.hemiSky),
  hemiGroundColor: new THREE.Color(s.hemiGround),
  tintColor: new THREE.Color(s.tint),
}));

const OVERCAST_BG = new THREE.Color(0xb8bcc0);
const FOG_BG = new THREE.Color(0xc8cdd1);
const OVERCAST_SKY = new THREE.Color(0xdfe3e7);
const MOON_TINT = new THREE.Color(0x8fa9ff);
const MOON_COLOR = new THREE.Color(0x9db4ff);

function sampleSkyStops(altitude) {
  const alt = clamp(altitude, -90, 90);
  let a = SKY_STOPS[0];
  let b = SKY_STOPS[SKY_STOPS.length - 1];
  for (let i = 0; i < SKY_STOPS.length - 1; i++) {
    if (alt >= SKY_STOPS[i].alt && alt <= SKY_STOPS[i + 1].alt) {
      a = SKY_STOPS[i];
      b = SKY_STOPS[i + 1];
      break;
    }
  }
  const span = Math.max(b.alt - a.alt, 1e-6);
  const t = clamp((alt - a.alt) / span, 0, 1);
  return {
    background: a.backgroundColor.clone().lerp(b.backgroundColor, t),
    hemiSky: a.hemiSkyColor.clone().lerp(b.hemiSkyColor, t),
    hemiGround: a.hemiGroundColor.clone().lerp(b.hemiGroundColor, t),
    hemiIntensity: lerp(a.hemiIntensity, b.hemiIntensity, t),
    tint: a.tintColor.clone().lerp(b.tintColor, t),
    tintMix: lerp(a.tintMix, b.tintMix, t),
    exposure: lerp(a.exposure, b.exposure, t),
  };
}

function sunTemperature(altitude) {
  // 近地平线偏暖，高高度接近 5800 K 日光
  const stops = [
    [-1, 1900],
    [2, 2400],
    [6, 3300],
    [12, 4300],
    [25, 5200],
    [45, 5800],
    [70, 5900],
  ];
  if (altitude <= stops[0][0]) return stops[0][1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (altitude <= stops[i + 1][0]) {
      const t = (altitude - stops[i][0]) / (stops[i + 1][0] - stops[i][0]);
      return lerp(stops[i][1], stops[i + 1][1], t);
    }
  }
  return stops[stops.length - 1][1];
}

export class LightingSystem {
  constructor({ scene, renderConfig = SCENE_CONFIG.render }) {
    this.scene = scene;
    this.renderConfig = renderConfig;

    this.sunLight = new THREE.DirectionalLight(0xfff1dc, 2.7);
    this.sunLight.name = "lighting-directional";
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(renderConfig.shadowMapSize, renderConfig.shadowMapSize);
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.shadow.radius = renderConfig.shadowBlurRadius;
    this.sunLight.shadow.intensity = 0.86;
    scene.add(this.sunLight, this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xfff7ea, 0xb6a88f, 1.25);
    this.hemiLight.name = "lighting-hemisphere";
    scene.add(this.hemiLight);

    scene.background = new THREE.Color(0xece7dc);

    this.lightTarget = new THREE.Vector3(0, 1.5, 0);
    this.shadowRadius = 9.5;
    this.lightDistance = 24;
    this.effective = null;
    this.target = null;
    this.lastMode = "auto";
  }

  /** 景观切换时重新计算光源注视点与阴影正交范围。 */
  setLandscapeBounds(bounds) {
    if (!bounds || bounds.isEmpty()) return;
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, 3);

    this.lightTarget.copy(center);
    this.shadowRadius = radius * 1.05;
    this.lightDistance = Math.max(18, radius * 2.3);

    this.sunLight.target.position.copy(center);
    this.sunLight.target.updateMatrixWorld();

    const shadowCam = this.sunLight.shadow.camera;
    shadowCam.left = -this.shadowRadius;
    shadowCam.right = this.shadowRadius;
    shadowCam.top = this.shadowRadius;
    shadowCam.bottom = -this.shadowRadius;
    shadowCam.near = 1;
    shadowCam.far = this.lightDistance + this.shadowRadius * 3.2;
    shadowCam.updateProjectionMatrix();
  }

  /** 立即对齐目标（时间跳转后调用，避免缓慢追赶）。 */
  sync() {
    this.effective = null;
    return this;
  }

  // ---------------- 手动覆盖模式 ----------------

  computeManualTarget(lightingConfig) {
    const limits = ENVIRONMENT_LIMITS.lighting;
    const preset = resolveLightingPreset(lightingConfig.mode, lightingConfig.preset);
    const intensity = clamp(
      Number.isFinite(lightingConfig.intensity) ? lightingConfig.intensity : 1.5,
      limits.intensity[0],
      limits.intensity[1],
    );
    const temperature = clamp(
      Number.isFinite(lightingConfig.temperature) ? lightingConfig.temperature : preset.temperature,
      limits.temperature[0],
      limits.temperature[1],
    );
    const tint = new THREE.Color(preset.colorTint);
    const baseColor = kelvinToColor(temperature).lerp(tint, preset.tintMix);

    return {
      elevation: clamp(
        Number.isFinite(lightingConfig.elevation) ? lightingConfig.elevation : preset.elevation,
        limits.elevation[0],
        limits.elevation[1],
      ),
      // 旧手动约定：0° = +X，顺时针朝 +Z；+90° 换算为真北 0° 顺时针
      azimuth: wrap360((Number.isFinite(lightingConfig.azimuth) ? lightingConfig.azimuth : preset.azimuth) + 90),
      directionalIntensity: preset.directionalIntensity * (intensity / 1.5),
      temperature,
      shadowIntensity: clamp(
        Number.isFinite(lightingConfig.shadowIntensity)
          ? lightingConfig.shadowIntensity
          : preset.shadowIntensity,
        limits.shadowIntensity[0],
        limits.shadowIntensity[1],
      ),
      hemiIntensity: preset.hemiIntensity,
      exposure: preset.exposure,
      interiorLevel: preset.interiorLevel,
      tintColor: tint,
      tintMix: preset.tintMix,
      color: baseColor,
      hemiSky: new THREE.Color(preset.hemiSky),
      hemiGround: new THREE.Color(preset.hemiGround),
      background: new THREE.Color(preset.background),
      lightSource: lightingConfig.mode === "moon" ? "moon-manual" : "sun-manual",
      dayPhaseId: "manual",
      dayPhase: preset.label,
    };
  }

  // ---------------- 天文 + 气象自动模式 ----------------

  /**
   * @param {{astronomy:object, weather:object}} context
   */
  computeAutoTarget(context) {
    const astronomy = context?.astronomy ?? {};
    const weather = context?.weather ?? {};
    const sunAlt = Number.isFinite(astronomy.sunAltitude) ? astronomy.sunAltitude : 0;
    const sunAz = wrap360(astronomy.sunAzimuth ?? 0);
    const moonAlt = Number.isFinite(astronomy.moonAltitude) ? astronomy.moonAltitude : 0;
    const moonAz = wrap360(astronomy.moonAzimuth ?? 0);
    const moonIllum = clamp(astronomy.moonIllumination ?? 0, 0, 1);

    const cloud = clamp((weather.cloudCover ?? 0) / 100, 0, 1);
    const rainFactor = clamp((weather.precipitation ?? 0) / 15, 0, 1);
    const visibility = Number.isFinite(weather.visibility) ? weather.visibility : 25;
    const fogFactor = clamp((8 - visibility) / 8, 0, 1);

    const sky = sampleSkyStops(sunAlt);
    let background = sky.background;
    background.lerp(OVERCAST_BG, cloud * 0.55 + rainFactor * 0.1);
    background.lerp(FOG_BG, fogFactor * 0.5);
    const hemiSky = sky.hemiSky.clone().lerp(OVERCAST_SKY, cloud * 0.35);

    // 半球环境光在阴天 / 雾天略有补偿，保证主体可读
    const hemiIntensity = sky.hemiIntensity * (1 + 0.22 * cloud + 0.08 * fogFactor);

    // ---------- 直接日光 ----------
    let lightSource = "none";
    let elevation = 45;
    let azimuth = sunAz;
    let directionalIntensity = 0;
    let color = new THREE.Color(0xfff1dc);
    let tintColor = sky.tint.clone();
    let tintMix = sky.tintMix;
    let temperature = sunTemperature(sunAlt);
    let shadowIntensity = 0;

    // 太阳几何高度角在地平线（0°）以下时不产生直接日光
    const sunUp = sunAlt > 0;
    if (sunUp) {
      const upFrac = Math.pow(clamp(sunAlt / 7, 0, 1), 0.7);
      const heightBoost = 0.6 + 0.4 * smoothstep(8, 40, sunAlt);
      const directFactor = clamp(1 - 0.78 * cloud - 0.15 * rainFactor - 0.25 * fogFactor, 0.04, 1);
      directionalIntensity = 2.85 * upFrac * heightBoost * directFactor;
      elevation = sunAlt;
      azimuth = sunAz;
      temperature = sunTemperature(sunAlt);
      const warmTint = sky.tint.clone();
      // 低太阳高度时暖色更明显，正午接近中性日光
      tintMix = clamp(sky.tintMix + cloud * 0.05, 0, 0.65);
      color = kelvinToColor(temperature).lerp(warmTint, tintMix);
      tintColor = warmTint;
      shadowIntensity = clamp(0.86 * (1 - 0.55 * cloud) * (1 - 0.25 * rainFactor) * (1 - 0.2 * fogFactor), 0, 0.9);
      lightSource = directionalIntensity > 0.02 ? "sun" : "none";
    }

    // ---------- 夜间月光（太阳低于地平线后接管方向光） ----------
    if (!sunUp && moonAlt > 0) {
      const nightFactor = smoothstep(0, -6, sunAlt);
      const moonUpFactor = smoothstep(0, 14, moonAlt);
      const cloudBlock = 1 - 0.72 * cloud - 0.2 * rainFactor;
      const moonIntensity = Math.max(0, 0.95 * moonUpFactor * (0.22 + 0.78 * moonIllum) * nightFactor * cloudBlock);
      if (moonIntensity > 0.008) {
        lightSource = "moon";
        elevation = moonAlt;
        azimuth = moonAz;
        directionalIntensity = moonIntensity;
        temperature = 9000;
        tintColor = MOON_TINT.clone();
        tintMix = 0.55;
        color = kelvinToColor(9000).lerp(MOON_TINT, 0.55);
        shadowIntensity = clamp(0.7 * (1 - 0.45 * cloud) * nightFactor, 0, 0.75);
        // 月夜环境光略微增强，使夜景可读
        const moonBoost = 0.1 * moonUpFactor * (0.3 + 0.7 * moonIllum) * nightFactor * cloudBlock;
        sky.hemiSky.lerp(new THREE.Color(0x8fa4cc), Math.min(0.5, 0.25 + moonBoost));
        sky.hemiGround.lerp(new THREE.Color(0x343b4f), 0.35);
      }
    }

    const interiorLevel = clamp(
      (1 - smoothstep(-4, 8, sunAlt)) +
        0.28 * cloud * clamp(1 - sunAlt / 30, 0, 1) +
        0.22 * rainFactor +
        0.15 * fogFactor,
      0,
      1,
    );

    return {
      elevation,
      azimuth,
      directionalIntensity,
      temperature,
      shadowIntensity,
      hemiIntensity,
      exposure: sky.exposure,
      interiorLevel,
      tintColor,
      tintMix,
      color,
      hemiSky,
      hemiGround: sky.hemiGround,
      background,
      lightSource,
      dayPhaseId: astronomy.dayPhaseId ?? "unknown",
      dayPhase: astronomy.dayPhase ?? "",
    };
  }

  cloneState(state) {
    return {
      ...state,
      tintColor: state.tintColor.clone(),
      color: state.color.clone(),
      hemiSky: state.hemiSky.clone(),
      hemiGround: state.hemiGround.clone(),
      background: state.background.clone(),
    };
  }

  /**
   * 平滑逼近目标状态并应用到场景。
   * @param {number} deltaTime 现实秒
   * @param {object} lightingConfig 手动覆盖配置，或 {mode:"auto"}
   * @param {{astronomy:object, weather:object}} [context]
   */
  update(deltaTime, lightingConfig, context = null) {
    const dt = clamp(deltaTime, 0, 0.1);
    const isAuto = lightingConfig?.mode === "auto";
    this.lastMode = isAuto ? "auto" : "manual";
    const target = isAuto ? this.computeAutoTarget(context) : this.computeManualTarget(lightingConfig);
    this.target = target;

    if (!this.effective) {
      this.effective = this.cloneState(target);
    } else {
      const eff = this.effective;
      const lambda = isAuto ? TIME_CONSTANT_AUTO : TIME_CONSTANT_MANUAL;
      const alpha = 1 - Math.exp(-lambda * dt);

      let dAz = target.azimuth - eff.azimuth;
      dAz = Math.atan2(Math.sin(dAz * DEG2RAD), Math.cos(dAz * DEG2RAD)) / DEG2RAD;
      eff.azimuth = wrap360(eff.azimuth + dAz * alpha);

      for (const key of [
        "elevation",
        "directionalIntensity",
        "temperature",
        "shadowIntensity",
        "hemiIntensity",
        "exposure",
        "interiorLevel",
        "tintMix",
      ]) {
        eff[key] = eff[key] + (target[key] - eff[key]) * alpha;
      }
      eff.color.lerp(target.color, alpha);
      eff.tintColor.lerp(target.tintColor, alpha);
      eff.hemiSky.lerp(target.hemiSky, alpha);
      eff.hemiGround.lerp(target.hemiGround, alpha);
      eff.background.lerp(target.background, alpha);
      eff.lightSource = target.lightSource;
      eff.dayPhaseId = target.dayPhaseId;
      eff.dayPhase = target.dayPhase;
      // 色温变化过程中实时重算方向光颜色（月光使用独立冷色）
      if (target.lightSource === "moon") {
        eff.color.copy(kelvinToColor(eff.temperature).lerp(eff.tintColor, eff.tintMix));
      } else {
        eff.color.copy(kelvinToColor(eff.temperature).lerp(eff.tintColor, eff.tintMix));
      }
    }

    const eff = this.effective;
    const elev = eff.elevation * DEG2RAD;
    const az = eff.azimuth * DEG2RAD;
    // 真北 0° 顺时针：北 = -Z，东 = +X
    const dirX = Math.sin(az) * Math.cos(elev);
    const dirY = Math.sin(elev);
    const dirZ = -Math.cos(az) * Math.cos(elev);

    this.sunLight.position.set(
      this.lightTarget.x + dirX * this.lightDistance,
      this.lightTarget.y + dirY * this.lightDistance,
      this.lightTarget.z + dirZ * this.lightDistance,
    );
    this.sunLight.color.copy(eff.color);
    this.sunLight.intensity = Math.max(0, eff.directionalIntensity);
    this.sunLight.shadow.intensity = Math.max(0, eff.shadowIntensity);
    // 始终保持 castShadow = true，避免运行时切换阴影导致材质重编译
    this.sunLight.castShadow = true;

    this.hemiLight.color.copy(eff.hemiSky);
    this.hemiLight.groundColor.copy(eff.hemiGround);
    this.hemiLight.intensity = eff.hemiIntensity;

    this.scene.background.copy(eff.background);

    return {
      interiorLevel: eff.interiorLevel,
      background: eff.background,
      exposure: eff.exposure,
      lightSource: eff.lightSource,
    };
  }

  getState() {
    if (!this.effective) return null;
    const eff = this.effective;
    return {
      mode: this.lastMode,
      elevation: eff.elevation,
      azimuth: eff.azimuth,
      directionalIntensity: eff.directionalIntensity,
      temperature: eff.temperature,
      shadowIntensity: eff.shadowIntensity,
      hemiIntensity: eff.hemiIntensity,
      exposure: eff.exposure,
      interiorLevel: eff.interiorLevel,
      background: `#${eff.background.getHexString()}`,
      sunColor: `#${eff.color.getHexString()}`,
      lightSource: eff.lightSource,
      dayPhaseId: eff.dayPhaseId,
      dayPhase: eff.dayPhase,
    };
  }

  dispose() {
    this.scene.remove(this.sunLight, this.sunLight.target, this.hemiLight);
    this.sunLight.shadow.map?.dispose();
    this.sunLight.dispose?.();
    this.hemiLight.dispose?.();
  }
}
