const fs = require("fs");
const {
  isCloudinaryConfigured,
  uploadFileToCloudinary,
} = require("../config/cloudinary");
const pool = require("../config/db");
const { findOfficerForCategory } = require("../utils/departmentRouting");

const VALID_STATUSES = [
  "REPORTED",
  "UNDER_INVESTIGATION",
  "DISPATCHED",
  "AREA_EVACUATED",
  "UNDER_CONTROL",
  "CLOSED",
];

const isStaffRole = (user) =>
  Boolean(user && ["OFFICER", "RESPONDER", "ADMIN"].includes(user.role));

const cleanupLocalFile = (file) => {
  if (file && file.path) {
    fs.promises.unlink(file.path).catch(() => {});
  }
};

// -------------------------------------------------------------------------- 1. Report a New Disaster (auto-assigns to 1 department OFFICER) --------------------------------------------------------------------------
const reportDisaster = async (req, res) => {
  let inserted = false;
  try {
    const {
      title,
      category,
      severity,
      description,
      location_name,
      latitude,
      longitude,
      weather_snapshot,
    } = req.body || {};
    const reported_by = req.user.user_id;

    if (
      !title ||
      !category ||
      !severity ||
      !location_name ||
      latitude === undefined ||
      latitude === null ||
      latitude === "" ||
      longitude === undefined ||
      longitude === null ||
      longitude === ""
    ) {
      cleanupLocalFile(req.file);
      return res
        .status(400)
        .json({ message: "Please fill in all required disaster fields" });
    }

    const normalizedCategory = String(category).trim().toUpperCase();
    const normalizedSeverity = String(severity).trim().toUpperCase();

    let media_url = null;
    if (req.file) {
      if (isCloudinaryConfigured) {
        try {
          const uploaded = await uploadFileToCloudinary(req.file.path);
          media_url = uploaded.secure_url;
        } finally {
          cleanupLocalFile(req.file);
        }
      } else {
        media_url = `/uploads/${req.file.filename}`;
      }
    }

    // ------ Auto-route disaster to 1 officer from the responsible department ------
    const assignedOfficer = await findOfficerForCategory(
      normalizedCategory,
      location_name,
    );
    const assignedOfficerId = assignedOfficer ? assignedOfficer.user_id : null;

    const [result] = await pool.query(
      `INSERT INTO disasters
        (reported_by, assigned_officer_id, title, category, severity, description, location_name, latitude, longitude, weather_snapshot, media_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        reported_by,
        assignedOfficerId,
        String(title).trim(),
        normalizedCategory,
        normalizedSeverity,
        description ? String(description).trim() || null : null,
        String(location_name).trim(),
        latitude,
        longitude,
        weather_snapshot || null,
        media_url,
      ],
    );
    inserted = true;

    const disasterId = result.insertId;
    const initialRemark = assignedOfficer
      ? `Initial disaster report submitted. Auto-assigned to ${assignedOfficer.full_name} (${assignedOfficer.agency_name}).`
      : "Initial disaster report submitted. Pending officer assignment.";

    await pool.query(
      `INSERT INTO status_logs (disaster_id, updated_by, old_status, new_status, remarks)
       VALUES (?, ?, NULL, 'REPORTED', ?)`,
      [disasterId, reported_by, initialRemark],
    );

    return res.status(201).json({
      message: assignedOfficer
        ? `Disaster reported and assigned to ${assignedOfficer.full_name} (${assignedOfficer.agency_name})`
        : "Disaster reported (pending officer assignment)",
      disaster_id: disasterId,
      media_url,
      assigned_officer_id: assignedOfficerId,
      assigned_officer: assignedOfficer
        ? {
            user_id: assignedOfficer.user_id,
            full_name: assignedOfficer.full_name,
            agency_id: assignedOfficer.agency_id,
            agency_name: assignedOfficer.agency_name,
            agency_type: assignedOfficer.agency_type,
          }
        : null,
    });
  } catch (error) {
    if (!isCloudinaryConfigured && !inserted) {
      cleanupLocalFile(req.file);
    }
    console.error("Report Disaster Error:", error);
    return res
      .status(500)
      .json({ message: "Server error while reporting disaster" });
  }
};

// -------------------------------------------------------------------------- 2. Get Disasters (public feed keeps map working; sensitive fields restricted to staff) ------------------------------------------------------------------
const getAllDisasters = async (req, res) => {
  try {
    const { status, category, scope } = req.query;
    const normalizedScope = String(scope || "")
      .trim()
      .toLowerCase();
    const staff = isStaffRole(req.user);

    if (
      (normalizedScope === "mine" || normalizedScope === "assigned") &&
      !req.user
    ) {
      return res.status(401).json({
        message: "Authentication required for filtered disaster scope",
      });
    }

    let query = `
      SELECT
        d.*,
        u.full_name AS reporter_name,
        ${staff ? "u.phone_number AS reporter_phone," : "NULL AS reporter_phone,"}
        ao.full_name AS assigned_officer_name,
        aa.agency_id AS assigned_agency_id,
        aa.agency_name AS assigned_agency_name,
        aa.agency_type AS assigned_agency_type
      FROM disasters d
      JOIN users u ON d.reported_by = u.user_id
      LEFT JOIN users ao ON d.assigned_officer_id = ao.user_id
      LEFT JOIN agencies aa ON ao.agency_id = aa.agency_id
      WHERE 1=1
    `;
    const params = [];

    if (status) {
      query += " AND d.current_status = ?";
      params.push(String(status).trim().toUpperCase());
    }
    if (category) {
      query += " AND d.category = ?";
      params.push(String(category).trim().toUpperCase());
    }
    if (normalizedScope === "mine") {
      query += " AND d.reported_by = ?";
      params.push(req.user.user_id);
    }
    if (normalizedScope === "assigned") {
      query += " AND d.assigned_officer_id = ?";
      params.push(req.user.user_id);
    }

    query += " ORDER BY d.reported_at DESC";

    const [disasters] = await pool.query(query, params);
    if (disasters.length === 0) {
      return res.status(200).json([]);
    }

    const ids = disasters.map((d) => d.disaster_id);

    // ------ Only load agency dispatches for staff roles (never sent to civilians/guests) ------
    const dispatchMap = {};
    if (staff) {
      const [dispatches] = await pool.query(
        `SELECT
            dp.dispatch_id,
            dp.disaster_id,
            dp.agency_id,
            dp.assigned_by,
            dp.team_notes AS notes,
            dp.dispatched_at AS created_at,
            COALESCE(a.agency_name, CONCAT('Agency #', dp.agency_id)) AS agency_name,
            a.agency_type
         FROM dispatches dp
         LEFT JOIN agencies a ON dp.agency_id = a.agency_id
         WHERE dp.disaster_id IN (?)
         ORDER BY dp.dispatched_at DESC`,
        [ids],
      );

      for (const dp of dispatches) {
        if (!dispatchMap[dp.disaster_id]) dispatchMap[dp.disaster_id] = [];
        dispatchMap[dp.disaster_id].push(dp);
      }
    }

    const [logs] = await pool.query(
      `SELECT
          sl.log_id,
          sl.disaster_id,
          sl.updated_by,
          sl.old_status,
          sl.new_status,
          sl.remarks,
          sl.updated_at AS created_at,
          COALESCE(CONCAT(u.full_name, ' (', u.role, ')'), 'System') AS changed_by
       FROM status_logs sl
       LEFT JOIN users u ON sl.updated_by = u.user_id
       WHERE sl.disaster_id IN (?)
       ORDER BY sl.updated_at ASC`,
      [ids],
    );

    const logMap = {};
    for (const log of logs) {
      if (!logMap[log.disaster_id]) logMap[log.disaster_id] = [];
      logMap[log.disaster_id].push(log);
    }

    const enriched = disasters.map((d) => ({
      ...d,
      dispatches: dispatchMap[d.disaster_id] || [],
      status_logs: logMap[d.disaster_id] || [],
    }));

    return res.status(200).json(enriched);
  } catch (error) {
    console.error("Get Disasters Error:", error);
    return res.status(500).json({ message: "Server error fetching disasters" });
  }
};

// -------------------------------------------------------------------------- 3. Get Single Disaster Details + Status History Timeline ------------------------------------------------------------------
const getDisasterById = async (req, res) => {
  try {
    const disasterId = Number(req.params.id);
    if (!Number.isInteger(disasterId) || disasterId <= 0) {
      return res.status(400).json({ message: "Invalid disaster ID" });
    }

    const staff = isStaffRole(req.user);

    const [disasters] = await pool.query(
      `SELECT
          d.*,
          u.full_name AS reporter_name,
          ${staff ? "u.phone_number AS reporter_phone," : "NULL AS reporter_phone,"}
          ao.full_name AS assigned_officer_name,
          aa.agency_id AS assigned_agency_id,
          aa.agency_name AS assigned_agency_name,
          aa.agency_type AS assigned_agency_type
       FROM disasters d
       JOIN users u ON d.reported_by = u.user_id
       LEFT JOIN users ao ON d.assigned_officer_id = ao.user_id
       LEFT JOIN agencies aa ON ao.agency_id = aa.agency_id
       WHERE d.disaster_id = ?`,
      [disasterId],
    );

    if (disasters.length === 0) {
      return res.status(404).json({ message: "Disaster not found" });
    }

    const [logs] = await pool.query(
      `SELECT sl.*, COALESCE(u.full_name, 'System') AS updated_by_name, u.role
       FROM status_logs sl
       LEFT JOIN users u ON sl.updated_by = u.user_id
       WHERE sl.disaster_id = ?
       ORDER BY sl.updated_at ASC`,
      [disasterId],
    );

    return res.status(200).json({
      disaster: disasters[0],
      status_history: logs,
    });
  } catch (error) {
    console.error("Get Disaster By ID Error:", error);
    return res
      .status(500)
      .json({ message: "Server error fetching disaster details" });
  }
};

// -------------------------------------------------------------------------- 4. Update Disaster Status (assigned OFFICER or ADMIN only) ------------------------------------------------------------------
const updateDisasterStatus = async (req, res) => {
  try {
    const disasterId = Number(req.params.id);
    if (!Number.isInteger(disasterId) || disasterId <= 0) {
      return res.status(400).json({ message: "Invalid disaster ID" });
    }

    const { new_status, remarks } = req.body || {};
    const normalizedStatus = String(new_status || "")
      .trim()
      .toUpperCase();
    const cleanedRemarks = String(remarks || "").trim() || null;
    const updated_by = req.user.user_id;

    if (!VALID_STATUSES.includes(normalizedStatus)) {
      return res.status(400).json({ message: "Invalid status value" });
    }

    const [existing] = await pool.query(
      "SELECT current_status, assigned_officer_id FROM disasters WHERE disaster_id = ?",
      [disasterId],
    );
    if (existing.length === 0) {
      return res.status(404).json({ message: "Disaster not found" });
    }

    const isAssignedOfficer =
      existing[0].assigned_officer_id !== null &&
      existing[0].assigned_officer_id !== undefined &&
      Number(existing[0].assigned_officer_id) === Number(req.user.user_id);

    if (req.user.role !== "ADMIN" && !isAssignedOfficer) {
      return res.status(403).json({
        message:
          "Only the assigned officer or an admin can update this incident",
      });
    }

    const old_status = existing[0].current_status;

    await pool.query(
      "UPDATE disasters SET current_status = ? WHERE disaster_id = ?",
      [normalizedStatus, disasterId],
    );

    await pool.query(
      `INSERT INTO status_logs (disaster_id, updated_by, old_status, new_status, remarks)
       VALUES (?, ?, ?, ?, ?)`,
      [disasterId, updated_by, old_status, normalizedStatus, cleanedRemarks],
    );

    return res.status(200).json({
      message: `Disaster status updated from ${old_status} to ${normalizedStatus}`,
      old_status,
      new_status: normalizedStatus,
    });
  } catch (error) {
    console.error("Update Status Error:", error);
    return res
      .status(500)
      .json({ message: "Server error updating disaster status" });
  }
};

// -------------------------------------------------------------------------- 5. Manually Assign / Reassign a Disaster to 1 Officer (ADMIN only) ------------------------------------------------------------------
const assignOfficer = async (req, res) => {
  try {
    const disasterId = Number(req.params.id);
    const { officer_id, remarks: rawRemarks } = req.body || {};
    const officerId = Number(officer_id);
    const remarks = String(rawRemarks || "").trim();

    if (!Number.isInteger(disasterId) || disasterId <= 0) {
      return res.status(400).json({ message: "Invalid disaster ID" });
    }
    if (!Number.isInteger(officerId) || officerId <= 0) {
      return res.status(400).json({ message: "Valid officer_id is required" });
    }

    const [disasterRows] = await pool.query(
      "SELECT current_status FROM disasters WHERE disaster_id = ?",
      [disasterId],
    );
    if (disasterRows.length === 0) {
      return res.status(404).json({ message: "Disaster not found" });
    }

    const [officerRows] = await pool.query(
      `SELECT u.user_id, u.full_name, u.agency_id, a.agency_name, a.agency_type
       FROM users u
       LEFT JOIN agencies a ON u.agency_id = a.agency_id
       WHERE u.user_id = ? AND u.role = 'OFFICER'`,
      [officerId],
    );
    if (officerRows.length === 0) {
      return res.status(404).json({ message: "Officer account not found" });
    }

    const officer = officerRows[0];
    const currentStatus = disasterRows[0].current_status;

    await pool.query(
      "UPDATE disasters SET assigned_officer_id = ? WHERE disaster_id = ?",
      [officerId, disasterId],
    );

    const logNote = `Assigned to ${officer.full_name}${officer.agency_name ? ` (${officer.agency_name})` : ""}${remarks ? ` - ${remarks}` : ""}`;

    await pool.query(
      `INSERT INTO status_logs (disaster_id, updated_by, old_status, new_status, remarks)
       VALUES (?, ?, ?, ?, ?)`,
      [disasterId, req.user.user_id, currentStatus, currentStatus, logNote],
    );

    return res.status(200).json({
      message: logNote,
      disaster_id: disasterId,
      assigned_officer_id: officer.user_id,
      assigned_officer_name: officer.full_name,
      assigned_agency_id: officer.agency_id,
      assigned_agency_name: officer.agency_name,
      assigned_agency_type: officer.agency_type,
    });
  } catch (error) {
    console.error("Assign Officer Error:", error);
    return res.status(500).json({ message: "Server error assigning officer" });
  }
};

module.exports = {
  reportDisaster,
  getAllDisasters,
  getDisasterById,
  updateDisasterStatus,
  assignOfficer,
};
