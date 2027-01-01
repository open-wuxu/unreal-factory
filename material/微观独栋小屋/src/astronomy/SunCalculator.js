import {
  DEG2RAD,
  RAD2DEG,
  clamp,
  wrap360,
} from "../geography/CoordinateSystem.js";
import {
  dayOfYearFromParts,
  getTimezoneOffsetMinutes,
  getZonedParts,
  zonedTimeToEpoch,
} from "../time/TimeSystem.js";

/**
 * 太阳位置计算（NOAA Solar Calculator 低精度公式，误差 < 0.05°）。
 * - 输入的 epochMs 是 UTC 毫秒；纬度北正南负，经度东正西负。
 * - 输出方位角以真北为 0°，顺时针增加；高度角为几何高度角（度）。
 * - 日出 / 日落使用 -0.833° 几何高度角（含大气折射与太阳视半径）。
 */

const JD_UNIX_EPOCH = 2440587.5;
const MS_PER_DAY = 86400000;

export function julianDay(epochMs) {
  return epochMs / MS_PER_DAY + JD_UNIX_EPOCH;
}

/** 计算太阳轨道参数（黄经、赤纬、时差等）。 */
export function solarParams(epochMs) {
  const jd = julianDay(epochMs);
  const T = (jd - 2451545.0) / 36525;

  const L0 = wrap360(280.46646 + T * (36000.76983 + T * 0.0003032));
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const Mrad = M * DEG2RAD;
  const C =
    Math.sin(Mrad) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(2 * Mrad) * (0.019993 - 0.000101 * T) +
    Math.sin(3 * Mrad) * 0.000289;
  const trueLongitude = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  const apparentLongitude = wrap360(trueLongitude - 0.00569 - 0.00478 * Math.sin(omega * DEG2RAD));

  const meanObliquity =
    23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const obliquity = meanObliquity + 0.00256 * Math.cos(omega * DEG2RAD);
  const obliqRad = obliquity * DEG2RAD;
  const declination = Math.asin(Math.sin(obliqRad) * Math.sin(apparentLongitude * DEG2RAD)) * RAD2DEG;

  const y = Math.tan(obliqRad / 2) ** 2;
  const L0rad = L0 * DEG2RAD;
  const equationOfTime =
    4 *
    RAD2DEG *
    (y * Math.sin(2 * L0rad) -
      2 * e * Math.sin(Mrad) +
      4 * e * y * Math.sin(Mrad) * Math.cos(2 * L0rad) -
      0.5 * y * y * Math.sin(4 * L0rad) -
      1.25 * e * e * Math.sin(2 * Mrad));

  return {
    jd,
    T,
    L0,
    M,
    eccentricity: e,
    equationOfTime,
    declination,
    apparentLongitude,
    obliquity,
  };
}

/** 太阳视黄经（度，0~360；春分 0°，夏至 90°，秋分 180°，冬至 270°）。 */
export function solarLongitude(epochMs) {
  return solarParams(epochMs).apparentLongitude;
}

/** 由赤纬、时角、纬度求高度角与方位角（度）。 */
export function horizontalFromHourAngle(latitude, declination, hourAngleDeg) {
  const lat = latitude * DEG2RAD;
  const dec = declination * DEG2RAD;
  const H = hourAngleDeg * DEG2RAD;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinDec = Math.sin(dec);
  const cosDec = Math.cos(dec);

  const up = sinLat * sinDec + cosLat * cosDec * Math.cos(H);
  const altitude = Math.asin(clamp(up, -1, 1)) * RAD2DEG;
  // 地平坐标系 ENU：东 / 北分量，再由 atan2(east, north) 得真北顺时针方位角
  const east = -cosDec * Math.sin(H);
  const north = cosLat * sinDec - sinLat * cosDec * Math.cos(H);
  let azimuth = Math.atan2(east, north) * RAD2DEG;
  if (azimuth < 0) azimuth += 360;
  return { altitude, azimuth };
}

function hourAngleForAltitude(latitude, declination, altitudeDeg) {
  const lat = latitude * DEG2RAD;
  const dec = declination * DEG2RAD;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinDec = Math.sin(dec);
  const cosDec = Math.cos(dec);
  const denom = cosLat * cosDec;
  const sinH0 = Math.sin(altitudeDeg * DEG2RAD);
  if (Math.abs(denom) < 1e-9) {
    return sinLat * sinDec > sinH0 ? -2 : 2; // 极昼 / 极夜
  }
  return (sinH0 - sinLat * sinDec) / denom;
}

function normalizeHour(hours) {
  return ((hours % 24) + 24) % 24;
}

export function formatHours(hours) {
  const total = normalizeHour(hours) * 3600;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** 昼夜阶段名称（结合高度角与地方时）。 */
export function getDayPhase(altitude, localHour) {
  const morning = localHour < 12;
  let id = "night";
  let label = "夜晚";
  if (altitude > -0.833 && (localHour < 5 || localHour >= 21) && altitude > 6) {
    id = "polar-day";
    label = "白夜";
  } else if (altitude <= -18) {
    id = "night";
    label = "夜晚";
  } else if (altitude <= -6) {
    id = morning ? "dawn" : "dusk";
    label = morning ? "黎明" : "黄昏";
  } else if (altitude <= -0.833) {
    id = "blue-hour";
    label = "蓝调时刻";
  } else if (altitude < 6) {
    id = morning ? "sunrise" : "sunset";
    label = morning ? "日出" : "日落";
  } else if (altitude >= 50 && localHour >= 10.5 && localHour < 14.5) {
    id = "noon";
    label = "正午";
  } else if (morning) {
    id = "morning";
    label = "清晨";
  } else {
    id = "afternoon";
    label = "午后";
  }
  return { id, label };
}

/**
 * 完整太阳状态。
 * @param {number} epochMs UTC 毫秒
 * @param {number} latitude 纬度（-90~90）
 * @param {number} longitude 经度（-180~180）
 * @param {string} timezone IANA 时区
 */
export function computeSunPosition(epochMs, latitude, longitude, timezone) {
  const lat = clamp(latitude, -90, 90);
  const lon = clamp(longitude, -180, 180);
  const params = solarParams(epochMs);
  const { declination, equationOfTime } = params;

  // 真太阳时（分钟，0~1440）与时角（度，正值为下午）
  const utcMinutes = (((epochMs % MS_PER_DAY) + MS_PER_DAY) % MS_PER_DAY) / 60000;
  let trueSolarTimeMinutes = (utcMinutes + equationOfTime + 4 * lon) % 1440;
  if (trueSolarTimeMinutes < 0) trueSolarTimeMinutes += 1440;
  let hourAngle = trueSolarTimeMinutes / 4 - 180;
  if (hourAngle < -180) hourAngle += 360;

  const { altitude, azimuth } = horizontalFromHourAngle(lat, declination, hourAngle);

  // 本地日期与太阳时（用于日出日落 / 地方时展示）
  const localParts = getZonedParts(epochMs, timezone);
  const offsetHours = getTimezoneOffsetMinutes(epochMs, timezone) / 60;
  const solarNoonLocalHours = 12 - equationOfTime / 60 - lon / 15 + offsetHours;
  const localHour = localParts.hour + localParts.minute / 60 + localParts.second / 3600;
  const dayOfYear = dayOfYearFromParts(localParts);
  const dayStartEpoch = zonedTimeToEpoch(
    { year: localParts.year, month: localParts.month, day: localParts.day, hour: 0, minute: 0, second: 0 },
    timezone,
  );
  const solarNoonEpoch = dayStartEpoch + solarNoonLocalHours * 3600000;

  // 日出 / 日落（-0.833°）与极昼 / 极夜
  const cosSunrise = hourAngleForAltitude(lat, declination, -0.833);
  const polarDay = cosSunrise < -1;
  const polarNight = cosSunrise > 1;
  const sunriseHourAngle = polarDay || polarNight ? null : Math.acos(clamp(cosSunrise, -1, 1)) * RAD2DEG;
  const daylightHours = polarDay ? 24 : polarNight ? 0 : (2 * sunriseHourAngle) / 15;
  const sunriseLocalHours = sunriseHourAngle == null ? null : normalizeHour(solarNoonLocalHours - sunriseHourAngle / 15);
  const sunsetLocalHours = sunriseHourAngle == null ? null : normalizeHour(solarNoonLocalHours + sunriseHourAngle / 15);
  const sunriseEpoch = sunriseHourAngle == null ? null : solarNoonEpoch - (sunriseHourAngle / 15) * 3600000;
  const sunsetEpoch = sunriseHourAngle == null ? null : solarNoonEpoch + (sunriseHourAngle / 15) * 3600000;

  // 晨昏蒙影：民用 -6°、航海 -12°、天文 -18°
  const twilight = {};
  for (const [name, alt] of [
    ["civil", -6],
    ["nautical", -12],
    ["astronomical", -18],
  ]) {
    const cosH = hourAngleForAltitude(lat, declination, alt);
    if (cosH < -1 || cosH > 1) {
      twilight[name] = { dawn: null, dusk: null, polarDay: cosH < -1, polarNight: cosH > 1 };
    } else {
      const H = Math.acos(clamp(cosH, -1, 1)) * RAD2DEG;
      twilight[name] = {
        dawn: solarNoonEpoch - (H / 15) * 3600000,
        dusk: solarNoonEpoch + (H / 15) * 3600000,
        dawnHours: normalizeHour(solarNoonLocalHours - H / 15),
        duskHours: normalizeHour(solarNoonLocalHours + H / 15),
        polarDay: false,
        polarNight: false,
      };
    }
  }

  const noonAltitude = 90 - Math.abs(lat - declination);
  const phase = getDayPhase(altitude, localHour);
  const isDay = altitude > -0.833;

  return {
    altitude,
    azimuth,
    declination,
    hourAngle,
    equationOfTime,
    apparentLongitude: params.apparentLongitude,
    trueSolarTimeMinutes,
    solarTime: `${String(Math.floor(trueSolarTimeMinutes / 60)).padStart(2, "0")}:${String(
      Math.floor(trueSolarTimeMinutes % 60),
    ).padStart(2, "0")}`,
    solarNoonLocalHours: normalizeHour(solarNoonLocalHours),
    solarNoonEpoch,
    sunriseEpoch,
    sunsetEpoch,
    sunriseLocalHours,
    sunsetLocalHours,
    sunrise: sunriseLocalHours == null ? (polarDay ? "极昼" : "极夜") : formatHours(sunriseLocalHours),
    sunset: sunsetLocalHours == null ? (polarDay ? "极昼" : "极夜") : formatHours(sunsetLocalHours),
    daylightHours,
    polarDay,
    polarNight,
    noonAltitude,
    twilight,
    dayPhase: phase.label,
    dayPhaseId: phase.id,
    isDay,
    localHour,
    localDate: localParts,
    dayOfYear,
  };
}
