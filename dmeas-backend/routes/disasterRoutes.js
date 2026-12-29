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
const db = require("../config/db");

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

// DELETE /api/disasters/:id
router.delete("/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid disaster ID." });
    }

    // Clear child alerts first in case FK does not have ON DELETE CASCADE
    await db.query("DELETE FROM alerts WHERE disaster_id = ?", [id]);
    const [result] = await db.query(
      "DELETE FROM disasters WHERE disaster_id = ?",
      [id],
    );

    if (!result.affectedRows) {
      return res.status(404).json({ error: `Incident #${id} not found.` });
    }

    return res.json({
      deleted: true,
      id,
      message: `Warning #${id} deleted.`,
    });
  } catch (err) {
    console.error("[Delete Disaster Error]", err);
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
