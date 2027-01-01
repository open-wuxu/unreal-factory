import * as THREE from "three";
import { ENVIRONMENT_LIMITS, SCENE_CONFIG } from "../../config/sceneConfig.js";
import { kelvinToColor, resolveLightingPreset } from "./lightingPresets.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const clamp = (v, [min, max]) => Math.min(max, Math.max(min, v));
const damp = (current, target, lambda, dt) => target + (current - target) * Math.exp(-lambda * dt);

/**
 * 独立光照系统：负责全局方向光（日光 / 月光）、半球环境光、背景色与建筑内部灯光等级。
 * 只读取 environment.lighting 配置，不依赖任何具体景观模型；方向与阴影范围按景观包围盒自动适配。
 */
export class LightingSystem {
  constructor({ scene, renderConfig = SCENE_CONFIG.render }) {
    this.scene = scene;
    this.renderConfig = renderConfig;

    // 主方向光（日光与月光共用同一盏灯，通过参数平滑过渡）
    this.sunLight = new THREE.DirectionalLight(0xfff1dc, 2.7);
    this.sunLight.name = "lighting-directional";
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(renderConfig.shadowMapSize, renderConfig.shadowMapSize);
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.shadow.radius = renderConfig.shadowBlurRadius;
    this.sunLight.shadow.intensity = 0.86;
    scene.add(this.sunLight, this.sunLight.target);

    // 半球环境光：天空色 + 地面反弹
    this.hemiLight = new THREE.HemisphereLight(0xfff7ea, 0xb6a88f, 1.25);
    this.hemiLight.name = "lighting-hemisphere";
    scene.add(this.hemiLight);

    scene.background = new THREE.Color(0xece7dc);

    this.lightTarget = new THREE.Vector3(0, 1.5, 0);
    this.shadowRadius = 9.5;
    this.lightDistance = 24;
    this.effective = null;
    this.target = null;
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

  /** 由配置与预设计算目标光照状态。 */
  computeTarget(lightingConfig) {
    const limits = ENVIRONMENT_LIMITS.lighting;
    const preset = resolveLightingPreset(lightingConfig.mode, lightingConfig.preset);
    const intensity = clamp(
      Number.isFinite(lightingConfig.intensity) ? lightingConfig.intensity : 1.5,
      limits.intensity,
    );
    const temperature = clamp(
      Number.isFinite(lightingConfig.temperature) ? lightingConfig.temperature : preset.temperature,
      limits.temperature,
    );
    const tint = new THREE.Color(preset.colorTint);
    const baseColor = kelvinToColor(temperature).lerp(tint, preset.tintMix);

    return {
      elevation: clamp(
        Number.isFinite(lightingConfig.elevation) ? lightingConfig.elevation : preset.elevation,
        limits.elevation,
      ),
      azimuth: ((((Number.isFinite(lightingConfig.azimuth) ? lightingConfig.azimuth : preset.azimuth) % 360) + 360) % 360),
      directionalIntensity: preset.directionalIntensity * (intensity / 1.5),
      temperature,
      shadowIntensity: clamp(
        Number.isFinite(lightingConfig.shadowIntensity)
          ? lightingConfig.shadowIntensity
          : preset.shadowIntensity,
        limits.shadowIntensity,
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

  /** 平滑逼近目标状态并应用到场景。 */
  update(deltaTime, lightingConfig) {
    const dt = Math.min(Math.max(deltaTime, 0), 0.1);
    const target = this.computeTarget(lightingConfig);
    this.target = target;

    if (!this.effective) {
      this.effective = this.cloneState(target);
    } else {
      const eff = this.effective;
      const alpha = 1 - Math.exp(-2.2 * dt);

      let dAz = target.azimuth - eff.azimuth;
      dAz = Math.atan2(Math.sin(dAz * DEG2RAD), Math.cos(dAz * DEG2RAD)) * RAD2DEG;
      eff.azimuth = ((eff.azimuth + dAz * alpha) % 360 + 360) % 360;

      for (const key of ["elevation", "directionalIntensity", "temperature", "shadowIntensity", "hemiIntensity", "exposure", "interiorLevel", "tintMix"]) {
        eff[key] = eff[key] + (target[key] - eff[key]) * alpha;
      }
      eff.color.lerp(target.color, alpha);
      eff.tintColor.lerp(target.tintColor, alpha);
      eff.hemiSky.lerp(target.hemiSky, alpha);
      eff.hemiGround.lerp(target.hemiGround, alpha);
      eff.background.lerp(target.background, alpha);
      // 色温变化过程中实时重算方向光颜色
      eff.color.copy(kelvinToColor(eff.temperature).lerp(eff.tintColor, eff.tintMix));
    }

    const eff = this.effective;
    const elev = eff.elevation * DEG2RAD;
    const az = eff.azimuth * DEG2RAD;
    const dirX = Math.cos(az) * Math.cos(elev);
    const dirY = Math.sin(elev);
    const dirZ = Math.sin(az) * Math.cos(elev);

    this.sunLight.position.set(
      this.lightTarget.x + dirX * this.lightDistance,
      this.lightTarget.y + dirY * this.lightDistance,
      this.lightTarget.z + dirZ * this.lightDistance,
    );
    this.sunLight.color.copy(eff.color);
    this.sunLight.intensity = eff.directionalIntensity;
    this.sunLight.shadow.intensity = eff.shadowIntensity;

    this.hemiLight.color.copy(eff.hemiSky);
    this.hemiLight.groundColor.copy(eff.hemiGround);
    this.hemiLight.intensity = eff.hemiIntensity;

    this.scene.background.copy(eff.background);

    return {
      interiorLevel: eff.interiorLevel,
      background: eff.background,
      exposure: eff.exposure,
    };
  }

  getState() {
    if (!this.effective) return null;
    const eff = this.effective;
    return {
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
    };
  }

  dispose() {
    this.scene.remove(this.sunLight, this.sunLight.target, this.hemiLight);
    this.sunLight.shadow.map?.dispose();
    this.sunLight.dispose?.();
    this.hemiLight.dispose?.();
  }
}
