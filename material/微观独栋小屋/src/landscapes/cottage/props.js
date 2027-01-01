import * as THREE from "three";
import { YARD } from "./layout.js";
import { boxAt, mergeParts, placeGeometry } from "../../utils/geometry.js";

/** 庭院木桌与两把椅子。 */
export function createProps(materials) {
  const group = new THREE.Group();
  group.name = "props";
  const { x: tx, z: tz } = YARD.table;

  const buckets = new Map();
  const add = (key, geo) => {
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(geo);
  };

  // ---------- 八角木桌 ----------
  const top = new THREE.CylinderGeometry(0.44, 0.44, 0.07, 8);
  top.rotateY(Math.PI / 8);
  top.translate(tx, 0.62, tz);
  add("wood", top);

  const rim = new THREE.CylinderGeometry(0.35, 0.35, 0.04, 8);
  rim.rotateY(Math.PI / 8);
  rim.translate(tx, 0.565, tz);
  add("woodDark", rim);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add("woodDark", boxAt(0.055, 0.585, 0.055, tx + sx * 0.27, 0.2925, tz + sz * 0.27));
    }
  }
  // 桌面横撑
  add("woodDark", boxAt(0.6, 0.04, 0.045, tx, 0.16, tz + 0.27));
  add("woodDark", boxAt(0.6, 0.04, 0.045, tx, 0.16, tz - 0.27));

  // 桌心小陶盆花
  const pot = new THREE.CylinderGeometry(0.06, 0.045, 0.095, 6);
  pot.translate(tx, 0.7025, tz);
  add("chimney", pot);
  const potStem = new THREE.CylinderGeometry(0.01, 0.012, 0.12, 4);
  potStem.translate(tx, 0.81, tz);
  add("stem", potStem);
  const potBloom = new THREE.IcosahedronGeometry(0.06, 0);
  potBloom.scale(1, 0.8, 1);
  potBloom.translate(tx, 0.88, tz);
  add("flowerPink", potBloom);
  const potLeaf = new THREE.IcosahedronGeometry(1, 0);
  potLeaf.scale(0.075, 0.022, 0.04);
  potLeaf.rotateZ(0.5);
  potLeaf.translate(tx + 0.06, 0.81, tz + 0.01);
  add("leafB", potLeaf);

  // ---------- 两把木椅 ----------
  const chairParts = () => {
    const wood = [];
    const light = [];
    // 座面
    light.push(boxAt(0.38, 0.05, 0.38, 0, 0.42, 0));
    // 椅腿
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        wood.push(boxAt(0.045, 0.42, 0.045, sx * 0.15, 0.21, sz * 0.15));
      }
    }
    // 靠背立柱与横板
    for (const sx of [-1, 1]) {
      wood.push(boxAt(0.045, 0.42, 0.045, sx * 0.15, 0.63, -0.165));
    }
    light.push(boxAt(0.33, 0.075, 0.035, 0, 0.67, -0.165));
    light.push(boxAt(0.33, 0.075, 0.035, 0, 0.79, -0.165));
    return { wood, light };
  };

  const chairs = [
    { x: tx - 0.8, z: tz, ry: Math.PI / 2 }, // 西侧，面向木桌（+X）
    { x: tx + 0.82, z: tz, ry: -Math.PI / 2 }, // 东侧，面向木桌（−X）
  ];
  for (const chair of chairs) {
    const { wood, light } = chairParts();
    for (const g of wood) add("woodDark", placeGeometry(g, chair));
    for (const g of light) add("woodLight", placeGeometry(g, chair));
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
