// dmeas-backend/routes/weatherRoutes.js
const express = require("express");
const db = require("../config/db");
const {
  getWeatherForCity,
  getDistrictSummaries,
} = require("../services/weatherService");
const weatherMonitor = require("../services/weatherMonitor");

const router = express.Router();

// GET /api/weather?city=Gampaha
router.get("/", async (req, res) => {
  try {
    const city = String(req.query.city || "Gampaha").trim() || "Gampaha";
    res.json(await getWeatherForCity(city));
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// GET /api/weather/districts
router.get("/districts", async (_req, res) => {
  try {
    const districts = await getDistrictSummaries([
      "Kalutara",
      "Colombo",
      "Kandy",
      "Ratnapura",
    ]);
    res.json(districts);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// POST /api/weather/scan (also handles ?demo=true)
router.post("/scan", async (req, res) => {
  try {
    const isDemo = req.query.demo === "true" || req.body?.demo === true;
    const scanFn = weatherMonitor.scanWeatherAndAlert;

    if (typeof scanFn !== "function") {
      return res.status(501).json({
        error:
          "scanWeatherAndAlert is not exported by services/weatherMonitor.js. Check its module.exports name.",
      });
    }

    const result = await scanFn(isDemo);

    const createdIncident = Array.isArray(result)
      ? result[0] || null
      : result?.createdIncident || result?.disaster || null;

    const rawCount =
      typeof result === "number"
        ? result
        : Array.isArray(result)
          ? result.length
          : Number(
              result?.newWarnings ??
                result?.created_count ??
                result?.alerts_created ??
                (createdIncident ? 1 : 0),
            );
    const newWarnings = Number.isFinite(rawCount) ? rawCount : 0;

    return res.json({
      newWarnings,
      createdIncident,
      message:
        result?.message ||
        (isDemo
          ? `Demo early-warning scan completed (${newWarnings} warning(s)).`
          : `Automated early-warning scan completed (${newWarnings} warning(s)).`),
    });
  } catch (err) {
    console.error("[EW Scan Error]", err);
    return res.status(500).json({
      error: err.message || "Early-warning scan failed.",
    });
  }
});

// DELETE /api/weather/warnings/:id
router.delete("/warnings/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid warning ID." });
  }

  try {
    // Remove child alert rows first (ignore if notification_logs doesn't exist)
    try {
      await db.query(
        "DELETE FROM notification_logs WHERE alert_id IN (SELECT alert_id FROM alerts WHERE disaster_id = ?)",
        [id],
      );
    } catch (_) {}

    await db.query("DELETE FROM alerts WHERE disaster_id = ?", [id]);

    const [result] = await db.query(
      "DELETE FROM disasters WHERE disaster_id = ?",
      [id],
    );

    if (!result || result.affectedRows === 0) {
      return res.status(404).json({ error: `Warning #${id} not found.` });
    }

    return res.json({
      deleted: true,
      disaster_id: id,
      message: `Warning #${id} deleted successfully.`,
    });
  } catch (err) {
    console.error("[Delete Warning Error]", err);
    return res.status(500).json({
      error: err.message || "Failed to delete warning.",
    });
  }
});

module.exports = router;
