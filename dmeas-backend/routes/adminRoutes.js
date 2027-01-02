const express = require("express");
const router = express.Router();
const { verifyToken, authorizeRoles } = require("../middleware/authMiddleware");
const {
  getAgencies,
  getOfficers,
  createOfficer,
} = require("../controllers/adminController");

// ------ Officers and Admins can load departments (e.g. for dispatch dropdowns) ------
router.get(
  "/agencies",
  verifyToken,
  authorizeRoles("OFFICER", "ADMIN"),
  getAgencies,
);

// ------ Strictly ADMIN-only: list and register department officers ------
router.get("/officers", verifyToken, authorizeRoles("ADMIN"), getOfficers);
router.post("/officers", verifyToken, authorizeRoles("ADMIN"), createOfficer);

module.exports = router;
