// Modul pemindai foto struk, screenshot QRIS, & mutasi rekening (SeaBank/m-banking) berbasis Gemini Vision

const ReceiptScanner = (() => {
  let lastScanResult = null;
  let splitMode = false;
  let scanModeItems = [];

  function renderInto(container, { getWallets, onSaved }) {
    container.innerHTML = `
      <div class="scanner-box" id="rsDropzone">
        <div class="scanner-icon">🧾</div>
        <div class="scanner-title">Foto Struk atau Screenshot Mutasi (SeaBank / QRIS)</div>
        <div class="scanner-sub">Bisa pilih <strong>banyak screenshot mutasi sekaligus</strong> atau <strong>Ctrl+V</strong>. AI otomatis pisahkan Masuk/Keluar, tanggal, kategori, &amp; nominal tiap baris.</div>
        <div class="scanner-actions">
          <label class="btn-chip-primary">
            📷 Ambil Foto
            <input type="file" id="rsCameraInput" accept="image/*" capture="environment" hidden>
          </label>
          <label class="btn-chip-secondary">
            🖼️ Pilih Gambar (Bisa Banyak)
            <input type="file" id="rsFileInput" accept="image/*" multiple hidden>
          </label>
        </div>
      </div>

      <details class="scanner-text-details">
        <summary>Atau tempel teks mutasi / struk digital</summary>
        <div class="scanner-text-wrap">
          <textarea id="rsTextInput" rows="3" placeholder="Tempel teks notifikasi transfer, riwayat mutasi SeaBank, atau struk GoFood…"></textarea>
          <button type="button" class="btn-secondary" id="rsParseTextBtn">✨ Baca Teks dengan AI</button>
        </div>
      </details>

      <div id="rsLoading" class="scanner-loading" style="display:none;">
        <div class="spinner"></div>
        <div>
          <div class="rs-loading-title" id="rsLoadingTitle">Membaca gambar dengan AI…</div>
          <div class="rs-loading-sub" id="rsLoadingSub">Mengekstrak transaksi, tanggal, nominal, &amp; kategori</div>
        </div>
      </div>

      <div id="rsResult" style="display:none;">
        <div class="rs-preview-bar">
          <img id="rsPreviewImg" alt="Preview struk" width="56" height="56" style="display:none;">
          <div class="rs-preview-meta">
            <div class="rs-merchant" id="rsMerchantLabel">Struk Terbaca</div>
            <div class="rs-badges">
              <span class="rs-badge" id="rsConfidenceBadge">Akurat</span>
              <span class="rs-notes" id="rsNotesLabel"></span>
            </div>
          </div>
          <button type="button" class="btn-mini-link" id="rsResetBtn">Scan Ulang</button>
        </div>

        <div id="rsSplitToggleWrap" class="rs-split-toggle" style="display:none;">
          <button type="button" class="active" data-rs-mode="single">1 Transaksi (Total)</button>
          <button type="button" data-rs-mode="split" id="rsSplitModeBtn">Mode Batch / Mutasi</button>
        </div>

        <div id="rsSingleForm">
          <div class="field">
            <label>Jenis Transaksi</label>
            <div class="type-toggle" id="rsTypeToggle">
              <button type="button" class="active out" data-rs-tipe="Keluar">↑ Keluar</button>
              <button type="button" data-rs-tipe="Masuk">↓ Masuk</button>
            </div>
          </div>
          <div class="batch-field-row">
            <div class="field">
              <label for="rsTotal">Nominal Total (Rp)</label>
              <input type="number" id="rsTotal" inputmode="numeric" min="1" required>
            </div>
            <div class="field">
              <label for="rsTanggal">Tanggal</label>
              <input type="date" id="rsTanggal" required>
            </div>
          </div>
          <div class="field">
            <label for="rsKeterangan">Catatan</label>
            <input type="text" id="rsKeterangan" maxlength="200" required>
          </div>
          <div class="field">
            <label for="rsKategori">Kategori</label>
            <select id="rsKategori"></select>
          </div>
          <div class="field">
            <label for="rsDompet">Dompet</label>
            <select id="rsDompet"></select>
          </div>
        </div>

        <div id="rsSplitForm" style="display:none;">
          <div class="field">
            <label for="rsSplitDompet">Dompet Tujuan / Sumber</label>
            <select id="rsSplitDompet"></select>
          </div>
          <div class="rs-batch-summary" id="rsBatchSummary"></div>
          <div id="rsSplitItems"></div>
        </div>

        <button type="button" class="btn-primary" id="rsSaveBtn">Simpan Transaksi</button>
      </div>
    `;

    const katSelect = container.querySelector("#rsKategori");
    katSelect.innerHTML = DheCategories.DHE_CATEGORIES.map(
      (c) => `<option value="${escapeHtml(c.id)}">${c.icon} ${escapeHtml(c.id)}</option>`
    ).join("");

    function populateWallets(preferred) {
      const wallets = getWallets() || [];
      const fallback = preferred || getLastWallet() || (wallets[0] ? wallets[0].nama : "Belum Ditentukan");
      const optionsHtml = wallets.length
        ? wallets.map((w) => `<option value="${escapeHtml(w.nama)}">${escapeHtml(w.nama)}</option>`).join("")
        : '<option value="Belum Ditentukan">Belum Ditentukan</option>';
      ["#rsDompet", "#rsSplitDompet"].forEach((sel) => {
        const el = container.querySelector(sel);
        el.innerHTML = optionsHtml;
        if (fallback && Array.from(el.options).some((o) => o.value === fallback)) {
          el.value = fallback;
        }
      });
    }

    async function handleFiles(fileList) {
      const files = Array.from(fileList || []).filter(Boolean);
      if (!files.length) return;

      const loadingEl = container.querySelector("#rsLoading");
      const loadingTitle = container.querySelector("#rsLoadingTitle");
      const loadingSub = container.querySelector("#rsLoadingSub");
      const resultEl = container.querySelector("#rsResult");
      const dropEl = container.querySelector("#rsDropzone");
      const previewImg = container.querySelector("#rsPreviewImg");

      dropEl.style.display = "none";
      resultEl.style.display = "none";
      loadingEl.style.display = "flex";

      try {
        const wallets = (getWallets() || []).map((w) => w.nama);
        const results = [];

        for (let i = 0; i < files.length; i++) {
          loadingTitle.textContent = files.length > 1
            ? `Membaca gambar ${i + 1} dari ${files.length}…`
            : "Membaca gambar dengan AI…";
          loadingSub.textContent = "Mengekstrak transaksi, tanggal, nominal, & kategori";

          const compressed = await compressImageFile(files[i], 1280, 0.82);
          if (i === 0) {
            previewImg.src = compressed.dataUrl;
            previewImg.style.display = "block";
          }

          const data = await Api.scanReceipt({
            imageBase64: compressed.base64,
            mimeType: compressed.mimeType,
            wallets,
            today: todayStr()
          });
          results.push(data);
        }

        if (results.length === 1) {
          showResult(results[0]);
        } else {
          const merged = mergeScanResults(results);
          showResult(merged);
        }
      } catch (err) {
        dropEl.style.display = "block";
        showToast(err.message || "Gagal memindai gambar", true);
      } finally {
        loadingEl.style.display = "none";
      }
    }

    function mergeScanResults(results) {
      const first = results[0] || {};
      const allItems = [];
      results.forEach((res) => {
        if (Array.isArray(res.items) && res.items.length) {
          res.items.forEach((it) => allItems.push(it));
        } else if (res.total > 0) {
          allItems.push({
            nama: res.keterangan || res.merchant || "Transaksi",
            jumlah: res.total,
            kategori: res.kategori || "Lainnya",
            tipe: res.tipe || "Keluar",
            tanggal: res.tanggal || todayStr()
          });
        }
      });
      const total = allItems.reduce((sum, it) => sum + (Number(it.jumlah) || 0), 0);
      return {
        isStatement: true,
        tipe: first.tipe || "Keluar",
        merchant: first.merchant || "Mutasi Gabungan",
        tanggal: first.tanggal || todayStr(),
        total,
        kategori: first.kategori || "Lainnya",
        dompet: results.find((r) => r.dompet)?.dompet || "",
        keterangan: `${first.merchant || "Mutasi"} (${allItems.length} transaksi)`,
        items: allItems,
        confidence: results.some((r) => r.confidence === "low") ? "medium" : (first.confidence || "high"),
        notes: `${results.length} gambar dipindai`
      };
    }

    async function handleTextScan() {
      const text = container.querySelector("#rsTextInput").value.trim();
      if (!text) {
        showToast("Tempel teks transaksi terlebih dahulu", true);
        return;
      }
      const loadingEl = container.querySelector("#rsLoading");
      const resultEl = container.querySelector("#rsResult");
      const dropEl = container.querySelector("#rsDropzone");
      const previewImg = container.querySelector("#rsPreviewImg");

      container.querySelector("#rsLoadingTitle").textContent = "Membaca teks dengan AI…";
      previewImg.style.display = "none";
      dropEl.style.display = "none";
      resultEl.style.display = "none";
      loadingEl.style.display = "flex";

      try {
        const wallets = (getWallets() || []).map((w) => w.nama);
        const data = await Api.scanReceipt({
          textInput: text,
          wallets,
          today: todayStr()
        });
        showResult(data);
      } catch (err) {
        dropEl.style.display = "block";
        showToast(err.message || "Gagal membaca teks", true);
      } finally {
        loadingEl.style.display = "none";
      }
    }

    function setRsTipe(tipe) {
      container.querySelectorAll("#rsTypeToggle button").forEach((b) => {
        b.classList.remove("active", "in", "out");
        if (b.dataset.rsTipe === tipe) {
          b.classList.add("active", tipe === "Masuk" ? "in" : "out");
        }
      });
      container.querySelector("#rsTypeToggle").dataset.tipe = tipe;
    }

    function showResult(data) {
      lastScanResult = data;
      scanModeItems = (data.items || []).map((it) => ({
        checked: true,
        nama: it.nama || "",
        jumlah: Number(it.jumlah) || 0,
        kategori: it.kategori || data.kategori || "Lainnya",
        tipe: it.tipe || data.tipe || "Keluar",
        tanggal: it.tanggal || data.tanggal || todayStr()
      }));

      container.querySelector("#rsMerchantLabel").textContent = data.merchant || "Hasil Pembacaan";
      const badge = container.querySelector("#rsConfidenceBadge");
      const confMap = { high: "Akurasi Tinggi", medium: "Periksa Ulang", low: "Kurang Jelas" };
      badge.textContent = confMap[data.confidence] || "Terbaca";
      badge.dataset.level = data.confidence || "medium";
      container.querySelector("#rsNotesLabel").textContent = data.notes || "";

      setRsTipe(data.tipe || "Keluar");
      container.querySelector("#rsTotal").value = data.total || "";
      container.querySelector("#rsTanggal").value = data.tanggal || todayStr();
      container.querySelector("#rsKeterangan").value = data.keterangan || "";
      katSelect.value = data.kategori || "Lainnya";
      populateWallets(data.dompet);

      const splitWrap = container.querySelector("#rsSplitToggleWrap");
      if (scanModeItems.length > 1 || data.isStatement) {
        splitWrap.style.display = "flex";
        container.querySelector("#rsSplitModeBtn").textContent = `Batch / Mutasi (${scanModeItems.length})`;
      } else {
        splitWrap.style.display = "none";
      }

      renderSplitItems();
      const autoSplit = Boolean(data.isStatement && scanModeItems.length > 0);
      setSplitMode(autoSplit);
      container.querySelector("#rsResult").style.display = "block";
    }

    function setSplitMode(isSplit) {
      splitMode = isSplit;
      container.querySelectorAll("[data-rs-mode]").forEach((b) => {
        b.classList.toggle("active", (b.dataset.rsMode === "split") === isSplit);
      });
      container.querySelector("#rsSingleForm").style.display = isSplit ? "none" : "block";
      container.querySelector("#rsSplitForm").style.display = isSplit ? "block" : "none";
      updateSplitSummary();
    }

    function updateSplitSummary() {
      const btn = container.querySelector("#rsSaveBtn");
      if (!splitMode) {
        btn.textContent = "Simpan Transaksi";
        return;
      }
      let count = 0, masuk = 0, keluar = 0;
      container.querySelectorAll("#rsSplitItems .rs-item-row").forEach((row, idx) => {
        const checked = row.querySelector(`[data-rs-check="${idx}"]`)?.checked;
        if (!checked) return;
        const amt = Number(row.querySelector(`[data-rs-jumlah="${idx}"]`)?.value) || 0;
        const tipe = row.dataset.tipe || "Keluar";
        if (amt > 0) {
          count++;
          if (tipe === "Masuk") masuk += amt;
          else keluar += amt;
        }
      });
      const sumEl = container.querySelector("#rsBatchSummary");
      sumEl.innerHTML = `<span><strong>${count}</strong> transaksi dipilih</span><span class="tx-sum-right"><span class="pos">+${formatRupiah(masuk)}</span><span class="neg">-${formatRupiah(keluar)}</span></span>`;
      btn.textContent = `Simpan ${count} Transaksi`;
    }

    function renderSplitItems() {
      const wrap = container.querySelector("#rsSplitItems");
      const catOpts = DheCategories.DHE_CATEGORIES.map(
        (c) => `<option value="${escapeHtml(c.id)}">${c.icon} ${escapeHtml(c.id)}</option>`
      ).join("");

      wrap.innerHTML = scanModeItems
        .map(
          (it, idx) => `
          <div class="rs-item-row" data-idx="${idx}" data-tipe="${it.tipe}">
            <div class="rs-item-top">
              <label class="rs-item-check">
                <input type="checkbox" ${it.checked ? "checked" : ""} data-rs-check="${idx}">
                <span>#${idx + 1}</span>
              </label>
              <div class="rs-mini-type">
                <button type="button" class="${it.tipe === "Keluar" ? "active out" : ""}" data-rs-item-tipe="Keluar" data-idx="${idx}">↑ Keluar</button>
                <button type="button" class="${it.tipe === "Masuk" ? "active in" : ""}" data-rs-item-tipe="Masuk" data-idx="${idx}">↓ Masuk</button>
              </div>
              <input type="date" class="rs-item-date" value="${escapeHtml(it.tanggal)}" data-rs-tgl="${idx}">
            </div>
            <div class="batch-field-row">
              <div class="field" style="flex:1.5;"><input type="text" value="${escapeHtml(it.nama)}" data-rs-nama="${idx}" placeholder="Catatan transaksi"></div>
              <div class="field"><input type="number" value="${it.jumlah}" data-rs-jumlah="${idx}" min="1" inputmode="numeric"></div>
            </div>
            <div class="field" style="margin-bottom:0;">
              <select data-rs-kat="${idx}">${catOpts}</select>
            </div>
          </div>`
        )
        .join("");

      scanModeItems.forEach((it, idx) => {
        const sel = wrap.querySelector(`[data-rs-kat="${idx}"]`);
        if (sel) sel.value = it.kategori || "Lainnya";
      });

      updateSplitSummary();
    }

    function resetScanner() {
      lastScanResult = null;
      container.querySelector("#rsResult").style.display = "none";
      container.querySelector("#rsDropzone").style.display = "block";
      container.querySelector("#rsCameraInput").value = "";
      container.querySelector("#rsFileInput").value = "";
    }

    container.querySelector("#rsCameraInput").addEventListener("change", (e) => handleFiles(e.target.files));
    container.querySelector("#rsFileInput").addEventListener("change", (e) => handleFiles(e.target.files));
    container.querySelector("#rsParseTextBtn").addEventListener("click", handleTextScan);
    container.querySelector("#rsResetBtn").addEventListener("click", resetScanner);

    container.querySelectorAll("#rsTypeToggle button").forEach((btn) => {
      btn.addEventListener("click", () => setRsTipe(btn.dataset.rsTipe));
    });

    container.querySelectorAll("[data-rs-mode]").forEach((btn) => {
      btn.addEventListener("click", () => setSplitMode(btn.dataset.rsMode === "split"));
    });

    const splitItemsEl = container.querySelector("#rsSplitItems");
    splitItemsEl.addEventListener("click", (e) => {
      const typeBtn = e.target.closest("[data-rs-item-tipe]");
      if (typeBtn) {
        const row = typeBtn.closest(".rs-item-row");
        const tipe = typeBtn.dataset.rsItemTipe;
        row.dataset.tipe = tipe;
        row.querySelectorAll("[data-rs-item-tipe]").forEach((b) => {
          b.classList.remove("active", "in", "out");
        });
        typeBtn.classList.add("active", tipe === "Masuk" ? "in" : "out");
        updateSplitSummary();
      }
    });
    splitItemsEl.addEventListener("input", updateSplitSummary);
    splitItemsEl.addEventListener("change", updateSplitSummary);

    const dropzone = container.querySelector("#rsDropzone");
    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("drag-over");
    });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("drag-over"));
    dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("drag-over");
      if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
    });

    container.querySelector("#rsSaveBtn").addEventListener("click", async () => {
      const btn = container.querySelector("#rsSaveBtn");
      btn.disabled = true;
      btn.textContent = "Menyimpan…";

      try {
        if (!splitMode) {
          const jumlah = Number(container.querySelector("#rsTotal").value);
          const keterangan = container.querySelector("#rsKeterangan").value.trim();
          const tanggal = container.querySelector("#rsTanggal").value || todayStr();
          const kategori = container.querySelector("#rsKategori").value || "Lainnya";
          const dompet = container.querySelector("#rsDompet").value || "Belum Ditentukan";
          const tipe = container.querySelector("#rsTypeToggle").dataset.tipe || "Keluar";

          if (!jumlah || jumlah <= 0 || !keterangan) {
            showToast("Isi nominal dan catatan yang valid", true);
            return;
          }

          await Api.createTransaction({ tipe, jumlah, tanggal, keterangan, kategori, dompet });
          setLastWallet(dompet);
          showToast("Transaksi tersimpan");
        } else {
          const dompet = container.querySelector("#rsSplitDompet").value || "Belum Ditentukan";
          const merchantPrefix = (!lastScanResult?.isStatement && lastScanResult?.merchant)
            ? `${lastScanResult.merchant} — `
            : "";
          const items = [];

          container.querySelectorAll("#rsSplitItems .rs-item-row").forEach((row, idx) => {
            const checked = row.querySelector(`[data-rs-check="${idx}"]`)?.checked;
            if (!checked) return;
            const nama = row.querySelector(`[data-rs-nama="${idx}"]`).value.trim();
            const jumlah = Number(row.querySelector(`[data-rs-jumlah="${idx}"]`).value);
            const kategori = row.querySelector(`[data-rs-kat="${idx}"]`).value || "Lainnya";
            const tanggal = row.querySelector(`[data-rs-tgl="${idx}"]`).value || todayStr();
            const tipe = row.dataset.tipe || "Keluar";
            if (nama && jumlah > 0) {
              items.push({
                tipe,
                jumlah,
                tanggal,
                dompet,
                kategori,
                keterangan: (merchantPrefix + nama).slice(0, 200)
              });
            }
          });

          if (!items.length) {
            showToast("Pilih minimal 1 item dengan nominal valid", true);
            return;
          }
          await Api.createBatchTransactions(items);
          setLastWallet(dompet);
          showToast(`${items.length} transaksi tersimpan ke ${dompet}`);
        }

        resetScanner();
        if (typeof onSaved === "function") await onSaved();
      } catch (err) {
        showToast(err.message || "Gagal menyimpan transaksi", true);
      } finally {
        btn.disabled = false;
        updateSplitSummary();
      }
    });

    return {
      handlePastedFile: (file) => handleFiles([file]),
      refreshWallets: () => populateWallets(lastScanResult?.dompet || "")
    };
  }

  return { renderInto };
})();
