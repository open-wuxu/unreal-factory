/**
 * 独栋小屋景观的空间布局常量。
 * 坐标约定：X 向东（默认镜头右后方），Z 向南（房屋正面朝向），Y 向上；1 单位 ≈ 沙盘里的 10 cm。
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
