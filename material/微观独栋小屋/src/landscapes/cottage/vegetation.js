import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HOUSE, YARD } from "./layout.js";
import { boxAt, createTubeGeometry, mergeParts, normalizeGeometry } from "../../utils/geometry.js";
import { createRandom } from "../../utils/random.js";
import { terrainHeight } from "./terrain.js";

/** 三棵高低错落的树：东侧由后向前逐渐变矮。 */
const TREE_DEFS = [
  {
    key: "tree-tall",
    x: 3.72,
    z: -3.08,
    phase: 0.4,
    trunk: {
      points: [
        [0, 0, 0],
        [-0.1, 0.7, 0.07],
        [-0.17, 1.4, 0.09],
        [-0.08, 2.02, 0.02],
      ],
      radii: [0.2, 0.16, 0.125, 0.08],
      limbs: [
        { a: [-0.12, 1.62, 0.05], b: [-0.58, 2.48, 0.34], r: [0.06, 0.026] },
        { a: [-0.1, 1.72, 0.03], b: [0.54, 2.52, 0.26], r: [0.055, 0.024] },
        { a: [-0.05, 1.72, 0.0], b: [0.02, 2.46, -0.58], r: [0.05, 0.022] },
      ],
    },
    blobs: [
      { p: [0.02, 3.12, 0.0], s: [1.3, 1.12, 1.22], ry: 0.3, key: "leafA" },
      { p: [-0.66, 2.72, 0.42], s: [0.84, 0.72, 0.82], ry: 1.4, key: "leafB" },
      { p: [0.72, 2.8, 0.34], s: [0.86, 0.76, 0.8], ry: 2.6, key: "leafC" },
      { p: [0.06, 2.86, -0.7], s: [0.86, 0.78, 0.8], ry: 4.0, key: "leafB" },
      { p: [0.14, 4.0, -0.04], s: [0.7, 0.62, 0.68], ry: 5.1, key: "leafC" },
    ],
  },
  {
    key: "tree-medium",
    x: 3.62,
    z: -0.95,
    phase: 2.1,
    trunk: {
      points: [
        [0, 0, 0],
        [0.09, 0.52, -0.03],
        [0.15, 1.02, -0.05],
        [0.1, 1.5, 0.02],
      ],
      radii: [0.15, 0.12, 0.095, 0.06],
      limbs: [
        { a: [-0.01, 1.3, 0.0], b: [-0.4, 1.94, 0.26], r: [0.045, 0.02] },
        { a: [0.1, 1.34, 0.0], b: [0.52, 1.96, -0.14], r: [0.045, 0.02] },
      ],
    },
    blobs: [
      { p: [0.1, 2.38, 0.0], s: [1.02, 0.88, 0.98], ry: 0.9, key: "leafB" },
      { p: [-0.46, 2.05, 0.3], s: [0.64, 0.56, 0.62], ry: 2.0, key: "leafC" },
      { p: [0.58, 2.12, -0.18], s: [0.66, 0.58, 0.64], ry: 3.3, key: "leafA" },
      { p: [0.08, 2.1, -0.5], s: [0.62, 0.55, 0.6], ry: 4.4, key: "leafC" },
      { p: [0.16, 2.94, 0.02], s: [0.52, 0.46, 0.5], ry: 5.6, key: "leafA" },
    ],
  },
  {
    key: "tree-small",
    x: 3.15,
    z: 1.3,
    phase: 3.6,
    trunk: {
      points: [
        [0, 0, 0],
        [-0.08, 0.4, 0.04],
        [-0.12, 0.8, 0.06],
        [-0.08, 1.1, 0.0],
      ],
      radii: [0.115, 0.09, 0.07, 0.045],
      limbs: [
        { a: [0.0, 0.95, 0.0], b: [-0.32, 1.42, 0.16], r: [0.035, 0.016] },
        { a: [-0.05, 1.0, 0.0], b: [0.3, 1.45, -0.1], r: [0.035, 0.016] },
      ],
    },
    blobs: [
      { p: [-0.06, 1.78, 0.02], s: [0.76, 0.66, 0.74], ry: 0.4, key: "leafC" },
      { p: [-0.42, 1.52, 0.2], s: [0.48, 0.42, 0.46], ry: 1.7, key: "leafA" },
      { p: [0.38, 1.58, -0.12], s: [0.5, 0.44, 0.48], ry: 2.9, key: "leafB" },
      { p: [-0.02, 2.2, 0.0], s: [0.4, 0.36, 0.38], ry: 4.1, key: "leafB" },
    ],
  },
];

const BUSHES = [
  { x: -2.95, z: -2.5, s: 0.36, key: "leafB" },
  { x: 1.95, z: -2.65, s: 0.32, key: "leafD" },
  { x: 2.55, z: 3.45, s: 0.33, key: "leafB" },
  { x: -4.05, z: 3.95, s: 0.31, key: "leafC" },
  { x: 0.72, z: 4.18, s: 0.28, key: "leafD" },
  { x: -2.55, z: -4.0, s: 0.36, key: "leafB" },
  { x: -5.25, z: 5.2, s: 0.42, key: "leafC" },
  { x: 5.15, z: -5.05, s: 0.38, key: "leafB" },
];

const ROCKS = [
  { x: 2.95, z: -1.7, s: 0.22, key: "rockB" },
  { x: 2.65, z: 0.45, s: 0.16, key: "rockC" },
  { x: -2.7, z: 0.62, s: 0.13, key: "rockA" },
  { x: -1.55, z: 4.35, s: 0.14, key: "rockB" },
  { x: -4.25, z: 2.05, s: 0.17, key: "rockA" },
  { x: 5.18, z: 4.95, s: 0.24, key: "rockB" },
  { x: -5.1, z: -5.0, s: 0.27, key: "rockC" },
  { x: 4.95, z: 5.25, s: 0.18, key: "rockA" },
  { x: -4.05, z: 1.15, s: 0.15, key: "rockC" },
];

const WILDFLOWERS = [
  { x: 2.72, z: -1.8, key: "flowerCream", h: 0.14 },
  { x: 2.5, z: 2.05, key: "flowerYellow", h: 0.13 },
  { x: 4.05, z: 0.55, key: "flowerPink", h: 0.15 },
  { x: -1.65, z: -3.75, key: "flowerLavender", h: 0.14 },
  { x: -3.75, z: 1.45, key: "flowerYellow", h: 0.13 },
  { x: 1.25, z: 3.95, key: "flowerCream", h: 0.14 },
  { x: -4.0, z: -1.85, key: "flowerPink", h: 0.15 },
  { x: -2.1, z: 3.9, key: "flowerLavender", h: 0.13 },
  { x: 5.15, z: 2.35, key: "flowerYellow", h: 0.15 },
  { x: -5.2, z: -3.55, key: "flowerCream", h: 0.14 },
  { x: 2.55, z: 5.15, key: "flowerPink", h: 0.13 },
  { x: 1.4, z: -5.05, key: "flowerLavender", h: 0.15 },
  { x: -5.25, z: 1.95, key: "flowerCream", h: 0.14 },
  { x: 5.1, z: -2.0, key: "flowerPink", h: 0.13 },
];

const FLOWER_COLORS = {
  flowerPink: 0xd9a3a0,
  flowerYellow: 0xe4c67f,
  flowerLavender: 0xb4a5c5,
  flowerCream: 0xf2e8d6,
  flowerCoral: 0xd9a58d,
};

/** 给非索引几何体写入统一顶点色（线性工作色彩空间），供 vertexColors 材质使用。 */
function tintGeometry(geometry, colorHex, brightness = 1) {
  const g = normalizeGeometry(geometry, false);
  const color = new THREE.Color(colorHex).multiplyScalar(brightness);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

/**
 * 单株低多边形花卉几何体：原点位于根部，茎、叶、花头合并为一个几何体（顶点色）。
 * 每株独立成网格，便于风场按各自的相位轻柔摆动。
 */
function createFlowerGeometry({ height, bloomRadius, bloomColor, leafCount = 2, leafSize = 1, stemRadius = 1, rng }) {
  const stemColor = 0x7f9a75;
  const leafColor = 0x88a47f;
  const stem = new THREE.CylinderGeometry(0.011 * stemRadius, 0.014 * stemRadius, height, 5);
  stem.translate(0, height / 2, 0);
  const parts = [tintGeometry(stem, stemColor)];

  const bloom = new THREE.IcosahedronGeometry(1, 0);
  bloom.scale(bloomRadius, bloomRadius * 0.76, bloomRadius);
  bloom.rotateY(rng.range(0, Math.PI * 2));
  bloom.translate(0, height + bloomRadius * 0.45, 0);
  parts.push(tintGeometry(bloom, bloomColor, rng.range(0.95, 1.05)));

  for (let k = 0; k < leafCount; k++) {
    const leaf = new THREE.IcosahedronGeometry(1, 0);
    leaf.scale(0.075 * leafSize, 0.02 * leafSize, 0.04 * leafSize);
    leaf.rotateZ(rng.sign() * rng.range(0.35, 0.75));
    leaf.rotateY(rng.range(0, Math.PI * 2));
    leaf.translate(
      rng.range(-0.03, 0.03) * leafSize,
      height * rng.range(0.28, 0.52),
      rng.range(-0.03, 0.03) * leafSize,
    );
    parts.push(tintGeometry(leaf, leafColor, rng.range(0.9, 1.08)));
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  return merged;
}

function tagFlowerWind(mesh, rng) {
  mesh.userData.environment = {
    ...(mesh.userData.environment ?? {}),
    windResponsive: true,
    wind: {
      kind: "flower",
      amplitude: rng.range(0.16, 0.24),
      frequency: rng.range(1.5, 2.1),
      phase: rng.range(0, Math.PI * 2),
    },
  };
}

function createTree(def, materials, blobGeometry) {
  const group = new THREE.Group();
  group.name = def.key;
  group.position.set(def.x, terrainHeight(def.x, def.z), def.z);
  group.userData.environment = {
    windResponsive: true,
    wind: {
      kind: "tree",
      amplitude: def.key === "tree-tall" ? 0.016 : def.key === "tree-medium" ? 0.02 : 0.027,
      frequency: 0.82 + def.phase * 0.08,
      phase: def.phase,
    },
  };

  const trunkParts = [
    createTubeGeometry(
      def.trunk.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      def.trunk.radii,
      6,
    ),
  ];
  for (const limb of def.trunk.limbs) {
    trunkParts.push(
      createTubeGeometry(
        [new THREE.Vector3(...limb.a), new THREE.Vector3(...limb.b)],
        limb.r,
        5,
      ),
    );
  }
  const trunkMesh = mergeParts(trunkParts, materials.trunk);
  trunkMesh.name = `${def.key}-trunk`;
  trunkParts.forEach((g) => g.dispose());
  group.add(trunkMesh);

  for (const blob of def.blobs) {
    const mesh = new THREE.Mesh(blobGeometry, materials[blob.key]);
    mesh.position.set(...blob.p);
    mesh.scale.set(...blob.s);
    mesh.rotation.set(0.08 * Math.sin(blob.ry * 3), blob.ry, 0.06 * Math.cos(blob.ry * 2));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

function createBushes(materials, blobGeometry) {
  const rng = createRandom(61);
  const buckets = new Map();
  const add = (key, geo) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(geo);
  };

  for (const bush of BUSHES) {
    const baseY = terrainHeight(bush.x, bush.z);
    const s = bush.s;
    const main = blobGeometry.clone();
    main.scale(s * 1.15, s * 0.9, s * 1.05);
    main.rotateY(rng.range(0, Math.PI * 2));
    main.translate(bush.x, baseY + s * 0.68, bush.z);
    add(bush.key, main);

    const side = blobGeometry.clone();
    side.scale(s * 0.72, s * 0.58, s * 0.68);
    side.rotateY(rng.range(0, Math.PI * 2));
    side.translate(
      bush.x + s * rng.range(-0.7, 0.7),
      baseY + s * 0.46,
      bush.z + s * rng.range(0.35, 0.65),
    );
    add(bush.key, side);
  }

  const group = new THREE.Group();
  group.name = "bushes";
  for (const [key, parts] of buckets) {
    const mesh = mergeParts(parts, materials[key]);
    if (mesh) group.add(mesh);
  }
  return group;
}

function createRocks(materials, blobGeometry) {
  const rng = createRandom(67);
  const buckets = new Map();
  const add = (key, geo) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(geo);
  };

  for (const rock of ROCKS) {
    const baseY = terrainHeight(rock.x, rock.z);
    const s = rock.s;
    const g = new THREE.IcosahedronGeometry(1, 0);
    g.scale(s * rng.range(0.95, 1.25), s * rng.range(0.62, 0.82), s * rng.range(0.82, 1.05));
    g.rotateX(rng.range(-0.2, 0.2));
    g.rotateY(rng.range(0, Math.PI * 2));
    g.rotateZ(rng.range(-0.15, 0.15));
    g.translate(rock.x, baseY + s * 0.34, rock.z);
    add(rock.key, g);
  }

  const group = new THREE.Group();
  group.name = "rocks";
  for (const [key, parts] of buckets) {
    const mesh = mergeParts(parts, materials[key]);
    if (mesh) group.add(mesh);
  }
  return group;
}

function createTuftGeometry() {
  const rng = createRandom(91);
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const h = rng.range(0.15, 0.24);
    const g = new THREE.ConeGeometry(0.026, h, 4, 1);
    g.translate(0, h / 2, 0);
    const tilt = rng.range(0.18, 0.42) * (i % 2 === 0 ? 1 : -1);
    const yaw = (i / 4) * Math.PI * 2 + rng.range(-0.4, 0.4);
    g.rotateZ(tilt);
    g.rotateY(yaw);
    g.translate(Math.cos(yaw) * 0.035, 0, -Math.sin(yaw) * 0.035);
    parts.push(normalizeGeometry(g));
  }
  return mergeGeometries(parts, false);
}

function isTuftClear(x, z) {
  const { x: hx, z: hz, halfW, halfD } = HOUSE;
  // 房屋与露台
  if (x > hx - halfW - 0.16 && x < hx + halfW + 0.16 && z > hz - halfD - 0.16 && z < hz + halfD + 0.04) return false;
  if (x > hx - 1.55 && x < hx + 1.55 && z > hz + halfD - 0.1 && z < hz + halfD + 1.2) return false;
  // 花坛
  const bed = YARD.flowerBed;
  if (
    Math.abs(x - bed.x) < bed.width / 2 + 0.14 &&
    Math.abs(z - bed.z) < bed.depth / 2 + 0.14
  )
    return false;
  // 石板路
  if (Math.abs(x - YARD.gateX) < 0.44 && z > 0.95 && z < 5.78) return false;
  // 木桌椅区域
  if (Math.hypot(x - YARD.table.x, z - YARD.table.z) < 0.98) return false;
  // 树干与灌木、石块
  for (const t of TREE_DEFS) if (Math.hypot(x - t.x, z - t.z) < 0.34) return false;
  for (const b of BUSHES) if (Math.hypot(x - b.x, z - b.z) < b.s + 0.08) return false;
  for (const r of ROCKS) if (Math.hypot(x - r.x, z - r.z) < r.s + 0.06) return false;
  // 院门门柱
  if (Math.hypot(x - (YARD.gateX - YARD.gateHalf), z - YARD.maxZ) < 0.22) return false;
  if (Math.hypot(x - (YARD.gateX + YARD.gateHalf), z - YARD.maxZ) < 0.22) return false;
  return true;
}

function createGrassTufts(materials) {
  const rng = createRandom(123);
  const tufts = [];
  let guard = 0;
  while (tufts.length < 44 && guard++ < 2400) {
    const x = rng.range(-4.42, 4.42);
    const z = rng.range(-4.32, 4.52);
    if (!isTuftClear(x, z)) continue;
    tufts.push({ x, z });
  }
  guard = 0;
  let outside = 0;
  while (outside < 18 && guard++ < 2400) {
    const x = rng.range(-5.72, 5.72);
    const z = rng.range(-5.72, 5.72);
    const inYard = x > YARD.minX - 0.12 && x < YARD.maxX + 0.12 && z > YARD.minZ - 0.12 && z < YARD.maxZ + 0.12;
    if (inYard || !isTuftClear(x, z)) continue;
    if (Math.abs(x) > 5.72 || Math.abs(z) > 5.72) continue;
    tufts.push({ x, z });
    outside++;
  }

  const geometry = createTuftGeometry();
  const mesh = new THREE.InstancedMesh(geometry, materials.grass, tufts.length);
  const dummy = new THREE.Object3D();
  const palette = [0x86a178, 0x93ac83, 0x7c9a71, 0x9db58b];
  const color = new THREE.Color();
  tufts.forEach((tuft, i) => {
    const y = terrainHeight(tuft.x, tuft.z);
    const s = rng.range(0.75, 1.35);
    dummy.position.set(tuft.x, y, tuft.z);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
    dummy.scale.set(s, s * rng.range(0.85, 1.15), s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    color.setHex(rng.pick(palette)).multiplyScalar(0.93 + rng() * 0.12);
    mesh.setColorAt(i, color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = "grass-tufts";
  mesh.userData.environment = {
    windResponsive: true,
    wind: { kind: "instanced", amplitude: 0.34, frequency: 1.55, phase: 0.0 },
  };
  return mesh;
}

function createWildflowers(materials) {
  const rng = createRandom(137);
  const group = new THREE.Group();
  group.name = "wildflowers";

  for (const f of WILDFLOWERS) {
    const gy = terrainHeight(f.x, f.z);
    const h = f.h * rng.range(0.9, 1.12);
    const r = rng.range(0.04, 0.052);
    const geometry = createFlowerGeometry({
      height: h,
      bloomRadius: r,
      bloomColor: FLOWER_COLORS[f.key],
      leafCount: 1,
      leafSize: 0.78,
      stemRadius: 0.85,
      rng,
    });
    const mesh = new THREE.Mesh(geometry, materials.flower);
    mesh.name = `wildflower-${f.key}`;
    mesh.position.set(f.x, gy, f.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    tagFlowerWind(mesh, rng);
    group.add(mesh);
  }
  return group;
}

function createFlowerBed(materials) {
  const rng = createRandom(149);
  const { x: cx, z: cz, width, depth } = YARD.flowerBed;
  const buckets = new Map();
  const add = (key, geo) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(geo);
  };

  const t = 0.07;
  const frameH = 0.16;
  const addBox = (key, w, h, d, x, y, z) => add(key, boxAt(w, h, d, x, y, z));

  // 木框
  addBox("woodLight", width, frameH, t, cx, frameH / 2, cz + depth / 2 - t / 2);
  addBox("woodLight", width, frameH, t, cx, frameH / 2, cz - depth / 2 + t / 2);
  addBox("woodLight", t, frameH, depth - t * 2, cx - width / 2 + t / 2, frameH / 2, cz);
  addBox("woodLight", t, frameH, depth - t * 2, cx + width / 2 - t / 2, frameH / 2, cz);
  // 角柱
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox("woodDark", 0.095, 0.22, 0.095, cx + sx * (width / 2 - 0.035), 0.11, cz + sz * (depth / 2 - 0.035));
    }
  }
  // 泥土
  addBox("soil", width - 0.14, 0.1, depth - 0.14, cx, 0.08, cz);

  const soilTop = 0.13;
  // 花坛里的绿丛
  const moundSpots = [
    { dx: -0.34, dz: -0.32, key: "leafB" },
    { dx: 0.3, dz: -0.26, key: "leafC" },
    { dx: 0.02, dz: 0.34, key: "leafA" },
  ];
  for (const m of moundSpots) {
    const g = new THREE.IcosahedronGeometry(1, 0);
    g.scale(0.18, 0.1, 0.16);
    g.rotateY(rng.range(0, Math.PI * 2));
    g.translate(cx + m.dx, soilTop + 0.03, cz + m.dz);
    add(m.key, g);
  }

  const group = new THREE.Group();
  group.name = "flower-bed";
  for (const [key, parts] of buckets) {
    const mesh = mergeParts(parts, materials[key]);
    if (mesh) group.add(mesh);
  }

  // 花坛花卉：每株花独立成网格，原位为根部，方便风场摆动
  const palette = ["flowerPink", "flowerCream", "flowerYellow", "flowerLavender", "flowerCoral"];
  const placed = [];
  let guard = 0;
  while (placed.length < 11 && guard++ < 400) {
    const dx = rng.range(-0.43, 0.43);
    const dz = rng.range(-0.43, 0.43);
    if (placed.some((p) => Math.hypot(p.dx - dx, p.dz - dz) < 0.16)) continue;
    placed.push({ dx, dz });
  }
  placed.forEach((p, i) => {
    const h = rng.range(0.2, 0.34) + (-p.dz / 0.5) * 0.05;
    const key = palette[i % palette.length];
    const r = rng.range(0.06, 0.085);
    const geometry = createFlowerGeometry({
      height: h,
      bloomRadius: r,
      bloomColor: FLOWER_COLORS[key],
      leafCount: 2,
      leafSize: 1.15,
      stemRadius: 1,
      rng,
    });
    const mesh = new THREE.Mesh(geometry, materials.flower);
    mesh.name = `flower-bed-${key}`;
    mesh.position.set(cx + p.dx, soilTop, cz + p.dz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    tagFlowerWind(mesh, rng);
    group.add(mesh);
  });
  return group;
}

/**
 * 植被子系统：三棵高低错落的小树、灌木、石块、草丛、野花与小院花坛。
 * 植物只通过 userData.environment 声明“可受风”与摆动参数，
 * 实际摇曳由独立天气模块（WindEffect）驱动，不在景观内写死风场逻辑。
 */
export function createVegetation(materials) {
  const group = new THREE.Group();
  group.name = "vegetation";

  const blobGeometry = new THREE.IcosahedronGeometry(1, 0);
  for (const def of TREE_DEFS) group.add(createTree(def, materials, blobGeometry));
  group.add(createBushes(materials, blobGeometry));
  group.add(createRocks(materials, blobGeometry));
  group.add(createGrassTufts(materials));
  group.add(createWildflowers(materials));
  group.add(createFlowerBed(materials));
  return group;
}
