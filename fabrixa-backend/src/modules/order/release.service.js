const db = require("../../../config/db");

exports.releaseEligibleFunds = async () => {
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    // 15 günü dolmuş paid siparişler
    const result = await client.query(`
      SELECT o.id, o.seller_firma_id, pl.seller_net_amount
      FROM orders o
      JOIN payment_logs pl ON pl.order_id = o.id
      WHERE o.status = 'delivered'
      AND o.created_at <= NOW() - INTERVAL '15 days'
      AND o.released IS NOT TRUE
    `);

    for (const row of result.rows) {

      const reserveRate = 0.10;

      const reserve = row.seller_net_amount * reserveRate;
      const pending = row.seller_net_amount - reserve;

      // 1️⃣ pending → available aktar
      await client.query(`
        UPDATE wallets
        SET 
          pending_balance = pending_balance - $1,
          available_balance = available_balance + $1
        WHERE firma_id = $2
      `, [pending, row.seller_firma_id]);

      // 2️⃣ ledger kaydı
      await client.query(`
        INSERT INTO wallet_ledger
        (firma_id, entry_type, amount, reference_type, reference_id)
        VALUES ($1, 'release', $2, 'order_release', $3)
      `, [row.seller_firma_id, pending, row.id]);

      // 3️⃣ order released işaretle
      await client.query(`
        UPDATE orders
        SET released = TRUE
        WHERE id = $1
      `, [row.id]);
    }

    await client.query("COMMIT");

  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Release error:", err);
  } finally {
    client.release();
  }
};