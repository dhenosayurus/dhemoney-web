let allTx = [];
let allWallets = [];
let activePeriod = "month";
let activeWallet = "";
let lastFilteredTx = [];
let catChartInstance = null;
let trendChartInstance = null;
let currentBudgets = [];

document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
  btn.addEventListener("click", () => {
    toggleTheme();
    applyPeriod(activePeriod);
  });
});
applyTheme(getTheme());

function fmtDate(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function getRangeForPeriod(period) {
  const now = new Date();
  let start, end;
  if (period === "today") {
    start = end = fmtDate(now);
  } else if (period === "week") {
    const day = now.getDay() || 7;
    const monday = new Date(now);
    monday.setDate(now.getDate() - day + 1);
    start = fmtDate(monday);
    end = fmtDate(now);
  } else if (period === "month") {
    start = fmtDate(new Date(now.getFullYear(), now.getMonth(), 1));
    end = fmtDate(now);
  } else if (period === "lastmonth") {
    start = fmtDate(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    end = fmtDate(new Date(now.getFullYear(), now.getMonth(), 0));
  } else if (period === "year") {
    start = fmtDate(new Date(now.getFullYear(), 0, 1));
    end = fmtDate(now);
  }
  return { start, end };
}

function getPrevPeriodRange(start, end) {
  const s = new Date(start + "T00:00:00");
  const e = new Date(end + "T00:00:00");
  const diffDays = Math.max(1, Math.round((e - s) / 86400000) + 1);
  const prevEnd = new Date(s);
  prevEnd.setDate(prevEnd.getDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevStart.getDate() - diffDays + 1);
  return { start: fmtDate(prevStart), end: fmtDate(prevEnd) };
}

async function loadAllData() {
  const ok = await ensureConfigured();
  if (!ok) return;

  const cachedTx = Store.get("transactions");
  const cachedW = Store.get("wallets");
  if (cachedTx?.data && cachedW?.data) {
    allTx = cachedTx.data;
    allWallets = cachedW.data;
    QuickEntry.setWallets(allWallets);
    renderWalletFilterChips();
    applyPeriod(activePeriod);
    Store.setSyncStatus("syncing", "Menyinkronkan…");
  } else {
    document.getElementById("repMasuk").innerHTML = '<span class="skeleton" style="display:inline-block; width:70px; height:18px;"></span>';
    document.getElementById("repKeluar").innerHTML = '<span class="skeleton" style="display:inline-block; width:70px; height:18px;"></span>';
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
    applyPeriod(activePeriod);
    Store.setSyncStatus("ready", "Tersinkron");
  } catch (err) {
    Store.setSyncStatus("error", "Offline");
    showToast(err.message || "Gagal memuat laporan", true);
  }
}

function renderWalletFilterChips() {
  const el = document.getElementById("repWalletChips");
  el.innerHTML =
    '<button type="button" class="chip ' + (!activeWallet ? "active" : "") + '" data-rw="">Semua Dompet</button>' +
    allWallets.map((w) => `<button type="button" class="chip ${activeWallet === w.nama ? "active" : ""}" data-rw="${escapeHtml(w.nama)}">${escapeHtml(w.nama)}</button>`).join("");
  el.querySelectorAll("[data-rw]").forEach((chip) => {
    chip.addEventListener("click", () => {
      activeWallet = chip.dataset.rw;
      renderWalletFilterChips();
      applyPeriod(activePeriod);
    });
  });
}

function applyPeriod(period) {
  activePeriod = period;
  let start, end;
  if (period === "custom") {
    start = document.getElementById("startDate").value;
    end = document.getElementById("endDate").value;
    if (!start || !end) return;
  } else {
    const range = getRangeForPeriod(period);
    start = range.start;
    end = range.end;
  }

  const filterList = (s, e) =>
    allTx.filter((t) => {
      if (t.tanggal < s || t.tanggal > e) return false;
      if (activeWallet && t.dompet !== activeWallet) return false;
      return true;
    });

  const filtered = filterList(start, end);
  lastFilteredTx = filtered;

  const prevRange = getPrevPeriodRange(start, end);
  const prevFiltered = filterList(prevRange.start, prevRange.end);

  renderReport(filtered, prevFiltered, start, end);
}

function renderReport(items, prevItems, start, end) {
  let totalMasuk = 0, totalKeluar = 0;
  const perKategori = {};
  const perHari = {};
  const expensesOnly = [];

  items.forEach((t) => {
    const isInternal = DheCategories.isInternalTransferTx(t);
    if (isInternal) return;
    const amt = Number(t.jumlah) || 0;
    if (t.tipe === "Masuk") {
      totalMasuk += amt;
    } else {
      totalKeluar += amt;
      perKategori[t.kategori] = (perKategori[t.kategori] || 0) + amt;
      expensesOnly.push(t);
    }
    perHari[t.tanggal] = perHari[t.tanggal] || { masuk: 0, keluar: 0 };
    if (t.tipe === "Masuk") perHari[t.tanggal].masuk += amt;
    else perHari[t.tanggal].keluar += amt;
  });

  let prevKeluar = 0;
  prevItems.forEach((t) => {
    if (DheCategories.isInternalTransferTx(t)) return;
    if (t.tipe === "Keluar") prevKeluar += Number(t.jumlah) || 0;
  });

  document.getElementById("repMasuk").textContent = formatRupiah(totalMasuk);
  document.getElementById("repKeluar").textContent = formatRupiah(totalKeluar);
  const net = totalMasuk - totalKeluar;
  const netEl = document.getElementById("repNet");
  netEl.className = "value " + (net >= 0 ? "pos" : "neg");
  netEl.textContent = formatRupiah(net);

  const deltaEl = document.getElementById("repKeluarDelta");
  if (prevKeluar > 0) {
    const pct = Math.round(((totalKeluar - prevKeluar) / prevKeluar) * 100);
    const sign = pct > 0 ? "+" : "";
    deltaEl.textContent = `${sign}${pct}% vs periode sebelumnya`;
    deltaEl.className = "stat-delta " + (pct > 0 ? "up" : "down");
  } else {
    deltaEl.textContent = "";
  }

  renderCategoryChart(perKategori);
  renderTopExpenses(expensesOnly);
  renderTrendChart(perHari, start, end);
}

function renderTopExpenses(expenses) {
  const el = document.getElementById("topExpensesList");
  const top = expenses.slice().sort((a, b) => (Number(b.jumlah) || 0) - (Number(a.jumlah) || 0)).slice(0, 5);
  if (!top.length) {
    el.innerHTML = '<div class="empty-state" style="padding:22px;"><div class="desc">Tidak ada pengeluaran pada periode ini</div></div>';
    return;
  }
  el.innerHTML = top.map((t) => `
    <div class="ledger-row">
      <div class="ledger-icon out">${DheCategories.iconForCategory(t.kategori)}</div>
      <div class="ledger-info">
        <div class="ledger-desc">${escapeHtml(t.keterangan || "(tanpa catatan)")}</div>
        <div class="ledger-meta">
          <span>${formatTanggalPendek(t.tanggal)}</span>
          <span class="category-stamp">${escapeHtml(t.kategori)}</span>
          <span>· ${escapeHtml(t.dompet || "")}</span>
        </div>
      </div>
      <div class="ledger-amount out">-${formatRupiah(t.jumlah)}</div>
    </div>`).join("");
}

function renderCategoryChart(perKategori) {
  const labels = Object.keys(perKategori);
  const canvas = document.getElementById("repCategoryChart");
  const emptyEl = document.getElementById("repChartEmpty");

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

  const isDark = getTheme() === "dark";
  const values = labels.map((l) => perKategori[l]);
  const colors = labels.map((l) => DheCategories.colorForCategory(l));

  catChartInstance = new Chart(canvas, {
    type: "doughnut",
    data: {
      labels,
      datasets: [{ data: values, backgroundColor: colors, borderWidth: 2, borderColor: isDark ? "#1E293B" : "#FFFFFF" }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: {
          position: "bottom",
          labels: { font: { family: "Inter", size: 11 }, padding: 12, boxWidth: 10, color: isDark ? "#CBD5E1" : "#1F2430" }
        }
      },
      cutout: "62%"
    }
  });
}

function renderTrendChart(perHari, start, end) {
  const canvas = document.getElementById("trendChart");
  if (trendChartInstance) {
    trendChartInstance.destroy();
    trendChartInstance = null;
  }

  const days = [];
  let cursor = new Date(start + "T00:00:00");
  const endDate = new Date(end + "T00:00:00");
  while (cursor <= endDate && days.length < 90) {
    days.push(fmtDate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  const isDark = getTheme() === "dark";
  const tickColor = isDark ? "#94A3B8" : "#5B6270";
  const masukData = days.map((d) => (perHari[d] ? perHari[d].masuk : 0));
  const keluarData = days.map((d) => (perHari[d] ? perHari[d].keluar : 0));
  const labels = days.map((d) => formatTanggalPendek(d));

  trendChartInstance = new Chart(canvas, {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "Masuk", data: masukData, borderColor: "#3B7A57", backgroundColor: "rgba(59,122,87,0.12)", fill: true, tension: 0.3, pointRadius: 0 },
        { label: "Keluar", data: keluarData, borderColor: "#A63D40", backgroundColor: "rgba(166,61,64,0.12)", fill: true, tension: 0.3, pointRadius: 0 }
      ]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: "bottom", labels: { font: { family: "Inter", size: 11 }, boxWidth: 10, color: isDark ? "#CBD5E1" : "#1F2430" } }
      },
      scales: {
        x: { ticks: { font: { size: 10 }, maxTicksLimit: 8, color: tickColor }, grid: { display: false } },
        y: { ticks: { font: { size: 10 }, color: tickColor } }
      }
    }
  });
}

document.getElementById("periodChips").querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#periodChips .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    const period = chip.dataset.period;
    document.getElementById("customRange").classList.toggle("open", period === "custom");
    if (period !== "custom") applyPeriod(period);
  });
});

document.getElementById("startDate").addEventListener("change", () => applyPeriod("custom"));
document.getElementById("endDate").addEventListener("change", () => applyPeriod("custom"));

// Export CSV
document.getElementById("exportCsvBtn").addEventListener("click", () => {
  if (!lastFilteredTx.length) {
    showToast("Tidak ada transaksi pada periode ini untuk diekspor", true);
    return;
  }
  const csv = DheAnalytics.buildCsvFromTransactions(lastFilteredTx);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `DheMoney_${activePeriod}_${todayStr()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`CSV diunduh (${lastFilteredTx.length} baris)`);
});

// ============ BUDGET ============
const budgetMonthInput = document.getElementById("budgetMonthInput");
budgetMonthInput.value = currentBulanStr();

function populateBudgetCategories() {
  const sel = document.getElementById("bKategori");
  sel.innerHTML = DheCategories.DHE_CATEGORIES
    .filter((c) => c.id !== "Pemasukan")
    .map((c) => `<option value="${escapeHtml(c.id)}">${c.icon} ${escapeHtml(c.id)}</option>`)
    .join("");
}

function getPrevMonthStr(bulanStr) {
  const [y, m] = bulanStr.split("-").map(Number);
  const d = new Date(y, m - 2, 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

async function loadBudgets() {
  const bulan = budgetMonthInput.value || currentBulanStr();
  const cacheKey = "budgets:" + bulan;
  const cached = Store.get(cacheKey);
  if (cached?.data) {
    currentBudgets = cached.data;
    renderBudgets(cached.data, bulan);
  } else {
    document.getElementById("budgetList").innerHTML = skeletonBlock(2, 84);
  }

  try {
    const budgets = await Api.listBudgets(bulan);
    currentBudgets = budgets;
    Store.set(cacheKey, budgets);
    renderBudgets(budgets, bulan);
  } catch (err) {
    if (!cached) {
      document.getElementById("budgetList").innerHTML =
        `<div class="error-state"><div class="icon">⚠️</div><div class="title">Gagal memuat budget</div><div class="desc">${escapeHtml(err.message)}</div></div>`;
    }
  }
}

function renderBudgets(budgets, bulan) {
  const el = document.getElementById("budgetList");
  if (!budgets.length) {
    el.innerHTML = `
      <div class="empty-state">
        <div class="icon">🎯</div>
        <div class="title">Belum ada budget untuk ${escapeHtml(bulan)}</div>
        <div class="desc">Tap "+ Set Budget" atau salin target dari bulan lalu</div>
        <button type="button" class="btn-secondary" id="copyPrevBudgetBtn" style="max-width:240px; margin:14px auto 0;">📋 Salin Budget Bulan Lalu</button>
      </div>`;
    document.getElementById("copyPrevBudgetBtn").addEventListener("click", () => copyPrevMonthBudgets(bulan));
    return;
  }
  el.innerHTML = budgets.map(budgetCardHtml).join("");
  el.querySelectorAll("[data-edit-budget]").forEach((card) => {
    card.addEventListener("click", () => {
      const b = currentBudgets.find((x) => x.kategori === card.dataset.editBudget);
      if (b) openBudgetSheet(b);
    });
  });

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      el.querySelectorAll(".budget-fill").forEach((bar) => {
        bar.style.width = bar.dataset.targetWidth;
      });
    });
  });
}

async function copyPrevMonthBudgets(targetBulan) {
  const prevBulan = getPrevMonthStr(targetBulan);
  try {
    const prevBudgets = await Api.listBudgets(prevBulan);
    if (!prevBudgets.length) {
      showToast(`Tidak ada budget di bulan ${prevBulan}`, true);
      return;
    }
    for (const b of prevBudgets) {
      await Api.setBudget({ bulan: targetBulan, kategori: b.kategori, limit: b.limit });
    }
    showToast(`${prevBudgets.length} budget disalin dari ${prevBulan}`);
    loadBudgets();
  } catch (err) {
    showToast(err.message, true);
  }
}

function budgetCardHtml(b) {
  const level = b.persen >= 100 ? "danger" : b.persen >= 80 ? "warn" : "ok";
  const width = Math.min(b.persen, 100);
  return `
    <button type="button" class="budget-card budget-card-btn" data-edit-budget="${escapeHtml(b.kategori)}">
      <div class="budget-top">
        <div class="budget-cat">${DheCategories.iconForCategory(b.kategori)} ${escapeHtml(b.kategori)} <span class="budget-pct ${level}">${b.persen}%</span></div>
        <div class="budget-amounts">${formatRupiah(b.terpakai)} / ${formatRupiah(b.limit)}</div>
      </div>
      <div class="budget-track"><div class="budget-fill ${level}" style="width:0%" data-target-width="${width}%"></div></div>
      <div class="budget-msg">${escapeHtml(b.pesan)} · <span class="budget-edit-hint">Ketuk untuk ubah</span></div>
    </button>`;
}

const budgetSheet = document.getElementById("budgetSheet");

function openBudgetSheet(existing) {
  document.getElementById("budgetForm").reset();
  if (existing) {
    document.getElementById("budgetSheetTitle").textContent = `Edit Budget · ${existing.kategori}`;
    document.getElementById("bKategori").value = existing.kategori;
    document.getElementById("bLimit").value = existing.limit;
    document.getElementById("budgetDeleteBtn").style.display = "block";
  } else {
    document.getElementById("budgetSheetTitle").textContent = "Set Budget Bulanan";
    document.getElementById("budgetDeleteBtn").style.display = "none";
  }
  budgetSheet.classList.add("open");
}

document.getElementById("setBudgetLink").addEventListener("click", () => openBudgetSheet(null));
document.getElementById("budgetCancelBtn").addEventListener("click", () => budgetSheet.classList.remove("open"));
budgetSheet.addEventListener("click", (e) => {
  if (e.target === budgetSheet) budgetSheet.classList.remove("open");
});

budgetMonthInput.addEventListener("change", loadBudgets);

document.getElementById("budgetForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const bulan = budgetMonthInput.value || currentBulanStr();
  const kategori = document.getElementById("bKategori").value;
  const limit = Number(document.getElementById("bLimit").value);
  const btn = document.getElementById("budgetSaveBtn");
  btn.disabled = true;
  btn.textContent = "Menyimpan…";

  try {
    await Api.setBudget({ bulan, kategori, limit });
    showToast("Budget disimpan");
    budgetSheet.classList.remove("open");
    loadBudgets();
  } catch (err) {
    showToast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = "Simpan Budget";
  }
});

document.getElementById("budgetDeleteBtn").addEventListener("click", async () => {
  const bulan = budgetMonthInput.value || currentBulanStr();
  const kategori = document.getElementById("bKategori").value;
  if (!confirm(`Hapus budget "${kategori}" untuk ${bulan}?`)) return;
  try {
    await Api.deleteBudget({ bulan, kategori });
    showToast("Budget dihapus");
    budgetSheet.classList.remove("open");
    loadBudgets();
  } catch (err) {
    if (/unknown action/i.test(err.message || "")) {
      showToast("Update webapi.gs ke v5 untuk hapus budget", true);
    } else {
      showToast(err.message, true);
    }
  }
});

// QuickEntry
QuickEntry.init({
  getWallets: () => allWallets,
  onSaved: () => {
    loadAllData();
    loadBudgets();
  }
});
document.getElementById("fabAdd").addEventListener("click", () => QuickEntry.open({ tab: "catat", wallets: allWallets }));

populateBudgetCategories();
loadBudgets();
loadAllData();
