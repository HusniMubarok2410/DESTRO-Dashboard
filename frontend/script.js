// ======================================
// KONFIGURASI
// ======================================

const API_URL = "https://destro-dashboard-production.up.railway.app";

// ======================================
// VARIABEL STATUS NODE
// ======================================

let statusNode1 = null;
let statusNode2 = null;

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

    // Memeriksa apakah data node tersedia
    if (data && data.success === false) {
      console.log(`${nodeId}: belum ada data`);
      return null;
    }

    console.log(`${nodeId}:`, data);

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
// MEMERIKSA KESEGARAN DATA
// ======================================

function isFreshTimestamp(timestamp) {
  if (!timestamp) return false;

  const normalizedTimestamp = String(timestamp).includes("T") ? String(timestamp) : String(timestamp).replace(" ", "T") + "Z";

  const time = new Date(normalizedTimestamp).getTime();

  const ageSeconds = (Date.now() - time) / 1000;

  return Number.isFinite(ageSeconds) && ageSeconds >= 0 && ageSeconds < 15;
}

// ======================================
// UPDATE DASHBOARD
// ======================================

async function updateDashboard() {
  // Ambil data dari kedua node
  const node1 = await loadNodeData("NODE_01");
  const node2 = await loadNodeData("NODE_02");

  // ==================================
  // NODE 01
  // ==================================

  if (node1 && node1.water_level !== undefined && isFreshTimestamp(node1.timestamp)) {
    // Ketinggian muka air
    document.getElementById("waterNode1").textContent = node1.water_level + " m";

    // Curah hujan
    document.getElementById("rainNode1").textContent = node1.rainfall != null ? node1.rainfall + " mm/h" : "-";

    // Tegangan baterai
    document.getElementById("batteryNode1").textContent = node1.battery != null ? node1.battery + " V" : "-";

    // Sinyal Wi-Fi
    document.getElementById("rssiNode1").textContent = node1.rssi != null ? node1.rssi + " dBm" : "-";

    // Status koneksi
    updateConnectionStatus("NODE_01", node1.timestamp);

    // Status ketinggian air
    const status1 = getWaterStatus(Number(node1.water_level));

    statusNode1 = status1.status;

    const statusElement1 = document.getElementById("statusNode1");

    statusElement1.textContent = status1.status;
    statusElement1.className = "";
    statusElement1.classList.add("status-" + status1.className);

    // Status perangkat ESP32
    setDeviceStatus("deviceNode1Status", "● ONLINE", "online");
  } else {
    // Jika belum ada data atau data sudah kedaluwarsa
    setNodeUnavailable(1, node1 ? "OFFLINE" : "BELUM TERHUBUNG");

    statusNode1 = null;

    setDeviceStatus("deviceNode1Status", "● BELUM TERHUBUNG", "offline");
  }

  // ==================================
  // NODE 02
  // ==================================

  if (node2 && node2.water_level !== undefined && isFreshTimestamp(node2.timestamp)) {
    // Ketinggian muka air
    document.getElementById("waterNode2").textContent = node2.water_level + " m";

    // Curah hujan
    document.getElementById("rainNode2").textContent = node2.rainfall != null ? node2.rainfall + " mm/h" : "-";

    // Tegangan baterai
    document.getElementById("batteryNode2").textContent = node2.battery != null ? node2.battery + " V" : "-";

    // Sinyal Wi-Fi
    document.getElementById("rssiNode2").textContent = node2.rssi != null ? node2.rssi + " dBm" : "-";

    // Status koneksi
    updateConnectionStatus("NODE_02", node2.timestamp);

    // Status ketinggian air
    const status2 = getWaterStatus(Number(node2.water_level));

    statusNode2 = status2.status;

    const statusElement2 = document.getElementById("statusNode2");

    statusElement2.textContent = status2.status;
    statusElement2.className = "";
    statusElement2.classList.add("status-" + status2.className);

    // Status perangkat ESP32
    setDeviceStatus("deviceNode2Status", "● ONLINE", "online");
  } else {
    // Jika belum ada data atau data sudah kedaluwarsa
    setNodeUnavailable(2, node2 ? "OFFLINE" : "BELUM TERHUBUNG");

    statusNode2 = null;

    setDeviceStatus("deviceNode2Status", "● BELUM TERHUBUNG", "offline");
  }

  // ==================================
  // STATUS KESELURUHAN SISTEM
  // ==================================

  const systemStatus = getSystemStatus(statusNode1, statusNode2);

  updateMainSystemStatus(systemStatus);

  // ==================================
  // STATUS HEADER
  // ==================================

  const headerStatus = document.getElementById("headerSystemStatus");

  if (headerStatus) {
    const bothNodesOnline = Boolean(statusNode1 && statusNode2);

    headerStatus.textContent = bothNodesOnline ? "SYSTEM ONLINE" : "SYSTEM DISCONNECTED";

    headerStatus.className = bothNodesOnline ? "online" : "offline";
  }

  // ==================================
  // STATUS LIVE MONITORING
  // ==================================

  const liveLabel = document.getElementById("liveMonitoringStatus");

  if (liveLabel) {
    liveLabel.textContent = statusNode1 || statusNode2 ? "LIVE MONITORING" : "MENUNGGU DATA";
  }
}

// ======================================
// NODE TIDAK TERHUBUNG
// ======================================

function setNodeUnavailable(nodeNumber, label = "BELUM TERHUBUNG") {
  const connectionId = nodeNumber === 1 ? "connectionNode1" : "connectionNode2";

  const connection = document.getElementById(connectionId);

  if (connection) {
    connection.textContent = label === "OFFLINE" ? "● OFFLINE" : "● BELUM TERHUBUNG";

    connection.classList.remove("online");
    connection.classList.add("offline");
  }

  // Kosongkan nilai sensor
  const sensorPrefixes = ["waterNode", "rainNode", "batteryNode", "rssiNode"];

  sensorPrefixes.forEach((prefix) => {
    const element = document.getElementById(prefix + nodeNumber);

    if (element) {
      element.textContent = "--";
    }
  });

  // Update status node
  const statusElement = document.getElementById("statusNode" + nodeNumber);

  if (statusElement) {
    statusElement.textContent = label;
    statusElement.className = "status-offline";
  }
}

// ======================================
// UPDATE STATUS PERANGKAT
// ======================================

function setDeviceStatus(elementId, text, state) {
  const element = document.getElementById(elementId);

  if (!element) return;

  element.textContent = text;

  element.classList.remove("device-online", "device-offline");

  element.classList.add(state === "online" ? "device-online" : "device-offline");
}

// ======================================
// UPDATE STATUS UTAMA SISTEM
// ======================================

function updateMainSystemStatus(systemStatus) {
  const mainStatus = document.getElementById("mainSystemStatus");
  const mainStatusText = document.getElementById("mainStatusText");
  const mainStatusIcon = document.getElementById("mainStatusIcon");
  const mainStatusDescription = document.getElementById("mainStatusDescription");

  // Pastikan elemen HTML tersedia
  if (!mainStatus || !mainStatusText || !mainStatusIcon || !mainStatusDescription) {
    return;
  }

  // Tampilkan status sistem
  mainStatusText.textContent = systemStatus;

  // Hapus class status sebelumnya
  mainStatus.classList.remove("aman", "siaga", "bahaya", "belum-terhubung", "koneksi-terganggu");

  // ==================================
  // BELUM TERHUBUNG
  // ==================================

  if (systemStatus === "BELUM TERHUBUNG") {
    mainStatus.classList.add("belum-terhubung");

    mainStatusIcon.textContent = "×";

    mainStatusDescription.textContent = "Belum ada data yang diterima dari kedua node";
  }

  // ==================================
  // KONEKSI TERGANGGU
  // ==================================
  else if (systemStatus === "KONEKSI TERGANGGU") {
    mainStatus.classList.add("koneksi-terganggu");

    mainStatusIcon.textContent = "!";

    mainStatusDescription.textContent = "Salah satu node belum mengirimkan data";
  }

  // ==================================
  // AMAN
  // ==================================
  else if (systemStatus === "AMAN") {
    mainStatus.classList.add("aman");

    mainStatusIcon.textContent = "✓";

    mainStatusDescription.textContent = "Kedua node terhubung dan kondisi muka air berada pada batas aman";
  }

  // ==================================
  // SIAGA
  // ==================================
  else if (systemStatus === "SIAGA") {
    mainStatus.classList.add("siaga");

    mainStatusIcon.textContent = "!";

    mainStatusDescription.textContent = "Terdapat kondisi siaga pada salah satu node";
  }

  // ==================================
  // BAHAYA
  // ==================================
  else {
    mainStatus.classList.add("bahaya");

    mainStatusIcon.textContent = "!";

    mainStatusDescription.textContent = "Terdapat kondisi bahaya pada salah satu node";
  }
}

// ======================================
// MENENTUKAN STATUS KETINGGIAN AIR
// ======================================

function getWaterStatus(waterLevel) {
  // AMAN: kurang dari 1,5 meter
  if (waterLevel < 1.5) {
    return {
      status: "AMAN",
      className: "aman",
    };
  }

  // SIAGA: 1,5 sampai kurang dari 2 meter
  else if (waterLevel < 2.0) {
    return {
      status: "SIAGA",
      className: "siaga",
    };
  }

  // BAHAYA: 2 meter atau lebih
  else {
    return {
      status: "BAHAYA",
      className: "bahaya",
    };
  }
}

// ======================================
// MENENTUKAN STATUS KESELURUHAN SISTEM
// ======================================

function getSystemStatus(statusNode1, statusNode2) {
  // Kedua node belum terhubung
  if (!statusNode1 && !statusNode2) {
    return "BELUM TERHUBUNG";
  }

  // Hanya satu node yang terhubung
  if (!statusNode1 || !statusNode2) {
    return "KONEKSI TERGANGGU";
  }

  // Prioritas status peringatan
  const priority = {
    AMAN: 1,
    SIAGA: 2,
    BAHAYA: 3,
  };

  // Ambil status dengan tingkat bahaya tertinggi
  if (priority[statusNode1] >= priority[statusNode2]) {
    return statusNode1;
  } else {
    return statusNode2;
  }
}

// ======================================
// MEMBUAT GRAFIK KETINGGIAN MUKA AIR
// ======================================

async function updateWaterLevelChart() {
  // Ambil data historis dari database
  const history = await loadHistoryData();

  // ==================================
  // JIKA BELUM ADA DATA
  // ==================================

  if (!Array.isArray(history) || history.length === 0) {
    console.log("Belum ada data history");

    const lastUpdate = document.getElementById("lastUpdate");

    if (lastUpdate) {
      lastUpdate.textContent = "Belum ada data sensor yang diterima";
    }

    const canvas = document.getElementById("waterLevelChart");

    if (canvas) {
      const ctx = canvas.getContext("2d");

      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    return;
  }

  // ==================================
  // PISAHKAN DATA NODE
  // ==================================

  const node1Data = history.filter((item) => item.node_id === "NODE_01");

  const node2Data = history.filter((item) => item.node_id === "NODE_02");

  // ==================================
  // URUTKAN DATA BERDASARKAN WAKTU
  // DARI LAMA KE TERBARU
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

  // Bersihkan grafik sebelumnya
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

  const allValues = [...node1Data.map((item) => Number(item.water_level)), ...node2Data.map((item) => Number(item.water_level))].filter((value) => Number.isFinite(value));

  if (allValues.length === 0) {
    return;
  }

  let maxValue = Math.max(...allValues);

  maxValue = Math.ceil((maxValue + 0.2) * 10) / 10;

  // Skala minimal 2 meter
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
  // KONVERSI DATA MENJADI POSISI X
  // ==================================

  function getX(index, total) {
    if (total <= 1) {
      return paddingLeft + graphWidth / 2;
    }

    return paddingLeft + (index / (total - 1)) * graphWidth;
  }

  // ==================================
  // KONVERSI DATA MENJADI POSISI Y
  // ==================================

  function getY(value) {
    return paddingTop + graphHeight - ((value - minValue) / (maxValue - minValue)) * graphHeight;
  }

  // ==================================
  // FUNGSI MENGGAMBAR GARIS NODE
  // ==================================

  function drawNodeLine(data, lineStyle) {
    if (data.length === 0) {
      return;
    }

    const validData = data.filter((item) => Number.isFinite(Number(item.water_level)));

    if (validData.length === 0) {
      return;
    }

    ctx.beginPath();

    validData.forEach((item, index) => {
      const x = getX(index, validData.length);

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

    validData.forEach((item, index) => {
      const x = getX(index, validData.length);

      const y = getY(Number(item.water_level));

      ctx.beginPath();

      ctx.arc(x, y, 4, 0, Math.PI * 2);

      ctx.fillStyle = lineStyle;

      ctx.fill();
    });
  }

  // ==================================
  // GAMBAR NODE 01 - HULU
  // ==================================

  drawNodeLine(node1Data, "#2563eb");

  // ==================================
  // GAMBAR NODE 02 - HILIR
  // ==================================

  drawNodeLine(node2Data, "#f59e0b");

  // ==================================
  // LABEL WAKTU PEMBARUAN
  // ==================================

  const latestData = history.reduce((latest, item) => {
    return !latest || new Date(item.timestamp) > new Date(latest.timestamp) ? item : latest;
  }, null);

  if (latestData) {
    const lastUpdate = document.getElementById("lastUpdate");

    if (lastUpdate) {
      const date = new Date(latestData.timestamp);

      lastUpdate.textContent = "Data terakhir diperbarui: " + date.toLocaleString("id-ID");
    }
  }
}

// ======================================
// MENENTUKAN STATUS KONEKSI NODE
// ======================================

function updateConnectionStatus(nodeId, timestamp) {
  const connectionElement = document.getElementById(nodeId === "NODE_01" ? "connectionNode1" : "connectionNode2");

  if (!connectionElement) return;

  // Periksa timestamp
  if (!timestamp) {
    connectionElement.textContent = "● BELUM TERHUBUNG";

    connectionElement.classList.remove("online");
    connectionElement.classList.add("offline");

    return;
  }

  // Konversi timestamp database SQLite
  const normalizedTimestamp = String(timestamp).includes("T") ? String(timestamp) : String(timestamp).replace(" ", "T") + "Z";

  const lastDataTime = new Date(normalizedTimestamp).getTime();

  // Hitung selisih waktu
  const difference = (Date.now() - lastDataTime) / 1000;

  console.log(`${nodeId} - Selisih waktu: ${difference.toFixed(1)} detik`);

  // ONLINE jika data diterima kurang dari 15 detik
  if (Number.isFinite(difference) && difference >= 0 && difference < 15) {
    connectionElement.textContent = "● ONLINE";

    connectionElement.classList.remove("offline");
    connectionElement.classList.add("online");
  }

  // OFFLINE jika data sudah lebih dari 15 detik
  else {
    connectionElement.textContent = "● OFFLINE";

    connectionElement.classList.remove("online");
    connectionElement.classList.add("offline");
  }
}

// ======================================
// UPDATE SEMUA DATA DASHBOARD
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
// STYLE TAMBAHAN STATUS KONEKSI
// ======================================

(function addConnectionStateStyles() {
  if (document.getElementById("destro-connection-state-styles")) {
    return;
  }

  const style = document.createElement("style");

  style.id = "destro-connection-state-styles";

  style.textContent = `
    .offline,
    .device-offline {
      color: #b42318 !important;
    }

    .device-offline {
      font-weight: 700;
    }

    .status-offline {
      color: #b42318 !important;
    }

    .main-status.belum-terhubung,
    .main-status.koneksi-terganggu {
      background: #fff4e5 !important;
      border-color: #f3c98b !important;
      color: #8a4b08 !important;
    }

    .main-status.belum-terhubung .status-icon,
    .main-status.koneksi-terganggu .status-icon {
      background: #ffe2b8 !important;
      color: #8a4b08 !important;
    }
  `;

  document.head.appendChild(style);
})();
