-- cfplat-bank rollback: drops ONLY the bank_* tables in cfplat-core (store/portal tables untouched). Irreversible for bank data (synthetic).
-- Run only after the cfplat-bank Worker is deleted or detached:  npx wrangler d1 execute cfplat-core --remote --file bank-rollback.sql
DROP TABLE IF EXISTS bank_pdf_renders;
DROP TABLE IF EXISTS bank_ai_calls;
DROP TABLE IF EXISTS bank_audit;
DROP TABLE IF EXISTS bank_deposits;
DROP TABLE IF EXISTS bank_reviews;
DROP TABLE IF EXISTS bank_txns;
DROP TABLE IF EXISTS bank_transfers;
DROP TABLE IF EXISTS bank_payees;
DROP TABLE IF EXISTS bank_accounts;
DROP TABLE IF EXISTS bank_auth_codes;
DROP TABLE IF EXISTS bank_sessions;
DROP TABLE IF EXISTS bank_customers;
