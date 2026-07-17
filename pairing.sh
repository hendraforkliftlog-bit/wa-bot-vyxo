#!/data/data/com.termux/files/usr/bin/bash

cd ~/wa-bot-fixed/wa-bot || exit

echo "== Stop bot =="
pm2 stop vyxo-bot

echo "== Hapus session =="
rm -rf test-session nomor-baru-session session auth auth_info_baileys

echo "== Start bot =="
pm2 start index-final.js --name vyxo-bot

echo "== Tunggu bot siap =="
sleep 5

echo "== Log =="
tail -30 ~/.pm2/logs/vyxo-bot-out.log

echo ""
echo "Kalau muncul:"
echo "[PAIRING] Menunggu nomor dari dashboard..."
echo "atau"
echo "Pairing code berhasil dibuat"
echo "berarti tinggal pairing nomor baru."
