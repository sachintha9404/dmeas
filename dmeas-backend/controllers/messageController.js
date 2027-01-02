const pool = require("../config/db");

const resolveUserAgencyId = async (user) => {
  if (user.agency_id !== undefined) {
    return user.agency_id || null;
  }
  const [uRows] = await pool.query(
    "SELECT agency_id FROM users WHERE user_id = ?",
    [user.user_id],
  );
  return uRows[0]?.agency_id ?? null;
};

const checkMessageAccess = async (disasterId, user) => {
  const [disasterRows] = await pool.query(
    "SELECT assigned_officer_id FROM disasters WHERE disaster_id = ?",
    [disasterId],
  );
  if (disasterRows.length === 0) {
    return { exists: false, allowed: false, userAgencyId: null };
  }

  const userAgencyId = await resolveUserAgencyId(user);

  if (user.role === "ADMIN") {
    return { exists: true, allowed: true, userAgencyId };
  }

  const isAssignedOfficer =
    disasterRows[0].assigned_officer_id !== null &&
    disasterRows[0].assigned_officer_id !== undefined &&
    Number(disasterRows[0].assigned_officer_id) === Number(user.user_id);

  if (isAssignedOfficer) {
    return { exists: true, allowed: true, userAgencyId };
  }

  if (userAgencyId) {
    const [dispatchRows] = await pool.query(
      "SELECT dispatch_id FROM dispatches WHERE disaster_id = ? AND agency_id = ? LIMIT 1",
      [disasterId, userAgencyId],
    );
    if (dispatchRows.length > 0) {
      return { exists: true, allowed: true, userAgencyId };
    }
  }

  return { exists: true, allowed: false, userAgencyId };
};

// -------------------------------------------------------------------------- 1. Send a Coordination Message (assigned officer, dispatched agency officer or admin) --------------------------------------------------------------------------
const sendMessage = async (req, res) => {
  try {
    const { disaster_id, agency_id, message_text } = req.body || {};
    const disasterId = Number(disaster_id);
    const cleanedText = String(message_text || "").trim();
    const sender_id = req.user.user_id;

    if (!Number.isInteger(disasterId) || disasterId <= 0 || !cleanedText) {
      return res.status(400).json({
        message: "Please provide a valid disaster_id and message_text",
      });
    }

    const access = await checkMessageAccess(disasterId, req.user);
    if (!access.exists) {
      return res.status(404).json({ message: "Disaster not found" });
    }
    if (!access.allowed) {
      return res.status(403).json({
        message:
          "Only the assigned officer, a dispatched agency officer, or an admin can message on this incident",
      });
    }

    // Only ADMIN may attribute a message to a different agency; non-admins are locked to their own
    let effectiveAgencyId = access.userAgencyId || null;
    if (
      req.user.role === "ADMIN" &&
      agency_id !== undefined &&
      agency_id !== null &&
      agency_id !== ""
    ) {
      const parsedAgencyId = Number(agency_id);
      if (!Number.isInteger(parsedAgencyId) || parsedAgencyId <= 0) {
        return res.status(400).json({ message: "Invalid agency_id" });
      }
      const [agencyRows] = await pool.query(
        "SELECT agency_id FROM agencies WHERE agency_id = ?",
        [parsedAgencyId],
      );
      if (agencyRows.length === 0) {
        return res.status(404).json({ message: "Agency not found" });
      }
      effectiveAgencyId = parsedAgencyId;
    }

    const [result] = await pool.query(
      `INSERT INTO messages (disaster_id, sender_id, agency_id, message_text)
       VALUES (?, ?, ?, ?)`,
      [disasterId, sender_id, effectiveAgencyId, cleanedText],
    );

    return res.status(201).json({
      message: "Coordination message sent",
      message_id: result.insertId,
    });
  } catch (error) {
    console.error("Send Message Error:", error);
    return res.status(500).json({ message: "Server error sending message" });
  }
};

// -------------------------------------------------------------------------- 2. Get All Messages for a Specific Disaster --------------------------------------------------------------------------
const getMessagesByDisaster = async (req, res) => {
  try {
    const disasterId = Number(req.params.disasterId);
    if (!Number.isInteger(disasterId) || disasterId <= 0) {
      return res.status(400).json({ message: "Invalid disaster ID" });
    }

    const access = await checkMessageAccess(disasterId, req.user);
    if (!access.exists) {
      return res.status(404).json({ message: "Disaster not found" });
    }
    if (!access.allowed) {
      return res.status(403).json({
        message: "You do not have access to messages for this incident",
      });
    }

    const [messages] = await pool.query(
      `SELECT m.message_id, m.disaster_id, m.message_text, m.sent_at,
              u.user_id AS sender_id, u.full_name AS sender_name, u.role AS sender_role,
              a.agency_name
       FROM messages m
       JOIN users u ON m.sender_id = u.user_id
       LEFT JOIN agencies a ON m.agency_id = a.agency_id
       WHERE m.disaster_id = ?
       ORDER BY m.sent_at ASC`,
      [disasterId],
    );

    return res.status(200).json(messages);
  } catch (error) {
    console.error("Get Messages Error:", error);
    return res.status(500).json({ message: "Server error fetching messages" });
  }
};

module.exports = { sendMessage, getMessagesByDisaster };
