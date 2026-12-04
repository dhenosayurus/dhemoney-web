let allTx = [];
let allWallets = [];
let filters = { type: "", category: "", search: "", dompet: "", period: "all", sort: "date" };

document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
  btn.addEventListener("click", () => toggleTheme());
});
applyTheme(getTheme());

function getPeriodRange(period) {
  const now = new Date();
  if (period === "today") {
    const t = todayStr(now);
    return { start: t, end: t };
  }
  if (period === "week") {
    const day = now.getDay() || 7;
    const mon = new Date(now);
    mon.setDate(now.getDate() - day + 1);
    return { start: todayStr(mon), end: todayStr(now) };
  }
  if (period === "month") {
    return {
      start: todayStr(new Date(now.getFullYear(), now.getMonth(), 1)),
      end: todayStr(now)
    };
  }
  return null;
}

// ---------- render chips ----------
function renderCategoryChips() {
  const el = document.getElementById("categoryChips");
  el.innerHTML =
    '<button type="button" class="chip active" data-cat="">Semua Kategori</button>' +
    DheCategories.DHE_CATEGORIES.map(
      (c) => `<button type="button" class="chip" data-cat="${escapeHtml(c.id)}">${c.icon} ${escapeHtml(c.id)}</button>`
    ).join("");

  el.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      el.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      filters.category = chip.dataset.cat;
      applyFilters();
    });
  });
}

document.getElementById("typeChips").querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#typeChips .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    filters.type = chip.dataset.type;
    applyFilters();
  });
});

document.getElementById("periodFilterChips").querySelectorAll("[data-p]").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#periodFilterChips [data-p]").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    filters.period = chip.dataset.p;
    applyFilters();
  });
});

document.getElementById("sortToggleBtn").addEventListener("click", (e) => {
  filters.sort = filters.sort === "date" ? "amount" : "date";
  e.currentTarget.textContent = filters.sort === "date" ? "Urut: Terbaru" : "Urut: Terbesar";
  e.currentTarget.classList.toggle("active", filters.sort === "amount");
  applyFilters();
});

function renderWalletFilterChips() {
  const el = document.getElementById("walletChips");
  el.innerHTML =
    '<button type="button" class="chip ' + (!filters.dompet ? "active" : "") + '" data-wallet="">Semua Dompet</button>' +
    allWallets.map((w) => `<button type="button" class="chip ${filters.dompet === w.nama ? "active" : ""}" data-wallet="${escapeHtml(w.nama)}">${escapeHtml(w.nama)}</button>`).join("");

  el.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      el.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      filters.dompet = chip.dataset.wallet;
      applyFilters();
    });
  });
}

const searchInput = document.getElementById("searchInput");
const clearSearchBtn = document.getElementById("clearSearchBtn");
searchInput.addEventListener("input", (e) => {
  filters.search = e.target.value.toLowerCase();
  clearSearchBtn.style.display = filters.search ? "inline-flex" : "none";
  applyFilters();
});
clearSearchBtn.addEventListener("click", () => {
  searchInput.value = "";
  filters.search = "";
  clearSearchBtn.style.display = "none";
  applyFilters();
});

// ---------- load & render list ----------
async function loadTransaksi() {
  const ok = await ensureConfigured();
  if (!ok) return;

  const cachedTx = Store.get("transactions");
  const cachedW = Store.get("wallets");
  if (cachedTx?.data && cachedW?.data) {
    allTx = cachedTx.data;
    allWallets = cachedW.data;
    QuickEntry.setWallets(allWallets);
    renderWalletFilterChips();
    applyFilters();
    Store.setSyncStatus("syncing", "Menyinkronkan…");
  } else {
    document.getElementById("txList").innerHTML = skeletonBlock(6, 64);
    Store.setSyncStatus("syncing", "Memuat…");
  }

  try {
    const [tx, wallets] = await Promise.all([Api.listTransactions({}), Api.listWallets()]);
    allTx = tx;
    allWallets = wallets;
    Store.set("transactions", tx);
    Store.set("wallets", wallets);
    QuickEntry.setWallets(wallets);
    renderWalletFilterChips();
    applyFilters();
    Store.setSyncStatus("ready", "Tersinkron");
  } catch (err) {
    Store.setSyncStatus("error", "Offline");
    showToast(err.message || "Gagal memuat transaksi", true);
    if (!cachedTx) {
      document.getElementById("txList").innerHTML =
        `<div class="error-state"><div class="icon">⚠️</div><div class="title">Gagal memuat data</div><div class="desc">${escapeHtml(err.message)}</div></div>`;
    }
  }
}

function applyFilters() {
  let list = allTx.slice();
  if (filters.type) list = list.filter((t) => t.tipe === filters.type);
  if (filters.category) list = list.filter((t) => t.kategori === filters.category);
  if (filters.dompet) list = list.filter((t) => t.dompet === filters.dompet);
  if (filters.period !== "all") {
    const range = getPeriodRange(filters.period);
    if (range) list = list.filter((t) => t.tanggal >= range.start && t.tanggal <= range.end);
  }
  if (filters.search) {
    list = list.filter((t) =>
      (t.keterangan || "").toLowerCase().includes(filters.search) ||
      (t.kategori || "").toLowerCase().includes(filters.search) ||
      (t.dompet || "").toLowerCase().includes(filters.search)
    );
  }
  if (filters.sort === "amount") {
    list.sort((a, b) => (Number(b.jumlah) || 0) - (Number(a.jumlah) || 0));
  }
  renderSummaryStrip(list);
  renderList(list);
}

function renderSummaryStrip(items) {
  const bar = document.getElementById("txSummaryBar");
  if (!items.length) {
    bar.style.display = "none";
    return;
  }
  let masuk = 0, keluar = 0;
  items.forEach((t) => {
    if (DheCategories.isInternalTransferTx(t)) return;
    if (t.tipe === "Masuk") masuk += Number(t.jumlah) || 0;
    else keluar += Number(t.jumlah) || 0;
  });
  document.getElementById("txSumCount").textContent = items.length;
  document.getElementById("txSumIn").textContent = "+" + formatRupiah(masuk);
  document.getElementById("txSumOut").textContent = "-" + formatRupiah(keluar);
  bar.style.display = "flex";
}

function renderList(items) {
  const el = document.getElementById("txList");
  if (!items.length) {
    el.innerHTML = '<div class="empty-state"><div class="icon">🔍</div><div class="title">Tidak ada transaksi</div><div class="desc">Coba ubah filter atau kata kunci pencarian</div></div>';
    return;
  }
  el.innerHTML = items.map(rowHtml).join("");
  el.querySelectorAll(".ledger-row").forEach((row) => {
    row.addEventListener("click", () => {
      const tx = allTx.find((x) => x.id === row.dataset.id);
      if (tx) {
        QuickEntry.open({
          editTx: tx,
          wallets: allWallets,
          onSaved: () => loadTransaksi()
        });
      }
    });
  });
}

function rowHtml(t) {
  const isIn = t.tipe === "Masuk";
  return `
    <button type="button" class="ledger-row ledger-btn" data-id="${escapeHtml(t.id)}">
      <div class="ledger-icon ${isIn ? "in" : "out"}">${DheCategories.iconForCategory(t.kategori)}</div>
      <div class="ledger-info">
        <div class="ledger-desc">${escapeHtml(t.keterangan || "(tanpa catatan)")}</div>
        <div class="ledger-meta">
          <span>${formatTanggalPendek(t.tanggal)}</span>
          <span class="category-stamp">${escapeHtml(t.kategori)}</span>
          <span>· ${escapeHtml(t.dompet)}</span>
        </div>
      </div>
      <div class="ledger-amount ${isIn ? "in" : "out"}">${isIn ? "+" : "-"}${formatRupiah(t.jumlah)}</div>
    </button>`;
}

// ---------- deep link ----------
function applyInitialParams() {
  const params = new URLSearchParams(location.search);
  const dompetParam = params.get("dompet");
  if (dompetParam) {
    filters.dompet = dompetParam;
    renderWalletFilterChips();
    applyFilters();
  }
  const catParam = params.get("category");
  if (catParam) {
    filters.category = catParam;
    document.querySelectorAll("#categoryChips .chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.cat === catParam);
    });
    applyFilters();
  }
  if (params.get("add")) QuickEntry.open({ tab: "catat", wallets: allWallets });
  else if (params.get("scan")) QuickEntry.open({ tab: "scan", wallets: allWallets });
  else if (params.get("transfer")) QuickEntry.open({ tab: "transfer", wallets: allWallets });
  else if (params.get("edit")) {
    const tx = allTx.find((x) => x.id === params.get("edit"));
    if (tx) QuickEntry.open({ editTx: tx, wallets: allWallets, onSaved: () => loadTransaksi() });
  }
}

// ---------- Batch input ----------
let batchRowIdx = 0;

function batchRowTemplate(prefill = {}) {
  batchRowIdx++;
  const idx = batchRowIdx;
  const tipe = prefill.tipe === "Masuk" ? "Masuk" : "Keluar";
  const walletOptions = allWallets.length
    ? allWallets.map((w) => `<option value="${escapeHtml(w.nama)}">${escapeHtml(w.nama)}</option>`).join("")
    : '<option value="Belum Ditentukan">Belum Ditentukan</option>';
  const catOptions = DheCategories.DHE_CATEGORIES.map(
    (c) => `<option value="${escapeHtml(c.id)}">${c.icon} ${escapeHtml(c.id)}</option>`
  ).join("");

  return `
    <div class="batch-row" data-tipe="${tipe}">
      <div class="batch-row-header">
        <span class="batch-row-title">Transaksi #${idx}</span>
        <button type="button" class="batch-row-remove" data-remove-batch aria-label="Hapus baris">✕</button>
      </div>
      <div class="type-toggle">
        <button type="button" class="${tipe === "Keluar" ? "active out" : ""}" data-batch-tipe="Keluar">↑ Keluar</button>
        <button type="button" class="${tipe === "Masuk" ? "active in" : ""}" data-batch-tipe="Masuk">↓ Masuk</button>
      </div>
      <div class="batch-field-row">
        <div class="field"><input type="number" placeholder="Nominal" class="batch-jumlah" min="1" inputmode="numeric" value="${prefill.jumlah || ""}"></div>
        <div class="field"><input type="date" class="batch-tanggal" value="${prefill.tanggal || todayStr()}"></div>
      </div>
      <div class="batch-field-row">
        <div class="field" style="flex:1.4;"><input type="text" placeholder="Catatan" class="batch-keterangan" maxlength="200" value="${escapeHtml(prefill.keterangan || "")}"></div>
        <div class="field"><select class="batch-dompet">${walletOptions}</select></div>
      </div>
      <div class="field" style="margin-bottom:0; margin-top:8px;">
        <select class="batch-kategori">${catOptions}</select>
      </div>
    </div>`;
}

function addBatchRow(prefill = {}) {
  const container = document.getElementById("batchRows");
  const wrapper = document.createElement("div");
  wrapper.innerHTML = batchRowTemplate(prefill);
  const rowEl = wrapper.firstElementChild;
  if (prefill.dompet) {
    const wSel = rowEl.querySelector(".batch-dompet");
    if (wSel) wSel.value = prefill.dompet;
  } else if (getLastWallet()) {
    const wSel = rowEl.querySelector(".batch-dompet");
    if (wSel && Array.from(wSel.options).some((o) => o.value === getLastWallet())) {
      wSel.value = getLastWallet();
    }
  }
  const kSel = rowEl.querySelector(".batch-kategori");
  if (kSel) kSel.value = prefill.kategori || "Makanan";
  container.appendChild(rowEl);
  updateBatchCount();
}

function updateBatchCount() {
  const count = document.querySelectorAll("#batchRows .batch-row").length;
  document.getElementById("batchCountLabel").textContent = count + " baris (isi nominal & catatan untuk disimpan)";
}

function openBatchSheet() {
  if (!allWallets.length) {
    showToast("Tambahkan dompet dulu di halaman Dompet sebelum input banyak", true);
    return;
  }
  document.getElementById("batchRows").innerHTML = "";
  document.getElementById("batchPasteInput").value = "";
  batchRowIdx = 0;
  addBatchRow();
  addBatchRow();
  document.getElementById("batchSheet").classList.add("open");
}

function closeBatchSheet() {
  document.getElementById("batchSheet").classList.remove("open");
}

document.getElementById("openBatchLink").addEventListener("click", openBatchSheet);
document.getElementById("addBatchRowBtn").addEventListener("click", () => addBatchRow());
document.getElementById("batchCancelBtn").addEventListener("click", closeBatchSheet);
document.getElementById("batchCloseBtn").addEventListener("click", closeBatchSheet);
document.getElementById("batchSheet").addEventListener("click", (e) => {
  if (e.target.id === "batchSheet") closeBatchSheet();
});

document.getElementById("batchParseBtn").addEventListener("click", () => {
  const text = document.getElementById("batchPasteInput").value.trim();
  if (!text) {
    showToast("Tempel teks transaksi terlebih dahulu", true);
    return;
  }
  const parsed = parseSmartText(text, allWallets);
  if (!parsed.length) {
    showToast("Tidak ditemukan baris transaksi", true);
    return;
  }
  document.getElementById("batchRows").innerHTML = "";
  batchRowIdx = 0;
  parsed.forEach((p) => addBatchRow(p));
  showToast(`${parsed.length} baris berhasil dibuat`);
});

document.getElementById("batchRows").addEventListener("click", (e) => {
  const removeBtn = e.target.closest("[data-remove-batch]");
  if (removeBtn) {
    removeBtn.closest(".batch-row").remove();
    updateBatchCount();
    return;
  }
  const typeBtn = e.target.closest("[data-batch-tipe]");
  if (typeBtn) {
    const row = typeBtn.closest(".batch-row");
    row.querySelectorAll(".type-toggle button").forEach((b) => b.classList.remove("active", "in", "out"));
    const tipe = typeBtn.dataset.batchTipe;
    typeBtn.classList.add("active", tipe === "Masuk" ? "in" : "out");
    row.dataset.tipe = tipe;
  }
});

document.getElementById("batchRows").addEventListener("input", (e) => {
  if (!e.target.classList.contains("batch-keterangan")) return;
  const row = e.target.closest(".batch-row");
  const kSel = row.querySelector(".batch-kategori");
  if (kSel) {
    kSel.value = DheCategories.detectCategoryLocal(e.target.value, row.dataset.tipe || "Keluar");
  }
});

document.getElementById("saveBatchBtn").addEventListener("click", async () => {
  const rows = document.querySelectorAll("#batchRows .batch-row");
  const items = [];
  rows.forEach((row) => {
    const jumlah = Number(row.querySelector(".batch-jumlah").value);
    const keterangan = row.querySelector(".batch-keterangan").value.trim();
    const tanggal = row.querySelector(".batch-tanggal").value;
    const dompet = row.querySelector(".batch-dompet").value;
    const kategori = row.querySelector(".batch-kategori").value;
    const tipe = row.dataset.tipe || "Keluar";
    if (jumlah > 0 && keterangan) {
      items.push({ tipe, jumlah, keterangan, tanggal, dompet, kategori });
    }
  });

  if (!items.length) {
    showToast("Isi minimal 1 baris dengan nominal & catatan", true);
    return;
  }

  const saveBtn = document.getElementById("saveBatchBtn");
  saveBtn.disabled = true;
  saveBtn.textContent = "Menyimpan…";

  try {
    const result = await Api.createBatchTransactions(items);
    showToast(`${result.count} transaksi berhasil ditambahkan`);
    closeBatchSheet();
    await loadTransaksi();
  } catch (err) {
    showToast(err.message, true);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Simpan Semua";
  }
});

// QuickEntry setup
QuickEntry.init({
  getWallets: () => allWallets,
  onSaved: () => loadTransaksi()
});
document.getElementById("fabAdd").addEventListener("click", () => QuickEntry.open({ tab: "catat", wallets: allWallets }));
document.getElementById("fabScan").addEventListener("click", () => QuickEntry.open({ tab: "scan", wallets: allWallets }));
document.getElementById("txScanTopBtn").addEventListener("click", () => QuickEntry.open({ tab: "scan", wallets: allWallets }));

renderCategoryChips();
loadTransaksi().then(applyInitialParams);
