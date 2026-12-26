const express = require("express");
const router = express.Router();
const {
  getWeather,
  triggerEarlyWarningScan,
} = require("../controllers/weatherController");

router.get("/", getWeather);
router.post("/scan", triggerEarlyWarningScan);

module.exports = router;
