const db = require("../../../config/db");
const { getAvailableBalance } = require("../../services/wallet.service");
const { getWalletBalance } = require("../../services/wallet.service");

/* =====================================
   1️⃣ REQUEST WITHDRAW
===================================== */
exports.requestWithdraw = async (req, res) => {
    const client = await db.connect();
    const { amount } = req.body;
    const firmaId = req.user.firma_id;

    try {
        await client.query("BEGIN");

        if (!amount || Number(amount) <= 0)
            throw new Error("Geçersiz tutar");

        if (Number(amount) < 100)
            throw new Error("Minimum çekim 100₺");

        const balances = await getWalletBalances(firmaId, client);

        if (balances.available_balance < Number(amount))
            throw new Error("Yetersiz bakiye");

        const withdrawRes = await client.query(
            `INSERT INTO withdrawals (firma_id, amount)
             VALUES ($1,$2)
             RETURNING id`,
            [firmaId, amount]
        );

        const withdrawId = withdrawRes.rows[0].id;

        await client.query(
            `INSERT INTO wallet_ledger
             (firma_id, amount, entry_type, reference_type, reference_id)
             VALUES ($1,$2,'debit_hold','withdraw',$3)`,
            [firmaId, amount, withdrawId]
        );

        await client.query("COMMIT");

        res.json({
            message: "Withdraw talebi oluşturuldu",
            balances: await getWalletBalances(firmaId)
        });

    } catch (err) {
        await client.query("ROLLBACK");
        res.status(400).json({ message: err.message });
    } finally {
        client.release();
    }
};

/* =====================================
   2️⃣ ADMIN APPROVE WITHDRAW
===================================== */
exports.approveWithdraw = async (req, res) => {
    const client = await db.connect();
    const withdrawId = req.params.id;

    try {
        await client.query("BEGIN");

        const withdrawRes = await client.query(
            `SELECT * FROM withdrawals
             WHERE id=$1
             FOR UPDATE`,
            [withdrawId]
        );

        if (!withdrawRes.rows.length)
            throw new Error("Withdraw bulunamadı");

        const withdraw = withdrawRes.rows[0];

        if (withdraw.status !== "pending")
            throw new Error("Zaten işlenmiş");

        await client.query(
            `UPDATE wallet_ledger
             SET entry_type='debit'
             WHERE reference_type='withdraw'
             AND reference_id=$1
             AND entry_type='debit_hold'`,
            [withdrawId]
        );

        await client.query(
            `UPDATE withdrawals
             SET status='approved',
                 processed_at=NOW()
             WHERE id=$1`,
            [withdrawId]
        );

        await client.query("COMMIT");

        res.json({ message: "Withdraw onaylandı" });

    } catch (err) {
        await client.query("ROLLBACK");
        res.status(500).json({ message: err.message });
    } finally {
        client.release();
    }
};

/* =====================================
   3️⃣ ADMIN REJECT WITHDRAW
===================================== */
exports.rejectWithdraw = async (req, res) => {
    const client = await db.connect();
    const withdrawId = req.params.id;

    try {
        await client.query("BEGIN");

        const withdrawRes = await client.query(
            `SELECT * FROM withdrawals
             WHERE id=$1
             FOR UPDATE`,
            [withdrawId]
        );

        if (!withdrawRes.rows.length)
            throw new Error("Withdraw bulunamadı");

        const withdraw = withdrawRes.rows[0];

        if (withdraw.status !== "pending")
            throw new Error("Zaten işlenmiş");

        await client.query(
            `INSERT INTO wallet_ledger
             (firma_id, amount, entry_type, reference_type, reference_id)
             VALUES ($1,$2,'hold_release','withdraw',$3)`,
            [withdraw.firma_id, withdraw.amount, withdrawId]
        );

        await client.query(
            `UPDATE withdrawals
             SET status='rejected',
                 processed_at=NOW()
             WHERE id=$1`,
            [withdrawId]
        );

        await client.query("COMMIT");

        res.json({ message: "Withdraw reddedildi" });

    } catch (err) {
        await client.query("ROLLBACK");
        res.status(500).json({ message: err.message });
    } finally {
        client.release();
    }
};