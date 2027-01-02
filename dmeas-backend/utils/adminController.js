const bcrypt = require("bcryptjs");
const pool = require("../config/db");

// ------ GET /api/admin/agencies — list all departments + officer counts ------
const getAgencies = async (_req, res) => {
  try {
    const [agencies] = await pool.query(
      `SELECT a.agency_id, a.agency_name, a.agency_type, a.contact_hotline, a.district,
              COUNT(u.user_id) AS officer_count
       FROM agencies a
       LEFT JOIN users u
         ON u.agency_id = a.agency_id
        AND u.role = 'OFFICER'
       GROUP BY a.agency_id, a.agency_name, a.agency_type, a.contact_hotline, a.district
       ORDER BY a.agency_id ASC`,
    );
    return res.status(200).json(agencies);
  } catch (error) {
    console.error("Get Agencies Error:", error);
    return res.status(500).json({ message: "Server error fetching agencies" });
  }
};

// ------ GET /api/admin/officers — list all officers with department and active workload ------
const getOfficers = async (_req, res) => {
  try {
    const [officers] = await pool.query(
      `SELECT u.user_id, u.full_name, u.email, u.phone_number, u.district,
              u.agency_id, a.agency_name, a.agency_type,
              COUNT(d.disaster_id) AS active_cases
       FROM users u
       LEFT JOIN agencies a ON u.agency_id = a.agency_id
       LEFT JOIN disasters d
         ON d.assigned_officer_id = u.user_id
        AND d.current_status <> 'CLOSED'
       WHERE u.role = 'OFFICER'
       GROUP BY u.user_id, u.full_name, u.email, u.phone_number, u.district,
                u.agency_id, a.agency_name, a.agency_type
       ORDER BY a.agency_type ASC, u.user_id ASC`,
    );
    return res.status(200).json(officers);
  } catch (error) {
    console.error("Get Officers Error:", error);
    return res.status(500).json({ message: "Server error fetching officers" });
  }
};

// ------ POST /api/admin/officers — ADMIN-only officer registration linked to a department ------
const createOfficer = async (req, res) => {
  try {
    const { full_name, email, password, phone_number, district, agency_id } =
      req.body;

    if (!full_name || !email || !password || !phone_number || !agency_id) {
      return res.status(400).json({
        message:
          "full_name, email, password, phone_number, and agency_id are required",
      });
    }

    const agencyId = Number(agency_id);
    if (!Number.isInteger(agencyId) || agencyId <= 0) {
      return res.status(400).json({ message: "Invalid agency_id" });
    }

    const [agencyRows] = await pool.query(
      "SELECT agency_id, agency_name, agency_type, district FROM agencies WHERE agency_id = ?",
      [agencyId],
    );
    if (agencyRows.length === 0) {
      return res.status(404).json({ message: "Selected department not found" });
    }

    const [existingUsers] = await pool.query(
      "SELECT user_id FROM users WHERE email = ?",
      [email],
    );
    if (existingUsers.length > 0) {
      return res.status(409).json({ message: "Email is already registered" });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    const [result] = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, phone_number, role, district, agency_id)
       VALUES (?, ?, ?, ?, 'OFFICER', ?, ?)`,
      [
        full_name.trim(),
        email.trim(),
        password_hash,
        phone_number.trim(),
        district || agencyRows[0].district || null,
        agencyId,
      ],
    );

    return res.status(201).json({
      message: "Department officer registered successfully",
      officer: {
        user_id: result.insertId,
        full_name: full_name.trim(),
        email: email.trim(),
        role: "OFFICER",
        district: district || agencyRows[0].district || null,
        agency_id: agencyId,
        agency_name: agencyRows[0].agency_name,
        agency_type: agencyRows[0].agency_type,
      },
    });
  } catch (error) {
    console.error("Create Officer Error:", error);
    return res
      .status(500)
      .json({ message: "Server error registering officer" });
  }
};

module.exports = { getAgencies, getOfficers, createOfficer };
