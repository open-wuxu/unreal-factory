/**
 * 场景基准常量。
 * 坐标约定：X 向东（默认镜头右后方），Z 向南（房屋正面朝向），Y 向上；1 单位 ≈ 沙盘里的 10 cm。
 */

export const COLORS = {
  background: 0xece7dc,
  hemiSky: 0xfff7ea,
  hemiGround: 0xb6a88f,
  sun: 0xfff0d8,
};

export const CAMERA = {
  /** 默认 45° 等距俯视：视线方向 (1, 1, 1) */
  direction: [1, 1, 1],
  distance: 22,
  /** 轨道中心取沙盘投影的视觉中心，使画面上下留白均衡 */
  target: [0, -0.65, 0],
  /** zoom = 1 时画面高度容纳的垂直世界尺寸（会随宽高比自动放大） */
  frustumHeight: 13.4,
  /** 竖屏时保证沙盘完整呈现所需的最小水平世界尺寸 */
  minWidth: 18.4,
  minZoom: 1,
  maxZoom: 3.4,
  minPolarAngle: 0.68,
  maxPolarAngle: 1.18,
  autoRotateSpeed: 0.75,
};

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
