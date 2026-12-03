const express = require("express");
const cors = require("cors");
const path = require("path");
const Database = require("better-sqlite3");
const fs = require("fs");

const app = express();

// Server online akan memberikan PORT melalui environment variable.
// Jika tidak ada, gunakan 3000 saat pengujian lokal.
const PORT = process.env.PORT || 3000;

// =====================================
// MIDDLEWARE
// =====================================

app.use(cors());
app.use(express.json());

// =====================================
// FRONTEND
// =====================================

// Folder frontend:
// DESTRO-Dashboard/frontend
app.use(express.static(path.join(__dirname, "../frontend")));

// =====================================
// DATABASE
// =====================================

// Lokasi database:
// DESTRO-Dashboard/database/destro.db
const databaseDir = path.join(__dirname, "../database");

if (!fs.existsSync(databaseDir)) {
  fs.mkdirSync(databaseDir, { recursive: true });
}

const databasePath = path.join(databaseDir, "destro.db");
const db = new Database(databasePath);

// =====================================
// MEMBUAT TABEL
// =====================================

db.prepare(
  `
  CREATE TABLE IF NOT EXISTS sensor_data (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    node_id TEXT NOT NULL,
    water_level REAL,
    rainfall REAL,
    battery REAL,
    rssi INTEGER,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`,
).run();

// =====================================
// API UTAMA
// =====================================

app.get("/", (req, res) => {
  res.json({
    message: "DESTRO API berhasil berjalan",
    status: "online",
  });
});

// =====================================
// API DATA MONITORING
// =====================================

app.get("/api/data", (req, res) => {
  const data = {
    system_status: "AMAN",

    node1: {
      node_id: "NODE_01",
      location: "Hulu Batang Kuranji",
      status: "ONLINE",
      water_level: 1.8,
      rainfall: 32.5,
      battery: 12.4,
      rssi: -65,
    },

    node2: {
      node_id: "NODE_02",
      location: "Hilir Batang Kuranji",
      status: "ONLINE",
      water_level: 0.85,
      rainfall: null,
      battery: 12.1,
      rssi: -68,
    },
  };

  res.json(data);
});

// =====================================
// MENYIMPAN DATA SENSOR
// =====================================

app.post("/api/sensor", (req, res) => {
  try {
    const { node_id, water_level, rainfall, battery, rssi } = req.body;

    // Validasi sederhana
    if (!node_id) {
      return res.status(400).json({
        success: false,
        message: "node_id wajib diisi",
      });
    }

    const statement = db.prepare(`
      INSERT INTO sensor_data
      (node_id, water_level, rainfall, battery, rssi)
      VALUES (?, ?, ?, ?, ?)
    `);

    const result = statement.run(node_id, water_level, rainfall, battery, rssi);

    res.json({
      success: true,

      message: "Data sensor berhasil disimpan",

      id: result.lastInsertRowid,
    });
  } catch (error) {
    console.error("Gagal menyimpan data:", error);

    res.status(500).json({
      success: false,

      message: "Gagal menyimpan data sensor",
    });
  }
});

// =====================================
// MENGAMBIL DATA HISTORI
// =====================================

app.get("/api/history", (req, res) => {
  const rows = db
    .prepare(
      `
      SELECT *
      FROM sensor_data
      ORDER BY timestamp DESC
      LIMIT 100
    `,
    )
    .all();

  res.json(rows);
});

// =====================================
// MENGAMBIL DATA TERBARU BERDASARKAN NODE
// =====================================

app.get("/api/latest/:node_id", (req, res) => {
  const node_id = req.params.node_id;

  const data = db
    .prepare(
      `
      SELECT *
      FROM sensor_data
      WHERE node_id = ?
      ORDER BY timestamp DESC
      LIMIT 1
    `,
    )
    .get(node_id);

  if (!data) {
    return res.status(404).json({
      success: false,

      message: "Data node belum tersedia",
    });
  }

  res.json(data);
});

// =====================================
// MENJALANKAN SERVER
// =====================================

app.listen(PORT, "0.0.0.0", () => {
  console.log(`
========================================
 DESTRO API
 Server berjalan pada port ${PORT}
========================================
  `);
});
