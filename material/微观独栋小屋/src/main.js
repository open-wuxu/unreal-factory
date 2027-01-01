import * as THREE from "three";
import { SCENE_CONFIG } from "./config/sceneConfig.js";
import { CameraController } from "./controls/CameraController.js";
import { GUIController } from "./controls/GUIController.js";
import { EnvironmentManager } from "./core/EnvironmentManager.js";
import { RenderManager, supportsWebGL2 } from "./core/RenderManager.js";
import { SceneManager } from "./core/SceneManager.js";
import { CottageLandscape } from "./landscapes/CottageLandscape.js";
import { LandscapeBase } from "./landscapes/LandscapeBase.js";
import { LandscapeRegistry } from "./landscapes/LandscapeRegistry.js";

/**
 * 微缩景观与动态天气展示系统 —— 主入口。
 *
 * 模块边界：
 * - LandscapeRegistry / LandscapeBase / CottageLandscape：景观几何、原始材质与环境响应声明
 * - RenderManager：渲染器、阴影、色调映射与窗口尺寸
 * - SceneManager：场景生命周期、景观切换、资源释放与系统挂载
 * - EnvironmentManager：统一协调地理 / 时间 / 天文 / 气候 / 气象 / 水文 / 光照 / 天气效果 / 表面材质
 * - CameraController：正交相机、包围盒自适应取景、OrbitControls 与自动环绕
 * - GUIController + Compass + EnvironmentDashboard：控制面板与场景外围信息
 *
 * 调试入口：window.__app（兼容旧名 window.__cottage）
 */
function showFallback() {
  const fallback = document.getElementById("fallback");
  if (fallback) fallback.hidden = false;
  const canvas = document.getElementById("scene");
  if (canvas) canvas.hidden = true;
  document.querySelectorAll(".hud, .panel-toggle, .env-panel, .hint, .dashboard, .compass").forEach((el) => {
    el.hidden = true;
  });
}

function init() {
  const canvas = document.getElementById("scene");
  if (!supportsWebGL2()) {
    showFallback();
    return;
  }

  let renderManager;
  try {
    renderManager = new RenderManager({ canvas, config: SCENE_CONFIG.render });
  } catch (error) {
    console.error(error);
    showFallback();
    return;
  }

  // ---------- 景观注册与场景 ----------
  const registry = new LandscapeRegistry();
  registry.register({
    id: "cottage",
    name: "独栋小屋",
    description: "Low Poly 独栋小屋微缩庭院",
    create: (config) => new CottageLandscape(config),
  });

  const sceneManager = new SceneManager({ registry, config: SCENE_CONFIG });
  const scene = sceneManager.getScene();

  let gui = null;
  const cameraController = new CameraController({
    canvas,
    config: SCENE_CONFIG.camera,
    onAutoOrbitChange: () => gui?.syncView(),
  });

  const environmentManager = new EnvironmentManager({
    scene,
    camera: cameraController.camera,
    renderer: renderManager.renderer,
  });

  sceneManager.bind({ environmentManager, cameraController });
  environmentManager.onFramingDirty = () => {
    sceneManager.refreshFraming();
    gui?.updateInsets();
  };

  function switchLandscape(id) {
    return sceneManager.mountLandscape(id);
  }

  // 首个景观：挂载后由环境与相机服务自动取景
  switchLandscape(SCENE_CONFIG.defaultLandscape);

  // 初始化一次视觉层，让首帧光照 / 天气 / 表面状态与统一状态一致
  environmentManager.update(0);

  // ---------- 控制面板 + 指南针 + 仪表盘 ----------
  gui = new GUIController({
    registry,
    sceneManager,
    environmentManager,
    cameraController,
    onLandscapeRequest: switchLandscape,
  });

  const params = new URLSearchParams(window.location.search);
  if (params.get("ui") === "0") gui.setVisible(false);

  // ---------- 窗口尺寸 ----------
  window.addEventListener("resize", () => {
    renderManager.resize();
    gui.handleResize();
  });

  // ---------- 统一 requestAnimationFrame 主循环 ----------
  const timer = new THREE.Timer();
  timer.connect(document);

  renderManager.renderer.setAnimationLoop(() => {
    timer.update();
    const delta = Math.min(timer.getDelta(), 0.1);

    environmentManager.update(delta);
    cameraController.update(delta);
    sceneManager.update(delta, {
      environment: environmentManager.getState(),
      wind: environmentManager.weatherEffects.windField,
    });
    gui.tick(delta);
    renderManager.render(scene, cameraController.camera);
  });

  // ---------- 调试 / 扩展入口 ----------
  const app = {
    THREE,
    LandscapeBase,
    registry,
    renderManager,
    sceneManager,
    environmentManager,
    cameraController,
    gui,
    switchLandscape,
    fastForward: (seconds) => environmentManager.fastForward(seconds),
    getState: () => ({
      landscape: sceneManager.getLandscapeId(),
      environment: environmentManager.getState(),
      camera: cameraController.getState(),
      render: renderManager.getInfo(),
    }),
  };
  window.__app = app;
  // 兼容旧版调试入口命名
  window.__cottage = app;
}

init();
