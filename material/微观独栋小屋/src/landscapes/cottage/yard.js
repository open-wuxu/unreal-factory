import * as THREE from "three";
import { YARD } from "./layout.js";
import { boxAt, mergeParts, placeGeometry } from "../../utils/geometry.js";
import { createRandom } from "../../utils/random.js";

/** 围栏分段：矩形四边 + 正面留出院门开口。 */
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
        posts.push({ x, z });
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

function createFence(materials) {
  const rng = createRandom(41);
  const { posts, rails } = buildFenceSegments();
  const postH = YARD.fencePostHeight;
  const group = new THREE.Group();
  group.name = "fence";

  const postBase = materials.fencePost.color.clone();
  const postMat = materials.fencePost.clone();
  postMat.color.set(0xffffff);
  const postsMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, postH, 0.09), postMat, posts.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  posts.forEach((p, i) => {
    dummy.position.set(p.x, postH / 2, p.z);
    dummy.rotation.set(0, rng.range(-0.05, 0.05), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postsMesh.setMatrixAt(i, dummy.matrix);
    color.copy(postBase).multiplyScalar(0.92 + rng() * 0.12);
    postsMesh.setColorAt(i, color);
  });
  postsMesh.instanceMatrix.needsUpdate = true;
  postsMesh.instanceColor.needsUpdate = true;
  postsMesh.castShadow = true;
  postsMesh.receiveShadow = true;
  group.add(postsMesh);

  const railBase = materials.fenceRail.color.clone();
  const railMat = materials.fenceRail.clone();
  railMat.color.set(0xffffff);
  const railHeights = [0.2, 0.38];
  const railsMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.072, 0.035),
    railMat,
    rails.length * railHeights.length,
  );
  let idx = 0;
  for (const rail of rails) {
    for (const y of railHeights) {
      dummy.position.set(rail.x, y, rail.z);
      dummy.rotation.set(0, rail.ry, 0);
      dummy.scale.set(rail.length, 1, 1);
      dummy.updateMatrix();
      railsMesh.setMatrixAt(idx, dummy.matrix);
      color.copy(railBase).multiplyScalar(0.93 + rng() * 0.1);
      railsMesh.setColorAt(idx, color);
      idx++;
    }
  }
  railsMesh.instanceMatrix.needsUpdate = true;
  railsMesh.instanceColor.needsUpdate = true;
  railsMesh.castShadow = true;
  railsMesh.receiveShadow = true;
  group.add(railsMesh);

  return group;
}

function createGate(materials) {
  const { gateX, gateHalf, maxZ } = YARD;
  const bucketA = [];
  const bucketB = [];
  const addA = (geo) => bucketA.push(geo);
  const box = (w, h, d, x, y, z) => boxAt(w, h, d, x, y, z);

  const leftX = gateX - gateHalf;
  const rightX = gateX + gateHalf;
  const postH = 0.86;
  for (const x of [leftX, rightX]) {
    addA(box(0.15, postH, 0.15, x, postH / 2, maxZ));
    bucketB.push(box(0.2, 0.05, 0.2, x, 0.025, maxZ));
  }
  // 门楣两层横梁
  addA(box(2 * gateHalf + 0.42, 0.09, 0.13, gateX, postH + 0.045, maxZ));
  bucketB.push(box(2 * gateHalf + 0.2, 0.05, 0.19, gateX, postH + 0.115, maxZ));

  const group = new THREE.Group();
  group.name = "gate";
  const frame = mergeParts(bucketA, materials.gate);
  const trim = mergeParts(bucketB, materials.gateDark);
  group.add(frame, trim);

  // 半开的木门扇：铰链在右侧门柱，朝院内旋开
  const leafParts = [];
  const leafH = 0.62;
  const leafW = 0.58;
  const leafY = 0.07;
  for (const y of [0.2, 0.5]) {
    leafParts.push(boxAt(leafW, 0.055, 0.035, -leafW / 2, leafY + y, 0));
  }
  for (const x of [-0.09, -0.29, -0.49]) {
    leafParts.push(boxAt(0.085, leafH, 0.03, x, leafY + leafH / 2, 0));
  }
  const leaf = mergeParts(leafParts, materials.gate);
  leaf.position.set(rightX + 0.02, 0, maxZ);
  leaf.rotation.y = -1.15;
  group.add(leaf);

  return group;
}

function createPath(materials) {
  const rng = createRandom(53);
  const stones = [
    { x: -0.5, z: 1.32, r: 0.27 },
    { x: -0.4, z: 1.74, r: 0.24 },
    { x: -0.58, z: 2.16, r: 0.26 },
    { x: -0.46, z: 2.58, r: 0.25 },
    { x: -0.58, z: 3.0, r: 0.27 },
    { x: -0.44, z: 3.42, r: 0.25 },
    { x: -0.55, z: 3.84, r: 0.24 },
    { x: -0.46, z: 4.24, r: 0.26 },
    { x: -0.5, z: 4.66, r: 0.26 },
    { x: -0.46, z: 5.12, r: 0.24 },
    { x: -0.55, z: 5.54, r: 0.21 },
  ];
  const keys = ["stone", "stoneWarm", "stoneCool"];
  const buckets = { stone: [], stoneWarm: [], stoneCool: [] };

  stones.forEach((s, i) => {
    const r = s.r * rng.range(0.94, 1.06);
    const sides = i % 2 === 0 ? 7 : 6;
    const g = new THREE.CylinderGeometry(r, r * 1.05, 0.05, sides, 1);
    g.scale(rng.range(1.02, 1.16), 1, rng.range(0.78, 0.92));
    g.rotateY(rng.range(0, Math.PI * 2));
    g.translate(s.x + rng.range(-0.03, 0.03), 0.028, s.z + rng.range(-0.025, 0.025));
    g.computeVertexNormals();
    buckets[keys[i % keys.length]].push(g);
  });

  const group = new THREE.Group();
  group.name = "stone-path";
  for (const key of keys) {
    const mesh = mergeParts(buckets[key], materials[key]);
    if (mesh) group.add(mesh);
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
