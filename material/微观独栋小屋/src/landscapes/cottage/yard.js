import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { PATH, YARD } from "./layout.js";
import {
  assignPlanarBoxUV,
  boxAt,
  createIrregularSlab,
  mergeParts,
  normalizeGeometry,
  placeGeometry,
} from "../../utils/geometry.js";
import { createRandom } from "../../utils/random.js";

/** 围栏分段：矩形四边 + 正面留出院门开口。返回立柱（含朝外法线）与横条。 */
function buildFenceSegments() {
  const { minX, maxX, minZ, maxZ, gateX, gateHalf, fencePostSpacing } = YARD;
  const gateLeft = gateX - gateHalf;
  const gateRight = gateX + gateHalf;
  const runs = [
    { ax: minX, az: minZ, bx: maxX, bz: minZ }, // 北
    { ax: minX, az: minZ, bx: minX, bz: maxZ }, // 西
    { ax: maxX, az: minZ, bx: maxX, bz: maxZ }, // 东
    { ax: minX, az: maxZ, bx: gateLeft, bz: maxZ }, // 正面左段
    { ax: gateRight, az: maxZ, bx: maxX, bz: maxZ }, // 正面右段
  ];

  const posts = [];
  const seen = new Set();
  const rails = [];
  const isGatePost = (x, z) =>
    (Math.abs(x - gateLeft) < 0.08 || Math.abs(x - gateRight) < 0.08) && Math.abs(z - maxZ) < 0.08;

  for (const run of runs) {
    const dx = run.bx - run.ax;
    const dz = run.bz - run.az;
    const length = Math.hypot(dx, dz);
    // 该段朝院外的法线
    let nx = dz / length;
    let nz = -dx / length;
    const mx = (run.ax + run.bx) / 2;
    const mz = (run.az + run.bz) / 2;
    if (nx * mx + nz * (mz - 0.1) < 0) {
      nx = -nx;
      nz = -nz;
    }
    const count = Math.max(1, Math.round(length / fencePostSpacing));
    const points = [];
    for (let k = 0; k <= count; k++) {
      const t = k / count;
      const x = run.ax + dx * t;
      const z = run.az + dz * t;
      points.push({ x, z });
      if (isGatePost(x, z)) continue;
      const key = `${x.toFixed(2)},${z.toFixed(2)}`;
      if (!seen.has(key)) {
        seen.add(key);
        posts.push({ x, z, nx, nz });
      }
    }
    for (let k = 0; k < count; k++) {
      const a = points[k];
      const b = points[k + 1];
      rails.push({
        x: (a.x + b.x) / 2,
        z: (a.z + b.z) / 2,
        length: Math.hypot(b.x - a.x, b.z - a.z) + 0.02,
        ry: Math.atan2(-(b.z - a.z), b.x - a.x),
      });
    }
  }
  return { posts, rails };
}

/** 立柱几何：方柱 + 四棱锥切角柱顶（原点在柱脚）。 */
function createPostGeometry(postH) {
  const bodyH = postH - 0.055;
  const body = new THREE.BoxGeometry(0.095, bodyH, 0.095);
  assignPlanarBoxUV(body, 1.2);
  body.translate(0, bodyH / 2, 0);
  const cap = new THREE.ConeGeometry(0.07, 0.08, 4);
  cap.rotateY(Math.PI / 4);
  cap.translate(0, bodyH + 0.04, 0);
  const merged = mergeGeometries([normalizeGeometry(body), normalizeGeometry(cap)], false);
  body.dispose();
  cap.dispose();
  return merged;
}

function createFence(materials) {
  const rng = createRandom(41);
  const { posts, rails } = buildFenceSegments();
  const { fencePostHeight: postH } = YARD;
  const group = new THREE.Group();
  group.name = "fence";

  // ---------- 立柱（尖顶 + 逐根颜色 / 高度 / 倾角变化） ----------
  const postBase = materials.fencePost.color.clone();
  const postMat = materials.fencePost.clone();
  postMat.color.set(0xffffff);
  const postsMesh = new THREE.InstancedMesh(createPostGeometry(postH), postMat, posts.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  posts.forEach((p, i) => {
    dummy.position.set(p.x, -0.012, p.z);
    dummy.rotation.set(rng.range(-0.018, 0.018), rng.range(-0.09, 0.09), rng.range(-0.018, 0.018));
    dummy.scale.set(1, rng.range(0.95, 1.06), 1);
    dummy.updateMatrix();
    postsMesh.setMatrixAt(i, dummy.matrix);
    color.copy(postBase).multiplyScalar(0.88 + rng() * 0.15);
    postsMesh.setColorAt(i, color);
  });
  postsMesh.instanceMatrix.needsUpdate = true;
  postsMesh.instanceColor.needsUpdate = true;
  postsMesh.castShadow = true;
  postsMesh.receiveShadow = true;
  group.add(postsMesh);

  // ---------- 横条（加厚，逐根颜色微变） ----------
  const railBase = materials.fenceRail.color.clone();
  const railMat = materials.fenceRail.clone();
  railMat.color.set(0xffffff);
  const railHeights = [0.185, 0.375];
  const railsMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.085, 0.046),
    railMat,
    rails.length * railHeights.length,
  );
  let idx = 0;
  for (const rail of rails) {
    for (const y of railHeights) {
      dummy.position.set(rail.x, y + rng.range(-0.004, 0.004), rail.z);
      dummy.rotation.set(0, rail.ry, rng.range(-0.008, 0.008));
      dummy.scale.set(rail.length, 1, 1);
      dummy.updateMatrix();
      railsMesh.setMatrixAt(idx, dummy.matrix);
      color.copy(railBase).multiplyScalar(0.89 + rng() * 0.13);
      railsMesh.setColorAt(idx, color);
      idx++;
    }
  }
  railsMesh.instanceMatrix.needsUpdate = true;
  railsMesh.instanceColor.needsUpdate = true;
  railsMesh.castShadow = true;
  railsMesh.receiveShadow = true;
  group.add(railsMesh);

  // ---------- 连接节点（木销 / 钉帽）与柱脚石块 ----------
  const pegParts = [];
  const footBuckets = new Map();
  const addFoot = (key, geo) => {
    if (!footBuckets.has(key)) footBuckets.set(key, []);
    footBuckets.get(key).push(geo);
  };
  for (const p of posts) {
    const ry = Math.atan2(p.nx, p.nz);
    for (const y of railHeights) {
      const peg = boxAt(0.026, 0.03, 0.022);
      peg.translate(0, 0, 0.0475 + 0.011);
      placeGeometry(peg, { x: p.x, y, z: p.z, ry });
      pegParts.push(peg);
    }
    if (rng() < 0.62) {
      const tangential = rng.sign();
      const ox = p.nx * rng.range(0.03, 0.09) + -p.nz * tangential * rng.range(0.04, 0.09);
      const oz = p.nz * rng.range(0.03, 0.09) + p.nx * tangential * rng.range(0.04, 0.09);
      const s = rng.range(0.045, 0.085);
      const g = new THREE.IcosahedronGeometry(1, 0);
      g.scale(s * rng.range(0.9, 1.2), s * rng.range(0.45, 0.68), s * rng.range(0.85, 1.1));
      g.rotateY(rng.range(0, Math.PI * 2));
      g.translate(p.x + ox, 0.012, p.z + oz);
      addFoot(rng.pick(["rockA", "rockB", "rockC"]), g);
    }
  }
  const pegs = mergeParts(pegParts, materials.gateDark);
  if (pegs) {
    pegs.name = "fence-pegs";
    pegs.castShadow = false;
    group.add(pegs);
  }
  for (const [key, parts] of footBuckets) {
    const mesh = mergeParts(parts, materials[key]);
    if (mesh) {
      mesh.name = `fence-footings-${key}`;
      mesh.castShadow = false;
      group.add(mesh);
    }
  }

  return group;
}

/** 栅栏门扇：局部原点在铰链处，dir = -1 向 -X 延伸 / +1 向 +X 延伸。 */
function addGateLeaf(buckets, dir) {
  const leafH = 0.6;
  const leafW = 0.6;
  const leafY = 0.07;
  const add = (key, geo) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(geo);
  };
  // 上下横档
  add("gate", boxAt(leafW, 0.06, 0.04, dir * leafW * 0.5, leafY + leafH - 0.03, 0));
  add("gate", boxAt(leafW, 0.06, 0.04, dir * leafW * 0.5, leafY + 0.03, 0));
  // 五根竖向栅条（顶部小尖角）
  for (let i = 0; i < 5; i++) {
    const x = dir * (0.065 + i * 0.117);
    const h = leafH + 0.035;
    add("gate", boxAt(0.074, h, 0.03, x, leafY + h / 2, 0.008));
    const tip = new THREE.ConeGeometry(0.046, 0.045, 4);
    tip.rotateY(Math.PI / 4);
    tip.translate(x, leafY + h + 0.0225, 0.008);
    add("gate", tip);
  }
  // 斜撑
  const brace = boxAt(0.035, 0.6, 0.028);
  placeGeometry(brace, { x: dir * leafW * 0.5, y: leafY + leafH * 0.5, z: -0.026, rz: -dir * 0.82 });
  add("gateDark", brace);
  // 金属铰链
  for (const hy of [leafY + 0.11, leafY + leafH - 0.11]) {
    add("metal", boxAt(0.04, 0.075, 0.032, dir * 0.022, hy, 0.03));
  }
}

function createGate(materials) {
  const { gateX, gateHalf, maxZ } = YARD;
  const buckets = new Map();
  const add = (key, geo) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(geo);
  };
  const box = (w, h, d, x, y, z) => boxAt(w, h, d, x, y, z);

  const leftX = gateX - gateHalf;
  const rightX = gateX + gateHalf;
  const postH = 0.9;
  for (const x of [leftX, rightX]) {
    add("stoneCool", box(0.26, 0.05, 0.26, x, 0.025, maxZ));
    add("gate", box(0.155, postH, 0.155, x, postH / 2, maxZ));
    add("gateDark", box(0.2, 0.075, 0.2, x, 0.085, maxZ));
    const cap = new THREE.ConeGeometry(0.118, 0.085, 4);
    cap.rotateY(Math.PI / 4);
    cap.translate(x, postH + 0.0425, maxZ);
    add("gateDark", cap);
    // 斜撑（门柱到横梁）与托木
    const strutRt = x < gateX ? -0.74 : 0.74;
    const strut = box(0.045, 0.32, 0.045);
    placeGeometry(strut, {
      x: x + (x < gateX ? 0.125 : -0.125),
      y: 0.8,
      z: maxZ,
      rz: strutRt,
    });
    add("gateDark", strut);
    add("gateDark", box(0.07, 0.055, 0.18, x + (x < gateX ? 0.1 : -0.1), postH - 0.03, maxZ));
  }
  // 门楣两层横梁
  add("gate", box(2 * gateHalf + 0.52, 0.085, 0.11, gateX, postH + 0.0425, maxZ));
  add("gateDark", box(2 * gateHalf + 0.3, 0.05, 0.17, gateX, postH + 0.11, maxZ));
  // 门楣上的小坡顶盖
  for (const sz of [-1, 1]) {
    const board = box(2 * gateHalf + 0.44, 0.03, 0.115);
    placeGeometry(board, { x: gateX, y: postH + 0.155, z: maxZ + sz * 0.048, rx: sz * 0.5 });
    add("gateDark", board);
  }
  add("gateDark", box(2 * gateHalf + 0.5, 0.032, 0.05, gateX, postH + 0.195, maxZ));

  // 两扇半开的木栅栏门（右扇开得更大，左扇斜掩）
  const addLeaf = (dir, hingeX, angle) => {
    const leaf = new Map();
    addGateLeaf(leaf, dir);
    for (const [key, parts] of leaf) {
      for (const g of parts) {
        g.rotateY(angle);
        g.translate(hingeX, 0, maxZ);
        add(key, g);
      }
    }
  };
  addLeaf(-1, rightX, -0.98);
  addLeaf(1, leftX, 0.72);

  const group = new THREE.Group();
  group.name = "gate";
  for (const [key, parts] of buckets) {
    const mesh = mergeParts(parts, materials[key]);
    if (mesh) {
      mesh.name = `gate-${key}`;
      group.add(mesh);
    }
  }
  return group;
}

function createPath(materials) {
  const rng = createRandom(53);
  const buckets = { stone: [], stoneWarm: [], stoneCool: [] };
  const rockBuckets = { rockA: [], rockB: [], rockC: [] };
  const keys = ["stone", "stoneWarm", "stoneCool"];
  const slabs = [];

  PATH.stones.forEach((s, i) => {
    const cx = YARD.gateX + s.dx + rng.range(-0.018, 0.018);
    const cz = s.z + rng.range(-0.012, 0.012);
    const r = s.r * rng.range(0.96, 1.05);
    const rx = r * rng.range(1.02, 1.16);
    const rz = r * rng.range(0.74, 0.82);
    const sides = 6 + Math.floor(rng() * 3);
    const rot = rng.range(0, Math.PI * 2);
    const pts = [];
    for (let k = 0; k < sides; k++) {
      const a = rot + (k / sides) * Math.PI * 2;
      const jitter = rng.range(0.84, 1.14);
      pts.push([cx + Math.cos(a) * rx * jitter, cz + Math.sin(a) * rz * jitter]);
    }
    const top = 0.036 + rng.range(0, 0.012);
    const g = createIrregularSlab(pts, { top, thickness: 0.06, bevel: 0.016, inset: 0.84 });
    buckets[s.key ?? keys[i % keys.length]].push(g);
    slabs.push({ cx, cz, rx: rx * 0.84, rz: rz * 0.84, top });
  });

  const insideSlab = (x, z) => slabs.some((s) => ((x - s.cx) / s.rx) ** 2 + ((z - s.cz) / s.rz) ** 2 < 1.02);

  // 石板周围与缝隙里的碎石
  let placed = 0;
  let guard = 0;
  while (placed < 72 && guard++ < 1200) {
    const slab = rng.pick(slabs);
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(1.04, 1.42);
    const x = slab.cx + Math.cos(a) * slab.rx * r;
    const z = slab.cz + Math.sin(a) * slab.rz * r;
    if (insideSlab(x, z)) continue;
    if (z < 1.15 || z > 5.82) continue;
    if (Math.abs(x - YARD.gateX) > 0.72) continue;
    if (rng() < 0.2) continue;
    const s = rng.range(0.016, 0.04);
    const g = new THREE.IcosahedronGeometry(1, 0);
    g.scale(s * rng.range(1.0, 1.4), s * rng.range(0.55, 0.8), s * rng.range(0.9, 1.25));
    g.rotateY(rng.range(0, Math.PI * 2));
    g.translate(x, 0.012, z);
    rockBuckets[rng.pick(["rockA", "rockB", "rockC"])].push(g);
    placed++;
  }

  const group = new THREE.Group();
  group.name = "stone-path";
  for (const key of keys) {
    const mesh = mergeParts(buckets[key], materials[key]);
    if (mesh) {
      mesh.name = `path-${key}`;
      group.add(mesh);
    }
  }
  for (const key of ["rockA", "rockB", "rockC"]) {
    const mesh = mergeParts(rockBuckets[key], materials[key]);
    if (mesh) {
      mesh.name = `path-gravel-${key}`;
      mesh.castShadow = false;
      group.add(mesh);
    }
  }
  return group;
}

/** 院落围合：低矮木围栏、院门与石板小路。 */
export function createYard(materials) {
  const group = new THREE.Group();
  group.name = "yard";
  group.add(createFence(materials));
  group.add(createGate(materials));
  group.add(createPath(materials));
  return group;
}
