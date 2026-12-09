(function () {
  'use strict';
  const E = window.PayoutZeroEngine;
  const X = window.PayoutZeroXLSX;
  const S = window.PayoutZeroSamples;

  const CHANNEL_META = {
    etsy: {
      bundleIdx: 0,
      color: '#d71e1e',
      title: 'Etsy Monthly Statement',
      heroDetail: 'Etsy statements mix 6.5% transaction fees, shipping labels, Etsy Ads, and 12% Offsite Ads inside one CSV. PayoutZero routes every line into integer-cent QBO and Xero accounts.',
      cols: 'Date, Type, Title, Info, Currency, Amount, Fees & Taxes, Net',
      map: ['Sales · Xero 200', 'Fees · Xero 404', 'Labels · Xero 405', 'Offsite Ads · Xero 400']
    },
    shopify: {
      bundleIdx: 1,
      color: '#0c7866',
      title: 'Shopify Payout Transactions',
      heroDetail: 'Shopify bundles Visa, Mastercard, and Amex charges with refunds and chargeback adjustments into a lump-sum payout. PayoutZero reconciles PO-88201 and PO-87910 to $0.00.',
      cols: 'Transaction Date, Type, Order, Payout Date, Amount, Fee, Net, Payout ID',
      map: ['Charges · Xero 200', 'Card Fees · Xero 404', 'Refunds · Xero 210', 'Clearing · Xero 1200']
    },
    amazon: {
      bundleIdx: 2,
      color: '#ffe927',
      title: 'Amazon Date Range CSV',
      heroDetail: 'Amazon prepends a 7-line informational preamble above row 8. PayoutZero skips all 7 lines, nets Marketplace Facilitator sales tax, and separates referral fees, FBA fees, and Sponsored Ads.',
      cols: 'Row 8: date/time, settlement id, type, product sales, selling fees, fba fees, total',
      map: ['Product · Xero 200', 'FBA Fees · Xero 405', 'PPC Ads · Xero 400', 'Facilitator Tax · 821']
    },
    stripe: {
      bundleIdx: 3,
      color: '#1e4bd7',
      title: 'Stripe Balance Activity',
      heroDetail: 'Stripe exports lowercase currency codes and nets 2.9% + $0.30 card processing fees before payouts hit your bank. PayoutZero restores gross 1099-K sales and separates every Stripe fee.',
      cols: 'id, Type, Created (UTC), Currency, Amount, Fee, Net, Reporting Category',
      map: ['Charges · Xero 200', 'Stripe Fees · Xero 404', 'Refunds · Xero 210', 'Bank Payout · Xero 090']
    }
  };

  const state = {
    files: [],
    result: null,
    taxRate: 0.25,
    isPro: localStorage.getItem('pz_pro_unlocked') === '1',
    accounts: loadAccounts(),
    liveChannel: 'etsy'
  };

  function loadAccounts() {
    try {
      const saved = JSON.parse(localStorage.getItem('pz_accounts') || 'null');
      if (saved && typeof saved === 'object') return Object.assign({}, E.DEFAULT_ACCOUNTS, saved);
    } catch (_) {}
    return JSON.parse(JSON.stringify(E.DEFAULT_ACCOUNTS));
  }

  function updateProUI() {
    const planBadge = document.getElementById('planBadge');
    const openBtn = document.getElementById('openLicenseBtn');
    if (planBadge) planBadge.textContent = state.isPro ? 'Pro active' : 'Free tier';
    if (openBtn) openBtn.textContent = state.isPro ? 'Pro Active' : 'Activate Pro ($19)';
    const qboTag = document.getElementById('qboTag');
    const xeroTag = document.getElementById('xeroTag');
    const xlsxTag = document.getElementById('xlsxTag');
    const pdfTag = document.getElementById('pdfTag');
    if (qboTag) qboTag.textContent = state.isPro ? 'Unlimited' : '1 Period Free';
    if (xeroTag) xeroTag.textContent = state.isPro ? 'Unlimited' : '1 Period Free';
    if (xlsxTag) xlsxTag.textContent = state.isPro ? 'Enabled' : 'Pro';
    if (pdfTag) pdfTag.textContent = state.isPro ? 'Enabled' : 'Pro';
  }

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderCOA() {
    const grid = document.getElementById('coaGrid');
    if (!grid) return;
    grid.innerHTML = '';
    Object.keys(E.DEFAULT_ACCOUNTS).forEach((key) => {
      const item = state.accounts[key] || E.DEFAULT_ACCOUNTS[key];
      const div = document.createElement('div');
      div.className = 'coa-row';
      div.innerHTML =
        `<label>${item.label}</label>` +
        `<div class="coa-inputs">` +
        `<input type="text" data-coa-qbo="${key}" value="${item.qbo}" placeholder="QBO Account Name" />` +
        `<input type="text" class="num-tab" data-coa-xero="${key}" value="${item.xero}" placeholder="Xero Code" />` +
        `</div>`;
      grid.appendChild(div);
    });
  }

  function runAnalysis() {
    const filesBar = document.getElementById('filesBar');
    const resultsSection = document.getElementById('resultsSection');
    if (!state.files.length) {
      if (filesBar) filesBar.classList.add('hidden');
      if (resultsSection) resultsSection.classList.add('hidden');
      return;
    }
    state.result = E.analyzeFiles(state.files, {
      marginalTaxRate: state.taxRate,
      accounts: state.accounts
    });
    renderResults();
  }

  function renderResults() {
    const res = state.result;
    const cur = res.primaryCurrency;

    const chips = document.getElementById('fileChips');
    chips.innerHTML = '';
    res.filesReport.forEach((f) => {
      const span = document.createElement('span');
      span.className = 'chip';
      span.innerHTML = `<span class="plat">${f.platform}</span><span>${f.name}</span><span>(${f.rowsParsed} rows)</span>`;
      chips.appendChild(span);
    });
    document.getElementById('filesBar').classList.remove('hidden');
    document.getElementById('resultsSection').classList.remove('hidden');

    document.getElementById('reconcileTitle').textContent = res.totals.allReconciled
      ? '100% MATHEMATICALLY RECONCILED ($0.00 DIFF)'
      : 'REVIEW FLAGGED PERIODS';
    document.getElementById('reconcileSub').textContent =
      `${res.journals.length} balanced journal entries across ${res.totals.rowCount} rows, computed locally in RAM`;

    document.getElementById('kpiGross').textContent = E.formatMoney(res.tax1099K.grossReported, cur);
    document.getElementById('kpiDeduct').textContent = E.formatMoney(res.tax1099K.totalDeductions, cur);
    document.getElementById('kpiNet').textContent = E.formatMoney(res.tax1099K.taxableNetIncome, cur);
    document.getElementById('kpiBankMatch').textContent = `Bank payouts detected: ${E.formatMoney(res.totals.bankDeposits, cur)}`;
    document.getElementById('kpiShield').textContent = E.formatMoney(res.tax1099K.estimatedTaxShield, cur);

    const jTbody = document.getElementById('journalsTbody');
    jTbody.innerHTML = '';
    res.journals.forEach((j) => {
      const hdr = document.createElement('tr');
      hdr.className = 'journal-group';
      hdr.innerHTML = `<td colspan="4">${j.narration} (${j.journalNo})</td>` +
        `<td class="num">${E.formatMoney(j.totalDebits, j.currency)}</td>` +
        `<td class="num">${E.formatMoney(j.totalCredits, j.currency)} <span class="status-ok" style="margin-left:6px;">Balanced</span></td>`;
      jTbody.appendChild(hdr);

      j.lines.forEach((l) => {
        const tr = document.createElement('tr');
        tr.innerHTML =
          `<td>${l.journalNo}</td>` +
          `<td>${l.journalDate}</td>` +
          `<td>${l.accountName} [${l.accountCode}]</td>` +
          `<td>${l.description}</td>` +
          `<td class="num">${l.debitCents ? E.formatMoney(l.debitCents, l.currency) : ''}</td>` +
          `<td class="num">${l.creditCents ? E.formatMoney(l.creditCents, l.currency) : ''}</td>`;
        jTbody.appendChild(tr);
      });
    });

    const mTbody = document.getElementById('monthlyTbody');
    mTbody.innerHTML = '';
    res.journals.forEach((j) => {
      const b = res.buckets.find((x) => x.platform === j.platform && x.period === j.period && x.currency === j.currency);
      const tr = document.createElement('tr');
      tr.innerHTML =
        `<td>${j.period}</td>` +
        `<td style="text-transform:capitalize;font-weight:700;">${j.platform}</td>` +
        `<td class="num">${E.formatMoney(b.grossSales, j.currency)}</td>` +
        `<td class="num">${E.formatMoney(-b.refunds, j.currency)}</td>` +
        `<td class="num">${E.formatMoney(-b.platformFees, j.currency)}</td>` +
        `<td class="num">${E.formatMoney(-b.fulfillmentFees, j.currency)}</td>` +
        `<td class="num">${E.formatMoney(-b.marketingAds, j.currency)}</td>` +
        `<td class="num" style="font-weight:700;">${E.formatMoney(j.netActivity, j.currency)}</td>` +
        `<td class="num">${E.formatMoney(j.bankDeposits, j.currency)}</td>` +
        `<td><span class="status-ok">${j.isReconciled ? '0.00 diff' : 'Check'}</span></td>`;
      mTbody.appendChild(tr);
    });
  }

  /* ============================================================
     LIVE SHOWCASE SPLIT (INPUT HALF -> OUTPUT HALF)
     ============================================================ */
  const liveEditor = document.getElementById('liveCsvEditor');
  const liveTitle = document.getElementById('liveJournalTitle');
  const liveStatus = document.getElementById('liveJournalStatus');
  const liveBody = document.getElementById('liveJournalBody');
  const liveSummary = document.getElementById('liveJournalSummary');

  function getSampleSnippet(channel) {
    const meta = CHANNEL_META[channel] || CHANNEL_META.etsy;
    const item = S.SAMPLE_BUNDLE[meta.bundleIdx];
    const lines = item.content.split('\n');
    // Keep full Amazon preamble + orders, or concise editable slice for fast visual scan
    if (channel === 'amazon') return lines.join('\n');
    if (channel === 'etsy') return lines.slice(0, 12).join('\n');
    return lines.join('\n');
  }

  function updateLiveShowcase() {
    if (!liveEditor || !liveBody) return;
    const raw = liveEditor.value.trim();
    if (!raw) {
      liveTitle.textContent = 'Paste any CSV rows on the left';
      liveStatus.textContent = 'Waiting';
      liveBody.innerHTML = '<tr><td colspan="3">No transaction rows detected yet.</td></tr>';
      liveSummary.textContent = 'Debits $0.00, Credits $0.00';
      return;
    }
    const meta = CHANNEL_META[state.liveChannel] || CHANNEL_META.etsy;
    const sampleName = S.SAMPLE_BUNDLE[meta.bundleIdx].name;
    const res = E.analyzeFiles([{ name: sampleName, content: raw }], {
      marginalTaxRate: state.taxRate,
      accounts: state.accounts
    });
    const rep = res.filesReport[0];
    const journal = res.journals[0];
    if (!journal) {
      liveTitle.textContent = `Detected ${rep ? rep.platform.toUpperCase() : 'CSV'} (${rep ? rep.rowsParsed : 0} rows)`;
      liveStatus.textContent = 'Check CSV';
      liveBody.innerHTML = '<tr><td colspan="3">Keep the header line intact so PayoutZero can match columns.</td></tr>';
      liveSummary.textContent = 'No balanced period parsed yet.';
      return;
    }
    liveTitle.textContent = `${journal.platform.toUpperCase()} · ${journal.period} · Header row ${rep.headerRow}`;
    liveStatus.textContent = journal.isReconciled ? '$0.00 DIFF' : 'CHECK DIFF';
    liveBody.innerHTML = '';
    journal.lines.forEach((l) => {
      const tr = document.createElement('tr');
      tr.innerHTML =
        `<td>${l.accountName} [${l.accountCode}]</td>` +
        `<td class="num">${l.debitCents ? E.formatMoney(l.debitCents, l.currency) : ''}</td>` +
        `<td class="num">${l.creditCents ? E.formatMoney(l.creditCents, l.currency) : ''}</td>`;
      liveBody.appendChild(tr);
    });
    liveSummary.textContent =
      `Debits ${E.formatMoney(journal.totalDebits, journal.currency)} · Credits ${E.formatMoney(journal.totalCredits, journal.currency)} · Tax shield ${E.formatMoney(res.tax1099K.estimatedTaxShield, journal.currency)}`;
  }

  function setLiveChannel(channel) {
    state.liveChannel = channel;
    document.querySelectorAll('[data-live-channel]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-live-channel') === channel);
    });
    if (liveEditor) {
      liveEditor.value = getSampleSnippet(channel);
      updateLiveShowcase();
    }
  }

  document.querySelectorAll('[data-live-channel]').forEach((btn) => {
    btn.addEventListener('click', () => setLiveChannel(btn.getAttribute('data-live-channel')));
  });
  if (liveEditor) {
    liveEditor.addEventListener('input', updateLiveShowcase);
  }

  const sendLiveBtn = document.getElementById('sendLiveToWorkbenchBtn');
  if (sendLiveBtn) {
    sendLiveBtn.addEventListener('click', () => {
      const meta = CHANNEL_META[state.liveChannel] || CHANNEL_META.etsy;
      const sampleName = S.SAMPLE_BUNDLE[meta.bundleIdx].name;
      state.files = [{ name: sampleName, content: liveEditor.value }];
      runAnalysis();
      document.getElementById('workbench').scrollIntoView({ behavior: 'smooth' });
    });
  }

  /* ============================================================
     HERO TABBED FOLDER STACK INTERACTIONS
     ============================================================ */
  const heroDetailEl = document.getElementById('heroFolderDetail');
  document.querySelectorAll('[data-folder-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ch = btn.getAttribute('data-folder-btn');
      const meta = CHANNEL_META[ch];
      document.querySelectorAll('[data-folder]').forEach((band) => {
        band.classList.toggle('is-selected', band.getAttribute('data-folder') === ch);
      });
      document.querySelectorAll('[data-folder-btn]').forEach((b) => {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      if (meta && heroDetailEl) {
        heroDetailEl.textContent = meta.heroDetail;
      }
      setLiveChannel(ch);
    });
  });

  const frontFolderTab = document.getElementById('frontFolderTab');
  if (frontFolderTab) {
    frontFolderTab.addEventListener('click', () => {
      document.getElementById('workbench').scrollIntoView({ behavior: 'smooth' });
    });
  }

  /* ============================================================
     SIGNATURE MOTION: INDEX WITH PREVIEW ANCHORED TO ROW
     ============================================================ */
  (() => {
    const root = document.querySelector('.channel-index');
    const frame = document.getElementById('indexPreviewFrame');
    const pBar = document.getElementById('previewBar');
    const pTitle = document.getElementById('previewTitle');
    const pCols = document.getElementById('previewCols');
    const pMap = document.getElementById('previewMap');
    if (!root || !frame) return;

    const fine = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 960px)');
    const show = (row) => {
      const ch = row.getAttribute('data-index-channel');
      const meta = CHANNEL_META[ch];
      if (!meta || !fine.matches) return;
      if (pBar) pBar.style.backgroundColor = meta.color;
      pTitle.textContent = meta.title;
      pCols.textContent = meta.cols;
      pMap.innerHTML = meta.map.map((line) => `<div>${line}</div>`).join('');
      const y = row.offsetTop + row.offsetHeight / 2 - frame.offsetHeight / 2;
      const max = Math.max(0, root.offsetHeight - frame.offsetHeight);
      frame.style.transform = `translateY(${Math.min(max, Math.max(0, y))}px)`;
      frame.classList.add('is-open');
    };

    const rows = [...root.querySelectorAll('.index__row')];
    rows.forEach((row) => {
      row.addEventListener('pointerenter', () => show(row));
      row.addEventListener('focus', () => show(row));
      row.addEventListener('click', () => {
        const ch = row.getAttribute('data-index-channel');
        const meta = CHANNEL_META[ch];
        if (!meta) return;
        const item = S.SAMPLE_BUNDLE[meta.bundleIdx];
        state.files = [{ name: item.name, content: item.content }];
        runAnalysis();
        document.getElementById('resultsSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    if (rows[0] && fine.matches) {
      requestAnimationFrame(() => show(rows[0]));
    }
  })();

  /* ============================================================
     WORKBENCH FILE INPUT, SAMPLE LOADER, TABS, EXPORTS, MODAL
     ============================================================ */
  async function handleFileList(fileList) {
    const loaded = [];
    for (const f of Array.from(fileList)) {
      const text = await f.text();
      loaded.push({ name: f.name, content: text });
    }
    state.files = state.files.concat(loaded);
    runAnalysis();
  }

  function loadAllSamplesAndScroll() {
    state.files = S.SAMPLE_BUNDLE.map((x) => ({ name: x.name, content: x.content }));
    runAnalysis();
    const target = document.getElementById('resultsSection') || document.getElementById('workbench');
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('fileInput');

  document.getElementById('pickFilesBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
  });
  document.getElementById('heroPickBtn').addEventListener('click', () => {
    document.getElementById('workbench').scrollIntoView({ behavior: 'smooth' });
    fileInput.click();
  });
  document.getElementById('heroSampleBtn').addEventListener('click', loadAllSamplesAndScroll);
  document.getElementById('loadSampleBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    state.files = S.SAMPLE_BUNDLE.map((x) => ({ name: x.name, content: x.content }));
    runAnalysis();
  });

  const ctaFreeBtn = document.getElementById('ctaFreeBtn');
  if (ctaFreeBtn) ctaFreeBtn.addEventListener('click', loadAllSamplesAndScroll);

  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });
  dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer.files.length) handleFileList(e.dataTransfer.files);
  });
  fileInput.addEventListener('change', () => {
    if (fileInput.files.length) handleFileList(fileInput.files);
    fileInput.value = '';
  });

  document.getElementById('clearBtn').addEventListener('click', () => {
    state.files = [];
    state.result = null;
    runAnalysis();
  });

  document.getElementById('taxRateSlider').addEventListener('input', (e) => {
    const pct = Number(e.target.value);
    document.getElementById('taxRateVal').textContent = `${pct}%`;
    state.taxRate = pct / 100;
    if (state.files.length) runAnalysis();
    updateLiveShowcase();
  });

  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      const id = btn.getAttribute('data-tab');
      ['journals', 'monthly', 'coa'].forEach((t) => {
        document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== id);
      });
    });
  });

  document.getElementById('saveCoaBtn').addEventListener('click', () => {
    Object.keys(E.DEFAULT_ACCOUNTS).forEach((k) => {
      const q = document.querySelector(`[data-coa-qbo="${k}"]`).value.trim();
      const x = document.querySelector(`[data-coa-xero="${k}"]`).value.trim();
      state.accounts[k] = {
        label: E.DEFAULT_ACCOUNTS[k].label,
        qbo: q || E.DEFAULT_ACCOUNTS[k].qbo,
        xero: x || E.DEFAULT_ACCOUNTS[k].xero
      };
    });
    localStorage.setItem('pz_accounts', JSON.stringify(state.accounts));
    if (state.files.length) runAnalysis();
    updateLiveShowcase();
  });

  document.getElementById('resetCoaBtn').addEventListener('click', () => {
    state.accounts = JSON.parse(JSON.stringify(E.DEFAULT_ACCOUNTS));
    localStorage.removeItem('pz_accounts');
    renderCOA();
    if (state.files.length) runAnalysis();
    updateLiveShowcase();
  });

  const modalEl = document.getElementById('licenseModal');
  function openModal() {
    document.getElementById('licenseMsg').textContent = '';
    modalEl.classList.remove('hidden');
    document.getElementById('licenseInput').focus();
  }
  function closeModal() {
    modalEl.classList.add('hidden');
  }

  document.getElementById('openLicenseBtn').addEventListener('click', openModal);
  document.getElementById('ctaProBtn').addEventListener('click', openModal);
  document.getElementById('ctaAgencyBtn').addEventListener('click', openModal);
  document.getElementById('closeModalBtn').addEventListener('click', closeModal);
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modalEl.classList.contains('hidden')) closeModal();
  });

  document.getElementById('activateKeyBtn').addEventListener('click', () => {
    const val = document.getElementById('licenseInput').value.trim().toUpperCase();
    const msg = document.getElementById('licenseMsg');
    if (/^PZ-(PRO|CPA)-[A-Z0-9-]{12,64}$/.test(val)) {
      state.isPro = true;
      localStorage.setItem('pz_pro_unlocked', '1');
      updateProUI();
      msg.style.color = '#ffe927';
      msg.textContent = 'Pro license activated locally. Unlimited batch exports enabled.';
      setTimeout(closeModal, 800);
    } else {
      msg.style.color = '#ff8a8a';
      msg.textContent = 'Enter a valid Polar.sh license key starting with PZ-PRO- or PZ-CPA-.';
    }
  });

  document.getElementById('exportQboBtn').addEventListener('click', () => {
    if (!state.result) return;
    const csv = E.generateQBOCsv(state.result, state.isPro ? null : 1);
    triggerDownload(state.isPro ? 'PayoutZero_QBO_AllPeriods.csv' : 'PayoutZero_QBO_1Period_Free.csv', csv, 'text/csv;charset=utf-8;');
  });

  document.getElementById('exportXeroBtn').addEventListener('click', () => {
    if (!state.result) return;
    const csv = E.generateXeroCsv(state.result, state.isPro ? null : 1);
    triggerDownload(state.isPro ? 'PayoutZero_Xero_AllPeriods.csv' : 'PayoutZero_Xero_1Period_Free.csv', csv, 'text/csv;charset=utf-8;');
  });

  document.getElementById('exportXlsxBtn').addEventListener('click', () => {
    if (!state.result) return;
    if (!state.isPro) { openModal(); return; }
    const sheets = E.buildXlsxSheets(state.result);
    const bytes = X.buildWorkbook(sheets);
    triggerDownload('PayoutZero_2026_Tax_PnL_Workbook.xlsx', bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  });

  document.getElementById('printPdfBtn').addEventListener('click', () => {
    if (!state.result) return;
    if (!state.isPro) { openModal(); return; }
    window.print();
  });

  /* ============================================================
     SCROLL REVEAL CHOREOGRAPHY (NEVER HIDDEN IF REDUCED MOTION)
     ============================================================ */
  (() => {
    const els = [...document.querySelectorAll('[data-reveal]')];
    if (!els.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('is-in'));
      return;
    }
    document.documentElement.classList.add('motion-ready');
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      }
    }, { rootMargin: '0px 0px -4% 0px', threshold: 0.01 });

    els.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.96) {
        el.classList.add('is-in');
      } else {
        io.observe(el);
      }
    });
  })();

  renderCOA();
  updateProUI();
  setLiveChannel('etsy');

  const qs = new URLSearchParams(window.location.search);
  // Pre-load 4-store Q4 sample by default so every organic visitor immediately sees live $0.00 proof & tax-rate slider (MMM-Bench 2.5x post-proof lift)
  if (qs.get('empty') !== '1') {
    state.files = S.SAMPLE_BUNDLE.map((x) => ({ name: x.name, content: x.content }));
    runAnalysis();
  }
  if (qs.get('unlocked') === '1' || qs.get('checkout_id')) {
    openModal();
    const msg = document.getElementById('licenseMsg');
    msg.style.color = '#ffe927';
    msg.textContent = 'Payment confirmed via Polar.sh! Paste the PZ-PRO- or PZ-CPA- license key from your Polar receipt email above to activate unlimited exports.';
  }
})();
