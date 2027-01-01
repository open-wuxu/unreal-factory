import * as THREE from "three";
import { createRandom } from "../../utils/random.js";
import { WeatherEffect } from "./WeatherEffect.js";

const DROP_COUNT = 800;
const SPLASH_COUNT = 26;

const RAIN_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform float uOpacity;
uniform float uSpeed;
uniform float uLength;
uniform vec2 uWind;
uniform vec3 uMin;
uniform vec3 uMax;
attribute float aEnd;
attribute float aOrder;
attribute float aSpeed;
varying float vAlpha;

void main() {
  if ( aOrder > uIntensity ) {
    vAlpha = 0.0;
    gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
    return;
  }
  float height = uMax.y - uMin.y;
  float speed = uSpeed * ( 0.78 + 0.44 * aSpeed );
  float fall = mod( position.z * height + uTime * speed, height );
  float y = uMax.y - fall;
  float fallTime = fall / speed;
  vec2 span = uMax.xz - uMin.xz;
  vec2 xz = uMin.xz + position.xy * span + uWind * fallTime;
  xz = mod( xz - uMin.xz, span ) + uMin.xz;
  vec3 vel = normalize( vec3( uWind.x, -speed, uWind.y ) );
  vec3 head = vec3( xz.x, y, xz.y );
  vec3 pos = head - vel * ( uLength * aEnd );
  vAlpha = uOpacity * ( 1.0 - 0.4 * aEnd );
  gl_Position = projectionMatrix * viewMatrix * vec4( pos, 1.0 );
}
`;

const RAIN_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;

void main() {
  if ( vAlpha < 0.004 ) discard;
  gl_FragColor = vec4( uColor, vAlpha );
  #include <colorspace_fragment>
}
`;

/**
 * 雨效果：GPU 雨丝（LineSegments，固定粒子池循环复用，受重力与共享风场影响）、
 * 地面雨滴涟漪（InstancedMesh）、地表湿润材质与少量水洼。
 * 粒子范围由景观包围盒与地面范围自动计算，不写死任何场景坐标。
 */
export class RainEffect extends WeatherEffect {
  constructor() {
    super("rain");
    this.root = null;
    this.drops = null;
    this.dropUniforms = null;
    this.splashes = null;
    this.splashMaterial = null;
    this.splashStates = [];
    this.puddleGroup = null;
    this.puddleMaterial = null;
    this.puddleRipples = [];
    this._puddleGeo = null;
    this._ringGeo = null;
    this._dummy = new THREE.Object3D();
    this.rng = createRandom(307);
    this.idle = true;
  }

  init(context) {
    super.init(context);
    this.root = context.root;
    this._buildDrops();
    this._buildSplashes();

    this._puddleGeo = new THREE.CircleGeometry(1, 12);
    this._puddleGeo.rotateX(-Math.PI / 2);
    this._ringGeo = new THREE.RingGeometry(0.78, 1.0, 14);
    this._ringGeo.rotateX(-Math.PI / 2);

    this.onLandscapeChanged();
    return this;
  }

  _buildDrops() {
    const rng = createRandom(301);
    const count = DROP_COUNT * 2;
    const positions = new Float32Array(count * 3);
    const ends = new Float32Array(count);
    const orders = new Float32Array(count);
    const speeds = new Float32Array(count);
    for (let i = 0; i < DROP_COUNT; i++) {
      const x = rng();
      const z = rng();
      const phase = rng();
      const order = (i + 0.5) / DROP_COUNT;
      const speed = rng();
      for (let k = 0; k < 2; k++) {
        const idx = i * 2 + k;
        positions[idx * 3] = x;
        positions[idx * 3 + 1] = z;
        positions[idx * 3 + 2] = phase;
        ends[idx] = k;
        orders[idx] = order;
        speeds[idx] = speed;
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aEnd", new THREE.BufferAttribute(ends, 1));
    geometry.setAttribute("aOrder", new THREE.BufferAttribute(orders, 1));
    geometry.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);

    this.dropUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uOpacity: { value: 0.55 },
      uSpeed: { value: 8.6 },
      uLength: { value: 0.42 },
      uWind: { value: new THREE.Vector2() },
      uMin: { value: new THREE.Vector3(-6, 0, -6) },
      uMax: { value: new THREE.Vector3(6, 5.4, 6) },
      uColor: { value: new THREE.Color(0xc7d8e8) },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.dropUniforms,
      vertexShader: RAIN_VERTEX,
      fragmentShader: RAIN_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.drops = new THREE.LineSegments(geometry, material);
    this.drops.name = "rain-drops";
    this.drops.frustumCulled = false;
    this.drops.visible = false;
    this.drops.renderOrder = 5;
    this.root.add(this.drops);
  }

  _buildSplashes() {
    this.splashMaterial = new THREE.MeshBasicMaterial({
      color: 0xdce8f1,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const geometry = new THREE.RingGeometry(0.72, 1.0, 10);
    geometry.rotateX(-Math.PI / 2);
    this.splashes = new THREE.InstancedMesh(geometry, this.splashMaterial, SPLASH_COUNT);
    this.splashes.name = "rain-splashes";
    this.splashes.frustumCulled = false;
    this.splashes.visible = false;
    this.splashes.renderOrder = 4;
    this.root.add(this.splashes);
    this.splashStates = Array.from({ length: SPLASH_COUNT }, () => ({
      active: false,
      life: 0,
      maxLife: 0.4,
      x: 0,
      z: 0,
      size: 0.2,
    }));
  }

  _disposePuddles() {
    if (this.puddleGroup) {
      for (const ripple of this.puddleRipples) ripple.material.dispose();
      this.puddleGroup.removeFromParent();
      this.puddleGroup = null;
    }
    this.puddleMaterial?.dispose();
    this.puddleMaterial = null;
    this.puddleRipples = [];
  }

  _resolvePuddleSpots(ground) {
    if (Array.isArray(ground.puddleSpots) && ground.puddleSpots.length) return ground.puddleSpots;
    const cx = (ground.minX + ground.maxX) / 2;
    const cz = (ground.minZ + ground.maxZ) / 2;
    const hx = (ground.maxX - ground.minX) / 2;
    const hz = (ground.maxZ - ground.minZ) / 2;
    return [
      { x: cx - hx * 0.3, z: cz + hz * 0.35, radius: Math.min(hx, hz) * 0.09, rotation: 0.3 },
      { x: cx + hx * 0.35, z: cz + hz * 0.25, radius: Math.min(hx, hz) * 0.11, rotation: -0.4 },
      { x: cx - hx * 0.25, z: cz - hz * 0.35, radius: Math.min(hx, hz) * 0.08, rotation: 0.8 },
    ];
  }

  _buildPuddles(ground) {
    this._disposePuddles();
    const group = new THREE.Group();
    group.name = "rain-puddles";
    group.visible = false;

    this.puddleMaterial = new THREE.MeshStandardMaterial({
      color: 0x7f99ab,
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    const spots = this._resolvePuddleSpots(ground);
    spots.forEach((spot, index) => {
      const y = ground.heightAt(spot.x, spot.z) + 0.024;
      const disc = new THREE.Mesh(this._puddleGeo, this.puddleMaterial);
      disc.position.set(spot.x, y, spot.z);
      disc.rotation.y = spot.rotation ?? 0;
      disc.scale.set(spot.radius, 1, spot.radius * 0.68);
      disc.renderOrder = 2;
      group.add(disc);

      for (let k = 0; k < 2; k++) {
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xe6f0f7,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        });
        const ring = new THREE.Mesh(this._ringGeo, ringMat);
        ring.position.set(spot.x, y + 0.006, spot.z);
        ring.renderOrder = 3;
        group.add(ring);
        this.puddleRipples.push({
          mesh: ring,
          material: ringMat,
          x: spot.x,
          z: spot.z,
          y: y + 0.006,
          radius: spot.radius,
          aspect: 0.68,
          rotation: spot.rotation ?? 0,
          phaseOffset: index * 0.31 + k * 0.5,
          speed: 0.42 + k * 0.14,
        });
      }
    });

    this.puddleGroup = group;
    this.root.add(group);
  }

  onLandscapeChanged() {
    const context = this.context;
    if (!context?.ground || !this.root) return;
    this._buildPuddles(context.ground);
    this.idle = true;
  }

  update(dt, context = this.context) {
    this.context = context;
    const active = this.enabled;
    const rainIntensity = active ? context.weather.rainIntensity : 0;
    const wetness = active ? context.weather.wetness : 0;

    context.surfaces.setWetness(wetness);

    if (rainIntensity <= 0.001 && wetness <= 0.001) {
      if (!this.idle) {
        this.idle = true;
        this.drops.visible = false;
        this.splashes.visible = false;
        if (this.puddleGroup) this.puddleGroup.visible = false;
      }
      return;
    }
    this.idle = false;

    const bounds = context.bounds;
    const ground = context.ground;
    const wind = context.windField;
    const time = context.time;

    // ---------- 雨丝 ----------
    const showDrops = rainIntensity > 0.004;
    this.drops.visible = showDrops;
    if (showDrops) {
      const u = this.dropUniforms;
      u.uTime.value = time;
      u.uIntensity.value = rainIntensity;
      u.uOpacity.value = 0.5 + 0.25 * rainIntensity;
      u.uWind.value.set(wind.x * 4.2, wind.z * 4.2);
      // 雨幕体积自动取自景观包围盒：水平内收、顶部取到略低于树冠最高处，避免铺满整屏
      const insetX = (bounds.max.x - bounds.min.x) * 0.08;
      const insetZ = (bounds.max.z - bounds.min.z) * 0.08;
      const top = ground.y + (bounds.max.y - ground.y) * 0.78;
      u.uMin.value.set(bounds.min.x + insetX, ground.y - 0.05, bounds.min.z + insetZ);
      u.uMax.value.set(bounds.max.x - insetX, top, bounds.max.z - insetZ);
    }

    // ---------- 地面飞溅涟漪 ----------
    const showSplashes = rainIntensity > 0.02;
    this.splashes.visible = showSplashes;
    if (showSplashes) {
      this.splashMaterial.opacity = Math.min(0.5, 0.16 + rainIntensity * 0.34);
      const insetX = Math.min(0.8, (ground.maxX - ground.minX) * 0.08);
      const insetZ = Math.min(0.8, (ground.maxZ - ground.minZ) * 0.08);
      const spawnChance = Math.min(1, 0.25 + rainIntensity * 1.1);
      for (let i = 0; i < SPLASH_COUNT; i++) {
        const s = this.splashStates[i];
        if (s.active) {
          s.life -= dt;
          if (s.life <= 0) s.active = false;
        }
        if (!s.active) {
          if (this.rng() < spawnChance) {
            const x = this.rng.range(ground.minX + insetX, ground.maxX - insetX);
            const z = this.rng.range(ground.minZ + insetZ, ground.maxZ - insetZ);
            s.x = x;
            s.z = z;
            s.maxLife = this.rng.range(0.32, 0.55);
            s.life = s.maxLife;
            s.size = this.rng.range(0.14, 0.24) * (0.65 + rainIntensity * 0.45);
            s.active = true;
          }
        }
        if (s.active) {
          const progress = 1 - s.life / s.maxLife;
          const scale = s.size * (0.25 + 0.85 * progress) * (1 - progress * progress * 0.35);
          this._dummy.position.set(s.x, ground.heightAt(s.x, s.z) + 0.065, s.z);
          this._dummy.rotation.set(0, 0, 0);
          this._dummy.scale.set(scale, 1, scale);
        } else {
          this._dummy.position.set(0, -100, 0);
          this._dummy.scale.set(0.0001, 1, 0.0001);
        }
        this._dummy.updateMatrix();
        this.splashes.setMatrixAt(i, this._dummy.matrix);
      }
      this.splashes.instanceMatrix.needsUpdate = true;
    }

    // ---------- 水洼与涟漪 ----------
    if (this.puddleGroup) {
      const visible = wetness > 0.015;
      this.puddleGroup.visible = visible;
      if (visible) {
        this.puddleMaterial.opacity = Math.min(0.62, Math.max(0, (wetness - 0.05) / 0.6)) * 0.58;
        for (const ripple of this.puddleRipples) {
          const phase = ((time * ripple.speed + ripple.phaseOffset) % 1 + 1) % 1;
          const scale = ripple.radius * (0.22 + 0.78 * phase);
          ripple.mesh.scale.set(scale, 1, scale * ripple.aspect);
          ripple.mesh.rotation.y = ripple.rotation;
          const rippleStrength = Math.min(1, rainIntensity * 1.4);
          ripple.material.opacity = Math.min(0.45, wetness * rippleStrength * 0.42 * (1 - phase) * (1 - phase));
        }
      }
    }
  }

  setParams() {}

  disable() {
    this.enabled = false;
    this.context?.surfaces.setWetness(0);
    this.idle = false;
  }

  enable() {
    this.enabled = true;
    this.idle = true;
  }

  dispose() {
    this._disposePuddles();
    if (this.drops) {
      this.drops.geometry.dispose();
      this.drops.material.dispose();
      this.drops.removeFromParent();
      this.drops = null;
    }
    if (this.splashes) {
      this.splashes.geometry.dispose();
      this.splashMaterial.dispose();
      this.splashes.removeFromParent();
      this.splashes = null;
    }
    this._puddleGeo?.dispose();
    this._ringGeo?.dispose();
  }
}
