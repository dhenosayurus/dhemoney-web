const WALLET_ICONS = { "Bank": "🏦", "E-Wallet": "📱", "Tunai": "💵", "Lainnya": "👛" };

let cachedWallets = [];

document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
  btn.addEventListener("click", () => toggleTheme());
});
applyTheme(getTheme());

async function loadWallets() {
  const ok = await ensureConfigured();
  if (!ok) return;

  const cached = Store.get("wallets");
  if (cached?.data) {
    cachedWallets = cached.data;
    QuickEntry.setWallets(cachedWallets);
    renderWallets(cachedWallets, false);
    Store.setSyncStatus("syncing", "Menyinkronkan…");
  } else {
    document.getElementById("walletList").innerHTML = skeletonBlock(3, 84);
    Store.setSyncStatus("syncing", "Memuat…");
  }

  try {
    const wallets = await Api.listWallets();
    cachedWallets = wallets;
    Store.set("wallets", wallets);
    QuickEntry.setWallets(wallets);
    renderWallets(wallets, !cached);
    Store.setSyncStatus("ready", "Tersinkron");
  } catch (err) {
    Store.setSyncStatus("error", "Offline");
    showToast(err.message || "Gagal memuat dompet", true);
    if (!cached) {
      document.getElementById("walletList").innerHTML =
        `<div class="error-state"><div class="icon">⚠️</div><div class="title">Gagal memuat data</div><div class="desc">${escapeHtml(err.message)}</div></div>`;
    }
  }
}

function renderAssetSummary(wallets, animate) {
  const total = wallets.reduce((sum, w) => sum + (Number(w.saldo) || 0), 0);
  const totalEl = document.getElementById("totalAssetVal");
  if (animate) animateCountUp(totalEl, total, 550);
  else {
    totalEl.classList.add("count-up");
    totalEl.textContent = formatRupiah(total);
  }

  const byType = {};
  wallets.forEach((w) => {
    const t = w.tipe || "Lainnya";
    byType[t] = (byType[t] || 0) + (Number(w.saldo) || 0);
  });
  const breakdownEl = document.getElementById("assetBreakdown");
  breakdownEl.innerHTML = Object.entries(byType)
    .map(([t, val]) => `<span class="asset-pill">${WALLET_ICONS[t] || "👛"} ${escapeHtml(t)}: <strong>${formatRupiah(val)}</strong></span>`)
    .join("");
}

function renderWallets(wallets, animate) {
  renderAssetSummary(wallets, animate);

  const el = document.getElementById("walletList");
  if (!wallets.length) {
    el.innerHTML = '<div class="empty-state"><div class="icon">👛</div><div class="title">Belum ada dompet</div><div class="desc">Tambahkan dompet pertama Anda di bawah</div></div>';
    return;
  }
  el.innerHTML = wallets.map(walletCardHtml).join("");

  if (animate) {
    el.querySelectorAll(".wallet-card-saldo").forEach((saldoEl) => {
      animateCountUp(saldoEl, Number(saldoEl.dataset.saldo), 500);
    });
  } else {
    el.querySelectorAll(".wallet-card-saldo").forEach((saldoEl) => {
      saldoEl.classList.add("count-up");
      saldoEl.textContent = formatRupiah(Number(saldoEl.dataset.saldo));
    });
  }

  el.querySelectorAll("[data-reconcile]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const w = cachedWallets.find((x) => x.nama === btn.dataset.reconcile);
      if (w) openReconcileSheet(w);
    });
  });

  el.querySelectorAll("[data-edit-wallet]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const w = cachedWallets.find((x) => x.nama === btn.dataset.editWallet);
      if (w) openEditWalletSheet(w);
    });
  });

  el.querySelectorAll("[data-del-wallet]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const nama = btn.dataset.delWallet;
      if (!confirm(`Hapus dompet "${nama}"? Transaksi lama tidak terhapus.`)) return;
      try {
        await Api.deleteWallet(nama);
        showToast("Dompet dihapus");
        loadWallets();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });
}

function walletCardHtml(w) {
  const isNeg = w.saldo < 0;
  return `
    <div class="wallet-card wallet-card-rich">
      <div class="wallet-card-top">
        <div class="wallet-card-icon">${WALLET_ICONS[w.tipe] || "👛"}</div>
        <div class="wallet-card-info">
          <div class="wallet-card-name">${escapeHtml(w.nama)}</div>
          <div class="wallet-card-type">${escapeHtml(w.tipe)}</div>
        </div>
        <div class="wallet-card-saldo ${isNeg ? "neg" : ""}" data-saldo="${w.saldo}">Rp0</div>
      </div>
      <div class="wallet-card-actions">
        <a class="wc-action" href="transaksi.html?dompet=${encodeURIComponent(w.nama)}">📋 Mutasi</a>
        <button type="button" class="wc-action" data-reconcile="${escapeHtml(w.nama)}">⚖️ Sesuaikan</button>
        <button type="button" class="wc-action" data-edit-wallet="${escapeHtml(w.nama)}">✏️ Edit</button>
        <button type="button" class="wc-action danger" data-del-wallet="${escapeHtml(w.nama)}" aria-label="Hapus dompet">🗑</button>
      </div>
    </div>`;
}

// ---------- sheet: tambah / edit dompet ----------
const walletSheet = document.getElementById("walletSheet");

function openAddWalletSheet() {
  document.getElementById("walletSheetTitle").textContent = "Tambah Dompet";
  document.getElementById("wOldNama").value = "";
  document.getElementById("walletForm").reset();
  walletSheet.classList.add("open");
}

function openEditWalletSheet(w) {
  document.getElementById("walletSheetTitle").textContent = "Edit Dompet";
  document.getElementById("wOldNama").value = w.nama;
  document.getElementById("wNama").value = w.nama;
  document.getElementById("wTipe").value = w.tipe || "Lainnya";
  walletSheet.classList.add("open");
}

document.getElementById("addWalletBtn").addEventListener("click", openAddWalletSheet);
document.getElementById("addWalletTopBtn").addEventListener("click", openAddWalletSheet);
document.getElementById("walletCancelBtn").addEventListener("click", () => walletSheet.classList.remove("open"));
walletSheet.addEventListener("click", (e) => {
  if (e.target === walletSheet) walletSheet.classList.remove("open");
});

document.getElementById("walletForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const oldNama = document.getElementById("wOldNama").value.trim();
  const nama = document.getElementById("wNama").value.trim();
  const tipe = document.getElementById("wTipe").value;
  const btn = document.getElementById("walletSaveBtn");
  btn.disabled = true;
  btn.textContent = "Menyimpan…";

  try {
    if (oldNama) {
      await Api.updateWallet({ oldNama, nama, tipe });
      showToast("Dompet diperbarui");
    } else {
      await Api.createWallet({ nama, tipe });
      showToast("Dompet ditambahkan");
    }
    walletSheet.classList.remove("open");
    loadWallets();
  } catch (err) {
    if (/unknown action/i.test(err.message || "")) {
      showToast("Update webapi.gs ke v5 untuk fitur Edit Dompet", true);
    } else {
      showToast(err.message, true);
    }
  } finally {
    btn.disabled = false;
    btn.textContent = "Simpan";
  }
});

// ---------- sheet: rekonsiliasi saldo ----------
const reconcileSheet = document.getElementById("reconcileSheet");

function openReconcileSheet(w) {
  document.getElementById("recWalletTitle").textContent = `Sesuaikan Saldo · ${w.nama}`;
  document.getElementById("recWalletSub").textContent = `Saldo tercatat saat ini: ${formatRupiah(w.saldo)}`;
  document.getElementById("recWalletNama").value = w.nama;
  document.getElementById("recWalletCur").value = w.saldo;
  document.getElementById("recActualVal").value = w.saldo;
  updateReconcilePreview();
  reconcileSheet.classList.add("open");
}

function updateReconcilePreview() {
  const cur = Number(document.getElementById("recWalletCur").value) || 0;
  const act = Number(document.getElementById("recActualVal").value);
  const preview = document.getElementById("recDiffPreview");
  if (Number.isNaN(act)) {
    preview.textContent = "";
    return;
  }
  const { diff, tipe, jumlah } = DheAnalytics.computeReconciliationDiff(cur, act);
  if (diff === 0) {
    preview.textContent = "Saldo sudah cocok — tidak ada penyesuaian diperlukan.";
    preview.className = "reconcile-preview";
  } else {
    preview.textContent = `Akan dicatat transaksi ${tipe} ${formatRupiah(jumlah)} (“Penyesuaian saldo”)`;
    preview.className = "reconcile-preview " + (tipe === "Masuk" ? "pos" : "neg");
  }
}

document.getElementById("recActualVal").addEventListener("input", updateReconcilePreview);
document.getElementById("recCancelBtn").addEventListener("click", () => reconcileSheet.classList.remove("open"));
reconcileSheet.addEventListener("click", (e) => {
  if (e.target === reconcileSheet) reconcileSheet.classList.remove("open");
});

document.getElementById("reconcileForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nama = document.getElementById("recWalletNama").value;
  const cur = Number(document.getElementById("recWalletCur").value) || 0;
  const act = Number(document.getElementById("recActualVal").value);
  const { diff, tipe, jumlah } = DheAnalytics.computeReconciliationDiff(cur, act);

  if (diff === 0) {
    reconcileSheet.classList.remove("open");
    return;
  }

  const btn = document.getElementById("recSubmitBtn");
  btn.disabled = true;
  btn.textContent = "Menyimpan…";
  try {
    await Api.createTransaction({
      tipe,
      jumlah,
      tanggal: todayStr(),
      dompet: nama,
      kategori: tipe === "Masuk" ? "Pemasukan" : "Lainnya",
      keterangan: `Penyesuaian saldo (${formatRupiah(cur)} → ${formatRupiah(act)})`
    });
    showToast("Saldo berhasil disesuaikan");
    reconcileSheet.classList.remove("open");
    loadWallets();
  } catch (err) {
    showToast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = "Simpan Penyesuaian";
  }
});

// QuickEntry
QuickEntry.init({
  getWallets: () => cachedWallets,
  onSaved: () => loadWallets()
});
document.getElementById("fabAdd").addEventListener("click", () => QuickEntry.open({ tab: "catat", wallets: cachedWallets }));
document.getElementById("openTransferBtn").addEventListener("click", () => QuickEntry.open({ tab: "transfer", wallets: cachedWallets }));

loadWallets();
