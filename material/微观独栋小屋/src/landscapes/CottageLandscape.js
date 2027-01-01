import * as THREE from "three";
import { LandscapeBase } from "./LandscapeBase.js";
import { BASE, terrainHeight } from "./cottage/terrain.js";
import { createBase } from "./cottage/base.js";
import { createHouse } from "./cottage/house.js";
import { HOUSE, YARD } from "./cottage/layout.js";
import { createMaterials } from "./cottage/materials.js";
import { createProps } from "./cottage/props.js";
import { createVegetation } from "./cottage/vegetation.js";
import { createYard } from "./cottage/yard.js";
import { hydrologyDescriptor } from "../hydrology/WaterBalance.js";
import { localXZToWorld } from "../geography/CoordinateSystem.js";

/** 推荐浅洼地（局部坐标，位于草坪 / 围栏外空地），仅作为景观微地形信息由水文系统读取 */
const BASIN_SPOTS = [
  { x: -1.6, z: 2.2, radius: 0.4, rotation: 0.35, depth: 0.07 },
  { x: 1.95, z: 2.8, radius: 0.42, rotation: -0.45, depth: 0.075 },
  { x: -1.45, z: -3.55, radius: 0.36, rotation: 0.7, depth: 0.065 },
  { x: 1.95, z: -1.65, radius: 0.34, rotation: -0.2, depth: 0.06 },
];

/**
 * 第一期示例景观：Low Poly 独栋小屋微缩庭院。
 * 只组装几何体与原始材质，并声明环境响应能力（表面能力、可受风对象、屋顶集水锚点、浅洼地）；
 * 不创建任何全局光源、粒子、天文或天气控制器。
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

    // 通用表面能力标签：除玻璃与灯具外，所有标准材质实体表面均可湿润、积雪、结霜、凝露
    const nonSurface = new Set([materials.glass, materials.lampGlow]);
    this.group.traverse((object) => {
      if (!object.isMesh || !object.material || Array.isArray(object.material)) return;
      const material = object.material;
      if (nonSurface.has(material) || !material.isMeshStandardMaterial) return;
      const environment = object.userData.environment ?? (object.userData.environment = {});
      const surfaceType = material.userData?.surfaceType ?? "generic";
      Object.assign(environment, hydrologyDescriptor(surfaceType), {
        wettable: true,
        snowable: true,
        frostable: true,
        dewable: true,
      });
      if (material.userData?.seasonal) environment.seasonal = true;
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

  // ---------------- 地形与地表类型 ----------------

  heightAtLocal(x, z) {
    return terrainHeight(x, z);
  }

  isInsideTerrainLocal(x, z) {
    return Math.abs(x) <= BASE.half && Math.abs(z) <= BASE.half;
  }

  /**
   * 地表类型分区（局部坐标）：
   * 建筑 / 屋面投影 → roof（不透水，作为屋顶集水障碍）
   * 木露台 → wood；石板小路 → stone；花坛 → soil；其余院落与草坡 → grass。
   */
  surfaceTypeAtLocal(x, z) {
    // 建筑与屋檐投影：不透水障碍（降水由屋顶集水区单独收集）
    if (
      Math.abs(x - HOUSE.x) <= HOUSE.halfW + HOUSE.roofOverhangX &&
      Math.abs(z - HOUSE.z) <= HOUSE.halfD + HOUSE.roofOverhang + 0.05
    ) {
      return "roof";
    }
    // 木露台：房屋正面（+Z）外挑
    const deckZMin = HOUSE.z + HOUSE.halfD;
    const deckZMax = deckZMin + HOUSE.deckDepth;
    if (Math.abs(x - HOUSE.x) <= HOUSE.deckWidth / 2 && z >= deckZMin && z <= deckZMax + 0.05) {
      return "wood";
    }
    // 石板小路：院门到房屋前（范围与石板实际铺装宽度一致）
    if (Math.abs(x - YARD.gateX) <= 0.5 && z >= deckZMax && z <= 5.85) {
      return "stone";
    }
    // 花坛
    const bed = YARD.flowerBed;
    if (Math.abs(x - bed.x) <= bed.width / 2 && Math.abs(z - bed.z) <= bed.depth / 2) {
      return "soil";
    }
    return "grass";
  }

  /** 世界坐标地面范围（随景观朝向旋转后的 AABB）、高度采样与浅洼地（世界坐标）。 */
  getGround() {
    const half = BASE.half;
    const rotY = this.group.rotation.y;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [lx, lz] of [
      [-half, -half],
      [half, -half],
      [half, half],
      [-half, half],
    ]) {
      const w = localXZToWorld(lx, lz, rotY);
      minX = Math.min(minX, w.x);
      maxX = Math.max(maxX, w.x);
      minZ = Math.min(minZ, w.z);
      maxZ = Math.max(maxZ, w.z);
    }
    const puddleSpots = BASIN_SPOTS.map((spot) => {
      const w = this.localToWorldPoint(spot.x, 0, spot.z);
      return { x: w.x, z: w.z, radius: spot.radius, rotation: (spot.rotation ?? 0) + this._orientation * (Math.PI / 180), depth: spot.depth };
    });
    return {
      minX,
      maxX,
      minZ,
      maxZ,
      y: 0,
      heightAt: (x, z) => this.getTerrain(x, z).height,
      puddleSpots,
    };
  }

  /** 环境锚点：屋顶集水面积与屋檐排水点、浅洼地、门廊灯（全部世界坐标） */
  getEnvironmentAnchors() {
    const eaveZ = HOUSE.halfD + HOUSE.roofOverhang;
    const ridgeY = HOUSE.plinthH + HOUSE.wallH + HOUSE.gableRise;
    const slope = HOUSE.gableRise / HOUSE.halfD;
    const eaveY = ridgeY - slope * eaveZ;
    const roofW = HOUSE.halfW * 2 + HOUSE.roofOverhangX * 2;
    const slopeLen = Math.hypot(eaveZ, ridgeY - eaveY);
    const roofArea = 2 * roofW * slopeLen;
    const spread = roofW * 0.3;

    const toWorld = (lx, ly, lz) => {
      const p = this.localToWorldPoint(lx, ly, lz);
      return { x: p.x, y: p.y, z: p.z };
    };
    const anchors = [
      toWorld(HOUSE.x - spread, eaveY, HOUSE.z + eaveZ),
      toWorld(HOUSE.x + spread, eaveY, HOUSE.z + eaveZ),
      toWorld(HOUSE.x - spread, eaveY, HOUSE.z - eaveZ),
      toWorld(HOUSE.x + spread, eaveY, HOUSE.z - eaveZ),
    ];
    const basins = BASIN_SPOTS.map((spot) => {
      const w = this.localToWorldPoint(spot.x, 0, spot.z);
      return { x: w.x, z: w.z, radius: spot.radius, depth: spot.depth };
    });
    const porch = toWorld(HOUSE.x, 1.3, HOUSE.z + HOUSE.halfD + 0.55);

    return {
      roofs: [{ area: roofArea, anchors }],
      drainage: anchors,
      basins,
      lights: [{ id: "porch", x: porch.x, y: porch.y, z: porch.z }],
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
