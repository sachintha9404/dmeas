const jwt = require("jsonwebtoken");
require("dotenv").config();

// -------------------------------------------------------------------------- 1. Strict JWT verification for protected routes --------------------------------------------------------------------------
const verifyToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res
      .status(401)
      .json({ message: "Access Denied: No token provided" });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (_err) {
    return res.status(403).json({ message: "Invalid or expired token" });
  }
};

// -------------------------------------------------------------------------- 2. Optional JWT verification for public GET routes (sets req.user = null if missing/expired) --------------------------------------------------------------------------
const optionalVerifyToken = (req, _res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    req.user = null;
    return next();
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
  } catch (_err) {
    req.user = null;
  }
  next();
};

// -------------------------------------------------------------------------- 3. Role-based access check --------------------------------------------------------------------------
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

module.exports = { verifyToken, optionalVerifyToken, authorizeRoles };
