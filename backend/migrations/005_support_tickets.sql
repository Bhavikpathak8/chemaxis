-- ============================================================
-- CHEMAXIS — MIGRATION 005: PUBLIC HELP DESK SUPPORT TICKETS
-- Persists inquiries submitted from /help and links them to
-- email notifications dispatched to the Trade Desk inbox.
-- ============================================================

CREATE TABLE IF NOT EXISTS support_tickets (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_no  TEXT UNIQUE NOT NULL,
  name       TEXT NOT NULL,
  company    TEXT,
  email      TEXT NOT NULL,
  phone      TEXT NOT NULL,
  category   TEXT NOT NULL,
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_created ON support_tickets(created_at DESC);
