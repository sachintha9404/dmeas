const pool = require("../config/db");
const {
  notifyUsersForAlert,
  sendSms,
  sendEmail,
} = require("../services/notificationService");

const ALLOWED_CHANNELS = new Set(["IN_APP", "SMS", "EMAIL", "ALL"]);
const MAX_RADIUS_KM = 500;

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toValidCoord(value, min = -Infinity, max = Infinity) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) && num >= min && num <= max ? num : null;
}

// -------------------------------------------------------------------------- 1. Broadcast a New Emergency Alert (Officers/Admins Only, Geofenced) --------------------------------------------------------------------------
const createAlert = async (req, res) => {
  try {
    const {
      disaster_id,
      alert_message,
      safety_instructions,
      channel,
      radius_km,
    } = req.body || {};

    const disasterId = Number(disaster_id);
    const messageText = String(alert_message || "").trim();
    const safetyText = String(safety_instructions || "").trim() || null;

    if (!Number.isInteger(disasterId) || disasterId <= 0 || !messageText) {
      return res.status(400).json({
        message: "Please provide a valid disaster_id and alert_message",
      });
    }

    const selectedChannel = String(channel || "IN_APP")
      .trim()
      .toUpperCase();
    if (!ALLOWED_CHANNELS.has(selectedChannel)) {
      return res.status(400).json({
        message: "Invalid channel. Use IN_APP, SMS, EMAIL, or ALL.",
      });
    }

    let effectiveRadius = 5.0;
    if (radius_km !== undefined && radius_km !== null && radius_km !== "") {
      const parsedRadius = Number(radius_km);
      if (
        !Number.isFinite(parsedRadius) ||
        parsedRadius <= 0 ||
        parsedRadius > MAX_RADIUS_KM
      ) {
        return res.status(400).json({
          message: `radius_km must be a number between 0 and ${MAX_RADIUS_KM}`,
        });
      }
      effectiveRadius = parsedRadius;
    }

    // ------ Fetch disaster details and coordinates before inserting the alert ------
    const [disasters] = await pool.query(
      `SELECT title, severity, location_name, latitude, longitude, assigned_officer_id
       FROM disasters
       WHERE disaster_id = ?
       LIMIT 1`,
      [disasterId],
    );

    if (disasters.length === 0) {
      return res.status(404).json({ message: "Disaster not found" });
    }

    const d = disasters[0];
    const isAssignedOfficer =
      d.assigned_officer_id !== null &&
      d.assigned_officer_id !== undefined &&
      Number(d.assigned_officer_id) === Number(req.user.user_id);

    if (req.user.role !== "ADMIN" && !isAssignedOfficer) {
      return res.status(403).json({
        message:
          "Only the assigned officer or an admin can broadcast alerts for this incident",
      });
    }

    const disasterLat = toValidCoord(d.latitude, -90, 90);
    const disasterLon = toValidCoord(d.longitude, -180, 180);

    const [result] = await pool.query(
      `INSERT INTO alerts (disaster_id, alert_message, safety_instructions, channel, radius_km)
       VALUES (?, ?, ?, ?, ?)`,
      [disasterId, messageText, safetyText, selectedChannel, effectiveRadius],
    );

    const alertId = result.insertId;
    let delivery = null;
    let matchedRecipients = [];
    let geofenceNote = null;

    if (selectedChannel !== "IN_APP") {
      if (disasterLat === null || disasterLon === null) {
        geofenceNote =
          "Disaster has no valid saved latitude/longitude; SMS and email were skipped.";
      } else {
        // ------ Select only users within effectiveRadius (km) using Haversine formula ------
        const [recipients] = await pool.query(
          `SELECT
             user_id,
             full_name,
             email,
             phone_number AS phone,
             (6371 * ACOS(
               LEAST(1.0, GREATEST(-1.0,
                 COS(RADIANS(?)) * COS(RADIANS(latitude)) *
                 COS(RADIANS(longitude) - RADIANS(?)) +
                 SIN(RADIANS(?)) * SIN(RADIANS(latitude))
               ))
             )) AS distance_km
           FROM users
           WHERE role IN ('CIVILIAN', 'RESPONDER', 'OFFICER')
             AND latitude IS NOT NULL
             AND longitude IS NOT NULL
           HAVING distance_km <= ?
           ORDER BY distance_km ASC`,
          [disasterLat, disasterLon, disasterLat, effectiveRadius],
        );

        matchedRecipients = recipients.map((u) => ({
          user_id: u.user_id,
          full_name: u.full_name,
          distance_km: Number(Number(u.distance_km).toFixed(2)),
        }));

        if (recipients.length > 0) {
          delivery = await notifyUsersForAlert({
            alertId,
            disasterTitle: d.title || "Emergency Alert",
            severity: d.severity || "HIGH",
            locationName: d.location_name || "Affected Area",
            alertMessage: messageText,
            safetyInstructions: safetyText || "",
            radiusKm: effectiveRadius,
            channels: [selectedChannel],
            recipients,
          });
        } else {
          geofenceNote = `No users found within ${effectiveRadius} km with saved coordinates.`;
        }
      }
    }

    return res.status(201).json({
      message: "Emergency alert broadcast successfully",
      alert_id: alertId,
      channel: selectedChannel,
      radius_km: effectiveRadius,
      geofenced: selectedChannel !== "IN_APP",
      matched_recipients: matchedRecipients.length,
      recipients_in_zone: matchedRecipients,
      geofence_note: geofenceNote,
      delivery,
    });
  } catch (error) {
    console.error("Create Alert Error:", error);
    return res.status(500).json({ message: "Server error creating alert" });
  }
};

// -------------------------------------------------------------------------- 2. Get Active Alerts (Optionally filtered by user GPS proximity using Haversine formula) --------------------------------------------------------------------------
const getActiveAlerts = async (req, res) => {
  try {
    const userLat = toValidCoord(req.query.lat, -90, 90);
    const userLon = toValidCoord(req.query.lon, -180, 180);

    // ------ If civilian provides GPS coordinates, calculate distance in km using Haversine formula ------
    if (userLat !== null && userLon !== null) {
      const [nearbyAlerts] = await pool.query(
        `SELECT a.*, d.title AS disaster_title, d.category, d.severity, d.location_name, d.latitude, d.longitude,
         (6371 * ACOS(
           LEAST(1.0, GREATEST(-1.0,
             COS(RADIANS(?)) * COS(RADIANS(d.latitude)) *
             COS(RADIANS(d.longitude) - RADIANS(?)) +
             SIN(RADIANS(?)) * SIN(RADIANS(d.latitude))
           ))
         )) AS distance_km
         FROM alerts a
         JOIN disasters d ON a.disaster_id = d.disaster_id
         WHERE d.current_status != 'CLOSED'
           AND d.latitude IS NOT NULL
           AND d.longitude IS NOT NULL
         HAVING distance_km <= a.radius_km
         ORDER BY a.sent_at DESC`,
        [userLat, userLon, userLat],
      );
      return res.status(200).json(nearbyAlerts);
    }

    // ------ Otherwise return all active (non-closed) alerts nationwide ------
    const [allAlerts] = await pool.query(
      `SELECT a.*, d.title AS disaster_title, d.category, d.severity, d.location_name, d.latitude, d.longitude
       FROM alerts a
       JOIN disasters d ON a.disaster_id = d.disaster_id
       WHERE d.current_status != 'CLOSED'
       ORDER BY a.sent_at DESC`,
    );

    return res.status(200).json(allAlerts);
  } catch (error) {
    console.error("Get Alerts Error:", error);
    return res.status(500).json({ message: "Server error fetching alerts" });
  }
};

// -------------------------------------------------------------------------- 3. Send a Single Test SMS / Email Notification (ADMIN Only) --------------------------------------------------------------------------
const sendTestNotification = async (req, res) => {
  try {
    const { channel = "ALL", phone, email, message } = req.body || {};
    const selectedChannel = String(channel).trim().toUpperCase();
    const cleanPhone = String(phone || "").trim();
    const cleanEmail = String(email || "").trim();

    if (!["SMS", "EMAIL", "ALL"].includes(selectedChannel)) {
      return res.status(400).json({
        message: "Invalid channel. Use SMS, EMAIL, or ALL.",
      });
    }

    const text =
      String(message || "").trim() ||
      "[DMEAS TEST] Early warning notification service is operational.";
    const result = {};

    if (
      (selectedChannel === "SMS" || selectedChannel === "ALL") &&
      cleanPhone
    ) {
      result.sms = await sendSms({ to: cleanPhone, message: text });
    }
    if (
      (selectedChannel === "EMAIL" || selectedChannel === "ALL") &&
      cleanEmail
    ) {
      result.email = await sendEmail({
        to: cleanEmail,
        subject: "[DMEAS TEST] Notification Check",
        text,
        html: `<p><strong>DMEAS Notification Test</strong></p><p>${escapeHtml(text)}</p>`,
      });
    }

    if (Object.keys(result).length === 0) {
      return res.status(400).json({
        message: "Provide a phone number (for SMS) and/or email (for EMAIL).",
      });
    }

    return res.status(200).json({ status: "ok", result });
  } catch (error) {
    console.error("Test Notification Error:", error);
    return res
      .status(500)
      .json({ message: "Server error sending test notification" });
  }
};

module.exports = { createAlert, getActiveAlerts, sendTestNotification };
