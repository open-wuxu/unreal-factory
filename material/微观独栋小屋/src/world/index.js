import * as THREE from "three";
import { COLORS } from "../config.js";
import { createBase } from "./base.js";
import { createHouse } from "./house.js";
import { createMaterials } from "./materials.js";
import { createProps } from "./props.js";
import { createYard } from "./yard.js";
import { createVegetation } from "./vegetation.js";

/**
 * 装配整座微缩沙盘：底座、小屋、院落、庭院道具、植被与灯光。
 * 返回 { group, materials, update(elapsed), ... }，与仓库内其他场景保持同一契约。
 */
export function createWorld(scene) {
  const materials = createMaterials();

  const group = new THREE.Group();
  group.name = "diorama";

  const base = createBase(materials);
  const house = createHouse(materials);
  const yard = createYard(materials);
  const props = createProps(materials);
  const vegetation = createVegetation(materials);
  group.add(base, house, yard, props, vegetation.group);
  scene.add(group);

  // 半球光：暖白天光 + 地面反弹，托住阴影里的冷暖层次
  const hemiLight = new THREE.HemisphereLight(COLORS.hemiSky, COLORS.hemiGround, 1.25);
  hemiLight.position.set(0, 14, 0);
  scene.add(hemiLight);

  // 主方向光：自左前上方照来，在草坪与屋侧投下柔和长影
  const sunLight = new THREE.DirectionalLight(COLORS.sun, 2.7);
  sunLight.position.set(-6.5, 12, 8.5);
  sunLight.target.position.set(0, 0.45, 0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  const shadowCam = sunLight.shadow.camera;
  shadowCam.left = -9;
  shadowCam.right = 9;
  shadowCam.top = 9;
  shadowCam.bottom = -9;
  shadowCam.near = 1;
  shadowCam.far = 36;
  shadowCam.updateProjectionMatrix();
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.025;
  sunLight.shadow.radius = 3;
  sunLight.shadow.intensity = 0.86;
  scene.add(sunLight, sunLight.target);

  return {
    group,
    materials,
    base,
    house,
    yard,
    props,
    vegetation,
    hemiLight,
    sunLight,
    update(elapsed) {
      vegetation.update(elapsed);
    },
  };
}
