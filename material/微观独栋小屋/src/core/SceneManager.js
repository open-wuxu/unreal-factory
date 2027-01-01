import * as THREE from "three";
import { SCENE_CONFIG } from "../config/sceneConfig.js";

/**
 * 场景管理器：负责场景生命周期、景观创建与切换、环境系统与相机挂载，
 * 以及切换景观时释放旧景观资源、自动重新绑定环境与重新取景。
 */
export class SceneManager {
  constructor({ registry, config = SCENE_CONFIG }) {
    this.registry = registry;
    this.config = config;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xece7dc);

    this.landscape = null;
    this.currentId = null;
    this.services = { environmentManager: null, cameraController: null };
    this.listeners = new Set();
  }

  /** 挂载环境系统与相机控制器（由 main 在构造后绑定）。 */
  bind({ environmentManager, cameraController } = {}) {
    this.services.environmentManager = environmentManager ?? this.services.environmentManager;
    this.services.cameraController = cameraController ?? this.services.cameraController;
    return this;
  }

  /**
   * 创建并切换到指定景观：
   * 1. 解除旧景观上的环境材质包装；
   * 2. 移除并释放旧景观；
   * 3. 通过注册表创建新景观并加入场景；
   * 4. 环境系统按新景观包围盒 / 地面范围重新适配；
   * 5. 相机按新包围盒重新计算观察中心与视锥。
   */
  mountLandscape(id, landscapeConfig) {
    const entry = this.registry.get(id);
    if (!entry) throw new Error(`未注册的景观：${id}`);

    this.services.environmentManager?.detachLandscape();

    if (this.landscape) {
      const oldGroup = this.landscape.getGroup?.();
      if (oldGroup?.parent) oldGroup.parent.remove(oldGroup);
      this.landscape.dispose?.();
      this.landscape = null;
      this.currentId = null;
    }

    const landscape = this.registry.create(id, landscapeConfig);
    landscape.build?.();
    const group = landscape.getGroup?.();
    if (group && !group.parent) this.scene.add(group);

    this.landscape = landscape;
    this.currentId = id;

    // 先由环境系统应用地理朝向并绑定（可能旋转景观组），再取包围盒与取景采样
    this.services.environmentManager?.attachLandscape(landscape);
    const bounds = landscape.getBounds();
    const fitSamples = landscape.getFitSamples?.() ?? null;
    this.services.cameraController?.setLandscapeBounds(bounds, fitSamples);

    const detail = { id, landscape, bounds };
    for (const listener of this.listeners) listener(detail);
    return landscape;
  }

  /** 景观朝向等运行时变化后，重新计算包围盒、光照 / 天气范围与相机取景。 */
  refreshFraming() {
    if (!this.landscape) return;
    const bounds = this.landscape.getBounds();
    this.services.environmentManager?.refreshLandscapeBounds?.(bounds);
    const fitSamples = this.landscape.getFitSamples?.() ?? null;
    this.services.cameraController?.setLandscapeBounds(bounds, fitSamples);
  }

  update(deltaTime, environmentState) {
    this.landscape?.update?.(deltaTime, environmentState);
  }

  getScene() {
    return this.scene;
  }

  getLandscape() {
    return this.landscape;
  }

  getLandscapeId() {
    return this.currentId;
  }

  getBounds() {
    return this.landscape?.getBounds?.() ?? null;
  }

  onLandscapeChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose() {
    this.services.environmentManager?.detachLandscape();
    if (this.landscape) {
      const group = this.landscape.getGroup?.();
      if (group?.parent) group.parent.remove(group);
      this.landscape.dispose?.();
    }
    this.landscape = null;
    this.currentId = null;
    this.listeners.clear();
  }
}
