import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = new Database("windpunch.db");

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    password TEXT,
    plan TEXT DEFAULT 'free',
    prompts_used INTEGER DEFAULT 0,
    last_reset TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
`);

// Migration: Ensure email and password columns exist if table was created earlier
try {
  db.exec("ALTER TABLE users ADD COLUMN email TEXT UNIQUE");
} catch (e) {}
try {
  db.exec("ALTER TABLE users ADD COLUMN password TEXT");
} catch (e) {}

db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    role TEXT,
    content TEXT,
    power_mode TEXT,
    timestamp INTEGER,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS promo_codes (
    code TEXT PRIMARY KEY,
    plan TEXT
  );

  -- Seed some promo codes
  INSERT OR IGNORE INTO promo_codes (code, plan) VALUES ('WINDPRO', 'pro');
  INSERT OR IGNORE INTO promo_codes (code, plan) VALUES ('WINDFULL', 'full');
  INSERT OR IGNORE INTO promo_codes (code, plan) VALUES ('2026', 'full');
`);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Auth Routes
  app.post("/api/signup", (req, res) => {
    const { email, password } = req.body;
    try {
      // Check if email already exists first to give a better message
      const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
      if (existing) {
        return res.status(400).json({ error: "This email is already registered. Please sign in instead." });
      }
      
      const id = Math.random().toString(36).substring(7);
      db.prepare("INSERT INTO users (id, email, password) VALUES (?, ?, ?)").run(id, email, password);
      res.json({ success: true, userId: id });
    } catch (err) {
      console.error("Signup Error:", err);
      res.status(500).json({ error: "Failed to create account. Please try again." });
    }
  });

  app.post("/api/login", (req, res) => {
    const { email, password } = req.body;
    const user = db.prepare("SELECT * FROM users WHERE email = ? AND password = ?").get(email, password) as any;
    if (!user) return res.status(401).json({ error: "Invalid credentials." });
    res.json(user);
  });

  // API Routes
  app.get("/api/user/:id", (req, res) => {
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.params.id) as any;
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(user);
  });

  app.get("/api/messages/:userId", (req, res) => {
    const messages = db.prepare("SELECT * FROM messages WHERE user_id = ? ORDER BY timestamp ASC").all(req.params.userId);
    res.json(messages);
  });

  app.post("/api/messages", (req, res) => {
    const { userId, role, content, powerMode } = req.body;
    const id = Math.random().toString(36).substring(7);
    db.prepare("INSERT INTO messages (id, user_id, role, content, power_mode, timestamp) VALUES (?, ?, ?, ?, ?, ?)").run(
      id, userId, role, content, powerMode, Date.now()
    );
    res.json({ success: true });
  });

  app.post("/api/use-prompt", (req, res) => {
    const { userId } = req.body;
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as any;
    
    const limits: Record<string, number> = {
      'free': 10,
      'pro': 100,
      'full': 500
    };

    if (user.prompts_used >= limits[user.plan]) {
      return res.status(403).json({ error: "Prompt limit reached for your plan." });
    }

    db.prepare("UPDATE users SET prompts_used = prompts_used + 1 WHERE id = ?").run(userId);
    res.json({ success: true, prompts_used: user.prompts_used + 1 });
  });

  app.post("/api/promo", (req, res) => {
    const { code, userId } = req.body;
    const promo = db.prepare("SELECT * FROM promo_codes WHERE code = ?").get(code) as any;

    if (!promo) {
      return res.status(404).json({ error: "Invalid promo code." });
    }

    db.prepare("UPDATE users SET plan = ?, prompts_used = 0 WHERE id = ?").run(promo.plan, userId);
    res.json({ success: true, plan: promo.plan });
  });

  app.post("/api/upgrade", (req, res) => {
    const { plan, userId } = req.body;
    if (!['pro', 'full'].includes(plan)) {
      return res.status(400).json({ error: "Invalid plan." });
    }

    db.prepare("UPDATE users SET plan = ?, prompts_used = 0 WHERE id = ?").run(plan, userId);
    res.json({ success: true, plan });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Windpunch Server running on http://localhost:${PORT}`);
  });
}

startServer();
