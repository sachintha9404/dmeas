/**
 * --------------------------------------------------------------------------
 * DMEAS — Glassmorphic Atmospheric Weather Hero Controller (js/weather.js)
 * --------------------------------------------------------------------------
 */
(function (root) {
  "use strict";

  let activeTelemetry = null;
  let focusedSlot = 0;
  let liveDistricts = [];
  let autoRefreshTimer = null;

  const ARC_LENGTH = 257.6; // pi * 82
  const RING_LENGTH = 88; // 2 * pi * 14
  const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
  const DISTRICT_KEYS = ["kalutara", "colombo", "kandy", "ratnapura"];
  const SCENE_CLASSES = [
    "scene-storm",
    "scene-rain",
    "scene-fog",
    "scene-partly-cloudy",
    "scene-cloudy",
    "scene-clear",
  ];

  const BACKDROPS = {
    storm: {
      file: "assets/weather-storm.jpg",
      scrim:
        "linear-gradient(105deg, rgba(7, 13, 24, 0.78) 0%, rgba(10, 18, 32, 0.28) 54%, rgba(7, 13, 24, 0.56) 100%)",
      fallback:
        "linear-gradient(180deg, #0b111e 0%, #162032 45%, #0c1424 100%)",
    },
    rain: {
      file: "assets/weather-rain.jpg",
      scrim:
        "linear-gradient(105deg, rgba(8, 15, 28, 0.74) 0%, rgba(14, 24, 42, 0.28) 54%, rgba(8, 16, 30, 0.54) 100%)",
      fallback:
        "linear-gradient(180deg, #111c2d 0%, #1e2f44 50%, #0f1b2d 100%)",
    },
    fog: {
      file: "assets/weather-fog.jpg",
      scrim:
        "linear-gradient(105deg, rgba(15, 23, 36, 0.72) 0%, rgba(28, 39, 54, 0.32) 54%, rgba(15, 23, 36, 0.56) 100%)",
      fallback:
        "linear-gradient(180deg, #273446 0%, #3b4b5e 52%, #1d2838 100%)",
    },
    "partly-cloudy": {
      file: "assets/weather-partly-cloudy.jpg",
      scrim:
        "linear-gradient(105deg, rgba(10, 24, 46, 0.68) 0%, rgba(16, 40, 72, 0.26) 54%, rgba(10, 22, 42, 0.48) 100%)",
      fallback:
        "linear-gradient(180deg, #1b4372 0%, #24578c 52%, #132d4f 100%)",
    },
    cloudy: {
      file: "assets/weather-cloudy.jpg",
      scrim:
        "linear-gradient(105deg, rgba(12, 20, 34, 0.70) 0%, rgba(22, 34, 52, 0.28) 54%, rgba(12, 20, 34, 0.54) 100%)",
      fallback:
        "linear-gradient(180deg, #213044 0%, #2e4057 50%, #152234 100%)",
    },
    clear: {
      file: "assets/weather-clear.jpg",
      scrim:
        "linear-gradient(105deg, rgba(8, 28, 56, 0.64) 0%, rgba(12, 46, 86, 0.24) 54%, rgba(8, 26, 52, 0.46) 100%)",
      fallback:
        "linear-gradient(180deg, #0d4b8c 0%, #1c6fb0 52%, #0e335c 100%)",
    },
  };

  const cleanHtml = (val) =>
    (val === null || val === undefined ? "" : String(val))
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const toNum = (val, fallback = 0) => {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  };

  function getApiBase() {
    const raw =
      root.DMEAS_API_BASE ||
      root.EarlyAlertApp?.CONFIG?.API_BASE_URL ||
      root.EarlyAlertApp?.CONFIG?.apiBaseUrl ||
      "http://localhost:5000/api";
    const clean = String(raw).replace(/\/+$/, "");
    return clean.endsWith("/api") ? clean : `${clean}/api`;
  }

  function isSimulatorMode() {
    return root.EarlyAlertApp?.CONFIG?.simulatorEnabled === true;
  }

  function resolveWeatherTheme(
    condition,
    rainMm = 0,
    rainProb = 0,
    explicitScene = null,
  ) {
    if (explicitScene && BACKDROPS[explicitScene]) return explicitScene;
    const c = String(condition || "").toLowerCase();
    if (/thunder|lightning|storm|cyclone|gale|squall|tempest|hail/.test(c))
      return "storm";
    if (/rain|shower|drizzle|downpour/.test(c)) return "rain";
    if (/fog|mist|haze|smoke/.test(c)) return "fog";
    if (/partly\s*cloud|mostly\s*cloud|few\s*clouds|scattered|broken/.test(c))
      return "partly-cloudy";
    if (/cloud|overcast/.test(c)) return "cloudy";
    if (/clear|sun|fair|bright/.test(c)) return "clear";
    if (toNum(rainMm) >= 0.5 || toNum(rainProb) >= 60) return "rain";
    return "cloudy";
  }

  function formatCoords(lat, lng) {
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) {
      return "Sri Lanka";
    }
    const nLat = Number(lat);
    const nLng = Number(lng);
    const ns = nLat >= 0 ? "N" : "S";
    const ew = nLng >= 0 ? "E" : "W";
    return `(${Math.abs(nLat).toFixed(4)}° ${ns}, ${Math.abs(nLng).toFixed(4)}° ${ew})`;
  }

  function formatUpdatedTime(val) {
    if (!val) return "";
    const match = String(val).match(/(\d{2}:\d{2})/);
    return match ? match[1] : String(val);
  }

  function extractCoords(payload) {
    if (!payload || typeof payload !== "object") return null;
    const sources = [
      payload,
      payload.location && typeof payload.location === "object"
        ? payload.location
        : null,
      payload.weather && typeof payload.weather === "object"
        ? payload.weather
        : null,
      payload.data && typeof payload.data === "object" ? payload.data : null,
    ].filter(Boolean);
    const toCoord = (v) =>
      v === null || v === undefined || v === "" ? NaN : Number(v);
    for (const src of sources) {
      const lat = toCoord(src.lat ?? src.latitude);
      const lng = toCoord(src.lng ?? src.lon ?? src.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
    }
    return null;
  }

  // Normalizes both original DMEAS/SEED_DATA responses and new weatherService.js responses
  function normalizeTelemetry(raw) {
    if (!raw || typeof raw !== "object") return null;
    const cur =
      raw.current && typeof raw.current === "object" ? raw.current : raw;
    const rawLocation =
      typeof raw.location === "string"
        ? raw.location
        : raw.location?.name || "";
    const name = raw.name || rawLocation || raw.city || "Sri Lanka";
    const shortName =
      raw.shortName || raw.city || String(name).split(",")[0].trim();
    const coords = extractCoords(raw);

    const rawForecast = Array.isArray(raw.forecast)
      ? raw.forecast
      : Array.isArray(raw.hourly)
        ? raw.hourly
        : [];

    const forecast = rawForecast.map((slot) => ({
      time: slot.time || "--:--",
      temp: toNum(slot.temp ?? slot.tempC ?? slot.temp_c),
      humidity: toNum(slot.humidity ?? cur.humidity),
      condition: slot.condition || cur.condition || "Cloudy",
      scene: slot.scene || null,
      rainProb: toNum(slot.rainProb ?? slot.chance_of_rain),
      rainMm: toNum(slot.rainMm ?? slot.precip_mm),
      windKmh: toNum(slot.windKmh ?? slot.wind_kph),
      riskScore:
        slot.riskScore !== undefined && slot.riskScore !== null
          ? toNum(slot.riskScore)
          : slot.riskPercent !== undefined && slot.riskPercent !== null
            ? toNum(slot.riskPercent)
            : null,
      riskLevel: slot.riskLevel ? String(slot.riskLevel).toUpperCase() : null,
    }));

    const temp = toNum(cur.temp ?? cur.tempC ?? cur.temp_c);
    const high = toNum(cur.high ?? cur.highC ?? raw.high, temp);
    const low = toNum(cur.low ?? cur.lowC ?? raw.low, temp);
    const humidity = toNum(cur.humidity ?? raw.humidity);
    const windKmh = toNum(cur.windKmh ?? cur.wind_kph ?? raw.windKmh);
    const condition =
      cur.condition || raw.condition || raw.headline || "Cloudy";

    const maxRainProb = forecast.length
      ? Math.max(...forecast.map((s) => s.rainProb))
      : toNum(cur.rainProb ?? raw.rainProb);
    const maxRainMm = forecast.length
      ? Math.max(...forecast.map((s) => s.rainMm))
      : toNum(cur.rainMm ?? raw.rainMm);

    const peakRainRisk =
      raw.peakRainRisk ||
      `${Math.round(maxRainProb)}% (${maxRainMm.toFixed(1)}mm)`;

    const rawLevel = String(
      cur.riskLevel ?? raw.riskLevel ?? "MODERATE",
    ).toUpperCase();
    const riskLevel = ["LOW", "MODERATE", "ELEVATED", "DANGEROUS"].includes(
      rawLevel,
    )
      ? rawLevel
      : "MODERATE";

    return {
      name,
      shortName,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      headline: raw.headline || condition,
      condition,
      scene: raw.scene || cur.scene || null,
      temp,
      high,
      low,
      humidity,
      windKmh,
      peakRainRisk,
      rainProb: maxRainProb,
      rainMm: maxRainMm,
      description:
        raw.description || raw.advice || `Live telemetry from ${name}`,
      dataSource: raw.dataSource || "dmeas-backend",
      updatedAt: raw.updatedAt || null,
      riskLevel,
      riskPercent: toNum(
        cur.riskPercent ?? cur.riskScore ?? raw.riskPercent ?? raw.riskScore,
        45,
      ),
      forecast,
    };
  }

  function renderHeroIcon(theme) {
    const slot = document.getElementById("weather-hero-icon");
    if (!slot) return;

    const cloudDefs =
      '<defs><linearGradient id="whCloudG" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#f1f5f9"/><stop offset="55%" stop-color="#cbd5e1"/><stop offset="100%" stop-color="#64748b"/>' +
      "</linearGradient></defs>";
    const cloudShape =
      '<path d="M68 48a12 12 0 0 0-11-12 16 16 0 0 0-30-4 13 13 0 0 0-1 26h42a10 10 0 0 0 0-10Z" fill="url(#whCloudG)"/>';

    if (theme === "storm") {
      slot.innerHTML =
        `<svg viewBox="0 0 92 84" width="94" height="84">${cloudDefs}${cloudShape}` +
        '<path d="M46 52 38 66h7l-4 12 13-16h-8l5-10Z" fill="#fde047" stroke="#f59e0b" stroke-width="0.6"/>' +
        '<g stroke="#93c5fd" stroke-width="2" stroke-linecap="round" opacity="0.85">' +
        '<line x1="25" y1="58" x2="21" y2="69"/><line x1="33" y1="60" x2="29" y2="71"/>' +
        '<line x1="59" y1="58" x2="55" y2="69"/><line x1="66" y1="56" x2="62" y2="66"/></g></svg>';
    } else if (theme === "rain") {
      slot.innerHTML =
        `<svg viewBox="0 0 92 84" width="94" height="84">${cloudDefs}${cloudShape}` +
        '<g stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round">' +
        '<line x1="26" y1="58" x2="21" y2="72"/><line x1="38" y1="60" x2="33" y2="74"/>' +
        '<line x1="50" y1="58" x2="45" y2="72"/><line x1="62" y1="60" x2="57" y2="74"/></g></svg>';
    } else if (theme === "partly-cloudy") {
      slot.innerHTML =
        `<svg viewBox="0 0 92 84" width="94" height="84">${cloudDefs}` +
        '<circle cx="62" cy="28" r="14" fill="#fbbf24" opacity="0.95"/>' +
        `${cloudShape}</svg>`;
    } else if (theme === "clear") {
      slot.innerHTML =
        '<svg viewBox="0 0 92 84" width="94" height="84">' +
        '<circle cx="46" cy="42" r="18" fill="#fbbf24"/>' +
        '<g stroke="#fde047" stroke-width="3" stroke-linecap="round">' +
        '<line x1="46" y1="12" x2="46" y2="18"/><line x1="46" y1="66" x2="46" y2="72"/>' +
        '<line x1="16" y1="42" x2="22" y2="42"/><line x1="70" y1="42" x2="76" y2="42"/>' +
        '<line x1="25" y1="21" x2="29" y2="25"/><line x1="63" y1="59" x2="67" y2="63"/>' +
        '<line x1="67" y1="21" x2="63" y2="25"/><line x1="29" y1="59" x2="25" y2="63"/></g></svg>';
    } else if (theme === "fog") {
      slot.innerHTML =
        `<svg viewBox="0 0 92 84" width="94" height="84">${cloudDefs}${cloudShape}` +
        '<g stroke="rgba(226,232,240,0.75)" stroke-width="3" stroke-linecap="round">' +
        '<line x1="20" y1="62" x2="72" y2="62"/><line x1="28" y1="70" x2="64" y2="70"/></g></svg>';
    } else {
      slot.innerHTML = `<svg viewBox="0 0 92 84" width="94" height="84">${cloudDefs}${cloudShape}</svg>`;
    }
  }

  function renderWeatherEffects(bg, theme, isHeavy) {
    let fx =
      bg.querySelector("#weather-fx") ||
      document.querySelector("#weather-section .weather-fx");
    if (!fx) {
      fx = document.createElement("div");
      fx.id = "weather-fx";
      fx.className = "weather-fx";
      fx.setAttribute("aria-hidden", "true");
      bg.appendChild(fx);
    }

    const parts = [];
    if (theme === "rain" || theme === "storm") {
      parts.push('<div class="fx-cloud dark c1"></div>');
      parts.push('<div class="fx-cloud dark c2"></div>');
      const dropCount = theme === "storm" ? 72 : isHeavy ? 56 : 34;
      for (let i = 0; i < dropCount; i++) {
        const left = (Math.random() * 116 - 4).toFixed(1);
        const height = (
          theme === "storm" || isHeavy
            ? 16 + Math.random() * 20
            : 12 + Math.random() * 14
        ).toFixed(0);
        const dur = (
          theme === "storm"
            ? 0.54 + Math.random() * 0.34
            : isHeavy
              ? 0.66 + Math.random() * 0.38
              : 0.9 + Math.random() * 0.45
        ).toFixed(2);
        const delay = (-Math.random() * 1.4).toFixed(2);
        const alpha = (
          theme === "storm" || isHeavy
            ? 0.28 + Math.random() * 0.34
            : 0.2 + Math.random() * 0.24
        ).toFixed(2);
        parts.push(
          `<span class="fx-drop" style="left:${left}%;height:${height}px;animation-duration:${dur}s;animation-delay:${delay}s;--drop-alpha:${alpha};"></span>`,
        );
      }
      if (theme === "storm") parts.push('<div class="fx-flash"></div>');
    } else if (theme === "fog") {
      parts.push(
        '<div class="fx-mist m1"></div><div class="fx-mist m2"></div>',
      );
    } else if (theme === "cloudy" || theme === "partly-cloudy") {
      parts.push(
        `<div class="fx-cloud ${theme === "cloudy" ? "dark" : "soft"} c1"></div>`,
      );
      parts.push(
        `<div class="fx-cloud ${theme === "cloudy" ? "dark" : "soft"} c2"></div>`,
      );
      if (theme === "partly-cloudy") {
        parts.push('<div class="fx-sun soft"></div>');
      }
    } else if (theme === "clear") {
      parts.push('<div class="fx-sun"></div>');
    }
    fx.innerHTML = parts.join("");
  }

  function applyBackdrop(
    condition,
    rainMm = 0,
    rainProb = 0,
    explicitScene = null,
  ) {
    const section = document.getElementById("weather-section");
    const bg = document.getElementById("weather-backdrop");
    if (!bg) return;

    const theme = resolveWeatherTheme(
      condition,
      rainMm,
      rainProb,
      explicitScene,
    );
    const preset = BACKDROPS[theme] || BACKDROPS.cloudy;
    const isHeavy =
      /heavy|downpour|torrential/i.test(condition || "") ||
      toNum(rainMm) >= 1.5 ||
      toNum(rainProb) >= 80;

    if (section) {
      section.classList.remove(...SCENE_CLASSES);
      section.classList.add(`scene-${theme}`);
    }

    bg.dataset.weatherTheme = theme;

    // Avoid double-darkening when css/weather-hero.css already supplies a ::after scrim
    const afterContent = root.getComputedStyle
      ? root.getComputedStyle(bg, "::after").content
      : "none";
    const hasCssScrim = afterContent !== "none" && afterContent !== "normal";
    bg.style.backgroundImage = hasCssScrim
      ? `url('${preset.file}'), ${preset.fallback}`
      : `${preset.scrim}, url('${preset.file}'), ${preset.fallback}`;

    renderHeroIcon(theme);
    renderWeatherEffects(bg, theme, isHeavy);
  }

  function skyGlyph(label) {
    const lc = (label || "").toLowerCase();
    if (lc.includes("storm") || lc.includes("thunder")) return "⛈️";
    if (lc.includes("rain") || lc.includes("shower") || lc.includes("drizzle"))
      return "🌧️";
    if (lc.includes("fog") || lc.includes("mist") || lc.includes("haze"))
      return "🌫️";
    if (lc.includes("cloud")) return "⛅";
    return "☀️";
  }

  function drawForecastSpline(slots, selectedIdx) {
    const box = document.getElementById("weather-spline-wrap");
    if (!box) return;
    if (!slots || !slots.length) {
      box.innerHTML = "";
      return;
    }

    const width = 620,
      height = 76,
      padX = 46,
      padY = 16;
    const temps = slots.map((s) => s.temp);
    const minT = Math.min(...temps) - 0.5;
    const span = Math.max(Math.max(...temps) + 0.5 - minT, 1);

    const coords = slots.map((slot, idx) => ({
      x: padX + (idx * (width - padX * 2)) / Math.max(slots.length - 1, 1),
      y: height - padY - ((slot.temp - minT) / span) * (height - padY * 2),
    }));

    let curve = `M ${coords[0].x} ${coords[0].y}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const midX = (coords[i].x + coords[i + 1].x) / 2;
      curve += ` C ${midX} ${coords[i].y}, ${midX} ${coords[i + 1].y}, ${coords[i + 1].x} ${coords[i + 1].y}`;
    }
    const fillPath = `${curve} L ${coords[coords.length - 1].x} ${height} L ${coords[0].x} ${height} Z`;
    const activePt = coords[Math.min(selectedIdx, coords.length - 1)];

    box.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="whSplineStroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#38bdf8"/>
            <stop offset="50%" stop-color="#2dd4bf"/>
            <stop offset="100%" stop-color="rgba(186,230,253,0.65)"/>
          </linearGradient>
          <linearGradient id="whSplineArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="rgba(45,212,191,0.34)"/>
            <stop offset="100%" stop-color="rgba(15,23,42,0)"/>
          </linearGradient>
          <filter id="whOrbGlow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="4.5" result="blur"/>
            <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>
        <path d="${fillPath}" fill="url(#whSplineArea)"/>
        <path d="${curve}" fill="none" stroke="url(#whSplineStroke)" stroke-width="2.8" stroke-linecap="round"/>
        <line x1="${activePt.x}" y1="${activePt.y}" x2="${activePt.x}" y2="${height}" stroke="rgba(125,211,252,0.45)" stroke-width="1.2" stroke-dasharray="3 3"/>
        ${coords
          .map(
            (pt, idx) =>
              `<circle cx="${pt.x}" cy="${pt.y}" r="${idx === selectedIdx ? 5.5 : 3.2}" data-slot-idx="${idx}" fill="${idx === selectedIdx ? "#e0f2fe" : "rgba(255,255,255,0.62)"}" filter="${idx === selectedIdx ? "url(#whOrbGlow)" : ""}" style="cursor:pointer;"/>`,
          )
          .join("")}
      </svg>`;

    box.querySelectorAll("circle[data-slot-idx]").forEach((dot) => {
      dot.addEventListener("click", () =>
        chooseSlot(Number(dot.dataset.slotIdx)),
      );
    });
  }

  function drawHourlyCards(slots) {
    const grid = document.getElementById("weather-hourly-grid");
    if (!grid) return;
    grid.innerHTML = slots
      .map(
        (slot, idx) => `
      <div class="hour-card ${idx === focusedSlot ? "active" : ""}" data-slot-idx="${idx}" role="button" tabindex="0">
        <div class="hour-time">${cleanHtml(slot.time)}</div>
        <div class="hour-temp">${slot.temp.toFixed(1)}°C</div>
        <div class="hour-cond">${skyGlyph(slot.condition)} ${cleanHtml(slot.condition)}</div>
        <div class="hour-meta">Rain ${Math.round(slot.rainProb)}% (${slot.rainMm.toFixed(1)}mm)<br/>Wind ${slot.windKmh} km/h</div>
      </div>`,
      )
      .join("");

    grid.querySelectorAll(".hour-card").forEach((card) => {
      const select = () => chooseSlot(Number(card.dataset.slotIdx));
      card.addEventListener("click", select);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          select();
        }
      });
    });
  }

  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function setRingPercent(id, pct) {
    const el = document.getElementById(id);
    if (!el) return;
    const clamped = Math.max(0, Math.min(100, toNum(pct)));
    el.setAttribute(
      "stroke-dashoffset",
      String((RING_LENGTH * (1 - clamped / 100)).toFixed(2)),
    );
  }

  function updateRiskIndicator(level, percent, condition) {
    const pct = Math.max(0, Math.min(100, Math.round(toNum(percent))));
    const pctEl = document.getElementById("ew-risk-pct");
    const pillEl = document.getElementById("ew-risk-pill");
    const arcEl = document.getElementById("hazard-arc-progress");
    const warnPill = document.getElementById("weather-warning-pill");
    const warnText = document.getElementById("weather-warning-text");

    if (pctEl) {
      pctEl.textContent = `${pct}%`;
      pctEl.style.color =
        level === "DANGEROUS"
          ? "#fb923c"
          : level === "ELEVATED"
            ? "#fbbf24"
            : "#34d399";
    }
    if (pillEl) {
      pillEl.textContent =
        level === "DANGEROUS" ? "CRITICAL / DANGEROUS" : level;
      pillEl.className = `wh-gauge-label risk-${level}`;
    }
    if (arcEl) {
      arcEl.setAttribute(
        "stroke-dashoffset",
        String((ARC_LENGTH * (1 - pct / 100)).toFixed(2)),
      );
    }
    if (warnPill && warnText) {
      if (level === "DANGEROUS") {
        warnPill.className = "wh-warning-pill is-dangerous";
        warnText.textContent = `Severe ${/rain|shower|storm/i.test(condition || "") ? "Precipitation" : "Weather"} Warning · 15km Alert Zone Active`;
      } else if (level === "ELEVATED") {
        warnPill.className = "wh-warning-pill is-elevated";
        warnText.textContent =
          "Elevated Weather Watch · 15km Alert Zone Active";
      } else {
        warnPill.className = "wh-warning-pill is-low";
        warnText.textContent = `${level === "LOW" ? "Normal Conditions" : "Moderate Outlook"} · 15km Alert Zone Active`;
      }
    }
  }

  function chooseSlot(idx) {
    if (!activeTelemetry || !activeTelemetry.forecast[idx]) return;
    focusedSlot = idx;
    const slot = activeTelemetry.forecast[idx];
    const isLiveSlot = idx === 0;

    setText(
      "weather-temp-big",
      `${(isLiveSlot ? activeTelemetry.temp : slot.temp).toFixed(1)}°C`,
    );
    setText(
      "weather-headline",
      isLiveSlot ? activeTelemetry.headline : slot.condition,
    );
    setText(
      "tele-humidity",
      `${Math.round(isLiveSlot ? activeTelemetry.humidity : slot.humidity)}%`,
    );
    setText(
      "tele-wind",
      `${isLiveSlot ? activeTelemetry.windKmh : slot.windKmh} km/h`,
    );
    setText(
      "tele-rain-risk",
      isLiveSlot
        ? activeTelemetry.peakRainRisk
        : `${Math.round(slot.rainProb)}% (${slot.rainMm.toFixed(1)}mm)`,
    );

    setRingPercent(
      "tele-humidity-ring",
      isLiveSlot ? activeTelemetry.humidity : slot.humidity,
    );
    const rainMatch = String(activeTelemetry.peakRainRisk || "").match(
      /(\d+(?:\.\d+)?)\s*%/,
    );
    setRingPercent(
      "tele-rain-ring",
      isLiveSlot ? (rainMatch ? Number(rainMatch[1]) : 0) : slot.rainProb,
    );

    if (isLiveSlot) {
      updateRiskIndicator(
        activeTelemetry.riskLevel,
        activeTelemetry.riskPercent,
        activeTelemetry.condition,
      );
      setText(
        "weather-summary-line",
        `${activeTelemetry.name}: ${activeTelemetry.condition}, ${activeTelemetry.temp.toFixed(1)}°C, Wind ${activeTelemetry.windKmh} km/h`,
      );
    } else {
      updateRiskIndicator(
        slot.riskLevel || activeTelemetry.riskLevel,
        slot.riskScore ?? activeTelemetry.riskPercent,
        slot.condition,
      );
      setText(
        "weather-summary-line",
        `Preview · ${slot.time} · ${slot.condition} · ${slot.temp.toFixed(1)}°C · Rain ${Math.round(slot.rainProb)}% (${slot.rainMm.toFixed(1)}mm) · Wind ${slot.windKmh} km/h`,
      );
    }

    applyBackdrop(
      slot.condition,
      slot.rainMm,
      slot.rainProb,
      isLiveSlot ? activeTelemetry.scene : slot.scene,
    );
    drawForecastSpline(activeTelemetry.forecast, focusedSlot);
    drawHourlyCards(activeTelemetry.forecast);
  }

  function getDistrictList() {
    if (liveDistricts.length) return liveDistricts;
    const regions = root.EarlyAlertApp?.SEED_DATA?.REGIONS || {};
    return DISTRICT_KEYS.filter((k) => regions[k]).map((k) =>
      normalizeTelemetry(regions[k]),
    );
  }

  function syncLiveDistrictEntry(data) {
    if (!data || !liveDistricts.length) return;
    const idx = liveDistricts.findIndex(
      (d) => d.shortName.toLowerCase() === data.shortName.toLowerCase(),
    );
    if (idx !== -1) liveDistricts[idx] = data;
  }

  function drawDistrictCards(activeCity) {
    const stack = document.getElementById("weather-station-stack");
    if (!stack) return;
    const list = getDistrictList().filter(Boolean);

    stack.innerHTML = list
      .map((reg) => {
        const active =
          (activeCity || "").toLowerCase() === reg.shortName.toLowerCase();
        const risk = cleanHtml(reg.riskLevel || "MODERATE");
        return `
        <div class="station-card ${active ? "active" : ""}" data-district="${cleanHtml(reg.shortName)}" role="button" tabindex="0">
          <div>
            <div class="station-country">Sri Lanka · <span class="station-risk-word ${risk}">${risk}</span></div>
            <div class="station-city">${cleanHtml(reg.shortName)}</div>
            <div class="station-cond">${cleanHtml(reg.condition)} · ${reg.windKmh} km/h</div>
          </div>
          <div class="station-temp">${Math.round(reg.temp)}°</div>
        </div>`;
      })
      .join("");

    stack.querySelectorAll(".station-card").forEach((card) => {
      const select = () => checkWeather(card.dataset.district, true, true);
      card.addEventListener("click", select);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          select();
        }
      });
    });
  }

  async function loadLiveDistricts(activeCity = "") {
    if (isSimulatorMode()) {
      drawDistrictCards(activeCity || activeTelemetry?.shortName || "");
      return liveDistricts;
    }
    try {
      const res = await fetch(`${getApiBase()}/weather/districts`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      if (!Array.isArray(payload) || !payload.length) return liveDistricts;

      liveDistricts = payload.map(normalizeTelemetry).filter(Boolean);
      drawDistrictCards(activeCity || activeTelemetry?.shortName || "");
      return liveDistricts;
    } catch (err) {
      console.warn("[DMEAS Weather] Live districts unavailable:", err.message);
      drawDistrictCards(activeCity || activeTelemetry?.shortName || "");
      return liveDistricts;
    }
  }

  function applyTelemetry(raw, showZone = true, silentRefresh = false) {
    const data = normalizeTelemetry(raw);
    if (!data) return;

    activeTelemetry = data;
    focusedSlot = 0;
    syncLiveDistrictEntry(data);

    const firstSlot = data.forecast?.[0];
    applyBackdrop(
      data.condition || data.headline,
      firstSlot?.rainMm ?? data.rainMm,
      firstSlot?.rainProb ?? data.rainProb,
      data.scene,
    );

    const coordsText =
      data.lat !== null && data.lng !== null
        ? formatCoords(data.lat, data.lng)
        : "Sri Lanka";
    const updatedTag = formatUpdatedTime(data.updatedAt);

    setText("weather-location-title", data.name);
    setText(
      "weather-location-coords",
      updatedTag ? `${coordsText} · Updated ${updatedTag}` : coordsText,
    );
    setText("weather-headline", data.headline || data.condition);
    setText("weather-temp-big", `${data.temp.toFixed(1)}°C`);
    setText("weather-high", `H ${data.high.toFixed(1)}°`);
    setText("weather-low", `L ${data.low.toFixed(1)}°`);
    setText("weather-desc", data.description || "");
    setText(
      "weather-summary-line",
      `${data.name}: ${data.condition}, ${data.temp.toFixed(1)}°C, Wind ${data.windKmh} km/h`,
    );
    setText("tele-humidity", `${Math.round(data.humidity)}%`);
    setText("tele-wind", `${data.windKmh} km/h`);
    setText("tele-rain-risk", data.peakRainRisk);
    setText("tele-source", data.dataSource);
    setText("nearby-target-name", data.name);

    setRingPercent("tele-humidity-ring", data.humidity);
    const rainMatch = String(data.peakRainRisk || "").match(
      /(\d+(?:\.\d+)?)\s*%/,
    );
    setRingPercent("tele-rain-ring", rainMatch ? Number(rainMatch[1]) : 0);

    const inputEl = document.getElementById("weather-location-input");
    if (inputEl && showZone && !silentRefresh) {
      inputEl.value = data.shortName || data.name || "";
    }

    document
      .querySelectorAll("#weather-city-chips .city-chip")
      .forEach((chip) => {
        chip.classList.toggle(
          "active",
          chip.dataset.city.toLowerCase() ===
            (data.shortName || "").toLowerCase(),
        );
      });

    updateRiskIndicator(data.riskLevel, data.riskPercent, data.condition);
    drawForecastSpline(data.forecast, 0);
    drawHourlyCards(data.forecast);
    drawDistrictCards(data.shortName);

    if (root.EarlyAlertApp?.GIS_MAP && !silentRefresh) {
      if (showZone && data.lat !== null && data.lng !== null) {
        root.EarlyAlertApp.GIS_MAP.drawAlertZone(
          data.lat,
          data.lng,
          data.name,
          15,
        );
        root.EarlyAlertApp.GIS_MAP.panToPoint(data.lat, data.lng, 10);
      } else {
        root.EarlyAlertApp.GIS_MAP.clearAlertZone();
      }
    }
  }

  async function checkWeather(
    query,
    notify = false,
    showZone = true,
    silentRefresh = false,
  ) {
    const reqId = (checkWeather._reqId = (checkWeather._reqId || 0) + 1);
    const trimmed = String(query || "").trim();
    if (!trimmed) {
      clearForecast();
      return null;
    }

    try {
      let raw;
      if (isSimulatorMode() && root.EarlyAlertApp?.SERVICE?.fetchWeather) {
        raw = await root.EarlyAlertApp.SERVICE.fetchWeather(trimmed);
      } else {
        const res = await fetch(
          `${getApiBase()}/weather?city=${encodeURIComponent(trimmed)}`,
          { cache: "no-store" },
        );
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(body?.error || body?.message || `HTTP ${res.status}`);
        }
        raw = body;
      }

      // Drop stale response if another city was selected or cleared mid-request
      if (reqId !== checkWeather._reqId) return null;

      if (!raw || typeof raw !== "object") {
        throw new Error("Empty or invalid weather response.");
      }

      applyTelemetry(raw, showZone, silentRefresh);

      if (
        notify &&
        !silentRefresh &&
        root.EarlyAlertApp?.CONTROLLER &&
        activeTelemetry
      ) {
        const tempLabel = Number.isFinite(activeTelemetry.temp)
          ? `${activeTelemetry.temp.toFixed(1)}°C`
          : "—";
        const sourceTag = activeTelemetry.dataSource
          ? ` · ${activeTelemetry.dataSource}`
          : "";
        root.EarlyAlertApp.CONTROLLER.notify(
          `Weather updated for ${activeTelemetry.name} (${tempLabel}, ${activeTelemetry.condition}${sourceTag})`,
          "info",
        );
      }
      return activeTelemetry;
    } catch (err) {
      if (reqId !== checkWeather._reqId) return null;
      if (!silentRefresh && root.EarlyAlertApp?.CONTROLLER) {
        root.EarlyAlertApp.CONTROLLER.notify(
          `Weather fetch failed: ${err.message}`,
          "error",
        );
      }
      return null;
    }
  }

  function clearForecast() {
    activeTelemetry = null;
    focusedSlot = 0;

    const inputEl = document.getElementById("weather-location-input");
    if (inputEl) inputEl.value = "";

    setText("weather-location-title", "Sri Lanka");
    setText("weather-location-coords", "—");
    setText("weather-temp-big", "--°C");
    setText("weather-high", "H --°");
    setText("weather-low", "L --°");
    setText("weather-headline", "Select a Location");
    setText("weather-desc", "");
    setText(
      "weather-summary-line",
      "Weather view cleared — enter a city to check live telemetry.",
    );
    setText("tele-humidity", "—");
    setText("tele-wind", "—");
    setText("tele-rain-risk", "—");
    setText("tele-source", "—");
    setText("nearby-target-name", "—");

    const grid = document.getElementById("weather-hourly-grid");
    if (grid) grid.innerHTML = "";
    const spline = document.getElementById("weather-spline-wrap");
    if (spline) spline.innerHTML = "";

    setRingPercent("tele-humidity-ring", 0);
    setRingPercent("tele-rain-ring", 0);
    updateRiskIndicator("LOW", 0, "");
    applyBackdrop("cloudy", 0, 0, "cloudy");
    drawDistrictCards("");
    clearNearbyBox();

    if (root.EarlyAlertApp?.GIS_MAP)
      root.EarlyAlertApp.GIS_MAP.clearAlertZone();
    if (root.EarlyAlertApp?.CONTROLLER) {
      root.EarlyAlertApp.CONTROLLER.notify("Weather outlook cleared.", "info");
    }
  }

  async function scanNearbyAlerts() {
    const city = (
      document.getElementById("weather-location-input")?.value || ""
    ).trim();
    const box = document.getElementById("nearby-alerts-output");
    if (!city) {
      if (root.EarlyAlertApp?.GIS_MAP)
        root.EarlyAlertApp.GIS_MAP.clearAlertZone();
      if (box) {
        box.classList.remove("is-empty");
        box.textContent = "Enter a city first to scan nearby alerts.";
      }
      return;
    }

    if (box) {
      box.classList.remove("is-empty");
      box.innerHTML = `<span style="color:#38bdf8;">Scanning 15 km radius around ${cleanHtml(city)}...</span>`;
    }

    try {
      const res = await root.EarlyAlertApp.SERVICE.fetchNearbyAlerts(city, 15);
      const radius = res.radius_km || 15;
      const coords = extractCoords(res);
      if (root.EarlyAlertApp?.GIS_MAP && coords) {
        root.EarlyAlertApp.GIS_MAP.drawAlertZone(
          coords.lat,
          coords.lng,
          res.location || city,
          radius,
        );
        root.EarlyAlertApp.GIS_MAP.panToPoint(coords.lat, coords.lng, 10);
      }

      const rawAlerts = Array.isArray(res.alerts) ? res.alerts : [];
      const seen = new Set();
      const alerts = rawAlerts.filter((entry) => {
        const id = entry?.incident?.id;
        const key = id
          ? `id:${id}`
          : `title:${String(entry?.incident?.title || "")
              .trim()
              .toLowerCase()}`;
        if (key === "title:") return true;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      if (!alerts.length) {
        if (box) {
          box.innerHTML = `No active alerts within ${radius} km of <strong>${cleanHtml(res.location || city)}</strong>.`;
        }
        if (root.EarlyAlertApp?.CONTROLLER) {
          root.EarlyAlertApp.CONTROLLER.notify(
            `No active alerts within ${radius} km of ${res.location || city}.`,
            "success",
          );
        }
      } else {
        if (box) {
          box.innerHTML = alerts
            .map(
              (entry) => `
            <div class="nearby-alert-item">
              <div style="display:flex;justify-content:space-between;gap:6px;">
                <strong>#${cleanHtml(entry.incident.id)} ${cleanHtml(entry.incident.category)}</strong>
                <span class="nearby-alert-dist">${cleanHtml(entry.distanceKm)} km away</span>
              </div>
              <div style="color:rgba(226,232,240,0.85);font-size:11.5px;">${cleanHtml(entry.incident.title)}</div>
            </div>`,
            )
            .join("");
        }
        if (root.EarlyAlertApp?.CONTROLLER) {
          root.EarlyAlertApp.CONTROLLER.notify(
            `Found ${alerts.length} active alert(s) within ${radius} km of ${res.location || city}!`,
            "warning",
          );
        }
      }
    } catch (err) {
      if (box) box.textContent = `Error: ${err.message}`;
    }
  }

  function clearNearbyBox() {
    const box = document.getElementById("nearby-alerts-output");
    if (box) {
      box.classList.add("is-empty");
      box.innerHTML = "";
    }
    if (root.EarlyAlertApp?.GIS_MAP)
      root.EarlyAlertApp.GIS_MAP.clearAlertZone();
  }

  function startAutoRefresh() {
    if (autoRefreshTimer) clearInterval(autoRefreshTimer);
    autoRefreshTimer = setInterval(() => {
      if (document.hidden || isSimulatorMode()) return;
      loadLiveDistricts(activeTelemetry?.shortName || "");
      if (activeTelemetry?.shortName && focusedSlot === 0) {
        checkWeather(activeTelemetry.shortName, false, true, true);
      }
    }, REFRESH_INTERVAL_MS);
  }

  function getApiBase() {
    const settingsBase = root.EarlyAlertApp?.SETTINGS?.read?.()?.serverBaseUrl;
    const raw =
      root.DMEAS_API_BASE ||
      settingsBase ||
      root.EarlyAlertApp?.CONFIG?.API_BASE_URL ||
      root.EarlyAlertApp?.CONFIG?.apiBaseUrl ||
      "http://localhost:5000/api";
    const clean = String(raw).replace(/\/+$/, "");
    return clean.endsWith("/api") ? clean : `${clean}/api`;
  }

  function isSimulatorMode() {
    if (root.EarlyAlertApp?.SETTINGS?.read) {
      return Boolean(root.EarlyAlertApp.SETTINGS.read().simulatorEnabled);
    }
    return root.EarlyAlertApp?.CONFIG?.simulatorEnabled === true;
  }

  document.addEventListener("DOMContentLoaded", () => {
    loadLiveDistricts();
    startAutoRefresh();
  });

  root.EarlyAlertApp = root.EarlyAlertApp || {};
  root.EarlyAlertApp.METEO = {
    checkWeather,
    clearForecast,
    chooseSlot,
    scanNearbyAlerts,
    clearNearbyBox,
    loadLiveDistricts,
    applyBackdrop,
  };

  root.EarlyAlertApp.deleteWarningUI = async function (id) {
    if (!confirm(`Delete warning #${id}? This cannot be undone.`)) return;
    try {
      const res = await root.EarlyAlertApp.SERVICE.deleteWarning(id);
      if (root.EarlyAlertApp?.CONTROLLER?.notify) {
        root.EarlyAlertApp.CONTROLLER.notify(
          res.message || `Warning #${id} deleted.`,
          "success",
        );
      }
      if (root.EarlyAlertApp?.CONTROLLER?.refreshAll) {
        await root.EarlyAlertApp.CONTROLLER.refreshAll();
      } else if (root.EarlyAlertApp?.CONTROLLER?.loadIncidents) {
        await root.EarlyAlertApp.CONTROLLER.loadIncidents();
      } else {
        window.location.reload();
      }
    } catch (err) {
      if (root.EarlyAlertApp?.CONTROLLER?.notify) {
        root.EarlyAlertApp.CONTROLLER.notify(
          `Delete failed: ${err.message}`,
          "error",
        );
      } else {
        alert(`Delete failed: ${err.message}`);
      }
    }
  };
})(window);
