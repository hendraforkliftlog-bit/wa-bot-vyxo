const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  DisconnectReason
} = require("@whiskeysockets/baileys");

const pino = require("pino");
const readline = require("readline");

async function main() {
  const { state, saveCreds } =
    await useMultiFileAuthState("./test-session");

  const { version } = await fetchLatestBaileysVersion();

  console.log("WA VERSION:", version);

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: "silent" }),
    printQRInTerminal: false
  });

  sock.ev.on("creds.update", async () => {
    console.log("CREDS UPDATE TERDETEKSI");
    await saveCreds();
  });

  sock.ev.on("connection.update", ({ connection, lastDisconnect }) => {
    console.log("CONNECTION:", connection);

    if (lastDisconnect?.error) {
      const error = lastDisconnect.error;
      const status =
        error?.output?.statusCode ??
        error?.statusCode ??
        error?.data?.statusCode;

      console.log("STATUS:", status);
      console.log("ERROR:", error?.message || error);
    }

    if (connection === "open") {
      console.log("✅ PAIRING BERHASIL DAN WHATSAPP TERSAMBUNG!");
    }
  });

  if (!state.creds.registered) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    rl.question("Masukkan nomor WhatsApp 628xxx: ", async phone => {
      try {
        const clean = phone.replace(/\D/g, "");

        console.log("Meminta pairing code untuk:", clean);

        const code = await sock.requestPairingCode(clean);

        console.log("");
        console.log("==============================");
        console.log("PAIRING CODE:", code);
        console.log("==============================");
        console.log("");
        console.log("Masukkan kode ke WhatsApp dan jangan tutup Termux.");
      } catch (error) {
        console.log("❌ PAIRING ERROR");
        console.log(error);
      }

      rl.close();
    });
  } else {
    console.log("Session test sudah terdaftar.");
  }
}

main().catch(console.error);
