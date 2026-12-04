const WALLET_ICONS = { "Bank": "🏦", "E-Wallet": "📱", "Tunai": "💵", "Lainnya": "👛" };

let catChartInstance = null;
let cachedWallets = [];
let cachedRecent = [];

document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
  btn.addEventListener("click", () => toggleTheme());
});
applyTheme(getTheme());

async function fetchDashboardData() {
  try {
    const data = await Api.getDashboardInit();
    if (data && data.summary) return data;
  } catch (err) {
    if (!/unknown action/i.test(err.message || "")) throw err;
  }
  const [summary, list, wallets, budgets] = await Promise.all([
    Api.getSummary(),
    Api.listTransactions({}),
    Api.listWallets(),
    Api.listBudgets(currentBulanStr()).catch(() => [])
  ]);
  return { summary, recent: list.slice(0, 10), wallets, budgets };
}

function renderDashboardData(data, animateNumbers) {
  const { summary, recent = [], wallets = [], budgets = [] } = data || {};
  if (!summary) return;

  cachedWallets = wallets;
  cachedRecent = recent;
  QuickEntry.setWallets(wallets);

  const setNum = (el, val, dur) => {
    if (!el) return;
    if (animateNumbers) animateCountUp(el, val, dur);
    else {
      el.classList.add("count-up");
      el.textContent = formatRupiah(val);
    }
  };

  setNum(document.getElementById("saldoAmount"), summary.saldo, 650);
  setNum(document.getElementById("miniMasuk"), summary.totalPemasukan, 500);
  setNum(document.getElementById("miniKeluar"), summary.totalPengeluaran, 500);
  setNum(document.getElementById("bulanMasuk"), summary.pemasukanBulanIni, 500);
  setNum(document.getElementById("bulanKeluar"), summary.pengeluaranBulanIni, 500);

  const sisaEl = document.getElementById("sisaBulan");
  sisaEl.className = "value " + (summary.sisaBulanIni >= 0 ? "pos" : "neg");
  setNum(sisaEl, summary.sisaBulanIni, 500);

  document.getElementById("jumlahTx").textContent = summary.jumlahTransaksi;

  // Safe-to-Spend & Rata-rata Harian
  const pulse = DheAnalytics.computeSafeToSpend(summary);
  document.getElementById("safeToSpendVal").textContent = formatRupiah(pulse.dailySafe);
  document.getElementById("avgDailyVal").textContent = formatRupiah(pulse.avgDailySpend);
  document.getElementById("daysLeftVal").textContent = pulse.daysRemaining + " hr";

  renderWalletScroll(wallets);
  renderBudgetWatch(budgets);
  renderCategoryChart(summary.perKategori);
  renderRecentList(recent.slice(0, 8));
  renderRecurringDue();
}

async function loadDashboard({ force = false } = {}) {
  const ok = await ensureConfigured();
  if (!ok) return;

  const cached = Store.get("dashboardInit");
  if (cached && cached.data) {
    renderDashboardData(cached.data, false);
    Store.setSyncStatus("syncing", "Menyinkronkan…");
  } else {
    document.getElementById("recentList").innerHTML = skeletonBlock(4, 64);
    document.getElementById("walletScroll").innerHTML =
      '<div class="skeleton" style="min-width:128px; height:58px;"></div><div class="skeleton" style="min-width:128px; height:58px;"></div>';
    Store.setSyncStatus("syncing", "Memuat…");
  }

  try {
    const fresh = await fetchDashboardData();
    Store.set("dashboardInit", fresh);
    renderDashboardData(fresh, !cached);
    Store.setSyncStatus("ready", "Tersinkron");
    if (force) showToast("Data diperbarui");
  } catch (err) {
    Store.setSyncStatus("error", "Offline");
    showToast(err.message || "Gagal memuat data", true);
    if (!cached) {
      document.getElementById("recentList").innerHTML =
        `<div class="error-state"><div class="icon">⚠️</div><div class="title">Gagal memuat data</div><div class="desc">${escapeHtml(err.message)}</div></div>`;
    }
  }
}

function renderWalletScroll(wallets) {
  const el = document.getElementById("walletScroll");
  if (!wallets.length) {
    el.innerHTML = '<a href="dompet.html" class="wallet-mini" style="display:flex; align-items:center; justify-content:center; color:var(--ink-faint); font-size:12.5px;">+ Tambah dompet</a>';
    return;
  }
  el.innerHTML = wallets.map((w) => `
    <a class="wallet-mini" href="transaksi.html?dompet=${encodeURIComponent(w.nama)}">
      <div class="wm-name">${WALLET_ICONS[w.tipe] || "👛"} ${escapeHtml(w.nama)}</div>
      <div class="wm-saldo count-up">${formatRupiah(w.saldo)}</div>
    </a>`).join("");
}

function renderBudgetWatch(budgets) {
  const sec = document.getElementById("budgetWatchSection");
  const listEl = document.getElementById("budgetWatchList");
  if (!budgets || !budgets.length) {
    sec.style.display = "none";
    return;
  }
  sec.style.display = "block";
  const top = budgets.slice().sort((a, b) => b.persen - a.persen).slice(0, 3);
  listEl.innerHTML = top.map((b) => {
    const level = b.persen >= 100 ? "danger" : b.persen >= 80 ? "warn" : "ok";
    const width = Math.min(b.persen, 100);
    return `
      <div class="budget-card compact">
        <div class="budget-top">
          <div class="budget-cat">${DheCategories.iconForCategory(b.kategori)} ${escapeHtml(b.kategori)} <span class="budget-pct ${level}">${b.persen}%</span></div>
          <div class="budget-amounts">${formatRupiah(b.terpakai)} / ${formatRupiah(b.limit)}</div>
        </div>
        <div class="budget-track"><div class="budget-fill ${level}" style="width:${width}%"></div></div>
      </div>`;
  }).join("");
}

function renderCategoryChart(perKategori) {
  const labels = Object.keys(perKategori || {});
  const canvas = document.getElementById("categoryChart");
  const emptyEl = document.getElementById("chartEmpty");

  if (catChartInstance) {
    catChartInstance.destroy();
    catChartInstance = null;
  }

  if (!labels.length) {
    canvas.style.display = "none";
    emptyEl.style.display = "block";
    return;
  }
  canvas.style.display = "block";
  emptyEl.style.display = "none";

  const values = labels.map((l) => perKategori[l]);
  const colors = labels.map((l) => DheCategories.colorForCategory(l));

  catChartInstance = new Chart(canvas, {
    type: "doughnut",
    data: {
      labels,
      datasets: [{ data: values, backgroundColor: colors, borderWidth: 2, borderColor: getTheme() === "dark" ? "#1E293B" : "#FFFFFF" }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: {
          position: "bottom",
          labels: { font: { family: "Inter", size: 11 }, padding: 12, boxWidth: 10, color: getTheme() === "dark" ? "#CBD5E1" : "#1F2430" }
        }
      },
      cutout: "62%"
    }
  });
}

function renderRecentList(items) {
  const el = document.getElementById("recentList");
  if (!items.length) {
    el.innerHTML = '<div class="empty-state"><div class="icon">📖</div><div class="title">Belum ada transaksi</div><div class="desc">Tap tombol + atau 📸 untuk mulai mencatat</div></div>';
    return;
  }
  el.innerHTML = items.map(rowHtml).join("");
  el.querySelectorAll(".ledger-row").forEach((row) => {
    row.addEventListener("click", () => {
      const tx = cachedRecent.find((x) => x.id === row.dataset.id);
      if (tx) {
        QuickEntry.open({
          editTx: tx,
          wallets: cachedWallets,
          onSaved: () => loadDashboard()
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
          <span>· ${escapeHtml(t.dompet || "")}</span>
        </div>
      </div>
      <div class="ledger-amount ${isIn ? "in" : "out"}">${isIn ? "+" : "-"}${formatRupiah(t.jumlah)}</div>
    </button>`;
}

// ============ RECURRING BILLS / REMINDERS ============
function renderRecurringDue() {
  const due = getDueRecurringBills();
  const all = getRecurringBills();
  const sec = document.getElementById("recurringSection");
  const hintBar = document.getElementById("recurringEmptyTrigger");
  const listEl = document.getElementById("recurringList");

  if (!all.length) {
    sec.style.display = "none";
    hintBar.style.display = "flex";
    return;
  }
  hintBar.style.display = "none";

  if (!due.length) {
    sec.style.display = "none";
    return;
  }

  sec.style.display = "block";
  listEl.innerHTML = due.map((b) => `
    <div class="recurring-due-card">
      <div class="rdc-left">
        <div class="rdc-title">${DheCategories.iconForCategory(b.kategori)} ${escapeHtml(b.nama)}</div>
        <div class="rdc-meta">Tgl ${b.hari} · ${formatRupiah(b.jumlah)} · ${escapeHtml(b.dompet || "Pilih dompet")}</div>
      </div>
      <button type="button" class="btn-chip-primary" data-pay-rec="${escapeHtml(b.id)}">Catat</button>
    </div>`).join("");

  listEl.querySelectorAll("[data-pay-rec]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const bill = getRecurringBills().find((x) => x.id === btn.dataset.payRec);
      if (!bill) return;
      btn.disabled = true;
      btn.textContent = "…";
      try {
        await Api.createTransaction({
          tipe: bill.tipe,
          jumlah: bill.jumlah,
          tanggal: todayStr(),
          keterangan: bill.nama,
          kategori: bill.kategori,
          dompet: bill.dompet || cachedWallets[0]?.nama || "Belum Ditentukan"
        });
        markRecurringPaid(bill.id, currentBulanStr());
        showToast(`${bill.nama} dicatat`);
        await loadDashboard();
      } catch (err) {
        showToast(err.message, true);
        btn.disabled = false;
        btn.textContent = "Catat";
      }
    });
  });
}

function openRecurringModal() {
  const sheet = document.getElementById("recurringSheet");
  const katSel = document.getElementById("recKategori");
  katSel.innerHTML = DheCategories.DHE_CATEGORIES.map(
    (c) => `<option value="${escapeHtml(c.id)}">${c.icon} ${escapeHtml(c.id)}</option>`
  ).join("");
  katSel.value = "Tagihan";

  const domSel = document.getElementById("recDompet");
  domSel.innerHTML = cachedWallets.length
    ? cachedWallets.map((w) => `<option value="${escapeHtml(w.nama)}">${escapeHtml(w.nama)}</option>`).join("")
    : '<option value="Belum Ditentukan">Belum Ditentukan</option>';

  renderRecurringManageList();
  sheet.classList.add("open");
}

function renderRecurringManageList() {
  const el = document.getElementById("recManageList");
  const list = getRecurringBills();
  if (!list.length) {
    el.innerHTML = '<div class="empty-state" style="padding:18px;"><div class="desc">Belum ada pengingat rutin tersimpan</div></div>';
    return;
  }
  el.innerHTML = list.map((b) => `
    <div class="recurring-manage-row">
      <div>
        <strong>${DheCategories.iconForCategory(b.kategori)} ${escapeHtml(b.nama)}</strong>
        <div class="rdc-meta">${b.tipe} · Tgl ${b.hari} · ${formatRupiah(b.jumlah)} · ${escapeHtml(b.dompet || "-")}</div>
      </div>
      <button type="button" class="batch-row-remove" data-del-rec="${escapeHtml(b.id)}" aria-label="Hapus pengingat">✕</button>
    </div>`).join("");
  el.querySelectorAll("[data-del-rec]").forEach((btn) => {
    btn.addEventListener("click", () => {
      deleteRecurringBill(btn.dataset.delRec);
      renderRecurringManageList();
      renderRecurringDue();
    });
  });
}

document.getElementById("openRecurringLink").addEventListener("click", openRecurringModal);
document.getElementById("manageRecurringBtn").addEventListener("click", openRecurringModal);
document.getElementById("recCloseBtn").addEventListener("click", () => {
  document.getElementById("recurringSheet").classList.remove("open");
});
document.getElementById("recurringSheet").addEventListener("click", (e) => {
  if (e.target.id === "recurringSheet") e.target.classList.remove("open");
});
document.getElementById("recForm").addEventListener("submit", (e) => {
  e.preventDefault();
  saveRecurringBill({
    nama: document.getElementById("recNama").value,
    jumlah: document.getElementById("recJumlah").value,
    tipe: document.getElementById("recTipe").value,
    kategori: document.getElementById("recKategori").value,
    hari: document.getElementById("recHari").value,
    dompet: document.getElementById("recDompet").value
  });
  document.getElementById("recForm").reset();
  document.getElementById("recHari").value = 1;
  renderRecurringManageList();
  renderRecurringDue();
  showToast("Pengingat rutin ditambahkan");
});

// ============ QUICK ENTRY TRIGGERS ============
QuickEntry.init({
  getWallets: () => cachedWallets,
  onSaved: () => loadDashboard()
});

document.getElementById("fabAdd").addEventListener("click", () => QuickEntry.open({ tab: "catat", wallets: cachedWallets }));
document.getElementById("fabScan").addEventListener("click", () => QuickEntry.open({ tab: "scan", wallets: cachedWallets }));
document.getElementById("qaCatat").addEventListener("click", () => QuickEntry.open({ tab: "catat", wallets: cachedWallets }));
document.getElementById("qaScan").addEventListener("click", () => QuickEntry.open({ tab: "scan", wallets: cachedWallets }));
document.getElementById("qaTransfer").addEventListener("click", () => QuickEntry.open({ tab: "transfer", wallets: cachedWallets }));
document.getElementById("refreshBtn").addEventListener("click", () => loadDashboard({ force: true }));

function handleDashboardDeepLinks() {
  const params = new URLSearchParams(location.search);
  if (params.get("add")) QuickEntry.open({ tab: "catat", wallets: cachedWallets });
  else if (params.get("scan")) QuickEntry.open({ tab: "scan", wallets: cachedWallets });
  else if (params.get("transfer")) QuickEntry.open({ tab: "transfer", wallets: cachedWallets });
}

loadDashboard().then(handleDashboardDeepLinks);
