const { UploadMedia } = require("./uploader");
const crypto = require("crypto");
const {
  generateWAMessageContent,
  downloadMediaMessage,
  generateWAMessageFromContent,
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} = require("@whiskeysockets/baileys");

const pino = require("pino");
const readline = require("readline");
const fs = require("fs");

const OWNER = process.env.OWNER_NUMBER || "6283850919173";
const PREFIX = "!";
const BOT_NAME = "BOT VYXO";
const DEVELOPER = "VYXO";

const BLACKLIST_FILE = "./blacklist.json";
const ALLOWLIST_FILE = "./allowlist.json";

function loadAllowlist() {
  try {
    if (!fs.existsSync(ALLOWLIST_FILE)) {
      fs.writeFileSync(ALLOWLIST_FILE, "[]");
      return [];
    }
    const data = JSON.parse(fs.readFileSync(ALLOWLIST_FILE, "utf8"));
    return Array.isArray(data) ? data.map(String) : [];
  } catch (error) {
    console.error("ALLOWLIST ERROR:", error);
    return [];
  }
}

function saveAllowlist(list) {
  fs.writeFileSync(ALLOWLIST_FILE, JSON.stringify([...new Set(list.map(String))], null, 2));
}

const LICENSE_FILE = "./licenses.json";

function loadLicenses() {
  try {
    if (!fs.existsSync(LICENSE_FILE)) {
      fs.writeFileSync(LICENSE_FILE, "{}");
      return {};
    }
    const data = JSON.parse(fs.readFileSync(LICENSE_FILE, "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch (error) {
    console.error("LICENSE ERROR:", error);
    return {};
  }
}

function saveLicenses(data) {
  fs.writeFileSync(LICENSE_FILE, JSON.stringify(data, null, 2));
}

function getActiveLicense(number) {
  const licenses = loadLicenses();
  const item = licenses[String(number)];
  if (!item || !item.expiresAt) return null;
  const expiresAt = new Date(item.expiresAt);
  if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
    delete licenses[String(number)];
    saveLicenses(licenses);
    return null;
  }
  return { ...item, expiresAt };
}

function formatRemaining(expiresAt) {
  const ms = Math.max(0, expiresAt.getTime() - Date.now());
  const days = Math.ceil(ms / 86400000);
  return `${days} hari`;
}

const JASHER_UNLIMITED_FILE = "./jasher-unlimited.json";

function loadJasherUnlimited() {
  try {
    if (!fs.existsSync(JASHER_UNLIMITED_FILE)) {
      fs.writeFileSync(JASHER_UNLIMITED_FILE, "{}");
      return {};
    }

    const data = JSON.parse(
      fs.readFileSync(JASHER_UNLIMITED_FILE, "utf8")
    );

    return data && typeof data === "object" && !Array.isArray(data)
      ? data
      : {};
  } catch (error) {
    console.error("JASHER UNLIMITED ERROR:", error);
    return {};
  }
}

function saveJasherUnlimited(data) {
  fs.writeFileSync(
    JASHER_UNLIMITED_FILE,
    JSON.stringify(data, null, 2)
  );
}

function getActiveJasherUnlimited(number) {
  const data = loadJasherUnlimited();
  const item = data[String(number)];

  if (!item?.expiresAt) return null;

  const expiresAt = new Date(item.expiresAt);

  if (
    Number.isNaN(expiresAt.getTime()) ||
    expiresAt.getTime() <= Date.now()
  ) {
    delete data[String(number)];
    saveJasherUnlimited(data);
    return null;
  }

  return {
    ...item,
    expiresAt
  };
}

function activateJasherUnlimited(number, days = 1) {
  const data = loadJasherUnlimited();
  const key = String(number);

  const current = data[key]?.expiresAt
    ? new Date(data[key].expiresAt)
    : new Date();

  const base =
    !Number.isNaN(current.getTime()) &&
    current.getTime() > Date.now()
      ? current
      : new Date();

  base.setDate(base.getDate() + Number(days));

  data[key] = {
    expiresAt: base.toISOString(),
    addedAt: new Date().toISOString()
  };

  saveJasherUnlimited(data);
  return base;
}

const JASHER_CREDITS_FILE = "./jasher-credits.json";
const JASHER_PACKAGES = {
  1: 3000,
  2: 5000,
  3: 7000
};

function loadJasherCredits() {
  try {
    if (!fs.existsSync(JASHER_CREDITS_FILE)) {
      fs.writeFileSync(JASHER_CREDITS_FILE, "{}");
      return {};
    }
    const data = JSON.parse(fs.readFileSync(JASHER_CREDITS_FILE, "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch (error) {
    console.error("JASHER CREDITS ERROR:", error);
    return {};
  }
}

function saveJasherCredits(data) {
  fs.writeFileSync(JASHER_CREDITS_FILE, JSON.stringify(data, null, 2));
}

function getJasherCredits(number) {
  const credits = loadJasherCredits();
  return Number(credits[String(number)] || 0);
}

function addJasherCredits(number, amount) {
  const credits = loadJasherCredits();
  const key = String(number);
  credits[key] = Number(credits[key] || 0) + Number(amount);
  saveJasherCredits(credits);
  return credits[key];
}

function useJasherCredit(number) {
  const credits = loadJasherCredits();
  const key = String(number);
  const current = Number(credits[key] || 0);

  if (current < 1) return false;

  credits[key] = current - 1;
  saveJasherCredits(credits);
  return credits[key];
}

const ORDERS_FILE = "./orders.json";
const QRIS_FILE = "./assets/qris-vyxo-store.png";
const PACKAGES = {
  1: 3000,
  1: 3000,
  7: 10000,
  30: 25000,
  90: 60000
};

function loadOrders() {
  try {
    if (!fs.existsSync(ORDERS_FILE)) {
      fs.writeFileSync(ORDERS_FILE, "{}");
      return {};
    }
    const data = JSON.parse(fs.readFileSync(ORDERS_FILE, "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch (error) {
    console.error("ORDERS ERROR:", error);
    return {};
  }
}

function saveOrders(data) {
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(data, null, 2));
}

function createOrderId() {
  return "VYXO-" + Math.random().toString(36).slice(2, 8).toUpperCase();
}

function rupiah(value) {
  return new Intl.NumberFormat("id-ID").format(value);
}

function activateLicense(number, days) {
  const licenses = loadLicenses();
  const current = licenses[number]?.expiresAt
    ? new Date(licenses[number].expiresAt)
    : new Date();
  const base = current.getTime() > Date.now() ? current : new Date();
  base.setDate(base.getDate() + days);
  licenses[number] = {
    expiresAt: base.toISOString(),
    addedAt: new Date().toISOString()
  };
  saveLicenses(licenses);
  return base;
}

let stopJpm = false;
let stopSwgc = false;
let jpmRunning = false;
let swgcRunning = false;

const BOT_STATE_FILE = "./bot-state.json";
const BOT_CONTROL_FILE = "./bot-control.json";

function writeBotState(extra = {}) {
  try {
    let previous = {};

    if (fs.existsSync(BOT_STATE_FILE)) {
      try {
        previous = JSON.parse(
          fs.readFileSync(BOT_STATE_FILE, "utf8")
        );
      } catch {
        previous = {};
      }
    }

    fs.writeFileSync(
      BOT_STATE_FILE,
      JSON.stringify({
        ...previous,
        whatsapp: previous.whatsapp || "disconnected",
        groups: Number(previous.groups || 0),
        jpmRunning,
        swgcRunning,
        updatedAt: new Date().toISOString(),
        ...extra
      }, null, 2)
    );
  } catch (err) {
    console.error("[STATE ERROR]", err);
  }
}

function readDashboardControl() {
  try {
    if (!fs.existsSync(BOT_CONTROL_FILE)) return;

    const control = JSON.parse(fs.readFileSync(BOT_CONTROL_FILE, "utf8"));

    if (control.startJpm) {
      const content = String(control.startJpm || "").trim();
      control.startJpm = null;

      fs.writeFileSync(
        BOT_CONTROL_FILE,
        JSON.stringify(control, null, 2)
      );

      if (!activeSock) {
        writeBotState({
          whatsapp: "disconnected",
          jpmRunning: false,
          jpmError: "WhatsApp belum terhubung."
        });
        return;
      }

      if (jpmRunning) {
        console.log("[DASHBOARD] JPM masih berjalan.");
        return;
      }

      (async () => {
        try {
          const groups =
            await activeSock.groupFetchAllParticipating();

          const blacklist = loadBlacklist();

          const targets = Object.keys(groups).filter(
            groupId => !blacklist.includes(groupId)
          );

          if (!targets.length) {
            writeBotState({
              whatsapp: "connected",
              jpmRunning: false,
              jpmError: "Tidak ada grup aktif untuk JPM."
            });
            return;
          }

          stopJpm = false;
          jpmRunning = true;

          let success = 0;
          let failed = 0;

          writeBotState({
            whatsapp: "connected",
            jpmRunning: true,
            jpmSuccess: 0,
            jpmFailed: 0,
            jpmTotal: targets.length,
            jpmProcessed: 0,
            jpmError: null
          });

          for (const groupId of targets) {
            if (stopJpm) break;

            try {
              await activeSock.sendMessage(groupId, {
                text: content
              });

              success++;
            } catch (err) {
              failed++;
              console.error("[DASHBOARD JPM GAGAL]", err);
            }

            writeBotState({
              whatsapp: "connected",
              jpmRunning: true,
              jpmSuccess: success,
              jpmFailed: failed,
              jpmTotal: targets.length,
              jpmProcessed: success + failed
            });

            if (!stopJpm) {
              await sleep(randomDelay());
            }
          }

          jpmRunning = false;

          writeBotState({
            whatsapp: "connected",
            jpmRunning: false,
            jpmSuccess: success,
            jpmFailed: failed,
            jpmTotal: targets.length,
            jpmProcessed: success + failed,
            jpmStopped: stopJpm
          });

          console.log(
            `[DASHBOARD JPM SELESAI] Berhasil=${success} Gagal=${failed}`
          );
        } catch (err) {
          jpmRunning = false;

          writeBotState({
            whatsapp: socketConnected ? "connected" : "disconnected",
            jpmRunning: false,
            jpmError: err.message || String(err)
          });

          console.error("[DASHBOARD JPM ERROR]", err);
        }
      })();

      return;
    }

    if (control.startSwgc) {
      const content = String(control.startSwgc || "").trim();
      control.startSwgc = null;

      fs.writeFileSync(
        BOT_CONTROL_FILE,
        JSON.stringify(control, null, 2)
      );

      if (!activeSock) {
        writeBotState({
          whatsapp: "disconnected",
          swgcRunning: false,
          swgcError: "WhatsApp belum terhubung."
        });
        return;
      }

      if (swgcRunning) {
        console.log("[DASHBOARD] SWGC masih berjalan.");
        return;
      }

      (async () => {
        try {
          const groups =
            await activeSock.groupFetchAllParticipating();

          const blacklist = loadBlacklist();

          const targets = Object.keys(groups).filter(
            groupId => !blacklist.includes(groupId)
          );

          if (!targets.length) {
            writeBotState({
              whatsapp: "connected",
              swgcRunning: false,
              swgcError: "Tidak ada grup aktif untuk SWGC."
            });
            return;
          }

          stopSwgc = false;
          swgcRunning = true;

          let success = 0;
          let failed = 0;

          writeBotState({
            whatsapp: "connected",
            swgcRunning: true,
            swgcSuccess: 0,
            swgcFailed: 0,
            swgcTotal: targets.length,
            swgcProcessed: 0,
            swgcError: null
          });

          for (const groupId of targets) {
            if (stopSwgc) break;

            try {
              await activeSock.sendMessage(groupId, {
                text: content
              });

              success++;
            } catch (err) {
              failed++;
              console.error("[DASHBOARD SWGC GAGAL]", err);
            }

            writeBotState({
              whatsapp: "connected",
              swgcRunning: true,
              swgcSuccess: success,
              swgcFailed: failed,
              swgcTotal: targets.length,
              swgcProcessed: success + failed
            });

            if (!stopSwgc) {
              await sleep(randomDelay());
            }
          }

          swgcRunning = false;

          writeBotState({
            whatsapp: "connected",
            swgcRunning: false,
            swgcSuccess: success,
            swgcFailed: failed,
            swgcTotal: targets.length,
            swgcProcessed: success + failed,
            swgcStopped: stopSwgc
          });

          console.log(
            `[DASHBOARD SWGC SELESAI] Berhasil=${success} Gagal=${failed}`
          );
        } catch (err) {
          swgcRunning = false;

          writeBotState({
            whatsapp: socketConnected ? "connected" : "disconnected",
            swgcRunning: false,
            swgcError: err.message || String(err)
          });

          console.error("[DASHBOARD SWGC ERROR]", err);
        }
      })();

      return;
    }

    if (control.logoutWa) {
      control.logoutWa = false;

      fs.writeFileSync(
        BOT_CONTROL_FILE,
        JSON.stringify(control, null, 2)
      );

      console.log("[DASHBOARD] Request LOGOUT WA diterima.");

      if (!activeSock) {
        writeBotState({
          whatsapp: "disconnected",
          groups: 0,
          pairingCode: null,
          pairingPhone: null,
          pairingError: null
        });

        console.log("[LOGOUT WA] Socket sudah tidak aktif.");
        return;
      }

      try {
        writeBotState({
          whatsapp: "logging_out",
          groups: 0
        });

        const sockToLogout = activeSock;

        activeSock = null;
        socketConnected = false;
        pairingInProgress = false;

        sockToLogout.logout().catch(err => console.error("[LOGOUT WA ERROR]", err));

        writeBotState({
          whatsapp: "disconnected",
          groups: 0,
          pairingCode: null,
          pairingPhone: null,
          pairingError: null
        });

        console.log("[LOGOUT WA] Berhasil logout.");
      } catch (err) {
        console.error("[LOGOUT WA ERROR]", err);

        writeBotState({
          whatsapp: "logout_error",
          groups: 0,
          pairingError: err.message || String(err)
        });
      }

      return;
    }

    if (control.stopJpm) {
      stopJpm = true;
      control.stopJpm = false;
      console.log("[DASHBOARD] STOP JPM diterima.");
    }

    if (control.stopSwgc) {
      stopSwgc = true;
      control.stopSwgc = false;
      console.log("[DASHBOARD] STOP SWGC diterima.");
    }

    if (control.pairingRequest) {
      const phone = String(control.pairingRequest)
        .replace(/[^0-9]/g, "");

      control.pairingRequest = null;

      fs.writeFileSync(
        BOT_CONTROL_FILE,
        JSON.stringify(control, null, 2)
      );

      if (pairingInProgress) {
        console.log("[DASHBOARD] Pairing masih diproses.");
        return;
      }

      pairingInProgress = true;

      console.log("[DASHBOARD] Request pairing untuk:", phone);

      writeBotState({
        whatsapp: "generating_pairing",
        pairingCode: null,
        pairingPhone: phone,
        pairingError: null
      });

      (async () => {
        try {
          /*
           * Kalau socket lama masih hidup dan session belum registered,
           * gunakan socket itu. Kalau sudah mati, restart proses supaya
           * startBot() membuat socket fresh.
           */
          if (!activeSock) {
            console.log("[PAIRING] Socket tidak aktif. Restart untuk membuat socket baru.");

            writeBotState({
              whatsapp: "restarting_for_pairing",
              pairingCode: null,
              pairingPhone: phone,
              pairingError: null
            });

            const freshControl = JSON.parse(
              fs.readFileSync(BOT_CONTROL_FILE, "utf8")
            );

            freshControl.pairingRequest = phone;

            fs.writeFileSync(
              BOT_CONTROL_FILE,
              JSON.stringify(freshControl, null, 2)
            );

            process.exit(1);
            return;
          }

          await sleep(1500);

          const code = await activeSock.requestPairingCode(phone);

          writeBotState({
            whatsapp: "waiting_pairing",
            pairingCode: code,
            pairingPhone: phone,
            pairingCreatedAt: new Date().toISOString(),
            pairingError: null
          });

          console.log("[DASHBOARD] Pairing code berhasil dibuat:", code);
        } catch (err) {
          console.error("[DASHBOARD PAIRING ERROR]", err);

          writeBotState({
            whatsapp: "pairing_error",
            pairingCode: null,
            pairingPhone: phone,
            pairingError: err.message || String(err)
          });
        } finally {
          pairingInProgress = false;
        }
      })();

      return;
    }

    fs.writeFileSync(BOT_CONTROL_FILE, JSON.stringify(control, null, 2));
  } catch (err) {
    console.error("[CONTROL ERROR]", err);
  }
}

setInterval(readDashboardControl, 1000);

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function randomDelay() {
  return Math.floor(Math.random() * 10001) + 10000;
}

function loadBlacklist() {
  try {
    if (!fs.existsSync(BLACKLIST_FILE)) {
      fs.writeFileSync(BLACKLIST_FILE, "[]");
      return [];
    }

    const data = JSON.parse(
      fs.readFileSync(BLACKLIST_FILE, "utf8")
    );

    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error("BLACKLIST ERROR:", error);
    return [];
  }
}

function saveBlacklist(list) {
  fs.writeFileSync(
    BLACKLIST_FILE,
    JSON.stringify(list, null, 2)
  );
}

function question(text) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise(resolve => {
    rl.question(text, answer => {
      rl.close();
      resolve(answer);
    });
  });
}

let activeSock = null;
let socketConnected = false;
let pairingInProgress = false;

async function startBot() {
  const { state, saveCreds } =
    await useMultiFileAuthState("./test-session");

  const { version } =
    await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: "silent" }),
    printQRInTerminal: false,
    browser: ["Ubuntu", "Chrome", "20.0.04"]
  });

  activeSock = sock;

  if (!state.creds.registered) {
    console.log("[PAIRING] Session belum terdaftar.");
    console.log("[PAIRING] Menunggu nomor dari dashboard...");

    writeBotState({
      whatsapp: "waiting_number",
      groups: 0,
      pairingCode: null,
      pairingPhone: null,
      pairingError: null
    });
  }

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on(
    "connection.update",
    async ({ connection, lastDisconnect }) => {
      if (connection === "open") {
        socketConnected = true;
        activeSock = sock;
        pairingInProgress = false;

        console.log("");
        console.log(`✅ ${BOT_NAME} BERHASIL TERSAMBUNG!`);
        console.log(`👨‍💻 Developer: ${DEVELOPER}`);
        console.log("");

        try {
          const dashboardGroups = await sock.groupFetchAllParticipating();
          writeBotState({
            whatsapp: "connected",
            groups: Object.keys(dashboardGroups).length,
            pairingCode: null,
            pairingPhone: null,
            pairingError: null
          });
        } catch (err) {
          writeBotState({ whatsapp: "connected" });
        }

        try {
          const ownerCheck = await sock.onWhatsApp(OWNER);
          console.log("[OWNER CHECK]", JSON.stringify(ownerCheck, null, 2));
        } catch (err) {
          console.error("[OWNER CHECK ERROR]", err);
        }
      }

      if (connection === "close") {
        socketConnected = false;

        if (activeSock === sock) {
          activeSock = null;
        }

        pairingInProgress = false;

        writeBotState({
          whatsapp: "disconnected",
          groups: 0
        });

        const statusCode =
          lastDisconnect?.error?.output?.statusCode;

        console.log("\n========== LAST DISCONNECT ==========");
        console.dir(lastDisconnect, { depth: null });
        console.log("[STATUS CODE]", statusCode);
        console.log("[ERROR]", lastDisconnect?.error);
        console.log("[STACK]", lastDisconnect?.error?.stack);
        console.log("=====================================\n");

        if (statusCode !== DisconnectReason.loggedOut) {
          console.log("Menyambungkan ulang...");

          console.log("Koneksi terputus. Restart proses bot diperlukan.");
          process.exit(1);
        } else {
          console.log(
            "Session logout. Login ulang diperlukan."
          );
        }
      }
    }
  );

  sock.ev.on("messages.update", (updates) => {
    for (const update of updates) {
      console.log(
        "[DELIVERY]",
        "jid=" + (update.key?.remoteJid || ""),
        "id=" + (update.key?.id || ""),
        "status=" + (update.update?.status ?? "unknown")
      );
    }
  });

  sock.ev.on("message-receipt.update", (updates) => {
    console.log("[RECEIPT]", JSON.stringify(updates));
  });

  sock.ev.on("messages.upsert", async ({ messages }) => {
    try {
      const msg = messages[0];

      if (!msg?.message) return;


      const jid = msg.key.remoteJid || "";

      console.log(
        "[INCOMING JID]",
        "remoteJid=" + (msg.key.remoteJid || ""),
        "participant=" + (msg.key.participant || ""),
        "fromMe=" + Boolean(msg.key.fromMe)
      );

      const text =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        msg.message.imageMessage?.caption ||
        "";

      const sender =
        msg.key.participant ||
        msg.key.remoteJid ||
        "";

      const senderNumber =
        sender.split("@")[0].split(":")[0];

      // FOTO BUKTI PEMBAYARAN
      if (!msg.key.fromMe && msg.message.imageMessage && !text.startsWith(PREFIX)) {
        const orders = loadOrders();
        const pendingEntry = Object.entries(orders).find(
          ([, o]) => o.number === senderNumber && o.status === "pending"
        );

        if (!pendingEntry) return;

        const [orderId, order] = pendingEntry;

        const proofBuffer = await downloadMediaMessage(
          msg,
          "buffer",
          {},
          {
            reuploadRequest: sock.updateMediaMessage
          }
        );

        const ownerJid = `72181673414879@lid`;

        await sock.sendMessage(ownerJid, {
          image: proofBuffer,
          caption:
            `💳 BUKTI PEMBAYARAN MASUK!\n\n` +
            `🧾 ID: ${orderId}\n` +
            `📱 Nomor: +${senderNumber}\n` +
            (order.type === "jasher"
              ? `🎟️ Jasher: ${order.credits}×\n`
              : `📦 Paket: ${order.days} hari\n`) +
            `💰 Harga: Rp${rupiah(order.price)}\n\n` +
            `Untuk ACC:\n!acc ${orderId}`
        });

        console.log(`[BUKTI] Berhasil dikirim ke ${ownerJid} | Order ${orderId}`);

        return sock.sendMessage(jid, {
          text:
            `✅ Bukti pembayaran berhasil dikirim ke owner.\n\n` +
            `🧾 ID: ${orderId}\n` +
            `⏳ Tunggu owner memeriksa pembayaranmu.`
        });
      }

      if (!text.startsWith(PREFIX)) return;

      const args = text.trim().split(/\s+/);
      const command = args.shift().toLowerCase();
      console.log("[DEBUG COMMAND]", JSON.stringify({ text, command, jid, fromMe: msg.key.fromMe }));

      const ALLOWED_USERS = [OWNER, ...loadAllowlist()];
      const activeLicense = getActiveLicense(senderNumber);

      const PUBLIC_COMMANDS = ["!menu", "!buy", "!cekakses", "!buyjasher", "!cekjasher", "!jasher"];

      if (
        !msg.key.fromMe &&
        !ALLOWED_USERS.includes(senderNumber) &&
        !activeLicense &&
        !PUBLIC_COMMANDS.includes(command)
      ) {
        console.log(`[DITOLAK] Tidak punya akses/lisensi aktif: ${senderNumber}`);
        return;
      }

      console.log(
        `[COMMAND] ${command} | ${jid}`
      );

      if (command === "!menu") {
        return sock.sendMessage(jid, {
          text:
            `╭━━〔 🤖 ${BOT_NAME} 〕━━╮\n\n` +
            `🛒 PEMBELIAN\n` +
            `│ !buy — Lihat paket\n` +
            `│ !buy 1 — Beli 1 hari\n` +
            `│ !buy 7 — Beli 7 hari\n` +
            `│ !buy 30 — Beli 30 hari\n` +
            `│ !buy 90 — Beli 90 hari\n\n` +

            `🔑 LISENSI\n` +
            `│ !cekakses — Cek status lisensi\n\n` +

            `📢 BROADCAST\n` +
            `│ !jpm <pesan>\n` +
            `│ !swgc <teks>\n` +
            `│ !stopjpm\n` +
            `│ !stopswgc\n\n` +

            `🚫 BLACKLIST\n` +
            `│ !blacklist\n` +
            `│ !unblacklist\n` +
            `│ !listblacklist\n\n` +

            `📋 GRUP\n` +
            `│ !listgc\n\n` +

            `👑 OWNER\n` +
            `│ !pesanan\n` +
            `│ !acc <ID>\n` +
            `│ !tolak <ID>\n` +
            `│ !addakses 628xxx\n` +
            `│ !delakses 628xxx\n` +
            `│ !listakses\n` +
            `│ !addlisensi 628xxx 30\n` +
            `│ !dellisensi 628xxx\n` +
            `│ !listlisensi\n\n` +

            `⚡ Powered by ${DEVELOPER}`
        });
      }

      if (command === "!addakses") {
        if (!msg.key.fromMe && senderNumber !== OWNER && senderNumber !== "72181673414879") {
          return sock.sendMessage(jid, { text: "❌ Khusus owner." });
        }
        const number = (args[0] || "").replace(/[^0-9]/g, "");
        if (!number) return sock.sendMessage(jid, { text: "❌ Contoh: !addakses 628123456789" });
        const list = loadAllowlist();
        if (!list.includes(number)) list.push(number);
        saveAllowlist(list);
        return sock.sendMessage(jid, { text: `✅ Akses diberikan ke +${number}` });
      }

      if (command === "!delakses") {
        if (!msg.key.fromMe && senderNumber !== OWNER && senderNumber !== "72181673414879") {
          return sock.sendMessage(jid, { text: "❌ Khusus owner." });
        }
        const number = (args[0] || "").replace(/[^0-9]/g, "");
        const list = loadAllowlist().filter(n => n !== number);
        saveAllowlist(list);
        return sock.sendMessage(jid, { text: `✅ Akses +${number} dihapus.` });
      }

      if (command === "!listakses") {
        if (!msg.key.fromMe && senderNumber !== OWNER && senderNumber !== "72181673414879") {
          return sock.sendMessage(jid, { text: "❌ Khusus owner." });
        }
        const list = loadAllowlist();
        const body = list.length ? list.map((n, i) => `${i + 1}. +${n}`).join("\\n") : "Belum ada user tambahan.";
        return sock.sendMessage(jid, { text: `╭━━〔 🔐 DAFTAR AKSES 〕━━╮\\n\\n👑 Owner: +${OWNER}\\n\\n${body}` });
      }

      if (command === "!addlisensi") {
        if (!msg.key.fromMe && senderNumber !== OWNER && senderNumber !== "72181673414879") {
          return sock.sendMessage(jid, { text: "❌ Khusus owner." });
        }

        const number = (args[0] || "").replace(/[^0-9]/g, "");
        const days = Number.parseInt(args[1], 10);

        if (!number || !Number.isInteger(days) || days <= 0) {
          return sock.sendMessage(jid, {
            text: "❌ Contoh: !addlisensi 628123456789 30"
          });
        }

        const licenses = loadLicenses();
        const current = licenses[number]?.expiresAt
          ? new Date(licenses[number].expiresAt)
          : new Date();

        const base = current.getTime() > Date.now() ? current : new Date();
        base.setDate(base.getDate() + days);

        licenses[number] = {
          expiresAt: base.toISOString(),
          addedAt: new Date().toISOString()
        };
        saveLicenses(licenses);

        return sock.sendMessage(jid, {
          text:
            `✅ LISENSI AKTIF\n\n` +
            `📱 Nomor: +${number}\n` +
            `⏳ Ditambah: ${days} hari\n` +
            `📅 Berakhir: ${base.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}`
        });
      }

      if (command === "!dellisensi") {
        if (!msg.key.fromMe && senderNumber !== OWNER && senderNumber !== "72181673414879") {
          return sock.sendMessage(jid, { text: "❌ Khusus owner." });
        }

        const number = (args[0] || "").replace(/[^0-9]/g, "");
        if (!number) {
          return sock.sendMessage(jid, { text: "❌ Contoh: !dellisensi 628123456789" });
        }

        const licenses = loadLicenses();
        const existed = Boolean(licenses[number]);
        delete licenses[number];
        saveLicenses(licenses);

        return sock.sendMessage(jid, {
          text: existed
            ? `✅ Lisensi +${number} berhasil dihapus.`
            : `ℹ️ Nomor +${number} tidak memiliki lisensi.`
        });
      }

      if (command === "!listlisensi") {
        if (!msg.key.fromMe && senderNumber !== OWNER && senderNumber !== "72181673414879") {
          return sock.sendMessage(jid, { text: "❌ Khusus owner." });
        }

        const licenses = loadLicenses();
        const active = [];

        for (const number of Object.keys(licenses)) {
          const license = getActiveLicense(number);
          if (license) {
            active.push(
              `${active.length + 1}. +${number}\n` +
              `   ⏳ ${formatRemaining(license.expiresAt)}\n` +
              `   📅 ${license.expiresAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}`
            );
          }
        }

        return sock.sendMessage(jid, {
          text:
            `╭━━〔 🔑 LISENSI AKTIF 〕━━╮\n\n` +
            (active.length ? active.join("\n\n") : "Belum ada lisensi aktif.")
        });
      }

      if (command === "!cekakses") {
        if (msg.key.fromMe || senderNumber === OWNER) {
          return sock.sendMessage(jid, {
            text: "👑 Kamu adalah OWNER. Akses tidak memiliki batas waktu."
          });
        }

        if (loadAllowlist().includes(senderNumber)) {
          return sock.sendMessage(jid, {
            text: "✅ Kamu memiliki akses permanen."
          });
        }

        const license = getActiveLicense(senderNumber);
        if (!license) {
          return sock.sendMessage(jid, {
            text: "❌ Kamu tidak memiliki lisensi aktif."
          });
        }

        return sock.sendMessage(jid, {
          text:
            `╭━━〔 🔑 STATUS LISENSI 〕━━╮\n\n` +
            `📱 Nomor: +${senderNumber}\n` +
            `✅ Status: Aktif\n` +
            `⏳ Sisa: ${formatRemaining(license.expiresAt)}\n` +
            `📅 Berakhir: ${license.expiresAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}`
        });
      }

      if (command === "!cekjasher") {
        const credits = getJasherCredits(senderNumber);
        const unlimited = getActiveJasherUnlimited(senderNumber);

        return sock.sendMessage(jid, {
          text:
            `╭━━〔 📢 SALDO JASHER 〕━━╮\n\n` +
            `📱 Nomor: +${senderNumber}\n` +
            `🎟️ Kredit Jasher: ${credits}×\n` +
            (unlimited
              ? `♾️ Unlimited: AKTIF\n` +
                `📅 Berakhir: ${unlimited.expiresAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}\n`
              : `♾️ Unlimited: Tidak aktif\n`) +
            `\nGunakan !buyjasher untuk membeli paket.`
        });
      }

      if (command === "!buyjasher") {
        const selected = String(args[0] || "").toLowerCase();

        const isUnlimited =
          selected === "1hari" ||
          selected === "1day";

        const amount = isUnlimited
          ? 0
          : Number.parseInt(selected, 10);

        const price = isUnlimited
          ? 15000
          : JASHER_PACKAGES[amount];

        if (!price) {
          return sock.sendMessage(jid, {
            text:
              `╭━━〔 📢 LIST JASHER VYXO 〕━━╮\n\n` +
              `🎟️ 1× Jasher — Rp3.000\n` +
              `🎟️ 2× Jasher — Rp5.000\n` +
              `🎟️ 3× Jasher — Rp7.000\n` +
              `♾️ 1 hari unlimited — Rp15.000\n\n` +

              `📖 CARA PEMBELIAN:\n` +
              `• !buyjasher 1\n` +
              `• !buyjasher 2\n` +
              `• !buyjasher 3\n` +
              `• !buyjasher 1hari\n\n` +

              `Setelah QRIS muncul, bayar sesuai nominal lalu kirim foto bukti pembayaran tanpa caption apa pun.\n\n` +

              `📖 CARA PENGGUNAAN:\n` +
              `1. Cek saldo/status: !cekjasher\n` +
              `2. Jalankan: !jasher <teks promosi>\n\n` +

              `📌 Contoh:\n` +
              `!jasher Open jasa edit murah, minat chat pribadi!\n\n` +

              `📝 NOTE:\n` +
              `Untuk menggunakan fitur Jasher wajib teks only.\n` +
              `Foto/media tidak didukung.\n` +
              `1 kredit = 1× putaran Jasher ke semua grup target.\n` +
              `Paket 1 hari unlimited tidak memotong kredit selama masih aktif.`
          });
        }

        const orders = loadOrders();

        const existingPending = Object.entries(orders).find(
          ([, o]) =>
            o.number === senderNumber &&
            o.status === "pending"
        );

        if (existingPending) {
          const [existingId] = existingPending;

          return sock.sendMessage(jid, {
            text:
              `⚠️ Kamu masih punya pesanan pending.\n\n` +
              `🧾 ID: ${existingId}\n` +
              `Selesaikan pembayaran atau tunggu owner memproses pesanan.`
          });
        }

        let orderId = createOrderId();
        while (orders[orderId]) {
          orderId = createOrderId();
        }

        orders[orderId] = {
          type: isUnlimited
            ? "jasher_unlimited"
            : "jasher",
          number: senderNumber,
          buyerJid: jid,
          ...(isUnlimited
            ? { days: 1 }
            : { credits: amount }),
          price,
          status: "pending",
          createdAt: new Date().toISOString()
        };

        saveOrders(orders);

        await sock.sendMessage("72181673414879@lid", {
          text:
            `🔔 PESANAN JASHER BARU!\n\n` +
            `🧾 ID: ${orderId}\n` +
            `📱 Nomor: +${senderNumber}\n` +
            (isUnlimited
              ? `♾️ Paket: 1 hari unlimited\n`
              : `🎟️ Jasher: ${amount}×\n`) +
            `💰 Harga: Rp${rupiah(price)}\n\n` +
            `Untuk ACC:\n!acc ${orderId}`
        });

        return sock.sendMessage(jid, {
          image: fs.readFileSync(QRIS_FILE),
          caption:
            `╭━━〔 💳 PEMBAYARAN JASHER 〕━━╮\n\n` +
            `🧾 ID: ${orderId}\n` +
            `📱 Nomor: +${senderNumber}\n` +
            (isUnlimited
              ? `♾️ Paket: 1 hari unlimited\n`
              : `🎟️ Jasher: ${amount}×\n`) +
            `💰 Harga: Rp${rupiah(price)}\n\n` +
            `Scan QRIS di atas, lalu kirim foto bukti pembayaran tanpa caption apa pun.\n` +
            `Setelah dicek, owner akan mengaktifkan paket Jasher.\n\n` +
            `🤖 BOT VYXO`
        });
      }

      if (command === "!buy") {
        const days = Number.parseInt(args[0], 10);
        const price = PACKAGES[days];

        if (!price) {
          return sock.sendMessage(jid, {
            text:
              "╭━━〔 🛒 PAKET VYXO 〕━━╮\n\n" +
              "📦 1 hari   — Rp3.000\n" +
              "📦 7 hari  — Rp10.000\n" +
              "📦 30 hari — Rp25.000\n" +
              "📦 90 hari — Rp60.000\n\n" +
              "Contoh: !buy 30"
          });
        }

        const orders = loadOrders();

        const existingPending = Object.entries(orders).find(
          ([, o]) => o.number === senderNumber && o.status === "pending"
        );

        if (existingPending) {
          const [existingId, existingOrder] = existingPending;
          return sock.sendMessage(jid, {
            text:
              `⚠️ Kamu masih punya pesanan pending.\n\n` +
              `🧾 ID: ${existingId}\n` +
              `📦 Paket: ${existingOrder.days} hari\n` +
              `💰 Harga: Rp${rupiah(existingOrder.price)}\n\n` +
              `Selesaikan pembayaran atau tunggu owner memproses pesanan.`
          });
        }

        let orderId = createOrderId();
        while (orders[orderId]) orderId = createOrderId();

        orders[orderId] = {
          number: senderNumber,
          buyerJid: jid,
          days,
          price,
          status: "pending",
          createdAt: new Date().toISOString()
        };
        saveOrders(orders);

        await sock.sendMessage(`72181673414879@lid`, {
          text:
            `🔔 PESANAN BARU MASUK!\n\n` +
            `🧾 ID: ${orderId}\n` +
            `📱 Nomor: +${senderNumber}\n` +
            `📦 Paket: ${days} hari\n` +
            `💰 Harga: Rp${rupiah(price)}\n\n` +
            `Untuk ACC:\n!acc ${orderId}`
        });

        return sock.sendMessage(jid, {
          image: fs.readFileSync(QRIS_FILE),
          caption:
            `╭━━〔 💳 PEMBAYARAN VYXO 〕━━╮\n\n` +
            `🧾 ID: ${orderId}\n` +
            `📱 Nomor: +${senderNumber}\n` +
            `📦 Paket: ${days} hari\n` +
            `💰 Harga: Rp${rupiah(price)}\n\n` +
            `Scan QRIS di atas, lalu kirim bukti pembayaran ke owner.\n` +
            `Setelah dicek, owner akan mengaktifkan lisensi.\n\n` +
            `🤖 BOT VYXO`
        });
      }

      if (command === "!pesanan") {
        if (!msg.key.fromMe && senderNumber !== OWNER && senderNumber !== "72181673414879") {
          return sock.sendMessage(jid, { text: "❌ Khusus owner." });
        }

        const orders = loadOrders();
        const pending = Object.entries(orders).filter(([, o]) => o.status === "pending");
        const body = pending.length
          ? pending.map(([id, o], i) =>
              `${i + 1}. ${id}\n📱 +${o.number}\n📦 ${o.days} hari | 💰 Rp${rupiah(o.price)}`
            ).join("\n\n")
          : "Tidak ada pesanan pending.";

        return sock.sendMessage(jid, {
          text: `╭━━〔 📋 PESANAN PENDING 〕━━╮\n\n${body}`
        });
      }

      if (command === "!acc") {
        if (!msg.key.fromMe && senderNumber !== OWNER && senderNumber !== "72181673414879") {
          return sock.sendMessage(jid, { text: "❌ Khusus owner." });
        }

        const orderId = (args[0] || "").toUpperCase();
        const orders = loadOrders();
        const order = orders[orderId];

        if (!order || order.status !== "pending") {
          return sock.sendMessage(jid, { text: "❌ Pesanan pending tidak ditemukan." });
        }

        if (order.type === "jasher_unlimited") {
          const expiresAt = activateJasherUnlimited(
            order.number,
            order.days || 1
          );

          order.status = "approved";
          order.approvedAt = new Date().toISOString();
          orders[orderId] = order;
          saveOrders(orders);

          const buyerJid =
            order.buyerJid ||
            `${order.number}@s.whatsapp.net`;

          await sock.sendMessage(buyerJid, {
            text:
              `╭━━〔 ✅ JASHER UNLIMITED DISETUJUI 〕━━╮\n\n` +
              `🧾 ID: ${orderId}\n` +
              `♾️ Paket: 1 hari unlimited\n` +
              `💰 Harga: Rp${rupiah(order.price)}\n` +
              `📅 Aktif sampai: ${expiresAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}\n\n` +
              `Selama paket aktif, !jasher tidak memotong kredit.\n\n` +
              `🤖 BOT VYXO`
          });

          return sock.sendMessage(jid, {
            text:
              `✅ ${orderId} disetujui. Jasher unlimited +${order.number} aktif sampai ${expiresAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}.`
          });
        }

        if (order.type === "jasher") {
          const newBalance = addJasherCredits(order.number, order.credits);

          order.status = "approved";
          order.approvedAt = new Date().toISOString();
          orders[orderId] = order;
          saveOrders(orders);

          const buyerJid = order.buyerJid || `${order.number}@s.whatsapp.net`;

          await sock.sendMessage(buyerJid, {
            text:
              `╭━━〔 ✅ JASHER DISETUJUI 〕━━╮\n\n` +
              `🧾 ID: ${orderId}\n` +
              `🎟️ Kredit masuk: ${order.credits}×\n` +
              `💰 Harga: Rp${rupiah(order.price)}\n` +
              `💳 Total saldo: ${newBalance}× Jasher\n\n` +
              `Gunakan !cekjasher untuk cek saldo.\n\n` +
              `🤖 BOT VYXO`
          });

          return sock.sendMessage(jid, {
            text:
              `✅ ${orderId} disetujui. Kredit Jasher +${order.credits}× untuk +${order.number}. Saldo sekarang: ${newBalance}×.`
          });
        }

        const expiresAt = activateLicense(order.number, order.days);
        order.status = "approved";
        order.approvedAt = new Date().toISOString();
        orders[orderId] = order;
        saveOrders(orders);

        const buyerJid = order.buyerJid || `${order.number}@s.whatsapp.net`;
        await sock.sendMessage(buyerJid, {
          text:
            `╭━━〔 ✅ PEMBAYARAN DISETUJUI 〕━━╮\n\n` +
            `🧾 ID: ${orderId}\n` +
            `📦 Lisensi: ${order.days} hari\n` +
            `💰 Harga: Rp${rupiah(order.price)}\n` +
            `📅 Aktif sampai: ${expiresAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}\n\n` +
            `🤖 BOT VYXO`
        });

        return sock.sendMessage(jid, {
          text: `✅ ${orderId} disetujui. Lisensi +${order.number} aktif ${order.days} hari.`
        });
      }

      if (command === "!tolak") {
        if (!msg.key.fromMe && senderNumber !== OWNER && senderNumber !== "72181673414879") {
          return sock.sendMessage(jid, { text: "❌ Khusus owner." });
        }

        const orderId = (args[0] || "").toUpperCase();
        const orders = loadOrders();
        const order = orders[orderId];

        if (!order || order.status !== "pending") {
          return sock.sendMessage(jid, { text: "❌ Pesanan pending tidak ditemukan." });
        }

        order.status = "rejected";
        order.rejectedAt = new Date().toISOString();
        orders[orderId] = order;
        saveOrders(orders);

        const buyerJid = order.buyerJid || `${order.number}@s.whatsapp.net`;
        await sock.sendMessage(buyerJid, {
          text: `❌ Pesanan ${orderId} ditolak. Hubungi owner jika merasa sudah membayar.`
        });

        return sock.sendMessage(jid, { text: `✅ ${orderId} berhasil ditolak.` });
      }

      if (command === "!blacklist") {
        if (!jid.endsWith("@g.us")) {
          return sock.sendMessage(jid, {
            text:
              "❌ Jalankan !blacklist di dalam grup yang ingin diblacklist."
          });
        }

        const blacklist = loadBlacklist();

        if (blacklist.includes(jid)) {
          return sock.sendMessage(jid, {
            text:
              "⚠️ Grup ini sudah masuk blacklist."
          });
        }

        blacklist.push(jid);
        saveBlacklist(blacklist);

        return sock.sendMessage(jid, {
          text:
            `🚫 GRUP DIBLACKLIST\n\n` +
            `Grup ini tidak akan menerima JPM atau SWGC.\n\n` +
            `📊 Total blacklist: ${blacklist.length}\n` +
            `👨‍💻 Developer: ${DEVELOPER}`
        });
      }

      if (command === "!unblacklist") {
        if (!jid.endsWith("@g.us")) {
          return sock.sendMessage(jid, {
            text:
              "❌ Jalankan !unblacklist di dalam grup."
          });
        }

        let blacklist = loadBlacklist();

        if (!blacklist.includes(jid)) {
          return sock.sendMessage(jid, {
            text:
              "⚠️ Grup ini tidak ada di blacklist."
          });
        }

        blacklist =
          blacklist.filter(id => id !== jid);

        saveBlacklist(blacklist);

        return sock.sendMessage(jid, {
          text:
            `✅ BLACKLIST DIHAPUS\n\n` +
            `Grup ini kembali dapat menerima JPM dan SWGC.\n\n` +
            `📊 Sisa blacklist: ${blacklist.length}`
        });
      }

      if (command === "!listblacklist") {
        const blacklist = loadBlacklist();

        if (!blacklist.length) {
          return sock.sendMessage(jid, {
            text: "✅ Belum ada grup yang diblacklist."
          });
        }

        const groups =
          await sock.groupFetchAllParticipating();

        let result =
          `╭━━〔 🚫 BLACKLIST 〕━━╮\n\n`;

        blacklist.forEach((groupId, index) => {
          const name =
            groups[groupId]?.subject ||
            "Grup tidak ditemukan";

          result += `${index + 1}. ${name}\n`;
        });

        result +=
          `\n📊 Total: ${blacklist.length} grup\n` +
          `👨‍💻 Developer: ${DEVELOPER}`;

        return sock.sendMessage(jid, {
          text: result
        });
      }

      if (command === "!listgc") {
        const groups =
          await sock.groupFetchAllParticipating();

        const list = Object.values(groups);
        const blacklist = loadBlacklist();

        if (!list.length) {
          return sock.sendMessage(jid, {
            text:
              "Bot belum bergabung ke grup mana pun."
          });
        }

        let result =
          `╭━━〔 📋 DAFTAR GRUP 〕━━╮\n\n`;

        list.forEach((group, index) => {
          const status =
            blacklist.includes(group.id)
              ? "🚫 BLACKLIST"
              : "✅ AKTIF";

          result +=
            `${index + 1}. ${group.subject}\n` +
            `${status}\n\n`;
        });

        result +=
          `📊 Total: ${list.length} grup\n` +
          `👨‍💻 Developer: ${DEVELOPER}`;

        return sock.sendMessage(jid, {
          text: result
        });
      }

      if (command === "!jpm") {
        const content = args.join(" ").trim();
        const imageMessage = msg.message.imageMessage;
        const isImage = !!imageMessage;

        if (!content) {
          return sock.sendMessage(jid, {
            text:
              "❌ Contoh:\n!jpm Promo terbaru dari VYXO!"
          });
        }

        const groups =
          await sock.groupFetchAllParticipating();

        const blacklist = loadBlacklist();

        const targets =
          Object.keys(groups).filter(
            groupId => !blacklist.includes(groupId)
          );

        if (!targets.length) {
          return sock.sendMessage(jid, {
            text:
              "❌ Tidak ada grup aktif untuk JPM."
          });
        }

        stopJpm = false;
        jpmRunning = true;
        writeBotState({ whatsapp: "connected", jpmRunning: true });

        await sock.sendMessage(jid, {
          text:
            `🚀 JPM DIMULAI\n\n` +
            `📢 Target: ${targets.length} grup\n` +
            `🚫 Blacklist: ${blacklist.length} grup\n` +
            `⏳ Delay: acak 10–20 detik\n\n` +
            `Ketik !stopjpm untuk menghentikan.`
        });

        let success = 0;
        let failed = 0;

        for (const groupId of targets) {
          if (stopJpm) break;

          try {
            await sock.sendMessage(groupId, {
              text: content
            });

            success++;

            console.log(
              `[JPM BERHASIL] ${groups[groupId]?.subject}`
            );
          } catch (error) {
            failed++;

            console.log(
              `[JPM GAGAL] ${groups[groupId]?.subject}`
            );
          }

          if (!stopJpm) {
            const delay = randomDelay();

            console.log(
              `[DELAY JPM] ${Math.round(delay / 1000)} detik`
            );

            await sleep(delay);
          }
        }

        jpmRunning = false;
        writeBotState({ whatsapp: "connected", jpmRunning: false });

        return sock.sendMessage(jid, {
          text:
            `╭━━〔 ✅ JPM SELESAI 〕━━╮\n\n` +
            `✅ Berhasil: ${success}\n` +
            `❌ Gagal: ${failed}\n` +
            `🛑 Dihentikan: ${stopJpm ? "Ya" : "Tidak"}\n\n` +
            `🤖 ${BOT_NAME}\n` +
            `👨‍💻 Developer: ${DEVELOPER}`
        });
      }

      if (command === "!stopjpm") {
        stopJpm = true;

        return sock.sendMessage(jid, {
          text:
            `🛑 JPM DIHENTIKAN\n\n` +
            `Proses JPM akan berhenti setelah proses yang sedang berjalan selesai.`
        });
      }

      if (command === "!jasher") {
        const content = args.join(" ").trim();
        const hasMedia = Boolean(
          msg.message?.imageMessage ||
          msg.message?.videoMessage ||
          msg.message?.documentMessage ||
          msg.message?.audioMessage ||
          msg.message?.stickerMessage
        );

        if (hasMedia) {
          return sock.sendMessage(jid, {
            text:
              `❌ JASHER HANYA MENDUKUNG TEKS.\n\n` +
              `📝 NOTE:\n` +
              `Untuk menggunakan fitur Jasher wajib teks only.\n` +
              `Foto/media tidak didukung.\n\n` +
              `Contoh:\n` +
              `!jasher Promo terbaru VYXO!`
          });
        }

        if (!content) {
          return sock.sendMessage(jid, {
            text:
              `❌ Contoh penggunaan:\n` +
              `!jasher Promo terbaru VYXO!\n\n` +
              `📝 NOTE:\n` +
              `Untuk menggunakan fitur Jasher wajib teks only.\n` +
              `Foto/media tidak didukung.`
          });
        }

        const balance = getJasherCredits(senderNumber);
        const unlimited = getActiveJasherUnlimited(senderNumber);

        if (!unlimited && balance < 1) {
          return sock.sendMessage(jid, {
            text:
              `❌ Kredit Jasher kamu habis.\n\n` +
              `🎟️ Saldo: ${balance}×\n` +
              `Ketik !buyjasher untuk membeli kredit.\n\n` +
              `📝 NOTE:\n` +
              `Untuk menggunakan fitur Jasher wajib teks only.`
          });
        }

        const groups = await sock.groupFetchAllParticipating();
        const blacklist = loadBlacklist();

        const targets = Object.keys(groups).filter(
          groupId => !blacklist.includes(groupId)
        );

        if (!targets.length) {
          return sock.sendMessage(jid, {
            text: "❌ Tidak ada grup aktif untuk Jasher."
          });
        }

        const remainingBalance = unlimited
          ? balance
          : useJasherCredit(senderNumber);

        if (!unlimited && remainingBalance === false) {
          return sock.sendMessage(jid, {
            text: "❌ Gagal menggunakan kredit Jasher."
          });
        }

        await sock.sendMessage(jid, {
          text:
            `🚀 JASHER DIMULAI\n\n` +
            `📢 Target: ${targets.length} grup\n` +
            `🚫 Blacklist: ${blacklist.length} grup\n` +
            `📝 Media: Teks only\n` +
            (unlimited
              ? `♾️ Paket: Unlimited aktif\n` +
                `🎟️ Kredit terpakai: 0×\n`
              : `🎟️ Kredit terpakai: 1×\n`) +
            `💳 Sisa saldo: ${remainingBalance}×\n` +
            `⏳ Delay: acak 10–20 detik\n\n` +
            `📝 NOTE:\n` +
            `Untuk menggunakan fitur Jasher wajib teks only.`
        });

        let success = 0;
        let failed = 0;

        for (const groupId of targets) {
          try {
            const inside = await generateWAMessageContent(
              {
                text: content
              },
              {
                upload: sock.waUploadToServer,
                logger: sock.logger
              }
            );

            const messageSecret = crypto.randomBytes(32);

            const generated = generateWAMessageFromContent(
              groupId,
              {
                messageContextInfo: {
                  messageSecret
                },
                groupStatusMessageV2: {
                  message: {
                    ...inside,
                    messageContextInfo: {
                      messageSecret
                    }
                  }
                }
              },
              {
                userJid: sock.user.id
              }
            );

            await sock.relayMessage(
              groupId,
              generated.message,
              {
                messageId: generated.key.id
              }
            );

            success++;

            console.log(
              `[JASHER BERHASIL] ${groups[groupId]?.subject || groupId}`
            );
          } catch (error) {
            failed++;

            console.error(
              `[JASHER GAGAL] ${groups[groupId]?.subject || groupId}`,
              error?.message || error
            );
          }

          if (success + failed < targets.length) {
            const delay = randomDelay();

            console.log(
              `[DELAY JASHER] ${Math.round(delay / 1000)} detik`
            );

            await sleep(delay);
          }
        }

        let finalBalance = getJasherCredits(senderNumber);
        let refunded = false;

        if (success === 0 && !unlimited) {
          finalBalance = addJasherCredits(senderNumber, 1);
          refunded = true;
        }

        return sock.sendMessage(jid, {
          text:
            `╭━━〔 📢 JASHER SELESAI 〕━━╮\n\n` +
            `✅ Berhasil: ${success}\n` +
            `❌ Gagal: ${failed}\n` +
            `🎟️ Refund: ${refunded ? "Ya, +1 kredit" : "Tidak"}\n` +
            `💳 Sisa saldo: ${finalBalance}×\n\n` +
            `📝 NOTE:\n` +
            `Untuk menggunakan fitur Jasher wajib teks only.\n\n` +
            `🤖 ${BOT_NAME}\n` +
            `👨‍💻 Developer: ${DEVELOPER}`
        });
      }

      if (command === "!swgc") {
        if (swgcRunning) {
          return sock.sendMessage(jid, {
            text:
              `⚠️ SWGC masih berjalan.\n\n` +
              `Tunggu proses sebelumnya selesai atau ketik !stopswgc untuk menghentikan.`
          });
        }

        const rawMessage =
          msg.message?.ephemeralMessage?.message ||
          msg.message?.viewOnceMessage?.message ||
          msg.message?.viewOnceMessageV2?.message ||
          msg.message;

        const imageMessage = rawMessage?.imageMessage;
        const caption = imageMessage?.caption || "";
        const content =
          args.join(" ").trim() ||
          caption.replace(/^!swgc\s*/i, "").trim();

        if (!content && !imageMessage) {
          return sock.sendMessage(jid, {
            text:
              "❌ Contoh teks:\n" +
              "!swgc Promo terbaru BOT VYXO!\n\n" +
              "Atau kirim foto dengan caption:\n" +
              "!swgc Teks promosi kamu"
          });
        }

        const groups = await sock.groupFetchAllParticipating();
        const blacklist = loadBlacklist();

        const targets = Object.keys(groups).filter(
          groupId => !blacklist.includes(groupId)
        );

        if (!targets.length) {
          return sock.sendMessage(jid, {
            text: "❌ Tidak ada grup aktif untuk SWGC."
          });
        }

        stopSwgc = false;
        swgcRunning = true;
        writeBotState({
          whatsapp: "connected",
          swgcRunning: true
        });

        let success = 0;
        let failed = 0;

        try {
          let preparedImageMessage = null;

          // Foto diproses SEKALI sebelum loop
          if (imageMessage) {
            console.log("[SWGC FOTO] Download media dimulai...");

            const imageBuffer = await downloadMediaMessage(
              {
                key: msg.key,
                message: rawMessage
              },
              "buffer",
              {},
              {
                reuploadRequest: sock.updateMediaMessage
              }
            );

            if (!imageBuffer || !imageBuffer.length) {
              throw new Error("Buffer foto kosong");
            }

            console.log(
              `[SWGC FOTO] Berhasil download ${imageBuffer.length} bytes`
            );

            const mediaUrl = await UploadMedia(
              imageBuffer,
              "swgc-image.jpg",
              "image"
            );

            if (!mediaUrl) {
              throw new Error(
                "UploadMedia gagal mendapatkan URL foto"
              );
            }

            console.log(`[SWGC FOTO] URL berhasil: ${mediaUrl}`);

            console.log("\n========== SWGC CONTENT ==========");
            console.log(JSON.stringify(content || caption || ""));
            console.log("==================================\n");

            const generatedMedia = await generateWAMessageContent(
              {
                image: { url: mediaUrl },
                caption: content || caption || ""
              },
              {
                upload: sock.waUploadToServer
              }
            );

            if (!generatedMedia?.imageMessage) {
              throw new Error(
                "generateWAMessageContent tidak menghasilkan imageMessage"
              );
            }

            preparedImageMessage = {
              imageMessage: generatedMedia.imageMessage
            };

            console.log(
              "[SWGC FOTO] Foto siap dipakai untuk semua target"
            );
          }

          await sock.sendMessage(jid, {
            text:
              `🚀 SWGC DIMULAI\n\n` +
              `📢 Target: ${targets.length} grup\n` +
              `🚫 Blacklist: ${blacklist.length} grup\n` +
              `🖼️ Media: ${imageMessage ? "Foto" : "Teks"}\n` +
              `⏳ Delay: acak 10–20 detik\n\n` +
              `Ketik !stopswgc untuk menghentikan.`
          });

          for (let i = 0; i < targets.length; i++) {
            const groupId = targets[i];

            if (stopSwgc) break;

            try {
              const inside = preparedImageMessage
                ? preparedImageMessage
                : await generateWAMessageContent(
                    {
                      text: content
                    },
                    {
                      upload: sock.waUploadToServer,
                      logger: sock.logger
                    }
                  );

              const messageSecret = crypto.randomBytes(32);

              const generated = generateWAMessageFromContent(
                groupId,
                {
                  messageContextInfo: {
                    messageSecret
                  },
                  groupStatusMessageV2: {
                    message: {
                      ...inside,
                      messageContextInfo: {
                        messageSecret
                      }
                    }
                  }
                },
                {
                  userJid: sock.user.id
                }
              );

              await sock.relayMessage(
                groupId,
                generated.message,
                {
                  messageId: generated.key.id
                }
              );

              success++;

              console.log(
                `[SWGC BERHASIL] ${groups[groupId]?.subject || groupId}`
              );
            } catch (error) {
              failed++;

              console.error(
                `[SWGC GAGAL] ${groups[groupId]?.subject || groupId}`,
                error?.message || error
              );
            }

            // Delay hanya kalau masih ada target berikutnya
            if (!stopSwgc && i < targets.length - 1) {
              const delay = randomDelay();

              console.log(
                `[DELAY SWGC] ${Math.round(delay / 1000)} detik`
              );

              await sleep(delay);
            }
          }

          return sock.sendMessage(jid, {
            text:
              `╭━━〔 📱 SWGC SELESAI 〕━━╮\n\n` +
              `✅ Berhasil: ${success}\n` +
              `❌ Gagal: ${failed}\n` +
              `🛑 Dihentikan: ${stopSwgc ? "Ya" : "Tidak"}\n\n` +
              `🤖 ${BOT_NAME}\n` +
              `👨‍💻 Developer: ${DEVELOPER}`
          });
        } catch (error) {
          console.error(
            "[SWGC FATAL ERROR]",
            error?.message || error
          );

          return sock.sendMessage(jid, {
            text:
              `❌ SWGC mengalami error.\n\n` +
              `Detail: ${error?.message || "Unknown error"}`
          });
        } finally {
          swgcRunning = false;

          writeBotState({
            whatsapp: "connected",
            swgcRunning: false
          });

          console.log("[SWGC CLEANUP] swgcRunning = false");
        }
      }

      if (command === "!stopswgc") {
        stopSwgc = true;

        return sock.sendMessage(jid, {
          text:
            `🛑 SWGC DIHENTIKAN\n\n` +
            `Proses akan berhenti setelah proses yang sedang berjalan selesai.`
        });
      }

    } catch (error) {
      console.error("ERROR:", error);
    }
  });
}

startBot().catch(console.error);
