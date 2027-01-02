const jwt = require("jsonwebtoken");
require("dotenv").config();

const extractBearerToken = (req) => {
  const authHeader = req.headers["authorization"];
  if (typeof authHeader !== "string") return null;
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
};

// -------------------------------------------------------------------------- 1. Strict JWT verification for protected routes --------------------------------------------------------------------------
const verifyToken = (req, res, next) => {
  const token = extractBearerToken(req);

  if (!token) {
    return res
      .status(401)
      .json({ message: "Access Denied: No token provided" });
  }

  if (!process.env.JWT_SECRET) {
    console.error("JWT_SECRET is not configured");
    return res
      .status(500)
      .json({ message: "Server authentication misconfigured" });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (_err) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
};

// -------------------------------------------------------------------------- 2. Optional JWT verification for public GET routes (sets req.user = null if missing/expired) --------------------------------------------------------------------------
const optionalVerifyToken = (req, _res, next) => {
  const token = extractBearerToken(req);

  if (!token || !process.env.JWT_SECRET) {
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
