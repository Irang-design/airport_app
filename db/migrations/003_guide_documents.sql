CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE guide_documents (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_file text NOT NULL,
    source_organization text NOT NULL,
    source_url text NOT NULL,
    verified_on date NOT NULL,
    chunk_number integer NOT NULL CHECK (chunk_number >= 0),
    content text NOT NULL,
    embedding vector(1536) NOT NULL,
    UNIQUE (source_file, chunk_number)
);
