const pool = require("../config/db");

// ------ Get Dashboard Summary Statistics and Chart Breakdowns -----
const getDashboardAnalytics = async (req, res) => {
  try {
    // -------------------------------------------------------------------------- 1. Overall KPI counts --------------------------------------------------------------------------
    const [[summary]] = await pool.query(`
            SELECT 
                COUNT(*) AS total_disasters,
                SUM(CASE WHEN current_status != 'CLOSED' THEN 1 ELSE 0 END) AS active_disasters,
                SUM(CASE WHEN current_status = 'CLOSED' THEN 1 ELSE 0 END) AS resolved_disasters,
                SUM(CASE WHEN severity = 'CRITICAL' AND current_status != 'CLOSED' THEN 1 ELSE 0 END) AS critical_active
            FROM disasters
        `);

    // -------------------------------------------------------------------------- 2. Count by Disaster Category (for Bar/Pie Chart) --------------------------------------------------------------------------
    const [byCategory] = await pool.query(`
            SELECT category, COUNT(*) AS count 
            FROM disasters 
            GROUP BY category 
            ORDER BY count DESC
        `);

    // -------------------------------------------------------------------------- 3. Count by Severity Level --------------------------------------------------------------------------
    const [bySeverity] = await pool.query(`
            SELECT severity, COUNT(*) AS count 
            FROM disasters 
            GROUP BY severity
        `);

    // -------------------------------------------------------------------------- 4. Agency Dispatch Workload (how many times each agency was dispatched) --------------------------------------------------------------------------
    const [agencyWorkload] = await pool.query(`
            SELECT a.agency_name, a.agency_type, COUNT(dp.dispatch_id) AS total_dispatches
            FROM agencies a
            LEFT JOIN dispatches dp ON a.agency_id = dp.agency_id
            GROUP BY a.agency_id, a.agency_name, a.agency_type
            ORDER BY total_dispatches DESC
        `);

    res.status(200).json({
      summary: {
        total_disasters: Number(summary.total_disasters) || 0,
        active_disasters: Number(summary.active_disasters) || 0,
        resolved_disasters: Number(summary.resolved_disasters) || 0,
        critical_active: Number(summary.critical_active) || 0,
      },
      by_category: byCategory,
      by_severity: bySeverity,
      agency_workload: agencyWorkload,
    });
  } catch (error) {
    console.error("Analytics Error:", error);
    res.status(500).json({ message: "Server error generating analytics" });
  }
};

module.exports = { getDashboardAnalytics };
