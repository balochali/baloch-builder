-- Version 2 money flows: bank and cash accounts, a separate personal book, general entries,
-- parties for personal contacts, and selling land as-is. Migrations 001-025 stay unchanged.

-- Every account belongs to one book. Company reports never include the personal book.
ALTER TABLE accounts ADD COLUMN book text NOT NULL DEFAULT 'company' CHECK (book IN ('company','personal'));

INSERT INTO accounts(code,name,class,is_system,book) VALUES
 ('3900','Opening Balance Equity','Equity',true,'company'),
 ('4200','Land Sale Revenue','Revenue',true,'company'),
 ('4900','Other Income','Revenue',true,'company'),
 ('5400','Cost of Land Sold','Cost of Sales',true,'company'),
 ('6300','Salaries & Wages','Expense',true,'company'),
 ('6400','Marketing & Commission','Expense',true,'company'),
 ('6500','Utilities & Office Running','Expense',true,'company'),
 ('6900','Other Expenses','Expense',true,'company'),
 ('8000','Personal Cash','Asset',true,'personal'),
 ('8010','Personal Bank','Asset',true,'personal'),
 ('8100','Udhaar Given (to receive)','Asset',true,'personal'),
 ('8200','Udhaar Taken (to repay)','Liability',true,'personal'),
 ('8300','Personal Capital','Equity',true,'personal'),
 ('8400','Personal Income','Revenue',true,'personal'),
 ('8500','Personal Expenses','Expense',true,'personal');

-- Each voucher must balance inside every book it touches.
CREATE FUNCTION check_journal_books() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM journal_lines l JOIN accounts a ON a.code=l.account_code
   WHERE l.voucher_id=NEW.voucher_id GROUP BY a.book HAVING sum(l.debit::numeric-l.credit::numeric)<>0) THEN
   RAISE EXCEPTION 'Journal voucher % must balance within the company and personal books.',NEW.voucher_id USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER journal_line_books AFTER INSERT ON journal_lines
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_journal_books();

-- Cash and bank accounts. Each one is a real ledger account; details live here.
CREATE TABLE money_accounts (
 code text PRIMARY KEY REFERENCES accounts(code),
 kind text NOT NULL CHECK (kind IN ('cash','bank')),
 bank_name text NOT NULL DEFAULT '' CHECK (length(bank_name)<=120),
 account_title text NOT NULL DEFAULT '' CHECK (length(account_title)<=120),
 account_number text NOT NULL DEFAULT '' CHECK (length(account_number)<=60),
 notes text NOT NULL DEFAULT '' CHECK (length(notes)<=500),
 created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO money_accounts(code,kind) VALUES ('1000','cash'),('1010','bank'),('8000','cash'),('8010','bank');
REVOKE INSERT,UPDATE,DELETE ON money_accounts FROM baloch_app;
GRANT SELECT ON money_accounts TO baloch_app;

CREATE FUNCTION create_money_account(p_book text,p_kind text,p_name text,p_bank text,p_title text,p_number text,p_notes text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE lo integer; hi integer; next_code integer;
BEGIN
 IF p_book NOT IN ('company','personal') OR p_kind NOT IN ('cash','bank') THEN RAISE EXCEPTION 'Choose a valid account type'; END IF;
 IF length(btrim(coalesce(p_name,''))) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Enter an account name'; END IF;
 PERFORM pg_advisory_xact_lock(782110);
 IF EXISTS(SELECT 1 FROM public.accounts a JOIN public.money_accounts m ON m.code=a.code WHERE a.book=p_book AND a.is_active AND lower(a.name)=lower(btrim(p_name))) THEN
  RAISE EXCEPTION 'An account with this name already exists';
 END IF;
 lo=CASE WHEN p_book='company' THEN 1000 ELSE 8000 END + CASE WHEN p_kind='cash' THEN 1 ELSE 11 END;
 hi=lo + CASE WHEN p_kind='cash' THEN 8 ELSE 88 END;
 SELECT min(g) INTO next_code FROM generate_series(lo,hi) g WHERE NOT EXISTS(SELECT 1 FROM public.accounts WHERE code=g::text);
 IF next_code IS NULL THEN RAISE EXCEPTION 'No more account numbers are available for this type'; END IF;
 INSERT INTO public.accounts(code,name,class,is_system,book) VALUES(next_code::text,btrim(p_name),'Asset',false,p_book);
 INSERT INTO public.money_accounts(code,kind,bank_name,account_title,account_number,notes)
 VALUES(next_code::text,p_kind,btrim(coalesce(p_bank,'')),btrim(coalesce(p_title,'')),btrim(coalesce(p_number,'')),btrim(coalesce(p_notes,'')));
 RETURN next_code::text;
END $$;
REVOKE ALL ON FUNCTION create_money_account(text,text,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_money_account(text,text,text,text,text,text,text) TO baloch_app;

CREATE FUNCTION update_money_account(p_code text,p_name text,p_bank text,p_title text,p_number text,p_notes text,p_active boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE acc public.accounts; balance numeric;
BEGIN
 SELECT a.* INTO acc FROM public.accounts a JOIN public.money_accounts m ON m.code=a.code WHERE a.code=p_code FOR UPDATE OF a;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account not found'; END IF;
 IF length(btrim(coalesce(p_name,''))) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Enter an account name'; END IF;
 IF NOT p_active THEN
  IF acc.is_system THEN RAISE EXCEPTION 'The default cash and bank accounts stay active'; END IF;
  SELECT coalesce(sum(l.debit-l.credit),0) INTO balance FROM public.journal_lines l JOIN public.journal_vouchers v ON v.id=l.voucher_id
   WHERE l.account_code=p_code AND v.status='posted' AND v.reversal_of IS NULL;
  IF balance<>0 THEN RAISE EXCEPTION 'Move the balance out before closing this account'; END IF;
 END IF;
 UPDATE public.accounts SET name=btrim(p_name),is_active=p_active WHERE code=p_code;
 UPDATE public.money_accounts SET bank_name=btrim(coalesce(p_bank,'')),account_title=btrim(coalesce(p_title,'')),
  account_number=btrim(coalesce(p_number,'')),notes=btrim(coalesce(p_notes,'')) WHERE code=p_code;
END $$;
REVOKE ALL ON FUNCTION update_money_account(text,text,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION update_money_account(text,text,text,text,text,text,boolean) TO baloch_app;

-- Personal contacts (for Udhaar) are parties too.
ALTER TABLE parties DROP CONSTRAINT parties_type_check;
ALTER TABLE parties ADD CONSTRAINT parties_type_check CHECK (type IN ('seller','client','supplier','contractor','lender','person','other'));

-- General entries from Add Entry, Bank transfers and the Personal tab.
CREATE TABLE money_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK (kind IN ('expense','bill','pay_party','receive','transfer','opening','journal','personal_expense','personal_deposit','udhaar')),
 book text NOT NULL CHECK (book IN ('company','personal')),
 entry_date date NOT NULL,
 amount bigint NOT NULL CHECK (amount>0),
 data jsonb NOT NULL,
 voucher_id text NOT NULL UNIQUE REFERENCES journal_vouchers(id),
 replaces_id uuid REFERENCES money_entries(id),
 status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','void')),
 created_by uuid NOT NULL DEFAULT nullif(current_setting('app.actor_id',true),'')::uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX money_entries_book ON money_entries(book,entry_date);
REVOKE UPDATE,DELETE ON money_entries FROM baloch_app;
GRANT SELECT,INSERT ON money_entries TO baloch_app;

CREATE FUNCTION void_money_entry(eid uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE vid text;
BEGIN
 SELECT voucher_id INTO vid FROM public.money_entries WHERE id=eid AND status='posted' FOR UPDATE;
 IF vid IS NULL THEN RAISE EXCEPTION 'Entry is missing or already void' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.journal_vouchers WHERE id=vid AND status='void')
    OR NOT EXISTS(SELECT 1 FROM public.journal_vouchers WHERE reversal_of=vid) THEN
  RAISE EXCEPTION 'Reverse the voucher before voiding this entry' USING ERRCODE='23514';
 END IF;
 UPDATE public.money_entries SET status='void' WHERE id=eid;
END $$;
REVOKE ALL ON FUNCTION void_money_entry(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION void_money_entry(uuid) TO baloch_app;

-- Selling a land parcel as-is, with no building on it.
CREATE TABLE land_sales (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL REFERENCES projects(id),
 parcel_id uuid NOT NULL,
 buyer_party_id uuid NOT NULL REFERENCES parties(id),
 sale_date date NOT NULL,
 sale_price bigint NOT NULL CHECK (sale_price>0),
 cost_basis bigint NOT NULL CHECK (cost_basis>=0),
 notes text NOT NULL DEFAULT '',
 voucher_id text NOT NULL UNIQUE REFERENCES journal_vouchers(id),
 status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','void')),
 created_by uuid NOT NULL DEFAULT nullif(current_setting('app.actor_id',true),'')::uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX land_sale_active ON land_sales(project_id,parcel_id) WHERE status='posted';
CREATE TABLE land_sale_receipts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 sale_id uuid NOT NULL REFERENCES land_sales(id),
 received_on date NOT NULL,
 amount bigint NOT NULL CHECK (amount>0),
 deposited_to text NOT NULL REFERENCES accounts(code),
 reference text NOT NULL DEFAULT '',
 notes text NOT NULL DEFAULT '',
 voucher_id text NOT NULL UNIQUE REFERENCES journal_vouchers(id),
 status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','void')),
 created_by uuid NOT NULL DEFAULT nullif(current_setting('app.actor_id',true),'')::uuid REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX land_sale_receipts_sale ON land_sale_receipts(sale_id);
REVOKE UPDATE,DELETE ON land_sales,land_sale_receipts FROM baloch_app;
GRANT SELECT,INSERT ON land_sales,land_sale_receipts TO baloch_app;

CREATE FUNCTION void_land_sale_record(kind text, record_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE tab text; voucher text; state text;
BEGIN
 tab=CASE kind WHEN 'sale' THEN 'land_sales' WHEN 'receipt' THEN 'land_sale_receipts' END;
 IF tab IS NULL THEN RAISE EXCEPTION 'Invalid land sale record type'; END IF;
 EXECUTE format('SELECT voucher_id,status FROM public.%I WHERE id=$1 FOR UPDATE',tab) INTO voucher,state USING record_id;
 IF state IS DISTINCT FROM 'posted' THEN RAISE EXCEPTION 'Record is missing or already void' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.journal_vouchers WHERE id=voucher AND status='void')
    OR NOT EXISTS(SELECT 1 FROM public.journal_vouchers WHERE reversal_of=voucher) THEN
  RAISE EXCEPTION 'Reverse the voucher before voiding this record' USING ERRCODE='23514';
 END IF;
 IF kind='sale' AND EXISTS(SELECT 1 FROM public.land_sale_receipts WHERE sale_id=record_id AND status='posted') THEN
  RAISE EXCEPTION 'Void the buyer''s payments first' USING ERRCODE='23514';
 END IF;
 EXECUTE format('UPDATE public.%I SET status=''void'' WHERE id=$1',tab) USING record_id;
END $$;
REVOKE ALL ON FUNCTION void_land_sale_record(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION void_land_sale_record(text,uuid) TO baloch_app;
