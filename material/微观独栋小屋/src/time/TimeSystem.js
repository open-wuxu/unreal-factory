/**
 * 时间系统：维护模拟时刻（UTC 毫秒）+ 时区，提供本地日期时间换算、
 * 模拟时间倍速 / 暂停 / 回退 / 跳转与实时同步。
 *
 * 约定：
 * - 内部唯一时间真值是 epochMs（UTC 毫秒）。
 * - 显示的“本地时间”由 IANA 时区通过 Intl 换算，支持夏令时。
 * - 与渲染帧率无关：推进量由 SimulationClock 的模拟时间增量给出。
 */

const formatterCache = new Map();

function getFormatter(timeZone) {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

const pad2 = (n) => String(Math.floor(n)).padStart(2, "0");

/** 把一个 UTC 时刻按 IANA 时区展开为本地年月日时分秒。 */
export function getZonedParts(epochMs, timeZone) {
  const parts = getFormatter(timeZone).formatToParts(new Date(epochMs));
  const map = {};
  for (const part of parts) {
    if (part.type !== "literal") map[part.type] = Number(part.value);
  }
  // 部分浏览器在午夜会给出 hour=24，这里归一为 0
  let hour = map.hour ?? 0;
  let dayShift = 0;
  if (hour === 24) {
    hour = 0;
    dayShift = 1;
  }
  const base = Date.UTC(map.year, (map.month ?? 1) - 1, map.day ?? 1) + dayShift * 86400000;
  const date = new Date(base);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour,
    minute: map.minute ?? 0,
    second: map.second ?? 0,
  };
}

/** 本地年月日时分秒 → UTC 毫秒（迭代修正时区偏移，兼容夏令时）。 */
export function zonedTimeToEpoch(parts, timeZone) {
  const year = parts.year ?? 2027;
  const month = parts.month ?? 1;
  const day = parts.day ?? 1;
  const hour = parts.hour ?? 0;
  const minute = parts.minute ?? 0;
  const second = parts.second ?? 0;
  const target = Date.UTC(year, month - 1, day, hour, minute, second);
  let guess = target;
  for (let i = 0; i < 4; i++) {
    const p = getZonedParts(guess, timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = asUtc - target;
    if (diff === 0) break;
    guess -= diff;
  }
  return guess;
}

/** 指定时刻某时区的 UTC 偏移（分钟，东为正）。 */
export function getTimezoneOffsetMinutes(epochMs, timeZone) {
  const p = getZonedParts(epochMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(epochMs / 1000) * 1000) / 60000);
}

/** 时区当前显示的 UTC 偏移字符串，例如 "UTC+08:00"。 */
export function formatTimezoneOffset(epochMs, timeZone) {
  const minutes = getTimezoneOffsetMinutes(epochMs, timeZone);
  const sign = minutes >= 0 ? "+" : "-";
  const abs = Math.abs(minutes);
  return `UTC${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year) {
  return isLeapYear(year) ? 366 : 365;
}

/** 年内第几天（1 起，本地日期）。 */
export function dayOfYearFromParts(parts) {
  const start = Date.UTC(parts.year, 0, 1);
  const current = Date.UTC(parts.year, parts.month - 1, parts.day);
  return Math.floor((current - start) / 86400000) + 1;
}

/** 判断本地日期 key，用于按日缓存气候 / 节气等。 */
export function dateKeyFromParts(parts) {
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

export class TimeSystem {
  constructor({ timezone = "Asia/Shanghai", epochMs = Date.now(), clock = null } = {}) {
    this.timezone = timezone || "Asia/Shanghai";
    this.epochMs = Number.isFinite(epochMs) ? epochMs : Date.now();
    this.clock = clock;
    this.realTimeSync = false;
  }

  setClock(clock) {
    this.clock = clock;
    return this;
  }

  setEpoch(epochMs) {
    if (Number.isFinite(epochMs)) this.epochMs = epochMs;
    return this.epochMs;
  }

  /** 模拟时间推进（秒）。实时同步模式下由外部用 Date.now() 覆盖。 */
  advanceSim(seconds) {
    if (!Number.isFinite(seconds) || seconds === 0) return this.epochMs;
    this.epochMs += seconds * 1000;
    return this.epochMs;
  }

  setTimezone(timeZone, { keepLocal = true } = {}) {
    if (!timeZone) return this;
    try {
      getFormatter(timeZone).format(new Date(this.epochMs));
    } catch {
      return this; // 非法时区名忽略
    }
    if (keepLocal) {
      const parts = getZonedParts(this.epochMs, this.timezone);
      this.epochMs = zonedTimeToEpoch(parts, timeZone);
    }
    this.timezone = timeZone;
    return this;
  }

  getLocalParts(timeZone = this.timezone) {
    return getZonedParts(this.epochMs, timeZone);
  }

  setLocalParts(parts) {
    const merged = { ...this.getLocalParts(), ...parts };
    this.epochMs = zonedTimeToEpoch(merged, this.timezone);
    return this.epochMs;
  }

  /** 设置本地时间：接受 "YYYY-MM-DDTHH:mm:ss" 字符串或 {year,month,day,hour,minute,second}。 */
  setLocalDateTime(value) {
    if (typeof value === "string") {
      const m = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
      if (!m) return this.epochMs;
      return this.setLocalParts({
        year: Number(m[1]),
        month: Number(m[2]),
        day: Number(m[3]),
        hour: Number(m[4] ?? 0),
        minute: Number(m[5] ?? 0),
        second: Number(m[6] ?? 0),
      });
    }
    if (value && typeof value === "object") {
      return this.setLocalParts(value);
    }
    return this.epochMs;
  }

  /** 设置当天本地时间（0~86400 秒）。 */
  setLocalTimeSeconds(seconds) {
    const parts = this.getLocalParts();
    const clamped = ((Number(seconds) % 86400) + 86400) % 86400;
    const hour = Math.floor(clamped / 3600);
    const minute = Math.floor((clamped % 3600) / 60);
    const second = Math.floor(clamped % 60);
    return this.setLocalParts({ ...parts, hour, minute, second });
  }

  getLocalPartsWithDayOfYear(timeZone = this.timezone) {
    const parts = this.getLocalParts(timeZone);
    return { ...parts, dayOfYear: dayOfYearFromParts(parts) };
  }

  getData(clock = this.clock) {
    const parts = this.getLocalPartsWithDayOfYear();
    const date = `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
    const time = `${pad2(parts.hour)}:${pad2(parts.minute)}:${pad2(parts.second)}`;
    const daySeconds = parts.hour * 3600 + parts.minute * 60 + parts.second;
    return {
      epochMs: this.epochMs,
      timezone: this.timezone,
      timezoneOffset: formatTimezoneOffset(this.epochMs, this.timezone),
      dateTime: `${date}T${time}`,
      date,
      time,
      year: parts.year,
      month: parts.month,
      day: parts.day,
      hour: parts.hour,
      minute: parts.minute,
      second: parts.second,
      dayOfYear: parts.dayOfYear,
      daySeconds,
      dayProgress: daySeconds / 86400,
      speed: clock?.speed ?? 1,
      paused: clock?.paused ?? false,
      realTimeSync: this.realTimeSync,
      realElapsed: clock?.realElapsed ?? 0,
      simElapsed: clock?.simElapsed ?? 0,
      renderFrames: clock?.renderFrames ?? 0,
    };
  }
}
