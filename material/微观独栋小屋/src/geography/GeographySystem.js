import { CLIMATE_PROFILES } from "../climate/ClimateProfiles.js";
import { ALL_CITY_PRESETS, CITY_PRESETS } from "../data/cityPresets.js";
import { clamp, wrap360 } from "./CoordinateSystem.js";

export const GEOGRAPHY_SURFACE_TYPES = [
  { id: "grass", name: "草地" },
  { id: "soil", name: "土壤" },
  { id: "rock", name: "岩石" },
  { id: "forest", name: "林地" },
  { id: "water", name: "水域" },
  { id: "urban", name: "城镇" },
];

const clampLat = (v) => clamp(Number(v), -90, 90);
const clampLon = (v) => clamp(Number(v), -180, 180);

/**
 * 地理系统：唯一维护经纬度、海拔、景观朝向、时区、地形坡度 / 坡向、
 * 地表类型与气候区域。只描述“在哪里”，不计算太阳或天气。
 *
 * 世界坐标约定：真北 = -Z，真东 = +X；景观朝向 0° 表示正面朝北。
 */
export class GeographySystem {
  constructor(initial = {}) {
    const base = {
      latitude: 39.12,
      longitude: 117.2,
      elevation: 10,
      orientation: 180, // 默认坐北朝南，与示例景观原视角一致
      timezone: "Asia/Shanghai",
      terrainSlope: 0,
      terrainAspect: 180,
      surfaceType: "grass",
      climateId: "temperateMonsoon",
      climateOverrides: {},
      cityId: null,
      cityName: "自定义位置",
      region: "",
      seed: 20260101,
      ...initial,
    };
    this.state = null;
    this.update(base);
    if (!this.state.cityId && initial.cityId == null) {
      // 若初始值与天津一致则标记为天津
      if (Math.abs(this.state.latitude - 39.12) < 0.01 && Math.abs(this.state.longitude - 117.2) < 0.01) {
        this.state.cityId = "tianjin";
        this.state.cityName = "天津";
        this.state.region = "中国 · 华北";
      }
    }
  }

  update(patch = {}) {
    const cur = this.state ?? {};
    const next = { ...cur };
    if ("latitude" in patch) next.latitude = clampLat(patch.latitude);
    if ("longitude" in patch) next.longitude = clampLon(patch.longitude);
    if ("elevation" in patch) next.elevation = clamp(Number(patch.elevation), -500, 9000);
    if ("orientation" in patch) next.orientation = wrap360(patch.orientation);
    if ("timezone" in patch && patch.timezone) next.timezone = String(patch.timezone);
    if ("terrainSlope" in patch) next.terrainSlope = clamp(Number(patch.terrainSlope), 0, 60);
    if ("terrainAspect" in patch) next.terrainAspect = wrap360(patch.terrainAspect);
    if ("surfaceType" in patch) next.surfaceType = String(patch.surfaceType);
    if ("climateId" in patch) {
      next.climateId = CLIMATE_PROFILES[patch.climateId] ? patch.climateId : cur.climateId ?? "temperateMonsoon";
    }
    if ("climateOverrides" in patch) next.climateOverrides = { ...(patch.climateOverrides ?? {}) };
    if ("seed" in patch) next.seed = Number.isFinite(Number(patch.seed)) ? Number(patch.seed) : cur.seed ?? 20260101;
    if ("cityId" in patch) next.cityId = patch.cityId;
    if ("cityName" in patch) next.cityName = patch.cityName;
    if ("region" in patch) next.region = patch.region;

    next.hemisphere = next.latitude < 0 ? "south" : next.latitude > 0 ? "north" : "equator";
    next.hemisphereLabel = next.latitude < 0 ? "南半球" : next.latitude > 0 ? "北半球" : "赤道";
    next.latitudeLabel = `${Math.abs(next.latitude).toFixed(2)}°${next.latitude >= 0 ? "N" : "S"}`;
    next.longitudeLabel = `${Math.abs(next.longitude).toFixed(2)}°${next.longitude >= 0 ? "E" : "W"}`;
    this.state = next;
    return this.getState();
  }

  /** 应用城市地理预设（经度 / 纬度 / 海拔 / 时区 / 气候区），不改变时间与天气。 */
  applyCity(cityId, { presetTable = ALL_CITY_PRESETS } = {}) {
    const city = presetTable[cityId] ?? CITY_PRESETS[cityId];
    if (!city) return null;
    return this.update({
      latitude: city.latitude,
      longitude: city.longitude,
      elevation: city.elevation,
      timezone: city.timezone,
      climateId: city.climateId,
      climateOverrides: city.climateOverrides ?? {},
      cityId: city.id,
      cityName: city.name,
      region: city.region ?? "",
    });
  }

  setClimate(climateId) {
    if (!CLIMATE_PROFILES[climateId]) return null;
    return this.update({ climateId, climateOverrides: {}, cityId: null, cityName: "自定义位置", region: "" });
  }

  getState() {
    return { ...this.state, climateOverrides: { ...this.state.climateOverrides } };
  }
}
