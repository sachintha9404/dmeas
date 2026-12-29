const db = require("../config/db");
const { getWeatherForCity } = require("./weatherService");

const MONITORED_CITIES = [
  "Ratnapura",
  "Kalutara",
  "Colombo",
  "Kandy",
  "Gampaha",
];

// Used only if weatherService does not return coordinates for a city
const FALLBACK_COORDS = {
  ratnapura: { lat: 6.6828, lng: 80.3992 },
  kalutara: { lat: 6.5854, lng: 79.9607 },
  colombo: { lat: 6.9271, lng: 79.8612 },
  kandy: { lat: 7.2906, lng: 80.6337 },
  gampaha: { lat: 7.084, lng: 80.0098 },
};

let schedulerTimer = null;
let scanInProgress = false;

function toNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function resolveCoords(wx, city) {
  const loc =
    wx?.location && typeof wx.location === "object" ? wx.location : {};
  const lat = Number(wx?.lat ?? wx?.latitude ?? loc.lat ?? loc.latitude);
  const lng = Number(
    wx?.lng ?? wx?.lon ?? wx?.longitude ?? loc.lng ?? loc.lon ?? loc.longitude,
  );
  if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  return (
    FALLBACK_COORDS[String(city || "").toLowerCase()] || {
      lat: null,
      lng: null,
    }
  );
}

function assessHazard(city, wx) {
  const cur =
    wx?.current && typeof wx.current === "object" ? wx.current : wx || {};
  const hourly = Array.isArray(wx?.hourly)
    ? wx.hourly
    : Array.isArray(wx?.forecast)
      ? wx.forecast
      : [];

  const peakRainMm = hourly.length
    ? Math.max(
        ...hourly.map((s) => toNum(s.rainMm ?? s.precip_mm ?? s.rain_mm)),
      )
    : toNum(cur.rainMm ?? cur.precip_mm);
  const peakRainProb = hourly.length
    ? Math.max(
        ...hourly.map((s) =>
          toNum(s.rainProb ?? s.chance_of_rain ?? s.rain_probability),
        ),
      )
    : toNum(cur.rainProb);
  const windKmh = toNum(cur.windKmh ?? cur.wind_kph ?? cur.wind_speed_kmh);
  const riskScore = toNum(
    cur.riskScore ?? cur.riskPercent ?? wx?.riskScore ?? wx?.riskPercent,
  );
  const riskLevel = String(
    cur.riskLevel ?? wx?.riskLevel ?? "LOW",
  ).toUpperCase();
  const condition = cur.condition || wx?.condition || "Monsoon Conditions";

  const isTriggered =
    riskLevel === "DANGEROUS" ||
    riskLevel === "ELEVATED" ||
    riskScore >= 50 ||
    peakRainMm >= 2.5 ||
    windKmh >= 45;

  const isCritical =
    riskLevel === "DANGEROUS" ||
    riskScore >= 75 ||
    peakRainMm >= 8 ||
    windKmh >= 60;

  const category =
    /ratnapura|kandy/i.test(city) && peakRainMm >= 1.5 ? "LANDSLIDE" : "FLOOD";
  const severity = isCritical ? "CRITICAL" : "HIGH";
  const title = `AUTO EARLY WARNING: ${category} Risk in ${city}`;
  const description = `${condition} — Peak rain ${peakRainMm.toFixed(1)} mm (${Math.round(peakRainProb)}%), Wind ${windKmh} km/h, Risk ${Math.round(riskScore)}% (${riskLevel}).`;
  const safetyInstructions =
    category === "LANDSLIDE"
      ? "Monitor hillside cracks, stay alert for falling debris, and prepare to move to higher safe ground."
      : "Avoid low-lying roads and riverbanks, keep drainage clear, and follow DMC advisories.";

  return {
    city,
    locationName: wx?.name || wx?.city || `${city}, Sri Lanka`,
    coords: resolveCoords(wx, city),
    condition,
    peakRainMm,
    peakRainProb,
    windKmh,
    riskScore,
    riskLevel,
    isTriggered,
    category,
    severity,
    title,
    description,
    safetyInstructions,
  };
}

async function resolveReporterUserId() {
  const [rows] = await db.query(
    "SELECT user_id FROM users ORDER BY user_id ASC LIMIT 1",
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0].user_id : null;
}

async function createWarningIncident(assessment, demoMode) {
  // Prevent duplicate active warnings for the same city title
  const [existing] = await db.query(
    "SELECT disaster_id FROM disasters WHERE title = ? AND current_status <> 'CLOSED' LIMIT 1",
    [assessment.title],
  );
  if (Array.isArray(existing) && existing.length > 0) {
    return null;
  }

  const reporterId = await resolveReporterUserId();
  if (!reporterId) {
    throw new Error(
      "No user found in users table for reported_by. Register at least one user account first.",
    );
  }

  const finalDesc = demoMode
    ? `[DEMO SCAN] ${assessment.description}`
    : assessment.description;

  const [insertRes] = await db.query(
    `INSERT INTO disasters
     (title, category, severity, location_name, latitude, longitude, current_status, description, reported_by)
     VALUES (?, ?, ?, ?, ?, ?, 'REPORTED', ?, ?)`,
    [
      assessment.title,
      assessment.category,
      assessment.severity,
      assessment.locationName,
      assessment.coords.lat,
      assessment.coords.lng,
      finalDesc,
      reporterId,
    ],
  );

  const disasterId = insertRes?.insertId ?? null;

  // Save alert entry too (wrapped so minor alerts-schema differences do not abort the scan)
  let alertId = null;
  if (disasterId) {
    try {
      const [alertRes] = await db.query(
        `INSERT INTO alerts
         (disaster_id, alert_message, safety_instructions, channel, radius_km)
         VALUES (?, ?, ?, 'ALL', 15)`,
        [disasterId, finalDesc, assessment.safetyInstructions],
      );
      alertId = alertRes?.insertId ?? null;
    } catch (err) {
      console.warn("[weatherMonitor] Skipped alerts insert:", err.message);
    }
  }

  // Optional SMS/Email broadcast if services/notificationService.js exists
  if (!demoMode && alertId) {
    try {
      const { notifyUsersForAlert } = require("./notificationService");
      if (typeof notifyUsersForAlert === "function") {
        await notifyUsersForAlert({
          alertId,
          disasterTitle: assessment.title,
          severity: assessment.severity,
          locationName: assessment.locationName,
          alertMessage: finalDesc,
          safetyInstructions: assessment.safetyInstructions,
          radiusKm: 15,
          channels: ["SMS", "EMAIL"],
          recipients: [],
        });
      }
    } catch (err) {
      console.warn("[weatherMonitor] Notification hook skipped:", err.message);
    }
  }

  return {
    id: disasterId,
    disaster_id: disasterId,
    reported_by: reporterId,
    title: assessment.title,
    category: assessment.category,
    severity: assessment.severity,
    location_name: assessment.locationName,
    latitude: assessment.coords.lat,
    longitude: assessment.coords.lng,
    status: "REPORTED",
    current_status: "REPORTED",
    description: finalDesc,
    isAutoWarning: true,
    created_at: new Date().toISOString(),
  };
}

/**
 * Scans monitored Sri Lankan cities and inserts automated early-warning incidents.
 * Accepts boolean (isDemo) or options object ({ demo: true }).
 */
async function scanWeatherAndAlert(options = false) {
  if (scanInProgress) {
    return {
      newWarnings: 0,
      createdIncident: null,
      message: "An early-warning scan is already running.",
    };
  }

  const demoMode =
    typeof options === "boolean" ? options : Boolean(options?.demo);
  scanInProgress = true;

  try {
    const assessments = [];
    for (const city of MONITORED_CITIES) {
      try {
        const wx = await getWeatherForCity(city);
        assessments.push(assessHazard(city, wx));
      } catch (err) {
        console.warn(`[weatherMonitor] Skipping ${city}:`, err.message);
      }
    }

    if (!assessments.length) {
      return {
        newWarnings: 0,
        createdIncident: null,
        message: "No live weather telemetry could be fetched during scan.",
      };
    }

    const created = [];
    const triggered = assessments.filter((a) => a.isTriggered);

    for (const item of triggered) {
      const incident = await createWarningIncident(item, demoMode);
      if (incident) created.push(incident);
    }

    // In demo mode, if all live readings are currently calm, generate one sample warning
    if (demoMode && created.length === 0) {
      const ranked = [...assessments].sort((a, b) => b.riskScore - a.riskScore);
      for (const candidate of ranked) {
        const demoItem = {
          ...candidate,
          severity: candidate.riskScore >= 60 ? "CRITICAL" : "HIGH",
        };
        const incident = await createWarningIncident(demoItem, true);
        if (incident) {
          created.push(incident);
          break;
        }
      }
    }

    const createdIncident = created[0] || null;
    const message = created.length
      ? `${created.length} new warning(s) issued (${created.map((c) => `#${c.id} ${c.location_name}`).join(", ")}).`
      : demoMode
        ? "All monitored cities already have active warnings."
        : `Scanned ${assessments.length} cities — no new critical weather thresholds crossed.`;

    return {
      newWarnings: created.length,
      createdIncident,
      message,
    };
  } finally {
    scanInProgress = false;
  }
}

function startWeatherScheduler(intervalMinutes) {
  if (schedulerTimer) return schedulerTimer;
  const mins = Math.max(
    5,
    Number(intervalMinutes || process.env.WEATHER_SCAN_INTERVAL_MIN || 30),
  );
  console.log(`[weatherMonitor] Scheduler started (every ${mins} min)`);
  schedulerTimer = setInterval(
    () => {
      scanWeatherAndAlert(false).catch((err) => {
        console.error("[weatherMonitor] Scheduled scan failed:", err.message);
      });
    },
    mins * 60 * 1000,
  );
  return schedulerTimer;
}

function stopWeatherScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

module.exports = {
  scanWeatherAndAlert,
  startWeatherScheduler,
  stopWeatherScheduler,
};
