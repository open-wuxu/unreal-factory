# 微观独栋小屋

一座完全程序化生成的 Low Poly 微缩庭院沙盘：米白外墙、深棕坡屋顶的独栋小屋，
配木露台、石板小院、低矮木围栏与三棵高低错落的树，整体置于分层泥土与岩石的方形底座上。
需求提示词见 [`prompt/微观独栋小屋.md`](../../prompt/微观独栋小屋.md)。

## 直接打开

- **单文件 HTML（可离线双击打开）**：[`微观独栋小屋.html`](./微观独栋小屋.html)
  已内联 Three.js 与全部场景代码，无需服务器或网络；`dist/微观独栋小屋.html` 为同一份构建产物。

## 开发

```bash
cd material/微观独栋小屋
npm install
npm run dev            # http://localhost:5173
npm run build          # 产物输出到 dist/，base 为 "./"
npm run build:single   # 构建并生成根目录与 dist/ 下的单文件 HTML
npm run preview
```

环境：Node.js ≥ 20.19、支持 WebGL 2 的桌面浏览器。唯一运行时依赖是 `three@0.186.0`。

## 交互

| 操作 | 功能 |
| --- | --- |
| 左键拖拽 | 绕沙盘旋转 |
| 滚轮 | 缩放（最小缩放即完整入画，不会把沙盘缩出画面） |
| 双击画面 / `R` / 「重置视角」 | 缓动回到默认 45° 等距俯视 |
| 「自动环绕」 / `Space` | 开关约 80 秒一圈的缓慢自动环绕 |

拖拽或缩放时自动环绕会暂停，松手约 2.6 秒后自动恢复。平移已禁用，轨道中心取沙盘投影的
视觉中心；正交视锥按画面宽高比自动适配（竖屏时按最小水平宽度放宽），保证任何窗口比例下
整座沙盘始终完整呈现。

## 场景内容

- **独栋小屋**（`src/world/house.js`）：一层五边形截面墙体（含山墙）、双坡深棕屋面、
  屋脊压条、瓦楞、檐口封板与烟囱；木门（门框、嵌板、门顶小窗、门把手）、五扇木框窗
  （正面两扇 + 东西侧窗 + 背部窗）、山墙圆窗、右侧窗台花箱、门旁壁灯；带台阶、栏杆与
  门垫的木质露台。
- **院落**（`src/world/yard.js`）：低矮木围栏（实例化立柱与双层横栏）、双柱门楣院门与
  半开的木门扇、从露台台阶经院门延伸至底座边缘的 11 块石板小路。
- **庭院道具**（`src/world/props.js`）：八角木桌（含桌心陶盆花）、两把带靠背的木椅。
- **植被与自然点缀**（`src/world/vegetation.js`）：东侧三棵由后向前依次变矮的低多边形小树、
  灌木、低多边形石块、实例化草丛、零星野花，以及房屋旁带木框的 11 株花坛。
- **微缩底座**（`src/world/base.js`、`src/world/terrain.js`）：12 × 12 方形底座，顶面为
  32 × 32 非索引三角面 + 逐面顶点色的草坡（院落内平整，外围渐起并回落到边缘）；侧面
  自上而下为草皮、表土、黏土、岩石四层低多边形岩层，岩层中嵌有外凸石块；底部封板与
  Canvas 逐像素生成的柔和落影。

## 视觉与光照

- Low Poly 低多边形风格，莫兰迪柔和配色：`#ece7dc` 浅米色纯色背景、鼠尾草绿草地、
  `#f4ecdc` 米白墙面、`#614535` 深棕屋顶、暖木色门窗与围栏。
- 正交相机（`OrthographicCamera`）默认沿 `(1, 1, 1)` 方向 45° 等距俯视，`controls.update(delta)`
  由 `THREE.Timer` 驱动，自动环绕与帧率无关。
- 光照仅用 `DirectionalLight`（暖白主光，来自左前上方）+ `HemisphereLight`（暖白天光 /
  地面反弹），`PCFShadowMap` 2048² 柔和阴影，`NeutralToneMapping` 保持柔和色彩。
- 所有几何、材质均由 Three.js 原生几何体与程序化 Canvas 生成，无任何外部模型、贴图或素材。
- 场景约 2.2 万三角面、约 170 次绘制调用；围栏、草丛使用 `InstancedMesh`，房屋、道具、
  花坛等按材质合并几何体；树木随微风极轻摆动（±0.4° 以内）。

## 模块结构

```text
src/
  main.js            渲染器、正交相机、OrbitControls、自动环绕/复位缓动、主循环
  config.js          背景/灯光色、相机基准与构图参数、房屋/院落布局常量
  ui.js              HUD 按钮绑定与 WebGL 2 回退
  style.css          HUD 与回退提示样式
  utils/
    random.js        固定种子 PRNG 与 2D 值噪声
    geometry.js      Box 定位、几何体归一化合并、低多边形树干/枝杈管状体
  world/
    index.js         装配沙盘与 DirectionalLight + HemisphereLight
    materials.js     共享莫兰迪材质表
    terrain.js       底座分层定义与地形高度函数 terrainHeight(x, z)
    base.js          草坡顶面、四层岩层侧面、嵌入石块、底部与落影
    house.js         小屋主体、坡屋顶、门窗、烟囱、花箱、露台与栏杆
    yard.js          木围栏、院门、石板小路
    props.js         木桌与两把椅子
    vegetation.js    三棵树、灌木、石块、草丛、野花与花坛
scripts/
  build-standalone.mjs   Vite 构建后内联 JS/CSS 生成单文件 HTML
  verify-scene.mjs       Playwright 冒烟检查、交互验证与多视口截图
```

## 验证

```bash
npm run dev -- --port 5188 --strictPort
node scripts/verify-scene.mjs --url http://127.0.0.1:5188/ --out deliverables/checks

# 直接验证单文件 HTML（file://）
node scripts/verify-scene.mjs --file ./微观独栋小屋.html --out deliverables/checks-standalone
```

检查项包括：渲染面数与绘制调用、默认视角及多种视口下沙盘完整入画、自动环绕开关与转动、
空格切换、拖拽旋转、滚轮缩放、缩放下限、重置按钮与双击复位、无控制台错误；并输出多角度
与桌面/平板/手机视口截图到 `deliverables/checks/`（被根 `.gitignore` 忽略）。

调试入口：`window.__cottage`（`renderer / scene / camera / controls / world / resetView /
setAutoOrbit / setView(azimuthDeg, polarDeg, zoom)`）。
