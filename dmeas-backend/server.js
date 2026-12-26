const express = require("express");
const cors = require("cors");
const path = require("path");
require("dotenv").config();

// ------ Initialize DB connection ------
require("./config/db");

// ------ ------ Import Background Services ------
const { startWeatherScheduler } = require("./services/weatherMonitor");

// Import All Routes
const authRoutes = require("./routes/authRoutes");
const disasterRoutes = require("./routes/disasterRoutes");
const dispatchRoutes = require("./routes/dispatchRoutes");
const alertRoutes = require("./routes/alertRoutes");
const weatherRoutes = require("./routes/weatherRoutes");
const messageRoutes = require("./routes/messageRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");

const app = express();

// ------ Middleware ------
app.use(cors());
app.use(express.json());
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// ------ API Routes ------
app.use("/api/auth", authRoutes);
app.use("/api/disasters", disasterRoutes);
app.use("/api/dispatches", dispatchRoutes);
app.use("/api/alerts", alertRoutes);
app.use("/api/weather", weatherRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/analytics", analyticsRoutes);

// ------ Health check route ------
app.get("/", (req, res) => {
  res.json({ status: "DMEAS Backend API is running" });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  startWeatherScheduler();
});
