-- An issued invoice must be kept: it can only be cancelled by a credit note,
-- which must be kept too. Until now only cancelled invoices and credit notes
-- were protected, by the app alone, and deleting a client removed them all.
--
-- Drafts and quotes can still be deleted. So can a whole business: its row is
-- already gone when the deletion reaches its invoices.
CREATE OR REPLACE FUNCTION prevent_issued_invoice_deletion()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.document_type <> 'quote'
     AND OLD.status <> 'draft'
     AND EXISTS (SELECT 1 FROM businesses WHERE id = OLD.business_id) THEN
    RAISE EXCEPTION 'issued_invoice' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END $$;

CREATE TRIGGER prevent_issued_invoice_deletion_trigger
  BEFORE DELETE ON invoices
  FOR EACH ROW
  EXECUTE FUNCTION prevent_issued_invoice_deletion();
