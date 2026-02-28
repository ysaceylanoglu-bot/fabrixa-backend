const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const authRepository = require("./auth.repository");

exports.login = async (email, sifre) => {
  const user = await authRepository.findByEmail(email);

  if (!user) {
    throw new Error("Kullanıcı bulunamadı");
  }

  const isMatch = await bcrypt.compare(sifre, user.password_hash);

  if (!isMatch) {
    throw new Error("Şifre yanlış");
  }

  const token = jwt.sign(
    { 
      id: user.id,
      firma_id: user.id,
      role: user.role
    },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );

  return { user, token };
};