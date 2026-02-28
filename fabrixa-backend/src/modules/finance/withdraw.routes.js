const express = require("express");
const router = express.Router();
const withdrawController = require("./withdraw.controller");
const authMiddleware = require("../../middlewares/authMiddleware");
const adminMiddleware = require("../../middlewares/adminMiddleware");

/* Firma withdraw request */
router.post(
    "/request",
    authMiddleware,
    withdrawController.requestWithdraw
);

/* Admin approve */
router.post(
    "/:id/approve",
    authMiddleware,
    adminMiddleware,
    withdrawController.approveWithdraw
);

/* Admin reject */
router.post(
    "/:id/reject",
    authMiddleware,
    adminMiddleware,
    withdrawController.rejectWithdraw
);

module.exports = router;