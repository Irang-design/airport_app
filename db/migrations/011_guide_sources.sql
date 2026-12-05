ALTER TABLE guide_documents
    ADD COLUMN document_title text,
    ADD COLUMN sources jsonb;
