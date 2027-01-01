import * as THREE from "three";
import { LightingSystem } from "../environment/lighting/LightingSystem.js";
import { SCENE_CONFIG } from "../config/sceneConfig.js";
import { SunPath } from "./SunPath.js";

/**
 * 环境渲染协调器：组合光照系统、场景雾容器与太阳轨迹可视化。
 * - 光照系统负责方向光 / 半球光 / 背景 / 曝光 / 室内灯光等级；
 * - 场景雾颜色始终跟随背景色，密度由 FogEffect 根据能见度调整；
 * - 太阳轨迹只依赖天文与地理状态。
 */
export class EnvironmentRenderer {
  constructor({ scene, renderConfig = SCENE_CONFIG.render }) {
    this.scene = scene;
    this.lighting = new LightingSystem({ scene, renderConfig });
    this.sunPath = new SunPath({ scene });

    if (!scene.fog) {
      scene.fog = new THREE.FogExp2(scene.background?.isColor ? scene.background.getHex() : 0xece7dc, 0);
    }
    this.fog = scene.fog;
  }

  setLandscapeBounds(bounds) {
    this.lighting.setLandscapeBounds(bounds);
  }

  sync() {
    this.lighting.sync();
  }

  update(dt, lightingConfig, context) {
    const out = this.lighting.update(dt, lightingConfig, context);
    if (this.fog && this.scene.background?.isColor) this.fog.color.copy(this.scene.background);
    return out;
  }

  updateSunPath(params) {
    this.sunPath.update(params);
  }

  setShowSunPath(visible) {
    this.sunPath.setVisible(visible);
  }

  getShowSunPath() {
    return this.sunPath.visible;
  }

  getState() {
    return this.lighting.getState();
  }

  dispose() {
    this.sunPath.dispose();
    this.lighting.dispose();
    if (this.scene.fog) this.scene.fog = null;
  }
}
