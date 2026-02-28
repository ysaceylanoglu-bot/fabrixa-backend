const db = require("../../../config/db");

/*
=====================================
1️⃣ FULL TREE (Alibaba sidebar)
=====================================
*/

exports.getCategoryTree = async (req, res) => {
  try {
    const result = await db.query(`
      SELECT id, name, slug, parent_id, level
      FROM categories
      WHERE is_active = true
      ORDER BY level ASC, name ASC
    `);

    const categories = result.rows;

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

    res.json(tree);

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};


/*
=====================================
2️⃣ CREATE CATEGORY (Slug otomatik)
=====================================
*/

exports.createCategory = async (req, res) => {
  const { name, parent_id } = req.body;

  try {
    const slug = name
      .toLowerCase()
      .replace(/ /g, "-")
      .replace(/[^\w-]+/g, "");

    const result = await db.query(
      `
      INSERT INTO categories (name, slug, parent_id, level)
      VALUES ($1, $2, $3,
        COALESCE(
          (SELECT level + 1 FROM categories WHERE id = $3),
          0
        )
      )
      RETURNING *
      `,
      [name, slug, parent_id || null]
    );

    res.status(201).json(result.rows[0]);

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};