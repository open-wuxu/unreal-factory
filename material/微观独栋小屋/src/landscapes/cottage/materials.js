import * as THREE from "three";

/**
 * 共享材质表：莫兰迪柔和配色，哑光黏土质感。
 * 所有模块从同一份材质表取用，减少材质切换与显存占用。
 */
export function createMaterials() {
  const std = (color, options = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, ...options });
  const flat = (color, options = {}) => std(color, { flatShading: true, ...options });

  const materials = {
    // 房屋
    wall: std(0xf4ecdc, { roughness: 0.95 }),
    wallTrim: std(0xe8dcc7, { roughness: 0.95 }),
    foundation: std(0xb8ae9f),
    roof: std(0x614535, { roughness: 0.9 }),
    roofTrim: std(0x775640, { roughness: 0.9 }),
    roofShingle: std(0x6c4e3b, { roughness: 0.9 }),
    chimney: std(0xa98d7c, { roughness: 0.95 }),
    chimneyCap: std(0x867060),
    wood: std(0xa67a52),
    woodDark: std(0x84603f),
    woodLight: std(0xc19b71),
    door: std(0x9d6f49),
    doorPanel: std(0x8a6040),
    deckA: std(0xb68f67),
    deckB: std(0xac855d),
    deckFrame: std(0x8b6747),
    glass: std(0xb1c4c3, {
      roughness: 0.28,
      metalness: 0.05,
      emissive: 0xf6e4c0,
      emissiveIntensity: 0.14,
    }),
    mullion: std(0xf1e7d4),
    metal: std(0xb9965b, { roughness: 0.45, metalness: 0.55 }),
    lampGlow: std(0xffe2ae, { emissive: 0xffc97a, emissiveIntensity: 0.7, roughness: 0.6 }),

    // 院落与道具
    fencePost: std(0xb3926b),
    fenceRail: std(0xc4a47d),
    gate: std(0xb08e67),
    gateDark: std(0x987752),
    stone: flat(0xcac2b4),
    stoneWarm: flat(0xd3cbbc),
    stoneCool: flat(0xb9b1a4),
    soil: std(0x6c5341, { roughness: 0.98 }),

    // 植被
    leafA: flat(0x7f9d77),
    leafB: flat(0x8fab82),
    leafC: flat(0xa1b98f),
    leafD: flat(0x75936e),
    trunk: flat(0x735946),
    rockA: flat(0xb7afa2),
    rockB: flat(0xa59d91),
    rockC: flat(0xc2baad),
    stem: std(0x7f9a75, { roughness: 0.9 }),
    flowerPink: flat(0xd9a3a0),
    flowerYellow: flat(0xe4c67f),
    flowerLavender: flat(0xb4a5c5),
    flowerCream: flat(0xf2e8d6),
    flowerCoral: flat(0xd9a58d),
    /** 带顶点色的整株花卉材质：每株花单独成网格，便于被风场独立摆动 */
    flower: flat(0xffffff, { vertexColors: true, roughness: 0.88 }),
    grass: flat(0xffffff, { roughness: 0.92 }),
  };

  // 通用表面类型标签：供水文能力声明与季节变化使用，不依赖具体对象名称
  const surfaceTypes = {
    wall: "wall",
    wallTrim: "wall",
    foundation: "stone",
    roof: "roof",
    roofTrim: "roof",
    roofShingle: "roof",
    chimney: "stone",
    chimneyCap: "stone",
    wood: "wood",
    woodDark: "wood",
    woodLight: "wood",
    door: "wood",
    doorPanel: "wood",
    deckA: "wood",
    deckB: "wood",
    deckFrame: "wood",
    mullion: "wall",
    metal: "generic",
    fencePost: "wood",
    fenceRail: "wood",
    gate: "wood",
    gateDark: "wood",
    stone: "stone",
    stoneWarm: "stone",
    stoneCool: "stone",
    soil: "soil",
    leafA: "vegetation",
    leafB: "vegetation",
    leafC: "vegetation",
    leafD: "vegetation",
    trunk: "wood",
    rockA: "rock",
    rockB: "rock",
    rockC: "rock",
    stem: "vegetation",
    flowerPink: "vegetation",
    flowerYellow: "vegetation",
    flowerLavender: "vegetation",
    flowerCream: "vegetation",
    flowerCoral: "vegetation",
    flower: "vegetation",
    grass: "grass",
  };
  // 仅树冠叶片参与季节变色（保留花草与草地实例的顶点色）
  const seasonalKeys = new Set(["leafA", "leafB", "leafC", "leafD"]);
  for (const [key, material] of Object.entries(materials)) {
    const type = surfaceTypes[key];
    if (type) material.userData.surfaceType = type;
    if (seasonalKeys.has(key)) material.userData.seasonal = true;
  }
  return materials;
}
