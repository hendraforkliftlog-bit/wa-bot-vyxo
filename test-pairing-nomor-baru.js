const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  Browsers
} = require("@whiskeysockets/baileys");

const pino = require("pino");

async function main() {
  const { state, saveCreds } =
    await useMultiFileAuthState("./nomor-baru-session");

  const { version } = await fetchLatestBaileysVersion();

  console.log("WA VERSION:", version);

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: "silent" }),
    browser: Browsers.ubuntu("Chrome"),
    markOnlineOnConnect: false,
    syncFullHistory: false
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", ({ connection, lastDisconnect }) => {
    console.log("CONNECTION:", connection);

    if (connection === "open") {
      console.log("✅ BOT AKTIF DAN WHATSAPP TERSAMBUNG!");
      console.log("📩 Ketik .menu dari nomor lain");
    }

    if (connection === "close") {
      console.log("❌ KONEKSI TERPUTUS");
      console.log(lastDisconnect?.error || "");
    }
  });

  sock.ev.on("messages.upsert", async ({ messages }) => {
    try {
      for (const msg of messages || []) {
        if (!msg?.message || msg.key.fromMe) continue;

        const jid = msg.key.remoteJid;
        if (!jid || jid === "status@broadcast") continue;

        const text = (
          msg.message.conversation ||
          msg.message.extendedTextMessage?.text ||
          msg.message.imageMessage?.caption ||
          msg.message.videoMessage?.caption ||
          ""
        ).trim();

        console.log("📩 PESAN MASUK:", text);

        if (text.toLowerCase() === ".menu") {
          const menu = `╭━━━〔 🤖 BOT MENU 〕━━━╮
┃
┃ 👋 Halo! Bot sedang aktif.
┃
┃ 📌 COMMAND:
┃ • .menu
┃ • .ping
┃ • .info
┃ • .owner
┃
╰━━━━━━━━━━━━━━━━━━╯`;

          await sock.sendMessage(jid, { text: menu });
          console.log("✅ MENU TERKIRIM");
        }

        else if (text.toLowerCase() === ".ping") {
          await sock.sendMessage(jid, {
            text: "🏓 Pong! Bot aktif ✅"
          });
        }

        else if (text.toLowerCase() === ".info") {
          await sock.sendMessage(jid, {
            text: "🤖 Bot WhatsApp aktif dan tersambung."
          });
        }

        else if (text.toLowerCase() === ".owner") {
          await sock.sendMessage(jid, {
            text: "👑 Owner: VYXO"
          });
        }
      }
    } catch (error) {
      console.log("❌ ERROR:", error);
    }
  });

  console.log("⏳ Session lama dipakai, menunggu koneksi...");
}

main().catch(console.error);
