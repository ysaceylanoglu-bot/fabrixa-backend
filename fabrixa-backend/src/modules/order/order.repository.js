const db = require("../../../config/db");

exports.create = async (buyerFirmaId, productId, quantity) => {
  // ürünün sahibi firma
  const productResult = await db.query(
    "SELECT firma_id FROM products WHERE id = $1",
    [productId]
  );

  if (productResult.rows.length === 0) {
    throw new Error("Ürün bulunamadı");
  }

  const sellerFirmaId = productResult.rows[0].firma_id;

  const result = await db.query(
    `
    INSERT INTO orders 
    (buyer_firma_id, seller_firma_id, product_id, quantity, status)
    VALUES ($1, $2, $3, $4, 'pending')
    RETURNING *
    `,
    [buyerFirmaId, sellerFirmaId, productId, quantity]
  );

  return result.rows[0];
};

exports.getByFirma = async (firmaId) => {
  const result = await db.query(
    `
    SELECT *
    FROM orders
    WHERE buyer_firma_id = $1
       OR seller_firma_id = $1
    ORDER BY id DESC
    `,
    [firmaId]
  );

  return result.rows;
};

exports.updateStatus = async (orderId, firmaId, status) => {
  // sadece seller firma güncelleyebilir
  const result = await db.query(
    `
    UPDATE orders
    SET status = $1
    WHERE id = $2
      AND seller_firma_id = $3
    RETURNING *
    `,
    [status, orderId, firmaId]
  );

  if (result.rows.length === 0) {
    throw new Error("Yetki yok veya sipariş bulunamadı");
  }

  return result.rows[0];
};