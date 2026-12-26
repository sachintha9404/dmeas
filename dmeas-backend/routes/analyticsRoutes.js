const express = require("express");
const router = express.Router();
const { getDashboardAnalytics } = require("../controllers/analyticsController");

// ----- Public or protected summary stats for dashboard cards & charts -----
router.get("/", getDashboardAnalytics);

module.exports = router;
