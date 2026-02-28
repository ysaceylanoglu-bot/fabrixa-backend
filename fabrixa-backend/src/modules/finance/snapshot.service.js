const db = require("../../../config/db");

exports.takeWalletSnapshot = async () => {
  await db.query(`
    INSERT INTO wallet_snapshots
    (firma_id, available_balance, pending_balance, reserve_balance)
    SELECT firma_id, available_balance, pending_balance, reserve_balance
    FROM wallets
  `);
};