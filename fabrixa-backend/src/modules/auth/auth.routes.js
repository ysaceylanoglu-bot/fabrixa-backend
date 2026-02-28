const express = require("express");
const router = express.Router();

const authController = require("./auth.controller");
const authMiddleware = require("../../middlewares/authMiddleware");

// LOGIN
router.post("/login", authController.login);

// PROTECTED
router.get("/me", authMiddleware, authController.me);

module.exports = router;