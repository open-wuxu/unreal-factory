#!/usr/bin/env node
/**
 * 浏览器冒烟检查与关键帧截图。
 *
 *   npm run dev -- --port 5188 --strictPort
 *   node scripts/verify-scene.mjs --url http://127.0.0.1:5188/ --out deliverables/checks
 *
 * 可选：--file ../../../微观独栋小屋.html  直接验证单文件 HTML（file://）。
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

let targetUrl;
if (args.file) {
  const filePath = path.resolve(args.file);
  if (!fs.existsSync(filePath)) throw new Error(`单文件不存在：${filePath}`);
  targetUrl = `file://${filePath}`;
} else {
  targetUrl = args.url ?? "http://127.0.0.1:5173/";
  await waitForServer(targetUrl);
}

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--ignore-gpu-blocklist", "--enable-gpu-rasterization"],
});

const results = { url: targetUrl, checks: {}, screenshots: [] };
const failures = [];
const check = (name, ok, detail = "") => {
  results.checks[name] = { ok: Boolean(ok), detail };
  if (!ok) failures.push(`${name}: ${detail}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

async function openPage(viewport, deviceScaleFactor = 1) {
  const page = await browser.newPage({ viewport, deviceScaleFactor });
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  await page.goto(targetUrl, { waitUntil: "load", timeout: 120000 });
  await page.waitForFunction(() => Boolean(window.__cottage), null, { timeout: 120000 });
  await page.waitForTimeout(700);
  return { page, errors };
}

// ---------- 桌面视角 ----------
const { page, errors } = await openPage({ width: 1600, height: 1000 }, 1);
await page.evaluate(() => {
  const app = window.__cottage;
  app.setAutoOrbit(false);
  app.setView(45, 54.7356, 1);
});
await page.waitForTimeout(350);

// 渲染统计 + 沙盘关键角点的屏幕投影（用相机矩阵手动投影，避免页面内额外依赖）
const projection = await page.evaluate(() => {
  const app = window.__cottage;
  const { camera, renderer } = app;
  app.renderer.info.autoReset = false;
  app.renderer.info.reset();
  renderer.render(app.scene, camera);
  const render = { ...renderer.info.render };
  const memory = { ...renderer.info.memory };
  renderer.info.autoReset = true;

  const corners = [];
  for (const x of [-6, 6]) for (const z of [-6, 6]) for (const y of [-1.3, 0]) corners.push([x, y, z]);
  corners.push([3.72, 4.65, -3.08], [-0.5, 3.4, -2.0], [4.85, 0.6, 4.7]);
  const v = { x: 0, y: 0, z: 0 };
  const project = (p) => {
    // 手动投影：相机矩阵更新后，用 camera 的投影矩阵即可（通过 THREE 内部 API 暴露的 Vector3 不引依赖）
    const e = camera.matrixWorldInverse.elements;
    const p3 = camera.projectionMatrix.elements;
    const x = p[0], y = p[1], z = p[2];
    const vx = e[0] * x + e[4] * y + e[8] * z + e[12];
    const vy = e[1] * x + e[5] * y + e[9] * z + e[13];
    const vz = e[2] * x + e[6] * y + e[10] * z + e[14];
    const cx = p3[0] * vx + p3[4] * vy + p3[8] * vz + p3[12];
    const cy = p3[1] * vx + p3[5] * vy + p3[9] * vz + p3[13];
    return [cx, cy];
  };
  const ndc = corners.map(project);
  const xs = ndc.map((p) => p[0]);
  const ys = ndc.map((p) => p[1]);
  return {
    render,
    memory,
    bounds: { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) },
    camera: { zoom: camera.zoom, position: camera.position.toArray(), left: camera.left, right: camera.right, top: camera.top, bottom: camera.bottom },
  };
});

console.log("render:", projection.render);
check("低面数渲染", projection.render.triangles < 60000, `triangles=${projection.render.triangles}, calls=${projection.render.calls}`);
check(
  "默认视角完整入画",
  projection.bounds.minX > -0.97 && projection.bounds.maxX < 0.97 && projection.bounds.minY > -0.97 && projection.bounds.maxY < 0.97,
  JSON.stringify(projection.bounds, (k, v) => (typeof v === "number" ? Number(v.toFixed(3)) : v)),
);

await page.screenshot({ path: path.join(outDir, "01-default.png") });
results.screenshots.push("01-default.png");

const views = [
  { name: "02-az135.png", az: 135, polar: 54.7356, zoom: 1 },
  { name: "03-az225.png", az: 225, polar: 54.7356, zoom: 1 },
  { name: "04-az315.png", az: 315, polar: 54.7356, zoom: 1 },
  { name: "05-close-front.png", az: 45, polar: 60, zoom: 2.1 },
  { name: "06-close-east.png", az: 100, polar: 58, zoom: 2.2 },
  { name: "07-top.png", az: 45, polar: 30, zoom: 1 },
];
for (const v of views) {
  await page.evaluate(({ az, polar, zoom }) => window.__cottage.setView(az, polar, zoom), v);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(outDir, v.name) });
  results.screenshots.push(v.name);
}

// ---------- 交互 ----------
await page.evaluate(() => {
  window.__cottage.setAutoOrbit(true);
  window.__cottage.setView(45, 54.7356, 1);
  window.__cottage.setAutoOrbit(true);
});
await page.waitForTimeout(200);
const orbitBefore = await page.evaluate(() => ({ auto: window.__cottage.controls.autoRotate, pressed: document.querySelector('[data-action="toggle-orbit"]').getAttribute("aria-pressed") }));
await page.click('[data-action="toggle-orbit"]');
const orbitAfter = await page.evaluate(() => ({ auto: window.__cottage.controls.autoRotate, pressed: document.querySelector('[data-action="toggle-orbit"]').getAttribute("aria-pressed") }));
check(
  "自动环绕开关",
  orbitBefore.auto && orbitBefore.pressed === "true" && !orbitAfter.auto && orbitAfter.pressed === "false",
  `before=${JSON.stringify(orbitBefore)} after=${JSON.stringify(orbitAfter)}`,
);
await page.keyboard.press("Space");
const orbitKey = await page.evaluate(() => ({ auto: window.__cottage.controls.autoRotate, pressed: document.querySelector('[data-action="toggle-orbit"]').getAttribute("aria-pressed") }));
check("空格切换自动环绕", orbitKey.auto && orbitKey.pressed === "true", JSON.stringify(orbitKey));

// 自动环绕确实在缓慢转动
const orbitAzBefore = await page.evaluate(() => {
  const { camera, controls } = window.__cottage;
  return Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
});
await page.waitForTimeout(1600);
const orbitAzAfter = await page.evaluate(() => {
  const { camera, controls } = window.__cottage;
  return Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
});
check(
  "自动环绕缓慢转动",
  Math.abs(orbitAzAfter - orbitAzBefore) > 0.02 && Math.abs(orbitAzAfter - orbitAzBefore) < 0.35,
  `Δaz=${(orbitAzAfter - orbitAzBefore).toFixed(3)} rad / 1.6 s`,
);

// 暂停自动环绕后拖拽旋转
await page.evaluate(() => window.__cottage.setView(45, 54.7356, 1));
const azBefore = await page.evaluate(() => {
  const { camera, controls } = window.__cottage;
  const target = controls.target;
  return Math.atan2(camera.position.x - target.x, camera.position.z - target.z);
});
await page.mouse.move(800, 500);
await page.mouse.down();
await page.mouse.move(950, 480, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(350);
const azAfter = await page.evaluate(() => {
  const { camera, controls } = window.__cottage;
  const target = controls.target;
  return Math.atan2(camera.position.x - target.x, camera.position.z - target.z);
});
check("鼠标拖拽旋转", Math.abs(azAfter - azBefore) > 0.15, `Δaz=${(azAfter - azBefore).toFixed(3)} rad`);

// 滚轮缩放
const zoomBefore = await page.evaluate(() => window.__cottage.camera.zoom);
await page.mouse.move(800, 500);
await page.mouse.wheel(0, -600);
await page.waitForTimeout(450);
const zoomAfter = await page.evaluate(() => window.__cottage.camera.zoom);
check("滚轮缩放", zoomAfter > zoomBefore + 0.1, `zoom ${zoomBefore.toFixed(2)} → ${zoomAfter.toFixed(2)}`);

// 点击「重置视角」按钮
await page.click('[data-action="reset"]');
await page.waitForTimeout(1200);
const resetBtn = await page.evaluate(() => ({ zoom: window.__cottage.camera.zoom }));
check("重置按钮回到完整视角", Math.abs(resetBtn.zoom - 1) < 0.02, `zoom=${resetBtn.zoom.toFixed(2)}`);

// 缩放下限：滚轮向外不会把沙盘缩出画面
await page.mouse.move(800, 500);
await page.mouse.wheel(0, 900);
await page.waitForTimeout(450);
const zoomOut = await page.evaluate(() => window.__cottage.camera.zoom);
check("缩放下限保持完整入画", zoomOut >= 0.999, `zoom=${zoomOut.toFixed(2)}`);

// 双击复位
await page.evaluate(() => window.__cottage.setView(120, 54.7356, 1.8));
await page.mouse.dblclick(800, 500);
await page.waitForTimeout(1200);
const resetState = await page.evaluate(() => {
  const { camera, controls } = window.__cottage;
  const target = controls.target;
  const az = Math.atan2(camera.position.x - target.x, camera.position.z - target.z);
  return { zoom: camera.zoom, az: az * (180 / Math.PI) };
});
check(
  "双击复位视角",
  Math.abs(resetState.zoom - 1) < 0.02 && Math.abs(((resetState.az - 45 + 540) % 360) - 180) < 3,
  `zoom=${resetState.zoom.toFixed(2)} az=${resetState.az.toFixed(1)}°`,
);

check("无控制台错误", errors.length === 0, errors.join(" | ") || "none");
results.info = projection;
results.consoleErrors = errors;

// ---------- 多视口适配 ----------
for (const [name, viewport] of [
  ["desktop-1920", { width: 1920, height: 1080 }],
  ["tablet-1024", { width: 1024, height: 768 }],
  ["mobile-390", { width: 390, height: 844 }],
]) {
  const { page: p, errors: errs } = await openPage(viewport, 1);
  const fit = await p.evaluate(() => {
    const app = window.__cottage;
    app.setAutoOrbit(false);
    app.setView(45, 54.7356, 1);
    const corners = [];
    for (const x of [-6, 6]) for (const z of [-6, 6]) for (const y of [-1.3, 0]) corners.push([x, y, z]);
    corners.push([3.72, 4.65, -3.08], [4.85, 0.6, 4.7]);
    const cam = app.camera;
    cam.updateMatrixWorld();
    const ndc = corners.map((p) => {
      const e = cam.matrixWorldInverse.elements;
      const pp = cam.projectionMatrix.elements;
      const vx = e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12];
      const vy = e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13];
      const vz = e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14];
      return [pp[0] * vx + pp[4] * vy + pp[8] * vz + pp[12], pp[1] * vx + pp[5] * vy + pp[9] * vz + pp[13]];
    });
    const xs = ndc.map((q) => q[0]);
    const ys = ndc.map((q) => q[1]);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  });
  const ok = fit.minX > -0.98 && fit.maxX < 0.98 && fit.minY > -0.98 && fit.maxY < 0.98;
  check(`视口适配 ${name}`, ok, JSON.stringify(fit, (k, v) => (typeof v === "number" ? Number(v.toFixed(3)) : v)));
  await p.screenshot({ path: path.join(outDir, `viewport-${name}.png`) });
  if (errs.length) check(`视口无错误 ${name}`, false, errs.join(" | "));
  await p.close();
}

await page.close();
await browser.close();

fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(results, null, 2));
if (failures.length) {
  console.error(`\n${failures.length} 项检查失败`);
  process.exit(1);
}
console.log(`\n全部检查通过，截图输出到 ${outDir}`);
