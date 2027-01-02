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
  let simOfficers = [];
  let simNextId = 15;
  let simNextOfficerId = 10;

  function seedSimulator() {
    const seed = root.EarlyAlertApp.SEED_DATA;
    const agencies = root.EarlyAlertApp.SETTINGS.RESPONSE_AGENCIES;

    simDisasters = JSON.parse(JSON.stringify(seed.SAMPLE_DISASTERS));
    simThreads = JSON.parse(JSON.stringify(seed.SAMPLE_MESSAGES));
    simNextId =
      Math.max(...simDisasters.map((row) => Number(row.id) || 0), 14) + 1;

    const findAgency = (id) =>
      agencies.find((a) => Number(a.code) === Number(id)) || null;
    simOfficers = [
      {
        user_id: 2,
        full_name: "Police Duty Officer",
        email: "police.officer@dmeas.lk",
        phone_number: "0770000002",
        role: "OFFICER",
        district: "Colombo",
        agency_id: 1,
        agency_name: findAgency(1)?.title || "Sri Lanka Police Emergency",
        agency_type: findAgency(1)?.agencyType || "POLICE",
      },
      {
        user_id: 3,
        full_name: "Fire & Rescue Officer",
        email: "fire.officer@dmeas.lk",
        phone_number: "0770000003",
        role: "OFFICER",
        district: "Colombo",
        agency_id: 2,
        agency_name: findAgency(2)?.title || "Fire & Rescue Department",
        agency_type: findAgency(2)?.agencyType || "FIRE_RESCUE",
      },
      {
        user_id: 1,
        full_name: "Kavindu Rathnayake",
        email: "kavindu@dmeas.lk",
        phone_number: "0770000000",
        role: "OFFICER",
        district: "Gampaha",
        agency_id: 3,
        agency_name: findAgency(3)?.title || "Disaster Management Centre (DMC)",
        agency_type: findAgency(3)?.agencyType || "DMC",
      },
      {
        user_id: 4,
        full_name: "Hospital Coordinator",
        email: "hospital.officer@dmeas.lk",
        phone_number: "0770000004",
        role: "OFFICER",
        district: "Kandy",
        agency_id: 4,
        agency_name:
          findAgency(4)?.title || "National Hospital Ambulance Service",
        agency_type: findAgency(4)?.agencyType || "HOSPITAL",
      },
    ];
  }

  function isSimMode() {
    return root.EarlyAlertApp.SETTINGS.read().simulatorEnabled;
  }

  function extractArray(raw, keys) {
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === "object") {
      for (const key of keys) {
        if (Array.isArray(raw[key])) return raw[key];
      }
    }
    return [];
  }

  function parsePositiveInt(val) {
    const n = Number(val);
    return Number.isInteger(n) && n > 0 ? n : null;
  }

  function readSession() {
    try {
      const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (saved && typeof saved === "object") return saved;
    } catch (_) {
      // Ignore storage read errors
    }
    if (isSimMode()) {
      const demo = root.EarlyAlertApp.SEED_DATA.DEMO_OPERATOR || {};
      return Object.assign(
        {
          user_id: 1,
          role: "OFFICER",
          agency_id: 3,
          agency_name: "Disaster Management Centre (DMC)",
          agency_type: "DMC",
        },
        demo,
      );
    }
    return null;
  }

  function saveSession(sessionObj) {
    try {
      if (!sessionObj) {
        localStorage.setItem(SESSION_KEY, JSON.stringify({ signedOut: true }));
      } else {
        localStorage.setItem(SESSION_KEY, JSON.stringify(sessionObj));
      }
    } catch (_) {
      // Ignore restricted storage write errors
    }
  }

  function hasValidToken() {
    const sess = readSession();
    return Boolean(
      sess && !sess.signedOut && (sess.token || sess.jwt || sess.accessToken),
    );
  }

  function currentOperator() {
    const sess = readSession();
    return !sess || sess.signedOut ? null : sess;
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
    const lat = Number(row.latitude);
    const lng = Number(row.longitude);
    const mediaRaw = row.media_url ?? row.mediaUrl ?? row.evidence_url ?? null;
    const mediaType =
      row.media_type ??
      row.mediaType ??
      (mediaRaw &&
      (/\.(mp4|webm|mov|avi)$/i.test(mediaRaw) ||
        /\/video\/upload\//i.test(mediaRaw))
        ? "video"
        : mediaRaw
          ? "image"
          : null);
    const title = row.title || "Untitled Incident";
    const dispatches = Array.isArray(row.dispatches)
      ? row.dispatches.map((d) =>
          Object.assign({}, d, {
            notes: d.notes ?? d.team_notes ?? d.instructions ?? "",
            team_notes: d.team_notes ?? d.notes ?? d.instructions ?? "",
          }),
        )
      : [];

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
      reported_by: parsePositiveInt(row.reported_by),
      reporter_name: row.reporter_name || "",
      reporter_phone: row.reporter_phone || null,
      assigned_officer_id: parsePositiveInt(row.assigned_officer_id),
      assigned_officer_name: row.assigned_officer_name || null,
      assigned_agency_id: parsePositiveInt(row.assigned_agency_id),
      assigned_agency_name: row.assigned_agency_name || null,
      assigned_agency_type: row.assigned_agency_type || null,
      description: row.description || "",
      media_url: resolveMediaUrl(mediaRaw),
      media_type: mediaType,
      isAutoWarning: Boolean(
        row.isAutoWarning ??
        row.is_auto_warning ??
        /^AUTO EARLY WARNING/i.test(title),
      ),
      created_at: row.created_at || row.createdAt || "",
      dispatches,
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
        "Agency Officer",
      sender_role: item.sender_role || item.role || "OFFICER",
      agency_name: item.agency_name || item.agency || "",
      message_text: item.message_text ?? item.message ?? "",
      created_at: item.created_at || item.timestamp || new Date().toISOString(),
    };
  }

  function formatHourLabel(rawTime, idx) {
    if (!rawTime) return `${String((22 + idx) % 24).padStart(2, "0")}:00`;
    const str = String(rawTime);
    const isoMatch = str.match(/T(\d{2}:\d{2})/);
    return isoMatch ? isoMatch[1] : str;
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

    const src = raw.weather || raw.data || raw;
    const current = src.current || src;
    const locObj =
      src.location && typeof src.location === "object" ? src.location : null;
    const rawList =
      src.forecast || src.hourly || src.hourly_forecast || src.timeline || [];

    const slotTemps = rawList
      .slice(0, 6)
      .map((s) => toNum(s.temperature_c ?? s.temp ?? s.temp_c ?? s.temperature))
      .filter(Number.isFinite);
    const rawCurrentTemp = toNum(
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

    const forecast = rawList.slice(0, 6).map((slot, idx) => {
      const t = toNum(
        slot.temperature_c ?? slot.temp ?? slot.temp_c ?? slot.temperature,
      );
      const rp = toNum(
        slot.rain_probability ??
          slot.rainProb ??
          slot.rain_prob ??
          slot.precipitation_probability,
      );
      const rm = toNum(
        slot.precipitation_mm ??
          slot.rainMm ??
          slot.rain_mm ??
          slot.precipitation,
      );
      const wk = toNum(
        slot.wind_speed_kmh ?? slot.windKmh ?? slot.wind_kmh ?? slot.wind_speed,
      );
      return {
        time: formatHourLabel(slot.time || slot.hour, idx),
        temp: Number.isFinite(t) ? t : currentTemp,
        condition: slot.condition || slot.description || condition,
        rainProb: Number.isFinite(rp) ? rp : 0,
        rainMm: Number.isFinite(rm) ? rm : 0,
        windKmh: Number.isFinite(wk) ? wk : 0,
      };
    });

    const peakProb = forecast.length
      ? Math.max(...forecast.map((f) => f.rainProb))
      : 0;
    const peakMm = forecast.length
      ? Math.max(...forecast.map((f) => f.rainMm))
      : 0;
    const slotRisks = rawList
      .slice(0, 6)
      .map((s) => String(s.risk_level || s.riskLevel || "").toUpperCase());
    const topSlotRisk =
      slotRisks.includes("HIGH") || slotRisks.includes("CRITICAL")
        ? "HIGH"
        : slotRisks.includes("MODERATE")
          ? "MODERATE"
          : slotRisks[0] || "";

    const fullName =
      src.name ||
      (locObj ? locObj.name : src.location) ||
      src.location_name ||
      src.city ||
      fallbackQuery;
    const shortName = src.shortName || String(fullName).split(",")[0].trim();
    const rawWind = toNum(
      current.wind_speed_kmh ??
        current.windKmh ??
        current.wind_kmh ??
        current.wind_speed,
    );
    const windVal = Number.isFinite(rawWind) ? rawWind : 0;
    const rawHumidity = toNum(current.humidity ?? current.humidity_pct);
    const humidityVal = Number.isFinite(rawHumidity) ? rawHumidity : 80;
    const rawRiskPct = toNum(
      src.riskPercent ?? src.risk_percent ?? current.risk_percent,
    );
    const riskPercent = Number.isFinite(rawRiskPct)
      ? rawRiskPct
      : Math.min(
          95,
          Math.max(15, Math.round(peakProb * 0.7 + (peakMm > 5 ? 30 : 12))),
        );
    const riskLevel = normalizeRiskLevel(
      src.riskLevel || src.risk_level || current.risk_level || topSlotRisk,
      riskPercent,
    );

    const lat = toNum(
      src.lat ??
        src.latitude ??
        locObj?.lat ??
        locObj?.latitude ??
        raw.lat ??
        raw.latitude,
    );
    const lng = toNum(
      src.lon ??
        src.lng ??
        src.longitude ??
        locObj?.lon ??
        locObj?.lng ??
        locObj?.longitude ??
        raw.lon ??
        raw.lng ??
        raw.longitude,
    );
    const highNum = toNum(src.high ?? current.temp_max ?? src.temp_max);
    const lowNum = toNum(src.low ?? current.temp_min ?? src.temp_min);

    return {
      name: fullName,
      shortName,
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      condition,
      headline: src.headline || condition,
      description: src.description || `Live telemetry from ${fullName}.`,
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
        (forecast.length ? `${peakProb}% (${peakMm.toFixed(1)}mm)` : "0%"),
      dataSource:
        src.dataSource || src.data_source || src.source || "Open-Meteo",
      riskLevel,
      riskPercent,
      theme:
        src.theme ||
        (/storm|rain|shower|thunder/i.test(condition) ? "storm" : "cloudy"),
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
    let route = cfg.routes[routeKey];
    if (!route) {
      throw new Error(`API route "${routeKey}" is not configured.`);
    }
    Object.keys(pathVars).forEach((key) => {
      route = route.replace(`:${key}`, encodeURIComponent(pathVars[key]));
    });
    const base = cfg.serverBaseUrl.replace(/\/+$/, "");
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
    const token = active
      ? active.token || active.jwt || active.accessToken
      : null;
    const headers = Object.assign({}, opts.headers || {});
    if (token) headers.Authorization = `Bearer ${token}`;
    if (
      opts.body !== undefined &&
      !(opts.body instanceof FormData) &&
      !headers["Content-Type"]
    ) {
      headers["Content-Type"] = "application/json";
    }

    const res = await fetch(url, Object.assign({}, opts, { headers }));
    const rawText = await res.text();
    let parsed = {};
    try {
      parsed = rawText ? JSON.parse(rawText) : {};
    } catch (_) {
      parsed = { message: rawText.trim() };
    }
    if (!res.ok) {
      throw new Error(
        parsed.message || parsed.error || `HTTP ${res.status} error`,
      );
    }
    return parsed;
  }

  const wait = (ms) => new Promise((done) => setTimeout(done, ms));

  async function signIn(email, password) {
    const cleanEmail = String(email || "").trim();
    if (!cleanEmail || !password)
      throw new Error("Email and password are required.");

    if (!isSimMode()) {
      const data = await requestJson(buildEndpointUrl("signIn"), {
        method: "POST",
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      const token = data.token || data.accessToken || data.jwt;
      if (!token) throw new Error("Backend did not return a JWT token.");
      const userObj = data.user || data;
      const session = {
        user_id: parsePositiveInt(userObj.user_id ?? userObj.id),
        full_name:
          userObj.full_name || userObj.name || cleanEmail.split("@")[0],
        email: userObj.email || cleanEmail,
        role: String(userObj.role || "CIVILIAN").toUpperCase(),
        agency_id: parsePositiveInt(userObj.agency_id),
        agency_name: userObj.agency_name || null,
        agency_type: userObj.agency_type || null,
        token,
      };
      saveSession(session);
      return session;
    }

    await wait(240);
    const lower = cleanEmail.toLowerCase();
    const matchedOfficer = simOfficers.find(
      (o) => o.email.toLowerCase() === lower,
    );

    if (lower.startsWith("admin@")) {
      const session = {
        user_id: 900,
        full_name: "System Admin",
        email: cleanEmail,
        role: "ADMIN",
        agency_id: null,
        agency_name: null,
        agency_type: null,
        token: `eyJhbGciOiJIUzI1NiJ9.sim_${Date.now()}`,
      };
      saveSession(session);
      return session;
    }

    const label = matchedOfficer
      ? matchedOfficer.full_name
      : cleanEmail
          .split("@")[0]
          .replace(/[._-]+/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase());

    const session = {
      user_id: matchedOfficer ? matchedOfficer.user_id : 1,
      full_name: label,
      email: cleanEmail,
      role: matchedOfficer ? matchedOfficer.role : "OFFICER",
      agency_id: matchedOfficer ? matchedOfficer.agency_id : 3,
      agency_name: matchedOfficer
        ? matchedOfficer.agency_name
        : "Disaster Management Centre (DMC)",
      agency_type: matchedOfficer ? matchedOfficer.agency_type : "DMC",
      token: `eyJhbGciOiJIUzI1NiJ9.sim_${Date.now()}`,
    };
    saveSession(session);
    return session;
  }

  async function signUp({ full_name, email, phone_number, password }) {
    const cleanEmail = String(email || "").trim();
    if (!cleanEmail || !password)
      throw new Error("Email and password are required.");

    // Public self-registration is always locked to CIVILIAN (backend enforces too)
    if (!isSimMode()) {
      const payload = {
        full_name: String(full_name || "").trim(),
        email: cleanEmail,
        password,
        role: "CIVILIAN",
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
        user_id: parsePositiveInt(userObj.user_id ?? userObj.id),
        full_name:
          userObj.full_name ||
          userObj.name ||
          payload.full_name ||
          cleanEmail.split("@")[0],
        email: userObj.email || cleanEmail,
        phone_number: userObj.phone_number || payload.phone_number || "",
        role: String(userObj.role || "CIVILIAN").toUpperCase(),
        agency_id: parsePositiveInt(userObj.agency_id),
        agency_name: userObj.agency_name || null,
        agency_type: userObj.agency_type || null,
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
      user_id: Date.now(),
      full_name: String(full_name || "").trim() || cleanEmail.split("@")[0],
      email: cleanEmail,
      phone_number: (phone_number || "").trim(),
      role: "CIVILIAN",
      agency_id: null,
      agency_name: null,
      agency_type: null,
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
      const sevMap = d.breakdown || d.by_severity || d.bySeverity || {};
      const readCount = (k) =>
        Number(sevMap[k] ?? sevMap[k.toLowerCase()] ?? 0);
      const total = Number(
        d.total ?? d.total_disasters ?? d.totalIncidents ?? 0,
      );
      const active = Number(
        d.active ?? d.active_disasters ?? d.activeIncidents ?? total,
      );
      const critical = Number(
        d.critical ?? d.critical_count ?? readCount("CRITICAL"),
      );
      const dispatchedUnits = Number(
        d.dispatchedUnits ??
          d.dispatched_units ??
          d.total_dispatches ??
          d.active_dispatches ??
          0,
      );
      const readiness = Number(
        d.responseReadiness ??
          d.response_readiness ??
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
        { method: "GET" },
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
      theme: wet ? "storm" : "cloudy",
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
      createdIncident: normalizeDisaster(row),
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
      const list = extractArray(raw, ["alerts", "data"]);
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
      return extractArray(raw, ["disasters", "incidents", "data"]).map(
        normalizeDisaster,
      );
    }
    await wait(160);
    return JSON.parse(JSON.stringify(simDisasters)).map(normalizeDisaster);
  }

  async function createDisaster(payload) {
    if (!payload.title || !payload.location_name)
      throw new Error("Title and Location Name are required.");

    const latRaw =
      payload.latitude !== null && payload.latitude !== undefined
        ? String(payload.latitude).trim()
        : "";
    const lngRaw =
      payload.longitude !== null && payload.longitude !== undefined
        ? String(payload.longitude).trim()
        : "";
    const hasLat = latRaw !== "" && Number.isFinite(Number(latRaw));
    const hasLng = lngRaw !== "" && Number.isFinite(Number(lngRaw));

    if (!isSimMode()) {
      const form = new FormData();
      form.append("title", payload.title.trim());
      form.append("category", payload.category);
      form.append("severity", payload.severity);
      form.append("location_name", payload.location_name.trim());
      if (hasLat) form.append("latitude", latRaw);
      if (hasLng) form.append("longitude", lngRaw);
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
      latitude: hasLat ? Number(latRaw) : 7.084,
      longitude: hasLng ? Number(lngRaw) : 80.0098,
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
    const id = parsePositiveInt(disasterId);
    const agencyId = parsePositiveInt(agencyCode);
    if (!id) throw new Error("Specify a valid Target Disaster ID.");
    if (!agencyId) throw new Error("Select a valid response agency.");
    if (!notes || !notes.trim())
      throw new Error("Dispatch notes are required.");

    const cleanNotes = notes.trim();

    if (!isSimMode()) {
      const raw = await requestJson(buildEndpointUrl("dispatches"), {
        method: "POST",
        body: JSON.stringify({
          disaster_id: id,
          agency_id: agencyId,
          team_notes: cleanNotes,
        }),
      });
      const agency = root.EarlyAlertApp.SETTINGS.RESPONSE_AGENCIES.find(
        (a) => Number(a.code) === agencyId,
      );
      const rawDisp = raw.dispatch || raw;
      return {
        dispatch: Object.assign(
          {
            agency_name: agency ? agency.title : `Agency #${agencyId}`,
            notes: rawDisp.notes ?? rawDisp.team_notes ?? cleanNotes,
            team_notes: rawDisp.team_notes ?? rawDisp.notes ?? cleanNotes,
          },
          rawDisp,
        ),
      };
    }

    await wait(240);
    const target = simDisasters.find((d) => Number(d.id) === id);
    if (!target) throw new Error(`Incident #${id} not found.`);
    const agency = root.EarlyAlertApp.SETTINGS.RESPONSE_AGENCIES.find(
      (a) => Number(a.code) === agencyId,
    ) || { code: agencyId, title: `Agency #${agencyId}` };
    const user = currentOperator();
    const log = {
      id: `DSP-${Math.floor(400 + Math.random() * 599)}`,
      agency_id: agency.code,
      agency_name: agency.title,
      notes: cleanNotes,
      team_notes: cleanNotes,
      dispatched_by: user ? user.full_name : "Command Officer",
      created_at: new Date().toISOString(),
    };
    target.dispatches.unshift(log);
    if (target.status === "REPORTED") {
      target.status = "DISPATCHED";
      target.auditLog.push({
        new_status: "DISPATCHED",
        changed_by: user
          ? `${user.full_name} (${user.role})`
          : "Command Officer",
        created_at: new Date().toISOString(),
      });
    }
    return { dispatch: log };
  }

  // Note: confirm backend expects disaster_id (not dispatch_id) for :id
  async function changeDisasterStatus(disasterId, nextStatus) {
    const id = parsePositiveInt(disasterId);
    if (!id) throw new Error("Specify a valid Target Disaster ID.");
    if (!nextStatus || !String(nextStatus).trim())
      throw new Error("Select a valid status.");
    const cleanStatus = String(nextStatus).trim().toUpperCase();

    if (!isSimMode()) {
      return await requestJson(buildEndpointUrl("dispatchStatus", { id }), {
        method: "PATCH",
        body: JSON.stringify({ new_status: cleanStatus }),
      });
    }

    await wait(220);
    const target = simDisasters.find((d) => Number(d.id) === id);
    if (!target) throw new Error(`Incident #${id} not found.`);
    const user = currentOperator();
    target.status = cleanStatus;
    target.auditLog.push({
      new_status: cleanStatus,
      changed_by: user ? `${user.full_name} (${user.role})` : "Command Officer",
      created_at: new Date().toISOString(),
    });
    return normalizeDisaster(target);
  }

  async function fetchMessages(disasterId) {
    const id = parsePositiveInt(disasterId);
    if (!id) throw new Error("Enter a valid Disaster ID to load chat.");
    if (!isSimMode()) {
      const raw = await requestJson(
        buildEndpointUrl("messagesByDisaster", { disasterId: id }),
        { method: "GET" },
      );
      return extractArray(raw, ["messages", "data"]).map(normalizeMessage);
    }
    await wait(160);
    return (simThreads[id] || []).map(normalizeMessage);
  }

  async function postMessage(disasterId, agencyCode, messageText) {
    const id = parsePositiveInt(disasterId);
    if (!id) throw new Error("Enter a valid Disaster ID first.");
    if (!messageText || !messageText.trim())
      throw new Error("Message cannot be empty.");

    const agencyId = parsePositiveInt(agencyCode);
    const cleanMsg = messageText.trim();

    if (!isSimMode()) {
      const body = {
        disaster_id: id,
        message_text: cleanMsg,
      };
      if (agencyId) body.agency_id = agencyId;

      const raw = await requestJson(buildEndpointUrl("messages"), {
        method: "POST",
        body: JSON.stringify(body),
      });
      return normalizeMessage(raw.data || raw);
    }

    await wait(160);
    const user = currentOperator();
    const resolvedAgencyId =
      agencyId || (user && parsePositiveInt(user.agency_id));
    const agency = root.EarlyAlertApp.SETTINGS.RESPONSE_AGENCIES.find(
      (a) => Number(a.code) === resolvedAgencyId,
    );
    const entry = {
      id: `MSG-${Date.now()}`,
      disaster_id: id,
      sender_name: user ? user.full_name : "Guest Officer",
      sender_role: user ? user.role : "OFFICER",
      agency_name: agency
        ? agency.shortLabel
        : user?.role === "ADMIN"
          ? "ADMIN"
          : "DMC",
      message_text: cleanMsg,
      created_at: new Date().toISOString(),
    };
    simThreads[id] = simThreads[id] || [];
    simThreads[id].push(entry);
    return normalizeMessage(entry);
  }

  async function fetchAgencies() {
    if (!isSimMode()) {
      const raw = await requestJson(buildEndpointUrl("agencies"), {
        method: "GET",
      });
      return extractArray(raw, ["agencies", "data"]).map((a) =>
        Object.assign({}, a, {
          agency_id: parsePositiveInt(a.agency_id ?? a.code ?? a.id) ?? 0,
          officer_count: Number(a.officer_count ?? 0),
        }),
      );
    }

    await wait(120);
    return root.EarlyAlertApp.SETTINGS.RESPONSE_AGENCIES.map((a) => ({
      agency_id: a.code,
      agency_name: a.title,
      agency_type: a.agencyType,
      district: a.district || "Colombo",
      contact_hotline: a.contact_hotline || "117",
      officer_count: simOfficers.filter(
        (o) => Number(o.agency_id) === Number(a.code),
      ).length,
    }));
  }

  async function fetchOfficers() {
    if (!isSimMode()) {
      const raw = await requestJson(buildEndpointUrl("officers"), {
        method: "GET",
      });
      return extractArray(raw, ["officers", "data"]).map((o) =>
        Object.assign({}, o, {
          user_id: parsePositiveInt(o.user_id ?? o.id) ?? 0,
          active_cases: Number(o.active_cases ?? 0),
        }),
      );
    }

    await wait(120);
    return simOfficers.map((o) => ({
      user_id: o.user_id,
      full_name: o.full_name,
      email: o.email,
      phone_number: o.phone_number,
      role: o.role,
      district: o.district,
      agency_id: o.agency_id,
      agency_name: o.agency_name,
      agency_type: o.agency_type,
      active_cases: simDisasters.filter(
        (d) =>
          d.status !== "CLOSED" &&
          parsePositiveInt(d.assigned_officer_id) === o.user_id,
      ).length,
    }));
  }

  async function createOfficer(payload) {
    const safe = payload && typeof payload === "object" ? payload : {};
    const agencyId = parsePositiveInt(safe.agency_id);
    const full_name = String(safe.full_name || "").trim();
    const email = String(safe.email || "").trim();
    const phone_number = String(safe.phone_number || "").trim();
    const password = String(safe.password || "");
    const district = safe.district ? String(safe.district).trim() : undefined;

    if (!full_name || !email || !phone_number)
      throw new Error("Full name, email, and phone number are required.");
    if (password.length < 8)
      throw new Error("Temporary password must be at least 8 characters.");
    if (!agencyId) throw new Error("Select a valid department.");

    if (!isSimMode()) {
      const body = {
        full_name,
        email,
        phone_number,
        password,
        agency_id: agencyId,
      };
      if (district) body.district = district;

      const raw = await requestJson(buildEndpointUrl("officers"), {
        method: "POST",
        body: JSON.stringify(body),
      });
      const officer = raw.officer || raw.user || raw.data || raw;
      return {
        message: raw.message || "Officer registered successfully.",
        officer,
      };
    }

    await wait(220);
    if (
      simOfficers.some((o) => o.email.toLowerCase() === email.toLowerCase())
    ) {
      throw new Error("An officer with that email already exists.");
    }
    const agency = root.EarlyAlertApp.SETTINGS.RESPONSE_AGENCIES.find(
      (a) => Number(a.code) === agencyId,
    );
    if (!agency) throw new Error(`Department #${agencyId} not found.`);
    const officer = {
      user_id: simNextOfficerId++,
      full_name,
      email,
      phone_number,
      role: "OFFICER",
      district: district || agency.district || "Colombo",
      agency_id: agency.code,
      agency_name: agency.title,
      agency_type: agency.agencyType,
      active_cases: 0,
    };
    simOfficers.push(officer);
    return {
      message: `Created ${officer.full_name} (${officer.agency_name}).`,
      officer,
    };
  }

  async function assignOfficer(disasterId, officerId, remarks = "") {
    const id = parsePositiveInt(disasterId);
    const offId = parsePositiveInt(officerId);
    if (!id) throw new Error("Specify a valid Target Disaster ID.");
    if (!offId) throw new Error("Select a valid officer to assign.");

    if (!isSimMode()) {
      return await requestJson(buildEndpointUrl("assignOfficer", { id }), {
        method: "PATCH",
        body: JSON.stringify({
          officer_id: offId,
          remarks: String(remarks || "").trim(),
        }),
      });
    }

    await wait(220);
    const target = simDisasters.find((d) => Number(d.id) === id);
    if (!target) throw new Error(`Incident #${id} not found.`);
    const officer = simOfficers.find((o) => o.user_id === offId);
    if (!officer) throw new Error(`Officer #${offId} not found.`);
    target.assigned_officer_id = officer.user_id;
    target.assigned_officer_name = officer.full_name;
    target.assigned_agency_id = officer.agency_id;
    target.assigned_agency_name = officer.agency_name;
    target.assigned_agency_type = officer.agency_type;
    target.auditLog = target.auditLog || [];
    target.auditLog.push({
      new_status: target.status,
      changed_by: `Admin assigned ${officer.full_name}`,
      created_at: new Date().toISOString(),
    });
    return {
      message: `Incident #${id} assigned to ${officer.full_name}.`,
      disaster: normalizeDisaster(target),
    };
  }

  async function deleteDisaster(disasterId) {
    const id = parsePositiveInt(disasterId);
    if (!id) throw new Error("Specify a valid Target Disaster ID.");

    if (!isSimMode()) {
      return await requestJson(buildEndpointUrl("deleteDisaster", { id }), {
        method: "DELETE",
      });
    }

    await wait(220);
    const idx = simDisasters.findIndex((d) => Number(d.id) === id);
    if (idx === -1) throw new Error(`Incident #${id} not found.`);
    simDisasters.splice(idx, 1);
    delete simThreads[id];
    return { message: `Incident #${id} deleted.` };
  }

  async function broadcastAlert(payload) {
    const disasterId = parsePositiveInt(payload?.disaster_id);
    const alertMessage = String(payload?.alert_message || "").trim();
    const safetyInstructions = String(
      payload?.safety_instructions || "",
    ).trim();
    const channel = String(payload?.channel || "ALL").toUpperCase();
    const radiusKm = Number(payload?.radius_km);

    if (!disasterId)
      throw new Error("Enter a valid Target Disaster ID (1 or higher).");
    if (!alertMessage)
      throw new Error("Enter an alert message before broadcasting.");
    if (!Number.isFinite(radiusKm) || radiusKm < 1 || radiusKm > 500) {
      throw new Error("Radius must be between 1 and 500 km.");
    }
    if (!["ALL", "SMS", "EMAIL", "IN_APP"].includes(channel)) {
      throw new Error(`Unsupported alert channel: ${channel}`);
    }

    if (isSimMode()) {
      await wait(200);
      return {
        simulated: true,
        alert_id: `SIM-${Date.now()}`,
        channel,
        radius_km: radiusKm,
        delivery: {
          dry_run: true,
          sms: { sent: 0, attempted: 0, failed: 0 },
          email: { sent: 0, attempted: 0, failed: 0 },
        },
      };
    }

    return await requestJson(buildEndpointUrl("alerts"), {
      method: "POST",
      body: JSON.stringify({
        disaster_id: disasterId,
        alert_message: alertMessage,
        safety_instructions: safetyInstructions || null,
        channel,
        radius_km: radiusKm,
      }),
    });
  }

  async function sendTestNotification(payload) {
    const channel = String(payload?.channel || "ALL").toUpperCase();
    const phone = String(payload?.phone || "").trim();
    const email = String(payload?.email || "").trim();
    const message = String(payload?.message || "").trim();

    if (!["ALL", "SMS", "EMAIL"].includes(channel)) {
      throw new Error(`Unsupported test channel: ${channel}`);
    }

    if (isSimMode()) {
      await wait(180);
      return {
        simulated: true,
        channel,
        result: {
          sms:
            channel === "SMS" || (channel === "ALL" && phone)
              ? { status: "SIMULATED", provider: "Simulator" }
              : undefined,
          email:
            channel === "EMAIL" || (channel === "ALL" && email)
              ? { status: "SIMULATED", provider: "Simulator" }
              : undefined,
        },
      };
    }

    const body = { channel };
    if (phone) body.phone = phone;
    if (email) body.email = email;
    if (message) body.message = message;

    return await requestJson(buildEndpointUrl("testNotification"), {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  seedSimulator();

  root.EarlyAlertApp = root.EarlyAlertApp || {};
  root.EarlyAlertApp.SERVICE = {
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
    fetchAgencies,
    fetchOfficers,
    createOfficer,
    assignOfficer,
    deleteDisaster,
    broadcastAlert,
    sendTestNotification,
  };
})(window);
