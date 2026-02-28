const db = require("../../config/db");

exports.getHomeData = async (req, res) => {
  try {

    // 1️⃣ Category Tree
    const categoryResult = await db.query(`
      SELECT id, name, slug, parent_id, level
      FROM categories
      WHERE is_active = true
      ORDER BY level ASC, name ASC
    `);

    const categories = categoryResult.rows;

    const map = {};
    const tree = [];

    categories.forEach(cat => {
      map[cat.id] = { ...cat, children: [] };
    });

    categories.forEach(cat => {
      if (cat.parent_id) {
        map[cat.parent_id]?.children.push(map[cat.id]);
      } else {
        tree.push(map[cat.id]);
      }
    });

    // 2️⃣ Featured Products
    const featuredProducts = await db.query(`
      SELECT id, name, price, image_url
      FROM products
      WHERE is_featured = true
      ORDER BY created_at DESC
      LIMIT 12
    `);

    // 3️⃣ Trending Products
    const trendingProducts = await db.query(`
      SELECT id, name, price, image_url
      FROM products
      ORDER BY sales_count DESC
      LIMIT 12
    `);

    // 4️⃣ Recommended (basit random)
    const recommendedProducts = await db.query(`
      SELECT id, name, price, image_url
      FROM products
      ORDER BY RANDOM()
      LIMIT 12
    `);

    res.json({
      categories: tree,
      featuredProducts: featuredProducts.rows,
      trendingProducts: trendingProducts.rows,
      recommendedProducts: recommendedProducts.rows
    });

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};