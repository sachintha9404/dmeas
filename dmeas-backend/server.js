// dmeas-backend/server.js
const express = require("express");
const cors = require("cors");
const path = require("path");
require("dotenv").config();

// Initialize MySQL DB connection
require("./config/db");

// Background weather monitor
const { startWeatherScheduler } = require("./services/weatherMonitor");

// Route modules
const authRoutes = require("./routes/authRoutes");
const disasterRoutes = require("./routes/disasterRoutes");
const dispatchRoutes = require("./routes/dispatchRoutes");
const alertRoutes = require("./routes/alertRoutes");
const weatherRoutes = require("./routes/weatherRoutes");
const messageRoutes = require("./routes/messageRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const adminRoutes = require("./routes/adminRoutes");

const app = express();

// CORS allowlist
const defaultAllowedOrigins = [
  "https://dmeas-frontend.onrender.com",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

const envAllowedOrigins = String(process.env.CORS_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowedOrigins = new Set([
  ...defaultAllowedOrigins,
  ...envAllowedOrigins,
]);

const corsOptions = {
  origin(origin, callback) {
    // Allow non-browser requests (curl, Render health checks, server-to-server)
    if (!origin) return callback(null, true);
    if (allowedOrigins.has(origin)) return callback(null, true);

    const err = new Error(`CORS blocked for origin: ${origin}`);
    err.status = 403;
    err.code = "CORS_NOT_ALLOWED";
    return callback(err);
  },
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: false,
  optionsSuccessStatus: 204,
  maxAge: 86400,
};

// Middleware
app.use(cors(corsOptions));
app.use(express.json());
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/disasters", disasterRoutes);
app.use("/api/dispatches", dispatchRoutes);
app.use("/api/alerts", alertRoutes);
app.use("/api/weather", weatherRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/admin", adminRoutes);

// Health check
app.get("/", (_req, res) => {
  res.json({ status: "DMEAS Backend API is running" });
});

// Clean JSON 404 for unknown API endpoints
app.use("/api", (req, res) => {
  res
    .status(404)
    .json({ error: `Endpoint not found: ${req.method} ${req.originalUrl}` });
});

// Global error handler (returns 403 for blocked CORS origins)
app.use((err, _req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const isCorsForbidden =
    err &&
    (err.code === "CORS_NOT_ALLOWED" ||
      err.status === 403 ||
      /^CORS blocked for origin:/i.test(err.message || ""));

  if (isCorsForbidden) {
    return res.status(403).json({
      error: "Origin not allowed by CORS",
      message: err.message || "Cross-origin request blocked.",
    });
  }

  const status = Number(err && err.status) || 500;
  console.error("[DMEAS Server Error]", err);
  return res.status(status).json({
    error:
      status === 401
        ? "Unauthorized"
        : status === 403
          ? "Forbidden"
          : "Internal server error",
    message:
      status >= 500 ? "Internal server error" : err.message || "Request failed",
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`DMEAS Server running on http://localhost:${PORT}`);
  startWeatherScheduler();
});
