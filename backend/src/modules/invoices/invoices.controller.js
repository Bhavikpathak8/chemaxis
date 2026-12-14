const service = require('./invoices.service');
const { pool } = require('../../db/pool');
const { asyncHandler } = require('../../middleware/error');

const generateForOrder = asyncHandler(async (req, res) => {
  res.status(201).json(await service.generateForOrder(req.params.poId, req.body));
});

const findAll = asyncHandler(async (req, res) => {
  res.json(await service.findAll());
});

const findOne = asyncHandler(async (req, res) => {
  res.json(await service.findOne(req.params.id));
});

const findForBuyerOrder = asyncHandler(async (req, res) => {
  const inv = await service.findForBuyerOrder(req.user.id, req.params.poId);
  if (!inv) return res.json(null);
  const { rows } = await pool.query(
    'SELECT COALESCE(SUM(amount), 0) AS paid FROM payments WHERE invoice_id = $1',
    [inv.id],
  );
  const paid = Number(rows[0]?.paid ?? 0);
  const total = Number(inv.total_amount ?? 0);
  res.json({
    ...inv,
    paid: paid.toFixed(2),
    outstanding: Math.max(0, total - paid).toFixed(2),
  });
});

const findAllForBuyer = asyncHandler(async (req, res) => {
  res.json(await service.findAllForBuyer(req.user.id));
});

module.exports = { findAllForBuyer, generateForOrder, findAll, findOne, findForBuyerOrder };
