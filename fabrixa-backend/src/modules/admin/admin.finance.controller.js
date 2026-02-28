const db = require("../../../config/db");

exports.getFinanceDashboard = async (req, res) => {
  try {

    const totalRevenue = await db.query(`
      SELECT COALESCE(SUM(balance),0) as total
      FROM platform_accounts
    `);

    const pendingWithdraw = await db.query(`
      SELECT COALESCE(SUM(amount),0) as total
      FROM withdrawals
      WHERE status = 'pending'
    `);

    const escrowHolding = await db.query(`
      SELECT COALESCE(SUM(amount),0) as total
      FROM escrow_accounts
      WHERE status = 'holding'
    `);

    const totalReleased = await db.query(`
      SELECT COALESCE(SUM(amount),0) as total
      FROM escrow_accounts
      WHERE status = 'released'
    `);

    const todayRevenue = await db.query(`
      SELECT COALESCE(SUM(platform_commission),0) as total
      FROM payment_logs
      WHERE created_at::date = CURRENT_DATE
    `);

    res.json({
      totalPlatformBalance: totalRevenue.rows[0].total,
      pendingWithdrawTotal: pendingWithdraw.rows[0].total,
      escrowHoldingTotal: escrowHolding.rows[0].total,
      totalReleasedAmount: totalReleased.rows[0].total,
      todayRevenue: todayRevenue.rows[0].total
    });

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.verifyFinance = async (req, res) => {
  const client = await db.connect();
  try {

    const result = await client.query(`
      SELECT 
        w.firma_id,
        (w.available_balance + w.pending_balance + w.reserve_balance) AS wallet_total,
        COALESCE(SUM(
          CASE 
            WHEN l.entry_type IN ('credit','release') THEN l.amount
            ELSE -l.amount
          END
        ),0) AS ledger_total
      FROM wallets w
      LEFT JOIN wallet_ledger l ON l.firma_id = w.firma_id
      GROUP BY w.firma_id
    `);

    const mismatches = result.rows.filter(
     r => Number(r.wallet_total) !== Number(r.ledger_total)
    );

    res.json({
      status: mismatches.length ? "FINANCE_MISMATCH" : "OK",
     total_checked: result.rows.length,
     mismatches
    });

  } finally {
    client.release();
  }
};