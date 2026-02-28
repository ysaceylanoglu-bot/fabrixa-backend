const firmRepository = require("./firm.repository");

exports.getFirmProfile = async (firmId) => {
  const firm = await firmRepository.findById(firmId);

  if (!firm) {
    throw new Error("Firma bulunamadı");
  }

  const products = await firmRepository.getFirmProducts(firmId);

  return {
    ...firm,
    productCount: products.length,
    products
  };
};