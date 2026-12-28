-- Edits an invoice or a quote, and optionally replaces its lines, in one
-- transaction. The app used to update the header, delete the lines and insert
-- the new ones in separate requests, so a failure in between could leave a
-- document without lines.
--
-- Only the keys present in p_fields are changed. p_items replaces every line,
-- or keeps them when NULL. Runs with the caller's rights (SECURITY INVOKER),
-- so RLS decides who may edit.
--
-- Additive: the app version deployed before this migration keeps working.
CREATE OR REPLACE FUNCTION update_invoice_document(
  p_invoice_id UUID,
  p_fields JSONB DEFAULT '{}'::jsonb,
  p_items JSONB DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  doc invoices%ROWTYPE;
BEGIN
  -- FOR UPDATE applies the UPDATE policy too: read-only members get no row.
  SELECT * INTO doc FROM invoices WHERE id = p_invoice_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_found' USING ERRCODE = 'no_data_found';
  END IF;

  IF doc.document_type = 'credit_note' THEN
    RAISE EXCEPTION 'credit_note_immutable' USING ERRCODE = 'check_violation';
  END IF;

  IF doc.status = 'cancelled' THEN
    RAISE EXCEPTION 'invoice_cancelled' USING ERRCODE = 'check_violation';
  END IF;

  IF doc.converted_to_invoice_id IS NOT NULL THEN
    RAISE EXCEPTION 'quote_converted' USING ERRCODE = 'check_violation';
  END IF;

  IF p_items IS NOT NULL
     AND (jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0) THEN
    RAISE EXCEPTION 'items_required' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE invoices SET
    reference = CASE WHEN p_fields ? 'reference' THEN p_fields->>'reference' ELSE reference END,
    client_id = CASE WHEN p_fields ? 'client_id' THEN (p_fields->>'client_id')::uuid ELSE client_id END,
    client_reference = CASE WHEN p_fields ? 'client_reference' THEN p_fields->>'client_reference' ELSE client_reference END,
    invoice_date = CASE WHEN p_fields ? 'invoice_date' THEN (p_fields->>'invoice_date')::date ELSE invoice_date END,
    due_date = CASE WHEN p_fields ? 'due_date' THEN (p_fields->>'due_date')::date ELSE due_date END,
    payment_method = CASE WHEN p_fields ? 'payment_method' THEN p_fields->>'payment_method' ELSE payment_method END,
    currency = CASE WHEN p_fields ? 'currency' THEN p_fields->>'currency' ELSE currency END,
    vat_applicable = CASE WHEN p_fields ? 'vat_applicable' THEN (p_fields->>'vat_applicable')::boolean ELSE vat_applicable END,
    vat_article = CASE WHEN p_fields ? 'vat_article' THEN p_fields->>'vat_article' ELSE vat_article END,
    service_period = CASE WHEN p_fields ? 'service_period' THEN p_fields->>'service_period' ELSE service_period END,
    notes = CASE WHEN p_fields ? 'notes' THEN p_fields->>'notes' ELSE notes END,
    -- 1.0, 1.1 … 1.9, 2.0
    version = (CASE WHEN version ~ '^\d+(\.\d+)?$' THEN version::numeric ELSE 1.0 END + 0.1)::numeric(10, 1)::text,
    updated_at = NOW()
  WHERE id = doc.id;

  IF p_items IS NOT NULL THEN
    DELETE FROM invoice_items WHERE invoice_id = doc.id;

    -- total_ht is computed by the calculate_invoice_item_total trigger.
    INSERT INTO invoice_items (
      invoice_id, description, additional_info, unit_price_ht, quantity, unit,
      total_ht, order_index
    )
    SELECT
      doc.id,
      item->>'description',
      item->>'additional_info',
      (item->>'unit_price_ht')::numeric,
      (item->>'quantity')::numeric,
      COALESCE(item->>'unit', 'unit'),
      0,
      (position - 1)::integer
    FROM jsonb_array_elements(p_items) WITH ORDINALITY AS lines(item, position);
  ELSIF doc.document_type = 'invoice' THEN
    -- Toggling VAT changes the total, hence whether the payments cover it.
    PERFORM sync_invoice_payment_status(doc.id);
  END IF;

  RETURN doc.id;
END $$;

REVOKE EXECUTE ON FUNCTION update_invoice_document(UUID, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION update_invoice_document(UUID, JSONB, JSONB) TO authenticated;
