const pool = require("../config/db");

// -------------------------------------------------------------------------- 1. Send a Coordination Message on a Disaster Thread (Officers, Responders, Admins) --------------------------------------------------------------------------
const sendMessage = async (req, res) => {
  try {
    const { disaster_id, agency_id, message_text } = req.body;
    const sender_id = req.user.user_id;

    if (!disaster_id || !message_text) {
      return res
        .status(400)
        .json({ message: "Please provide disaster_id and message_text" });
    }

    const [result] = await pool.query(
      `INSERT INTO messages (disaster_id, sender_id, agency_id, message_text) 
             VALUES (?, ?, ?, ?)`,
      [disaster_id, sender_id, agency_id || null, message_text],
    );

    res.status(201).json({
      message: "Coordination message sent",
      message_id: result.insertId,
    });
  } catch (error) {
    console.error("Send Message Error:", error);
    res.status(500).json({ message: "Server error sending message" });
  }
};

// -------------------------------------------------------------------------- 2. Get All Messages for a Specific Disaster (Chronological Chat Feed) --------------------------------------------------------------------------
const getMessagesByDisaster = async (req, res) => {
  try {
    const { disasterId } = req.params;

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

    res.status(200).json(messages);
  } catch (error) {
    console.error("Get Messages Error:", error);
    res.status(500).json({ message: "Server error fetching messages" });
  }
};

module.exports = { sendMessage, getMessagesByDisaster };
