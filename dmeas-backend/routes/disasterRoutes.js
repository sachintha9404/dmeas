const express = require("express");
const router = express.Router();
const upload = require("../config/multerConfig");
const { verifyToken, authorizeRoles } = require("../middleware/authMiddleware");
const {
  reportDisaster,
  getAllDisasters,
  getDisasterById,
  updateDisasterStatus,
} = require("../controllers/disasterController");

// ------ Public routes (anyone can view live disaster feed & map pins) ------
router.get("/", getAllDisasters);
router.get("/:id", getDisasterById);

// ------ Protected route: Any logged-in user can report a disaster (with optional 'media' file) ------
router.post("/", verifyToken, upload.single("media"), reportDisaster);

// ------ Restricted route: Only OFFICER, RESPONDER, or ADMIN can update disaster status ------
router.patch(
  "/:id/status",
  verifyToken,
  authorizeRoles("OFFICER", "RESPONDER", "ADMIN"),
  updateDisasterStatus,
);

module.exports = router;
