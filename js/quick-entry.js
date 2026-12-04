// Universal Quick-Entry Sheet (Catat Cepat, Scan Struk, Transfer Antar Dompet)
// Dapat dibuka dari halaman mana saja tanpa reload halaman.

const QuickEntry = (() => {
  let initialized = false;
  let wallets = [];
  let onSavedCallback = null;
  let currentEditId = null;
  let selectedTipe = "Keluar";
  let selectedKategori = "Makanan";
  let manualKategoriLocked = false;
  let selectedDompet = "";
  let transferDari = "";
  let transferKe = "";
  let activeTab = "catat";
  let scannerApi = null;

  function ensureModalDom() {
    if (document.getElementById("quickEntrySheet")) return;
    const backdrop = document.createElement("div");
    backdrop.className = "sheet-backdrop";
    backdrop.id = "quickEntrySheet";
    backdrop.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="qeTitle">
        <div class="sheet-handle"></div>
        <div class="qe-header">
          <div class="sheet-title" id="qeTitle" style="margin-bottom:0;">Catat Transaksi</div>
          <button type="button" class="qe-close-btn" id="qeCloseBtn" aria-label="Tutup">✕</button>
        </div>

        <div class="qe-tabs" id="qeTabs">
          <button type="button" class="active" data-qe-tab="catat">✏️ Catat</button>
          <button type="button" data-qe-tab="scan">📸 Scan Struk</button>
          <button type="button" data-qe-tab="transfer">🔄 Transfer</button>
        </div>

        <!-- TAB 1: CATAT / EDIT -->
        <div id="qePanelCatat">
          <div id="qeQuickHelpers">
            <div class="smart-bar">
              <input type="text" id="qeSmartInput" placeholder="Ketik cepat: misal “kopi 25rb gopay”…" autocomplete="off">
              <span class="smart-hint">Otomatis</span>
            </div>
            <div class="template-row" id="qeTemplateRow"></div>
          </div>

          <form id="qeForm">
            <div class="field">
              <label>Jenis Transaksi</label>
              <div class="type-toggle" id="qeTypeToggle">
                <button type="button" data-tipe="Masuk">↓ Masuk</button>
                <button type="button" class="active out" data-tipe="Keluar">↑ Keluar</button>
              </div>
            </div>

            <div class="field">
              <div class="field-label-row">
                <label for="qeJumlah">Nominal (Rp)</label>
                <span class="amount-preview" id="qeAmountPreview">Rp0</span>
              </div>
              <input type="number" id="qeJumlah" inputmode="numeric" placeholder="25000" required min="1">
              <div class="quick-amount-row">
                <button type="button" class="q-chip" data-add-amt="10000">+10rb</button>
                <button type="button" class="q-chip" data-add-amt="20000">+20rb</button>
                <button type="button" class="q-chip" data-add-amt="50000">+50rb</button>
                <button type="button" class="q-chip" data-add-amt="100000">+100rb</button>
                <button type="button" class="q-chip q-chip-reset" id="qeResetAmt">Reset</button>
              </div>
            </div>

            <div class="field">
              <label for="qeKeterangan">Catatan</label>
              <input type="text" id="qeKeterangan" placeholder="misal: makan siang nasi padang…" maxlength="200" required autocomplete="off">
            </div>

            <div class="field">
              <div class="field-label-row">
                <label>Kategori</label>
                <span class="field-sub-hint" id="qeCatHint">Otomatis dari catatan</span>
              </div>
              <div class="cat-grid" id="qeCatGrid"></div>
            </div>

            <div class="field">
              <label>Dompet</label>
              <div class="wallet-select-row" id="qeWalletRow"></div>
            </div>

            <div class="field">
              <div class="field-label-row">
                <label for="qeTanggal">Tanggal</label>
                <div class="date-quick-row">
                  <button type="button" class="mini-pill" id="qeTodayBtn">Hari Ini</button>
                  <button type="button" class="mini-pill" id="qeYesterdayBtn">Kemarin</button>
                </div>
              </div>
              <input type="date" id="qeTanggal" required>
            </div>

            <button type="submit" class="btn-primary" id="qeSubmitBtn">Simpan Transaksi</button>
            <button type="button" class="btn-secondary" id="qeSaveTemplateBtn">⭐ Simpan sebagai Template</button>
            <button type="button" class="btn-secondary btn-danger" id="qeDeleteBtn" style="display:none;">Hapus Transaksi</button>
          </form>
        </div>

        <!-- TAB 2: SCAN STRUK -->
        <div id="qePanelScan" style="display:none;"></div>

        <!-- TAB 3: TRANSFER ANTAR DOMPET -->
        <div id="qePanelTransfer" style="display:none;">
          <form id="qeTransferForm">
            <div class="field">
              <label>Dari Dompet</label>
              <div class="wallet-select-row" id="qeTransferFromRow"></div>
            </div>
            <div class="field">
              <label>Ke Dompet</label>
              <div class="wallet-select-row" id="qeTransferToRow"></div>
            </div>
            <div class="batch-field-row" style="margin-bottom:14px;">
              <div class="field">
                <label for="qeTransferJumlah">Nominal (Rp)</label>
                <input type="number" id="qeTransferJumlah" inputmode="numeric" placeholder="100000" required min="1">
              </div>
              <div class="field">
                <label for="qeTransferFee">Biaya Admin (Rp)</label>
                <input type="number" id="qeTransferFee" inputmode="numeric" placeholder="0" min="0" value="0">
              </div>
            </div>
            <div class="field">
              <label for="qeTransferTanggal">Tanggal</label>
              <input type="date" id="qeTransferTanggal" required>
            </div>
            <div class="field">
              <label for="qeTransferCatatan">Catatan (opsional)</label>
              <input type="text" id="qeTransferCatatan" placeholder="misal: tarik tunai atau topup GoPay…" maxlength="120" autocomplete="off">
            </div>
            <button type="submit" class="btn-primary" id="qeTransferSubmitBtn">Proses Transfer</button>
          </form>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
  }

  function init({ getWallets, onSaved } = {}) {
    ensureModalDom();
    if (typeof getWallets === "function") {
      wallets = getWallets() || [];
    }
    if (typeof onSaved === "function") {
      onSavedCallback = onSaved;
    }
    if (initialized) return;
    initialized = true;

    const sheet = document.getElementById("quickEntrySheet");
    const form = document.getElementById("qeForm");

    renderCategoryGrid();
    renderTemplates();

    scannerApi = ReceiptScanner.renderInto(document.getElementById("qePanelScan"), {
      getWallets: () => wallets,
      onSaved: async () => {
        close();
        if (onSavedCallback) await onSavedCallback();
      }
    });

    document.getElementById("qeCloseBtn").addEventListener("click", close);
    sheet.addEventListener("click", (e) => {
      if (e.target === sheet) close();
    });

    document.querySelectorAll("[data-qe-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.qeTab));
    });

    document.querySelectorAll("#qeTypeToggle button").forEach((btn) => {
      btn.addEventListener("click", () => {
        setTipe(btn.dataset.tipe);
        if (!manualKategoriLocked) {
          const ket = document.getElementById("qeKeterangan").value;
          setKategori(DheCategories.detectCategoryLocal(ket, selectedTipe), false);
        }
      });
    });

    const jumlahInput = document.getElementById("qeJumlah");
    jumlahInput.addEventListener("input", updateAmountPreview);

    document.querySelectorAll("[data-add-amt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cur = Number(jumlahInput.value) || 0;
        jumlahInput.value = cur + Number(btn.dataset.addAmt);
        updateAmountPreview();
      });
    });
    document.getElementById("qeResetAmt").addEventListener("click", () => {
      jumlahInput.value = "";
      updateAmountPreview();
    });

    document.getElementById("qeKeterangan").addEventListener("input", (e) => {
      if (!manualKategoriLocked) {
        const guessed = DheCategories.detectCategoryLocal(e.target.value, selectedTipe);
        setKategori(guessed, false);
      }
    });

    document.getElementById("qeSmartInput").addEventListener("input", (e) => {
      const text = e.target.value.trim();
      if (!text) return;
      const parsed = parseSmartLine(text, wallets);
      if (!parsed) return;
      setTipe(parsed.tipe);
      if (parsed.jumlah > 0) {
        jumlahInput.value = parsed.jumlah;
        updateAmountPreview();
      }
      if (parsed.keterangan) {
        document.getElementById("qeKeterangan").value = parsed.keterangan;
      }
      if (parsed.kategori) {
        setKategori(parsed.kategori, false);
      }
      if (parsed.dompet) {
        setDompet(parsed.dompet);
      }
    });

    document.getElementById("qeTodayBtn").addEventListener("click", () => {
      document.getElementById("qeTanggal").value = todayStr();
    });
    document.getElementById("qeYesterdayBtn").addEventListener("click", () => {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      document.getElementById("qeTanggal").value = todayStr(y);
    });

    document.getElementById("qeSaveTemplateBtn").addEventListener("click", () => {
      const keterangan = document.getElementById("qeKeterangan").value.trim();
      const jumlah = Number(jumlahInput.value) || 0;
      if (!keterangan || jumlah <= 0) {
        showToast("Isi nominal dan catatan dulu untuk dijadikan template", true);
        return;
      }
      saveTemplate({
        label: keterangan.slice(0, 20),
        tipe: selectedTipe,
        jumlah,
        kategori: selectedKategori,
        keterangan,
        dompet: selectedDompet
      });
      renderTemplates();
      showToast("Template disimpan");
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("qeSubmitBtn");
      btn.disabled = true;
      btn.textContent = "Menyimpan…";

      const payload = {
        tipe: selectedTipe,
        jumlah: Number(jumlahInput.value),
        tanggal: document.getElementById("qeTanggal").value || todayStr(),
        keterangan: document.getElementById("qeKeterangan").value.trim(),
        kategori: selectedKategori,
        dompet: selectedDompet || "Belum Ditentukan"
      };

      try {
        if (currentEditId) {
          payload.id = currentEditId;
          await Api.updateTransaction(payload);
          showToast("Transaksi diperbarui");
        } else {
          await Api.createTransaction(payload);
          if (selectedDompet) setLastWallet(selectedDompet);
          showToast("Transaksi tersimpan");
        }
        close();
        if (onSavedCallback) await onSavedCallback();
      } catch (err) {
        showToast(err.message || "Gagal menyimpan transaksi", true);
      } finally {
        btn.disabled = false;
        btn.textContent = currentEditId ? "Simpan Perubahan" : "Simpan Transaksi";
      }
    });

    document.getElementById("qeDeleteBtn").addEventListener("click", async () => {
      if (!currentEditId) return;
      if (!confirm("Hapus transaksi ini secara permanen?")) return;
      const btn = document.getElementById("qeDeleteBtn");
      btn.disabled = true;
      try {
        await Api.deleteTransaction(currentEditId);
        showToast("Transaksi dihapus");
        close();
        if (onSavedCallback) await onSavedCallback();
      } catch (err) {
        showToast(err.message || "Gagal menghapus transaksi", true);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("qeTransferForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!transferDari || !transferKe || transferDari === transferKe) {
        showToast("Pilih dompet asal dan tujuan yang berbeda", true);
        return;
      }
      const jumlah = Number(document.getElementById("qeTransferJumlah").value);
      const adminFee = Number(document.getElementById("qeTransferFee").value) || 0;
      const tanggal = document.getElementById("qeTransferTanggal").value || todayStr();
      const catatan = document.getElementById("qeTransferCatatan").value.trim();

      if (!jumlah || jumlah <= 0) {
        showToast("Nominal transfer harus lebih dari 0", true);
        return;
      }

      const btn = document.getElementById("qeTransferSubmitBtn");
      btn.disabled = true;
      btn.textContent = "Memproses…";

      try {
        await Api.transfer({ dari: transferDari, ke: transferKe, jumlah, adminFee, tanggal, catatan });
        showToast(`Transfer ${formatRupiah(jumlah)} berhasil`);
        close();
        if (onSavedCallback) await onSavedCallback();
      } catch (err) {
        showToast(err.message || "Transfer gagal", true);
      } finally {
        btn.disabled = false;
        btn.textContent = "Proses Transfer";
      }
    });

    // Desktop keyboard shortcuts + paste gambar struk
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && sheet.classList.contains("open")) {
        close();
        return;
      }
      const tag = (document.activeElement?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        open({ tab: "catat" });
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        open({ tab: "scan" });
      } else if (e.key === "t" || e.key === "T") {
        e.preventDefault();
        open({ tab: "transfer" });
      } else if (e.key === "/") {
        const search = document.getElementById("searchInput");
        if (search) {
          e.preventDefault();
          search.focus();
        }
      }
    });

    document.addEventListener("paste", (e) => {
      if (!sheet.classList.contains("open") || activeTab !== "scan") return;
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.type && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file && scannerApi) {
            e.preventDefault();
            scannerApi.handlePastedFile(file);
            break;
          }
        }
      }
    });
  }

  function updateAmountPreview() {
    const val = Number(document.getElementById("qeJumlah").value) || 0;
    document.getElementById("qeAmountPreview").textContent = formatRupiah(val);
  }

  function renderCategoryGrid() {
    const el = document.getElementById("qeCatGrid");
    if (!el) return;
    el.innerHTML = DheCategories.DHE_CATEGORIES.map(
      (c) => `<button type="button" class="cat-pill" data-qe-cat="${escapeHtml(c.id)}">${c.icon} ${escapeHtml(c.id)}</button>`
    ).join("");
    el.querySelectorAll("[data-qe-cat]").forEach((btn) => {
      btn.addEventListener("click", () => setKategori(btn.dataset.qeCat, true));
    });
  }

  function renderTemplates() {
    const el = document.getElementById("qeTemplateRow");
    if (!el) return;
    const list = getTemplates();
    el.innerHTML = list
      .map(
        (t) => `<button type="button" class="tpl-chip" data-tpl-id="${escapeHtml(t.id)}">${DheCategories.iconForCategory(t.kategori)} ${escapeHtml(t.label)} · ${Math.round(t.jumlah / 1000)}rb</button>`
      )
      .join("");
    el.querySelectorAll("[data-tpl-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tpl = getTemplates().find((x) => x.id === btn.dataset.tplId);
        if (!tpl) return;
        setTipe(tpl.tipe);
        document.getElementById("qeJumlah").value = tpl.jumlah || "";
        updateAmountPreview();
        document.getElementById("qeKeterangan").value = tpl.keterangan || "";
        setKategori(tpl.kategori || "Lainnya", true);
        if (tpl.dompet) setDompet(tpl.dompet);
      });
    });
  }

  function renderWalletSelectors() {
    const renderRow = (elId, currentVal, onSelect) => {
      const el = document.getElementById(elId);
      if (!el) return;
      if (!wallets.length) {
        el.innerHTML = '<span style="font-size:12.5px; color:var(--ink-faint);">Belum ada dompet — tambahkan di halaman Dompet</span>';
        return;
      }
      el.innerHTML = wallets
        .map((w) => `<button type="button" class="${w.nama === currentVal ? "active" : ""}" data-w="${escapeHtml(w.nama)}">${escapeHtml(w.nama)}</button>`)
        .join("");
      el.querySelectorAll("button").forEach((btn) => {
        btn.addEventListener("click", () => onSelect(btn.dataset.w));
      });
    };

    renderRow("qeWalletRow", selectedDompet, setDompet);
    renderRow("qeTransferFromRow", transferDari, (nama) => {
      transferDari = nama;
      renderWalletSelectors();
    });
    renderRow("qeTransferToRow", transferKe, (nama) => {
      transferKe = nama;
      renderWalletSelectors();
    });
  }

  function setTipe(tipe) {
    selectedTipe = tipe === "Masuk" ? "Masuk" : "Keluar";
    document.querySelectorAll("#qeTypeToggle button").forEach((b) => {
      b.classList.remove("active", "in", "out");
      if (b.dataset.tipe === selectedTipe) {
        b.classList.add("active", selectedTipe === "Masuk" ? "in" : "out");
      }
    });
  }

  function setKategori(kat, isManual) {
    selectedKategori = DheCategories.KATEGORI_LIST.includes(kat) ? kat : "Lainnya";
    if (isManual) manualKategoriLocked = true;
    const hintEl = document.getElementById("qeCatHint");
    if (hintEl) hintEl.textContent = manualKategoriLocked ? "Dipilih manual" : "Otomatis dari catatan";
    document.querySelectorAll("#qeCatGrid .cat-pill").forEach((b) => {
      b.classList.toggle("active", b.dataset.qeCat === selectedKategori);
    });
  }

  function setDompet(nama) {
    selectedDompet = nama;
    document.querySelectorAll("#qeWalletRow button").forEach((b) => {
      b.classList.toggle("active", b.dataset.w === nama);
    });
  }

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll("[data-qe-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.qeTab === tab);
    });
    document.getElementById("qePanelCatat").style.display = tab === "catat" ? "block" : "none";
    document.getElementById("qePanelScan").style.display = tab === "scan" ? "block" : "none";
    document.getElementById("qePanelTransfer").style.display = tab === "transfer" ? "block" : "none";
    if (tab === "scan" && scannerApi) scannerApi.refreshWallets();
  }

  function setWallets(list) {
    wallets = Array.isArray(list) ? list : [];
    renderWalletSelectors();
    if (scannerApi) scannerApi.refreshWallets();
  }

  function open(options = {}) {
    ensureModalDom();
    if (!initialized) init(options);
    if (options.wallets) wallets = options.wallets;
    if (typeof options.onSaved === "function") onSavedCallback = options.onSaved;

    const sheet = document.getElementById("quickEntrySheet");
    const tabsEl = document.getElementById("qeTabs");
    const helpersEl = document.getElementById("qeQuickHelpers");
    const deleteBtn = document.getElementById("qeDeleteBtn");

    const defaultWallet = getLastWallet() && wallets.some((w) => w.nama === getLastWallet())
      ? getLastWallet()
      : (wallets[0]?.nama || "Belum Ditentukan");

    transferDari = options.transferDari || defaultWallet;
    transferKe = wallets.find((w) => w.nama !== transferDari)?.nama || "";

    if (options.editTx) {
      const tx = options.editTx;
      currentEditId = tx.id;
      document.getElementById("qeTitle").textContent = "Edit Transaksi";
      tabsEl.style.display = "none";
      helpersEl.style.display = "none";
      deleteBtn.style.display = "block";
      document.getElementById("qeSaveTemplateBtn").style.display = "none";
      document.getElementById("qeSubmitBtn").textContent = "Simpan Perubahan";

      switchTab("catat");
      setTipe(tx.tipe);
      document.getElementById("qeJumlah").value = tx.jumlah;
      updateAmountPreview();
      document.getElementById("qeKeterangan").value = tx.keterangan || "";
      document.getElementById("qeTanggal").value = tx.tanggal || todayStr();
      manualKategoriLocked = true;
      setKategori(tx.kategori || "Lainnya", true);
      selectedDompet = tx.dompet || defaultWallet;
    } else {
      currentEditId = null;
      document.getElementById("qeTitle").textContent = "Catat Keuangan";
      tabsEl.style.display = "flex";
      helpersEl.style.display = "block";
      deleteBtn.style.display = "none";
      document.getElementById("qeSaveTemplateBtn").style.display = "block";
      document.getElementById("qeSubmitBtn").textContent = "Simpan Transaksi";

      const p = options.prefill || {};
      document.getElementById("qeSmartInput").value = "";
      setTipe(p.tipe || "Keluar");
      document.getElementById("qeJumlah").value = p.jumlah || "";
      updateAmountPreview();
      document.getElementById("qeKeterangan").value = p.keterangan || "";
      document.getElementById("qeTanggal").value = p.tanggal || todayStr();
      manualKategoriLocked = Boolean(p.kategori);
      setKategori(p.kategori || "Makanan", Boolean(p.kategori));
      selectedDompet = p.dompet || defaultWallet;

      document.getElementById("qeTransferJumlah").value = "";
      document.getElementById("qeTransferFee").value = "0";
      document.getElementById("qeTransferTanggal").value = todayStr();
      document.getElementById("qeTransferCatatan").value = "";

      switchTab(options.tab || "catat");
    }

    renderWalletSelectors();
    sheet.classList.add("open");
  }

  function close() {
    const sheet = document.getElementById("quickEntrySheet");
    if (sheet) sheet.classList.remove("open");
  }

  return { init, open, close, setWallets };
})();
