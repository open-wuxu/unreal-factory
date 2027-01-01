import * as THREE from "three";

/**
 * 微缩景观统一接口。
 *
 * 约定：景观只负责几何体、原始材质与空间结构；
 * 光照、天气粒子与地面水洼等环境效果由独立系统驱动，
 * 景观通过 userData.environment 声明对象的环境响应能力：
 *
 *   mesh.userData.environment = {
 *     wettable: true, snowable: true, frostable: true,   // 可湿润 / 可积雪 / 可结霜
 *   };
 *   object.userData.environment = {
 *     windResponsive: true,                               // 可受风对象
 *     wind: { kind: "tree" | "flower" | "instanced", amplitude, frequency, phase },
 *   };
 *
 * 子类需要实现 build()，通常还需要覆盖 getGround()（地面范围与高度采样）
 * 与 setInteriorLightLevel()（建筑内部灯光统一接口）。
 */
export class LandscapeBase {
  constructor(config = {}) {
    this.config = config;
    this.group = new THREE.Group();
    this._bounds = new THREE.Box3();
    this._built = false;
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
   * 包括可积雪/结霜/湿润的表面、可受风对象、建筑灯光等通用描述。
   */
  getSurfaceDescriptors() {
    const descriptors = [];
    this.group.traverse((object) => {
      const environment = object.userData?.environment;
      if (environment) descriptors.push({ object, environment });
    });
    return descriptors;
  }

  /**
   * 地面范围与高度查询（世界坐标）。天气系统据此生成雨滴飞溅、水洼等。
   * puddleSpots 为可选的推荐水洼位置，天气系统会在缺失时自行按地面范围推算。
   */
  getGround() {
    const bounds = this.getBounds();
    return {
      minX: bounds.min.x,
      maxX: bounds.max.x,
      minZ: bounds.min.z,
      maxZ: bounds.max.z,
      y: bounds.max.y,
      heightAt: () => bounds.max.y,
      puddleSpots: [],
    };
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
  }
}
