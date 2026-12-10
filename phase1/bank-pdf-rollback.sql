-- Wave 1 (Browser Run) rollback: drops ONLY the PDF render log. Run after cfplat-bank is rolled back to ac3c759d/4a0d11a2.
-- npx wrangler d1 execute cfplat-core --remote --file bank-pdf-rollback.sql
DROP TABLE IF EXISTS bank_pdf_renders;
