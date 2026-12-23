// ======================================
// KONFIGURASI DESTRO
// ======================================

const API_URL = "https://destro-dashboard-production.up.railway.app";

const REFRESH_INTERVAL = 5000;
const ONLINE_TIMEOUT = 30000;

// Status terakhir masing-masing node
let statusNode1 = null;
let statusNode2 = null;

// ======================================
// MENGAMBIL DATA TERBARU DARI SERVER
// ======================================

async function loadNodeData(nodeId) {
  try {
    const response = await fetch(`${API_URL}/api/latest/${nodeId}`);

    // Node belum pernah mengirim data
    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new Error(`HTTP Error: ${response.status}`);
    }

    const data = await response.json();

    if (!data || data.success === false) {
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

    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error("Gagal mengambil history:", error);
    return [];
  }
}

// ======================================
// KONVERSI TIMESTAMP DATABASE
// ======================================

function parseTimestamp(timestamp) {
  if (!timestamp) {
    return NaN;
  }

  let normalizedTimestamp = String(timestamp).trim();

  // Format SQLite: YYYY-MM-DD HH:MM:SS
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(normalizedTimestamp)) {
    normalizedTimestamp = normalizedTimestamp.replace(" ", "T") + "Z";
  }

  return new Date(normalizedTimestamp).getTime();
}
// ======================================
// MEMERIKSA KESEGARAN DATA
// ======================================

function isFreshTimestamp(timestamp) {
  const lastDataTime = parseTimestamp(timestamp);

  if (!Number.isFinite(lastDataTime)) {
    return false;
  }

  const difference = (Date.now() - lastDataTime) / 1000;

  return difference >= -10 && difference < ONLINE_TIMEOUT / 1000;
}

// ======================================
// MEMPERBARUI DASHBOARD
// ======================================

async function updateDashboard() {
  const results = await Promise.allSettled([loadNodeData("NODE_01"), loadNodeData("NODE_02")]);

  const node1 = results[0].status === "fulfilled" ? results[0].value : null;

  const node2 = results[1].status === "fulfilled" ? results[1].value : null;

  if (results[0].status === "rejected") {
    console.error("Gagal mengambil NODE_01:", results[0].reason);
  }

  if (results[1].status === "rejected") {
    console.warn("NODE_02 belum tersedia:", results[1].reason);
  }

  statusNode1 = updateNodeDisplay(1, node1);
  statusNode2 = updateNodeDisplay(2, node2);

  const systemStatus = getSystemStatus(statusNode1, statusNode2);

  updateMainSystemStatus(systemStatus);
  updateHeaderStatus(statusNode1, statusNode2);
}
// ======================================
// UPDATE TAMPILAN NODE
// ======================================

function updateNodeDisplay(nodeNumber, node) {
  const prefix = `Node${nodeNumber}`;

  const connectionElement = document.getElementById(`connectionNode${nodeNumber}`);

  const waterElement = document.getElementById(`waterNode${nodeNumber}`);

  const rainElement = document.getElementById(`rainNode${nodeNumber}`);

  const batteryElement = document.getElementById(`batteryNode${nodeNumber}`);

  const rssiElement = document.getElementById(`rssiNode${nodeNumber}`);

  const statusElement = document.getElementById(`statusNode${nodeNumber}`);

  // Jika belum pernah ada data
  if (!node) {
    setNodeUnavailable(nodeNumber, "BELUM TERHUBUNG");

    return {
      seen: false,
      online: false,
      waterStatus: null,
    };
  }

  // Periksa waktu data terakhir
  const online = isFreshTimestamp(node.timestamp);

  // Data pernah diterima tetapi sudah kedaluwarsa
  if (!online) {
    setNodeUnavailable(nodeNumber, "OFFLINE");

    return {
      seen: true,
      online: false,
      waterStatus: null,
    };
  }

  // Pastikan data ketinggian air valid
  const waterLevel = Number(node.water_level);

  if (node.water_level === null || node.water_level === undefined || !Number.isFinite(waterLevel)) {
    setNodeUnavailable(nodeNumber, "OFFLINE");

    return {
      seen: true,
      online: false,
      waterStatus: null,
    };
  }

  // ==================================
  // UPDATE NILAI SENSOR
  // ==================================

  if (waterElement) {
    waterElement.textContent = waterLevel.toFixed(3) + " m";
  }

  if (rainElement) {
    rainElement.textContent = formatSensorValue(node.rainfall, " mm/h");
  }

  if (batteryElement) {
    batteryElement.textContent = formatSensorValue(node.battery, " V");
  }

  if (rssiElement) {
    rssiElement.textContent = formatSensorValue(node.rssi, " dBm");
  }

  // ==================================
  // UPDATE KONEKSI NODE
  // ==================================

  if (connectionElement) {
    connectionElement.textContent = "● ONLINE";
    connectionElement.className = "online";
  }

  // ==================================
  // UPDATE STATUS AIR
  // ==================================

  const waterStatus = getWaterStatus(waterLevel, Number(node.rainfall) || 0);

  if (statusElement) {
    statusElement.textContent = waterStatus.status;

    statusElement.className = "status-" + waterStatus.className;
  }

  // ==================================
  // UPDATE STATUS PERANGKAT
  // ==================================

  // ESP32
  setDeviceStatus(`deviceNode${nodeNumber}Status`, "● ONLINE", "online");

  // Sensor JSN-SR04T
  setDeviceStatus(`sensorNode${nodeNumber}Status`, "● DATA SENSOR DITERIMA", "online");

  // Jalur komunikasi melalui MiFi
  setDeviceStatus(`mifiNode${nodeNumber}Status`, "● JALUR DATA AKTIF", "online");

  return {
    seen: true,
    online: true,
    waterStatus: waterStatus.status,
  };
}
// ======================================
// FORMAT NILAI SENSOR
// ======================================

function formatSensorValue(value, unit) {
  if (value === null || value === undefined || value === "") {
    return "--";
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "--";
  }

  return number + unit;
}

// ======================================
// JIKA NODE TIDAK TERHUBUNG
// ======================================

function setNodeUnavailable(nodeNumber, label) {
  const elements = [`waterNode${nodeNumber}`, `rainNode${nodeNumber}`, `batteryNode${nodeNumber}`, `rssiNode${nodeNumber}`];

  elements.forEach((id) => {
    const element = document.getElementById(id);

    if (element) {
      element.textContent = "--";
    }
  });

  const connection = document.getElementById(`connectionNode${nodeNumber}`);

  if (connection) {
    connection.textContent = "● " + label;
    connection.className = "offline";
  }

  const status = document.getElementById(`statusNode${nodeNumber}`);

  if (status) {
    status.textContent = label;
    status.className = "status-offline";
  }

  // ESP32
  setDeviceStatus(`deviceNode${nodeNumber}Status`, "● " + label, "offline");

  // Sensor JSN-SR04T
  setDeviceStatus(`sensorNode${nodeNumber}Status`, "● MENUNGGU DATA", "offline");

  // Jalur komunikasi MiFi
  setDeviceStatus(`mifiNode${nodeNumber}Status`, "● TIDAK ADA DATA KE SERVER", "offline");
}

// ======================================
// UPDATE STATUS PERANGKAT
// ======================================

function setDeviceStatus(elementId, text, state) {
  const element = document.getElementById(elementId);

  if (!element) {
    return;
  }

  element.textContent = text;
  element.className = "device-" + state;
}

// ======================================
// STATUS AIR
// ======================================

function getWaterStatus(waterLevel, rainfall) {
  // Threshold DESTRO mengikuti program Arduino
  const BATAS_SIAGA = 0.5;
  const BATAS_BAHAYA = 1.0;

  const HUJAN_SIAGA = 10.0;
  const HUJAN_BAHAYA = 20.0;

  // Pastikan nilai sensor valid
  const air = Number(waterLevel);
  const hujan = Number(rainfall);

  if (!Number.isFinite(air)) {
    return {
      status: "DATA TIDAK VALID",
      className: "offline",
    };
  }

  const intensitasHujan = Number.isFinite(hujan) ? hujan : 0;

  // PRIORITAS 1: BAHAYA
  if (air >= BATAS_BAHAYA || (intensitasHujan > HUJAN_BAHAYA && air >= 0.4)) {
    return {
      status: "BAHAYA",
      className: "bahaya",
    };
  }

  // PRIORITAS 2: SIAGA
  if (air >= BATAS_SIAGA || intensitasHujan >= HUJAN_SIAGA) {
    return {
      status: "SIAGA",
      className: "siaga",
    };
  }

  // PRIORITAS 3: AMAN
  return {
    status: "AMAN",
    className: "aman",
  };
}

// ======================================
// STATUS KESELURUHAN SISTEM
// ======================================

function getSystemStatus(node1, node2) {
  // Kedua node belum pernah mengirim data
  if (!node1.seen && !node2.seen) {
    return "BELUM TERHUBUNG";
  }

  // Salah satu atau kedua node tidak online
  if (!node1.online || !node2.online) {
    return "KONEKSI TERGANGGU";
  }

  // Jika kedua node online, periksa status air
  const statuses = [node1.waterStatus, node2.waterStatus];

  if (statuses.includes("BAHAYA")) {
    return "BAHAYA";
  }

  if (statuses.includes("SIAGA")) {
    return "SIAGA";
  }

  return "AMAN";
}

// ======================================
// UPDATE STATUS UTAMA
// ======================================

function updateMainSystemStatus(systemStatus) {
  const mainStatus = document.getElementById("mainSystemStatus");

  const mainStatusText = document.getElementById("mainStatusText");

  const mainStatusIcon = document.getElementById("mainStatusIcon");

  const mainStatusDescription = document.getElementById("mainStatusDescription");

  if (!mainStatus || !mainStatusText || !mainStatusIcon || !mainStatusDescription) {
    return;
  }

  mainStatusText.textContent = systemStatus;

  mainStatus.classList.remove("aman", "siaga", "bahaya", "belum-terhubung", "koneksi-terganggu");

  mainStatus.classList.add(systemStatus.toLowerCase().replaceAll(" ", "-"));

  switch (systemStatus) {
    case "AMAN":
      mainStatusIcon.textContent = "✓";

      mainStatusDescription.textContent = "Kedua node terhubung dan kondisi muka air berada dalam batas aman.";

      break;

    case "SIAGA":
      mainStatusIcon.textContent = "!";

      mainStatusDescription.textContent = "Terdapat kondisi siaga pada salah satu atau kedua node monitoring.";

      break;

    case "BAHAYA":
      mainStatusIcon.textContent = "!";

      mainStatusDescription.textContent = "Terdapat kondisi bahaya pada sistem monitoring. Waspadai potensi kenaikan muka air.";

      break;

    case "KONEKSI TERGANGGU":
      mainStatusIcon.textContent = "⚠";

      mainStatusDescription.textContent = "Salah satu atau kedua node tidak mengirimkan data secara normal.";

      break;

    default:
      mainStatusIcon.textContent = "×";

      mainStatusDescription.textContent = "Belum ada data yang diterima dari kedua node monitoring.";
  }
}

// ======================================
// UPDATE HEADER DAN LIVE MONITORING
// ======================================

function updateHeaderStatus(node1, node2) {
  const headerStatus = document.getElementById("headerSystemStatus");

  const liveStatus = document.getElementById("liveMonitoringStatus");

  const statusDot = document.querySelector(".system-status .status-dot");

  const anyOnline = node1.online || node2.online;

  const bothOnline = node1.online && node2.online;

  // HEADER
  if (headerStatus) {
    if (bothOnline) {
      headerStatus.textContent = "SYSTEM ONLINE";
    } else if (anyOnline) {
      headerStatus.textContent = "PARTIAL CONNECTION";
    } else {
      headerStatus.textContent = "SYSTEM DISCONNECTED";
    }
  }

  // WARNA STATUS HEADER
  if (statusDot) {
    statusDot.classList.remove("online", "offline");

    statusDot.classList.add(bothOnline ? "online" : "offline");
  }

  // LABEL LIVE MONITORING
  if (liveStatus) {
    if (bothOnline) {
      liveStatus.textContent = "LIVE MONITORING";
    } else if (anyOnline) {
      liveStatus.textContent = "PARTIAL MONITORING";
    } else if (node1.seen || node2.seen) {
      liveStatus.textContent = "KONEKSI TERGANGGU";
    } else {
      liveStatus.textContent = "MENUNGGU DATA";
    }
  }
}

// ======================================
// GRAFIK KETINGGIAN MUKA AIR
// ======================================

async function updateWaterLevelChart() {
  const canvas = document.getElementById("waterLevelChart");

  if (!canvas) {
    return;
  }

  const history = await loadHistoryData();

  const ctx = canvas.getContext("2d");

  const rect = canvas.getBoundingClientRect();

  const width = rect.width;
  const height = rect.height;

  if (width <= 0 || height <= 0) {
    return;
  }

  const dpr = window.devicePixelRatio || 1;

  canvas.width = width * dpr;
  canvas.height = height * dpr;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.clearRect(0, 0, width, height);

  // Jika belum ada data historis
  if (!history.length) {
    const lastUpdate = document.getElementById("lastUpdate");

    if (lastUpdate) {
      lastUpdate.textContent = "Belum ada data sensor yang diterima";
    }

    return;
  }

  // Pisahkan data kedua node
  const node1Data = history.filter((item) => item.node_id === "NODE_01" && Number.isFinite(Number(item.water_level)));

  const node2Data = history.filter((item) => item.node_id === "NODE_02" && Number.isFinite(Number(item.water_level)));

  // Urutkan dari waktu lama ke terbaru
  const sortByTime = (a, b) => parseTimestamp(a.timestamp) - parseTimestamp(b.timestamp);

  node1Data.sort(sortByTime);
  node2Data.sort(sortByTime);

  const allValues = [...node1Data.map((item) => Number(item.water_level)), ...node2Data.map((item) => Number(item.water_level))];

  if (!allValues.length) {
    return;
  }

  // Pengaturan area grafik
  const paddingLeft = 55;
  const paddingRight = 20;
  const paddingTop = 20;
  const paddingBottom = 40;

  const graphWidth = width - paddingLeft - paddingRight;
  const graphHeight = height - paddingTop - paddingBottom;

  let maxValue = Math.max(...allValues);

  maxValue = Math.ceil((maxValue + 0.2) * 10) / 10;

  if (maxValue < 2) {
    maxValue = 2;
  }

  const minValue = 0;

  // Grid horizontal
  ctx.font = "12px Arial";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  const gridCount = 4;

  for (let i = 0; i <= gridCount; i++) {
    const value = minValue + ((maxValue - minValue) / gridCount) * i;

    const y = paddingTop + graphHeight - ((value - minValue) / (maxValue - minValue)) * graphHeight;

    ctx.beginPath();
    ctx.moveTo(paddingLeft, y);
    ctx.lineTo(width - paddingRight, y);

    ctx.strokeStyle = "#e5e7eb";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#6b7280";
    ctx.fillText(value.toFixed(1), paddingLeft - 8, y);
  }

  // Label sumbu Y
  ctx.save();

  ctx.translate(15, height / 2);
  ctx.rotate(-Math.PI / 2);

  ctx.textAlign = "center";
  ctx.fillStyle = "#6b7280";
  ctx.font = "12px Arial";

  ctx.fillText("Ketinggian Air (m)", 0, 0);

  ctx.restore();

  // Konversi posisi grafik
  function getX(index, total) {
    if (total <= 1) {
      return paddingLeft + graphWidth / 2;
    }

    return paddingLeft + (index / (total - 1)) * graphWidth;
  }

  function getY(value) {
    return paddingTop + graphHeight - ((value - minValue) / (maxValue - minValue)) * graphHeight;
  }

  // Menggambar garis data
  function drawNodeLine(data, color) {
    if (!data.length) {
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

    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    ctx.stroke();

    // Titik data
    data.forEach((item, index) => {
      const x = getX(index, data.length);
      const y = getY(Number(item.water_level));

      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);

      ctx.fillStyle = color;
      ctx.fill();
    });
  }

  // Node 01
  drawNodeLine(node1Data, "#2563eb");

  // Node 02
  drawNodeLine(node2Data, "#f59e0b");

  // Waktu data terbaru
  const latestData = history.reduce((latest, item) => {
    if (!latest) {
      return item;
    }

    return parseTimestamp(item.timestamp) > parseTimestamp(latest.timestamp) ? item : latest;
  }, null);

  const lastUpdate = document.getElementById("lastUpdate");

  if (lastUpdate && latestData) {
    const date = new Date(parseTimestamp(latestData.timestamp));

    lastUpdate.textContent = "Data terakhir diperbarui: " + date.toLocaleString("id-ID");
  }
}

// ======================================
// REFRESH DASHBOARD
// ======================================

let isRefreshing = false;

async function refreshDashboard() {
  if (isRefreshing) return;

  isRefreshing = true;

  try {
    await updateDashboard();
    await updateWaterLevelChart();
  } catch (error) {
    console.error("Gagal memperbarui dashboard:", error);
  } finally {
    isRefreshing = false;
  }
}

// Refresh setiap 5 detik
setInterval(refreshDashboard, REFRESH_INTERVAL);

// Jalankan pertama kali tanpa menunggu 5 detik
refreshDashboard();

// ======================================
// STYLE TAMBAHAN STATUS
// ======================================

function addStatusStyles() {
  if (document.getElementById("destroStatusStyles")) {
    return;
  }

  const style = document.createElement("style");

  style.id = "destroStatusStyles";

  style.textContent = `
        .online {
            color: #16a34a !important;
        }

        .offline {
            color: #dc2626 !important;
        }

        .device-online {
            color: #16a34a !important;
        }

        .device-offline {
            color: #dc2626 !important;
        }

        .status-offline {
            color: #dc2626 !important;
        }

        .main-status.belum-terhubung {
            border-color: #e5e7eb;
        }

        .main-status.koneksi-terganggu {
            border-color: #f59e0b;
        }

        .main-status.koneksi-terganggu .status-icon {
            background: #fef3c7;
            color: #d97706;
        }

        .main-status.belum-terhubung .status-icon {
            background: #f1f5f9;
            color: #64748b;
        }
    `;

  document.head.appendChild(style);
}

// ======================================
// JALANKAN DASHBOARD
// ======================================

addStatusStyles();

refreshDashboard();

// Refresh setiap 5 detik
setInterval(refreshDashboard, REFRESH_INTERVAL);
