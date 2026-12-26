const express = require("express");
const router = express.Router();
const { verifyToken, authorizeRoles } = require("../middleware/authMiddleware");
const {
  createAlert,
  getActiveAlerts,
  sendTestNotification,
} = require("../controllers/alertController");

router.get("/", getActiveAlerts);
router.post("/", verifyToken, authorizeRoles("OFFICER", "ADMIN"), createAlert);
router.post(
  "/test-notification",
  verifyToken,
  authorizeRoles("OFFICER", "ADMIN"),
  sendTestNotification,
);

module.exports = router;
