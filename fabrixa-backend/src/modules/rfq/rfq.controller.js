const db = require("../../config/db");

const PLATFORM_COMMISSION_RATE = 0.05;


/*
========================================
ACCEPT OFFER → FULL FINANCIAL FLOW
========================================
*/
exports.acceptOffer = async (req, res) => {

  const { offer_id } = req.body;
  const client = await db.connect();

  try {

    await client.query("BEGIN");

    /*
    1️⃣ OFFER ÇEK
    */
    const offerRes = await client.query(
      `SELECT * FROM rfq_offers WHERE id=$1 FOR UPDATE`,
      [offer_id]
    );

    if (!offerRes.rows.length)
      throw new Error("Offer bulunamadı");

    const offer = offerRes.rows[0];

    /*
    2️⃣ RFQ ÇEK
    */
    const rfqRes = await client.query(
      `SELECT * FROM rfqs WHERE id=$1 FOR UPDATE`,
      [offer.rfq_id]
    );

    if (!rfqRes.rows.length)
      throw new Error("RFQ bulunamadı");

    const rfq = rfqRes.rows[0];

    if (rfq.status !== "open")
      throw new Error("RFQ zaten kapalı");

    /*
    3️⃣ ORDER OLUŞTUR
    */
    const orderRes = await client.query(
      `INSERT INTO orders (buyer_id, seller_id, total_amount, status)
       VALUES ($1,$2,$3,'pending_payment')
       RETURNING *`,
      [rfq.buyer_id, offer.supplier_id, offer.price]
    );

    const order = orderRes.rows[0];

    /*
    4️⃣ KOMİSYON HESAPLA
    */
    const commission = offer.price * PLATFORM_COMMISSION_RATE;
    const sellerNet = offer.price - commission;

    /*
    5️⃣ ESCROW OLUŞTUR
    */
    await client.query(
      `INSERT INTO escrow_accounts
       (order_id, buyer_id, seller_id, total_amount, platform_commission, seller_net_amount)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        order.id,
        rfq.buyer_id,
        offer.supplier_id,
        offer.price,
        commission,
        sellerNet
      ]
    );

    /*
    6️⃣ PLATFORM LEDGER
    */
    await client.query(
      `INSERT INTO platform_ledger (order_id, type, amount)
       VALUES ($1,'commission',$2)`,
      [order.id, commission]
    );

    /*
    7️⃣ RFQ UPDATE
    */
    await client.query(
      `UPDATE rfqs
       SET status='awarded', awarded_offer_id=$1
       WHERE id=$2`,
      [offer.id, rfq.id]
    );

    /*
    8️⃣ OFFER UPDATE
    */
    await client.query(
      `UPDATE rfq_offers
       SET status='accepted'
       WHERE id=$1`,
      [offer.id]
    );

    await client.query("COMMIT");

    res.json({
      message: "Offer accepted. Order + Escrow + Commission created.",
      order_id: order.id,
      commission,
      sellerNet
    });

  } catch (err) {

    await client.query("ROLLBACK");

    res.status(500).json({
      message: err.message
    });

  } finally {
    client.release();
  }
};