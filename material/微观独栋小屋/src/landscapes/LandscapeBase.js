import * as THREE from "three";
import {
  DEG2RAD,
  RAD2DEG,
  localXZToWorld,
  localVectorToWorldXZ,
  orientationToRotationY,
  wrap360,
  worldXZToLocal,
} from "../geography/CoordinateSystem.js";

/**
 * 微缩景观统一接口（与提示词第十一节对应）：
 *   build() / update() / getGroup() / getBounds() / getTerrain() /
 *   getSurfaceDescriptors() / getEnvironmentAnchors() / dispose()
 *
 * 约定：景观只负责几何体、原始材质、地形与空间结构；
 * 光照、天文、天气粒子、水文等环境效果由独立系统驱动，
 * 景观通过 userData.environment 声明对象的环境响应能力：
 *
 *   mesh.userData.environment = {
 *     surfaceType: "roof",
 *     wettable: true, snowable: true, frostable: true, dewable: true,
 *     seasonal: false, permeability, retention, drainageRate, ...
 *   };
 *   object.userData.environment = {
 *     windResponsive: true,
 *     wind: { kind: "tree" | "flower" | "instanced", amplitude, frequency, phase },
 *   };
 *
 * 景观朝向 orientation 表示“景观正面（局部 +Z）朝向的地理方位角”（真北 0° 顺时针）。
 * 旋转景观只改变 group.rotation.y，不改变世界坐标中的真北与太阳方位。
 */
export class LandscapeBase {
  constructor(config = {}) {
    this.config = config;
    this.group = new THREE.Group();
    this._bounds = new THREE.Box3();
    this._built = false;
    this._orientation = 0;
  }

  /** 构建景观几何体并加入 this.group。 */
  build() {
    throw new Error("LandscapeBase.build() 需由子类实现");
  }

  /** 每帧更新（由 SceneManager 在统一的 requestAnimationFrame 循环中调用）。 */
  update(deltaTime, environment) {}

  getGroup() {
    return this.group;
  }

  // ---------------- 景观朝向 ----------------

  setOrientation(orientationDeg) {
    this._orientation = wrap360(orientationDeg);
    this.group.rotation.y = orientationToRotationY(this._orientation);
    this.group.updateWorldMatrix(true, true);
    this._bounds = new THREE.Box3();
    return this;
  }

  getOrientation() {
    return this._orientation;
  }

  /** 局部坐标（含高度）→ 世界坐标。 */
  localToWorldPoint(x, y, z) {
    this.group.updateWorldMatrix(true, false);
    return this.group.localToWorld(new THREE.Vector3(x, y, z));
  }

  // ---------------- 地形查询 ----------------

  /** 子类覆盖：局部坐标地面高度。 */
  heightAtLocal(x, z) {
    return 0;
  }

  /** 子类覆盖：局部坐标地表类型（hydrology 支持的类型）。 */
  surfaceTypeAtLocal(x, z) {
    return "grass";
  }

  /** 子类覆盖：局部坐标是否位于有效地形范围内。 */
  isInsideTerrainLocal(x, z) {
    return true;
  }

  /**
   * 世界坐标地形查询：高度、地表类型、坡度与坡向（真北 0° 顺时针）、有效性。
   * 朝向旋转后会自动把世界坐标转换回景观局部坐标。
   */
  getTerrain(x, z) {
    const rotY = this.group.rotation.y;
    const local = worldXZToLocal(x, z, rotY);
    const height = this.heightAtLocal(local.x, local.z);
    const surfaceType = this.surfaceTypeAtLocal(local.x, local.z);
    const valid = this.isInsideTerrainLocal(local.x, local.z);

    const eps = 0.25;
    const dhdx = (this.heightAtLocal(local.x + eps, local.z) - this.heightAtLocal(local.x - eps, local.z)) / (2 * eps);
    const dhdz = (this.heightAtLocal(local.x, local.z + eps) - this.heightAtLocal(local.x, local.z - eps)) / (2 * eps);
    const slope = Math.atan(Math.hypot(dhdx, dhdz)) * RAD2DEG;
    let aspect = 0;
    if (slope > 0.05) {
      // 下坡方向（局部）= (-dh/dx, -dh/dz)，旋转到世界后换算为真北方位角
      const world = localVectorToWorldXZ(-dhdx, -dhdz, rotY);
      aspect = wrap360(Math.atan2(world.x, -world.z) * RAD2DEG);
    }
    return {
      height,
      localX: local.x,
      localZ: local.z,
      surfaceType,
      slope,
      aspect,
      valid,
    };
  }

  /**
   * 地面范围（世界坐标 AABB）与高度采样。天气系统据此生成雨滴飞溅、水洼等。
   * puddleSpots 为推荐的浅洼地位置（世界坐标）；基类按包围盒自动估算。
   */
  getGround() {
    const bounds = this.getBounds();
    return {
      minX: bounds.min.x,
      maxX: bounds.max.x,
      minZ: bounds.min.z,
      maxZ: bounds.max.z,
      y: bounds.min.y,
      heightAt: (x, z) => this.getTerrain(x, z).height,
      puddleSpots: [],
    };
  }

  /**
   * 环境锚点：屋顶集水区（面积 + 屋檐排水位置）、浅洼地、灯光等。
   * 坐标全部为世界坐标；水文系统只通过该接口建立屋面和洼地，不依赖具体模型名称。
   */
  getEnvironmentAnchors() {
    return { roofs: [], drainage: [], basins: [], lights: [] };
  }

  // ---------------- 包围盒 / 取景 ----------------

  /** 场景包围盒（世界坐标）。默认跳过带 userData.excludeFromBounds 的对象（如落影贴片）。 */
  getBounds() {
    if (!this._built || this._bounds.isEmpty()) {
      this._bounds.copy(this.computeBounds());
    }
    return this._bounds;
  }

  computeBounds() {
    const box = new THREE.Box3();
    const temp = new THREE.Box3();
    this.group.updateWorldMatrix(true, true);
    this.group.traverse((object) => {
      if (!object.isMesh || object.userData?.excludeFromBounds) return;
      const geometry = object.geometry;
      if (!geometry) return;
      if (object.isInstancedMesh) {
        object.computeBoundingBox();
        if (!object.boundingBox) return;
        temp.copy(object.boundingBox).applyMatrix4(object.matrixWorld);
      } else {
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        temp.copy(geometry.boundingBox).applyMatrix4(object.matrixWorld);
      }
      box.union(temp);
    });
    return box;
  }

  /**
   * 供相机取景使用的真实顶点采样（世界坐标）：
   * 相机用它求投影轮廓中心与一周内的最大视幅，避免把包围盒的“虚角”算进构图。
   */
  getFitSamples(limit = 6000) {
    const meshes = [];
    let total = 0;
    this.group.updateWorldMatrix(true, true);
    this.group.traverse((object) => {
      if (!object.isMesh || object.userData?.excludeFromBounds) return;
      const position = object.geometry?.attributes?.position;
      if (!position) return;
      meshes.push(object);
      total += position.count * (object.isInstancedMesh ? Math.min(object.count, 24) : 1);
    });
    const step = Math.max(1, Math.ceil(total / limit));
    const points = [];
    const vertex = new THREE.Vector3();
    const matrix = new THREE.Matrix4();
    const instanceMatrix = new THREE.Matrix4();

    for (const mesh of meshes) {
      const position = mesh.geometry.attributes.position;
      if (mesh.isInstancedMesh) {
        const instStep = Math.max(1, Math.ceil(mesh.count / 24));
        const vertexStep = Math.max(1, Math.ceil(position.count / 24));
        for (let ii = 0; ii < mesh.count; ii += instStep) {
          mesh.getMatrixAt(ii, instanceMatrix);
          matrix.multiplyMatrices(mesh.matrixWorld, instanceMatrix);
          for (let i = 0; i < position.count; i += vertexStep) {
            vertex.fromBufferAttribute(position, i).applyMatrix4(matrix);
            points.push(vertex.clone());
          }
        }
      } else {
        for (let i = 0; i < position.count; i += step) {
          vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
          points.push(vertex.clone());
        }
      }
    }
    return points;
  }

  /**
   * 遍历景观组，收集所有带 userData.environment 的描述符。
   * 包括可积雪/结霜/湿润/季节变化的表面、可受风对象、建筑灯光等通用描述。
   */
  getSurfaceDescriptors() {
    const descriptors = [];
    this.group.traverse((object) => {
      const environment = object.userData?.environment;
      if (environment) descriptors.push({ object, environment });
    });
    return descriptors;
  }

  /** 建筑内部灯光统一接口：level ∈ [0, 1]，0 为仅保留日间玻璃反光，1 为夜晚暖光全开。 */
  setInteriorLightLevel(level) {}

  /** 释放景观自身的几何体、材质与贴图资源。 */
  dispose() {
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    this.group.traverse((object) => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) {
        const list = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of list) {
          materials.add(material);
          for (const value of Object.values(material)) {
            if (value?.isTexture) textures.add(value);
          }
        }
      }
    });
    for (const texture of textures) texture.dispose();
    for (const material of materials) material.dispose();
    for (const geometry of geometries) geometry.dispose();
    this.group.clear();
    this._built = false;
    this._bounds = new THREE.Box3();
  }
}
