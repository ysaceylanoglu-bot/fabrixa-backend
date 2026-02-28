const express = require("express");
const router = express.Router();

const productController = require("./product.controller");
const authMiddleware = require("../../middlewares/authMiddleware");
const optionalAuth = require("../../middlewares/optionalAuthMiddleware");

const multer = require("multer");
const path = require("path");

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "public/uploads");
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + path.extname(file.originalname));
  }
});

const upload = multer({ storage });

// CREATE
router.post("/", authMiddleware, upload.single("image"), productController.create);

// ALL PRODUCTS
router.get("/", productController.getAll);

// MY PRODUCTS (firma)
router.get("/my", authMiddleware, productController.getMyProducts);

// SINGLE PRODUCT (price optional)
router.get("/:id", optionalAuth, productController.getOne);

router.get("/", productController.getProducts);

module.exports = router;