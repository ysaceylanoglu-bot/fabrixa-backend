const db = require("../config/db");

exports.getWalletBalances = async (firmaId, client = null) => {
    const executor = client || db;

    const result = await executor.query(
        `SELECT 
            COALESCE(SUM(CASE 
                WHEN entry_type = 'credit' THEN amount
                WHEN entry_type = 'debit' THEN -amount
                ELSE 0
            END),0) AS available_balance,

            COALESCE(SUM(CASE 
                WHEN entry_type = 'debit_hold' THEN amount
                WHEN entry_type = 'hold_release' THEN -amount
                ELSE 0
            END),0) AS pending_balance

        FROM wallet_ledger
        WHERE firma_id = $1`,
        [firmaId]
    );

    const available = Number(result.rows[0].available_balance);
    const pending = Number(result.rows[0].pending_balance);

    return {
        available_balance: available,
        pending_balance: pending,
        total_balance: available - pending
    };
};