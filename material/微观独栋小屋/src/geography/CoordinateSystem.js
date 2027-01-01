import * as THREE from "three";

/**
 * 统一坐标约定：
 * - Y 轴向上，1 世界单位 ≈ 1 米（微缩沙盘尺度）。
 * - 真实地理正北 = 世界 -Z，正东 = 世界 +X，正南 = 世界 +Z。
 * - 方位角一律以真北为 0°，顺时针增加：0° 北、90° 东、180° 南、270° 西。
 * - 景观朝向 orientation 表示景观正面（局部 +Z）朝向的方位角。
 */
export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export const TRUE_NORTH = Object.freeze(new THREE.Vector3(0, 0, -1));
export const TRUE_EAST = Object.freeze(new THREE.Vector3(1, 0, 0));

export function wrap360(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return ((n % 360) + 360) % 360;
}

export function wrap180(value) {
  return wrap360(value + 180) - 180;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

/** 方位角（真北 0°，顺时针）+ 高度角（度）→ 世界单位方向向量。 */
export function azimuthAltitudeToDirection(altitudeDeg, azimuthDeg, target = new THREE.Vector3()) {
  const alt = altitudeDeg * DEG2RAD;
  const az = azimuthDeg * DEG2RAD;
  const cosAlt = Math.cos(alt);
  return target.set(Math.sin(az) * cosAlt, Math.sin(alt), -Math.cos(az) * cosAlt);
}

/** 方向向量 → { altitude, azimuth }（方位角真北 0°，顺时针）。 */
export function directionToAzimuthAltitude(direction) {
  const d = direction.clone().normalize();
  const altitude = Math.asin(clamp(d.y, -1, 1)) * RAD2DEG;
  const azimuth = wrap360(Math.atan2(d.x, -d.z) * RAD2DEG);
  return { altitude, azimuth };
}

/**
 * 气象风向（来向，真北 0° 顺时针）→ 世界风场流向向量（风从该方向吹向反方向）。
 * 返回 { x, z, direction }，其中 direction 为世界 +X 朝 +Z 的 atan2 角（供渲染使用）。
 */
export function meteorologicalWindToWorld(speed, fromDirectionDeg) {
  const rad = wrap360(fromDirectionDeg) * DEG2RAD;
  // 来向单位向量（指向风源）：(sin θ, -cos θ)；流向取反：(-sin θ, cos θ)
  const fx = -Math.sin(rad);
  const fz = Math.cos(rad);
  return { x: fx * speed, z: fz * speed, unitX: fx, unitZ: fz, direction: Math.atan2(fz, fx) };
}

/** 世界风向向量 → 气象来向角（真北 0° 顺时针，0~360°）。 */
export function worldToMeteorologicalWind(x, z) {
  if (Math.abs(x) + Math.abs(z) < 1e-9) return 0;
  // 流向 (x,z) → 来向 (-x,-z)
  return wrap360(Math.atan2(-x, z) * RAD2DEG);
}

/**
 * 景观朝向（正面 +Z 所指方位角）→ 场景组绕 Y 轴的旋转角。
 * 朝向 0°（正面朝北 -Z）→ 旋转 π；180°（正面朝南 +Z）→ 旋转 0。
 */
export function orientationToRotationY(orientationDeg) {
  return Math.PI - wrap360(orientationDeg) * DEG2RAD;
}

/** 局部水平坐标 → 世界水平坐标（绕 Y 轴旋转 rotationY）。 */
export function localXZToWorld(lx, lz, rotationY) {
  const c = Math.cos(rotationY);
  const s = Math.sin(rotationY);
  return { x: c * lx + s * lz, z: -s * lx + c * lz };
}

/** 世界水平坐标 → 局部水平坐标。 */
export function worldXZToLocal(x, z, rotationY) {
  const c = Math.cos(rotationY);
  const s = Math.sin(rotationY);
  return { x: c * x - s * z, z: s * x + c * z };
}

/** 局部方向向量 → 世界方向向量（仅水平旋转）。 */
export function localVectorToWorldXZ(dx, dz, rotationY) {
  return localXZToWorld(dx, dz, rotationY);
}

/** 世界水平方向（x 东, z 南）→ 所在半球的方位角（真北 0° 顺时针）。 */
export function vectorToAzimuthFromNorth(x, z) {
  return wrap360(Math.atan2(x, -z) * RAD2DEG);
}
