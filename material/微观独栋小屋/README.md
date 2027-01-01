# 微观独栋小屋 · 微缩景观与动态天气展示系统

一套模块化、可扩展的 Three.js 3D 微缩景观与动态天气展示系统。
第一期以 Low Poly 独栋小屋微缩庭院作为示例景观，景观模型、光照系统、天气系统、
通用表面材质与相机控制完全解耦：替换景观后可复用全部光照、天气与相机能力。

需求提示词见 [`prompt/微缩景观引擎/微缩场景引擎.md`](../../prompt/微缩景观引擎/微缩场景引擎.md)。

## 快速开始

```bash
cd material/微观独栋小屋
npm install
npm run dev            # http://localhost:5173
npm run build          # 常规 Vite 构建，产物在 dist/（base 为 "./"）
npm run build:single   # 构建并内联为单文件 HTML（根目录与 dist/ 各一份）
npm run preview
```

- **单文件 HTML（可离线双击打开）**：[`微观独栋小屋.html`](./微观独栋小屋.html)
  已内联 Three.js 与全部场景代码，无需服务器或网络；`dist/微观独栋小屋.html` 为同一份产物。
- 环境要求：Node.js ≥ 20.19、支持 WebGL 2 的桌面浏览器；唯一运行时依赖是 `three@0.186.0`。
- 无外部模型 / 贴图 / 素材：几何体、材质、落影贴图、雨雪粒子与面板全部程序化生成。

## 功能一览

| 范畴 | 能力 |
| --- | --- |
| 景观 | 独栋小屋（米白墙、深棕双坡屋顶、木门窗、烟囱、木露台、窗台花箱）、木围栏与院门、石板路、木桌椅、花坛、三棵高低错落的树、灌木 / 石块 / 草丛 / 野花、分层泥土与岩石的方形底座 |
| 光照 | 日光（清晨 / 正午 / 黄昏）与月光两套模式；可调强度、高度角、方位角、色温（K）、阴影强度；日光↔月光平滑过渡；夜间窗玻璃、壁灯与门廊暖光由统一接口 `setInteriorLightLevel(level)` 驱动 |
| 风 | 风向 / 风速 / 阵风；平滑阵风场同时驱动树木整体轻摆、单株花卉摇曳、实例化草丛倾斜，并在风力 ≥ 0.34 时飘出少量树叶粒子 |
| 雨 | GPU 雨丝（800 滴循环粒子池，受重力与共享风场影响、随雨强连续增减）、地面飞溅涟漪（InstancedMesh）、地表与屋顶湿润（粗糙度与底色变化）、少量水洼与涟漪 |
| 雪 | GPU 点精灵雪花（680 片，随风漂移与摆动）、雪量 / 雪花大小 / 下落速度 / 积雪程度（0~1）可调；通用材质按法线与地面高度在朝上表面与贴地低矮物体上积雪 |
| 霜冻 | 通过通用材质混合在朝上 / 斜向表面形成轻薄泛白与冷色调，强度 0~1 可调，不改变任何几何结构 |
| 晴朗 | 关闭降雨 / 降雪 / 霜冻后湿润、积雪、霜冻平滑消退至 0，粒子停止渲染，原始材质完整恢复；可保留微风 |
| 环境预设 | 夏日午后、春日细雨、秋日黄昏、冬日晨霜、月夜飘雪、深夜风雨；光照与天气可自由组合（日光+雨、日光+雪、月光+霜冻等） |
| 相机 | OrthographicCamera 45° 等距俯视；OrbitControls 旋转 / 缩放；自动缓慢环绕（约 80 s 一圈，拖拽后延迟恢复）；重置视角；按景观包围盒与真实顶点采样自动取景；面板展开时自动避让到安全区；最小缩放保证完整入画 |
| 控制面板 | 自定义 HTML 面板：景观选择、快捷预设、日光 / 月光与时段预设、光照滑块、风 / 雨 / 雪 / 霜开关与参数（含积雪程度、雪花大小、下落速度）、转晴、自动环绕、重置视角；桌面右上停靠，移动端底部抽屉，可收起不遮挡主体；`?ui=0` 隐藏全部界面 |
| 性能 | 单主阴影光（PCFShadowMap 2048²）、统一 `requestAnimationFrame` + deltaTime、固定粒子池复用、天气关闭即隐藏/停止相关计算、共享材质与几何体合并 |

## 交互

| 操作 | 功能 |
| --- | --- |
| 左键拖拽 | 绕景观旋转 |
| 滚轮 | 缩放（最小缩放保持完整入画） |
| 双击画面 / `R` / 面板「重置视角」 | 缓动回到默认 45° 等距视角 |
| 面板「自动环绕」 / `Space` | 开关自动环绕 |
| 右上「环境参数」按钮 | 展开 / 收起控制面板（面板展开时相机自动把沙盘居中原先未遮挡的区域） |
| 面板「转晴」 | 关闭降雨、降雪、霜冻，保留风力 |

## 环境配置

所有效果由统一配置对象驱动，可在运行时通过 `EnvironmentManager` 修改并平滑过渡，无需重建景观：

```js
const environment = {
  lighting: { mode: "sun", preset: "afternoon", intensity: 1.5, elevation: 45, azimuth: 120, temperature: 5600, shadowIntensity: 0.86 },
  wind: { enabled: true, speed: 0.3, direction: 45, gust: 0.1 },
  rain: { enabled: false, intensity: 0.5, wetness: 0 },
  snow: { enabled: false, intensity: 0.5, accumulation: 0, flakeSize: 1, fallSpeed: 1 },
  frost: { enabled: false, intensity: 0.3 },
};
```

- 角度约定：`lighting.azimuth` 与 `wind.direction` 均从 +X 轴朝 +Z 方向计量（0~360°）。
- `lighting.intensity` 是倍率：`1.5` 对应正午方向光 2.7，预设按各自基准强度缩放。
- `rain.wetness` 未降雨时回写当前残余湿润度；降雨时目标湿润度取 `max(rain.wetness, 0.35 + 0.65 × intensity)`，雨停后缓慢蒸发。
- `snow.accumulation` 为积雪目标程度：开启降雪时向它积累，关闭后缓慢融化；通过面板开启降雪且当前为 0 时自动设为 0.6。
- 取值范围（`ENVIRONMENT_LIMITS`，位于 `src/config/sceneConfig.js`）：

| 参数 | 范围 | 默认 |
| --- | --- | --- |
| `lighting.intensity` | 0.3 – 3.0 | 1.5 |
| `lighting.elevation` | 8 – 85° | 45 |
| `lighting.azimuth` | 0 – 360° | 120 |
| `lighting.temperature` | 2500 – 10000 K | 5600 |
| `lighting.shadowIntensity` | 0 – 1 | 0.86 |
| `wind.speed` / `wind.gust` | 0 – 1 | 0.3 / 0.1 |
| `wind.direction` | 0 – 360° | 45 |
| `rain.intensity` / `snow.intensity` / `frost.intensity` | 0 – 1 | 0.5 / 0.5 / 0.3 |
| `snow.accumulation` | 0 – 1 | 0 |
| `snow.flakeSize` / `snow.fallSpeed` | 0.5 – 1.6 / 0.4 – 1.8 | 1 / 1 |

EnvironmentManager 公开方法：`applyPreset(id)`、`applyConfig(patch)`、`setLightingMode(mode)`、
`setLightingPreset(preset)`、`setLightingParam(key, value)`、`setWeatherParam(group, key, value)`、
`clearWeather()`、`getConfig()`、`getState()`。

## 模块结构

```text
src/
  main.js                         入口：装配各模块、统一 rAF 主循环、调试入口 window.__app
  config/
    sceneConfig.js                渲染 / 相机配置、environment 默认值与取值范围
  core/
    RenderManager.js              WebGLRenderer、阴影、色调映射、像素比与窗口尺寸
    SceneManager.js               场景生命周期、景观切换、系统挂载、旧景观资源释放
    EnvironmentManager.js         environment 配置与光照 / 天气 / 表面材质系统协调
  landscapes/
    LandscapeBase.js              景观统一接口、userData 能力遍历、取景采样、默认释放
    LandscapeRegistry.js          景观注册表（id → 构造器）
    CottageLandscape.js           第一期示例景观的组装与环境能力声明
    cottage/                      小屋几何与材质构建模块（house / yard / props / vegetation / base / terrain / materials / layout）
  environment/
    lighting/
      LightingSystem.js           日光 / 月光方向光、半球光、阴影、背景、曝光、内部灯光等级
      lightingPresets.js          清晨 / 正午 / 黄昏 / 月夜预设、色温换算、预设参数生成
    weather/
      WeatherEffect.js            天气效果生命周期基类
      WeatherSystem.js            效果注册、平滑天气状态、共享风场、范围适配
      WindEffect.js               植被摇曳 + 飘动树叶粒子
      RainEffect.js               雨丝 Shader、飞溅涟漪、水洼、湿润表面驱动
      SnowEffect.js               雪花 Shader、积雪表面驱动
      FrostEffect.js              霜冻表面驱动
    materials/
      EnvironmentMaterial.js      通用 PBR 材质包装（湿润 / 积雪 / 霜冻片元混合）
      SurfaceRegistry.js          按 userData 能力收集并包装表面材质，可完整还原
    presets/
      environmentPresets.js       六个环境预设（纯参数组合，不含景观模型）
  controls/
    CameraController.js           正交相机、OrbitControls、包围盒自适应取景、安全区、自动环绕
    GUIController.js              控制面板、键盘快捷键、面板安全区通知
  utils/                          固定种子 PRNG / 值噪声 / 几何体合并与管状体工具
  style.css                       页面与面板样式
scripts/
  build-standalone.mjs            Vite 构建后内联 JS/CSS 生成单文件 HTML
  verify-scene.mjs                Playwright 验收检查与截图
```

### 模块职责与解耦关系

- **Landscape**：只负责几何体、原始材质、空间结构，以及通过 `userData.environment` 声明
  环境响应能力（可湿润 / 可积雪 / 可结霜 / 可受风及摆动参数）；不创建天气粒子、全局光源或控制器。
- **LightingSystem**：只读取 `environment.lighting`，用一盏 `DirectionalLight` + 一盏 `HemisphereLight`
  平滑实现日光 / 月光、色温、阴影与背景；按景观包围盒适配阴影范围；输出内部灯光等级。
- **WeatherSystem / WeatherEffect**：读取 `environment.wind/rain/snow/frost`，维护平滑后的有效状态与
  共享风场；所有粒子范围由当前景观 `getBounds()` / `getGround()` 自动推导；各效果互不依赖、可自由组合。
- **EnvironmentMaterial / SurfaceRegistry**：通过 `onBeforeCompile` 在任意 `MeshStandardMaterial`
  的片元阶段混合湿润（降粗糙度、压暗）、积雪（法线朝上 + 贴地低矮物体）、霜冻（轻薄冷调泛白）。
  强度由 uniform 驱动，归零时与原始材质完全一致；`SurfaceRegistry.restore()` 可把原始材质引用
  完整还原，切换景观或卸载时自动调用。
- **SceneManager**：景观创建、切换、资源释放；切换时按顺序解绑旧景观环境材质 → 释放旧景观 →
  挂载新景观 → 重新绑定环境系统（材质、阴影范围、天气范围）→ 重新计算相机取景。
- **CameraController**：只依赖景观包围盒与顶点采样，不依赖任何具体景观；支持安全区插图（面板遮挡）。

## 扩展指南

### 新增景观

1. 继承 `LandscapeBase` 并实现 `build()`；按需覆盖 `getGround()` 与 `setInteriorLightLevel(level)`。
2. 给需要受环境影响的对象打 `userData.environment` 标签：

```js
// 表面：可被雨淋湿、积雪、结霜
mesh.userData.environment = { wettable: true, snowable: true, frostable: true };

// 可受风对象：kind 支持 "tree"（整体绕根部摆动）、"flower"（单株花朵）、
// "instanced"（InstancedMesh 逐实例倾斜，材质需可实例化）
group.userData.environment = {
  windResponsive: true,
  wind: { kind: "tree", amplitude: 0.024, frequency: 0.9, phase: 0.4 },
};

// 全屏落影等不参与取景 / 包围盒的物件
shadowPlane.userData.excludeFromBounds = true;
```

3. `getGround()` 返回地面范围、高度采样与可选推荐水洼位置：
   `{ minX, maxX, minZ, maxZ, y, heightAt(x, z), puddleSpots: [{ x, z, radius, rotation }] }`。
4. 在 `main.js` 中注册：

```js
registry.register({
  id: "my-landscape",
  name: "我的景观",
  description: "可选说明",
  create: (config) => new MyLandscape(config),
});
```

注册后控制面板的景观下拉框自动出现该选项；`sceneManager.mountLandscape("my-landscape")`（或
`window.__app.switchLandscape`）会依次释放旧景观、重新包装新景观材质、按新包围盒适配光照阴影、
重新计算雨雪粒子体积、水洼位置、风对象与相机取景，无需改动任何环境系统代码。
（验证脚本 `verify-scene.mjs` 动态注册了一个测试小岛来证明这一点。）

### 新增天气效果

1. 继承 `WeatherEffect`，实现 `init(context)`、`update(dt, context)`、`dispose()`，按需覆盖
   `setParams / enable / disable / onLandscapeChanged`。
2. 从 `context` 读取：`root`（天气对象挂载点）、`scene/camera/renderer`、`landscape`、`bounds`、
   `ground`、`surfaces`（表面材质注册表）、`windField`（共享风场）、`weather`（平滑后的有效参数）、
   `time`。粒子资源在 `init` 中一次性创建并复用，方向与速度读取 `context.windField`；
   生成范围读取 `context.bounds / context.ground`，不要写死坐标。
3. 在 `WeatherSystem` 构造函数的注册列表中加入实例：

```js
for (const effect of [new WindEffect(), new RainEffect(), new SnowEffect(), new FrostEffect(), new MyEffect()]) {
  this.register(effect);
}
```

若需要新的配置字段，在 `sceneConfig.js` 的 `ENVIRONMENT_DEFAULT` / `ENVIRONMENT_LIMITS` 与
`EnvironmentManager.normalizeConfig` 中登记，并在 `WeatherSystem.update` 中把配置平滑为有效值后
通过 `context.weather` 暴露。

### 新增光照 / 环境预设

- 光照预设：在 `lightingPresets.js` 的 `sun` 或 `moon` 下增加条目（高度角、方位角、基准强度、
  色温、色调混合、半球光、背景色、曝光、内部灯光等级、阴影强度），面板与 `setLightingPreset` 自动可用。
- 环境预设：在 `environmentPresets.js` 增加完整参数组合即可，禁止包含景观模型引用。

## 验证

```bash
npm run dev -- --port 5188 --strictPort
node scripts/verify-scene.mjs --url http://127.0.0.1:5188/ --out deliverables/checks

# 直接验证单文件 HTML（file://）
node scripts/verify-scene.mjs --file ./微观独栋小屋.html --out deliverables/checks-standalone
```

检查项（57 项）：解耦架构模块、天气效果注册、userData 环境标签、默认配置、低面数渲染、
面板展开 / 收起时沙盘完整入画与居中、自动环绕开关与转动、拖拽 / 滚轮 / 重置 / 缩放下限 / 双击复位、
日光三时段预设、月光模式与冷暖色、夜间建筑内部灯光、日光↔月光平滑过渡、光照参数运行时调整、
风驱动树 / 花 / 草、降雨粒子 / 飞溅 / 水洼 / 湿润、雨强调整、晴朗恢复与材质还原、降雪与雪花参数、
霜冻、原始材质还原与重挂载、六个环境预设、日光+雨 / 日光+雪 / 月光+霜冻自由组合、
动态注册并切换测试景观（相机取景 / 粒子体积 / 材质 / 风对象自动适配）、面板交互、
桌面 / 平板 / 手机视口及移动端面板展开避让、无控制台错误；并输出各预设、组合与视口截图到
`deliverables/checks/`（被根 `.gitignore` 忽略）。

调试入口：`window.__app`（`THREE / LandscapeBase / registry / renderManager / sceneManager /
environmentManager / cameraController / gui / switchLandscape / fastForward(seconds) / getState()`，
兼容别名 `window.__cottage`）。

## 渲染与实现注意

- **屋顶板必须相对山墙斜面沿法线抬高一个板厚**，否则山墙斜面与屋面共面会 z-fighting，屋顶被渲染成米白色。
- 阴影使用 `PCFShadowMap`（r186 中 `PCFSoftShadowMap` 已废弃），`shadowMap.autoUpdate` 保持默认 true。
- 通用材质在片元着色器中用 `dFdx/dFdy(vEnvWorldPos)` 求世界法线判断朝上表面；低矮物体积雪使用
  `uEnvGroundY`（随景观 `getGround().y` 自动更新），因此景观不在地面 y = 0 时也正确。
- 雨雪均使用 GPU 粒子：雨为 `LineSegments` + 顶点着色器解析下落与风偏，雪为 `Points` +
  顶点 / 片元着色器；粒子数与可见比例由强度连续控制，关闭时隐藏 mesh 并跳过 uniform 更新。
- 相机取景使用景观真实顶点采样（`LandscapeBase.getFitSamples()`）求投影轮廓中心与一周最大视幅，
  避免包围盒“虚角”导致构图偏移；观察中心在水平面内固定在景观中心，自动环绕不偏心。
- 单文件构建脚本内联 JS/CSS 时必须使用函数式 `String.replace`，否则压缩代码中的 `$&` 等序列会被当成替换模式。
- 全部几何体、材质、落影贴图程序化生成；围栏与草丛使用 `InstancedMesh`，静态构件按材质合并。
