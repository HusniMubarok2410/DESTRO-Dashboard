const express = require("express");
const cors = require("cors");
const path = require("path");
const https = require("https");
const Database = require("better-sqlite3");
const fs = require("fs");
const ExcelJS = require("exceljs");

const app = express();
const PORT = process.env.PORT || 3000;

// =====================================
// KONFIGURASI WHATSAPP GATEWAY (FONNTE)
// Isi Token Device & ID Grup (@g.us) dari akun Fonnte Anda,
// atau atur melalui Environment Variables di Railway.
// =====================================
const FONNTE_TOKEN = process.env.FONNTE_TOKEN || "6CNFipNXYnskYTZ772y3";
const FONNTE_GROUP_ID = process.env.FONNTE_GROUP_ID || "120363433649635799@g.us";

// =====================================
// KONFIGURASI AMBANG BATAS (THRESHOLD)
// Rujukan: Tinggi sensor 2,00 m (blind spot 0,20 m) & Standar Hujan BMKG
// =====================================
const THRESHOLD = {
  WATER_SIAGA_M: 0.5, // >= 50 cm (0,50 m) -> SIAGA
  WATER_BAHAYA_M: 1.0, // >= 100 cm (1,00 m) -> BAHAYA
  RAIN_LEBAT_MMH: 10.0, // >= 10 mm/jam (Hujan Lebat BMKG) -> SIAGA
  RAIN_EKSTREM_MMH: 20.0, // > 20 mm/jam (Hujan Sangat Lebat BMKG) -> BAHAYA (jika TMA >= 0,40 m)
  OFFLINE_TIMEOUT_MS: 30000, // 30 detik tanpa data -> NODE OFFLINE (Fail-Safe)
  WA_COOLDOWN_MS: 180000, // Jeda pengingat ulang 3 menit (anti-spam)
};

// =====================================
// MIDDLEWARE & FRONTEND
// =====================================
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "../frontend")));

// =====================================
// DATABASE SQLITE
// =====================================
const databaseDir = path.join(__dirname, "../database");
if (!fs.existsSync(databaseDir)) {
  fs.mkdirSync(databaseDir, { recursive: true });
}

const databasePath = path.join(databaseDir, "destro.db");
const db = new Database(databasePath);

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
// STATE PELACAKAN NOTIFIKASI & FAIL-SAFE
// =====================================
const nodeState = {
  NODE_01: { lastStatus: "OFFLINE", lastSeenMs: 0, lastWaAlertMs: 0, everSeen: false },
  NODE_02: { lastStatus: "OFFLINE", lastSeenMs: 0, lastWaAlertMs: 0, everSeen: false },
};

function klasifikasiStatus(waterLevelM, rainfallMmh) {
  const wl = Number(waterLevelM);
  const rf = rainfallMmh !== null && rainfallMmh !== undefined ? Number(rainfallMmh) : 0;

  if (!Number.isFinite(wl) || wl < 0) {
    return "SENSOR ERROR";
  }

  if (wl >= THRESHOLD.WATER_BAHAYA_M || (rf > THRESHOLD.RAIN_EKSTREM_MMH && wl >= 0.4)) {
    return "BAHAYA";
  }

  if (wl >= THRESHOLD.WATER_SIAGA_M || rf >= THRESHOLD.RAIN_LEBAT_MMH) {
    return "SIAGA";
  }

  return "AMAN";
}

function formatWaktuWIB() {
  return (
    new Date().toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }) + " WIB"
  );
}

// =====================================
// FUNGSI KIRIM PESAN GRUP WHATSAPP (FONNTE API)
// =====================================
function kirimPesanWhatsApp(pesan) {
  if (!FONNTE_TOKEN || FONNTE_TOKEN.startsWith("ISI_TOKEN")) {
    console.log("[WA-SKIP] Token Fonnte belum diisi. Pesan:", pesan.replace(/\n/g, " | "));
    return Promise.resolve({ skipped: true });
  }

  const payload = JSON.stringify({
    target: FONNTE_GROUP_ID,
    message: pesan,
  });

  const options = {
    hostname: "api.fonnte.com",
    path: "/send",
    method: "POST",
    headers: {
      Authorization: FONNTE_TOKEN,
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(payload),
    },
  };

  return new Promise((resolve) => {
    const req = https.request(options, (res) => {
      let body = "";
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => {
        console.log(`[WA-FONNTE] HTTP ${res.statusCode}:`, body);
        resolve({ statusCode: res.statusCode, body });
      });
    });

    req.on("error", (err) => {
      console.error("[WA-ERROR] Gagal menghubungi Fonnte:", err.message);
      resolve({ error: err.message });
    });

    req.setTimeout(8000, () => {
      req.destroy();
      console.error("[WA-TIMEOUT] Koneksi ke Fonnte melebihi 8 detik");
      resolve({ timeout: true });
    });

    req.write(payload);
    req.end();
  });
}

function evaluasiDanKirimNotifikasi(nodeId, waterLevel, rainfall, battery, rssi) {
  if (!nodeState[nodeId]) {
    nodeState[nodeId] = { lastStatus: "OFFLINE", lastSeenMs: 0, lastWaAlertMs: 0, everSeen: false };
  }

  const state = nodeState[nodeId];
  const now = Date.now();
  const statusBaru = klasifikasiStatus(waterLevel, rainfall);
  const statusLama = state.lastStatus;
  const namaLokasi = nodeId === "NODE_01" ? "NODE 01 (Hulu Batang Kuranji)" : "NODE 02 (Hilir Permukiman Batu Busuak)";

  state.lastSeenMs = now;
  state.everSeen = true;

  const berubahStatus = statusBaru !== statusLama;
  const cooldownHabis = now - state.lastWaAlertMs >= THRESHOLD.WA_COOLDOWN_MS;

  // 1. Kirim peringatan jika masuk SIAGA / BAHAYA / SENSOR ERROR
  if ((statusBaru === "SIAGA" || statusBaru === "BAHAYA" || statusBaru === "SENSOR ERROR") && (berubahStatus || cooldownHabis)) {
    state.lastWaAlertMs = now;

    const headerAlert = statusBaru === "BAHAYA" ? "🚨 *PERINGATAN DARURAT: STATUS BAHAYA GALODO* 🚨" : statusBaru === "SIAGA" ? "⚠️ *PERINGATAN DINI: STATUS SIAGA BANJIR* ⚠️" : "🔧 *GANGGUAN PERANGKAT: SENSOR ERROR* 🔧";

    const arahanWarga =
      statusBaru === "BAHAYA"
        ? "Segera lakukan EVAKUASI MANDIRI ke titik kumpul aman yang lebih tinggi!"
        : statusBaru === "SIAGA"
          ? "Harap warga bantaran sungai meningkatkan kewaspadaan dan memantau kondisi aliran."
          : "Petugas/teknisi harap memeriksa sensor ultrasonik pada titik pemantauan.";

    const pesan =
      `${headerAlert}\n\n` +
      `📍 *Titik Pantau:* ${namaLokasi}\n` +
      `🌊 *Tinggi Muka Air:* ${Number(waterLevel).toFixed(2)} m (${(Number(waterLevel) * 100).toFixed(0)} cm)\n` +
      `🌧️ *Intensitas Hujan:* ${rainfall !== null && rainfall !== undefined ? Number(rainfall).toFixed(1) + " mm/jam" : "-"}\n` +
      `🔋 *Baterai / Sinyal:* ${battery ?? "-"} V | ${rssi ?? "-"} dBm\n` +
      `🕒 *Waktu:* ${formatWaktuWIB()}\n\n` +
      `📢 *Tindakan:* ${arahanWarga}\n` +
      `🌐 *Dashboard Live:* https://destro-dashboard-production.up.railway.app`;

    kirimPesanWhatsApp(pesan);
  }

  // 2. Kirim informasi pemulihan jika kembali AMAN setelah sebelumnya SIAGA/BAHAYA
  if (statusBaru === "AMAN" && (statusLama === "SIAGA" || statusLama === "BAHAYA")) {
    state.lastWaAlertMs = now;
    const pesanAman =
      `✅ *INFORMASI PEMULIHAN: STATUS KEMBALI AMAN*\n\n` +
      `📍 *Titik Pantau:* ${namaLokasi}\n` +
      `🌊 *Tinggi Muka Air:* ${Number(waterLevel).toFixed(2)} m (${(Number(waterLevel) * 100).toFixed(0)} cm)\n` +
      `🕒 *Waktu:* ${formatWaktuWIB()}\n\n` +
      `Kondisi muka air telah menurun di bawah ambang batas siaga. Tetap pantau informasi resmi.`;

    kirimPesanWhatsApp(pesanAman);
  }

  state.lastStatus = statusBaru;
}

// =====================================
// FAIL-SAFE WATCHDOG: DETEKSI NODE OFFLINE (> 30 DETIK)
// =====================================
setInterval(() => {
  const now = Date.now();
  Object.keys(nodeState).forEach((nodeId) => {
    const state = nodeState[nodeId];
    if (state.everSeen && state.lastStatus !== "OFFLINE") {
      if (now - state.lastSeenMs > THRESHOLD.OFFLINE_TIMEOUT_MS) {
        state.lastStatus = "OFFLINE";
        const namaLokasi = nodeId === "NODE_01" ? "NODE 01 (Hulu)" : "NODE 02 (Hilir Permukiman)";
        const pesanOffline =
          `📡 *PERINGATAN TEKNIS: ${nodeId} OFFLINE*\n\n` +
          `📍 *Lokasi:* ${namaLokasi}\n` +
          `⏱️ *Status:* Tidak ada data diterima lebih dari 30 detik (gangguan sinyal 4G / daya).\n` +
          `🕒 *Waktu:* ${formatWaktuWIB()}\n\n` +
          `⚠️ *Catatan Fail-Safe:* Sistem tidak menampilkan status Aman selama koneksi terputus. Peringatan sirine & lampu strobo lokal tetap bekerja otonom di lapangan.`;

        kirimPesanWhatsApp(pesanOffline);
      }
    }
  });
}, 10000);

// =====================================
// ROUTES API
// =====================================
app.get("/api/health", (req, res) => {
  res.json({
    message: "DESTRO API & WhatsApp Gateway aktif",
    status: "online",
    wa_configured: !FONNTE_TOKEN.startsWith("ISI_TOKEN"),
    nodes: nodeState,
  });
});

// Endpoint uji coba pengiriman WhatsApp instan (untuk verifikasi & dokumentasi)
app.get("/api/test-wa", async (req, res) => {
  const pesanUji = `🧪 *UJI COBA NOTIFIKASI SISTEM DESTRO*\n\n` + `Koneksi Server Railway ➡️ WhatsApp Gateway (Fonnte) ➡️ Grup Warga Batu Busuak berhasil terhubung.\n` + `🕒 *Waktu Uji:* ${formatWaktuWIB()}`;

  const result = await kirimPesanWhatsApp(pesanUji);
  res.json({
    success: true,
    message: "Permintaan uji WhatsApp telah diproses",
    fonnte_response: result,
  });
});

// Menyimpan data sensor dari ESP32
app.post("/api/sensor", (req, res) => {
  try {
    const { node_id, water_level, rainfall, battery, rssi } = req.body;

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

    // Evaluasi status & kirim notifikasi Grup WhatsApp bila memenuhi kriteria
    evaluasiDanKirimNotifikasi(node_id, water_level, rainfall, battery, rssi);

    res.json({
      success: true,
      message: "Data sensor berhasil disimpan",
      id: result.lastInsertRowid,
      status_terdeteksi: klasifikasiStatus(water_level, rainfall),
    });
  } catch (error) {
    console.error("Gagal menyimpan data:", error);
    res.status(500).json({
      success: false,
      message: "Gagal menyimpan data sensor",
    });
  }
});

// Mengambil data histori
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

// Mengambil data terbaru berdasarkan node
// =====================================
// Mengambil data terbaru berdasarkan node
app.get("/api/latest/:node_id", (req, res) => {
  const node_id = req.params.node_id;

  try {
    const data = db
      .prepare(
        `
      SELECT *
      FROM sensor_data
      WHERE node_id = ?
      ORDER BY timestamp DESC, id DESC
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
  } catch (error) {
    console.error("Gagal mengambil data terbaru:", error);

    res.status(500).json({
      success: false,
      message: "Gagal mengambil data terbaru",
    });
  }
});

// =====================================
// EXPORT DATA SENSOR KE FILE EXCEL
// =====================================
app.get("/api/export-excel", async (req, res) => {
  try {
    // Mengambil seluruh data dari database
    const allData = db
      .prepare(
        `
      SELECT *
      FROM sensor_data
      ORDER BY timestamp ASC
    `,
      )
      .all();

    // Membuat workbook Excel
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "DESTRO Monitoring System";
    workbook.created = new Date();

    // Fungsi membuat sheet berdasarkan node
    function buatSheetNode(namaSheet, nodeId) {
      const sheet = workbook.addWorksheet(namaSheet);

      sheet.columns = [
        { header: "ID", key: "id", width: 10 },
        { header: "Node ID", key: "node_id", width: 15 },
        { header: "Tinggi Muka Air (m)", key: "water_level", width: 22 },
        { header: "Curah Hujan", key: "rainfall", width: 18 },
        { header: "Baterai (V)", key: "battery", width: 15 },
        { header: "RSSI (dBm)", key: "rssi", width: 15 },
        { header: "Waktu", key: "timestamp", width: 25 },
      ];

      const dataNode = allData.filter((row) => row.node_id === nodeId);

      dataNode.forEach((row) => {
        sheet.addRow(row);
      });

      sheet.getRow(1).font = { bold: true };
      sheet.views = [{ state: "frozen", ySplit: 1 }];

      return dataNode.length;
    }

    // Sheet NODE 01 dan NODE 02
    const totalNode1 = buatSheetNode("NODE_01_HULU", "NODE_01");
    const totalNode2 = buatSheetNode("NODE_02_HILIR", "NODE_02");

    // Sheet rekapitulasi
    const rekap = workbook.addWorksheet("REKAPITULASI");

    rekap.columns = [
      { header: "Keterangan", key: "keterangan", width: 30 },
      { header: "Jumlah", key: "jumlah", width: 20 },
    ];

    rekap.addRow({ keterangan: "Total Seluruh Data", jumlah: allData.length });
    rekap.addRow({ keterangan: "Total Data NODE 01 (Hulu)", jumlah: totalNode1 });
    rekap.addRow({ keterangan: "Total Data NODE 02 (Hilir)", jumlah: totalNode2 });

    rekap.getRow(1).font = { bold: true };

    // Mengirim file Excel untuk diunduh
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    res.setHeader("Content-Disposition", 'attachment; filename="DESTRO_Data_Historis.xlsx"');

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Gagal membuat Excel:", error);
    res.status(500).json({
      success: false,
      message: "Gagal membuat file Excel",
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`
========================================
 DESTRO API + WHATSAPP GATEWAY
 Server berjalan pada port ${PORT}
========================================
  `);
});
