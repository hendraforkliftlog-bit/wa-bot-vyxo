const express = require("express");
const fs = require("fs");
const path = require("path");
const { exec } = require("child_process");
const crypto = require("crypto");

const app = express();
const PORT = process.env.DASHBOARD_PORT || 3000;
const DIR = __dirname;

const ADMIN_USER = process.env.DASHBOARD_USER || "vyxo";
const ADMIN_PASS = process.env.DASHBOARD_PASS || "vyxo123";

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

const sessions = new Map();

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

function backupData(reason = "manual") {
  try {
    const backupDir = path.join(DIR, "backups");
    fs.mkdirSync(backupDir, { recursive: true });

    const stamp = new Date()
      .toISOString()
      .replace(/[:.]/g, "-");

    const safeReason = String(reason)
      .replace(/[^a-zA-Z0-9_-]/g, "_");

    const files = [
      "orders.json",
      "licenses.json",
      "jasher-credits.json",
      "blacklist.json",
      "allowlist.json"
    ];

    for (const file of files) {
      const source = path.join(DIR, file);

      if (fs.existsSync(source)) {
        fs.copyFileSync(
          source,
          path.join(
            backupDir,
            `${stamp}-${safeReason}-${file}`
          )
        );
      }
    }

    return true;
  } catch (err) {
    console.error("[BACKUP ERROR]", err);
    return false;
  }
}

function parseCookies(req) {
  const raw = req.headers.cookie || "";
  return Object.fromEntries(
    raw.split(";")
      .map(x => x.trim())
      .filter(Boolean)
      .map(x => {
        const i = x.indexOf("=");
        return [
          decodeURIComponent(x.slice(0, i)),
          decodeURIComponent(x.slice(i + 1))
        ];
      })
  );
}

function isLoggedIn(req) {
  const token = parseCookies(req).vyxo_session;
  return Boolean(token && sessions.has(token));
}

function requireAuth(req, res, next) {
  if (!isLoggedIn(req)) {
    return res.status(401).json({
      ok: false,
      message: "Login diperlukan."
    });
  }
  next();
}

function activateLicense(number, days) {
  const licenses = readJSON("licenses.json", {});

  const current = licenses[number]?.expiresAt
    ? new Date(licenses[number].expiresAt)
    : new Date();

  const base =
    current.getTime() > Date.now()
      ? current
      : new Date();

  base.setDate(base.getDate() + Number(days));

  licenses[number] = {
    expiresAt: base.toISOString(),
    addedAt: new Date().toISOString()
  };

  writeJSON("licenses.json", licenses);
  return base;
}

function getData() {
  const orders = readJSON("orders.json", {});
  const licenses = readJSON("licenses.json", {});
  const blacklist = readJSON("blacklist.json", []);
  const state = readJSON("bot-state.json", {
    whatsapp: "disconnected",
    groups: 0,
    jpmRunning: false,
    swgcRunning: false
  });

  const orderList = Object.entries(orders)
    .map(([id, order]) => ({ id, ...order }))
    .sort((a, b) =>
      new Date(b.createdAt || 0) -
      new Date(a.createdAt || 0)
    );

  const licenseList = Object.entries(licenses)
    .map(([number, item]) => ({
      number,
      ...item
    }))
    .sort((a, b) =>
      new Date(b.expiresAt || 0) -
      new Date(a.expiresAt || 0)
    );

  return {
    whatsapp: state.whatsapp || "disconnected",
    groups: Number(state.groups || 0),
    jpmRunning: Boolean(state.jpmRunning),
    swgcRunning: Boolean(state.swgcRunning),

    jpmSuccess: Number(state.jpmSuccess || 0),
    jpmFailed: Number(state.jpmFailed || 0),
    jpmTotal: Number(state.jpmTotal || 0),
    jpmProcessed: Number(state.jpmProcessed || 0),
    jpmError: state.jpmError || null,

    swgcSuccess: Number(state.swgcSuccess || 0),
    swgcFailed: Number(state.swgcFailed || 0),
    swgcTotal: Number(state.swgcTotal || 0),
    swgcProcessed: Number(state.swgcProcessed || 0),
    swgcError: state.swgcError || null,

    pairingCode: state.pairingCode || null,
    pairingPhone: state.pairingPhone || null,
    pairingError: state.pairingError || null,

    licenses: licenseList.length,
    pending: orderList.filter(
      o => o.status === "pending"
    ).length,
    approved: orderList.filter(
      o => o.status === "approved"
    ).length,
    rejected: orderList.filter(
      o => o.status === "rejected"
    ).length,

    blacklist: Array.isArray(blacklist)
      ? blacklist.length
      : 0,

    orders: orderList.slice(0, 50),
    licenseList
  };
}

app.get("/api/me", (req, res) => {
  res.json({ loggedIn: isLoggedIn(req) });
});

app.post("/api/login", (req, res) => {
  const { username, password } = req.body || {};

  if (
    username !== ADMIN_USER ||
    password !== ADMIN_PASS
  ) {
    return res.status(401).json({
      ok: false,
      message: "Username atau password salah."
    });
  }

  const token = crypto.randomBytes(32).toString("hex");

  sessions.set(token, {
    createdAt: Date.now()
  });

  res.setHeader(
    "Set-Cookie",
    `vyxo_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`
  );

  res.json({
    ok: true,
    message: "Login berhasil."
  });
});

app.post("/api/logout", requireAuth, (req, res) => {
  const token = parseCookies(req).vyxo_session;

  if (token) sessions.delete(token);

  res.setHeader(
    "Set-Cookie",
    "vyxo_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"
  );

  res.json({ ok: true });
});

app.get("/api/status", requireAuth, (req, res) => {
  res.json(getData());
});

app.post("/api/order/:id/approve", requireAuth, (req, res) => {
  const orderId = String(req.params.id || "").toUpperCase();
  const orders = readJSON("orders.json", {});
  const order = orders[orderId];

  if (!order || order.status !== "pending") {
    return res.status(400).json({
      ok: false,
      message: "Pesanan pending tidak ditemukan."
    });
  }

  backupData("approve_order");

  if (order.type === "jasher") {
    const credits = readJSON("jasher-credits.json", {});
    const key = String(order.number);

    credits[key] =
      Number(credits[key] || 0) +
      Number(order.credits || 0);

    writeJSON("jasher-credits.json", credits);

    order.status = "approved";
    order.approvedAt = new Date().toISOString();
    order.approvedFrom = "dashboard";

    orders[orderId] = order;
    writeJSON("orders.json", orders);

    return res.json({
      ok: true,
      message:
        `${orderId} berhasil di-ACC. ` +
        `Kredit Jasher +${order.credits}× untuk +${order.number}. ` +
        `Saldo sekarang: ${credits[key]}×.`
    });
  }

  if (order.type === "jasher_unlimited") {
    const unlimited = readJSON("jasher-unlimited.json", {});
    const key = String(order.number);

    const current = unlimited[key]?.expiresAt
      ? new Date(unlimited[key].expiresAt)
      : new Date();

    const base =
      current.getTime() > Date.now()
        ? current
        : new Date();

    base.setDate(base.getDate() + Number(order.days || 1));

    unlimited[key] = {
      expiresAt: base.toISOString(),
      addedAt: new Date().toISOString()
    };

    writeJSON("jasher-unlimited.json", unlimited);

    order.status = "approved";
    order.approvedAt = new Date().toISOString();
    order.approvedFrom = "dashboard";

    orders[orderId] = order;
    writeJSON("orders.json", orders);

    return res.json({
      ok: true,
      message:
        `${orderId} berhasil di-ACC. ` +
        `Jasher unlimited ${order.days || 1} hari aktif untuk +${order.number} sampai ` +
        base.toLocaleString("id-ID", {
          timeZone: "Asia/Jakarta"
        })
    });
  }

  const expiresAt = activateLicense(
    order.number,
    order.days
  );

  order.status = "approved";
  order.approvedAt = new Date().toISOString();
  order.approvedFrom = "dashboard";

  orders[orderId] = order;
  writeJSON("orders.json", orders);

  return res.json({
    ok: true,
    message:
      `${orderId} berhasil di-ACC. Lisensi aktif sampai ` +
      expiresAt.toLocaleString("id-ID", {
        timeZone: "Asia/Jakarta"
      })
  });
});

app.post("/api/order/:id/reject", requireAuth, (req, res) => {
  const orderId = String(req.params.id || "").toUpperCase();
  const orders = readJSON("orders.json", {});
  const order = orders[orderId];

  if (!order || order.status !== "pending") {
    return res.status(400).json({
      ok: false,
      message: "Pesanan pending tidak ditemukan."
    });
  }

  backupData("reject_order");

  order.status = "rejected";
  order.rejectedAt = new Date().toISOString();
  order.rejectedFrom = "dashboard";

  orders[orderId] = order;
  writeJSON("orders.json", orders);

  res.json({
    ok: true,
    message: `${orderId} berhasil ditolak.`
  });
});

app.post("/api/order/:id/delete", requireAuth, (req, res) => {
  const orderId = String(req.params.id || "").toUpperCase();
  const orders = readJSON("orders.json", {});
  const order = orders[orderId];

  if (!order) {
    return res.status(404).json({
      ok: false,
      message: "Order tidak ditemukan."
    });
  }

  if (order.status !== "pending") {
    return res.status(400).json({
      ok: false,
      message: "Hanya order pending yang boleh dihapus."
    });
  }

  backupData("delete_order");

  delete orders[orderId];
  writeJSON("orders.json", orders);

  res.json({
    ok: true,
    message: `${orderId} berhasil dihapus.`
  });
});

app.post("/api/license/:number/extend", requireAuth, (req, res) => {
  const number = String(req.params.number || "")
    .replace(/[^0-9]/g, "");

  const days = Number(req.body?.days);

  if (!number) {
    return res.status(400).json({
      ok: false,
      message: "Nomor lisensi tidak valid."
    });
  }

  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    return res.status(400).json({
      ok: false,
      message: "Jumlah hari harus 1 sampai 3650."
    });
  }

  const licenses = readJSON("licenses.json", {});

  if (!licenses[number]) {
    return res.status(404).json({
      ok: false,
      message: "Lisensi tidak ditemukan."
    });
  }

  backupData("extend_license");

  const current = new Date(
    licenses[number].expiresAt || Date.now()
  );

  const base =
    !Number.isNaN(current.getTime()) &&
    current.getTime() > Date.now()
      ? current
      : new Date();

  base.setDate(base.getDate() + days);

  licenses[number].expiresAt = base.toISOString();
  licenses[number].updatedAt = new Date().toISOString();

  writeJSON("licenses.json", licenses);

  res.json({
    ok: true,
    message:
      `Lisensi +${number} diperpanjang ${days} hari.`
  });
});

app.post("/api/license/:number/delete", requireAuth, (req, res) => {
  const number = String(req.params.number || "")
    .replace(/[^0-9]/g, "");

  const licenses = readJSON("licenses.json", {});

  if (!licenses[number]) {
    return res.status(404).json({
      ok: false,
      message: "Lisensi tidak ditemukan."
    });
  }

  backupData("delete_license");

  delete licenses[number];
  writeJSON("licenses.json", licenses);

  res.json({
    ok: true,
    message: `Lisensi +${number} berhasil dihapus.`
  });
});

app.post("/api/backup", requireAuth, (req, res) => {
  const ok = backupData("manual");

  res.status(ok ? 200 : 500).json({
    ok,
    message: ok
      ? "Backup database berhasil dibuat."
      : "Backup database gagal."
  });
});

app.post("/api/pairing", requireAuth, (req, res) => {
  const phone = String(req.body?.phone || "")
    .replace(/[^0-9]/g, "");

  if (phone.length < 8 || phone.length > 16) {
    return res.status(400).json({
      ok: false,
      message: "Nomor WhatsApp tidak valid."
    });
  }

  const control = readJSON("bot-control.json", {});
  control.pairingRequest = phone;
  writeJSON("bot-control.json", control);

  res.json({
    ok: true,
    message: "Request pairing dikirim ke bot."
  });
});

app.post("/api/start-jpm", requireAuth, (req, res) => {
  const content = String(req.body?.content || "").trim();

  if (!content) {
    return res.status(400).json({
      ok: false,
      message: "Teks JPM wajib diisi."
    });
  }

  const state = readJSON("bot-state.json", {});

  if (state.whatsapp !== "connected") {
    return res.status(400).json({
      ok: false,
      message: "WhatsApp belum terhubung."
    });
  }

  if (state.jpmRunning) {
    return res.status(409).json({
      ok: false,
      message: "JPM masih berjalan."
    });
  }

  const control = readJSON("bot-control.json", {});
  control.startJpm = content;
  writeJSON("bot-control.json", control);

  res.json({
    ok: true,
    message: "START JPM dikirim ke bot."
  });
});

app.post("/api/start-swgc", requireAuth, (req, res) => {
  const content = String(req.body?.content || "").trim();

  if (!content) {
    return res.status(400).json({
      ok: false,
      message: "Teks SWGC wajib diisi."
    });
  }

  const state = readJSON("bot-state.json", {});

  if (state.whatsapp !== "connected") {
    return res.status(400).json({
      ok: false,
      message: "WhatsApp belum terhubung."
    });
  }

  if (state.swgcRunning) {
    return res.status(409).json({
      ok: false,
      message: "SWGC masih berjalan."
    });
  }

  const control = readJSON("bot-control.json", {});
  control.startSwgc = content;
  writeJSON("bot-control.json", control);

  res.json({
    ok: true,
    message: "START SWGC dikirim ke bot."
  });
});

app.post("/api/logout-wa", requireAuth, (req, res) => {
  const control = readJSON("bot-control.json", {});

  control.logoutWa = true;

  writeJSON("bot-control.json", control);

  res.json({
    ok: true,
    message: "Perintah logout WhatsApp dikirim ke bot."
  });
});

app.post("/api/stop-jpm", requireAuth, (req, res) => {
  const control = readJSON("bot-control.json", {});
  control.stopJpm = true;
  writeJSON("bot-control.json", control);

  res.json({
    ok: true,
    message: "Perintah STOP JPM dikirim."
  });
});

app.post("/api/stop-swgc", requireAuth, (req, res) => {
  const control = readJSON("bot-control.json", {});
  control.stopSwgc = true;
  writeJSON("bot-control.json", control);

  res.json({
    ok: true,
    message: "Perintah STOP SWGC dikirim."
  });
});

app.post("/api/restart-bot", requireAuth, (req, res) => {
  exec("pm2 restart vyxo-bot", (error) => {
    if (error) {
      return res.status(500).json({
        ok: false,
        message: "Gagal restart bot."
      });
    }

    res.json({
      ok: true,
      message: "Bot berhasil direstart."
    });
  });
});

app.get("/api/logs", requireAuth, (req, res) => {
  exec(
    "pm2 logs vyxo-bot --lines 40 --nostream",
    {
      maxBuffer: 1024 * 1024,
      timeout: 5000
    },
    (error, stdout, stderr) => {
      res.json({
        ok: !error,
        logs: stdout || stderr || "Belum ada log."
      });
    }
  );
});

app.get("/", (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>VYXO STURE</title>

<style>
*{box-sizing:border-box}

body{
  margin:0;
  min-height:100vh;
  font-family:Arial,sans-serif;
  color:#fff;
  background:
    radial-gradient(circle at top right,#392080 0,transparent 30%),
    radial-gradient(circle at bottom left,#101c4a 0,transparent 35%),
    #060912;
}

.hidden{display:none!important}

.container{
  width:min(1100px,100%);
  margin:auto;
  padding:18px;
}

.login-wrap{
  min-height:100vh;
  display:flex;
  justify-content:center;
  align-items:center;
  padding:20px;
}

.login-box{
  width:100%;
  max-width:390px;
  padding:28px;
  background:rgba(17,24,39,.95);
  border:1px solid #2d3748;
  border-radius:22px;
  box-shadow:0 20px 70px rgba(0,0,0,.45);
}

.logo{
  font-size:32px;
  font-weight:900;
  color:#a78bfa;
}

.muted{color:#94a3b8}

input{
  width:100%;
  margin-top:12px;
  padding:14px;
  border:1px solid #374151;
  border-radius:11px;
  color:#fff;
  background:#090e19;
  outline:none;
}

button{
  border:0;
  padding:11px 15px;
  border-radius:10px;
  color:#fff;
  background:#7c3aed;
  font-weight:700;
  cursor:pointer;
}

button:disabled{
  opacity:.45;
  cursor:not-allowed;
}

.login-button{
  width:100%;
  margin-top:15px;
  padding:14px;
}

.header{
  display:flex;
  justify-content:space-between;
  align-items:center;
  gap:15px;
  margin-bottom:20px;
}

.status{
  padding:9px 13px;
  border-radius:999px;
  font-size:12px;
  font-weight:bold;
}

.online{
  color:#4ade80;
  background:#052e16;
  border:1px solid #166534;
}

.offline{
  color:#f87171;
  background:#450a0a;
  border:1px solid #991b1b;
}

.grid{
  display:grid;
  grid-template-columns:repeat(auto-fit,minmax(140px,1fr));
  gap:12px;
}

.card,.panel{
  background:rgba(17,24,39,.93);
  border:1px solid #283244;
  border-radius:17px;
  padding:18px;
}

.card small{color:#94a3b8}

.card h2{
  margin:8px 0 0;
  font-size:30px;
}

.panel{margin-top:16px}

.controls{
  display:flex;
  flex-wrap:wrap;
  gap:9px;
}

.danger{background:#dc2626}
.warning{background:#d97706}
.green{background:#16a34a}
.gray{background:#374151}

.tabs{
  display:flex;
  gap:8px;
  overflow-x:auto;
  margin:18px 0 0;
}

.tab{
  white-space:nowrap;
  background:#1f2937;
}

.tab.active{background:#7c3aed}

.order,.license{
  display:flex;
  justify-content:space-between;
  align-items:center;
  gap:12px;
  padding:14px 0;
  border-bottom:1px solid #283244;
}

.order:last-child,.license:last-child{
  border-bottom:0;
}

.order small,.license small{
  display:block;
  color:#94a3b8;
  margin-top:5px;
}

.actions{
  display:flex;
  gap:6px;
  flex-wrap:wrap;
  justify-content:flex-end;
}

.actions button{
  padding:7px 9px;
  font-size:11px;
}

.badge{
  display:inline-block;
  padding:5px 8px;
  border-radius:8px;
  font-size:10px;
  font-weight:bold;
}

.pending{
  color:#fbbf24;
  background:#422006;
}

.approved{
  color:#4ade80;
  background:#052e16;
}

.rejected{
  color:#f87171;
  background:#450a0a;
}

pre{
  overflow:auto;
  max-height:420px;
  padding:15px;
  border-radius:12px;
  color:#86efac;
  background:#030712;
  white-space:pre-wrap;
  word-break:break-word;
  font-size:11px;
}

.message{
  margin-top:12px;
  color:#fbbf24;
  font-size:13px;
}

@media(max-width:600px){
  .header{align-items:flex-start}
  .order,.license{align-items:flex-start}
  .actions{max-width:120px}
}
</style>
</head>

<body>

<div id="loginPage" class="login-wrap">
  <div class="login-box">
    <div class="logo">VYXO STURE</div>
    <p class="muted">VYXO Bot Management System</p>

    <input id="username" placeholder="Username">
    <input id="password" type="password" placeholder="Password">

    <button class="login-button" onclick="login()">
      MASUK DASHBOARD
    </button>

    <div id="loginMessage" class="message"></div>
  </div>
</div>

<div id="dashboardPage" class="container hidden">

  <div class="header">
    <div>
      <div class="logo">VYXO STURE</div>
      <div class="muted">VYXO Bot Management System</div>
    </div>

    <div id="waStatus" class="status offline">
      ● LOADING
    </div>
  </div>

  <div class="grid">
    <div class="card">
      <small>👥 Grup</small>
      <h2 id="groups">0</h2>
    </div>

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
  </div>

  <div class="panel">
    <h3>📱 Pairing WhatsApp</h3>

    <p class="muted">
      Masukkan nomor bot dengan kode negara, tanpa tanda +.
      Contoh: 628123456789
    </p>

    <input
      id="pairingPhone"
      inputmode="numeric"
      placeholder="628123456789"
    >

    <div class="controls" style="margin-top:10px">
      <button onclick="generatePairing()">
        🔗 GENERATE PAIRING CODE
      </button>
    </div>

    <div id="pairingResult" class="message">
      Belum ada pairing request.
    </div>
  </div>

  <div class="panel">
    <h3>🎛️ Kontrol Bot</h3>

    <textarea
      id="broadcastContent"
      placeholder="Masukkan teks JPM / SWGC..."
      style="
        width:100%;
        min-height:110px;
        margin-bottom:12px;
        padding:13px;
        border-radius:10px;
        border:1px solid #374151;
        background:#090e19;
        color:#fff;
        resize:vertical;
        box-sizing:border-box;
      "
    ></textarea>

    <div class="controls">
      <button class="green"
        onclick="startBroadcast('jpm')">
        🚀 START JPM
      </button>

      <button class="green"
        onclick="startBroadcast('swgc')">
        🚀 START SWGC
      </button>
      <button id="stopJpm" class="danger"
        onclick="action('/api/stop-jpm')">
        🛑 STOP JPM
      </button>

      <button id="stopSwgc" class="danger"
        onclick="action('/api/stop-swgc')">
        🛑 STOP SWGC
      </button>

      <button class="warning"
        onclick="restartBot()">
        🔄 RESTART BOT
      </button>

      <button class="danger"
        onclick="logoutWa()">
        🚪 LOGOUT WA
      </button>

      <button class="green"
        onclick="manualBackup()">
        💾 BACKUP DATA
      </button>

      <button class="gray"
        onclick="logout()">
        🚪 LOGOUT
      </button>
    </div>

    <p class="muted">
      JPM: <b id="jpmState">OFF</b> •
      SWGC: <b id="swgcState">OFF</b>
    </p>

    <div id="broadcastProgress" class="message">
      Belum ada proses broadcast.
    </div>
  </div>

  <div class="tabs">
    <button class="tab active"
      onclick="showTab('orders',this)">
      📦 Pesanan
    </button>

    <button class="tab"
      onclick="showTab('licenseTab',this)">
      🔑 Lisensi
    </button>

    <button class="tab"
      onclick="showTab('logsTab',this);loadLogs()">
      📟 Logs
    </button>
  </div>

  <div id="orders" class="panel"></div>

  <div id="licenseTab" class="panel hidden"></div>

  <div id="logsTab" class="panel hidden">
    <div class="controls">
      <button onclick="loadLogs()">🔄 Refresh Log</button>
    </div>
    <pre id="logs">Tekan Refresh Log...</pre>
  </div>

</div>

<script>
let latestData = null;

function esc(v) {
  return String(v ?? "")
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;");
}

async function login() {
  const usernameEl = document.getElementById("username");
  const passwordEl = document.getElementById("password");
  const messageEl = document.getElementById("loginMessage");

  try {
    messageEl.textContent = "Memproses...";

    const r = await fetch("/api/login", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      credentials: "same-origin",
      body: JSON.stringify({
        username: usernameEl.value.trim(),
        password: passwordEl.value
      })
    });

    const d = await r.json();

    if (!r.ok) {
      messageEl.textContent = d.message || "Login gagal.";
      return;
    }

    window.location.reload();
  } catch (err) {
    messageEl.textContent = "ERROR: " + err.message;
  }
}

async function logout() {
  await fetch("/api/logout", {method:"POST"});
  location.reload();
}

async function checkLogin() {
  const r = await fetch("/api/me");
  const d = await r.json();

  if (d.loggedIn) {
    loginPage.classList.add("hidden");
    dashboardPage.classList.remove("hidden");
    refresh();
  }
}

async function generatePairing() {
  const phoneEl = document.getElementById("pairingPhone");
  const resultEl = document.getElementById("pairingResult");

  const phone = String(phoneEl?.value || "")
    .replace(/[^0-9]/g, "");

  if (!phone) {
    alert("Masukkan nomor WhatsApp bot.");
    return;
  }

  resultEl.textContent = "Meminta pairing code...";

  try {
    const r = await fetch("/api/pairing", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ phone })
    });

    const d = await r.json();

    if (!r.ok) {
      resultEl.textContent =
        d.message || "Pairing gagal.";
      return;
    }

    resultEl.textContent =
      "Request dikirim. Menunggu pairing code...";

    for (let attempt = 1; attempt <= 30; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 1000));

      const statusResponse = await fetch(
        "/api/status?t=" + Date.now()
      );

      if (statusResponse.status === 401) {
        location.reload();
        return;
      }

      const status = await statusResponse.json();

      if (
        status.pairingCode &&
        String(status.pairingPhone || "") === phone
      ) {
        resultEl.innerHTML =
          "🔐 Kode pairing: <b style='font-size:24px;color:#a78bfa'>" +
          esc(status.pairingCode) +
          "</b>";

        return;
      }

      if (status.pairingError) {
        resultEl.textContent =
          "❌ Pairing gagal: " + status.pairingError;
        return;
      }

      resultEl.textContent =
        "Menunggu pairing code... (" + attempt + "/30)";
    }

    resultEl.textContent =
      "⏳ Kode belum muncul setelah 30 detik. Coba sekali lagi.";
  } catch (err) {
    console.error("PAIRING ERROR:", err);

    resultEl.textContent =
      "❌ Error: " + err.message;
  }
}

async function action(url) {
  const r = await fetch(url, {method:"POST"});
  const d = await r.json();
  alert(d.message || "Selesai.");
  refresh();
}

async function orderAction(id,type) {
  const labels = {
    approve:"ACC",
    reject:"TOLAK",
    delete:"HAPUS"
  };

  if (!confirm(labels[type] + " order " + id + "?")) return;

  const r = await fetch(
    "/api/order/" + encodeURIComponent(id) + "/" + type,
    {method:"POST"}
  );

  const d = await r.json();
  alert(d.message || "Selesai.");
  refresh();
}

async function manualBackup() {
  try {
    const r = await fetch("/api/backup", {
      method: "POST"
    });

    const d = await r.json();
    alert(d.message || "Selesai.");
  } catch (err) {
    alert("Backup gagal: " + err.message);
  }
}

async function extendLicense(number) {
  const input = prompt(
    "Tambah berapa hari untuk +" + number + "?",
    "30"
  );

  if (input === null) return;

  const days = Number(input);

  if (!Number.isInteger(days) || days < 1) {
    alert("Jumlah hari tidak valid.");
    return;
  }

  const r = await fetch(
    "/api/license/" +
      encodeURIComponent(number) +
      "/extend",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ days })
    }
  );

  const d = await r.json();
  alert(d.message || "Selesai.");
  refresh();
}

async function deleteLicense(number) {
  if (!confirm("Hapus lisensi +" + number + "?")) {
    return;
  }

  const r = await fetch(
    "/api/license/" +
      encodeURIComponent(number) +
      "/delete",
    {
      method: "POST"
    }
  );

  const d = await r.json();
  alert(d.message || "Selesai.");
  refresh();
}

async function startBroadcast(type) {
  const contentEl = document.getElementById("broadcastContent");
  const content = String(contentEl?.value || "").trim();

  if (!content) {
    alert("Isi teks broadcast dulu.");
    return;
  }

  const label = type === "jpm" ? "JPM" : "SWGC";

  if (!confirm("Mulai " + label + " sekarang?")) {
    return;
  }

  try {
    const r = await fetch("/api/start-" + type, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ content })
    });

    const d = await r.json();
    alert(d.message || "Selesai.");

    setTimeout(refresh, 1200);
  } catch (err) {
    alert("ERROR: " + err.message);
  }
}

async function logoutWa() {
  if (!confirm(
    "Logout nomor WhatsApp dari bot sekarang? Setelah logout, perlu pairing ulang untuk menyambungkan nomor."
  )) {
    return;
  }

  try {
    const r = await fetch("/api/logout-wa", {
      method: "POST"
    });

    const d = await r.json();

    alert(d.message || "Perintah logout dikirim.");

    setTimeout(refresh, 1500);
  } catch (err) {
    alert("Logout WA gagal: " + err.message);
  }
}

async function restartBot() {
  if (!confirm("Restart proses vyxo-bot sekarang?")) return;
  await action("/api/restart-bot");
}

async function loadLogs() {
  logs.textContent = "Memuat log...";

  const r = await fetch("/api/logs");
  const d = await r.json();

  logs.textContent = d.logs || "Tidak ada log.";
}

function showTab(id,button) {
  ["orders","licenseTab","logsTab"].forEach(x => {
    document.getElementById(x).classList.add("hidden");
  });

  document.getElementById(id).classList.remove("hidden");

  document.querySelectorAll(".tab").forEach(x => {
    x.classList.remove("active");
  });

  button.classList.add("active");
}

async function refresh() {
  try {
    const r = await fetch("/api/status?t=" + Date.now());

    if (r.status === 401) {
      location.reload();
      return;
    }

    const d = await r.json();
    latestData = d;

    const connected = d.whatsapp === "connected";

    waStatus.className =
      "status " + (connected ? "online" : "offline");

    waStatus.textContent =
      connected ? "● WA CONNECTED" : "● WA DISCONNECTED";

    groups.textContent = d.groups;
    licenses.textContent = d.licenses;
    pending.textContent = d.pending;
    approved.textContent = d.approved;
    rejected.textContent = d.rejected;

    const progressEl =
      document.getElementById("broadcastProgress");

    if (progressEl) {
      progressEl.innerHTML =
        "📢 JPM: " +
        Number(d.jpmProcessed || 0) + "/" +
        Number(d.jpmTotal || 0) +
        " • ✅ " + Number(d.jpmSuccess || 0) +
        " • ❌ " + Number(d.jpmFailed || 0) +
        "<br>" +
        "📣 SWGC: " +
        Number(d.swgcProcessed || 0) + "/" +
        Number(d.swgcTotal || 0) +
        " • ✅ " + Number(d.swgcSuccess || 0) +
        " • ❌ " + Number(d.swgcFailed || 0);
    }

    jpmState.textContent =
      d.jpmRunning ? "RUNNING" : "OFF";

    swgcState.textContent =
      d.swgcRunning ? "RUNNING" : "OFF";

    stopJpm.disabled = !d.jpmRunning;
    stopSwgc.disabled = !d.swgcRunning;

    if (d.pairingCode) {
      pairingResult.innerHTML =
        "Kode pairing: <b style='font-size:24px;color:#a78bfa'>" +
        esc(d.pairingCode) +
        "</b><br><small>Masukkan kode ini di WhatsApp → Perangkat tertaut → Tautkan dengan nomor telepon.</small>";
    } else if (d.pairingError) {
      pairingResult.textContent =
        "Pairing error: " + d.pairingError;
    } else if (d.whatsapp === "connected") {
      pairingResult.textContent =
        "✅ WhatsApp sudah terhubung.";
    }

    orders.innerHTML =
      "<h3>📦 Pesanan Terbaru</h3>" +
      (
        d.orders.length
          ? d.orders.map(o => {
              const state =
                ["pending","approved","rejected"].includes(o.status)
                  ? o.status
                  : "pending";

              let buttons = "";

              if (state === "pending") {
                buttons = \`
                  <button class="green"
                    onclick="orderAction('\${esc(o.id)}','approve')">
                    ACC
                  </button>

                  <button class="warning"
                    onclick="orderAction('\${esc(o.id)}','reject')">
                    TOLAK
                  </button>

                  <button class="danger"
                    onclick="orderAction('\${esc(o.id)}','delete')">
                    HAPUS
                  </button>
                \`;
              }

              return \`
                <div class="order">
                  <div>
                    <b>\${esc(o.id)}</b>
                    <small>
                      +\${esc(o.number || "-")} •
                      \${esc(o.days || "-")} hari •
                      Rp\${Number(o.price || 0).toLocaleString("id-ID")}
                    </small>
                    <small>
                      <span class="badge \${state}">
                        \${state.toUpperCase()}
                      </span>
                    </small>
                  </div>

                  <div class="actions">
                    \${buttons}
                  </div>
                </div>
              \`;
            }).join("")
          : '<p class="muted">Belum ada pesanan.</p>'
      );

    licenseTab.innerHTML =
      "<h3>🔑 Lisensi</h3>" +
      (
        d.licenseList.length
          ? d.licenseList.map(l => \`
              <div class="license">
                <div>
                  <b>+\${esc(l.number)}</b>
                  <small>
                    Berakhir:
                    \${new Date(l.expiresAt).toLocaleString(
                      "id-ID",
                      {timeZone:"Asia/Jakarta"}
                    )}
                  </small>
                </div>
              </div>
            \`).join("")
          : '<p class="muted">Belum ada lisensi.</p>'
      );

  } catch (err) {
    waStatus.className = "status offline";
    waStatus.textContent = "● DASHBOARD ERROR";
  }
}

checkLogin();
setInterval(() => {
  if (!dashboardPage.classList.contains("hidden")) {
    refresh();
  }
}, 5000);
</script>

</body>
</html>`);
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("🔥 VYXO STURE Dashboard aktif di port " + PORT);
  console.log("👤 User:", ADMIN_USER);
});
