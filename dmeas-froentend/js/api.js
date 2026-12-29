/**
 * --------------------------------------------------------------------------
 * DMEAS — REST API Client wired to dmeas-backend (port 5000) + Optional Simulator
 * --------------------------------------------------------------------------
 */
(function (root) {
  "use strict";

  const SESSION_KEY = "earlyalert_auth_state_v1";
  let simDisasters = [];
  let simThreads = {};
  let simNextId = 15;

  async function deleteWarning(disasterId) {
    const id = Number(disasterId);
    if (!id) throw new Error("Invalid warning ID.");

    if (!isSimMode()) {
      const origin = root.EarlyAlertApp.SETTINGS.getServerOrigin();
      return await requestJson(`${origin}/api/weather/warnings/${id}`, {
        method: "DELETE",
      });
    }

    await wait(160);
    const idx = simDisasters.findIndex((d) => d.id === id);
    if (idx === -1) throw new Error(`Warning #${id} not found.`);
    simDisasters.splice(idx, 1);
    delete simThreads[id];
    return {
      deleted: true,
      disaster_id: id,
      message: `Warning #${id} deleted.`,
    };
  }

  function seedSimulator() {
    const seed = root.EarlyAlertApp.SEED_DATA;
    simDisasters = JSON.parse(JSON.stringify(seed.SAMPLE_DISASTERS));
    simThreads = JSON.parse(JSON.stringify(seed.SAMPLE_MESSAGES));
    simNextId = Math.max(...simDisasters.map((row) => row.id), 14) + 1;
  }

  function isSimMode() {
    return root.EarlyAlertApp.SETTINGS.read().simulatorEnabled;
  }

  function readSession() {
    try {
      const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (!saved || saved.signedOut || !saved.token) return null;
      return saved;
    } catch (_) {
      return null;
    }
  }

  function saveSession(sessionObj) {
    if (!sessionObj) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(sessionObj));
    }
  }

  function hasValidToken() {
    return Boolean(readSession()?.token);
  }

  function currentOperator() {
    return readSession();
  }

  function resolveMediaUrl(rawPath) {
    if (!rawPath) return null;
    const str = String(rawPath).trim();
    if (/^(https?:|blob:|data:)/i.test(str) || str.startsWith("assets/"))
      return str;
    const origin = root.EarlyAlertApp.SETTINGS.getServerOrigin();
    return str.startsWith("/") ? `${origin}${str}` : `${origin}/${str}`;
  }

  function normalizeDisaster(row) {
    const parseCoord = (v) =>
      v === null || v === undefined || v === "" ? NaN : Number(v);
    const lat = parseCoord(row.latitude);
    const lng = parseCoord(row.longitude);
    const mediaRaw = row.media_url ?? row.mediaUrl ?? row.evidence_url ?? null;
    const mediaType =
      row.media_type ??
      row.mediaType ??
      (mediaRaw && /\.(mp4|webm|mov)$/i.test(mediaRaw)
        ? "video"
        : mediaRaw
          ? "image"
          : null);
    const title = row.title || "Untitled Incident";
    return {
      id: Number(row.id ?? row.disaster_id ?? 0),
      title,
      category: row.category || row.type || "OTHER",
      severity: String(row.severity || "MEDIUM").toUpperCase(),
      location_name:
        row.location_name || row.locationName || "Unknown location",
      latitude: Number.isFinite(lat) ? lat : null,
      longitude: Number.isFinite(lng) ? lng : null,
      status: String(
        row.current_status || row.status || "REPORTED",
      ).toUpperCase(),

      description: row.description || "",
      media_url: resolveMediaUrl(mediaRaw),
      media_type: mediaType,
      isAutoWarning: Boolean(
        row.isAutoWarning ??
        row.is_auto_warning ??
        /^AUTO EARLY WARNING/i.test(title),
      ),
      created_at: row.created_at || row.reported_at || row.createdAt || "",

      dispatches: Array.isArray(row.dispatches) ? row.dispatches : [],
      auditLog: Array.isArray(row.auditLog)
        ? row.auditLog
        : Array.isArray(row.status_logs)
          ? row.status_logs
          : [],
    };
  }

  function normalizeMessage(item) {
    return {
      id: item.id ?? item.message_id ?? Date.now(),
      disaster_id: Number(item.disaster_id ?? item.disasterId ?? 0),
      sender_name:
        item.sender_name ||
        item.full_name ||
        item.senderName ||
        "Agency Member",
      sender_role: String(
        item.sender_role || item.role || "USER",
      ).toUpperCase(),
      agency_name: item.agency_name || item.agency || "",
      message_text: item.message_text ?? item.message ?? "",
      created_at: item.created_at || item.timestamp || new Date().toISOString(),
    };
  }

  function formatHourLabel(rawTime, idx) {
    if (!rawTime) return `${String((22 + idx) % 24).padStart(2, "0")}:00`;
    const str = String(rawTime);
    const match = str.match(/(?:T|\s)(\d{2}:\d{2})/);
    return match ? match[1] : str;
  }

  function normalizeRiskLevel(rawLevel, riskPercent) {
    const lv = String(rawLevel || "").toUpperCase();
    if (lv === "CRITICAL" || lv === "DANGEROUS" || lv === "HIGH")
      return "DANGEROUS";
    if (lv === "ELEVATED") return "ELEVATED";
    if (lv === "MODERATE") return "MODERATE";
    if (lv === "NORMAL" || lv === "LOW") return "LOW";
    if (riskPercent >= 75) return "DANGEROUS";
    if (riskPercent >= 50) return "ELEVATED";
    if (riskPercent >= 30) return "MODERATE";
    return "LOW";
  }

  function normalizeWeather(raw, fallbackQuery) {
    const toNum = (v) =>
      v === null || v === undefined || v === "" ? NaN : Number(v);

    const src = raw?.weather || raw?.data || raw || {};
    const current = src.current || src;
    const locObj =
      src.location && typeof src.location === "object" ? src.location : null;
    const rawCandidate =
      src.forecast || src.hourly || src.hourly_forecast || src.timeline || [];
    const rawList = Array.isArray(rawCandidate) ? rawCandidate : [];

    const slotTemps = rawList
      .slice(0, 6)
      .map((s) =>
        toNum(
          s.tempC ?? s.temperature_c ?? s.temp ?? s.temp_c ?? s.temperature,
        ),
      )
      .filter(Number.isFinite);

    const rawCurrentTemp = toNum(
      current.tempC ??
        src.tempC ??
        current.temperature_c ??
        current.temp ??
        current.temp_c ??
        current.temperature,
    );
    const currentTemp = Number.isFinite(rawCurrentTemp)
      ? rawCurrentTemp
      : (slotTemps[0] ?? 25);

    const condition =
      current.condition ||
      current.weather_condition ||
      current.summary ||
      src.condition ||
      "Monsoon Conditions";

    const rawHumidity = toNum(
      current.humidity ?? current.humidity_pct ?? src.humidity,
    );
    const humidityVal = Number.isFinite(rawHumidity) ? rawHumidity : 80;

    const forecast = rawList.slice(0, 6).map((slot, idx) => {
      const t = toNum(
        slot.tempC ??
          slot.temperature_c ??
          slot.temp ??
          slot.temp_c ??
          slot.temperature,
      );
      const rp = toNum(
        slot.rainProb ??
          slot.rain_probability ??
          slot.rain_prob ??
          slot.chance_of_rain ??
          slot.precipitation_probability,
      );
      const rm = toNum(
        slot.rainMm ??
          slot.precipitation_mm ??
          slot.rain_mm ??
          slot.precip_mm ??
          slot.precipitation,
      );
      const wk = toNum(
        slot.windKmh ??
          slot.wind_speed_kmh ??
          slot.wind_kmh ??
          slot.wind_kph ??
          slot.wind_speed,
      );
      const hum = toNum(slot.humidity ?? slot.humidity_pct);
      const sRisk = toNum(
        slot.riskScore ?? slot.riskPercent ?? slot.risk_percent,
      );
      const sRiskLevel = slot.riskLevel || slot.risk_level || "";

      return {
        time: formatHourLabel(slot.time || slot.hour, idx),
        temp: Number.isFinite(t) ? t : currentTemp,
        humidity: Number.isFinite(hum) ? hum : humidityVal,
        condition: slot.condition || slot.description || condition,
        scene: slot.scene || null,
        rainProb: Number.isFinite(rp) ? rp : 0,
        rainMm: Number.isFinite(rm) ? rm : 0,
        windKmh: Number.isFinite(wk) ? wk : 0,
        riskScore: Number.isFinite(sRisk) ? sRisk : null,
        riskLevel: sRiskLevel
          ? normalizeRiskLevel(sRiskLevel, Number.isFinite(sRisk) ? sRisk : 0)
          : null,
      };
    });

    const curRainProb = toNum(
      current.rainProb ?? current.rain_probability ?? src.rainProb,
    );
    const curRainMm = toNum(
      current.rainMm ?? current.precipitation_mm ?? src.rainMm,
    );
    const peakProb = forecast.length
      ? Math.max(...forecast.map((f) => f.rainProb))
      : Number.isFinite(curRainProb)
        ? curRainProb
        : 0;
    const peakMm = forecast.length
      ? Math.max(...forecast.map((f) => f.rainMm))
      : Number.isFinite(curRainMm)
        ? curRainMm
        : 0;

    const slotRisks = rawList
      .slice(0, 6)
      .map((s) => String(s.risk_level || s.riskLevel || "").toUpperCase());
    const topSlotRisk =
      slotRisks.includes("HIGH") ||
      slotRisks.includes("CRITICAL") ||
      slotRisks.includes("DANGEROUS")
        ? "DANGEROUS"
        : slotRisks.includes("ELEVATED")
          ? "ELEVATED"
          : slotRisks.includes("MODERATE")
            ? "MODERATE"
            : slotRisks[0] || "";

    const fullName =
      src.name ||
      (locObj ? locObj.name : src.location) ||
      src.location_name ||
      src.city ||
      fallbackQuery;
    const shortName =
      src.shortName || src.city || String(fullName).split(",")[0].trim();

    const rawWind = toNum(
      current.windKmh ??
        current.wind_speed_kmh ??
        current.wind_kmh ??
        current.wind_kph ??
        current.wind_speed ??
        src.windKmh,
    );
    const windVal = Number.isFinite(rawWind) ? rawWind : 0;

    const rawRiskPct = toNum(
      current.riskScore ??
        current.riskPercent ??
        src.riskScore ??
        src.riskPercent ??
        src.risk_percent ??
        current.risk_percent,
    );
    const riskPercent = Number.isFinite(rawRiskPct)
      ? rawRiskPct
      : Math.min(
          95,
          Math.max(15, Math.round(peakProb * 0.7 + (peakMm > 5 ? 30 : 12))),
        );

    const riskLevel = normalizeRiskLevel(
      current.riskLevel ||
        src.riskLevel ||
        src.risk_level ||
        current.risk_level ||
        topSlotRisk,
      riskPercent,
    );

    const lat = toNum(
      src.lat ??
        src.latitude ??
        locObj?.lat ??
        locObj?.latitude ??
        raw?.lat ??
        raw?.latitude,
    );
    const lng = toNum(
      src.lon ??
        src.lng ??
        src.longitude ??
        locObj?.lon ??
        locObj?.lng ??
        locObj?.longitude ??
        raw?.lon ??
        raw?.lng ??
        raw?.longitude,
    );

    const highNum = toNum(
      current.highC ??
        src.highC ??
        src.high ??
        current.temp_max ??
        src.temp_max,
    );
    const lowNum = toNum(
      current.lowC ?? src.lowC ?? src.low ?? current.temp_min ?? src.temp_min,
    );

    const VALID_SCENES = [
      "storm",
      "rain",
      "fog",
      "partly-cloudy",
      "cloudy",
      "clear",
    ];
    const explicitScene = String(
      src.scene || current.scene || "",
    ).toLowerCase();
    const theme = VALID_SCENES.includes(explicitScene)
      ? explicitScene
      : (() => {
          const c = String(condition || "").toLowerCase();
          if (
            /thunder|lightning|storm|cyclone|gale|squall|tempest|hail/.test(c)
          )
            return "storm";
          if (/rain|shower|drizzle|downpour/.test(c)) return "rain";
          if (/fog|mist|haze|smoke/.test(c)) return "fog";
          if (
            /partly\s*cloud|mostly\s*cloud|few\s*clouds|locally\s*cloud|scattered|broken/.test(
              c,
            )
          )
            return "partly-cloudy";
          if (/cloud|overcast/.test(c)) return "cloudy";
          if (/clear|sun|fair|bright/.test(c)) return "clear";
          if (peakMm >= 0.5 || peakProb >= 60) return "rain";
          return "cloudy";
        })();

    return {
      name: fullName,
      shortName,
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      condition,
      headline: src.headline || condition,
      description:
        src.description || src.advice || `Live telemetry from ${fullName}.`,
      temp: currentTemp,
      high: (Number.isFinite(highNum)
        ? highNum
        : slotTemps.length
          ? Math.max(...slotTemps)
          : currentTemp + 2
      ).toFixed(1),
      low: (Number.isFinite(lowNum)
        ? lowNum
        : slotTemps.length
          ? Math.min(...slotTemps)
          : currentTemp - 2
      ).toFixed(1),
      windKmh: windVal,
      humidity: humidityVal,
      peakRainRisk:
        src.peakRainRisk ||
        src.peak_rain_risk ||
        `${Math.round(peakProb)}% (${peakMm.toFixed(1)}mm)`,
      dataSource:
        src.dataSource || src.data_source || src.source || "Open-Meteo",
      updatedAt: src.updatedAt || src.updated_at || null,
      riskLevel,
      riskPercent,
      scene: theme,
      theme,
      alerts: Array.isArray(src.alerts) ? src.alerts : [],
      forecast,
    };
  }

  function calcDistanceKm(lat1, lon1, lat2, lon2) {
    const earthKm = 6371;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return earthKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function buildEndpointUrl(routeKey, pathVars = {}, queryObj = {}) {
    const cfg = root.EarlyAlertApp.SETTINGS.read();
    let route = cfg.routes[routeKey] || "";
    Object.keys(pathVars).forEach((key) => {
      route = route.replace(`:${key}`, encodeURIComponent(pathVars[key]));
    });
    const rawBase = cfg.serverBaseUrl.replace(/\/+$/, "");
    const base = /\/api$/i.test(rawBase) ? rawBase : `${rawBase}/api`;

    const params = new URLSearchParams();
    Object.entries(queryObj).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    });
    const qs = params.toString();
    const joiner = route.includes("?") ? "&" : "?";
    return `${base}${route}${qs ? `${joiner}${qs}` : ""}`;
  }

  async function requestJson(url, opts = {}) {
    const active = currentOperator();
    const headers = Object.assign({}, opts.headers || {});
    if (active && active.token)
      headers.Authorization = `Bearer ${active.token}`;
    if (!(opts.body instanceof FormData) && !headers["Content-Type"])
      headers["Content-Type"] = "application/json";

    const res = await fetch(url, Object.assign({}, opts, { headers }));
    const rawText = await res.text();
    let parsed = {};
    try {
      parsed = rawText ? JSON.parse(rawText) : {};
    } catch (_) {
      parsed = { message: rawText };
    }
    if (!res.ok) {
      const err = new Error(
        parsed.message || parsed.error || `HTTP ${res.status} error`,
      );
      err.status = res.status;
      throw err;
    }
    return parsed;
  }

  const wait = (ms) => new Promise((done) => setTimeout(done, ms));

  async function signIn(email, password) {
    if (!email || !password)
      throw new Error("Email and password are required.");
    if (!isSimMode()) {
      const data = await requestJson(buildEndpointUrl("signIn"), {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      const token = data.token || data.accessToken || data.jwt;
      if (!token) throw new Error("Backend did not return a JWT token.");
      const userObj = data.user || data;
      const session = {
        full_name: userObj.full_name || userObj.name || email.split("@")[0],
        email: userObj.email || email,
        role: String(userObj.role || "CIVILIAN").toUpperCase(),
        token,
      };
      saveSession(session);
      return session;
    }

    await wait(240);
    const label = email
      .split("@")[0]
      .replace(/[._-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    const session = {
      full_name: label,
      email,
      role: "OFFICER",
      token: `eyJhbGciOiJIUzI1NiJ9.sim_${Date.now()}`,
    };
    saveSession(session);
    return session;
  }

  async function signUp({ full_name, email, phone_number, password, role }) {
    if (!email || !password)
      throw new Error("Email and password are required.");
    if (!isSimMode()) {
      const payload = {
        full_name: (full_name || "").trim(),
        email: email.trim(),
        password,
        role: role || "CIVILIAN",
      };
      if (phone_number && phone_number.trim()) {
        payload.phone_number = phone_number.trim();
      }
      const data = await requestJson(buildEndpointUrl("signUp"), {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const token = data.token || data.accessToken || data.jwt || null;
      const userObj = data.user || data;
      const session = {
        full_name:
          userObj.full_name || userObj.name || full_name || email.split("@")[0],
        email: userObj.email || email,
        phone_number: userObj.phone_number || phone_number || "",
        role: String(userObj.role || role || "CIVILIAN").toUpperCase(),
        token,
      };
      if (token) {
        saveSession(session);
        return { session, needsLogin: false };
      }
      return { session, needsLogin: true };
    }

    await wait(280);
    const session = {
      full_name: full_name || email.split("@")[0],
      email,
      phone_number: phone_number || "",
      role: role || "CIVILIAN",
      token: `eyJhbGciOiJIUzI1NiJ9.sim_reg_${Date.now()}`,
    };
    saveSession(session);
    return { session, needsLogin: false };
  }

  async function signOut() {
    saveSession(null);
    return true;
  }

  async function fetchAnalytics() {
    if (!isSimMode()) {
      const raw = await requestJson(buildEndpointUrl("analytics"), {
        method: "GET",
      });
      const d = raw.data || raw;
      const summary = d.summary || d;

      // Convert SQL row array ([{ severity, count }]) to lookup map ({ CRITICAL: 1 })
      const sevSource = d.breakdown || d.by_severity || d.bySeverity || {};
      const sevMap = Array.isArray(sevSource)
        ? sevSource.reduce((acc, row) => {
            const key = String(row.severity || "").toUpperCase();
            if (key) acc[key] = Number(row.count ?? 0);
            return acc;
          }, {})
        : sevSource;
      const readCount = (k) =>
        Number(sevMap[k] ?? sevMap[k.toLowerCase()] ?? 0);

      const total = Number(
        summary.total ??
          summary.total_disasters ??
          summary.totalIncidents ??
          d.total ??
          d.total_disasters ??
          0,
      );
      const active = Number(
        summary.active ??
          summary.active_disasters ??
          summary.activeIncidents ??
          d.active ??
          d.active_disasters ??
          total,
      );
      const critical = Number(
        summary.critical ??
          summary.critical_active ??
          summary.critical_count ??
          d.critical ??
          d.critical_active ??
          readCount("CRITICAL"),
      );

      // Sum total_dispatches across agency_workload when no top-level total exists
      const workloadSum = Array.isArray(d.agency_workload)
        ? d.agency_workload.reduce(
            (sum, a) => sum + Number(a.total_dispatches ?? 0),
            0,
          )
        : 0;
      const dispatchedUnits = Number(
        d.dispatchedUnits ??
          d.dispatched_units ??
          d.total_dispatches ??
          d.active_dispatches ??
          summary.total_dispatches ??
          workloadSum,
      );

      const readiness = Number(
        d.responseReadiness ??
          d.response_readiness ??
          summary.response_readiness ??
          Math.min(98, 70 + dispatchedUnits * 5),
      );

      return {
        total,
        active,
        critical,
        dispatchedUnits,
        responseReadiness: readiness,
        breakdown: {
          CRITICAL: readCount("CRITICAL") || critical,
          HIGH: readCount("HIGH"),
          MEDIUM: readCount("MEDIUM"),
          LOW: readCount("LOW"),
        },
      };
    }

    await wait(160);
    const total = simDisasters.length;
    const active = simDisasters.filter((i) => i.status !== "CLOSED").length;
    const critical = simDisasters.filter(
      (i) => i.severity === "CRITICAL",
    ).length;
    const high = simDisasters.filter((i) => i.severity === "HIGH").length;
    const medium = simDisasters.filter((i) => i.severity === "MEDIUM").length;
    const low = simDisasters.filter((i) => i.severity === "LOW").length;
    const dispatchedUnits = simDisasters.reduce(
      (sum, i) => sum + (i.dispatches ? i.dispatches.length : 0),
      0,
    );
    return {
      total,
      active,
      critical,
      dispatchedUnits,
      breakdown: { CRITICAL: critical, HIGH: high, MEDIUM: medium, LOW: low },
      responseReadiness: Math.min(98, 72 + dispatchedUnits * 6),
    };
  }

  async function fetchWeather(locationText) {
    const query = (locationText || "Gampaha").trim();
    if (!isSimMode()) {
      const raw = await requestJson(
        buildEndpointUrl("weather", {}, { city: query }),
        { method: "GET", cache: "no-store" },
      );
      return normalizeWeather(raw, query);
    }

    await wait(240);
    const key = query.toLowerCase().split(",")[0].trim();
    const presets = root.EarlyAlertApp.SEED_DATA.REGIONS;
    if (presets[key]) return JSON.parse(JSON.stringify(presets[key]));

    const hash = key.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const tempBase = +(23 + (hash % 7) + (hash % 9) * 0.1).toFixed(1);
    const wind = +(4 + (hash % 14) + 0.4).toFixed(1);
    const wet = hash % 2 === 0;
    const simScene = wet ? "rain" : "partly-cloudy";
    const pretty = query.replace(/\b\w/g, (c) => c.toUpperCase());
    return {
      name: pretty.includes("Sri Lanka") ? pretty : `${pretty}, Sri Lanka`,
      shortName: pretty.split(",")[0],
      lat: +(6.8 + (hash % 100) / 150).toFixed(4),
      lng: +(79.85 + (hash % 80) / 120).toFixed(4),
      condition: wet ? "Rainy" : "Partly Cloudy",
      headline: wet ? "Intermittent Monsoon Showers" : "Partly Cloudy & Breezy",
      description: `Simulated meteorological telemetry for ${pretty}.`,
      temp: tempBase,
      high: +(tempBase + 3.1).toFixed(1),
      low: +(tempBase - 2.0).toFixed(1),
      windKmh: wind,
      humidity: wet ? 87 : 74,
      peakRainRisk: wet ? "45% (0.6mm)" : "18% (0.0mm)",
      dataSource: "Simulator",
      riskLevel: wet ? "ELEVATED" : "LOW",
      riskPercent: wet ? 56 : 26,
      scene: simScene,
      theme: simScene,
      forecast: [
        {
          time: "22:00",
          temp: tempBase,
          condition: wet ? "Rainy" : "Partly Cloudy",
          rainProb: wet ? 45 : 18,
          rainMm: wet ? 0.6 : 0.0,
          windKmh: wind,
        },
        {
          time: "23:00",
          temp: +(tempBase - 0.3).toFixed(1),
          condition: wet ? "Rainy" : "Cloudy",
          rainProb: wet ? 38 : 22,
          rainMm: wet ? 0.3 : 0.0,
          windKmh: +(wind + 0.9).toFixed(1),
        },
        {
          time: "00:00",
          temp: +(tempBase - 0.6).toFixed(1),
          condition: "Foggy",
          rainProb: 20,
          rainMm: 0.0,
          windKmh: Math.max(0.5, +(wind - 1.2).toFixed(1)),
        },
        {
          time: "01:00",
          temp: +(tempBase - 0.9).toFixed(1),
          condition: "Foggy",
          rainProb: 14,
          rainMm: 0.0,
          windKmh: Math.max(0.5, +(wind - 0.8).toFixed(1)),
        },
        {
          time: "02:00",
          temp: +(tempBase - 1.1).toFixed(1),
          condition: "Foggy",
          rainProb: 8,
          rainMm: 0.0,
          windKmh: Math.max(0.5, +(wind - 1.4).toFixed(1)),
        },
        {
          time: "03:00",
          temp: +(tempBase - 1.2).toFixed(1),
          condition: "Clear",
          rainProb: 5,
          rainMm: 0.0,
          windKmh: Math.max(0.5, +(wind - 1.6).toFixed(1)),
        },
      ],
    };
  }

  async function triggerEarlyWarningScan() {
    if (!isSimMode()) {
      const raw = await requestJson(buildEndpointUrl("weatherScan"), {
        method: "POST",
      });
      const created = raw.createdIncident || raw.disaster || null;
      return {
        newWarnings: Number(
          raw.newWarnings ??
            raw.created_count ??
            raw.alerts_created ??
            (created ? 1 : 0),
        ),
        createdIncident: created ? normalizeDisaster(created) : null,
        message: raw.message || "Automated early-warning scan completed.",
      };
    }

    await wait(550);
    const pool = [
      {
        title:
          "AUTO EARLY WARNING: LANDSLIDE Risk in Ratnapura (Upper Kalu Basin)",
        category: "LANDSLIDE",
        severity: "CRITICAL",
        location_name: "Ratnapura (Upper Kalu Basin)",
        latitude: 6.6828,
        longitude: 80.3992,
        description: "Cumulative 24h rainfall exceeded slope threshold.",
      },
      {
        title: "AUTO EARLY WARNING: FLOOD Risk in Colombo (Nagalagam Gauge)",
        category: "FLOOD",
        severity: "HIGH",
        location_name: "Colombo North (Kelani Estuary)",
        latitude: 6.9497,
        longitude: 79.878,
        description: "River gauge approaching alert stage.",
      },
    ];
    const seen = new Set(simDisasters.map((d) => d.title));
    const pick = pool.find((p) => !seen.has(p.title));
    if (!pick)
      return {
        newWarnings: 0,
        createdIncident: null,
        message: "All monitored basins are already tracked.",
      };

    const row = Object.assign(
      {
        id: simNextId++,
        status: "REPORTED",
        media_url: null,
        media_type: null,
        isAutoWarning: true,
        created_at: new Date().toISOString(),
        dispatches: [],
        auditLog: [
          {
            new_status: "REPORTED",
            changed_by: "Early-Warning Engine",
            created_at: new Date().toISOString(),
          },
        ],
      },
      pick,
    );
    simDisasters.unshift(row);
    return {
      newWarnings: 1,
      createdIncident: row,
      message: `1 new warning issued (#${row.id} — ${row.location_name}).`,
    };
  }

  async function fetchNearbyAlerts(locationText, radiusKm = 15) {
    const query = (locationText || "Gampaha").trim();
    const wx = await fetchWeather(query);
    if (!Number.isFinite(wx.lat) || !Number.isFinite(wx.lng)) {
      throw new Error(`Could not resolve coordinates for "${query}".`);
    }
    if (!isSimMode()) {
      const raw = await requestJson(
        buildEndpointUrl(
          "alerts",
          {},
          { lat: wx.lat, lon: wx.lng, radius_km: radiusKm },
        ),
        { method: "GET" },
      );
      const list = Array.isArray(raw) ? raw : raw.alerts || raw.data || [];
      return {
        location: raw.location || wx.name,
        lat: Number(raw.lat ?? wx.lat),
        lng: Number(raw.lon ?? raw.lng ?? wx.lng),
        radius_km: Number(raw.radius_km ?? raw.radiusKm ?? radiusKm),
        alerts: list.map((entry) => {
          const incident = entry.incident
            ? normalizeDisaster(entry.incident)
            : normalizeDisaster({
                id: entry.disaster_id ?? entry.alert_id ?? entry.id ?? 0,
                title:
                  entry.alert_message || entry.title || "Active Early Warning",
                category: entry.category || entry.channel || "ALERT",
                severity: entry.severity || "HIGH",
                location_name: entry.location_name || wx.name,
                description:
                  entry.safety_instructions || entry.description || "",
                latitude: entry.latitude,
                longitude: entry.longitude,
                status: entry.status || "REPORTED",
              });
          return {
            incident,
            distanceKm: Number(
              entry.distance_km ?? entry.distanceKm ?? 0,
            ).toFixed(1),
          };
        }),
      };
    }

    await wait(200);
    const matches = simDisasters
      .filter(
        (row) =>
          row.status !== "CLOSED" &&
          row.latitude !== null &&
          row.longitude !== null,
      )
      .map((row) => ({
        incident: row,
        distanceKm: calcDistanceKm(
          wx.lat,
          wx.lng,
          row.latitude,
          row.longitude,
        ).toFixed(1),
      }))
      .filter((item) => Number(item.distanceKm) <= radiusKm)
      .sort((a, b) => Number(a.distanceKm) - Number(b.distanceKm));
    return {
      location: wx.name,
      lat: wx.lat,
      lng: wx.lng,
      radius_km: radiusKm,
      alerts: matches,
    };
  }

  async function fetchDisasters() {
    if (!isSimMode()) {
      const raw = await requestJson(buildEndpointUrl("disasters"), {
        method: "GET",
      });
      const rows = Array.isArray(raw)
        ? raw
        : raw.disasters || raw.incidents || raw.data || [];
      return rows.map(normalizeDisaster);
    }
    await wait(160);
    return JSON.parse(JSON.stringify(simDisasters)).map(normalizeDisaster);
  }

  async function createDisaster(payload) {
    if (!payload.title || !payload.location_name)
      throw new Error("Title and Location Name are required.");
    if (!isSimMode()) {
      const form = new FormData();
      form.append("title", payload.title.trim());
      form.append("category", payload.category);
      form.append("severity", payload.severity);
      form.append("location_name", payload.location_name.trim());
      if (String(payload.latitude ?? "").trim() !== "") {
        form.append("latitude", String(payload.latitude).trim());
      }
      if (String(payload.longitude ?? "").trim() !== "") {
        form.append("longitude", String(payload.longitude).trim());
      }
      form.append("description", (payload.description || "").trim());
      if (payload.mediaFile) form.append("media", payload.mediaFile);
      const raw = await requestJson(buildEndpointUrl("disasters"), {
        method: "POST",
        body: form,
      });
      return normalizeDisaster(raw.disaster || raw.data || raw);
    }

    await wait(280);
    const user = currentOperator();
    const record = normalizeDisaster({
      id: simNextId++,
      title: payload.title.trim(),
      category: payload.category,
      severity: payload.severity,
      location_name: payload.location_name.trim(),
      latitude: Number(payload.latitude) || 7.084,
      longitude: Number(payload.longitude) || 80.0098,
      status: "REPORTED",
      description: (payload.description || "").trim(),
      media_url: payload.mediaFile
        ? URL.createObjectURL(payload.mediaFile)
        : null,
      media_type: payload.mediaFile
        ? payload.mediaFile.type.startsWith("video/")
          ? "video"
          : "image"
        : null,
      isAutoWarning: false,
      created_at: new Date().toISOString(),
      dispatches: [],
      auditLog: [
        {
          new_status: "REPORTED",
          changed_by: user
            ? `${user.full_name} (${user.role})`
            : "Public Reporter",
          created_at: new Date().toISOString(),
        },
      ],
    });
    simDisasters.unshift(record);
    return record;
  }

  async function assignAgencyUnit(disasterId, agencyCode, notes) {
    const id = Number(disasterId);
    const safeAgency = Number(agencyCode) || 1;
    if (!id) throw new Error("Specify a valid Target Disaster ID.");
    if (!notes || !notes.trim())
      throw new Error("Dispatch notes are required.");

    if (!isSimMode()) {
      const raw = await requestJson(buildEndpointUrl("dispatches"), {
        method: "POST",
        body: JSON.stringify({
          disaster_id: id,
          agency_id: safeAgency,
          team_notes: notes.trim(),
        }),
      });
      const agency = root.EarlyAlertApp.SETTINGS.RESPONSE_AGENCIES.find(
        (a) => a.code === safeAgency,
      );
      return {
        dispatch: Object.assign(
          { agency_name: agency ? agency.title : `Agency #${safeAgency}` },
          raw.dispatch || raw,
        ),
      };
    }

    await wait(240);
    const target = simDisasters.find((d) => d.id === id);
    if (!target) throw new Error(`Incident #${id} not found.`);
    const agency = root.EarlyAlertApp.SETTINGS.RESPONSE_AGENCIES.find(
      (a) => a.code === safeAgency,
    ) || { code: safeAgency, title: `Agency #${safeAgency}` };
    const user = currentOperator();
    const log = {
      id: `DSP-${Math.floor(400 + Math.random() * 599)}`,
      agency_id: agency.code,
      agency_name: agency.title,
      notes: notes.trim(),
      dispatched_by: user ? user.full_name : "Guest",
      created_at: new Date().toISOString(),
    };
    target.dispatches.unshift(log);
    if (target.status === "REPORTED") {
      target.status = "DISPATCHED";
      target.auditLog.push({
        new_status: "DISPATCHED",
        changed_by: user ? `${user.full_name} (${user.role})` : "Guest",
        created_at: new Date().toISOString(),
      });
    }
    return { dispatch: log };
  }

  async function changeDisasterStatus(disasterId, nextStatus) {
    const id = Number(disasterId);
    if (!id) throw new Error("Specify a valid Target Disaster ID.");
    if (!isSimMode()) {
      return await requestJson(buildEndpointUrl("dispatchStatus", { id }), {
        method: "PATCH",
        body: JSON.stringify({ new_status: nextStatus }),
      });
    }

    await wait(220);
    const target = simDisasters.find((d) => d.id === id);
    if (!target) throw new Error(`Incident #${id} not found.`);
    const user = currentOperator();
    target.status = nextStatus;
    target.auditLog.push({
      new_status: nextStatus,
      changed_by: user ? `${user.full_name} (${user.role})` : "Guest",
      created_at: new Date().toISOString(),
    });
    return target;
  }

  async function fetchMessages(disasterId) {
    const id = Number(disasterId);
    if (!id) throw new Error("Enter a Disaster ID to load chat.");
    if (!isSimMode()) {
      const raw = await requestJson(
        buildEndpointUrl("messagesByDisaster", { disasterId: id }),
        { method: "GET" },
      );
      const rows = Array.isArray(raw) ? raw : raw.messages || raw.data || [];
      return rows.map(normalizeMessage);
    }
    await wait(160);
    return (simThreads[id] || []).map(normalizeMessage);
  }

  async function deleteDisaster(disasterId) {
    const id = Number(disasterId);
    if (!id) throw new Error("Specify a valid Disaster ID.");

    if (!isSimMode()) {
      return await requestJson(
        buildEndpointUrl("disasters") + `/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
    }

    await wait(160);
    const idx = simDisasters.findIndex((d) => Number(d.id) === id);
    if (idx === -1) throw new Error(`Incident #${id} not found.`);
    simDisasters.splice(idx, 1);
    delete simThreads[id];
    return { deleted: true, id, message: `Warning #${id} deleted.` };
  }

  async function postMessage(disasterId, agencyCode, messageText) {
    const id = Number(disasterId);
    const safeAgency = Number(agencyCode) || 1;
    if (!id) throw new Error("Enter a Disaster ID first.");
    if (!messageText || !messageText.trim())
      throw new Error("Message cannot be empty.");
    if (!isSimMode()) {
      const raw = await requestJson(buildEndpointUrl("messages"), {
        method: "POST",
        body: JSON.stringify({
          disaster_id: id,
          agency_id: safeAgency,
          message_text: messageText.trim(),
        }),
      });
      return normalizeMessage(raw.data || raw);
    }

    await wait(160);
    const user = currentOperator();
    const agency = root.EarlyAlertApp.SETTINGS.RESPONSE_AGENCIES.find(
      (a) => a.code === safeAgency,
    );
    const entry = {
      id: `MSG-${Date.now()}`,
      disaster_id: id,
      sender_name: user ? user.full_name : "Guest",
      sender_role: user ? user.role : "GUEST",
      agency_name: agency ? agency.shortLabel : "DMC",
      message_text: messageText.trim(),
      created_at: new Date().toISOString(),
    };
    simThreads[id] = simThreads[id] || [];
    simThreads[id].push(entry);
    return normalizeMessage(entry);
  }

  seedSimulator();

  root.EarlyAlertApp = root.EarlyAlertApp || {};
  root.EarlyAlertApp.SERVICE = {
    readSession,
    hasValidToken,
    currentOperator,
    signIn,
    signUp,
    signOut,
    fetchAnalytics,
    fetchWeather,
    triggerEarlyWarningScan,
    fetchNearbyAlerts,
    fetchDisasters,
    createDisaster,
    assignAgencyUnit,
    changeDisasterStatus,
    fetchMessages,
    postMessage,
    fetchDisasters,
    createDisaster,
    deleteWarning,
    assignAgencyUnit,
  };
})(window);
