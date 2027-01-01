import * as THREE from "three";
import { azimuthAltitudeToDirection } from "../geography/CoordinateSystem.js";
import { computeSunPosition } from "../astronomy/SunCalculator.js";
import { getZonedParts, zonedTimeToEpoch } from "../time/TimeSystem.js";

/**
 * 太阳轨迹可视化：在景观外围按真实太阳方向绘制当日轨迹（仅地平线以上部分），
 * 并用小圆球标记当前太阳位置。轨迹随日期、经纬度自动重建，可整体显隐。
 */
export class SunPath {
  constructor({ scene }) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = "sun-path";
    this.group.visible = false;

    this.lineMaterial = new THREE.LineBasicMaterial({
      color: 0xffbf5c,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 16, 10),
      new THREE.MeshBasicMaterial({ color: 0xffd57a, toneMapped: false }),
    );
    this.marker.name = "sun-path-marker";
    this.group.add(this.marker);

    this.line = null;
    this.center = new THREE.Vector3(0, 1, 0);
    this.radius = 9.5;
    this.signature = "";
    this.visible = false;

    scene.add(this.group);
  }

  setVisible(visible) {
    this.visible = Boolean(visible);
    this.group.visible = this.visible;
  }

  _rebuildLine(epochMs, geography, center, radius) {
    const { latitude, longitude, timezone } = geography;
    const parts = getZonedParts(epochMs, timezone);
    const dayStart = zonedTimeToEpoch(
      { year: parts.year, month: parts.month, day: parts.day, hour: 0, minute: 0, second: 0 },
      timezone,
    );
    const stepMinutes = 15;
    const samples = [];
    for (let i = 0; i <= (24 * 60) / stepMinutes; i++) {
      const t = dayStart + i * stepMinutes * 60000;
      const sun = computeSunPosition(t, latitude, longitude, timezone);
      samples.push({ altitude: sun.altitude, azimuth: sun.azimuth });
    }

    const positions = [];
    const dir = new THREE.Vector3();
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      if (a.altitude < -0.5 || b.altitude < -0.5) continue;
      azimuthAltitudeToDirection(a.altitude, a.azimuth, dir);
      const ax = center.x + dir.x * radius;
      const ay = center.y + dir.y * radius;
      const az = center.z + dir.z * radius;
      azimuthAltitudeToDirection(b.altitude, b.azimuth, dir);
      positions.push(ax, ay, az, center.x + dir.x * radius, center.y + dir.y * radius, center.z + dir.z * radius);
    }

    if (this.line) {
      this.group.remove(this.line);
      this.line.geometry.dispose();
      this.line = null;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    this.line = new THREE.LineSegments(geometry, this.lineMaterial);
    this.line.name = "sun-path-line";
    this.line.frustumCulled = false;
    this.group.add(this.line);
  }

  /**
   * 更新太阳轨迹与当前太阳标记。
   * @param {{epochMs:number, astronomy:object, geography:object, bounds:THREE.Box3}} params
   */
  update({ epochMs, astronomy, geography, bounds }) {
    if (!astronomy || !geography) return;
    const b = bounds ?? null;
    if (b && !b.isEmpty()) {
      const c = b.getCenter(new THREE.Vector3());
      const size = b.getSize(new THREE.Vector3());
      this.center.set(c.x, (b.min.y + b.max.y) * 0.5 + 0.4, c.z);
      this.radius = Math.max(size.x, size.z) * 0.58;
    }

    const parts = getZonedParts(epochMs, geography.timezone);
    const signature = `${parts.year}-${parts.month}-${parts.day}|${geography.latitude.toFixed(2)}|${geography.longitude.toFixed(2)}|${geography.timezone}|${this.center.x.toFixed(2)},${this.center.z.toFixed(2)}|${this.radius.toFixed(2)}`;
    if (signature !== this.signature) {
      this.signature = signature;
      this._rebuildLine(epochMs, geography, this.center, this.radius);
    }

    const sunAlt = astronomy.sunAltitude ?? -90;
    const sunAz = astronomy.sunAzimuth ?? 0;
    this.marker.visible = sunAlt > -0.5;
    if (this.marker.visible) {
      const dir = azimuthAltitudeToDirection(sunAlt, sunAz, new THREE.Vector3());
      this.marker.position.set(
        this.center.x + dir.x * this.radius,
        this.center.y + dir.y * this.radius,
        this.center.z + dir.z * this.radius,
      );
    }
  }

  dispose() {
    if (this.line) {
      this.line.geometry.dispose();
      this.group.remove(this.line);
      this.line = null;
    }
    this.lineMaterial.dispose();
    this.marker.geometry.dispose();
    this.marker.material.dispose();
    this.scene.remove(this.group);
  }
}
