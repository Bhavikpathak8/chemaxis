const { z } = require('zod');

const buyerCheckoutSchema = z.object({
  invoiceId: z.string().uuid(),
  amount: z.coerce.number().positive('Amount must be greater than zero').optional(),
  gatewayMethod: z.enum(['UPI', 'CARD', 'NETBANKING']),
  paymentDetails: z.string().trim().max(120).optional(),
  razorpayOrderId: z
    .string()
    .trim()
    .regex(/^order_[A-Za-z0-9_]{6,40}$/)
    .optional(),
  razorpayPaymentId: z
    .string()
    .trim()
    .regex(/^pay_[A-Za-z0-9_]{6,40}$/)
    .optional(),
});

module.exports = { buyerCheckoutSchema };
