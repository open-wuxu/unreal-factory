import { wrap180, wrap360 } from "../geography/CoordinateSystem.js";
import { zonedTimeToEpoch } from "./TimeSystem.js";
import { solarLongitude } from "../astronomy/SunCalculator.js";

const DAY_MS = 86400000;

/**
 * 二十四节气（按太阳视黄经每 15° 划分，而非固定日期）。
 * 黄经 0° 为春分，90° 夏至，180° 秋分，270° 冬至。
 */
export const SOLAR_TERMS = [
  { index: 0, name: "立春", longitude: 315, en: "Lichun" },
  { index: 1, name: "雨水", longitude: 330, en: "Yushui" },
  { index: 2, name: "惊蛰", longitude: 345, en: "Jingzhe" },
  { index: 3, name: "春分", longitude: 0, en: "Chunfen" },
  { index: 4, name: "清明", longitude: 15, en: "Qingming" },
  { index: 5, name: "谷雨", longitude: 30, en: "Guyu" },
  { index: 6, name: "立夏", longitude: 45, en: "Lixia" },
  { index: 7, name: "小满", longitude: 60, en: "Xiaoman" },
  { index: 8, name: "芒种", longitude: 75, en: "Mangzhong" },
  { index: 9, name: "夏至", longitude: 90, en: "Xiazhi" },
  { index: 10, name: "小暑", longitude: 105, en: "Xiaoshu" },
  { index: 11, name: "大暑", longitude: 120, en: "Dashu" },
  { index: 12, name: "立秋", longitude: 135, en: "Liqiu" },
  { index: 13, name: "处暑", longitude: 150, en: "Chushu" },
  { index: 14, name: "白露", longitude: 165, en: "Bailu" },
  { index: 15, name: "秋分", longitude: 180, en: "Qiufen" },
  { index: 16, name: "寒露", longitude: 195, en: "Hanlu" },
  { index: 17, name: "霜降", longitude: 210, en: "Shuangjiang" },
  { index: 18, name: "立冬", longitude: 225, en: "Lidong" },
  { index: 19, name: "小雪", longitude: 240, en: "Xiaoxue" },
  { index: 20, name: "大雪", longitude: 255, en: "Daxue" },
  { index: 21, name: "冬至", longitude: 270, en: "Dongzhi" },
  { index: 22, name: "小寒", longitude: 285, en: "Xiaohan" },
  { index: 23, name: "大寒", longitude: 300, en: "Dahan" },
];

const TERM_BY_LON = new Map(SOLAR_TERMS.map((t) => [t.longitude, t]));

/** 黄经 → 北半球季节 */
export function northSeasonFromLongitude(longitude) {
  const lon = wrap360(longitude);
  if (lon >= 315 || lon < 45) return { id: "spring", label: "春季", en: "spring" };
  if (lon < 135) return { id: "summer", label: "夏季", en: "summer" };
  if (lon < 225) return { id: "autumn", label: "秋季", en: "autumn" };
  return { id: "winter", label: "冬季", en: "winter" };
}

const SOUTH_SWAP = { spring: "autumn", summer: "winter", autumn: "spring", winter: "summer" };
const SEASON_LABELS = { spring: "春季", summer: "夏季", autumn: "秋季", winter: "冬季" };

export function seasonForHemisphere(northSeason, latitude) {
  const id = latitude < 0 ? SOUTH_SWAP[northSeason.id] : northSeason.id;
  return { id, label: SEASON_LABELS[id], en: id, northId: northSeason.id };
}

function crossingDelta(epochMs, targetLongitude) {
  return wrap180(solarLongitude(epochMs) - targetLongitude);
}

/**
 * 查找 nearEpochMs 附近太阳视黄经经过 targetLongitude 的时刻（UTC 毫秒）。
 * 利用太阳黄经单调递增，在估计时刻 ±5 天内做二分。
 */
export function findTermEpoch(targetLongitude, nearEpochMs) {
  const target = wrap360(targetLongitude);
  const deltaDeg = wrap180(target - solarLongitude(nearEpochMs));
  const estimate = nearEpochMs + (deltaDeg / 0.98564736) * DAY_MS;
  let lo = estimate - 5 * DAY_MS;
  let hi = estimate + 5 * DAY_MS;
  let guard = 0;
  while (crossingDelta(lo, target) > 0 && guard++ < 12) lo -= 5 * DAY_MS;
  guard = 0;
  while (crossingDelta(hi, target) < 0 && guard++ < 12) hi += 5 * DAY_MS;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (crossingDelta(mid, target) < 0) lo = mid;
    else hi = mid;
  }
  // 返回上界 hi：确保时刻位于黄经越过目标值之后（避免浮点误差落在节气交界前一刻）
  return hi;
}

/** 某年第 index 个节气（按立春起算顺序）的 UTC 时刻。 */
export function findTermInYear(termIndex, year, timezone = "Asia/Shanghai") {
  const term = SOLAR_TERMS[((termIndex % 24) + 24) % 24];
  const yearStart = zonedTimeToEpoch({ year, month: 1, day: 1, hour: 0, minute: 0, second: 0 }, timezone);
  // 以春分（0°）约在年内第 79.5 天为基准，把黄经换算为年内近似日期；
  // 黄经 285°~345° 的节气（小寒…惊蛰）换算后会跨年，需要折回本年 1~3 月
  const longitude = term.longitude;
  let dayOfYear = 79.5 + (longitude / 360) * 365.2422;
  while (dayOfYear > 365.2422) dayOfYear -= 365.2422;
  const estimate = yearStart + (dayOfYear - 1) * DAY_MS;
  return findTermEpoch(longitude, estimate);
}

/**
 * 计算当前节气、上一个 / 下一个节气、精确起止时刻与进度。
 * @param {number} epochMs
 * @param {number} latitude 用于判定南北半球季节
 */
export function getSolarTermInfo(epochMs, latitude = 39.12) {
  const sunLongitude = solarLongitude(epochMs);
  // 找到当前所在节气：太阳黄经已越过、且距离最近的起点
  let current = SOLAR_TERMS[0];
  let bestDiff = 360;
  for (const term of SOLAR_TERMS) {
    const diff = wrap360(sunLongitude - term.longitude);
    if (diff < bestDiff) {
      bestDiff = diff;
      current = term;
    }
  }
  const currentIndex = SOLAR_TERMS.indexOf(current);
  const next = SOLAR_TERMS[(currentIndex + 1) % 24];
  const prev = SOLAR_TERMS[(currentIndex + 23) % 24];

  const startEpoch = findTermEpoch(current.longitude, epochMs - (bestDiff / 0.98564736) * DAY_MS);
  const nextEstimate = startEpoch + 15.2 * DAY_MS;
  let nextEpoch = findTermEpoch(next.longitude, nextEstimate);
  // 保证 nextEpoch 在当前时刻之后（处理极端浮点误差）
  let safety = 0;
  while (nextEpoch <= epochMs && safety++ < 3) nextEpoch = findTermEpoch(next.longitude, nextEpoch + 15.2 * DAY_MS);
  const prevEpoch = findTermEpoch(prev.longitude, startEpoch - 15.2 * DAY_MS);
  const termLength = Math.max(nextEpoch - startEpoch, 1);
  const progress = Math.min(1, Math.max(0, (epochMs - startEpoch) / termLength));
  const msToNext = Math.max(0, nextEpoch - epochMs);

  const northSeason = northSeasonFromLongitude(sunLongitude);
  const season = seasonForHemisphere(northSeason, latitude);

  return {
    current: { ...current, index: currentIndex },
    previous: { ...prev },
    next: { ...next },
    startEpoch,
    nextEpoch,
    prevEpoch,
    progress,
    progressPercent: progress * 100,
    msToNext,
    daysToNext: msToNext / DAY_MS,
    sunLongitude,
    seasonId: season.id,
    seasonLabel: season.label,
    northSeasonId: northSeason.id,
    northSeasonLabel: northSeason.label,
    hemisphere: latitude < 0 ? "南半球" : "北半球",
    latitude,
    daysSinceStart: (epochMs - startEpoch) / DAY_MS,
  };
}

export { TERM_BY_LON };
