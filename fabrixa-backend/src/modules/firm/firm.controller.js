const firmService = require("./firm.service");

exports.getFirmProfile = async (req, res) => {
  try {
    const firmId = req.params.id;

    const profile = await firmService.getFirmProfile(firmId);

    res.json(profile);
  } catch (err) {
    res.status(404).json({ message: err.message });
  }
};