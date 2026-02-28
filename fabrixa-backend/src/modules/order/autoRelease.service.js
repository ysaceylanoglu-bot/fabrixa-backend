const db = require("../../../config/db");
const { releaseEscrowItem } = require("./release.service");

async function runAutoRelease() {

  const items = await db.query(`
    SELECT id FROM order_items
    WHERE status = 'shipped'
    AND shipped_at < NOW() - INTERVAL '7 days'
    AND disputed = false
  `);

  for (const item of items.rows) {
    await releaseEscrowItem(item.id);
  }
}

module.exports = { runAutoRelease };