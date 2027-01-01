import * as THREE from "three";
import { SCENE_CONFIG } from "../config/sceneConfig.js";

export function supportsWebGL2() {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
}

/**
 * 渲染管理器：创建并配置 WebGLRenderer（阴影、色调映射、像素比上限），
 * 处理窗口尺寸变化，并提供统一的渲染入口。
 */
export class RenderManager {
  constructor({ canvas, config = SCENE_CONFIG.render }) {
    this.canvas = canvas;
    this.config = config;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: config.antialias,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, config.pixelRatioCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = config.toneMappingExposure;
  }

  resize() {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.config.pixelRatioCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  render(scene, camera) {
    this.renderer.render(scene, camera);
  }

  getInfo() {
    return { ...this.renderer.info.render };
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
  }
}
