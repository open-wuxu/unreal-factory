import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** 创建一个平移后的 Box 几何体。 */
export function boxAt(w, h, d, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** 对几何体先旋转（欧拉角 XYZ）再平移，返回同一个几何体。 */
export function placeGeometry(g, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 } = {}) {
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/** 把一组几何体压成可合并的统一属性格式（非索引、position + normal，可选 color）。 */
export function normalizeGeometry(geometry, withColor = false) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(g.attributes)) {
    if (name !== "position" && name !== "normal" && !(withColor && name === "color")) {
      g.deleteAttribute(name);
    }
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

/**
 * 合并同材质的几何体为一个 Mesh。
 * @param {THREE.BufferGeometry[]} parts
 * @param {THREE.Material} material
 */
export function mergeParts(parts, material, { castShadow = true, receiveShadow = true, withColor = false } = {}) {
  if (!parts.length) return null;
  const normalized = parts.map((g) => normalizeGeometry(g, withColor));
  const merged = mergeGeometries(normalized, false);
  if (!merged) throw new Error("mergeParts: 几何体属性不一致，无法合并");
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

/** 沿折线生成低多边形管状几何体（树干、枝杈）。两端不封口。 */
export function createTubeGeometry(points, radii, sides = 6) {
  const up = new THREE.Vector3(0, 1, 0);
  const alt = new THREE.Vector3(1, 0, 0);
  const rings = [];

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const tangent = new THREE.Vector3().subVectors(next, prev).normalize();
    const ref = Math.abs(tangent.y) > 0.9 ? alt : up;
    const u = new THREE.Vector3().crossVectors(tangent, ref).normalize();
    const v = new THREE.Vector3().crossVectors(tangent, u).normalize();
    const r = radii[i];
    const ring = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const cos = Math.cos(a) * r;
      const sin = Math.sin(a) * r;
      ring.push(
        new THREE.Vector3(
          p.x + u.x * cos + v.x * sin,
          p.y + u.y * cos + v.y * sin,
          p.z + u.z * cos + v.z * sin,
        ),
      );
    }
    rings.push({ ring, center: p });
  }

  const positions = [];
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const outward = new THREE.Vector3();

  const pushTri = (p0, p1, p2, axisPoint) => {
    ab.subVectors(p1, p0);
    ac.subVectors(p2, p0);
    n.crossVectors(ab, ac);
    centroid.copy(p0).add(p1).add(p2).multiplyScalar(1 / 3);
    outward.subVectors(centroid, axisPoint);
    if (n.dot(outward) < 0) {
      positions.push(p0.x, p0.y, p0.z, p2.x, p2.y, p2.z, p1.x, p1.y, p1.z);
    } else {
      positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
  };

  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i];
    const b = rings[i + 1];
    const axis = new THREE.Vector3().addVectors(a.center, b.center).multiplyScalar(0.5);
    for (let s = 0; s < sides; s++) {
      const s2 = (s + 1) % sides;
      pushTri(a.ring[s], a.ring[s2], b.ring[s2], axis);
      pushTri(a.ring[s], b.ring[s2], b.ring[s], axis);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}
