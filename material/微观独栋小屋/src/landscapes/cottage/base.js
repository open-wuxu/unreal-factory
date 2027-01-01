import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createRandom, valueNoise2 } from "../../utils/random.js";
import { BASE, smoothstep, terrainHeight } from "./terrain.js";

const GRID = 32;
const SIDE_SEGMENTS = 22;

/** 方形沙盘四个侧面的基准边（逆时针排列，法线朝外）。 */
const SIDE_FACES = [
  { ox: -BASE.half, oz: BASE.half, dx: 1, dz: 0, nx: 0, nz: 1 }, // 南（正面）
  { ox: BASE.half, oz: BASE.half, dx: 0, dz: -1, nx: 1, nz: 0 }, // 东
  { ox: BASE.half, oz: -BASE.half, dx: -1, dz: 0, nx: 0, nz: -1 }, // 北
  { ox: -BASE.half, oz: -BASE.half, dx: 0, dz: 1, nx: -1, nz: 0 }, // 西
];

/** 草坡顶面：非索引三角面 + 逐面顶点色，呈现 Low Poly 草坪肌理。 */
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
  const colorB = new THREE.Color(0x91a57c);
  const colorC = new THREE.Color(0xb5c39d);
  const positions = [];
  const colors = [];

  const point = (i, j) => new THREE.Vector3(-BASE.half + i * step, heights[j][i], -BASE.half + j * step);

  const emit = (a, b, c) => {
    const cx = (a.x + b.x + c.x) / 3;
    const cz = (a.z + b.z + c.z) / 3;
    const t = valueNoise2(cx * 0.42 + 5.2, cz * 0.42 + 9.7);
    const t2 = valueNoise2(cx * 1.3 - 2.4, cz * 1.3 + 6.1);
    const color = colorA.clone().lerp(colorB, t);
    if (t2 > 0.62) color.lerp(colorC, (t2 - 0.62) * 1.1);
    color.multiplyScalar(0.955 + rng() * 0.09);
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let k = 0; k < 3; k++) colors.push(color.r, color.g, color.b);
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
  return fade * (n1 * 0.1 + n2 * 0.036);
}

function sidePoint(side, t, y) {
  const offset = strataOffset(SIDE_FACES.indexOf(side), t, y);
  return new THREE.Vector3(
    side.ox + side.dx * t * BASE.size + side.nx * offset,
    y,
    side.oz + side.dz * t * BASE.size + side.nz * offset,
  );
}

/** 底座四个侧面：草皮 / 表土 / 黏土 / 岩石四层，逐面着色并带低多边形起伏。 */
function createStrataGeometry() {
  const rng = createRandom(19);
  const positions = [];
  const colors = [];
  const rockAccent = new THREE.Color(0x6f6a64);
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const normal = new THREE.Vector3();

  const emit = (a, b, c, color, side) => {
    tmpA.subVectors(b, a);
    tmpB.subVectors(c, a);
    normal.crossVectors(tmpA, tmpB);
    if (normal.x * side.nx + normal.z * side.nz < 0) {
      const swap = b;
      b = c;
      c = swap;
    }
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let k = 0; k < 3; k++) colors.push(color.r, color.g, color.b);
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
          row.push(sidePoint(side, i / SIDE_SEGMENTS, y));
        }
        grid.push(row);
      }

      for (let r = 0; r < rows; r++) {
        for (let i = 0; i < SIDE_SEGMENTS; i++) {
          const a = grid[r][i];
          const b = grid[r][i + 1];
          const c = grid[r + 1][i + 1];
          const d = grid[r + 1][i];

          const faceColor = () => {
            const color = new THREE.Color(layer.color);
            if (layer.key === "rock") color.lerp(rockAccent, rng() * 0.35);
            color.multiplyScalar(0.87 + rng() * 0.24);
            return color;
          };

          emit(a, b, c, faceColor(), side);
          emit(a, c, d, faceColor(), side);
        }
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** 岩层里探出的低多边形石块，打破规整的侧面轮廓。 */
function createEmbeddedRocks() {
  const rng = createRandom(77);
  const palette = [0x9b9389, 0x858078, 0xaaa297, 0x77716a];
  const parts = [];

  for (let sIdx = 0; sIdx < SIDE_FACES.length; sIdx++) {
    const side = SIDE_FACES[sIdx];
    for (let k = 0; k < 5; k++) {
      const t = 0.09 + (0.82 * (k + 0.5)) / 5 + rng.range(-0.03, 0.03);
      const y = rng.range(-1.15, -0.79);
      const size = rng.range(0.14, 0.25);
      const g = new THREE.IcosahedronGeometry(1, 0);
      g.scale(size * rng.range(0.95, 1.25), size * rng.range(0.62, 0.86), size * rng.range(0.55, 0.75));
      g.rotateX(rng.range(-0.3, 0.3));
      g.rotateY(Math.atan2(side.nx, side.nz) + rng.range(-0.4, 0.4));
      g.rotateZ(rng.range(-0.25, 0.25));
      const px = side.ox + side.dx * t * BASE.size + side.nx * 0.02;
      const pz = side.oz + side.dz * t * BASE.size + side.nz * 0.02;
      g.translate(px, y, pz);

      const c = new THREE.Color(rng.pick(palette)).multiplyScalar(0.92 + rng() * 0.14);
      const count = g.attributes.position.count;
      const colorAttr = new Float32Array(count * 3);
      for (let v = 0; v < count; v++) {
        colorAttr[v * 3] = c.r;
        colorAttr[v * 3 + 1] = c.g;
        colorAttr[v * 3 + 2] = c.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(colorAttr, 3));
      g.deleteAttribute("uv");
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
  });

  const SURFACE = { wettable: true, snowable: true, frostable: true };

  const grass = new THREE.Mesh(createGrassTop(), vertexMaterial);
  grass.name = "grass-top";
  grass.receiveShadow = true;
  grass.castShadow = false;
  grass.userData.environment = { ...SURFACE };
  group.add(grass);

  const strataParts = [createStrataGeometry(), ...createEmbeddedRocks()];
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
