import { DEG2RAD, RAD2DEG, clamp, wrap360 } from "../geography/CoordinateSystem.js";
import { getZonedParts, zonedTimeToEpoch } from "../time/TimeSystem.js";
import { horizontalFromHourAngle, julianDay, solarLongitude } from "./SunCalculator.js";

/**
 * 月亮位置与月相近似计算（Paul Schlyter 低精度月球轨道 + 主要摄动项）。
 * 精度约 1~2°，足以驱动月光方向、月相与月出月落展示；
 * 不用于专业天文历表。方位角同样以真北为 0°，顺时针增加。
 */

const MS_PER_DAY = 86400000;
const JD_UNIX_EPOCH = 2440587.5;

const norm360 = (deg) => ((deg % 360) + 360) % 360;
const rev = (deg) => norm360(deg) * DEG2RAD;

function moonGeo(epochMs) {
  const d = julianDay(epochMs) - 2451543.5;

  // 太阳轨道要素（用于月相与摄动）
  const ws = 282.9404 + 4.70935e-5 * d;
  const es = 0.016709 - 1.151e-9 * d;
  const Ms = norm360(356.047 + 0.9856002585 * d);
  const sunLon = solarLongitude(epochMs);

  // 月球轨道要素
  const N = norm360(125.1228 - 0.0529538083 * d);
  const i = 5.1454;
  const w = norm360(318.0634 + 0.1643573223 * d);
  const a = 60.2666; // 地球半径
  const e = 0.0549;
  const M = norm360(115.3654 + 13.0649929509 * d);

  // 开普勒方程迭代求偏近点角 E
  let E = M + e * RAD2DEG * Math.sin(rev(M)) * (1 + e * Math.cos(rev(M)));
  for (let k = 0; k < 4; k++) {
    const delta = (E - e * RAD2DEG * Math.sin(rev(E)) - M) / (1 - e * Math.cos(rev(E)));
    E -= delta;
  }
  const xv = a * (Math.cos(rev(E)) - e);
  const yv = a * Math.sqrt(1 - e * e) * Math.sin(rev(E));
  const v = Math.atan2(yv, xv);
  const r = Math.hypot(xv, yv);
  const vw = v + rev(w);
  const cosN = Math.cos(rev(N));
  const sinN = Math.sin(rev(N));
  const cosI = Math.cos(rev(i));
  const sinI = Math.sin(rev(i));

  // 黄道直角坐标
  const xe = r * (cosN * Math.cos(vw) - sinN * Math.sin(vw) * cosI);
  const ye = r * (sinN * Math.cos(vw) + cosN * Math.sin(vw) * cosI);
  const ze = r * Math.sin(vw) * sinI;

  let lon = norm360(Math.atan2(ye, xe) * RAD2DEG);
  let lat = Math.atan2(ze, Math.hypot(xe, ye)) * RAD2DEG;

  // 主要摄动项（度）
  const Lm = norm360(N + w + M);
  const Ls = norm360(Ms + ws);
  const D = norm360(Lm - Ls);
  const F = norm360(Lm - N);
  const Dm = rev(D);
  const Mm = rev(M);
  const Msm = rev(Ms);
  const Fm = rev(F);

  lon +=
    -1.274 * Math.sin(Mm - 2 * Dm) +
    0.658 * Math.sin(2 * Dm) -
    0.186 * Math.sin(Msm) -
    0.059 * Math.sin(2 * Mm - 2 * Dm) -
    0.057 * Math.sin(Mm - 2 * Dm + Msm) +
    0.053 * Math.sin(Mm + 2 * Dm) +
    0.046 * Math.sin(2 * Dm - Msm) +
    0.041 * Math.sin(Mm - Msm) -
    0.035 * Math.sin(Dm) -
    0.031 * Math.sin(Mm + Msm) -
    0.015 * Math.sin(2 * Fm - 2 * Dm) +
    0.011 * Math.sin(Mm - 4 * Dm);
  lat +=
    -0.173 * Math.sin(Fm - 2 * Dm) -
    0.055 * Math.sin(Mm - Fm - 2 * Dm) -
    0.046 * Math.sin(Mm + Fm - 2 * Dm) +
    0.033 * Math.sin(Fm + 2 * Dm) +
    0.017 * Math.sin(2 * Mm + Fm);
  lon = norm360(lon);

  // 黄道 → 赤道
  const ecl = (23.4393 - 3.563e-7 * d) * DEG2RAD;
  const lonRad = lon * DEG2RAD;
  const latRad = lat * DEG2RAD;
  const xeq = r * Math.cos(latRad) * Math.cos(lonRad);
  const yeq = r * (Math.cos(latRad) * Math.sin(lonRad) * Math.cos(ecl) - Math.sin(latRad) * Math.sin(ecl));
  const zeq = r * (Math.cos(latRad) * Math.sin(lonRad) * Math.sin(ecl) + Math.sin(latRad) * Math.cos(ecl));
  const ra = norm360(Math.atan2(yeq, xeq) * RAD2DEG);
  const dec = Math.atan2(zeq, Math.hypot(xeq, yeq)) * RAD2DEG;

  // 恒星时与格林尼治平恒星时
  const gmst0 = norm360(Ls + 180);
  return { ra, dec, lon, lat, distance: r, gmst0, sunLon, D, F };
}

function moonHorizontal(epochMs, latitude, longitude) {
  const geo = moonGeo(epochMs);
  const utHours = ((((epochMs % MS_PER_DAY) + MS_PER_DAY) % MS_PER_DAY) / 3600000);
  const sidTime = norm360(geo.gmst0 + utHours * 15 + longitude);
  const hourAngle = norm360(sidTime - geo.ra);
  const ha = hourAngle > 180 ? hourAngle - 360 : hourAngle;
  const { altitude, azimuth } = horizontalFromHourAngle(latitude, geo.dec, ha);
  return { ...geo, hourAngle: ha, altitude, azimuth };
}

export function moonPhaseName(phase) {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.03 || p > 0.97) return "新月";
  if (p < 0.22) return "蛾眉月";
  if (p < 0.28) return "上弦月";
  if (p < 0.47) return "盈凸月";
  if (p < 0.53) return "满月";
  if (p < 0.72) return "亏凸月";
  if (p < 0.78) return "下弦月";
  return "残月";
}

function findMoonRiseSet(latitude, longitude, timezone, epochMs) {
  const parts = getZonedParts(epochMs, timezone);
  const dayStart = zonedTimeToEpoch(
    { year: parts.year, month: parts.month, day: parts.day, hour: 0, minute: 0, second: 0 },
    timezone,
  );
  const stepMinutes = 10;
  const samples = Math.round((24 * 60) / stepMinutes) + 1;
  let prevAlt = moonHorizontal(dayStart, latitude, longitude).altitude;
  let rise = null;
  let set = null;
  for (let i = 1; i < samples; i++) {
    const t = dayStart + i * stepMinutes * 60000;
    const alt = moonHorizontal(t, latitude, longitude).altitude;
    if (!rise && prevAlt <= 0 && alt > 0) {
      const frac = -prevAlt / Math.max(alt - prevAlt, 1e-6);
      const localHours = (i - 1 + frac) * stepMinutes / 60;
      rise = { epoch: t - stepMinutes * 60000 + frac * stepMinutes * 60000, localHours };
    }
    if (!set && prevAlt > 0 && alt <= 0) {
      const frac = prevAlt / Math.max(prevAlt - alt, 1e-6);
      const localHours = (i - 1 + frac) * stepMinutes / 60;
      set = { epoch: t - stepMinutes * 60000 + frac * stepMinutes * 60000, localHours };
    }
    prevAlt = alt;
    if (rise && set) break;
  }
  return { rise, set };
}

function formatHours(hours) {
  if (hours == null) return "—";
  const total = (((hours % 24) + 24) % 24) * 3600;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * 完整月亮状态。
 * @returns {{altitude:number, azimuth:number, phase:number, illumination:number,
 *   phaseName:string, moonrise:string|null, moonset:string|null, ...}}
 */
export function computeMoonPosition(epochMs, latitude, longitude, timezone) {
  const lat = clamp(latitude, -90, 90);
  const lon = clamp(longitude, -180, 180);
  const pos = moonHorizontal(epochMs, lat, lon);

  // 月相：日月黄经差（0=新月，0.25=上弦，0.5=满月，0.75=下弦）
  const elongation = norm360(pos.lon - pos.sunLon);
  const phase = elongation / 360;
  const cosElong = Math.cos(pos.lat * DEG2RAD) * Math.cos(elongation * DEG2RAD);
  const illumination = clamp((1 - cosElong) / 2, 0, 1);
  const { rise, set } = findMoonRiseSet(lat, lon, timezone, epochMs);

  return {
    altitude: pos.altitude,
    azimuth: pos.azimuth,
    phase,
    illumination,
    phaseName: moonPhaseName(phase),
    phaseAngle: elongation,
    distanceKm: pos.distance * 6371,
    eclipticLongitude: pos.lon,
    eclipticLatitude: pos.lat,
    ra: pos.ra,
    dec: pos.dec,
    hourAngle: pos.hourAngle,
    isUp: pos.altitude > 0,
    riseEpoch: rise?.epoch ?? null,
    setEpoch: set?.epoch ?? null,
    riseLocalHours: rise?.localHours ?? null,
    setLocalHours: set?.localHours ?? null,
    moonrise: rise ? formatHours(rise.localHours) : "—",
    moonset: set ? formatHours(set.localHours) : "—",
  };
}
