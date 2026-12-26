const pool = require("../config/db");

const MONITORED_ZONES = [
  {
    name: "Gampaha (Kelani River Basin)",
    lat: 6.9614,
    lon: 79.8837,
    riskCategory: "FLOOD",
    floodThresholdM3s: 250,
  },
  {
    name: "Kalutara (Kalu Ganga Basin)",
    lat: 6.5854,
    lon: 79.9607,
    riskCategory: "FLOOD",
    floodThresholdM3s: 300,
  },
  {
    name: "Matara (Nilwala Ganga Basin)",
    lat: 5.9549,
    lon: 80.555,
    riskCategory: "FLOOD",
    floodThresholdM3s: 150,
  },
  {
    name: "Ratnapura",
    lat: 6.7056,
    lon: 80.3847,
    riskCategory: "LANDSLIDE",
    floodThresholdM3s: 180,
  },
  {
    name: "Kandy (Mahaweli Basin)",
    lat: 7.2906,
    lon: 80.6337,
    riskCategory: "LANDSLIDE",
    floodThresholdM3s: 220,
  },
];

async function runWeatherEarlyWarningScan(demoMode = false) {
  const triggeredWarnings = [];
  const updatedWarnings = [];

  const [[systemUser]] = await pool.query(
    `SELECT user_id FROM users ORDER BY FIELD(role, 'ADMIN', 'OFFICER', 'RESPONDER', 'CIVILIAN') LIMIT 1`,
  );
  const reporterId = systemUser ? systemUser.user_id : 1;

  const [disasterCols] = await pool.query(`SHOW COLUMNS FROM disasters`);
  const hasWeatherSnapshot = disasterCols.some(
    (c) => c.Field === "weather_snapshot",
  );

  const [alertCols] = await pool.query(`SHOW COLUMNS FROM alerts`);
  const hasCreatedBy = alertCols.some((c) => c.Field === "created_by");
  const hasIssuedBy = alertCols.some((c) => c.Field === "issued_by");

  for (const zone of MONITORED_ZONES) {
    // -------------------------------------------------------------------------- 1. Fetch Live Meteorological Data --------------------------------------------------------------------------
    let current = {
      precipitation: 0,
      weather_code: 0,
      wind_speed_10m: 0,
      temperature_2m: 28,
    };
    try {
      const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${zone.lat}&longitude=${zone.lon}&current=temperature_2m,precipitation,weather_code,wind_speed_10m`;
      const weatherRes = await fetch(weatherUrl);
      const weatherData = await weatherRes.json();
      if (weatherData && weatherData.current) current = weatherData.current;
    } catch (wErr) {
      console.warn(`Weather fetch skipped for ${zone.name}:`, wErr.message);
    }

    // -------------------------------------------------------------------------- 2. Fetch Hydrological River Discharge Forecast (m³/s) --------------------------------------------------------------------------
    let riverDischarge = 0;
    let maxForecastDischarge = 0;
    try {
      const floodUrl = `https://flood-api.open-meteo.com/v1/flood?latitude=${zone.lat}&longitude=${zone.lon}&daily=river_discharge&forecast_days=3`;
      const floodRes = await fetch(floodUrl);
      const floodData = await floodRes.json();
      if (
        floodData &&
        floodData.daily &&
        Array.isArray(floodData.daily.river_discharge)
      ) {
        const validFlows = floodData.daily.river_discharge
          .filter((v) => v !== null && v !== undefined && !isNaN(Number(v)))
          .map(Number);
        if (validFlows.length > 0) {
          riverDischarge = validFlows[0];
          maxForecastDischarge = Math.max(...validFlows);
        }
      }
    } catch (floodErr) {
      console.warn(
        `Hydrological fetch skipped for ${zone.name}:`,
        floodErr.message,
      );
    }

    // -------------------------------------------------------------------------- 3. Evaluate Thresholds --------------------------------------------------------------------------
    const heavyRain = current.precipitation >= 15 || current.weather_code >= 80;
    const highWind = current.wind_speed_10m >= 50;
    const riverFloodRisk = maxForecastDischarge >= zone.floodThresholdM3s;
    const shouldTrigger =
      heavyRain ||
      highWind ||
      riverFloodRisk ||
      (demoMode && zone.name.includes("Gampaha"));

    if (!shouldTrigger) continue;

    const category = highWind
      ? "CYCLONE"
      : riverFloodRisk
        ? "FLOOD"
        : zone.riskCategory;
    const title = `AUTO EARLY WARNING: ${category} Risk in ${zone.name}`;
    const telemetrySummary = `River Flow: ${riverDischarge.toFixed(1)} m³/s (3-day peak: ${maxForecastDischarge.toFixed(1)} m³/s) | Rain: ${current.precipitation}mm | Wind: ${current.wind_speed_10m} km/h`;
    const description = `DMEAS automated hydro-meteorological threshold alert triggered. ${telemetrySummary}.`;
    const alertMsg = `⚠️ DMEAS Early Warning: ${category} risk in ${zone.name}. ${telemetrySummary}.`;

    // -------------------------------------------------------------------------- 4. Deduplication: Update existing active warning instead of creating duplicates --------------------------------------------------------------------------
    const [existing] = await pool.query(
      `SELECT disaster_id FROM disasters 
             WHERE title = ? AND current_status != 'CLOSED' 
             ORDER BY disaster_id DESC LIMIT 1`,
      [title],
    );

    if (existing.length > 0) {
      const existingId = existing[0].disaster_id;
      if (hasWeatherSnapshot) {
        await pool.query(
          `UPDATE disasters SET description = ?, weather_snapshot = ? WHERE disaster_id = ?`,
          [description, telemetrySummary, existingId],
        );
      } else {
        await pool.query(
          `UPDATE disasters SET description = ? WHERE disaster_id = ?`,
          [description, existingId],
        );
      }
      await pool.query(
        `UPDATE alerts SET alert_message = ? WHERE disaster_id = ?`,
        [alertMsg, existingId],
      );
      updatedWarnings.push({
        disaster_id: existingId,
        zone: zone.name,
        status: "Updated existing active alert",
      });
      continue;
    }

    // -------------------------------------------------------------------------- 5. Insert new early-warning incident & public alert --------------------------------------------------------------------------
    let disasterRes;
    if (hasWeatherSnapshot) {
      [disasterRes] = await pool.query(
        `INSERT INTO disasters 
                 (reported_by, title, category, severity, description, location_name, latitude, longitude, weather_snapshot, current_status)
                 VALUES (?, ?, ?, 'HIGH', ?, ?, ?, ?, ?, 'REPORTED')`,
        [
          reporterId,
          title,
          category,
          description,
          zone.name,
          zone.lat,
          zone.lon,
          telemetrySummary,
        ],
      );
    } else {
      [disasterRes] = await pool.query(
        `INSERT INTO disasters 
                 (reported_by, title, category, severity, description, location_name, latitude, longitude, current_status)
                 VALUES (?, ?, ?, 'HIGH', ?, ?, ?, ?, 'REPORTED')`,
        [
          reporterId,
          title,
          category,
          description,
          zone.name,
          zone.lat,
          zone.lon,
        ],
      );
    }

    const newDisasterId = disasterRes.insertId;
    const safetyMsg = `Monitor river water levels, secure valuables, and follow DMC evacuation advisories.`;

    if (hasCreatedBy) {
      await pool.query(
        `INSERT INTO alerts (disaster_id, created_by, alert_message, safety_instructions, radius_km)
                 VALUES (?, ?, ?, ?, 15.0)`,
        [newDisasterId, reporterId, alertMsg, safetyMsg],
      );
    } else if (hasIssuedBy) {
      await pool.query(
        `INSERT INTO alerts (disaster_id, issued_by, alert_message, safety_instructions, radius_km)
                 VALUES (?, ?, ?, ?, 15.0)`,
        [newDisasterId, reporterId, alertMsg, safetyMsg],
      );
    } else {
      await pool.query(
        `INSERT INTO alerts (disaster_id, alert_message, safety_instructions, radius_km)
                 VALUES (?, ?, ?, 15.0)`,
        [newDisasterId, alertMsg, safetyMsg],
      );
    }

    triggeredWarnings.push({
      disaster_id: newDisasterId,
      zone: zone.name,
      category,
      telemetry: telemetrySummary,
    });
  }

  return {
    scanned_zones: MONITORED_ZONES.length,
    new_warnings_created: triggeredWarnings.length,
    existing_warnings_updated: updatedWarnings.length,
    details: [...triggeredWarnings, ...updatedWarnings],
  };
}

function startWeatherScheduler() {
  const THIRTY_MINUTES = 30 * 60 * 1000;
  console.log(
    "🌦️ DMEAS Automated Early-Warning Monitor active (checks every 30 mins)",
  );
  setInterval(() => {
    runWeatherEarlyWarningScan(false).catch((err) =>
      console.error("Scheduler Scan Error:", err),
    );
  }, THIRTY_MINUTES);
}

module.exports = { runWeatherEarlyWarningScan, startWeatherScheduler };
