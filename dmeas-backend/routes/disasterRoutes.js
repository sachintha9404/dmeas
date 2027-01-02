const express = require("express");
const router = express.Router();
const upload = require("../config/multerConfig");
const {
  verifyToken,
  optionalVerifyToken,
  authorizeRoles,
} = require("../middleware/authMiddleware");
const {
  reportDisaster,
  getAllDisasters,
  getDisasterById,
  updateDisasterStatus,
  assignOfficer,
} = require("../controllers/disasterController");
const db = require("../config/db");

// ------ Public feed & details (optional auth strips private fields for guests/civilians) ------
router.get("/", optionalVerifyToken, getAllDisasters);
router.get("/:id", optionalVerifyToken, getDisasterById);

// ------ Report a Disaster ------
router.post("/", verifyToken, upload.single("media"), reportDisaster);

// ------ Update Disaster Status ------
router.patch(
  "/:id/status",
  verifyToken,
  authorizeRoles("OFFICER", "ADMIN"),
  updateDisasterStatus,
);

// ------ Manually Assign / Reassign a Disaster ------
router.patch(
  "/:id/assign",
  verifyToken,
  authorizeRoles("ADMIN"),
  assignOfficer,
);

// ------ Locked down: ADMIN only ------
router.delete(
  "/:id",
  verifyToken,
  authorizeRoles("ADMIN"),
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid disaster ID." });
    }

    let conn;
    try {
      conn = await db.getConnection();
      await conn.beginTransaction();

      await conn.query("DELETE FROM messages WHERE disaster_id = ?", [id]);
      await conn.query("DELETE FROM alerts WHERE disaster_id = ?", [id]);
      await conn.query("DELETE FROM status_logs WHERE disaster_id = ?", [id]);
      await conn.query("DELETE FROM dispatches WHERE disaster_id = ?", [id]);
      const [result] = await conn.query(
        "DELETE FROM disasters WHERE disaster_id = ?",
        [id],
      );

      if (!result.affectedRows) {
        await conn.rollback();
        return res.status(404).json({ error: `Incident #${id} not found.` });
      }

      await conn.commit();
      return res.json({
        deleted: true,
        id,
        message: `Warning #${id} deleted.`,
      });
    } catch (err) {
      if (conn) {
        await conn.rollback().catch(() => {});
      }
      console.error("[Delete Disaster Error]", err);
      return res.status(500).json({ error: "Server error deleting incident." });
    } finally {
      if (conn) conn.release();
    }
  },
);

module.exports = router;