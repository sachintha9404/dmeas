const pool = require("../config/db");

// ------ Maps each disaster category to its responsible department (agency_type) ------
const CATEGORY_TO_AGENCY_TYPE = {
  FIRE: "FIRE_RESCUE",
  INDUSTRIAL: "FIRE_RESCUE",
  FLOOD: "DMC",
  LANDSLIDE: "DMC",
  STORM: "DMC",
  ROAD_EMERGENCY: "POLICE",
};

/**
 * Picks one OFFICER from the matching department:
 * 1) Prefers an officer whose district matches locationName (if any)
 * 2) Balances load by fewest non-CLOSED assigned disasters
 * 3) Breaks ties by lowest user_id
 */
const findOfficerForCategory = async (category, locationName = "") => {
  const normalizedCategory = String(category || "")
    .trim()
    .toUpperCase();
  const targetAgencyType = CATEGORY_TO_AGENCY_TYPE[normalizedCategory];
  if (!targetAgencyType) return null;

  const loc = String(locationName || "").trim();

  const [officers] = await pool.query(
    `SELECT
        u.user_id,
        u.full_name,
        u.email,
        u.district,
        u.agency_id,
        a.agency_name,
        a.agency_type,
        COUNT(d.disaster_id) AS active_cases
     FROM users u
     JOIN agencies a ON u.agency_id = a.agency_id
     LEFT JOIN disasters d
       ON d.assigned_officer_id = u.user_id
      AND d.current_status <> 'CLOSED'
     WHERE u.role = 'OFFICER'
       AND a.agency_type = ?
     GROUP BY
       u.user_id, u.full_name, u.email, u.district,
       u.agency_id, a.agency_name, a.agency_type
     ORDER BY
       CASE
         WHEN u.district IS NOT NULL AND u.district <> ''
              AND LOWER(?) LIKE CONCAT('%', LOWER(u.district), '%')
         THEN 0 ELSE 1
       END,
       active_cases ASC,
       u.user_id ASC
     LIMIT 1`,
    [targetAgencyType, loc],
  );

  return officers[0] || null;
};

module.exports = { CATEGORY_TO_AGENCY_TYPE, findOfficerForCategory };
