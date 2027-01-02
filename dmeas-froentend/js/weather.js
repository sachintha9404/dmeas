/**
 * --------------------------------------------------------------------------
 * DMEAS — Atmospheric Weather Hero, Forecast Spline and 15 km Alert Scanner
 * --------------------------------------------------------------------------
 */
(function (root) {
  "use strict";

  const VALID_RISK_LEVELS = ["LOW", "MODERATE", "ELEVATED", "DANGEROUS"];

  let activeTelemetry = null;
  let focusedSlot = 0;
  let weatherReqSeq = 0;
  let nearbyReqSeq = 0;

  const cleanHtml = (val) =>
    String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const toFinite = (val, fallback = 0) => {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  };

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
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { lat, lng };
      }
    }
    return null;
  }

  function skyGlyph(label) {
    const lc = String(label || "").toLowerCase();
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
    if (!Array.isArray(slots) || !slots.length) {
      box.innerHTML = "";
      return;
    }

    const width = 600,
      height = 72,
      padX = 48,
      padY = 16;
    const temps = slots.map((s) => toFinite(s.temp, 25));
    const minT = Math.min(...temps) - 0.5;
    const span = Math.max(Math.max(...temps) + 0.5 - minT, 1);
    const clampedIdx = Math.max(
      0,
      Math.min(slots.length - 1, Number(selectedIdx) || 0),
    );

    const coords = slots.map((slot, idx) => {
      const x =
        slots.length === 1
          ? width / 2
          : padX + (idx * (width - padX * 2)) / (slots.length - 1);
      const tempVal = toFinite(slot.temp, 25);
      const y = height - padY - ((tempVal - minT) / span) * (height - padY * 2);
      return { x, y };
    });

    let curve = `M ${coords[0].x} ${coords[0].y}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const midX = (coords[i].x + coords[i + 1].x) / 2;
      curve += ` C ${midX} ${coords[i].y}, ${midX} ${coords[i + 1].y}, ${coords[i + 1].x} ${coords[i + 1].y}`;
    }
    const fillPath = `${curve} L ${coords[coords.length - 1].x} ${height} L ${coords[0].x} ${height} Z`;
    const activePt = coords[clampedIdx];

    box.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="eaSplineStroke" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="rgba(255,255,255,0.45)"/><stop offset="50%" stop-color="#2dd4bf"/><stop offset="100%" stop-color="rgba(255,255,255,0.55)"/></linearGradient>
          <linearGradient id="eaSplineArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="rgba(45,212,191,0.22)"/><stop offset="100%" stop-color="rgba(45,212,191,0)"/></linearGradient>
          <filter id="eaOrbGlow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        </defs>
        <path d="${fillPath}" fill="url(#eaSplineArea)"/>
        <path d="${curve}" fill="none" stroke="url(#eaSplineStroke)" stroke-width="2.5" stroke-linecap="round"/>
        <line x1="${activePt.x}" y1="${activePt.y}" x2="${activePt.x}" y2="${height}" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" stroke-dasharray="3 3"/>
        ${coords
          .map(
            (pt, idx) =>
              `<circle cx="${pt.x}" cy="${pt.y}" r="${idx === clampedIdx ? 5.5 : 3}" fill="${idx === clampedIdx ? "#fff" : "rgba(255,255,255,0.55)"}" filter="${idx === clampedIdx ? "url(#eaOrbGlow)" : ""}" data-slot-idx="${idx}" tabindex="0" role="button" aria-label="Forecast slot ${idx + 1}" style="cursor:pointer;"/>`,
          )
          .join("")}
      </svg>`;

    box.querySelectorAll("circle[data-slot-idx]").forEach((circle) => {
      const idx = Number(circle.dataset.slotIdx);
      circle.addEventListener("click", () => chooseSlot(idx));
      circle.addEventListener("keydown", (evt) => {
        if (evt.key === "Enter" || evt.key === " ") {
          evt.preventDefault();
          chooseSlot(idx);
        }
      });
    });
  }

  function drawHourlyCards(slots) {
    const grid = document.getElementById("weather-hourly-grid");
    if (!grid) return;
    if (!Array.isArray(slots) || !slots.length) {
      grid.innerHTML = "";
      return;
    }

    grid.innerHTML = slots
      .map(
        (slot, idx) => `
      <div class="hour-card ${idx === focusedSlot ? "active" : ""}" data-slot-idx="${idx}">
        <div class="hour-time">${cleanHtml(slot.time)}</div>
        <div class="hour-temp">${toFinite(slot.temp).toFixed(1)}°C</div>
        <div class="hour-cond">${skyGlyph(slot.condition)} ${cleanHtml(slot.condition)}</div>
        <div class="hour-meta">Rain ${cleanHtml(toFinite(slot.rainProb))}% (${toFinite(slot.rainMm).toFixed(1)}mm)<br/>Wind ${cleanHtml(toFinite(slot.windKmh))} km/h</div>
      </div>`,
      )
      .join("");

    grid.querySelectorAll(".hour-card").forEach((card) => {
      card.addEventListener("click", () =>
        chooseSlot(Number(card.dataset.slotIdx)),
      );
    });
  }

  function chooseSlot(idx) {
    if (
      !activeTelemetry ||
      !Array.isArray(activeTelemetry.forecast) ||
      !activeTelemetry.forecast[idx]
    ) {
      return;
    }
    focusedSlot = idx;
    const slot = activeTelemetry.forecast[idx];
    const summaryEl = document.getElementById("weather-summary-line");
    if (summaryEl) {
      summaryEl.textContent = `${slot.time} · ${slot.condition} · ${toFinite(slot.temp).toFixed(1)}°C · Rain ${toFinite(slot.rainProb)}% (${toFinite(slot.rainMm).toFixed(1)}mm) · Wind ${toFinite(slot.windKmh)} km/h`;
    }
    drawForecastSpline(activeTelemetry.forecast, focusedSlot);
    drawHourlyCards(activeTelemetry.forecast);
  }

  function updateRiskIndicator(rawLevel, rawPercent) {
    const pctEl = document.getElementById("ew-risk-pct");
    const pillEl = document.getElementById("ew-risk-pill");
    const dotEl = document.getElementById("risk-dot");
    const guideEl = document.getElementById("risk-guide");

    const upper = String(rawLevel || "MODERATE").toUpperCase();
    const level = VALID_RISK_LEVELS.includes(upper) ? upper : "MODERATE";
    const percent = Math.max(
      0,
      Math.min(100, Math.round(toFinite(rawPercent, 45))),
    );

    if (pctEl) pctEl.textContent = `${percent}% Hazard Index`;
    if (pillEl) {
      pillEl.textContent = level;
      pillEl.className = `risk-pill risk-${level}`;
    }

    const ratio = Math.max(0.08, Math.min(0.95, percent / 100));
    const cx = (6 + ratio * 204).toFixed(1);
    const cy = (48 - Math.pow(ratio, 1.8) * 42).toFixed(1);
    const strokeColor =
      level === "DANGEROUS"
        ? "#f43f5e"
        : level === "ELEVATED"
          ? "#f59e0b"
          : level === "MODERATE"
            ? "#38bdf8"
            : "#2dd4bf";

    if (dotEl) {
      dotEl.setAttribute("cx", cx);
      dotEl.setAttribute("cy", cy);
      dotEl.setAttribute("stroke", strokeColor);
    }
    if (guideEl) {
      guideEl.setAttribute("x1", cx);
      guideEl.setAttribute("x2", cx);
    }
  }

  function drawDistrictCards(activeCity) {
    const stack = document.getElementById("weather-station-stack");
    if (!stack) return;
    const regions = root.EarlyAlertApp?.SEED_DATA?.REGIONS;
    if (!regions || typeof regions !== "object") {
      stack.innerHTML = "";
      return;
    }

    const keys = ["kalutara", "colombo", "kandy", "ratnapura"].filter(
      (k) => regions[k] && typeof regions[k] === "object",
    );
    stack.innerHTML = keys
      .map((key) => {
        const reg = regions[key];
        const shortName = String(reg.shortName || key);
        const active =
          String(activeCity || "").toLowerCase() === shortName.toLowerCase();
        return `
        <div class="station-card ${active ? "active" : ""}" data-district="${cleanHtml(shortName)}">
          <div>
            <div class="station-country">Sri Lanka · ${cleanHtml(reg.riskLevel || "LOW")}</div>
            <div class="station-city">${cleanHtml(shortName)}</div>
            <div class="station-cond">${cleanHtml(reg.condition || "Monsoon")} · ${cleanHtml(toFinite(reg.windKmh))} km/h</div>
          </div>
          <div class="station-temp">${Math.round(toFinite(reg.temp))}°</div>
        </div>`;
      })
      .join("");

    stack.querySelectorAll(".station-card").forEach((card) => {
      card.addEventListener("click", () =>
        checkWeather(card.dataset.district, true, true),
      );
    });
  }

  function applyTelemetry(data, showZone = true) {
    activeTelemetry = data;
    focusedSlot = 0;

    const bg = document.getElementById("weather-backdrop");
    if (bg) {
      bg.style.backgroundImage = `url('${data.theme === "cloudy" ? "assets/weather-cloudy.jpg" : "assets/weather-storm.jpg"}')`;
    }

    const write = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    write("weather-location-title", data.name || "Unknown Location");
    write("weather-headline", data.headline || data.condition || "Weather");
    write("weather-temp-big", `${toFinite(data.temp).toFixed(1)}°C`);
    write("weather-high", `H ${cleanHtml(data.high ?? "—")}°`);
    write("weather-low", `L ${cleanHtml(data.low ?? "—")}°`);
    write("weather-desc", data.description || "");
    write(
      "weather-summary-line",
      `${data.name}: ${data.condition}, ${toFinite(data.temp).toFixed(1)}°C, Wind ${toFinite(data.windKmh)} km/h`,
    );
    write("tele-humidity", `${toFinite(data.humidity)}%`);
    write("tele-wind", `${toFinite(data.windKmh)} km/h`);
    write("tele-rain-risk", data.peakRainRisk || "—");
    write("tele-source", data.dataSource || "dmeas-backend");
    write("nearby-target-name", data.name || "—");

    const inputEl = document.getElementById("weather-location-input");
    if (inputEl && showZone) inputEl.value = data.shortName || data.name || "";

    document
      .querySelectorAll("#weather-city-chips .city-chip")
      .forEach((chip) => {
        const chipCity = String(chip.dataset.city || "").toLowerCase();
        chip.classList.toggle(
          "active",
          Boolean(chipCity) &&
            chipCity === String(data.shortName || "").toLowerCase(),
        );
      });

    updateRiskIndicator(
      data.riskLevel || "MODERATE",
      Number.isFinite(Number(data.riskPercent)) ? Number(data.riskPercent) : 45,
    );
    drawForecastSpline(data.forecast || [], 0);
    drawHourlyCards(data.forecast || []);
    drawDistrictCards(data.shortName);

    if (root.EarlyAlertApp.GIS_MAP) {
      const coords = extractCoords(data);
      const zoneTitle =
        data.name ||
        data.location_name ||
        data.city ||
        (typeof data.location === "string"
          ? data.location
          : "Searched Location");
      if (showZone && coords) {
        root.EarlyAlertApp.GIS_MAP.drawAlertZone(
          coords.lat,
          coords.lng,
          zoneTitle,
          15,
        );
        root.EarlyAlertApp.GIS_MAP.panToPoint(coords.lat, coords.lng, 10);
      } else {
        if (showZone && !coords) {
          console.warn("No valid coordinates found in weather response:", data);
        }
        root.EarlyAlertApp.GIS_MAP.clearAlertZone();
      }
    }
  }

  async function checkWeather(query, notify = false, showZone = true) {
    const trimmed = String(query || "").trim();
    if (!trimmed) {
      clearForecast();
      return;
    }

    const reqId = ++weatherReqSeq;
    try {
      const data = await root.EarlyAlertApp.SERVICE.fetchWeather(trimmed);
      if (reqId !== weatherReqSeq) return; // Discard stale response

      applyTelemetry(data, showZone);
      if (notify && root.EarlyAlertApp.CONTROLLER) {
        root.EarlyAlertApp.CONTROLLER.notify(
          `Weather updated for ${data.name} (${toFinite(data.temp).toFixed(1)}°C, ${data.condition})`,
          "info",
        );
      }
      return data;
    } catch (err) {
      if (reqId !== weatherReqSeq) return;
      if (root.EarlyAlertApp.CONTROLLER) {
        root.EarlyAlertApp.CONTROLLER.notify(
          `Weather fetch failed: ${err.message}`,
          "error",
        );
      }
    }
  }

  function clearForecast() {
    weatherReqSeq++; // Cancel any in-flight weather request
    activeTelemetry = null;
    focusedSlot = 0;

    const write = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    const inputEl = document.getElementById("weather-location-input");
    if (inputEl) inputEl.value = "";
    write("weather-location-title", "—");
    write("weather-headline", "No location selected");
    write("weather-temp-big", "—");
    write("weather-high", "H —");
    write("weather-low", "L —");
    write("weather-desc", "");
    write(
      "weather-summary-line",
      "Weather view cleared — enter a city to check live telemetry.",
    );
    write("tele-humidity", "—");
    write("tele-wind", "—");
    write("tele-rain-risk", "—");
    write("tele-source", "—");
    write("nearby-target-name", "—");

    document
      .querySelectorAll("#weather-city-chips .city-chip")
      .forEach((chip) => chip.classList.remove("active"));
    document
      .querySelectorAll("#weather-station-stack .station-card")
      .forEach((card) => card.classList.remove("active"));

    updateRiskIndicator("LOW", 0);

    const grid = document.getElementById("weather-hourly-grid");
    if (grid) grid.innerHTML = "";
    const spline = document.getElementById("weather-spline-wrap");
    if (spline) spline.innerHTML = "";
    if (root.EarlyAlertApp.GIS_MAP) root.EarlyAlertApp.GIS_MAP.clearAlertZone();
    if (root.EarlyAlertApp.CONTROLLER) {
      root.EarlyAlertApp.CONTROLLER.notify("Weather outlook cleared.", "info");
    }
  }

  async function scanNearbyAlerts() {
    const city = (
      document.getElementById("weather-location-input")?.value || ""
    ).trim();
    const box = document.getElementById("nearby-alerts-output");
    if (!city) {
      if (root.EarlyAlertApp.GIS_MAP)
        root.EarlyAlertApp.GIS_MAP.clearAlertZone();
      if (box) box.textContent = "Enter a city first to scan nearby alerts.";
      return;
    }

    const reqId = ++nearbyReqSeq;
    if (box) {
      box.innerHTML = `<span style="color:var(--tone-teal);">Scanning 15 km radius around ${cleanHtml(city)}...</span>`;
    }

    try {
      const res = await root.EarlyAlertApp.SERVICE.fetchNearbyAlerts(city, 15);
      if (reqId !== nearbyReqSeq) return; // Discard stale response

      const radius = toFinite(res.radius_km, 15);
      const coords = extractCoords(res);
      if (root.EarlyAlertApp.GIS_MAP) {
        if (coords) {
          root.EarlyAlertApp.GIS_MAP.drawAlertZone(
            coords.lat,
            coords.lng,
            res.location || city,
            radius,
          );
          root.EarlyAlertApp.GIS_MAP.panToPoint(coords.lat, coords.lng, 10);
        } else {
          root.EarlyAlertApp.GIS_MAP.clearAlertZone();
        }
      }

      const alerts = Array.isArray(res.alerts) ? res.alerts : [];
      if (!alerts.length) {
        if (box) {
          box.innerHTML = `No active alerts within ${cleanHtml(radius)} km of <strong>${cleanHtml(res.location || city)}</strong>.`;
        }
        if (root.EarlyAlertApp.CONTROLLER) {
          root.EarlyAlertApp.CONTROLLER.notify(
            `No active alerts within ${radius} km of ${res.location || city}.`,
            "success",
          );
        }
      } else {
        if (box) {
          box.innerHTML = alerts
            .map((entry) => {
              const inc = entry.incident || {};
              const sev = cleanHtml(inc.severity || "HIGH");
              const desc = inc.description
                ? `<div style="color:rgba(255,255,255,0.6);font-size:11px;margin-top:2px;">${cleanHtml(inc.description)}</div>`
                : "";
              return `
              <div class="nearby-alert-item">
                <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;">
                  <strong>#${cleanHtml(inc.id ?? "—")} ${cleanHtml(inc.category || "ALERT")} <span class="sev-badge sev-${sev}" style="margin-left:4px;">${sev}</span></strong>
                  <span class="nearby-alert-dist">${cleanHtml(entry.distanceKm ?? "—")} km away</span>
                </div>
                <div style="color:rgba(255,255,255,0.75);font-size:11.5px;">${cleanHtml(inc.title || "Active Alert")}</div>
                ${desc}
              </div>`;
            })
            .join("");
        }
        if (root.EarlyAlertApp.CONTROLLER) {
          root.EarlyAlertApp.CONTROLLER.notify(
            `Found ${alerts.length} active alert(s) within ${radius} km of ${res.location || city}!`,
            "warning",
          );
        }
      }
    } catch (err) {
      if (reqId !== nearbyReqSeq) return;
      if (root.EarlyAlertApp.GIS_MAP) {
        root.EarlyAlertApp.GIS_MAP.clearAlertZone();
      }
      if (box) box.textContent = `Error: ${err.message}`;
      if (root.EarlyAlertApp.CONTROLLER) {
        root.EarlyAlertApp.CONTROLLER.notify(
          `Nearby alert scan failed: ${err.message}`,
          "error",
        );
      }
    }
  }

  function clearNearbyBox() {
    nearbyReqSeq++; // Cancel any in-flight scan
    const box = document.getElementById("nearby-alerts-output");
    if (box) box.textContent = "Nearby public alert readout cleared.";
    if (root.EarlyAlertApp.GIS_MAP) root.EarlyAlertApp.GIS_MAP.clearAlertZone();
  }

  root.EarlyAlertApp = root.EarlyAlertApp || {};
  root.EarlyAlertApp.METEO = {
    checkWeather,
    clearForecast,
    chooseSlot,
    scanNearbyAlerts,
    clearNearbyBox,
  };
})(window);
