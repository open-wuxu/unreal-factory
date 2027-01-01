import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * 为 BoxGeometry 写入与尺寸成比例的平面投影 UV（1 世界单位 = 1 UV 单位），
 * 使木纹、灰泥、石材等平铺纹理在不同尺寸的构件上密度一致。
 */
export function assignPlanarBoxUV(geometry, uvScale = 1) {
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const nx = Math.abs(normal.getX(i));
    const ny = Math.abs(normal.getY(i));
    const nz = Math.abs(normal.getZ(i));
    let u;
    let v;
    if (nx >= ny && nx >= nz) {
      u = z;
      v = y;
    } else if (ny >= nx && ny >= nz) {
      u = x;
      v = z;
    } else {
      u = x;
      v = y;
    }
    uv[i * 2] = u * uvScale;
    uv[i * 2 + 1] = v * uvScale;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/** 创建一个平移后的 Box 几何体（带按尺寸平铺的 UV）。 */
export function boxAt(w, h, d, x = 0, y = 0, z = 0, uvScale = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  assignPlanarBoxUV(g, uvScale);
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

/**
 * 把一组几何体压成可合并的统一属性格式：
 * position + normal + uv（始终保留 UV，供程序化纹理采样），可选顶点色 color。
 */
export function normalizeGeometry(geometry, withColor = false) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(g.attributes)) {
    if (name !== "position" && name !== "normal" && name !== "uv" && !(withColor && name === "color")) {
      g.deleteAttribute(name);
    }
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  return g;
}

/** 给几何体写入统一顶点色（线性工作色彩空间），可叠加亮度系数。 */
export function paintGeometry(geometry, color, brightness = 1) {
  const c = (color?.isColor ? color : new THREE.Color(color)).clone().multiplyScalar(brightness);
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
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

/**
 * 沿折线生成低多边形管状几何体（树干、枝杈、树根）。
 * 带 UV：u 沿周长 0~1，v 沿管长（世界长度），供树皮纹理使用。两端不封口。
 */
export function createTubeGeometry(points, radii, sides = 6) {
  const up = new THREE.Vector3(0, 1, 0);
  const alt = new THREE.Vector3(1, 0, 0);
  const rings = [];
  let length = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (i > 0) length += p.distanceTo(points[i - 1]);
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
    rings.push({ ring, center: p, v: length });
  }

  const positions = [];
  const uvs = [];
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const outward = new THREE.Vector3();

  const pushTri = (p0, p1, p2, uv0, uv1, uv2, axisPoint) => {
    ab.subVectors(p1, p0);
    ac.subVectors(p2, p0);
    n.crossVectors(ab, ac);
    centroid.copy(p0).add(p1).add(p2).multiplyScalar(1 / 3);
    outward.subVectors(centroid, axisPoint);
    if (n.dot(outward) < 0) {
      positions.push(p0.x, p0.y, p0.z, p2.x, p2.y, p2.z, p1.x, p1.y, p1.z);
      uvs.push(uv0[0], uv0[1], uv2[0], uv2[1], uv1[0], uv1[1]);
    } else {
      positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      uvs.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
    }
  };

  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i];
    const b = rings[i + 1];
    const axis = new THREE.Vector3().addVectors(a.center, b.center).multiplyScalar(0.5);
    for (let s = 0; s < sides; s++) {
      const s2 = (s + 1) % sides;
      const ua0 = [s / sides, a.v];
      const ua1 = [(s + 1) / sides, a.v];
      const ub0 = [s / sides, b.v];
      const ub1 = [(s + 1) / sides, b.v];
      pushTri(a.ring[s], a.ring[s2], b.ring[s2], ua0, ua1, ub1, axis);
      pushTri(a.ring[s], b.ring[s2], b.ring[s], ua0, ub1, ub0, axis);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * 不规则多边形石板：倒角顶面 + 斜边倒角 + 侧面 + 真实厚度。
 * points 为 [[x, z], ...]（绕质心任意顺序），顶面位于 y = top，底面位于 y = top - thickness。
 * UV：顶面按世界 XZ 投影，侧面按周长与高度展开。
 */
export function createIrregularSlab(points, { top = 0.045, thickness = 0.06, bevel = 0.018, inset = 0.86 } = {}) {
  let cx = 0;
  let cz = 0;
  for (const [x, z] of points) {
    cx += x;
    cz += z;
  }
  cx /= points.length;
  cz /= points.length;
  const ordered = points
    .map(([x, z]) => ({ x, z, angle: Math.atan2(z - cz, x - cx) }))
    .sort((a, b) => a.angle - b.angle);
  const n = ordered.length;

  // 周长参数
  let perimeter = 0;
  const perim = [0];
  for (let i = 1; i <= n; i++) {
    const a = ordered[i - 1];
    const b = ordered[i % n];
    perimeter += Math.hypot(b.x - a.x, b.z - a.z);
    perim.push(perimeter);
  }

  const makeRing = (scale, y, mode) =>
    ordered.map((p, i) => {
      const x = cx + (p.x - cx) * scale;
      const z = cz + (p.z - cz) * scale;
      const uv = mode === "top" ? [x, z] : [perim[i], y];
      return { x, y, z, uv };
    });

  const topRing = makeRing(inset, top, "top");
  const midRing = makeRing(1, top - bevel, "side");
  const botRing = makeRing(1.03, top - thickness, "side");

  const positions = [];
  const uvs = [];
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const outward = new THREE.Vector3();

  const tri = (a, b, c, ref) => {
    ab.set(b.x - a.x, b.y - a.y, b.z - a.z);
    ac.set(c.x - a.x, c.y - a.y, c.z - a.z);
    normal.crossVectors(ab, ac);
    centroid.set((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3);
    outward.set(centroid.x - ref.x, centroid.y - ref.y, centroid.z - ref.z);
    const push = (p) => {
      positions.push(p.x, p.y, p.z);
      uvs.push(p.uv[0], p.uv[1]);
    };
    if (normal.dot(outward) < 0) {
      push(a);
      push(c);
      push(b);
    } else {
      push(a);
      push(b);
      push(c);
    }
  };

  const center = { x: cx, y: top, z: cz, uv: [cx, cz] };
  const below = { x: cx, y: top - 1, z: cz };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(center, topRing[i], topRing[j], below);
    const yBevel = (topRing[i].y + midRing[i].y) / 2;
    const refBevel = { x: cx, y: yBevel, z: cz };
    tri(topRing[i], topRing[j], midRing[j], refBevel);
    tri(topRing[i], midRing[j], midRing[i], refBevel);
    const ySide = (midRing[i].y + botRing[i].y) / 2;
    const refSide = { x: cx, y: ySide, z: cz };
    tri(midRing[i], midRing[j], botRing[j], refSide);
    tri(midRing[i], botRing[j], botRing[i], refSide);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}
