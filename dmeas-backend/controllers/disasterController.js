const pool = require("../config/db");

// -------------------------------------------------------------------------- 1. Report a New Disaster (Civilians & Officers) --------------------------------------------------------------------------
const reportDisaster = async (req, res) => {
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
    } = req.body;
    const reported_by = req.user.user_id; // ------ From JWT token ------

    if (
      !title ||
      !category ||
      !severity ||
      !location_name ||
      !latitude ||
      !longitude
    ) {
      return res
        .status(400)
        .json({ message: "Please fill in all required disaster fields" });
    }

    // ------ If a file was uploaded via Multer, store its relative path ------
    const media_url = req.file ? `/uploads/${req.file.filename}` : null;

    // ------ Insert disaster into MySQL ------
    const [result] = await pool.query(
      `INSERT INTO disasters 
            (reported_by, title, category, severity, description, location_name, latitude, longitude, weather_snapshot, media_url) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        reported_by,
        title,
        category,
        severity,
        description || null,
        location_name,
        latitude,
        longitude,
        weather_snapshot || null,
        media_url,
      ],
    );

    const disasterId = result.insertId;

    // ------ Also record the initial 'REPORTED' status in status_logs ------
    await pool.query(
      `INSERT INTO status_logs (disaster_id, updated_by, old_status, new_status, remarks) 
             VALUES (?, ?, NULL, 'REPORTED', 'Initial disaster report submitted')`,
      [disasterId, reported_by],
    );

    res.status(201).json({
      message: "Disaster reported successfully",
      disaster_id: disasterId,
      media_url,
    });
  } catch (error) {
    console.error("Report Disaster Error:", error);
    res.status(500).json({ message: "Server error while reporting disaster" });
  }
};

// -------------------------------------------------------------------------- 2. Get All Disasters (Optional filter by status or category) --------------------------------------------------------------------------
const getAllDisasters = async (req, res) => {
  try {
    const { status, category } = req.query;
    let query = `
            SELECT d.*, u.full_name AS reporter_name, u.phone_number AS reporter_phone 
            FROM disasters d
            JOIN users u ON d.reported_by = u.user_id
            WHERE 1=1
        `;
    const params = [];

    if (status) {
      query += " AND d.current_status = ?";
      params.push(status);
    }
    if (category) {
      query += " AND d.category = ?";
      params.push(category);
    }

    query += " ORDER BY d.reported_at DESC";

    const [disasters] = await pool.query(query, params);
    res.status(200).json(disasters);
  } catch (error) {
    console.error("Get Disasters Error:", error);
    res.status(500).json({ message: "Server error fetching disasters" });
  }
};

// -------------------------------------------------------------------------- 3. Get Single Disaster Details + Status History Timeline --------------------------------------------------------------------------
const getDisasterById = async (req, res) => {
  try {
    const { id } = req.params;

    const [disasters] = await pool.query(
      `SELECT d.*, u.full_name AS reporter_name 
             FROM disasters d 
             JOIN users u ON d.reported_by = u.user_id 
             WHERE d.disaster_id = ?`,
      [id],
    );

    if (disasters.length === 0) {
      return res.status(404).json({ message: "Disaster not found" });
    }

    // ------  Fetch status timeline logs ------
    const [logs] = await pool.query(
      `SELECT sl.*, u.full_name AS updated_by_name, u.role 
             FROM status_logs sl 
             JOIN users u ON sl.updated_by = u.user_id 
             WHERE sl.disaster_id = ? 
             ORDER BY sl.updated_at ASC`,
      [id],
    );

    res.status(200).json({
      disaster: disasters[0],
      status_history: logs,
    });
  } catch (error) {
    console.error("Get Disaster By ID Error:", error);
    res.status(500).json({ message: "Server error fetching disaster details" });
  }
};

// -------------------------------------------------------------------------- 4. Update Live Disaster Status (Authorized Officers/Responders/Admins Only) --------------------------------------------------------------------------
const updateDisasterStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { new_status, remarks } = req.body;
    const updated_by = req.user.user_id;

    const validStatuses = [
      "REPORTED",
      "UNDER_INVESTIGATION",
      "DISPATCHED",
      "AREA_EVACUATED",
      "UNDER_CONTROL",
      "CLOSED",
    ];
    if (!validStatuses.includes(new_status)) {
      return res.status(400).json({ message: "Invalid status value" });
    }

    // ------ Check current status first ------
    const [existing] = await pool.query(
      "SELECT current_status FROM disasters WHERE disaster_id = ?",
      [id],
    );
    if (existing.length === 0) {
      return res.status(404).json({ message: "Disaster not found" });
    }

    const old_status = existing[0].current_status;

    // ------ Update main disasters table ------
    await pool.query(
      "UPDATE disasters SET current_status = ? WHERE disaster_id = ?",
      [new_status, id],
    );

    // ------ Insert audit entry into status_logs ------
    await pool.query(
      `INSERT INTO status_logs (disaster_id, updated_by, old_status, new_status, remarks) 
             VALUES (?, ?, ?, ?, ?)`,
      [id, updated_by, old_status, new_status, remarks || null],
    );

    res.status(200).json({
      message: `Disaster status updated from ${old_status} to ${new_status}`,
      old_status,
      new_status,
    });
  } catch (error) {
    console.error("Update Status Error:", error);
    res.status(500).json({ message: "Server error updating disaster status" });
  }
};

module.exports = {
  reportDisaster,
  getAllDisasters,
  getDisasterById,
  updateDisasterStatus,
};
