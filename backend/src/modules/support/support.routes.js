const express = require('express');
const crypto = require('crypto');
const { z } = require('zod');
const { pool } = require('../../db/pool');
const { asyncHandler } = require('../../middleware/error');
const { validate } = require('../../middleware/validate');
const { authenticate, requireRole } = require('../../middleware/auth');
const { authLimiter } = require('../../middleware/rate-limit');
const { notifyRole } = require('../../common/notify');
const { sendSupportTicketEmail, getSupportInboxEmail } = require('../../common/email');

const router = express.Router();

const createTicketSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required (at least 2 characters)'),
  company: z.string().trim().optional().default(''),
  email: z.string().trim().email('Valid work email is required'),
  phone: z.string().trim().min(7, 'Valid contact phone number is required'),
  category: z.string().trim().min(2, 'Inquiry category is required'),
  message: z.string().trim().min(5, 'Please include details about your inquiry'),
});

// Public Support Ticket Submission (/help -> POST /api/v1/support/tickets)
router.post(
  '/tickets',
  authLimiter,
  validate(createTicketSchema),
  asyncHandler(async (req, res) => {
    const dto = req.body;
    const ticketNo = `CA-TKT-${crypto.randomInt(100000, 1000000)}`;

    const { rows } = await pool.query(
      `INSERT INTO support_tickets (ticket_no, name, company, email, phone, category, message)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, ticket_no, created_at`,
      [ticketNo, dto.name, dto.company || null, dto.email, dto.phone, dto.category, dto.message],
    );

    const saved = rows[0];

    await notifyRole(
      ['SUPER_ADMIN', 'TRADER_STAFF'],
      'SUPPORT_TICKET',
      `Help Desk Ticket ${ticketNo}`,
      `${dto.name}${dto.company ? ` (${dto.company})` : ''} · ${dto.category} — ${dto.email} / ${dto.phone}`,
    ).catch((err) => console.warn('[Support Notification Warning]', err.message));

    const mailResult = await sendSupportTicketEmail({
      ticketId: ticketNo,
      name: dto.name,
      company: dto.company,
      email: dto.email,
      phone: dto.phone,
      category: dto.category,
      message: dto.message,
      createdAt: saved.created_at,
    }).catch((err) => {
      console.warn('[Support Email Warning]', err.message);
      return { success: false, configured: false, provider: 'audit-log', error: err.message };
    });

    const emailDelivered = Boolean(mailResult?.configured && mailResult?.success);

    res.status(201).json({
      success: true,
      id: saved.id,
      ticketId: ticketNo,
      createdAt: saved.created_at,
      emailDelivered,
      delivery: mailResult?.provider || 'audit-log',
      recipient: getSupportInboxEmail(),
      message: emailDelivered
        ? `Ticket ${ticketNo} submitted and emailed to the Trade Desk.`
        : `Ticket ${ticketNo} logged on the Trade Desk database.`,
    });
  }),
);

// Staff view of submitted Help Desk tickets
router.get(
  '/tickets',
  authenticate,
  requireRole('SUPER_ADMIN', 'TRADER_STAFF'),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT id, ticket_no, name, company, email, phone, category, message, status, created_at
       FROM support_tickets
       ORDER BY created_at DESC
       LIMIT 100`,
    );
    res.json(rows);
  }),
);

module.exports = router;
