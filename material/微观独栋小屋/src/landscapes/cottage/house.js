import * as THREE from "three";
import { HOUSE } from "./layout.js";
import { boxAt, createTubeGeometry, mergeParts, paintGeometry, placeGeometry } from "../../utils/geometry.js";
import { createRandom } from "../../utils/random.js";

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

/** 窗户模块：局部坐标原点位于墙面中心、朝 +Z 外凸；玻璃内凹，外框 / 窗台 / 窗楣有厚度。 */
function windowParts(w, h) {
  const cw = 0.075; // 外框套线宽
  const cd = 0.1; // 外框厚度（外凸墙面）
  const cz = 0.025;
  const st = 0.042; // 内窗扇边框宽
  return [
    // 玻璃：内凹在窗框之后
    { key: "glass", g: boxAt(w, h, 0.025, 0, 0, -0.005) },
    // 外框套线（深色木）
    { key: "wood", g: boxAt(cw, h + cw * 2, cd, -(w / 2 + cw / 2), 0, cz) },
    { key: "wood", g: boxAt(cw, h + cw * 2, cd, w / 2 + cw / 2, 0, cz) },
    { key: "wood", g: boxAt(w + cw * 2, cw, cd, 0, h / 2 + cw / 2, cz) },
    { key: "wood", g: boxAt(w + cw * 2, cw, cd, 0, -(h / 2 + cw / 2), cz) },
    // 内窗扇（浅色细框）
    { key: "woodLight", g: boxAt(st, h, 0.06, -(w / 2 - st / 2), 0, 0.02) },
    { key: "woodLight", g: boxAt(st, h, 0.06, w / 2 - st / 2, 0, 0.02) },
    { key: "woodLight", g: boxAt(w - st * 2, st, 0.06, 0, h / 2 - st / 2, 0.02) },
    { key: "woodLight", g: boxAt(w - st * 2, st, 0.06, 0, -(h / 2 - st / 2), 0.02) },
    // 十字窗格
    { key: "mullion", g: boxAt(0.03, h - st * 2, 0.035, 0, 0, 0.028) },
    { key: "mullion", g: boxAt(w - st * 2, 0.03, 0.035, 0, 0, 0.028) },
    // 窗台（外凸）与窗楣
    { key: "woodLight", g: boxAt(w + cw * 2 + 0.14, 0.055, 0.18, 0, -(h / 2 + cw + 0.02), 0.06) },
    { key: "woodLight", g: boxAt(w + cw * 2 + 0.12, 0.045, 0.13, 0, h / 2 + cw + 0.018, 0.05) },
  ];
}

export function createHouse(materials) {
  const buckets = new Map();
  const coloredKeys = new Set(["roofShingle"]);
  const add = (key, geo) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(geo);
  };
  const addBox = (key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
    add(key, placeGeometry(boxAt(w, h, d), { x, y, z, rx, ry, rz }));
  };
  const addParts = (parts, { x = 0, y = 0, z = 0, ry = 0 }) => {
    for (const p of parts) {
      if (ry) p.g.rotateY(ry);
      p.g.translate(x, y, z);
      add(p.key, p.g);
    }
  };

  // ---------- 石质基座与墙体 ----------
  // 两级石基：下层更宽更厚，形成建筑的落地感
  addBox("foundation", halfW * 2 + 0.22, 0.05, halfD * 2 + 0.22, 0, 0.025, 0);
  addBox("foundation", halfW * 2 + 0.13, plinthH - 0.05, halfD * 2 + 0.13, 0, 0.05 + (plinthH - 0.05) / 2, 0);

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

  // 基座与墙体之间的压顶线脚
  addBox("wallTrim", halfW * 2 + 0.15, 0.035, halfD * 2 + 0.15, 0, plinthH + 0.0175, 0);
  // 四角木饰立柱（略突出墙面，形成墙角层次）
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox("wallTrim", 0.11, wallH, 0.11, sx * halfW, plinthH + wallH / 2, sz * halfD);
    }
  }
  // 山墙底部横向线脚（墙体到山墙的过渡）
  for (const sx of [-1, 1]) {
    addBox("wallTrim", 0.055, 0.06, halfD * 2 + 0.08, sx * (halfW + 0.022), WALL_TOP - 0.03, 0);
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

  /**
   * 坡面局部坐标：x 横向，y 沿屋面外法线（0 为望板下表面），z 从屋脊沿坡面向檐口。
   * 变换到房屋局部坐标：绕 X 抬升坡角（背坡再绕 Y 旋转 π），锚定屋脊高度 RIDGE_Y。
   */
  const slopeToHouse = (geo, back = false) => {
    geo.rotateX(slopeAngle);
    if (back) geo.rotateY(Math.PI);
    geo.translate(0, RIDGE_Y, 0);
    return geo;
  };
  const addSlopePair = (key, geo) => {
    add(key, slopeToHouse(geo.clone(), false));
    add(key, slopeToHouse(geo, true));
  };

  // 前后两片屋面板（带厚度，下表面贴合山墙斜边）
  add("roof", slopeToHouse(boxAt(roofW, t, slopeLen + 0.04, 0, t / 2, slopeLen / 2), false));
  add("roof", slopeToHouse(boxAt(roofW, t, slopeLen + 0.04, 0, t / 2, slopeLen / 2), true));

  // 分层木瓦：上下错缝、逐片着色、轻微高低错落（合并为单个网格）
  {
    const rng = createRandom(301);
    const toneA = new THREE.Color(0x73533d);
    const toneB = new THREE.Color(0x684b39);
    const toneC = new THREE.Color(0x7d5e47);
    const ROWS = 7;
    const rowLen = slopeLen / ROWS;
    const TILE_W = 0.34;
    const tileTh = 0.03;
    for (let r = 0; r < ROWS; r++) {
      const z0 = r === 0 ? 0.008 : r * rowLen - 0.068;
      const z1 = Math.min(slopeLen + 0.012, (r + 1) * rowLen + 0.05);
      const tileLen = z1 - z0;
      const zc = (z0 + z1) / 2;
      // 上排略高，形成瓦片搭接的层次
      const yc = t + 0.014 + (ROWS - 1 - r) * 0.0042;
      const offset = (r % 2) * TILE_W * 0.5;
      for (let x = -roofW / 2 - offset; x < roofW / 2; x += TILE_W) {
        const a = Math.max(x, -roofW / 2);
        const b = Math.min(x + TILE_W - 0.007, roofW / 2);
        if (b - a <= 0.06) continue;
        const inner = a > -roofW / 2 + 0.01 && b < roofW / 2 - 0.01;
        const cx = (a + b) / 2 + (inner ? rng.range(-0.006, 0.006) : 0);
        const g = boxAt(b - a, tileTh, tileLen, cx, yc + rng.range(-0.0025, 0.0025), zc);
        const color = toneA.clone().lerp(toneB, rng() * 0.55);
        if (rng() > 0.8) color.lerp(toneC, 0.5);
        color.multiplyScalar(0.94 + rng() * 0.11);
        paintGeometry(g, color);
        g.rotateX(rng.range(-0.01, 0.01));
        addSlopePair("roofShingle", g);
      }
    }
  }

  // 屋脊：脊梁 + 压顶板 + 两端脊饰
  const ridgeTopY = RIDGE_Y + t * cos;
  const ridgeBeamY = ridgeTopY + 0.04;
  addBox("roofTrim", roofW + 0.1, 0.055, 0.2, 0, ridgeBeamY, 0);
  addBox("roofTrim", roofW + 0.2, 0.035, 0.29, 0, ridgeBeamY + 0.045, 0);
  for (const sx of [-1, 1]) {
    const fx = sx * (roofW / 2 + 0.075);
    addBox("roofTrim", 0.085, 0.13, 0.105, fx, ridgeBeamY + 0.04, 0);
    const finial = new THREE.ConeGeometry(0.062, 0.07, 4);
    finial.rotateY(Math.PI / 4);
    finial.translate(fx, ridgeBeamY + 0.14, 0);
    add("roofTrim", finial);
  }

  // 檐口封檐板（前后）与山墙博风板（东西两侧斜边）
  addSlopePair("wallTrim", boxAt(roofW + 0.05, 0.1, 0.045, 0, t / 2 - 0.005, slopeLen + 0.015));
  for (const sx of [-1, 1]) {
    addSlopePair("roofTrim", boxAt(0.05, 0.15, slopeLen + 0.035, sx * (roofW / 2 + 0.012), t / 2 + 0.005, (slopeLen + 0.035) / 2));
  }

  // 屋檐底部的木椽（前后两坡各 7 根，从墙内伸到檐口）
  {
    const count = 7;
    const span = halfW * 2 - 0.1;
    for (let i = 0; i < count; i++) {
      const x = -span / 2 + (span * i) / (count - 1);
      addSlopePair("woodDark", boxAt(0.055, 0.06, 0.44, x, -0.032, slopeLen - 0.205));
    }
  }

  // ---------- 烟囱 ----------
  const chimneyX = 0.92;
  const chimneyZ = -0.5;
  const chimneyPlaneY = RIDGE_Y - slope * Math.abs(chimneyZ);
  const chimneyTop = RIDGE_Y + 0.5;
  const chimneyBottom = chimneyPlaneY - 0.14;
  const chimneyH = chimneyTop - chimneyBottom;
  addBox("chimney", 0.38, chimneyH, 0.38, chimneyX, chimneyBottom + chimneyH / 2, chimneyZ);
  // 屋面交接处的石质泛水套座
  addBox("chimneyCap", 0.48, 0.15, 0.48, chimneyX, chimneyPlaneY + 0.075, chimneyZ);
  // 砖石凹凸：东西 / 南北可视面交错凸出的砖块
  {
    const rng = createRandom(317);
    const brickH = 0.055;
    const brickW = 0.105;
    const rows = Math.max(3, Math.floor((chimneyTop - chimneyPlaneY - 0.34) / 0.115));
    for (let row = 0; row < rows; row++) {
      const y = chimneyPlaneY + 0.3 + row * 0.115;
      if (y > chimneyTop - 0.06) break;
      const shift = row % 2 === 0 ? -0.06 : 0.06;
      for (let k = -1; k <= 1; k++) {
        const offset = k * 0.115 + shift * 0.5;
        if (Math.abs(offset) > 0.13) continue;
        if (rng() < 0.12) continue;
        addBox("brick", brickW, brickH, 0.022, chimneyX + offset, y, chimneyZ + 0.19 + 0.011);
        if (rng() > 0.25) addBox("brick", 0.022, brickH, brickW, chimneyX + 0.19 + 0.011, y, chimneyZ + offset);
      }
    }
  }
  // 顶部盖板 + 收口砖座 + 两个陶土烟囱帽
  addBox("chimneyCap", 0.48, 0.055, 0.48, chimneyX, chimneyTop + 0.0275, chimneyZ);
  addBox("brick", 0.3, 0.11, 0.3, chimneyX, chimneyTop + 0.055 + 0.055, chimneyZ);
  for (const dx of [-0.075, 0.075]) {
    const pot = new THREE.CylinderGeometry(0.056, 0.066, 0.13, 8);
    pot.translate(chimneyX + dx, chimneyTop + 0.165 + 0.065, chimneyZ);
    add("terracotta", pot);
    const flue = new THREE.CylinderGeometry(0.04, 0.04, 0.012, 8);
    flue.translate(chimneyX + dx, chimneyTop + 0.165 + 0.136, chimneyZ);
    add("mat", flue);
  }

  // ---------- 门 ----------
  const doorZ = halfD;
  const doorH = 1.06;
  const doorHalf = 0.3;
  // 门框套线（加厚、外凸）
  addBox("wood", 0.085, doorH, 0.1, -(doorHalf + 0.0425), plinthH + doorH / 2, doorZ + 0.03);
  addBox("wood", 0.085, doorH, 0.1, doorHalf + 0.0425, plinthH + doorH / 2, doorZ + 0.03);
  addBox("wood", doorHalf * 2 + 0.17 + 0.02, 0.085, 0.1, 0, plinthH + doorH + 0.0425, doorZ + 0.03);
  // 门扇（内凹于门框）
  const leafZ = doorZ - 0.01;
  addBox("door", doorHalf * 2, doorH, 0.045, 0, plinthH + doorH / 2, leafZ);
  // 门板分区：下部两块凹板 + 中部横档 + 上部玻璃窗
  for (const sx of [-1, 1]) {
    addBox("doorPanel", 0.215, 0.4, 0.02, sx * 0.145, 0.46, leafZ + 0.03);
    addBox("door", 0.155, 0.33, 0.02, sx * 0.145, 0.46, leafZ + 0.038);
  }
  addBox("doorPanel", 0.53, 0.055, 0.022, 0, 0.7, leafZ + 0.03);
  // 门上小窗
  addBox("woodLight", 0.35, 0.35, 0.03, 0, 0.97, leafZ + 0.028);
  addBox("glass", 0.275, 0.275, 0.02, 0, 0.97, leafZ + 0.032);
  addBox("mullion", 0.025, 0.275, 0.025, 0, 0.97, leafZ + 0.05);
  addBox("mullion", 0.275, 0.025, 0.025, 0, 0.97, leafZ + 0.05);
  // 门把手 + 背板 + 铰链
  addBox("metal", 0.03, 0.11, 0.012, 0.215, 0.68, leafZ + 0.03);
  const knob = new THREE.SphereGeometry(0.028, 8, 6);
  knob.translate(0.215, 0.7, leafZ + 0.058);
  add("metal", knob);
  for (const hy of [0.38, 0.96]) {
    addBox("metal", 0.028, 0.075, 0.022, -0.285, hy, leafZ + 0.02);
  }
  // 门槛与门垫
  addBox("woodDark", 0.72, 0.03, 0.13, 0, deckTop + 0.015, doorZ + 0.035);
  addBox("mat", 0.62, 0.018, 0.26, 0, deckTop + 0.009, doorZ + 0.255);

  // 门旁壁灯（暖光玻璃由内部灯光统一驱动）
  addBox("woodDark", 0.06, 0.16, 0.025, -0.53, 1.31, doorZ + 0.013);
  addBox("woodDark", 0.03, 0.03, 0.14, -0.53, 1.378, doorZ + 0.075);
  addBox("woodDark", 0.17, 0.028, 0.15, -0.53, 1.39, doorZ + 0.132);
  const lampCap = new THREE.ConeGeometry(0.1, 0.05, 4);
  lampCap.rotateY(Math.PI / 4);
  lampCap.translate(-0.53, 1.427, doorZ + 0.132);
  add("woodDark", lampCap);
  addBox("lampGlow", 0.08, 0.125, 0.08, -0.53, 1.305, doorZ + 0.132);
  for (const dx of [-0.047, 0.047]) {
    for (const dz of [-0.047, 0.047]) {
      addBox("woodDark", 0.016, 0.13, 0.016, -0.53 + dx, 1.305, doorZ + 0.132 + dz);
    }
  }
  addBox("woodDark", 0.13, 0.022, 0.13, -0.53, 1.238, doorZ + 0.132);

  // ---------- 窗 ----------
  /**
   * 窗扇两侧的木百叶窗：底板 + 内凹面板 + 上下横档，鼠尾草绿与暖白墙面形成柔和对比。
   * 局部坐标与 windowParts 一致（原点在窗心、朝 +Z 外凸）。
   */
  const addShutters = (w, h, x, y, z, ry = 0) => {
    const cw = 0.075;
    const sw = 0.19;
    const sh = h + cw * 2 - 0.02;
    const offset = w / 2 + cw + 0.012 + sw / 2;
    for (const sx of [-1, 1]) {
      const cx = sx * offset;
      const parts = [
        boxAt(sw, sh, 0.028, cx, 0, 0.016),
        boxAt(sw - 0.075, sh - 0.16, 0.014, cx, 0, 0.036),
        boxAt(sw, 0.045, 0.018, cx, sh / 2 - 0.11, 0.044),
        boxAt(sw, 0.045, 0.018, cx, -(sh / 2 - 0.11), 0.044),
      ];
      for (const g of parts) {
        if (ry) g.rotateY(ry);
        g.translate(x, y, z);
        add("shutter", g);
      }
    }
  };
  addParts(windowParts(0.62, 0.66), { x: -1.05, y: 1.06, z: halfD });
  addShutters(0.62, 0.66, -1.05, 1.06, halfD);
  addParts(windowParts(0.62, 0.66), { x: 1.05, y: 1.06, z: halfD });
  addShutters(0.62, 0.66, 1.05, 1.06, halfD);
  addParts(windowParts(0.58, 0.62), { x: halfW, y: 1.03, z: 0.22, ry: Math.PI / 2 });
  addShutters(0.58, 0.62, halfW, 1.03, 0.22, Math.PI / 2);
  addParts(windowParts(0.58, 0.62), { x: -halfW, y: 1.03, z: 0.22, ry: -Math.PI / 2 });
  addShutters(0.58, 0.62, -halfW, 1.03, 0.22, -Math.PI / 2);
  // 背墙窗：环绕到屋后时仍有可读的建筑立面
  addParts(windowParts(0.62, 0.66), { x: 0, y: 1.06, z: -halfD, ry: Math.PI });
  addShutters(0.62, 0.66, 0, 1.06, -halfD, Math.PI);

  // 山墙圆窗（东西两侧，带外圈 / 内圈 / 十字窗格）
  for (const sx of [-1, 1]) {
    const gx = sx * (halfW + 0.01);
    const gy = WALL_TOP + gableRise * 0.5;
    const outer = new THREE.CylinderGeometry(0.175, 0.175, 0.075, 14);
    outer.rotateZ(Math.PI / 2);
    outer.translate(gx, gy, 0);
    add("wood", outer);
    const inner = new THREE.CylinderGeometry(0.145, 0.145, 0.09, 14);
    inner.rotateZ(Math.PI / 2);
    inner.translate(gx, gy, 0);
    add("woodLight", inner);
    const disc = new THREE.CylinderGeometry(0.108, 0.108, 0.085, 14);
    disc.rotateZ(Math.PI / 2);
    disc.translate(gx, gy, 0);
    add("glass", disc);
    addBox("mullion", 0.026, 0.22, 0.02, sx * (halfW + 0.048), gy, 0);
    addBox("mullion", 0.02, 0.026, 0.22, sx * (halfW + 0.048), gy, 0);
  }

  // 两扇前窗的窗台花箱（紫褐木箱 + 泥土 + 花茎与垂叶，左右花色不同）
  const addWindowPlanter = (planterX, seed, blooms) => {
    const planterZ = halfD + 0.175;
    const planterBottom = 0.6625; // 窗台顶面
    addBox("woodDark", 0.78, 0.145, 0.17, planterX, planterBottom + 0.0725, planterZ);
    addBox("wood", 0.82, 0.022, 0.19, planterX, planterBottom + 0.145, planterZ);
    addBox("soil", 0.72, 0.03, 0.12, planterX, planterBottom + 0.14, planterZ);
    for (const sx of [-1, 1]) {
      addBox("woodDark", 0.04, 0.075, 0.12, planterX + sx * 0.28, planterBottom - 0.03, halfD + 0.075);
    }
    const rng = createRandom(seed);
    const soilTop = planterBottom + 0.155;
    for (const b of blooms) {
      const h = rng.range(0.08, 0.13);
      const stem = new THREE.CylinderGeometry(0.008, 0.01, h, 4);
      stem.translate(planterX + b.dx, soilTop + h / 2, planterZ + rng.range(-0.02, 0.02));
      add("stem", stem);
      const bloom = new THREE.IcosahedronGeometry(0.046, 0);
      bloom.scale(1, 0.74, 1);
      bloom.rotateY(b.dx * 9);
      bloom.translate(planterX + b.dx, soilTop + h + 0.022, planterZ);
      add(b.key, bloom);
      const leaf = new THREE.IcosahedronGeometry(1, 0);
      leaf.scale(0.075, 0.026, 0.05);
      leaf.rotateZ(rng.range(-0.5, 0.5));
      leaf.translate(planterX + b.dx + rng.range(-0.05, 0.05), soilTop + 0.02, planterZ + rng.range(-0.02, 0.025));
      add("leafB", leaf);
    }
    // 垂出箱沿的叶片
    for (const dx of [-0.3, -0.05, 0.22]) {
      const trail = new THREE.IcosahedronGeometry(1, 0);
      trail.scale(0.055, 0.085, 0.04);
      trail.rotateZ(dx * 2.2);
      trail.translate(planterX + dx, planterBottom + 0.05, planterZ + 0.095);
      add("leafC", trail);
    }
  };
  addWindowPlanter(1.05, 331, [
    { dx: -0.27, key: "flowerPink" },
    { dx: -0.13, key: "flowerCream" },
    { dx: 0.0, key: "flowerYellow" },
    { dx: 0.14, key: "flowerLavender" },
    { dx: 0.27, key: "flowerPink" },
  ]);
  addWindowPlanter(-1.05, 337, [
    { dx: -0.26, key: "flowerLavender" },
    { dx: -0.12, key: "flowerYellow" },
    { dx: 0.01, key: "flowerCream" },
    { dx: 0.15, key: "flowerCoral" },
    { dx: 0.27, key: "flowerCream" },
  ]);

  // ---------- 檐沟与落水管（前檐，铜色金属） ----------
  addBox("metal", roofW + 0.02, 0.06, 0.085, 0, 1.262, 1.655);
  // 落水管沿右前墙角下行，顶部弯头接檐沟
  addBox("metal", 0.055, 0.055, 0.3, 1.68, 1.255, 1.49);
  addBox("metal", 0.055, 1.18, 0.055, 1.68, 0.66, halfD + 0.085);
  addBox("metal", 0.06, 0.05, 0.12, 1.68, 0.06, halfD + 0.13);
  for (const by of [0.42, 1.0]) {
    addBox("metal", 0.075, 0.022, 0.07, 1.68, by, halfD + 0.085);
  }

  // ---------- 东墙前角的攀援藤蔓 ----------
  {
    const rng = createRandom(367);
    const wallX = halfW + 0.045;
    const ivySpots = [
      [0.96, 0.2, 0.13], [1.06, 0.27, 0.11], [0.88, 0.34, 0.1], [1.0, 0.43, 0.12],
      [1.1, 0.5, 0.095], [0.92, 0.58, 0.11], [1.04, 0.64, 0.085], [0.86, 0.72, 0.1],
      [1.08, 0.8, 0.085], [0.96, 0.88, 0.1], [1.04, 0.96, 0.075], [0.9, 1.04, 0.09],
      [1.02, 1.14, 0.08], [1.1, 1.24, 0.07], [0.94, 1.32, 0.075], [1.04, 1.42, 0.065],
      [0.98, 1.52, 0.06], [1.06, 1.6, 0.05], [0.84, 0.28, 0.08], [1.15, 0.38, 0.08],
    ];
    const keys = ["leafD", "leafB", "leafD", "leafC", "leafE", "leafB"];
    ivySpots.forEach(([iz, iy, s], i) => {
      const g = new THREE.IcosahedronGeometry(1, 0);
      g.scale(0.022 + s * 0.055, s * rng.range(0.85, 1.15), s * rng.range(0.9, 1.25));
      g.rotateX(rng.range(-0.5, 0.5));
      g.rotateZ(rng.range(-0.3, 0.3));
      g.rotateY(rng.range(-0.4, 0.4));
      g.translate(wallX + rng.range(0, 0.03), iy, iz + rng.range(-0.035, 0.035));
      add(keys[i % keys.length], g);
    });
    const stems = [
      {
        pts: [[halfW + 0.015, 0.16, 0.96], [halfW + 0.022, 0.7, 0.98], [halfW + 0.022, 1.2, 1.03], [halfW + 0.014, 1.64, 1.0]],
        r: [0.022, 0.018, 0.013, 0.008],
      },
      {
        pts: [[halfW + 0.015, 0.16, 1.06], [halfW + 0.022, 0.78, 1.08], [halfW + 0.022, 1.32, 1.05]],
        r: [0.018, 0.013, 0.008],
      },
    ];
    for (const stem of stems) {
      add(
        "woodDark",
        createTubeGeometry(stem.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)), stem.r, 4),
      );
    }
  }

  // ---------- 木质露台 ----------
  const deckZ0 = halfD;
  const deckFrontZ = deckZ0 + deckDepth;
  const plankTh = 0.05;
  const plankY = deckTop - plankTh / 2;
  const frameH = 0.06;
  const frameY = plankY - plankTh / 2 - frameH / 2; // 框架位于木板正下方
  const rimW = 0.06;
  {
    const rng = createRandom(353);
    // 周边梁 + 内部龙骨（可见的底部支撑结构）
    addBox("deckFrame", deckWidth, frameH, rimW, 0, frameY, deckFrontZ - rimW / 2);
    addBox("deckFrame", deckWidth, frameH, rimW, 0, frameY, deckZ0 + rimW / 2);
    addBox("deckFrame", rimW, frameH, deckDepth - rimW * 2, -(deckWidth / 2 - rimW / 2), frameY, deckZ0 + deckDepth / 2);
    addBox("deckFrame", rimW, frameH, deckDepth - rimW * 2, deckWidth / 2 - rimW / 2, frameY, deckZ0 + deckDepth / 2);
    for (const x of [-1.0, -0.5, 0, 0.5, 1.0]) {
      addBox("deckFrame", 0.05, frameH - 0.012, deckDepth - rimW * 2, x, frameY, deckZ0 + deckDepth / 2);
    }
    // 底部短柱与石垫
    const postSpots = [
      [-1.27, deckZ0 + 0.1],
      [1.27, deckZ0 + 0.1],
      [-1.27, deckFrontZ - 0.1],
      [1.27, deckFrontZ - 0.1],
      [0, deckFrontZ - 0.1],
    ];
    for (const [px, pz] of postSpots) {
      addBox("stoneCool", 0.14, 0.028, 0.14, px, 0.014, pz);
      addBox("deckFrame", 0.085, frameY - frameH / 2 - 0.026, 0.085, px, (frameY - frameH / 2 + 0.028) / 2, pz);
    }
    // 7 块木板，板间留缝，每块在随机位置断开形成错缝拼接
    const plankCount = 7;
    const gap = 0.011;
    const plankDepth = (deckDepth - gap * (plankCount - 1)) / plankCount;
    for (let k = 0; k < plankCount; k++) {
      const z = deckZ0 + k * (plankDepth + gap) + plankDepth / 2;
      const key = k % 2 === 0 ? "deckA" : "deckB";
      const joint = rng.range(-0.85, 0.85);
      const pieces = [
        [-deckWidth / 2, joint - 0.006],
        [joint + 0.006, deckWidth / 2],
      ];
      for (const [a, b] of pieces) {
        if (b - a < 0.08) continue;
        addBox(key, b - a, plankTh, plankDepth, (a + b) / 2, plankY + rng.range(-0.0012, 0.0012), z);
      }
    }
    // 台阶：踏板拼板 + 立面踢板 + 侧面侧板
    const step1Top = 0.095;
    const step1W = 1.1;
    const step1D = 0.24;
    const step1Z0 = deckFrontZ;
    for (const [zi, key] of [
      [step1Z0 + step1D * 0.27, "deckA"],
      [step1Z0 + step1D * 0.73, "deckB"],
    ]) {
      addBox(key, step1W, 0.035, step1D * 0.46, 0, step1Top - 0.0175, zi);
    }
    addBox("deckFrame", step1W, 0.055, 0.03, 0, 0.043, step1Z0 + step1D - 0.015);
    for (const sx of [-1, 1]) {
      addBox("deckFrame", 0.035, 0.085, step1D, sx * (step1W / 2 - 0.0175), 0.0525, step1Z0 + step1D / 2);
    }
    const step2Top = 0.05;
    const step2W = 1.2;
    const step2D = 0.2;
    const step2Z0 = step1Z0 + step1D;
    for (const [zi, key] of [
      [step2Z0 + step2D * 0.27, "deckB"],
      [step2Z0 + step2D * 0.73, "deckA"],
    ]) {
      addBox(key, step2W, 0.03, step2D * 0.46, 0, step2Top - 0.015, zi);
    }
    addBox("deckFrame", step2W, 0.04, 0.025, 0, 0.02, step2Z0 + step2D - 0.0125);
    for (const sx of [-1, 1]) {
      addBox("deckFrame", 0.03, 0.05, step2D, sx * (step2W / 2 - 0.015), 0.025, step2Z0 + step2D / 2);
    }
  }

  // 露台栏杆：立柱 + 扶手 + 下横梁 + 竖向栏杆条
  {
    const railFrontZ = deckFrontZ - 0.06;
    const railBackZ = deckZ0 + 0.06;
    const cornerX = deckWidth / 2 - 0.07;
    const openingX = 0.62;
    const postSize = 0.06;
    const postH = 0.42;
    const postY = deckTop + postH / 2;
    // 角柱
    for (const sx of [-1, 1]) {
      for (const z of [railBackZ, railFrontZ]) {
        addBox("wood", postSize, postH, postSize, sx * cornerX, postY, z);
      }
    }
    // 台阶开口两侧立柱（略高，带柱帽）
    for (const sx of [-1, 1]) {
      const x = sx * openingX;
      addBox("wood", postSize, postH + 0.05, postSize, x, deckTop + (postH + 0.05) / 2, railFrontZ);
      const cap = new THREE.ConeGeometry(0.058, 0.045, 4);
      cap.rotateY(Math.PI / 4);
      cap.translate(x, deckTop + postH + 0.05 + 0.0225, railFrontZ);
      add("woodDark", cap);
    }
    const railY = deckTop + postH;
    const midZ = (railBackZ + railFrontZ) / 2;
    // 扶手（略出挑）
    for (const sx of [-1, 1]) {
      addBox("woodLight", 0.075, 0.045, railFrontZ - railBackZ + 0.07, sx * cornerX, railY, midZ);
      addBox("woodLight", cornerX - openingX + 0.06, 0.045, 0.075, sx * ((cornerX + openingX) / 2), railY, railFrontZ);
    }
    // 下横梁
    for (const sx of [-1, 1]) {
      addBox("woodLight", 0.045, 0.05, railFrontZ - railBackZ, sx * cornerX, deckTop + 0.16, midZ);
      addBox("woodLight", cornerX - openingX, 0.05, 0.045, sx * ((cornerX + openingX) / 2), deckTop + 0.16, railFrontZ);
    }
    // 竖向栏杆条
    const balY = deckTop + 0.285;
    const balH = 0.215;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = sx * (openingX + 0.13 + i * 0.155);
        addBox("wood", 0.026, balH, 0.026, x, balY, railFrontZ);
        const z = railBackZ + 0.15 + i * 0.155;
        addBox("wood", 0.026, balH, 0.026, sx * cornerX, balY, z);
      }
    }
  }

  // 露台一侧的小陶盆绿植
  {
    const potX = -1.0;
    const potZ = deckZ0 + deckDepth - 0.19;
    const potBase = deckTop;
    const pot = new THREE.CylinderGeometry(0.105, 0.075, 0.16, 10);
    pot.translate(potX, potBase + 0.08, potZ);
    add("terracotta", pot);
    const rim = new THREE.CylinderGeometry(0.115, 0.115, 0.036, 10);
    rim.translate(potX, potBase + 0.17, potZ);
    add("terracotta", rim);
    const soil = new THREE.CylinderGeometry(0.09, 0.09, 0.02, 10);
    soil.translate(potX, potBase + 0.172, potZ);
    add("soil", soil);
    const rng = createRandom(359);
    const leaves = [
      { dx: 0, dy: 0.29, dz: 0, s: [0.14, 0.12, 0.13], key: "leafB" },
      { dx: 0.11, dy: 0.25, dz: 0.05, s: [0.1, 0.085, 0.1], key: "leafC" },
      { dx: -0.1, dy: 0.24, dz: -0.04, s: [0.1, 0.08, 0.095], key: "leafD" },
      { dx: 0.02, dy: 0.36, dz: -0.02, s: [0.085, 0.075, 0.08], key: "leafA" },
    ];
    for (const l of leaves) {
      const g = new THREE.IcosahedronGeometry(1, 0);
      g.scale(...l.s);
      g.rotateY(rng.range(0, Math.PI * 2));
      g.translate(potX + l.dx, potBase + l.dy, potZ + l.dz);
      add(l.key, g);
    }
    for (const [dx, dz, key] of [
      [0.07, 0.08, "flowerPink"],
      [-0.08, -0.05, "flowerCream"],
      [0.0, -0.1, "flowerYellow"],
    ]) {
      const bloom = new THREE.IcosahedronGeometry(0.032, 0);
      bloom.translate(potX + dx, potBase + 0.33, potZ + dz);
      add(key, bloom);
    }
  }

  // 合并同材质几何体
  const group = new THREE.Group();
  group.name = "house";
  group.position.set(HOUSE_X, 0, HOUSE_Z);
  for (const [key, parts] of buckets) {
    const mesh = mergeParts(parts, materials[key], { withColor: coloredKeys.has(key) });
    if (mesh) {
      mesh.name = `house-${key}`;
      group.add(mesh);
    }
  }
  return group;
}
