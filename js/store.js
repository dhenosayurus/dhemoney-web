// Stale-While-Revalidate (SWR) cache, Optimistic state helpers, dan kalkulator analitik

const CACHE_KEY = "dhemoney_cache_v1";

function readCacheRoot() {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeCacheRoot(root) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(CACHE_KEY, JSON.stringify(root));
  } catch {
    // Jika storage penuh, bersihkan cache lama
    try {
      localStorage.removeItem(CACHE_KEY);
    } catch {
      // ignore
    }
  }
}

const Store = {
  get(key) {
    const root = readCacheRoot();
    return root[key] || null; // { data, updatedAt }
  },
  set(key, data) {
    const root = readCacheRoot();
    root[key] = { data, updatedAt: Date.now() };
    writeCacheRoot(root);
  },
  invalidate() {
    try {
      if (typeof localStorage !== "undefined") localStorage.removeItem(CACHE_KEY);
    } catch {
      // ignore
    }
  },
  setSyncStatus(state, label) {
    if (typeof document === "undefined") return;
    document.querySelectorAll("[data-sync-badge]").forEach((el) => {
      el.dataset.state = state; // "syncing" | "ready" | "error" | "cached"
      el.textContent = label || (state === "syncing" ? "Menyinkronkan…" : state === "error" ? "Offline" : "Tersinkron");
    });
  }
};

function computeSafeToSpend({ saldo = 0, pemasukanBulanIni = 0, pengeluaranBulanIni = 0, sisaBulanIni = 0, todayDate } = {}) {
  const now = todayDate ? new Date(todayDate) : new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dayOfMonth = Math.max(1, now.getDate());
  const daysRemaining = Math.max(1, daysInMonth - dayOfMonth + 1);

  const avgDailySpend = Math.round((Number(pengeluaranBulanIni) || 0) / dayOfMonth);

  // Jika ada pemasukan bulan ini, patokan sisa bulan ini; jika belum ada pemasukan bulan ini, pakai saldo dompet
  const pool = pemasukanBulanIni > 0 ? Math.max(0, Number(sisaBulanIni) || 0) : Math.max(0, Number(saldo) || 0);
  const dailySafe = Math.round(pool / daysRemaining);
  const projectedMonthEnd = Math.round((Number(pemasukanBulanIni) || 0) - avgDailySpend * daysInMonth);

  return {
    daysInMonth,
    dayOfMonth,
    daysRemaining,
    avgDailySpend,
    dailySafe,
    projectedMonthEnd
  };
}

function computeReconciliationDiff(currentBalance, actualBalance) {
  const cur = Number(currentBalance) || 0;
  const act = Number(actualBalance) || 0;
  const diff = Math.round(act - cur);
  return {
    diff,
    tipe: diff >= 0 ? "Masuk" : "Keluar",
    jumlah: Math.abs(diff)
  };
}

function csvEscapeCell(value) {
  const str = (value === undefined || value === null ? "" : String(value)).replace(/\r?\n/g, " ");
  if (/[",]/.test(str)) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

function buildCsvFromTransactions(items = []) {
  const header = ["Tanggal", "Waktu", "Tipe", "Kategori", "Dompet", "Jumlah", "Keterangan"];
  const rows = items.map((t) => [
    csvEscapeCell(t.tanggal),
    csvEscapeCell(t.waktu || ""),
    csvEscapeCell(t.tipe),
    csvEscapeCell(t.kategori || "Lainnya"),
    csvEscapeCell(t.dompet || ""),
    csvEscapeCell(Number(t.jumlah) || 0),
    csvEscapeCell(t.keterangan || "")
  ].join(","));
  return "\uFEFF" + [header.join(","), ...rows].join("\r\n");
}

if (typeof globalThis !== "undefined") {
  globalThis.Store = Store;
  globalThis.DheAnalytics = {
    computeSafeToSpend,
    computeReconciliationDiff,
    buildCsvFromTransactions
  };
}
