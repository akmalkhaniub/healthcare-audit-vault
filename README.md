# Healthcare Audit Vault

> **Portfolio Project 3** — Targeting high-security healthcare & compliance roles  
> Tech: Next.js · Node.js · TypeScript · PostgreSQL · pgvector · OpenAI · AWS S3 · Docker

A secure, HIPAA-compliant document storage and clinical Q&A vault that implements Retrieval-Augmented Generation (RAG) using PostgreSQL and pgvector. It features role-based access control, S3 signed URLs, and immutable database-level audit logs to ensure patient data privacy and tamper-proof trace compliance.

---

## 🎯 What This Project Demonstrates

This project focuses on **security, compliance, and correctness** in a healthcare context.
- **RAG with pgvector** — In-database semantic search using OpenAI embeddings and Postgres HNSW index. No external vector DB required.
- **Immutable Audit Logging** — Enforced at the database level with a PostgreSQL trigger. Logs cannot be updated or deleted.
- **Role-Based Access Control (RBAC)** — Strict user roles (ADMIN, CLINICIAN, VIEWER) and patient-level data isolation.
- **Secure Document Handling** — Files stored in private S3 buckets; accessible only via short-lived **Signed URLs**.
- **Streaming AI Responses** — Real-time Q&A using Server-Sent Events (SSE).

---

## 🏗️ Architecture

```
┌─────────────────────────┐     ┌──────────────────────────────────────────────┐
│  Next.js Frontend        │────▶│  Node.js API                                 │
│  (Vault Dashboard)       │     │  - JWT Auth + RBAC Middleware                │
│  - Document Listing      │     │  - S3 Signed URL Generation                  │
│  - Streaming Chat        │     │  - Document Chunking & Embedding             │
└─────────────────────────┘     └──────────────────────┬───────────────────────┘
                                                       │
                                        ┌──────────────┴──────────────┐
              ┌─────────────────────────▼──────────────────────────┐  │
              │  PostgreSQL (with pgvector)                        │  │  ┌───────────┐
              │  - documents (Metadata)                            │  └─▶│  AWS S3    │
              │  - document_chunks (1536-dim vectors)              │     │ (Storage)   │
              │  - audit_logs (Append-only Trigger)                │     └───────────┘
              └────────────────────────────────────────────────────┘
```

---

## 🚀 Quick Start

### Prerequisites
- Node.js 20+
- Docker & Docker Compose
- OpenAI API Key
- AWS Credentials (or LocalStack)

### 1. Setup Environment

```bash
cd backend
cp .env.example .env
# Set your OPENAI_API_KEY and DATABASE_URL
```

### 2. Start Services

```bash
docker compose up -d
```

### 3. Run Migrations

```bash
cd backend
npm run db:migrate
```

### 4. Run Development Servers

```bash
# Backend
cd backend && npm run dev

# Frontend
cd frontend && npm run dev
```

Open [http://localhost:3001](http://localhost:3001)

---

## 💡 Technical Deep Dive

### 1. Immutable Audit Log (The "Correctness" requirement)
We use a PostgreSQL trigger to ensure audit records are legally defensible and tamper-proof:
```sql
CREATE TRIGGER audit_log_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
```

### 2. Semantic Search (pgvector)
Unlike simple keyword search, pgvector allows finding contextually relevant information:
```sql
SELECT content FROM document_chunks
WHERE patient_id = $1
ORDER BY embedding <=> $2::vector
LIMIT 5
```

### 3. S3 Signed URLs
We never expose the direct file URL. We generate a one-hour temporary link:
```typescript
const command = new GetObjectCommand({ Bucket, Key });
const url = await getSignedUrl(s3Client, command, { expiresIn: 3600 });
```

---

## 📁 Project Structure

```
healthcare-audit-vault/
├── backend/
│   ├── src/
│   │   ├── db/          # Postgres pool & migration
│   │   ├── lib/         # S3, AI/RAG, Audit utils
│   │   ├── middleware/  # JWT & RBAC
│   │   └── routes/      # Auth & Doc API
│   └── Dockerfile
├── frontend/
│   ├── src/app/         # Next.js Dashboard
│   └── Dockerfile
└── docker-compose.yml
```
