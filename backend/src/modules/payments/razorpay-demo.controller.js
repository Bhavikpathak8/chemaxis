const { asyncHandler } = require('../../middleware/error');
const checkoutService = require('./razorpay-demo.service');

const buyerCheckout = asyncHandler(async (req, res) => {
  const result = await checkoutService.processBuyerDemoCheckout(req.user.id, req.body);
  res.status(201).json(result);
});

module.exports = { buyerCheckout };
