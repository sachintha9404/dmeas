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

// Middleware
app.use(cors());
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

// Global error handler
app.use((err, _req, res, _next) => {
  console.error("[DMEAS Server Error]", err);
  res.status(500).json({ error: "Internal server error" });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`DMEAS Server running on http://localhost:${PORT}`);
  startWeatherScheduler();
});
