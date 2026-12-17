const path = require("path");
const fs = require("fs");
const express = require("express");
const session = require("express-session");
const multer = require("multer");
const bcrypt = require("bcryptjs");
const sqlite3 = require("sqlite3").verbose();
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3000;
const dataDir = path.join(__dirname, "data");
const uploadDir = path.join(__dirname, "uploads");
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(uploadDir, { recursive: true });
const db = new sqlite3.Database(path.join(dataDir, "chioko.sqlite"));

function run(sql, params = []) {
  return new Promise((resolve, reject) => db.run(sql, params, function (error) {
    if (error) reject(error); else resolve({ id: this.lastID, changes: this.changes });
  }));
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => db.all(sql, params, (error, rows) => error ? reject(error) : resolve(rows)));
}

async function initialize() {
  await run("PRAGMA foreign_keys = ON");
  await run("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password TEXT NOT NULL)");
  await run("CREATE TABLE IF NOT EXISTS tracks (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, artist TEXT NOT NULL, audio TEXT NOT NULL, cover TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
  await run("CREATE TABLE IF NOT EXISTS artists (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, bio TEXT, image TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
  await run("CREATE TABLE IF NOT EXISTS news (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
  await run("CREATE TABLE IF NOT EXISTS royalties (id INTEGER PRIMARY KEY AUTOINCREMENT, period TEXT NOT NULL, description TEXT NOT NULL, amount REAL NOT NULL, paid REAL NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");

  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error("ADMIN_PASSWORD is required");
  const existing = await all("SELECT id FROM users WHERE username = ?", [username]);
  if (!existing.length) {
    await run("INSERT INTO users (username, password) VALUES (?, ?)", [username, await bcrypt.hash(password, 12)]);
  }
}

const storage = multer.diskStorage({
  destination: uploadDir,
  filename(_req, file, callback) {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, "_");
    callback(null, `${Date.now()}-${safeName}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 30 * 1024 * 1024 },
  fileFilter(_req, file, callback) {
    const allowed = file.fieldname === "audio"
      ? ["audio/mpeg", "audio/mp3"]
      : ["image/jpeg", "image/png", "image/webp"];
    if (allowed.includes(file.mimetype)) callback(null, true);
    else callback(new Error("Unsupported file type"));
  }
});

app.use(express.json({ limit: "1mb"}));
app.use(session({
  secret: process.env.SESSION_SECRET || "development-only-change-this",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" }
}));
app.use("/uploads", express.static(uploadDir));
app.use(express.static(__dirname, { index: "index.html" }));

function requireAdmin(req, res, next) {
  if (req.session.adminId) return next();
  res.status(401).json({ error: "Sign in required" });
}

app.post("/api/login", async (req, res, next) => {
  try {
    const { username, password } = req.body;
    const users = await all("SELECT * FROM users WHERE username = ?", [username]);
    if (!users.length || !(await bcrypt.compare(password, users[0].password))) {
      return res.status(401).json({ error: "Invalid username or password" });
    }
    req.session.adminId = users[0].id;
    req.session.save((error) => error ? next(error) : res.json({ ok: true }));
  } catch (error) { next(error); }
});

app.post("/api/logout", requireAdmin, (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get("/api/session", (req, res) => res.json({ authenticated: Boolean(req.session.adminId) }));

app.get("/api/catalogue", async (_req, res, next) => {
  try {
    res.json({
      tracks: await all("SELECT * FROM tracks ORDER BY id DESC"),
      artists: await all("SELECT * FROM artists ORDER BY id DESC"),
      news: await all("SELECT * FROM news ORDER BY id DESC")
    });
  } catch (error) { next(error); }
});

app.post("/api/tracks", requireAdmin, upload.fields([{ name: "audio", maxCount: 1 }, { name: "cover", maxCount: 1 }]), async (req, res, next) => {
  try {
    const audio = req.files.audio?.[0];
    if (!audio) return res.status(400).json({ error: "MP3 audio is required" });
    const cover = req.files.cover?.[0];
    const result = await run("INSERT INTO tracks (title, artist, audio, cover) VALUES (?, ?, ?, ?)",
      [req.body.title.trim(), req.body.artist.trim(), `/uploads/${audio.filename}`, cover ? `/uploads/${cover.filename}` : null]);
    res.status(201).json({ id: result.id });
  } catch (error) { next(error); }
});

app.post("/api/artists", requireAdmin, upload.single("image"), async (req, res, next) => {
  try {
    const image = req.file ? `/uploads/${req.file.filename}` : null;
    const result = await run("INSERT INTO artists (name, bio, image) VALUES (?, ?, ?)", [req.body.name.trim(), req.body.bio?.trim() || "", image]);
    res.status(201).json({ id: result.id });
  } catch (error) { next(error); }
});

app.post("/api/news", requireAdmin, async (req, res, next) => {
  try {
    const result = await run("INSERT INTO news (title, body) VALUES (?, ?)", [req.body.title.trim(), req.body.body.trim()]);
    res.status(201).json({ id: result.id });
  } catch (error) { next(error); }
});

app.post("/api/royalties", requireAdmin, async (req, res, next) => {
  try {
    const amount = Number(req.body.amount);
    const paid = Number(req.body.paid);
    if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(paid) || paid < 0) {
      return res.status(400).json({ error: "Enter valid earnings and paid amounts" });
    }
    const result = await run("INSERT INTO royalties (period, description, amount, paid) VALUES (?, ?, ?, ?)",
      [req.body.period.trim(), req.body.description.trim(), amount, paid]);
    res.status(201).json({ id: result.id });
  } catch (error) { next(error); }
});

app.get("/api/royalties", requireAdmin, async (_req, res, next) => {
  try { res.json(await all("SELECT * FROM royalties ORDER BY id DESC")); } catch (error) { next(error); }
});

app.delete("/api/:type/:id", requireAdmin, async (req, res, next) => {
  try {
    const table = req.params.type;
    if (!["tracks", "artists", "news"].includes(table)) {
      return res.status(400).json({ error: "Invalid content type" });
    }
    const rows = await all(`SELECT * FROM ${table} WHERE id = ?`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Not found" });
    const row = rows[0];
    for (const file of [row.audio, row.cover, row.image]) {
      if (file && file.startsWith("/uploads/")) fs.unlink(path.join(uploadDir, path.basename(file)), () => {});
    }
    await run(`DELETE FROM ${table} WHERE id = ?`, [req.params.id]);
    res.json({ ok: true });
  } catch (error) { next(error); }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(error.status || 500).json({ error: error.message || "Server error" });
});

initialize().then(() => app.listen(PORT, () => console.log(`CHIOKO NATION listening on http://localhost:${PORT}`))).catch((error) => {
  console.error(error);
  process.exit(1);
});
