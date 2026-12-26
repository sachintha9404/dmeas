/**
 * -------------------------------------------------------------------------- DMEAS — Atmospheric Weather Hero, Forecast Spline and 15 km Alert Scanner --------------------------------------------------------------------------
 */
(function (root) {
  "use strict";

  let activeTelemetry = null;
  let focusedSlot = 0;

  const cleanHtml = (val) =>
    String(val || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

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
    const lc = (label || "").toLowerCase();
    if (lc.includes("storm")) return "⛈️";
    if (lc.includes("rain")) return "🌧️";
    if (lc.includes("fog") || lc.includes("mist")) return "🌫️";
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

    const width = 600,
      height = 72,
      padX = 48,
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
          <linearGradient id="eaSplineStroke" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="rgba(255,255,255,0.45)"/><stop offset="50%" stop-color="#2dd4bf"/><stop offset="100%" stop-color="rgba(255,255,255,0.55)"/></linearGradient>
          <linearGradient id="eaSplineArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="rgba(45,212,191,0.22)"/><stop offset="100%" stop-color="rgba(45,212,191,0)"/></linearGradient>
          <filter id="eaOrbGlow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        </defs>
        <path d="${fillPath}" fill="url(#eaSplineArea)"/>
        <path d="${curve}" fill="none" stroke="url(#eaSplineStroke)" stroke-width="2.5" stroke-linecap="round"/>
        <line x1="${activePt.x}" y1="${activePt.y}" x2="${activePt.x}" y2="${height}" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" stroke-dasharray="3 3"/>
        ${coords.map((pt, idx) => `<circle cx="${pt.x}" cy="${pt.y}" r="${idx === selectedIdx ? 5.5 : 3}" fill="${idx === selectedIdx ? "#fff" : "rgba(255,255,255,0.55)"}" filter="${idx === selectedIdx ? "url(#eaOrbGlow)" : ""}" style="cursor:pointer;" onclick="window.EarlyAlertApp.METEO.chooseSlot(${idx})"/>`).join("")}
      </svg>`;
  }

  function drawHourlyCards(slots) {
    const grid = document.getElementById("weather-hourly-grid");
    if (!grid) return;
    grid.innerHTML = slots
      .map(
        (slot, idx) => `
      <div class="hour-card ${idx === focusedSlot ? "active" : ""}" data-slot-idx="${idx}">
        <div class="hour-time">${cleanHtml(slot.time)}</div>
        <div class="hour-temp">${Number(slot.temp).toFixed(1)}°C</div>
        <div class="hour-cond">${skyGlyph(slot.condition)} ${cleanHtml(slot.condition)}</div>
        <div class="hour-meta">Rain ${slot.rainProb}% (${Number(slot.rainMm).toFixed(1)}mm)<br/>Wind ${slot.windKmh} km/h</div>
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
    if (!activeTelemetry || !activeTelemetry.forecast[idx]) return;
    focusedSlot = idx;
    const slot = activeTelemetry.forecast[idx];
    const summaryEl = document.getElementById("weather-summary-line");
    if (summaryEl) {
      summaryEl.textContent = `${slot.time} · ${slot.condition} · ${Number(slot.temp).toFixed(1)}°C · Rain ${slot.rainProb}% (${Number(slot.rainMm).toFixed(1)}mm) · Wind ${slot.windKmh} km/h`;
    }
    drawForecastSpline(activeTelemetry.forecast, focusedSlot);
    drawHourlyCards(activeTelemetry.forecast);
  }

  function updateRiskIndicator(level, percent) {
    const pctEl = document.getElementById("ew-risk-pct");
    const pillEl = document.getElementById("ew-risk-pill");
    const dotEl = document.getElementById("risk-dot");
    const guideEl = document.getElementById("risk-guide");

    if (pctEl) pctEl.textContent = `${percent}% Hazard Index`;
    if (pillEl) {
      pillEl.textContent = level;
      pillEl.className = `risk-pill risk-${level}`;
    }

    const ratio = Math.max(0.08, Math.min(0.95, percent / 100));
    const cx = (6 + ratio * 204).toFixed(1);
    const cy = (48 - Math.pow(ratio, 1.8) * 42).toFixed(1);
    if (dotEl) {
      dotEl.setAttribute("cx", cx);
      dotEl.setAttribute("cy", cy);
      dotEl.setAttribute(
        "stroke",
        level === "DANGEROUS"
          ? "#f43f5e"
          : level === "ELEVATED"
            ? "#f59e0b"
            : "#2dd4bf",
      );
    }
    if (guideEl) {
      guideEl.setAttribute("x1", cx);
      guideEl.setAttribute("x2", cx);
    }
  }

  function drawDistrictCards(activeCity) {
    const stack = document.getElementById("weather-station-stack");
    if (!stack) return;
    const regions = root.EarlyAlertApp.SEED_DATA.REGIONS;
    stack.innerHTML = ["kalutara", "colombo", "kandy", "ratnapura"]
      .map((key) => {
        const reg = regions[key];
        const active =
          (activeCity || "").toLowerCase() === reg.shortName.toLowerCase();
        return `
        <div class="station-card ${active ? "active" : ""}" data-district="${cleanHtml(reg.shortName)}">
          <div>
            <div class="station-country">Sri Lanka · ${cleanHtml(reg.riskLevel)}</div>
            <div class="station-city">${cleanHtml(reg.shortName)}</div>
            <div class="station-cond">${cleanHtml(reg.condition)} · ${reg.windKmh} km/h</div>
          </div>
          <div class="station-temp">${Math.round(reg.temp)}°</div>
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
    if (bg)
      bg.style.backgroundImage = `url('${data.theme === "cloudy" ? "assets/weather-cloudy.jpg" : "assets/weather-storm.jpg"}')`;

    const write = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    write("weather-location-title", data.name);
    write("weather-headline", data.headline || data.condition);
    write("weather-temp-big", `${Number(data.temp).toFixed(1)}°C`);
    write("weather-high", `H ${data.high}°`);
    write("weather-low", `L ${data.low}°`);
    write("weather-desc", data.description || "");
    write(
      "weather-summary-line",
      `${data.name}: ${data.condition}, ${Number(data.temp).toFixed(1)}°C, Wind ${data.windKmh} km/h`,
    );
    write("tele-humidity", `${data.humidity}%`);
    write("tele-wind", `${data.windKmh} km/h`);
    write("tele-rain-risk", data.peakRainRisk || "—");
    write("tele-source", data.dataSource || "dmeas-backend");
    write("nearby-target-name", data.name);

    const inputEl = document.getElementById("weather-location-input");
    if (inputEl && showZone) inputEl.value = data.shortName || data.name || "";

    document
      .querySelectorAll("#weather-city-chips .city-chip")
      .forEach((chip) => {
        chip.classList.toggle(
          "active",
          chip.dataset.city.toLowerCase() ===
            (data.shortName || "").toLowerCase(),
        );
      });

    updateRiskIndicator(data.riskLevel || "MODERATE", data.riskPercent || 45);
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
    try {
      const data = await root.EarlyAlertApp.SERVICE.fetchWeather(trimmed);
      applyTelemetry(data, showZone);
      if (notify && root.EarlyAlertApp.CONTROLLER) {
        root.EarlyAlertApp.CONTROLLER.notify(
          `Weather updated for ${data.name} (${Number(data.temp).toFixed(1)}°C, ${data.condition})`,
          "info",
        );
      }
      return data;
    } catch (err) {
      if (root.EarlyAlertApp.CONTROLLER) {
        root.EarlyAlertApp.CONTROLLER.notify(
          `Weather fetch failed: ${err.message}`,
          "error",
        );
      }
    }
  }

  function clearForecast() {
    activeTelemetry = null;
    const inputEl = document.getElementById("weather-location-input");
    if (inputEl) inputEl.value = "";
    const summaryEl = document.getElementById("weather-summary-line");
    if (summaryEl)
      summaryEl.textContent =
        "Weather view cleared — enter a city to check live telemetry.";
    const grid = document.getElementById("weather-hourly-grid");
    if (grid) grid.innerHTML = "";
    const spline = document.getElementById("weather-spline-wrap");
    if (spline) spline.innerHTML = "";
    if (root.EarlyAlertApp.GIS_MAP) root.EarlyAlertApp.GIS_MAP.clearAlertZone();
    if (root.EarlyAlertApp.CONTROLLER)
      root.EarlyAlertApp.CONTROLLER.notify("Weather outlook cleared.", "info");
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

    if (box)
      box.innerHTML = `<span style="color:var(--tone-teal);">Scanning 15 km radius around ${cleanHtml(city)}...</span>`;

    try {
      const res = await root.EarlyAlertApp.SERVICE.fetchNearbyAlerts(city, 15);
      const radius = res.radius_km || 15;
      const coords = extractCoords(res);
      if (root.EarlyAlertApp.GIS_MAP && coords) {
        root.EarlyAlertApp.GIS_MAP.drawAlertZone(
          coords.lat,
          coords.lng,
          res.location || city,
          radius,
        );
        root.EarlyAlertApp.GIS_MAP.panToPoint(coords.lat, coords.lng, 10);
      }

      const alerts = Array.isArray(res.alerts) ? res.alerts : [];
      if (!alerts.length) {
        if (box)
          box.innerHTML = `No active alerts within ${radius} km of <strong>${cleanHtml(res.location || city)}</strong>.`;
        if (root.EarlyAlertApp.CONTROLLER)
          root.EarlyAlertApp.CONTROLLER.notify(
            `No active alerts within ${radius} km of ${res.location || city}.`,
            "success",
          );
      } else {
        if (box) {
          box.innerHTML = alerts
            .map(
              (entry) => `
            <div class="nearby-alert-item">
              <div style="display:flex;justify-content:space-between;gap:6px;">
                <strong>#${entry.incident.id} ${cleanHtml(entry.incident.category)}</strong>
                <span class="nearby-alert-dist">${entry.distanceKm} km away</span>
              </div>
              <div style="color:rgba(255,255,255,0.75);font-size:11.5px;">${cleanHtml(entry.incident.title)}</div>
            </div>`,
            )
            .join("");
        }
        if (root.EarlyAlertApp.CONTROLLER)
          root.EarlyAlertApp.CONTROLLER.notify(
            `Found ${alerts.length} active alert(s) within ${radius} km of ${res.location || city}!`,
            "warning",
          );
      }
    } catch (err) {
      if (box) box.textContent = `Error: ${err.message}`;
    }
  }

  function clearNearbyBox() {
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
