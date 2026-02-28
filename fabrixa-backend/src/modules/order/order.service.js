const orderRepository = require("./order.repository");
const productRepository = require("../product/product.repository");
const db = require("../../../config/db");

exports.createOrder = async (buyerFirmaId, data) => {
  const { items } = data;

  if (!items || !Array.isArray(items) || items.length === 0) {
    throw new Error("Sipariş ürünleri boş olamaz");
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    // 1️⃣ Sipariş başlığı oluştur (status pending)
    const orderResult = await client.query(
      `INSERT INTO orders (buyer_firma_id, status)
       VALUES ($1, 'pending')
       RETURNING *`,
      [buyerFirmaId]
    );

    const order = orderResult.rows[0];
    let totalAmount = 0;
    const sellerTotals = {};

    // 2️⃣ Her ürün için order_items kaydı
    for (const item of items) {
      const { product_id, quantity } = item;

      const productResult = await client.query(
        "SELECT id, price, firma_id FROM products WHERE id = $1",
        [product_id]
      );

      if (productResult.rows.length === 0) {
        throw new Error(`Ürün bulunamadı: ${product_id}`);
      }

      const product = productResult.rows[0];
      const sellerId = product.firma_id;
      const itemTotal = product.price * quantity;

      totalAmount += itemTotal;

      if (!sellerTotals[sellerId]) {
       sellerTotals[sellerId] = 0;
      }

      sellerTotals[sellerId] += itemTotal;

      await client.query(
        `INSERT INTO order_items
         (order_id, product_id, quantity, price)
         VALUES ($1, $2, $3, $4)`,
        [order.id, product_id, quantity, product.price]
      );
    }

    await client.query(
      `INSERT INTO ledger 
      (account_id, direction, amount, type, reference_id)
      VALUES ($1, 'debit', $2, 'order_create', $3)`,
     [buyerFirmaId, totalAmount, order.id]
    );

    await client.query(
      `INSERT INTO ledger
      (account_id, direction, amount, type, reference_id)
      VALUES (9999, 'credit', $1, 'escrow_hold', $2)`,
     [totalAmount, order.id]
    );

    for (const sellerId in sellerTotals) {
    await client.query(
     `INSERT INTO escrow_accounts
      (order_id, amount, seller_firma_id, status)
      VALUES ($1, $2, $3, 'held')`,
     [order.id, sellerTotals[sellerId], sellerId]
     );
    }

    await client.query("COMMIT");

    return order;

  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

exports.getFirmaOrders = async (firmaId) => {
  return await orderRepository.getByFirma(firmaId);
};

exports.updateOrderStatus = async (orderId, firmaId, status) => {
  if (!["approved", "rejected"].includes(status)) {
    throw new Error("Geçersiz status");
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const order = await orderRepository.getById(orderId);

    // Geçiş kontrolü
    const allowedTransitions = {
      pending: ["approved", "rejected"],
      approved: [],
      rejected: []
    };

    if (!allowedTransitions[order.status].includes(status)) {
     throw new Error("Geçersiz status geçişi");
    }

    if (!order) {
      throw new Error("Sipariş bulunamadı");
    }

    if (order.seller_firma_id !== firmaId) {
      throw new Error("Yetkin yok");
    }

    if (order.status !== "pending") {
      throw new Error("Sipariş zaten işlenmiş");
    }

    if (status === "approved") {

      // Siparişin tüm ürünlerini al
      const itemsResult = await client.query(
        "SELECT product_id, quantity FROM order_items WHERE order_id = $1",
        [orderId]
      );

      const items = itemsResult.rows;

      // 1️⃣ Önce stok kontrolü
      for (const item of items) {
        const productResult = await client.query(
          "SELECT stock FROM products WHERE id = $1",
          [item.product_id]
        );

        const product = productResult.rows[0];

        if (!product) {
         throw new Error("Ürün bulunamadı");
        }

        if (product.stock < item.quantity) {
         throw new Error("Yetersiz stok");
        }
    }

    // 2️⃣ Sonra stok düş
    for (const item of items) {
      await client.query(
        `UPDATE products
        SET stock = stock - $1
        WHERE id = $2`,
        [item.quantity, item.product_id]
      );
    }
  }

    await client.query(
      "UPDATE orders SET status = $1 WHERE id = $2",
      [status, orderId]
    );

    await client.query(
      `INSERT INTO order_status_logs
      (order_id, old_status, new_status, changed_by_firma_id, changed_by_role)
     VALUES ($1, $2, $3, $4, $5)`,
     [
       orderId,
       order.status,
       status,
       firmaId,
       "seller"
      ]
    );

    // Toplam hesapla
    const totalResult = await client.query(
      `
      SELECT SUM(quantity * price) as total
      FROM order_items
      WHERE order_id = $1
      `,
      [order.id]
    );

    const totalAmount = totalResult.rows[0].total || 0;

    // Orders tablosuna yaz
    await client.query(
      "UPDATE orders SET total_amount = $1 WHERE id = $2",
      [totalAmount, order.id]
    );

    await client.query("COMMIT");

    return { message: "Sipariş güncellendi" };

  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

const PLATFORM_COMMISSION_RATE = 0.05; // %5

exports.processOrderPayment = async (orderId) => {
    const client = await db.connect();

    try {
        await client.query("BEGIN");

        const orderRes = await client.query(
            `SELECT * FROM orders WHERE id=$1 FOR UPDATE`,
            [orderId]
        );

        if (!orderRes.rows.length)
            throw new Error("Order bulunamadı");

        const order = orderRes.rows[0];

        if (order.status !== "paid")
            throw new Error("Order henüz ödenmemiş");

        const commission = order.total_amount * PLATFORM_COMMISSION_RATE;
        const sellerAmount = order.total_amount - commission;

        // Seller credit
        await client.query(
            `INSERT INTO wallet_ledger
             (firma_id, amount, entry_type, reference_type, reference_id)
             VALUES ($1,$2,'credit','order',$3)`,
            [order.seller_firma_id, sellerAmount, orderId]
        );

        // Platform commission
        await client.query(
            `INSERT INTO wallet_ledger
             (firma_id, amount, entry_type, reference_type, reference_id)
             VALUES (0,$1,'credit','commission',$2)`,
            [commission, orderId]
        );

        await client.query("COMMIT");

    } catch (err) {
        await client.query("ROLLBACK");
        throw err;
    } finally {
        client.release();
    }
};