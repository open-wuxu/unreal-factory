import * as THREE from "three";
import { LandscapeBase } from "./LandscapeBase.js";
import { createBase } from "./cottage/base.js";
import { createHouse } from "./cottage/house.js";
import { HOUSE } from "./cottage/layout.js";
import { createMaterials } from "./cottage/materials.js";
import { createProps } from "./cottage/props.js";
import { terrainHeight } from "./cottage/terrain.js";
import { createVegetation } from "./cottage/vegetation.js";
import { createYard } from "./cottage/yard.js";

/**
 * 第一期示例景观：Low Poly 独栋小屋微缩庭院。
 * 只组装几何体与原始材质，并声明环境响应能力；不创建任何全局光源、粒子或天气控制器。
 */
export class CottageLandscape extends LandscapeBase {
  constructor(config = {}) {
    super(config);
    this.id = "cottage";
    this.materials = null;
    this.interior = { glass: null, lamp: null, porchLight: null, level: 0 };
  }

  build() {
    if (this._built) return this;
    const materials = createMaterials();
    this.materials = materials;

    const base = createBase(materials);
    const house = createHouse(materials);
    const yard = createYard(materials);
    const props = createProps(materials);
    const vegetation = createVegetation(materials);

    this.group.name = "landscape-cottage";
    this.group.add(base, house, yard, props, vegetation);

    // 通用表面能力标签：除玻璃与灯具外，所有标准材质实体表面均可湿润、积雪、结霜
    const nonSurface = new Set([materials.glass, materials.lampGlow]);
    this.group.traverse((object) => {
      if (!object.isMesh || !object.material || Array.isArray(object.material)) return;
      if (nonSurface.has(object.material) || !object.material.isMeshStandardMaterial) return;
      const environment = object.userData.environment ?? (object.userData.environment = {});
      environment.wettable = true;
      environment.snowable = true;
      environment.frostable = true;
    });

    // 建筑内部灯光：窗玻璃与壁灯自发光 + 门廊一盏无阴影暖色点光源
    const porchLight = new THREE.PointLight(0xffb565, 0, 5.5, 2);
    porchLight.name = "porch-light";
    porchLight.position.set(HOUSE.x, 1.3, HOUSE.z + HOUSE.halfD + 0.55);
    this.group.add(porchLight);
    this.interior = { glass: materials.glass, lamp: materials.lampGlow, porchLight, level: -1 };
    this.setInteriorLightLevel(0);

    this._built = true;
    this._bounds = this.computeBounds();
    return this;
  }

  getGround() {
    return {
      minX: -5.7,
      maxX: 5.7,
      minZ: -5.7,
      maxZ: 5.7,
      y: 0,
      heightAt: (x, z) => terrainHeight(x, z),
      // 推荐水洼位置（草坪空地），仅作场景地面信息，由独立雨效读取
      puddleSpots: [
        { x: -1.6, z: 2.2, radius: 0.4, rotation: 0.35 },
        { x: 1.95, z: 2.8, radius: 0.42, rotation: -0.45 },
        { x: -1.45, z: -3.55, radius: 0.36, rotation: 0.7 },
        { x: 1.95, z: -1.65, radius: 0.34, rotation: -0.2 },
      ],
    };
  }

  /** 建筑内部灯光统一接口：驱动窗玻璃、壁灯与门廊暖光。 */
  setInteriorLightLevel(level) {
    const value = THREE.MathUtils.clamp(level, 0, 1);
    if (!this.interior.glass) return;
    this.interior.level = value;
    this.interior.glass.emissive.setHex(0xffb45e);
    this.interior.glass.emissiveIntensity = 0.06 + value * 1.9;
    this.interior.lamp.emissive.setHex(0xffc274);
    this.interior.lamp.emissiveIntensity = 0.2 + value * 2.4;
    this.interior.porchLight.intensity = value * 3.4;
  }

  update(deltaTime, environment) {
    // 植被摇曳由 WindEffect 通过 userData.environment 统一驱动，这里无需更新逻辑
  }
}
