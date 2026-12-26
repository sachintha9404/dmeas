const pool = require("../config/db");

// -------------------------------------------------------------------------- POST /api/dispatches --------------------------------------------------------------------------
const createDispatch = async (req, res) => {
  try {
    const { disaster_id, agency_id, notes } = req.body;
    const dispatched_by = req.user.user_id;

    if (!disaster_id || !agency_id) {
      return res
        .status(400)
        .json({ message: "disaster_id and agency_id are required" });
    }

    await pool.query(
      `INSERT INTO dispatches (disaster_id, agency_id, dispatched_by, notes) VALUES (?, ?, ?, ?)`,
      [disaster_id, agency_id, dispatched_by, notes || "Unit dispatched"],
    );

    // -------------------------------------------------------------------------- Automatically move disaster status to DISPATCHED --------------------------------------------------------------------------
    await pool.query(
      `UPDATE disasters SET current_status = 'DISPATCHED' WHERE disaster_id = ?`,
      [disaster_id],
    );

    await pool.query(
      `INSERT INTO status_logs (disaster_id, changed_by, new_status, remarks) VALUES (?, ?, 'DISPATCHED', ?)`,
      [disaster_id, dispatched_by, notes || "Response agency dispatched"],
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
    const changedBy = req.user.user_id;

    if (!nextStatus) {
      return res.status(400).json({ message: "new_status is required" });
    }

    const [result] = await pool.query(
      `UPDATE disasters SET current_status = ? WHERE disaster_id = ?`,
      [nextStatus, disasterId],
    );

    if (result.affectedRows === 0) {
      return res
        .status(404)
        .json({ message: `Disaster #${disasterId} not found` });
    }

    await pool.query(
      `INSERT INTO status_logs (disaster_id, changed_by, new_status, remarks) VALUES (?, ?, ?, ?)`,
      [disasterId, changedBy, nextStatus, `Status updated to ${nextStatus}`],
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
