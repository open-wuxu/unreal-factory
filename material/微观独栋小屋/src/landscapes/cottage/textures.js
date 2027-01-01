import * as THREE from "three";

/**
 * 独栋小屋景观的轻量级程序化纹理（Canvas 逐像素生成，固定种子，可无缝平铺）。
 * 全部为接近白色的灰度细节贴图，由材质颜色着色：只提供木纹、灰泥、石材、瓦面、
 * 泥土、树皮与地表颗粒等微弱明暗变化，避免塑料感，同时保持 Low Poly 微缩风格。
 * 不依赖任何外部图片资源，每次构建景观时生成一份，随景观一起释放。
 */

const SIZE = 128;

function hash2(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 144665);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** 可平铺的周期值噪声：x、y 以 [0, period) 为周期。 */
function periodicNoise(x, y, periodX, periodY, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % periodX) + periodX) % periodX;
  const x1 = (x0 + 1) % periodX;
  const y0 = ((iy % periodY) + periodY) % periodY;
  const y1 = (y0 + 1) % periodY;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(u, v, periodX, periodY, seed, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = periodX;
  let py = periodY;
  for (let o = 0; o < octaves; o++) {
    sum += amp * periodicNoise(u * px, v * py, px, py, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function createTexture(shade) {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(SIZE, SIZE);
  const data = image.data;

  for (let y = 0; y < SIZE; y++) {
    const v = (y + 0.5) / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const u = (x + 0.5) / SIZE;
      const rgb = shade(u, v, x, y);
      const idx = (y * SIZE + x) * 4;
      data[idx] = Math.round(clamp01(rgb[0]) * 255);
      data[idx + 1] = Math.round(clamp01(rgb[1]) * 255);
      data[idx + 2] = Math.round(clamp01(rgb[2]) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

const near = (lum, warm = 0.008) => [lum + warm, lum, lum - warm];

/** 木纹：沿 U 方向的细长纹理 + 少量木节，接近白色，由材质色着色。 */
function woodGrain(u, v) {
  const warp = fbm(u, v, 2, 4, 11, 2) * 0.22;
  const lines = periodicNoise(u * 2 + warp * 2, v * 18, 4, 18, 23);
  const fine = periodicNoise(u * 4, v * 46 + warp * 8, 4, 46, 37);
  const streak = smoothstep(0.55, 0.82, lines) * 0.075 + smoothstep(0.62, 0.86, fine) * 0.04;
  const mottle = (fbm(u, v, 3, 3, 41, 2) - 0.5) * 0.05;
  // 两个木节（平铺时周期性重复，尺度很小，不抢眼）
  const kx = (u - 0.27) * 4;
  const ky = (v - 0.62) * 2;
  const knot = Math.exp(-(kx * kx + ky * ky) * 1.6) * 0.08 * (0.6 + 0.4 * Math.sin(Math.hypot(kx, ky) * 16));
  const lum = 0.975 - streak + mottle - knot;
  return near(lum, 0.012);
}

/** 灰泥墙面：大块柔和斑驳 + 细小颗粒。 */
function plaster(u, v) {
  const blot = (fbm(u, v, 3, 3, 53, 3) - 0.5) * 0.075;
  const grain = (hash2(Math.floor(u * SIZE), Math.floor(v * SIZE), 59) - 0.5) * 0.03;
  const speck = smoothstep(0.9, 0.98, fbm(u, v, 12, 12, 61, 2)) * 0.035;
  return near(0.985 + blot + grain - speck, 0.006);
}

/** 石材：细碎斑点 + 淡纹理。 */
function stone(u, v, x, y) {
  const mottle = (fbm(u, v, 4, 4, 71, 3) - 0.5) * 0.12;
  const speck = (hash2(x, y, 73) - 0.5) * 0.07;
  const fleck = hash2(Math.floor(x / 2), Math.floor(y / 2), 79);
  const dark = fleck > 0.93 ? 0.09 : fleck < 0.04 ? -0.09 : 0;
  const vein = smoothstep(0.48, 0.52, fbm(u, v, 6, 2, 83, 2)) * 0.045;
  return near(0.94 + mottle + speck + dark - vein, 0.006);
}

/** 屋面木瓦：沿 U 方向的细木纹 + 轻微风化斑驳。 */
function roofGrain(u, v) {
  const lines = periodicNoise(u * 2, v * 16, 4, 16, 97);
  const fine = periodicNoise(u * 4, v * 40, 4, 40, 101);
  const streak = smoothstep(0.56, 0.84, lines) * 0.08 + smoothstep(0.64, 0.88, fine) * 0.04;
  const weather = (fbm(u, v, 3, 3, 103, 2) - 0.5) * 0.07;
  return near(0.955 - streak + weather, 0.01);
}

/** 泥土：颗粒与团块。 */
function soil(u, v, x, y) {
  const clump = (fbm(u, v, 5, 5, 109, 3) - 0.5) * 0.18;
  const grain = (hash2(x, y, 113) - 0.5) * 0.12;
  const pebble = smoothstep(0.93, 0.99, hash2(Math.floor(x / 2), Math.floor(y / 2), 127)) * 0.1;
  return near(0.9 + clump + grain + pebble, 0.01);
}

/** 树皮：沿 V 方向的纵向沟槽。 */
function bark(u, v) {
  const groove = periodicNoise(u * 12 + fbm(u, v, 3, 2, 131, 2) * 1.6, v * 2, 12, 2, 137);
  const fine = periodicNoise(u * 30, v * 6, 30, 6, 139);
  const dark = smoothstep(0.5, 0.86, groove) * 0.24 + smoothstep(0.6, 0.9, fine) * 0.09;
  const mottle = (fbm(u, v, 2, 4, 149, 2) - 0.5) * 0.08;
  return near(0.9 - dark + mottle, 0.012);
}

/** 草地与地层的细颗粒贴图（配合顶点色使用）。 */
function ground(u, v, x, y) {
  const mottle = (fbm(u, v, 6, 6, 151, 3) - 0.5) * 0.09;
  const grain = (hash2(x, y, 157) - 0.5) * 0.055;
  return near(0.965 + mottle + grain, 0.004);
}

/** 生成整套程序化纹理（每次调用新实例，随景观释放）。 */
export function createTextures() {
  return {
    wood: createTexture(woodGrain),
    plaster: createTexture(plaster),
    stone: createTexture(stone),
    roof: createTexture(roofGrain),
    soil: createTexture(soil),
    bark: createTexture(bark),
    ground: createTexture(ground),
  };
}
