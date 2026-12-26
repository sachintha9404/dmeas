const express = require("express");
const router = express.Router();
const { verifyToken, authorizeRoles } = require("../middleware/authMiddleware");
const {
  sendMessage,
  getMessagesByDisaster,
} = require("../controllers/messageController");

// ----- Only logged-in Officers, Responders and Admins can read/send inter-agency messages ------
router.get(
  "/:disasterId",
  verifyToken,
  authorizeRoles("OFFICER", "RESPONDER", "ADMIN"),
  getMessagesByDisaster,
);
router.post(
  "/",
  verifyToken,
  authorizeRoles("OFFICER", "RESPONDER", "ADMIN"),
  sendMessage,
);

module.exports = router;
