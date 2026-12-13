const buyersService = require('./buyers.service');
const { asyncHandler } = require('../../middleware/error');
const { fileUrlFor } = require('../../middleware/upload');
const { BadRequestError } = require('../../utils/errors');

const ALLOWED_DOC_TYPES = [
  'GST_CERTIFICATE',
  'COMPANY_LICENSE',
  'PAN_CARD',
  'ADDRESS_PROOF',
  'FACTORY_LICENSE',
  'OTHER',
];

const getMyProfile = asyncHandler(async (req, res) => {
  res.json(await buyersService.getMyProfile(req.user.id));
});

const updateMyProfile = asyncHandler(async (req, res) => {
  res.json(await buyersService.updateMyProfile(req.user.id, req.body));
});

const uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file) throw new BadRequestError('No file uploaded');
  const type = req.query.type;
  if (!ALLOWED_DOC_TYPES.includes(type)) {
    throw new BadRequestError(`type query param must be one of: ${ALLOWED_DOC_TYPES.join(', ')}`);
  }
  const fileUrl = fileUrlFor('buyer-docs', req.file.filename);
  res
    .status(201)
    .json(await buyersService.attachCompanyDocument(req.user.id, type, fileUrl, req.file.originalname));
});

const resubmitVerification = asyncHandler(async (req, res) => {
  res.json(await buyersService.resubmitVerification(req.user.id, req.body));
});

const getMyOrderHistory = asyncHandler(async (req, res) => {
  res.json(await buyersService.getMyOrderHistory(req.user.id));
});

const getMyPaymentHistory = asyncHandler(async (req, res) => {
  res.json(await buyersService.getMyPaymentHistory(req.user.id));
});

module.exports = {
  getMyProfile,
  updateMyProfile,
  uploadDocument,
  resubmitVerification,
  getMyOrderHistory,
  getMyPaymentHistory,
};
