const db = require ("../../../config/db");
const { runSettlementBatch } = require("../finance/settlement.service");

exports.fullAudit = async (req, res) => {
  const client = await db.connect();

  try {
    const wallets = await client.query(`
      SELECT COALESCE(
      SUM(available_balance + pending_balance + reserve_balance),
      0)
      FROM wallets
    `);

    const escrow = await client.query(`
      SELECT COALESCE(SUM(amount),0) as total
      FROM escrow_accounts
      WHERE status='held'
    `);

    const platform = await client.query(`
      SELECT COALESCE(
      SUM(
       CASE 
       WHEN entry_type = 'credit' THEN amount
       ELSE -amount
      END
      ),0
     ) as balance
     FROM platform_ledger
    `);

    res.json({
      total_wallet_balance: wallets.rows[0].total,
      escrow_held: escrow.rows[0].total,
      platform_balance: platform.rows[0]?.balance || 0
    });

  } finally {
    client.release();
  }
};

exports.runSettlement = async (req, res) => {
  try {
    await runSettlementBatch();
    res.json({ message: "Settlement batch çalıştırıldı" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.systemHealth = async (req, res) => {
  const client = await db.connect();

  try {

    // 1️⃣ Wallet toplamı
    const wallets = await client.query(`
      SELECT COALESCE(
        SUM(available_balance + pending_balance + reserve_balance),0
      ) AS total
      FROM wallets
    `);

    // 2️⃣ Escrow held
    const escrow = await client.query(`
      SELECT COALESCE(SUM(amount),0) AS total
      FROM escrow_accounts
      WHERE status = 'held'
    `);

    // 3️⃣ Platform ledger net toplam
    const platform = await client.query(`
      SELECT COALESCE(SUM(
        CASE
          WHEN entry_type = 'credit' THEN amount
          ELSE -amount
        END
      ),0) AS ledger_total
      FROM platform_ledger
    `);

    // 4️⃣ Pending withdraw sayısı
    const pendingWithdrawals = await client.query(`
      SELECT COUNT(*) AS total
      FROM withdrawals
      WHERE status = 'pending'
    `);

    // 5️⃣ Approved ama settle edilmemiş withdraw
    const approvedUnsettled = await client.query(`
      SELECT COUNT(*) AS total
      FROM withdrawals
      WHERE status = 'approved'
      AND settled = false
    `);

    // 6️⃣ Settlement batch sayısı
    const settlementCount = await client.query(`
      SELECT COUNT(*) AS total
      FROM settlement_batches
    `);

    // 7️⃣ Finance tutarlılık kontrolü (wallet vs ledger)
    const verify = await client.query(`
      SELECT
        w.firma_id,
        (w.available_balance + w.pending_balance + w.reserve_balance) AS wallet_total,
        COALESCE(SUM(
          CASE
            WHEN l.entry_type IN ('credit','release')
              THEN l.amount
            ELSE -l.amount
          END
        ),0) AS ledger_total
      FROM wallets w
      LEFT JOIN wallet_ledger l
        ON l.firma_id = w.firma_id
      GROUP BY w.firma_id
    `);

    const mismatches = verify.rows.filter(
      r => Number(r.wallet_total) !== Number(r.ledger_total)
    );

    res.json({
      status: mismatches.length ? "FINANCE_MISMATCH" : "OK",

      totals: {
        wallet_total: wallets.rows[0].total,
        escrow_held: escrow.rows[0].total,
        platform_ledger_total: platform.rows[0].ledger_total
      },

      monitoring: {
        pending_withdrawals: pendingWithdrawals.rows[0].total,
        approved_unsettled_withdrawals: approvedUnsettled.rows[0].total,
        settlement_batches: settlementCount.rows[0].total
      },

      finance_mismatch_count: mismatches.length
    });

  } catch (err) {
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};