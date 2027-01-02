const pool = require("../config/db");

const VALID_STATUSES = [
  "REPORTED",
  "UNDER_INVESTIGATION",
  "DISPATCHED",
  "AREA_EVACUATED",
  "UNDER_CONTROL",
  "CLOSED",
];

// ------ POST /api/dispatches ------
const createDispatch = async (req, res) => {
  try {
    const { disaster_id, agency_id, notes, team_notes } = req.body;
    const assigned_by = req.user.user_id;
    const dispatchNotes = String(notes ?? team_notes ?? "").trim();

    if (!disaster_id || !agency_id) {
      return res
        .status(400)
        .json({ message: "disaster_id and agency_id are required" });
    }

    const [existing] = await pool.query(
      "SELECT current_status, assigned_officer_id FROM disasters WHERE disaster_id = ?",
      [disaster_id],
    );
    if (existing.length === 0) {
      return res
        .status(404)
        .json({ message: `Disaster #${disaster_id} not found` });
    }

    if (
      req.user.role !== "ADMIN" &&
      Number(existing[0].assigned_officer_id) !== Number(req.user.user_id)
    ) {
      return res.status(403).json({
        message: "Only the assigned officer or an admin can dispatch agencies",
      });
    }

    const [agencyRows] = await pool.query(
      "SELECT agency_id, agency_name FROM agencies WHERE agency_id = ?",
      [agency_id],
    );
    if (agencyRows.length === 0) {
      return res.status(404).json({ message: "Agency not found" });
    }

    const oldStatus = existing[0].current_status;

    await pool.query(
      "INSERT INTO dispatches (disaster_id, agency_id, assigned_by, team_notes) VALUES (?, ?, ?, ?)",
      [disaster_id, agency_id, assigned_by, dispatchNotes || "Unit dispatched"],
    );

    await pool.query(
      "UPDATE disasters SET current_status = 'DISPATCHED' WHERE disaster_id = ?",
      [disaster_id],
    );

    await pool.query(
      "INSERT INTO status_logs (disaster_id, updated_by, old_status, new_status, remarks) VALUES (?, ?, ?, 'DISPATCHED', ?)",
      [
        disaster_id,
        assigned_by,
        oldStatus,
        dispatchNotes || `${agencyRows[0].agency_name} dispatched`,
      ],
    );

    return res.status(201).json({
      message: "Agency unit dispatched & status updated to DISPATCHED",
    });
  } catch (error) {
    console.error("Dispatch Error:", error);
    return res
      .status(500)
      .json({ message: error.sqlMessage || "Error dispatching agency" });
  }
};

// ------ PATCH/PUT /api/dispatches/:id/status ------
const updateDisasterStatus = async (req, res) => {
  try {
    const disasterId = req.params.id;
    const nextStatus = req.body.new_status || req.body.status;
    const updatedBy = req.user.user_id;

    if (!nextStatus || !VALID_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ message: "Valid new_status is required" });
    }

    const [existing] = await pool.query(
      "SELECT current_status, assigned_officer_id FROM disasters WHERE disaster_id = ?",
      [disasterId],
    );
    if (existing.length === 0) {
      return res
        .status(404)
        .json({ message: `Disaster #${disasterId} not found` });
    }

    if (
      req.user.role !== "ADMIN" &&
      Number(existing[0].assigned_officer_id) !== Number(req.user.user_id)
    ) {
      return res.status(403).json({
        message: "Only the assigned officer or an admin can update this status",
      });
    }

    const oldStatus = existing[0].current_status;

    await pool.query(
      "UPDATE disasters SET current_status = ? WHERE disaster_id = ?",
      [nextStatus, disasterId],
    );

    await pool.query(
      "INSERT INTO status_logs (disaster_id, updated_by, old_status, new_status, remarks) VALUES (?, ?, ?, ?, ?)",
      [
        disasterId,
        updatedBy,
        oldStatus,
        nextStatus,
        `Status updated to ${nextStatus}`,
      ],
    );

    return res.status(200).json({ message: `Status updated to ${nextStatus}` });
  } catch (error) {
    console.error("Status Update Error:", error);
    return res
      .status(500)
      .json({ message: error.sqlMessage || "Error updating status" });
  }
};

module.exports = { createDispatch, updateDisasterStatus };
