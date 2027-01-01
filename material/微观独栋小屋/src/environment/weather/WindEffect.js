import * as THREE from "three";
import { createRandom } from "../../utils/random.js";
import { WeatherEffect } from "./WeatherEffect.js";

const LEAF_COUNT = 12;
const LEAF_PALETTE = [0xc7a04b, 0xd6b35b, 0x9fb07a, 0xb98d5a, 0xd2c07a];

/**
 * 风效果：读取 WeatherEffects 共享的风场（含阵风），驱动景观中声明为
 * windResponsive 的通用对象——树木整体轻摆、单株花卉摇曳、实例化草丛倾斜，
 * 并在风力足够时生成少量飘动树叶粒子。
 *
 * 所有对象只通过 userData.environment.wind 声明自身摆动参数，不包含风场逻辑。
 */
export class WindEffect extends WeatherEffect {
  constructor() {
    super("wind");
    this.root = null;
    this.targets = [];
    this.leaves = null;
    this.leafStates = [];
    this.rng = createRandom(211);
    this.poseDirty = false;
    this.wasLeafActive = false;

    this._dummy = new THREE.Object3D();
    this._leanQuat = new THREE.Quaternion();
    this._axis = new THREE.Vector3();
    this._matrix = new THREE.Matrix4();
  }

  init(context) {
    super.init(context);
    this.root = context.root;
    this._buildLeaves(context);
    this.onLandscapeChanged();
    return this;
  }

  onLandscapeChanged() {
    this._restorePoses();
    this.targets = [];
    const landscape = this.context?.landscape;
    if (!landscape) return;

    const descriptors = landscape.getSurfaceDescriptors();
    for (const { object, environment } of descriptors) {
      if (!environment.windResponsive || !environment.wind) continue;
      const wind = { amplitude: 0.02, frequency: 1, phase: 0, kind: "object", ...environment.wind };
      if (object.isInstancedMesh) {
        const count = object.count;
        const instances = [];
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        for (let i = 0; i < count; i++) {
          object.getMatrixAt(i, this._matrix);
          this._matrix.decompose(pos, quat, scale);
          instances.push({ position: pos.clone(), quaternion: quat.clone(), scale: scale.clone() });
        }
        const baseMatrices = new Float32Array(object.instanceMatrix.array);
        this.targets.push({ kind: "instanced", object, wind, instances, baseMatrices });
      } else {
        this.targets.push({
          kind: wind.kind,
          object,
          wind,
          baseRotation: { x: object.rotation.x, y: object.rotation.y, z: object.rotation.z },
        });
      }
    }

    this._respawnAllLeaves();
  }

  _buildLeaves(context) {
    // 菱形小叶片（两三角面），双面渲染，使用 InstancedMesh 复用
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [0, 0.08, 0, 0.048, 0.01, 0, 0, -0.08, 0, 0, 0.08, 0, 0, -0.08, 0, -0.048, 0.01, 0],
        3,
      ),
    );
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0,
      side: THREE.DoubleSide,
      flatShading: true,
      emissive: 0x5a4426,
      emissiveIntensity: 0.24,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, LEAF_COUNT);
    mesh.name = "wind-leaves";
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.visible = false;
    const color = new THREE.Color();
    for (let i = 0; i < LEAF_COUNT; i++) {
      color.setHex(LEAF_PALETTE[i % LEAF_PALETTE.length]);
      mesh.setColorAt(i, color);
    }
    mesh.instanceColor.needsUpdate = true;
    this.root.add(mesh);
    this.leaves = mesh;
  }

  _respawnLeaf(state, bounds, ground, initial = false) {
    const rng = this.rng;
    const size = bounds.getSize(new THREE.Vector3());
    const x = bounds.min.x + size.x * rng.range(0.15, 0.85);
    const z = bounds.min.z + size.z * rng.range(0.15, 0.85);
    const low = ground.y + 1.3;
    const high = Math.max(low + 0.8, ground.y + (bounds.max.y - ground.y) * 0.82);
    const y = rng.range(low, high);
    state.position.set(x, y, z);
    state.rotation.set(rng.range(0, Math.PI * 2), rng.range(0, Math.PI * 2), rng.range(0, Math.PI * 2));
    state.spin.set(rng.range(-2.4, 2.4), rng.range(-2.2, 2.2), rng.range(-2.6, 2.6));
    state.phase = rng.range(0, Math.PI * 2);
    state.scale = rng.range(0.75, 1.15);
    state.life = initial ? rng.range(0, 8) : 0;
    state.active = true;
  }

  _respawnAllLeaves() {
    const context = this.context;
    if (!this.leaves || !context?.bounds || !context?.ground) return;
    if (this.leafStates.length !== LEAF_COUNT) {
      this.leafStates = Array.from({ length: LEAF_COUNT }, () => ({
        position: new THREE.Vector3(),
        rotation: new THREE.Euler(),
        spin: new THREE.Vector3(),
        phase: 0,
        scale: 1,
        life: 0,
        active: false,
      }));
    }
    for (const state of this.leafStates) this._respawnLeaf(state, context.bounds, context.ground, true);
    this.leaves.visible = false;
    this.wasLeafActive = false;
  }

  _restorePoses() {
    if (!this.poseDirty) return;
    for (const target of this.targets) {
      if (target.kind === "instanced") {
        target.object.instanceMatrix.array.set(target.baseMatrices);
        target.object.instanceMatrix.needsUpdate = true;
      } else {
        target.object.rotation.set(target.baseRotation.x, target.baseRotation.y, target.baseRotation.z);
      }
    }
    this.poseDirty = false;
  }

  _updateLeaves(dt, context, active) {
    if (!this.leaves) return;
    if (!active) {
      if (this.wasLeafActive) {
        this.leaves.visible = false;
        this.wasLeafActive = false;
      }
      return;
    }
    if (!this.wasLeafActive) {
      this.leaves.visible = true;
      this.wasLeafActive = true;
    }

    const wind = context.windField;
    const time = context.time;
    const bounds = context.bounds;
    const ground = context.ground;
    const dummy = this._dummy;
    const limit = bounds.clone().expandByScalar(0.35);

    for (let i = 0; i < LEAF_COUNT; i++) {
      const state = this.leafStates[i];
      state.life += dt;
      const flutter = Math.sin(time * 2.4 + state.phase) * 0.28;
      state.position.x += (wind.x * 1.35 + flutter * 0.6) * dt;
      state.position.z += (wind.z * 1.35 + Math.cos(time * 2.0 + state.phase * 1.3) * 0.22) * dt;
      state.position.y -= (0.26 + 0.1 * Math.sin(time * 3.1 + state.phase)) * dt;
      state.rotation.x += state.spin.x * dt;
      state.rotation.y += state.spin.y * dt;
      state.rotation.z += state.spin.z * dt;

      const groundY = ground.heightAt(state.position.x, state.position.z);
      const outside = state.position.x < limit.min.x || state.position.x > limit.max.x || state.position.z < limit.min.z || state.position.z > limit.max.z;
      if (state.position.y < groundY + 0.05 || state.life > 14 || outside) {
        this._respawnLeaf(state, bounds, ground, false);
      }
      dummy.position.copy(state.position);
      dummy.rotation.copy(state.rotation);
      dummy.scale.setScalar(state.scale);
      dummy.updateMatrix();
      this.leaves.setMatrixAt(i, dummy.matrix);
    }
    this.leaves.instanceMatrix.needsUpdate = true;
  }

  update(dt, context = this.context) {
    this.context = context;
    const wind = context.windField;
    const time = context.time;
    const strength = this.enabled ? wind.strength : 0;

    if (strength <= 0.001) {
      this._restorePoses();
      this._updateLeaves(dt, context, false);
      return;
    }

    const mag = Math.min(strength, 1.8);
    const denom = Math.max(strength, 1e-6);
    const wx = wind.x / denom;
    const wz = wind.z / denom;
    this.poseDirty = true;

    for (const target of this.targets) {
      const w = target.wind;
      const amp = w.amplitude;

      if (target.kind === "instanced") {
        const groupFreq = w.frequency * (0.8 + 0.85 * Math.min(mag, 1.3));
        this._axis.set(wz, 0, -wx);
        const { object, instances } = target;
        for (let i = 0; i < instances.length; i++) {
          const item = instances[i];
          const sway = Math.sin(time * groupFreq + i * 1.37 + w.phase);
          const bend = mag * amp * (0.52 + 0.48 * sway);
          this._leanQuat.setFromAxisAngle(this._axis, bend);
          this._dummy.position.copy(item.position);
          this._dummy.quaternion.copy(this._leanQuat).multiply(item.quaternion);
          this._dummy.scale.copy(item.scale);
          this._dummy.updateMatrix();
          object.setMatrixAt(i, this._dummy.matrix);
        }
        object.instanceMatrix.needsUpdate = true;
        continue;
      }

      const object = target.object;
      const base = target.baseRotation;

      if (target.kind === "tree") {
        const freq = w.frequency * (0.72 + 0.45 * Math.min(mag, 1.5));
        const sway = Math.sin(time * freq + w.phase);
        const gust = Math.sin(time * freq * 0.47 + w.phase * 1.7) * 0.35;
        const bend = mag * (0.62 + 0.3 * sway + 0.12 * gust);
        object.rotation.x = base.x + wz * bend * amp;
        object.rotation.z = base.z - wx * bend * amp;
      } else {
        const freq = w.frequency * (0.85 + 1.0 * Math.min(mag, 1.4));
        const sway = Math.sin(time * freq + w.phase);
        const flutter = Math.sin(time * freq * 2.35 + w.phase * 2.1 + 1.3);
        const bend = mag * (0.5 + 0.42 * sway + 0.16 * flutter);
        object.rotation.x = base.x + wz * bend * amp + flutter * amp * 0.14 * mag;
        object.rotation.z = base.z - wx * bend * amp + sway * amp * 0.12 * mag;
      }
    }

    const leafActive = context.weather.windStrength > 0.34 && strength > 0.05;
    this._updateLeaves(dt, context, leafActive);
  }

  setParams() {}

  enable() {
    this.enabled = true;
  }

  disable() {
    this.enabled = false;
    this._restorePoses();
    this._updateLeaves(0, this.context, false);
  }

  dispose() {
    this._restorePoses();
    if (this.leaves) {
      this.leaves.parent?.remove(this.leaves);
      this.leaves.geometry.dispose();
      this.leaves.material.dispose();
      this.leaves.dispose();
      this.leaves = null;
    }
    this.targets = [];
    this.leafStates = [];
  }
}
