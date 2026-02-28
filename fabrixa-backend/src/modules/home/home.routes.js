const express = require("express");
const router = express.Router();
const { getHomeData } = require("./home.controller");

router.get("/", getHomeData);

module.exports = router;