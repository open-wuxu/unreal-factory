import * as THREE from "three";
import { EnvironmentMaterial } from "./EnvironmentMaterial.js";

/**
 * 表面材质注册表：从任意景观的 getSurfaceDescriptors() 中收集带
 * wettable / snowable / frostable / dewable / seasonal 标记的网格，
 * 按其原始材质统一包装为 EnvironmentMaterial，并在需要时把原始材质完整还原。
 *
 * 不依赖任何景观内部名称、坐标或对象结构。
 */
export class SurfaceRegistry {
  constructor() {
    this.landscape = null;
    this.records = [];
    this.patchedByOriginal = new Map();
    this.state = {
      wetness: 0,
      snow: 0,
      frost: 0,
      dew: 0,
      season: 0,
      seasonColor: new THREE.Color(0x7f9d77),
    };
    this.groundY = 0;
  }

  /** 挂载景观：包装材质并应用当前天气 / 季节状态。 */
  attach(landscape) {
    this.restore();
    this.landscape = landscape;
    if (!landscape) return this;

    const descriptors = landscape.getSurfaceDescriptors();
    /**
     * 按“原始材质 + 能力组合”分组：共享同一材质的对象若能力不同，会得到各自独立的包装材质，
     * 避免一个对象的积雪 / 湿润等状态意外同步到能力不同的另一个对象。
     * @type {Map<THREE.Material, Map<string, { caps: object, objects: THREE.Object3D[] }>>}
     */
    const groups = new Map();

    for (const { object, environment } of descriptors) {
      if (!object?.isMesh || !object.material || Array.isArray(object.material)) continue;
      const original = object.material;
      if (!original.isMeshStandardMaterial || typeof original.onBeforeCompile !== "function") continue;

      const caps = {
        wettable: Boolean(environment.wettable),
        snowable: Boolean(environment.snowable),
        frostable: Boolean(environment.frostable),
        dewable: environment.dewable !== false && (environment.wettable || environment.frostable),
        seasonal: Boolean(environment.seasonal),
      };
      if (!caps.wettable && !caps.snowable && !caps.frostable && !caps.dewable && !caps.seasonal) continue;
      const capsKey = `${caps.wettable ? 1 : 0}${caps.snowable ? 1 : 0}${caps.frostable ? 1 : 0}${caps.dewable ? 1 : 0}${caps.seasonal ? 1 : 0}`;

      let perMaterial = groups.get(original);
      if (!perMaterial) {
        perMaterial = new Map();
        groups.set(original, perMaterial);
      }
      let group = perMaterial.get(capsKey);
      if (!group) {
        group = { caps, objects: [] };
        perMaterial.set(capsKey, group);
      }
      group.objects.push(object);
    }

    for (const [original, perMaterial] of groups) {
      for (const [capsKey, group] of perMaterial) {
        const patched = new EnvironmentMaterial(original, group.caps);
        this.patchedByOriginal.set(`${original.uuid}:${capsKey}`, patched);
        for (const object of group.objects) {
          object.material = patched.getMaterial();
          this.records.push({ object, original, patched });
        }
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
      patched.setDew(this.state.dew);
      patched.setSeason(this.state.seasonColor, this.state.season);
      patched.setGroundY(this.groundY);
    }
  }

  setGroundY(value) {
    this.groundY = Number.isFinite(value) ? value : 0;
    for (const patched of this.patchedByOriginal.values()) patched.setGroundY(this.groundY);
  }

  setWetness(value) {
    this.state.wetness = Math.min(1, Math.max(0, Number(value) || 0));
    for (const patched of this.patchedByOriginal.values()) patched.setWetness(this.state.wetness);
  }

  setSnow(value) {
    this.state.snow = Math.min(1, Math.max(0, Number(value) || 0));
    for (const patched of this.patchedByOriginal.values()) patched.setSnow(this.state.snow);
  }

  setFrost(value) {
    this.state.frost = Math.min(1, Math.max(0, Number(value) || 0));
    for (const patched of this.patchedByOriginal.values()) patched.setFrost(this.state.frost);
  }

  setDew(value) {
    this.state.dew = Math.min(1, Math.max(0, Number(value) || 0));
    for (const patched of this.patchedByOriginal.values()) patched.setDew(this.state.dew);
  }

  setSeason(color, strength) {
    if (color?.isColor) this.state.seasonColor.copy(color);
    this.state.season = Math.min(1, Math.max(0, Number(strength) || 0));
    for (const patched of this.patchedByOriginal.values()) {
      patched.setSeason(this.state.seasonColor, this.state.season);
    }
  }

  setEffects({ wetness, snow, frost, dew, season, seasonColor }) {
    if (wetness !== undefined) this.setWetness(wetness);
    if (snow !== undefined) this.setSnow(snow);
    if (frost !== undefined) this.setFrost(frost);
    if (dew !== undefined) this.setDew(dew);
    if (season !== undefined || seasonColor !== undefined) this.setSeason(seasonColor, season ?? this.state.season);
  }

  getState() {
    return {
      wetness: this.state.wetness,
      snow: this.state.snow,
      frost: this.state.frost,
      dew: this.state.dew,
      season: this.state.season,
      seasonColor: `#${this.state.seasonColor.getHexString()}`,
    };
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
