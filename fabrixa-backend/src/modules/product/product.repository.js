const db = require("../../../config/db");

exports.create = async (firmaId, data) => {
  const { name, description, price, stock, image } = data;

  const result = await db.query(
    `INSERT INTO products (firma_id, name, description, price, stock, image)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [firmaId, name, description, price, stock, image]
  );

  return result.rows[0];
};

exports.findAll = async (filters = {}) => {
  const { category, minPrice, maxPrice } = filters;

  let query = "SELECT * FROM products WHERE 1=1";
  const values = [];
  let index = 1;

  if (category) {
    query += ` AND category = $${index++}`;
    values.push(category);
  }

  if (minPrice) {
    query += ` AND price >= $${index++}`;
    values.push(minPrice);
  }

  if (maxPrice) {
    query += ` AND price <= $${index++}`;
    values.push(maxPrice);
  }

  const result = await db.query(query, values);
  return result.rows;
};

exports.findByFirma = async (firmaId) => {
    const result = await db.query(
        `SELECT * FROM products WHERE firma_id = $1 ORDER BY created_at DESC`,
        [firmaId]
    );
    return result.rows;
};

exports.findById = async (id) => {
  const result = await db.query(
    "SELECT * FROM products WHERE id = $1",
    [id]
  );

  return result.rows[0];
};

exports.updateStock = async (productId, newStock) => {
  const result = await db.query(
    "UPDATE products SET stock = $1 WHERE id = $2 RETURNING *",
    [newStock, productId]
  );

  return result.rows[0];
};