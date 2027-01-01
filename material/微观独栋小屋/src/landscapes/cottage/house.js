import * as THREE from "three";
import { HOUSE } from "./layout.js";
import { boxAt, mergeParts, placeGeometry } from "../../utils/geometry.js";

const {
  x: HOUSE_X,
  z: HOUSE_Z,
  halfW,
  halfD,
  plinthH,
  wallH,
  gableRise,
  roofOverhang,
  roofOverhangX,
  roofThickness,
  deckWidth,
  deckDepth,
  deckTop,
} = HOUSE;

const WALL_TOP = plinthH + wallH;
const RIDGE_Y = WALL_TOP + gableRise;

/** 窗户模块：局部坐标原点位于墙面、朝 +Z 外凸。返回待合并的几何体列表。 */
function windowParts(w, h) {
  const t = 0.07;
  const d = 0.075;
  return [
    { key: "glass", g: boxAt(w, h, 0.03, 0, 0, 0.02) },
    { key: "wood", g: boxAt(t, h + t * 2, d, -(w / 2 + t / 2), 0, 0.03) },
    { key: "wood", g: boxAt(t, h + t * 2, d, w / 2 + t / 2, 0, 0.03) },
    { key: "wood", g: boxAt(w, t, d, 0, h / 2 + t / 2, 0.03) },
    { key: "wood", g: boxAt(w, t, d, 0, -(h / 2 + t / 2), 0.03) },
    { key: "mullion", g: boxAt(0.034, h, 0.03, 0, 0, 0.045) },
    { key: "mullion", g: boxAt(w, 0.034, 0.03, 0, 0, 0.045) },
    { key: "woodLight", g: boxAt(w + 0.24, 0.055, 0.13, 0, -(h / 2 + 0.065), 0.05) },
  ];
}

export function createHouse(materials) {
  const buckets = new Map();
  const add = (key, geo) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(geo);
  };
  const addBox = (key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
    add(key, placeGeometry(new THREE.BoxGeometry(w, h, d), { x, y, z, rx, ry, rz }));
  };
  const addParts = (parts, { x = 0, y = 0, z = 0, ry = 0 }) => {
    for (const p of parts) {
      if (ry) p.g.rotateY(ry);
      p.g.translate(x, y, z);
      add(p.key, p.g);
    }
  };

  // ---------- 基座与墙体 ----------
  addBox("foundation", halfW * 2 + 0.14, plinthH, halfD * 2 + 0.14, 0, plinthH / 2, 0);

  // 五边形截面（含山墙）沿 X 轴拉伸
  const shape = new THREE.Shape();
  shape.moveTo(-halfD, plinthH);
  shape.lineTo(halfD, plinthH);
  shape.lineTo(halfD, WALL_TOP);
  shape.lineTo(0, RIDGE_Y);
  shape.lineTo(-halfD, WALL_TOP);
  shape.closePath();
  const wallGeo = new THREE.ExtrudeGeometry(shape, { depth: halfW * 2, bevelEnabled: false, steps: 1 });
  wallGeo.rotateY(Math.PI / 2);
  wallGeo.translate(-halfW, 0, 0);
  add("wall", wallGeo);

  // 四角木饰立柱
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox("wallTrim", 0.1, wallH, 0.1, sx * halfW, plinthH + wallH / 2, sz * halfD);
    }
  }

  // ---------- 坡屋顶 ----------
  const eaveZ = halfD + roofOverhang;
  const slope = gableRise / halfD;
  const eaveY = RIDGE_Y - slope * eaveZ;
  const slopeAngle = Math.atan(slope);
  const slopeLen = Math.hypot(eaveZ, RIDGE_Y - eaveY);
  const roofW = halfW * 2 + roofOverhangX * 2;
  const t = roofThickness;
  const cos = Math.cos(slopeAngle);
  const sin = Math.sin(slopeAngle);
  const midY = (RIDGE_Y + eaveY) / 2;
  const midZ = eaveZ / 2;

  // 前后两片屋面：下表面贴合山墙斜边，沿法线向外抬起一个板厚
  addBox("roof", roofW, t, slopeLen + 0.04, 0, midY + (t / 2) * cos, midZ + (t / 2) * sin, slopeAngle);
  addBox("roof", roofW, t, slopeLen + 0.04, 0, midY + (t / 2) * cos, -midZ - (t / 2) * sin, -slopeAngle);
  // 屋脊压条
  const ridgeTopY = RIDGE_Y + t * cos;
  addBox("roofTrim", roofW + 0.06, 0.085, 0.22, 0, ridgeTopY + 0.02, 0);
  // 屋面横向瓦楞
  for (const f of [0.3, 0.56, 0.82]) {
    const z = eaveZ * f;
    const y = RIDGE_Y - slope * z + t / cos;
    addBox("roofShingle", roofW - 0.06, 0.024, 0.055, 0, y + cos * 0.012, z + sin * 0.012, slopeAngle);
    addBox("roofShingle", roofW - 0.06, 0.024, 0.055, 0, y + cos * 0.012, -(z + sin * 0.012), -slopeAngle);
  }
  // 檐口封板
  const eaveTopY = eaveY + t * cos;
  const eaveTopZ = eaveZ + t * sin;
  addBox("wallTrim", roofW + 0.02, 0.08, 0.05, 0, eaveTopY - 0.055, eaveTopZ);
  addBox("wallTrim", roofW + 0.02, 0.08, 0.05, 0, eaveTopY - 0.055, -eaveTopZ);

  // 烟囱
  const chimneyX = 0.92;
  const chimneyZ = -0.5;
  const roofYHere = RIDGE_Y - slope * Math.abs(chimneyZ) + t / cos;
  const chimneyBottom = roofYHere - 0.1;
  const chimneyTop = RIDGE_Y + 0.56;
  const chimneyH = chimneyTop - chimneyBottom;
  addBox("chimney", 0.36, chimneyH, 0.36, chimneyX, chimneyBottom + chimneyH / 2, chimneyZ);
  addBox("chimneyCap", 0.44, 0.07, 0.44, chimneyX, chimneyTop + 0.035, chimneyZ);
  addBox("chimneyCap", 0.24, 0.13, 0.24, chimneyX, chimneyTop + 0.07 + 0.065, chimneyZ);

  // ---------- 门 ----------
  const doorZ = halfD;
  addBox("wood", 0.075, 1.14, 0.07, -0.3375, plinthH + 0.57, doorZ + 0.02);
  addBox("wood", 0.075, 1.14, 0.07, 0.3375, plinthH + 0.57, doorZ + 0.02);
  addBox("wood", 0.75, 0.08, 0.07, 0, 1.24, doorZ + 0.02);
  addBox("door", 0.6, 1.06, 0.05, 0, plinthH + 0.53, doorZ + 0.02);
  addBox("doorPanel", 0.2, 0.32, 0.02, -0.14, 0.4, doorZ + 0.05);
  addBox("doorPanel", 0.2, 0.32, 0.02, 0.14, 0.4, doorZ + 0.05);
  // 门上的小窗
  addBox("woodLight", 0.36, 0.36, 0.03, 0, 0.93, doorZ + 0.045);
  addBox("glass", 0.27, 0.27, 0.035, 0, 0.93, doorZ + 0.05);
  addBox("mullion", 0.025, 0.27, 0.025, 0, 0.93, doorZ + 0.072);
  addBox("mullion", 0.27, 0.025, 0.025, 0, 0.93, doorZ + 0.072);
  // 门把手
  const knob = new THREE.SphereGeometry(0.032, 8, 6);
  knob.translate(0.21, 0.67, doorZ + 0.075);
  add("metal", knob);
  // 门垫
  addBox("woodLight", 0.66, 0.02, 0.28, 0, deckTop + 0.01, doorZ + 0.24);

  // 门旁小壁灯
  addBox("woodDark", 0.05, 0.05, 0.12, -0.53, 1.34, doorZ + 0.06);
  addBox("woodDark", 0.14, 0.03, 0.12, -0.53, 1.375, doorZ + 0.125);
  addBox("lampGlow", 0.1, 0.13, 0.09, -0.53, 1.295, doorZ + 0.125);
  addBox("woodDark", 0.12, 0.025, 0.1, -0.53, 1.22, doorZ + 0.125);

  // ---------- 窗 ----------
  const frontWindow = windowParts(0.62, 0.66);
  addParts(frontWindow, { x: -1.05, y: 1.06, z: halfD });
  addParts(windowParts(0.62, 0.66), { x: 1.05, y: 1.06, z: halfD });

  addParts(windowParts(0.58, 0.62), { x: halfW, y: 1.03, z: 0.22, ry: Math.PI / 2 });
  addParts(windowParts(0.58, 0.62), { x: -halfW, y: 1.03, z: 0.22, ry: -Math.PI / 2 });
  // 背墙窗：环绕到屋后时仍有可读的建筑立面
  addParts(windowParts(0.62, 0.66), { x: 0, y: 1.06, z: -halfD, ry: Math.PI });

  // 山墙圆窗（东西两侧）
  for (const sx of [-1, 1]) {
    const gx = sx * (halfW + 0.005);
    const gy = WALL_TOP + gableRise * 0.5;
    const ring = new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12);
    ring.rotateZ(Math.PI / 2);
    ring.translate(gx, gy, 0);
    add("wood", ring);
    const disc = new THREE.CylinderGeometry(0.11, 0.11, 0.075, 12);
    disc.rotateZ(Math.PI / 2);
    disc.translate(gx, gy, 0);
    add("glass", disc);
    addBox("mullion", 0.025, 0.22, 0.02, sx * (halfW + 0.045), gy, 0);
    addBox("mullion", 0.02, 0.025, 0.22, sx * (halfW + 0.045), gy, 0);
  }

  // 右侧窗台花箱
  const planterX = 1.05;
  const planterZ = halfD + 0.14;
  addBox("woodDark", 0.74, 0.14, 0.16, planterX, 0.58, planterZ);
  addBox("soil", 0.68, 0.03, 0.12, planterX, 0.655, planterZ);
  const boxBlooms = [
    { dx: -0.24, key: "flowerPink" },
    { dx: -0.08, key: "flowerCream" },
    { dx: 0.08, key: "flowerYellow" },
    { dx: 0.24, key: "flowerLavender" },
  ];
  for (const b of boxBlooms) {
    const stem = new THREE.CylinderGeometry(0.009, 0.011, 0.1, 4);
    stem.translate(planterX + b.dx, 0.7, planterZ);
    add("stem", stem);
    const bloom = new THREE.IcosahedronGeometry(0.052, 0);
    bloom.scale(1, 0.78, 1);
    bloom.rotateY(b.dx * 7);
    bloom.translate(planterX + b.dx, 0.76, planterZ);
    add(b.key, bloom);
  }

  // ---------- 木质露台 ----------
  const deckZ0 = halfD;
  const deckCenterZ = deckZ0 + deckDepth / 2;
  addBox("deckFrame", deckWidth + 0.02, 0.09, deckDepth + 0.02, 0, 0.075, deckCenterZ);
  const plankCount = 6;
  const gap = 0.012;
  const plankDepth = (deckDepth - gap * (plankCount - 1)) / plankCount;
  for (let k = 0; k < plankCount; k++) {
    const z = deckZ0 + k * (plankDepth + gap) + plankDepth / 2;
    addBox(k % 2 === 0 ? "deckA" : "deckB", deckWidth, 0.055, plankDepth, 0, deckTop - 0.0275, z);
  }
  // 台阶
  addBox("deckA", 1.1, 0.095, 0.2, 0, 0.0475, deckZ0 + deckDepth + 0.08);
  addBox("deckB", 1.2, 0.05, 0.2, 0, 0.025, deckZ0 + deckDepth + 0.28);

  // 露台栏杆
  const railFrontZ = deckZ0 + deckDepth - 0.07;
  const railBackZ = deckZ0 + 0.07;
  for (const sx of [-1, 1]) {
    const px = sx * (deckWidth / 2 - 0.04);
    addBox("wood", 0.055, 0.4, 0.055, px, deckTop + 0.2, railBackZ);
    addBox("wood", 0.055, 0.4, 0.055, px, deckTop + 0.2, railFrontZ);
    addBox("wood", 0.055, 0.4, 0.055, sx * 0.62, deckTop + 0.2, railFrontZ);
    addBox("woodLight", 0.045, 0.05, 0.78, px, deckTop + 0.38, (railBackZ + railFrontZ) / 2);
    addBox("woodLight", 0.035, 0.04, 0.78, px, deckTop + 0.19, (railBackZ + railFrontZ) / 2);
    addBox("woodLight", 0.75, 0.05, 0.045, sx * 0.965, deckTop + 0.38, railFrontZ);
    addBox("woodLight", 0.75, 0.04, 0.035, sx * 0.965, deckTop + 0.19, railFrontZ);
  }

  // 合并同材质几何体
  const group = new THREE.Group();
  group.name = "house";
  group.position.set(HOUSE_X, 0, HOUSE_Z);
  for (const [key, parts] of buckets) {
    const mesh = mergeParts(parts, materials[key]);
    if (mesh) {
      mesh.name = `house-${key}`;
      group.add(mesh);
    }
  }
  return group;
}
