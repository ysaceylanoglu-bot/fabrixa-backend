const authService = require("./auth.service");

exports.login = async (req, res) => {
  try {
    const { email, sifre } = req.body;

    const result = await authService.login(email, sifre);

    res.json({
      message: "Giriş başarılı",
      token: result.token,
      user: result.user
    });

  } catch (err) {
    res.status(400).json({
      message: err.message
    });
  }
};

exports.me = async (req, res) => {
  res.json({
    message: "Kullanıcı bilgisi",
    user: req.user
  });
};