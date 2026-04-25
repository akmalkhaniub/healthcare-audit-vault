import { Router } from "express";
import multer from "multer";
import { v4 as uuidv4 } from "uuid";
import { query } from "../db";
import { uploadToS3, getPresignedUrl } from "../lib/s3";
import { generateEmbedding, searchChunks, logAudit } from "../lib/ai";
import { authenticate, AuthRequest } from "../middleware/auth";
import OpenAI from "openai";

export const docRouter = Router();
const upload = multer({ storage: multer.memoryStorage() });
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Upload and index a document
docRouter.post("/upload", authenticate, upload.single("file"), async (req: AuthRequest, res) => {
  if (!req.file || !req.body.patientId || !req.body.title) {
    return res.status(400).json({ error: "Missing file, title, or patientId" });
  }

  const { title, patientId } = req.body;
  const s3Key = `docs/${uuidv4()}-${req.file.originalname}`;

  try {
    // 1. Upload to S3
    await uploadToS3(s3Key, req.file.buffer, req.file.mimetype);

    // 2. Save document record
    const { rows } = await query(
      `INSERT INTO documents (title, s3_key, uploaded_by, patient_id, file_size, mime_type)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [title, s3Key, req.user!.id, patientId, req.file.size, req.file.mimetype]
    );
    const docId = rows[0].id;

    // 3. Simple chunking and embedding (Simulation: splitting by newlines for demo)
    // In a real app, use pdf-parse to extract text first.
    const textContent = req.file.buffer.toString('utf8');
    const chunks = textContent.split('\n\n').filter(c => c.trim().length > 10);

    for (let i = 0; i < chunks.length; i++) {
      const embedding = await generateEmbedding(chunks[i]);
      const vectorStr = `[${embedding.join(",")}]`;
      await query(
        `INSERT INTO document_chunks (document_id, patient_id, chunk_index, content, embedding)
         VALUES ($1, $2, $3, $4, $5::vector)`,
        [docId, patientId, i, chunks[i], vectorStr]
      );
    }

    await logAudit(req.user!.id, req.user!.email, "DOCUMENT_UPLOADED", patientId, docId, { title });
    res.status(201).json({ id: docId, message: "Document indexed successfully" });
  } catch (err: any) {
    console.error(err);
    res.status(500).json({ error: "Upload failed", details: err.message });
  }
});

// List documents for a patient
docRouter.get("/", authenticate, async (req: AuthRequest, res) => {
  const { patientId } = req.query;
  if (!patientId) return res.status(400).json({ error: "patientId required" });

  const { rows } = await query("SELECT * FROM documents WHERE patient_id = $1", [patientId]);
  res.json(rows);
});

// Get secure viewing URL
docRouter.get("/:id/view", authenticate, async (req: AuthRequest, res) => {
  const { rows } = await query("SELECT s3_key, patient_id FROM documents WHERE id = $1", [req.params.id]);
  if (rows.length === 0) return res.status(404).json({ error: "Not found" });

  const url = await getPresignedUrl(rows[0].s3_key);
  await logAudit(req.user!.id, req.user!.email, "DOCUMENT_VIEWED", rows[0].patient_id, req.params.id);
  res.json({ url });
});

// RAG Q&A Route with Streaming
docRouter.post("/ask", authenticate, async (req: AuthRequest, res) => {
  const { patientId, question } = req.body;
  if (!patientId || !question) return res.status(400).json({ error: "Missing patientId or question" });

  try {
    // 1. Retrieve relevant chunks
    const contextChunks = await searchChunks(patientId, question);
    const contextText = contextChunks.map(c => c.content).join("\n---\n");

    // 2. Stream response from OpenAI
    const stream = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      stream: true,
      messages: [
        { role: "system", content: `You are a healthcare assistant. Use the following patient context to answer the question.
          Strictly only use the context provided. If the answer isn't in the context, say you don't know.
          Context:\n${contextText}` },
        { role: "user", content: question }
      ]
    });

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    let fullAnswer = "";
    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content || "";
      fullAnswer += content;
      res.write(`data: ${JSON.stringify({ content })}\n\n`);
    }

    await logAudit(req.user!.id, req.user!.email, "QUESTION_ASKED", patientId, undefined, { question, context_used: contextChunks.length });
    res.write("data: [DONE]\n\n");
    res.end();
  } catch (err: any) {
    res.status(500).json({ error: "Q&A failed" });
  }
});
