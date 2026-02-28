const router = require("express").Router();
const { fullAudit } = require("./admin.controller");
const authMiddleware = require("../../middlewares/authMiddleware");
const { runSettlement } = require("./admin.controller");
const { systemHealth } = require("./admin.controller");
const { verifyFinance } = require("./admin.finance.controller");
const { verifyFinance } = require("./admin.finance.controller");

router.get("/finance/verify", verifyFinance);

router.post("/run-settlement", runSettlement);

router.get("/audit", authMiddleware, fullAudit);

router.get("/system-health", systemHealth);

router.get(
  "/finance-dashboard",
  authMiddleware,
  adminMiddleware,
  adminFinanceController.getFinanceDashboard
);

router.get("/finance/verify", verifyFinance);

module.exports = router;