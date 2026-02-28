const cron = require("node-cron");
const { takeWalletSnapshot } = require("./modules/finance/snapshot.service");

cron.schedule("30 3 * * *", async () => {
  await takeWalletSnapshot();
});