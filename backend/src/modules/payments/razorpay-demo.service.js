const crypto = require('crypto');
const { withTransaction } = require('../../db/transaction');
const { logAction } = require('../../common/audit-log');
const { notifyRole, notifyUser } = require('../../common/notify');
const {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} = require('../../utils/errors');

const GATEWAY_TO_PAYMENT_METHOD = {
  UPI: 'UPI',
  NETBANKING: 'BANK_TRANSFER',
  CARD: 'OTHER',
};

const formatInr = (value) =>
  `Rs. ${Number(value).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

async function processBuyerDemoCheckout(userId, dto) {
  return withTransaction(async (client) => {
    const { rows: buyerRows } = await client.query(
      `SELECT id, company_name FROM buyers WHERE user_id = $1`,
      [userId],
    );
    const buyer = buyerRows[0];
    if (!buyer) throw new NotFoundError('Buyer profile not found');

    const { rows: invRows } = await client.query(
      `SELECT inv.*, po.po_number, po.buyer_id
       FROM invoices inv
       JOIN purchase_orders po ON po.id = inv.purchase_order_id
       WHERE inv.id = $1
       FOR UPDATE OF inv`,
      [dto.invoiceId],
    );
    const inv = invRows[0];
    if (!inv) throw new NotFoundError('Invoice not found');
    if (inv.buyer_id !== buyer.id) {
      throw new ForbiddenError('You do not own this invoice');
    }

    const { rows: paidRows } = await client.query(
      `SELECT COALESCE(SUM(amount), 0) AS paid FROM payments WHERE invoice_id = $1`,
      [inv.id],
    );
    const totalAmount = Math.round(Number(inv.total_amount) * 100) / 100;
    const paidBefore = Math.round(Number(paidRows[0].paid) * 100) / 100;
    const outstandingBefore = Math.max(0, Math.round((totalAmount - paidBefore) * 100) / 100);

    if (outstandingBefore <= 0.01) {
      throw new ConflictError('This invoice is already paid in full');
    }

    const requested =
      dto.amount !== undefined && dto.amount !== null
        ? Math.round(Number(dto.amount) * 100) / 100
        : outstandingBefore;

    if (!Number.isFinite(requested) || requested <= 0) {
      throw new BadRequestError('Payment amount must be greater than zero');
    }
    if (requested > outstandingBefore + 0.01) {
      throw new BadRequestError(
        `Amount ${formatInr(requested)} exceeds remaining balance ${formatInr(outstandingBefore)}`,
      );
    }

    const finalAmount = Math.min(requested, outstandingBefore);
    const dbMethod = GATEWAY_TO_PAYMENT_METHOD[dto.gatewayMethod] || 'OTHER';
    const orderRef =
      dto.razorpayOrderId || `order_RZP${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const paymentRef =
      dto.razorpayPaymentId || `pay_RZP${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const detailSuffix = dto.paymentDetails ? ` · ${dto.paymentDetails}` : '';
    const referenceNote = `${paymentRef} (Razorpay Test · ${dto.gatewayMethod}${detailSuffix})`;

    const { rows: payRows } = await client.query(
      `INSERT INTO payments (invoice_id, amount, method, reference_note, status, recorded_by)
       VALUES ($1, $2, $3::payment_method, $4, 'PAID', $5)
       RETURNING *`,
      [inv.id, finalAmount, dbMethod, referenceNote, userId],
    );
    const payment = payRows[0];

    const paidTotal = Math.round((paidBefore + finalAmount) * 100) / 100;
    const outstandingAfter = Math.max(0, Math.round((totalAmount - paidTotal) * 100) / 100);

    await logAction(
      {
        userId,
        action: 'RAZORPAY_DEMO_PAYMENT',
        entityType: 'payment',
        entityId: payment.id,
        metadata: {
          invoiceId: inv.id,
          invoiceNumber: inv.invoice_number,
          poNumber: inv.po_number,
          amount: finalAmount,
          gatewayMethod: dto.gatewayMethod,
          razorpayOrderId: orderRef,
          razorpayPaymentId: paymentRef,
        },
      },
      client,
    );

    await notifyUser(
      userId,
      'PAYMENT_CONFIRMED',
      'Payment received via Razorpay Test',
      `${formatInr(finalAmount)} paid for invoice ${inv.invoice_number} (Ref: ${paymentRef}).`,
      client,
    );

    await notifyRole(
      ['SUPER_ADMIN', 'TRADER_STAFF'],
      'PAYMENT_RECEIVED',
      'Buyer online payment received',
      `${buyer.company_name} paid ${formatInr(finalAmount)} on ${inv.invoice_number} (${dto.gatewayMethod}, Ref: ${paymentRef}).`,
      client,
    );

    return {
      payment,
      invoiceNumber: inv.invoice_number,
      poNumber: inv.po_number,
      gatewayMethod: dto.gatewayMethod,
      razorpayOrderId: orderRef,
      razorpayPaymentId: paymentRef,
      paidTotal,
      outstanding: outstandingAfter,
      fullyPaid: outstandingAfter <= 0.01,
    };
  });
}

module.exports = { processBuyerDemoCheckout };
