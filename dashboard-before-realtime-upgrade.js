const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.DASHBOARD_PORT || 3000;
const DIR = __dirname;

app.use(express.json());

function readJSON(file, fallback) {
  try {
    const fullPath = path.join(DIR, file);
    if (!fs.existsSync(fullPath)) return fallback;
    return JSON.parse(fs.readFileSync(fullPath, "utf8"));
  } catch {
    return fallback;
  }
}

function getData() {
  const orders = readJSON("orders.json", {});
  const blacklist = readJSON("blacklist.json", []);
  const licenses =
    readJSON("licenses.json", null) ||
    readJSON("lisensi.json", {});

  const orderList = Object.entries(orders).map(([id, order]) => ({
    id,
    ...order
  }));

  return {
    bot: "VYXO BOT",
    status: "ONLINE",
    licenses: Object.keys(licenses || {}).length,
    pending: orderList.filter(o => o.status === "pending").length,
    approved: orderList.filter(o => o.status === "approved").length,
    rejected: orderList.filter(o => o.status === "rejected").length,
    blacklist: Array.isArray(blacklist) ? blacklist.length : 0,
    orders: orderList.reverse().slice(0, 20)
  };
}

app.get("/api/status", (req, res) => {
  res.json(getData());
});

app.get("/", (req, res) => {
  const data = getData();

  const ordersHTML = data.orders.length
    ? data.orders.map(o => `
      <div class="order">
        <div>
          <b>${o.id}</b>
          <small>${o.number || "-"}</small>
        </div>
        <span class="badge ${o.status || "pending"}">
          ${(o.status || "pending").toUpperCase()}
        </span>
      </div>
    `).join("")
    : `<div class="empty">Belum ada pesanan.</div>`;

  res.send(`<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>VYXO Dashboard</title>
<style>
*{box-sizing:border-box}
body{
  margin:0;
  font-family:Arial,sans-serif;
  background:#070b14;
  color:#fff;
}
.container{
  max-width:1000px;
  margin:auto;
  padding:24px;
}
.header{
  display:flex;
  justify-content:space-between;
  align-items:center;
  margin-bottom:25px;
}
.header h1{
  margin:0;
  color:#7c5cff;
}
.online{
  color:#4ade80;
  background:#10261a;
  padding:8px 12px;
  border-radius:20px;
}
.grid{
  display:grid;
  grid-template-columns:repeat(auto-fit,minmax(150px,1fr));
  gap:14px;
}
.card{
  background:#111827;
  border:1px solid #1f2937;
  padding:20px;
  border-radius:16px;
}
.card small{color:#94a3b8}
.card h2{
  margin:8px 0 0;
  font-size:30px;
}
.panel{
  margin-top:20px;
  background:#111827;
  border:1px solid #1f2937;
  border-radius:16px;
  padding:20px;
}
.order{
  display:flex;
  justify-content:space-between;
  align-items:center;
  padding:14px 0;
  border-bottom:1px solid #1f2937;
}
.order:last-child{border-bottom:0}
.order small{
  display:block;
  color:#94a3b8;
  margin-top:5px;
}
.badge{
  padding:6px 9px;
  border-radius:8px;
  font-size:11px;
  font-weight:bold;
}
.pending{background:#422006;color:#fbbf24}
.approved{background:#052e16;color:#4ade80}
.rejected{background:#450a0a;color:#f87171}
.empty{color:#94a3b8}
.footer{
  text-align:center;
  color:#64748b;
  margin-top:25px;
  font-size:13px;
}
</style>
</head>
<body>
<div class="container">

  <div class="header">
    <div>
      <h1>VYXO</h1>
      <small>WhatsApp Bot Dashboard</small>
    </div>
    <div class="online">● ONLINE</div>
  </div>

  <div class="grid">
    <div class="card">
      <small>Lisensi Aktif</small>
      <h2>${data.licenses}</h2>
    </div>

    <div class="card">
      <small>Pending</small>
      <h2>${data.pending}</h2>
    </div>

    <div class="card">
      <small>Approved</small>
      <h2>${data.approved}</h2>
    </div>

    <div class="card">
      <small>Blacklist</small>
      <h2>${data.blacklist}</h2>
    </div>
  </div>

  <div class="panel">
    <h3>📦 Pesanan Terbaru</h3>
    ${ordersHTML}
  </div>

  <div class="footer">
    VYXO Dashboard • Powered by VYXO
  </div>

</div>
</body>
</html>`);
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("🔥 VYXO Dashboard aktif di port " + PORT);
});
