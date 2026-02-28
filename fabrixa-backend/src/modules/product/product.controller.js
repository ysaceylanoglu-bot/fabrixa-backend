const productService = require("./product.service");

exports.create = async (req, res) => {
  try {
    const firmaId = req.user.firma_id;

    // Eğer dosya yüklendiyse image yolunu ekle
    if (req.file) {
      req.body.image = "/uploads/" + req.file.filename;
    }

    if (!req.body.category_id) {
     return res.status(400).json({ message: "Kategori zorunlu" });
    }

    const product = await productService.createProduct(
      firmaId,
      req.body
    );

    res.json(product);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.getAll = async (req, res) => {
  try {
    const { category, minPrice, maxPrice } = req.query;

    const products = await productService.getAllProducts({
      category,
      minPrice,
      maxPrice
    });

    res.json(products);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.getMyProducts = async (req, res) => {
    const firmaId = req.user.firma_id;
    const products = await productService.getFirmaProducts(firmaId);
    res.json(products);
};

exports.getOne = async (req, res) => {
  try {
    const productId = req.params.id;

    const product = await productService.getProductById(productId);

    if (!product) {
      return res.status(404).json({ message: "Ürün bulunamadı" });
    }

    res.json(product);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.getProducts = async (req, res) => {
  try {
    const { category } = req.query;

    let query = "SELECT * FROM products";
    let values = [];

    if (category) {
      query += " WHERE category_id = $1";
      values.push(category);
    }

    const result = await productService.rawQuery(query, values);
    res.json(result.rows);

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};