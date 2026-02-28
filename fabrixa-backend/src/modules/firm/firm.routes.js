const express = require("express");
const router = express.Router();
const firmController = require("./firm.controller");

router.get("/:id", firmController.getFirmProfile);

module.exports = router;