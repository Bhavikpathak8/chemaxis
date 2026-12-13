-- ============================================================
-- CHEMAXIS — MIGRATION 006: BUYER & SELLER PROFILE FEATURE PARITY
-- Aligns buyers table with sellers compliance/profile columns and
-- adds buyer_documents for full compliance document uploads.
-- ============================================================

ALTER TABLE buyers ADD COLUMN IF NOT EXISTS cin_number TEXT;
ALTER TABLE buyers ADD COLUMN IF NOT EXISTS website TEXT;
ALTER TABLE buyers ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE buyers ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE buyers ADD COLUMN IF NOT EXISTS resubmitted_at TIMESTAMPTZ;

UPDATE buyers
SET verified_at = COALESCE(verified_at, created_at)
WHERE verification_status = 'APPROVED' AND verified_at IS NULL;

CREATE TABLE IF NOT EXISTS buyer_documents (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id     UUID NOT NULL REFERENCES buyers(id) ON DELETE CASCADE,
  type         seller_doc_type NOT NULL,
  file_url     TEXT NOT NULL,
  doc_name     TEXT,
  status       TEXT NOT NULL DEFAULT 'PENDING',
  review_notes TEXT,
  uploaded_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_buyer_documents_buyer_id ON buyer_documents(buyer_id);
