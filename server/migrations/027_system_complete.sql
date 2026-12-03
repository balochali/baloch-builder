-- Version 3: closed periods, company profile details, documents, and sales receipts into any
-- cash or bank account. Migrations 001-026 stay unchanged.

-- Closing the books up to a date. Nothing can be posted on or before the lock date.
CREATE TABLE accounting_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 lock_date date,
 updated_by uuid REFERENCES users(id),
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO accounting_settings(singleton) VALUES (true);
REVOKE INSERT,DELETE ON accounting_settings FROM baloch_app;
GRANT SELECT,UPDATE ON accounting_settings TO baloch_app;

CREATE FUNCTION guard_locked_period() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE locked date;
BEGIN
 SELECT lock_date INTO locked FROM accounting_settings WHERE singleton;
 IF locked IS NOT NULL AND NEW.date<=locked THEN
  RAISE EXCEPTION 'The books are closed up to %. Use a later date.', to_char(locked,'DD Mon YYYY') USING ERRCODE='P0001';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER journal_period_lock BEFORE INSERT ON journal_vouchers FOR EACH ROW EXECUTE FUNCTION guard_locked_period();

-- More company details for letterheads and receipts.
ALTER TABLE desktop_profile
 ADD COLUMN address text NOT NULL DEFAULT '' CHECK (length(address)<=300),
 ADD COLUMN phone text NOT NULL DEFAULT '' CHECK (length(phone)<=60),
 ADD COLUMN email text NOT NULL DEFAULT '' CHECK (length(email)<=254),
 ADD COLUMN tax_number text NOT NULL DEFAULT '' CHECK (length(tax_number)<=60);
GRANT UPDATE(company_name,administrator_name,address,phone,email,tax_number,updated_at) ON desktop_profile TO baloch_app;
CREATE TRIGGER desktop_profile_update_audit AFTER UPDATE ON desktop_profile FOR EACH ROW EXECUTE FUNCTION audit_change();

-- Documents attached to a project, a land parcel or a party. Files are archived, never deleted.
CREATE TABLE documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid REFERENCES projects(id),
 parcel_id uuid,
 party_id uuid REFERENCES parties(id),
 category text NOT NULL DEFAULT 'Other' CHECK (length(category) BETWEEN 1 AND 60),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 255),
 content_type text NOT NULL DEFAULT 'application/octet-stream',
 size integer NOT NULL CHECK (size>0 AND size<=10485760),
 content text NOT NULL,
 notes text NOT NULL DEFAULT '' CHECK (length(notes)<=1000),
 archived boolean NOT NULL DEFAULT false,
 created_by uuid NOT NULL DEFAULT nullif(current_setting('app.actor_id',true),'')::uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (project_id IS NOT NULL OR party_id IS NOT NULL),
 CHECK (parcel_id IS NULL OR project_id IS NOT NULL)
);
CREATE INDEX documents_project ON documents(project_id);
CREATE INDEX documents_party ON documents(party_id);
REVOKE UPDATE,DELETE ON documents FROM baloch_app;
GRANT SELECT,INSERT ON documents TO baloch_app;
GRANT UPDATE(archived) ON documents TO baloch_app;

-- Sales receipts and refunds may use any business cash or bank account.
ALTER TABLE sale_payments ADD COLUMN deposit_account text REFERENCES accounts(code);
ALTER TABLE sale_cancellations ADD COLUMN refund_account text REFERENCES accounts(code);

-- The guarded sales functions now count money in every cash or bank account, not only 1000/1010.
CREATE OR REPLACE FUNCTION transition_sale(aid uuid, expected integer, action text, vid text, day date) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.sale_agreements; r numeric; c public.sale_cancellations;
BEGIN
 SELECT * INTO a FROM public.sale_agreements WHERE id=aid AND version=expected AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'This sale changed. Refresh and try again'; END IF;
 IF action='handover' THEN
  IF a.handover_voucher_id IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.journal_vouchers WHERE id=vid AND status='posted' AND source->>'module'='sale_handover' AND source->>'refId'=aid::text) THEN RAISE EXCEPTION 'Post handover before marking it complete'; END IF;
  UPDATE public.sale_agreements SET handover_date=day,handover_voucher_id=vid,version=version+1 WHERE id=aid;
 ELSIF action='void_handover' THEN
  IF a.handover_voucher_id IS NULL OR EXISTS(SELECT 1 FROM public.sale_payments WHERE agreement_id=aid AND after_handover AND status='posted') OR NOT EXISTS(SELECT 1 FROM public.journal_vouchers WHERE reversal_of=a.handover_voucher_id) THEN RAISE EXCEPTION 'Reverse handover only when no later payments remain'; END IF;
  UPDATE public.sale_agreements SET handover_date=NULL,handover_voucher_id=NULL,version=version+1 WHERE id=aid;
 ELSIF action='cancel' THEN
  SELECT * INTO c FROM public.sale_cancellations WHERE agreement_id=aid;
  SELECT coalesce(sum(l.debit),0) INTO r FROM public.sale_payments p JOIN public.journal_vouchers v ON v.id=p.voucher_id JOIN public.journal_lines l ON l.voucher_id=v.id WHERE p.agreement_id=aid AND p.status='posted' AND v.status='posted' AND v.reversal_of IS NULL AND l.account_code IN (SELECT code FROM public.money_accounts);
  IF a.handover_date IS NOT NULL OR c.id IS NULL OR c.refund_amount+c.forfeited_amount<>r OR (r>0 AND NOT EXISTS(SELECT 1 FROM public.journal_vouchers WHERE id=c.refund_voucher_id AND status='posted' AND source->>'module'='sale_cancel' AND source->>'refId'=aid::text)) THEN RAISE EXCEPTION 'Record the matching refund and forfeiture before cancelling'; END IF;
  UPDATE public.sale_agreements SET status='cancelled',version=version+1 WHERE id=aid;
 ELSE RAISE EXCEPTION 'Unknown sale action'; END IF;
END $$;

CREATE OR REPLACE FUNCTION edit_sale_plan(aid uuid, expected integer, data jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.sale_agreements; item jsonb; received numeric; oldrow public.sale_installments; allocated numeric; remaining numeric; fixed numeric;
BEGIN
 SELECT * INTO a FROM public.sale_agreements WHERE id=aid AND version=expected AND status='active' FOR UPDATE;
 IF NOT FOUND OR a.handover_date IS NOT NULL THEN RAISE EXCEPTION 'Only an active sale before handover can be edited'; END IF;
 SELECT coalesce(sum(l.debit),0) INTO received FROM public.sale_payments p JOIN public.journal_vouchers v ON v.id=p.voucher_id JOIN public.journal_lines l ON l.voucher_id=v.id WHERE p.agreement_id=aid AND p.status='posted' AND v.status='posted' AND v.reversal_of IS NULL AND l.account_code IN (SELECT code FROM public.money_accounts);
 IF (data->>'total_price')::bigint<received THEN RAISE EXCEPTION 'Price cannot be less than money already received'; END IF;
 remaining=received;
 FOR oldrow IN SELECT * FROM public.sale_installments WHERE agreement_id=aid LOOP
  SELECT least(oldrow.amount,coalesce(sum(l.debit),0)) INTO fixed FROM public.sale_payments p JOIN public.journal_vouchers v ON v.id=p.voucher_id JOIN public.journal_lines l ON l.voucher_id=v.id WHERE p.agreement_id=aid AND p.installment_id=oldrow.id AND p.status='posted' AND v.status='posted' AND v.reversal_of IS NULL AND l.account_code IN (SELECT code FROM public.money_accounts);
  remaining=remaining-fixed;
 END LOOP;
 FOR oldrow IN SELECT * FROM public.sale_installments WHERE agreement_id=aid ORDER BY due_date,seq LOOP
  SELECT least(oldrow.amount,coalesce(sum(l.debit),0)) INTO fixed FROM public.sale_payments p JOIN public.journal_vouchers v ON v.id=p.voucher_id JOIN public.journal_lines l ON l.voucher_id=v.id WHERE p.agreement_id=aid AND p.installment_id=oldrow.id AND p.status='posted' AND v.status='posted' AND v.reversal_of IS NULL AND l.account_code IN (SELECT code FROM public.money_accounts);
  allocated=fixed+least(remaining,oldrow.amount-fixed); remaining=remaining-(allocated-fixed);
  IF allocated>0 THEN
   SELECT value INTO item FROM jsonb_array_elements(data->'schedule') WHERE (value->>'id')::uuid=oldrow.id;
   IF item IS NULL OR (item->>'amount')::bigint<allocated OR item->>'due_date'<>oldrow.due_date::text OR item->>'label'<>oldrow.label THEN RAISE EXCEPTION 'Only the unpaid part of the payment plan can change'; END IF;
  END IF;
 END LOOP;
 DELETE FROM public.sale_installments s WHERE agreement_id=aid AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(data->'schedule') x WHERE x->>'id'=s.id::text) AND NOT EXISTS(SELECT 1 FROM public.sale_payments WHERE installment_id=s.id);
 FOR item IN SELECT value FROM jsonb_array_elements(data->'schedule') LOOP
  IF item->>'id' IS NOT NULL THEN
   UPDATE public.sale_installments SET label=item->>'label',due_date=(item->>'due_date')::date,amount=(item->>'amount')::bigint,version=version+1 WHERE id=(item->>'id')::uuid AND agreement_id=aid;
   IF NOT FOUND THEN RAISE EXCEPTION 'Payment plan row not found'; END IF;
  ELSE
   INSERT INTO public.sale_installments(agreement_id,seq,label,due_date,amount) VALUES(aid,(item->>'seq')::integer,item->>'label',(item->>'due_date')::date,(item->>'amount')::bigint);
  END IF;
 END LOOP;
 UPDATE public.sale_agreements SET total_price=(data->>'total_price')::bigint,discount=(data->>'discount')::bigint,notes=data->>'notes',version=version+1 WHERE id=aid;
END $$;
