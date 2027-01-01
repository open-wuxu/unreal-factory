import * as THREE from "three";
import { createTextures } from "./textures.js";

/**
 * 共享材质表：莫兰迪柔和配色，低饱和自然材质。
 * 所有模块从同一份材质表取用，减少材质切换与显存占用。
 * 木材 / 灰泥 / 石材 / 瓦面 / 泥土 / 树皮使用轻量级程序化纹理（近白灰度贴图）增强细节，
 * 不同材质具备不同的 roughness / metalness，避免统一塑料感。
 */
export function createMaterials() {
  const textures = createTextures();
  const std = (color, options = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...options });
  const flat = (color, options = {}) => std(color, { flatShading: true, ...options });

  const materials = {
    // 房屋
    wall: std(0xf6eee0, { roughness: 0.95, map: textures.plaster }),
    wallTrim: std(0xeadfcc, { roughness: 0.93, map: textures.plaster }),
    foundation: std(0xbcb2a3, { roughness: 0.94, map: textures.stone }),
    roof: std(0x664a39, { roughness: 0.9, map: textures.roof }),
    roofTrim: std(0x7d5b44, { roughness: 0.86, map: textures.wood }),
    /** 几何瓦片：白底 + 顶点色，逐片错落着色 */
    roofShingle: std(0xffffff, { vertexColors: true, roughness: 0.9, map: textures.roof }),
    chimney: std(0xaa8f7e, { roughness: 0.95, map: textures.stone }),
    chimneyCap: std(0x897260, { roughness: 0.92, map: textures.stone }),
    brick: std(0xa58a78, { roughness: 0.96, map: textures.stone }),
    wood: std(0xb08359, { roughness: 0.82, map: textures.wood }),
    woodDark: std(0x8a6543, { roughness: 0.86, map: textures.wood }),
    woodLight: std(0xc9a277, { roughness: 0.8, map: textures.wood }),
    door: std(0xa0714a, { roughness: 0.78, map: textures.wood }),
    doorPanel: std(0x875d3c, { roughness: 0.8, map: textures.wood }),
    deckA: std(0xbe976d, { roughness: 0.86, map: textures.wood }),
    deckB: std(0xb08a61, { roughness: 0.88, map: textures.wood }),
    deckFrame: std(0x8b6745, { roughness: 0.9, map: textures.wood }),
    glass: std(0xb1c4c3, {
      roughness: 0.16,
      metalness: 0.18,
      emissive: 0xf6e4c0,
      emissiveIntensity: 0.14,
    }),
    mullion: std(0xf2e9d7, { roughness: 0.9, map: textures.plaster }),
    metal: std(0xb9965b, { roughness: 0.42, metalness: 0.6 }),
    lampGlow: std(0xffe2ae, { emissive: 0xffc97a, emissiveIntensity: 0.7, roughness: 0.6 }),
    terracotta: std(0xbd8163, { roughness: 0.88, map: textures.stone }),
    ceramic: std(0xe9e2d3, { roughness: 0.32, metalness: 0.04 }),
    mat: std(0x806955, { roughness: 0.99, map: textures.soil }),
    /** 鼠尾草绿木百叶窗：为暖白墙面增加柔和的建筑色彩层次 */
    shutter: std(0x8c9d88, { roughness: 0.88, map: textures.wood }),
    /** 鸟浴盆水面：低粗糙度轻微反光 */
    water: std(0x9dbec1, { roughness: 0.12, metalness: 0.06 }),

    // 院落与道具
    fencePost: std(0xb5946c, { roughness: 0.88, map: textures.wood }),
    fenceRail: std(0xc7a77f, { roughness: 0.86, map: textures.wood }),
    gate: std(0xb08e66, { roughness: 0.86, map: textures.wood }),
    gateDark: std(0x977650, { roughness: 0.88, map: textures.wood }),
    stone: flat(0xcdc5b7, { roughness: 0.86, map: textures.stone }),
    stoneWarm: flat(0xd5cdbf, { roughness: 0.86, map: textures.stone }),
    stoneCool: flat(0xbcb4a7, { roughness: 0.88, map: textures.stone }),
    soil: std(0x7b604c, { roughness: 0.98, map: textures.soil }),
    dirt: std(0x9c8c73, { roughness: 0.98, map: textures.soil }),

    // 植被
    leafA: flat(0x7fa078, { roughness: 0.9 }),
    leafB: flat(0x93b086, { roughness: 0.9 }),
    leafC: flat(0xaac296, { roughness: 0.9 }),
    leafD: flat(0x6e8e6b, { roughness: 0.9 }),
    leafE: flat(0x88a27e, { roughness: 0.9 }),
    trunk: flat(0x7a5e49, { roughness: 0.95, map: textures.bark }),
    rockA: flat(0xbcb4a6, { roughness: 0.9, map: textures.stone }),
    rockB: flat(0xaaa294, { roughness: 0.92, map: textures.stone }),
    rockC: flat(0xc7bfb1, { roughness: 0.9, map: textures.stone }),
    stem: std(0x7f9a75, { roughness: 0.9 }),
    flowerPink: flat(0xdfa9a4, { roughness: 0.86 }),
    flowerYellow: flat(0xe8cc88, { roughness: 0.86 }),
    flowerLavender: flat(0xbcafce, { roughness: 0.86 }),
    flowerCream: flat(0xf4ebda, { roughness: 0.86 }),
    flowerCoral: flat(0xdfa98f, { roughness: 0.86 }),
    /** 带顶点色的整株花卉材质：每株花单独成网格，便于被风场独立摆动 */
    flower: flat(0xffffff, { vertexColors: true, roughness: 0.86, side: THREE.DoubleSide }),
    grass: flat(0xffffff, { roughness: 0.9, side: THREE.DoubleSide }),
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
    brick: "stone",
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
    terracotta: "stone",
    ceramic: "generic",
    mat: "generic",
    shutter: "wood",
    water: "generic",
    fencePost: "wood",
    fenceRail: "wood",
    gate: "wood",
    gateDark: "wood",
    stone: "stone",
    stoneWarm: "stone",
    stoneCool: "stone",
    soil: "soil",
    dirt: "soil",
    leafA: "vegetation",
    leafB: "vegetation",
    leafC: "vegetation",
    leafD: "vegetation",
    leafE: "vegetation",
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
  // 仅树冠与叶簇参与季节变色（保留花草与草地实例的顶点色）
  const seasonalKeys = new Set(["leafA", "leafB", "leafC", "leafD", "leafE"]);
  for (const [key, material] of Object.entries(materials)) {
    const type = surfaceTypes[key];
    if (type) material.userData.surfaceType = type;
    if (seasonalKeys.has(key)) material.userData.seasonal = true;
  }
  // 程序化纹理表供底座（草坡 / 地层）复用，避免重复生成贴图
  materials.textures = textures;
  return materials;
}
