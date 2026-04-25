import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { query } from "../db";

export const authRouter = Router();

authRouter.post("/register", async (req, res) => {
  const { email, name, password, role } = req.body;
  const hash = await bcrypt.hash(password, 10);

  try {
    const { rows } = await query(
      "INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, email, role",
      [email, name, hash, role || "VIEWER"]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(400).json({ error: "Email already exists" });
  }
});

authRouter.post("/login", async (req, res) => {
  const { email, password } = req.body;
  const { rows } = await query("SELECT * FROM users WHERE email = $1", [email]);
  const user = rows[0];

  if (user && (await bcrypt.compare(password, user.password_hash))) {
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET!,
      { expiresIn: "8h" }
    );
    res.json({ token, user: { id: user.id, email: user.email, role: user.role, name: user.name } });
  } else {
    res.status(401).json({ error: "Invalid credentials" });
  }
});
