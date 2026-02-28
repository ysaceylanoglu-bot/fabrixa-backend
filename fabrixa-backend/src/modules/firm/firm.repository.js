const pool = require("../../../config/db");

exports.findById = async (firmId) => {
  const result = await pool.query(
    "SELECT id, name, description, established_year FROM firms WHERE id = $1",
    [firmId]
  );

  return result.rows[0];
};

exports.getFirmProducts = async (firmId) => {
  const result = await pool.query(
    "SELECT id, name, price FROM products WHERE firma_id = $1",
    [firmId]
  );

  return result.rows;
};