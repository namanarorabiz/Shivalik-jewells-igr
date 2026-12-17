
CREATE TABLE business_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE invoice_sequences(financial_year TEXT PRIMARY KEY,sequence_number INTEGER NOT NULL,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE invoices(
id TEXT PRIMARY KEY, invoice_number TEXT UNIQUE NOT NULL, invoice_date TEXT NOT NULL, financial_year TEXT NOT NULL,
customer_name TEXT,customer_address TEXT,customer_phone TEXT,customer_gstin TEXT,customer_state TEXT,customer_state_code TEXT,place_of_supply TEXT,
transport TEXT,gr_number TEXT,transport_phone TEXT,
subtotal INTEGER,making_charges INTEGER,taxable_amount INTEGER,cgst_rate INTEGER,cgst_amount INTEGER,sgst_rate INTEGER,sgst_amount INTEGER,igst_rate INTEGER,igst_amount INTEGER,round_off INTEGER,grand_total INTEGER,amount_in_words TEXT,
business_snapshot TEXT NOT NULL,invoice_snapshot TEXT NOT NULL,pdf_template_version INTEGER DEFAULT 1,idempotency_key TEXT UNIQUE NOT NULL,
status TEXT DEFAULT 'Issued' CHECK(status IN ('Issued','Cancelled')), cancellation_reason TEXT,cancelled_at TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX invoice_dates ON invoices(invoice_date,status);
CREATE INDEX invoice_customers ON invoices(customer_name);
CREATE TABLE invoice_items(id INTEGER PRIMARY KEY,invoice_id TEXT NOT NULL REFERENCES invoices(id),serial_number INTEGER,description TEXT,hsn_code TEXT,quantity INTEGER,unit TEXT,rate INTEGER,amount INTEGER, UNIQUE(invoice_id,serial_number));
CREATE TABLE audit_logs(id INTEGER PRIMARY KEY,invoice_id TEXT REFERENCES invoices(id),action TEXT,details TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX logs_by_invoice ON audit_logs(invoice_id);
CREATE TRIGGER log_cancel AFTER UPDATE OF status ON invoices WHEN NEW.status='Cancelled'
BEGIN INSERT INTO audit_logs(invoice_id,action,details) VALUES(NEW.id,'Cancelled',NEW.cancellation_reason); END;
