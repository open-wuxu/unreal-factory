import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { DECOR, FLOWER_BUSHES, HOUSE, PATH, YARD } from "./layout.js";
import {
  boxAt,
  createTubeGeometry,
  mergeParts,
  normalizeGeometry,
  paintGeometry,
} from "../../utils/geometry.js";
import { createRandom, valueNoise2 } from "../../utils/random.js";
import { terrainHeight } from "./terrain.js";

/** 三棵高低错落的树：东侧由后向前逐渐变矮，均为弯曲主干 + 树根 + 主枝 / 细枝 + 多层叶簇。 */
const TREE_DEFS = [
  {
    key: "tree-tall",
    x: 3.72,
    z: -3.08,
    phase: 0.4,
    amplitude: 0.016,
    trunk: {
      points: [
        [0, 0, 0],
        [-0.05, 0.5, 0.04],
        [-0.15, 1.05, 0.09],
        [-0.19, 1.55, 0.07],
        [-0.1, 2.0, 0.01],
        [-0.02, 2.42, -0.04],
      ],
      radii: [0.27, 0.215, 0.17, 0.135, 0.105, 0.075],
      roots: [
        { a: [0.02, 0.16, 0.0], b: [0.34, -0.04, 0.1], r: [0.1, 0.032] },
        { a: [-0.04, 0.14, 0.06], b: [-0.2, -0.04, 0.36], r: [0.085, 0.028] },
        { a: [-0.03, 0.14, -0.08], b: [-0.12, -0.04, -0.34], r: [0.08, 0.026] },
        { a: [0.04, 0.13, 0.02], b: [0.24, -0.04, -0.2], r: [0.075, 0.025] },
      ],
      limbs: [
        { pts: [[-0.14, 1.55, 0.06], [-0.4, 1.95, 0.24], [-0.62, 2.42, 0.36]], r: [0.075, 0.05, 0.026] },
        { pts: [[-0.1, 1.7, 0.03], [0.24, 2.05, 0.2], [0.56, 2.45, 0.3]], r: [0.07, 0.048, 0.024] },
        { pts: [[-0.06, 1.72, 0.0], [0.0, 2.1, -0.3], [0.04, 2.48, -0.56]], r: [0.065, 0.045, 0.022] },
        { pts: [[-0.12, 1.85, 0.02], [-0.42, 2.2, -0.18], [-0.56, 2.6, -0.34]], r: [0.055, 0.038, 0.02] },
      ],
      twigs: [
        { pts: [[-0.42, 2.0, 0.25], [-0.66, 2.2, 0.14]], r: [0.03, 0.014] },
        { pts: [[-0.5, 2.18, 0.28], [-0.48, 2.55, 0.5]], r: [0.028, 0.013] },
        { pts: [[0.3, 2.1, 0.22], [0.52, 2.04, 0.42]], r: [0.028, 0.013] },
        { pts: [[0.4, 2.22, 0.25], [0.72, 2.5, 0.16]], r: [0.026, 0.012] },
        { pts: [[0.0, 2.2, -0.36], [0.14, 2.05, -0.62]], r: [0.026, 0.012] },
        { pts: [[-0.03, 2.32, -0.44], [-0.18, 2.6, -0.5]], r: [0.024, 0.012] },
        { pts: [[-0.36, 2.1, -0.14], [-0.62, 2.2, -0.06]], r: [0.024, 0.012] },
      ],
    },
    blobs: [
      { p: [0.0, 3.32, -0.02], s: [1.0, 0.86, 0.96], ry: 0.3, key: "leafA" },
      { p: [-0.62, 2.92, 0.38], s: [0.66, 0.54, 0.62], ry: 1.4, key: "leafB" },
      { p: [0.68, 2.98, 0.34], s: [0.7, 0.58, 0.64], ry: 2.6, key: "leafC" },
      { p: [0.06, 3.04, -0.66], s: [0.68, 0.56, 0.62], ry: 4.0, key: "leafB" },
      { p: [-0.5, 3.52, -0.32], s: [0.56, 0.46, 0.52], ry: 0.9, key: "leafD" },
      { p: [0.5, 3.62, 0.22], s: [0.54, 0.44, 0.5], ry: 2.2, key: "leafC" },
      { p: [0.04, 3.92, 0.04], s: [0.6, 0.48, 0.54], ry: 3.5, key: "leafA" },
      { p: [-0.28, 4.12, 0.1], s: [0.42, 0.35, 0.4], ry: 5.1, key: "leafE" },
      { p: [0.4, 3.3, -0.36], s: [0.46, 0.38, 0.42], ry: 1.9, key: "leafD" },
      { p: [-0.74, 2.64, -0.06], s: [0.42, 0.34, 0.38], ry: 4.6, key: "leafA" },
      { p: [-0.96, 3.12, 0.16], s: [0.36, 0.3, 0.34], ry: 2.4, key: "leafD" },
      { p: [0.34, 2.72, 0.86], s: [0.4, 0.34, 0.38], ry: 5.3, key: "leafA" },
      { p: [0.86, 3.34, -0.38], s: [0.38, 0.32, 0.36], ry: 1.1, key: "leafB" },
    ],
  },
  {
    key: "tree-medium",
    x: 3.62,
    z: -0.95,
    phase: 2.1,
    amplitude: 0.02,
    trunk: {
      points: [
        [0, 0, 0],
        [0.05, 0.42, -0.02],
        [0.13, 0.85, -0.05],
        [0.16, 1.25, -0.03],
        [0.1, 1.6, 0.02],
      ],
      radii: [0.21, 0.165, 0.13, 0.1, 0.07],
      roots: [
        { a: [0.02, 0.13, 0.0], b: [0.28, -0.04, 0.08], r: [0.08, 0.026] },
        { a: [-0.02, 0.12, 0.04], b: [-0.14, -0.04, 0.28], r: [0.07, 0.024] },
        { a: [0.0, 0.12, -0.04], b: [0.06, -0.04, -0.26], r: [0.065, 0.022] },
      ],
      limbs: [
        { pts: [[0.12, 1.2, 0.0], [0.34, 1.6, 0.16], [0.56, 2.0, 0.26]], r: [0.06, 0.042, 0.022] },
        { pts: [[0.1, 1.28, 0.0], [-0.2, 1.65, 0.18], [-0.46, 2.0, 0.3]], r: [0.058, 0.04, 0.02] },
        { pts: [[0.12, 1.35, 0.0], [-0.06, 1.72, -0.28], [-0.12, 2.05, -0.52]], r: [0.05, 0.035, 0.018] },
      ],
      twigs: [
        { pts: [[0.36, 1.62, 0.17], [0.44, 1.9, 0.42]], r: [0.025, 0.012] },
        { pts: [[-0.22, 1.68, 0.2], [-0.4, 1.68, 0.42]], r: [0.024, 0.012] },
        { pts: [[-0.08, 1.78, -0.32], [0.12, 1.92, -0.5]], r: [0.022, 0.011] },
        { pts: [[0.3, 1.56, 0.14], [0.18, 1.78, 0.34]], r: [0.02, 0.01] },
      ],
    },
    blobs: [
      { p: [0.1, 2.42, 0.0], s: [0.86, 0.72, 0.82], ry: 0.9, key: "leafB" },
      { p: [-0.46, 2.12, 0.3], s: [0.6, 0.5, 0.56], ry: 2.0, key: "leafC" },
      { p: [0.58, 2.18, -0.14], s: [0.62, 0.52, 0.58], ry: 3.3, key: "leafA" },
      { p: [0.06, 2.1, -0.54], s: [0.56, 0.48, 0.54], ry: 4.4, key: "leafC" },
      { p: [-0.36, 2.72, -0.2], s: [0.48, 0.4, 0.44], ry: 0.4, key: "leafD" },
      { p: [0.36, 2.9, 0.12], s: [0.5, 0.42, 0.46], ry: 1.8, key: "leafA" },
      { p: [0.2, 2.28, 0.48], s: [0.44, 0.38, 0.42], ry: 3.0, key: "leafD" },
      { p: [-0.1, 2.62, 0.34], s: [0.4, 0.34, 0.36], ry: 4.9, key: "leafE" },
      { p: [-0.74, 2.34, -0.34], s: [0.38, 0.32, 0.36], ry: 2.8, key: "leafB" },
      { p: [0.84, 2.46, 0.28], s: [0.4, 0.34, 0.36], ry: 0.6, key: "leafC" },
    ],
  },
  {
    key: "tree-small",
    x: 3.15,
    z: 1.3,
    phase: 3.6,
    amplitude: 0.027,
    trunk: {
      points: [
        [0, 0, 0],
        [-0.04, 0.32, 0.03],
        [-0.1, 0.68, 0.06],
        [-0.13, 0.98, 0.04],
        [-0.09, 1.26, 0.0],
      ],
      radii: [0.16, 0.125, 0.095, 0.075, 0.052],
      roots: [
        { a: [0.01, 0.1, 0.0], b: [0.2, -0.03, 0.06], r: [0.06, 0.02] },
        { a: [-0.01, 0.1, 0.02], b: [-0.1, -0.03, 0.2], r: [0.05, 0.018] },
        { a: [0.0, 0.1, -0.02], b: [0.05, -0.03, -0.18], r: [0.05, 0.018] },
      ],
      limbs: [
        { pts: [[-0.08, 0.98, 0.02], [0.12, 1.35, 0.14], [0.36, 1.62, 0.22]], r: [0.045, 0.032, 0.017] },
        { pts: [[-0.1, 1.02, 0.03], [-0.3, 1.36, 0.16], [-0.46, 1.6, 0.26]], r: [0.042, 0.03, 0.016] },
        { pts: [[-0.1, 1.08, 0.0], [-0.16, 1.4, -0.22], [-0.22, 1.68, -0.38]], r: [0.036, 0.026, 0.014] },
      ],
      twigs: [
        { pts: [[0.12, 1.36, 0.15], [0.26, 1.58, 0.4]], r: [0.018, 0.009] },
        { pts: [[-0.3, 1.38, 0.17], [-0.42, 1.45, 0.4]], r: [0.017, 0.009] },
        { pts: [[-0.16, 1.42, -0.22], [-0.02, 1.56, -0.42]], r: [0.016, 0.008] },
        { pts: [[-0.06, 1.2, 0.1], [-0.02, 1.42, 0.2]], r: [0.016, 0.008] },
      ],
    },
    blobs: [
      { p: [-0.06, 1.9, 0.02], s: [0.68, 0.58, 0.66], ry: 0.4, key: "leafC" },
      { p: [-0.44, 1.62, 0.24], s: [0.48, 0.4, 0.44], ry: 1.7, key: "leafA" },
      { p: [0.4, 1.68, -0.1], s: [0.5, 0.42, 0.46], ry: 2.9, key: "leafB" },
      { p: [-0.02, 2.24, 0.0], s: [0.42, 0.36, 0.4], ry: 4.1, key: "leafB" },
      { p: [0.22, 2.0, 0.34], s: [0.38, 0.32, 0.34], ry: 5.2, key: "leafD" },
      { p: [-0.34, 2.02, -0.26], s: [0.36, 0.3, 0.32], ry: 0.8, key: "leafE" },
      { p: [0.14, 1.52, 0.34], s: [0.34, 0.28, 0.32], ry: 3.6, key: "leafC" },
      { p: [0.52, 1.82, 0.24], s: [0.32, 0.27, 0.3], ry: 1.5, key: "leafE" },
      { p: [-0.52, 1.78, -0.2], s: [0.3, 0.26, 0.28], ry: 3.9, key: "leafD" },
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
  { x: 4.1, z: -4.05, s: 0.3, key: "leafD" },
  { x: -4.22, z: -1.5, s: 0.27, key: "leafD" },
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
  { x: 5.45, z: -2.4, s: 0.2, key: "rockA" },
  { x: -5.5, z: 1.6, s: 0.19, key: "rockB" },
  { x: 0.9, z: -5.5, s: 0.24, key: "rockC" },
  { x: -3.2, z: 5.45, s: 0.17, key: "rockA" },
  { x: 3.45, z: 5.5, s: 0.15, key: "rockB" },
];

/** 裸露泥土地块（中心 + 半径），均位于建筑 / 石板路之外。 */
const DIRT_PATCHES = [
  { x: 3.72, z: -3.08, r: 0.5 },
  { x: 3.62, z: -0.95, r: 0.42 },
  { x: 3.15, z: 1.3, r: 0.36 },
  { x: -4.1, z: -3.9, r: 0.38 },
  { x: 4.95, z: -4.95, r: 0.32 },
  { x: -1.5, z: 5.45, r: 0.3 },
];

const FLOWER_COLORS = {
  flowerPink: 0xdfa9a4,
  flowerYellow: 0xe8cc88,
  flowerLavender: 0xbcafce,
  flowerCream: 0xf4ebda,
  flowerCoral: 0xdfa98f,
};
const FLOWER_KEYS = ["flowerPink", "flowerCream", "flowerYellow", "flowerPink", "flowerLavender", "flowerCoral"];

/** 给非索引几何体写入统一顶点色，供 vertexColors 材质使用。 */
function tinted(geometry, colorHex, brightness = 1) {
  const g = normalizeGeometry(geometry, false);
  return paintGeometry(g, colorHex, brightness);
}

/** 生成 5 种带顶点扰动的不规则低多边形叶簇（共享几何体，避免规则球形）。 */
function createBlobVariants() {
  const variants = [];
  for (const seed of [3, 11, 19, 27, 41]) {
    const rng = createRandom(seed);
    const g = new THREE.IcosahedronGeometry(1, 0);
    const pos = g.attributes.position;
    const offsets = new Map();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
      let o = offsets.get(key);
      if (!o) {
        const s = 1 + rng.range(-0.22, 0.18);
        o = [x * s * rng.range(0.9, 1.1), y * s * rng.range(0.84, 1.12), z * s * rng.range(0.9, 1.1)];
        offsets.set(key, o);
      }
      pos.setXYZ(i, o[0], o[1], o[2]);
    }
    g.computeVertexNormals();
    variants.push(g);
  }
  return variants;
}

/** 单株花卉几何体：简化花瓣 + 花心 + 花茎 + 叶片（顶点色合并为一个几何体）。 */
function createFlowerGeometry({
  height,
  bloomRadius,
  bloomColor,
  style = "round",
  leafCount = 2,
  leafSize = 1,
  stemRadius = 1,
  rng,
  centerColor = 0xe6c878,
}) {
  const stemColor = 0x7f9a75;
  const leafColor = 0x88a47f;
  const parts = [];

  // 花茎
  const stem = new THREE.CylinderGeometry(0.008 * stemRadius, 0.012 * stemRadius, height, 5, 1, true);
  stem.translate(0, height / 2, 0);
  parts.push(tinted(stem, stemColor));

  // 花瓣
  const petalSpec =
    style === "daisy"
      ? { count: 7, L: bloomRadius * 1.7, w: bloomRadius * 0.56, lift: bloomRadius * 0.14, tilt: 0.16 }
      : style === "cup"
        ? { count: 4, L: bloomRadius * 1.25, w: bloomRadius * 0.92, lift: bloomRadius * 0.08, tilt: 0.95 }
        : { count: 5, L: bloomRadius * 1.55, w: bloomRadius * 0.95, lift: bloomRadius * 0.42, tilt: 0.2 };
  const bloomY = height + bloomRadius * 0.12;
  const petalRng = rng;
  for (let k = 0; k < petalSpec.count; k++) {
    const L = petalSpec.L;
    const w = petalSpec.w;
    const lift = petalSpec.lift;
    const petal = new THREE.BufferGeometry();
    petal.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [
          0, 0, 0.004, -w / 2, lift, L * 0.55, 0, lift * 1.25, L,
          0, 0, 0.004, 0, lift * 1.25, L, w / 2, lift, L * 0.55,
        ],
        3,
      ),
    );
    petal.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(12), 2));
    petal.computeVertexNormals();
    petal.rotateX(-petalSpec.tilt);
    petal.rotateY((k / petalSpec.count) * Math.PI * 2 + petalRng.range(-0.1, 0.1));
    petal.translate(0, bloomY, 0);
    parts.push(tinted(petal, bloomColor, petalRng.range(0.93, 1.06)));
  }

  // 花心
  const center = new THREE.OctahedronGeometry(bloomRadius * 0.42, 0);
  center.scale(1, 0.62, 1);
  center.translate(0, height + bloomRadius * (style === "cup" ? 0.24 : 0.36), 0);
  parts.push(tinted(center, style === "cup" ? bloomColor : centerColor, 1.02));

  // 叶片
  for (let k = 0; k < leafCount; k++) {
    const L = 0.075 * leafSize * rng.range(0.85, 1.2);
    const w = 0.032 * leafSize * rng.range(0.85, 1.15);
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([0, 0, 0, -w / 2, 0.012, L * 0.5, 0, 0.006, L, 0, 0, 0, 0, 0.006, L, w / 2, 0.012, L * 0.5], 3),
    );
    leaf.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(12), 2));
    leaf.computeVertexNormals();
    leaf.rotateX(-0.28);
    leaf.rotateY(rng.range(0, Math.PI * 2));
    leaf.translate(rng.range(-0.015, 0.015), height * rng.range(0.22, 0.5), rng.range(-0.015, 0.015));
    parts.push(tinted(leaf, leafColor, rng.range(0.88, 1.08)));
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

function createTree(def, materials, blobVariants) {
  const group = new THREE.Group();
  group.name = def.key;
  group.position.set(def.x, terrainHeight(def.x, def.z), def.z);
  group.userData.environment = {
    windResponsive: true,
    wind: {
      kind: "tree",
      amplitude: def.amplitude,
      frequency: 0.82 + def.phase * 0.08,
      phase: def.phase,
    },
  };

  const trunkParts = [
    createTubeGeometry(
      def.trunk.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      def.trunk.radii,
      7,
    ),
  ];
  for (const root of def.trunk.roots) {
    trunkParts.push(
      createTubeGeometry([new THREE.Vector3(...root.a), new THREE.Vector3(...root.b)], root.r, 5),
    );
  }
  for (const limb of def.trunk.limbs) {
    trunkParts.push(
      createTubeGeometry(
        limb.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
        limb.r,
        5,
      ),
    );
  }
  for (const twig of def.trunk.twigs) {
    trunkParts.push(
      createTubeGeometry([new THREE.Vector3(...twig.pts[0]), new THREE.Vector3(...twig.pts[1])], twig.r, 4),
    );
  }
  const trunkMesh = mergeParts(trunkParts, materials.trunk);
  trunkMesh.name = `${def.key}-trunk`;
  trunkParts.forEach((g) => g.dispose());
  group.add(trunkMesh);

  // 树冠：按材质合并叶簇
  const buckets = new Map();
  const rng = createRandom(Math.round(def.phase * 1000) + 7);
  def.blobs.forEach((blob, i) => {
    const variant = blobVariants[(i + Math.round(def.phase * 3)) % blobVariants.length];
    const g = variant.clone();
    g.scale(blob.s[0], blob.s[1], blob.s[2]);
    g.rotateX(0.1 * Math.sin(blob.ry * 3));
    g.rotateY(blob.ry);
    g.rotateZ(0.06 * Math.cos(blob.ry * 2));
    g.translate(blob.p[0], blob.p[1], blob.p[2]);
    if (!buckets.has(blob.key)) buckets.set(blob.key, []);
    buckets.get(blob.key).push(g);
  });
  for (const [key, parts] of buckets) {
    const mesh = mergeParts(parts, materials[key]);
    mesh.name = `${def.key}-${key}`;
    group.add(mesh);
  }
  return group;
}

function createBushes(materials, blobVariants) {
  const rng = createRandom(61);
  const buckets = new Map();
  const add = (key, geo) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(geo);
  };
  const altKeys = ["leafA", "leafB", "leafC", "leafD", "leafE"];
  for (const bush of BUSHES) {
    const baseY = terrainHeight(bush.x, bush.z);
    const s = bush.s;
    const clusters = [
      { dx: 0, dy: s * 0.62, dz: 0, s: [s * 1.15, s * 0.88, s * 1.05], key: bush.key },
      { dx: rng.range(-0.7, -0.35) * s, dy: s * 0.44, dz: rng.range(0.35, 0.66) * s, s: [s * 0.72, s * 0.58, s * 0.68], key: rng.pick(altKeys) },
      { dx: rng.range(0.35, 0.72) * s, dy: s * 0.48, dz: rng.range(-0.6, 0.1) * s, s: [s * 0.66, s * 0.54, s * 0.62], key: rng.pick(altKeys) },
      { dx: rng.range(-0.3, 0.3) * s, dy: s * 0.95, dz: rng.range(-0.2, 0.25) * s, s: [s * 0.55, s * 0.45, s * 0.5], key: rng.pick(altKeys) },
    ];
    clusters.forEach((c, i) => {
      const vi = (((i + Math.round(bush.x * 5)) % blobVariants.length) + blobVariants.length) % blobVariants.length;
      const g = blobVariants[vi].clone();
      g.scale(...c.s);
      g.rotateY(rng.range(0, Math.PI * 2));
      g.translate(bush.x + c.dx, baseY + c.dy, bush.z + c.dz);
      add(c.key, g);
    });
  }

  // 两丛开花的观赏灌木：低矮叶簇 + 贴在冠缘的绣球状花簇
  for (const fb of FLOWER_BUSHES) {
    const baseY = terrainHeight(fb.x, fb.z);
    const s = fb.s;
    const clusters = [
      { dx: 0, dy: s * 0.62, dz: 0, s: [s * 1.12, s * 0.86, s * 1.02], key: "leafB" },
      { dx: -0.58 * s, dy: s * 0.46, dz: 0.34 * s, s: [s * 0.7, s * 0.56, s * 0.66], key: "leafC" },
      { dx: 0.56 * s, dy: s * 0.5, dz: -0.28 * s, s: [s * 0.68, s * 0.54, s * 0.64], key: "leafD" },
      { dx: 0.05 * s, dy: s * 0.94, dz: 0.12 * s, s: [s * 0.56, s * 0.46, s * 0.52], key: "leafE" },
    ];
    clusters.forEach((c, i) => {
      const vi = (((i + Math.round(fb.x * 3)) % blobVariants.length) + blobVariants.length) % blobVariants.length;
      const g = blobVariants[vi].clone();
      g.scale(...c.s);
      g.rotateY(rng.range(0, Math.PI * 2));
      g.translate(fb.x + c.dx, baseY + c.dy, fb.z + c.dz);
      add(c.key, g);
    });
    const blossomSpots = [
      [-0.8, 0.92, 0.5], [0.52, 1.08, 0.7], [0.9, 0.72, 0.08], [-0.86, 0.66, -0.24],
      [0.1, 1.32, 0.28], [-0.32, 1.1, -0.7], [0.62, 0.76, -0.62], [-0.14, 0.86, 0.96],
      [0.24, 0.68, 0.86], [-0.62, 1.16, 0.16], [0.86, 0.98, -0.24], [-0.14, 0.62, -0.88],
    ];
    blossomSpots.forEach(([dx, dy, dz], i) => {
      const b = blobVariants[(i + 2) % blobVariants.length].clone();
      const bs = s * rng.range(0.15, 0.2);
      b.scale(bs * 1.2, bs * 0.85, bs * 1.1);
      b.rotateY(rng.range(0, Math.PI * 2));
      b.translate(fb.x + dx * s, baseY + dy * s, fb.z + dz * s);
      add(fb.palette[i % fb.palette.length], b);
    });
  }

  const group = new THREE.Group();
  group.name = "bushes";
  for (const [key, parts] of buckets) {
    const mesh = mergeParts(parts, materials[key]);
    if (mesh) {
      mesh.name = `bushes-${key}`;
      group.add(mesh);
    }
  }
  return group;
}

function createRocks(materials, blobVariants) {
  const rng = createRandom(67);
  const buckets = new Map();
  const add = (key, geo) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(geo);
  };
  const addRock = (x, z, s, key) => {
    const baseY = terrainHeight(x, z);
    const g = blobVariants[Math.floor(rng() * blobVariants.length)].clone();
    g.scale(s * rng.range(0.95, 1.25), s * rng.range(0.62, 0.82), s * rng.range(0.82, 1.05));
    g.rotateX(rng.range(-0.2, 0.2));
    g.rotateY(rng.range(0, Math.PI * 2));
    g.rotateZ(rng.range(-0.15, 0.15));
    g.translate(x, baseY + s * 0.26, z);
    add(key, g);
  };
  for (const rock of ROCKS) {
    addRock(rock.x, rock.z, rock.s, rock.key);
    if (rock.s > 0.18) {
      // 大石块旁的小碎石
      const a = rng.range(0, Math.PI * 2);
      addRock(
        rock.x + Math.cos(a) * rock.s * 1.15,
        rock.z + Math.sin(a) * rock.s * 1.15,
        rock.s * rng.range(0.3, 0.42),
        rng.pick(["rockA", "rockB", "rockC"]),
      );
    }
  }
  const group = new THREE.Group();
  group.name = "rocks";
  for (const [key, parts] of buckets) {
    const mesh = mergeParts(parts, materials[key]);
    if (mesh) {
      mesh.name = `rocks-${key}`;
      group.add(mesh);
    }
  }
  return group;
}

/** 裸露泥土地块：贴合地形高度的不规则薄片（仅装饰几何，不改变地形基准）。 */
function createDirtPatches(materials) {
  const parts = [];
  DIRT_PATCHES.forEach((patch, index) => {
    const rng = createRandom(211 + index * 13);
    const segments = 13;
    const pts = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2 + rng.range(-0.12, 0.12);
      const rr = patch.r * rng.range(0.58, 1.06);
      pts.push([patch.x + Math.cos(a) * rr, patch.z + Math.sin(a) * rr * rng.range(0.78, 1.0)]);
    }
    const yOff = 0.006 + index * 0.0014;
    const positions = [];
    const uvs = [];
    const cy = terrainHeight(patch.x, patch.z) + yOff;
    for (let i = 0; i < segments; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[(i + 1) % segments];
      positions.push(
        patch.x, cy, patch.z,
        x2, terrainHeight(x2, z2) + yOff, z2,
        x1, terrainHeight(x1, z1) + yOff, z1,
      );
      uvs.push(patch.x, patch.z, x2, z2, x1, z1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    parts.push(g);
  });
  const mesh = mergeParts(parts, materials.dirt, { castShadow: false, receiveShadow: true });
  mesh.name = "dirt-patches";
  return mesh;
}

/** 草丛几何体：多片交叉的三角叶片（双面材质），原点在根部。 */
function createTuftGeometry(seed, { count, hMin, hMax, spread, width }) {
  const rng = createRandom(seed);
  const positions = [];
  for (let b = 0; b < count; b++) {
    const yaw = rng.range(0, Math.PI * 2);
    const ox = Math.cos(yaw) * rng.range(0.008, spread);
    const oz = Math.sin(yaw) * rng.range(0.008, spread);
    const h = rng.range(hMin, hMax);
    const w = width * rng.range(0.8, 1.25);
    const leanYaw = yaw + rng.range(-0.8, 0.8);
    const reach = rng.range(0.02, 0.08) * (h / 0.22);
    const dx = Math.cos(leanYaw) * reach;
    const dz = Math.sin(leanYaw) * reach;
    const sx = Math.cos(yaw + Math.PI / 2);
    const sz = Math.sin(yaw + Math.PI / 2);
    const cx = Math.cos(yaw);
    const cz = Math.sin(yaw);
    positions.push(
      ox - sx * w * 0.5, 0, oz - sz * w * 0.5,
      ox + sx * w * 0.5, 0, oz + sz * w * 0.5,
      ox + dx, h, oz + dz,
      ox - cx * w * 0.5, 0, oz - cz * w * 0.5,
      ox + dx, h, oz + dz,
      ox + cx * w * 0.5, 0, oz + cz * w * 0.5,
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

/** 草甸小花几何体：贴地的 5 瓣平展小花（实例化，用于草坪上的零星小花）。 */
function createMeadowFlowerGeometry() {
  const positions = [];
  const petals = 5;
  const baseY = 0.045;
  const r = 0.032;
  for (let k = 0; k < petals; k++) {
    const a = (k / petals) * Math.PI * 2;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    const sx = -Math.sin(a);
    const sz = Math.cos(a);
    const c = [cx * r * 0.2, baseY + 0.006, cz * r * 0.2];
    const tip = [cx * r, baseY + 0.004, cz * r];
    const left = [cx * r * 0.62 - sx * r * 0.38, baseY + 0.014, cz * r * 0.62 - sz * r * 0.38];
    const right = [cx * r * 0.62 + sx * r * 0.38, baseY + 0.014, cz * r * 0.62 + sz * r * 0.38];
    positions.push(...c, ...left, ...tip, ...c, ...tip, ...right);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

/** 低矮莲座状地被叶丛：6 片宽叶放射展开（实例化）。 */
function createRosetteGeometry() {
  const positions = [];
  const leaves = 6;
  for (let k = 0; k < leaves; k++) {
    const a = (k / leaves) * Math.PI * 2 + 0.35;
    const L = 0.15 + (k % 2) * 0.045;
    const w = 0.075;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const sx = -Math.sin(a);
    const sz = Math.cos(a);
    const lift = 0.07;
    const base = [0, 0.006, 0];
    const left = [dx * L * 0.5 - sx * w * 0.5, lift * 0.8, dz * L * 0.5 - sz * w * 0.5];
    const tip = [dx * L, lift * 0.35, dz * L];
    const right = [dx * L * 0.5 + sx * w * 0.5, lift * 0.8, dz * L * 0.5 + sz * w * 0.5];
    positions.push(...base, ...left, ...tip, ...base, ...tip, ...right);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

function isInsideYard(x, z, margin = 0) {
  return (
    x > YARD.minX - margin &&
    x < YARD.maxX + margin &&
    z > YARD.minZ - margin &&
    z < YARD.maxZ + margin
  );
}

/** 地表道具（建筑、露台、花坛、石板路、桌椅、装饰、树木灌木石块）避让。 */
function isGroundPropClear(x, z) {
  const { x: hx, z: hz, halfW, halfD } = HOUSE;
  // 房屋
  if (x > hx - halfW - 0.16 && x < hx + halfW + 0.16 && z > hz - halfD - 0.16 && z < hz + halfD + 0.1) return false;
  // 木露台与台阶
  if (x > hx - 1.5 && x < hx + 1.5 && z > hz + halfD - 0.05 && z < hz + halfD + 1.38) return false;
  // 花坛
  const bed = YARD.flowerBed;
  if (Math.abs(x - bed.x) < bed.width / 2 + 0.2 && Math.abs(z - bed.z) < bed.depth / 2 + 0.2) return false;
  // 石板路
  if (Math.abs(x - YARD.gateX) < 0.48 && z > 1.02 && z < 5.85) return false;
  // 木桌椅区域
  if (Math.abs(x - YARD.table.x) < 1.12 && Math.abs(z - YARD.table.z) < 0.42) return false;
  // 柴堆
  const fw = DECOR.firewood;
  if (x > fw.x - 0.22 && x < fw.x + 0.22 && z > fw.z - 0.24 && z < fw.z + 0.24) return false;
  // 储物箱
  const cr = DECOR.crate;
  if (Math.hypot(x - cr.x, z - cr.z) < 0.4) return false;
  // 庭院路灯
  for (const lamp of DECOR.lamps) if (Math.hypot(x - lamp.x, z - lamp.z) < 0.17) return false;
  // 屋前陶盆
  const pot = DECOR.potFront;
  if (Math.hypot(x - pot.x, z - pot.z) < 0.24) return false;
  // 花坛前长椅
  const bn = DECOR.bench;
  if (Math.abs(x - bn.x) < 0.5 && Math.abs(z - bn.z) < 0.26) return false;
  // 信箱 / 洒水壶 / 鸟浴盆
  const mb = DECOR.mailbox;
  if (Math.hypot(x - mb.x, z - mb.z) < 0.2) return false;
  const wc = DECOR.wateringCan;
  if (Math.hypot(x - wc.x, z - wc.z) < 0.18) return false;
  const bb = DECOR.birdbath;
  if (Math.hypot(x - bb.x, z - bb.z) < 0.3) return false;
  // 开花观赏灌木
  for (const fb of FLOWER_BUSHES) if (Math.hypot(x - fb.x, z - fb.z) < fb.s + 0.12) return false;
  // 树干、灌木、石块
  for (const t of TREE_DEFS) if (Math.hypot(x - t.x, z - t.z) < 0.36) return false;
  for (const b of BUSHES) if (Math.hypot(x - b.x, z - b.z) < b.s + 0.1) return false;
  for (const r of ROCKS) if (Math.hypot(x - r.x, z - r.z) < r.s + 0.07) return false;
  // 院门门柱
  if (Math.hypot(x - (YARD.gateX - YARD.gateHalf), z - YARD.maxZ) < 0.24) return false;
  if (Math.hypot(x - (YARD.gateX + YARD.gateHalf), z - YARD.maxZ) < 0.24) return false;
  return true;
}

function isTuftClear(x, z) {
  if (!isGroundPropClear(x, z)) return false;
  const { minX, maxX, minZ, maxZ, gateX, gateHalf } = YARD;
  const gateGap = z > maxZ - 0.1 && Math.abs(x - gateX) < gateHalf + 0.2;
  if (!gateGap) {
    if (Math.abs(x - minX) < 0.08 || Math.abs(x - maxX) < 0.08) return false;
    if (Math.abs(z - minZ) < 0.08 || Math.abs(z - maxZ) < 0.08) return false;
  }
  return true;
}

function createGrassTufts(materials) {
  const rng = createRandom(123);
  const clumps = [];
  const tall = [];
  const pushClump = (x, z, scale = 1) => clumps.push({ x, z, scale });
  const pushTall = (x, z, scale = 1) => tall.push({ x, z, scale });

  // 1. 院内随机草丛（疏密变化：靠边缘略密，中部随机留白）
  let guard = 0;
  let insideCount = 0;
  while (insideCount < 156 && guard++ < 6000) {
    const x = rng.range(-4.42, 4.42);
    const z = rng.range(-4.32, 4.42);
    if (!isTuftClear(x, z)) continue;
    const edgeDist = Math.min(x - YARD.minX, YARD.maxX - x, z - YARD.minZ, YARD.maxZ - z);
    const clumpBias = valueNoise2(x * 0.85 + 1.3, z * 0.85 + 4.1);
    if (clumpBias < 0.34 && edgeDist > 0.9 && rng() < 0.72) continue;
    if (rng() < 0.12) pushTall(x, z, rng.range(0.7, 0.95));
    else pushClump(x, z, rng.range(0.75, 1.3));
    insideCount++;
  }

  // 2. 围栏外草坡
  guard = 0;
  let outsideCount = 0;
  while (outsideCount < 52 && guard++ < 4000) {
    const x = rng.range(-5.7, 5.7);
    const z = rng.range(-5.7, 5.7);
    if (isInsideYard(x, z, 0.14)) continue;
    if (!isTuftClear(x, z)) continue;
    if (Math.min(6 - Math.abs(x), 6 - Math.abs(z)) < 0.22) continue;
    if (rng() < 0.22) pushTall(x, z, rng.range(0.85, 1.15));
    else pushClump(x, z, rng.range(0.8, 1.3));
    outsideCount++;
  }

  // 3. 围栏边缘杂草（内外两侧，跳过院门开口）
  const fenceRuns = [
    { ax: YARD.minX, az: YARD.minZ, bx: YARD.maxX, bz: YARD.minZ, nx: 0, nz: -1 },
    { ax: YARD.minX, az: YARD.minZ, bx: YARD.minX, bz: YARD.maxZ, nx: -1, nz: 0 },
    { ax: YARD.maxX, az: YARD.minZ, bx: YARD.maxX, bz: YARD.maxZ, nx: 1, nz: 0 },
    { ax: YARD.minX, az: YARD.maxZ, bx: YARD.gateX - YARD.gateHalf - 0.18, bz: YARD.maxZ, nx: 0, nz: 1 },
    { ax: YARD.gateX + YARD.gateHalf + 0.18, az: YARD.maxZ, bx: YARD.maxX, bz: YARD.maxZ, nx: 0, nz: 1 },
  ];
  for (const run of fenceRuns) {
    const len = Math.hypot(run.bx - run.ax, run.bz - run.az);
    const count = Math.floor(len / 0.26);
    for (let k = 0; k <= count; k++) {
      if (rng() < 0.28) continue;
      const t = (k + rng.range(0.2, 0.8)) / (count + 1);
      const side = rng.sign();
      const off = rng.range(0.09, 0.16) * side;
      const x = run.ax + (run.bx - run.ax) * t + run.nx * off;
      const z = run.az + (run.bz - run.az) * t + run.nz * off;
      if (Math.min(6 - Math.abs(x), 6 - Math.abs(z)) < 0.12) continue;
      if (rng() < 0.42) pushTall(x, z, rng.range(0.85, 1.1));
      else pushClump(x, z, rng.range(0.7, 1.05));
    }
  }

  // 4. 石板路两侧过渡草
  for (const stone of PATH.stones) {
    for (const side of [-1, 1]) {
      if (rng() < 0.25) continue;
      const x = YARD.gateX + stone.dx + side * (stone.r * 1.12 + rng.range(0.05, 0.13));
      const z = stone.z + rng.range(-0.26, 0.26);
      if (!isGroundPropClear(x, z)) continue;
      if (!isTuftClear(x, z)) continue;
      if (rng() < 0.3) pushTall(x, z, rng.range(0.65, 0.85));
      else pushClump(x, z, rng.range(0.65, 0.95));
    }
  }

  // 5. 树根与泥土斑块边缘
  for (const t of TREE_DEFS) {
    for (let k = 0; k < 6; k++) {
      const a = rng.range(0, Math.PI * 2);
      const rr = rng.range(0.32, 0.56);
      const x = t.x + Math.cos(a) * rr;
      const z = t.z + Math.sin(a) * rr;
      if (!isGroundPropClear(x, z) || !isTuftClear(x, z)) continue;
      pushClump(x, z, rng.range(0.75, 1.15));
    }
  }
  for (const patch of DIRT_PATCHES) {
    for (let k = 0; k < 3; k++) {
      const a = rng.range(0, Math.PI * 2);
      const rr = patch.r * rng.range(0.95, 1.15);
      const x = patch.x + Math.cos(a) * rr;
      const z = patch.z + Math.sin(a) * rr;
      if (!isTuftClear(x, z)) continue;
      if (Math.min(6 - Math.abs(x), 6 - Math.abs(z)) < 0.2) continue;
      pushClump(x, z, rng.range(0.7, 1.0));
    }
  }

  const group = new THREE.Group();
  group.name = "grass";
  const palette = [0x86a178, 0x93ac83, 0x7c9a71, 0x9db58b, 0x90ab80];
  const tallPalette = [0x97a878, 0x8ea577, 0xa5b184];

  const buildInstanced = (name, geometry, list, colors, wind) => {
    const mesh = new THREE.InstancedMesh(geometry, materials.grass, list.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    list.forEach((item, i) => {
      const y = terrainHeight(item.x, item.z);
      const s = item.scale * rng.range(0.85, 1.18);
      dummy.position.set(item.x, y - 0.004, item.z);
      dummy.rotation.set(rng.range(-0.06, 0.06), rng.range(0, Math.PI * 2), rng.range(-0.06, 0.06));
      dummy.scale.set(s, s * rng.range(0.85, 1.15), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.setHex(rng.pick(colors)).multiplyScalar(0.9 + rng() * 0.16);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = name;
    mesh.userData.environment = { windResponsive: true, wind };
    group.add(mesh);
  };

  buildInstanced(
    "grass-tufts",
    createTuftGeometry(91, { count: 6, hMin: 0.11, hMax: 0.22, spread: 0.05, width: 0.03 }),
    clumps,
    palette,
    { kind: "instanced", amplitude: 0.3, frequency: 1.55, phase: 0.0 },
  );
  buildInstanced(
    "grass-tall",
    createTuftGeometry(97, { count: 4, hMin: 0.3, hMax: 0.44, spread: 0.042, width: 0.024 }),
    tall,
    tallPalette,
    { kind: "instanced", amplitude: 0.36, frequency: 1.7, phase: 1.3 },
  );

  // 6. 草坪上的零星草甸小花（贴地 5 瓣小花，实例化）
  {
    const flowerSpots = [];
    let g = 0;
    let inCount = 0;
    while (inCount < 68 && g++ < 5000) {
      const x = rng.range(-4.35, 4.35);
      const z = rng.range(-4.25, 4.4);
      if (!isTuftClear(x, z)) continue;
      if (valueNoise2(x * 0.9 + 3.3, z * 0.9 - 6.1) < 0.44 && rng() < 0.65) continue;
      flowerSpots.push({ x, z, scale: rng.range(0.75, 1.25) });
      inCount++;
    }
    g = 0;
    let outCount = 0;
    while (outCount < 20 && g++ < 4000) {
      const x = rng.range(-5.6, 5.6);
      const z = rng.range(-5.6, 5.6);
      if (isInsideYard(x, z, 0.14)) continue;
      if (Math.min(6 - Math.abs(x), 6 - Math.abs(z)) < 0.3) continue;
      if (!isTuftClear(x, z)) continue;
      flowerSpots.push({ x, z, scale: rng.range(0.8, 1.3) });
      outCount++;
    }
    const mesh = new THREE.InstancedMesh(createMeadowFlowerGeometry(), materials.grass, flowerSpots.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const palette = [0xf6efdf, 0xf3e7c4, 0xe9cf8e, 0xe2b0aa, 0xd3c8e0];
    flowerSpots.forEach((p, i) => {
      dummy.position.set(p.x, terrainHeight(p.x, p.z) - 0.002, p.z);
      dummy.rotation.set(rng.range(-0.08, 0.08), rng.range(0, Math.PI * 2), rng.range(-0.08, 0.08));
      dummy.scale.setScalar(p.scale * rng.range(0.85, 1.15));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.setHex(rng.pick(palette)).multiplyScalar(0.9 + rng() * 0.14);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.name = "meadow-flowers";
    mesh.userData.environment = {
      windResponsive: true,
      wind: { kind: "instanced", amplitude: 0.2, frequency: 1.9, phase: 0.6 },
    };
    group.add(mesh);
  }

  // 7. 树根、鸟浴盆与围栏角落的低矮莲座叶丛（实例化）
  {
    const spots = [];
    for (const t of TREE_DEFS) {
      for (const [a, rr] of [
        [0.5, 0.42],
        [2.3, 0.46],
        [4.5, 0.5],
      ]) {
        const x = t.x + Math.cos(a + t.phase) * rr;
        const z = t.z + Math.sin(a + t.phase) * rr;
        if (isTuftClear(x, z)) spots.push([x, z]);
      }
    }
    const bb = DECOR.birdbath;
    for (const [x, z] of [
      [bb.x + 0.32, bb.z + 0.16],
      [bb.x - 0.3, bb.z + 0.2],
      [-4.28, -2.2],
      [4.15, -4.2],
      [-1.35, 5.0],
      [0.38, 5.28],
      [-4.3, 4.38],
      [-2.3, 0.36],
    ]) {
      if (isTuftClear(x, z)) spots.push([x, z]);
    }
    const mesh = new THREE.InstancedMesh(createRosetteGeometry(), materials.grass, spots.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const palette = [0x6f8e6c, 0x7d9a74, 0x88a37e, 0x75916f];
    spots.forEach(([x, z], i) => {
      dummy.position.set(x, terrainHeight(x, z) - 0.004, z);
      dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
      dummy.scale.setScalar(rng.range(0.72, 1.08));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.setHex(rng.pick(palette)).multiplyScalar(0.9 + rng() * 0.14);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = "ground-rosettes";
    mesh.userData.environment = {
      windResponsive: true,
      wind: { kind: "instanced", amplitude: 0.14, frequency: 1.3, phase: 2.2 },
    };
    group.add(mesh);
  }
  return group;
}

function isFlowerSpotClear(x, z, spots) {
  if (!isTuftClear(x, z)) return false;
  const { minX, maxX, minZ, maxZ } = YARD;
  const nearFence =
    Math.abs(x - minX) < 0.12 || Math.abs(x - maxX) < 0.12 || Math.abs(z - minZ) < 0.12 || Math.abs(z - maxZ) < 0.12;
  if (nearFence) return false;
  for (const p of spots) if (Math.hypot(x - p.x, z - p.z) < 0.26) return false;
  // 避开泥土斑块中心（保留给树根与裸土）
  for (const patch of DIRT_PATCHES) if (Math.hypot(x - patch.x, z - patch.z) < patch.r * 0.55) return false;
  return true;
}

function createWildflowers(materials) {
  const rng = createRandom(137);
  const group = new THREE.Group();
  group.name = "wildflowers";
  const spots = [];
  let guard = 0;
  while (spots.length < 21 && guard++ < 4000) {
    const x = rng.range(-4.35, 4.35);
    const z = rng.range(-4.25, 4.42);
    if (!isFlowerSpotClear(x, z, spots)) continue;
    // 让野花更多出现在草地边缘与树旁，而不是均匀铺满
    if (valueNoise2(x * 0.7 + 7.1, z * 0.7 - 2.3) < 0.4 && rng() < 0.6) continue;
    spots.push({ x, z });
  }
  guard = 0;
  let outside = 0;
  while (outside < 7 && guard++ < 4000) {
    const x = rng.range(-5.6, 5.6);
    const z = rng.range(-5.6, 5.6);
    if (isInsideYard(x, z, 0.14)) continue;
    if (Math.min(6 - Math.abs(x), 6 - Math.abs(z)) < 0.4) continue;
    if (!isFlowerSpotClear(x, z, spots)) continue;
    spots.push({ x, z });
    outside++;
  }

  const styles = ["round", "daisy", "cup", "round", "daisy"];
  spots.forEach((p, i) => {
    const gy = terrainHeight(p.x, p.z);
    const key = rng.pick(FLOWER_KEYS);
    const h = rng.range(0.13, 0.22);
    const r = rng.range(0.036, 0.052);
    const geometry = createFlowerGeometry({
      height: h,
      bloomRadius: r,
      bloomColor: FLOWER_COLORS[key],
      style: rng.pick(styles),
      leafCount: rng.int(1, 2),
      leafSize: 0.8,
      stemRadius: 0.85,
      rng,
    });
    const mesh = new THREE.Mesh(geometry, materials.flower);
    mesh.name = `wildflower-${key}-${i}`;
    mesh.position.set(p.x, gy, p.z);
    mesh.rotation.y = rng.range(0, Math.PI * 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    tagFlowerWind(mesh, rng);
    group.add(mesh);
  });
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
  const placeBox = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const g = boxAt(w, h, d);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    return g;
  };
  const addBox = (key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) =>
    add(key, placeBox(w, h, d, x, y, z, rx, ry, rz));

  // 加厚木框：两层边框 + 压顶木条 + 角柱（带小柱帽）
  const t = 0.085;
  const frameH = 0.19;
  addBox("woodLight", width, frameH, t, cx, frameH / 2, cz + depth / 2 - t / 2);
  addBox("woodLight", width, frameH, t, cx, frameH / 2, cz - depth / 2 + t / 2);
  addBox("woodLight", t, frameH, depth - t * 2, cx - width / 2 + t / 2, frameH / 2, cz);
  addBox("woodLight", t, frameH, depth - t * 2, cx + width / 2 - t / 2, frameH / 2, cz);
  // 压顶木条
  addBox("wood", width + 0.02, 0.03, t + 0.025, cx, frameH + 0.015, cz + depth / 2 - t / 2);
  addBox("wood", width + 0.02, 0.03, t + 0.025, cx, frameH + 0.015, cz - depth / 2 + t / 2);
  addBox("wood", t + 0.025, 0.03, depth - t * 2, cx - width / 2 + t / 2, frameH + 0.015, cz);
  addBox("wood", t + 0.025, 0.03, depth - t * 2, cx + width / 2 - t / 2, frameH + 0.015, cz);
  // 角柱与小柱帽
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = cx + sx * (width / 2 - t / 2);
      const pz = cz + sz * (depth / 2 - t / 2);
      addBox("woodDark", 0.105, 0.25, 0.105, px, 0.125, pz);
      const cap = new THREE.ConeGeometry(0.078, 0.045, 4);
      cap.rotateY(Math.PI / 4);
      cap.translate(px, 0.2725, pz);
      add("woodDark", cap);
    }
  }
  // 内部泥土（略带起伏的土面）
  addBox("soil", width - 2 * t + 0.02, 0.1, depth - 2 * t + 0.02, cx, 0.075, cz);
  addBox("soil", width - 0.36, 0.035, depth - 0.36, cx, 0.135, cz, 0, 0.03, 0);

  const soilTop = 0.15;
  // 低矮叶丛（多个不规则叶簇）
  const mounds = [
    { dx: -0.36, dz: -0.3, s: 0.17, key: "leafB" },
    { dx: 0.32, dz: -0.26, s: 0.155, key: "leafC" },
    { dx: 0.02, dz: 0.36, s: 0.17, key: "leafA" },
    { dx: -0.38, dz: 0.24, s: 0.14, key: "leafD" },
    { dx: 0.4, dz: 0.2, s: 0.13, key: "leafB" },
  ];
  for (const m of mounds) {
    const g = new THREE.IcosahedronGeometry(1, 0);
    g.scale(m.s, m.s * 0.52, m.s * 0.88);
    g.rotateY(rng.range(0, Math.PI * 2));
    g.translate(cx + m.dx, soilTop + 0.025, cz + m.dz);
    add(m.key, g);
  }
  // 花坛边缘的碎石
  for (let k = 0; k < 18; k++) {
    const side = k % 4;
    const u = rng.range(-0.5, 0.5);
    let x;
    let z;
    if (side === 0) {
      x = cx + u * width;
      z = cz + depth / 2 + rng.range(0.015, 0.07);
    } else if (side === 1) {
      x = cx + u * width;
      z = cz - depth / 2 - rng.range(0.015, 0.07);
    } else if (side === 2) {
      x = cx - width / 2 - rng.range(0.015, 0.07);
      z = cz + u * depth;
    } else {
      x = cx + width / 2 + rng.range(0.015, 0.07);
      z = cz + u * depth;
    }
    const s = rng.range(0.018, 0.04);
    const g = new THREE.IcosahedronGeometry(1, 0);
    g.scale(s * rng.range(1, 1.35), s * rng.range(0.55, 0.8), s * rng.range(0.9, 1.2));
    g.rotateY(rng.range(0, Math.PI * 2));
    g.translate(x, 0.014, z);
    add(rng.pick(["rockA", "rockB", "rockC"]), g);
  }

  const group = new THREE.Group();
  group.name = "flower-bed";
  for (const [key, parts] of buckets) {
    const mesh = mergeParts(parts, materials[key]);
    if (mesh) {
      mesh.name = `flower-bed-${key}`;
      group.add(mesh);
    }
  }

  // 花坛花卉：后排高、中排中、前排低，每株独立成网格以便风场摆动
  const styles = ["round", "daisy", "cup"];
  const layout = [
    { dz: -0.38, items: [-0.4, -0.14, 0.14, 0.4], scale: 1.18 },
    { dz: -0.14, items: [-0.42, -0.2, 0.04, 0.26, 0.42], scale: 1.0 },
    { dz: 0.12, items: [-0.36, -0.12, 0.14, 0.38], scale: 0.86 },
    { dz: 0.36, items: [-0.38, -0.04, 0.3], scale: 0.72 },
  ];
  let index = 0;
  for (const row of layout) {
    for (const dx of row.items) {
      const jx = dx + rng.range(-0.035, 0.035);
      const jz = row.dz + rng.range(-0.03, 0.03);
      const key = FLOWER_KEYS[index % FLOWER_KEYS.length];
      const h = (0.21 + rng.range(0, 0.06)) * row.scale;
      const r = rng.range(0.04, 0.056) * Math.sqrt(row.scale);
      const geometry = createFlowerGeometry({
        height: h,
        bloomRadius: r,
        bloomColor: FLOWER_COLORS[key],
        style: styles[index % styles.length],
        leafCount: 2,
        leafSize: 1.05,
        stemRadius: 1,
        rng,
      });
      const mesh = new THREE.Mesh(geometry, materials.flower);
      mesh.name = `flower-bed-${key}-${index}`;
      mesh.position.set(cx + jx, soilTop, cz + jz);
      mesh.rotation.y = rng.range(0, Math.PI * 2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      tagFlowerWind(mesh, rng);
      group.add(mesh);
      index++;
    }
  }
  return group;
}

/**
 * 植被子系统：三棵带枝干与多层树冠的小树、多簇灌木、石块、裸露泥土、草丛（实例化）、
 * 野花与小院花坛。植物只通过 userData.environment 声明“可受风”与摆动参数，
 * 实际摇曳由独立天气模块（WindEffect）驱动，不在景观内写死风场逻辑。
 */
export function createVegetation(materials) {
  const group = new THREE.Group();
  group.name = "vegetation";
  const blobVariants = createBlobVariants();

  for (const def of TREE_DEFS) group.add(createTree(def, materials, blobVariants));
  group.add(createBushes(materials, blobVariants));
  group.add(createRocks(materials, blobVariants));
  const dirt = createDirtPatches(materials);
  if (dirt) group.add(dirt);
  group.add(createGrassTufts(materials));
  group.add(createWildflowers(materials));
  group.add(createFlowerBed(materials));
  return group;
}
