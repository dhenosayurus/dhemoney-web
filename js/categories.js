// Single source of truth untuk 14 kategori DheMoney (sinkron dengan webapi.gs)

const DHE_CATEGORIES = [
  { id: "Makanan", icon: "🍜", color: "#B08D57" },
  { id: "Transportasi", icon: "⛽", color: "#3B7A57" },
  { id: "Tagihan", icon: "🧾", color: "#A63D40" },
  { id: "Hiburan", icon: "🎮", color: "#6B5CA5" },
  { id: "Pendidikan", icon: "📚", color: "#2A6F97" },
  { id: "Belanja", icon: "🛍️", color: "#C9752F" },
  { id: "Kesehatan", icon: "💊", color: "#2D8A80" },
  { id: "Kebutuhan Rumah", icon: "🏠", color: "#7C6A58" },
  { id: "Perawatan Diri", icon: "✂️", color: "#B86B8B" },
  { id: "Olahraga", icon: "🏋️", color: "#4B8B3B" },
  { id: "Elektronik", icon: "📱", color: "#3D5A80" },
  { id: "Keuangan/Transfer", icon: "🔄", color: "#5C677D" },
  { id: "Pemasukan", icon: "💰", color: "#2E7D5B" },
  { id: "Lainnya", icon: "💳", color: "#9CA1AC" }
];

const KATEGORI_LIST = DHE_CATEGORIES.map((c) => c.id);

const CATEGORY_ICONS = DHE_CATEGORIES.reduce((acc, c) => {
  acc[c.id] = c.icon;
  return acc;
}, {});

const CATEGORY_COLORS = DHE_CATEGORIES.reduce((acc, c) => {
  acc[c.id] = c.color;
  return acc;
}, {});

const DEFAULT_CATEGORY_KEYWORDS = {
  "Makanan": [
    "makan", "makanan", "jajan", "brunch", "sarapan", "maksi", "nasi", "nasgor",
    "nasi goreng", "nasi uduk", "nasi kuning", "miegor", "mie", "dimsum",
    "ayam", "bakso", "baso", "bubur", "rujak", "tahu", "siomay",
    "ketoprak", "kebab", "ramen", "gacoan", "gyudon", "cimol", "seblak",
    "waffle", "susu", "kopi", "minum", "minuman", "es kelapa", "es jeruk", "pop es",
    "mixue", "chatime", "momoyo", "tarobun", "teh", "pistachio", "cafe", "resto"
  ],
  "Transportasi": [
    "bensin", "pertalite", "pertamax", "ojek", "parkir", "grab", "gojek",
    "maxim", "shuttle", "tol", "service motor", "servis motor", "cuci motor"
  ],
  "Tagihan": [
    "kuota", "kuota bulanan", "listrik", "pln", "wifi", "pulsa",
    "internet", "paket", "admin", "pdam", "bpjs"
  ],
  "Hiburan": ["billiard", "nonton", "bioskop", "game", "netflix", "spotify"],
  "Pendidikan": [
    "ngajar", "kkn", "idcard", "id card", "buku", "kuliah",
    "tugas", "buat soal", "cetak banner", "fotokopi"
  ],
  "Belanja": [
    "belanja", "alfagift", "alfagit", "alfamart", "indomaret", "superindo",
    "pinset", "kaos", "telur", "bawang", "cabe", "bumbu", "kecap",
    "sfood", "voucher", "baygon", "shopee", "tokopedia"
  ],
  "Kesehatan": ["obat", "wellness", "apotek", "kimia farma", "klinik", "dokter", "vitamin"],
  "Kebutuhan Rumah": ["kos", "bayar kos", "laundry", "galon", "gas"],
  "Perawatan Diri": ["cukur", "pangkas rambut", "skincare", "jahit", "barbershop"],
  "Olahraga": ["gym", "badminton", "lapangan badminton", "shuttlecock", "bola", "futsal"],
  "Elektronik": ["phone service", "service hp", "servis hp", "lcd hp", "casing hp", "charger"],
  "Keuangan/Transfer": [
    "reimburse", "reimbure", "rembus", "gopay", "topup spay", "top up spay",
    "topup", "top up", "pinjaman", "balikin", "tukar cash", "tuker cash",
    "saldo tunai", "transfer"
  ],
  "Pemasukan": ["dari ibu", "ibu kirim", "ganti kkn", "gaji", "bonus", "cashback", "refund"]
};

const CATEGORY_PRIORITY = [
  "Pemasukan",
  "Keuangan/Transfer",
  "Kesehatan",
  "Makanan",
  "Transportasi",
  "Tagihan",
  "Pendidikan",
  "Olahraga",
  "Elektronik",
  "Perawatan Diri",
  "Kebutuhan Rumah",
  "Hiburan",
  "Belanja"
];

function getCustomKeywords() {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem("dhemoney_custom_keywords");
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function addCustomKeyword(keyword, kategori) {
  if (typeof localStorage === "undefined") return;
  const kw = (keyword || "").trim().toLowerCase();
  if (!kw || !KATEGORI_LIST.includes(kategori)) return;
  const custom = getCustomKeywords();
  custom[kategori] = Array.from(new Set([...(custom[kategori] || []), kw]));
  localStorage.setItem("dhemoney_custom_keywords", JSON.stringify(custom));
}

function matchesKeyword(text, keyword) {
  const kw = (keyword || "").toString().toLowerCase().trim();
  if (!kw) return false;
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, "i").test(text);
}

function detectCategoryLocal(keterangan, tipe) {
  const text = (keterangan || "").toString().toLowerCase().trim();
  if (!text) return tipe === "Masuk" ? "Pemasukan" : "Lainnya";

  const custom = getCustomKeywords();
  for (const kat of KATEGORI_LIST) {
    const list = custom[kat] || [];
    for (const kw of list) {
      if (matchesKeyword(text, kw)) return kat;
    }
  }

  for (const kat of CATEGORY_PRIORITY) {
    const keywords = DEFAULT_CATEGORY_KEYWORDS[kat] || [];
    for (const kw of keywords) {
      if (matchesKeyword(text, kw)) return kat;
    }
  }
  return tipe === "Masuk" ? "Pemasukan" : "Lainnya";
}

function iconForCategory(kat) {
  return CATEGORY_ICONS[kat] || "💳";
}

function colorForCategory(kat) {
  return CATEGORY_COLORS[kat] || "#9CA1AC";
}

function isInternalTransferTx(tx) {
  return tx && tx.kategori === "Keuangan/Transfer" && /^\[Transfer\b/i.test((tx.keterangan || "").trim());
}

if (typeof globalThis !== "undefined") {
  globalThis.DheCategories = {
    DHE_CATEGORIES,
    KATEGORI_LIST,
    CATEGORY_ICONS,
    CATEGORY_COLORS,
    detectCategoryLocal,
    iconForCategory,
    colorForCategory,
    addCustomKeyword,
    isInternalTransferTx
  };
}
