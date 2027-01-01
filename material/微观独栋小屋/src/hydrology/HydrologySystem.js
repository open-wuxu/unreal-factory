import * as THREE from "three";
import { DEG2RAD, clamp } from "../geography/CoordinateSystem.js";
import { valueNoise2 } from "../utils/random.js";
import { dewPointFrom } from "../weather/WeatherSystem.js";
import { buildRunoffRouting, routeOverflow } from "./RunoffModel.js";
import { SURFACE_PROPERTIES, WaterBalance } from "./WaterBalance.js";

/**
 * 独立轻量级地表水文系统（固定模拟步长 1 s 的网格水量平衡）：
 * - 降水输入 → 截留 → 下渗 → 地表洼蓄 / 积水 → 最陡下降径流 → 蒸发；
 * - 屋顶作为独立集水顶面：雨水 / 融雪汇流到屋檐锚点，再进入地面网格；
 * - 积雪（SWE）逐渐累积、升温融雪产生地表水；
 * - 霜 / 露由地表温度、露点、湿度与风估算；
 * - 所有水量变化记录在 WaterBalance 中，可诊断 输入 = 蒸发 + 径流 + 蓄水变化。
 *
 * 网格范围与地表类型全部来自景观 getGround() / getTerrain() / getEnvironmentAnchors()，
 * 不包含任何具体景观坐标。
 */

const DEFAULT_SNAPSHOT = {
  soilMoisture: 0.32,
  surfaceWetness: 0.05,
  pondingDepth: 0,
  pondingMax: 0,
  puddleCount: 0,
  snowWaterEquivalent: 0,
  snowCoverage: 0,
  frostCoverage: 0,
  dewCoverage: 0,
  cumulativePrecipitation: 0,
  cumulativeEvaporation: 0,
  cumulativeRunoff: 0,
  storageMm: 0,
  timeSeconds: 0,
  resetReason: "initial",
  balance: {
    input: 0,
    evaporation: 0,
    runoff: 0,
    deltaStorage: 0,
    storage: 0,
    imbalance: 0,
    balanced: true,
  },
  units: {
    soilMoisture: "0~1",
    surfaceWetness: "0~1",
    pondingDepth: "mm",
    pondingMax: "mm",
    snowWaterEquivalent: "mm",
    snowCoverage: "0~1",
    frostCoverage: "0~1",
    dewCoverage: "0~1",
    cumulativePrecipitation: "mm",
    cumulativeEvaporation: "mm",
    cumulativeRunoff: "mm",
    storageMm: "mm",
  },
};

const MAX_PUDDLES = 28;

export class HydrologySystem {
  constructor({ scene = null, gridSize = 24, basinDepth = 0.06, microRelief = 0.03 } = {}) {
    this.scene = scene;
    this.gridSize = gridSize;
    this.basinDepth = basinDepth;
    this.microRelief = microRelief;

    this.landscape = null;
    this.geography = null;
    this.grid = null;
    this.initialized = false;
    this.snapshot = { ...DEFAULT_SNAPSHOT, balance: { ...DEFAULT_SNAPSHOT.balance }, units: { ...DEFAULT_SNAPSHOT.units } };
    this.balance = new WaterBalance();

    this._incoming = new Float64Array(0);
    this._overflow = new Float64Array(0);
    this._puddleCache = [];
    this._puddleDirty = true;

    this.debugMesh = null;
    this.showDebug = false;
  }

  // ---------------- 景观挂载与网格构建 ----------------

  setLandscape(landscape, geography = null) {
    this.landscape = landscape;
    this.geography = geography;
    if (!landscape) {
      this.grid = null;
      this._disposeDebug();
      this.initialized = false;
      return this;
    }
    this._buildGrid(landscape);
    this.reset("景观切换");
    this._rebuildDebug();
    return this;
  }

  _buildGrid(landscape) {
    const cols = this.gridSize;
    const rows = this.gridSize;
    const ground = landscape.getGround();
    const minX = ground.minX;
    const maxX = ground.maxX;
    const minZ = ground.minZ;
    const maxZ = ground.maxZ;
    const dx = (maxX - minX) / cols;
    const dz = (maxZ - minZ) / rows;
    const cellArea = dx * dz;
    const anchors = landscape.getEnvironmentAnchors?.() ?? {};
    const basins = anchors.basins ?? ground.puddleSpots ?? [];
    const roofAnchors = anchors.roofs ?? [];

    const cells = new Array(cols * rows);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = minX + (col + 0.5) * dx;
        const z = minZ + (row + 0.5) * dz;
        const terrain = landscape.getTerrain
          ? landscape.getTerrain(x, z)
          : { height: ground.heightAt(x, z), surfaceType: "grass", valid: true };
        const valid = terrain.valid !== false;
        const surfaceType = terrain.surfaceType ?? "grass";
        const blocked = valid && surfaceType === "roof";
        const props = SURFACE_PROPERTIES[blocked ? "roof" : surfaceType] ?? SURFACE_PROPERTIES.generic;
        const baseHeight = terrain.height ?? ground.y ?? 0;

        // 微地形：确定性的厘米级起伏 + 景观声明的浅洼地（水洼位置）
        const relief = (valueNoise2(x * 1.7 + 3.1, z * 1.7 - 2.3) - 0.5) * this.microRelief;
        let basin = 0;
        for (const spot of basins) {
          const d2 = (x - spot.x) ** 2 + (z - spot.z) ** 2;
          const sigma = Math.max((spot.radius ?? 0.35) * 0.95, dx * 0.75);
          basin += (spot.depth ?? this.basinDepth) * Math.exp(-d2 / (2 * sigma * sigma));
        }
        const h = baseHeight + relief - basin;

        cells[row * cols + col] = {
          index: row * cols + col,
          col,
          row,
          x,
          z,
          valid,
          blocked,
          surfaceType: blocked ? "roof" : surfaceType,
          props,
          baseHeight,
          h,
          area: cellArea,
          soilCap: props.soilCapacity,
          pondCap: props.retention,
          interceptCap: props.interceptionCapacity,
          infilRate: props.infiltration,
          evaporation: props.evaporation,
          snowCap: props.snowCapacity,
          drainage: props.drainage,
          soil: valid && !blocked ? props.soilCapacity * 0.32 : 0,
          ponding: 0,
          interception: 0,
          snow: 0,
          wetness: valid && !blocked ? 0.06 : 0,
          frost: 0,
          dew: 0,
        };
      }
    }

    const routing = buildRunoffRouting(cells, cols, rows);
    const validLandIndices = [];
    const validIndexSet = new Set();
    for (const cell of cells) {
      if (cell.valid && !cell.blocked) {
        validLandIndices.push(cell.index);
        validIndexSet.add(cell.index);
      }
    }
    const findNearestLandCell = (x, z) => {
      const c = clamp(Math.floor((x - minX) / dx), 0, cols - 1);
      const r = clamp(Math.floor((z - minZ) / dz), 0, rows - 1);
      const direct = cells[r * cols + c];
      if (direct?.valid && !direct.blocked) return direct.index;
      let best = -1;
      let bestD = Infinity;
      for (const idx of validLandIndices) {
        const cell = cells[idx];
        const d = (cell.x - x) ** 2 + (cell.z - z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = idx;
        }
      }
      return best;
    };

    const roofs = roofAnchors
      .map((roof) => {
        const anchorIndices = [];
        for (const anchor of roof.anchors ?? []) {
          const idx = findNearestLandCell(anchor.x, anchor.z);
          if (idx >= 0 && !anchorIndices.includes(idx)) anchorIndices.push(idx);
        }
        if (idxFallback(anchorIndices)) {
          // 若没有锚点，把屋顶水引到景观中心附近
          const idx = findNearestLandCell((minX + maxX) / 2, (minZ + maxZ) / 2);
          if (idx >= 0) anchorIndices.push(idx);
        }
        return {
          area: Math.max(0, roof.area ?? 0),
          anchorIndices,
          snowCap: SURFACE_PROPERTIES.roof.snowCapacity,
          snow: 0,
          waterFilm: 0,
          wetness: 0.05,
          frost: 0,
          dew: 0,
        };
      })
      .filter((r) => r.area > 0 && r.anchorIndices.length > 0);

    const landArea = validLandIndices.length * cellArea;
    const roofArea = roofs.reduce((sum, r) => sum + r.area, 0);
    const totalArea = Math.max(landArea + roofArea, 1e-6);

    this.grid = {
      cols,
      rows,
      dx,
      dz,
      cellSize: Math.min(dx, dz),
      cellArea,
      minX,
      maxX,
      minZ,
      maxZ,
      cells,
      routing,
      validLandIndices,
      validIndexSet,
      roofs,
      landArea,
      roofArea,
      totalArea,
    };
    this._incoming = new Float64Array(cells.length);
    this._overflow = new Float64Array(cells.length);
    this._puddleDirty = true;
  }

  // ---------------- 重置 ----------------

  /** 明确规则：时间跳转 / 景观或朝向切换 → 重置为初始平衡态（土壤含水 32%、无积水积雪霜）。 */
  reset(reason = "reset") {
    if (!this.grid) return this;
    for (const cell of this.grid.cells) {
      if (cell.valid && !cell.blocked) {
        cell.soil = cell.soilCap * 0.32;
        cell.ponding = 0;
        cell.interception = 0;
        cell.snow = 0;
        cell.wetness = 0.06;
        cell.frost = 0;
        cell.dew = 0;
      } else {
        cell.soil = 0;
        cell.ponding = 0;
        cell.interception = 0;
        cell.snow = 0;
        cell.wetness = 0;
        cell.frost = 0;
        cell.dew = 0;
      }
    }
    for (const roof of this.grid.roofs) {
      roof.snow = 0;
      roof.waterFilm = 0;
      roof.wetness = 0.05;
      roof.frost = 0;
      roof.dew = 0;
    }
    this._incoming.fill(0);
    this._overflow.fill(0);
    this.timeSeconds = 0;
    this.resetReason = reason;
    this.cumulativePrecipitation = 0;
    this.cumulativeEvaporation = 0;
    this.cumulativeRunoff = 0;
    const storage = this._computeStorageAreal();
    this.balance.reset(storage);
    this.initialized = true;
    this._updateSnapshot();
    this._puddleDirty = true;
    this.updateDebugLayer();
    return this;
  }

  // ---------------- 固定步长推进 ----------------

  /**
   * 推进固定步长（秒）。
   * @param {number} dtSeconds 通常为 1 模拟秒
   * @param {{weather:object, sunAltitude?:number}} context
   */
  step(dtSeconds, context, options = {}) {
    const g = this.grid;
    if (!g || !this.initialized) return this;
    const weather = context?.weather;
    if (!weather) return this;
    const dt = clamp(Number.isFinite(dtSeconds) ? dtSeconds : 0, 0, 10);
    if (dt <= 0) return this;

    const incoming = this._incoming;
    const overflow = this._overflow;
    incoming.fill(0);
    overflow.fill(0);

    const temperature = weather.temperature ?? 0;
    const surfaceTemperature = weather.surfaceTemperature ?? temperature;
    const humidity = clamp(weather.humidity ?? 60, 0, 100);
    const dewPoint = Number.isFinite(weather.dewPoint) ? weather.dewPoint : dewPointFrom(temperature, humidity);
    const precipRateMmH = Math.max(0, weather.precipitation ?? 0);
    const precipMm = (precipRateMmH / 3600) * dt;
    const sunAltitude = context?.sunAltitude ?? 0;
    const solar = Math.max(0, Math.sin(sunAltitude * DEG2RAD));
    const windFactor = clamp((weather.windSpeed ?? 0) / 10, 0, 1.5);
    const dryness = clamp(1 - humidity / 100, 0, 1);
    const tempEvapFactor = clamp((temperature + 10) / 30, 0.1, 2.2);

    let rainFrac = 0;
    let snowFrac = 0;
    const type = weather.precipitationType ?? "none";
    if (precipRateMmH > 0.001) {
      if (type === "rain") rainFrac = 1;
      else if (type === "snow") snowFrac = 1;
      else if (type === "sleet") {
        rainFrac = 0.5;
        snowFrac = 0.5;
      } else if (temperature <= 0) snowFrac = 1;
      else rainFrac = 1;
    }
    const rainMm = precipMm * rainFrac;
    const snowMm = precipMm * snowFrac;

    // 蒸发 / 融雪 / 干燥速率（mm/h → mm/s）
    const evapRateMmH = (0.6 + 1.8 * solar + 1.0 * windFactor) * (0.3 + 0.7 * dryness) * tempEvapFactor;
    const evapPerSec = evapRateMmH / 3600;
    const wetDryRate =
      (0.0015 + 0.005 * solar + 0.0025 * windFactor) * (0.3 + 0.7 * dryness) * tempEvapFactor;
    const meltPerSec = (Math.max(0, temperature) * 0.65 + solar * 0.55) / 3600;

    // 冷表面凝华 / 凝露条件
    const raining = precipRateMmH > 0.05 && rainFrac > 0;
    const frostCond = surfaceTemperature < 0.5 && humidity >= 60 && dewPoint >= surfaceTemperature - 2.0 && !raining;
    const frostTarget = frostCond
      ? clamp((dewPoint + 2.0 - surfaceTemperature) / 4 + (humidity - 60) / 100, 0.15, 1)
      : 0;
    const dewCond =
      surfaceTemperature > 0.5 && humidity >= 65 && dewPoint >= surfaceTemperature - 1.5 && !raining;
    const dewTarget = dewCond
      ? clamp(0.3 + (dewPoint - surfaceTemperature + 1.5) / 3 + (humidity - 65) / 100, 0.1, 1)
      : 0;

    const frostBlend = 1 - Math.exp(-0.03 * dt);
    const dewBlend = 1 - Math.exp(-0.02 * dt);
    const frostMelt = 1 - Math.exp(-(0.004 + 0.02 * solar + 0.02 * Math.max(0, surfaceTemperature)) * dt);
    const dewDry = 1 - Math.exp(-(0.004 + 0.015 * solar + 0.01 * Math.max(0, surfaceTemperature)) * dt);
    const wetGain = 1 - Math.exp(-(0.015 + 0.012 * precipRateMmH) * dt);
    const wetDry = Math.exp(-wetDryRate * dt);

    const updateCold = (surface) => {
      if (frostCond) {
        surface.frost += (frostTarget - surface.frost) * frostBlend;
      } else {
        surface.frost -= surface.frost * frostMelt;
        if (surface.frost < 0.0005) surface.frost = 0;
      }
      if (dewCond) {
        surface.dew += (dewTarget - surface.dew) * dewBlend;
      } else {
        surface.dew -= surface.dew * dewDry;
        if (surface.dew < 0.0005) surface.dew = 0;
      }
    };

    let evapVolume = 0; // 单位：mm × m²（深度 mm × 面积）
    let basinSpill = 0; // 低洼汇水点蓄满后溢出的径流（mm，单元深度）

    // ---------- 屋顶：集水、积雪、融雪、排水至屋檐锚点 ----------
    for (const roof of g.roofs) {
      if (snowMm > 0) roof.snow += snowMm;
      const snowCap = roof.snowCap * 2;
      if (roof.snow > snowCap) {
        const excess = roof.snow - snowCap;
        roof.snow = snowCap;
        roof.waterFilm += excess; // 超出持雪能力的雪压实 / 滑落为水当量
      }
      const melt = Math.min(roof.snow, meltPerSec * dt * 1.15);
      roof.snow -= melt;
      roof.waterFilm += rainMm + melt;

      if (rainMm > 0 || melt > 0) roof.wetness += (1 - roof.wetness) * wetGain;
      else roof.wetness *= wetDry;
      if (roof.waterFilm > 0.01) roof.wetness = Math.max(roof.wetness, 0.8);
      updateCold(roof);

      // 屋顶蒸发（水面膜优先，其次雪面升华）
      let evapLeft = evapPerSec * dt * 1.3;
      const fromFilm = Math.min(evapLeft, roof.waterFilm);
      roof.waterFilm -= fromFilm;
      evapLeft -= fromFilm;
      let evapTaken = fromFilm;
      if (evapLeft > 0 && roof.snow > 0) {
        const sublimated = Math.min(roof.snow, evapLeft);
        roof.snow -= sublimated;
        evapTaken += sublimated;
      }
      evapVolume += evapTaken * roof.area;

      // 屋檐排水：屋顶雨水膜以指数速率排向锚点网格
      if (roof.waterFilm > 0.0005) {
        const drain = roof.waterFilm * Math.min(1, 0.5 * dt);
        roof.waterFilm -= drain;
        const volume = drain * roof.area;
        const share = volume / (g.cellArea * roof.anchorIndices.length);
        for (const idx of roof.anchorIndices) incoming[idx] += share;
      }
    }

    // ---------- 地面网格 ----------
    for (let i = 0; i < g.cells.length; i++) {
      const cell = g.cells[i];
      if (!cell.valid || cell.blocked) continue;

      // 1) 截留与直接降水：先蓄满截留容量，其余成为穿落雨进入地表
      let rainToGround = rainMm;
      if (rainMm > 0) {
        const room = Math.max(0, cell.interceptCap - cell.interception);
        const intercepted = Math.min(rainMm, room);
        cell.interception += intercepted;
        rainToGround = rainMm - intercepted;
      }

      // 2) 融雪 → 地表水
      let surfaceWater = 0;
      if (cell.snow > 0) {
        const melt = Math.min(cell.snow, meltPerSec * dt);
        cell.snow -= melt;
        surfaceWater += melt;
      }
      if (snowMm > 0) {
        cell.snow += snowMm;
        const cap = cell.snowCap * 2;
        if (cell.snow > cap) {
          const excess = cell.snow - cap;
          cell.snow = cap;
          surfaceWater += excess;
        }
      }
      // 3) 地表湿透更新：只有液态降水、融雪水或外来径流才会打湿地表（降雪本身不计入湿润度）
      if (rainMm > 0 || surfaceWater > 0 || incoming[i] > 0) {
        cell.wetness += (1 - cell.wetness) * wetGain;
      } else {
        cell.wetness *= wetDry;
      }
      if (cell.ponding > 0.01) cell.wetness = Math.max(cell.wetness, 0.78);

      // 4) 霜 / 露
      updateCold(cell);

      // 5) 蒸发：截留 → 积水 → 土壤
      let evapBudget = evapPerSec * dt * cell.evaporation;
      let evapTaken = 0;
      const takeFrom = (available) => {
        const take = Math.min(evapBudget, available);
        evapBudget -= take;
        evapTaken += take;
        return take;
      };
      cell.interception -= takeFrom(cell.interception);
      cell.ponding -= takeFrom(cell.ponding);
      const soilTaken = Math.min(cell.soil, evapBudget);
      cell.soil -= soilTaken;
      evapTaken += soilTaken;
      evapVolume += evapTaken * cell.area;

      // 6) 下渗
      const soilRoom = Math.max(0, cell.soilCap - cell.soil);
      if (cell.ponding > 0 && soilRoom > 1e-9) {
        const infilCap = (cell.infilRate * dt) / 3600;
        const infil = Math.min(cell.ponding, infilCap * (0.6 + 0.4 * cell.wetness), soilRoom);
        cell.ponding -= infil;
        cell.soil += infil;
      }

      // 7) 注水：穿落雨 + 融雪水 + 屋顶排水（外源 incoming）
      cell.ponding += rainToGround + surfaceWater + incoming[i];
      incoming[i] = 0;

      // 8) 超蓄部分沿最陡下降方向产流
      const cap = cell.pondCap;
      if (cell.ponding > cap) {
        const routing = g.routing[i];
        if (routing.downhill >= 0 || routing.drainsOut) {
          const excess = cell.ponding - cap;
          const flow = excess * Math.min(1, 0.35 + 0.65 * cell.drainage);
          cell.ponding -= flow;
          overflow[i] = flow;
        } else {
          // 低洼汇水点：洼蓄容量之上再保留约 2~3 mm 积水，蓄满后溢出成为地表径流
          const terminalCap = cap + 2.5;
          if (cell.ponding > terminalCap) {
            const excess = cell.ponding - terminalCap;
            const flow = excess * Math.min(1, 0.35 + 0.65 * cell.drainage);
            cell.ponding -= flow;
            basinSpill += flow;
          }
        }
      }

      if (cell.ponding > 0.01) cell.wetness = Math.max(cell.wetness, 0.78);
      if (cell.ponding < 1e-7) cell.ponding = 0;
    }

    // ---------- 径流路由 ----------
    const routed = routeOverflow(g.routing, overflow, incoming);
    let drained = routed.drained + basinSpill;
    for (let i = 0; i < incoming.length; i++) {
      const amount = incoming[i];
      if (amount <= 0) continue;
      const cell = g.cells[i];
      if (cell && cell.valid && !cell.blocked) {
        cell.ponding += amount;
        cell.wetness = Math.max(cell.wetness, 0.7);
      } else {
        drained += amount;
      }
      incoming[i] = 0;
    }

    // ---------- 累计与水量平衡 ----------
    this.timeSeconds += dt;
    const precipAreal = precipMm; // 陆地与屋顶单位面积降水相同
    const evapAreal = evapVolume / g.totalArea;
    const runoffAreal = (drained * g.cellArea) / g.totalArea;
    this.cumulativePrecipitation += precipAreal;
    this.cumulativeEvaporation += evapAreal;
    this.cumulativeRunoff += runoffAreal;

    const storageAreal = this._computeStorageAreal();
    this.balance.addInput(precipAreal);
    this.balance.addEvaporation(evapAreal);
    this.balance.addRunoff(runoffAreal);
    this.balance.recordStorage(storageAreal);

    if (!options.deferSnapshot) this._updateSnapshot();
    this._puddleDirty = true;
    return this;
  }

  _computeStorageAreal() {
    const g = this.grid;
    if (!g) return 0;
    let volume = 0;
    for (const cell of g.cells) {
      if (!cell.valid || cell.blocked) continue;
      volume += (cell.soil + cell.interception + cell.ponding + cell.snow) * cell.area;
    }
    for (const roof of g.roofs) {
      volume += (roof.snow + roof.waterFilm) * roof.area;
    }
    return volume / g.totalArea;
  }

  _updateSnapshot() {
    const g = this.grid;
    if (!g) return;
    let soilSum = 0;
    let soilCapSum = 0;
    let wetVolume = 0;
    let pondSum = 0;
    let pondMax = 0;
    let puddleCount = 0;
    let snowVolume = 0;
    let snowCoverArea = 0;
    let frostVolume = 0;
    let dewVolume = 0;
    let landArea = 0;

    for (const cell of g.cells) {
      if (!cell.valid || cell.blocked) continue;
      landArea += cell.area;
      soilSum += cell.soil;
      soilCapSum += cell.soilCap;
      wetVolume += cell.wetness * cell.area;
      pondSum += cell.ponding;
      if (cell.ponding > pondMax) pondMax = cell.ponding;
      if (cell.ponding > 0.05) puddleCount += 1;
      snowVolume += cell.snow * cell.area;
      // 积雪覆盖是渐进的：单格 SWE 从 0.08 mm 增长到 1.38 mm 时覆盖度 0 → 1
      snowCoverArea += clamp((cell.snow - 0.08) / 1.3, 0, 1) * cell.area;
      const snowShade = clamp(1 - cell.snow / 0.6, 0, 1);
      frostVolume += cell.frost * snowShade * cell.area;
      dewVolume += cell.dew * cell.area;
    }
    for (const roof of g.roofs) {
      wetVolume += roof.wetness * roof.area;
      snowVolume += roof.snow * roof.area;
      snowCoverArea += clamp((roof.snow - 0.08) / 1.3, 0, 1) * roof.area;
      frostVolume += roof.frost * clamp(1 - roof.snow / 0.6, 0, 1) * roof.area;
      dewVolume += roof.dew * roof.area;
    }

    const totalArea = g.totalArea;
    this.snapshot = {
      soilMoisture: soilCapSum > 0 ? soilSum / soilCapSum : 0,
      surfaceWetness: clamp(wetVolume / totalArea, 0, 1),
      pondingDepth: landArea > 0 ? pondSum / landArea : 0,
      pondingMax: pondMax,
      puddleCount,
      snowWaterEquivalent: snowVolume / totalArea,
      snowCoverage: clamp(snowCoverArea / totalArea, 0, 1),
      frostCoverage: clamp(frostVolume / totalArea, 0, 1),
      dewCoverage: clamp(dewVolume / totalArea, 0, 1),
      cumulativePrecipitation: this.cumulativePrecipitation,
      cumulativeEvaporation: this.cumulativeEvaporation,
      cumulativeRunoff: this.cumulativeRunoff,
      storageMm: this._computeStorageAreal(),
      timeSeconds: this.timeSeconds,
      resetReason: this.resetReason ?? "initial",
      balance: this.balance.diagnose(),
      units: DEFAULT_SNAPSHOT.units,
    };
  }

  refreshSnapshot() {
    this._updateSnapshot();
    return this.snapshot;
  }

  /** 当前积水网格（供雨效渲染水洼，按积水深度排序）。 */
  getPuddleCells() {
    if (!this.grid) return [];
    if (!this._puddleDirty && this._puddleCache.length) return this._puddleCache;
    const cells = [];
    const size = this.grid.cellSize;
    for (const cell of this.grid.cells) {
      if (!cell.valid || cell.blocked) continue;
      if (cell.ponding <= 0.05) continue;
      const fill = clamp(cell.ponding / 1.4, 0, 1);
      cells.push({
        x: cell.x,
        z: cell.z,
        y: cell.baseHeight + 0.022,
        radius: size * (0.24 + 0.24 * fill),
        fill: 0.3 + 0.7 * fill,
        ponding: cell.ponding,
        surfaceType: cell.surfaceType,
      });
    }
    cells.sort((a, b) => b.ponding - a.ponding);
    this._puddleCache = cells.slice(0, MAX_PUDDLES);
    this._puddleDirty = false;
    return this._puddleCache;
  }

  // ---------------- 水文调试层 ----------------

  _disposeDebug() {
    if (!this.debugMesh) return;
    this.debugMesh.removeFromParent();
    this.debugMesh.geometry.dispose();
    this.debugMesh.material.dispose();
    this.debugMesh = null;
  }

  _rebuildDebug() {
    this._disposeDebug();
    const g = this.grid;
    if (!g || !this.scene) return;
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, g.cells.length);
    mesh.name = "hydrology-debug";
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.visible = this.showDebug;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (const cell of g.cells) {
      if (!cell.valid || cell.blocked) {
        dummy.position.set(cell.x, -100, cell.z);
        dummy.scale.set(0.0001, 1, 0.0001);
      } else {
        dummy.position.set(cell.x, cell.baseHeight + 0.085, cell.z);
        dummy.scale.set(g.dx * 0.88, 1, g.dz * 0.88);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(cell.index, dummy.matrix);
      mesh.setColorAt(cell.index, color.setHex(0x7fa7c9));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
    this.debugMesh = mesh;
    this.updateDebugLayer();
  }

  setShowDebug(visible) {
    this.showDebug = Boolean(visible);
    if (this.debugMesh) {
      this.debugMesh.visible = this.showDebug;
      if (this.showDebug) this.updateDebugLayer();
    }
    return this;
  }

  updateDebugLayer() {
    if (!this.debugMesh || !this.grid || !this.showDebug) return;
    const g = this.grid;
    const color = new THREE.Color();
    const dry = new THREE.Color(0xd9e6f2);
    const wet = new THREE.Color(0x3f7fb5);
    const pond = new THREE.Color(0x1d4e89);
    const snow = new THREE.Color(0xf4f8fc);
    const frost = new THREE.Color(0xcfe6f2);
    for (const cell of g.cells) {
      if (!cell.valid || cell.blocked) continue;
      color.copy(dry).lerp(wet, clamp(cell.wetness, 0, 1));
      if (cell.ponding > 0.05) color.lerp(pond, clamp(cell.ponding / 1.2, 0, 1));
      if (cell.frost > 0.05) color.lerp(frost, clamp(cell.frost, 0, 1) * 0.6);
      if (cell.snow > 0.1) color.lerp(snow, clamp(cell.snow / 2.5, 0, 1));
      this.debugMesh.setColorAt(cell.index, color);
    }
    this.debugMesh.instanceColor.needsUpdate = true;
  }

  getState() {
    return { ...this.snapshot, balance: { ...this.snapshot.balance }, units: { ...this.snapshot.units } };
  }

  dispose() {
    this._disposeDebug();
    this.grid = null;
    this.initialized = false;
  }
}

function idxFallback(anchorIndices) {
  return !anchorIndices || anchorIndices.length === 0;
}
