const { pool } = require('../../db/pool');
const { NotFoundError } = require('../../utils/errors');
const {
  getCompanyProfile,
  updateCompanyProfile,
  attachCompanyDocument,
  resubmitCompanyVerification,
} = require('../../common/company-profile');

const getMyProfile = (userId) => getCompanyProfile('buyer', userId);
const updateMyProfile = (userId, dto) => updateCompanyProfile('buyer', userId, dto);
const attachCompanyDocumentForBuyer = (userId, type, fileUrl, docName) =>
  attachCompanyDocument('buyer', userId, type, fileUrl, docName);
const resubmitVerification = (userId, dto) => resubmitCompanyVerification('buyer', userId, dto);

async function getMyOrderHistory(userId) {
  const { rows: buyerRows } = await pool.query('SELECT id FROM buyers WHERE user_id = $1', [userId]);
  if (buyerRows.length === 0) throw new NotFoundError('Buyer profile not found');

  const { rows } = await pool.query(
    `SELECT po.*
     FROM purchase_orders po
     WHERE po.buyer_id = $1
     ORDER BY po.created_at DESC`,
    [buyerRows[0].id],
  );
  return rows;
}

async function getMyPaymentHistory(userId) {
  const { rows: buyerRows } = await pool.query('SELECT id FROM buyers WHERE user_id = $1', [userId]);
  if (buyerRows.length === 0) throw new NotFoundError('Buyer profile not found');

  const { rows } = await pool.query(
    `SELECT p.*
     FROM payments p
     JOIN invoices inv ON inv.id = p.invoice_id
     JOIN purchase_orders po ON po.id = inv.purchase_order_id
     WHERE po.buyer_id = $1
     ORDER BY p.created_at DESC`,
    [buyerRows[0].id],
  );
  return rows;
}

module.exports = {
  getMyProfile,
  updateMyProfile,
  attachCompanyDocument: attachCompanyDocumentForBuyer,
  resubmitVerification,
  getMyOrderHistory,
  getMyPaymentHistory,
};
