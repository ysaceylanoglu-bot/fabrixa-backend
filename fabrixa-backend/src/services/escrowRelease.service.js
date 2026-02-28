const db = require("../config/db");

exports.releaseEscrow = async () => {

  const client = await db.connect();

  try {

    await client.query("BEGIN");

    const escrows = await client.query(
      `SELECT * FROM escrow_accounts
       WHERE status='held'
       AND release_at <= NOW()
       AND order_id NOT IN (
         SELECT order_id FROM disputes WHERE status='open'
       )
       FOR UPDATE`
    );

    for (let escrow of escrows.rows) {

      // Seller ledger
      await client.query(
        `INSERT INTO wallet_ledger (firma_id, type, amount)
         VALUES ($1,'release',$2)`,
        [escrow.seller_id, escrow.seller_net_amount]
      );

      // Escrow update
      await client.query(
        `UPDATE escrow_accounts
         SET status='released'
         WHERE id=$1`,
        [escrow.id]
      );

      // Order update
      await client.query(
        `UPDATE orders
         SET released=true, status='completed'
         WHERE id=$1`,
        [escrow.order_id]
      );
    }

    await client.query("COMMIT");

    console.log("Escrow release check completed");

  } catch (err) {

    await client.query("ROLLBACK");
    console.error("Escrow release error:", err);

  } finally {
    client.release();
  }
};