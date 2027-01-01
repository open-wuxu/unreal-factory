import * as THREE from "three";
import { createRandom } from "../../utils/random.js";
import { WeatherEffect } from "./WeatherEffect.js";

const FLAKE_COUNT = 680;

const SNOW_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform float uFallSpeed;
uniform float uSizeScale;
uniform float uPixelsPerUnit;
uniform float uSway;
uniform vec2 uWind;
uniform vec3 uMin;
uniform vec3 uMax;
attribute float aSpeed;
attribute float aSize;
attribute float aOrder;
varying float vAlpha;

void main() {
  if ( aOrder > uIntensity ) {
    vAlpha = 0.0;
    gl_PointSize = 0.0;
    gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
    return;
  }
  float height = uMax.y - uMin.y;
  float speed = uFallSpeed * ( 0.7 + 0.6 * aSpeed );
  float fall = mod( position.z * height + uTime * speed, height );
  float y = uMax.y - fall;
  float fallTime = fall / speed;
  vec2 span = uMax.xz - uMin.xz;
  vec2 xz = uMin.xz + position.xy * span + uWind * fallTime;
  float sway = sin( uTime * ( 1.1 + aSpeed * 1.3 ) + position.z * 6.2831 );
  float swayZ = cos( uTime * ( 0.8 + aSpeed * 0.9 ) + position.z * 4.7 );
  xz += vec2( sway, swayZ ) * 0.22 * uSway;
  xz = mod( xz - uMin.xz, span ) + uMin.xz;
  vec3 pos = vec3( xz.x, y, xz.y );
  gl_Position = projectionMatrix * viewMatrix * vec4( pos, 1.0 );
  gl_PointSize = clamp( aSize * uSizeScale * uPixelsPerUnit * ( 0.75 + 0.5 * aSpeed ), 1.0, 64.0 );
  vAlpha = 1.0;
}
`;

const SNOW_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;

void main() {
  vec2 coord = gl_PointCoord - vec2( 0.5 );
  float d = length( coord );
  float alpha = smoothstep( 0.5, 0.12, d ) * uOpacity * vAlpha;
  if ( alpha < 0.02 ) discard;
  gl_FragColor = vec4( uColor, alpha );
  #include <colorspace_fragment>
}
`;

/**
 * 雪效果：GPU 点精灵雪花（固定粒子池循环复用，随风漂移与摆动），
 * 并通过 surfaceRegistry 驱动通用积雪材质与积雪积累程度（0~1）。
 * 粒子生成范围完全来自景观包围盒与地面高度。
 */
export class SnowEffect extends WeatherEffect {
  constructor() {
    super("snow");
    this.root = null;
    this.flakes = null;
    this.uniforms = null;
    this.idle = true;
  }

  init(context) {
    super.init(context);
    this.root = context.root;

    const rng = createRandom(401);
    const positions = new Float32Array(FLAKE_COUNT * 3);
    const speeds = new Float32Array(FLAKE_COUNT);
    const sizes = new Float32Array(FLAKE_COUNT);
    const orders = new Float32Array(FLAKE_COUNT);
    for (let i = 0; i < FLAKE_COUNT; i++) {
      positions[i * 3] = rng();
      positions[i * 3 + 1] = rng();
      positions[i * 3 + 2] = rng();
      speeds[i] = rng();
      sizes[i] = rng.range(0.045, 0.085);
      orders[i] = (i + 0.5) / FLAKE_COUNT;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aOrder", new THREE.BufferAttribute(orders, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);

    this.uniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uOpacity: { value: 0.88 },
      uFallSpeed: { value: 1.05 },
      uSizeScale: { value: 1 },
      uWind: { value: new THREE.Vector2() },
      uMin: { value: new THREE.Vector3(-6, 0, -6) },
      uMax: { value: new THREE.Vector3(6, 5.4, 6) },
      uPixelsPerUnit: { value: 78 },
      uSway: { value: 1 },
      uColor: { value: new THREE.Color(0xf2f6fc) },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: SNOW_VERTEX,
      fragmentShader: SNOW_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.flakes = new THREE.Points(geometry, material);
    this.flakes.name = "snow-flakes";
    this.flakes.frustumCulled = false;
    this.flakes.visible = false;
    this.flakes.renderOrder = 6;
    this.root.add(this.flakes);
    return this;
  }

  onLandscapeChanged() {
    this.idle = true;
  }

  update(dt, context = this.context) {
    this.context = context;
    const active = this.enabled;
    const intensity = active ? context.weather.snowIntensity : 0;
    const accumulation = active ? context.weather.snowAccumulation : 0;
    context.surfaces.setSnow(accumulation);

    if (intensity <= 0.003 && accumulation <= 0.001) {
      if (!this.idle) {
        this.idle = true;
        this.flakes.visible = false;
      }
      return;
    }
    this.idle = false;

    if (intensity > 0.004) {
      const bounds = context.bounds;
      const ground = context.ground;
      const wind = context.windField;
      const u = this.uniforms;
      this.flakes.visible = true;
      u.uTime.value = context.time;
      u.uIntensity.value = intensity;
      u.uFallSpeed.value = 1.05 * context.weather.snowFallSpeed;
      u.uSizeScale.value = context.weather.snowFlakeSize;
      u.uOpacity.value = 0.72 + 0.24 * Math.min(1, intensity + 0.2);
      u.uWind.value.set(wind.x * 1.8, wind.z * 1.8);
      // 雪花体积自动取自景观包围盒：水平内收 12%，顶部略低于最高树冠，集中在沙盘上空
      const insetX = (bounds.max.x - bounds.min.x) * 0.12;
      const insetZ = (bounds.max.z - bounds.min.z) * 0.12;
      const top = ground.y + (bounds.max.y - ground.y) * 0.88;
      u.uMin.value.set(bounds.min.x + insetX, ground.y + 0.02, bounds.min.z + insetZ);
      u.uMax.value.set(bounds.max.x - insetX, top, bounds.max.z - insetZ);
      const worldHeight = (context.camera.top - context.camera.bottom) / context.camera.zoom;
      u.uPixelsPerUnit.value = context.renderer.domElement.height / Math.max(worldHeight, 0.001);
    } else {
      this.flakes.visible = false;
    }
  }

  setParams() {}

  disable() {
    this.enabled = false;
    this.context?.surfaces.setSnow(0);
    this.idle = false;
  }

  enable() {
    this.enabled = true;
    this.idle = true;
  }

  dispose() {
    if (this.flakes) {
      this.flakes.geometry.dispose();
      this.flakes.material.dispose();
      this.flakes.removeFromParent();
      this.flakes = null;
    }
  }
}
