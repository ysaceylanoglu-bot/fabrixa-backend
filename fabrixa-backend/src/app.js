const express = require("express");
const app = express();

app.use(express.json());
app.use("/uploads", express.static("public/uploads"));

// 🔐 AUTH
const authRoutes = require("./modules/auth/auth.routes");
app.use("/api/auth", authRoutes);

// 📦 PRODUCT
const productRoutes = require("./modules/product/product.routes");
app.use("/api/products", productRoutes);

// FIRM
const firmRoutes = require("./modules/firm/firm.routes");
app.use("/api/firms", firmRoutes);

// ORDER
const orderRoutes = require("./modules/order/order.routes");
app.use("/api/orders", orderRoutes);

const adminRoutes = require("./modules/admin/admin.routes");
app.use("/admin", adminRoutes);

const categoryRoutes = require("./src/modules/category/category.routes");
app.use("/api/categories", categoryRoutes);

require("./cron");

const categoryRoutes = require("./src/modules/category/category.routes");

app.use("/api/categories", categoryRoutes);

const homeRoutes = require("./src/modules/home/home.routes");

app.use("/api/home", homeRoutes);

const rfqRoutes = require("./src/modules/rfq/rfq.routes");
app.use("/api/rfq", rfqRoutes);

const cron = require("node-cron");
const { releaseEscrow } = require("./services/escrowRelease.service");

cron.schedule("0 2 * * *", () => {
  releaseEscrow();
});

app.use("/api/orders", orderRoutes);

const withdrawRoutes = require("./modules/finance/withdraw.routes");

app.use("/api/withdraw", withdrawRoutes);

app.get("/", (req, res) => {
  res.json({ message: "FABRIXA API çalışıyor" });
});

module.exports = app;