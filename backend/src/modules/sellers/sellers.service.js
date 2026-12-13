const { pool } = require('../../db/pool');
const { NotFoundError } = require('../../utils/errors');
const {
  getCompanyProfile,
  updateCompanyProfile,
  attachCompanyDocument,
  resubmitCompanyVerification,
} = require('../../common/company-profile');

const getMyProfile = (userId) => getCompanyProfile('seller', userId);
const updateMyProfile = (userId, dto) => updateCompanyProfile('seller', userId, dto);
const attachCompanyDocumentForSeller = (userId, type, fileUrl, docName) =>
  attachCompanyDocument('seller', userId, type, fileUrl, docName);
const resubmitVerification = (userId, dto) => resubmitCompanyVerification('seller', userId, dto);

async function getMyOrderHistory(userId) {
  const { rows: sellerRows } = await pool.query('SELECT id FROM sellers WHERE user_id = $1', [userId]);
  if (sellerRows.length === 0) throw new NotFoundError('Seller profile not found');

  // Line items are shown at the SELLER's own price. The buyer's identity,
  // buyer price and ChemAxis's margin are deliberately not selected.
  const { rows } = await pool.query(
    `SELECT po.id, po.po_number, po.status, po.created_at, po.delivered_at,
            SUM(poi.seller_price_per_unit * poi.quantity) AS amount,
            json_agg(json_build_object('chemical_id', c.id, 'chemical_name', c.name, 'quantity', poi.quantity, 'unit', poi.unit,
                                       'price_per_unit', poi.seller_price_per_unit, 'subtotal', poi.seller_price_per_unit * poi.quantity)) AS items
     FROM purchase_orders po
     JOIN purchase_order_items poi ON poi.purchase_order_id = po.id
     JOIN chemicals c ON c.id = poi.chemical_id AND c.seller_id = $1
     GROUP BY po.id
     ORDER BY po.created_at DESC`,
    [sellerRows[0].id],
  );
  return rows;
}

async function getMyPaymentHistory(userId) {
  const { rows: sellerRows } = await pool.query('SELECT id FROM sellers WHERE user_id = $1', [userId]);
  if (sellerRows.length === 0) throw new NotFoundError('Seller profile not found');

  const { rows } = await pool.query(
    `SELECT sp.* FROM seller_payouts sp WHERE sp.seller_id = $1 ORDER BY sp.paid_at DESC`,
    [sellerRows[0].id],
  );
  return rows;
}

module.exports = {
  getMyProfile,
  updateMyProfile,
  attachCompanyDocument: attachCompanyDocumentForSeller,
  getMyOrderHistory,
  getMyPaymentHistory,
  resubmitVerification,
};
