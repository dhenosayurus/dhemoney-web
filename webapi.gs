// ============================================
// DheMoney Web API - Apps Script (STANDALONE)
// v5: Tanpa cache GAS (selalu fresh bersama bot Telegram)
//     + Kolom Kategori opsional (kolom L / ke-12, fallback keyword)
//     + Transfer antar dompet atomik (dikecualikan dari cashflow/budget)
//     + Update dompet, hapus budget, perKategori bulan ini, dashboardInit lengkap
// ============================================

const SHEET_NAME = "Log";
const WALLET_SHEET = "Dompet";
const BUDGET_SHEET = "Budget";

function getSpreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  return SpreadsheetApp.openById(id);
}

function getSheet_() { return getSpreadsheet_().getSheetByName(SHEET_NAME); }
function getWalletSheet_() { return getSpreadsheet_().getSheetByName(WALLET_SHEET); }
function getBudgetSheet_() { return getSpreadsheet_().getSheetByName(BUDGET_SHEET); }

function checkKey_(key) {
  const validKey = PropertiesService.getScriptProperties().getProperty("API_SECRET");
  return key && validKey && key === validKey;
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

const CATEGORY_KEYWORDS = {
  "Makanan": [
    "makan", "makanan", "jajan", "brunch", "sarapan", "maksi", "nasi", "nasgor",
    "nasi goreng", "nasi uduk", "nasi kuning", "miegor", "mie", "dimsum",
    "ayam", "bakso", "baso", "bubur", "rujak", "tahu", "siomay",
    "ketoprak", "kebab", "ramen", "gacoan", "gyudon", "cimol", "seblak",
    "waffle", "susu", "kopi", "minum", "minuman", "es kelapa", "es jeruk", "pop es",
    "mixue", "chatime", "momoyo", "tarobun", "teh", "pistachio"
  ],
  "Transportasi": [
    "bensin", "ojek", "parkir", "grab", "gojek", "shuttle",
    "service motor", "servis motor", "cuci motor"
  ],
  "Tagihan": [
    "kuota", "kuota bulanan", "listrik", "wifi", "pulsa", "internet", "paket"
  ],
  "Hiburan": [
    "billiard", "nonton", "game"
  ],
  "Pendidikan": [
    "ngajar", "kkn", "idcard", "id card", "buku", "kuliah", "tugas",
    "buat soal", "cetak banner"
  ],
  "Belanja": [
    "belanja", "alfagift", "alfagit", "alfamart", "indomaret", "pinset",
    "kaos", "telur", "bawang", "cabe", "bumbu", "kecap", "sfood",
    "voucher", "baygon"
  ],
  "Kesehatan": [
    "obat", "wellness"
  ],
  "Kebutuhan Rumah": [
    "kos", "bayar kos", "laundry"
  ],
  "Perawatan Diri": [
    "cukur", "pangkas rambut", "skincare", "jahit"
  ],
  "Olahraga": [
    "gym", "badminton", "lapangan badminton", "shuttlecock", "bola"
  ],
  "Elektronik": [
    "phone service", "service hp", "servis hp", "lcd hp", "casing hp"
  ],
  "Keuangan/Transfer": [
    "reimburse", "reimbure", "rembus", "gopay", "topup spay",
    "top up spay", "topup", "top up", "pinjaman", "balikin",
    "tukar cash", "tuker cash", "saldo tunai"
  ],
  "Pemasukan": [
    "dari ibu", "ibu kirim", "ganti kkn"
  ]
};

const VALID_CATEGORIES = [
  "Makanan", "Transportasi", "Tagihan", "Hiburan", "Pendidikan", "Belanja",
  "Kesehatan", "Kebutuhan Rumah", "Perawatan Diri", "Olahraga",
  "Elektronik", "Keuangan/Transfer", "Pemasukan", "Lainnya"
];

function matchesKeyword_(text, keyword) {
  const kw = (keyword || "").toString().toLowerCase().trim();
  if (!kw) return false;
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(?:^|[^a-z0-9])" + escaped + "(?=$|[^a-z0-9])", "i").test(text);
}

function detectCategory_(keterangan) {
  const text = (keterangan || "").toString().toLowerCase().trim();
  if (!text) return "Lainnya";

  const categoryPriority = [
    "Pemasukan", "Keuangan/Transfer", "Kesehatan", "Makanan",
    "Transportasi", "Tagihan", "Pendidikan", "Olahraga",
    "Elektronik", "Perawatan Diri", "Kebutuhan Rumah", "Hiburan", "Belanja"
  ];

  for (const kategori of categoryPriority) {
    const keywords = CATEGORY_KEYWORDS[kategori] || [];
    for (const keyword of keywords) {
      if (matchesKeyword_(text, keyword)) return kategori;
    }
  }
  return "Lainnya";
}

function resolveCategory_(explicitKategori, keterangan) {
  const clean = (explicitKategori || "").toString().trim();
  if (clean && VALID_CATEGORIES.indexOf(clean) !== -1) return clean;
  return ""; // kosong -> gunakan detectCategory_ secara dinamis saat dibaca
}

function isInternalTransfer_(row) {
  return row.kategori === "Keuangan/Transfer" && /^\[Transfer\b/i.test((row.keterangan || "").trim());
}

function generateId_() {
  return Date.now().toString(36) + "-" + Math.random().toString(36).substring(2, 6);
}

function ensureKategoriHeader_(sheet) {
  if (!sheet) return;
  const headerVal = sheet.getRange(1, 12).getValue();
  if (!headerVal) {
    sheet.getRange(1, 12).setValue("Kategori");
  }
}

// ============ ROUTER ============
function doGet(e) {
  try {
    const params = e.parameter;
    if (!checkKey_(params.key)) return jsonResponse_({ success: false, error: "Unauthorized" });

    if (params.action === "list") return jsonResponse_({ success: true, data: getTransactions_(params) });
    if (params.action === "summary") return jsonResponse_({ success: true, data: getSummary_() });
    if (params.action === "wallets") return jsonResponse_({ success: true, data: getWallets_() });
    if (params.action === "budgets") return jsonResponse_({ success: true, data: getBudgets_(params.bulan) });
    if (params.action === "dashboardInit") return jsonResponse_({ success: true, data: getDashboardInit_() });
    if (params.action === "categories") {
      return jsonResponse_({ success: true, data: { categories: VALID_CATEGORIES, keywords: CATEGORY_KEYWORDS } });
    }
    return jsonResponse_({ success: false, error: "Unknown action" });
  } catch (err) {
    return jsonResponse_({ success: false, error: err.toString() });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (!checkKey_(body.key)) return jsonResponse_({ success: false, error: "Unauthorized" });

    if (body.action === "create") return createTransaction_(body);
    if (body.action === "update") return updateTransaction_(body);
    if (body.action === "delete") return deleteTransaction_(body);
    if (body.action === "transfer") return transferWallet_(body);
    if (body.action === "createWallet") return createWallet_(body);
    if (body.action === "updateWallet") return updateWallet_(body);
    if (body.action === "deleteWallet") return deleteWallet_(body);
    if (body.action === "setBudget") return setBudget_(body);
    if (body.action === "deleteBudget") return deleteBudget_(body);
    if (body.action === "createBatch") return createBatchTransactions_(body);
    return jsonResponse_({ success: false, error: "Unknown action" });
  } catch (err) {
    return jsonResponse_({ success: false, error: err.toString() });
  }
}

function normalizeTanggal_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]") {
    return Utilities.formatDate(value, "GMT+7", "yyyy-MM-dd");
  }
  return (value || "").toString().trim();
}

function normalizeWaktu_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]") {
    return Utilities.formatDate(value, "GMT+7", "HH:mm:ss");
  }
  return (value || "").toString().trim();
}

// ============ TRANSAKSI (baca langsung, tanpa cache) ============
function getAllRows_() {
  const sheet = getSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const lastCol = Math.max(11, Math.min(12, sheet.getLastColumn()));
  const values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  return values
    .map(function (row, idx) {
      const explicitKat = lastCol >= 12 && row[11] ? row[11].toString().trim() : "";
      const keterangan = (row[7] || "").toString();
      return {
        rowIndex: idx + 2,
        no: row[0], tahun: row[1], bulan: row[2],
        tanggal: normalizeTanggal_(row[3]),
        waktu: normalizeWaktu_(row[4]),
        tipe: row[5], jumlah: Number(row[6]) || 0, keterangan: keterangan, saldo: Number(row[8]) || 0, id: row[9],
        dompet: row[10] || "Belum Ditentukan",
        kategori: explicitKat || detectCategory_(keterangan)
      };
    })
    .filter(function (r) { return r.id; });
}

function getTransactions_(params) {
  let rows = getAllRows_();
  if (params.type) rows = rows.filter(function (r) { return r.tipe === params.type; });
  if (params.category) rows = rows.filter(function (r) { return r.kategori === params.category; });
  if (params.dompet) rows = rows.filter(function (r) { return r.dompet === params.dompet; });
  if (params.search) {
    const q = params.search.toLowerCase();
    rows = rows.filter(function (r) {
      return r.keterangan.toLowerCase().indexOf(q) !== -1 ||
        r.kategori.toLowerCase().indexOf(q) !== -1 ||
        r.dompet.toLowerCase().indexOf(q) !== -1;
    });
  }
  if (params.start) rows = rows.filter(function (r) { return r.tanggal >= params.start; });
  if (params.end) rows = rows.filter(function (r) { return r.tanggal <= params.end; });

  rows = rows.slice().sort(function (a, b) { return (a.tanggal + a.waktu) < (b.tanggal + b.waktu) ? 1 : -1; });
  return rows;
}

function getSummary_() {
  return getSummaryFromRows_(getAllRows_());
}

function getDashboardInit_() {
  const rows = getAllRows_();
  const summary = getSummaryFromRows_(rows);
  const recent = rows.slice().sort(function (a, b) {
    return (a.tanggal + a.waktu) < (b.tanggal + b.waktu) ? 1 : -1;
  }).slice(0, 10);
  const wallets = getWalletsFromRows_(rows);
  const bulanIniStr = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM");
  const budgets = getBudgetsFromRows_(rows, bulanIniStr);
  return { summary: summary, recent: recent, wallets: wallets, budgets: budgets };
}

function getSummaryFromRows_(rows) {
  let totalMasuk = 0, totalKeluar = 0, bulanMasuk = 0, bulanKeluar = 0;
  const now = new Date();
  const tahunIni = Number(Utilities.formatDate(now, "GMT+7", "yyyy"));
  const bulanIni = Number(Utilities.formatDate(now, "GMT+7", "MM"));
  const perKategori = {};
  const perKategoriAllTime = {};

  rows.forEach(function (r) {
    const isInternal = isInternalTransfer_(r);
    if (!isInternal) {
      if (r.tipe === "Masuk") totalMasuk += r.jumlah; else totalKeluar += r.jumlah;
    }
    const isThisMonth = Number(r.tahun) === tahunIni && Number(r.bulan) === bulanIni;
    if (!isInternal && isThisMonth) {
      if (r.tipe === "Masuk") bulanMasuk += r.jumlah; else bulanKeluar += r.jumlah;
    }
    if (!isInternal && r.tipe === "Keluar") {
      perKategoriAllTime[r.kategori] = (perKategoriAllTime[r.kategori] || 0) + r.jumlah;
      if (isThisMonth) {
        perKategori[r.kategori] = (perKategori[r.kategori] || 0) + r.jumlah;
      }
    }
  });

  const saldoAkhir = rows.length ? rows[rows.length - 1].saldo : 0;
  return {
    saldo: saldoAkhir,
    totalPemasukan: totalMasuk,
    totalPengeluaran: totalKeluar,
    pemasukanBulanIni: bulanMasuk,
    pengeluaranBulanIni: bulanKeluar,
    sisaBulanIni: bulanMasuk - bulanKeluar,
    jumlahTransaksi: rows.length,
    perKategori: perKategori,
    perKategoriAllTime: perKategoriAllTime
  };
}

function createTransaction_(body) {
  const tipe = body.tipe === "Masuk" ? "Masuk" : "Keluar";
  const jumlah = Number(body.jumlah);
  if (!jumlah || jumlah <= 0) return jsonResponse_({ success: false, error: "Jumlah tidak valid" });

  const keterangan = (body.keterangan || "").toString().substring(0, 200);
  const dompet = (body.dompet || "Belum Ditentukan").toString();
  const kategori = resolveCategory_(body.kategori, keterangan);
  const sheet = getSheet_();

  const tanggal = body.tanggal || Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd");
  const dateParts = tanggal.split("-");
  const waktu = body.waktu || Utilities.formatDate(new Date(), "GMT+7", "HH:mm:ss");
  const id = generateId_();

  ensureKategoriHeader_(sheet);
  sheet.appendRow([0, dateParts[0], dateParts[1], tanggal, waktu, tipe, jumlah, keterangan, 0, id, dompet, kategori]);

  resortAndRenumber_();

  const rowIndex = findRowById_(id);
  const saldoFinal = rowIndex > 0 ? Number(sheet.getRange(rowIndex, 9).getValue()) || 0 : 0;

  return jsonResponse_({
    success: true,
    data: { id: id, saldo: saldoFinal, kategori: kategori || detectCategory_(keterangan) }
  });
}

function findRowById_(id) {
  const sheet = getSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;
  const ids = sheet.getRange(2, 10, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (ids[i][0] === id) return i + 2;
  return -1;
}

// Urutkan ulang SEMUA baris (mempertahankan kolom 1..12 termasuk Kategori),
// lalu hitung ulang No dan Saldo dari awal.
function resortAndRenumber_() {
  const sheet = getSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;

  const numCols = Math.max(12, sheet.getLastColumn());
  const range = sheet.getRange(2, 1, lastRow - 1, numCols);
  const values = range.getValues();

  const rows = values.map(function (row) {
    return { raw: row, tanggal: normalizeTanggal_(row[3]), waktu: normalizeWaktu_(row[4]) };
  });

  rows.sort(function (a, b) {
    const ka = a.tanggal + a.waktu, kb = b.tanggal + b.waktu;
    return ka < kb ? -1 : (ka > kb ? 1 : 0);
  });

  let saldo = 0;
  const newValues = rows.map(function (item, idx) {
    const row = item.raw.slice();
    while (row.length < numCols) row.push("");
    const tipe = row[5];
    const jumlah = Number(row[6]) || 0;
    saldo = tipe === "Masuk" ? saldo + jumlah : saldo - jumlah;
    row[0] = idx + 1;          // No
    row[3] = item.tanggal;     // Tanggal
    row[4] = item.waktu;       // Waktu
    row[8] = saldo;            // Saldo
    return row;
  });

  range.setValues(newValues);
  sheet.getRange(2, 4, newValues.length, 1).setNumberFormat("@");
  sheet.getRange(2, 5, newValues.length, 1).setNumberFormat("@");
}

function updateTransaction_(body) {
  const rowIndex = findRowById_(body.id);
  if (rowIndex === -1) return jsonResponse_({ success: false, error: "Transaksi tidak ditemukan" });

  const jumlah = Number(body.jumlah);
  if (!jumlah || jumlah <= 0) return jsonResponse_({ success: false, error: "Jumlah tidak valid" });

  const tipe = body.tipe === "Masuk" ? "Masuk" : "Keluar";
  const keterangan = (body.keterangan || "").toString().substring(0, 200);
  const tanggal = body.tanggal;
  const dateParts = tanggal.split("-");
  const dompet = (body.dompet || "Belum Ditentukan").toString();
  const kategori = resolveCategory_(body.kategori, keterangan);

  const sheet = getSheet_();
  ensureKategoriHeader_(sheet);
  sheet.getRange(rowIndex, 2).setValue(dateParts[0]);
  sheet.getRange(rowIndex, 3).setValue(dateParts[1]);
  sheet.getRange(rowIndex, 4).setNumberFormat("@").setValue(tanggal);
  sheet.getRange(rowIndex, 6).setValue(tipe);
  sheet.getRange(rowIndex, 7).setValue(jumlah);
  sheet.getRange(rowIndex, 8).setValue(keterangan);
  sheet.getRange(rowIndex, 11).setValue(dompet);
  if (body.kategori !== undefined) {
    sheet.getRange(rowIndex, 12).setValue(kategori);
  }

  resortAndRenumber_();
  return jsonResponse_({ success: true });
}

function deleteTransaction_(body) {
  const rowIndex = findRowById_(body.id);
  if (rowIndex === -1) return jsonResponse_({ success: false, error: "Transaksi tidak ditemukan" });
  const sheet = getSheet_();
  sheet.deleteRow(rowIndex);
  resortAndRenumber_();
  return jsonResponse_({ success: true });
}

function transferWallet_(body) {
  const dari = (body.dari || "").toString().trim();
  const ke = (body.ke || "").toString().trim();
  const jumlah = Number(body.jumlah);
  const adminFee = Number(body.adminFee) || 0;
  const catatan = (body.catatan || "").toString().trim();
  const tanggal = body.tanggal || Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd");

  if (!dari || !ke || dari === ke) {
    return jsonResponse_({ success: false, error: "Dompet asal dan tujuan harus berbeda" });
  }
  if (!jumlah || jumlah <= 0) {
    return jsonResponse_({ success: false, error: "Nominal transfer tidak valid" });
  }

  const sheet = getSheet_();
  ensureKategoriHeader_(sheet);
  const dateParts = tanggal.split("-");
  const now = new Date();
  const waktu = Utilities.formatDate(now, "GMT+7", "HH:mm:ss");
  const baseId = generateId_();
  const suffix = catatan ? " (" + catatan + ")" : "";

  const rowsToAppend = [
    [0, dateParts[0], dateParts[1], tanggal, waktu, "Keluar", jumlah, "[Transfer → " + ke + "]" + suffix, 0, baseId + "-out", dari, "Keuangan/Transfer"],
    [0, dateParts[0], dateParts[1], tanggal, waktu, "Masuk", jumlah, "[Transfer ← " + dari + "]" + suffix, 0, baseId + "-in", ke, "Keuangan/Transfer"]
  ];

  if (adminFee > 0) {
    rowsToAppend.push([
      0, dateParts[0], dateParts[1], tanggal, waktu, "Keluar", adminFee,
      "Biaya admin transfer " + dari + " → " + ke, 0, baseId + "-fee", dari, "Tagihan"
    ]);
  }

  const startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, rowsToAppend.length, 12).setValues(rowsToAppend);
  resortAndRenumber_();

  return jsonResponse_({ success: true, data: { id: baseId, count: rowsToAppend.length } });
}

// ============ DOMPET (WALLET) ============
function getWalletsFromRows_(rows) {
  const sheet = getWalletSheet_();
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();

  return values
    .filter(function (r) { return r[0]; })
    .map(function (r) {
      const nama = r[0], tipe = r[1];
      let saldo = 0;
      rows.forEach(function (t) {
        if (t.dompet === nama) saldo += (t.tipe === "Masuk" ? t.jumlah : -t.jumlah);
      });
      return { nama: nama, tipe: tipe, saldo: saldo };
    });
}

function getWallets_() {
  return getWalletsFromRows_(getAllRows_());
}

function createWallet_(body) {
  const nama = (body.nama || "").toString().trim();
  const tipe = (body.tipe || "Lainnya").toString().trim();
  if (!nama) return jsonResponse_({ success: false, error: "Nama dompet wajib diisi" });

  const sheet = getWalletSheet_();
  if (!sheet) return jsonResponse_({ success: false, error: "Sheet 'Dompet' tidak ditemukan" });

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const existing = sheet.getRange(2, 1, lastRow - 1, 1).getValues().map(function (r) { return r[0]; });
    if (existing.indexOf(nama) !== -1) return jsonResponse_({ success: false, error: "Dompet dengan nama itu sudah ada" });
  }
  sheet.appendRow([nama, tipe]);
  return jsonResponse_({ success: true });
}

function updateWallet_(body) {
  const oldNama = (body.oldNama || "").toString().trim();
  const nama = (body.nama || "").toString().trim();
  const tipe = (body.tipe || "Lainnya").toString().trim();
  if (!oldNama || !nama) return jsonResponse_({ success: false, error: "Nama dompet wajib diisi" });

  const sheet = getWalletSheet_();
  if (!sheet) return jsonResponse_({ success: false, error: "Sheet 'Dompet' tidak ditemukan" });

  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return jsonResponse_({ success: false, error: "Dompet tidak ditemukan" });

  const values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  let targetRow = -1;
  for (let i = 0; i < values.length; i++) {
    if (values[i][0] === oldNama) targetRow = i + 2;
    else if (values[i][0] === nama && nama !== oldNama) {
      return jsonResponse_({ success: false, error: "Dompet dengan nama '" + nama + "' sudah ada" });
    }
  }
  if (targetRow === -1) return jsonResponse_({ success: false, error: "Dompet tidak ditemukan" });

  sheet.getRange(targetRow, 1, 1, 2).setValues([[nama, tipe]]);

  // Update nama dompet pada transaksi terkait di sheet Log
  if (oldNama !== nama) {
    const logSheet = getSheet_();
    const logLastRow = logSheet.getLastRow();
    if (logLastRow > 1) {
      const dompetRange = logSheet.getRange(2, 11, logLastRow - 1, 1);
      const dompetVals = dompetRange.getValues();
      let changed = false;
      for (let i = 0; i < dompetVals.length; i++) {
        if (dompetVals[i][0] === oldNama) {
          dompetVals[i][0] = nama;
          changed = true;
        }
      }
      if (changed) dompetRange.setValues(dompetVals);
    }
  }
  return jsonResponse_({ success: true });
}

function deleteWallet_(body) {
  const nama = (body.nama || "").toString().trim();
  const sheet = getWalletSheet_();
  if (!sheet) return jsonResponse_({ success: false, error: "Sheet 'Dompet' tidak ditemukan" });

  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return jsonResponse_({ success: false, error: "Dompet tidak ditemukan" });

  const values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < values.length; i++) {
    if (values[i][0] === nama) {
      sheet.deleteRow(i + 2);
      return jsonResponse_({ success: true });
    }
  }
  return jsonResponse_({ success: false, error: "Dompet tidak ditemukan" });
}

// ============ BUDGET ============
function normalizeBulan_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]") {
    return Utilities.formatDate(value, "GMT+7", "yyyy-MM");
  }
  return (value || "").toString().trim();
}

function motivasiBudget_(persen) {
  if (persen >= 100) return "Sudah lewat limit, yuk direm dulu 🚨";
  if (persen >= 80) return "Hampir habis, mulai hati-hati ya ⚠️";
  if (persen >= 50) return "Masih terkendali, tetap pantau 👀";
  return "Aman terkendali, lanjutkan! 👍";
}

function getBudgetsFromRows_(rows, bulan) {
  if (!bulan) bulan = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM");

  const spentByCategory = {};
  rows.forEach(function (t) {
    if (isInternalTransfer_(t)) return;
    const rowBulan = t.tahun + "-" + String(t.bulan).padStart(2, "0");
    if (t.tipe === "Keluar" && rowBulan === bulan) {
      spentByCategory[t.kategori] = (spentByCategory[t.kategori] || 0) + t.jumlah;
    }
  });

  const sheet = getBudgetSheet_();
  if (!sheet) return [];

  const lastRow = sheet.getLastRow();
  let budgetRows = [];
  if (lastRow > 1) {
    budgetRows = sheet.getRange(2, 1, lastRow - 1, 3).getValues()
      .filter(function (r) { return normalizeBulan_(r[0]) === bulan; })
      .map(function (r) { return { kategori: r[1], limit: Number(r[2]) }; });
  }

  return budgetRows.map(function (b) {
    const terpakai = spentByCategory[b.kategori] || 0;
    const persen = b.limit > 0 ? Math.round((terpakai / b.limit) * 100) : 0;
    return {
      kategori: b.kategori, limit: b.limit, terpakai: terpakai,
      sisa: b.limit - terpakai, persen: persen, pesan: motivasiBudget_(persen)
    };
  });
}

function getBudgets_(bulan) {
  return getBudgetsFromRows_(getAllRows_(), bulan);
}

function setBudget_(body) {
  const bulan = (body.bulan || "").toString().trim();
  const kategori = (body.kategori || "").toString().trim();
  const limit = Number(body.limit);
  if (!bulan || !kategori || !limit || limit <= 0) {
    return jsonResponse_({ success: false, error: "Data budget tidak valid" });
  }

  const sheet = getBudgetSheet_();
  if (!sheet) return jsonResponse_({ success: false, error: "Sheet 'Budget' tidak ditemukan" });

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const values = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
    for (let i = 0; i < values.length; i++) {
      if (normalizeBulan_(values[i][0]) === bulan && values[i][1] === kategori) {
        sheet.getRange(i + 2, 3).setValue(limit);
        return jsonResponse_({ success: true });
      }
    }
  }

  const newRow = lastRow + 1;
  sheet.getRange(newRow, 1).setNumberFormat("@").setValue(bulan);
  sheet.getRange(newRow, 2).setValue(kategori);
  sheet.getRange(newRow, 3).setValue(limit);
  return jsonResponse_({ success: true });
}

function deleteBudget_(body) {
  const bulan = (body.bulan || "").toString().trim();
  const kategori = (body.kategori || "").toString().trim();
  const sheet = getBudgetSheet_();
  if (!sheet) return jsonResponse_({ success: false, error: "Sheet 'Budget' tidak ditemukan" });

  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return jsonResponse_({ success: false, error: "Budget tidak ditemukan" });

  const values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  for (let i = 0; i < values.length; i++) {
    if (normalizeBulan_(values[i][0]) === bulan && values[i][1] === kategori) {
      sheet.deleteRow(i + 2);
      return jsonResponse_({ success: true });
    }
  }
  return jsonResponse_({ success: false, error: "Budget tidak ditemukan" });
}

function createBatchTransactions_(body) {
  const items = body.items;
  if (!Array.isArray(items) || items.length === 0) {
    return jsonResponse_({ success: false, error: "Tidak ada data transaksi" });
  }

  const sheet = getSheet_();
  ensureKategoriHeader_(sheet);
  const rowsToAppend = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const tipe = item.tipe === "Masuk" ? "Masuk" : "Keluar";
    const jumlah = Number(item.jumlah);
    if (!jumlah || jumlah <= 0) continue;

    const keterangan = (item.keterangan || "").toString().substring(0, 200);
    const dompet = (item.dompet || "Belum Ditentukan").toString();
    const kategori = resolveCategory_(item.kategori, keterangan);
    const tanggal = item.tanggal || Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd");
    const dateParts = tanggal.split("-");
    const waktu = item.waktu || Utilities.formatDate(new Date(), "GMT+7", "HH:mm:ss");
    const id = generateId_() + "-" + i;

    rowsToAppend.push([0, dateParts[0], dateParts[1], tanggal, waktu, tipe, jumlah, keterangan, 0, id, dompet, kategori]);
    Utilities.sleep(2);
  }

  if (rowsToAppend.length === 0) {
    return jsonResponse_({ success: false, error: "Semua baris tidak valid — cek nominal dan catatan" });
  }

  const startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, rowsToAppend.length, 12).setValues(rowsToAppend);

  resortAndRenumber_();

  return jsonResponse_({ success: true, data: { count: rowsToAppend.length } });
}

// ============ BACKFILL (jalankan manual sekali kalau perlu lagi) ============
function backfillOldTransactions_() {
  const sheet = getSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) { Logger.log("Tidak ada data"); return; }

  const range = sheet.getRange(2, 10, lastRow - 1, 2);
  const values = range.getValues();
  let updated = 0;

  for (let i = 0; i < values.length; i++) {
    if (!values[i][0]) {
      values[i][0] = generateId_();
      updated++;
    }
    if (!values[i][1]) {
      values[i][1] = "Belum Ditentukan";
    }
  }
  range.setValues(values);
  Logger.log("Selesai. " + updated + " baris diberi ID baru.");
}
