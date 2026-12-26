const jwt = require("jsonwebtoken");
require("dotenv").config();

// -------------------------------------------------------------------------- 1. Verify if the user is logged in (checks JWT token) --------------------------------------------------------------------------
const verifyToken = (req, res, next) => {
  // ------ Get token from header: "Authorization: Bearer <token>" ------
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res
      .status(401)
      .json({ message: "Access Denied: No token provided" });
  }

  try {
    // ------ Decode and verify the token using our secret key ------
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // ------ Save user info (user_id, role) into the request ------
    next(); // ------ Pass control to the next function (controller) ------
  } catch (err) {
    return res.status(403).json({ message: "Invalid or expired token" });
  }
};

// -------------------------------------------------------------------------- 2. Check if the logged-in user has the required role (e.g., OFFICER, ADMIN) --------------------------------------------------------------------------
const authorizeRoles = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Access Denied: Requires one of these roles: ${allowedRoles.join(", ")}`,
      });
    }
    next();
  };
};

module.exports = { verifyToken, authorizeRoles };
