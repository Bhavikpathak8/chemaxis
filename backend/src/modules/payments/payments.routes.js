const express = require('express');
const controller = require('./payments.controller');
const checkoutController = require('./razorpay-demo.controller');
const { validate } = require('../../middleware/validate');
const { authenticate, requireRole } = require('../../middleware/auth');
const { createPaymentSchema, createPayoutSchema } = require('./payments.schemas');
const { buyerCheckoutSchema } = require('./razorpay-demo.schemas');

const router = express.Router();
const STAFF = ['SUPER_ADMIN', 'TRADER_STAFF'];

router.use(authenticate);

// Buyer: Dummy Razorpay checkout against an owned invoice
router.post('/mine/checkout', requireRole('BUYER'), validate(buyerCheckoutSchema), checkoutController.buyerCheckout);

router.get('/', requireRole(...STAFF), controller.findAll);
router.get('/payouts', requireRole(...STAFF), controller.findAllPayouts);
router.post('/', requireRole(...STAFF), validate(createPaymentSchema), controller.create);
router.get('/invoice/:invoiceId', requireRole(...STAFF), controller.findForInvoice);

router.post('/payouts/order/:poId', requireRole(...STAFF), validate(createPayoutSchema), controller.createPayout);
router.get('/payouts/order/:poId', requireRole(...STAFF), controller.findPayoutsForOrder);

module.exports = router;
