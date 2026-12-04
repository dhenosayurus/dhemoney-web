// Konfigurasi koneksi GAS / Vercel Proxy, Tema, Template Cepat, dan Tagihan Berulang

const CONFIG_KEY = "dhemoney_config";
const PROXY_KEY = "dhemoney_use_proxy";
const THEME_KEY = "dhemoney_theme";
const LAST_WALLET_KEY = "dhemoney_last_wallet";
const TEMPLATES_KEY = "dhemoney_templates";
const RECURRING_KEY = "dhemoney_recurring";

function getConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setConfig(url, key) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ url, key }));
}

function clearConfig() {
  localStorage.removeItem(CONFIG_KEY);
}

function isProxyEnabled() {
  try {
    return localStorage.getItem(PROXY_KEY) === "1";
  } catch {
    return false;
  }
}

function setProxyEnabled(enabled) {
  try {
    if (enabled) localStorage.setItem(PROXY_KEY, "1");
    else localStorage.removeItem(PROXY_KEY);
  } catch {
    // ignore storage errors
  }
}

function isConfigured() {
  if (isProxyEnabled()) return true;
  const c = getConfig();
  return !!(c && c.url && c.key);
}

async function detectServerProxy() {
  if (location.protocol === "file:") return false;
  try {
    const res = await fetch("/api/gas?action=status", { cache: "no-store" });
    if (!res.ok) return false;
    const json = await res.json();
    const enabled = Boolean(json && json.success && json.data && json.data.proxyEnabled);
    setProxyEnabled(enabled);
    return enabled;
  } catch {
    return false;
  }
}

// Redirect ke setup.html kalau belum dikonfigurasi dan tidak memakai Vercel proxy
async function ensureConfigured() {
  if (isConfigured()) return true;
  const proxyOk = await detectServerProxy();
  if (proxyOk) return true;
  if (!location.pathname.endsWith("setup.html")) {
    location.href = "setup.html";
  }
  return false;
}

function requireConfig() {
  // Synchronous check cepat; kalau belum ada config, cek proxy async sebelum redirect
  if (isConfigured()) return;
  if (location.pathname.endsWith("setup.html")) return;
  detectServerProxy().then((ok) => {
    if (!ok) location.href = "setup.html";
  });
}

// ---------- Theme (Light / Dark) ----------
function getTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  } catch {
    return "light";
  }
}

function applyTheme(theme) {
  const t = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", t);
  document.documentElement.style.colorScheme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t === "dark" ? "#0F172A" : "#1B2A4A");
  document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
    btn.textContent = t === "dark" ? "☀️" : "🌙";
    btn.setAttribute("aria-label", t === "dark" ? "Ganti ke mode terang" : "Ganti ke mode gelap");
    btn.setAttribute("title", t === "dark" ? "Mode Terang" : "Mode Gelap");
  });
}

function setTheme(theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
  applyTheme(theme);
}

function toggleTheme() {
  const next = getTheme() === "dark" ? "light" : "dark";
  setTheme(next);
  return next;
}

// ---------- Last used wallet ----------
function getLastWallet() {
  try {
    return localStorage.getItem(LAST_WALLET_KEY) || "";
  } catch {
    return "";
  }
}

function setLastWallet(nama) {
  try {
    if (nama) localStorage.setItem(LAST_WALLET_KEY, nama);
  } catch {
    // ignore
  }
}

// ---------- Quick Templates ----------
const DEFAULT_TEMPLATES = [
  { id: "tpl-makan", label: "Makan Siang", tipe: "Keluar", jumlah: 25000, kategori: "Makanan", keterangan: "Makan siang" },
  { id: "tpl-kopi", label: "Kopi", tipe: "Keluar", jumlah: 20000, kategori: "Makanan", keterangan: "Kopi" },
  { id: "tpl-bensin", label: "Bensin", tipe: "Keluar", jumlah: 30000, kategori: "Transportasi", keterangan: "Isi bensin" },
  { id: "tpl-parkir", label: "Parkir", tipe: "Keluar", jumlah: 3000, kategori: "Transportasi", keterangan: "Parkir" }
];

function getTemplates() {
  try {
    const raw = localStorage.getItem(TEMPLATES_KEY);
    if (!raw) return DEFAULT_TEMPLATES.slice();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : DEFAULT_TEMPLATES.slice();
  } catch {
    return DEFAULT_TEMPLATES.slice();
  }
}

function saveTemplate(tpl) {
  const list = getTemplates();
  const id = tpl.id || "tpl-" + Date.now().toString(36);
  const item = {
    id,
    label: (tpl.label || tpl.keterangan || "Template").slice(0, 24),
    tipe: tpl.tipe === "Masuk" ? "Masuk" : "Keluar",
    jumlah: Math.max(0, Number(tpl.jumlah) || 0),
    kategori: tpl.kategori || "Lainnya",
    keterangan: (tpl.keterangan || tpl.label || "").slice(0, 120),
    dompet: tpl.dompet || ""
  };
  const next = [item, ...list.filter((x) => x.label.toLowerCase() !== item.label.toLowerCase())].slice(0, 10);
  localStorage.setItem(TEMPLATES_KEY, JSON.stringify(next));
  return next;
}

function deleteTemplate(id) {
  const next = getTemplates().filter((x) => x.id !== id);
  localStorage.setItem(TEMPLATES_KEY, JSON.stringify(next));
  return next;
}

// ---------- Recurring Bills / Reminders ----------
function getRecurringBills() {
  try {
    const raw = localStorage.getItem(RECURRING_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRecurringBill(bill) {
  const list = getRecurringBills();
  const id = bill.id || "rec-" + Date.now().toString(36);
  const item = {
    id,
    nama: (bill.nama || "").trim().slice(0, 60),
    tipe: bill.tipe === "Masuk" ? "Masuk" : "Keluar",
    jumlah: Math.max(1, Number(bill.jumlah) || 0),
    kategori: bill.kategori || "Tagihan",
    dompet: bill.dompet || "",
    hari: Math.min(31, Math.max(1, Number(bill.hari) || 1)),
    lastPaidMonth: bill.lastPaidMonth || ""
  };
  const idx = list.findIndex((x) => x.id === id);
  if (idx >= 0) list[idx] = item;
  else list.push(item);
  localStorage.setItem(RECURRING_KEY, JSON.stringify(list));
  return list;
}

function markRecurringPaid(id, bulanStr) {
  const list = getRecurringBills().map((b) =>
    b.id === id ? Object.assign({}, b, { lastPaidMonth: bulanStr }) : b
  );
  localStorage.setItem(RECURRING_KEY, JSON.stringify(list));
  return list;
}

function deleteRecurringBill(id) {
  const list = getRecurringBills().filter((b) => b.id !== id);
  localStorage.setItem(RECURRING_KEY, JSON.stringify(list));
  return list;
}

function getDueRecurringBills(nowDate) {
  const d = nowDate || new Date();
  const bulanStr = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  const todayDay = d.getDate();
  return getRecurringBills().filter(
    (b) => b.lastPaidMonth !== bulanStr && todayDay >= Math.max(1, b.hari - 3)
  );
}

// Terapkan tema sedini mungkin & daftarkan Service Worker PWA
if (typeof document !== "undefined") {
  applyTheme(getTheme());
}
if (typeof navigator !== "undefined" && "serviceWorker" in navigator && typeof location !== "undefined" && location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}
