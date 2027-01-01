import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CAMERA, COLORS } from "./config.js";
import { createUI, showFallback } from "./ui.js";
import { createWorld } from "./world/index.js";

/**
 * 主入口：正交等距相机 + OrbitControls。
 * 默认以 45° 等距俯视展示整座沙盘，缓慢自动环绕；拖拽/缩放后短暂停顿再恢复环绕。
 */

const canvas = document.getElementById("scene");

function supportsWebGL2() {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
}

function init() {
  if (!supportsWebGL2()) {
    showFallback();
    return;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch (error) {
    console.error(error);
    showFallback();
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.background);

  const target = new THREE.Vector3(...CAMERA.target);
  const dir = new THREE.Vector3(...CAMERA.direction).normalize();
  const homePosition = target.clone().addScaledVector(dir, CAMERA.distance);
  const homeOffset = homePosition.clone().sub(target);
  const homeSpherical = new THREE.Spherical().setFromVector3(homeOffset);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
  camera.position.copy(homePosition);
  camera.lookAt(target);

  const world = createWorld(scene);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = false;
  controls.rotateSpeed = 0.62;
  controls.zoomSpeed = 0.85;
  controls.minZoom = CAMERA.minZoom;
  controls.maxZoom = CAMERA.maxZoom;
  controls.minPolarAngle = CAMERA.minPolarAngle;
  controls.maxPolarAngle = CAMERA.maxPolarAngle;
  controls.autoRotate = true;
  controls.autoRotateSpeed = CAMERA.autoRotateSpeed;

  let autoOrbitEnabled = true;
  let resumeTimer = 0;
  let tween = null;

  function fitCamera() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / height;
    const frustumHeight = Math.max(CAMERA.frustumHeight, CAMERA.minWidth / aspect);
    camera.left = (-frustumHeight * aspect) / 2;
    camera.right = (frustumHeight * aspect) / 2;
    camera.top = frustumHeight / 2;
    camera.bottom = -frustumHeight / 2;
    camera.updateProjectionMatrix();
  }
  fitCamera();
  controls.update();

  function setAutoOrbit(on) {
    autoOrbitEnabled = on;
    if (!tween) controls.autoRotate = on;
    ui.setOrbit(on);
    window.clearTimeout(resumeTimer);
  }

  const ui = createUI({
    onToggleOrbit: () => setAutoOrbit(!autoOrbitEnabled),
    onReset: () => resetView(true),
  });

  controls.addEventListener("start", () => {
    window.clearTimeout(resumeTimer);
    controls.autoRotate = false;
    if (tween) {
      tween = null;
      controls.enabled = true;
    }
  });

  controls.addEventListener("end", () => {
    window.clearTimeout(resumeTimer);
    if (!autoOrbitEnabled) return;
    resumeTimer = window.setTimeout(() => {
      if (autoOrbitEnabled && !tween) controls.autoRotate = true;
    }, 2600);
  });

  function resetView(animate = true) {
    window.clearTimeout(resumeTimer);
    controls.autoRotate = false;

    if (!animate) {
      camera.position.copy(homePosition);
      camera.zoom = 1;
      camera.updateProjectionMatrix();
      camera.lookAt(target);
      controls.target.copy(target);
      controls.enabled = true;
      controls.update();
      if (autoOrbitEnabled) controls.autoRotate = true;
      return;
    }

    controls.enabled = false;
    tween = {
      start: performance.now(),
      duration: 850,
      fromOffset: camera.position.clone().sub(target),
      fromZoom: camera.zoom,
    };
  }

  function updateTween(now) {
    if (!tween) return;
    const t = Math.min(1, (now - tween.start) / tween.duration);
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    const fromSph = new THREE.Spherical().setFromVector3(tween.fromOffset);
    let dTheta = homeSpherical.theta - fromSph.theta;
    dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    const sph = new THREE.Spherical(
      THREE.MathUtils.lerp(fromSph.radius, homeSpherical.radius, e),
      THREE.MathUtils.lerp(fromSph.phi, homeSpherical.phi, e),
      fromSph.theta + dTheta * e,
    );
    camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(sph));
    camera.zoom = THREE.MathUtils.lerp(tween.fromZoom, 1, e);
    camera.updateProjectionMatrix();
    camera.lookAt(target);

    if (t >= 1) {
      camera.position.copy(homePosition);
      camera.zoom = 1;
      camera.updateProjectionMatrix();
      camera.lookAt(target);
      controls.target.copy(target);
      tween = null;
      controls.enabled = true;
      controls.update();
      if (autoOrbitEnabled) controls.autoRotate = true;
    }
  }

  window.addEventListener("resize", () => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    fitCamera();
  });

  window.addEventListener("keydown", (event) => {
    const tag = event.target instanceof HTMLElement ? event.target.tagName : "";
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
    if (event.code === "Space") {
      event.preventDefault();
      setAutoOrbit(!autoOrbitEnabled);
    } else if (event.code === "KeyR") {
      resetView(true);
    }
  });

  canvas.addEventListener("dblclick", () => resetView(true));

  const timer = new THREE.Timer();
  timer.connect(document);

  renderer.setAnimationLoop(() => {
    timer.update();
    const delta = Math.min(timer.getDelta(), 0.1);
    const elapsed = timer.getElapsed();
    updateTween(performance.now());
    if (!tween) controls.update(delta);
    world.update(elapsed);
    renderer.render(scene, camera);
  });

  // 调试与截图入口
  window.__cottage = {
    renderer,
    scene,
    camera,
    controls,
    world,
    resetView,
    setAutoOrbit,
    /** 设置球坐标机位：azimuth 为水平方位角（度），polar 为与 +Y 轴夹角（度），zoom 为缩放。 */
    setView(azimuthDeg, polarDeg, zoom = 1) {
      window.clearTimeout(resumeTimer);
      tween = null;
      controls.enabled = true;
      controls.autoRotate = false;
      autoOrbitEnabled = false;
      ui.setOrbit(false);
      const sph = new THREE.Spherical(
        CAMERA.distance,
        THREE.MathUtils.degToRad(polarDeg),
        THREE.MathUtils.degToRad(azimuthDeg),
      );
      camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(sph));
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      camera.lookAt(target);
      controls.target.copy(target);
      controls.update();
    },
  };
}

init();
