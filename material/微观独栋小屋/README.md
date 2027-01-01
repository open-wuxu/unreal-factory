# 微观独栋小屋 · 地理环境驱动的微缩景观模拟系统

一套轻量级、模块化、地理环境驱动的 Three.js 3D 微缩景观模拟系统。
第一期以 Low Poly 独栋小屋微缩庭院作为示例景观，能够根据真实地理位置、景观朝向、日期、时间、
节气、气候、气象与水文条件，动态推导并展示光照、天气、地表与水文变化。

景观模型与环境系统完全解耦；地理、时间、天文、气候、气象、水文各自独立，通过统一环境状态驱动视觉表现。

需求提示词见 [`prompt/微缩景观引擎/气象引擎升级.md`](../../prompt/微缩景观引擎/气象引擎升级.md)
（第一期基础能力见 [`prompt/微缩景观引擎/微缩场景引擎.md`](../../prompt/微缩景观引擎/微缩场景引擎.md)）。

## 快速开始

```bash
cd material/微观独栋小屋
npm install
npm run dev            # http://localhost:5173
npm run build          # 常规 Vite 构建，产物在 dist/（base 为 "./"）
npm run build:single   # 构建并内联为单文件 HTML（根目录与 dist/ 各一份）
npm run preview
```

- **单文件 HTML（可离线双击打开）**：[`微观独栋小屋.html`](./微观独栋小屋.html)，
  `dist/微观独栋小屋.html` 为同一份产物。
- 环境要求：Node.js ≥ 20.19、支持 WebGL 2 的桌面浏览器；唯一运行时依赖是 `three@0.186.0`。
- 无外部模型 / 图片 / 字体 / 音乐：几何、材质、落影贴图、粒子、雾贴图全部程序化生成。

## 功能一览

| 范畴 | 能力 |
| --- | --- |
| 景观 | 精细化 Low Poly 微缩庭院：分层木瓦双坡屋顶（椽尾 / 博风板 / 封檐板 / 屋脊饰）、檐沟与落水管、砖石烟囱、石基灰泥墙、凹入式门窗与鼠尾草绿百叶窗、双窗台花箱、东墙攀援藤蔓、拼板木露台（龙骨支撑 / 栏杆 / 台阶）、尖顶围栏与双扇栅栏院门、不规则倒角石板路与碎石、拼板木桌椅（花瓶 / 茶杯）、长椅、信箱、洒水壶、石质鸟浴盆、分层花坛、两丛开花观赏灌木、三棵带树根与枝干的多簇树冠树、实例化草丛 / 高草 / 草甸小花 / 莲座地被 / 野花、裸土斑块、柴堆 / 储物箱 / 庭院路灯 / 陶盆等生活细节与四层地层底座；支持绕 Y 轴旋转景观朝向，不改变真实太阳方位 |
| 地理 | 纬度 −90°~90°、经度 −180°~180°、海拔、景观朝向 0~360°、IANA 时区、坡度 / 坡向、地表类型、8 种气候区域；城市预设（天津 / 东京 / 海南 / 哈尔滨 / 拉萨 / 新加坡 / 悉尼 + 伦敦 / 罗马 / 特罗姆瑟 / 乌鲁木齐） |
| 时间 | 年月日时分秒、本地时区换算（含夏令时）、日期 / 时间 / 当日进度条、暂停继续、±1 小时步进、1× / 10× / 60× / 3600× 倍速、实时同步；模拟时间与渲染帧率解耦 |
| 天文 | NOAA 太阳位置（高度角 / 方位角 / 赤纬 / 时角 / 日出日落 / 正午高度 / 白昼时长 / 极昼极夜 / 三级晨昏蒙影）；近似月球轨道（高度角 / 方位角 / 月相 / 照明比例 / 月出月落）；昼夜阶段（黎明 / 日出 / 清晨 / 正午 / 午后 / 日落 / 黄昏 / 蓝调时刻 / 夜晚 / 白夜） |
| 节气 | 完整二十四节气，按太阳视黄经每 15° 精确求解（非固定日期），显示当前 / 上一 / 下一节气、距下一节气时间、进度、太阳黄经与南北半球季节 |
| 气候 | 8 个气候型参数表（温带大陆性 / 温带季风 / 亚热带季风 / 热带 / 高原 / 地中海 / 寒带 / 温带海洋性）；年均温、季节振幅、昼夜温差、湿度、降水月分布、风速、云量、积雪倾向；海拔递减率 6.5 °C/km；支持配置覆盖 |
| 气象 | 11 项参数（气温、地表温度、湿度、气压、风速、风向、阵风、云量、降水强度、降水类型、能见度）；自动模拟（气候平均态 + 确定性随机种子）/ 手动覆盖 / 真实数据接口（不可用或过期时明确回退模拟并显示来源与更新时间） |
| 太阳 / 月亮光照 | 根据太阳高度 / 方位、月亮高度 / 方位 / 月相、云量、降水、能见度动态推导方向光、色温、半球光、背景、曝光与室内灯光；太阳或月亮低于地平线时方向光强度为 0；仍提供手动光照预设用于艺术调试 |
| 风 | 统一共享风场（m/s 风速 + 气象来向风向 + 阵风波动），同时驱动树木 / 花卉 / 草丛、雨丝倾斜、雪花漂移、水洼涟漪与水文蒸发 |
| 雨 | 0~80 mm/h 连续控制 GPU 雨丝（800 滴粒子池）、地面飞溅、水洼涟漪、地表湿润、径流与积水；雨停后随温度 / 湿度 / 日照 / 风 / 渗透逐渐蒸发 |
| 雪 | 点精灵雪花（680 片）、随风漂移；降雪逐渐形成地表 / 屋顶 / 植被积雪（非瞬间覆盖）；SWE 与覆盖率随时间连续累积、升温融化并产生地表水 |
| 霜 / 露 | 由空气温度、地表温度、湿度与露点估算：低温高湿形成薄霜（薄层泛白，区别于积雪），暖地表高湿形成凝露（细微高光） |
| 雾 | 由能见度、湿度、露点差与风速估算；`scene.fog` 轻微衰减（密度封顶不遮住模型）+ 景观范围内低位薄雾精灵随共享风场漂移 |
| 水文 | 24×24 网格水量平衡（固定 1 模拟秒步长）：降水输入 → 截留 → 下渗 → 洼蓄 / 积水 → 最陡下降（D8）径流 → 蒸发；屋顶作为独立集水顶面经屋檐锚点排水；低洼汇水点蓄满溢流；积雪 / 融雪进入水量平衡；实时诊断闭合误差 |
| 地表材质 | 52 个包装材质 / 166 个网格：湿润变深降粗糙度、凝露高光、积雪朝上覆盖、薄霜、植被季节色；能力按原始材质 + 能力组合独立包装，支持 `restore()` 完整还原 |
| 控制面板 | 六分页（场景 / 地理 / 时间 / 天气 / 水文 / 视角）：典型场景预设、环境过程演示、城市与地理输入、日期时间与节气、气象来源与滑块、水文与水量平衡、光照覆盖与视图开关 |
| 场景外围 | 真北朝上指南针（景观朝向箭头、太阳 / 月亮方位标记、相机视线扇形）、环境仪表盘（位置 / 节气 / 天文 / 天气 / 水文摘要）、可显示太阳轨迹与水文调试网格 |
| 性能 | 单主方向光 + PCFShadowMap 2048²、固定粒子池、`InstancedMesh`、几何合并、共享材质；约 5.6 万三角形 / 约 330 draw calls（验收脚本实测 56,354 / 327，预算上限 60,000 / 400）；所有新增构件按材质合并，不新增光源、后处理或动画循环 |

## 交互

| 操作 | 功能 |
| --- | --- |
| 左键拖拽 / 滚轮 / 双击 | 旋转 / 缩放 / 复位正交等距视角 |
| `Space` / `R` | 切换自动环绕 / 重置视角 |
| 右上「环境参数」 | 展开 / 收起控制面板（展开时相机自动把沙盘居中到未遮挡区域；移动端底部抽屉展开时悬浮图层自动让位） |
| 面板「场景」 | 8 个典型场景预设（只组合地理 + 时间）+ 6 个环境过程演示（按现实秒数自动推进，可停止） |
| 面板「地理」 | 城市、经纬度、海拔、时区、气候区域、地表类型、坡度 / 坡向输入与景观朝向滑块 |
| 面板「时间」 | 日期 / 时间 / 当日进度、±1h、暂停、倍速、实时同步、节气跳转与天文信息 |
| 面板「天气」 | 自动 / 手动、离线 / 真实数据、10 个天气条件预设、10 项气象滑块与降水类型 |
| 面板「水文」 | 湿润 / 土壤 / 积水 / 积雪 / 霜 / 露 / 累计量 / 蓄水与水量平衡诊断；可重置水文 |
| 面板「视角」 | 景观选择、自动环绕、重置视角、指南针 / 太阳轨迹 / 水文调试层开关、手动光照预设与滑块 |
| `?ui=0` | 隐藏全部界面，用于干净截图 |

## 典型场景预设

| 预设 | 地理 | 时间 | 说明 |
| --- | --- | --- | --- |
| 天津 · 夏至 · 正午 | 天津 | 2027-06-22 12:00 | 夏至后正午，太阳高度约 74° |
| 天津 · 冬至 · 清晨 | 天津 | 2027-12-23 07:40 | 冬至后清晨低角度暖阳 |
| 东京 · 春分 · 日落 | 东京 | 2027-03-21 17:55 | 春分日落前后，蓝调时刻与暖灯 |
| 海南 · 大暑 · 午后 | 三亚 | 2027-07-23 15:00 | 低纬高太阳高度角 |
| 哈尔滨 · 大雪 · 深夜 | 哈尔滨 | 2027-12-07 23:00 | 高纬冬夜与月光 |
| 拉萨 · 秋分 · 黄昏 | 拉萨 | 2027-09-23 20:00 | 高原稀薄大气与暮色 |
| 新加坡 · 夏至 · 午后 | 新加坡 | 2027-06-22 15:00 | 赤道附近昼长变化极小 |
| 悉尼 · 一月 · 清晨 | 悉尼 | 2027-01-15 07:00 | 南半球盛夏清晨 |

> 预设只负责地理与时间；天气由「天气」分页的天气条件预设（晴朗微风 / 多云 / 春日细雨 / 夏日阵雨 /
> 暴风雨 / 降雪 / 暴雪 / 清晨薄雾 / 晴冷霜夜 / 雨夹雪）或手动滑块独立配置，不绑定城市。
> 环境过程演示：从清晨到深夜、从晴朗到降雨、从降雨到雨后放晴、从降雪到积雪融化、
> 从夜间降温到清晨结霜、从春分到冬至的日照变化。

## 景观精细化升级（Low Poly × 精致微缩模型）

在不改变场景布局、相机交互、地形基准（`terrainHeight` / `heightAtLocal`）与任何气象接口的前提下，
对 `src/landscapes/cottage/` 下的景观模型做了精雕细琢，风格保持 **Low Poly × 精致微缩模型 × 乡村庭院**。

### 主要视觉优化

- **屋顶**：7 排上下错缝的木瓦合并为单个顶点色网格（逐片轻微色差 / 高低错落，约 180 片 2.1k 三角形）；
  新增屋脊梁 + 压顶板 + 两端脊饰、檐口封檐板、山墙博风板、前后各 7 根檐下木椽；烟囱增加石质泛水套座、
  交错凸出的砖块、顶部盖板、收口砖座与两个陶土烟囱帽。
- **墙体与门窗**：两级石质基座 + 压顶线脚、加厚角柱、山墙底部横向线脚；门窗套线加厚并外凸，玻璃相对套线内凹，
  新增内窗扇细框、窗楣与加宽窗台；五扇矩形窗均配鼠尾草绿木百叶窗（底板 + 内凹面板 + 上下横档），两扇前窗各挂
  一组窗台花箱（左右花色不同）；门扇带凹板分区、玻璃小窗、背板把手与铰链；前檐新增铜色檐沟，右前墙角落水管
  经弯头接檐沟并带管卡与出水口；东墙前角植有攀援藤蔓（细茎贴墙 + 渐疏的叶簇）；保留原 `glass` / `lampGlow`
  夜间发光材质与 `setInteriorLightLevel()` 控制逻辑不变。
- **露台**：7 块带缝木板逐块错缝断开；周边梁 + 内部龙骨 + 短柱石垫构成可见支撑；台阶改为拼板踏板 + 踢板 + 侧板；
  栏杆含角柱、带柱帽的开口立柱、出挑扶手、下横梁与竖向栏杆条；露台角落新增陶盆绿植。
- **树木与植被**：三棵树改为弯曲主干 + 4–3–3 条板根状树根 + 多级主枝 / 细枝 + 9–11 个共享变形叶簇（5 种不规则
  低多边形叶簇变体，按材质合并），并在树冠外缘补充小簇打破球形轮廓；灌木改为每个 4 簇、5 种叶色；新增两丛
  开花观赏灌木（低矮叶簇 + 12 个绣球状浅色花簇）；野花改为 5 瓣 / 7 瓣雏菊 / 4 瓣杯形三类简化花瓣几何体 + 花心 +
  茎叶；花坛加厚双层木框 + 压顶 + 角柱柱帽 + 起伏土面 + 高低四排花卉 + 边缘碎石。
- **草地**：草丛改为交叉三角叶片几何体，分矮丛与高草两类 `InstancedMesh`（约 330 丛），按噪声聚类分布，
  并沿围栏两侧、石板路边缘、树根周围专门布置；新增 6 处贴合地形的裸土斑块（树根 / 角落 / 院门外）；
  新增草坪零星草甸小花（约 88 朵贴地 5 瓣小花，实例化）与 16 处树根 / 鸟浴盆 / 围栏角落的莲座状地被叶丛（实例化）。
- **围栏 / 院门 / 步道**：立柱改为方柱 + 四棱锥尖顶（实例化），横条加厚，新增木销节点与柱脚石块；
  院门加粗门柱（石垫 + 柱帽）、双层门楣 + 斜撑 + 小坡顶盖，改为两扇半开的木栅栏门（含斜撑与金属铰链）；
  步道由 9 块不规则多边形石板组成，带倒角、真实厚度、高度 / 颜色差异与自然缝隙，两侧及缝隙散落碎石。
- **庭院生活**：木桌改为 4 块拼板桌面 + 桌裙 + 横撑桌腿，桌面有陶瓶插花与茶杯茶碟；两把木椅带拼板座面、
  一体式靠背立柱、横板与竖条、腿部横撑；沿东墙新增柴堆，屋侧新增木质储物箱，步道与花坛旁新增两盏庭院路灯
  （复用 `lampGlow` 材质，随夜晚亮起），屋前与露台新增陶盆绿植；花坛前新增带扶手与靠背的拼板木长椅，
  院门内新增小坡顶木信箱（含侧旗与金属搭扣），草坪上新增黄铜洒水壶与石质鸟浴盆（水面为低粗糙度反光材质）。
- **地层与材质**：侧面岩层细分为更多行 / 段，加入水平层理色带、黏土 / 表土碎石、更大的岩层石块与半嵌孤石，
  四角 / 顶底保持齐平；新增 `textures.js` 用 Canvas 逐像素生成 7 张固定种子、可平铺的程序化贴图（木纹、灰泥、石材、
  瓦面、泥土、树皮、地表颗粒），分别赋予木材 / 墙面 / 石材 / 屋面 / 土壤 / 树皮与底座，并按材质区分
  roughness / metalness（水体 0.12 / 玻璃 0.16 / 金属 0.42 / 陶盆 0.88 / 百叶窗 0.88 / 灰泥 0.95 / 土壤 0.98 等）。
- **外层草坡**：围栏外新增 5 块孤石与伴生碎石，石板路周边碎石增至 72 颗，树冠外缘增补叶簇，让自由旋转后
  的背面与边缘同样有细节可读。

### 性能优化说明

- 木瓦、檐口、墙体装饰、门窗、露台、围栏节点、院门、石板与碎石、桌椅、花坛、家具与生活装饰全部按材质
  `mergeParts` 合并为静态网格；树干 / 树根 / 枝干合并为一个网格，叶簇按叶色合并。
- 草丛（矮丛 + 高草 + 草甸小花 + 莲座地被）共 4 个 `InstancedMesh`；围栏立柱与横条使用 `InstancedMesh`；
  叶簇变体几何体与材质在树木 / 灌木 / 开花灌木 / 石块 / 藤蔓间共享；花朵保留独立网格以复用现有 `WindEffect`
  单株摆动接口（`windResponsive` 51 个）。
- 不新增任何光源、后处理、动画循环或逐帧几何重建；程序化纹理在 `createMaterials()` 中生成一次，
  随 `LandscapeBase.dispose()` 统一释放。
- 验收实测：56,354 三角形 / 327 draw calls（上限 60,000 / 400），169 个环境描述符（166 个完整表面）。

### 气象兼容性验证结果

- 所有新增标准材质网格自动获得 `wettable / snowable / frostable / dewable` 能力并接入 `SurfaceRegistry`：
  雨天湿润 / 积水、雪天屋顶与地表积雪（含百叶窗、长椅、信箱、鸟浴盆等）、霜冻、凝露、植被季节色
  （`leafA–E`，含藤蔓与开花灌木叶簇）均正常（`npm run verify:scene` 60/60 通过）。
- 新增树木沿用 `windResponsive + kind: "tree"`，花卉沿用 `kind: "flower"`，草丛 / 草甸小花 / 莲座地被使用
  `kind: "instanced"`，由现有共享风场驱动；新增网格正常投射 / 接收现有方向光阴影；夜间窗玻璃、壁灯、两盏
  庭院路灯均由原 `lampGlow` / `setInteriorLightLevel()` 驱动。
- 未修改 `environment/`、`hydrology/`、`weather/`、`astronomy/`、`climate/`、`geography/`、`time/`、`core/`、
  `rendering/`、`controls/`、`ui/` 等任何气象引擎文件；地面高度基准 `terrainHeight()`、地表分区范围、
  屋顶集水锚点与 4 处浅洼地保持不变（屋顶面积仍为 18.32）。院落内不人为改动高度基准，地表微起伏以
  贴地装饰几何（裸土斑块、碎石、草丛）表达，避免影响水文网格与积水高度。

## 坐标与角度约定

- **世界坐标**：X 轴向东，Z 轴向南（真实正北 = 世界 −Z），Y 轴向上；1 世界单位 ≈ 1 米。
- **方位角**：天文方位角、气候风向、景观朝向统一为**真北 0°，顺时针增加**（0° 北 / 90° 东 / 180° 南 / 270° 西）。
- **景观朝向 `orientation`**：景观正面（局部 +Z）所指方位角；`group.rotation.y = π − orientation`。
  默认 180°（坐北朝南）。旋转景观只旋转景观组，世界坐标中的太阳 / 月亮方位与光源方向保持不变。
- **气象风向 `windDirection`**：气象学“来向”。风从 90°（东）吹向 270°（西）时，世界流向向量 x < 0。
  视觉风场与雨丝 / 雪花 / 水洼涟漪共用 `WeatherEffects.windField`。
- **手动光照方位角**（仅「视角 → 光照（艺术调试）」）：沿用旧约定“从 +X 起朝 +Z”，内部 +90° 换算为真北方位；
  面板显示时已换算回真北角度。

## 模拟原理

### 1. 时间与分层更新

`SimulationClock` 显式区分现实时间（秒）、模拟时间（现实时间 × 倍速）与渲染帧计数，不把渲染帧率与模拟时间绑定。
每帧最多执行 `maxSubsteps = 120` 个固定步长（1 模拟秒），超出时同步压低本帧模拟时间，保证时间显示、天文、气象、
水文一致（极端低帧率下模拟倍速略低于标称值）。

- 每帧：天文状态、光照平滑、表面视觉过渡、天气粒子、太阳轨迹、相机。
- 固定 1 模拟秒：`WeatherSystem.update` 与 `HydrologySystem.step`。
- 按日缓存：`ClimateSystem.evaluate` 只在本地日期 / 地理参数变化时重算。
- 时间跳转（手动改时、节气跳转、场景 / 城市预设、±1h、实时同步）后：立即重算天文 / 气候 / 气象，
  **将水文重置为初始平衡态**（土壤含水 32%、无积水 / 积雪 / 霜 / 露，累计量清零，`resetReason` 记录原因），
  同步立即对齐光照与粒子强度。
- 时间倍速预设：1× / 10× / 60× / 3600×；支持暂停 / 继续 / 前进 / 回退 / 实时同步。

### 2. 太阳

`astronomy/SunCalculator.js` 使用 NOAA Solar Calculator 低精度公式：儒略世纪 → 几何平黄经 / 平近点角 →
中心差 → 真黄经 / 视黄经 → 黄赤交角 → 赤纬与时差；由 UTC 分钟、经度与时差求真太阳时与时角，
再以 ENU 分量求高度角与真北方位角。日出 / 日落使用 −0.833°（含大气折射与视半径），
并计算民用 −6° / 航海 −12° / 天文 −18° 晨昏蒙影；高纬度自动处理极昼 / 极夜。

- 修改纬度 → 太阳轨迹与昼长变化（如 2027-06-22 赤道昼长 12.1 h、60°N 昼长 18.9 h）。
- 修改经度（同一本地时刻）→ 时角按 4 分钟 / 度变化。
- 经度 117.2°E、时区 UTC+8 的天津太阳正午约 12:14（时差与经度共同决定）。

### 3. 月亮

`astronomy/MoonCalculator.js` 使用低精度月球轨道根数 + 开普勒方程 + 主要摄动项求地心黄经 / 黄纬，
转为赤道坐标后由恒星时求时角、高度角与方位角；月相为日月黄经差（0 新月 / 0.25 上弦 / 0.5 满月 / 0.75 下弦），
照明比例 `(1 − cos 距角)/2`；月出月落按 10 分钟步长扫描当地日内高度过零点线性插值。
精度约 1~2°，用于展示与光照驱动而非专业历表。

### 4. 二十四节气

`time/SolarTermSystem.js` 由太阳视黄经每 15° 一个节气精确求解：当前节气取黄经已越过且最近的起点，
当前 / 下一节气时刻通过“估计 + 二分”求黄经穿越时刻（返回上界确保位于交界之后）。
春分 0°、夏至 90°、秋分 180°、冬至 270°。季节按北半球节气区间定义，南半球做春↔秋、夏↔冬互换。

节气只作为气候背景（季节标签、植被季节色、气候降水的日历年相位）的参考，不直接开关天气：
霜降不必然结霜，大雪不必然下雪，夏至也不必然最热。

### 5. 气候

`climate/ClimateProfiles.js` 是 8 个气候型的可解释参数表（参考海拔处年均温、季节振幅、昼夜温差、
基准湿度、湿度季节增量、云量、风速、12 月降水相对权重、积雪倾向、植被季节强度）。
`ClimateSystem` 计算季节相位 `cos(2π(doy − 200)/365.24)`（南半球峰值日平移半年）、
海拔修正 `−6.5 °C × (elevation − referenceElevation)/1000`、当月降水权重归一化 `precipFactor`。
可通过城市预设的 `climateOverrides` 或 `climate.setProfileOverrides(id, overrides)` 覆盖参数。

### 6. 气象

`weather/WeatherSystem.js` 三种来源：

1. **自动模拟（离线）**：在气候日背景上叠加确定性一维平滑值噪声（世界日序 × 不同频率与种子通道）：
   云量、湿润信号（超过季节阈值时产生降水）、温度距平、风速系数、风向、湿度扰动。
   昼夜温度曲线 05:00 最低、14:30 最高；降水使气温略降并使湿度 / 云量升高；露点用 Magnus 公式；
   能见度随降水指数下降，并在高湿、露点差小、风速低时形成辐射雾。相同地理种子 + 日期时间 → 结果完全一致。
2. **手动覆盖**：用户调整任一气象滑块（或天气条件预设）即进入手动模式；降水类型可选自动（按气温判断雨 / 雪 / 雨夹雪）或强制。
3. **真实数据接口**：`env.setRealDataProvider({ name, fetchWeather(ctx) })`，`fetchWeather` 返回
   `{ temperature, humidity, pressure, windSpeed, windDirection, gust, cloudCover, precipitation, precipitationType, visibility, surfaceTemperature, updatedAt }`；
   通过 `env.refreshRealData()` 拉取。未配置、抛错或观测超过 30 分钟有效期（`maxObservationAgeMs`）时明确回退离线模拟，
   并在 `weather.dataSource` / `fallbackReason` / `updatedAt` 与面板中展示。

### 7. 光照

`environment/lighting/LightingSystem.js` 在自动模式下按太阳高度角采样天空色带（夜晚 / 晨昏 / 蓝调 / 金色 /
低角度 / 上午 / 正午）与色温（1900 K → 5900 K），并叠加云量、降水、能见度衰减：

- 太阳高度角 > 0° 才产生直接日光，强度 `∝ smoothstep(0→7°, alt) × 高度增强 × 云 / 雨 / 雾衰减`；
- 太阳低于地平线且月亮在地平线以上时，按月亮高度、照明比例（月相）、云量产生冷色直接月光；
- 月亮低于地平线且太阳在夜间时方向光强度为 0，仅保留半球环境光，保证夜景可读；
- 室内灯光等级在太阳高度 8°→−4° 间渐亮，并受云量 / 降水 / 雾轻微提前点亮；
- 平滑使用现实时间指数逼近（自动模式 λ=3.4，手动 λ=2.2）；时间跳转时立即对齐。

手动覆盖保留清晨 / 正午 / 黄昏 / 月夜预设及强度、高度角、方位角、色温、阴影强度滑块。

### 8. 地表水文

`hydrology/HydrologySystem.js` 在当前景观地面范围建立 `24×24` 网格（默认 0.5 m 单元），
单元格高度 = `getTerrain(x,z).height` + 厘米级确定性微起伏 − 景观声明的浅洼地高斯凹陷；
流向用 `RunoffModel.buildRunoffRouting` 以最陡下降（D8）预计算，水流只能流向更低单元，边界单元排出系统。

每个固定步长：

1. 屋顶集水：由 `getEnvironmentAnchors().roofs` 提供面积与 4 个屋檐锚点；屋面雨水膜 / 融雪以指数速率排向锚点所在网格。
2. 地面单元：降水先填截留容量 → 穿落雨 + 融雪 + 屋顶来水进入地表 → 下渗（受下渗率与土壤剩余容量限制）→
   超过洼蓄容量的水按流向转移；低洼汇水点额外保留约 2.5 mm 后溢流为径流。
3. 蒸发：由气温、湿度饱和差、太阳高度与风速计算潜在蒸发，依次从截留、积水、土壤取水。
4. 融雪：`max(0, 气温)×0.65 + 太阳因子×0.55` mm/h（屋顶 ×1.15），融水成为地表水。
5. 霜 / 露：`surfaceTemperature < 0.5 °C` 且湿度 ≥ 60% 且露点 ≥ 地表温度 − 2 °C 时凝华成霜；
   `surfaceTemperature > 0.5 °C` 且高湿且露点接近地表温度时凝露；升温 / 日照 / 干燥消退。
6. 湿透度：只有液态降水、融雪水或外来径流才增加地表湿润度；降雪本身不计入湿润度。
7. `WaterBalance` 记录面积平均的输入、蒸发、径流与蓄水变化，可诊断闭合误差（验收要求 < 1e-4 mm）。

地表参数表（`hydrology/WaterBalance.js`）：

| 类型 | 下渗 mm/h | 洼蓄 mm | 截留 mm | 土壤容量 mm | 排水系数 | 蒸发系数 | 积雪容量 mm SWE |
| --- | --- | --- | --- | --- | --- | --- | --- |
| grass 草地 | 18 | 2.0 | 1.2 | 70 | 0.35 | 0.9 | 55 |
| soil 土壤 | 28 | 3.0 | 0.6 | 95 | 0.2 | 0.8 | 50 |
| stone 石板路 | 2.5 | 0.8 | 0.15 | 6 | 0.85 | 1.15 | 22 |
| wood 木平台 | 1.5 | 0.7 | 0.15 | 5 | 0.9 | 1.1 | 20 |
| roof 屋顶 | 0 | 0.5 | 0.05 | 1 | 0.97 | 1.3 | 30 |
| rock 岩石 | 0.8 | 0.5 | 0.1 | 3 | 0.95 | 1.0 | 18 |
| water 水面 | 0 | 50 | 0 | 0 | 0.1 | 1.5 | 10 |
| vegetation 植被 | 14 | 2.2 | 1.6 | 55 | 0.4 | 0.95 | 45 |
| wall 墙体 | 0 | 0.4 | 0.05 | 1 | 0.95 | 1.2 | 15 |

小屋景观的地表分区：建筑与屋檐投影为 `roof` 障碍（降水由屋面集水区收集），木露台 `wood`，石板路 `stone`，
花坛 `soil`，其余院落与草坡 `grass`；4 处浅洼地作为推荐水洼位置。积雪覆盖率按单格 SWE 在
0.08~1.38 mm 之间线性渐增（避免开启降雪瞬间全覆盖）；积雪容量 2 倍后多余雪转为地表水。

### 9. 风场与天气视觉效果

`environment/weather/WeatherEffects.js` 读取气象模型的风速 / 风向 / 阵风并平滑为世界风场向量
（`windField = { x, z, strength, speed, direction, gust }`，`strength = clamp(windSpeed/8, 0, 1.6)` 叠加阵风），
所有效果共享同一风场：

- `WindEffect`：通过 `userData.environment.wind` 驱动树木 / 花卉 / 实例化草丛；风力 ≥ ~2.7 m/s 时飘落少量叶片。
- `RainEffect`：GPU 雨丝 `uWind = windField × 4.2`；飞溅实例；水洼池（28 个）位置来自水文积水网格，
  雨停后随积水蒸发缩小直至隐藏；12 个同心涟漪共享材质。
- `SnowEffect`：点精灵 `uWind = windField × 1.8`；强度来自降水 mm/h 与降水类型。
- `FrostEffect`：状态追踪（霜由水文计算，材质由 `SurfaceResponse` 驱动）。
- `FogEffect`：`scene.fog` 密度上限 0.028（不遮住模型）+ 14 个低位薄雾精灵限定在景观范围，随共享风场漂移。

### 10. 地表材质响应

`environment/materials/EnvironmentMaterial.js` 通过 `onBeforeCompile` 包装任意 `MeshStandardMaterial`：
unused 的世界法线由 `dFdx/dFdy(vEnvWorldPos)` 求得，按能力位（`uEnvCaps` / `uEnvCaps2`）混合湿润、凝露、
季节色、霜冻、积雪；uniform 归零时着色与原始材质一致。`SurfaceRegistry` 按“原始材质 + 能力组合”分组包装，
共享材质但能力不同的对象互不影响；`restore()` 还原原始材质引用并释放包装材质。
`surfaces/SurfaceResponse.js` 用现实时间平滑水文统计与季节色（春鲜绿 / 夏原绿 / 秋金黄 / 冬灰褐，
强度乘以气候 `seasonalStrength`），避免视觉突变。

## 统一环境状态

`EnvironmentManager.getState()` 返回 `EnvironmentState` 的唯一快照：

```js
{
  geography: { latitude, longitude, elevation, orientation, timezone, terrainSlope, terrainAspect,
               surfaceType, climateId, climateOverrides, hemisphere, hemisphereLabel, cityName, ... },
  time: { epochMs, dateTime, date, time, timezone, timezoneOffset, speed, paused, realTimeSync,
          realElapsed, simElapsed, renderFrames, daySeconds, ... },
  astronomy: { sunAltitude, sunAzimuth, moonAltitude, moonAzimuth, moonPhase, moonIllumination,
               moonPhaseName, daylightHours, solarTerm, sunrise, sunset, dayPhase, seasonLabel,
               moonrise, moonset, twilight, sun: {...}, moon: {...}, term: {...}, ... },
  climate: { profileId, profileName, annualMean, seasonalAmplitude, seasonalFactor, dailyMean,
             diurnalRange, humidityBase, cloudBase, windBase, precipFactor, seasonalStrength, ... },
  weather: { temperature, surfaceTemperature, humidity, pressure, windSpeed, windDirection, gust,
             cloudCover, precipitation, precipitationType, visibility, dewPoint,
             dataSource, updatedAt, isRealData, fallbackReason },
  hydrology: { soilMoisture (0~1), surfaceWetness (0~1), pondingDepth (mm), pondingMax (mm),
               puddleCount, snowWaterEquivalent (mm), snowCoverage (0~1), frostCoverage (0~1),
               dewCoverage (0~1), cumulativePrecipitation (mm), cumulativeEvaporation (mm),
               cumulativeRunoff (mm), storageMm, resetReason, balance: { input, evaporation, runoff,
               deltaStorage, imbalance, balanced }, units: {...} },
  lighting: { mode, elevation, azimuth, directionalIntensity, temperature, shadowIntensity,
              hemiIntensity, exposure, interiorLevel, background, sunColor, lightSource, dayPhase },
  surface: { visual: {...}, surfaces: { materials, meshes, state } },
  effects: { effective: {...}, windField: {...}, effects: { wind, rain, snow, frost, fog } },
  controls: { lightingMode, manualLighting, weatherMode, realDataMode, manualWeather,
              activeScenario, activeWeatherPreset, activeProcess, processElapsed,
              showCompass, showSunPath, showHydrologyDebug, timeSpeeds, weatherLimits, solarTerms },
}
```

明确区分：用户输入（地理 / 时间 / 手动气象 / 手动光照）、模型计算（天文 / 气候 / 自动气象 / 水文 / 光照）、
外部观测（真实数据 provider，带来源与时间）与视觉表现（effects / surface / 粒子 uniform）。

## 公开 API（EnvironmentManager）

```js
// 地理
env.setGeography({ latitude, longitude, elevation, timezone, orientation, terrainSlope, terrainAspect, surfaceType, climateId })
env.setOrientation(deg)
env.applyCityPreset("tokyo")
env.setClimate("polar")                             // 7 个基础气候型 + oceanic
env.setClimateOverrides("polar", { annualMean: 5 })

// 时间
env.setDateTime("2027-06-22T12:00:00")
env.setLocalTimeSeconds(43200)
env.jumpToSolarTerm(9)                              // 0 立春 … 9 夏至 … 23 大寒
env.stepTime(3600)                                  // 回退传负数
env.setSpeed(60) / env.setPaused(true) / env.togglePause() / env.setRealTimeSync(true)

// 气象
env.setWeatherMode("auto" | "manual")
env.setWeatherParam("temperature", 20)              // 自动模式下自动切换手动并覆盖
env.applyWeatherPreset("rain")                      // 不改地理与时间
env.clearWeather()
env.setRealDataProvider(provider)
env.setRealDataMode("offline" | "real")
await env.refreshRealData()

// 典型场景 / 过程
env.applyScenarioPreset("tianjinSummerNoon")         // 只改地理 + 时间
env.startProcess("clearToRain") / env.stopProcess()

// 光照（手动覆盖）
env.setLightingMode("auto" | "manual")
env.setLightingPreset("dusk" | "night" | ...)
env.setLightingParam("temperature", 3200)

// 视图 / 调试
env.setShowCompass(true) / env.setShowSunPath(true) / env.setShowHydrologyDebug(false)
env.resetHydrology("reason")
env.fastForward(600)                                // 快进 600 模拟秒（固定 1 s 步长，供调试 / 测试）
env.getState() / env.getConfig() / env.subscribe(fn)
```

`window.__app`（兼容 `window.__cottage`）：`THREE / LandscapeBase / registry / renderManager / sceneManager /
environmentManager / cameraController / gui / switchLandscape / fastForward(seconds) / getState()`。

## 模块结构

```text
src/
  main.js                         入口：装配各模块、统一 rAF 主循环、调试入口
  config/sceneConfig.js           渲染 / 相机 / 固定步长 / 默认地理 / 默认时间 / 手动光照默认值
  core/
    EventBus.js                   轻量事件总线
    SimulationClock.js            现实时间 / 模拟时间 / 渲染帧；固定步长累加器
    EnvironmentState.js           统一环境状态快照容器
    RenderManager.js              WebGLRenderer、阴影、色调映射、像素比
    SceneManager.js               场景生命周期、景观切换、资源释放、重新取景
    EnvironmentManager.js         统一协调层：推进各系统、处理跳转 / 预设 / 过程、输出状态
  geography/
    CoordinateSystem.js           真北 / 方位角 / 风向 / 朝向旋转 / 局部↔世界坐标换算
    GeographySystem.js            经纬度、海拔、朝向、时区、坡度坡向、地表、气候区域
  time/
    TimeSystem.js                 UTC 时刻 + IANA 时区本地换算、倍速 / 暂停 / 实时同步
    SolarTermSystem.js            二十四节气精确求解、季节与半球换算
  astronomy/
    SunCalculator.js              NOAA 太阳位置、日出日落、晨昏蒙影、昼夜阶段
    MoonCalculator.js             低精度月球轨道、月相、照明比例、月出月落
    AstronomySystem.js            汇总太阳 / 月亮 / 节气 / 昼夜阶段
  climate/
    ClimateProfiles.js            8 个气候型参数表与覆盖解析
    ClimateSystem.js              季节相位、海拔修正、降水月权重、按日缓存
  weather/
    WeatherSystem.js              状态模型：自动确定性模拟 / 手动覆盖 / 真实数据与回退
  hydrology/
    WaterBalance.js               地表参数表 + 水量平衡记录器与诊断
    RunoffModel.js                D8 最陡下降流向与单步径流分配
    HydrologySystem.js            网格水量平衡、屋顶集水、雪 / 霜 / 露、积水网格、调试层
  surfaces/
    SurfaceMaterial.js            转出 EnvironmentMaterial（兼容入口）
    SurfaceRegistry.js            转出 SurfaceRegistry（兼容入口）
    SurfaceResponse.js            水文 / 季节 → 材质视觉平滑
  environment/
    lighting/
      LightingSystem.js           天文 + 气象自动光照、手动预设、室内灯光等级
      lightingPresets.js          手动预设与色温换算
    materials/
      EnvironmentMaterial.js      通用 PBR 材质包装（湿润 / 凝露 / 季节 / 霜 / 雪）
      SurfaceRegistry.js          按原始材质 + 能力组合收集 / 包装 / 还原
    weather/
      WeatherEffects.js           天气视觉调度、共享风场与平滑强度
      WeatherEffect.js            效果生命周期基类
      WindEffect.js / RainEffect.js / SnowEffect.js / FrostEffect.js / FogEffect.js
  rendering/
    EnvironmentRenderer.js        光照 + 场景雾容器 + 太阳轨迹协调
    SunPath.js                    当日太阳轨迹线与当前太阳标记
    LightingSystem.js / CameraController.js   兼容转发入口
  landscapes/
    LandscapeBase.js              统一接口：朝向、地形 / 地表查询、锚点、取景采样、默认释放
    LandscapeRegistry.js          景观注册表
    CottageLandscape.js           示例景观：几何组装、地表分区、屋顶 / 洼地锚点、内部灯光
    cottage/                      小屋精细模型模块：
      layout.js                   房屋 / 院落 / 石板路 / 生活装饰 / 开花灌木布局常量
      terrain.js                  底座分层与地形高度基准（供水文查询，未改动基准）
      textures.js                 固定种子 Canvas 程序化纹理（木纹 / 灰泥 / 石材 / 瓦面 / 泥土 / 树皮 / 地表）
      materials.js                共享材质表（程序化贴图 + 不同 roughness / metalness + 表面类型标签）
      base.js                     草坡顶面、四层地层（层理色带 + 嵌入式碎石）、底部封板与落影
      house.js                    屋顶木瓦 / 屋脊 / 椽尾 / 博风板、檐沟落水管、烟囱、墙基、门窗百叶窗、花箱、藤蔓、露台与栏杆
      yard.js                     尖顶围栏、双扇栅栏院门、不规则倒角石板路与碎石
      props.js                    拼板木桌椅、花瓶茶杯、柴堆、储物箱、庭院路灯、陶盆、长椅、信箱、洒水壶、鸟浴盆
      vegetation.js               多簇树冠树、灌木 / 开花灌木、石块、裸土斑块、实例化草丛 / 草甸小花 / 莲座地被、野花与花坛
  data/
    cityPresets.js                城市地理预设（8 场景城市 + 4 补充城市）
    weatherPresets.js             10 个天气条件预设（独立参数）
    environmentPresets.js         8 个典型场景预设 + 6 个环境过程演示
    climateProfiles.js            转出 ClimateProfiles
  ui/
    Compass.js                    真北朝上指南针（朝向箭头 / 太阳月亮标记 / 相机视线）
    EnvironmentDashboard.js       场景外围环境仪表盘
    ControlPanel.js               转出 GUIController
  controls/
    CameraController.js           正交相机、安全区避让、自动环绕、真实顶点取景
    GUIController.js              六分页面板、事件绑定、同步与快捷键
  utils/random.js / geometry.js   固定种子 PRNG、2D 值噪声、带 UV 的几何合并 / 管状枝干 / 不规则石板工具
scripts/
  build-standalone.mjs            内联构建单文件 HTML
  verify-scene.mjs                60 项 Playwright 验收与 19 张截图
```

### 解耦关系

- **Landscape**：只提供几何体、原始材质、地形高度 / 地表类型查询、包围盒、环境能力声明
  （`userData.environment`）、屋顶 / 檐口 / 洼地 / 灯光锚点与内部灯光接口；不包含任何天文、气象、水文逻辑。
- **环境效果层**（光照、天气视觉、表面材质、水文）只通过统一接口访问景观，源码中不出现 `Cottage` / `Roof01`
  等具体模型名称（`CottageLandscape.js` 除外）。
- **各领域系统**彼此不直接写对方状态：`EnvironmentManager` 按顺序推进并把结果写入 `EnvironmentState`，
  UI 与渲染层只读统一状态。

## 扩展指南

### 新增景观

1. 继承 `LandscapeBase` 并实现 `build()`；覆盖以下方法即可获得完整环境适配：

```js
class MyLandscape extends LandscapeBase {
  build() { /* 程序化几何，写入 this.group；打 userData.environment 标签 */ this._built = true; this._bounds = this.computeBounds(); return this; }
  heightAtLocal(x, z) { return 0; }                  // 局部坐标地面高度（米）
  surfaceTypeAtLocal(x, z) { return "grass"; }       // grass / soil / stone / wood / roof / rock / water
  isInsideTerrainLocal(x, z) { return Math.abs(x) <= 5 && Math.abs(z) <= 5; }
  getGround() { return { minX, maxX, minZ, maxZ, y: 0, heightAt: (x,z) => this.getTerrain(x,z).height, puddleSpots: [] }; }
  getEnvironmentAnchors() {
    return {
      roofs: [{ area: 12.5, anchors: [{ x, y, z }, ...] }], // 世界坐标；水文据此收集屋面雨水 / 融雪
      basins: [{ x, z, radius: 0.4, depth: 0.06 }],        // 世界坐标浅洼地
      drainage: anchors, lights: [],
    };
  }
  setInteriorLightLevel(level) { /* 由光照系统通过统一接口驱动 */ }
}
```

2. 表面环境能力标签（`userData.environment`）：

```js
mesh.userData.environment = {
  surfaceType: "roof",                 // 决定水文参数与材质能力
  wettable: true, snowable: true, frostable: true, dewable: true,
  seasonal: false,                     // 植被可设 true 参与季节变色
  permeability, retention, drainageRate, snowCapacity,   // 可选，缺失时由 surfaceType 查表
};
```

3. 可受风对象：

```js
group.userData.environment = {
  windResponsive: true,
  wind: { kind: "tree" | "flower" | "instanced", amplitude: 0.024, frequency: 0.9, phase: 0.4 },
};
```

4. 在 `main.js` 中 `registry.register({ id, name, description, create })`。切换景观时 SceneManager /
   EnvironmentManager 会自动：应用当前地理朝向 → 包装材质 → 重建水文网格并重置 → 适配天气粒子与雾范围 →
   适配光照阴影 → 重新取景 → 释放旧景观 GPU 资源。

### 新增气候型

在 `climate/ClimateProfiles.js` 中增加参数表（参考 `temperateMonsoon`），面板气候下拉框自动出现。
`precipMonthly` 为 12 个月相对权重；南半球 `flipSeasons: true` 会平移半年；`referenceElevation` 决定海拔修正基准。

### 新增天气条件预设

在 `data/weatherPresets.js` 中增加字段（温度、湿度、气压、风速 / 风向、阵风、云量、降水 mm/h、降水类型、能见度），
无需改动任何系统；应用后进入手动模式，不影响地理与时间。

### 接入真实数据

```js
env.setRealDataProvider({
  name: "我的气象站",
  async fetchWeather({ latitude, longitude, elevation, timezone, epochMs }) {
    return {
      temperature: 18.2, humidity: 64, pressure: 1012, windSpeed: 3.4, windDirection: 120,
      gust: 0.2, cloudCover: 35, precipitation: 0, precipitationType: "none",
      visibility: 22, updatedAt: new Date().toISOString(),
    };
  },
});
env.setRealDataMode("real");
await env.refreshRealData();
```

获取失败 / 未配置 / 过期时自动回退离线模拟，`weather.fallbackReason` 与面板数据来源会明确标注。

### 新增天气视觉效果

继承 `WeatherEffect`，实现 `init / update / dispose / onLandscapeChanged`，读取 `context` 中的
`root / bounds / ground / windField / weather（平滑强度）/ hydrology / getPuddles / camera / renderer`，
在 `WeatherEffects` 构造函数的注册数组中加入实例即可；粒子资源在 `init` 创建并复用，范围不得写死景观坐标。

## 验证

```bash
npm run dev -- --port 5188 --strictPort
node scripts/verify-scene.mjs --url http://127.0.0.1:5188/ --out deliverables/checks

# 直接验证单文件 HTML（file://）
node scripts/verify-scene.mjs --file ./微观独栋小屋.html --out deliverables/checks-standalone
```

检查项（60 项）：解耦模块与统一状态、userData 完整地表能力、屋顶 / 檐口 / 洼地锚点、地形查询、初始天文节气、
低面数与调用数、无遮挡安全区居中（含四个正交环绕方位）、收起面板后重新居中、六分页控件完整、场景预设不改天气、天气预设不改地理时间、时间倍速 / 暂停 /
步进与水文重置、节气跳转、视图开关、过程演示、经纬度 / 日期 / 节气 / 极昼极夜 / 南北半球、45 天月相周期、
太阳 / 月亮地平线规则与光照方向一致、景观朝向与阴影相对方向、时区保持本地时钟、海拔 / 气候区域 / 配置覆盖、
离线确定性、手动覆盖与降水类型、真实数据回退与成功、风 / 雨 / 雪共享风场与树木摆动、雾效、D8 径流方向、
降雨积水与水量平衡、雨效粒子 / 材质 uniform、雨停蒸发、渐进积雪与屋顶积雪、融雪产水与平衡、
霜 / 露形成与消退、植被季节色、材质还原与重新包装、共享材质能力隔离、动态景观切换自动适配与释放、
移动端面板避让与无横向滚动、`?ui=0` 干净截图、悬浮 UI 无重叠（窄屏 469×692 与矮屏 900×700）、无控制台错误；
并输出 19 张截图到 `deliverables/checks/`。

## 渲染与实现注意

- **屋顶板必须相对山墙斜面沿法线抬高一个板厚**，否则山墙斜面与屋面共面会 z-fighting，屋顶发白。
- 阴影用 `PCFShadowMap`（r186 中 `PCFSoftShadowMap` 已废弃），`shadowMap.autoUpdate` 保持默认 true；
  方向光始终保留 `castShadow = true`，避免运行时切换阴影导致材质重编译。
- 通用材质世界法线由 `dFdx/dFdy(vEnvWorldPos)` 求得；贴地积雪只作用在地面以上 0.03–0.3 范围
  （`uEnvGroundY` 相对高度），不会把底座岩层侧面染白。
- 太阳轨迹 / 节气求解依赖黄经单调性，二分后返回上界 `hi`，避免浮点落在节气交界前一刻导致显示上一个节气。
- 水文 `reset()` 是时间跳转 / 景观切换的统一重置入口；`step()` 支持 `deferSnapshot`，高倍速多步时只在最后一步汇总快照。
- 固定步长最多 120 步 / 帧；低帧率 + 3600× 时同步压低本帧模拟时间，避免时间与水文不同步。
- 相机取景使用 `LandscapeBase.getFitSamples()` 的真实顶点采样求投影轮廓中心与一周最大视幅；
  `GUIController._computeCameraInsets()` 实时测量所有可见悬浮图层（`.hud-left` 品牌 + 仪表盘、指南针、提示条、
  面板开关、控制面板），枚举不与之相交的候选矩形并按“景观显示最大”选优，把相机安全区设到该矩形，
  沙盘因此始终居中在真正无遮挡的区域（不再只避让右侧面板）；旋转景观或切换标签页后自动重算取景。
- 悬浮 UI 布局防重叠：品牌与仪表盘放在左上角同一个纵向栈 `.hud-left` 内按文档流排列（不再用独立 fixed top 定位）；
  底部操作提示居中对齐（桌面 3D 区域中央），窄桌面（≤980px）自动隐藏；移动端底部抽屉展开时仪表盘与指南针让位；
  验收脚本在 469×692（2×）与 900×700（矮桌面）下逐对检测可见悬浮元素矩形是否相交。
- 单文件构建 `scripts/build-standalone.mjs` 内联 JS 时必须用函数式 `String.replace`，防止压缩代码中的 `$&` 破坏内联。
- 无外部模型 / 贴图：全部几何、材质、落影贴图、雾贴图与粒子均为程序化生成；围栏、草丛用 `InstancedMesh`，
  其余静态构件按材质 `mergeParts` 合并；`deliverables/` 被根 `.gitignore` 忽略。
- `utils/geometry.js` 的 `normalizeGeometry()` 会保留 `uv` 属性（缺失时补零），`boxAt()` 按构件尺寸生成平面投影 UV，
  `createTubeGeometry()` 带沿管长展开的 UV——否则带程序化贴图的材质在合并网格上会丢失纹理坐标。
  场景材质不使用 `onBeforeCompile`（会被 `EnvironmentMaterial` 的包装覆盖），纹理一律通过标准 `map` 通道提供。
- 景观精细化的所有几何都落在原沙盘轮廓与 `getFitSamples()` 采样范围内，新增网格会自动参与相机取景与安全区居中；
  院落内地面仍以 `terrainHeight()`（0）为唯一高度基准，裸土 / 碎石 / 草丛只作为贴地装饰几何。
