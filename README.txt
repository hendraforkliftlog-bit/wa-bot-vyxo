BOT VYXO — PANDUAN INSTALASI

1. Ekstrak ZIP lalu masuk ke folder:
   cd wa-bot

2. Install dependency:
   npm install

3. Atur owner (opsional):
   export OWNER_NUMBER=628xxxxxxxxxx

4. Jalankan:
   node index.js

5. Masukkan nomor WhatsApp tanpa tanda + lalu lakukan pairing.

COMMAND AKSES:
!addakses 628xxxxxxxxxx
!delakses 628xxxxxxxxxx
!listakses

CATATAN:
- Folder session tidak disertakan demi keamanan.
- Pembeli harus pairing dengan akun miliknya sendiri.
- node_modules tidak disertakan; jalankan npm install.


SISTEM LISENSI V2
=================
Khusus owner:
!addlisensi 628xxxxxxxxxx 30
!dellisensi 628xxxxxxxxxx
!listlisensi

Untuk user:
!cekakses

Lisensi otomatis kedaluwarsa sesuai jumlah hari. Nomor dengan lisensi aktif dapat memakai fitur bot.


V3 SEMI-OTOMATIS
================
Pembeli:
!buy 7
!buy 30
!buy 90

Owner:
!pesanan
!acc VYXO-XXXXXX
!tolak VYXO-XXXXXX

Alur:
Pembeli memilih paket -> bot mengirim QRIS -> pembeli kirim bukti pembayaran ->
owner memeriksa pembayaran -> owner menyetujui ID pesanan -> lisensi aktif otomatis.

Harga default:
7 hari = Rp10.000
30 hari = Rp25.000
90 hari = Rp60.000

Catatan: sistem ini semi-otomatis. Bot tidak memverifikasi transaksi QRIS secara otomatis.
