const productRepository = require("./product.repository");

exports.createProduct = async (firmaId, data) => {
    return await productRepository.create(firmaId, data);
};

exports.getAllProducts = async (filters) => {
  return await productRepository.findAll(filters);
};

exports.getFirmaProducts = async (firmaId) => {
    return await productRepository.findByFirma(firmaId);
};

exports.getProductById = async (id) => {
  return await productRepository.findById(id);
};