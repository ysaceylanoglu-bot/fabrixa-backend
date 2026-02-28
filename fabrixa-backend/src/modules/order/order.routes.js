const express = require("express");
const router = express.Router();

const orderController = require("./order.controller");
const authMiddleware = require("../../middlewares/authMiddleware");
const adminMiddleware = require("../../middlewares/adminMiddleware");
const { completeOrder } = require("./order.controller");
const { createOrder } = require("./order.controller");

// 🔒 Sipariş oluştur (login şart)
router.post("/", authMiddleware, orderController.create);

// 🔒 Benim siparişlerim (buyer veya seller)
router.get("/my", authMiddleware, orderController.getMyOrders);

// 🔒 Sipariş durumu güncelle (approve/reject)
router.patch("/:id/status", authMiddleware, orderController.updateStatus);

router.get("/dashboard", authMiddleware, orderController.getSellerDashboard);

// Seller wallet
router.get("/wallet", authMiddleware, orderController.getWallet);

// 💳 Sipariş ödeme
router.patch("/:id/pay", authMiddleware, orderController.payOrder);

router.patch("/:id/deliver", authMiddleware, orderController.markAsDelivered);

router.patch("/:id/release", authMiddleware, orderController.releasePayment);

router.post("/withdraw", authMiddleware, orderController.requestWithdrawal);

// Admin withdrawal
router.get(
  "/admin/withdrawals",
  authMiddleware,
  adminMiddleware,
  orderController.getAllWithdrawals
);

router.patch(
  "/admin/withdrawals/:id/approve",
  authMiddleware,
  adminMiddleware,
  orderController.approveWithdrawal
);

router.patch(
  "/admin/withdrawals/:id/reject",
  authMiddleware,
  adminMiddleware,
  orderController.rejectWithdrawal
);

router.get(
  "/admin/finance",
  authMiddleware,
  adminMiddleware,
  orderController.getFinanceDashboard
);

// 📊 Firma ledger geçmişi
router.get("/ledger", authMiddleware, orderController.getMyLedger);

router.patch(
  "/:id/refund",
  authMiddleware,
  orderController.refundOrder
);

router.post(
  "/:id/dispute",
  authMiddleware,
  orderController.openDispute
);

router.patch(
  "/:id/deliver",
  authMiddleware,
  orderController.deliverOrder
);

router.patch(
  "/:id/dispute/resolve",
  authMiddleware,
  orderController.resolveDispute
);

router.patch("/:id/complete", authMiddleware, completeOrder);

router.post("/:id/ship", authMiddleware, orderController.shipOrder);

router.post("/:id/dispute", authMiddleware, orderController.openDispute);

router.post("/item/:id/dispute", authMiddleware, orderController.openItemDispute);

router.post("/item/:id/ship", authMiddleware, orderController.shipItem);

router.post("/dispute", authMiddleware, orderController.openDispute);

router.post("/dispute/resolve", authMiddleware, orderController.resolveDispute);

router.get("/admin/escrow-dashboard", authMiddleware, orderController.getEscrowDashboard);

module.exports = router;