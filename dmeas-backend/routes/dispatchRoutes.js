const express = require("express");
const router = express.Router();
const {
  createDispatch,
  updateDisasterStatus,
} = require("../controllers/dispatchController");
const { verifyToken, authorizeRoles } = require("../middleware/authMiddleware");

router.post(
  "/",
  verifyToken,
  authorizeRoles("OFFICER", "ADMIN"),
  createDispatch,
);
router.patch(
  "/:id/status",
  verifyToken,
  authorizeRoles("OFFICER", "ADMIN"),
  updateDisasterStatus,
);
router.put(
  "/:id/status",
  verifyToken,
  authorizeRoles("OFFICER", "ADMIN"),
  updateDisasterStatus,
);

module.exports = router;
