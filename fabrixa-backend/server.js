require("dotenv").config();
const app = require("./src/app");
const { runAutoRelease } = require("./src/modules/order/autoRelease.service");

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`🚀 Server ${PORT} portunda çalışıyor`);
});

setInterval(() => {
  runAutoRelease();
}, 60 * 60 * 1000); // her 1 saatte

const cron = require("node-cron");
const db = require("./config/db");
const orderController = require("./src/modules/order/order.controller");

cron.schedule("0 3 * * *", async () => {
  console.log("Auto release kontrol başladı");

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(`
      SELECT id FROM orders
      WHERE status = 'delivered'
      AND delivered_at < NOW() - INTERVAL '7 days'
    `);

    for (const row of result.rows) {
      await orderController.releasePaymentInternal(row.id, client);
    }

    await client.query("COMMIT");

  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Auto release hata:", err);
  } finally {
    client.release();
  }
});

const cron = require("node-cron");
const { runAutoRelease } = require("./src/modules/order/autoRelease.service");

cron.schedule("0 * * * *", async () => {
  console.log("Auto release kontrol ediliyor...");
  await runAutoRelease();
});

const cron = require("node-cron");
const { releaseEligibleFunds } = require("./src/modules/order/release.service");

cron.schedule("0 3 * * *", async () => {
  console.log("Release cron çalıştı");
  await releaseEligibleFunds();
});