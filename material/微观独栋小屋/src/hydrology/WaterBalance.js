/**
 * 地表水文参数表与水量平衡记录器。
 *
 * 单位约定：
 * - infiltration：最大下渗率（mm/h）
 * - retention：地表洼蓄 / 截留容量（mm）
 * - interceptionCapacity：植被截留容量（mm）
 * - soilCapacity：土壤有效持水容量（mm）
 * - drainage：排水 / 产流速率系数（0~1，越大越快形成径流）
 * - evaporation：蒸发系数（相对 1.0）
 * - roughness：曼宁粗糙度近似（0~1，仅用于展示与蒸发/产流修正）
 * - snowCapacity：可持积雪等效水量（mm SWE）
 */
export const SURFACE_PROPERTIES = {
  grass: {
    label: "草地",
    infiltration: 18,
    retention: 2.0,
    interceptionCapacity: 1.2,
    soilCapacity: 70,
    drainage: 0.35,
    evaporation: 0.9,
    roughness: 0.85,
    snowCapacity: 55,
  },
  soil: {
    label: "土壤",
    infiltration: 28,
    retention: 3.0,
    interceptionCapacity: 0.6,
    soilCapacity: 95,
    drainage: 0.2,
    evaporation: 0.8,
    roughness: 0.9,
    snowCapacity: 50,
  },
  stone: {
    label: "石板路",
    infiltration: 2.5,
    retention: 0.8,
    interceptionCapacity: 0.15,
    soilCapacity: 6,
    drainage: 0.85,
    evaporation: 1.15,
    roughness: 0.45,
    snowCapacity: 22,
  },
  wood: {
    label: "木质平台",
    infiltration: 1.5,
    retention: 0.7,
    interceptionCapacity: 0.15,
    soilCapacity: 5,
    drainage: 0.9,
    evaporation: 1.1,
    roughness: 0.55,
    snowCapacity: 20,
  },
  roof: {
    label: "屋顶",
    infiltration: 0,
    retention: 0.5,
    interceptionCapacity: 0.05,
    soilCapacity: 1,
    drainage: 0.97,
    evaporation: 1.3,
    roughness: 0.35,
    snowCapacity: 30,
  },
  rock: {
    label: "岩石",
    infiltration: 0.8,
    retention: 0.5,
    interceptionCapacity: 0.1,
    soilCapacity: 3,
    drainage: 0.95,
    evaporation: 1.0,
    roughness: 0.7,
    snowCapacity: 18,
  },
  water: {
    label: "水面",
    infiltration: 0,
    retention: 50,
    interceptionCapacity: 0,
    soilCapacity: 0,
    drainage: 0.1,
    evaporation: 1.5,
    roughness: 0.1,
    snowCapacity: 10,
  },
  vegetation: {
    label: "植被",
    infiltration: 14,
    retention: 2.2,
    interceptionCapacity: 1.6,
    soilCapacity: 55,
    drainage: 0.4,
    evaporation: 0.95,
    roughness: 0.8,
    snowCapacity: 45,
  },
  wall: {
    label: "墙体",
    infiltration: 0,
    retention: 0.4,
    interceptionCapacity: 0.05,
    soilCapacity: 1,
    drainage: 0.95,
    evaporation: 1.2,
    roughness: 0.4,
    snowCapacity: 15,
  },
  generic: {
    label: "通用表面",
    infiltration: 6,
    retention: 1.0,
    interceptionCapacity: 0.3,
    soilCapacity: 10,
    drainage: 0.6,
    evaporation: 1.0,
    roughness: 0.6,
    snowCapacity: 25,
  },
};

export const SURFACE_TYPE_LABELS = Object.fromEntries(
  Object.entries(SURFACE_PROPERTIES).map(([id, p]) => [id, p.label]),
);

export function getSurfaceProps(type) {
  return SURFACE_PROPERTIES[type] ?? SURFACE_PROPERTIES.generic;
}

/** 地表能力描述符：写入 userData.environment，供水文与表面材质共用。 */
export function hydrologyDescriptor(type) {
  const p = getSurfaceProps(type);
  return {
    surfaceType: type in SURFACE_PROPERTIES ? type : "generic",
    permeability: p.infiltration / 30, // 归一化 0~1，便于展示
    infiltration: p.infiltration,
    retention: p.retention,
    interceptionCapacity: p.interceptionCapacity,
    soilCapacity: p.soilCapacity,
    drainageRate: p.drainage,
    evaporation: p.evaporation,
    roughness: p.roughness,
    snowCapacity: p.snowCapacity,
  };
}

/**
 * 水量平衡记录器（面积平均，单位 mm）。
 * 每个固定步长由 HydrologySystem 输入降水量、蒸发量、径流量与当前蓄水量，
 * diagnose() 用于验证 输入 = 蒸发 + 径流 + 蓄水变化（避免无来源产生/消失水量）。
 */
export class WaterBalance {
  constructor() {
    this.reset(0);
  }

  reset(storage = 0) {
    this.initialStorage = storage;
    this.lastStorage = storage;
    this.input = 0;
    this.evaporation = 0;
    this.runoff = 0;
    return this;
  }

  addInput(mm) {
    if (Number.isFinite(mm) && mm > 0) this.input += mm;
  }

  addEvaporation(mm) {
    if (Number.isFinite(mm) && mm > 0) this.evaporation += mm;
  }

  addRunoff(mm) {
    if (Number.isFinite(mm) && mm > 0) this.runoff += mm;
  }

  recordStorage(mm) {
    if (Number.isFinite(mm)) this.lastStorage = mm;
  }

  diagnose() {
    const deltaStorage = this.lastStorage - this.initialStorage;
    const expected = this.evaporation + this.runoff + deltaStorage;
    const imbalance = this.input - expected;
    return {
      input: this.input,
      evaporation: this.evaporation,
      runoff: this.runoff,
      deltaStorage,
      storage: this.lastStorage,
      imbalance,
      balanced: Math.abs(imbalance) <= Math.max(0.02, Math.abs(this.input) * 0.02),
    };
  }
}
