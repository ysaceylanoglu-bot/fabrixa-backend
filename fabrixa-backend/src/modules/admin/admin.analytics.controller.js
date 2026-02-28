const db = require("../../../config/db");

exports.getRevenueChart = async (req, res) => {
  try {

    const result = await db.query(`
      SELECT 
        DATE(created_at) as day,
        SUM(platform_commission) as revenue
      FROM payment_logs
      GROUP BY DATE(created_at)
      ORDER BY day ASC
    `);

    res.json(result.rows);

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};