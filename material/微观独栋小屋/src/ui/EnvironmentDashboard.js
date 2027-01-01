const COMPASS_NAMES = ["北", "东北", "东", "东南", "南", "西南", "西", "西北"];

export function azimuthName(deg) {
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return COMPASS_NAMES[idx];
}

function weatherSummary(weather, controls) {
  if (!weather) return "—";
  const t = Math.round(weather.temperature);
  let main = "晴";
  const p = weather.precipitation ?? 0;
  if (p > 0.05) {
    if (weather.precipitationType === "snow") main = `降雪 ${p.toFixed(1)}`;
    else if (weather.precipitationType === "sleet") main = `雨夹雪 ${p.toFixed(1)}`;
    else main = `降雨 ${p.toFixed(1)}`;
  } else if ((weather.cloudCover ?? 0) >= 75) main = "阴";
  else if ((weather.cloudCover ?? 0) >= 35) main = "多云";
  const source = weather.isRealData ? "真实" : controls?.weatherMode === "manual" ? "手动" : weather.fallbackReason ? "回退模拟" : "模拟";
  return `${main} · ${t}°C · 湿度${Math.round(weather.humidity)}% · 风${(weather.windSpeed ?? 0).toFixed(1)}m/s ${azimuthName(weather.windDirection ?? 0)} · ${source}`;
}

/**
 * 场景外围环境仪表盘：在画布角落持续展示必要的地理、天文、天气与水文摘要，
 * 不占用控制面板空间；数值全部读取 EnvironmentManager 的统一状态快照。
 */
export class EnvironmentDashboard {
  constructor(container = document.getElementById("dashboard")) {
    this.container = container;
    this.lastSignature = "";
  }

  update(state) {
    if (!this.container || !state) return;
    const geo = state.geography ?? {};
    const astro = state.astronomy ?? {};
    const weather = state.weather ?? {};
    const hydro = state.hydrology ?? {};
    const controls = state.controls ?? {};
    const sunAlt = Number.isFinite(astro.sunAltitude) ? astro.sunAltitude.toFixed(0) : "—";
    const sunAz = Number.isFinite(astro.sunAzimuth) ? astro.sunAzimuth.toFixed(0) : "—";
    const moonAlt = Number.isFinite(astro.moonAltitude) ? astro.moonAltitude.toFixed(0) : "—";
    const moonAz = Number.isFinite(astro.moonAzimuth) ? astro.moonAzimuth.toFixed(0) : "—";
    const termProgress = Math.round(astro.term?.progressPercent ?? 0);
    const dayLength = Number.isFinite(astro.daylightHours) ? astro.daylightHours.toFixed(1) : "—";
    const wet = Math.round((hydro.surfaceWetness ?? 0) * 100);
    const snow = Math.round((hydro.snowCoverage ?? 0) * 100);
    const frost = Math.round((hydro.frostCoverage ?? 0) * 100);
    const ponding = (hydro.pondingDepth ?? 0).toFixed(2);

    const signature = [
      geo.cityName,
      geo.latitudeLabel,
      geo.longitudeLabel,
      geo.elevation,
      geo.hemisphereLabel,
      astro.seasonLabel,
      astro.solarTerm,
      termProgress,
      sunAlt,
      sunAz,
      moonAlt,
      moonAz,
      astro.moonPhaseName,
      Math.round((astro.moonIllumination ?? 0) * 100),
      astro.dayPhase,
      dayLength,
      weatherSummary(weather, controls),
      wet,
      snow,
      frost,
      ponding,
      controls.activeProcess ?? "",
    ].join("|");
    if (signature === this.lastSignature) return;
    this.lastSignature = signature;

    const location = geo.cityName && geo.cityName !== "自定义位置" ? geo.cityName : `${geo.latitudeLabel} ${geo.longitudeLabel}`;
    this.container.innerHTML = `
      <div class="dash-row dash-row--place">
        <span class="dash-icon" aria-hidden="true">◎</span>
        <span class="dash-main">${location}</span>
        <span class="dash-sub">${geo.latitudeLabel} · ${geo.longitudeLabel} · ${Math.round(geo.elevation ?? 0)}m</span>
        <span class="dash-tag">${geo.hemisphereLabel} · ${astro.seasonLabel ?? ""}</span>
      </div>
      <div class="dash-row">
        <span class="dash-icon dash-icon--term" aria-hidden="true">节</span>
        <span class="dash-main">${astro.solarTerm ?? "—"}</span>
        <span class="dash-sub">进度 ${termProgress}% · 昼长 ${dayLength}h</span>
        <span class="dash-sub">日出 ${astro.sunrise ?? "—"} / 日落 ${astro.sunset ?? "—"}</span>
      </div>
      <div class="dash-row">
        <span class="dash-icon dash-icon--sun" aria-hidden="true">☀</span>
        <span class="dash-main">太阳 ${sunAlt}° · ${sunAz}°</span>
        <span class="dash-sub">${astro.dayPhase ?? ""}</span>
        <span class="dash-sub">月 ${moonAlt}°/${moonAz}° · ${astro.moonPhaseName ?? ""} ${Math.round((astro.moonIllumination ?? 0) * 100)}%</span>
      </div>
      <div class="dash-row">
        <span class="dash-icon dash-icon--weather" aria-hidden="true">☁</span>
        <span class="dash-main dash-main--wrap">${weatherSummary(weather, controls)}</span>
      </div>
      <div class="dash-row">
        <span class="dash-icon dash-icon--water" aria-hidden="true">≋</span>
        <span class="dash-main">湿润 ${wet}% · 积水 ${ponding}mm</span>
        <span class="dash-sub">积雪 ${snow}% · 霜 ${frost}%</span>
      </div>
    `;
  }
}
