const express = require("express");
const router = express.Router();
const categoryController = require("./category.controller");
const authMiddleware = require("../../middlewares/authMiddleware");

// Public
router.get("/tree", categoryController.getCategoryTree);

// Admin
router.post("/", authMiddleware, categoryController.createCategory);

module.exports = router;