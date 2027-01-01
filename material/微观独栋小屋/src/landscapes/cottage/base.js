import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createRandom, valueNoise2 } from "../../utils/random.js";
import { BASE, smoothstep, terrainHeight } from "./terrain.js";

const GRID = 36;
const SIDE_SEGMENTS = 28;

/** 方形沙盘四个侧面的基准边（逆时针排列，法线朝外）。 */
const SIDE_FACES = [
  { ox: -BASE.half, oz: BASE.half, dx: 1, dz: 0, nx: 0, nz: 1 }, // 南（正面）
  { ox: BASE.half, oz: BASE.half, dx: 0, dz: -1, nx: 1, nz: 0 }, // 东
  { ox: BASE.half, oz: -BASE.half, dx: -1, dz: 0, nx: 0, nz: -1 }, // 北
  { ox: -BASE.half, oz: -BASE.half, dx: 0, dz: 1, nx: -1, nz: 0 }, // 西
];

/** 草坡顶面：非索引三角面 + 逐面顶点色（低多边形草坪肌理）+ 细颗粒 UV。 */
function createGrassTop() {
  const rng = createRandom(7);
  const heights = [];
  const step = BASE.size / GRID;
  for (let j = 0; j <= GRID; j++) {
    const row = [];
    for (let i = 0; i <= GRID; i++) {
      const x = -BASE.half + i * step;
      const z = -BASE.half + j * step;
      row.push(terrainHeight(x, z));
    }
    heights.push(row);
  }

  const colorA = new THREE.Color(0xa9ba91);
  const colorB = new THREE.Color(0x90a57b);
  const colorC = new THREE.Color(0xb7c59f);
  const colorWarm = new THREE.Color(0xb2bd8d);
  const positions = [];
  const colors = [];
  const uvs = [];

  const point = (i, j) => new THREE.Vector3(-BASE.half + i * step, heights[j][i], -BASE.half + j * step);

  const emit = (a, b, c) => {
    const cx = (a.x + b.x + c.x) / 3;
    const cz = (a.z + b.z + c.z) / 3;
    const t = valueNoise2(cx * 0.42 + 5.2, cz * 0.42 + 9.7);
    const t2 = valueNoise2(cx * 1.3 - 2.4, cz * 1.3 + 6.1);
    const t3 = valueNoise2(cx * 0.28 - 8.4, cz * 0.28 + 1.6);
    const color = colorA.clone().lerp(colorB, t);
    if (t2 > 0.6) color.lerp(colorC, (t2 - 0.6) * 1.15);
    if (t3 > 0.66) color.lerp(colorWarm, (t3 - 0.66) * 0.9);
    color.multiplyScalar(0.95 + rng() * 0.1);
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (const p of [a, b, c]) {
      colors.push(color.r, color.g, color.b);
      uvs.push(p.x * 0.62 + 0.5, p.z * 0.62 + 0.5);
    }
  };

  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const a = point(i, j);
      const b = point(i, j + 1);
      const c = point(i + 1, j + 1);
      const d = point(i + 1, j);
      if ((i + j) % 2 === 0) {
        emit(a, b, c);
        emit(a, c, d);
      } else {
        emit(a, b, d);
        emit(b, c, d);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** 侧面岩层的确定性外凸量：四角、顶边、底边保持齐平，中段有低多边形起伏。 */
function strataOffset(sideIndex, t, y) {
  const cornerFade = Math.sin(Math.PI * t);
  const topFade = smoothstep(0, 0.2, -y);
  const bottomFade = smoothstep(0, 0.16, y + BASE.depth);
  const fade = cornerFade * topFade * bottomFade;
  const n1 = valueNoise2(t * 10 + sideIndex * 17.3 + 2.1, y * 2.4 + sideIndex * 5.7) - 0.5;
  const n2 = valueNoise2(t * 26 + sideIndex * 3.3, y * 5.5 + 1.9) - 0.5;
  const ledge = Math.max(0, valueNoise2(t * 5.5 + sideIndex * 9.1, y * 3.1 + 4.4) - 0.62) * 0.22;
  return fade * (n1 * 0.115 + n2 * 0.04 + ledge);
}

function sidePoint(side, t, y) {
  const offset = strataOffset(SIDE_FACES.indexOf(side), t, y);
  return new THREE.Vector3(
    side.ox + side.dx * t * BASE.size + side.nx * offset,
    y,
    side.oz + side.dz * t * BASE.size + side.nz * offset,
  );
}

/** 底座四个侧面：草皮 / 表土 / 黏土 / 岩石四层，逐面着色、带层理色带与低多边形起伏。 */
function createStrataGeometry() {
  const rng = createRandom(19);
  const positions = [];
  const colors = [];
  const uvs = [];
  const rockDark = new THREE.Color(0x67625c);
  const rockLight = new THREE.Color(0x9d958b);
  const clayLight = new THREE.Color(0xb39070);
  const layerAccents = {};
  for (const layer of BASE.layers) layerAccents[layer.key] = new THREE.Color(layer.accent ?? layer.color);
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const normal = new THREE.Vector3();

  const emit = (a, b, c, color, side, uv) => {
    tmpA.subVectors(b, a);
    tmpB.subVectors(c, a);
    normal.crossVectors(tmpA, tmpB);
    if (normal.x * side.nx + normal.z * side.nz < 0) {
      const swap = b;
      b = c;
      c = swap;
    }
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let k = 0; k < 3; k++) {
      colors.push(color.r, color.g, color.b);
      uvs.push(uv[k * 2], uv[k * 2 + 1]);
    }
  };

  for (let sIdx = 0; sIdx < SIDE_FACES.length; sIdx++) {
    const side = SIDE_FACES[sIdx];
    for (const layer of BASE.layers) {
      const rows = layer.rows;
      const grid = [];
      for (let r = 0; r <= rows; r++) {
        const y = layer.top + (layer.bottom - layer.top) * (r / rows);
        const row = [];
        for (let i = 0; i <= SIDE_SEGMENTS; i++) {
          row.push({ p: sidePoint(side, i / SIDE_SEGMENTS, y), t: i / SIDE_SEGMENTS, y });
        }
        grid.push(row);
      }

      for (let r = 0; r < rows; r++) {
        for (let i = 0; i < SIDE_SEGMENTS; i++) {
          const qa = grid[r][i];
          const qb = grid[r][i + 1];
          const qc = grid[r + 1][i + 1];
          const qd = grid[r + 1][i];

          const faceColor = (t, y) => {
            const color = new THREE.Color(layer.color);
            const accent = layerAccents[layer.key];
            // 层理：沿水平方向的低频色带，让地层不再是纯色叠加
            const band = valueNoise2(t * 3.8 + sIdx * 7.3 + 1.7, y * 13.5 + sIdx * 2.9);
            const band2 = valueNoise2(t * 9 + sIdx * 3.1, y * 24 + 5.3);
            if (layer.key === "rock") {
              color.lerp(rockDark, smoothstep(0.5, 0.85, band) * 0.65);
              color.lerp(rockLight, smoothstep(0.55, 0.9, band2) * 0.35);
            } else if (layer.key === "clay") {
              color.lerp(accent, smoothstep(0.45, 0.8, band) * 0.55);
              color.lerp(clayLight, smoothstep(0.6, 0.9, band2) * 0.4);
            } else if (layer.key === "topsoil") {
              color.lerp(accent, smoothstep(0.4, 0.8, band) * 0.55);
            } else {
              color.lerp(accent, smoothstep(0.55, 0.85, band) * 0.5);
            }
            color.multiplyScalar(0.87 + rng() * 0.22);
            return color;
          };

          const cx = (qa.t + qc.t) / 2;
          const cy = (qa.y + qc.y) / 2;
          emit(qa.p, qb.p, qc.p, faceColor(cx, cy), side, [
            qa.t * 4 + sIdx * 0.7, qa.y * 0.9,
            qb.t * 4 + sIdx * 0.7, qb.y * 0.9,
            qc.t * 4 + sIdx * 0.7, qc.y * 0.9,
          ]);
          emit(qa.p, qc.p, qd.p, faceColor((cx + qd.t) / 2, (cy + qd.y) / 2), side, [
            qa.t * 4 + sIdx * 0.7, qa.y * 0.9,
            qc.t * 4 + sIdx * 0.7, qc.y * 0.9,
            qd.t * 4 + sIdx * 0.7, qd.y * 0.9,
          ]);
        }
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

/** 岩层与土层里探出的低多边形石块，打破规整的侧面轮廓。 */
function createEmbeddedRocks() {
  const rng = createRandom(77);
  const rockPalette = [0x9b9389, 0x858078, 0xaaa297, 0x77716a];
  const soilPalette = [0x8f7a66, 0x7e6a58, 0x9a8570];
  const parts = [];

  for (let sIdx = 0; sIdx < SIDE_FACES.length; sIdx++) {
    const side = SIDE_FACES[sIdx];
    // 岩石层：较大的嵌入石块
    for (let k = 0; k < 7; k++) {
      const t = 0.07 + (0.86 * (k + 0.5)) / 7 + rng.range(-0.03, 0.03);
      const y = rng.range(-1.2, -0.78);
      const size = rng.range(0.13, 0.25);
      const g = new THREE.IcosahedronGeometry(1, 0);
      g.scale(size * rng.range(0.95, 1.3), size * rng.range(0.6, 0.86), size * rng.range(0.5, 0.72));
      g.rotateX(rng.range(-0.3, 0.3));
      g.rotateY(Math.atan2(side.nx, side.nz) + rng.range(-0.4, 0.4));
      g.rotateZ(rng.range(-0.25, 0.25));
      const px = side.ox + side.dx * t * BASE.size + side.nx * 0.015;
      const pz = side.oz + side.dz * t * BASE.size + side.nz * 0.015;
      g.translate(px, y, pz);

      const c = new THREE.Color(rng.pick(rockPalette)).multiplyScalar(0.9 + rng() * 0.16);
      const count = g.attributes.position.count;
      const colorAttr = new Float32Array(count * 3);
      for (let v = 0; v < count; v++) {
        colorAttr[v * 3] = c.r;
        colorAttr[v * 3 + 1] = c.g;
        colorAttr[v * 3 + 2] = c.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(colorAttr, 3));
      parts.push(g);
    }
    // 岩石层：半嵌的大块孤石（打破侧面直边）
    for (let k = 0; k < 2; k++) {
      const t = 0.17 + k * 0.62 + rng.range(-0.05, 0.05);
      const y = rng.range(-1.08, -0.86);
      const size = rng.range(0.25, 0.33);
      const g = new THREE.IcosahedronGeometry(1, 0);
      g.scale(size * rng.range(1.0, 1.35), size * rng.range(0.62, 0.78), size * rng.range(0.42, 0.52));
      g.rotateX(rng.range(-0.25, 0.25));
      g.rotateY(Math.atan2(side.nx, side.nz) + rng.range(-0.35, 0.35));
      g.rotateZ(rng.range(-0.2, 0.2));
      const px = side.ox + side.dx * t * BASE.size + side.nx * 0.005;
      const pz = side.oz + side.dz * t * BASE.size + side.nz * 0.005;
      g.translate(px, y, pz);
      const c = new THREE.Color(rng.pick(rockPalette)).multiplyScalar(0.9 + rng() * 0.16);
      const count = g.attributes.position.count;
      const colorAttr = new Float32Array(count * 3);
      for (let v = 0; v < count; v++) {
        colorAttr[v * 3] = c.r;
        colorAttr[v * 3 + 1] = c.g;
        colorAttr[v * 3 + 2] = c.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(colorAttr, 3));
      parts.push(g);
    }
    // 黏土 / 表土层：较小的碎石
    for (let k = 0; k < 5; k++) {
      const t = 0.1 + (0.8 * (k + 0.5)) / 5 + rng.range(-0.04, 0.04);
      const y = rng.range(-0.68, -0.28);
      const size = rng.range(0.045, 0.095);
      const g = new THREE.IcosahedronGeometry(1, 0);
      g.scale(size * rng.range(0.95, 1.35), size * rng.range(0.6, 0.86), size * rng.range(0.55, 0.75));
      g.rotateX(rng.range(-0.3, 0.3));
      g.rotateY(Math.atan2(side.nx, side.nz) + rng.range(-0.5, 0.5));
      g.rotateZ(rng.range(-0.3, 0.3));
      const px = side.ox + side.dx * t * BASE.size + side.nx * 0.006;
      const pz = side.oz + side.dz * t * BASE.size + side.nz * 0.006;
      g.translate(px, y, pz);
      const c = new THREE.Color(rng.pick(soilPalette)).multiplyScalar(0.88 + rng() * 0.18);
      const count = g.attributes.position.count;
      const colorAttr = new Float32Array(count * 3);
      for (let v = 0; v < count; v++) {
        colorAttr[v * 3] = c.r;
        colorAttr[v * 3 + 1] = c.g;
        colorAttr[v * 3 + 2] = c.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(colorAttr, 3));
      parts.push(g);
    }
  }

  return parts;
}

/** 底座下方的柔和落影贴图（Canvas 逐像素生成，无外部素材）。 */
function createGroundShadowTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(size, size);
  const half = (6 / 26) * size;
  const radius = 14;
  const sigma = 15;
  const [r, g, b] = [74, 58, 44];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const qx = Math.abs(x + 0.5 - size / 2) - (half - radius);
      const qy = Math.abs(y + 0.5 - size / 2) - (half - radius);
      const dist =
        Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
      const d = Math.max(dist, 0);
      const alpha = 0.36 * Math.exp(-(d * d) / (2 * sigma * sigma));
      const idx = (y * size + x) * 4;
      image.data[idx] = r;
      image.data[idx + 1] = g;
      image.data[idx + 2] = b;
      image.data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(image, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** 微缩地形底座：草坡顶面 + 四层侧面 + 岩层石块 + 底部封板 + 落影。 */
export function createBase(materials, { withShadow = true } = {}) {
  const group = new THREE.Group();
  group.name = "base";

  const vertexMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.95,
    metalness: 0,
    map: materials.textures?.ground ?? null,
  });

  const SURFACE = { wettable: true, snowable: true, frostable: true };

  const grass = new THREE.Mesh(createGrassTop(), vertexMaterial);
  grass.name = "grass-top";
  grass.receiveShadow = true;
  grass.castShadow = false;
  grass.userData.environment = { ...SURFACE };
  group.add(grass);

  // 嵌入石块：统一补全为 position + normal + uv + color 以便与地层合并
  const rockParts = createEmbeddedRocks().map((g) => {
    const normalized = g.index ? g.toNonIndexed() : g;
    if (!normalized.attributes.normal) normalized.computeVertexNormals();
    if (!normalized.attributes.uv) {
      normalized.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(normalized.attributes.position.count * 2), 2));
    }
    return normalized;
  });
  const strataParts = [createStrataGeometry(), ...rockParts];
  const strata = new THREE.Mesh(mergeGeometries(strataParts, false), vertexMaterial);
  strata.name = "strata";
  strata.receiveShadow = true;
  strata.castShadow = false;
  strata.userData.environment = { ...SURFACE };
  group.add(strata);
  strataParts.forEach((g) => g.dispose());

  const bottom = new THREE.Mesh(
    new THREE.PlaneGeometry(BASE.size, BASE.size),
    new THREE.MeshStandardMaterial({ color: 0x6b635b, roughness: 1 }),
  );
  bottom.rotation.x = Math.PI / 2;
  bottom.position.y = -BASE.depth;
  group.add(bottom);

  if (withShadow) {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 26),
      new THREE.MeshBasicMaterial({
        map: createGroundShadowTexture(),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    shadow.name = "ground-shadow";
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0.28, -BASE.depth - 0.03, -0.36);
    shadow.renderOrder = -1;
    shadow.userData.excludeFromBounds = true;
    group.add(shadow);
  }

  return group;
}
