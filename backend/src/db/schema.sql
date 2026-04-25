-- ============================================================
-- Healthcare Audit Vault — Database Migration
-- Uses pgvector for in-database RAG (no external Pinecone needed)
-- Immutable audit log enforced by a PostgreSQL trigger
-- ============================================================

-- Enable the pgvector extension for semantic search
CREATE EXTENSION IF NOT EXISTS vector;

-- ── Users (RBAC) ────────────────────────────────────────────
CREATE TYPE user_role AS ENUM ('ADMIN', 'CLINICIAN', 'VIEWER');

CREATE TABLE IF NOT EXISTS users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       TEXT UNIQUE NOT NULL,
  name        TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role        user_role NOT NULL DEFAULT 'VIEWER',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Documents ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS documents (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title       TEXT NOT NULL,
  s3_key      TEXT NOT NULL,           -- S3 object key (never exposed directly)
  uploaded_by UUID NOT NULL REFERENCES users(id),
  patient_id  TEXT NOT NULL,           -- Multi-tenancy: isolate by patient
  file_size   BIGINT NOT NULL,
  mime_type   TEXT NOT NULL DEFAULT 'application/pdf',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Document Chunks (for RAG) ────────────────────────────────
-- Each document is split into chunks; embeddings stored as vectors
CREATE TABLE IF NOT EXISTS document_chunks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  patient_id  TEXT NOT NULL,           -- Denormalised for fast filtered search
  chunk_index INTEGER NOT NULL,
  content     TEXT NOT NULL,
  -- 1536-dim vector for text-embedding-3-small
  embedding   vector(1536),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- HNSW index for fast approximate nearest-neighbour search
CREATE INDEX IF NOT EXISTS idx_chunks_embedding
  ON document_chunks USING hnsw (embedding vector_cosine_ops);

-- Index for patient-scoped filtering (mandatory before vector search)
CREATE INDEX IF NOT EXISTS idx_chunks_patient
  ON document_chunks (patient_id);

-- ── Immutable Audit Log ──────────────────────────────────────
-- Append-only — no UPDATE or DELETE allowed (enforced by trigger below)
CREATE TABLE IF NOT EXISTS audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  user_id     UUID REFERENCES users(id),
  user_email  TEXT NOT NULL,
  action      TEXT NOT NULL,         -- e.g. 'DOCUMENT_VIEWED', 'QUESTION_ASKED'
  resource_id TEXT,                  -- document_id or null
  patient_id  TEXT,
  metadata    JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent UPDATE or DELETE on audit_logs — append-only guarantee
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only — updates and deletes are forbidden';
END;
$$;

CREATE TRIGGER audit_log_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- ── Demo indexes ──────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_documents_patient ON documents (patient_id);
CREATE INDEX IF NOT EXISTS idx_documents_uploader ON documents (uploaded_by);
