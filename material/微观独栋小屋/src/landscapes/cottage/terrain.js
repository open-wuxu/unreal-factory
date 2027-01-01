import { valueNoise2 } from "../../utils/random.js";

/** 方形沙盘底座尺寸与侧面分层（自上而下：草皮、表土、黏土、岩石）。 */
export const BASE = {
  size: 12,
  half: 6,
  depth: 1.3,
  layers: [
    { key: "turf", top: 0, bottom: -0.085, color: 0x93a87d, accent: 0x7f9869, rows: 1 },
    { key: "topsoil", top: -0.085, bottom: -0.36, color: 0x7d6049, accent: 0x6a503c, rows: 2 },
    { key: "clay", top: -0.36, bottom: -0.72, color: 0xa27e61, accent: 0x8f6c53, rows: 3 },
    { key: "rock", top: -0.72, bottom: -1.3, color: 0x8b837a, accent: 0x6f6a64, rows: 4 },
  ],
};

/** 院落内保持平整的区域，外侧是自然起伏的草坡。 */
const FLAT = { minX: -4.95, maxX: 4.95, minZ: -4.85, maxZ: 5.0 };

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 地形高度：院落内为 0，围栏外渐起草坡，底座最外缘回到 0 与侧面岩层贴合。 */
export function terrainHeight(x, z) {
  const dx = Math.max(FLAT.minX - x, 0, x - FLAT.maxX);
  const dz = Math.max(FLAT.minZ - z, 0, z - FLAT.maxZ);
  const d = Math.hypot(dx, dz);
  if (d <= 0) return 0;

  const edge = Math.min(BASE.half - Math.abs(x), BASE.half - Math.abs(z));
  if (edge <= 0) return 0;

  const ramp = smoothstep(0, 0.6, d) * smoothstep(0, 0.42, edge);
  if (ramp <= 0) return 0;

  const n1 = valueNoise2(x * 0.5 + 11.3, z * 0.5 - 4.1);
  const n2 = valueNoise2(x * 1.15 - 3.7, z * 1.15 + 8.2);
  return ramp * (0.06 + 0.17 * (0.65 * n1 + 0.35 * n2));
}

export { smoothstep };
