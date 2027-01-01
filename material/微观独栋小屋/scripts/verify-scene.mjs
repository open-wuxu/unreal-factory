#!/usr/bin/env node
/**
 * 浏览器验收检查与关键帧截图（气象引擎升级版）。
 *
 *   npm run dev -- --port 5188 --strictPort
 *   node scripts/verify-scene.mjs --url http://127.0.0.1:5188/ --out deliverables/checks
 *
 * 可选：--file ./微观独栋小屋.html  直接验证单文件 HTML（file://）。
 *
 * 覆盖：统一架构、经纬度 / 日期 / 节气 / 极昼极夜 / 南北半球、太阳与月亮位置及光照、
 * 气候区域与海拔、离线确定性 / 手动覆盖 / 真实数据接口回退、共享风场、降雨与蒸发、
 * 降雪与融雪、霜与露、雾、水量平衡、表面材质湿润 / 积雪 / 霜 / 露 / 季节色与还原、
 * 景观朝向与解耦切换、控制面板交互、多视口适配与截图。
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
      // 服务器尚未就绪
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
const num = (value, digits = 3) => Number(Number(value).toFixed(digits));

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
    const insets = app.cameraController.getState().insets;
    // 相机真正使用的无遮挡安全区（已排除品牌 / 仪表盘 / 指南针 / 提示条 / 面板开关 / 控制面板）
    const safe = {
      left: insets.left,
      top: insets.top,
      right: W - insets.right,
      bottom: H - insets.bottom,
    };
    return {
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
      insets,
    };
  });
}

function fitReport(fit) {
  return JSON.stringify({
    px: Object.fromEntries(Object.entries(fit.px).map(([k, v]) => [k, Math.round(v)])),
    safe: fit.safe,
  });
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

/** 测量悬浮 UI 矩形并检测可见元素之间的重叠（品牌 / 仪表盘 / 指南针 / 提示 / 面板开关 / 面板）。 */
async function measureOverlays(page) {
  return page.evaluate(() => {
    const rect = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const visible =
        cs.display !== "none" &&
        cs.visibility !== "hidden" &&
        Number(cs.opacity) > 0.01 &&
        r.width > 0 &&
        r.height > 0 &&
        !el.hidden;
      return {
        left: Math.round(r.left),
        top: Math.round(r.top),
        right: Math.round(r.right),
        bottom: Math.round(r.bottom),
        width: Math.round(r.width),
        height: Math.round(r.height),
        visible,
      };
    };
    const boxes = {
      brand: rect(".brand"),
      dashboard: rect("#dashboard"),
      compass: rect("#compass"),
      hint: rect(".hint"),
      toggle: rect(".panel-toggle"),
      panel: rect("#environment-panel"),
    };
    const keys = Object.keys(boxes).filter((k) => boxes[k]?.visible);
    const overlaps = [];
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        const a = boxes[keys[i]];
        const b = boxes[keys[j]];
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
          overlaps.push(`${keys[i]}×${keys[j]}`);
        }
      }
    }
    return {
      boxes,
      overlaps,
      gapBrandDashboard: boxes.dashboard && boxes.brand ? boxes.dashboard.top - boxes.brand.bottom : null,
    };
  });
}

// ============================================================
// 一、桌面端：架构、初始状态、取景
// ============================================================
const { page, errors } = await openPage({ viewport: { width: 1600, height: 1000 } });
await page.evaluate(() => {
  const app = window.__app;
  app.cameraController.setAutoOrbit(false);
  app.cameraController.reset(false);
  app.environmentManager.setPaused(true);
});
await page.waitForTimeout(350);

const arch = await page.evaluate(() => {
  const app = window.__app;
  const env = app.environmentManager;
  const landscape = app.sceneManager.getLandscape();
  const descriptors = landscape.getSurfaceDescriptors();
  const surfaceDescriptors = descriptors.filter((d) => d.environment.surfaceType);
  const envKeys = [
    "wettable",
    "snowable",
    "frostable",
    "dewable",
    "permeability",
    "retention",
    "drainageRate",
    "snowCapacity",
  ];
  const surfaceComplete = surfaceDescriptors.filter((d) => envKeys.every((k) => k in d.environment)).length;
  const surfaceTypes = [...new Set(surfaceDescriptors.map((d) => d.environment.surfaceType))].sort();
  const hydrologyProps = descriptors
    .filter((d) => d.environment.windResponsive && d.environment.wind)
    .map((d) => d.environment.wind.kind);

  app.renderManager.renderer.info.autoReset = false;
  app.renderManager.renderer.info.reset();
  app.renderManager.renderer.render(app.sceneManager.getScene(), app.cameraController.camera);
  const render = { ...app.renderManager.renderer.info.render };
  app.renderManager.renderer.info.autoReset = true;

  env.setWeatherMode("auto");
  env.applyCityPreset("tianjin");
  env.setDateTime("2027-01-01T08:00:00");
  env.setSpeed(1);
  env.setPaused(true);
  const state = env.getState();

  return {
    modules: {
      renderManager: Boolean(app.renderManager),
      sceneManager: Boolean(app.sceneManager),
      environmentManager: Boolean(env),
      clock: Boolean(env.clock),
      eventBus: Boolean(env.eventBus),
      environmentState: Boolean(env.state),
      geography: Boolean(env.geography),
      time: Boolean(env.time),
      astronomy: Boolean(env.astronomy),
      climate: Boolean(env.climate),
      weatherSystem: Boolean(env.weatherSystem),
      hydrology: Boolean(env.hydrology),
      surfaceRegistry: Boolean(env.surfaces),
      surfaceResponse: Boolean(env.surfaceResponse),
      lighting: Boolean(env.lighting),
      weatherEffects: Boolean(env.weatherEffects),
      environmentRenderer: Boolean(env.environmentRenderer),
      gui: Boolean(app.gui),
      compass: Boolean(document.getElementById("compass")?.querySelector("svg")),
      dashboard: Boolean(document.getElementById("dashboard")?.children.length),
    },
    landscapeId: app.sceneManager.getLandscapeId(),
    registryList: app.registry.list().map((x) => x.id),
    descriptorCount: descriptors.length,
    surfaceComplete,
    surfaceTypes,
    windTagged: descriptors.filter((d) => d.environment.windResponsive).length,
    windKinds: hydrologyProps,
    effects: [...env.weatherEffects.effects.keys()],
    render,
    state: {
      keys: Object.keys(state).sort(),
      geo: state.geography,
      time: state.time,
      astro: {
        sunAltitude: state.astronomy.sunAltitude,
        sunAzimuth: state.astronomy.sunAzimuth,
        dayPhase: state.astronomy.dayPhase,
        solarTerm: state.astronomy.solarTerm,
        sunrise: state.astronomy.sunrise,
        sunset: state.astronomy.sunset,
        daylightHours: state.astronomy.daylightHours,
        seasonLabel: state.astronomy.seasonLabel,
        hemisphere: state.astronomy.hemisphere,
        moonPhaseName: state.astronomy.moonPhaseName,
        moonIllumination: state.astronomy.moonIllumination,
      },
      weather: state.weather,
      lighting: state.lighting,
      hydrologyUnits: state.hydrology.units,
      hydrologyBalance: state.hydrology.balance,
      lightingMode: state.controls.lightingMode,
      weatherMode: state.controls.weatherMode,
    },
    anchors: landscape.getEnvironmentAnchors(),
    terrain: {
      yard: landscape.getTerrain(0, 0),
      outside: landscape.getTerrain(9, 9),
      localHeight: landscape.heightAtLocal(-1.6, 2.2),
    },
    layers: {
      compassHidden: document.getElementById("compass").hidden,
      dashboardText: document.getElementById("dashboard").textContent.replace(/\s+/g, " ").trim().slice(0, 120),
    },
  };
});

const mods = arch.modules;
check("解耦架构模块齐备", Object.values(mods).every(Boolean), JSON.stringify(Object.fromEntries(Object.entries(mods).filter(([, v]) => !v))));
check(
  "景观仅在 userData 声明环境能力并带完整地表描述",
  arch.landscapeId === "cottage" &&
    arch.registryList.includes("cottage") &&
    arch.surfaceComplete > 30 &&
    arch.windTagged >= 25 &&
    arch.surfaceTypes.includes("roof") &&
    arch.surfaceTypes.includes("wood") &&
    arch.surfaceTypes.includes("stone") &&
    arch.surfaceTypes.includes("soil") &&
    arch.surfaceTypes.includes("vegetation"),
  `descriptors=${arch.descriptorCount}, complete=${arch.surfaceComplete}, wind=${arch.windTagged}, types=${arch.surfaceTypes.join(",")}`,
);
check(
  "天气效果注册完整（风/雨/雪/霜/雾）",
  arch.effects.join(",") === "wind,rain,snow,frost,fog",
  arch.effects.join(","),
);
check(
  "景观提供屋顶集水 / 檐口锚点与洼地（世界坐标）",
  arch.anchors.roofs.length >= 1 &&
    arch.anchors.roofs[0].area > 8 &&
    arch.anchors.roofs[0].anchors.length >= 4 &&
    arch.anchors.basins.length >= 3,
  `roofArea=${num(arch.anchors.roofs[0]?.area, 2)}, eaves=${arch.anchors.roofs[0]?.anchors.length}, basins=${arch.anchors.basins.length}`,
);
check(
  "地表高度 / 坡度 / 坡向查询与地形有效范围",
  arch.terrain.yard.height === 0 &&
    arch.terrain.yard.valid === true &&
    arch.terrain.outside.valid === false &&
    Number.isFinite(arch.terrain.yard.slope) &&
    Number.isFinite(arch.terrain.yard.aspect),
  JSON.stringify({ yard: arch.terrain.yard, outsideValid: arch.terrain.outside.valid }),
);
check(
  "初始天文与节气符合真实规律（天津 2027-01-01 08:00）",
  arch.state.geo.cityName === "天津" &&
    Math.abs(arch.state.geo.latitude - 39.12) < 1e-6 &&
    arch.state.astro.solarTerm === "冬至" &&
    arch.state.astro.hemisphere === "北半球" &&
    arch.state.astro.seasonLabel === "冬季" &&
    arch.state.astro.sunAltitude > -5 &&
    arch.state.astro.sunAltitude < 12 &&
    arch.state.astro.sunrise.startsWith("07:") &&
    arch.state.astro.sunset.startsWith("16:") &&
    Math.abs(arch.state.astro.daylightHours - 9.4) < 0.5 &&
    arch.state.astro.moonPhaseName.length > 0,
  JSON.stringify(arch.state.astro),
);
check(
  "统一环境状态包含全部领域与单位说明",
  ["astronomy", "climate", "controls", "effects", "geography", "hydrology", "lighting", "surface", "time", "weather"].every((k) =>
    arch.state.keys.includes(k),
  ) &&
    arch.state.hydrologyUnits.pondingDepth === "mm" &&
    arch.state.hydrologyUnits.snowWaterEquivalent === "mm" &&
    Boolean(arch.state.weather.dataSource) &&
    Boolean(arch.state.weather.updatedAt) &&
    arch.state.weatherMode === "auto" &&
    arch.state.lightingMode === "auto",
  `keys=${arch.state.keys.join(",")}`,
);
check(
  "低面数渲染与调用数可控",
  arch.render.triangles < 60000 && arch.render.calls < 400,
  `triangles=${arch.render.triangles}, calls=${arch.render.calls}`,
);

const fitOpen = await measureFit(page);
const openOverlays = await measureOverlays(page);
const overlapsInSet = (box, overlays) =>
  overlays.filter(
    (o) =>
      o?.visible &&
      box.left < o.right &&
      box.right > o.left &&
      box.top < o.bottom &&
      box.bottom > o.top,
  );
const openFitHits = overlapsInSet(fitOpen.px, openOverlays.boxes ? Object.values(openOverlays.boxes) : []);
check(
  "面板展开时沙盘完整落在无遮挡安全区且不接触任何悬浮图层",
  fitsInSafe(fitOpen, 6) && openFitHits.length === 0,
  JSON.stringify({ fit: fitReport(fitOpen), overlayHits: openFitHits.length }),
);
const safeCenterOpen = (fitOpen.px.left + fitOpen.px.right) / 2;
const targetCenterOpen = (fitOpen.safe.left + fitOpen.safe.right) / 2;
const safeCenterOpenY = (fitOpen.px.top + fitOpen.px.bottom) / 2;
const targetCenterOpenY = (fitOpen.safe.top + fitOpen.safe.bottom) / 2;
check(
  "默认取景在无遮挡安全区内水平垂直居中",
  Math.abs(safeCenterOpen - targetCenterOpen) < 24 && Math.abs(safeCenterOpenY - targetCenterOpenY) < 24,
  `cx=${safeCenterOpen.toFixed(0)} vs ${targetCenterOpen.toFixed(0)}, cy=${safeCenterOpenY.toFixed(0)} vs ${targetCenterOpenY.toFixed(0)}`,
);
await shot(page, "01-default-winter-morning.png");

// 自动环绕的任意朝向下都保持在安全区内（取景按一周最大视幅计算）
const rotationFit = await page.evaluate(() => {
  const app = window.__app;
  const ctrl = app.cameraController;
  const cam = ctrl.camera;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const safe = ctrl.getState().insets;
  const safeRect = { left: safe.left, top: safe.top, right: W - safe.right, bottom: H - safe.bottom };
  const samples = app.sceneManager.getLandscape().getFitSamples(2500);
  const results = [];
  for (const az of [45, 135, 225, 315]) {
    ctrl.setView(az, 54.7356, 1);
    cam.updateMatrixWorld();
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const p of samples) {
      const v = p.clone().project(cam);
      const x = ((v.x + 1) / 2) * W;
      const y = ((1 - v.y) / 2) * H;
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    const ok = left >= safeRect.left - 2 && right <= safeRect.right + 2 && top >= safeRect.top - 2 && bottom <= safeRect.bottom + 2;
    results.push({ az, ok, box: [left, top, right, bottom].map((n) => Math.round(n)) });
  }
  ctrl.setView(45, 54.7356, 1);
  ctrl.reset(false);
  return { results, safeRect };
});
check(
  "自动环绕四个正交方位下沙盘均位于无遮挡安全区内",
  rotationFit.results.every((r) => r.ok),
  JSON.stringify(rotationFit),
);

await page.click('[data-action="toggle-panel"]');
await page.waitForTimeout(350);
const fitClosed = await measureFit(page);
const closedState = await page.evaluate(() => ({
  insets: window.__app.cameraController.getState().insets,
  open: document.getElementById("environment-panel").classList.contains("is-open"),
}));
const closedCenterX = (fitClosed.px.left + fitClosed.px.right) / 2;
const openCenterX = (fitOpen.px.left + fitOpen.px.right) / 2;
const closedCenterErrX = Math.abs(closedCenterX - (fitClosed.safe.left + fitClosed.safe.right) / 2);
const closedCenterErrY = Math.abs(
  (fitClosed.px.top + fitClosed.px.bottom) / 2 - (fitClosed.safe.top + fitClosed.safe.bottom) / 2,
);
check(
  "收起面板后沙盘重新居中到更大的无遮挡区域且完整入画",
  !closedState.open &&
    fitsInSafe(fitClosed, 6) &&
    closedCenterErrX < 24 &&
    closedCenterErrY < 24 &&
    closedCenterX > openCenterX + 40,
  JSON.stringify({
    cxOpen: Math.round(openCenterX),
    cxClosed: Math.round(closedCenterX),
    centerErr: [Math.round(closedCenterErrX), Math.round(closedCenterErrY)],
    insets: closedState.insets,
  }),
);
await page.click('[data-action="toggle-panel"]');
await page.waitForTimeout(250);

// ============================================================
// 二、控制面板交互
// ============================================================
const uiInventory = await page.evaluate(() => ({
  tabs: [...document.querySelectorAll(".tab-btn")].map((b) => b.dataset.tab),
  activeTab: document.querySelector(".tab-btn.is-active")?.dataset.tab,
  scenarios: document.querySelectorAll("[data-scenario]").length,
  processes: document.querySelectorAll("[data-process]").length,
  weatherPresets: document.querySelectorAll("[data-weather-preset]").length,
  weatherSliders: document.querySelectorAll('[data-param^="weather."]').length,
  lightingSliders: document.querySelectorAll('[data-param^="lighting."]').length,
  geoInputs: ["latitude", "longitude", "elevation", "timezone", "orientation"].every(
    (k) => document.querySelector(`[data-geo="${k}"]`) || document.querySelector(`[data-geo-range="${k}"]`),
  ),
  timeInputs: Boolean(document.querySelector('[data-time="date"]') && document.querySelector('[data-time="time"]')),
  solarTerms: document.querySelector('[data-control="solar-term"]')?.options.length,
  speedButtons: document.querySelectorAll("[data-speed]").length,
  viewToggles: document.querySelectorAll("[data-toggle-view]").length,
}));
check(
  "控制面板具备地理 / 时间 / 天文 / 气象 / 水文 / 景观控件",
  uiInventory.tabs.join(",") === "scene,geo,time,weather,hydro,view" &&
    uiInventory.activeTab === "scene" &&
    uiInventory.scenarios >= 8 &&
    uiInventory.processes >= 6 &&
    uiInventory.weatherPresets >= 8 &&
    uiInventory.weatherSliders >= 10 &&
    uiInventory.lightingSliders >= 5 &&
    uiInventory.geoInputs &&
    uiInventory.timeInputs &&
    uiInventory.solarTerms === 24 &&
    uiInventory.speedButtons === 4 &&
    uiInventory.viewToggles === 3,
  JSON.stringify(uiInventory),
);

await page.click('[data-tab="geo"]');
await shot(page, "02-panel-geography.png");

// 场景预设只改地理 + 时间，天气保持独立
await page.click('[data-tab="scene"]');
await page.click('[data-scenario="sydneyJanuaryMorning"]');
await page.waitForTimeout(350);
let uiState = await page.evaluate(() => {
  const s = window.__app.environmentManager.getState();
  return {
    scenario: s.controls.activeScenario,
    city: s.geography.cityName,
    date: s.time.date,
    time: s.time.time,
    season: s.astronomy.seasonLabel,
    hemisphere: s.geography.hemisphereLabel,
    weatherMode: s.controls.weatherMode,
  };
});
check(
  "场景预设：悉尼 · 一月 · 清晨（南半球夏季）且不改天气模式",
  uiState.scenario === "sydneyJanuaryMorning" &&
    uiState.city === "悉尼" &&
    uiState.date === "2027-01-15" &&
    uiState.season === "夏季" &&
    uiState.hemisphere === "南半球" &&
    uiState.weatherMode === "auto",
  JSON.stringify(uiState),
);
await shot(page, "03-scenario-sydney-summer.png");

// 天气预设独立：应用天气只改气象，不改地理与时间
const beforeWeatherClick = await page.evaluate(() => {
  const s = window.__app.environmentManager.getState();
  return { city: s.geography.cityName, date: s.time.date, time: s.time.time };
});
await page.click('[data-tab="weather"]');
await page.click('[data-weather-preset="rain"]');
await page.waitForTimeout(350);
const afterWeatherClick = await page.evaluate(() => {
  const s = window.__app.environmentManager.getState();
  return {
    city: s.geography.cityName,
    date: s.time.date,
    mode: s.controls.weatherMode,
    preset: s.controls.activeWeatherPreset,
    type: s.weather.precipitationType,
    precipitation: s.weather.precipitation,
  };
});
check(
  "天气条件预设独立于城市与日期",
  afterWeatherClick.city === beforeWeatherClick.city &&
    afterWeatherClick.date === beforeWeatherClick.date &&
    afterWeatherClick.mode === "manual" &&
    afterWeatherClick.preset === "rain" &&
    afterWeatherClick.type === "rain" &&
    afterWeatherClick.precipitation > 5,
  JSON.stringify(afterWeatherClick),
);
await shot(page, "04-panel-weather.png");
await page.click('[data-weather-mode="auto"]');

// 时间控制
await page.evaluate(() => {
  const env = window.__app.environmentManager;
  env.setSpeed(1);
  env.setPaused(true);
});
await page.click('[data-tab="time"]');
await page.click('[data-speed="60"]');
await page.click('[data-action="toggle-pause"]');
let tState = await page.evaluate(() => {
  const s = window.__app.environmentManager.getState();
  return { speed: s.time.speed, paused: s.time.paused };
});
await page.click('[data-action="toggle-pause"]');
const tState2 = await page.evaluate(() => {
  const s = window.__app.environmentManager.getState();
  return { speed: s.time.speed, paused: s.time.paused };
});
const timeBeforeStep = await page.evaluate(() => window.__app.environmentManager.getState().time.epochMs);
await page.click('[data-action="step-forward"]');
await page.waitForTimeout(150);
const stepState = await page.evaluate(() => {
  const s = window.__app.environmentManager.getState();
  return { epochMs: s.time.epochMs, resetReason: s.hydrology.resetReason, speed: s.time.speed };
});
check(
  "时间控制：倍速 / 暂停 / 继续 / 前进 1 小时并按规则重置水文",
  tState.speed === 60 &&
    tState.paused === false &&
    tState2.paused === true &&
    Math.abs(stepState.epochMs - timeBeforeStep - 3600000) < 1500 &&
    stepState.resetReason.includes("时间前进"),
  JSON.stringify({ tState, tState2, stepState }),
);
await page.selectOption('[data-control="solar-term"]', "9");
await page.waitForTimeout(200);
const termUi = await page.evaluate(() => {
  const s = window.__app.environmentManager.getState();
  return { term: s.astronomy.solarTerm, date: s.time.date, progress: s.astronomy.term.progressPercent };
});
check(
  "节气选择跳转到 2027 年夏至",
  termUi.term === "夏至" && termUi.progress >= 0 && termUi.progress <= 100,
  JSON.stringify(termUi),
);
await shot(page, "05-panel-time.png");
await page.click('[data-tab="hydro"]');
await shot(page, "06-panel-hydrology.png");

// 视角开关
await page.click('[data-tab="view"]');
await page.click('[data-toggle-view="showCompass"]');
const compassOff = await page.evaluate(() => document.getElementById("compass").hidden);
await page.click('[data-toggle-view="showCompass"]');
const compassOn = await page.evaluate(() => !document.getElementById("compass").hidden);
await page.click('[data-toggle-view="showSunPath"]');
await page.click('[data-toggle-view="showHydrologyDebug"]');
await page.waitForTimeout(250);
const viewOn = await page.evaluate(() => {
  const env = window.__app.environmentManager;
  const s = env.getState();
  return {
    compass: s.controls.showCompass,
    sunPath: s.controls.showSunPath && env.environmentRenderer.sunPath.group.visible,
    debug: s.controls.showHydrologyDebug && env.hydrology.debugMesh?.visible === true,
  };
});
await shot(page, "07-view-sunpath-hydrology-debug.png");
await page.click('[data-toggle-view="showSunPath"]');
await page.click('[data-toggle-view="showHydrologyDebug"]');
const viewOff = await page.evaluate(() => {
  const env = window.__app.environmentManager;
  const s = env.getState();
  return {
    sunPath: s.controls.showSunPath === false && env.environmentRenderer.sunPath.group.visible === false,
    debug: s.controls.showHydrologyDebug === false && env.hydrology.debugMesh?.visible === false,
  };
});
check(
  "视图开关：指南针 / 太阳轨迹 / 水文调试层可显隐",
  compassOff && compassOn && viewOn.sunPath && viewOn.debug && viewOff.sunPath && viewOff.debug,
  JSON.stringify({ compassOff, compassOn, viewOn, viewOff }),
);

// 演示过程启动 / 停止
await page.click('[data-tab="scene"]');
await page.click('[data-process="clearToRain"]');
await page.waitForTimeout(350);
const processOn = await page.evaluate(() => {
  const s = window.__app.environmentManager.getState();
  return { active: s.controls.activeProcess, mode: s.controls.weatherMode, scenario: s.controls.activeScenario };
});
await page.click('[data-action="stop-process"]');
const processOff = await page.evaluate(() => window.__app.environmentManager.getState().controls.activeProcess);
check(
  "环境过程演示可启动并按脚本覆盖天气、可停止",
  processOn.active === "clearToRain" && processOn.mode === "manual" && processOn.scenario === null && processOff === null,
  JSON.stringify({ processOn, processOff }),
);
await page.evaluate(() => {
  const env = window.__app.environmentManager;
  env.setPaused(true);
  env.setSpeed(1);
  env.setWeatherMode("auto");
  env.setRealDataMode("offline");
});

// ============================================================
// 三、天文 / 地理 / 时间系统
// ============================================================
const astroTests = await page.evaluate(() => {
  const app = window.__app;
  const env = app.environmentManager;
  const THREE = app.THREE;
  env.setPaused(true);
  env.setWeatherMode("auto");
  env.setRealDataMode("offline");
  const R = {};

  // 纬度 → 昼长与太阳高度
  env.applyCityPreset("tianjin");
  env.setClimate("temperateMonsoon");
  env.setDateTime("2027-06-22T12:00:00");
  env.setGeography({ latitude: 0, longitude: 117.2 });
  let s = env.getState();
  R.latEq = { day: s.astronomy.daylightHours, alt: s.astronomy.sunAltitude, noon: s.astronomy.noonAltitude };
  env.setGeography({ latitude: 60 });
  s = env.getState();
  R.latHi = { day: s.astronomy.daylightHours, alt: s.astronomy.sunAltitude, noon: s.astronomy.noonAltitude };
  env.setGeography({ latitude: 39.12 });

  // 经度 → 时角
  env.setDateTime("2027-06-22T12:00:00");
  s = env.getState();
  R.lonEast = { ha: s.astronomy.hourAngle, alt: s.astronomy.sunAltitude, solarTime: s.astronomy.solarTime };
  env.setGeography({ longitude: 90 });
  s = env.getState();
  R.lonWest = { ha: s.astronomy.hourAngle, alt: s.astronomy.sunAltitude, solarTime: s.astronomy.solarTime };
  env.setGeography({ longitude: 117.2 });

  // 日期 → 节气与太阳位置
  const dateCases = [
    ["2027-03-21T12:00:00", "春分"],
    ["2027-06-22T12:00:00", "夏至"],
    ["2027-09-24T12:00:00", "秋分"],
    ["2027-12-22T12:00:00", "冬至"],
  ];
  R.dates = dateCases.map(([dt, expected]) => {
    env.setDateTime(dt);
    const a = env.getState().astronomy;
    return {
      dt,
      expected,
      term: a.solarTerm,
      decl: a.sun.declination,
      alt: a.sunAltitude,
      az: a.sunAzimuth,
      season: a.seasonLabel,
      sunrise: a.sunrise,
      sunset: a.sunset,
    };
  });

  // 24 节气均可精确跳转
  env.applyCityPreset("tianjin");
  const controls = env.getState().controls;
  R.terms = [];
  for (let i = 0; i < 24; i++) {
    env.jumpToSolarTerm(i);
    const st = env.getState();
    const a = st.astronomy;
    R.terms.push({
      i,
      name: a.solarTerm,
      expected: controls.solarTerms[i].name,
      date: st.time.date,
      prev: a.term.previous.name,
      next: a.term.next.name,
      progress: a.term.progress,
      daysToNext: a.term.daysToNext,
      lon: a.term.sunLongitude,
    });
  }

  // 极昼 / 极夜
  env.setGeography({ latitude: 80, longitude: 0, elevation: 0, timezone: "UTC" });
  env.setDateTime("2027-06-21T00:00:00");
  let a = env.getState().astronomy;
  R.polarSummer = { day: a.daylightHours, polarDay: a.polarDay, alt: a.sunAltitude, sunrise: a.sunrise, sunset: a.sunset };
  env.setDateTime("2027-12-21T12:00:00");
  a = env.getState().astronomy;
  R.polarWinter = { day: a.daylightHours, polarNight: a.polarNight, alt: a.sunAltitude, sunrise: a.sunrise, sunset: a.sunset };

  // 南北半球季节相反
  const sydneyGeo = {
    latitude: -33.87,
    longitude: 151.21,
    elevation: 20,
    timezone: "Australia/Sydney",
    climateId: "oceanic",
    climateOverrides: { annualMean: 18.2, seasonalAmplitude: 5.4 },
  };
  env.setGeography(sydneyGeo);
  env.setDateTime("2027-01-15T07:00:00");
  let st = env.getState();
  R.southJan = { season: st.astronomy.seasonLabel, mean: st.climate.dailyMean, temp: st.weather.temperature, day: st.astronomy.daylightHours };
  env.setDateTime("2027-07-15T07:00:00");
  st = env.getState();
  R.southJul = { season: st.astronomy.seasonLabel, mean: st.climate.dailyMean, day: st.astronomy.daylightHours };
  env.setGeography({ latitude: 33.87, longitude: 151.21, elevation: 20, timezone: "Australia/Sydney", climateId: "oceanic", climateOverrides: { annualMean: 18.2, seasonalAmplitude: 5.4 } });
  env.setDateTime("2027-01-15T07:00:00");
  st = env.getState();
  R.northJanSameDate = { season: st.astronomy.seasonLabel, mean: st.climate.dailyMean };

  // 月相周期（45 天）
  env.applyCityPreset("tianjin");
  env.setClimate("temperateMonsoon");
  const names = new Set();
  let minIll = 1;
  let maxIll = 0;
  let moonFieldsOk = true;
  let riseSetOk = true;
  for (let d = 0; d < 45; d++) {
    const dt = new Date(Date.UTC(2027, 0, 1 + d, 4, 0, 0)).toISOString().slice(0, 19);
    env.setDateTime(dt);
    const m = env.getState().astronomy.moon;
    names.add(m.phaseName);
    minIll = Math.min(minIll, m.illumination);
    maxIll = Math.max(maxIll, m.illumination);
    moonFieldsOk &&= ["altitude", "azimuth", "phase", "illumination", "moonrise", "moonset"].every((k) => m[k] !== undefined);
    riseSetOk &&= /\d\d:\d\d|—/.test(m.moonrise) && /\d\d:\d\d|—/.test(m.moonset);
  }
  R.moonCycle = { names: [...names], minIll, maxIll, moonFieldsOk, riseSetOk };

  // 太阳地平线以下不得有直接日光
  env.applyCityPreset("tokyo");
  env.setDateTime("2027-03-21T17:50:00");
  st = env.getState();
  R.sunBelow = {
    alt: st.astronomy.sunAltitude,
    source: st.lighting.lightSource,
    intensity: st.lighting.directionalIntensity,
    moonAlt: st.astronomy.moonAltitude,
  };

  // 找到夜间且月亮在地平线以下的时刻：方向光强度必须为 0
  env.applyCityPreset("tianjin");
  R.moonDown = null;
  outer: for (let d = 0; d < 12 && !R.moonDown; d++) {
    for (let h = 18; h <= 30; h += 1) {
      const dt = new Date(Date.UTC(2027, 0, 1 + d, h - 8, 0, 0)).toISOString().slice(0, 19);
      env.setDateTime(dt);
      const q = env.getState();
      if (q.astronomy.sunAltitude < -15 && q.astronomy.moonAltitude < -5) {
        R.moonDown = {
          dt,
          sunAlt: q.astronomy.sunAltitude,
          moonAlt: q.astronomy.moonAltitude,
          source: q.lighting.lightSource,
          intensity: q.lighting.directionalIntensity,
          interior: q.lighting.interiorLevel,
        };
        break outer;
      }
    }
  }

  // 日光 / 月光方向与天文位置一致
  env.applyScenarioPreset("tianjinSummerNoon");
  env.setWeatherMode("auto");
  st = env.getState();
  R.sunLighting = {
    source: st.lighting.lightSource,
    elevation: st.lighting.elevation,
    azimuth: st.lighting.azimuth,
    sunAlt: st.astronomy.sunAltitude,
    sunAz: st.astronomy.sunAzimuth,
    interior: st.lighting.interiorLevel,
  };
  env.applyScenarioPreset("harbinWinterNight");
  env.setWeatherMode("auto");
  st = env.getState();
  R.moonLighting = {
    source: st.lighting.lightSource,
    elevation: st.lighting.elevation,
    azimuth: st.lighting.azimuth,
    moonAlt: st.astronomy.moonAltitude,
    moonAz: st.astronomy.moonAzimuth,
    interior: st.lighting.interiorLevel,
    moonIllum: st.astronomy.moonIllumination,
  };

  // 景观朝向：旋转景观不改变真实太阳方位与光源方向，但改变太阳在景观局部坐标中的方向
  env.applyCityPreset("tianjin");
  env.setDateTime("2027-12-23T10:00:00");
  env.setWeatherMode("auto");
  env.setGeography({ orientation: 180 });
  const landscape = app.sceneManager.getLandscape();
  const sunVectorFromState = () => {
    const astro = env.getState().astronomy;
    const alt = (astro.sunAltitude * Math.PI) / 180;
    const az = (astro.sunAzimuth * Math.PI) / 180;
    return new THREE.Vector3(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
  };
  const lightVector = () => env.lighting.sunLight.position.clone().sub(env.lighting.lightTarget).normalize();
  const solarFromLight = () => {
    const d = lightVector();
    const alt = (Math.asin(d.y) * 180) / Math.PI;
    const az = ((Math.atan2(d.x, -d.z) * 180) / Math.PI + 360) % 360;
    return { alt, az };
  };
  const localSunDir = () => {
    const v = sunVectorFromState().clone().applyQuaternion(landscape.getGroup().quaternion.clone().invert());
    return { x: v.x, z: v.z };
  };
  const s180 = env.getState();
  const l180 = solarFromLight();
  const d180 = localSunDir();
  const rot180 = landscape.getGroup().rotation.y;
  env.setGeography({ orientation: 90 });
  const s90 = env.getState();
  const l90 = solarFromLight();
  const d90 = localSunDir();
  const rot90 = landscape.getGroup().rotation.y;
  R.orientation = {
    sunAzSame: Math.abs(s180.astronomy.sunAzimuth - s90.astronomy.sunAzimuth) < 1e-6,
    sunAltSame: Math.abs(s180.astronomy.sunAltitude - s90.astronomy.sunAltitude) < 1e-6,
    light180: l180,
    light90: l90,
    sunAlt: s90.astronomy.sunAltitude,
    sunAz: s90.astronomy.sunAzimuth,
    d180,
    d90,
    localDelta: Math.hypot(d180.x - d90.x, d180.z - d90.z),
    rot180,
    rot90,
    expectedRot90: Math.PI - Math.PI / 2,
    orientationState: s90.geography.orientation,
    terrainAspectDiff: s90.geography.orientation === 90,
  };
  env.setGeography({ orientation: 180 });

  // 切换城市保持本地时钟并更新时区
  env.applyCityPreset("tianjin");
  env.setDateTime("2027-06-22T12:00:00");
  env.applyCityPreset("tokyo");
  st = env.getState();
  R.timezone = {
    city: st.geography.cityName,
    time: st.time.time,
    tz: st.geography.timezone,
    offset: st.time.timezoneOffset,
    longitude: st.geography.longitude,
  };
  env.applyCityPreset("tianjin");
  env.setWeatherMode("auto");
  env.setPaused(true);
  return R;
});

check(
  "修改纬度后太阳高度与白昼时长变化",
  astroTests.latHi.day > astroTests.latEq.day + 5 &&
    Math.abs(astroTests.latHi.alt - astroTests.latEq.alt) > 8 &&
    Math.abs(astroTests.latEq.day - 12.1) < 0.3,
  `赤道 day=${num(astroTests.latEq.day, 2)} alt=${num(astroTests.latEq.alt, 1)}; 60°N day=${num(astroTests.latHi.day, 2)} alt=${num(astroTests.latHi.alt, 1)}`,
);
const haDiff = astroTests.lonWest.ha - astroTests.lonEast.ha;
check(
  "修改经度后太阳时角按 4 分钟/度变化",
  Math.abs(haDiff - -27.2) < 0.5 &&
    astroTests.lonEast.solarTime.startsWith("11:") &&
    astroTests.lonWest.solarTime.startsWith("09:") &&
    Math.abs(astroTests.lonEast.alt - astroTests.lonWest.alt) > 5,
  `hourAngle ${num(astroTests.lonEast.ha, 2)} → ${num(astroTests.lonWest.ha, 2)} (Δ=${num(haDiff, 2)}°), solarTime ${astroTests.lonEast.solarTime} → ${astroTests.lonWest.solarTime}`,
);
const dateTermsOk = astroTests.dates.every((d) => d.term === d.expected);
const declOk =
  Math.abs(astroTests.dates[0].decl) < 0.6 &&
  Math.abs(astroTests.dates[1].decl - 23.44) < 0.25 &&
  Math.abs(astroTests.dates[2].decl) < 0.6 &&
  Math.abs(astroTests.dates[3].decl + 23.44) < 0.25;
check(
  "修改日期后太阳赤纬 / 位置与节气同步更新",
  dateTermsOk && declOk && astroTests.dates[1].season === "夏季" && astroTests.dates[3].season === "冬季",
  JSON.stringify(astroTests.dates.map((d) => ({ term: d.term, decl: num(d.decl, 2), alt: num(d.alt, 1), season: d.season }))),
);
check(
  "二十四节气由太阳黄经计算且可精确跳转",
  astroTests.terms.every((t) => t.name === t.expected && t.progress >= 0 && t.progress <= 1 && t.prev && t.next && t.daysToNext > 0),
  `24/24 匹配：${astroTests.terms.filter((t) => t.name === t.expected).length}/24，首尾 ${astroTests.terms[0].name}(${astroTests.terms[0].date}) … ${astroTests.terms[23].name}(${astroTests.terms[23].date})`,
);
check(
  "支持极昼与极夜（纬度 80°）",
  astroTests.polarSummer.polarDay &&
    astroTests.polarSummer.day === 24 &&
    astroTests.polarSummer.alt > 5 &&
    astroTests.polarSummer.sunrise === "极昼" &&
    astroTests.polarWinter.polarNight &&
    astroTests.polarWinter.day === 0 &&
    astroTests.polarWinter.alt < -5 &&
    astroTests.polarWinter.sunrise === "极夜",
  JSON.stringify({ summer: astroTests.polarSummer, winter: astroTests.polarWinter }),
);
check(
  "南北半球季节相反（悉尼 1 月夏季 / 7 月冬季）",
  astroTests.southJan.season === "夏季" &&
    astroTests.southJul.season === "冬季" &&
    astroTests.southJan.mean > astroTests.southJul.mean + 5 &&
    astroTests.southJan.day > astroTests.southJul.day + 3 &&
    astroTests.northJanSameDate.season === "冬季" &&
    astroTests.southJan.mean > astroTests.northJanSameDate.mean + 5,
  JSON.stringify({
    southJan: { season: astroTests.southJan.season, mean: num(astroTests.southJan.mean, 1), day: num(astroTests.southJan.day, 2) },
    southJul: { season: astroTests.southJul.season, mean: num(astroTests.southJul.mean, 1), day: num(astroTests.southJul.day, 2) },
    northJan: { season: astroTests.northJanSameDate.season, mean: num(astroTests.northJanSameDate.mean, 1) },
  }),
);
check(
  "月相 / 月面照明 / 月出月落近似计算完整（45 天覆盖新月到满月）",
  astroTests.moonCycle.moonFieldsOk &&
    astroTests.moonCycle.riseSetOk &&
    astroTests.moonCycle.minIll < 0.05 &&
    astroTests.moonCycle.maxIll > 0.92 &&
    astroTests.moonCycle.names.includes("新月") &&
    astroTests.moonCycle.names.includes("满月") &&
    astroTests.moonCycle.names.includes("上弦月") &&
    astroTests.moonCycle.names.includes("下弦月"),
  `illum ${num(astroTests.moonCycle.minIll, 2)}~${num(astroTests.moonCycle.maxIll, 2)}, phases=${astroTests.moonCycle.names.join("/")}`,
);
check(
  "太阳位于地平线以下时不产生直接日光",
  astroTests.sunBelow.alt < 0 && astroTests.sunBelow.source !== "sun" && !(astroTests.sunBelow.source === "none" && astroTests.sunBelow.intensity > 0.001),
  JSON.stringify(astroTests.sunBelow),
);
check(
  "月亮位于地平线以下时不产生直接月光",
  astroTests.moonDown &&
    astroTests.moonDown.sunAlt < -15 &&
    astroTests.moonDown.moonAlt < -5 &&
    astroTests.moonDown.source === "none" &&
    astroTests.moonDown.intensity <= 1e-6,
  JSON.stringify(astroTests.moonDown),
);
check(
  "日光 / 月光方向与天文高度角、方位角一致",
  astroTests.sunLighting.source === "sun" &&
    Math.abs(astroTests.sunLighting.elevation - astroTests.sunLighting.sunAlt) < 0.05 &&
    Math.abs(astroTests.sunLighting.azimuth - astroTests.sunLighting.sunAz) < 0.05 &&
    astroTests.moonLighting.source === "moon" &&
    Math.abs(astroTests.moonLighting.elevation - astroTests.moonLighting.moonAlt) < 0.05 &&
    Math.abs(astroTests.moonLighting.azimuth - astroTests.moonLighting.moonAz) < 0.05 &&
    astroTests.moonLighting.interior > 0.7 &&
    astroTests.sunLighting.interior < 0.2,
  JSON.stringify({
    sun: { source: astroTests.sunLighting.source, dAlt: num(astroTests.sunLighting.elevation - astroTests.sunLighting.sunAlt, 3), dAz: num(astroTests.sunLighting.azimuth - astroTests.sunLighting.sunAz, 3) },
    moon: { source: astroTests.moonLighting.source, dAlt: num(astroTests.moonLighting.elevation - astroTests.moonLighting.moonAlt, 3), dAz: num(astroTests.moonLighting.azimuth - astroTests.moonLighting.moonAz, 3) },
  }),
);
check(
  "旋转景观朝向不改变真实太阳方位，但建筑阴影相对方向改变",
  astroTests.orientation.sunAzSame &&
    astroTests.orientation.sunAltSame &&
    Math.abs(astroTests.orientation.light180.alt - astroTests.orientation.light180.alt) < 1e-6 &&
    astroTests.orientation.localDelta > 0.4 &&
    Math.abs(astroTests.orientation.rot180) < 1e-6 &&
    Math.abs(astroTests.orientation.rot90 - astroTests.orientation.expectedRot90) < 1e-6 &&
    Math.abs(Math.hypot(astroTests.orientation.d180.x, astroTests.orientation.d180.z) - Math.hypot(astroTests.orientation.d90.x, astroTests.orientation.d90.z)) < 1e-6,
  JSON.stringify({
    sunAz: num(astroTests.orientation.sunAz, 2),
    light180: astroTests.orientation.light180,
    light90: astroTests.orientation.light90,
    local180: { x: num(astroTests.orientation.d180.x, 3), z: num(astroTests.orientation.d180.z, 3) },
    local90: { x: num(astroTests.orientation.d90.x, 3), z: num(astroTests.orientation.d90.z, 3) },
  }),
);
check(
  "切换城市时区保持本地时钟并换算正确偏移",
  astroTests.timezone.city === "东京" &&
    astroTests.timezone.tz === "Asia/Tokyo" &&
    astroTests.timezone.offset === "UTC+09:00" &&
    astroTests.timezone.time.startsWith("12:00"),
  JSON.stringify(astroTests.timezone),
);

// ============================================================
// 四、气候、气象模式、真实数据接口、共享风场、雾
// ============================================================
const weatherTests = await page.evaluate(async () => {
  const app = window.__app;
  const env = app.environmentManager;
  env.setPaused(true);
  env.setWeatherMode("auto");
  env.setRealDataMode("offline");
  const R = {};

  // 海拔递减率
  env.applyCityPreset("tianjin");
  env.setClimate("temperateMonsoon");
  env.setDateTime("2027-01-15T12:00:00");
  env.setGeography({ elevation: 0 });
  const low = env.getState().climate;
  env.setGeography({ elevation: 3000 });
  const high = env.getState().climate;
  R.lapse = { low: low.dailyMean, high: high.dailyMean, diff: low.dailyMean - high.dailyMean, expected: 19.5 };
  env.setGeography({ elevation: 10 });

  // 气候区域差异与配置覆盖
  env.setClimate("tropical");
  const tropical = env.getState().climate;
  env.setClimate("polar");
  const polar = env.getState().climate;
  R.climates = {
    tropical: tropical.dailyMean,
    polar: polar.dailyMean,
    count: env.climate.constructor.listProfiles().length,
    tropicalName: tropical.profileName,
    polarName: polar.profileName,
  };
  env.climate.setProfileOverrides("polar", { annualMean: 20 });
  env.setClimate("polar");
  R.override = env.getState().climate.dailyMean;
  env.climate.clearProfileOverrides();
  env.setClimate("temperateMonsoon");

  // 离线模拟确定性
  env.applyScenarioPreset("tianjinSummerNoon");
  env.setWeatherMode("auto");
  const w1 = env.getState().weather;
  env.applyScenarioPreset("tianjinSummerNoon");
  env.setWeatherMode("auto");
  const w2 = env.getState().weather;
  R.deterministic = {
    same: w1.temperature === w2.temperature && w1.humidity === w2.humidity && w1.cloudCover === w2.cloudCover && w1.precipitation === w2.precipitation && w1.windSpeed === w2.windSpeed,
    temp: w2.temperature,
    source: w2.dataSource,
    isReal: w2.isRealData,
    updatedAt: w2.updatedAt,
  };

  // 手动覆盖与降水类型随温度
  env.setWeatherParam("temperature", 5);
  env.setWeatherParam("precipitation", 3);
  env.setWeatherParam("precipitationType", "auto");
  let st = env.getState();
  R.manualRain = { mode: st.controls.weatherMode, type: st.weather.precipitationType, temp: st.weather.temperature, precipitation: st.weather.precipitation, source: st.weather.dataSource };
  env.setWeatherParam("temperature", -5);
  st = env.getState();
  R.manualSnow = { type: st.weather.precipitationType, temp: st.weather.temperature };
  env.setWeatherParam("precipitation", 0);
  st = env.getState();
  R.manualNone = { type: st.weather.precipitationType };
  env.setWeatherParam("temperature", 20);
  env.setWeatherParam("humidity", 90);
  st = env.getState();
  R.dewPoint = { temp: st.weather.temperature, humidity: st.weather.humidity, dew: st.weather.dewPoint };

  // 真实数据：未配置 / 失败回退 / 成功使用
  env.setWeatherMode("auto");
  env.setRealDataMode("real");
  st = env.getState();
  R.realNoProvider = { source: st.weather.dataSource, fallback: st.weather.fallbackReason, isReal: st.weather.isRealData, mode: st.controls.realDataMode };
  let fail = true;
  env.setRealDataProvider({
    name: "测试观测站",
    async fetchWeather() {
      if (fail) throw new Error("network down");
      return { temperature: 12.5, humidity: 70, pressure: 1008, windSpeed: 4, windDirection: 200, cloudCover: 40, precipitation: 0, visibility: 18, updatedAt: "2027-01-01T00:00:00Z" };
    },
  });
  const failResult = await env.refreshRealData();
  const stFail = env.getState();
  R.realFail = { ok: failResult.ok, source: stFail.weather.dataSource, fallback: stFail.weather.fallbackReason, isReal: stFail.weather.isRealData, temp: stFail.weather.temperature };
  fail = false;
  const okResult = await env.refreshRealData();
  st = env.getState();
  R.realOk = { ok: okResult.ok, source: st.weather.dataSource, fallback: st.weather.fallbackReason, isReal: st.weather.isRealData, temp: st.weather.temperature, updatedAt: st.weather.updatedAt, wind: st.weather.windSpeed };
  env.setRealDataMode("offline");
  env.setWeatherMode("auto");

  // 共享风场：风 / 雨 / 雪读取同一风场
  env.applyScenarioPreset("tianjinSummerNoon");
  env.setPaused(true);
  env.applyWeatherPreset("clear");
  env.setWeatherParam("windSpeed", 8);
  env.setWeatherParam("windDirection", 90);
  env.setWeatherParam("gust", 0.2);
  env.setWeatherParam("cloudCover", 95);
  env.setWeatherParam("humidity", 90);
  env.setWeatherParam("temperature", 24);
  env.setWeatherParam("precipitation", 12);
  env.setWeatherParam("precipitationType", "rain");
  await new Promise((r) => setTimeout(r, 800));
  st = env.getState();
  const wf = st.effects.windField;
  const rainFx = env.weatherEffects.getEffect("rain");
  const windFx = env.weatherEffects.getEffect("wind");
  R.sharedWindRain = {
    windSpeed: st.weather.windSpeed,
    windDir: st.weather.windDirection,
    wf: { x: wf.x, z: wf.z, strength: wf.strength, direction: wf.direction, gust: wf.gust },
    unitX: wf.x / Math.max(wf.strength, 1e-6),
    unitZ: wf.z / Math.max(wf.strength, 1e-6),
    rainUWind: rainFx.dropUniforms.uWind.value.toArray(),
    dropsVisible: rainFx.drops.visible,
    rainIntensity: st.effects.effective.rainIntensity,
    windTargets: windFx.targets.length,
    windStrength: st.effects.effective.windStrength,
  };
  // 让一棵树真正摆动：记录当前旋转后等待几帧
  const treeTarget = windFx.targets.find((t) => t.kind === "tree");
  const treeBefore = treeTarget ? [treeTarget.object.rotation.x, treeTarget.object.rotation.z] : null;
  await new Promise((r) => setTimeout(r, 250));
  const treeAfter = treeTarget ? [treeTarget.object.rotation.x, treeTarget.object.rotation.z] : null;
  R.treeSway = { before: treeBefore, after: treeAfter, moved: treeBefore && (Math.abs(treeBefore[0] - treeAfter[0]) + Math.abs(treeBefore[1] - treeAfter[1])) > 1e-5 };

  env.setWeatherParam("precipitationType", "snow");
  env.setWeatherParam("temperature", -5);
  env.setWeatherParam("precipitation", 4);
  await new Promise((r) => setTimeout(r, 900));
  st = env.getState();
  const snowFx = env.weatherEffects.getEffect("snow");
  R.sharedWindSnow = {
    wf: { x: st.effects.windField.x, z: st.effects.windField.z, strength: st.effects.windField.strength },
    snowUWind: snowFx.uniforms.uWind.value.toArray(),
    flakesVisible: snowFx.flakes.visible,
    snowIntensity: st.effects.effective.snowIntensity,
    rainIntensity: st.effects.effective.rainIntensity,
  };

  // 雾：能见度 / 湿度驱动
  env.applyWeatherPreset("fog");
  env.fastForward(10);
  await new Promise((r) => setTimeout(r, 900));
  st = env.getState();
  const fogFx = env.weatherEffects.getEffect("fog");
  R.fog = {
    visibility: st.weather.visibility,
    effFog: st.effects.effective.fogIntensity,
    density: env.scene.fog ? env.scene.fog.density : 0,
    groupVisible: fogFx.group?.visible,
    puffs: fogFx.group?.children.length ?? 0,
    humidity: st.weather.humidity,
  };
  env.setWeatherMode("auto");
  env.setRealDataMode("offline");
  env.setPaused(true);
  return R;
});

check(
  "海拔升高按递减率降低气温，气候区域与配置覆盖生效",
  Math.abs(weatherTests.lapse.diff - 19.5) < 0.2 &&
    weatherTests.climates.tropical - weatherTests.climates.polar > 15 &&
    weatherTests.climates.count >= 7 &&
    weatherTests.override > weatherTests.climates.polar + 15,
  JSON.stringify({ lapse: num(weatherTests.lapse.diff, 2), tropical: num(weatherTests.climates.tropical, 1), polar: num(weatherTests.climates.polar, 1), count: weatherTests.climates.count, override: num(weatherTests.override, 1) }),
);
check(
  "离线模拟具有确定性且声明非真实数据",
  weatherTests.deterministic.same &&
    weatherTests.deterministic.source.includes("离线模拟") &&
    weatherTests.deterministic.isReal === false &&
    Boolean(weatherTests.deterministic.updatedAt),
  JSON.stringify({ temp: num(weatherTests.deterministic.temp, 2), source: weatherTests.deterministic.source }),
);
check(
  "手动覆盖模式与降水类型随温度自动判断",
  weatherTests.manualRain.mode === "manual" &&
    weatherTests.manualRain.type === "rain" &&
    weatherTests.manualSnow.type === "snow" &&
    weatherTests.manualNone.type === "none" &&
    weatherTests.dewPoint.dew > 17 &&
    weatherTests.dewPoint.dew < 19.5 &&
    weatherTests.manualRain.source.includes("手动"),
  JSON.stringify({ manualRain: weatherTests.manualRain, manualSnow: weatherTests.manualSnow, manualNone: weatherTests.manualNone, dewPoint: num(weatherTests.dewPoint.dew, 2) }),
);
check(
  "真实数据模式：未配置 / 失败时明确回退模拟，成功时显示来源与更新时间",
  weatherTests.realNoProvider.isReal === false &&
    weatherTests.realNoProvider.fallback.includes("未配置") &&
    weatherTests.realFail.ok === false &&
    weatherTests.realFail.isReal === false &&
    weatherTests.realFail.fallback.includes("network down") &&
    weatherTests.realOk.ok === true &&
    weatherTests.realOk.isReal === true &&
    weatherTests.realOk.source.includes("测试观测站") &&
    weatherTests.realOk.fallback === null &&
    weatherTests.realOk.temp === 12.5 &&
    weatherTests.realOk.updatedAt === "2027-01-01T00:00:00Z" &&
    weatherTests.realOk.wind === 4,
  JSON.stringify({ noProvider: weatherTests.realNoProvider.fallback, fail: weatherTests.realFail.fallback, ok: { source: weatherTests.realOk.source, temp: weatherTests.realOk.temp, updatedAt: weatherTests.realOk.updatedAt } }),
);
check(
  "风 / 雨 / 雪共享同一风场（风向 90° 来风 → 流向 -X）",
  weatherTests.sharedWindRain.windSpeed === 8 &&
    weatherTests.sharedWindRain.windDir === 90 &&
    weatherTests.sharedWindRain.windTargets >= 20 &&
    weatherTests.sharedWindRain.dropsVisible &&
    weatherTests.sharedWindRain.rainIntensity > 0.5 &&
    weatherTests.sharedWindRain.wf.x < 0 &&
    weatherTests.sharedWindRain.unitX < -0.3 &&
    Math.abs(weatherTests.sharedWindRain.unitZ) < 0.8 &&
    Math.abs(weatherTests.sharedWindRain.rainUWind[0] - weatherTests.sharedWindRain.wf.x * 4.2) < 0.05 &&
    Math.abs(weatherTests.sharedWindRain.rainUWind[1] - weatherTests.sharedWindRain.wf.z * 4.2) < 0.05 &&
    weatherTests.sharedWindSnow.flakesVisible &&
    weatherTests.sharedWindSnow.snowIntensity > 0.25 &&
    weatherTests.sharedWindSnow.wf.x < 0 &&
    weatherTests.sharedWindSnow.snowUWind[0] < 0 &&
    Math.abs(weatherTests.sharedWindSnow.snowUWind[0] - weatherTests.sharedWindSnow.wf.x * 1.8) < 0.05 &&
    weatherTests.sharedWindSnow.rainIntensity < 0.1 &&
    weatherTests.treeSway.moved,
  JSON.stringify({
    rain: { wf: weatherTests.sharedWindRain.wf, rainUWind: weatherTests.sharedWindRain.rainUWind, targets: weatherTests.sharedWindRain.windTargets },
    snow: { wf: weatherTests.sharedWindSnow.wf, snowUWind: weatherTests.sharedWindSnow.snowUWind },
    treeMoved: weatherTests.treeSway.moved,
  }),
);
check(
  "低能见度 / 高湿静风触发雾效且不遮住整个沙盘",
  weatherTests.fog.visibility <= 0.4 &&
    weatherTests.fog.effFog > 0.75 &&
    weatherTests.fog.density > 0.008 &&
    weatherTests.fog.density <= 0.0281 &&
    weatherTests.fog.groupVisible === true &&
    weatherTests.fog.puffs >= 10,
  JSON.stringify({ vis: weatherTests.fog.visibility, effFog: num(weatherTests.fog.effFog, 2), density: num(weatherTests.fog.density, 4), puffs: weatherTests.fog.puffs }),
);

// ============================================================
// 五、水文、积雪 / 融雪、霜 / 露、材质响应
// ============================================================
const hydroTests = await page.evaluate(async () => {
  const app = window.__app;
  const env = app.environmentManager;
  env.setPaused(true);
  env.setWeatherMode("auto");
  env.setRealDataMode("offline");
  const R = {};

  // 流向不得朝高处
  const grid0 = env.hydrology.grid;
  R.routingNoUphill = grid0.routing.every((r, i) => r.downhill < 0 || grid0.cells[r.downhill].h <= grid0.cells[i].h + 1e-9);
  const anchors = app.sceneManager.getLandscape().getEnvironmentAnchors();
  R.roofAnchors = { count: anchors.roofs.length, area: anchors.roofs[0]?.area ?? 0, eaves: anchors.roofs[0]?.anchors.length ?? 0 };
  R.gridRoofs = grid0.roofs.map((r) => ({ area: r.area, anchors: r.anchorIndices.length }));

  // ---------- 降雨 → 湿润 / 积水 / 径流 ----------
  env.applyScenarioPreset("tianjinSummerNoon");
  env.setWeatherMode("auto");
  env.applyWeatherPreset("rain");
  env.fastForward(900);
  let st = env.getState();
  const rain0 = st.hydrology;
  await new Promise((r) => setTimeout(r, 300));
  st = env.getState();
  const rainFx = env.weatherEffects.getEffect("rain");
  const patched = [...env.surfaces.patchedByOriginal.values()];
  R.rainAfter = {
    ppt: rain0.cumulativePrecipitation,
    wet: rain0.surfaceWetness,
    pond: rain0.pondingDepth,
    pondMax: rain0.pondingMax,
    puddles: rain0.puddleCount,
    runoff: rain0.cumulativeRunoff,
    evap: rain0.cumulativeEvaporation,
    soil: rain0.soilMoisture,
    balance: rain0.balance,
    visualWet: st.surface.visual.wetness,
    surfaceWet: st.surface.surfaces.state.wetness,
  };
  R.rainVisual = {
    dropsVisible: rainFx.drops.visible,
    splashesVisible: rainFx.splashes.visible,
    puddleGroupVisible: rainFx.puddleGroup.visible,
    visiblePuddles: rainFx.puddles.filter((p) => p.mesh.visible).length,
    uIntensity: rainFx.dropUniforms.uIntensity.value,
    puddlesAtBasins: env.hydrology.getPuddleCells().every((p) => p.radius > 0 && Number.isFinite(p.y)),
  };
  R.uniforms = patched.length
    ? {
        count: patched.length,
        wet: patched[0].uniforms.uEnvWet.value,
        snow: patched[0].uniforms.uEnvSnow.value,
        frost: patched[0].uniforms.uEnvFrost.value,
        dew: patched[0].uniforms.uEnvDew.value,
        season: patched[0].uniforms.uEnvSeason.value,
        hasSeasonColor: Boolean(patched[0].uniforms.uEnvSeasonColor),
      }
    : { count: 0 };

  // ---------- 雨停 → 逐渐蒸发（不立即消失） ----------
  env.setWeatherParam("precipitation", 0);
  const pond0 = rain0.pondingDepth;
  const wet0 = rain0.surfaceWetness;
  env.fastForward(10);
  const h10 = env.getState().hydrology;
  env.fastForward(590);
  const h600 = env.getState().hydrology;
  R.afterRain = {
    pond0,
    wet0,
    pond10: h10.pondingDepth,
    wet10: h10.surfaceWetness,
    pond600: h600.pondingDepth,
    wet600: h600.surfaceWetness,
    evapDelta: h600.cumulativeEvaporation - rain0.cumulativeEvaporation,
    balance: h600.balance,
  };
  await new Promise((r) => setTimeout(r, 300));
  const postRainFx = env.weatherEffects.getEffect("rain");
  R.afterRainVisual = {
    dropsVisible: postRainFx.drops.visible,
    splashesVisible: postRainFx.splashes.visible,
    puddlesVisible: postRainFx.puddles.some((p) => p.mesh.visible),
    wetVisual: env.getState().surface.visual.wetness,
  };

  // ---------- 降雪 → 逐渐积雪 ----------
  env.applyScenarioPreset("harbinWinterNight");
  env.setWeatherMode("auto");
  env.applyWeatherPreset("snow");
  env.fastForward(180);
  const snowA = env.getState().hydrology;
  env.fastForward(1800);
  const snowB = env.getState().hydrology;
  await new Promise((r) => setTimeout(r, 300));
  st = env.getState();
  const snowFx = env.weatherEffects.getEffect("snow");
  R.snow = {
    a: { cover: snowA.snowCoverage, swe: snowA.snowWaterEquivalent, wet: snowA.surfaceWetness, balance: snowA.balance },
    b: { cover: snowB.snowCoverage, swe: snowB.snowWaterEquivalent, wet: snowB.surfaceWetness, balance: snowB.balance },
    visualSnow: st.surface.visual.snow,
    surfaceSnow: st.surface.surfaces.state.snow,
    flakesVisible: snowFx.flakes.visible,
    snowIntensity: st.effects.effective.snowIntensity,
    roofSnow: env.hydrology.grid.roofs[0]?.snow ?? 0,
  };

  // ---------- 升温融雪 → 地表水 / 蒸发 / 径流 ----------
  env.setWeatherParam("precipitation", 0);
  env.setWeatherParam("temperature", 8);
  env.setWeatherParam("cloudCover", 20);
  env.setWeatherParam("humidity", 55);
  const wetBeforeMelt = snowB.surfaceWetness;
  env.fastForward(1800);
  const meltMid = env.getState().hydrology;
  env.fastForward(1800);
  const meltEnd = env.getState().hydrology;
  R.melt = {
    sweBefore: snowB.snowWaterEquivalent,
    sweMid: meltMid.snowWaterEquivalent,
    sweEnd: meltEnd.snowWaterEquivalent,
    coverEnd: meltEnd.snowCoverage,
    wetBefore: wetBeforeMelt,
    wetMid: meltMid.surfaceWetness,
    wetAfter: meltEnd.surfaceWetness,
    soilAfter: meltEnd.soilMoisture,
    evap: meltEnd.cumulativeEvaporation,
    runoff: meltEnd.cumulativeRunoff,
    balance: meltEnd.balance,
  };
  await new Promise((r) => setTimeout(r, 300));
  R.meltVisualSnow = env.getState().surface.visual.snow;

  // ---------- 霜冻：夜间低温高湿 → 薄霜（无雪） ----------
  env.applyScenarioPreset("tianjinWinterMorning");
  env.setDateTime("2027-01-15T05:30:00");
  env.applyWeatherPreset("frost");
  env.fastForward(600);
  await new Promise((r) => setTimeout(r, 300));
  st = env.getState();
  const frostCore = { cover: st.hydrology.frostCoverage, snow: st.hydrology.snowCoverage, swe: st.hydrology.snowWaterEquivalent, visualFrost: st.surface.visual.frost, visualSnow: st.surface.visual.snow, balance: st.hydrology.balance };
  env.setWeatherParam("temperature", 8);
  env.setWeatherParam("surfaceTemperature", 12);
  env.setWeatherParam("humidity", 45);
  env.setWeatherParam("cloudCover", 20);
  env.fastForward(1200);
  R.frost = { ...frostCore, warmCover: env.getState().hydrology.frostCoverage };

  // ---------- 凝露：暖地表 + 高湿 → 细微高光 ----------
  env.setWeatherMode("manual");
  env.setDateTime("2027-05-10T05:00:00");
  env.setWeatherParam("temperature", 12);
  env.setWeatherParam("surfaceTemperature", 8.5);
  env.setWeatherParam("humidity", 92);
  env.setWeatherParam("windSpeed", 0.8);
  env.setWeatherParam("cloudCover", 20);
  env.setWeatherParam("precipitation", 0);
  env.setWeatherParam("precipitationType", "auto");
  env.fastForward(600);
  await new Promise((r) => setTimeout(r, 300));
  st = env.getState();
  const dewCore = { dew: st.hydrology.dewCoverage, frost: st.hydrology.frostCoverage, snow: st.hydrology.snowCoverage, visualDew: st.surface.visual.dew, surfaceDew: st.surface.surfaces.state.dew };
  env.setWeatherParam("temperature", 22);
  env.setWeatherParam("surfaceTemperature", 25);
  env.setWeatherParam("humidity", 40);
  env.fastForward(1200);
  R.dew = { ...dewCore, after: env.getState().hydrology.dewCoverage };

  // ---------- 时间跳转 → 按明确规则重置水文 ----------
  env.applyScenarioPreset("tianjinSummerNoon");
  env.setWeatherMode("auto");
  env.applyWeatherPreset("rain");
  env.fastForward(600);
  const beforeJump = env.getState().hydrology;
  env.setDateTime("2027-06-22T15:00:00");
  const afterJump = env.getState().hydrology;
  R.resetJump = {
    beforePond: beforeJump.pondingDepth,
    beforeWet: beforeJump.surfaceWetness,
    afterPond: afterJump.pondingDepth,
    afterWet: afterJump.surfaceWetness,
    reason: afterJump.resetReason,
    ppt: afterJump.cumulativePrecipitation,
    soil: afterJump.soilMoisture,
  };

  // ---------- 植被季节色 ----------
  env.setWeatherMode("auto");
  env.applyScenarioPreset("tianjinSummerNoon");
  const su = env.getState();
  env.setDateTime("2027-10-15T12:00:00");
  const au = env.getState();
  env.setDateTime("2027-01-15T12:00:00");
  const wi = env.getState();
  R.season = {
    summer: su.surface.visual,
    autumn: au.surface.visual,
    winter: wi.surface.visual,
    labels: [su.astronomy.seasonLabel, au.astronomy.seasonLabel, wi.astronomy.seasonLabel],
    leafSeasonal: app.sceneManager.getLandscape().getSurfaceDescriptors().filter((d) => d.environment.seasonal).length,
  };

  // ---------- 原始材质还原 / 重新包装 ----------
  const landscape = app.sceneManager.getLandscape();
  const descriptors = landscape.getSurfaceDescriptors().filter((d) => d.object?.isMesh && d.object.material);
  const wrapped = descriptors.map((d) => d.object.material);
  const beforeStats = env.surfaces.getStats();
  env.surfaces.restore();
  const restored = descriptors.map((d) => d.object.material);
  env.surfaces.attach(landscape);
  const afterStats = env.surfaces.getStats();
  R.restore = {
    wrappedHasUniforms: wrapped.filter((m) => m?.userData?.envUniforms).length,
    restoredHasUniforms: restored.filter((m) => m?.userData?.envUniforms).length,
    changed: restored.some((m, i) => m !== wrapped[i]),
    reattached: descriptors.filter((d) => d.object.material?.userData?.envUniforms).length,
    beforeMeshes: beforeStats.meshes,
    afterMeshes: afterStats.meshes,
  };

  // ---------- 共享材质 + 不同能力 → 独立包装 ----------
  const SR = env.surfaces.constructor;
  const reg = new SR();
  const THREE = app.THREE;
  const sharedMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const m1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedMat);
  const m2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedMat);
  reg.attach({
    getSurfaceDescriptors: () => [
      { object: m1, environment: { wettable: true, snowable: true, frostable: true } },
      { object: m2, environment: { wettable: true, snowable: false, frostable: false } },
    ],
  });
  reg.setSnow(0.8);
  reg.setWetness(0.5);
  R.capIsolation = {
    distinctMaterials: m1.material !== m2.material,
    m1Snow: m1.material.userData.envUniforms.uEnvSnow.value,
    m2Snow: m2.material.userData.envUniforms.uEnvSnow.value,
    m1Wet: m1.material.userData.envUniforms.uEnvWet.value,
    m2Wet: m2.material.userData.envUniforms.uEnvWet.value,
  };
  reg.restore();
  R.capIsolation.restored = m1.material === sharedMat && m2.material === sharedMat;

  env.setWeatherMode("auto");
  env.setPaused(true);
  return R;
});

check(
  "地表径流按最陡下降方向流动（不流向高处），屋顶 / 檐口锚点已注册",
  hydroTests.routingNoUphill &&
    hydroTests.roofAnchors.count >= 1 &&
    hydroTests.roofAnchors.area > 8 &&
    hydroTests.roofAnchors.eaves >= 4 &&
    hydroTests.gridRoofs.length >= 1 &&
    hydroTests.gridRoofs[0].anchors >= 2,
  JSON.stringify({ uphill: !hydroTests.routingNoUphill, roofAnchors: hydroTests.roofAnchors, gridRoofs: hydroTests.gridRoofs }),
);
check(
  "降雨产生湿润、积水与水洼，水量平衡闭合",
  Math.abs(hydroTests.rainAfter.ppt - 3) < 0.02 &&
    hydroTests.rainAfter.wet > 0.9 &&
    hydroTests.rainAfter.pond > 0.05 &&
    hydroTests.rainAfter.pondMax > 0.5 &&
    hydroTests.rainAfter.puddles > 0 &&
    hydroTests.rainAfter.runoff > 0.01 &&
    hydroTests.rainAfter.balance.balanced &&
    Math.abs(hydroTests.rainAfter.balance.imbalance) < 1e-4 &&
    hydroTests.rainAfter.visualWet > 0.8 &&
    hydroTests.rainAfter.surfaceWet > 0.8,
  JSON.stringify({
    ppt: num(hydroTests.rainAfter.ppt, 3),
    wet: num(hydroTests.rainAfter.wet, 2),
    pond: num(hydroTests.rainAfter.pond, 3),
    pondMax: num(hydroTests.rainAfter.pondMax, 2),
    puddles: hydroTests.rainAfter.puddles,
    runoff: num(hydroTests.rainAfter.runoff, 3),
    imbalance: hydroTests.rainAfter.balance.imbalance,
  }),
);
check(
  "雨效粒子 / 飞溅 / 水洼可见，表面材质湿润 uniform 生效",
  hydroTests.rainVisual.dropsVisible &&
    hydroTests.rainVisual.splashesVisible &&
    hydroTests.rainVisual.puddleGroupVisible &&
    hydroTests.rainVisual.visiblePuddles > 0 &&
    hydroTests.rainVisual.uIntensity > 0.5 &&
    hydroTests.rainVisual.puddlesAtBasins &&
    hydroTests.uniforms.count > 30 &&
    hydroTests.uniforms.wet > 0.8 &&
    hydroTests.uniforms.hasSeasonColor,
  JSON.stringify({ ...hydroTests.rainVisual, uniforms: hydroTests.uniforms }),
);
check(
  "雨停后湿润与积水逐渐蒸发，不会立即消失",
  hydroTests.afterRain.wet10 > hydroTests.afterRain.wet0 * 0.7 &&
    hydroTests.afterRain.pond10 > hydroTests.afterRain.pond0 * 0.4 &&
    hydroTests.afterRain.wet600 < hydroTests.afterRain.wet10 &&
    hydroTests.afterRain.pond600 < hydroTests.afterRain.pond10 &&
    hydroTests.afterRain.pond600 > 0 &&
    hydroTests.afterRain.evapDelta > 0.05 &&
    hydroTests.afterRain.balance.balanced &&
    Math.abs(hydroTests.afterRain.balance.imbalance) < 1e-4 &&
    hydroTests.afterRainVisual.dropsVisible === false &&
    hydroTests.afterRainVisual.splashesVisible === false,
  JSON.stringify({
    wet: [num(hydroTests.afterRain.wet0, 2), num(hydroTests.afterRain.wet10, 2), num(hydroTests.afterRain.wet600, 2)],
    pond: [num(hydroTests.afterRain.pond0, 3), num(hydroTests.afterRain.pond10, 3), num(hydroTests.afterRain.pond600, 3)],
    evapDelta: num(hydroTests.afterRain.evapDelta, 3),
    dropsAfterStop: hydroTests.afterRainVisual.dropsVisible,
    puddlesAfterStop: hydroTests.afterRainVisual.puddlesVisible,
  }),
);
check(
  "降雪逐渐形成积雪（非瞬间覆盖），屋顶与地表均有积雪",
  hydroTests.snow.a.cover > 0.01 &&
    hydroTests.snow.a.cover < 0.45 &&
    Math.abs(hydroTests.snow.a.swe - 0.2) < 0.02 &&
    hydroTests.snow.b.cover > 0.9 &&
    hydroTests.snow.b.swe > 1.5 &&
    hydroTests.snow.a.wet < 0.3 &&
    hydroTests.snow.b.wet < 0.3 &&
    hydroTests.snow.visualSnow > 0.8 &&
    hydroTests.snow.surfaceSnow > 0.8 &&
    hydroTests.snow.flakesVisible &&
    hydroTests.snow.snowIntensity > 0.2 &&
    hydroTests.snow.roofSnow > 0.5 &&
    hydroTests.snow.b.balance.balanced &&
    Math.abs(hydroTests.snow.b.balance.imbalance) < 1e-4,
  JSON.stringify({
    early: { cover: num(hydroTests.snow.a.cover, 3), swe: num(hydroTests.snow.a.swe, 3), wet: num(hydroTests.snow.a.wet, 3) },
    late: { cover: num(hydroTests.snow.b.cover, 3), swe: num(hydroTests.snow.b.swe, 3), wet: num(hydroTests.snow.b.wet, 3) },
    visualSnow: num(hydroTests.snow.visualSnow, 2),
    roofSnow: num(hydroTests.snow.roofSnow, 3),
  }),
);
check(
  "融雪产生地表水并进入蒸发 / 径流，水量平衡闭合",
  hydroTests.melt.sweMid < hydroTests.melt.sweBefore &&
    hydroTests.melt.sweEnd < hydroTests.melt.sweBefore * 0.15 &&
    hydroTests.melt.coverEnd < 0.1 &&
    hydroTests.melt.wetAfter > hydroTests.melt.wetBefore + 0.05 &&
    hydroTests.melt.evap > 0 &&
    hydroTests.melt.balance.balanced &&
    Math.abs(hydroTests.melt.balance.imbalance) < 1e-4 &&
    hydroTests.meltVisualSnow < 0.1,
  JSON.stringify({
    swe: [num(hydroTests.melt.sweBefore, 3), num(hydroTests.melt.sweMid, 3), num(hydroTests.melt.sweEnd, 3)],
    wet: [num(hydroTests.melt.wetBefore, 3), num(hydroTests.melt.wetMid, 3), num(hydroTests.melt.wetAfter, 3)],
    evap: num(hydroTests.melt.evap, 3),
    runoff: num(hydroTests.melt.runoff, 3),
    imbalance: hydroTests.melt.balance.imbalance,
  }),
);
check(
  "低温高湿形成薄霜（与积雪视觉区分），升温后消退",
  hydroTests.frost.cover > 0.2 &&
    hydroTests.frost.snow === 0 &&
    hydroTests.frost.swe === 0 &&
    hydroTests.frost.visualFrost > 0.2 &&
    hydroTests.frost.visualSnow < 0.05 &&
    hydroTests.frost.warmCover < hydroTests.frost.cover * 0.25 &&
    hydroTests.frost.balance.balanced,
  JSON.stringify({
    cover: num(hydroTests.frost.cover, 3),
    snow: hydroTests.frost.snow,
    visualFrost: num(hydroTests.frost.visualFrost, 3),
    visualSnow: num(hydroTests.frost.visualSnow, 3),
    warmCover: num(hydroTests.frost.warmCover, 3),
  }),
);
check(
  "暖地表高湿形成凝露（细微高光），干燥升温后消退",
  hydroTests.dew.dew > 0.7 &&
    hydroTests.dew.frost < 0.01 &&
    hydroTests.dew.snow < 0.01 &&
    hydroTests.dew.visualDew > 0.5 &&
    hydroTests.dew.surfaceDew > 0.5 &&
    hydroTests.dew.after < hydroTests.dew.dew * 0.5,
  JSON.stringify({
    dew: num(hydroTests.dew.dew, 3),
    frost: num(hydroTests.dew.frost, 3),
    snow: num(hydroTests.dew.snow, 3),
    visualDew: num(hydroTests.dew.visualDew, 3),
    after: num(hydroTests.dew.after, 3),
  }),
);
check(
  "时间跳转按明确规则重置水文状态",
  hydroTests.resetJump.reason.includes("时间跳转") &&
    hydroTests.resetJump.afterPond === 0 &&
    hydroTests.resetJump.afterWet < 0.1 &&
    hydroTests.resetJump.ppt === 0 &&
    Math.abs(hydroTests.resetJump.soil - 0.32) < 0.01 &&
    hydroTests.resetJump.beforePond > 0,
  JSON.stringify({
    beforePond: num(hydroTests.resetJump.beforePond, 3),
    afterPond: hydroTests.resetJump.afterPond,
    afterWet: num(hydroTests.resetJump.afterWet, 3),
    reason: hydroTests.resetJump.reason,
    soil: num(hydroTests.resetJump.soil, 3),
  }),
);
check(
  "植被随季节改变颜色（夏 / 秋 / 冬）",
  hydroTests.season.labels.join(",") === "夏季,秋季,冬季" &&
    hydroTests.season.autumn.seasonColor !== hydroTests.season.summer.seasonColor &&
    hydroTests.season.winter.seasonColor !== hydroTests.season.summer.seasonColor &&
    hydroTests.season.autumn.season > hydroTests.season.summer.season + 0.3 &&
    hydroTests.season.leafSeasonal >= 4,
  JSON.stringify({
    colors: [hydroTests.season.summer.seasonColor, hydroTests.season.autumn.seasonColor, hydroTests.season.winter.seasonColor],
    seasonUniform: [num(hydroTests.season.summer.season, 3), num(hydroTests.season.autumn.season, 3), num(hydroTests.season.winter.season, 3)],
    leafSeasonal: hydroTests.season.leafSeasonal,
  }),
);
check(
  "表面材质可完整还原并在重新挂载后恢复包装",
  hydroTests.restore.wrappedHasUniforms > 30 &&
    hydroTests.restore.restoredHasUniforms === 0 &&
    hydroTests.restore.changed &&
    hydroTests.restore.reattached === hydroTests.restore.wrappedHasUniforms &&
    hydroTests.restore.beforeMeshes === hydroTests.restore.afterMeshes,
  JSON.stringify(hydroTests.restore),
);
check(
  "共享材质 + 不同能力对象不会产生非预期同步修改",
  hydroTests.capIsolation.distinctMaterials &&
    Math.abs(hydroTests.capIsolation.m1Snow - 0.8) < 1e-6 &&
    hydroTests.capIsolation.m2Snow === 0 &&
    Math.abs(hydroTests.capIsolation.m1Wet - 0.5) < 1e-6 &&
    Math.abs(hydroTests.capIsolation.m2Wet - 0.5) < 1e-6 &&
    hydroTests.capIsolation.restored,
  JSON.stringify(hydroTests.capIsolation),
);

// ============================================================
// 六、景观解耦：动态注册并切换测试小岛
// ============================================================
const switchTests = await page.evaluate(async () => {
  const app = window.__app;
  const env = app.environmentManager;
  const THREE = app.THREE;
  env.setPaused(true);
  env.setWeatherMode("auto");
  env.applyScenarioPreset("tianjinSummerNoon");
  const oldGroup = app.sceneManager.getLandscape().getGroup();
  const oldId = app.sceneManager.getLandscapeId();

  class TestIsland extends app.LandscapeBase {
    build() {
      const geometry = new THREE.BoxGeometry(4, 0.4, 4);
      const material = new THREE.MeshStandardMaterial({ color: 0x8aab7e });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.y = -0.2;
      mesh.userData.environment = { wettable: true, snowable: true, frostable: true, dewable: true, surfaceType: "grass" };
      this.group.add(mesh);
      this._built = true;
      this._bounds = this.computeBounds();
      return this;
    }
    heightAtLocal() {
      return 0;
    }
    surfaceTypeAtLocal() {
      return "grass";
    }
    isInsideTerrainLocal(x, z) {
      return Math.abs(x) <= 2 && Math.abs(z) <= 2;
    }
    getEnvironmentAnchors() {
      return { roofs: [], drainage: [], basins: [{ x: 0, z: 0, radius: 0.6, depth: 0.08 }], lights: [] };
    }
    setInteriorLightLevel() {}
  }

  app.registry.register({ id: "test-island", name: "测试小岛", create: () => new TestIsland() });
  app.switchLandscape("test-island");
  env.setPaused(true);
  await new Promise((r) => setTimeout(r, 350));
  const state1 = env.getState();
  const island = app.sceneManager.getLandscape();
  const bounds = app.sceneManager.getBounds().getSize(new THREE.Vector3());
  const leaf = island.getSurfaceDescriptors()[0];
  const before = {
    id: app.sceneManager.getLandscapeId(),
    oldRemoved: oldGroup.parent === null,
    bounds: bounds.toArray().map((v) => +v.toFixed(2)),
    hydroReset: state1.hydrology.resetReason,
    hydroLand: env.hydrology.grid.landArea,
    hydroCells: env.hydrology.grid.cells.length,
    surfaces: env.surfaces.getStats().meshes,
    wrapped: Boolean(leaf?.object.material.userData?.envUniforms),
    windTargets: env.weatherEffects.getEffect("wind").targets.length,
    rainBounds: env.weatherEffects.bounds.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(2)),
    cameraFit: [app.cameraController.getState().fitWidth, app.cameraController.getState().fitHeight].map((v) => +v.toFixed(2)),
  };
  env.applyWeatherPreset("rain");
  env.fastForward(900);
  const rainSt = env.getState().hydrology;
  const rain = { ppt: rainSt.cumulativePrecipitation, pond: rainSt.pondingDepth, puddles: rainSt.puddleCount, balance: rainSt.balance, surfaceWet: env.surfaces.getState().wetness };
  await new Promise((r) => setTimeout(r, 250));

  app.switchLandscape("cottage");
  env.setPaused(true);
  env.setWeatherMode("auto");
  await new Promise((r) => setTimeout(r, 350));
  const state2 = env.getState();
  const back = {
    id: app.sceneManager.getLandscapeId(),
    oldLandscapeRemoved: island.getGroup().parent === null,
    hydroReset: state2.hydrology.resetReason,
    pond: state2.hydrology.pondingDepth,
    surfaces: env.surfaces.getStats().meshes,
    bounds: app.sceneManager.getBounds().getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(2)),
  };
  return { oldId, before, rain, back };
});
check(
  "动态注册并切换景观后：自动适配粒子范围 / 材质 / 水文网格 / 相机并释放旧景观",
  switchTests.before.id === "test-island" &&
    switchTests.before.oldRemoved &&
    switchTests.before.bounds[0] === 4 &&
    switchTests.before.hydroLand > 15 &&
    switchTests.before.hydroLand < 16.1 &&
    switchTests.before.surfaces === 1 &&
    switchTests.before.wrapped &&
    switchTests.before.windTargets === 0 &&
    switchTests.before.rainBounds[0] === 4 &&
    switchTests.before.hydroReset === "景观切换",
  JSON.stringify(switchTests.before),
);
check(
  "切换后的景观可直接复用雨 / 水文 / 风场系统，切回原景观自动重建",
  Math.abs(switchTests.rain.ppt - 3) < 0.02 &&
    switchTests.rain.balance.balanced &&
    Math.abs(switchTests.rain.balance.imbalance) < 1e-4 &&
    switchTests.rain.surfaceWet > 0.5 &&
    switchTests.back.id === "cottage" &&
    switchTests.back.oldLandscapeRemoved &&
    switchTests.back.hydroReset === "景观切换" &&
    switchTests.back.pond === 0 &&
    switchTests.back.surfaces > 50,
  JSON.stringify({ rain: { ppt: num(switchTests.rain.ppt, 2), pond: num(switchTests.rain.pond, 3), balance: switchTests.rain.balance }, back: switchTests.back }),
);
check("主页面无控制台错误", errors.length === 0, errors.slice(0, 4).join(" | "));

// ============================================================
// 七、移动端与 ?ui=0
// ============================================================
const mobile = await openPage({ viewport: { width: 390, height: 844 } });
await mobile.page.evaluate(() => {
  const app = window.__app;
  app.cameraController.setAutoOrbit(false);
  app.cameraController.reset(false);
});
await mobile.page.waitForTimeout(300);
const mobileClosed = await measureFit(mobile.page);
const mobileClosedState = await mobile.page.evaluate(() => ({
  open: document.getElementById("environment-panel").classList.contains("is-open"),
  compassVisible: !document.getElementById("compass").hidden && document.getElementById("compass").getBoundingClientRect().width > 40,
  dashboardVisible: document.getElementById("dashboard").children.length > 0 && getComputedStyle(document.getElementById("dashboard")).display !== "none",
}));
check(
  "移动端默认收起面板且沙盘完整入画，指南针与仪表盘可见",
  !mobileClosedState.open && fitsInSafe(mobileClosed, 6) && mobileClosedState.compassVisible && mobileClosedState.dashboardVisible,
  JSON.stringify({ fit: fitReport(mobileClosed), ...mobileClosedState }),
);
await mobile.page.click('[data-action="toggle-panel"]');
await mobile.page.waitForTimeout(350);
const mobileFit = await measureFit(mobile.page);
const mobileOpen = await mobile.page.evaluate(() => ({
  open: document.getElementById("environment-panel").classList.contains("is-open"),
  overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
  compassDisplay: getComputedStyle(document.getElementById("compass")).display,
  dashboardDisplay: getComputedStyle(document.getElementById("dashboard")).display,
}));
check(
  "移动端展开面板：沙盘避让入画、无横向滚动、悬浮图层让位不遮挡",
  mobileOpen.open && fitsInSafe(mobileFit, 6) && !mobileOpen.overflowX && mobileOpen.compassDisplay === "none" && mobileOpen.dashboardDisplay === "none",
  JSON.stringify({ fit: fitReport(mobileFit), ...mobileOpen }),
);
await shot(mobile.page, "08-mobile-panel.png");
check("移动端无控制台错误", mobile.errors.length === 0, mobile.errors.slice(0, 3).join(" | "));

const clean = await openPage({ viewport: { width: 1440, height: 900 }, query: "?ui=0" });
await clean.page.evaluate(() => {
  const app = window.__app;
  app.cameraController.setAutoOrbit(false);
  app.cameraController.reset(false);
  const env = app.environmentManager;
  env.setPaused(true);
  env.applyScenarioPreset("tianjinSummerNoon");
  env.applyWeatherPreset("clear");
  env.fastForward(5);
});
await clean.page.waitForTimeout(300);
const cleanState = await clean.page.evaluate(() => ({
  hidden: document.body.classList.contains("ui-hidden"),
  panelOpen: document.getElementById("environment-panel").classList.contains("is-open"),
  compassDisplay: getComputedStyle(document.getElementById("compass")).display,
  dashboardDisplay: getComputedStyle(document.getElementById("dashboard")).display,
  insets: window.__app.cameraController.getState().insets,
}));
check(
  "?ui=0 隐藏全部界面并让沙盘使用整幅视口",
  cleanState.hidden &&
    !cleanState.panelOpen &&
    cleanState.compassDisplay === "none" &&
    cleanState.dashboardDisplay === "none" &&
    cleanState.insets.right === 0 &&
    cleanState.insets.bottom === 0,
  JSON.stringify(cleanState),
);
await shot(clean.page, "09-clean-summer-noon.png");
check("干净截图页无控制台错误", clean.errors.length === 0, clean.errors.slice(0, 3).join(" | "));

// ============================================================
// 八、核心场景截图
// ============================================================
const extraShots = [
  ["10-tianjin-summer-rain.png", "tianjinSummerNoon", "rain", 900],
  ["11-harbin-snow-night.png", "harbinWinterNight", "snow", 2100],
  ["12-harbin-snow-noon.png", "harbinWinterNight", "snow", 1800, "2027-01-15T12:00:00"],
  ["13-tokyo-equinox-dusk.png", "tokyoEquinoxSunset", "clear", 2],
  ["14-sydney-summer-morning.png", "sydneyJanuaryMorning", "clear", 2],
  ["15-tianjin-winter-frost-dawn.png", "tianjinWinterMorning", "frost", 600, "2027-01-15T05:30:00"],
  ["16-tianjin-morning-fog.png", "tianjinWinterMorning", "fog", 30, "2027-01-15T08:00:00"],
  ["17-lhasa-autumn-dusk.png", "lhasaAutumnDusk", "clear", 2],
];
await clean.page.evaluate(() => window.__app.gui?.setVisible(false));
for (const [name, scenario, preset, ff, dateTime] of extraShots) {
  await clean.page.evaluate(
    ({ scenario, preset, ff, dateTime }) => {
      const env = window.__app.environmentManager;
      env.setPaused(true);
      env.setWeatherMode("auto");
      env.setRealDataMode("offline");
      env.applyScenarioPreset(scenario);
      if (dateTime) env.setDateTime(dateTime);
      env.applyWeatherPreset(preset);
      env.fastForward(ff);
      env.setPaused(true);
    },
    { scenario, preset, ff, dateTime },
  );
  await shot(clean.page, name);
}

// ============================================================
// 九、悬浮 UI 无重叠回归（窄屏 / 矮屏）
// ============================================================
const compact = await openPage({ viewport: { width: 469, height: 692 }, deviceScaleFactor: 2 });
await compact.page.waitForTimeout(250);
const compactOverlays = await measureOverlays(compact.page);
const compactFit = await measureFit(compact.page);
await shot(compact.page, "18-layout-compact-469x692.png");

const shortDesk = await openPage({ viewport: { width: 900, height: 700 } });
await shortDesk.page.waitForTimeout(250);
const shortOverlays = await measureOverlays(shortDesk.page);
const shortFit = await measureFit(shortDesk.page);
await shot(shortDesk.page, "19-layout-desktop-900x700.png");
const centeredInSafe = (fit, tolerance = 24) => {
  const cx = (fit.px.left + fit.px.right) / 2;
  const cy = (fit.px.top + fit.px.bottom) / 2;
  return (
    Math.abs(cx - (fit.safe.left + fit.safe.right) / 2) < tolerance &&
    Math.abs(cy - (fit.safe.top + fit.safe.bottom) / 2) < tolerance
  );
};

check(
  "悬浮 UI 无重叠：品牌 / 仪表盘 / 指南针 / 提示 / 面板在窄屏与矮屏下互不遮挡",
  compactOverlays.overlaps.length === 0 &&
    compactOverlays.boxes.brand?.visible &&
    compactOverlays.boxes.dashboard?.visible &&
    compactOverlays.boxes.compass?.visible &&
    compactOverlays.gapBrandDashboard >= 6 &&
    shortOverlays.overlaps.length === 0 &&
    shortOverlays.boxes.brand?.visible &&
    shortOverlays.boxes.dashboard?.visible &&
    shortOverlays.boxes.compass?.visible &&
    shortOverlays.boxes.panel?.visible &&
    shortOverlays.boxes.hint?.visible === false,
  JSON.stringify({
    compact: { overlaps: compactOverlays.overlaps, gapBrandDashboard: compactOverlays.gapBrandDashboard, boxes: compactOverlays.boxes },
    shortDesktop: { overlaps: shortOverlays.overlaps, hintVisible: shortOverlays.boxes.hint?.visible, boxes: shortOverlays.boxes },
  }),
);
check(
  "窄屏与矮屏下沙盘居中于无遮挡安全区、不被仪表盘 / 指南针 / 面板覆盖",
  fitsInSafe(compactFit, 6) &&
    centeredInSafe(compactFit) &&
    fitsInSafe(shortFit, 6) &&
    centeredInSafe(shortFit),
  JSON.stringify({ compact: fitReport(compactFit), shortDesktop: fitReport(shortFit) }),
);
check(
  "窄屏 / 矮屏页面无控制台错误",
  compact.errors.length === 0 && shortDesk.errors.length === 0,
  [...compact.errors, ...shortDesk.errors].slice(0, 3).join(" | "),
);

// ============================================================
// 汇总
// ============================================================
await compact.page.close();
await shortDesk.page.close();
await mobile.page.close();
await clean.page.close();
await page.close();
await browser.close();

const passed = Object.values(results.checks).filter((c) => c.ok).length;
const total = Object.values(results.checks).length;
results.summary = { total, passed, failed: total - passed };
fs.writeFileSync(path.join(outDir, "results.json"), JSON.stringify(results, null, 2));

console.log(`\n${passed}/${total} checks passed; screenshots: ${results.screenshots.length}; out: ${outDir}`);
if (failures.length) {
  console.error(`\n${failures.length} FAILED:`);
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
