import * as THREE from "three";

/**
 * 通用环境表面材质：包装任意 MeshStandardMaterial，通过 onBeforeCompile 在片元阶段
 * 混合雨水湿润、凝露、季节色、霜冻与积雪效果。
 *
 * - 湿润：压低粗糙度、略微加深底色
 * - 凝露：朝上表面轻微变暗并显著降低粗糙度（细微高光）
 * - 季节：按季节色与季节强度混合植被底色（不影响非植被表面）
 * - 霜冻：朝上表面轻微泛白并偏冷色调（比积雪轻薄）
 * - 积雪：仅覆盖法线朝上的表面与贴地低矮物体，强度 0~1 连续可调
 * - 不改变原始景观几何体；所有强度归零时着色结果与原始材质完全一致
 * - 所有效果由 uniform 驱动，完全与具体景观、对象名称、坐标无关
 */

const VERTEX_PARS = /* glsl */ `
varying vec3 vEnvWorldPos;
`;

const VERTEX_WORLD_POS = /* glsl */ `
vec4 envWorldPos4 = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  envWorldPos4 = batchingMatrix * envWorldPos4;
#endif
#ifdef USE_INSTANCING
  envWorldPos4 = instanceMatrix * envWorldPos4;
#endif
vEnvWorldPos = ( modelMatrix * envWorldPos4 ).xyz;
#include <project_vertex>
`;

const FRAGMENT_PARS = /* glsl */ `
varying vec3 vEnvWorldPos;
uniform float uEnvWet;
uniform float uEnvSnow;
uniform float uEnvFrost;
uniform float uEnvDew;
uniform float uEnvSeason;
uniform float uEnvGroundY;
uniform vec3 uEnvCaps;
uniform vec3 uEnvCaps2;
uniform vec3 uEnvSnowColor;
uniform vec3 uEnvFrostColor;
uniform vec3 uEnvSeasonColor;

float envHash21( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}

float envValueNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float a = envHash21( i );
  float b = envHash21( i + vec2( 1.0, 0.0 ) );
  float c = envHash21( i + vec2( 0.0, 1.0 ) );
  float d = envHash21( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
}
`;

const FRAGMENT_COLOR_INJECT = /* glsl */ `
#include <color_fragment>
vec3 envN = normalize( cross( dFdx( vEnvWorldPos ), dFdy( vEnvWorldPos ) ) );
float envUp = clamp( envN.y, 0.0, 1.0 );
float envPatch = envValueNoise( vEnvWorldPos.xz * 2.4 + vEnvWorldPos.y * 1.6 );
float envWetAmt = clamp( uEnvWet, 0.0, 1.0 ) * uEnvCaps.x;
float envSnowAmt = clamp( uEnvSnow, 0.0, 1.0 ) * uEnvCaps.y;
float envFrostAmt = clamp( uEnvFrost, 0.0, 1.0 ) * uEnvCaps.z;
float envDewAmt = clamp( uEnvDew, 0.0, 1.0 ) * uEnvCaps2.x;
float envSeasonAmt = clamp( uEnvSeason, 0.0, 1.0 ) * uEnvCaps2.y;

// 季节色：仅作用于声明为 seasonal 的植被材质
diffuseColor.rgb = mix( diffuseColor.rgb, uEnvSeasonColor, envSeasonAmt );

// 湿润：加深底色，朝上表面更明显
diffuseColor.rgb *= mix( 1.0, 0.76, envWetAmt * ( 0.45 + 0.55 * smoothstep( -0.05, 0.65, envUp ) ) );

// 凝露：朝上表面的细微冷调高光底色
float envDewMask = smoothstep( 0.0, 0.7, envUp ) * ( 0.6 + 0.4 * envPatch );
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 0.9 + uEnvFrostColor * 0.12, envDewAmt * envDewMask * 0.5 );

// 霜冻：轻薄冷调泛白，主要附着在朝上或斜向上的表面
float envFrostMask = smoothstep( -0.12, 0.55, envUp ) * ( 0.55 + 0.45 * envPatch );
diffuseColor.rgb = mix( diffuseColor.rgb, uEnvFrostColor, envFrostAmt * envFrostMask * 0.58 );

// 积雪：以法线朝上的表面为主；地面以上贴近地面的低矮物体（踏石、栏杆、墙脚等）也会被雪堆覆盖
float envSnowMask = smoothstep( 0.22, 0.78, envUp + ( envPatch - 0.5 ) * 0.2 );
float envHeightAbove = vEnvWorldPos.y - uEnvGroundY;
float envLowSnow = ( 1.0 - smoothstep( 0.03, 0.3, envHeightAbove ) ) * step( -0.04, envHeightAbove );
envSnowMask = max( envSnowMask, envLowSnow * 0.85 );
float envSnowCover = clamp( envSnowAmt * envSnowMask * 1.15, 0.0, 1.0 );
diffuseColor.rgb = mix( diffuseColor.rgb, uEnvSnowColor * ( 0.92 + 0.08 * envPatch ), envSnowCover );
`;

const FRAGMENT_ROUGHNESS_INJECT = /* glsl */ `
#include <roughnessmap_fragment>
roughnessFactor = mix( roughnessFactor, 0.3, clamp( envWetAmt * 0.65, 0.0, 0.7 ) );
roughnessFactor = mix( roughnessFactor, 0.12, clamp( envDewAmt * envDewMask * 0.7, 0.0, 0.75 ) );
roughnessFactor = mix( roughnessFactor, 0.45, clamp( envFrostAmt * envFrostMask * 0.6, 0.0, 0.7 ) );
roughnessFactor = mix( roughnessFactor, 0.85, envSnowCover * 0.9 );
`;

const PROGRAM_CACHE_KEY = "env-surface-v2";

export class EnvironmentMaterial {
  /**
   * @param {THREE.MeshStandardMaterial} originalMaterial
   * @param {{ wettable?: boolean, snowable?: boolean, frostable?: boolean, dewable?: boolean, seasonal?: boolean }} capabilities
   */
  constructor(originalMaterial, capabilities = {}) {
    this.original = originalMaterial;
    this.capabilities = {
      wettable: Boolean(capabilities.wettable),
      snowable: Boolean(capabilities.snowable),
      frostable: Boolean(capabilities.frostable),
      dewable: Boolean(capabilities.dewable),
      seasonal: Boolean(capabilities.seasonal),
    };

    this.uniforms = {
      uEnvWet: { value: 0 },
      uEnvSnow: { value: 0 },
      uEnvFrost: { value: 0 },
      uEnvDew: { value: 0 },
      uEnvSeason: { value: 0 },
      uEnvGroundY: { value: 0 },
      uEnvCaps: {
        value: new THREE.Vector3(
          this.capabilities.wettable ? 1 : 0,
          this.capabilities.snowable ? 1 : 0,
          this.capabilities.frostable ? 1 : 0,
        ),
      },
      uEnvCaps2: {
        value: new THREE.Vector3(
          this.capabilities.dewable ? 1 : 0,
          this.capabilities.seasonal ? 1 : 0,
          0,
        ),
      },
      uEnvSnowColor: { value: new THREE.Color(0xf4f7fb) },
      uEnvFrostColor: { value: new THREE.Color(0xdde9f2) },
      uEnvSeasonColor: { value: new THREE.Color(0x7f9d77) },
    };

    const material = originalMaterial.clone();
    material.name = `${originalMaterial.name || originalMaterial.type}-env`;
    material.userData = { ...material.userData, envUniforms: this.uniforms };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);

      shader.vertexShader = VERTEX_PARS + shader.vertexShader.replace(
        "#include <project_vertex>",
        VERTEX_WORLD_POS,
      );

      shader.fragmentShader =
        FRAGMENT_PARS +
        shader.fragmentShader
          .replace("#include <color_fragment>", FRAGMENT_COLOR_INJECT)
          .replace("#include <roughnessmap_fragment>", FRAGMENT_ROUGHNESS_INJECT);
    };
    material.customProgramCacheKey = () => PROGRAM_CACHE_KEY;
    material.needsUpdate = true;

    this.material = material;
  }

  getMaterial() {
    return this.material;
  }

  setWetness(value) {
    if (this.capabilities.wettable) this.uniforms.uEnvWet.value = THREE.MathUtils.clamp(value, 0, 1);
  }

  setSnow(value) {
    if (this.capabilities.snowable) this.uniforms.uEnvSnow.value = THREE.MathUtils.clamp(value, 0, 1);
  }

  setFrost(value) {
    if (this.capabilities.frostable) this.uniforms.uEnvFrost.value = THREE.MathUtils.clamp(value, 0, 1);
  }

  setDew(value) {
    if (this.capabilities.dewable) this.uniforms.uEnvDew.value = THREE.MathUtils.clamp(value, 0, 1);
  }

  /** 设置季节混合强度与目标颜色（仅对 seasonal 材质生效）。 */
  setSeason(color, strength) {
    if (!this.capabilities.seasonal) return;
    this.uniforms.uEnvSeason.value = THREE.MathUtils.clamp(strength, 0, 1);
    if (color?.isColor) this.uniforms.uEnvSeasonColor.value.copy(color);
  }

  /** 当前景观地面高度（世界 Y），用于让低矮物体与墙脚自然积雪。 */
  setGroundY(value) {
    this.uniforms.uEnvGroundY.value = Number.isFinite(value) ? value : 0;
  }

  getEffects() {
    return {
      wetness: this.uniforms.uEnvWet.value,
      snow: this.uniforms.uEnvSnow.value,
      frost: this.uniforms.uEnvFrost.value,
      dew: this.uniforms.uEnvDew.value,
      season: this.uniforms.uEnvSeason.value,
    };
  }

  dispose() {
    this.material.dispose();
  }
}
