#!/usr/bin/env node
/**
 * 浏览器验收检查与关键帧截图（微缩景观引擎版）。
 *
 *   npm run dev -- --port 5188 --strictPort
 *   node scripts/verify-scene.mjs --url http://127.0.0.1:5188/ --out deliverables/checks
 *
 * 可选：--file ./微观独栋小屋.html  直接验证单文件 HTML（file://）。
 *
 * 覆盖：架构模块、景观取景、光照与月光切换、风/雨/雪/霜、材质恢复、预设组合、
 * 控制面板交互、景观切换自动适配、多视口适配与截图。
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { chromium } from "playwright-core";

function readArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!key.startsWith("--")) continue;
    const name = key.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) args[name] = true;
    else {
      args[name] = next;
      i++;
    }
  }
  return args;
}

async function waitForServer(url, timeoutMs = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // 服务器还没起来
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`server not ready: ${url}`);
}

const args = readArgs(process.argv.slice(2));
const outDir = path.resolve(args.out ?? "deliverables/checks");
fs.mkdirSync(outDir, { recursive: true });

let baseUrl;
if (args.file) {
  const filePath = path.resolve(args.file);
  if (!fs.existsSync(filePath)) throw new Error(`单文件不存在：${filePath}`);
  baseUrl = `file://${filePath}`;
} else {
  baseUrl = args.url ?? "http://127.0.0.1:5173/";
  await waitForServer(baseUrl);
}

const results = { url: baseUrl, checks: {}, screenshots: [] };
const failures = [];
const check = (name, ok, detail = "") => {
  results.checks[name] = { ok: Boolean(ok), detail };
  if (!ok) failures.push(`${name}: ${detail}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--ignore-gpu-blocklist", "--enable-gpu-rasterization"],
});

const attachErrors = (page) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
    if (message.type() === "warning" && /shader|webgl/i.test(message.text())) {
      console.warn("warning:", message.text());
    }
  });
  return errors;
};

async function openPage({ viewport, query = "", deviceScaleFactor = 1 }) {
  const page = await browser.newPage({ viewport, deviceScaleFactor });
  const errors = attachErrors(page);
  await page.goto(`${baseUrl}${query}`, { waitUntil: "load", timeout: 120000 });
  await page.waitForFunction(() => Boolean(window.__app), null, { timeout: 120000 });
  await page.waitForTimeout(500);
  return { page, errors };
}

async function shot(page, name) {
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(outDir, name) });
  results.screenshots.push(name);
}

/** 把当前景观的真实顶点采样投影到屏幕，返回像素范围与安全区占用情况。 */
async function measureFit(page) {
  return page.evaluate(() => {
    const app = window.__app;
    const cam = app.cameraController.camera;
    cam.updateMatrixWorld();
    const samples = app.sceneManager.getLandscape().getFitSamples(2500);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of samples) {
      const v = p.clone().project(cam);
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
    }
    const W = window.innerWidth;
    const H = window.innerHeight;
    const panel = document.getElementById("environment-panel");
    const panelOpen = panel.classList.contains("is-open") && !document.body.classList.contains("ui-hidden");
    const mobile = W < 900;
    const safe = { left: 0, top: 0, right: W, bottom: H };
    if (panelOpen) {
      if (mobile) safe.bottom = panel.offsetTop;
      else safe.right = panel.offsetLeft;
    }
    return {
      ndc: { minX, maxX, minY, maxY },
      px: {
        left: ((minX + 1) / 2) * W,
        right: ((maxX + 1) / 2) * W,
        top: ((1 - maxY) / 2) * H,
        bottom: ((1 - minY) / 2) * H,
      },
      safe,
      W,
      H,
      panelOpen,
      insets: app.cameraController.getState().insets,
    };
  });
}

function fitReport(fit) {
  return JSON.stringify(
    {
      px: Object.fromEntries(Object.entries(fit.px).map(([k, v]) => [k, Math.round(v)])),
      safe: fit.safe,
    },
  );
}

function fitsInSafe(fit, margin = 2) {
  const { px, safe } = fit;
  return (
    px.left >= safe.left + margin &&
    px.right <= safe.right - margin &&
    px.top >= safe.top + margin &&
    px.bottom <= safe.bottom - margin
  );
}

// ============================================================
// 一、桌面端：架构、渲染、取景与交互
// ============================================================
const { page, errors } = await openPage({ viewport: { width: 1600, height: 1000 } });
await page.evaluate(() => {
  const app = window.__app;
  app.cameraController.setAutoOrbit(false);
  app.cameraController.reset(false);
});
await page.waitForTimeout(300);

const arch = await page.evaluate(() => {
  const app = window.__app;
  const landscape = app.sceneManager.getLandscape();
  const descriptors = landscape.getSurfaceDescriptors();
  const env = app.environmentManager;
  const stats = app.renderManager.getInfo();
  app.renderManager.renderer.info.autoReset = false;
  app.renderManager.renderer.info.reset();
  app.renderManager.render(app.sceneManager.getScene(), app.cameraController.camera);
  const render = { ...app.renderManager.renderer.info.render };
  app.renderManager.renderer.info.autoReset = true;
  return {
    hasModules: Boolean(app.renderManager && app.sceneManager && app.environmentManager && app.cameraController && app.gui && app.registry && app.LandscapeBase),
    landscapeId: app.sceneManager.getLandscapeId(),
    registryList: app.registry.list().map((x) => x.id),
    descriptors: descriptors.length,
    surfaceTagged: descriptors.filter((d) => d.environment.wettable && d.environment.snowable && d.environment.frostable).length,
    windTagged: descriptors.filter((d) => d.environment.windResponsive).length,
    effects: [...env.weather.effects.keys()],
    defaultConfig: env.getConfig(),
    render,
    camera: app.cameraController.getState(),
    surfaceStats: env.surfaces.getStats(),
  };
});

check(
  "解耦架构模块齐备",
  arch.hasModules && arch.landscapeId === "cottage" && arch.registryList.includes("cottage"),
  `modules=${arch.hasModules}, landscape=${arch.landscapeId}, registry=${arch.registryList.join(",")}`,
);
check(
  "天气效果注册完整",
  arch.effects.join(",") === "wind,rain,snow,frost",
  arch.effects.join(","),
);
check(
  "景观通过 userData 声明环境能力",
  arch.surfaceTagged > 30 && arch.windTagged >= 25,
  `descriptors=${arch.descriptors}, surfaceTagged=${arch.surfaceTagged}, windTagged=${arch.windTagged}`,
);
check(
  "默认环境配置符合约定",
  arch.defaultConfig.lighting.mode === "sun" &&
    arch.defaultConfig.lighting.preset === "afternoon" &&
    arch.defaultConfig.lighting.intensity === 1.5 &&
    arch.defaultConfig.wind.enabled === true,
  JSON.stringify(arch.defaultConfig.lighting),
);
check(
  "低面数渲染",
  arch.render.triangles < 60000 && arch.render.calls < 400,
  `triangles=${arch.render.triangles}, calls=${arch.render.calls}`,
);

const fitOpen = await measureFit(page);
check("面板展开时沙盘完整入画且不遮挡", fitsInSafe(fitOpen, 6), fitReport(fitOpen));
const safeCenterOpen = (fitOpen.px.left + fitOpen.px.right) / 2;
const targetCenterOpen = (fitOpen.safe.left + fitOpen.safe.right) / 2;
const verticalCenter = (fitOpen.px.top + fitOpen.px.bottom) / 2;
check(
  "默认取景在安全区内居中",
  Math.abs(safeCenterOpen - targetCenterOpen) < 24 && Math.abs(verticalCenter - fitOpen.H / 2) < 24,
  `cx=${safeCenterOpen.toFixed(0)} vs ${targetCenterOpen.toFixed(0)}, cy=${verticalCenter.toFixed(0)} vs ${fitOpen.H / 2}`,
);
await shot(page, "01-default-panel.png");

// ---------- 面板折叠与安全区 ----------
await page.click('[data-action="toggle-panel"]');
await page.waitForTimeout(400);
const fitClosed = await measureFit(page);
const closedState = await page.evaluate(() => ({
  insets: window.__app.cameraController.getState().insets,
  open: document.getElementById("environment-panel").classList.contains("is-open"),
}));
const closedCenterX = (fitClosed.px.left + fitClosed.px.right) / 2;
const openCenterX = (fitOpen.px.left + fitOpen.px.right) / 2;
check(
  "收起面板后沙盘回到整屏居中且完整入画",
  !closedState.open &&
    closedState.insets.right === 0 &&
    fitsInSafe(fitClosed, 6) &&
    Math.abs(closedCenterX - fitClosed.W / 2) < 24 &&
    Math.abs(closedCenterX - openCenterX) > 80,
  `centerX ${Math.round(openCenterX)} → ${Math.round(closedCenterX)} (viewport ${fitClosed.W / 2})`,
);
await shot(page, "02-default-clean.png");
await page.click('[data-action="toggle-panel"]');
await page.waitForTimeout(350);

// ---------- 相机交互 ----------
await page.evaluate(() => {
  const app = window.__app;
  app.cameraController.setAutoOrbit(true);
  app.cameraController.reset(false);
});
await page.waitForTimeout(200);
const orbitBefore = await page.evaluate(() => ({
  auto: window.__app.cameraController.getAutoOrbit(),
  controlsAuto: window.__app.cameraController.controls.autoRotate,
  pressed: document.querySelector('[data-action="toggle-orbit"]').getAttribute("aria-pressed"),
  az: window.__app.cameraController.getState().azimuth,
}));
await page.waitForTimeout(1600);
const orbitAfter = await page.evaluate(() => ({
  az: window.__app.cameraController.getState().azimuth,
}));
let dAz = orbitAfter.az - orbitBefore.az;
if (dAz > 180) dAz -= 360;
if (dAz < -180) dAz += 360;
const dAzRad = (dAz * Math.PI) / 180;
check(
  "自动环绕缓慢转动",
  orbitBefore.auto && orbitBefore.controlsAuto && orbitBefore.pressed === "true" && Math.abs(dAzRad) > 0.02 && Math.abs(dAzRad) < 0.35,
  `Δaz=${dAzRad.toFixed(3)} rad / 1.6 s`,
);
await page.click('[data-action="toggle-orbit"]');
const orbitOff = await page.evaluate(() => ({
  auto: window.__app.cameraController.getAutoOrbit(),
  pressed: document.querySelector('[data-action="toggle-orbit"]').getAttribute("aria-pressed"),
}));
check("自动环绕开关按钮", !orbitOff.auto && orbitOff.pressed === "false", JSON.stringify(orbitOff));
await page.keyboard.press("Space");
const orbitKey = await page.evaluate(() => ({
  auto: window.__app.cameraController.getAutoOrbit(),
  pressed: document.querySelector('[data-action="toggle-orbit"]').getAttribute("aria-pressed"),
}));
check("空格切换自动环绕", orbitKey.auto && orbitKey.pressed === "true", JSON.stringify(orbitKey));

// 拖拽旋转（避开右侧面板）
await page.evaluate(() => {
  const app = window.__app;
  app.cameraController.setView(45, 54.7356, 1);
});
const azBefore = await page.evaluate(() => window.__app.cameraController.getState().azimuth);
await page.mouse.move(600, 500);
await page.mouse.down();
await page.mouse.move(760, 480, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(400);
const azAfter = await page.evaluate(() => window.__app.cameraController.getState().azimuth);
let dragDelta = azAfter - azBefore;
if (dragDelta > 180) dragDelta -= 360;
if (dragDelta < -180) dragDelta += 360;
check("鼠标拖拽旋转", Math.abs(dragDelta) > 12, `Δaz=${dragDelta.toFixed(1)}°`);

const zoomBefore = await page.evaluate(() => window.__app.cameraController.camera.zoom);
await page.mouse.move(600, 500);
await page.mouse.wheel(0, -600);
await page.waitForTimeout(450);
const zoomAfter = await page.evaluate(() => window.__app.cameraController.camera.zoom);
check("滚轮缩放", zoomAfter > zoomBefore + 0.1, `zoom ${zoomBefore.toFixed(2)} → ${zoomAfter.toFixed(2)}`);

await page.click('[data-action="reset"]');
await page.waitForTimeout(1200);
const resetBtn = await page.evaluate(() => window.__app.cameraController.getState());
check(
  "重置按钮回到默认 45° 视角",
  Math.abs(resetBtn.zoom - 1) < 0.02 &&
    Math.abs(((resetBtn.azimuth - 45 + 540) % 360) - 180) < 3 &&
    Math.abs(resetBtn.polar - 54.7356) < 0.5,
  `zoom=${resetBtn.zoom.toFixed(2)}, az=${resetBtn.azimuth.toFixed(1)}°, polar=${resetBtn.polar.toFixed(1)}°`,
);

await page.mouse.move(600, 500);
await page.mouse.wheel(0, 900);
await page.waitForTimeout(450);
const zoomOut = await page.evaluate(() => window.__app.cameraController.camera.zoom);
check("缩放下限保持完整入画", zoomOut >= 0.999, `zoom=${zoomOut.toFixed(2)}`);

await page.evaluate(() => window.__app.cameraController.setView(130, 54.7356, 1.8));
await page.mouse.dblclick(600, 500);
await page.waitForTimeout(1200);
const dblState = await page.evaluate(() => window.__app.cameraController.getState());
check(
  "双击复位视角",
  Math.abs(dblState.zoom - 1) < 0.02 && Math.abs(((dblState.azimuth - 45 + 540) % 360) - 180) < 3,
  `zoom=${dblState.zoom.toFixed(2)}, az=${dblState.azimuth.toFixed(1)}°`,
);

// ============================================================
// 二、光照系统：日光预设、月光、平滑过渡、内部灯光
// ============================================================
await page.evaluate(() => {
  const app = window.__app;
  app.cameraController.setAutoOrbit(false);
  app.cameraController.reset(false);
});

const lightStates = await page.evaluate(() => {
  const app = window.__app;
  const env = app.environmentManager;
  const read = () => {
    app.fastForward(8);
    const s = env.getState();
    const landscape = app.sceneManager.getLandscape();
    return {
      lighting: s.lighting,
      config: s.config.lighting,
      bg: app.sceneManager.getScene().background.getHexString(),
      glassEmissive: landscape.materials.glass.emissiveIntensity,
      lampEmissive: landscape.materials.lampGlow.emissiveIntensity,
      porch: landscape.interior.porchLight.intensity,
      exposure: app.renderManager.renderer.toneMappingExposure,
    };
  };
  const out = {};
  env.applyLightingPreset("morning");
  out.morning = read();
  env.applyLightingPreset("afternoon");
  out.afternoon = read();
  env.applyLightingPreset("dusk");
  out.dusk = read();

  // 平滑过渡：从黄昏切到深夜，只推进 0.25 秒检查中间值
  env.applyLightingPreset("dusk");
  app.fastForward(8);
  env.setLightingMode("moon");
  app.fastForward(0.25);
  const mid = env.getState().lighting;
  app.fastForward(8);
  out.moon = read();
  out.mid = mid;

  env.setLightingMode("sun");
  out.backSun = read();
  return out;
});

check(
  "日光三时段预设（清晨 / 正午 / 黄昏）",
  lightStates.morning.lighting.elevation < lightStates.afternoon.lighting.elevation &&
    lightStates.dusk.lighting.elevation < lightStates.afternoon.lighting.elevation &&
    lightStates.dusk.lighting.temperature < lightStates.afternoon.lighting.temperature &&
    lightStates.morning.lighting.temperature < lightStates.afternoon.lighting.temperature &&
    lightStates.dusk.bg !== lightStates.afternoon.bg,
  `elev=${lightStates.morning.lighting.elevation.toFixed(0)}/${lightStates.afternoon.lighting.elevation.toFixed(0)}/${lightStates.dusk.lighting.elevation.toFixed(0)}, ` +
    `bg=${lightStates.morning.bg}/${lightStates.afternoon.bg}/${lightStates.dusk.bg}`,
);
check(
  "月光模式：冷蓝低强度方向光 + 夜间背景",
  lightStates.moon.lighting.directionalIntensity < 1.2 &&
    lightStates.moon.bg === "2b3142" &&
    lightStates.moon.config.mode === "moon",
  `intensity=${lightStates.moon.lighting.directionalIntensity.toFixed(2)}, sunColor=${lightStates.moon.lighting.sunColor}, bg=#${lightStates.moon.bg}`,
);
check(
  "夜间建筑内部灯光（窗 / 壁灯 / 门廊）",
  lightStates.moon.glassEmissive > 1.5 &&
    lightStates.moon.porch > 2 &&
    lightStates.afternoon.porch < 0.4 &&
    lightStates.moon.lighting.interiorLevel > 0.95,
  `glass=${lightStates.moon.glassEmissive.toFixed(2)}, porch=${lightStates.moon.porch.toFixed(2)}, dayPorch=${lightStates.afternoon.porch.toFixed(2)}`,
);
check(
  "日光 / 月光平滑过渡",
  lightStates.mid.interiorLevel > 0.3 &&
    lightStates.mid.interiorLevel < 0.95 &&
    lightStates.mid.directionalIntensity > 0.8 &&
    lightStates.mid.directionalIntensity < 2.2,
  `mid interior=${lightStates.mid.interiorLevel.toFixed(2)}, intensity=${lightStates.mid.directionalIntensity.toFixed(2)}`,
);
check(
  "月光切换回日光恢复完整",
  lightStates.backSun.config.mode === "sun" &&
    lightStates.backSun.bg === "ece7dc" &&
    lightStates.backSun.porch < 0.4,
  `bg=#${lightStates.backSun.bg}, porch=${lightStates.backSun.porch.toFixed(2)}`,
);

const lightingParams = await page.evaluate(() => {
  const app = window.__app;
  const env = app.environmentManager;
  env.applyLightingPreset("afternoon");
  env.setLightingParam("intensity", 2.2);
  env.setLightingParam("elevation", 60);
  env.setLightingParam("azimuth", 200);
  env.setLightingParam("temperature", 3200);
  env.setLightingParam("shadowIntensity", 0.5);
  app.fastForward(8);
  const state = env.getState().lighting;
  return { state, shadow: app.environmentManager.lighting.sunLight.shadow.intensity, cfg: env.getConfig().lighting };
});
check(
  "光照参数运行时调整（强度 / 方向 / 色温 / 阴影）",
  Math.abs(lightingParams.state.elevation - 60) < 0.1 &&
    Math.abs(lightingParams.state.azimuth - 200) < 0.1 &&
    Math.abs(lightingParams.state.temperature - 3200) < 1 &&
    Math.abs(lightingParams.state.directionalIntensity - 2.7 * (2.2 / 1.5)) < 0.02 &&
    Math.abs(lightingParams.shadow - 0.5) < 0.01,
  `elev=${lightingParams.state.elevation.toFixed(1)}, az=${lightingParams.state.azimuth.toFixed(1)}, K=${lightingParams.state.temperature.toFixed(0)}, I=${lightingParams.state.directionalIntensity.toFixed(2)}, shadow=${lightingParams.shadow.toFixed(2)}`,
);

// ============================================================
// 三、天气系统：风 / 雨 / 雪 / 霜 / 晴朗与材质恢复
// ============================================================
await page.evaluate(() => {
  const app = window.__app;
  app.environmentManager.applyPreset("summerAfternoon");
  app.fastForward(8);
});

const windTest = await page.evaluate(() => {
  const app = window.__app;
  const ws = app.environmentManager.weather;
  const effect = ws.getEffect("wind");
  const tree = effect.targets.find((t) => t.kind === "tree");
  const flower = effect.targets.find((t) => t.kind === "flower");
  const grass = effect.targets.find((t) => t.kind === "instanced");
  const rotA = { x: tree.object.rotation.x, z: tree.object.rotation.z };
  const flowerA = { x: flower.object.rotation.x, z: flower.object.rotation.z };
  const grassA = grass.object.instanceMatrix.array[0];
  app.fastForward(0.25);
  const rotB = { x: tree.object.rotation.x, z: tree.object.rotation.z };
  const flowerB = { x: flower.object.rotation.x, z: flower.object.rotation.z };
  const grassB = grass.object.instanceMatrix.array[0];
  const moveTree = Math.abs(rotA.x - rotB.x) + Math.abs(rotA.z - rotB.z);
  const moveFlower = Math.abs(flowerA.x - flowerB.x) + Math.abs(flowerA.z - flowerB.z);
  const moveGrass = Math.abs(grassA - grassB);
  // 关风后回到基础姿态
  app.environmentManager.setWeatherParam("wind", "enabled", false);
  app.fastForward(8);
  const settled = tree.object.rotation.x === tree.baseRotation.x && tree.object.rotation.z === tree.baseRotation.z;
  app.environmentManager.setWeatherParam("wind", "enabled", true);
  app.fastForward(3);
  return {
    kinds: effect.targets.map((t) => t.kind),
    counts: { tree: effect.targets.filter((t) => t.kind === "tree").length, flower: effect.targets.filter((t) => t.kind === "flower").length },
    moveTree,
    moveFlower,
    moveGrass,
    settled,
    field: ws.getState().windField,
  };
});
check(
  "风场驱动树木 / 花卉 / 草丛摇曳",
  windTest.kinds.includes("tree") &&
    windTest.kinds.includes("flower") &&
    windTest.kinds.includes("instanced") &&
    windTest.moveTree > 1e-5 &&
    windTest.moveFlower > 1e-4 &&
    windTest.moveGrass > 1e-7,
  `trees=${windTest.counts.tree}, flowers=${windTest.counts.flower}, Δtree=${windTest.moveTree.toExponential(2)}, Δflower=${windTest.moveFlower.toExponential(2)}, Δgrass=${windTest.moveGrass.toExponential(2)}`,
);
check("关风后植被恢复基础姿态", windTest.settled, `settled=${windTest.settled}`);

// ---------- 雨 ----------
const rainState = await page.evaluate(() => {
  const app = window.__app;
  const env = app.environmentManager;
  env.applyPreset("springDrizzle");
  app.fastForward(10);
  const ws = env.weather;
  const rain = ws.getEffect("rain");
  const landscape = app.sceneManager.getLandscape();
  const wetUniforms = [];
  let wetMesh = null;
  landscape.getGroup().traverse((o) => {
    if (o.isMesh && o.material?.userData?.envUniforms && !wetMesh) {
      wetMesh = o;
      wetUniforms.push({
        name: o.name,
        wet: o.material.userData.envUniforms.uEnvWet.value,
        snow: o.material.userData.envUniforms.uEnvSnow.value,
        frost: o.material.userData.envUniforms.uEnvFrost.value,
      });
    }
  });
  // 采样湿润度不同的强度
  const before = { rainIntensity: ws.getState().effective.rainIntensity, wetness: env.getState().surfaces.wetness };
  env.setWeatherParam("rain", "intensity", 0.9);
  app.fastForward(8);
  const heavy = { rainIntensity: ws.getState().effective.rainIntensity, wetness: env.getState().surfaces.wetness, uIntensity: rain.dropUniforms.uIntensity.value };
  return {
    before,
    heavy,
    dropsVisible: rain.drops.visible,
    splashesVisible: rain.splashes.visible,
    puddlesVisible: rain.puddleGroup?.visible,
    puddleCount: rain.puddleGroup?.children.length ?? 0,
    wetUniforms,
    surfaceStats: env.surfaces.getStats(),
  };
});
await page.waitForTimeout(220);
const rainRender = await page.evaluate(() => {
  const app = window.__app;
  app.renderManager.renderer.info.autoReset = false;
  app.renderManager.renderer.info.reset();
  app.renderManager.render(app.sceneManager.getScene(), app.cameraController.camera);
  const out = { ...app.renderManager.renderer.info.render };
  app.renderManager.renderer.info.autoReset = true;
  return out;
});
check(
  "降雨：粒子 / 飞溅 / 水洼 / 湿润材质",
  rainState.before.rainIntensity > 0.3 &&
    rainState.before.wetness > 0.5 &&
    rainState.dropsVisible &&
    rainState.splashesVisible &&
    rainState.puddlesVisible &&
    rainState.puddleCount >= 8 &&
    rainState.wetUniforms.length > 0 &&
    rainState.wetUniforms[0].wet > 0.5 &&
    rainRender.lines >= 800,
  `rainI=${rainState.before.rainIntensity.toFixed(2)}, wet=${rainState.before.wetness.toFixed(2)}, uWet=${rainState.wetUniforms[0]?.wet.toFixed(2)}, lineSegments=${rainRender.lines}, puddleMeshes=${rainState.puddleCount}`,
);
check(
  "雨强可实时调整（小雨 → 大雨）",
  Math.abs(rainState.heavy.rainIntensity - 0.9) < 0.02 &&
    Math.abs(rainState.heavy.uIntensity - 0.9) < 0.02 &&
    rainState.heavy.wetness > rainState.before.wetness,
  `intensity ${rainState.before.rainIntensity.toFixed(2)} → ${rainState.heavy.rainIntensity.toFixed(2)}, wetness ${rainState.before.wetness.toFixed(2)} → ${rainState.heavy.wetness.toFixed(2)}`,
);

// ---------- 雨停转晴恢复 ----------
const clearState = await page.evaluate(() => {
  const app = window.__app;
  const env = app.environmentManager;
  env.clearWeather();
  app.fastForward(18);
  const ws = env.weather;
  const rain = ws.getEffect("rain");
  const state = env.getState();
  let nonzero = 0;
  let total = 0;
  app.sceneManager.getLandscape().getGroup().traverse((o) => {
    const u = o.isMesh && o.material?.userData?.envUniforms;
    if (!u) return;
    total++;
    if (u.uEnvWet.value > 1e-4 || u.uEnvSnow.value > 1e-4 || u.uEnvFrost.value > 1e-4) nonzero++;
  });
  return {
    effective: state.weather.effective,
    surfaces: state.surfaces,
    dropsVisible: rain.drops.visible,
    splashesVisible: rain.splashes.visible,
    puddlesVisible: rain.puddleGroup?.visible,
    nonzero,
    total,
    windStillOn: state.config.wind.enabled,
    bg: app.sceneManager.getScene().background.getHexString(),
  };
});
await page.waitForTimeout(200);
const clearRender = await page.evaluate(() => {
  const app = window.__app;
  app.renderManager.renderer.info.autoReset = false;
  app.renderManager.renderer.info.reset();
  app.renderManager.render(app.sceneManager.getScene(), app.cameraController.camera);
  const out = { ...app.renderManager.renderer.info.render };
  app.renderManager.renderer.info.autoReset = true;
  return out;
});
check(
  "晴朗：粒子停止、材质恢复原始状态",
  clearState.effective.rainIntensity < 0.001 &&
    clearState.effective.wetness < 0.001 &&
    clearState.surfaces.wetness === 0 &&
    clearState.surfaces.snow === 0 &&
    clearState.surfaces.frost === 0 &&
    !clearState.dropsVisible &&
    !clearState.splashesVisible &&
    !clearState.puddlesVisible &&
    clearState.nonzero === 0 &&
    clearRender.lines === 0 &&
    clearRender.points === 0 &&
    clearState.windStillOn,
  `wet=${clearState.effective.wetness.toExponential(1)}, nonzeroMaterials=${clearState.nonzero}/${clearState.total}, lines=${clearRender.lines}, points=${clearRender.points}`,
);

// ---------- 雪与霜 ----------
const snowState = await page.evaluate(() => {
  const app = window.__app;
  const env = app.environmentManager;
  env.applyPreset("moonSnow");
  app.fastForward(10);
  const snow = env.weather.getEffect("snow");
  const out = {
    effective: env.getState().weather.effective,
    surfaces: env.getState().surfaces,
    flakesVisible: snow.flakes.visible,
    uIntensity: snow.uniforms.uIntensity.value,
    uSizeScale: snow.uniforms.uSizeScale.value,
    uFallSpeed: snow.uniforms.uFallSpeed.value,
    mode: env.getState().lighting,
    bg: app.sceneManager.getScene().background.getHexString(),
  };
  env.setWeatherParam("snow", "flakeSize", 1.4);
  env.setWeatherParam("snow", "fallSpeed", 1.5);
  env.setWeatherParam("snow", "accumulation", 0.25);
  app.fastForward(8);
  out.sized = {
    uSizeScale: snow.uniforms.uSizeScale.value,
    uFallSpeed: snow.uniforms.uFallSpeed.value,
    accumulation: env.getState().weather.effective.snowAccumulation,
    surfaceSnow: env.getState().surfaces.snow,
  };
  return out;
});
await page.waitForTimeout(220);
const snowRender = await page.evaluate(() => {
  const app = window.__app;
  app.renderManager.renderer.info.autoReset = false;
  app.renderManager.renderer.info.reset();
  app.renderManager.render(app.sceneManager.getScene(), app.cameraController.camera);
  const out = { ...app.renderManager.renderer.info.render };
  app.renderManager.renderer.info.autoReset = true;
  return out;
});
check(
  "降雪：雪花粒子 + 积雪材质 + 月光组合",
  snowState.effective.snowIntensity > 0.55 &&
    snowState.effective.snowAccumulation > 0.55 &&
    snowState.surfaces.snow > 0.55 &&
    snowState.flakesVisible &&
    snowRender.points >= 680 &&
    snowState.bg === "2b3142",
  `snowI=${snowState.effective.snowIntensity.toFixed(2)}, accumulation=${snowState.surfaces.snow.toFixed(2)}, points=${snowRender.points}, bg=#${snowState.bg}`,
);
check(
  "雪花大小 / 下落速度 / 积雪程度可调",
  Math.abs(snowState.sized.uSizeScale - 1.4) < 0.02 &&
    Math.abs(snowState.sized.uFallSpeed - 1.05 * 1.5) < 0.03 &&
    Math.abs(snowState.sized.accumulation - 0.25) < 0.03 &&
    Math.abs(snowState.sized.surfaceSnow - 0.25) < 0.03,
  `size=${snowState.sized.uSizeScale.toFixed(2)}, fall=${snowState.sized.uFallSpeed.toFixed(2)}, accum=${snowState.sized.surfaceSnow.toFixed(2)}`,
);

const frostState = await page.evaluate(() => {
  const app = window.__app;
  const env = app.environmentManager;
  env.applyPreset("summerAfternoon");
  app.fastForward(12);
  env.setWeatherParam("frost", "enabled", true);
  env.setWeatherParam("frost", "intensity", 0.7);
  env.setLightingMode("moon");
  app.fastForward(8);
  const state = env.getState();
  let frostUniform = 0;
  let frostCaps = 0;
  app.sceneManager.getLandscape().getGroup().traverse((o) => {
    const u = o.isMesh && o.material?.userData?.envUniforms;
    if (u && u.uEnvCaps.value.z > 0) {
      frostCaps++;
      frostUniform = Math.max(frostUniform, u.uEnvFrost.value);
    }
  });
  return {
    effective: state.weather.effective,
    surfaces: state.surfaces,
    frostUniform,
    frostCaps,
    bg: app.sceneManager.getScene().background.getHexString(),
    mode: state.config.lighting.mode,
  };
});
check(
  "霜冻：通用材质混合（月光 + 霜冻组合）",
  Math.abs(frostState.surfaces.frost - 0.7) < 0.05 &&
    Math.abs(frostState.frostUniform - frostState.surfaces.frost) < 0.01 &&
    frostState.frostCaps > 30 &&
    frostState.bg === "2b3142" &&
    frostState.mode === "moon",
  `frost=${frostState.surfaces.frost.toFixed(2)}, uFrost=${frostState.frostUniform.toFixed(2)}, caps=${frostState.frostCaps}`,
);

// ---------- 原始材质完整恢复（restore / re-attach） ----------
const restoreState = await page.evaluate(() => {
  const app = window.__app;
  const env = app.environmentManager;
  const landscape = app.sceneManager.getLandscape();
  const beforeStats = env.surfaces.getStats();
  const beforeFrost = env.getState().surfaces.frost;
  env.surfaces.restore();
  let wrappedAfterRestore = 0;
  let envMaterials = 0;
  landscape.getGroup().traverse((o) => {
    if (!o.isMesh) return;
    if (o.material?.userData?.envUniforms) wrappedAfterRestore++;
    if (o.material?.name?.endsWith("-env")) envMaterials++;
  });
  env.surfaces.attach(landscape);
  const afterStats = env.surfaces.getStats();
  let reappliedFrost = 0;
  landscape.getGroup().traverse((o) => {
    const u = o.isMesh && o.material?.userData?.envUniforms;
    if (u) reappliedFrost = Math.max(reappliedFrost, u.uEnvFrost.value);
  });
  return { beforeStats, afterStats, wrappedAfterRestore, envMaterials, beforeFrost, reappliedFrost };
});
check(
  "景观原始材质可完整还原并重新挂载",
  restoreState.wrappedAfterRestore === 0 &&
    restoreState.envMaterials === 0 &&
    restoreState.afterStats.materials === restoreState.beforeStats.materials &&
    restoreState.afterStats.meshes === restoreState.beforeStats.meshes &&
    Math.abs(restoreState.reappliedFrost - restoreState.beforeFrost) < 0.01,
  `wrappedAfterRestore=${restoreState.wrappedAfterRestore}, materials=${restoreState.afterStats.materials}, meshes=${restoreState.afterStats.meshes}, frostReapplied=${restoreState.reappliedFrost.toFixed(2)}`,
);

// ---------- 预设与自由组合（在 ui=0 干净页面截图） ----------
const { page: cleanPage, errors: cleanErrors } = await openPage({
  viewport: { width: 1600, height: 1000 },
  query: "?ui=0",
});
await cleanPage.evaluate(() => {
  const app = window.__app;
  app.cameraController.setAutoOrbit(false);
  app.cameraController.reset(false);
});

const presetExpectations = {
  summerAfternoon: { mode: "sun", rain: false, snow: false, frost: false, bg: "ece7dc" },
  springDrizzle: { mode: "sun", rain: true, snow: false, frost: false, bg: "ebe6dc" },
  autumnDusk: { mode: "sun", rain: false, snow: false, frost: false, bg: "e8d4be" },
  winterFrost: { mode: "sun", rain: false, snow: false, frost: true, bg: "ebe6dc" },
  moonSnow: { mode: "moon", rain: false, snow: true, frost: false, bg: "2b3142" },
  stormNight: { mode: "moon", rain: true, snow: false, frost: false, bg: "2b3142" },
};
const presetResults = await cleanPage.evaluate((expectations) => {
  const app = window.__app;
  const env = app.environmentManager;
  const out = {};
  for (const id of Object.keys(expectations)) {
    env.applyPreset(id);
    app.fastForward(12);
    const s = env.getState();
    const landscape = app.sceneManager.getLandscape();
    out[id] = {
      config: s.config,
      effective: s.weather.effective,
      surfaces: s.surfaces,
      lighting: s.lighting,
      bg: app.sceneManager.getScene().background.getHexString(),
      glassEmissive: landscape.materials.glass.emissiveIntensity,
      mode: s.config.lighting.mode,
    };
  }
  return out;
}, presetExpectations);
for (const [id, exp] of Object.entries(presetExpectations)) {
  const state = presetResults[id];
  const ok =
    state.mode === exp.mode &&
    state.bg === exp.bg &&
    state.config.rain.enabled === exp.rain &&
    state.config.snow.enabled === exp.snow &&
    state.config.frost.enabled === exp.frost &&
    (exp.rain ? state.effective.rainIntensity > 0.3 && state.surfaces.wetness > 0.4 : state.effective.rainIntensity < 0.01) &&
    (exp.snow ? state.effective.snowIntensity > 0.5 && state.surfaces.snow > 0.5 : state.surfaces.snow < 0.03) &&
    (exp.frost ? Math.abs(state.surfaces.frost - state.config.frost.intensity) < 0.05 : state.surfaces.frost < 0.01);
  check(
    `环境预设 ${id}`,
    ok,
    `mode=${state.mode}, bg=#${state.bg}, rain=${state.effective.rainIntensity.toFixed(2)}, wet=${state.surfaces.wetness.toFixed(2)}, snow=${state.surfaces.snow.toFixed(2)}, frost=${state.surfaces.frost.toFixed(2)}, glass=${state.glassEmissive.toFixed(2)}`,
  );
  // 每个预设截图（重新应用并推进后截图）
  await cleanPage.evaluate((id) => {
    const app = window.__app;
    app.environmentManager.applyPreset(id);
    app.fastForward(12);
  }, id);
  await shot(cleanPage, `preset-${id}.png`);
}

// 自由组合：日光 + 雨、日光 + 雪、月光 + 霜冻
const comboResults = await cleanPage.evaluate(() => {
  const app = window.__app;
  const env = app.environmentManager;
  const out = {};
  const combos = {
    sunRain: {
      lighting: { mode: "sun", preset: "afternoon", intensity: 1.4 },
      wind: { enabled: true, speed: 0.55, direction: 100, gust: 0.2 },
      rain: { enabled: true, intensity: 0.9 },
      snow: { enabled: false, accumulation: 0 },
      frost: { enabled: false },
    },
    sunSnow: {
      lighting: { mode: "sun", preset: "morning", intensity: 1.35 },
      wind: { enabled: true, speed: 0.3, direction: 60, gust: 0.1 },
      rain: { enabled: false },
      snow: { enabled: true, intensity: 0.7, accumulation: 0.8 },
      frost: { enabled: false },
    },
    moonFrost: {
      lighting: { mode: "moon", preset: "night", intensity: 1.5 },
      wind: { enabled: true, speed: 0.2, direction: 45, gust: 0.05 },
      rain: { enabled: false },
      snow: { enabled: false, accumulation: 0 },
      frost: { enabled: true, intensity: 0.6 },
    },
  };
  for (const [name, patch] of Object.entries(combos)) {
    env.applyConfig(patch);
    app.fastForward(12);
    const s = env.getState();
    out[name] = {
      bg: app.sceneManager.getScene().background.getHexString(),
      effective: s.weather.effective,
      surfaces: s.surfaces,
      mode: s.config.lighting.mode,
    };
  }
  return out;
});
// 组合截图（重新应用配置）
await cleanPage.evaluate(() => {
  const app = window.__app;
  app.environmentManager.applyConfig({
    lighting: { mode: "sun", preset: "afternoon", intensity: 1.4 },
    wind: { enabled: true, speed: 0.55, direction: 100, gust: 0.2 },
    rain: { enabled: true, intensity: 0.9 },
    snow: { enabled: false, accumulation: 0 },
    frost: { enabled: false },
  });
  app.fastForward(12);
});
await shot(cleanPage, "combo-sun-rain.png");
await cleanPage.evaluate(() => {
  const app = window.__app;
  app.environmentManager.applyConfig({
    lighting: { mode: "sun", preset: "morning", intensity: 1.35 },
    wind: { enabled: true, speed: 0.3, direction: 60, gust: 0.1 },
    rain: { enabled: false },
    snow: { enabled: true, intensity: 0.7, accumulation: 0.8 },
    frost: { enabled: false },
  });
  app.fastForward(12);
});
await shot(cleanPage, "combo-sun-snow.png");
await cleanPage.evaluate(() => {
  const app = window.__app;
  app.environmentManager.applyConfig({
    lighting: { mode: "moon", preset: "night", intensity: 1.5 },
    wind: { enabled: true, speed: 0.2, direction: 45, gust: 0.05 },
    rain: { enabled: false },
    snow: { enabled: false, accumulation: 0 },
    frost: { enabled: true, intensity: 0.6 },
  });
  app.fastForward(12);
});
await shot(cleanPage, "combo-moon-frost.png");

check(
  "日光 + 大雨组合",
  comboResults.sunRain.mode === "sun" &&
    comboResults.sunRain.bg === "ece7dc" &&
    comboResults.sunRain.effective.rainIntensity > 0.85 &&
    comboResults.sunRain.surfaces.wetness > 0.8 &&
    comboResults.sunRain.effective.snowAccumulation < 0.03,
  `rain=${comboResults.sunRain.effective.rainIntensity.toFixed(2)}, wet=${comboResults.sunRain.surfaces.wetness.toFixed(2)}`,
);
check(
  "日光 + 飘雪组合",
  comboResults.sunSnow.mode === "sun" &&
    comboResults.sunSnow.effective.snowIntensity > 0.65 &&
    comboResults.sunSnow.surfaces.snow > 0.7 &&
    comboResults.sunSnow.surfaces.wetness < 0.05,
  `snow=${comboResults.sunSnow.surfaces.snow.toFixed(2)}, bg=#${comboResults.sunSnow.bg}`,
);
check(
  "月光 + 霜冻组合",
  comboResults.moonFrost.mode === "moon" &&
    comboResults.moonFrost.bg === "2b3142" &&
    Math.abs(comboResults.moonFrost.surfaces.frost - 0.6) < 0.05 &&
    comboResults.moonFrost.surfaces.snow < 0.02,
  `frost=${comboResults.moonFrost.surfaces.frost.toFixed(2)}, bg=#${comboResults.moonFrost.bg}`,
);

// ============================================================
// 四、景观切换：动态注册测试小岛，验证天气 / 相机自动适配
// ============================================================
const switchResult = await cleanPage.evaluate(() => {
  const app = window.__app;
  const THREE = app.THREE;

  class TestIsland extends app.LandscapeBase {
    build() {
      const groundMat = new THREE.MeshStandardMaterial({ color: 0x9fb586, roughness: 0.9 });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(8, 1.2, 8), groundMat);
      slab.position.y = 0.6;
      slab.castShadow = true;
      slab.receiveShadow = true;
      slab.userData.environment = { wettable: true, snowable: true, frostable: true };
      this.group.add(slab);

      const post = new THREE.Mesh(
        new THREE.BoxGeometry(1, 4, 1),
        new THREE.MeshStandardMaterial({ color: 0xc9a06a, roughness: 0.9 }),
      );
      post.position.set(2, 3.2, -2);
      post.castShadow = true;
      post.receiveShadow = true;
      post.userData.environment = { wettable: true, snowable: true, frostable: true };
      this.group.add(post);

      this.group.position.set(14, 2, -6);
      this._built = true;
      this._bounds = this.computeBounds();
      return this;
    }
    getGround() {
      return { minX: 10.6, maxX: 17.4, minZ: -9.4, maxZ: -2.6, y: 3.2, heightAt: () => 3.2, puddleSpots: [] };
    }
  }

  app.registry.register({ id: "test-island", name: "测试小岛", description: "验证景观切换与天气适配", create: (c) => new TestIsland(c) });

  // 在风雨交加状态下切换景观
  app.environmentManager.applyConfig({
    lighting: { mode: "moon", preset: "night", intensity: 1.5 },
    wind: { enabled: true, speed: 0.5, direction: 120, gust: 0.15 },
    rain: { enabled: true, intensity: 0.8 },
    snow: { enabled: true, intensity: 0.6, accumulation: 0.6 },
    frost: { enabled: false },
  });
  app.fastForward(10);

  const beforeId = app.sceneManager.getLandscapeId();
  app.switchLandscape("test-island");
  app.fastForward(5);

  const rain = app.environmentManager.weather.getEffect("rain");
  const snow = app.environmentManager.weather.getEffect("snow");
  const islandBounds = app.sceneManager.getBounds();
  const camIsland = app.cameraController.getState();
  const islandSample = {
    id: app.sceneManager.getLandscapeId(),
    bounds: { min: islandBounds.min.toArray(), max: islandBounds.max.toArray() },
    camera: camIsland,
    rainMin: rain.dropUniforms.uMin.value.toArray(),
    rainMax: rain.dropUniforms.uMax.value.toArray(),
    snowMin: snow.uniforms.uMin.value.toArray(),
    snowMax: snow.uniforms.uMax.value.toArray(),
    surfaceStats: app.environmentManager.surfaces.getStats(),
    config: app.environmentManager.getConfig(),
    windTargets: app.environmentManager.weather.getEffect("wind").targets.length,
    puddleMeshes: rain.puddleGroup?.children.length ?? 0,
  };

  // 非法景观 id 不应破坏当前景观
  let invalidError = false;
  try {
    app.switchLandscape("no-such-landscape");
  } catch (error) {
    invalidError = true;
  }
  const afterInvalid = app.sceneManager.getLandscapeId();

  app.switchLandscape("cottage");
  app.fastForward(3);
  const cottageBounds = app.sceneManager.getBounds();
  const backSample = {
    id: app.sceneManager.getLandscapeId(),
    bounds: { min: cottageBounds.min.toArray(), max: cottageBounds.max.toArray() },
    camera: app.cameraController.getState(),
    rainMin: rain.dropUniforms.uMin.value.toArray(),
    rainMax: rain.dropUniforms.uMax.value.toArray(),
    snowMin: snow.uniforms.uMin.value.toArray(),
    snowMax: snow.uniforms.uMax.value.toArray(),
    surfaceStats: app.environmentManager.surfaces.getStats(),
    windTargets: app.environmentManager.weather.getEffect("wind").targets.length,
  };
  return { beforeId, islandSample, invalidError, afterInvalid, backSample };
});
// 切回 cottage 后截图测试小岛需要再切一次，所以单独补一张 island 截图
await cleanPage.evaluate(() => {
  const app = window.__app;
  app.switchLandscape("test-island");
  app.fastForward(3);
  app.cameraController.setAutoOrbit(false);
  app.cameraController.reset(false);
});
await shot(cleanPage, "landscape-test-island.png");
await cleanPage.evaluate(() => {
  const app = window.__app;
  app.switchLandscape("cottage");
  app.fastForward(2);
  app.cameraController.setAutoOrbit(false);
  app.cameraController.reset(false);
});

const islandFit = await measureFit(cleanPage);
const island = switchResult.islandSample;
const back = switchResult.backSample;
check(
  "动态注册并切换到新景观",
  switchResult.beforeId === "cottage" && island.id === "test-island" && switchResult.invalidError && switchResult.afterInvalid === "test-island",
  `before=${switchResult.beforeId}, after=${island.id}, invalidRejected=${switchResult.invalidError}, remains=${switchResult.afterInvalid}`,
);
check(
  "切换景观后相机重新取景",
  Math.abs(island.camera.target[0] - 14) < 0.6 &&
    Math.abs(island.camera.target[2] + 6) < 0.6 &&
    islandFit.panelOpen === false &&
    fitsInSafe(islandFit, 4) &&
    Math.abs(back.camera.target[0]) < 0.3 &&
    Math.abs(back.camera.target[2]) < 0.3,
  `islandTarget=${island.camera.target.map((v) => v.toFixed(2)).join(",")}, backTarget=${back.camera.target.map((v) => v.toFixed(2)).join(",")}`,
);
check(
  "天气粒子范围自动适配新景观",
  island.rainMin[0] > 10 && island.rainMax[0] < 18.2 &&
    island.rainMin[1] >= 3.1 && island.rainMax[1] < island.bounds.max[1] &&
    island.snowMin[0] > 10 && island.snowMax[0] < 18 &&
    island.snowMax[1] <= island.bounds.max[1] &&
    back.rainMin[0] < -5 && back.rainMax[0] > 5 &&
    back.snowMax[0] < 5 && back.snowMax[1] < 5,
  `island rain=[${island.rainMin.map((v) => v.toFixed(1))}]~[${island.rainMax.map((v) => v.toFixed(1))}], back rain=[${back.rainMin.map((v) => v.toFixed(1))}]~[${back.rainMax.map((v) => v.toFixed(1))}]`,
);
check(
  "切换景观后材质包装与风对象重新绑定",
  island.surfaceStats.materials === 2 &&
    island.surfaceStats.meshes === 2 &&
    island.windTargets === 0 &&
    back.surfaceStats.materials > 30 &&
    back.windTargets >= 25,
  `island mats=${island.surfaceStats.materials}/meshes=${island.surfaceStats.meshes}/wind=${island.windTargets}, back mats=${back.surfaceStats.materials}/wind=${back.windTargets}`,
);

// ============================================================
// 五、控制面板交互
// ============================================================
await page.evaluate(() => {
  const app = window.__app;
  app.environmentManager.applyPreset("summerAfternoon");
  app.fastForward(6);
});
await page.click('[data-preset="moonSnow"]');
await page.waitForTimeout(150);
const guiPreset = await page.evaluate(() => ({
  active: window.__app.environmentManager.activePreset,
  activeBtn: document.querySelector('[data-preset="moonSnow"]').classList.contains("is-active"),
  mode: window.__app.environmentManager.getConfig().lighting.mode,
  moonBtn: document.querySelector('[data-mode="moon"]').classList.contains("is-active"),
  presetOptions: [...document.querySelectorAll("[data-lighting-preset]")].map((b) => b.dataset.lightingPreset),
  snowToggle: document.querySelector('[data-toggle="snow.enabled"]').getAttribute("aria-checked"),
}));
check(
  "面板快捷预设按钮",
  guiPreset.active === "moonSnow" && guiPreset.activeBtn && guiPreset.mode === "moon" && guiPreset.moonBtn && guiPreset.snowToggle === "true" && guiPreset.presetOptions.includes("night"),
  JSON.stringify(guiPreset),
);

await page.click('[data-mode="sun"]');
await page.waitForTimeout(120);
const guiSun = await page.evaluate(() => ({
  lighting: window.__app.environmentManager.getConfig().lighting,
  presetOptions: [...document.querySelectorAll("[data-lighting-preset]")].map((b) => b.dataset.lightingPreset),
}));
check(
  "面板日光 / 月光切换",
  guiSun.lighting.mode === "sun" && guiSun.presetOptions.join(",") === "morning,afternoon,dusk" && guiSun.lighting.elevation === 45,
  `mode=${guiSun.lighting.mode}, presets=${guiSun.presetOptions.join(",")}`,
);
await page.click('[data-lighting-preset="dusk"]');
const guiDusk = await page.evaluate(() => window.__app.environmentManager.getConfig().lighting);
check(
  "面板时段预设按钮",
  guiDusk.preset === "dusk" && guiDusk.elevation === 16 && guiDusk.temperature === 3000,
  JSON.stringify(guiDusk),
);

// 天气开关与强度滑块
await page.click('[data-toggle="rain.enabled"]');
await page.evaluate(() => {
  const el = document.querySelector('[data-param="rain.intensity"]');
  el.value = "0.92";
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
await page.waitForTimeout(100);
const guiRain = await page.evaluate(() => ({
  rain: window.__app.environmentManager.getConfig().rain,
  valueText: document.querySelector('[data-value="rain.intensity"]').textContent,
  note: document.querySelector('[data-note="rain"]').textContent,
  toggleOn: document.querySelector('[data-toggle="rain.enabled"]').classList.contains("is-on"),
}));
check(
  "面板降雨开关与强度滑块",
  guiRain.rain.enabled === true && Math.abs(guiRain.rain.intensity - 0.92) < 0.001 && guiRain.valueText.includes("大雨") && guiRain.note === "大雨" && guiRain.toggleOn,
  JSON.stringify(guiRain),
);

// 雪开关自动带起默认积雪程度，且雪参数滑块存在
await page.evaluate(() => {
  const env = window.__app.environmentManager;
  env.clearWeather();
  env.setWeatherParam("snow", "accumulation", 0);
  env.setWeatherParam("snow", "enabled", false);
});
await page.waitForTimeout(100);
await page.click('[data-toggle="snow.enabled"]');
await page.evaluate(() => {
  const el = document.querySelector('[data-param="snow.flakeSize"]');
  el.value = "1.3";
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const guiSnow = await page.evaluate(() => ({
  snow: window.__app.environmentManager.getConfig().snow,
  hasSize: Boolean(document.querySelector('[data-param="snow.flakeSize"]')),
  hasFall: Boolean(document.querySelector('[data-param="snow.fallSpeed"]')),
}));
check(
  "面板降雪开关 / 雪参数滑块",
  guiSnow.snow.enabled === true && guiSnow.snow.accumulation > 0.5 && Math.abs(guiSnow.snow.flakeSize - 1.3) < 0.001 && guiSnow.hasSize && guiSnow.hasFall,
  JSON.stringify(guiSnow.snow),
);

await page.click('[data-action="clear-weather"]');
const guiClear = await page.evaluate(() => {
  const c = window.__app.environmentManager.getConfig();
  return { rain: c.rain.enabled, snow: c.snow.enabled, frost: c.frost.enabled, wind: c.wind.enabled, note: document.querySelector('[data-note="rain"]').textContent };
});
check(
  "面板「转晴」仅关闭降水与霜冻",
  !guiClear.rain && !guiClear.snow && !guiClear.frost && guiClear.wind && guiClear.note === "已关闭",
  JSON.stringify(guiClear),
);

const guiLandscape = await page.evaluate(() => ({
  options: [...document.querySelectorAll('[data-control="landscape"] option')].map((o) => o.value),
  registryIds: window.__app.registry.list().map((x) => x.id),
  value: document.querySelector('[data-control="landscape"]').value,
}));
check(
  "面板景观选择器由注册表驱动",
  guiLandscape.options.join(",") === guiLandscape.registryIds.join(",") &&
    guiLandscape.options.includes("cottage") &&
    guiLandscape.value === "cottage",
  `options=${guiLandscape.options.join(",")}, registry=${guiLandscape.registryIds.join(",")}, value=${guiLandscape.value}`,
);

check("桌面端无控制台错误", errors.length === 0, errors.join(" | ") || "none");
check("干净截图页无控制台错误", cleanErrors.length === 0, cleanErrors.join(" | ") || "none");

await page.close();
await cleanPage.close();

// ============================================================
// 六、多视口适配（桌面 / 平板 / 手机，含移动端面板展开）
// ============================================================
for (const [name, viewport] of [
  ["desktop-1920", { width: 1920, height: 1080 }],
  ["tablet-1024", { width: 1024, height: 768 }],
  ["mobile-390", { width: 390, height: 844 }],
]) {
  const { page: p, errors: errs } = await openPage({ viewport });
  await p.evaluate(() => {
    const app = window.__app;
    app.cameraController.setAutoOrbit(false);
    app.cameraController.reset(false);
  });
  await p.waitForTimeout(250);
  const fit = await measureFit(p);
  const ui = await p.evaluate(() => ({
    panelOpen: document.getElementById("environment-panel").classList.contains("is-open"),
  }));
  check(
    `视口适配 ${name}`,
    fitsInSafe(fit, 4) && (viewport.width < 900 ? ui.panelOpen === false : ui.panelOpen === true),
    `${fitReport(fit)}, panelOpen=${ui.panelOpen}`,
  );
  await shot(p, `viewport-${name}.png`);

  if (viewport.width < 900) {
    // 移动端：展开底部面板，沙盘应自动缩到上方安全区
    await p.click('[data-action="toggle-panel"]');
    await p.waitForTimeout(450);
    const fitOpenMobile = await measureFit(p);
    const insets = await p.evaluate(() => window.__app.cameraController.getState().insets);
    check(
      "移动端展开面板后自动避让",
      fitOpenMobile.panelOpen && insets.bottom > 100 && fitsInSafe(fitOpenMobile, 4),
      `${fitReport(fitOpenMobile)}, insetBottom=${Math.round(insets.bottom)}`,
    );
    await shot(p, "viewport-mobile-panel-open.png");
  }
  if (errs.length) check(`视口无错误 ${name}`, false, errs.join(" | "));
  await p.close();
}

await browser.close();

results.failures = failures;
fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(results, null, 2));
if (failures.length) {
  console.error(`\n${failures.length} 项检查失败`);
  process.exit(1);
}
console.log(`\n全部检查通过，截图输出到 ${outDir}`);
