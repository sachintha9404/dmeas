const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../config/db");
require("dotenv").config();

// -------------------------------------------------------------------------- 1. Register a New User --------------------------------------------------------------------------
const register = async (req, res) => {
  try {
    const {
      full_name,
      email,
      password,
      phone_number,
      role,
      district,
      latitude,
      longitude,
    } = req.body;

    // ------ Basic validation ------
    if (!full_name || !email || !password || !phone_number) {
      return res
        .status(400)
        .json({ message: "Please provide all required fields" });
    }

    // ------ Check if email already exists in database ------
    const [existingUsers] = await pool.query(
      "SELECT user_id FROM users WHERE email = ?",
      [email],
    );
    if (existingUsers.length > 0) {
      return res.status(409).json({ message: "Email is already registered" });
    }

    // ------ Encrypt (hash) the password before saving ------
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    // ------ Insert user into MySQL ------
    const userRole = role || "CIVILIAN"; // ------ Default to CIVILIAN if not specified ------
    const [result] = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, phone_number, role, district, latitude, longitude) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        full_name,
        email,
        password_hash,
        phone_number,
        userRole,
        district || null,
        latitude || null,
        longitude || null,
      ],
    );

    res.status(201).json({
      message: "User registered successfully",
      user_id: result.insertId,
    });
  } catch (error) {
    console.error("Register Error:", error);
    res.status(500).json({ message: "Server error during registration" });
  }
};

// -------------------------------------------------------------------------- 2. Login Existing User --------------------------------------------------------------------------
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "Please provide email and password" });
    }

    // ------ Find user by email ------
    const [users] = await pool.query("SELECT * FROM users WHERE email = ?", [
      email,
    ]);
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
      { user_id: user.user_id, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "1d" },
    );

    res.status(200).json({
      message: "Login successful",
      token,
      user: {
        user_id: user.user_id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        district: user.district,
      },
    });
  } catch (error) {
    console.error("Login Error:", error);
    res.status(500).json({ message: "Server error during login" });
  }
};

// -------------------------------------------------------------------------- 3. Get Logged-in User Profile --------------------------------------------------------------------------
const getProfile = async (req, res) => {
  try {
    const [users] = await pool.query(
      "SELECT user_id, full_name, email, phone_number, role, district, latitude, longitude, created_at FROM users WHERE user_id = ?",
      [req.user.user_id],
    );

    if (users.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json(users[0]);
  } catch (error) {
    console.error("Profile Error:", error);
    res.status(500).json({ message: "Server error fetching profile" });
  }
};

module.exports = { register, login, getProfile };
