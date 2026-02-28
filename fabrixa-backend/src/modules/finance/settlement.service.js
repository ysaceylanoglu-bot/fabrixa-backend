const db = require("../../../config/db");

exports.createSettlementBatch = async () => {

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const withdrawals = await client.query(`
      SELECT * FROM withdrawals
      WHERE status = 'approved'
      AND settled = false
      FOR UPDATE
    `);

    if (!withdrawals.rows.length) {
      await client.query("ROLLBACK");
      return [];
    }

    const batch = await client.query(`
      INSERT INTO settlement_batches (created_at)
      VALUES (NOW())
      RETURNING id
    `);

    const batchId = batch.rows[0].id;

    for (const w of withdrawals.rows) {

      await client.query(`
        UPDATE withdrawals
        SET settled = true
        WHERE id = $1
      `, [w.id]);

    }

    await client.query("COMMIT");

    return {
      batchId,
      totalCount: withdrawals.rows.length,
      totalAmount: withdrawals.rows.reduce((a,b)=>a+parseFloat(b.amount),0)
    };

  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

module.exports = {runSettlementBatch};