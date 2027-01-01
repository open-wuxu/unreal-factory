import { DEG2RAD, clamp, wrap360 } from "../geography/CoordinateSystem.js";
import { getZonedParts } from "../time/TimeSystem.js";

/**
 * 气象系统（状态模型层）：
 * - 自动模式：气候平均态 + 确定性随机种子（离线模拟），结果可复现，不宣称真实天气；
 * - 手动模式：用户直接覆盖温度、湿度、风、云量、降水、能见度等参数；
 * - 真实数据模式：通过可注入 provider 读取外部观测；不可用或过期时明确回退到离线模拟。
 *
 * 视觉粒子与材质不直接读取本类，而是由 EnvironmentManager 将本类输出写入统一状态后分发。
 */

export const WEATHER_LIMITS = {
  temperature: [-60, 60],
  surfaceTemperature: [-70, 70],
  humidity: [0, 100],
  pressure: [850, 1080],
  windSpeed: [0, 30],
  windDirection: [0, 360],
  gust: [0, 1],
  cloudCover: [0, 100],
  precipitation: [0, 80],
  visibility: [0.05, 50],
};

export const WEATHER_UNITS = {
  temperature: "°C",
  surfaceTemperature: "°C",
  humidity: "%",
  pressure: "hPa",
  windSpeed: "m/s",
  windDirection: "°",
  gust: "0~1",
  cloudCover: "%",
  precipitation: "mm/h",
  visibility: "km",
};

export const PRECIPITATION_TYPES = [
  { id: "none", name: "无降水" },
  { id: "rain", name: "雨" },
  { id: "snow", name: "雪" },
  { id: "sleet", name: "雨夹雪" },
];

export const PRECIPITATION_TYPE_SETTINGS = [
  { id: "auto", name: "随温度自动" },
  { id: "rain", name: "雨" },
  { id: "snow", name: "雪" },
  { id: "sleet", name: "雨夹雪" },
];

const MS_PER_DAY = 86400000;
const DEFAULT_MAX_OBSERVATION_AGE = 30 * 60 * 1000;

const clampRange = (key, value, fallback = 0) =>
  clamp(Number.isFinite(Number(value)) ? Number(value) : fallback, WEATHER_LIMITS[key][0], WEATHER_LIMITS[key][1]);

/** 确定性整数哈希 → [0,1) */
function hash01(i, seed) {
  let h = (i | 0) ^ Math.imul(seed | 0, 374761393);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** 一维平滑值噪声（确定性、连续），用于天气系统演变。 */
export function smoothNoise1D(x, seed) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash01(i, seed) * (1 - u) + hash01(i + 1, seed) * u;
}

/** 昼夜温度曲线：05:00 最低，14:30 最高，返回 -1~1。 */
export function diurnalCurve(localHour) {
  const h = ((localHour % 24) + 24) % 24;
  if (h >= 5 && h <= 14.5) {
    return -Math.cos(Math.PI * ((h - 5) / 9.5));
  }
  const shifted = h < 5 ? h + 24 : h;
  return Math.cos(Math.PI * ((shifted - 14.5) / 14.5));
}

/** Magnus 公式：气温 °C 与相对湿度 % → 露点 °C。 */
export function dewPointFrom(temperature, humidity) {
  const rh = clamp(humidity, 1, 100);
  const a = 17.27;
  const b = 237.7;
  const alpha = Math.log(rh / 100) + (a * temperature) / (b + temperature);
  return (b * alpha) / (a - alpha);
}

/** 饱和水汽压差因子（0~1），用于蒸发估算。 */
export function drynessFactor(humidity) {
  return clamp(1 - clamp(humidity, 0, 100) / 100, 0, 1);
}

function estimateSurfaceTemperature(temperature, solarAltitude, cloudCover, precipitation, precipType) {
  const solar = Math.max(0, Math.sin(solarAltitude * DEG2RAD));
  const cloud = clamp(cloudCover, 0, 100) / 100;
  let surface = temperature + solar * (12 - 7 * cloud) - (solar <= 0.001 ? 2.4 : 0.6);
  if (precipitation > 0.5 && precipType === "rain") surface -= 1.0;
  if (precipType === "snow") surface = Math.min(surface, 0.3);
  return clamp(surface, -70, 70);
}

export class WeatherSystem {
  constructor({ seed = 20260101, maxObservationAgeMs = DEFAULT_MAX_OBSERVATION_AGE } = {}) {
    this.mode = "auto"; // auto | manual
    this.realDataMode = "offline"; // offline | real
    this.manual = null;
    this.provider = null;
    this.maxObservationAgeMs = maxObservationAgeMs;
    this.realObservation = null;
    this.realDataError = null;
    this.defaultSeed = seed;
    this.state = null;
    this.dirty = true;
  }

  get seed() {
    return this.defaultSeed;
  }

  setSeed(seed) {
    this.defaultSeed = Number.isFinite(Number(seed)) ? Number(seed) : 20260101;
    this.dirty = true;
  }

  // ---------------- 模式 ----------------

  setMode(mode) {
    if (mode !== "auto" && mode !== "manual") return this.mode;
    if (mode === "manual" && this.mode !== "manual") this.enterManual();
    this.mode = mode;
    this.dirty = true;
    return this.mode;
  }

  /** 从当前状态进入手动模式（保留现有参数作为起点）。 */
  enterManual(state = this.state) {
    const s = state ?? this.autoCompute(Date.now(), null, null, null);
    this.manual = {
      temperature: s.temperature,
      surfaceTemperatureOverride: null,
      humidity: s.humidity,
      pressure: s.pressure,
      windSpeed: s.windSpeed,
      windDirection: s.windDirection,
      gust: s.gust,
      cloudCover: s.cloudCover,
      precipitation: s.precipitation,
      precipitationTypeSetting: s.precipitationType === "none" ? "auto" : s.precipitationType,
      visibility: s.visibility,
    };
    return this.manual;
  }

  setManual(patch = {}) {
    if (this.mode !== "manual") {
      this.setMode("manual");
    }
    this.manual ??= this.enterManual();
    for (const [key, raw] of Object.entries(patch)) {
      if (key === "precipitationType" || key === "precipitationTypeSetting") {
        const value = raw === "none" ? "auto" : String(raw);
        this.manual.precipitationTypeSetting = ["auto", "rain", "snow", "sleet"].includes(value) ? value : "auto";
        if (this.manual.precipitationTypeSetting !== "auto" && this.manual.precipitation <= 0.02) {
          this.manual.precipitation = 2.5;
        }
      } else if (key === "surfaceTemperature") {
        this.manual.surfaceTemperatureOverride =
          raw === null || raw === undefined || raw === "" ? null : clampRange("surfaceTemperature", raw);
      } else if (key in WEATHER_LIMITS) {
        this.manual[key] = key === "windDirection" ? wrap360(raw) : clampRange(key, raw);
      }
    }
    this.dirty = true;
    return this;
  }

  clearManualOverride(key) {
    if (!this.manual) return this;
    if (key === "surfaceTemperature") this.manual.surfaceTemperatureOverride = null;
    this.dirty = true;
    return this;
  }

  /** 供 UI 读取的手动参数（包含温度等当前值）。 */
  getManualConfig() {
    if (!this.manual) return null;
    return { ...this.manual };
  }

  // ---------------- 真实数据 ----------------

  setRealDataProvider(provider) {
    this.provider = provider ?? null;
    this.realObservation = null;
    this.realDataError = null;
    this.dirty = true;
    return this;
  }

  setRealDataMode(mode) {
    this.realDataMode = mode === "real" ? "real" : "offline";
    if (this.realDataMode === "offline") this.realDataError = null;
    this.dirty = true;
    return this.realDataMode;
  }

  /** 拉取一次真实观测；失败时记录原因并由 update 回退到离线模拟。 */
  async refreshRealData(context = {}) {
    if (!this.provider || typeof this.provider.fetchWeather !== "function") {
      this.realObservation = null;
      this.realDataError = "未配置真实气象数据源";
      this.dirty = true;
      return { ok: false, error: this.realDataError };
    }
    try {
      const raw = await this.provider.fetchWeather(context);
      if (!raw || !Number.isFinite(Number(raw.temperature))) throw new Error("数据源返回内容缺少 temperature");
      this.realObservation = {
        ...raw,
        source: raw.source || this.provider.name || "外部数据源",
        updatedAt: raw.updatedAt ?? new Date().toISOString(),
        fetchedAt: Date.now(),
      };
      this.realDataError = null;
      this.dirty = true;
      return { ok: true, observation: { ...this.realObservation } };
    } catch (error) {
      this.realObservation = null;
      this.realDataError = `真实数据不可用：${error?.message ?? error}`;
      this.dirty = true;
      return { ok: false, error: this.realDataError };
    }
  }

  // ---------------- 自动模拟 ----------------

  autoCompute(epochMs, geography, climate, astronomy) {
    const geo = geography ?? {
      latitude: 39.12,
      longitude: 117.2,
      elevation: 10,
      timezone: "Asia/Shanghai",
      seed: this.defaultSeed,
    };
    const clim = climate ?? {
      dailyMean: 0,
      diurnalRange: 10,
      humidityBase: 58,
      cloudBase: 38,
      windBase: 2.8,
      precipFactor: 0.2,
      seasonalStrength: 0.8,
      snowFactor: 1,
      profileId: "temperateMonsoon",
      profileName: "温带季风气候",
    };
    const parts = getZonedParts(epochMs, geo.timezone);
    const localHour = parts.hour + parts.minute / 60 + parts.second / 3600;
    const days = epochMs / MS_PER_DAY;

    const baseSeed = Math.round(geo.seed ?? this.defaultSeed) | 0;
    const geoSeed =
      (Math.imul(baseSeed, 31) ^
        Math.imul(Math.round(geo.latitude * 10), 73856093) ^
        Math.imul(Math.round(geo.longitude * 10), 19349663)) |
      0;

    const cloudNoise = smoothNoise1D(days * 0.55 + 0.2, geoSeed + 11);
    const wetNoise = smoothNoise1D(days * 0.42 + 5.3, geoSeed + 23);
    const tempNoise = smoothNoise1D(days * 0.35 + 1.7, geoSeed + 37);
    const windNoise = smoothNoise1D(days * 0.6 + 2.2, geoSeed + 41);
    const dirNoise = smoothNoise1D(days * 0.25 + 4.4, geoSeed + 53);
    const humidNoise = smoothNoise1D(days * 0.5 + 7.7, geoSeed + 67);

    // 降水：湿润信号超过季节阈值时产生一次降水过程（随太阳黄经/月份变化）
    const threshold = 0.74 - 0.22 * clamp(clim.precipFactor, 0, 1);
    let precipitation = 0;
    if (wetNoise > threshold) {
      const strength = (wetNoise - threshold) / Math.max(1 - threshold, 0.05);
      precipitation =
        (0.4 + 14 * Math.pow(strength, 1.25)) * (0.55 + 0.7 * clamp(clim.precipFactor, 0, 1));
    }
    precipitation = clamp(precipitation, 0, 80);

    let cloudCover = clim.cloudBase + (cloudNoise - 0.5) * 85;
    if (precipitation > 0.05) cloudCover = Math.max(cloudCover, 68 + Math.min(28, precipitation * 2));
    cloudCover = clamp(cloudCover, 0, 100);
    const cloudFrac = cloudCover / 100;

    const curve = diurnalCurve(localHour);
    const diurnalAmp = (clim.diurnalRange / 2) * (1 - 0.55 * cloudFrac);
    const tempAnomaly = (tempNoise - 0.5) * 7;
    let temperature = clim.dailyMean + tempAnomaly + diurnalAmp * curve;
    if (precipitation > 0.2) temperature -= Math.min(2.5, 0.25 + precipitation * 0.12);
    temperature = clamp(temperature, -60, 60);

    let humidity =
      clim.humidityBase -
      12 * curve +
      (humidNoise - 0.5) * 24 +
      Math.min(20, precipitation * 2.5) +
      (cloudFrac - 0.5) * 8;
    humidity = clamp(humidity, 12, 100);

    let windSpeed =
      clim.windBase * (0.45 + 0.95 * windNoise) +
      precipitation * 0.08 +
      Math.max(0, curve) * 0.2;
    windSpeed = clamp(windSpeed, 0, 30);
    const windDirection = wrap360(dirNoise * 360 + (tempNoise - 0.5) * 60);
    const gust = clamp(0.08 + windSpeed / 30 + precipitation / 40 + (windNoise - 0.5) * 0.12, 0, 1);

    const pressureBase =
      1013.25 * Math.pow(1 - 2.25577e-5 * clamp(geo.elevation ?? 0, 0, 9000), 5.25588);
    const pressure = pressureBase + (cloudNoise - 0.5) * 18 - Math.min(12, precipitation * 0.8);

    let precipitationType = "none";
    if (precipitation > 0.05) {
      if (temperature <= 0.0) precipitationType = "snow";
      else if (temperature < 1.5) precipitationType = "sleet";
      else precipitationType = "rain";
    }

    const dewPoint = dewPointFrom(temperature, humidity);

    // 能见度：降水 + 近地面辐射雾 / 平流雾（高湿、露点差小、风小）
    let visibility = 30 * Math.exp(-precipitation * 0.08);
    const spread = Math.max(0, temperature - dewPoint);
    const fogCond =
      clamp(1 - spread / 3, 0, 1) *
      clamp((humidity - 65) / 35, 0, 1) *
      clamp(1 - windSpeed / 4.5, 0, 1);
    const radiationBoost = localHour >= 3 && localHour <= 9 ? 0.25 : 0;
    const fog = clamp(fogCond * (1 + radiationBoost), 0, 1);
    visibility = Math.min(visibility, 30 * (1 - 0.9 * fog));
    if (precipitation > 0.05 && humidity > 95) visibility = Math.min(visibility, 6);
    visibility = clamp(visibility, 0.2, 50);

    const solarAltitude = astronomy?.sunAltitude ?? 0;
    const surfaceTemperature = estimateSurfaceTemperature(
      temperature,
      solarAltitude,
      cloudCover,
      precipitation,
      precipitationType,
    );

    return {
      temperature,
      surfaceTemperature,
      humidity,
      pressure,
      windSpeed,
      windDirection,
      gust,
      cloudCover,
      precipitation,
      precipitationType,
      visibility,
      dewPoint,
      dataSource: `离线模拟（气候: ${clim.profileName ?? clim.profileId} · 种子 ${baseSeed}）`,
      updatedAt: new Date(epochMs).toISOString(),
      isRealData: false,
      fallbackReason: null,
    };
  }

  // ---------------- 主更新 ----------------

  update(epochMs, geography, climate, astronomy) {
    let next;
    const auto = this.autoCompute(epochMs, geography, climate, astronomy);

    if (this.mode === "manual" && this.manual) {
      const m = this.manual;
      const temperature = clamp(m.temperature, ...WEATHER_LIMITS.temperature);
      const humidity = clamp(m.humidity, ...WEATHER_LIMITS.humidity);
      const precipitation = clamp(m.precipitation, ...WEATHER_LIMITS.precipitation);
      const setting = m.precipitationTypeSetting ?? "auto";
      let precipitationType = "none";
      if (precipitation > 0.02) {
        if (setting === "auto") {
          precipitationType = temperature <= 0 ? "snow" : temperature < 1.5 ? "sleet" : "rain";
        } else {
          precipitationType = setting;
        }
      }
      const surfaceTemperature =
        m.surfaceTemperatureOverride != null
          ? clamp(m.surfaceTemperatureOverride, ...WEATHER_LIMITS.surfaceTemperature)
          : estimateSurfaceTemperature(
              temperature,
              astronomy?.sunAltitude ?? 0,
              m.cloudCover,
              precipitation,
              precipitationType,
            );
      const dewPoint = dewPointFrom(temperature, humidity);
      next = {
        temperature,
        surfaceTemperature,
        humidity,
        pressure: clamp(m.pressure, ...WEATHER_LIMITS.pressure),
        windSpeed: clamp(m.windSpeed, ...WEATHER_LIMITS.windSpeed),
        windDirection: wrap360(m.windDirection),
        gust: clamp(m.gust, ...WEATHER_LIMITS.gust),
        cloudCover: clamp(m.cloudCover, ...WEATHER_LIMITS.cloudCover),
        precipitation,
        precipitationType,
        visibility: clamp(m.visibility, ...WEATHER_LIMITS.visibility),
        dewPoint,
        dataSource: "手动覆盖（用户输入）",
        updatedAt: new Date(epochMs).toISOString(),
        isRealData: false,
        fallbackReason: null,
      };
    } else if (this.mode === "auto" && this.realDataMode === "real") {
      const obs = this.realObservation;
      const fresh =
        obs && Number.isFinite(obs.fetchedAt) && Date.now() - obs.fetchedAt <= this.maxObservationAgeMs;
      if (fresh) {
        const temperature = clamp(Number(obs.temperature), ...WEATHER_LIMITS.temperature);
        const humidity = clamp(Number(obs.humidity ?? auto.humidity), ...WEATHER_LIMITS.humidity);
        const precipitation = clamp(Number(obs.precipitation ?? 0), ...WEATHER_LIMITS.precipitation);
        const windSpeed = clamp(Number(obs.windSpeed ?? auto.windSpeed), ...WEATHER_LIMITS.windSpeed);
        const windDirection = wrap360(obs.windDirection ?? auto.windDirection);
        const cloudCover = clamp(Number(obs.cloudCover ?? auto.cloudCover), ...WEATHER_LIMITS.cloudCover);
        let precipitationType = obs.precipitationType;
        if (!PRECIPITATION_TYPES.some((t) => t.id === precipitationType)) {
          precipitationType =
            precipitation <= 0.02 ? "none" : temperature <= 0 ? "snow" : temperature < 1.5 ? "sleet" : "rain";
        }
        if (precipitation <= 0.02) precipitationType = "none";
        const surfaceTemperature =
          Number.isFinite(Number(obs.surfaceTemperature))
            ? clamp(Number(obs.surfaceTemperature), ...WEATHER_LIMITS.surfaceTemperature)
            : estimateSurfaceTemperature(temperature, astronomy?.sunAltitude ?? 0, cloudCover, precipitation, precipitationType);
        next = {
          temperature,
          surfaceTemperature,
          humidity,
          pressure: clamp(Number(obs.pressure ?? auto.pressure), ...WEATHER_LIMITS.pressure),
          windSpeed,
          windDirection,
          gust: clamp(Number(obs.gust ?? auto.gust), ...WEATHER_LIMITS.gust),
          cloudCover,
          precipitation,
          precipitationType,
          visibility: clamp(Number(obs.visibility ?? auto.visibility), ...WEATHER_LIMITS.visibility),
          dewPoint: dewPointFrom(temperature, humidity),
          dataSource: `真实观测（${obs.source}）`,
          updatedAt: String(obs.updatedAt),
          isRealData: true,
          fallbackReason: null,
        };
      } else {
        next = {
          ...auto,
          dataSource: "离线模拟（真实数据不可用，已回退）",
          fallbackReason: this.realDataError
            ? this.realDataError
            : obs
              ? "真实观测已超过有效期，已回退模拟"
              : this.provider
                ? "尚未获取到真实观测数据，已回退模拟"
                : "未配置真实气象数据源，已回退模拟",
          isRealData: false,
        };
      }
    } else {
      next = { ...auto, isRealData: false, fallbackReason: null };
    }

    this.state = next;
    this.dirty = false;
    return next;
  }

  getState() {
    return this.state ? { ...this.state } : null;
  }

  getConfig() {
    return {
      mode: this.mode,
      realDataMode: this.realDataMode,
      manual: this.manual ? { ...this.manual } : null,
    };
  }
}
