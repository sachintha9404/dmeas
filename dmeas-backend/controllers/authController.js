const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../config/db");
require("dotenv").config();

const hasCoord = (value) =>
  value !== undefined && value !== null && value !== "";

// -------------------------------------------------------------------------- 1. Register a New User --------------------------------------------------------------------------
const register = async (req, res) => {
  try {
    const {
      full_name,
      email,
      password,
      phone_number,
      district,
      latitude,
      longitude,
    } = req.body || {};

    const normalizedName = String(full_name || "").trim();
    const normalizedEmail = String(email || "")
      .trim()
      .toLowerCase();
    const normalizedPhone = String(phone_number || "").trim();
    const normalizedDistrict = district
      ? String(district).trim() || null
      : null;

    // ------ Basic validation ------
    if (
      !normalizedName ||
      !normalizedEmail ||
      typeof password !== "string" ||
      !password ||
      !normalizedPhone
    ) {
      return res
        .status(400)
        .json({ message: "Please provide all required fields" });
    }

    // ------ Check if email already exists in database ------
    const [existingUsers] = await pool.query(
      "SELECT user_id FROM users WHERE email = ?",
      [normalizedEmail],
    );
    if (existingUsers.length > 0) {
      return res.status(409).json({ message: "Email is already registered" });
    }

    // ------ Encrypt (hash) the password before saving ------
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    // ------ Always assign CIVILIAN role on public registration ------
    const userRole = "CIVILIAN";
    const [result] = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, phone_number, role, district, latitude, longitude)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        normalizedName,
        normalizedEmail,
        password_hash,
        normalizedPhone,
        userRole,
        normalizedDistrict,
        hasCoord(latitude) ? latitude : null,
        hasCoord(longitude) ? longitude : null,
      ],
    );

    return res.status(201).json({
      message: "User registered successfully",
      user_id: result.insertId,
    });
  } catch (error) {
    if (error && error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "Email is already registered" });
    }
    console.error("Register Error:", error);
    return res
      .status(500)
      .json({ message: "Server error during registration" });
  }
};

// -------------------------------------------------------------------------- 2. Login Existing User --------------------------------------------------------------------------
const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const normalizedEmail = String(email || "")
      .trim()
      .toLowerCase();

    if (!normalizedEmail || typeof password !== "string" || !password) {
      return res
        .status(400)
        .json({ message: "Please provide email and password" });
    }

    if (!process.env.JWT_SECRET) {
      console.error("JWT_SECRET is not configured");
      return res
        .status(500)
        .json({ message: "Server authentication misconfigured" });
    }

    // ------ Find user by email (include department details if linked) ------
    const [users] = await pool.query(
      `SELECT u.*, a.agency_name, a.agency_type
       FROM users u
       LEFT JOIN agencies a ON u.agency_id = a.agency_id
       WHERE u.email = ?`,
      [normalizedEmail],
    );
    if (users.length === 0) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    const user = users[0];

    // ------ Compare entered password with hashed password in database ------
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    // ------ Create JWT token valid for 1 day ------
    const token = jwt.sign(
      {
        user_id: user.user_id,
        email: user.email,
        role: user.role,
        agency_id: user.agency_id || null,
        agency_type: user.agency_type || null,
      },
      process.env.JWT_SECRET,
      { expiresIn: "1d" },
    );

    return res.status(200).json({
      message: "Login successful",
      token,
      user: {
        user_id: user.user_id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        district: user.district,
        agency_id: user.agency_id || null,
        agency_name: user.agency_name || null,
        agency_type: user.agency_type || null,
      },
    });
  } catch (error) {
    console.error("Login Error:", error);
    return res.status(500).json({ message: "Server error during login" });
  }
};

// -------------------------------------------------------------------------- 3. Get Logged-in User Profile --------------------------------------------------------------------------
const getProfile = async (req, res) => {
  try {
    const [users] = await pool.query(
      `SELECT u.user_id, u.full_name, u.email, u.phone_number, u.role, u.district,
              u.agency_id, a.agency_name, a.agency_type,
              u.latitude, u.longitude, u.created_at
       FROM users u
       LEFT JOIN agencies a ON u.agency_id = a.agency_id
       WHERE u.user_id = ?`,
      [req.user.user_id],
    );

    if (users.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json(users[0]);
  } catch (error) {
    console.error("Profile Error:", error);
    return res.status(500).json({ message: "Server error fetching profile" });
  }
};

module.exports = { register, login, getProfile };
