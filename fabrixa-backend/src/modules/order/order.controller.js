const orderService = require("./order.service");
const db = require("../../../config/db");
const { COMMISSION_RATE } = require("../../../config/commission");

exports.create = async (req, res) => {
  try {
    const buyerFirmaId = req.user.firma_id;

    const order = await orderService.createOrder(
      buyerFirmaId,
      req.body
    );

    res.json(order);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.getMyOrders = async (req, res) => {
  try {
    const firmaId = req.user.firma_id;

    const orders = await orderService.getFirmaOrders(firmaId);

    res.json(orders);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.updateStatus = async (req, res) => {
  try {
    const firmaId = req.user.firma_id;
    const orderId = req.params.id;
    const { status } = req.body;

    const order = await orderService.updateOrderStatus(
      orderId,
      firmaId,
      status
    );

    res.json(order);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.getSellerDashboard = async (req, res) => {
  try {
    const firmaId = req.user.firma_id;

    const result = await db.query(
      `
      SELECT 
        COUNT(*) FILTER (WHERE o.status = 'pending') AS pending_count,
        COUNT(*) FILTER (WHERE o.status = 'approved') AS approved_count,
        COUNT(*) FILTER (WHERE o.status = 'rejected') AS rejected_count,
        COUNT(*) FILTER (WHERE o.status = 'paid') AS paid_count,
        COUNT(*) AS total_orders,

        COALESCE(SUM(pl.amount), 0) AS gross_sales,
        COALESCE(SUM(pl.platform_commission), 0) AS total_commission,
        COALESCE(SUM(pl.seller_net_amount), 0) AS net_earnings

      FROM orders o
      LEFT JOIN payment_logs pl ON pl.order_id = o.id
      WHERE o.seller_firma_id = $1
      `,
      [firmaId]
    );

    res.json(result.rows[0]);

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: err.message });
  }
};

exports.payOrder = async (req, res) => {
  const client = await db.connect();

  try {
    const buyerFirmaId = req.user.firma_id;
    const orderId = req.params.id;

    await client.query("BEGIN");

    const idempotencyKey = req.headers["idempotency-key"];

    const existing = await client.query(
     "SELECT id FROM payment_logs WHERE idempotency_key = $1",
     [idempotencyKey]
    );

    if (existing.rows.length) {
     await client.query("ROLLBACK");
     return res.json({ message: "Bu ödeme zaten işlenmiş." });
    }

    // Siparişi al
    const orderResult = await client.query(
      `SELECT * FROM orders 
       WHERE id = $1 
       AND buyer_firma_id = $2 
       AND status = 'approved'`,
      [orderId, buyerFirmaId]
    );

    if (orderResult.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(400).json({ message: "Sipariş ödenemez" });
    }

    const order = orderResult.rows[0];

    // Status → paid
    await client.query(
      `UPDATE orders SET status = 'paid' WHERE id = $1`,
      [orderId]
    );

    const reserveRate = 0.10;

    const reserve = amount * reserveRate;
    const pending = amount - reserve;

    await client.query(
      `UPDATE wallets
      SET 
         pending_balance = pending_balance + $1,
         reserve_balance = reserve_balance + $2
      WHERE firma_id = $3`,
     [pending, reserve, firmaId]
    );

    const COMMISSION_RATE = 0.05;

    const items = await client.query(
      `SELECT * FROM order_items WHERE order_id = $1`,
     [orderId]
    );

    let totalAmount = 0;

    for (const item of items.rows) {
     totalAmount += Number(item.price) * Number(item.quantity);
    }

    for (const item of items.rows) {

    const total = item.price * item.quantity;
    const commission = total * COMMISSION_RATE;
    const sellerNet = total - commission;

    const reserveRate = 0.10;

    const reserve = sellerNet * reserveRate;
    const pending = sellerNet - reserve;

    // 1️⃣ Wallet update
    await client.query(
      `UPDATE wallets
      SET 
      pending_balance = pending_balance + $1,
      reserve_balance = reserve_balance + $2
      WHERE firma_id = $3`,
     [pending, reserve, order.seller_firma_id]
    );

    // 2️⃣ Wallet ledger (seller credit)
    await client.query(
      `INSERT INTO wallet_ledger
      (firma_id, entry_type, amount, reference_type, reference_id)
      VALUES ($1, 'credit', $2, 'order', $3)`,
     [order.seller_firma_id, sellerNet, order.id]
    );

    // 3️⃣ Platform ledger (commission gelir)
    await client.query(
      `INSERT INTO platform_ledger
      (entry_type, amount, reference_type, reference_id)
      VALUES ('credit', $1, 'order_commission', $2)`,
     [commission, order.id]
    );

    // Platform earning item bazlı
    await client.query(
      `INSERT INTO platform_earnings (order_item_id, amount)
      VALUES ($1, $2)`,
     [item.id, commission]
     );
    }

    

    await client.query("COMMIT");

    res.json({ message: "Ödeme başarılı" });

  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

exports.getWallet = async (req, res) => {
  try {
    const firmaId = req.user.firma_id;

    const result = await db.query(
      `SELECT balance FROM seller_wallets WHERE firma_id = $1`,
      [firmaId]
    );

    res.json(result.rows[0]);

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.markAsDelivered = async (req, res) => {
  const client = await db.connect();

  try {
    const orderId = req.params.id;
    const firmaId = req.user.firma_id;

    await client.query("BEGIN");

    const orderResult = await client.query(
      "SELECT * FROM orders WHERE id = $1 AND seller_firma_id = $2",
      [orderId, firmaId]
    );

    if (orderResult.rows.length === 0) {
      throw new Error("Sipariş bulunamadı");
    }

    const order = orderResult.rows[0];

    if (order.status !== "paid") {
      throw new Error("Sipariş paid değil");
    }

    await client.query(
      "UPDATE orders SET status = 'delivered' WHERE id = $1",
      [orderId]
    );

    await client.query("COMMIT");

    res.json({ message: "Sipariş teslim edildi" });

  } catch (err) {
    await client.query("ROLLBACK");
    res.status(400).json({ message: err.message });
  } finally {
    client.release();
  }
};

const MARKETPLACE_COMMISSION = 0.05;

exports.releasePayment = async (req, res) => {
   const orderId = req.params.id;
   const client = await db.connect();

   try {
      await client.query("BEGIN");

      // 🔥 Asıl mantık burada çağrılıyor
      await exports.releasePaymentInternal(orderId, client);

      await client.query("COMMIT");

      res.json({
         message: "Ödeme başarıyla serbest bırakıldı"
      });

   } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ message: err.message });
   } finally {
      client.release();
   }
};

exports.releasePaymentInternal = async (orderId, client) => {

   const MARKETPLACE_COMMISSION = Number(process.env.MARKETPLACE_COMMISSION || 0.05);

   // 🔒 1) Dispute kontrol (kilitli)
   const disputeCheck = await client.query(
      `SELECT id FROM disputes
       WHERE order_id = $1
       AND status = 'open'
       FOR UPDATE`,
      [orderId]
   );

   if (disputeCheck.rows.length > 0) {
      throw new Error("Dispute var, ödeme serbest bırakılamaz");
   }

   // 🔒 2) Escrow kayıtlarını kilitle
   const escrowResult = await client.query(
     `SELECT * FROM escrow_accounts
      WHERE order_id = $1
      AND status = 'held'
      FOR UPDATE`,
     [orderId]
    );

   if (escrowResult.rows.length === 0) {
   throw new Error("Release edilecek escrow yok");
   }

   const escrows = escrowResult.rows;

   // 🔍 Escrow toplam doğrulama
  const totalEscrow = escrows.reduce((sum, e) => sum + Number(e.amount), 0);

  const orderResult = await client.query(
    `SELECT total_amount FROM orders WHERE id = $1`,
    [orderId]
  );

  if (!orderResult.rows.length) {
   throw new Error("Order bulunamadı");
  }

  const orderTotal = Number(orderResult.rows[0].total_amount);

  if (totalEscrow !== orderTotal) {
   throw new Error("Escrow toplamı order toplamı ile uyuşmuyor");
  }

   // 🔥 3) Her seller için ayrı release
   for (const escrow of escrows) {

      if (escrow.status !== "held") {
         throw new Error("Escrow zaten işlenmiş");
      }

      const commission = escrow.amount * MARKETPLACE_COMMISSION;
      const netAmount = escrow.amount - commission;

      // 💰 Seller wallet artır
      await client.query(
         `UPDATE wallets
          SET balance = balance + $1
          WHERE firma_id = $2`,
         [netAmount, escrow.seller_firma_id]
      );

      // 📒 Seller ledger
      await client.query(
         `INSERT INTO wallet_ledger
          (firma_id, type, amount, reference_type, reference_id)
          VALUES ($1, 'credit', $2, 'order_release', $3)`,
         [escrow.seller_firma_id, netAmount, orderId]
      );

      // 🏦 Platform wallet artır (komisyon)
      await client.query(
         `UPDATE platform_wallet
          SET balance = balance + $1,
              updated_at = NOW()
          WHERE id = 1`,
         [commission]
      );

      // 📒 Platform ledger
      await client.query(
         `INSERT INTO wallet_ledger
          (firma_id, type, amount, reference_type, reference_id)
          VALUES (0, 'credit', $1, 'commission', $2)`,
         [commission, orderId]
      );

      // 🏁 Escrow released
      await client.query(
         `UPDATE escrow_accounts
          SET status = 'released'
          WHERE id = $1`,
         [escrow.id]
      );
   }

   // ✅ 4) Order tamamla
   await client.query(
      `UPDATE orders
       SET status = 'completed'
       WHERE id = $1`,
      [orderId]
   );
};

exports.requestWithdrawal = async (req, res) => {
  const client = await db.connect();

  try {
    const firmaId = req.user.firma_id;
    const { amount } = req.body;

    await client.query("BEGIN");

    const walletResult = await client.query(
      "SELECT balance FROM seller_wallets WHERE firma_id = $1",
      [firmaId]
    );

    const wallet = walletResult.rows[0];

    if (!wallet || wallet.balance < amount) {
      throw new Error("Yetersiz bakiye");
    }

    await client.query(
      `
      INSERT INTO withdrawal_requests (firma_id, amount)
      VALUES ($1, $2)
      `,
      [firmaId, amount]
    );

    await client.query(
      `
      UPDATE seller_wallets
      SET balance = balance - $1
      WHERE firma_id = $2
      `,
      [amount, firmaId]
    );

    await client.query("COMMIT");

    res.json({ message: "Çekim talebi oluşturuldu" });

  } catch (err) {
    await client.query("ROLLBACK");
    res.status(400).json({ message: err.message });
  } finally {
    client.release();
  }
};

exports.getAllWithdrawals = async (req, res) => {
  try {
    const result = await db.query(`
      SELECT wr.*, f.company_name AS firma_name
      FROM withdrawal_requests wr
      JOIN firms f ON f.id = wr.firma_id
      ORDER BY wr.created_at DESC
    `);

    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.approveWithdrawal = async (req, res) => {
  const withdrawalId = req.params.id;
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    // Admin kontrol
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Yetkisiz erişim" });
    }

    // Withdrawal bilgisi al
    const withdrawalResult = await client.query(
      `SELECT * FROM withdrawal_requests WHERE id = $1 FOR UPDATE`,
      [withdrawalId]
    );

    if (withdrawalResult.rows.length === 0) {
      throw new Error("Withdrawal bulunamadı");
    }

    const withdrawal = withdrawalResult.rows[0];

    if (withdrawal.status !== "pending") {
      throw new Error("Bu withdrawal zaten işlenmiş");
    }

    // Wallet bilgisi al
    const walletResult = await client.query(
      `SELECT * FROM wallets WHERE firma_id = $1 FOR UPDATE`,
      [withdrawal.firma_id]
    );

    if (walletResult.rows.length === 0) {
      throw new Error("Wallet bulunamadı");
    }

    const wallet = walletResult.rows[0];

    if (wallet.balance < withdrawal.amount) {
      throw new Error("Yetersiz bakiye");
    }

    // Wallet düş
    await client.query(
      `UPDATE wallets SET balance = balance - $1 WHERE firma_id = $2`,
      [withdrawal.amount, withdrawal.firma_id]
    );

    await client.query(
      `INSERT INTO wallet_ledger 
       (firma_id, type, amount, reference_type, reference_id)
       VALUES ($1, 'debit', $2, 'withdrawal', $3)`,
      [withdrawal.firma_id, withdrawal.amount, withdrawalId]
    );

    // Withdrawal status güncelle
    await client.query(
      `UPDATE withdrawal_requests 
       SET status = 'approved', approved_at = NOW()
       WHERE id = $1`,
      [withdrawalId]
    );

    // Log ekle
    await client.query(
      `INSERT INTO withdrawal_logs 
       (withdrawal_id, firma_id, amount, approved_by)
       VALUES ($1, $2, $3, $4)`,
      [withdrawalId, withdrawal.firma_id, withdrawal.amount, req.user.id]
    );

    await client.query("COMMIT");

    res.json({ message: "Withdrawal onaylandı ve bakiye düşüldü" });

  } catch (err) {
    await client.query("ROLLBACK");
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

exports.deliverOrder = async (req, res) => {
  const orderId = req.params.id;
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `UPDATE orders 
       SET status = 'delivered',
           delivered_at = NOW()
       WHERE id = $1`,
      [orderId]
    );

    await client.query("COMMIT");

    res.json({ message: "Sipariş teslim edildi" });

  } catch (err) {
    await client.query("ROLLBACK");
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

exports.rejectWithdrawal = async (req, res) => {
  const client = await db.connect();

  try {
    const withdrawalId = req.params.id;

    await client.query("BEGIN");

    const result = await client.query(
      `
      SELECT * FROM withdrawal_requests
      WHERE id = $1
      `,
      [withdrawalId]
    );

    if (result.rows.length === 0) {
      throw new Error("Withdrawal bulunamadı");
    }

    const withdrawal = result.rows[0];

    if (withdrawal.status !== "pending") {
      throw new Error("Zaten işlem yapılmış");
    }

    await client.query(
      `
      UPDATE seller_wallets
      SET balance = balance + $1
      WHERE firma_id = $2
      `,
      [withdrawal.amount, withdrawal.firma_id]
    );

    await client.query(
      `
      UPDATE withdrawal_requests
      SET status = 'rejected'
      WHERE id = $1
      `,
      [withdrawalId]
    );

    await client.query("COMMIT");

    res.json({ message: "Withdrawal reddedildi ve bakiye iade edildi" });

  } catch (err) {
    await client.query("ROLLBACK");
    res.status(400).json({ message: err.message });
  } finally {
    client.release();
  }
};

exports.getMyLedger = async (req, res) => {
  try {
    const firmaId = req.user.firma_id;

    const result = await db.query(
      `SELECT *
       FROM wallet_ledger
       WHERE firma_id = $1
       ORDER BY created_at DESC`,
      [firmaId]
    );

    res.json(result.rows);

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getFinanceDashboard = async (req, res) => {
  try {

    const totalRevenue = await db.query(
      `SELECT COALESCE(SUM(total_amount),0) AS total
       FROM orders
       WHERE status = 'completed'`
    );

    const totalCommission = await db.query(
      `SELECT COALESCE(SUM(amount),0) AS total
       FROM wallet_ledger
       WHERE reference_type = 'commission'`
    );

    const totalSellerEarnings = await db.query(
      `SELECT COALESCE(SUM(amount),0) AS total
       FROM wallet_ledger
       WHERE reference_type = 'order'
       AND type = 'credit'`
    );

    const pendingWithdrawals = await db.query(
      `SELECT COALESCE(SUM(amount),0) AS total
       FROM withdrawal_requests
       WHERE status = 'pending'`
    );

    const approvedWithdrawals = await db.query(
      `SELECT COALESCE(SUM(amount),0) AS total
       FROM withdrawal_requests
       WHERE status = 'approved'`
    );

    res.json({
      total_revenue: totalRevenue.rows[0].total,
      total_commission: totalCommission.rows[0].total,
      total_seller_earnings: totalSellerEarnings.rows[0].total,
      pending_withdrawals: pendingWithdrawals.rows[0].total,
      approved_withdrawals: approvedWithdrawals.rows[0].total
    });

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.refundOrder = async (req, res) => {
  const orderId = req.params.id;
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const escrowResult = await client.query(
      `SELECT * FROM escrow_accounts
       WHERE order_id = $1 FOR UPDATE`,
      [orderId]
    );

    if (escrowResult.rows.length === 0)
      throw new Error("Escrow bulunamadı");

    const escrow = escrowResult.rows[0];

    if (escrow.status !== "held")
      throw new Error("Refund yapılamaz");

    // Escrow refund
    await client.query(
      `UPDATE escrow_accounts
       SET status = 'refunded',
           refunded_at = NOW()
       WHERE order_id = $1`,
      [orderId]
    );

    await client.query(
      `UPDATE orders
       SET status = 'refunded'
       WHERE id = $1`,
      [orderId]
    );

    await client.query("COMMIT");

    res.json({ message: "Refund başarıyla yapıldı" });

  } catch (err) {
    await client.query("ROLLBACK");
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

exports.openDispute = async (req, res) => {
  const { reason } = req.body;
  const orderId = req.params.id;

  try {
    await db.query(
      `INSERT INTO disputes (order_id, opened_by, reason)
       VALUES ($1, $2, $3)`,
      [orderId, req.user.id, reason]
    );

    res.json({ message: "Dispute açıldı" });

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.resolveDispute = async (req, res) => {
  const { decision } = req.body; // "refund" veya "release"
  const orderId = req.params.id;

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const disputeResult = await client.query(
      `SELECT * FROM disputes 
       WHERE order_id = $1 AND status = 'open' 
       FOR UPDATE`,
      [orderId]
    );

    if (disputeResult.rows.length === 0) {
      throw new Error("Açık dispute bulunamadı");
    }

    if (decision === "refund") {
      await exports.refundOrderInternal(orderId, client);

      await client.query(
        `UPDATE disputes 
         SET status = 'resolved_refund'
         WHERE order_id = $1`,
        [orderId]
      );

    } else if (decision === "release") {
      await exports.releasePaymentInternal(orderId, client);

      await client.query(
        `UPDATE disputes 
         SET status = 'resolved_release'
         WHERE order_id = $1`,
        [orderId]
      );

    } else {
      throw new Error("Geçersiz karar");
    }

    await client.query("COMMIT");

    res.json({ message: "Dispute çözüldü" });

  } catch (err) {
    await client.query("ROLLBACK");
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

exports.resolveDispute = async (req, res) => {
  const { decision } = req.body; // refund veya release
  const disputeId = req.params.id;

  if (req.user.role !== "admin")
    return res.status(403).json({ message: "Yetkisiz" });

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const dispute = await client.query(
      `SELECT * FROM disputes WHERE id = $1 FOR UPDATE`,
      [disputeId]
    );

    if (dispute.rows.length === 0)
      throw new Error("Dispute bulunamadı");

    const orderId = dispute.rows[0].order_id;

    if (decision === "refund") {
      await client.query(
        `UPDATE disputes
         SET status = 'resolved_refund',
             resolved_at = NOW()
         WHERE id = $1`,
        [disputeId]
      );

      // refund fonksiyonunu burada çağırabilirsin
    }

    if (decision === "release") {
      await client.query(
        `UPDATE disputes
         SET status = 'resolved_release',
             resolved_at = NOW()
         WHERE id = $1`,
        [disputeId]
      );
    }

    await client.query("COMMIT");

    res.json({ message: "Dispute çözüldü" });

  } catch (err) {
    await client.query("ROLLBACK");
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

exports.completeOrder = async (req, res) => {
  const orderId = req.params.id;
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    // Order lock
    const orderResult = await client.query(
      `SELECT * FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [orderId]
    );

    if (!orderResult.rows.length)
      throw new Error("Sipariş bulunamadı");

    const order = orderResult.rows[0];

    if (order.status !== "shipped")
      throw new Error("Sipariş tamamlanamaz");

    // Status update
    await client.query(
      `UPDATE orders
       SET status = 'completed'
       WHERE id = $1`,
      [orderId]
    );

    await client.query("COMMIT");

    // Escrow release (transaction dışında)
    await releaseEscrow(orderId);

    res.json({ message: "Sipariş tamamlandı" });

  } catch (err) {
    await client.query("ROLLBACK");
    res.status(400).json({ message: err.message });
  } finally {
    client.release();
  }
};

async function releaseEscrow(orderId) {
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const escrowResult = await client.query(
      `SELECT * FROM escrow_accounts
       WHERE order_id = $1
       AND status = 'holding'
       FOR UPDATE`,
      [orderId]
    );

    if (!escrowResult.rows.length)
      throw new Error("Escrow bulunamadı");

    const escrow = escrowResult.rows[0];

    const commission = escrow.amount * COMMISSION_RATE;
    const sellerNet = escrow.amount - commission;

    // Escrow release
    await client.query(
      `UPDATE escrow_accounts
       SET status = 'released'
       WHERE id = $1`,
      [escrow.id]
    );

    // Wallet yoksa oluştur
    await client.query(
      `INSERT INTO seller_wallets (seller_firma_id, balance)
       VALUES ($1, 0)
       ON CONFLICT (seller_firma_id) DO NOTHING`,
      [escrow.seller_firma_id]
    );

    // Wallet artır
    await client.query(
      `UPDATE seller_wallets
       SET balance = balance + $1
       WHERE seller_firma_id = $2`,
      [sellerNet, escrow.seller_firma_id]
    );

    // Platform earning
    await client.query(
      `INSERT INTO platform_earnings (order_id, amount)
       VALUES ($1, $2)`,
      [orderId, commission]
    );

    await client.query("COMMIT");

  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

exports.shipOrder = async (req, res) => {
  const orderId = req.params.id;
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `
      UPDATE orders
      SET status = 'shipped',
          shipped_at = NOW()
      WHERE id = $1
      `,
      [orderId]
    );

    await client.query("COMMIT");

    res.json({ message: "Sipariş kargolandı" });

  } catch (err) {
    await client.query("ROLLBACK");
    res.status(400).json({ message: err.message });
  } finally {
    client.release();
  }
};

exports.openDispute = async (req, res) => {
  const orderId = req.params.id;
  const { reason } = req.body;

  await db.query(
    `UPDATE orders
     SET disputed = true,
         dispute_reason = $1,
         status = 'disputed'
     WHERE id = $2`,
    [reason, orderId]
  );

  res.json({ message: "Dispute açıldı" });
};

exports.shipItem = async (req, res) => {
  const itemId = req.params.id;

  await db.query(
    `UPDATE order_items
     SET status = 'shipped',
         shipped_at = NOW()
     WHERE id = $1`,
    [itemId]
  );

  res.json({ message: "Ürün kargolandı" });
};

exports.openItemDispute = async (req, res) => {
  const itemId = req.params.id;

  await db.query(
    `UPDATE order_items
     SET disputed = true,
         status = 'disputed'
     WHERE id = $1`,
    [itemId]
  );

  res.json({ message: "Dispute açıldı" });
};

exports.markOrderPaid = async (req, res) => {

  const { order_id } = req.body;
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const orderRes = await client.query(
      `SELECT * FROM orders WHERE id=$1 FOR UPDATE`,
      [order_id]
    );

    if (!orderRes.rows.length)
      throw new Error("Order bulunamadı");

    const order = orderRes.rows[0];

    await client.query(
      `UPDATE orders
       SET paid=true, paid_at=NOW(), status='paid'
       WHERE id=$1`,
      [order_id]
    );

    await client.query(
      `UPDATE escrow_accounts
       SET status='held',
           release_at = NOW() + INTERVAL '15 days'
       WHERE order_id=$1`,
      [order_id]
    );

    await client.query("COMMIT");

    res.json({ message: "Order paid. Escrow held." });

  } catch (err) {
    await client.query("ROLLBACK");
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
};

exports.openDispute = async (req, res) => {

  const { order_id, reason } = req.body;
  const user_id = req.user.id;

  const client = await db.connect();

  try {

    await client.query("BEGIN");

    // 1️⃣ Dispute ekle
    await client.query(
      `INSERT INTO disputes (order_id, opened_by, reason)
       VALUES ($1,$2,$3)`,
      [order_id, user_id, reason]
    );

    // 2️⃣ Escrow'u disputed yap
    await client.query(
      `UPDATE escrow_accounts
       SET status='disputed'
       WHERE order_id=$1`,
      [order_id]
    );

    await client.query("COMMIT");

    res.json({ message: "Dispute opened" });

  } catch (err) {

    await client.query("ROLLBACK");
    res.status(500).json({ message: err.message });

  } finally {
    client.release();
  }
};
exports.resolveDispute = async (req, res) => {

  const { dispute_id, action } = req.body;
  // action = "release_to_seller" | "refund_to_buyer"

  const client = await db.connect();

  try {

    await client.query("BEGIN");

    // Dispute çek
    const disputeRes = await client.query(
      `SELECT * FROM disputes WHERE id=$1 FOR UPDATE`,
      [dispute_id]
    );

    if (!disputeRes.rows.length)
      throw new Error("Dispute bulunamadı");

    const dispute = disputeRes.rows[0];

    // Escrow çek
    const escrowRes = await client.query(
      `SELECT * FROM escrow_accounts WHERE order_id=$1 FOR UPDATE`,
      [dispute.order_id]
    );

    if (!escrowRes.rows.length)
      throw new Error("Escrow bulunamadı");

    const escrow = escrowRes.rows[0];

    if (action === "release_to_seller") {

      // Seller ledger yaz
      await client.query(
        `INSERT INTO wallet_ledger (firma_id, type, amount)
         VALUES ($1,'dispute_release',$2)`,
        [escrow.seller_id, escrow.seller_net_amount]
      );

      await client.query(
        `UPDATE escrow_accounts
         SET status='released'
         WHERE id=$1`,
        [escrow.id]
      );

      await client.query(
        `UPDATE orders
         SET status='completed', released=true
         WHERE id=$1`,
        [escrow.order_id]
      );

    } else if (action === "refund_to_buyer") {

      await client.query(
        `UPDATE escrow_accounts
         SET status='refunded'
         WHERE id=$1`,
        [escrow.id]
      );

      await client.query(
        `UPDATE orders
         SET status='refunded'
         WHERE id=$1`,
        [escrow.order_id]
      );
    } else {
      throw new Error("Geçersiz action");
    }

    // Dispute kapat
    await client.query(
      `UPDATE disputes SET status='closed' WHERE id=$1`,
      [dispute_id]
    );

    await client.query("COMMIT");

    res.json({ message: "Dispute çözüldü" });

  } catch (err) {

    await client.query("ROLLBACK");
    res.status(500).json({ message: err.message });

  } finally {
    client.release();
  }
};

exports.getEscrowDashboard = async (req, res) => {

  try {

    const summary = await db.query(`
      SELECT
        COUNT(*) AS total_escrows,

        COALESCE(SUM(CASE WHEN status='held' THEN total_amount END),0) AS total_held_amount,

        COALESCE(SUM(CASE WHEN status='disputed' THEN total_amount END),0) AS total_disputed_amount,

        COALESCE(SUM(CASE WHEN status='released' THEN seller_net_amount END),0) AS total_released_to_sellers,

        COALESCE(SUM(platform_commission),0) AS total_platform_commission

      FROM escrow_accounts
    `);

    const pendingRelease = await db.query(`
      SELECT
        COUNT(*) AS pending_release_count,
        COALESCE(SUM(seller_net_amount),0) AS pending_release_amount
      FROM escrow_accounts
      WHERE status='held'
      AND release_at > NOW()
    `);

    res.json({
      summary: summary.rows[0],
      pendingRelease: pendingRelease.rows[0]
    });

  } catch (err) {
    res.status(500).json({ message: err.message });
  }

};
