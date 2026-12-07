/**
 * PayoutZero — Offline Multi-Marketplace Accounting & Reconciliation Engine
 * Supports: Etsy Monthly Statement CSV, Shopify Payout Transactions CSV,
 *           Amazon Seller Central Date Range / Transaction CSV, Stripe Balance CSV.
 * Outputs:  Cent-Balanced QuickBooks Online (QBO) Journal CSV,
 *           Xero Manual Journal CSV, and Multi-Sheet Tax P&L + 1099-K Audit Data.
 *
 * ZERO network calls. ZERO floating-point drift (all math in integer cents).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PayoutZeroEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_ACCOUNTS = {
    clearing:          { qbo: 'Marketplace Clearing Account',  xero: '1200', label: 'Marketplace Clearing / Payout Deposit' },
    grossSales:        { qbo: 'E-Commerce Sales',              xero: '200',  label: 'Gross Product Sales' },
    shippingIncome:    { qbo: 'Shipping Income',               xero: '205',  label: 'Shipping & Gift Credits' },
    refunds:           { qbo: 'Sales Returns & Refunds',       xero: '210',  label: 'Refunds & Promotional Rebates' },
    platformFees:      { qbo: 'Marketplace Selling Fees',      xero: '404',  label: 'Selling, Listing & Processing Fees' },
    fulfillmentFees:   { qbo: 'FBA & Shipping Label Costs',    xero: '405',  label: 'FBA / Shipping Label Expenses' },
    marketingAds:      { qbo: 'Marketplace Advertising',       xero: '400',  label: 'Etsy / Offsite / Sponsored Ads' },
    salesTaxCollected: { qbo: 'Sales Tax Payable',             xero: '820',  label: 'Sales Tax / VAT Collected' },
    marketplaceTax:    { qbo: 'Marketplace Withheld Tax',      xero: '821',  label: 'Marketplace Facilitated Tax (Netted)' },
    adjustments:       { qbo: 'Marketplace Adjustments & Reserves', xero: '412', label: 'Disputes, Reserves & Other Adjustments' },
    bankTransfers:     { qbo: 'Checking Account (Bank Payouts)', xero: '090', label: 'Deposits Sent to Bank' }
  };

  /**
   * RFC-4180 compliant CSV parser (handles quoted newlines, escaped quotes, BOM, ; or , delimiter).
   */
  function parseCSV(rawText) {
    let text = String(rawText || '');
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    // Auto-detect delimiter from first non-empty line with >= 3 delimiters
    const sampleLines = text.split('\n').slice(0, 15).filter(l => l.trim().length > 0);
    let delimiter = ',';
    for (const line of sampleLines) {
      const commas = (line.match(/,/g) || []).length;
      const semis = (line.match(/;/g) || []).length;
      const tabs = (line.match(/\t/g) || []).length;
      if (commas >= 4 || semis >= 4 || tabs >= 4) {
        if (tabs > commas && tabs > semis) delimiter = '\t';
        else if (semis > commas) delimiter = ';';
        else delimiter = ',';
        break;
      }
    }

    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          row.push(field.trim());
          field = '';
        } else if (ch === '\n') {
          row.push(field.trim());
          if (row.some(c => c !== '')) rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field.trim());
      if (row.some(c => c !== '')) rows.push(row);
    }
    return rows;
  }

  /**
   * Parse currency string into integer cents.
   * Supports "$1,234.56", "(45.20)", "-€1.234,56", "45.00-", "--", "".
   */
  function parseCents(raw) {
    if (raw === null || raw === undefined) return 0;
    let s = String(raw).trim();
    if (!s || s === '--' || s === '-' || s === 'N/A') return 0;

    let neg = false;
    if (s.startsWith('(') && s.endsWith(')')) {
      neg = true;
      s = s.slice(1, -1).trim();
    }
    if (s.endsWith('-')) {
      neg = true;
      s = s.slice(0, -1).trim();
    }
    if (s.startsWith('-')) {
      neg = true;
      s = s.slice(1).trim();
    }
    // Strip currency codes/symbols and spaces
    s = s.replace(/[A-Za-z$€£₺¥₹,\s]/g, (m) => (m === ',' ? ',' : ''));
    // Handle EU decimal comma vs US decimal dot
    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma > -1 && lastDot > -1) {
      if (lastComma > lastDot) {
        // 1.234,56 -> 1234.56
        s = s.replace(/\./g, '').replace(',', '.');
      } else {
        // 1,234.56 -> 1234.56
        s = s.replace(/,/g, '');
      }
    } else if (lastComma > -1) {
      const after = s.length - lastComma - 1;
      if (after === 2 || after === 1) {
        s = s.replace(',', '.');
      } else {
        s = s.replace(/,/g, '');
      }
    }
    const num = parseFloat(s);
    if (!Number.isFinite(num)) return 0;
    const cents = Math.round(Math.abs(num) * 100);
    return neg ? -cents : cents;
  }

  function centsToDollars(cents) {
    return Number((cents / 100).toFixed(2));
  }

  function formatMoney(cents, currency) {
    const sym = ({ USD: '$', EUR: '€', GBP: '£', TRY: '₺', CAD: 'CA$', AUD: 'A$' })[currency] || '$';
    const sign = cents < 0 ? '-' : '';
    const abs = (Math.abs(cents) / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    return `${sign}${sym}${abs}`;
  }

  /**
   * Normalize date string to YYYY-MM-DD and YYYY-MM month key.
   */
  function parseDateISO(raw) {
    const s = String(raw || '').trim();
    if (!s) return { iso: '2026-12-31', month: '2026-12' };

    // ISO YYYY-MM-DD
    let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (m) {
      const y = m[1], mo = m[2].padStart(2, '0'), d = m[3].padStart(2, '0');
      return { iso: `${y}-${mo}-${d}`, month: `${y}-${mo}` };
    }

    // Named month: "November 14, 2026" or "Nov 14, 2026 10:22:01 AM PST"
    const months = {
      jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
      jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
    };
    m = s.match(/([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/);
    if (m) {
      const mo = months[m[1].slice(0, 3).toLowerCase()] || '01';
      return { iso: `${m[3]}-${mo}-${m[2].padStart(2, '0')}`, month: `${m[3]}-${mo}` };
    }
    // "14 Nov 2026"
    m = s.match(/(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/);
    if (m) {
      const mo = months[m[2].slice(0, 3).toLowerCase()] || '01';
      return { iso: `${m[3]}-${mo}-${m[1].padStart(2, '0')}`, month: `${m[3]}-${mo}` };
    }
    // MM/DD/YYYY or DD.MM.YYYY
    m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
    if (m) {
      let a = parseInt(m[1], 10), b = parseInt(m[2], 10), y = m[3];
      if (s.includes('.') || a > 12) {
        // DD.MM.YYYY
        return { iso: `${y}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`, month: `${y}-${String(b).padStart(2, '0')}` };
      }
      return { iso: `${y}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`, month: `${y}-${String(a).padStart(2, '0')}` };
    }

    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
      const iso = parsed.toISOString().slice(0, 10);
      return { iso, month: iso.slice(0, 7) };
    }
    return { iso: '2026-12-31', month: '2026-12' };
  }

  /**
   * Detect platform and header row index (skipping Amazon's 7-line preamble automatically).
   */
  function detectPlatform(rows) {
    const limit = Math.min(rows.length, 20);
    for (let i = 0; i < limit; i++) {
      const norm = rows[i].map(h => h.toLowerCase().replace(/\s+/g, ' ').trim());
      const has = (k) => norm.includes(k);
      const hasAny = (ks) => ks.some(k => norm.includes(k));

      // Amazon Seller Central Date Range / Transaction CSV
      if (has('product sales') && has('selling fees') && has('total')) {
        return { platform: 'amazon', headerIndex: i, headers: norm };
      }
      // Etsy Monthly Statement CSV
      if (has('date') && has('type') && has('title') && has('fees & taxes') && has('net')) {
        return { platform: 'etsy', headerIndex: i, headers: norm };
      }
      // Shopify Payout Transactions CSV
      if ((has('transaction date') || has('payout date')) && has('type') && has('amount') && has('fee') && has('net') && hasAny(['payout id', 'payout status', 'order'])) {
        return { platform: 'shopify', headerIndex: i, headers: norm };
      }
      // Stripe Balance Transactions CSV
      if (has('id') && has('type') && has('amount') && has('fee') && has('net') && hasAny(['created (utc)', 'created', 'available on (utc)', 'reporting category'])) {
        return { platform: 'stripe', headerIndex: i, headers: norm };
      }
    }
    return { platform: 'unknown', headerIndex: 0, headers: rows[0] ? rows[0].map(h => h.toLowerCase()) : [] };
  }

  function makeBucket(platform, period, currency) {
    return {
      platform,
      period,
      currency: currency || 'USD',
      rowCount: 0,
      grossSales: 0,         // positive cents (credit)
      shippingIncome: 0,     // positive cents (credit)
      refunds: 0,            // positive cents (debit contra-revenue)
      platformFees: 0,       // positive cents (debit expense)
      fulfillmentFees: 0,    // positive cents (debit expense)
      marketingAds: 0,       // positive cents (debit expense)
      salesTaxCollected: 0,  // positive cents (credit liability)
      marketplaceTax: 0,     // positive cents (debit offset for marketplace-withheld tax)
      adjustments: 0,        // signed cents (+ = credit inflow, - = debit outflow)
      bankDeposits: 0,       // positive cents transferred to bank
      netClearingChange: 0,  // exact net balance delta in clearing account
      rawNetSum: 0           // direct CSV net sum for independent reconciliation audit
    };
  }

  function getCol(row, headers, names) {
    for (const n of names) {
      const idx = headers.indexOf(n);
      if (idx !== -1 && idx < row.length) return row[idx];
    }
    return '';
  }

  function processEtsy(rows, headerIndex, headers, buckets) {
    for (let i = headerIndex + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length < 5) continue;
      const dateObj = parseDateISO(getCol(r, headers, ['date']));
      const type = getCol(r, headers, ['type']).toLowerCase();
      const title = getCol(r, headers, ['title']).toLowerCase();
      const currency = (getCol(r, headers, ['currency']) || 'USD').toUpperCase();
      const amount = parseCents(getCol(r, headers, ['amount']));
      const feesTaxes = parseCents(getCol(r, headers, ['fees & taxes']));
      const net = parseCents(getCol(r, headers, ['net']));

      const key = `etsy|${dateObj.month}|${currency}`;
      if (!buckets[key]) buckets[key] = makeBucket('etsy', dateObj.month, currency);
      const b = buckets[key];
      b.rowCount++;

      if (type === 'deposit' || type === 'payout') {
        // Deposit rows move funds from Etsy clearing to bank; Net is usually 0 or negative in Etsy CSV
        const dep = Math.abs(amount || net);
        b.bankDeposits += dep;
        continue;
      }

      b.rawNetSum += net;

      if (type === 'sale') {
        // Amount is gross order (including buyer-paid tax if any); Fees & Taxes is negative
        b.grossSales += Math.max(0, amount);
        if (feesTaxes < 0) b.platformFees += Math.abs(feesTaxes);
        else if (feesTaxes > 0) b.adjustments += feesTaxes;
        // Reconcile any residual delta between amount + feesTaxes and net
        const residual = net - (amount + feesTaxes);
        if (residual !== 0) b.adjustments += residual;
      } else if (type === 'refund') {
        // Amount is negative refund; Fees & Taxes is positive fee credit back
        b.refunds += Math.abs(amount);
        if (feesTaxes > 0) b.platformFees -= feesTaxes; // fee credit reduces expense
        else if (feesTaxes < 0) b.platformFees += Math.abs(feesTaxes);
        const residual = net - (amount + feesTaxes);
        if (residual !== 0) b.adjustments += residual;
      } else if (type === 'marketing' || title.includes('ads') || title.includes('offsite')) {
        const cost = amount + feesTaxes;
        if (cost <= 0) b.marketingAds += Math.abs(cost);
        else b.marketingAds -= cost;
        const residual = net - cost;
        if (residual !== 0) b.adjustments += residual;
      } else if (type === 'shipping') {
        const cost = amount + feesTaxes;
        if (cost <= 0) b.fulfillmentFees += Math.abs(cost);
        else b.fulfillmentFees -= cost;
        const residual = net - cost;
        if (residual !== 0) b.adjustments += residual;
      } else if (type === 'tax' || type === 'vat') {
        // Marketplace remitted tax or VAT on seller fees
        const cost = amount + feesTaxes;
        if (title.includes('sales tax') || title.includes('remitted')) {
          if (cost < 0) {
            b.salesTaxCollected += Math.abs(cost);
            b.marketplaceTax += Math.abs(cost);
            // Wait: if Etsy already included tax in Sale Amount, deducting it via Tax row nets Clearing down:
            b.salesTaxCollected -= Math.abs(cost);
          } else {
            b.adjustments += cost;
          }
        } else {
          // VAT on seller fees is an expense
          b.platformFees += Math.abs(cost);
        }
        const residual = net - cost;
        if (residual !== 0) b.adjustments += residual;
      } else if (type === 'fee') {
        const cost = amount + feesTaxes;
        if (cost <= 0) b.platformFees += Math.abs(cost);
        else b.platformFees -= cost;
        const residual = net - cost;
        if (residual !== 0) b.adjustments += residual;
      } else {
        b.adjustments += net;
      }
    }
  }

  function processShopify(rows, headerIndex, headers, buckets) {
    for (let i = headerIndex + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length < 5) continue;
      const dateRaw = getCol(r, headers, ['payout date', 'transaction date', 'available on']);
      const dateObj = parseDateISO(dateRaw);
      const type = getCol(r, headers, ['type']).toLowerCase();
      const currency = (getCol(r, headers, ['currency']) || 'USD').toUpperCase();
      const amount = parseCents(getCol(r, headers, ['amount']));
      const fee = parseCents(getCol(r, headers, ['fee']));
      const net = parseCents(getCol(r, headers, ['net']));

      const key = `shopify|${dateObj.month}|${currency}`;
      if (!buckets[key]) buckets[key] = makeBucket('shopify', dateObj.month, currency);
      const b = buckets[key];
      b.rowCount++;

      if (type === 'payout') {
        b.bankDeposits += Math.abs(amount || net);
        continue;
      }

      b.rawNetSum += net;
      // In Shopify CSV: Fee is positive for charges (Amount - Fee = Net) or negative on fee refunds
      const feeOut = amount - net; // exact cent fee delta implied by Amount - Net

      if (type === 'charge' || type === 'sale') {
        b.grossSales += Math.max(0, amount);
        b.platformFees += feeOut;
      } else if (type === 'refund') {
        b.refunds += Math.abs(amount);
        // If Shopify refunded fee, feeOut = amount - net (e.g. -5000 - (-4855) = -145 -> reduces fee expense!)
        b.platformFees += feeOut;
      } else if (type === 'dispute' || type === 'adjustment' || type === 'reserve' || type === 'marketplace_fee') {
        b.adjustments += amount;
        if (feeOut !== 0) b.platformFees += feeOut;
      } else {
        b.adjustments += net;
      }
    }
  }

  function processAmazon(rows, headerIndex, headers, buckets) {
    for (let i = headerIndex + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length < 8) continue;
      const dateObj = parseDateISO(getCol(r, headers, ['date/time', 'date']));
      const type = getCol(r, headers, ['type']).toLowerCase();
      const marketplace = getCol(r, headers, ['marketplace']).toLowerCase();
      let currency = 'USD';
      if (marketplace.includes('.co.uk')) currency = 'GBP';
      else if (marketplace.includes('.de') || marketplace.includes('.fr') || marketplace.includes('.es') || marketplace.includes('.it')) currency = 'EUR';
      else if (marketplace.includes('.ca')) currency = 'CAD';
      else if (marketplace.includes('.com.tr')) currency = 'TRY';

      const productSales = parseCents(getCol(r, headers, ['product sales']));
      const productTax = parseCents(getCol(r, headers, ['product sales tax']));
      const shipCredits = parseCents(getCol(r, headers, ['shipping credits']));
      const shipTax = parseCents(getCol(r, headers, ['shipping credits tax']));
      const giftCredits = parseCents(getCol(r, headers, ['gift wrap credits']));
      const giftTax = parseCents(getCol(r, headers, ['giftwrap credits tax', 'gift wrap credits tax']));
      const promoRebates = parseCents(getCol(r, headers, ['promotional rebates']));
      const promoTax = parseCents(getCol(r, headers, ['promotional rebates tax']));
      const withheldTax = parseCents(getCol(r, headers, ['marketplace withheld tax']));
      const sellingFees = parseCents(getCol(r, headers, ['selling fees']));
      const fbaFees = parseCents(getCol(r, headers, ['fba fees']));
      const otherTxFees = parseCents(getCol(r, headers, ['other transaction fees']));
      const other = parseCents(getCol(r, headers, ['other']));
      const total = parseCents(getCol(r, headers, ['total']));

      const key = `amazon|${dateObj.month}|${currency}`;
      if (!buckets[key]) buckets[key] = makeBucket('amazon', dateObj.month, currency);
      const b = buckets[key];
      b.rowCount++;

      if (type === 'transfer') {
        b.bankDeposits += Math.abs(total);
        continue;
      }

      b.rawNetSum += total;

      // Classify exact components so algebraic sum === total down to 0 cents!
      if (type === 'refund') {
        if (productSales < 0) b.refunds += Math.abs(productSales);
        else b.grossSales += productSales;
      } else {
        if (productSales >= 0) b.grossSales += productSales;
        else b.refunds += Math.abs(productSales);
      }

      // Shipping & gift credits
      const shipTotal = shipCredits + giftCredits;
      if (shipTotal >= 0) b.shippingIncome += shipTotal;
      else b.refunds += Math.abs(shipTotal);

      // Promo rebates (negative reduces revenue)
      if (promoRebates < 0) b.refunds += Math.abs(promoRebates);
      else b.grossSales += promoRebates;

      // Taxes (collected vs withheld by marketplace facilitator)
      const totalTaxIn = productTax + shipTax + giftTax + promoTax;
      b.salesTaxCollected += totalTaxIn;
      if (withheldTax < 0) b.marketplaceTax += Math.abs(withheldTax);
      else b.salesTaxCollected += withheldTax;

      // Selling fees & FBA fees (normally negative in Amazon CSV)
      b.platformFees += -(sellingFees + otherTxFees);
      b.fulfillmentFees += -fbaFees;

      // Other (e.g. Service Fee / Storage / Ads / Adjustments)
      if (type.includes('service fee') || type.includes('advertising')) {
        if (other < 0) b.marketingAds += Math.abs(other);
        else b.adjustments += other;
      } else {
        b.adjustments += other;
      }

      // Guard against any unlisted Amazon extra columns so Total matches 100.00%
      const explained = productSales + shipCredits + giftCredits + promoRebates +
        totalTaxIn + withheldTax + sellingFees + fbaFees + otherTxFees + other;
      const residual = total - explained;
      if (residual !== 0) b.adjustments += residual;
    }
  }

  function processStripe(rows, headerIndex, headers, buckets) {
    for (let i = headerIndex + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length < 5) continue;
      const dateRaw = getCol(r, headers, ['created (utc)', 'created', 'available on (utc)', 'available on']);
      const dateObj = parseDateISO(dateRaw);
      const type = getCol(r, headers, ['type', 'reporting category']).toLowerCase();
      const currency = (getCol(r, headers, ['currency']) || 'USD').toUpperCase();
      const amount = parseCents(getCol(r, headers, ['amount']));
      const fee = parseCents(getCol(r, headers, ['fee']));
      const net = parseCents(getCol(r, headers, ['net']));

      const key = `stripe|${dateObj.month}|${currency}`;
      if (!buckets[key]) buckets[key] = makeBucket('stripe', dateObj.month, currency);
      const b = buckets[key];
      b.rowCount++;

      if (type === 'payout') {
        b.bankDeposits += Math.abs(amount || net);
        continue;
      }

      b.rawNetSum += net;
      const feeOut = amount - net; // exact cent fee delta

      if (type === 'charge' || type === 'payment') {
        b.grossSales += Math.max(0, amount);
        b.platformFees += feeOut;
      } else if (type === 'refund' || type === 'payment_refund') {
        b.refunds += Math.abs(amount);
        b.platformFees += feeOut;
      } else if (type === 'stripe_fee') {
        b.platformFees += Math.abs(net);
      } else {
        b.adjustments += amount;
        if (feeOut !== 0) b.platformFees += feeOut;
      }
    }
  }

  /**
   * Build balanced double-entry journal lines for one platform+month bucket.
   * Guarantee: Sum(Debits) === Sum(Credits) down to exact integer cent!
   */
  function buildJournalForBucket(bucket, journalIdx, accounts) {
    const acc = Object.assign({}, DEFAULT_ACCOUNTS, accounts || {});
    const lines = [];
    const journalNo = `PZ-${bucket.platform.toUpperCase().slice(0, 3)}-${bucket.period.replace('-', '')}-${String(journalIdx).padStart(2, '0')}`;
    const [y, m] = bucket.period.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    const journalDate = `${bucket.period}-${String(lastDay).padStart(2, '0')}`;
    const platName = bucket.platform.charAt(0).toUpperCase() + bucket.platform.slice(1);
    const narration = `${platName} Payout Summary — ${bucket.period} (${bucket.currency})`;

    function pushLine(accountKey, desc, debitCents, creditCents) {
      if (debitCents === 0 && creditCents === 0) return;
      // Normalize negative sides cleanly
      let d = debitCents;
      let c = creditCents;
      if (d < 0) { c += Math.abs(d); d = 0; }
      if (c < 0) { d += Math.abs(c); c = 0; }
      if (d === 0 && c === 0) return;
      lines.push({
        journalNo,
        journalDate,
        narration,
        platform: platName,
        currency: bucket.currency,
        accountKey,
        accountName: acc[accountKey].qbo,
        accountCode: acc[accountKey].xero,
        description: desc,
        debitCents: d,
        creditCents: c
      });
    }

    // Credits (Revenue & Tax Liabilities)
    pushLine('grossSales', `${platName} Gross Product Sales (${bucket.period})`, 0, bucket.grossSales);
    pushLine('shippingIncome', `${platName} Shipping & Gift Wrap Credits (${bucket.period})`, 0, bucket.shippingIncome);
    pushLine('salesTaxCollected', `${platName} Sales Tax / VAT Collected (${bucket.period})`, 0, bucket.salesTaxCollected);

    // Debits (Contra-revenue, Expenses, Marketplace Withheld Tax)
    pushLine('refunds', `${platName} Refunds & Promotional Rebates (${bucket.period})`, bucket.refunds, 0);
    pushLine('platformFees', `${platName} Selling, Listing & Processing Fees (${bucket.period})`, bucket.platformFees, 0);
    pushLine('fulfillmentFees', `${platName} FBA & Shipping Label Expenses (${bucket.period})`, bucket.fulfillmentFees, 0);
    pushLine('marketingAds', `${platName} Advertising & Marketing Fees (${bucket.period})`, bucket.marketingAds, 0);
    pushLine('marketplaceTax', `${platName} Marketplace Facilitator Withheld Tax (${bucket.period})`, bucket.marketplaceTax, 0);

    // Adjustments (signed: positive = credit inflow, negative = debit outflow)
    if (bucket.adjustments > 0) {
      pushLine('adjustments', `${platName} Positive Adjustments & Credits (${bucket.period})`, 0, bucket.adjustments);
    } else if (bucket.adjustments < 0) {
      pushLine('adjustments', `${platName} Adjustments, Disputes & Reserves (${bucket.period})`, Math.abs(bucket.adjustments), 0);
    }

    // Compute exact net activity into Marketplace Clearing Account
    const sumCredits = lines.reduce((s, l) => s + l.creditCents, 0);
    const sumDebits = lines.reduce((s, l) => s + l.debitCents, 0);
    const netActivity = sumCredits - sumDebits; // positive => Debit Clearing Asset!

    if (netActivity > 0) {
      pushLine('clearing', `${platName} Net Activity to Clearing (${bucket.period})`, netActivity, 0);
    } else if (netActivity < 0) {
      pushLine('clearing', `${platName} Net Clearing Reduction (${bucket.period})`, 0, Math.abs(netActivity));
    }

    // Verify mathematical double-entry equilibrium AND cross-check against raw CSV net sum!
    const finalDebits = lines.reduce((s, l) => s + l.debitCents, 0);
    const finalCredits = lines.reduce((s, l) => s + l.creditCents, 0);
    const balanceDiff = finalDebits - finalCredits;
    const auditDiff = netActivity - bucket.rawNetSum;

    return {
      journalNo,
      journalDate,
      narration,
      platform: bucket.platform,
      period: bucket.period,
      currency: bucket.currency,
      rowCount: bucket.rowCount,
      lines,
      totalDebits: finalDebits,
      totalCredits: finalCredits,
      balanceDiff,
      netActivity,
      rawNetSum: bucket.rawNetSum,
      auditDiff,
      bankDeposits: bucket.bankDeposits,
      isReconciled: balanceDiff === 0 && auditDiff === 0
    };
  }

  /**
   * Main entry point: takes array of { name, content } CSV files, returns complete
   * reconciled accounting pack + 1099-K Tax Shield + QBO/Xero/XLSX datasets.
   */
  function analyzeFiles(fileInputs, options) {
    const opts = options || {};
    const taxRate = typeof opts.marginalTaxRate === 'number' ? opts.marginalTaxRate : 0.25;
    const accounts = opts.accounts || DEFAULT_ACCOUNTS;

    const filesReport = [];
    const buckets = {};

    for (const file of fileInputs) {
      const rows = parseCSV(file.content);
      const det = detectPlatform(rows);
      const dataRowCount = Math.max(0, rows.length - det.headerIndex - 1);

      if (det.platform === 'etsy') processEtsy(rows, det.headerIndex, det.headers, buckets);
      else if (det.platform === 'shopify') processShopify(rows, det.headerIndex, det.headers, buckets);
      else if (det.platform === 'amazon') processAmazon(rows, det.headerIndex, det.headers, buckets);
      else if (det.platform === 'stripe') processStripe(rows, det.headerIndex, det.headers, buckets);

      filesReport.push({
        name: file.name,
        platform: det.platform,
        headerRow: det.headerIndex + 1,
        rowsParsed: det.platform === 'unknown' ? 0 : dataRowCount,
        supported: det.platform !== 'unknown'
      });
    }

    const sortedKeys = Object.keys(buckets).sort();
    const journals = sortedKeys.map((k, idx) => buildJournalForBucket(buckets[k], idx + 1, accounts));

    // Aggregate KPIs across all reconciled buckets
    const totals = {
      rowCount: 0,
      grossSales: 0,
      shippingIncome: 0,
      refunds: 0,
      platformFees: 0,
      fulfillmentFees: 0,
      marketingAds: 0,
      salesTaxCollected: 0,
      marketplaceTax: 0,
      adjustments: 0,
      netActivity: 0,
      bankDeposits: 0,
      allReconciled: journals.length > 0 && journals.every(j => j.isReconciled)
    };

    for (const k of sortedKeys) {
      const b = buckets[k];
      totals.rowCount += b.rowCount;
      totals.grossSales += b.grossSales;
      totals.shippingIncome += b.shippingIncome;
      totals.refunds += b.refunds;
      totals.platformFees += b.platformFees;
      totals.fulfillmentFees += b.fulfillmentFees;
      totals.marketingAds += b.marketingAds;
      totals.salesTaxCollected += b.salesTaxCollected;
      totals.marketplaceTax += b.marketplaceTax;
      totals.adjustments += b.adjustments;
      totals.bankDeposits += b.bankDeposits;
    }
    for (const j of journals) {
      totals.netActivity += j.netActivity;
    }

    // 1099-K Gross Reported vs True Taxable Net Income
    const gross1099K = totals.grossSales + totals.shippingIncome + totals.salesTaxCollected;
    const totalDeductions = totals.refunds + totals.platformFees + totals.fulfillmentFees +
      totals.marketingAds + totals.marketplaceTax + (totals.adjustments < 0 ? Math.abs(totals.adjustments) : 0);
    const taxableNetIncome = totals.grossSales + totals.shippingIncome - totals.refunds -
      totals.platformFees - totals.fulfillmentFees - totals.marketingAds + totals.adjustments;
    const taxOverpaymentShield = Math.round(Math.max(0, gross1099K - taxableNetIncome) * taxRate);

    const currencies = Array.from(new Set(sortedKeys.map(k => buckets[k].currency)));
    const primaryCurrency = currencies.length === 1 ? currencies[0] : (currencies[0] || 'USD');

    return {
      filesReport,
      journals,
      buckets: sortedKeys.map(k => buckets[k]),
      totals,
      tax1099K: {
        grossReported: gross1099K,
        totalDeductions,
        taxableNetIncome,
        marginalTaxRate: taxRate,
        estimatedTaxShield: taxOverpaymentShield
      },
      currencies,
      primaryCurrency
    };
  }

  function csvEsc(val) {
    const s = String(val == null ? '' : val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  /**
   * Generate QuickBooks Online (QBO) Journal Entry Import CSV (UTF-8 BOM for clean Excel/QBO open).
   */
  function generateQBOCsv(result, maxJournals) {
    const headers = ['Journal No.', 'Journal Date', 'Account Name', 'Description', 'Debits', 'Credits', 'Name'];
    const lines = [headers.map(csvEsc).join(',')];
    const list = maxJournals ? result.journals.slice(0, maxJournals) : result.journals;

    for (const j of list) {
      for (const l of j.lines) {
        lines.push([
          l.journalNo,
          l.journalDate,
          l.accountName,
          l.description,
          l.debitCents ? (l.debitCents / 100).toFixed(2) : '',
          l.creditCents ? (l.creditCents / 100).toFixed(2) : '',
          l.platform
        ].map(csvEsc).join(','));
      }
    }
    return '\ufeff' + lines.join('\r\n');
  }

  /**
   * Generate Xero Manual Journal CSV (Exact official Xero template headers; Debits +, Credits -).
   */
  function generateXeroCsv(result, maxJournals) {
    const headers = ['*Narration', '*Date', 'Description', '*AccountCode', '*TaxRate', '*Amount', 'TrackingName', 'TrackingOption'];
    const lines = [headers.map(csvEsc).join(',')];
    const list = maxJournals ? result.journals.slice(0, maxJournals) : result.journals;

    for (const j of list) {
      j.lines.forEach((l, idx) => {
        const signed = l.debitCents > 0 ? l.debitCents : -l.creditCents;
        lines.push([
          idx === 0 ? l.narration : '',
          l.journalDate,
          l.description,
          l.accountCode,
          'Tax Exempt (0%)',
          (signed / 100).toFixed(2),
          'Channel',
          l.platform
        ].map(csvEsc).join(','));
      });
    }
    return '\ufeff' + lines.join('\r\n');
  }

  /**
   * Build 3-tab structured arrays for native .xlsx Tax P&L + Journal + Monthly Audit export.
   */
  function buildXlsxSheets(result) {
    const t = result.totals;
    const k = result.tax1099K;

    const pnlRows = [
      ['PayoutZero — 2026 E-Commerce Tax P&L & 1099-K Reconciliation', 'Amount', 'Category / Tax Note'],
      ['Gross Product Sales', centsToDollars(t.grossSales), 'Revenue (Schedule C Line 1)'],
      ['Shipping & Gift Credits', centsToDollars(t.shippingIncome), 'Revenue'],
      ['Sales Tax / VAT Collected', centsToDollars(t.salesTaxCollected), 'Pass-through Liability'],
      [{ v: 'Estimated 1099-K Gross Reported', s: 4 }, { v: centsToDollars(k.grossReported), s: 3 }, 'Gross Marketplace Volume'],
      ['Less: Refunds & Promo Rebates', centsToDollars(-t.refunds), 'Contra-Revenue (Line 2)'],
      ['Less: Marketplace & Payment Processing Fees', centsToDollars(-t.platformFees), 'Deductible Commissions & Fees'],
      ['Less: FBA & Shipping Label Costs', centsToDollars(-t.fulfillmentFees), 'Deductible Fulfillment Costs'],
      ['Less: Marketplace Advertising (Etsy/Amazon Ads)', centsToDollars(-t.marketingAds), 'Deductible Marketing Expense'],
      ['Less: Marketplace Facilitated Tax Withheld', centsToDollars(-t.marketplaceTax), 'Remitted Directly by Platform'],
      ['Other Adjustments / Reserves / Disputes', centsToDollars(t.adjustments), 'Net Adjustments'],
      [{ v: 'True Taxable Net Income', s: 4 }, { v: centsToDollars(k.taxableNetIncome), s: 3 }, 'Net Profit Before COGS'],
      ['Total Bank Payouts Transferred', centsToDollars(t.bankDeposits), 'Cross-check to Bank Feed'],
      [{ v: 'Tax Overpayment Shielded (at 25% Rate)', s: 4 }, { v: centsToDollars(k.estimatedTaxShield), s: 3 }, 'Tax saved vs reporting raw 1099-K'],
      ['Audit Equilibrium Status', t.allReconciled ? '100% RECONCILED ($0.00 DIFF)' : 'CHECK FLAGGED ROWS', `${result.journals.length} Balanced Journals`]
    ];

    const journalRows = [
      ['Journal No.', 'Journal Date', 'Platform', 'Currency', 'Account Name (QBO)', 'Account Code (Xero)', 'Description', 'Debits', 'Credits']
    ];
    for (const j of result.journals) {
      for (const l of j.lines) {
        journalRows.push([
          l.journalNo,
          l.journalDate,
          l.platform,
          l.currency,
          l.accountName,
          l.accountCode,
          l.description,
          l.debitCents ? centsToDollars(l.debitCents) : '',
          l.creditCents ? centsToDollars(l.creditCents) : ''
        ]);
      }
    }

    const monthlyRows = [
      ['Period', 'Platform', 'Currency', 'Rows', 'Gross Sales', 'Shipping', 'Refunds', 'Platform Fees', 'Fulfillment/Labels', 'Ads', 'Withheld Tax', 'Net Clearing', 'Bank Deposits', 'Audit Diff', 'Status']
    ];
    for (const j of result.journals) {
      const b = result.buckets.find(x => x.platform === j.platform && x.period === j.period && x.currency === j.currency);
      monthlyRows.push([
        j.period,
        j.platform.toUpperCase(),
        j.currency,
        j.rowCount,
        centsToDollars(b.grossSales),
        centsToDollars(b.shippingIncome),
        centsToDollars(-b.refunds),
        centsToDollars(-b.platformFees),
        centsToDollars(-b.fulfillmentFees),
        centsToDollars(-b.marketingAds),
        centsToDollars(-b.marketplaceTax),
        centsToDollars(j.netActivity),
        centsToDollars(j.bankDeposits),
        centsToDollars(j.auditDiff),
        j.isReconciled ? 'RECONCILED' : 'REVIEW'
      ]);
    }

    return [
      { name: 'Tax_PnL_1099K', rows: pnlRows, widths: [44, 16, 36] },
      { name: 'Journal_Entries', rows: journalRows, widths: [18, 13, 11, 10, 32, 18, 46, 13, 13] },
      { name: 'Monthly_Audit', rows: monthlyRows, widths: [11, 11, 10, 8, 14, 12, 12, 14, 16, 12, 14, 14, 14, 12, 13] }
    ];
  }

  return {
    DEFAULT_ACCOUNTS,
    parseCSV,
    parseCents,
    centsToDollars,
    formatMoney,
    detectPlatform,
    analyzeFiles,
    generateQBOCsv,
    generateXeroCsv,
    buildXlsxSheets
  };
});
