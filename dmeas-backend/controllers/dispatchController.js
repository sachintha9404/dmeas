const pool = require("../config/db");

// -------------------------------------------------------------------------- POST /api/dispatches --------------------------------------------------------------------------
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
      `SELECT current_status FROM disasters WHERE disaster_id = ?`,
      [disaster_id],
    );

    if (existing.length === 0) {
      return res
        .status(404)
        .json({ message: `Disaster #${disaster_id} not found` });
    }

    const oldStatus = existing[0].current_status;

    await pool.query(
      `INSERT INTO dispatches (disaster_id, agency_id, assigned_by, team_notes) VALUES (?, ?, ?, ?)`,
      [disaster_id, agency_id, assigned_by, dispatchNotes || "Unit dispatched"],
    );

    // -------------------------------------------------------------------------- Automatically move disaster status to DISPATCHED --------------------------------------------------------------------------
    await pool.query(
      `UPDATE disasters SET current_status = 'DISPATCHED' WHERE disaster_id = ?`,
      [disaster_id],
    );

    await pool.query(
      `INSERT INTO status_logs (disaster_id, updated_by, old_status, new_status, remarks) VALUES (?, ?, ?, 'DISPATCHED', ?)`,
      [
        disaster_id,
        assigned_by,
        oldStatus,
        dispatchNotes || "Response agency dispatched",
      ],
    );

    res.status(201).json({
      message: "Agency unit dispatched & status updated to DISPATCHED",
    });
  } catch (error) {
    console.error("Dispatch Error:", error);
    res
      .status(500)
      .json({ message: error.sqlMessage || "Error dispatching agency" });
  }
};

// -------------------------------------------------------------------------- PATCH /api/dispatches/:id/status --------------------------------------------------------------------------
const updateDisasterStatus = async (req, res) => {
  try {
    const disasterId = req.params.id;
    const nextStatus = req.body.new_status || req.body.status;
    const updatedBy = req.user.user_id;

    if (!nextStatus) {
      return res.status(400).json({ message: "new_status is required" });
    }

    const [existing] = await pool.query(
      `SELECT current_status FROM disasters WHERE disaster_id = ?`,
      [disasterId],
    );

    if (existing.length === 0) {
      return res
        .status(404)
        .json({ message: `Disaster #${disasterId} not found` });
    }

    const oldStatus = existing[0].current_status;

    await pool.query(
      `UPDATE disasters SET current_status = ? WHERE disaster_id = ?`,
      [nextStatus, disasterId],
    );

    await pool.query(
      `INSERT INTO status_logs (disaster_id, updated_by, old_status, new_status, remarks) VALUES (?, ?, ?, ?, ?)`,
      [
        disasterId,
        updatedBy,
        oldStatus,
        nextStatus,
        `Status updated to ${nextStatus}`,
      ],
    );

    res.status(200).json({ message: `Status updated to ${nextStatus}` });
  } catch (error) {
    console.error("Status Update Error:", error);
    res
      .status(500)
      .json({ message: error.sqlMessage || "Error updating status" });
  }
};

module.exports = { createDispatch, updateDisasterStatus };
