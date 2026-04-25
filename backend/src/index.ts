import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { authRouter } from "./routes/auth";
import { docRouter } from "./routes/docs";
import { authenticate, authorize } from "./middleware/auth";
import { query } from "./db";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5001;

app.use(cors());
app.use(express.json());

// Routes
app.use("/api/auth", authRouter);
app.use("/api/docs", docRouter);

// Audit Log Route (Admin only)
app.get("/api/admin/audit", authenticate, authorize(["ADMIN"]), async (req, res) => {
  const { rows } = await query("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100");
  res.json(rows);
});

app.get("/health", (req, res) => {
  res.json({ status: "healthy", service: "healthcare-audit-vault" });
});

app.listen(PORT, () => {
  console.log(`🛡️ Healthcare Audit Vault running on port ${PORT}`);
});
