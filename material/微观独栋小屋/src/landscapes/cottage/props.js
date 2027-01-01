import * as THREE from "three";
import { DECOR, YARD } from "./layout.js";
import { boxAt, mergeParts, placeGeometry } from "../../utils/geometry.js";
import { createRandom } from "../../utils/random.js";

/** 庭院生活细节：拼板木桌与两把木椅、柴堆、储物木箱、小路灯、陶盆绿植。 */
export function createProps(materials) {
  const group = new THREE.Group();
  group.name = "props";
  const buckets = new Map();
  const add = (key, geo) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(geo);
  };
  const addBox = (key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
    add(key, placeGeometry(boxAt(w, h, d), { x, y, z, rx, ry, rz }));
  };
  const rng = createRandom(71);

  // ============================================================
  // 庭院木桌（木板拼接桌面 + 横撑桌腿 + 桌面花瓶与茶杯）
  // ============================================================
  const { x: tx, z: tz } = YARD.table;
  const tableTop = 0.62;
  {
    // 桌面 4 块木板拼接
    const plankW = 0.92;
    const plankD = 0.132;
    const gap = 0.008;
    for (let k = 0; k < 4; k++) {
      const z = tz - (plankD * 4 + gap * 3) / 2 + plankD / 2 + k * (plankD + gap);
      addBox(k % 2 === 0 ? "woodLight" : "wood", plankW, 0.05, plankD, tx, tableTop - 0.025, z);
    }
    // 桌裙
    addBox("woodDark", 0.84, 0.06, 0.028, tx, 0.54, tz - 0.2);
    addBox("woodDark", 0.84, 0.06, 0.028, tx, 0.54, tz + 0.2);
    addBox("woodDark", 0.028, 0.06, 0.42, tx - 0.41, 0.54, tz);
    addBox("woodDark", 0.028, 0.06, 0.42, tx + 0.41, 0.54, tz);
    // 桌腿
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox("woodDark", 0.06, 0.57, 0.06, tx + sx * 0.4, 0.285, tz + sz * 0.2);
      }
    }
    // 桌腿横向支撑
    for (const sx of [-1, 1]) {
      addBox("woodDark", 0.036, 0.036, 0.42, tx + sx * 0.4, 0.16, tz);
    }
    addBox("woodDark", 0.8, 0.036, 0.036, tx, 0.16, tz);

    // 桌面小花瓶
    const vx = tx - 0.17;
    const vz = tz - 0.07;
    const vase = new THREE.CylinderGeometry(0.045, 0.058, 0.13, 8);
    vase.translate(vx, tableTop + 0.065, vz);
    add("ceramic", vase);
    const neck = new THREE.CylinderGeometry(0.03, 0.036, 0.035, 8);
    neck.translate(vx, tableTop + 0.145, vz);
    add("ceramic", neck);
    const blooms = [
      { dx: 0.02, dz: -0.015, h: 0.11, key: "flowerPink" },
      { dx: -0.035, dz: 0.02, h: 0.13, key: "flowerCream" },
      { dx: 0.035, dz: 0.025, h: 0.09, key: "flowerYellow" },
    ];
    for (const b of blooms) {
      const stem = new THREE.CylinderGeometry(0.006, 0.007, b.h, 4);
      stem.rotateZ(b.dx * 2.2);
      stem.translate(vx + b.dx * 0.4, tableTop + 0.16 + b.h / 2, vz + b.dz * 0.4);
      add("stem", stem);
      const bloom = new THREE.IcosahedronGeometry(0.03, 0);
      bloom.scale(1, 0.78, 1);
      bloom.translate(vx + b.dx * 1.4, tableTop + 0.17 + b.h, vz + b.dz * 1.4);
      add(b.key, bloom);
    }
    for (const [dx, dz, rz] of [
      [0.06, 0.02, 0.5],
      [-0.06, -0.02, -0.55],
    ]) {
      const leaf = new THREE.IcosahedronGeometry(1, 0);
      leaf.scale(0.05, 0.018, 0.03);
      leaf.rotateZ(rz);
      leaf.translate(vx + dx, tableTop + 0.15, vz + dz);
      add("leafB", leaf);
    }
    // 茶杯与茶碟
    const cx = tx + 0.23;
    const cz = tz + 0.06;
    const saucer = new THREE.CylinderGeometry(0.07, 0.058, 0.012, 10);
    saucer.translate(cx, tableTop + 0.006, cz);
    add("ceramic", saucer);
    const cup = new THREE.CylinderGeometry(0.04, 0.03, 0.055, 10);
    cup.translate(cx, tableTop + 0.012 + 0.0275, cz);
    add("ceramic", cup);
    const tea = new THREE.CylinderGeometry(0.033, 0.033, 0.006, 10);
    tea.translate(cx, tableTop + 0.012 + 0.052, cz);
    add("soil", tea);
    const handle = new THREE.TorusGeometry(0.021, 0.007, 4, 6);
    handle.rotateY(Math.PI / 2);
    handle.translate(cx + 0.045, tableTop + 0.04, cz);
    add("ceramic", handle);
  }

  // ============================================================
  // 两把木椅（拼板座面 + 靠背立柱与横板 + 腿部横撑）
  // ============================================================
  const buildChair = (x, z, ry) => {
    const wood = [];
    const light = [];
    // 座面两块木板
    light.push(boxAt(0.4, 0.04, 0.185, 0, 0.42, 0.097));
    wood.push(boxAt(0.4, 0.04, 0.185, 0, 0.42, -0.097));
    // 前腿
    for (const sx of [-1, 1]) {
      wood.push(boxAt(0.045, 0.42, 0.045, sx * 0.16, 0.21, 0.155));
    }
    // 后腿与靠背立柱一体
    for (const sx of [-1, 1]) {
      wood.push(boxAt(0.045, 0.88, 0.045, sx * 0.168, 0.44, -0.17));
    }
    // 腿部横撑
    for (const sx of [-1, 1]) {
      wood.push(boxAt(0.035, 0.03, 0.3, sx * 0.16, 0.14, -0.005));
    }
    wood.push(boxAt(0.32, 0.03, 0.03, 0, 0.14, 0.155));
    // 靠背横板与竖条
    light.push(boxAt(0.37, 0.07, 0.035, 0, 0.82, -0.17));
    light.push(boxAt(0.37, 0.05, 0.03, 0, 0.62, -0.17));
    for (const sx of [-1, 0, 1]) {
      wood.push(boxAt(0.038, 0.2, 0.026, sx * 0.09, 0.72, -0.17));
    }
    for (const g of wood) add("woodDark", placeGeometry(g, { x, y: 0, z, ry }));
    for (const g of light) add("woodLight", placeGeometry(g, { x, y: 0, z, ry }));
  };
  buildChair(tx - 0.78, tz, Math.PI / 2);
  buildChair(tx + 0.78, tz, -Math.PI / 2);

  // ============================================================
  // 靠东墙堆放的木柴
  // ============================================================
  {
    const { x: fx, z: fz } = DECOR.firewood;
    const logLen = 0.3;
    const logR = 0.048;
    const rows = [
      { y: logR + 0.004, offsets: [-0.15, -0.05, 0.05, 0.15], r: logR },
      { y: logR * 2.6, offsets: [-0.1, 0.0, 0.1], r: logR * 0.94 },
      { y: logR * 4.2, offsets: [-0.05, 0.05], r: logR * 0.9 },
    ];
    for (const row of rows) {
      for (const off of row.offsets) {
        const r = row.r * rng.range(0.9, 1.06);
        const y = row.y + rng.range(-0.005, 0.005);
        const z = fz + off + rng.range(-0.008, 0.008);
        const log = new THREE.CylinderGeometry(r, r * 0.95, logLen, 7);
        log.rotateZ(Math.PI / 2);
        log.translate(fx + rng.range(-0.012, 0.012), y, z);
        add("trunk", log);
        for (const sx of [-1, 1]) {
          const end = new THREE.CylinderGeometry(r * 0.84, r * 0.84, 0.008, 7);
          end.rotateZ(Math.PI / 2);
          end.translate(fx + sx * (logLen / 2 + 0.002), y, z);
          add("woodLight", end);
        }
      }
    }
  }

  // ============================================================
  // 木质储物箱（带盖板、护角、铁搭扣）
  // ============================================================
  {
    const { x, z, ry } = DECOR.crate;
    const place = (geo) => {
      geo.rotateY(ry);
      geo.translate(x, 0, z);
      return geo;
    };
    add("wood", place(boxAt(0.42, 0.28, 0.32, 0, 0.14, 0)));
    add("woodLight", place(boxAt(0.46, 0.045, 0.36, 0, 0.3025, 0)));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        add("woodDark", place(boxAt(0.04, 0.285, 0.04, sx * 0.195, 0.1425, sz * 0.145)));
      }
    }
    add("woodDark", place(boxAt(0.15, 0.03, 0.03, 0, 0.34, 0)));
    add("metal", place(boxAt(0.035, 0.055, 0.016, 0, 0.255, 0.166)));
  }

  // ============================================================
  // 两盏小型庭院路灯（暖光玻璃由内部灯光统一驱动）
  // ============================================================
  for (const lamp of DECOR.lamps) {
    const { x, z } = lamp;
    addBox("stoneCool", 0.15, 0.035, 0.15, x, 0.0175, z);
    addBox("woodDark", 0.055, 0.47, 0.055, x, 0.27, z);
    addBox("woodDark", 0.13, 0.025, 0.13, x, 0.5225, z);
    for (const dx of [-0.048, 0.048]) {
      for (const dz of [-0.048, 0.048]) {
        addBox("woodDark", 0.016, 0.12, 0.016, x + dx, 0.595, z + dz);
      }
    }
    addBox("lampGlow", 0.075, 0.11, 0.075, x, 0.595, z);
    const cap = new THREE.ConeGeometry(0.105, 0.05, 4);
    cap.rotateY(Math.PI / 4);
    cap.translate(x, 0.675, z);
    add("woodDark", cap);
    const finial = new THREE.SphereGeometry(0.017, 6, 5);
    finial.translate(x, 0.708, z);
    add("woodDark", finial);
  }

  // ============================================================
  // 屋前陶盆绿植
  // ============================================================
  {
    const { x, z } = DECOR.potFront;
    const pot = new THREE.CylinderGeometry(0.13, 0.095, 0.22, 10);
    pot.translate(x, 0.11, z);
    add("terracotta", pot);
    const rim = new THREE.CylinderGeometry(0.142, 0.142, 0.04, 10);
    rim.translate(x, 0.22, z);
    add("terracotta", rim);
    const soil = new THREE.CylinderGeometry(0.11, 0.11, 0.02, 10);
    soil.translate(x, 0.208, z);
    add("soil", soil);
    const clusters = [
      { dx: 0, dy: 0.36, dz: 0, s: [0.17, 0.14, 0.16], key: "leafA" },
      { dx: 0.13, dy: 0.32, dz: 0.06, s: [0.12, 0.1, 0.11], key: "leafB" },
      { dx: -0.12, dy: 0.31, dz: -0.05, s: [0.115, 0.095, 0.11], key: "leafD" },
      { dx: 0.03, dy: 0.45, dz: -0.03, s: [0.1, 0.085, 0.095], key: "leafC" },
    ];
    for (const c of clusters) {
      const g = new THREE.IcosahedronGeometry(1, 0);
      g.scale(...c.s);
      g.rotateY(rng.range(0, Math.PI * 2));
      g.translate(x + c.dx, c.dy, z + c.dz);
      add(c.key, g);
    }
    for (const [dx, dy, dz, key] of [
      [0.09, 0.4, 0.11, "flowerPink"],
      [-0.1, 0.42, 0.02, "flowerCream"],
      [0.02, 0.5, 0.06, "flowerYellow"],
    ]) {
      const bloom = new THREE.IcosahedronGeometry(0.034, 0);
      bloom.translate(x + dx, dy, z + dz);
      add(key, bloom);
    }
  }

  // ============================================================
  // 花坛前的木质长椅（椅背朝南、面向花坛；拼板座面 + 扶手 + 靠背）
  // ============================================================
  {
    const { x: bx, z: bz } = DECOR.bench;
    const put = (key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) =>
      add(key, placeGeometry(boxAt(w, h, d), { x: bx + x, y, z: bz + z, rx, ry, rz }));
    for (const sx of [-1, 1]) {
      // 前腿延伸为扶手立柱，后腿延伸为靠背立柱
      put("woodDark", 0.045, 0.55, 0.045, sx * 0.34, 0.275, -0.11);
      put("woodDark", 0.045, 0.84, 0.045, sx * 0.34, 0.42, 0.125);
      put("woodDark", 0.055, 0.04, 0.31, sx * 0.34, 0.55, 0.01);
      put("woodDark", 0.045, 0.04, 0.27, sx * 0.34, 0.345, 0.01);
    }
    // 座面三块拼板
    for (const [zi, key] of [
      [-0.092, "woodLight"],
      [0.0, "wood"],
      [0.092, "woodLight"],
    ]) {
      put(key, 0.8, 0.035, 0.088, 0, 0.3625, zi);
    }
    // 靠背横板与竖条
    put("woodLight", 0.8, 0.07, 0.035, 0, 0.77, 0.125);
    put("wood", 0.8, 0.055, 0.03, 0, 0.61, 0.125);
    for (const sx of [-0.2, 0, 0.2]) {
      put("wood", 0.055, 0.14, 0.024, sx, 0.69, 0.125);
    }
    put("woodDark", 0.64, 0.035, 0.035, 0, 0.13, 0.01);
  }

  // ============================================================
  // 院门内侧的木信箱（小坡顶盖 + 门板 + 侧旗）
  // ============================================================
  {
    const { x, z } = DECOR.mailbox;
    addBox("stoneCool", 0.15, 0.03, 0.15, x, 0.015, z);
    addBox("woodDark", 0.055, 0.6, 0.055, x, 0.33, z);
    addBox("wood", 0.18, 0.14, 0.3, x, 0.7, z);
    addBox("woodDark", 0.22, 0.028, 0.34, x, 0.784, z);
    addBox("woodDark", 0.14, 0.022, 0.34, x, 0.808, z);
    addBox("woodLight", 0.15, 0.105, 0.012, x, 0.7, z + 0.156);
    addBox("metal", 0.02, 0.035, 0.02, x, 0.74, z + 0.168);
    addBox("terracotta", 0.014, 0.1, 0.02, x + 0.098, 0.72, z + 0.02);
    addBox("terracotta", 0.014, 0.045, 0.075, x + 0.098, 0.78, z - 0.02);
  }

  // ============================================================
  // 花坛旁的黄铜洒水壶（壶身 + 壶嘴莲蓬 + 提手）
  // ============================================================
  {
    const { x, z } = DECOR.wateringCan;
    const ry = 0.55;
    const place = (geo) => {
      geo.rotateY(ry);
      geo.translate(x, 0, z);
      return geo;
    };
    const body = new THREE.CylinderGeometry(0.082, 0.095, 0.17, 9);
    body.translate(0, 0.085, 0);
    add("metal", place(body));
    const rim = new THREE.CylinderGeometry(0.086, 0.086, 0.02, 9);
    rim.translate(0, 0.176, 0);
    add("metal", place(rim));
    const spoutDir = 0.95;
    const spout = new THREE.CylinderGeometry(0.014, 0.024, 0.24, 6);
    spout.rotateZ(-spoutDir);
    spout.translate(0.075 + Math.sin(spoutDir) * 0.12, 0.05 + Math.cos(spoutDir) * 0.12, 0);
    add("metal", place(spout));
    const rose = new THREE.ConeGeometry(0.038, 0.045, 8);
    rose.rotateZ(Math.PI - spoutDir);
    rose.translate(
      0.075 + Math.sin(spoutDir) * 0.255,
      0.05 + Math.cos(spoutDir) * 0.255,
      0,
    );
    add("metal", place(rose));
    const handle = new THREE.TorusGeometry(0.075, 0.012, 4, 8, Math.PI);
    handle.translate(-0.01, 0.17, 0);
    add("metal", place(handle));
  }

  // ============================================================
  // 前院草坪上的石质鸟浴盆（基座 + 立柱 + 水盆 + 浅水面 + 碎石）
  // ============================================================
  {
    const { x, z } = DECOR.birdbath;
    const base = new THREE.CylinderGeometry(0.16, 0.19, 0.06, 9);
    base.translate(x, 0.03, z);
    add("stoneCool", base);
    const stem = new THREE.CylinderGeometry(0.048, 0.068, 0.36, 8);
    stem.translate(x, 0.24, z);
    add("stone", stem);
    const collar = new THREE.CylinderGeometry(0.1, 0.068, 0.05, 8);
    collar.translate(x, 0.445, z);
    add("stoneCool", collar);
    const bowl = new THREE.CylinderGeometry(0.21, 0.13, 0.075, 10);
    bowl.translate(x, 0.507, z);
    add("stoneWarm", bowl);
    const surface = new THREE.CylinderGeometry(0.175, 0.175, 0.012, 10);
    surface.translate(x, 0.54, z);
    add("water", surface);
    for (const [dx, dz, s, key] of [
      [0.24, 0.1, 0.04, "rockA"],
      [-0.2, 0.16, 0.032, "rockB"],
      [-0.06, -0.24, 0.028, "rockC"],
    ]) {
      const g = new THREE.IcosahedronGeometry(1, 0);
      g.scale(s * 1.2, s * 0.65, s);
      g.rotateY(rng.range(0, Math.PI * 2));
      g.translate(x + dx, 0.014, z + dz);
      add(key, g);
    }
  }

  for (const [key, parts] of buckets) {
    const mesh = mergeParts(parts, materials[key]);
    if (mesh) {
      mesh.name = `prop-${key}`;
      group.add(mesh);
    }
  }
  return group;
}
