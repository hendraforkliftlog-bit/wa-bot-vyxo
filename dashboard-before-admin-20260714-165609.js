const express = require("express");
const fs = require("fs");
const path = require("path");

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

function writeJSON(file, data) {
  fs.writeFileSync(
    path.join(DIR, file),
    JSON.stringify(data, null, 2)
  );
}

function getData() {
  const orders = readJSON("orders.json", {});
  const blacklist = readJSON("blacklist.json", []);
  const licenses =
    readJSON("licenses.json", null) ||
    readJSON("lisensi.json", {});

  const state = readJSON("bot-state.json", {
    whatsapp: "disconnected",
    groups: 0,
    jpmRunning: false,
    swgcRunning: false
  });

  const orderList = Object.entries(orders)
    .map(([id, order]) => ({ id, ...order }))
    .sort((a, b) =>
      new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
    );

  return {
    bot: "VYXO BOT",
    whatsapp: state.whatsapp || "disconnected",
    groups: Number(state.groups || 0),
    jpmRunning: Boolean(state.jpmRunning),
    swgcRunning: Boolean(state.swgcRunning),
    licenses: Object.keys(licenses || {}).length,
    pending: orderList.filter(o => o.status === "pending").length,
    approved: orderList.filter(o => o.status === "approved").length,
    rejected: orderList.filter(o => o.status === "rejected").length,
    blacklist: Array.isArray(blacklist) ? blacklist.length : 0,
    orders: orderList.slice(0, 20),
    updatedAt: state.updatedAt || null
  };
}

app.get("/api/status", (req, res) => {
  res.json(getData());
});

app.post("/api/stop-jpm", (req, res) => {
  const control = readJSON("bot-control.json", {});
  control.stopJpm = true;
  writeJSON("bot-control.json", control);
  res.json({ ok: true, message: "Perintah STOP JPM dikirim." });
});

app.post("/api/stop-swgc", (req, res) => {
  const control = readJSON("bot-control.json", {});
  control.stopSwgc = true;
  writeJSON("bot-control.json", control);
  res.json({ ok: true, message: "Perintah STOP SWGC dikirim." });
});

app.get("/", (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>VYXO Dashboard</title>
<style>
*{box-sizing:border-box}
body{margin:0;font-family:Arial,sans-serif;background:radial-gradient(circle at top right,#28145c 0,transparent 35%),#070a12;color:#fff;min-height:100vh}
.container{max-width:1050px;margin:auto;padding:24px}
.header{display:flex;justify-content:space-between;align-items:center;margin-bottom:25px}
.logo{font-size:32px;font-weight:900;color:#9b87ff}
.subtitle{color:#8993a7;margin-top:5px}
.status{padding:9px 14px;border-radius:999px;font-size:13px;font-weight:bold}
.online{color:#4ade80;background:#092b19;border:1px solid #166534}
.offline{color:#f87171;background:#310d0d;border:1px solid #7f1d1d}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:14px}
.card,.panel{background:rgba(17,24,39,.92);border:1px solid #252d3d;border-radius:17px;padding:20px}
.card small{color:#8993a7}.card h2{margin:8px 0 0;font-size:31px}
.panel{margin-top:20px}.controls{display:flex;gap:12px;flex-wrap:wrap}
button{border:0;border-radius:10px;padding:12px 18px;font-weight:bold;cursor:pointer}
.stop{background:#dc2626;color:#fff}.stop:disabled{background:#374151;color:#9ca3af;cursor:not-allowed}
.order{display:flex;justify-content:space-between;align-items:center;gap:15px;padding:14px 0;border-bottom:1px solid #252d3d}
.order:last-child{border-bottom:0}.order small{display:block;color:#8993a7;margin-top:5px}
.badge{padding:6px 9px;border-radius:8px;font-size:10px;font-weight:bold}
.pending{background:#422006;color:#fbbf24}.approved{background:#052e16;color:#4ade80}.rejected{background:#450a0a;color:#f87171}
.updated{text-align:center;color:#64748b;margin-top:18px;font-size:12px}
</style>
</head>
<body>
<div class="container">
  <div class="header">
    <div><div class="logo">VYXO</div><div class="subtitle">WhatsApp Bot Dashboard</div></div>
    <div id="waStatus" class="status offline">● LOADING</div>
  </div>

  <div class="grid">
    <div class="card"><small>👥 Grup</small><h2 id="groups">0</h2></div>
    <div class="card"><small>🔑 Lisensi</small><h2 id="licenses">0</h2></div>
    <div class="card"><small>⏳ Pending</small><h2 id="pending">0</h2></div>
    <div class="card"><small>✅ Approved</small><h2 id="approved">0</h2></div>
    <div class="card"><small>🚫 Blacklist</small><h2 id="blacklist">0</h2></div>
  </div>

  <div class="panel">
    <h3>🎛️ Kontrol Bot</h3>
    <p>JPM: <b id="jpmState">OFF</b> • SWGC: <b id="swgcState">OFF</b></p>
    <div class="controls">
      <button id="stopJpm" class="stop" onclick="sendControl('/api/stop-jpm')">🛑 STOP JPM</button>
      <button id="stopSwgc" class="stop" onclick="sendControl('/api/stop-swgc')">🛑 STOP SWGC</button>
    </div>
  </div>

  <div class="panel">
    <h3>📦 Pesanan Terbaru</h3>
    <div id="orders">Memuat...</div>
  </div>

  <div id="updated" class="updated">Menghubungkan...</div>
</div>

<script>
function esc(v) {
  return String(v ?? "")
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;");
}

async function sendControl(url) {
  const r = await fetch(url, { method: "POST" });
  const d = await r.json();
  alert(d.message || "Perintah dikirim.");
}

async function refresh() {
  try {
    const r = await fetch("/api/status?t=" + Date.now());
    const d = await r.json();

    const connected = d.whatsapp === "connected";
    const status = document.getElementById("waStatus");
    status.className = "status " + (connected ? "online" : "offline");
    status.textContent = connected ? "● WA CONNECTED" : "● WA DISCONNECTED";

    groups.textContent = d.groups;
    licenses.textContent = d.licenses;
    pending.textContent = d.pending;
    approved.textContent = d.approved;
    blacklist.textContent = d.blacklist;

    jpmState.textContent = d.jpmRunning ? "RUNNING" : "OFF";
    swgcState.textContent = d.swgcRunning ? "RUNNING" : "OFF";

    stopJpm.disabled = !d.jpmRunning;
    stopSwgc.disabled = !d.swgcRunning;

    orders.innerHTML = d.orders.length
      ? d.orders.map(o => {
          const state = ["pending","approved","rejected"].includes(o.status)
            ? o.status : "pending";
          return \`<div class="order"><div><b>\${esc(o.id)}</b><small>\${esc(o.number || "-")} • \${esc(o.days || "-")} hari</small></div><span class="badge \${state}">\${state.toUpperCase()}</span></div>\`;
        }).join("")
      : "Belum ada pesanan.";

    updated.textContent = "Auto-refresh • " + new Date().toLocaleTimeString("id-ID");
  } catch {
    waStatus.className = "status offline";
    waStatus.textContent = "● DASHBOARD ERROR";
  }
}

refresh();
setInterval(refresh, 3000);
</script>
</body>
</html>`);
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("🔥 VYXO Dashboard aktif di port " + PORT);
});
