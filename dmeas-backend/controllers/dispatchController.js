const pool = require("../config/db");

const VALID_STATUSES = [
  "REPORTED",
  "UNDER_INVESTIGATION",
  "DISPATCHED",
  "AREA_EVACUATED",
  "UNDER_CONTROL",
  "CLOSED",
];

const isAssignedToUser = (assignedOfficerId, userId) =>
  assignedOfficerId !== null &&
  assignedOfficerId !== undefined &&
  Number(assignedOfficerId) === Number(userId);

// ------ POST /api/dispatches ------
const createDispatch = async (req, res) => {
  const { disaster_id, agency_id, notes, team_notes } = req.body || {};
  const disasterId = Number(disaster_id);
  const agencyId = Number(agency_id);
  const assigned_by = req.user.user_id;
  const dispatchNotes = String(notes ?? team_notes ?? "").trim();

  if (
    !Number.isInteger(disasterId) ||
    disasterId <= 0 ||
    !Number.isInteger(agencyId) ||
    agencyId <= 0
  ) {
    return res
      .status(400)
      .json({ message: "Valid disaster_id and agency_id are required" });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [existing] = await conn.query(
      "SELECT current_status, assigned_officer_id FROM disasters WHERE disaster_id = ? FOR UPDATE",
      [disasterId],
    );
    if (existing.length === 0) {
      await conn.rollback();
      return res
        .status(404)
        .json({ message: `Disaster #${disasterId} not found` });
    }

    if (
      req.user.role !== "ADMIN" &&
      !isAssignedToUser(existing[0].assigned_officer_id, req.user.user_id)
    ) {
      await conn.rollback();
      return res.status(403).json({
        message: "Only the assigned officer or an admin can dispatch agencies",
      });
    }

    const [agencyRows] = await conn.query(
      "SELECT agency_id, agency_name FROM agencies WHERE agency_id = ?",
      [agencyId],
    );
    if (agencyRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: "Agency not found" });
    }

    const oldStatus = existing[0].current_status;

    await conn.query(
      "INSERT INTO dispatches (disaster_id, agency_id, assigned_by, team_notes) VALUES (?, ?, ?, ?)",
      [disasterId, agencyId, assigned_by, dispatchNotes || "Unit dispatched"],
    );

    await conn.query(
      "UPDATE disasters SET current_status = 'DISPATCHED' WHERE disaster_id = ?",
      [disasterId],
    );

    await conn.query(
      "INSERT INTO status_logs (disaster_id, updated_by, old_status, new_status, remarks) VALUES (?, ?, ?, 'DISPATCHED', ?)",
      [
        disasterId,
        assigned_by,
        oldStatus,
        dispatchNotes || `${agencyRows[0].agency_name} dispatched`,
      ],
    );

    await conn.commit();
    return res.status(201).json({
      message: "Agency unit dispatched & status updated to DISPATCHED",
    });
  } catch (error) {
    if (conn) {
      await conn.rollback().catch(() => {});
    }
    console.error("Dispatch Error:", error);
    return res.status(500).json({ message: "Server error dispatching agency" });
  } finally {
    if (conn) conn.release();
  }
};

// ------ PATCH/PUT /api/dispatches/:id/status ------
const updateDisasterStatus = async (req, res) => {
  const disasterId = Number(req.params.id);
  const body = req.body || {};
  const nextStatus = String(body.new_status ?? body.status ?? "")
    .trim()
    .toUpperCase();
  const updatedBy = req.user.user_id;

  if (!Number.isInteger(disasterId) || disasterId <= 0) {
    return res.status(400).json({ message: "Invalid disaster ID" });
  }
  if (!VALID_STATUSES.includes(nextStatus)) {
    return res.status(400).json({ message: "Valid new_status is required" });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [existing] = await conn.query(
      "SELECT current_status, assigned_officer_id FROM disasters WHERE disaster_id = ? FOR UPDATE",
      [disasterId],
    );
    if (existing.length === 0) {
      await conn.rollback();
      return res
        .status(404)
        .json({ message: `Disaster #${disasterId} not found` });
    }

    if (
      req.user.role !== "ADMIN" &&
      !isAssignedToUser(existing[0].assigned_officer_id, req.user.user_id)
    ) {
      await conn.rollback();
      return res.status(403).json({
        message: "Only the assigned officer or an admin can update this status",
      });
    }

    const oldStatus = existing[0].current_status;

    await conn.query(
      "UPDATE disasters SET current_status = ? WHERE disaster_id = ?",
      [nextStatus, disasterId],
    );

    await conn.query(
      "INSERT INTO status_logs (disaster_id, updated_by, old_status, new_status, remarks) VALUES (?, ?, ?, ?, ?)",
      [
        disasterId,
        updatedBy,
        oldStatus,
        nextStatus,
        `Status updated to ${nextStatus}`,
      ],
    );

    await conn.commit();
    return res.status(200).json({ message: `Status updated to ${nextStatus}` });
  } catch (error) {
    if (conn) {
      await conn.rollback().catch(() => {});
    }
    console.error("Status Update Error:", error);
    return res.status(500).json({ message: "Server error updating status" });
  } finally {
    if (conn) conn.release();
  }
};

module.exports = { createDispatch, updateDisasterStatus };
