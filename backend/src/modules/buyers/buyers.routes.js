const express = require('express');
const controller = require('./buyers.controller');
const { validate } = require('../../middleware/validate');
const { authenticate, requireRole } = require('../../middleware/auth');
const { createUploader } = require('../../middleware/upload');
const { updateBuyerProfileSchema, resubmitBuyerSchema } = require('./buyers.schemas');

const router = express.Router();
const uploadBuyerDoc = createUploader('buyer-docs');

router.use(authenticate, requireRole('BUYER'));

router.get('/me', controller.getMyProfile);
router.patch('/me', validate(updateBuyerProfileSchema), controller.updateMyProfile);
router.post('/me/resubmit', validate(resubmitBuyerSchema), controller.resubmitVerification);
router.post('/me/documents', uploadBuyerDoc.single('file'), controller.uploadDocument);
router.get('/me/orders', controller.getMyOrderHistory);
router.get('/me/payments', controller.getMyPaymentHistory);

module.exports = router;
