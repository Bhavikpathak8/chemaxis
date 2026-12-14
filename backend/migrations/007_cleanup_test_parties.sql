-- ============================================================
-- ChemAxis — MIGRATION 007: CLEAN UP TEST BUYER/SELLER DATA
-- Removes all test buyer/seller accounts and their dependent
-- records while preserving the 3 core demo role-switcher
-- accounts (admin@ctech.com, seller@ctech.com, buyer@ctech.com).
-- Also ensures one open unpaid invoice exists for buyer@ctech.com
-- so Razorpay Test checkout can be demonstrated immediately.
-- ============================================================

DO $$
DECLARE
  keep_user_ids UUID[];
  target_user_ids UUID[];
  target_buyer_ids UUID[];
  target_seller_ids UUID[];
  target_chemical_ids UUID[];
  target_rfq_ids UUID[];
  target_quote_ids UUID[];
  target_po_ids UUID[];
  target_invoice_ids UUID[];

  v_buyer_id UUID;
  v_chem_id UUID;
  v_chem_seller_price NUMERIC;
  v_chem_buyer_price NUMERIC;
  v_chem_unit unit_type;
  v_rfq_id UUID;
  v_quote_id UUID;
  v_po_id UUID;
  v_po_seq INT;
  v_po_no TEXT;
  v_inv_seq INT;
  v_inv_no TEXT;
  v_year TEXT := to_char(now(), 'YYYY');
  v_unpaid_count INT;
  v_qty NUMERIC := 100;
  v_subtotal NUMERIC;
  v_gst NUMERIC;
  v_total NUMERIC;
BEGIN
  SELECT COALESCE(array_agg(id), '{}') INTO keep_user_ids
  FROM users
  WHERE LOWER(email) IN ('admin@ctech.com', 'seller@ctech.com', 'buyer@ctech.com');

  SELECT COALESCE(array_agg(id), '{}') INTO target_user_ids
  FROM users
  WHERE NOT (id = ANY(keep_user_ids));

  SELECT COALESCE(array_agg(id), '{}') INTO target_buyer_ids
  FROM buyers
  WHERE NOT (user_id = ANY(keep_user_ids));

  SELECT COALESCE(array_agg(id), '{}') INTO target_seller_ids
  FROM sellers
  WHERE NOT (user_id = ANY(keep_user_ids));

  SELECT COALESCE(array_agg(id), '{}') INTO target_chemical_ids
  FROM chemicals
  WHERE seller_id = ANY(target_seller_ids);

  SELECT COALESCE(array_agg(id), '{}') INTO target_rfq_ids
  FROM quotation_requests
  WHERE buyer_id = ANY(target_buyer_ids) OR chemical_id = ANY(target_chemical_ids);

  SELECT COALESCE(array_agg(id), '{}') INTO target_quote_ids
  FROM quotations
  WHERE quotation_request_id = ANY(target_rfq_ids);

  SELECT COALESCE(array_agg(DISTINCT id), '{}') INTO target_po_ids
  FROM (
    SELECT id FROM purchase_orders WHERE buyer_id = ANY(target_buyer_ids) OR quotation_id = ANY(target_quote_ids)
    UNION
    SELECT purchase_order_id FROM purchase_order_items WHERE chemical_id = ANY(target_chemical_ids)
  ) t;

  SELECT COALESCE(array_agg(id), '{}') INTO target_invoice_ids
  FROM invoices
  WHERE purchase_order_id = ANY(target_po_ids);

  DELETE FROM payments WHERE invoice_id = ANY(target_invoice_ids) OR recorded_by = ANY(target_user_ids);
  DELETE FROM invoices WHERE id = ANY(target_invoice_ids);
  DELETE FROM seller_payouts WHERE purchase_order_id = ANY(target_po_ids) OR seller_id = ANY(target_seller_ids);
  DELETE FROM transactions WHERE purchase_order_id = ANY(target_po_ids);
  DELETE FROM expenses WHERE purchase_order_id = ANY(target_po_ids);
  DELETE FROM transportation WHERE purchase_order_id = ANY(target_po_ids);
  DELETE FROM purchase_order_items WHERE purchase_order_id = ANY(target_po_ids) OR chemical_id = ANY(target_chemical_ids);
  DELETE FROM purchase_orders WHERE id = ANY(target_po_ids);
  DELETE FROM quotations WHERE id = ANY(target_quote_ids);
  DELETE FROM quotation_requests WHERE id = ANY(target_rfq_ids);
  DELETE FROM inventory WHERE chemical_id = ANY(target_chemical_ids);
  DELETE FROM margin_policies WHERE chemical_id = ANY(target_chemical_ids);
  DELETE FROM chemicals WHERE id = ANY(target_chemical_ids);
  DELETE FROM seller_documents WHERE seller_id = ANY(target_seller_ids);
  DELETE FROM buyer_documents WHERE buyer_id = ANY(target_buyer_ids);
  DELETE FROM buyers WHERE id = ANY(target_buyer_ids);
  DELETE FROM sellers WHERE id = ANY(target_seller_ids);
  DELETE FROM notifications WHERE user_id = ANY(target_user_ids);
  DELETE FROM audit_logs WHERE user_id = ANY(target_user_ids);
  DELETE FROM user_sessions WHERE user_id = ANY(target_user_ids);
  DELETE FROM users WHERE id = ANY(target_user_ids);

  DELETE FROM otp_verifications;
  DELETE FROM support_tickets;

  SELECT b.id INTO v_buyer_id
  FROM buyers b
  JOIN users u ON u.id = b.user_id
  WHERE LOWER(u.email) = 'buyer@ctech.com'
  LIMIT 1;

  IF v_buyer_id IS NOT NULL THEN
    SELECT COUNT(*) INTO v_unpaid_count
    FROM invoices inv
    JOIN purchase_orders po ON po.id = inv.purchase_order_id
    LEFT JOIN (
      SELECT invoice_id, COALESCE(SUM(amount), 0) AS paid
      FROM payments
      GROUP BY invoice_id
    ) pp ON pp.invoice_id = inv.id
    WHERE po.buyer_id = v_buyer_id
      AND (inv.total_amount - COALESCE(pp.paid, 0)) > 0.01;

    IF v_unpaid_count = 0 THEN
      SELECT c.id, c.seller_price, COALESCE(c.buyer_price, c.seller_price + 7), c.unit
      INTO v_chem_id, v_chem_seller_price, v_chem_buyer_price, v_chem_unit
      FROM chemicals c
      JOIN sellers s ON s.id = c.seller_id
      JOIN users u ON u.id = s.user_id
      WHERE LOWER(u.email) = 'seller@ctech.com' AND c.is_active = TRUE
      ORDER BY (c.name = 'Phenol') DESC, c.created_at ASC
      LIMIT 1;

      IF v_chem_id IS NOT NULL THEN
        v_subtotal := ROUND(v_chem_buyer_price * v_qty, 2);
        v_gst := ROUND(v_subtotal * 0.18, 2);
        v_total := ROUND(v_subtotal + v_gst, 2);

        INSERT INTO quotation_requests (buyer_id, chemical_id, requested_quantity, unit, status)
        VALUES (v_buyer_id, v_chem_id, v_qty, v_chem_unit, 'ACCEPTED')
        RETURNING id INTO v_rfq_id;

        INSERT INTO quotations (quotation_request_id, quoted_price_per_unit, quantity, margin_per_unit, valid_until, status)
        VALUES (v_rfq_id, v_chem_buyer_price, v_qty, GREATEST(0, v_chem_buyer_price - v_chem_seller_price), now() + interval '15 days', 'ACCEPTED')
        RETURNING id INTO v_quote_id;

        SELECT COUNT(*)::int + 1 INTO v_po_seq
        FROM purchase_orders
        WHERE created_at >= date_trunc('year', now());
        v_po_no := 'PO-' || v_year || '-' || lpad(v_po_seq::text, 5, '0');
        WHILE EXISTS (SELECT 1 FROM purchase_orders WHERE po_number = v_po_no) LOOP
          v_po_seq := v_po_seq + 1;
          v_po_no := 'PO-' || v_year || '-' || lpad(v_po_seq::text, 5, '0');
        END LOOP;

        INSERT INTO purchase_orders (po_number, buyer_id, quotation_id, status, delivery_address, expected_dispatch_date, payment_terms, total_amount, gst_amount, confirmed_at, delivered_at)
        VALUES (v_po_no, v_buyer_id, v_quote_id, 'DELIVERED', '45 Ring Road Industrial Area, Surat, Gujarat - 395002', (now() + interval '3 days')::date, 'Net 15 / Online Razorpay', v_subtotal, 0, now() - interval '2 days', now() - interval '1 hour')
        RETURNING id INTO v_po_id;

        INSERT INTO purchase_order_items (purchase_order_id, chemical_id, quantity, unit, seller_price_per_unit, buyer_price_per_unit, subtotal)
        VALUES (v_po_id, v_chem_id, v_qty, v_chem_unit, v_chem_seller_price, v_chem_buyer_price, v_subtotal);

        SELECT COUNT(*)::int + 1 INTO v_inv_seq
        FROM invoices
        WHERE issued_at >= date_trunc('year', now());
        v_inv_no := 'INV-' || v_year || '-' || lpad(v_inv_seq::text, 5, '0');
        WHILE EXISTS (SELECT 1 FROM invoices WHERE invoice_number = v_inv_no) LOOP
          v_inv_seq := v_inv_seq + 1;
          v_inv_no := 'INV-' || v_year || '-' || lpad(v_inv_seq::text, 5, '0');
        END LOOP;

        INSERT INTO invoices (invoice_number, purchase_order_id, gst_amount, total_amount, pdf_url, qr_data, due_date)
        VALUES (v_inv_no, v_po_id, v_gst, v_total, '/uploads/invoices/' || v_inv_no || '.pdf', v_inv_no, now() + interval '14 days');
      END IF;
    END IF;
  END IF;
END $$;
