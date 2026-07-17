const express = require("express");
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const app = express();
const PORT = process.env.DASHBOARD_PORT || 3000;
const DIR = __dirname;

app.use(express.json());

function readJSON(file, fallback) {
  try {
    const full = path.join(DIR, file);
    if (!fs.existsSync(full)) return fallback;
    return JSON.parse(fs.readFileSync(full, "utf8"));
  } catch {
    return fallback;
  }
}

function getPM2Status(name) {
  try {
    const list = JSON.parse(execSync("pm2 jlist", {
      encoding: "utf8",
      timeout: 3000
    }));

    const proc = list.find(p => p.name === name);
    return proc?.pm2_env?.status || "offline";
  } catch {
    return "offline";
  }
}

function getData() {
  const orders = readJSON("orders.json", {});
  const blacklist = readJSON("blacklist.json", []);
  const licenses =
    readJSON("licenses.json", null) ||
    readJSON("lisensi.json", {});

  const orderList = Object.entries(orders)
    .map(([id, order]) => ({ id, ...order }))
    .sort((a, b) =>
      new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
    );

  const botStatus = getPM2Status("vyxo-bot");

  return {
    bot: "VYXO BOT",
    status: botStatus,
    licenses: Object.keys(licenses || {}).length,
    pending: orderList.filter(o => o.status === "pending").length,
    approved: orderList.filter(o => o.status === "approved").length,
    rejected: orderList.filter(o => o.status === "rejected").length,
    blacklist: Array.isArray(blacklist) ? blacklist.length : 0,
    orders: orderList.slice(0, 20),
    updatedAt: new Date().toISOString()
  };
}

app.get("/api/status", (req, res) => {
  res.json(getData());
});

app.get("/", (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>VYXO Dashboard</title>

<style>
* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: Arial, sans-serif;
  background:
    radial-gradient(circle at top right, #28145c 0, transparent 35%),
    #070a12;
  color: #fff;
  min-height: 100vh;
}

.container {
  max-width: 1050px;
  margin: auto;
  padding: 24px;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 25px;
}

.logo {
  font-size: 32px;
  font-weight: 900;
  color: #9b87ff;
}

.subtitle {
  color: #8993a7;
  margin-top: 5px;
}

.status {
  padding: 9px 14px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: bold;
}

.status.online {
  color: #4ade80;
  background: #092b19;
  border: 1px solid #166534;
}

.status.offline {
  color: #f87171;
  background: #310d0d;
  border: 1px solid #7f1d1d;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(155px, 1fr));
  gap: 14px;
}

.card {
  background: rgba(17, 24, 39, .9);
  border: 1px solid #252d3d;
  border-radius: 17px;
  padding: 20px;
}

.card small {
  color: #8993a7;
}

.card h2 {
  margin: 8px 0 0;
  font-size: 31px;
}

.panel {
  margin-top: 20px;
  background: rgba(17, 24, 39, .92);
  border: 1px solid #252d3d;
  border-radius: 17px;
  padding: 20px;
}

.panel h3 {
  margin-top: 0;
}

.order {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 15px;
  padding: 14px 0;
  border-bottom: 1px solid #252d3d;
}

.order:last-child {
  border-bottom: 0;
}

.order small {
  display: block;
  color: #8993a7;
  margin-top: 5px;
}

.badge {
  padding: 6px 9px;
  border-radius: 8px;
  font-size: 10px;
  font-weight: bold;
}

.pending {
  background: #422006;
  color: #fbbf24;
}

.approved {
  background: #052e16;
  color: #4ade80;
}

.rejected {
  background: #450a0a;
  color: #f87171;
}

.empty {
  color: #8993a7;
  padding: 20px 0;
}

.updated {
  color: #64748b;
  text-align: center;
  margin-top: 18px;
  font-size: 12px;
}

@media(max-width: 500px) {
  .container {
    padding: 16px;
  }

  .logo {
    font-size: 25px;
  }
}
</style>
</head>

<body>

<div class="container">

  <div class="header">
    <div>
      <div class="logo">VYXO</div>
      <div class="subtitle">WhatsApp Bot Dashboard</div>
    </div>

    <div id="botStatus" class="status offline">
      ● LOADING
    </div>
  </div>

  <div class="grid">

    <div class="card">
      <small>🔑 Lisensi</small>
      <h2 id="licenses">0</h2>
    </div>

    <div class="card">
      <small>⏳ Pending</small>
      <h2 id="pending">0</h2>
    </div>

    <div class="card">
      <small>✅ Approved</small>
      <h2 id="approved">0</h2>
    </div>

    <div class="card">
      <small>❌ Rejected</small>
      <h2 id="rejected">0</h2>
    </div>

    <div class="card">
      <small>🚫 Blacklist</small>
      <h2 id="blacklist">0</h2>
    </div>

  </div>

  <div class="panel">
    <h3>📦 Pesanan Terbaru</h3>
    <div id="orders">
      <div class="empty">Memuat data...</div>
    </div>
  </div>

  <div id="updated" class="updated">
    Menghubungkan ke dashboard...
  </div>

</div>

<script>
function escapeHTML(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function refresh() {
  try {
    const response = await fetch("/api/status?t=" + Date.now());
    const data = await response.json();

    document.getElementById("licenses").textContent = data.licenses;
    document.getElementById("pending").textContent = data.pending;
    document.getElementById("approved").textContent = data.approved;
    document.getElementById("rejected").textContent = data.rejected;
    document.getElementById("blacklist").textContent = data.blacklist;

    const status = document.getElementById("botStatus");
    const online = data.status === "online";

    status.className = "status " + (online ? "online" : "offline");
    status.textContent = online ? "● BOT ONLINE" : "● BOT OFFLINE";

    const orders = document.getElementById("orders");

    if (!data.orders.length) {
      orders.innerHTML = '<div class="empty">Belum ada pesanan.</div>';
    } else {
      orders.innerHTML = data.orders.map(order => {
        const state = ["pending", "approved", "rejected"].includes(order.status)
          ? order.status
          : "pending";

        return \`
          <div class="order">
            <div>
              <b>\${escapeHTML(order.id)}</b>
              <small>
                \${escapeHTML(order.number || "-")}
                • \${escapeHTML(order.days || "-")} hari
                • Rp\${Number(order.price || 0).toLocaleString("id-ID")}
              </small>
            </div>

            <span class="badge \${state}">
              \${escapeHTML(state.toUpperCase())}
            </span>
          </div>
        \`;
      }).join("");
    }

    document.getElementById("updated").textContent =
      "Auto-refresh aktif • Update terakhir " +
      new Date().toLocaleTimeString("id-ID");

  } catch (err) {
    const status = document.getElementById("botStatus");
    status.className = "status offline";
    status.textContent = "● DASHBOARD ERROR";

    document.getElementById("updated").textContent =
      "Gagal mengambil data dashboard.";
  }
}

refresh();
setInterval(refresh, 5000);
</script>

</body>
</html>`);
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("🔥 VYXO Dashboard aktif di port " + PORT);
});
