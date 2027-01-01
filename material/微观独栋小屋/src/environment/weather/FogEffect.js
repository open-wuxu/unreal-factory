import * as THREE from "three";
import { createRandom } from "../../utils/random.js";
import { WeatherEffect } from "./WeatherEffect.js";

const MIST_COUNT = 14;
const MAX_FOG_DENSITY = 0.028;

const damp = (current, target, lambda, dt) => target + (current - target) * Math.exp(-lambda * dt);

function createMistTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,255,255,0.85)");
  gradient.addColorStop(0.45, "rgba(255,255,255,0.38)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * 雾效果：
 * - 通过 scene.fog 提供轻微的整体能见度衰减（密度封顶，避免遮住整个微缩模型）；
 * - 在景观范围内生成低位薄雾精灵（半透明柔边贴图，程序化生成），随共享风场缓慢漂移；
 * - 强度由 WeatherEffects 根据能见度、湿度、露点差与风速计算。
 */
export class FogEffect extends WeatherEffect {
  constructor() {
    super("fog");
    this.group = null;
    this.texture = null;
    this.material = null;
    this.sprites = [];
    this.puffs = [];
    this.region = { minX: -5, maxX: 5, minZ: -5, maxZ: 5, y: 0.4, size: 4 };
    this.density = 0;
    this.idle = true;
    this._tint = new THREE.Color();
    this._white = new THREE.Color(0xffffff);
    this._rng = createRandom(509);
  }

  init(context) {
    super.init(context);
    this.group = new THREE.Group();
    this.group.name = "fog-mist";
    this.group.visible = false;

    this.texture = createMistTexture();
    this.material = new THREE.SpriteMaterial({
      map: this.texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      color: 0xe8edf0,
      toneMapped: false,
      fog: false,
    });

    for (let i = 0; i < MIST_COUNT; i++) {
      const sprite = new THREE.Sprite(this.material);
      sprite.name = `fog-puff-${i}`;
      sprite.renderOrder = 7;
      this.group.add(sprite);
      this.sprites.push(sprite);
    }
    context.root.add(this.group);
    this.onLandscapeChanged();
    return this;
  }

  onLandscapeChanged() {
    const context = this.context;
    if (!context?.bounds || !context?.ground) return;
    const bounds = context.bounds;
    const ground = context.ground;
    const sizeX = bounds.max.x - bounds.min.x;
    const sizeZ = bounds.max.z - bounds.min.z;
    const rng = createRandom(509);
    const minX = bounds.min.x + sizeX * 0.14;
    const maxX = bounds.max.x - sizeX * 0.14;
    const minZ = bounds.min.z + sizeZ * 0.14;
    const maxZ = bounds.max.z - sizeZ * 0.14;
    const baseY = ground.y + 0.35;
    const minDim = Math.min(sizeX, sizeZ);
    this.region = { minX, maxX, minZ, maxZ, y: baseY, size: minDim };
    this.puffs = [];
    for (let i = 0; i < MIST_COUNT; i++) {
      this.puffs.push({
        baseX: rng.range(minX, maxX),
        baseZ: rng.range(minZ, maxZ),
        baseY: baseY + rng.range(0.05, 1.15),
        scale: minDim * rng.range(0.22, 0.42),
        phase: rng.range(0, Math.PI * 2),
        speed: rng.range(0.6, 1.4),
      });
    }
    this.idle = true;
  }

  _wrap(value, min, max) {
    const span = Math.max(max - min, 0.001);
    return ((((value - min) % span) + span) % span) + min;
  }

  update(dt, context = this.context) {
    this.context = context;
    const scene = context.scene;
    const eff = context.weather;
    const intensity = this.enabled
      ? THREE.MathUtils.clamp(eff.fogIntensity ?? 0, 0, 1) * (eff.enabled === false ? 0 : 1)
      : 0;

    if (scene.fog) {
      if (scene.background?.isColor) scene.fog.color.copy(scene.background);
      const targetDensity = intensity * MAX_FOG_DENSITY;
      this.density = damp(this.density, targetDensity, 1.8, dt || 0.016);
      scene.fog.density = this.density;
    }

    if (!this.group) return;
    if (intensity <= 0.008) {
      if (!this.idle) {
        this.idle = true;
        this.group.visible = false;
      }
      return;
    }
    this.idle = false;
    this.group.visible = true;

    this._tint.set(0xffffff);
    if (scene.background?.isColor) this._tint.copy(scene.background).lerp(this._white, 0.5);
    this.material.color.copy(this._tint);
    this.material.opacity = Math.min(0.42, 0.06 + 0.34 * intensity);

    const wind = context.windField;
    const time = context.time;
    const r = this.region;
    const windScale = 0.55;
    for (let i = 0; i < this.sprites.length; i++) {
      const sprite = this.sprites[i];
      const puff = this.puffs[i];
      if (!puff) continue;
      const drift = time * puff.speed * 0.22;
      const x = this._wrap(puff.baseX + wind.x * drift * windScale * 2.2, r.minX, r.maxX);
      const z = this._wrap(puff.baseZ + wind.z * drift * windScale * 2.2, r.minZ, r.maxZ);
      const y = puff.baseY + Math.sin(time * 0.35 * puff.speed + puff.phase) * 0.07;
      sprite.position.set(x, y, z);
      const scale = puff.scale * (0.92 + 0.12 * Math.sin(time * 0.27 + puff.phase));
      sprite.scale.set(scale * 1.35, scale * 0.72, 1);
    }
  }

  setParams() {}

  disable() {
    this.enabled = false;
    if (this.group) this.group.visible = false;
    this.idle = true;
    if (this.context?.scene?.fog) this.context.scene.fog.density = 0;
  }

  enable() {
    this.enabled = true;
  }

  dispose() {
    if (this.group) {
      this.group.removeFromParent();
      this.group.clear();
      this.group = null;
    }
    this.material?.dispose();
    this.texture?.dispose();
    this.sprites = [];
    this.puffs = [];
  }
}
