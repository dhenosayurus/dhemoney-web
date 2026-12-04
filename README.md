# DheMoney Web (v2)

Dashboard web keuangan pribadi bergaya *Passbook*, terhubung ke **Google Spreadsheet** (lewat Google Apps Script `webapi.gs`) serta dilengkapi **AI Scan Foto Struk** berbasis Gemini Vision di Vercel Serverless Functions.

## Fitur Utama

- **Scan Foto Struk & Screenshot QRIS/Transfer (`api/scan-receipt.js`)**:
  Foto struk belanja, nota, atau tempel (`Ctrl+V`) screenshot QRIS/m-banking. AI mengekstrak nama toko, tanggal, nominal, dompet, **14 kategori DheMoney**, serta rincian item (bisa disimpan 1 transaksi atau dipecah per item ke Batch).
- **Universal Quick-Entry Sheet (`N` / `S` / `T`)**:
  Catat transaksi instan langsung dari Dashboard maupun halaman mana saja tanpa reload:
  - *Smart Text Input* instan (misal ketik `"kopi 25rb gopay"` → otomatis mengisi nominal, kategori, dan dompet).
  - Template favorit 1-tap, tombol nominal cepat (`+10rb`, `+25rb`, `+50rb`, `+100rb`), pemilih 14 kategori, dan ingat dompet terakhir.
- **SWR Cache + Optimistic Sync**:
  Data tampil instan dari cache lokal browser saat membuka halaman, lalu sinkronisasi diam-diam dengan Google Sheets.
- **Manajemen Dompet & Transfer**:
  Ringkasan total aset, transfer antar dompet (dengan biaya admin opsional), edit dompet, dan **Sesuaikan Saldo (Rekonsiliasi)** otomatis.
- **Insight & Laporan**:
  *Safe-to-Spend* harian, rata-rata pengeluaran/hari, pengingat tagihan rutin bulanan, *Budget Watch*, perbandingan periode sebelumnya, Top 5 pengeluaran, **Export CSV**, serta **Dark Mode**.

## Struktur Project

```text
/
├── index.html              Dashboard + Safe-to-Spend + Budget Watch + Pengingat Rutin
├── transaksi.html          Daftar transaksi + filter 14 kategori + Batch/Paste
├── dompet.html             Total aset + kelola dompet + rekonsiliasi saldo
├── laporan.html            Grafik tren, kategori, perbandingan periode, budget, CSV
├── setup.html              Konfigurasi Web App URL & Secret Key (atau info Vercel Proxy)
├── webapi.gs               Google Apps Script v5 untuk disalin ke Apps Script
├── vercel.json             Konfigurasi headers & durasi fungsi Vercel
├── sw.js                   Service Worker PWA untuk app shell
├── api/
│   ├── scan-receipt.js     Vercel Function: Gemini Vision OCR struk & smart text
│   └── gas.js              Vercel Function: proxy opsional ke GAS
├── css/style.css           Desain Passbook + Light/Dark Mode
├── js/
│   ├── config.js           Konfigurasi koneksi, tema, template, & tagihan rutin
│   ├── categories.js       14 kategori resmi & keyword deteksi (sinkron dengan webapi.gs)
│   ├── store.js            SWR cache & analitik Safe-to-Spend / CSV / rekonsiliasi
│   ├── api.js              API wrapper, Smart Text parser, & kompresi gambar
│   ├── receipt-scanner.js  UI kamera, upload, Ctrl+V paste, & pisah per item
│   ├── quick-entry.js      Universal sheet Catat / Scan / Transfer + keyboard shortcuts
│   ├── dashboard.js
│   ├── transaksi.js
│   ├── dompet.js
│   └── laporan.js
└── tests/logic.test.mjs    Unit test Node.js (`npm test`)
```

## Setup Google Apps Script (`webapi.gs` v5)

1. Buka project Google Apps Script Anda yang terhubung ke Spreadsheet `Log`, `Dompet`, dan `Budget`.
2. Salin seluruh isi [webapi.gs](webapi.gs) ke `Code.gs` / `webapi.gs` di editor Apps Script.
3. Pastikan Script Properties memiliki `SPREADSHEET_ID` dan `API_SECRET`.
4. Klik **Deploy → Manage deployments → Edit → Version: New version → Deploy**.
   > Catatan: Baris lama (11 kolom) dan transaksi dari bot Telegram tetap kompatibel 100%. Kolom ke-12 (`Kategori`) akan terisi otomatis ketika transaksi dibuat/diubah dengan kategori manual atau hasil scan struk.

## Deploy ke Vercel

1. Push project ke repository GitHub Anda, lalu import di **Vercel** (Framework Preset: `Other` / Static + Serverless Functions).
2. Tambahkan **Environment Variables** di Project Settings Vercel:
   - `GEMINI_API_KEY` *(Wajib untuk Scan Struk)* — dapatkan dari Google AI Studio.
   - `GAS_WEBAPP_URL` & `GAS_API_SECRET` *(Opsional)* — jika diisi, semua perangkat otomatis terhubung tanpa mengisi `setup.html`.
3. Redeploy sekali setelah menambahkan Environment Variables.

## Pengujian Lokal

```bash
npm test
```
