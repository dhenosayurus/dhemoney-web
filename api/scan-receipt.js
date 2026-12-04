const VALID_CATEGORIES = [
  "Makanan",
  "Transportasi",
  "Tagihan",
  "Hiburan",
  "Pendidikan",
  "Belanja",
  "Kesehatan",
  "Kebutuhan Rumah",
  "Perawatan Diri",
  "Olahraga",
  "Elektronik",
  "Keuangan/Transfer",
  "Pemasukan",
  "Lainnya"
];

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif"
]);

export function sanitizeCategory(cat) {
  const clean = (cat || "").toString().trim();
  if (VALID_CATEGORIES.includes(clean)) return clean;
  const lower = clean.toLowerCase();
  const matched = VALID_CATEGORIES.find((c) => c.toLowerCase() === lower);
  return matched || "Lainnya";
}

export function matchWalletName(suggested, wallets = []) {
  if (!suggested || !Array.isArray(wallets) || !wallets.length) return "";
  const clean = suggested.toString().trim().toLowerCase();
  if (!clean) return "";
  const exact = wallets.find((w) => w.toLowerCase() === clean);
  if (exact) return exact;
  const partial = wallets.find(
    (w) => clean.includes(w.toLowerCase()) || w.toLowerCase().includes(clean)
  );
  return partial || "";
}

export function normalizeReceiptResult(raw, { wallets = [], today = "" } = {}) {
  const fallbackDate = /^\d{4}-\d{2}-\d{2}$/.test(today)
    ? today
    : new Date().toISOString().slice(0, 10);

  const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(raw?.tanggal || "")
    ? raw.tanggal
    : fallbackDate;

  const tipe = raw?.tipe === "Masuk" ? "Masuk" : "Keluar";
  const merchant = (raw?.merchant || "").toString().trim().slice(0, 80);
  const kategori = sanitizeCategory(raw?.kategori);
  const dompet = matchWalletName(raw?.dompet, wallets);

  const items = Array.isArray(raw?.items)
    ? raw.items
        .map((item) => ({
          nama: (item?.nama || "").toString().trim().slice(0, 160),
          jumlah: Math.max(0, Math.round(Number(item?.jumlah) || 0)),
          kategori: sanitizeCategory(item?.kategori || kategori),
          tipe: item?.tipe === "Masuk" ? "Masuk" : item?.tipe === "Keluar" ? "Keluar" : tipe,
          tanggal: /^\d{4}-\d{2}-\d{2}$/.test(item?.tanggal || "") ? item.tanggal : tanggal
        }))
        .filter((it) => it.nama && it.jumlah > 0)
    : [];

  let total = Math.max(0, Math.round(Number(raw?.total) || 0));
  if (!total && items.length) {
    total = items.reduce((acc, it) => acc + it.jumlah, 0);
  }

  let keterangan = (raw?.keterangan || "").toString().trim().slice(0, 200);
  if (!keterangan) {
    const itemSummary = items.slice(0, 3).map((i) => i.nama).join(", ");
    if (merchant && itemSummary) keterangan = `${merchant} — ${itemSummary}`;
    else keterangan = merchant || itemSummary || "Transaksi dari struk";
  }

  const confidence = ["high", "medium", "low"].includes(raw?.confidence)
    ? raw.confidence
    : "medium";

  return {
    isStatement: Boolean(raw?.isStatement),
    tipe,
    merchant,
    tanggal,
    total,
    kategori,
    dompet,
    keterangan,
    items,
    confidence,
    notes: (raw?.notes || "").toString().trim().slice(0, 200)
  };
}

function buildPrompt({ wallets = [], today = "", textInput = "" }) {
  const walletText = wallets.length
    ? `Daftar dompet pengguna: ${wallets.join(", ")}.`
    : "Daftar dompet pengguna tidak tersedia.";

  const baseRules = `Kamu adalah asisten pencatat keuangan pribadi Indonesia untuk aplikasi DheMoney.
Tugas: Ekstrak data transaksi keuangan dari ${textInput ? "teks catatan/mutasi" : "foto struk belanja, nota, screenshot QRIS/e-wallet/m-banking, atau daftar mutasi rekening (seperti SeaBank, BCA, Mandiri, GoPay, DANA)"} ke JSON terstruktur.

Aturan ketat:
1. Mata uang Indonesia (IDR / Rupiah). Hilangkan pemisah ribuan titik/koma dan kembalikan angka integer positif (misal "Rp 45.500" -> 45500, "25k" -> 25000). Jangan masukkan nomor referensi/ID transaksi maupun sisa saldo sebagai nominal transaksi!
2. Pilih SATU kategori paling tepat dari daftar resmi ini:
   ${VALID_CATEGORIES.join(", ")}.
   Panduan:
   - Makanan: makanan, minuman, kopi, resto, kafe, jajanan, mie, nasi, mixue, chatime.
   - Belanja: minimarket (Alfamart/Indomaret/Superindo) kebutuhan umum, sembako, pakaian, barang harian.
   - Transportasi: bensin, Pertalite/Pertamax, ojek, Grab, Gojek, parkir, tol, servis motor.
   - Tagihan: listrik, PLN, pulsa, kuota internet, WiFi, air PDAM, biaya admin.
   - Kesehatan: apotek, obat, klinik, dokter, vitamin.
   - Kebutuhan Rumah: kos, sewa, laundry, galon, gas.
   - Perawatan Diri: potong rambut, skincare, sabun/perawatan tubuh.
   - Olahraga: gym, badminton, futsal, perlengkapan olahraga.
   - Elektronik: servis HP, aksesoris HP, gadget.
   - Pendidikan: buku, kuliah, fotokopi, alat tulis, seminar.
   - Hiburan: bioskop, game, billiard, streaming.
   - Keuangan/Transfer: topup e-wallet, transfer keluar/masuk antar akun, reimburse, bayar pinjaman.
   - Pemasukan: gaji, kiriman orang tua, bunga tabungan, cashback, refund masuk.
   - Lainnya: jika tidak cocok kategori di atas.
3. ${walletText} Jika di gambar/teks tampak bank/e-wallet sumber (mis. SeaBank, BCA, Mandiri, BRI, GoPay, OVO, DANA, ShopeePay, QRIS, Tunai), cocokkan ke nama dompet pengguna yang paling mirip; jika tidak pasti, kosongkan "".
4. Tanggal format YYYY-MM-DD (tahun patokan dari "${today}" jika tahun tidak tertulis di mutasi seperti "03 Des"). Jika tidak ada, gunakan "${today}".
5. Tipe: "Keluar" untuk belanja/pembayaran/transfer keluar (biasanya bertanda "-" atau merah); "Masuk" untuk uang masuk/gaji/bunga/transfer diterima (biasanya bertanda "+" atau hijau).
6. Bedakan 2 jenis dokumen:
   - **Struk / Bukti Tunggal** (isStatement = false): isi merchant, total, tanggal, kategori, keterangan ringkas (contoh: "Indomaret — Susu UHT, Roti"), serta items[] jika ada rincian barang.
   - **Daftar Mutasi Rekening / Riwayat Banyak Transaksi** (isStatement = true, mis. screenshot riwayat transaksi SeaBank/m-banking): isi merchant dengan nama bank/app (mis. "SeaBank"), dan ekstrak **SETIAP BARIS TRANSAKSI** ke dalam array items[] lengkap dengan nama (keterangan transaksi yang jelas), jumlah, kategori, tipe ("Masuk" / "Keluar"), dan tanggal (YYYY-MM-DD per baris)!`;

  return textInput
    ? `${baseRules}\n\nTeks masukan pengguna:\n"""${textInput}"""`
    : baseRules;
}

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    isStatement: { type: "BOOLEAN" },
    tipe: { type: "STRING", enum: ["Keluar", "Masuk"] },
    merchant: { type: "STRING" },
    tanggal: { type: "STRING" },
    total: { type: "INTEGER" },
    kategori: { type: "STRING", enum: VALID_CATEGORIES },
    dompet: { type: "STRING" },
    keterangan: { type: "STRING" },
    confidence: { type: "STRING", enum: ["high", "medium", "low"] },
    notes: { type: "STRING" },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          nama: { type: "STRING" },
          jumlah: { type: "INTEGER" },
          kategori: { type: "STRING", enum: VALID_CATEGORIES },
          tipe: { type: "STRING", enum: ["Keluar", "Masuk"] },
          tanggal: { type: "STRING" }
        },
        required: ["nama", "jumlah", "kategori", "tipe", "tanggal"]
      }
    }
  },
  required: ["isStatement", "tipe", "merchant", "tanggal", "total", "kategori", "keterangan", "confidence", "items"]
};

const DEFAULT_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.0-flash",
  "gemini-2.5-flash"
];

function isModelUnavailable(status, message) {
  if (status === 404) return true;
  return /no longer available|not found|not supported|deprecated/i.test(message || "");
}

async function callGeminiModel(apiKey, model, parts) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const geminiRes = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: RESPONSE_SCHEMA
      }
    })
  });
  const payload = await geminiRes.json();
  return { ok: geminiRes.ok, status: geminiRes.status, payload };
}

async function discoverFlashModel(apiKey, triedSet) {
  try {
    const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(listUrl, { method: "GET" });
    if (!res.ok) return null;
    const json = await res.json();
    const candidates = (json?.models || [])
      .filter((m) =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes("generateContent") &&
        /gemini.*flash/i.test(m.name || "")
      )
      .map((m) => m.name.replace(/^models\//, ""))
      .filter((id) => !triedSet.has(id))
      .sort()
      .reverse();
    return candidates[0] || null;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ success: false, error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      success: false,
      error: "GEMINI_API_KEY belum diatur di Vercel Environment Variables"
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ success: false, error: "Body JSON tidak valid" });
    }
  }
  body = body || {};

  const { imageBase64, mimeType, textInput, wallets = [], today = "" } = body;

  if (!imageBase64 && !textInput) {
    return res.status(400).json({
      success: false,
      error: "Kirim foto struk atau teks transaksi untuk dipindai"
    });
  }

  if (imageBase64) {
    if (!ALLOWED_MIME_TYPES.has((mimeType || "").toLowerCase())) {
      return res.status(400).json({ success: false, error: "Format gambar harus JPEG, PNG, atau WebP" });
    }
    if (imageBase64.length > 5_500_000) {
      return res.status(413).json({ success: false, error: "Ukuran gambar terlalu besar (maks ~4MB)" });
    }
  }

  const parts = [{ text: buildPrompt({ wallets, today, textInput }) }];
  if (imageBase64) {
    parts.push({
      inlineData: {
        mimeType: mimeType || "image/jpeg",
        data: imageBase64
      }
    });
  }

  const candidates = Array.from(
    new Set([process.env.GEMINI_MODEL, ...DEFAULT_GEMINI_MODELS].filter(Boolean))
  );
  const tried = new Set();

  try {
    let lastError = "Gemini API error";
    let result = null;

    for (const model of candidates) {
      tried.add(model);
      const attempt = await callGeminiModel(apiKey, model, parts);
      if (attempt.ok) {
        result = attempt.payload;
        break;
      }
      lastError = attempt.payload?.error?.message || `Gemini API error (${attempt.status})`;
      if (!isModelUnavailable(attempt.status, lastError)) {
        return res.status(502).json({ success: false, error: lastError });
      }
    }

    if (!result) {
      const discovered = await discoverFlashModel(apiKey, tried);
      if (discovered) {
        const attempt = await callGeminiModel(apiKey, discovered, parts);
        if (attempt.ok) result = attempt.payload;
        else lastError = attempt.payload?.error?.message || `Gemini API error (${attempt.status})`;
      }
    }

    if (!result) {
      return res.status(502).json({ success: false, error: lastError });
    }

    const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return res.status(502).json({ success: false, error: "AI tidak mengembalikan hasil pembacaan" });
    }

    const parsed = JSON.parse(rawText);
    const normalized = normalizeReceiptResult(parsed, { wallets, today });
    return res.status(200).json({ success: true, data: normalized });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: "Gagal memproses struk: " + (err?.message || "Unknown error")
    });
  }
}
