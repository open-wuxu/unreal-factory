/**
 * 独栋小屋景观的空间布局常量。
 * 坐标约定：X 向东（默认镜头右前方），Z 向南（房屋正面朝向），Y 向上；1 单位 ≈ 沙盘里的 10 cm。
 */

export const HOUSE = {
  x: -0.5,
  z: -1.5,
  halfW: 1.8,
  halfD: 1.3,
  plinthH: 0.14,
  wallH: 1.46,
  gableRise: 1.14,
  roofOverhang: 0.34,
  roofOverhangX: 0.3,
  roofThickness: 0.11,
  deckWidth: 2.7,
  deckDepth: 0.85,
  deckTop: 0.14,
};

export const YARD = {
  minX: -4.6,
  maxX: 4.6,
  minZ: -4.5,
  maxZ: 4.7,
  gateX: -0.5,
  gateHalf: 0.65,
  fencePostHeight: 0.54,
  fencePostSpacing: 0.62,
  flowerBed: { x: -3.15, z: -0.35, width: 1.2, depth: 1.2 },
  table: { x: -3.25, z: 2.85 },
};

/** 石板小路：从露台台阶前（z≈1.1）蜿蜒到院门外（z≈5.9），dx 相对院门中心线。 */
export const PATH = {
  stones: [
    { dx: 0.0, z: 1.38, r: 0.27, key: "stoneWarm" },
    { dx: 0.07, z: 1.9, r: 0.24, key: "stone" },
    { dx: -0.03, z: 2.42, r: 0.27, key: "stoneCool" },
    { dx: 0.06, z: 2.94, r: 0.23, key: "stone" },
    { dx: -0.06, z: 3.46, r: 0.27, key: "stoneWarm" },
    { dx: -0.13, z: 3.98, r: 0.24, key: "stoneCool" },
    { dx: -0.02, z: 4.5, r: 0.27, key: "stone" },
    { dx: 0.07, z: 5.02, r: 0.25, key: "stoneWarm" },
    { dx: 0.0, z: 5.52, r: 0.28, key: "stoneCool" },
  ],
};

/** 生活化装饰物的落位（世界 / 局部坐标一致，默认朝向 rotation.y = 0）。 */
export const DECOR = {
  firewood: { x: 1.56, z: -0.62 },
  crate: { x: 1.78, z: 0.18, ry: 0.22 },
  lamps: [
    { x: 0.18, z: 4.05 },
    { x: -2.28, z: 0.62 },
  ],
  potFront: { x: -2.15, z: 0.14 },
  /** 花坛前的木质长椅（椅背朝南，面向花坛） */
  bench: { x: -3.15, z: 0.98 },
  /** 院门内侧的木信箱（开口朝院门外） */
  mailbox: { x: -1.78, z: 4.36 },
  /** 露台侧前方草坪上的黄铜洒水壶 */
  wateringCan: { x: 1.15, z: 0.95 },
  /** 前院草坪上的石质鸟浴盆 */
  birdbath: { x: 1.25, z: 2.4 },
};

/** 两丛开花的观赏灌木（绣球状花簇）。 */
export const FLOWER_BUSHES = [
  { x: -3.9, z: -2.9, s: 0.3, palette: ["flowerLavender", "flowerCream", "flowerPink"] },
  { x: 2.25, z: 2.2, s: 0.28, palette: ["flowerCream", "flowerPink", "flowerLavender"] },
];
