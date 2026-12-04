import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import receiptHandler, {
  sanitizeCategory,
  matchWalletName,
  normalizeReceiptResult
} from "../api/scan-receipt.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function loadBrowserScripts(files) {
  const ctx = {
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    RegExp,
    JSON,
    URLSearchParams,
    globalThis: null
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const rel of files) {
    const code = fs.readFileSync(path.join(rootDir, rel), "utf8");
    vm.runInContext(code, ctx, { filename: rel });
  }
  return ctx;
}

test("Categories & detectCategoryLocal match all 14 webapi.gs categories", () => {
  const ctx = loadBrowserScripts(["js/categories.js"]);
  const { KATEGORI_LIST, detectCategoryLocal, isInternalTransferTx } = ctx.DheCategories;

  assert.equal(KATEGORI_LIST.length, 14);
  assert.equal(detectCategoryLocal("beli kopi kenangan", "Keluar"), "Makanan");
  assert.equal(detectCategoryLocal("isi bensin pertalite", "Keluar"), "Transportasi");
  assert.equal(detectCategoryLocal("bayar kos bulanan", "Keluar"), "Kebutuhan Rumah");
  assert.equal(detectCategoryLocal("beli obat di apotek", "Keluar"), "Kesehatan");
  assert.equal(detectCategoryLocal("service hp lcd", "Keluar"), "Elektronik");
  assert.equal(detectCategoryLocal("main badminton", "Keluar"), "Olahraga");
  assert.equal(detectCategoryLocal("cukur rambut", "Keluar"), "Perawatan Diri");
  assert.equal(detectCategoryLocal("dari ibu", "Masuk"), "Pemasukan");
  assert.equal(detectCategoryLocal("sesuatu acak", "Masuk"), "Pemasukan");
  assert.equal(detectCategoryLocal("sesuatu acak", "Keluar"), "Lainnya");

  assert.equal(
    isInternalTransferTx({ kategori: "Keuangan/Transfer", keterangan: "[Transfer → GoPay]" }),
    true
  );
  assert.equal(
    isInternalTransferTx({ kategori: "Keuangan/Transfer", keterangan: "topup gopay" }),
    false
  );
});

test("parseSmartLine & parseSmartText parse Indonesian shorthand and wallets", () => {
  const ctx = loadBrowserScripts(["js/categories.js", "js/api.js"]);
  const { parseSmartLine, parseSmartText, formatRupiah } = ctx.DheParsers;
  const wallets = [{ nama: "BCA" }, { nama: "GoPay" }, { nama: "Tunai" }];

  const p1 = parseSmartLine("kopi kenangan 28rb gopay", wallets);
  assert.equal(p1.tipe, "Keluar");
  assert.equal(p1.jumlah, 28000);
  assert.equal(p1.dompet, "GoPay");
  assert.equal(p1.kategori, "Makanan");
  assert.equal(p1.keterangan, "kopi kenangan");

  const p2 = parseSmartLine("gaji 5.5jt bca", wallets);
  assert.equal(p2.tipe, "Masuk");
  assert.equal(p2.jumlah, 5500000);
  assert.equal(p2.dompet, "BCA");
  assert.equal(p2.kategori, "Pemasukan");

  const multi = parseSmartText("makan siang 25k gopay\nparkir 3rb tunai", wallets);
  assert.equal(multi.length, 2);
  assert.equal(multi[0].jumlah, 25000);
  assert.equal(multi[1].jumlah, 3000);
  assert.equal(multi[1].kategori, "Transportasi");

  assert.equal(formatRupiah(-15000), "-Rp15.000");
});

test("Analytics: Safe-to-Spend, Reconciliation, and CSV Export", () => {
  const ctx = loadBrowserScripts(["js/store.js"]);
  const { computeSafeToSpend, computeReconciliationDiff, buildCsvFromTransactions } = ctx.DheAnalytics;

  const pulse = computeSafeToSpend({
    saldo: 2000000,
    pemasukanBulanIni: 3000000,
    pengeluaranBulanIni: 1500000,
    sisaBulanIni: 1500000,
    todayDate: "2026-04-15T10:00:00+07:00"
  });
  // April has 30 days. On day 15, daysRemaining = 16, avgDailySpend = 100000, dailySafe = 93750
  assert.equal(pulse.daysInMonth, 30);
  assert.equal(pulse.daysRemaining, 16);
  assert.equal(pulse.avgDailySpend, 100000);
  assert.equal(pulse.dailySafe, 93750);

  const recPos = computeReconciliationDiff(100000, 125000);
  assert.deepEqual({ ...recPos }, { diff: 25000, tipe: "Masuk", jumlah: 25000 });

  const recNeg = computeReconciliationDiff(100000, 80000);
  assert.deepEqual({ ...recNeg }, { diff: -20000, tipe: "Keluar", jumlah: 20000 });

  const csv = buildCsvFromTransactions([
    { tanggal: "2026-04-15", waktu: "12:00:00", tipe: "Keluar", kategori: "Makanan", dompet: "BCA", jumlah: 35000, keterangan: 'Ayam "Geprek", Es Teh' }
  ]);
  assert.ok(csv.startsWith("\uFEFFTanggal,Waktu,Tipe,Kategori,Dompet,Jumlah,Keterangan"));
  assert.ok(csv.includes('"Ayam ""Geprek"", Es Teh"'));
});

test("Receipt scanner helpers & API handler validation + mock Gemini response", async () => {
  assert.equal(sanitizeCategory("kesehatan"), "Kesehatan");
  assert.equal(sanitizeCategory("TidakAda"), "Lainnya");
  assert.equal(matchWalletName("QRIS BCA Mobile", ["Tunai", "BCA", "GoPay"]), "BCA");

  const norm = normalizeReceiptResult(
    {
      merchant: "Indomaret",
      tanggal: "invalid-date",
      total: 0,
      tipe: "Keluar",
      kategori: "Belanja",
      dompet: "gopay",
      items: [
        { nama: "Susu UHT", jumlah: 18000, kategori: "Makanan" },
        { nama: "Sabun", jumlah: 12000, kategori: "Perawatan Diri" }
      ],
      confidence: "high"
    },
    { wallets: ["BCA", "GoPay"], today: "2026-04-15" }
  );
  assert.equal(norm.tanggal, "2026-04-15");
  assert.equal(norm.total, 30000);
  assert.equal(norm.dompet, "GoPay");
  assert.equal(norm.items.length, 2);
  assert.equal(norm.isStatement, false);

  const statementNorm = normalizeReceiptResult(
    {
      isStatement: true,
      merchant: "SeaBank",
      tanggal: "2026-12-04",
      total: 0,
      tipe: "Keluar",
      kategori: "Keuangan/Transfer",
      dompet: "SeaBank",
      items: [
        { nama: "QRIS Kopi Kenangan", jumlah: 25000, kategori: "Makanan", tipe: "Keluar", tanggal: "2026-12-04" },
        { nama: "Transfer Masuk Budi", jumlah: 200000, kategori: "Pemasukan", tipe: "Masuk", tanggal: "2026-12-03" }
      ],
      confidence: "high"
    },
    { wallets: ["BCA", "SeaBank"], today: "2026-12-04" }
  );
  assert.equal(statementNorm.isStatement, true);
  assert.equal(statementNorm.dompet, "SeaBank");
  assert.equal(statementNorm.items[0].tipe, "Keluar");
  assert.equal(statementNorm.items[0].tanggal, "2026-12-04");
  assert.equal(statementNorm.items[1].tipe, "Masuk");
  assert.equal(statementNorm.items[1].tanggal, "2026-12-03");

  function mockRes() {
    const res = { statusCode: 200, headers: {}, body: null };
    res.setHeader = (k, v) => { res.headers[k] = v; };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (data) => { res.body = data; return res; };
    return res;
  }

  // Method check
  const res405 = mockRes();
  await receiptHandler({ method: "GET" }, res405);
  assert.equal(res405.statusCode, 405);

  // Missing API key
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const res503 = mockRes();
  await receiptHandler({ method: "POST", body: { textInput: "kopi 25rb" } }, res503);
  assert.equal(res503.statusCode, 503);

  // Mock Gemini response + model fallback verification
  process.env.GEMINI_API_KEY = "test-key";
  const origFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async (url) => {
    fetchCalls++;
    if (fetchCalls === 1 && url.includes("gemini-3.5-flash-lite")) {
      return {
        ok: false,
        status: 404,
        json: async () => ({ error: { message: "Model no longer available" } })
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                tipe: "Keluar",
                merchant: "Kopi Kenangan",
                tanggal: "2026-04-15",
                total: 28000,
                kategori: "Makanan",
                dompet: "GoPay",
                keterangan: "Kopi Kenangan — Latte",
                confidence: "high",
                items: [{ nama: "Latte", jumlah: 28000, kategori: "Makanan" }]
              })
            }]
          }
        }]
      })
    };
  };

  try {
    const res200 = mockRes();
    await receiptHandler(
      { method: "POST", body: { textInput: "Kopi Kenangan Latte 28000 QRIS GoPay", wallets: ["BCA", "GoPay"], today: "2026-04-15" } },
      res200
    );
    assert.equal(res200.statusCode, 200);
    assert.equal(fetchCalls, 2);
    assert.equal(res200.body.success, true);
    assert.equal(res200.body.data.total, 28000);
    assert.equal(res200.body.data.dompet, "GoPay");
    assert.equal(res200.body.data.kategori, "Makanan");
  } finally {
    globalThis.fetch = origFetch;
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    else delete process.env.GEMINI_API_KEY;
  }
});

test("HTML files have valid script references and no customRange inline display bug", () => {
  const htmlFiles = ["index.html", "transaksi.html", "dompet.html", "laporan.html", "setup.html"];
  for (const file of htmlFiles) {
    const html = fs.readFileSync(path.join(rootDir, file), "utf8");
    const scriptMatches = [...html.matchAll(/<script\s+src="([^"]+)"/g)];
    for (const m of scriptMatches) {
      const src = m[1];
      if (/^https?:\/\//.test(src)) continue;
      assert.ok(fs.existsSync(path.join(rootDir, src)), `Missing script ${src} referenced in ${file}`);
    }
  }
  const laporanHtml = fs.readFileSync(path.join(rootDir, "laporan.html"), "utf8");
  assert.ok(!/id="customRange"[^>]*display:\s*flex/.test(laporanHtml));
});
