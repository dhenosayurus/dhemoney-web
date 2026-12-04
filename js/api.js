// Wrapper fetch ke Google Apps Script Web App / Vercel Proxy + utilitas UI & Smart Text

function buildGasGetUrl(action, params) {
  const usp = new URLSearchParams(params || {});
  usp.set("action", action);

  if (typeof isProxyEnabled === "function" && isProxyEnabled()) {
    return "/api/gas?" + usp.toString();
  }
  const cfg = getConfig();
  if (!cfg) throw new Error("Belum dikonfigurasi");
  usp.set("key", cfg.key);
  return cfg.url + "?" + usp.toString();
}

async function apiGet(action, params) {
  const url = buildGasGetUrl(action, params);
  const res = await fetch(url, { cache: "no-store" });
  const json = await res.json();
  if (!json.success) throw new Error(json.error || "Terjadi kesalahan");
  return json.data;
}

async function apiPost(action, payload) {
  let url;
  let bodyObj;

  if (typeof isProxyEnabled === "function" && isProxyEnabled()) {
    url = "/api/gas";
    bodyObj = Object.assign({ action }, payload);
  } else {
    const cfg = getConfig();
    if (!cfg) throw new Error("Belum dikonfigurasi");
    url = cfg.url;
    bodyObj = Object.assign({ action, key: cfg.key }, payload);
  }

  const res = await fetch(url, {
    method: "POST",
    body: JSON.stringify(bodyObj)
  });
  const json = await res.json();
  if (!json.success) throw new Error(json.error || "Terjadi kesalahan");
  return json.data;
}

const Api = {
  getDashboardInit: () => apiGet("dashboardInit"),
  listTransactions: (filters) => apiGet("list", filters),
  getSummary: () => apiGet("summary"),
  createTransaction: async (data) => {
    const res = await apiPost("create", data);
    if (typeof Store !== "undefined") Store.invalidate();
    return res;
  },
  createBatchTransactions: async (items) => {
    const res = await apiPost("createBatch", { items });
    if (typeof Store !== "undefined") Store.invalidate();
    return res;
  },
  updateTransaction: async (data) => {
    const res = await apiPost("update", data);
    if (typeof Store !== "undefined") Store.invalidate();
    return res;
  },
  deleteTransaction: async (id) => {
    const res = await apiPost("delete", { id });
    if (typeof Store !== "undefined") Store.invalidate();
    return res;
  },
  transfer: async ({ dari, ke, jumlah, adminFee = 0, tanggal, catatan = "" }) => {
    try {
      const res = await apiPost("transfer", { dari, ke, jumlah, adminFee, tanggal, catatan });
      if (typeof Store !== "undefined") Store.invalidate();
      return res;
    } catch (err) {
      // Kompatibel mundur jika webapi.gs di Apps Script masih v4
      if (!/unknown action/i.test(err.message || "")) throw err;
      const suffix = catatan ? ` (${catatan})` : "";
      const items = [
        { tipe: "Keluar", jumlah, tanggal, dompet: dari, kategori: "Keuangan/Transfer", keterangan: `[Transfer → ${ke}]${suffix}` },
        { tipe: "Masuk", jumlah, tanggal, dompet: ke, kategori: "Keuangan/Transfer", keterangan: `[Transfer ← ${dari}]${suffix}` }
      ];
      if (Number(adminFee) > 0) {
        items.push({
          tipe: "Keluar",
          jumlah: Number(adminFee),
          tanggal,
          dompet: dari,
          kategori: "Tagihan",
          keterangan: `Biaya admin transfer ${dari} → ${ke}`
        });
      }
      const res = await apiPost("createBatch", { items });
      if (typeof Store !== "undefined") Store.invalidate();
      return res;
    }
  },
  listWallets: () => apiGet("wallets"),
  createWallet: async (data) => {
    const res = await apiPost("createWallet", data);
    if (typeof Store !== "undefined") Store.invalidate();
    return res;
  },
  updateWallet: async (data) => {
    const res = await apiPost("updateWallet", data);
    if (typeof Store !== "undefined") Store.invalidate();
    return res;
  },
  deleteWallet: async (nama) => {
    const res = await apiPost("deleteWallet", { nama });
    if (typeof Store !== "undefined") Store.invalidate();
    return res;
  },
  listBudgets: (bulan) => apiGet("budgets", { bulan }),
  setBudget: async (data) => {
    const res = await apiPost("setBudget", data);
    if (typeof Store !== "undefined") Store.invalidate();
    return res;
  },
  deleteBudget: async (data) => {
    const res = await apiPost("deleteBudget", data);
    if (typeof Store !== "undefined") Store.invalidate();
    return res;
  },
  scanReceipt: async (payload) => {
    const res = await fetch("/api/scan-receipt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (!json.success) throw new Error(json.error || "Gagal memindai struk");
    return json.data;
  }
};

function todayStr(dateObj) {
  const d = dateObj || new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function currentBulanStr(dateObj) {
  const d = dateObj || new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

function formatRupiah(n) {
  const num = Number(n) || 0;
  const prefix = num < 0 ? "-Rp" : "Rp";
  return prefix + Math.abs(num).toLocaleString("id-ID");
}

function formatTanggalPendek(tanggal) {
  if (!tanggal) return "";
  const d = new Date(tanggal + "T00:00:00");
  if (Number.isNaN(d.getTime())) return tanggal;
  const bulanSingkat = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  return d.getDate() + " " + bulanSingkat[d.getMonth()];
}

function escapeHtml(s) {
  if (typeof document === "undefined") {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  const div = document.createElement("div");
  div.textContent = s ?? "";
  return div.innerHTML;
}

function showToast(message, isError, action) {
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }

  toast.innerHTML = "";
  const msgSpan = document.createElement("span");
  msgSpan.textContent = message;
  toast.appendChild(msgSpan);

  if (action && action.label && typeof action.onClick === "function") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-action";
    btn.textContent = action.label;
    btn.addEventListener("click", () => {
      toast.classList.remove("show");
      action.onClick();
    });
    toast.appendChild(btn);
  }

  toast.className = "toast show" + (isError ? " error" : "");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.remove("show"), action ? 4500 : 2800);
}

// Animasi angka "ngitung naik" dari 0 ke nilai akhir. Aman untuk nilai negatif.
function animateCountUp(el, targetValue, duration) {
  if (!el) return;
  duration = duration || 550;
  const target = Number(targetValue) || 0;
  el.classList.add("count-up");

  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.textContent = formatRupiah(target);
    return;
  }

  const startTime = performance.now();
  function step(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(target * eased);
    el.textContent = formatRupiah(current);
    if (progress < 1) requestAnimationFrame(step);
    else el.textContent = formatRupiah(target);
  }
  requestAnimationFrame(step);
}

function skeletonBlock(count, heightPx) {
  count = count || 3;
  heightPx = heightPx || 58;
  let html = "";
  for (let i = 0; i < count; i++) {
    html += `<div class="skeleton" style="height:${heightPx}px; margin-bottom:10px;"></div>`;
  }
  return html;
}

// Parser instan teks transaksi bahasa Indonesia:
// Contoh: "kopi kenangan 28rb bca", "makan 35k", "gaji 5.5jt mandiri", "masuk dari ibu 200rb"
function parseSmartLine(rawLine, wallets = []) {
  const original = (rawLine || "").trim();
  if (!original) return null;

  let text = original;
  let tipe = "Keluar";

  if (/^(masuk|\+|terima|gaji|bonus|refund)\b/i.test(text) || /\b(dari ibu|ibu kirim|ganti kkn)\b/i.test(text)) {
    tipe = "Masuk";
    text = text.replace(/^(masuk|\+)\s+/i, "");
  } else if (/^(keluar|-)\s+/i.test(text)) {
    text = text.replace(/^(keluar|-)\s+/i, "");
  }

  // Ekstrak nominal (mis. 25rb, 25k, 1.5jt, 50.000, Rp25.000, 15000)
  let jumlah = 0;
  const amountRegex = /(?:rp\.?\s*)?(\d+(?:[.,]\d{1,3})*)\s*(jt|juta|rb|ribu|k)?\b/gi;
  let bestMatch = null;
  let m;
  while ((m = amountRegex.exec(text)) !== null) {
    const rawNum = m[1];
    const unit = (m[2] || "").toLowerCase();
    let val = 0;
    if (unit === "jt" || unit === "juta") {
      val = Math.round(parseFloat(rawNum.replace(",", ".")) * 1_000_000);
    } else if (unit === "rb" || unit === "ribu" || unit === "k") {
      val = Math.round(parseFloat(rawNum.replace(",", ".")) * 1_000);
    } else {
      const digitsOnly = rawNum.replace(/[.,]/g, "");
      val = parseInt(digitsOnly, 10) || 0;
    }
    // Utamakan token yang jelas berupa nominal uang (>= 100 atau punya satuan)
    if (val >= 100 || unit) {
      bestMatch = { full: m[0], index: m.index, val };
    }
  }

  if (bestMatch) {
    jumlah = bestMatch.val;
    text = (text.slice(0, bestMatch.index) + " " + text.slice(bestMatch.index + bestMatch.full.length)).trim();
  }

  // Deteksi dompet di akhir/tengah kalimat
  let dompet = "";
  const walletNames = (wallets || []).map((w) => (typeof w === "string" ? w : w.nama)).filter(Boolean);
  // Urutkan nama terpanjang dulu supaya "BCA Digital" menang dari "BCA"
  const sortedWallets = walletNames.slice().sort((a, b) => b.length - a.length);
  for (const wName of sortedWallets) {
    const escaped = wName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const wRegex = new RegExp(`(?:\\b(?:pake|via|dari|di|ke)\\s+)?\\b${escaped}\\b`, "i");
    if (wRegex.test(text)) {
      dompet = wName;
      text = text.replace(wRegex, " ").trim();
      break;
    }
  }

  const keterangan = text.replace(/\s+/g, " ").replace(/^[-,:;\s]+|[-,:;\s]+$/g, "").trim();
  const detector = typeof DheCategories !== "undefined" ? DheCategories.detectCategoryLocal : null;
  const kategori = detector ? detector(keterangan || original, tipe) : (tipe === "Masuk" ? "Pemasukan" : "Lainnya");

  return {
    tipe,
    jumlah,
    keterangan: keterangan || original,
    dompet,
    kategori,
    tanggal: todayStr()
  };
}

function parseSmartText(input, wallets = []) {
  const raw = (input || "").trim();
  if (!raw) return [];
  // Pisah per baris atau koma yang memisahkan transaksi
  const chunks = raw
    .split(/\r?\n|(?<=\d(?:rb|ribu|k|jt|juta|00))\s*,\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
  return chunks.map((c) => parseSmartLine(c, wallets)).filter(Boolean);
}

// Kompresi foto struk di browser sebelum diunggah ke Vercel
async function compressImageFile(file, maxDim = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("File bukan gambar yang valid"));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const base64 = dataUrl.split(",")[1];
        resolve({ base64, mimeType: "image/jpeg", dataUrl, width, height });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

if (typeof globalThis !== "undefined") {
  globalThis.DheParsers = {
    parseSmartLine,
    parseSmartText,
    formatRupiah
  };
}
