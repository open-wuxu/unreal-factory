import { EnvironmentMaterial } from "./EnvironmentMaterial.js";

/**
 * 表面材质注册表：从任意景观的 getSurfaceDescriptors() 中收集带
 * wettable / snowable / frostable 标记的网格，按其原始材质统一包装为
 * EnvironmentMaterial，并在需要时把原始材质完整还原。
 *
 * 不依赖任何景观内部名称、坐标或对象结构。
 */
export class SurfaceRegistry {
  constructor() {
    this.landscape = null;
    this.records = [];
    this.patchedByOriginal = new Map();
    this.state = { wetness: 0, snow: 0, frost: 0 };
    this.groundY = 0;
  }

  /** 挂载景观：包装材质并应用当前天气状态。 */
  attach(landscape) {
    this.restore();
    this.landscape = landscape;
    if (!landscape) return this;

    const descriptors = landscape.getSurfaceDescriptors();
    /** @type {Map<THREE.Material, { caps: {wettable:boolean,snowable:boolean,frostable:boolean}, objects: THREE.Object3D[] }>} */
    const groups = new Map();

    for (const { object, environment } of descriptors) {
      if (!object?.isMesh || !object.material || Array.isArray(object.material)) continue;
      const original = object.material;
      if (!original.isMeshStandardMaterial || typeof original.onBeforeCompile !== "function") continue;

      const caps = {
        wettable: Boolean(environment.wettable),
        snowable: Boolean(environment.snowable),
        frostable: Boolean(environment.frostable),
      };
      if (!caps.wettable && !caps.snowable && !caps.frostable) continue;

      let group = groups.get(original);
      if (!group) {
        group = {
          caps: { wettable: false, snowable: false, frostable: false },
          objects: [],
        };
        groups.set(original, group);
      }
      group.caps.wettable ||= caps.wettable;
      group.caps.snowable ||= caps.snowable;
      group.caps.frostable ||= caps.frostable;
      group.objects.push(object);
    }

    for (const [original, group] of groups) {
      const patched = new EnvironmentMaterial(original, group.caps);
      this.patchedByOriginal.set(original, patched);
      for (const object of group.objects) {
        object.material = patched.getMaterial();
        this.records.push({ object, original, patched });
      }
    }

    this.applyState();
    return this;
  }

  /** 还原所有网格的原始材质，并释放包装材质。 */
  restore() {
    for (const { object, original } of this.records) {
      object.material = original;
    }
    for (const patched of this.patchedByOriginal.values()) {
      patched.dispose();
    }
    this.records = [];
    this.patchedByOriginal.clear();
    this.landscape = null;
  }

  /** 兼容别名：解除环境材质包装。 */
  detach() {
    this.restore();
  }

  applyState() {
    for (const patched of this.patchedByOriginal.values()) {
      patched.setWetness(this.state.wetness);
      patched.setSnow(this.state.snow);
      patched.setFrost(this.state.frost);
      patched.setGroundY(this.groundY);
    }
  }

  setGroundY(value) {
    this.groundY = Number.isFinite(value) ? value : 0;
    for (const patched of this.patchedByOriginal.values()) patched.setGroundY(this.groundY);
  }

  setWetness(value) {
    this.state.wetness = Math.min(1, Math.max(0, value));
    for (const patched of this.patchedByOriginal.values()) patched.setWetness(this.state.wetness);
  }

  setSnow(value) {
    this.state.snow = Math.min(1, Math.max(0, value));
    for (const patched of this.patchedByOriginal.values()) patched.setSnow(this.state.snow);
  }

  setFrost(value) {
    this.state.frost = Math.min(1, Math.max(0, value));
    for (const patched of this.patchedByOriginal.values()) patched.setFrost(this.state.frost);
  }

  setEffects({ wetness, snow, frost }) {
    if (wetness !== undefined) this.setWetness(wetness);
    if (snow !== undefined) this.setSnow(snow);
    if (frost !== undefined) this.setFrost(frost);
  }

  getState() {
    return { ...this.state };
  }

  /** 当前被包装的材质数量与网格数量（调试 / 测试用）。 */
  getStats() {
    return {
      materials: this.patchedByOriginal.size,
      meshes: this.records.length,
      state: this.getState(),
    };
  }
}
