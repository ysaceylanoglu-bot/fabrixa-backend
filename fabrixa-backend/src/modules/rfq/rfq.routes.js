const express = require("express");
const router = express.Router();
const authMiddleware = require("../../middlewares/authMiddleware");
const {
  createRFQ,
  getOpenRFQs,
  makeOffer,
  acceptOffer
} = require("./rfq.controller");

router.post("/", authMiddleware, createRFQ);
router.get("/open", authMiddleware, getOpenRFQs);
router.post("/offer", authMiddleware, makeOffer);
router.post("/accept", authMiddleware, acceptOffer);

module.exports = router;