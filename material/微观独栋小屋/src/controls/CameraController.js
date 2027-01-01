import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { SCENE_CONFIG } from "../config/sceneConfig.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const UP = new THREE.Vector3(0, 1, 0);

/**
 * 相机控制器：正交等距相机 + OrbitControls。
 *
 * - 根据景观包围盒自动计算观察中心、水平/垂直容纳范围与相机距离（仅影响裁剪面）
 * - 支持安全区插图（inset）：控制面板展开时把沙盘居中到未被遮挡的区域内
 * - 自动缓慢环绕、拖拽后延迟恢复、缓动复位、缩放上下限（最小缩放保持完整入画）
 */
export class CameraController {
  constructor({ canvas, config = SCENE_CONFIG.camera, onAutoOrbitChange = null }) {
    this.canvas = canvas;
    this.config = config;
    this.onAutoOrbitChange = onAutoOrbitChange;

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    this.camera.position.set(12, 12, 12);

    this.direction = new THREE.Vector3(...config.direction).normalize();
    this.defaultPolar = Math.acos(this.direction.y);
    this.defaultAzimuth = Math.atan2(this.direction.x, this.direction.z);

    this.target = new THREE.Vector3(0, 0, 0);
    this.homePosition = new THREE.Vector3(12, 12, 12);
    this.homeSpherical = new THREE.Spherical(20, this.defaultPolar, this.defaultAzimuth);
    this.cameraDistance = 20;

    this.fitWidth = 18;
    this.fitHeight = 12;
    this.insets = { left: 0, right: 0, top: 0, bottom: 0 };

    const controls = new OrbitControls(this.camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.enablePan = false;
    controls.rotateSpeed = 0.62;
    controls.zoomSpeed = 0.85;
    controls.minZoom = config.minZoom;
    controls.maxZoom = config.maxZoom;
    controls.minPolarAngle = config.minPolarAngle;
    controls.maxPolarAngle = config.maxPolarAngle;
    controls.autoRotate = true;
    controls.autoRotateSpeed = config.autoRotateSpeed;
    controls.target.copy(this.target);
    this.controls = controls;

    this.autoOrbitEnabled = true;
    this.resumeTimer = 0;
    this.tween = null;

    this._onStart = () => {
      window.clearTimeout(this.resumeTimer);
      this.controls.autoRotate = false;
      if (this.tween) {
        this.tween = null;
        this.controls.enabled = true;
      }
    };
    this._onEnd = () => {
      window.clearTimeout(this.resumeTimer);
      if (!this.autoOrbitEnabled) return;
      this.resumeTimer = window.setTimeout(() => {
        if (this.autoOrbitEnabled && !this.tween) this.controls.autoRotate = true;
      }, config.autoRotateResumeDelay);
    };
    controls.addEventListener("start", this._onStart);
    controls.addEventListener("end", this._onEnd);

    this._onResize = () => this.fitCamera();
    this._onDblClick = () => this.reset(true);
    window.addEventListener("resize", this._onResize);
    canvas.addEventListener("dblclick", this._onDblClick);

    this.camera.lookAt(this.target);
    this.controls.update();
  }

  /**
   * 根据景观包围盒（及可选的真实顶点采样）重新计算观察中心、画幅与相机距离，
   * 并回到默认 45° 等距机位。
   * @param {THREE.Box3} bounds
   * @param {THREE.Vector3[]} [samplePoints] 景观真实顶点采样，用于按可见轮廓居中与取幅
   */
  setLandscapeBounds(bounds, samplePoints = null) {
    if (!bounds || bounds.isEmpty()) return this;
    const box = bounds.clone();
    const center = box.getCenter(new THREE.Vector3());
    let points = Array.isArray(samplePoints) && samplePoints.length ? samplePoints : null;
    if (!points) {
      points = [];
      for (const x of [box.min.x, box.max.x]) {
        for (const y of [box.min.y, box.max.y]) {
          for (const z of [box.min.z, box.max.z]) points.push(new THREE.Vector3(x, y, z));
        }
      }
    }

    // 1) 求默认机位下景观投影轮廓的垂直中心，并让观察中心在水平面内保持于景观中心
    //    （这样自动环绕时沙盘始终绕自身中心旋转，不会偏心）
    const forward = this.direction.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    let minU = Infinity;
    let maxU = -Infinity;
    const rel = new THREE.Vector3();
    for (const point of points) {
      rel.copy(point).sub(center);
      const u = rel.dot(up);
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
    }
    const meanU = (minU + maxU) / 2;
    const targetY = center.y + meanU / up.y;
    this.target.set(center.x, targetY, center.z);

    // 2) 遍历一周方位角，求默认俯仰角下能够完整容纳景观的最大水平 / 垂直半幅
    let maxHalfW = 1;
    let maxHalfH = 1;
    const tmpF = new THREE.Vector3();
    const tmpR = new THREE.Vector3();
    const tmpU = new THREE.Vector3();
    const tmpD = new THREE.Vector3();
    for (let deg = 0; deg < 360; deg += 15) {
      const theta = deg * DEG2RAD;
      tmpD.set(
        Math.sin(this.defaultPolar) * Math.sin(theta),
        Math.cos(this.defaultPolar),
        Math.sin(this.defaultPolar) * Math.cos(theta),
      );
      tmpF.copy(tmpD).negate();
      tmpR.crossVectors(tmpF, UP).normalize();
      tmpU.crossVectors(tmpR, tmpF).normalize();
      for (const point of points) {
        rel.copy(point).sub(this.target);
        maxHalfW = Math.max(maxHalfW, Math.abs(rel.dot(tmpR)));
        maxHalfH = Math.max(maxHalfH, Math.abs(rel.dot(tmpU)));
      }
    }

    this.fitWidth = 2 * maxHalfW * this.config.fitMarginWidth;
    this.fitHeight = 2 * maxHalfH * this.config.fitMarginHeight;

    // 3) 相机与目标点距离（正交比例与距离无关，仅保证裁剪面足够覆盖）
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, 4);
    this.cameraDistance = Math.max(this.config.minDistance, radius * this.config.distanceFactor);
    this.homeSpherical.set(this.cameraDistance, this.defaultPolar, this.defaultAzimuth);
    this.homePosition.setFromSpherical(this.homeSpherical).add(this.target);

    this.camera.near = 0.1;
    this.camera.far = Math.max(120, this.cameraDistance * 6);
    this.controls.target.copy(this.target);
    this.camera.position.copy(this.homePosition);
    this.camera.zoom = 1;
    this.camera.lookAt(this.target);
    this.fitCamera();
    this.controls.update();
    return this;
  }

  /** 控制面板等 UI 占用的安全区（CSS 像素），相机把沙盘居中到剩余区域内。 */
  setInsets(insets = {}) {
    const next = {
      left: Math.max(0, insets.left ?? 0),
      right: Math.max(0, insets.right ?? 0),
      top: Math.max(0, insets.top ?? 0),
      bottom: Math.max(0, insets.bottom ?? 0),
    };
    this.insets = next;
    this.fitCamera();
    return this;
  }

  /** 按当前窗口尺寸与安全区重新计算正交视锥，使沙盘完整落在安全区内。 */
  fitCamera() {
    const W = Math.max(1, window.innerWidth);
    const H = Math.max(1, window.innerHeight);
    const { left: il, right: ir, top: it, bottom: ib } = this.insets;
    const safeW = Math.max(120, W - il - ir);
    const safeH = Math.max(120, H - it - ib);

    // 世界单位 / CSS 像素：同时满足安全区宽度与高度
    const scale = Math.max(this.fitWidth / safeW, this.fitHeight / safeH);
    const worldW = scale * W;
    const worldH = scale * H;

    // 安全区中心在窗口中的像素坐标 → 偏移正交视锥，让投影中心落在安全区中心
    const cx = il + safeW / 2;
    const cy = it + safeH / 2;
    const cxFrustum = -(2 * cx / W - 1) * (worldW / 2);
    const cyFrustum = (2 * cy / H - 1) * (worldH / 2);

    const camera = this.camera;
    camera.left = cxFrustum - worldW / 2;
    camera.right = cxFrustum + worldW / 2;
    camera.top = cyFrustum + worldH / 2;
    camera.bottom = cyFrustum - worldH / 2;
    camera.updateProjectionMatrix();
  }

  setAutoOrbit(on) {
    this.autoOrbitEnabled = Boolean(on);
    if (!this.tween) this.controls.autoRotate = this.autoOrbitEnabled;
    window.clearTimeout(this.resumeTimer);
    this.onAutoOrbitChange?.(this.autoOrbitEnabled);
    return this;
  }

  toggleAutoOrbit() {
    return this.setAutoOrbit(!this.autoOrbitEnabled);
  }

  getAutoOrbit() {
    return this.autoOrbitEnabled;
  }

  /** 缓动回到默认 45° 等距视角与完整入画缩放。 */
  reset(animate = true) {
    window.clearTimeout(this.resumeTimer);
    this.controls.autoRotate = false;

    if (!animate) {
      this.camera.position.copy(this.homePosition);
      this.camera.zoom = 1;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.target);
      this.controls.target.copy(this.target);
      this.controls.enabled = true;
      this.controls.update();
      if (this.autoOrbitEnabled) this.controls.autoRotate = true;
      return;
    }

    this.controls.enabled = false;
    this.tween = {
      start: performance.now(),
      duration: this.config.resetDuration,
      fromOffset: this.camera.position.clone().sub(this.target),
      fromZoom: this.camera.zoom,
    };
  }

  _updateTween(now) {
    if (!this.tween) return;
    const t = Math.min(1, (now - this.tween.start) / this.tween.duration);
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    const fromSph = new THREE.Spherical().setFromVector3(this.tween.fromOffset);
    let dTheta = this.homeSpherical.theta - fromSph.theta;
    dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    const sph = new THREE.Spherical(
      THREE.MathUtils.lerp(fromSph.radius, this.homeSpherical.radius, e),
      THREE.MathUtils.lerp(fromSph.phi, this.homeSpherical.phi, e),
      fromSph.theta + dTheta * e,
    );
    this.camera.position.copy(this.target).add(new THREE.Vector3().setFromSpherical(sph));
    this.camera.zoom = THREE.MathUtils.lerp(this.tween.fromZoom, 1, e);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.target);

    if (t >= 1) {
      this.camera.position.copy(this.homePosition);
      this.camera.zoom = 1;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.target);
      this.controls.target.copy(this.target);
      this.tween = null;
      this.controls.enabled = true;
      this.controls.update();
      if (this.autoOrbitEnabled) this.controls.autoRotate = true;
    }
  }

  /** 每帧更新（由统一主循环调用）。 */
  update(deltaTime) {
    if (this.tween) {
      this._updateTween(performance.now());
      return;
    }
    this.controls.update(Math.min(Math.max(deltaTime, 0), 0.1));
  }

  /** 调试 / 截图：设置球坐标机位（方位角、与 +Y 夹角，度）与缩放，并暂停自动环绕。 */
  setView(azimuthDeg, polarDeg, zoom = 1) {
    window.clearTimeout(this.resumeTimer);
    this.tween = null;
    this.controls.enabled = true;
    this.controls.autoRotate = false;
    this.autoOrbitEnabled = false;
    this.onAutoOrbitChange?.(false);

    const sph = new THREE.Spherical(
      this.cameraDistance,
      THREE.MathUtils.degToRad(polarDeg),
      THREE.MathUtils.degToRad(azimuthDeg),
    );
    this.camera.position.copy(this.target).add(new THREE.Vector3().setFromSpherical(sph));
    this.camera.zoom = zoom;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.target);
    this.controls.target.copy(this.target);
    this.controls.update();
  }

  getState() {
    const offset = this.camera.position.clone().sub(this.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    return {
      target: this.target.toArray(),
      zoom: this.camera.zoom,
      azimuth: sph.theta * RAD2DEG,
      polar: sph.phi * RAD2DEG,
      autoOrbit: this.autoOrbitEnabled,
      insets: { ...this.insets },
      fitWidth: this.fitWidth,
      fitHeight: this.fitHeight,
    };
  }

  dispose() {
    window.clearTimeout(this.resumeTimer);
    window.removeEventListener("resize", this._onResize);
    this.canvas.removeEventListener("dblclick", this._onDblClick);
    this.controls.removeEventListener("start", this._onStart);
    this.controls.removeEventListener("end", this._onEnd);
    this.controls.dispose();
  }
}
