import OpenAI from "openai";
import { query } from "../db";
import dotenv from "dotenv";

dotenv.config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export const generateEmbedding = async (text: string) => {
  const response = await openai.embeddings.create({
    model: "text-embedding-3-small",
    input: text,
  });
  return response.data[0].embedding;
};

export const searchChunks = async (patientId: string, userQuery: string, limit = 5) => {
  const embedding = await generateEmbedding(userQuery);
  const vectorStr = `[${embedding.join(",")}]`;

  // Semantic search using pgvector's cosine distance operator (<=>)
  // Filtering by patient_id is mandatory for security/performance
  const { rows } = await query(
    `SELECT content, 1 - (embedding <=> $1::vector) as similarity
     FROM document_chunks
     WHERE patient_id = $2
     ORDER BY embedding <=> $1::vector
     LIMIT $3`,
    [vectorStr, patientId, limit]
  );

  return rows;
};

export const logAudit = async (
  userId: string | null,
  userEmail: string,
  action: string,
  patientId?: string,
  resourceId?: string,
  metadata: any = {}
) => {
  await query(
    `INSERT INTO audit_logs (user_id, user_email, action, patient_id, resource_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, userEmail, action, patientId, resourceId, JSON.stringify(metadata)]
  );
};
