// ======================================
// KONFIGURASI
// ======================================

const API_URL = "https://destro-dashboard-production.up.railway.app";

// ======================================
// MENGAMBIL DATA TERBARU DARI DATABASE
// ======================================

async function loadNodeData(nodeId) {
  try {
    const response = await fetch(`${API_URL}/api/latest/${nodeId}`);

    if (!response.ok) {
      throw new Error(`Data ${nodeId} tidak tersedia`);
    }

    const data = await response.json();

    console.log(`${nodeId}:`, data);

    // Jika server belum memiliki data node
    if (data.success === false) {
      return null;
    }

    return data;
  } catch (error) {
    console.error(`Gagal mengambil ${nodeId}:`, error);

    return null;
  }
}

// ======================================
// MENGAMBIL DATA HISTORIS
// ======================================

async function loadHistoryData() {
  try {
    const response = await fetch(`${API_URL}/api/history`);

    if (!response.ok) {
      throw new Error("Data history tidak tersedia");
    }

    const data = await response.json();

    console.log("History:", data);

    return data;
  } catch (error) {
    console.error("Gagal mengambil data history:", error);

    return [];
  }
}

// ======================================
// UPDATE DASHBOARD
// ======================================

async function updateDashboard() {
  // Ambil data terbaru dari masing-masing node
  const node1 = await loadNodeData("NODE_01");

  const node2 = await loadNodeData("NODE_02");

  // ==================================
  // VARIABEL STATUS NODE
  // ==================================

  let statusNode1 = null;
  let statusNode2 = null;
  // ==================================
  // NODE 01
  // ==================================

  if (node1) {
    // Ketinggian muka air
    document.getElementById("waterNode1").textContent = node1.water_level + " m";

    // Curah hujan
    document.getElementById("rainNode1").textContent = node1.rainfall !== null ? node1.rainfall + " mm/h" : "-";

    // Battery
    document.getElementById("batteryNode1").textContent = node1.battery + " V";

    // RSSI
    document.getElementById("rssiNode1").textContent = node1.rssi + " dBm";

    // Status Node 01
    updateConnectionStatus("NODE_01", node1.timestamp);
    const status1 = getWaterStatus(node1.water_level);

    statusNode1 = status1.status;

    const statusElement1 = document.getElementById("statusNode1");

    statusElement1.textContent = status1.status;

    // Hapus class sebelumnya
    statusElement1.className = "";

    // Tambahkan class status
    statusElement1.classList.add("status-" + status1.className);
  }

  // ==================================
  // NODE 02
  // ==================================

  if (node2) {
    // Ketinggian muka air
    document.getElementById("waterNode2").textContent = node2.water_level + " m";

    // Curah hujan
    document.getElementById("rainNode2").textContent = node2.rainfall !== null ? node2.rainfall + " mm/h" : "-";

    // Battery
    document.getElementById("batteryNode2").textContent = node2.battery + " V";

    // RSSI
    document.getElementById("rssiNode2").textContent = node2.rssi + " dBm";

    // Status Node 02
    updateConnectionStatus("NODE_02", node2.timestamp);
    const status2 = getWaterStatus(node2.water_level);

    statusNode2 = status2.status;

    const statusElement2 = document.getElementById("statusNode2");

    statusElement2.textContent = status2.status;

    // Hapus class sebelumnya
    statusElement2.className = "";

    // Tambahkan class status
    statusElement2.classList.add("status-" + status2.className);
  }

  // ==================================
  // STATUS KESELURUHAN SISTEM
  // ==================================

  const systemStatus = getSystemStatus(statusNode1, statusNode2);

  updateMainSystemStatus(systemStatus);
}

// ======================================
// UPDATE STATUS UTAMA SISTEM
// ======================================

function updateMainSystemStatus(systemStatus) {
  const mainStatus = document.getElementById("mainSystemStatus");

  const mainStatusText = document.getElementById("mainStatusText");

  const mainStatusIcon = document.getElementById("mainStatusIcon");

  const mainStatusDescription = document.getElementById("mainStatusDescription");

  // Pastikan elemen tersedia
  if (!mainStatus || !mainStatusText || !mainStatusIcon || !mainStatusDescription) {
    return;
  }

  // Tampilkan status
  mainStatusText.textContent = systemStatus;

  // Hapus class status lama
  mainStatus.classList.remove("aman", "siaga", "bahaya");

  // Tambahkan class baru
  mainStatus.classList.add(systemStatus.toLowerCase());

  // =========================
  // AMAN
  // =========================

  if (systemStatus === "AMAN") {
    mainStatusIcon.textContent = "✓";

    mainStatusDescription.textContent = "Sistem monitoring berjalan normal";
  }

  // =========================
  // SIAGA
  // =========================
  else if (systemStatus === "SIAGA") {
    mainStatusIcon.textContent = "!";

    mainStatusDescription.textContent = "Terdapat kondisi siaga pada sistem";
  }

  // =========================
  // BAHAYA
  // =========================
  else {
    mainStatusIcon.textContent = "!";

    mainStatusDescription.textContent = "Terdapat kondisi bahaya pada sistem";
  }
}

// ======================================
// MENENTUKAN STATUS AIR
// ======================================

function getWaterStatus(waterLevel) {
  // =========================
  // AMAN
  // =========================

  if (waterLevel < 1.5) {
    return {
      status: "AMAN",
      className: "aman",
    };
  }

  // =========================
  // SIAGA
  // =========================
  else if (waterLevel < 2.0) {
    return {
      status: "SIAGA",
      className: "siaga",
    };
  }

  // =========================
  // BAHAYA
  // =========================
  else {
    return {
      status: "BAHAYA",
      className: "bahaya",
    };
  }
}

// ======================================
// MENENTUKAN STATUS SISTEM
// ======================================

function getSystemStatus(statusNode1, statusNode2) {
  const priority = {
    AMAN: 1,
    SIAGA: 2,
    BAHAYA: 3,
  };

  if (priority[statusNode1] >= priority[statusNode2]) {
    return statusNode1;
  } else {
    return statusNode2;
  }
}

// ======================================
// MEMBUAT GRAFIK
// ======================================

async function updateWaterLevelChart() {
  const history = await loadHistoryData();

  if (history.length === 0) {
    console.log("Belum ada data history");

    return;
  }

  // ==================================
  // PISAHKAN DATA NODE
  // ==================================

  const node1Data = history.filter((item) => item.node_id === "NODE_01");

  const node2Data = history.filter((item) => item.node_id === "NODE_02");

  // ==================================
  // URUTKAN BERDASARKAN WAKTU
  // DARI LAMA → TERBARU
  // ==================================

  node1Data.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  node2Data.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  // ==================================
  // AMBIL CANVAS
  // ==================================

  const canvas = document.getElementById("waterLevelChart");

  if (!canvas) {
    console.error("Canvas grafik tidak ditemukan");

    return;
  }

  const ctx = canvas.getContext("2d");

  // ==================================
  // RESPONSIVE CANVAS
  // ==================================

  const rect = canvas.getBoundingClientRect();

  const width = rect.width;

  const height = rect.height;

  const devicePixelRatio = window.devicePixelRatio || 1;

  canvas.width = width * devicePixelRatio;

  canvas.height = height * devicePixelRatio;

  ctx.scale(devicePixelRatio, devicePixelRatio);

  // ==================================
  // BERSIHKAN CANVAS
  // ==================================

  ctx.clearRect(0, 0, width, height);

  // ==================================
  // AREA GRAFIK
  // ==================================

  const paddingLeft = 55;
  const paddingRight = 20;
  const paddingTop = 20;
  const paddingBottom = 40;

  const graphWidth = width - paddingLeft - paddingRight;

  const graphHeight = height - paddingTop - paddingBottom;

  // ==================================
  // TENTUKAN NILAI MAKSIMUM
  // ==================================

  const allValues = [...node1Data.map((item) => Number(item.water_level)), ...node2Data.map((item) => Number(item.water_level))];

  let maxValue = Math.max(...allValues);

  // Beri ruang di atas grafik
  maxValue = Math.ceil((maxValue + 0.2) * 10) / 10;

  // Minimal skala 2 meter
  if (maxValue < 2) {
    maxValue = 2;
  }

  const minValue = 0;

  // ==================================
  // GAMBAR GRID HORIZONTAL
  // ==================================

  ctx.font = "12px Arial";

  ctx.textAlign = "right";

  ctx.textBaseline = "middle";

  const gridCount = 4;

  for (let i = 0; i <= gridCount; i++) {
    const value = minValue + ((maxValue - minValue) / gridCount) * i;

    const y = paddingTop + graphHeight - ((value - minValue) / (maxValue - minValue)) * graphHeight;

    // Garis grid
    ctx.beginPath();

    ctx.moveTo(paddingLeft, y);

    ctx.lineTo(width - paddingRight, y);

    ctx.strokeStyle = "#e5e7eb";

    ctx.lineWidth = 1;

    ctx.stroke();

    // Label nilai
    ctx.fillStyle = "#6b7280";

    ctx.fillText(value.toFixed(1), paddingLeft - 8, y);
  }

  // ==================================
  // LABEL SUMBU Y
  // ==================================

  ctx.save();

  ctx.translate(15, height / 2);

  ctx.rotate(-Math.PI / 2);

  ctx.textAlign = "center";

  ctx.fillStyle = "#6b7280";

  ctx.font = "12px Arial";

  ctx.fillText("Ketinggian Air (m)", 0, 0);

  ctx.restore();

  // ==================================
  // FUNGSI KONVERSI DATA → POSISI
  // ==================================

  function getX(index, total) {
    if (total <= 1) {
      return paddingLeft + graphWidth / 2;
    }

    return paddingLeft + (index / (total - 1)) * graphWidth;
  }

  function getY(value) {
    return paddingTop + graphHeight - ((value - minValue) / (maxValue - minValue)) * graphHeight;
  }

  // ==================================
  // GAMBAR GARIS NODE
  // ==================================

  function drawNodeLine(data, lineStyle) {
    if (data.length === 0) {
      return;
    }

    ctx.beginPath();

    data.forEach((item, index) => {
      const x = getX(index, data.length);

      const y = getY(Number(item.water_level));

      if (index === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });

    ctx.strokeStyle = lineStyle;

    ctx.lineWidth = 3;

    ctx.lineJoin = "round";

    ctx.lineCap = "round";

    ctx.stroke();

    // ==================================
    // TITIK DATA
    // ==================================

    data.forEach((item, index) => {
      const x = getX(index, data.length);

      const y = getY(Number(item.water_level));

      ctx.beginPath();

      ctx.arc(x, y, 4, 0, Math.PI * 2);

      ctx.fillStyle = lineStyle;

      ctx.fill();
    });
  }

  // ==================================
  // GAMBAR NODE 01
  // ==================================

  drawNodeLine(node1Data, "#2563eb");

  // ==================================
  // GAMBAR NODE 02
  // ==================================

  drawNodeLine(node2Data, "#f59e0b");

  // ==================================
  // LABEL WAKTU
  // ==================================

  const latestData = history[0];

  if (latestData) {
    const lastUpdate = document.getElementById("lastUpdate");

    if (lastUpdate) {
      const date = new Date(latestData.timestamp);

      lastUpdate.textContent = "Data terakhir diperbarui: " + date.toLocaleString("id-ID");
    }
  }
}

// ======================================
// UPDATE SEMUA DATA
// ======================================

async function refreshDashboard() {
  await updateDashboard();

  await updateWaterLevelChart();
}

// ======================================
// JALANKAN SAAT HALAMAN DIBUKA
// ======================================

refreshDashboard();

// ======================================
// AUTO REFRESH SETIAP 5 DETIK
// ======================================

setInterval(refreshDashboard, 5000);

// ======================================
// MENENTUKAN STATUS KONEKSI NODE
// ======================================

function updateConnectionStatus(nodeId, timestamp) {
  const connectionElement = document.getElementById(nodeId === "NODE_01" ? "connectionNode1" : "connectionNode2");

  // Pastikan elemen ditemukan
  if (!connectionElement) {
    return;
  }

  // ==================================
  // WAKTU SEKARANG
  // ==================================

  const currentTime = new Date().getTime();

  // ==================================
  // KONVERSI TIMESTAMP DATABASE
  //
  // SQLite CURRENT_TIMESTAMP
  // menggunakan UTC.
  //
  // Contoh:
  // 2026-12-01 19:45:00
  // dianggap sebagai UTC
  // ==================================

  const utcTimestamp = timestamp.replace(" ", "T") + "Z";

  const lastDataTime = new Date(utcTimestamp).getTime();

  // ==================================
  // HITUNG SELISIH WAKTU
  // ==================================

  const difference = (currentTime - lastDataTime) / 1000;

  console.log(`${nodeId} - Selisih waktu: ${difference.toFixed(1)} detik`);

  // ==================================
  // ONLINE
  // ==================================

  if (difference >= 0 && difference < 15) {
    connectionElement.textContent = "● ONLINE";

    connectionElement.classList.remove("offline");

    connectionElement.classList.add("online");
  }

  // ==================================
  // OFFLINE
  // ==================================
  else {
    connectionElement.textContent = "● OFFLINE";

    connectionElement.classList.remove("online");

    connectionElement.classList.add("offline");
  }
}
