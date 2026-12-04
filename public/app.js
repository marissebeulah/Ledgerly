const app = document.getElementById("app");
const toast = document.getElementById("toast");
const modalBackdrop = document.getElementById("modalBackdrop");
const bottomSheet = document.getElementById("bottomSheet");
let lastFocusedElement = null;
const APP_VERSION = "2.11.1";

const state = {
  ledgerFilter: "all",
  ledgerSort: "newest",
  ledgerFrom: (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  })(),
  ledgerTo: (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  })(),
  hideBalances: false,
  pendingSignupEmail: "",
  user: null,
  wallet: null,
  sheetCleanup: null,
  pendingShare: null,
  syncLeftForGcash: false,
  receiptPreviewUrl: ""
};

function peso(value) {
  return "₱" + Number(value).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function icon(name) {
  return `<svg class="icon" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function openModal(html) {
  lastFocusedElement = document.activeElement;
  bottomSheet.innerHTML = html;
  modalBackdrop.hidden = false;
  document.body.classList.add("modal-open");
  const shell = document.querySelector(".app-shell");
  if (shell) shell.inert = true;
  requestAnimationFrame(() => {
    const target = bottomSheet.querySelector(".sheet-close, [autofocus], button, input, select, textarea, a[href]");
    target?.focus({ preventScroll: true });
  });
}

function closeModal() {
  if (state.sheetCleanup) state.sheetCleanup();
  state.sheetCleanup = null;
  if (state.qrScannerStop) state.qrScannerStop();
  if (state.qrStream) state.qrStream.getTracks().forEach(track => track.stop());
  state.qrScannerStop = null;
  state.qrStream = null;
  modalBackdrop.hidden = true;
  document.body.classList.remove("modal-open");
  const shell = document.querySelector(".app-shell");
  if (shell) shell.inert = false;
  if (lastFocusedElement && document.contains(lastFocusedElement)) {
    lastFocusedElement.focus({ preventScroll: true });
  }
  lastFocusedElement = null;
}

function dashboardView() {
  return `
    <div class="page view-enter">
      <section class="wallet-hero">
        <div class="hero-card wallet-hero-card">
          <div class="hero-row">
            <div class="hero-label">GCash Wallet Balance</div>
            <div class="wallet-badge"><span class="rail-logo">G</span> GCash</div>
          </div>
          <div class="hero-amount"><strong id="dashboardWalletBalance">₱0.00</strong><span>PHP</span><button class="eye-button" id="eyeToggle" aria-label="Hide balance">${icon("visibility")}</button></div>
          <div class="hero-foot"><div id="walletIdentity">Set up your wallet</div><div class="synced" id="walletSyncedAt">Balance not synced</div></div>
        </div>
        <button class="wallet-qr-tile" type="button" id="showWalletQrButton" aria-label="Show my GCash QR">
          <div class="wallet-qr-image" id="dashboardQr">${icon("qr_code_2")}</div>
          <span>Show QR</span>
        </button>
      </section>

      <section class="wallet-actions">
        <button class="button primary" type="button" id="syncBalanceButton">${icon("sync")} Sync balance</button>
        <button class="button" type="button" id="editWalletButton">${icon("qr_code_2")} Wallet & QR</button>
        <button class="button" type="button" id="editFeesButton" style="grid-column:1/-1">${icon("payments")} Service fees</button>
      </section>

      <section class="metrics">
        <article class="metric-card card">
          <div class="metric-head"><span>Wallet Balance</span><i class="status-dot"></i></div>
          <div><strong id="dashboardAvailableCash">₱0.00</strong><div class="metric-foot">As last synced from GCash</div></div>
        </article>
        <article class="metric-card card positive">
          <div class="metric-head"><span>Fees Earned</span><div class="commission">All time</div></div>
          <div><strong id="dashboardFees">+₱0.00</strong><div class="metric-foot" id="dashboardTxnCount">0 transactions</div></div>
        </article>
      </section>

      <section class="alert-card" id="walletSetupAlert" hidden>
        <div class="alert-icon">${icon("warning")}</div>
        <div class="alert-copy">
          <div class="alert-copy-head"><span>Finish wallet setup</span></div>
          <p>Add the GCash number and QR your customers pay into, then sync your balance.</p>
          <div class="alert-actions"><button class="button small" type="button" id="setupWalletButton">${icon("qr_code_2")} Set up wallet</button></div>
        </div>
      </section>

      <section class="security-strip" id="securityStrip">
        <div class="security-strip-icon" id="securityStripIcon">${icon("verified_user")}</div>
        <div class="security-strip-copy"><strong>Sign-in protection</strong><span id="securityStripText">Checking your security settings…</span></div>
        <button class="text-button" id="securityStripButton">Manage ›</button>
      </section>

      <section class="primary-actions">
        <button class="quick-action primary" data-go="cash-in"><div class="action-icon">${icon("move_to_inbox")}</div><span>Cash-In</span><small>Send in GCash</small></button>
        <button class="quick-action" data-go="cash-out"><div class="action-icon">${icon("outbox")}</div><span>Cash-Out</span><small>Customer pays you</small></button>
        <button class="quick-action" data-go="ledger"><div class="action-icon">${icon("assessment")}</div><span>Reports</span><small>Audit Ledger</small></button>
      </section>

      <section class="ledger-preview">
        <div class="section-title"><h3>Recent Ledger</h3><button class="text-button" data-go="ledger">View Full ›</button></div>
        <div id="recentLedgerList" class="recent-ledger-list"><div class="demo-login">Loading your transactions…</div></div>
      </section>
    </div>`;
}

function feedItem(type, mobile, rail, meta, amount, fee = 0) {
  const positive = amount > 0;
  return `<article class="feed-card"><div class="feed-left"><div class="feed-icon">${icon(positive ? "move_to_inbox" : "outbox")}</div><div class="feed-main"><strong>${escapeHtml(mobile)} <span class="status-pill" style="padding:2px 6px;font-size:8px">${escapeHtml(rail)}</span></strong><span>${escapeHtml(meta)}</span></div></div><div class="feed-amount ${positive ? "" : "out"}"><strong>${positive ? "+" : "-"}${peso(Math.abs(amount))}</strong><span>Fee ${peso(fee)}</span></div></article>`;
}

function cashInView() {
  return `
    <div class="page view-enter">
      <section class="wallet-strip">
        <div><span>GCash balance</span><strong id="cashInWalletBalance">₱0.00</strong></div>
        <button class="text-button" type="button" data-action="sync-balance">Sync</button>
      </section>
      ${feeStripMarkup()}

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">1</div><h3>Send GCash to the customer</h3></div>
        <div class="form-card card">
          <p class="auth-help" style="margin-top:0">Open GCash, choose <strong>Send Money</strong>, and send the customer's GCash. When GCash shows the receipt, download or screenshot it.</p>
          <div class="receipt-actions">
            <button class="button primary" type="button" id="openGcashCashIn">${icon("login")} Open GCash</button>
            <label class="button" for="cashInReceiptInput">${icon("qr_code_scanner")} Add receipt</label>
          </div>
          <input type="file" id="cashInReceiptInput" accept="image/*" multiple hidden>
          <p class="auth-help"><strong>Your GCash MPIN stays inside GCash.</strong> Ledgerly never asks for it, stores it, or sends it anywhere.</p>
          <p class="balance-sync-hint">GCash did not open? <a href="${GCASH_APP_LINK}" target="_blank" rel="noopener">Use GCash's app link</a>.</p>
        </div>
      </section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">2</div><h3>Read the receipt</h3></div>
        <div class="form-card card">
          <div class="balance-scan-preview" id="cashInScanPreview" hidden>
            <img id="cashInScanImage" alt="GCash receipt being read">
            <div class="balance-scan-copy">
              <strong id="cashInScanTitle">Reading receipt…</strong>
              <span id="cashInScanStatus"></span>
              <div class="balance-scan-bar"><i id="cashInScanBar"></i></div>
            </div>
          </div>
          <p class="auth-help" id="cashInReceiptHint">Add a screenshot of the GCash Send Money receipt. Ledgerly reads it on this device and never uploads the image.</p>
          <div class="receipt-readout">
            <div class="summary-line"><span>Amount on receipt</span><strong id="cashInParsedAmount">—</strong></div>
            <div class="summary-line"><span>Service fee</span><strong id="cashInParsedFee">—</strong></div>
            <div class="summary-line"><span>Customer</span><strong id="cashInParsedCustomer">—</strong></div>
            <div class="summary-line"><span>GCash reference</span><strong id="cashInParsedReference">—</strong></div>
          </div>
        </div>
      </section>

      <div class="sticky-action">
        <button class="button primary" type="button" id="reviewCashInButton">${icon("receipt_long")} Review cash-in</button>
        <p class="auth-help" style="margin:0;text-align:center">Reads the receipt first, then asks whether the fee is included.</p>
      </div>
    </div>`;
}

function cashOutView() {
  return `
    <div class="page view-enter">
      <section class="wallet-strip">
        <div><span>GCash balance</span><strong id="cashOutWalletBalance">₱0.00</strong></div>
        <button class="text-button" type="button" data-action="sync-balance">Sync</button>
      </section>
      ${feeStripMarkup()}

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">1</div><h3>Customer sends to you</h3></div>
        <div class="qr-card card">
          <button class="wallet-qr-tile" type="button" id="showCashOutQr" aria-label="Show my GCash QR">
            <div class="wallet-qr-image">${icon("qr_code_2")}</div>
            <span>Show QR</span>
          </button>
          <div class="qr-card-copy">
            <strong id="cashOutNumber">GCash number not saved</strong>
            <span>Let the customer scan your saved QR or send to this number in their GCash app.</span>
          </div>
        </div>
      </section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">2</div><h3>Read the received receipt</h3></div>
        <div class="form-card card">
          <p class="auth-help" style="margin-top:0">After the GCash credit appears, download or screenshot the received receipt, then add it here.</p>
          <div class="receipt-actions">
            <button class="button primary" type="button" id="openGcashCashOut">${icon("login")} Open GCash</button>
            <label class="button" for="cashOutReceiptInput">${icon("qr_code_scanner")} Add receipt</label>
          </div>
          <input type="file" id="cashOutReceiptInput" accept="image/*" multiple hidden>
          <div class="balance-scan-preview" id="cashOutScanPreview" hidden>
            <img id="cashOutScanImage" alt="GCash receipt being read">
            <div class="balance-scan-copy">
              <strong id="cashOutScanTitle">Reading receipt…</strong>
              <span id="cashOutScanStatus"></span>
              <div class="balance-scan-bar"><i id="cashOutScanBar"></i></div>
            </div>
          </div>
          <div class="receipt-readout">
            <div class="summary-line"><span>Amount on receipt</span><strong id="cashOutParsedAmount">—</strong></div>
            <div class="summary-line"><span>Customer</span><strong id="cashOutParsedCustomer">—</strong></div>
            <div class="summary-line"><span>GCash reference</span><strong id="cashOutParsedReference">—</strong></div>
          </div>
          <p class="balance-sync-hint">GCash did not open? <a href="${GCASH_APP_LINK}" target="_blank" rel="noopener">Use GCash's app link</a>.</p>
        </div>
      </section>

      <div class="sticky-action">
        <button class="button danger" type="button" id="reviewCashOutButton">${icon("receipt_long")} Review cash-out</button>
      </div>
    </div>`;
}

function ledgerView() {
  return `
    <div class="page view-enter">
      <div class="ledger-toolbar">
        <button class="button" type="button" id="reportDateButton">${icon("calendar_today")} ${formatReportRange(state.ledgerFrom, state.ledgerTo)}</button>
        <select class="sort-select" id="ledgerSort" aria-label="Sort transactions">
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
          <option value="highest">Highest amount</option>
          <option value="lowest">Lowest amount</option>
        </select>
        <button class="button" type="button" id="printReportButton" disabled>${icon("print")} Print Report</button>
        <button class="button" type="button" id="exportButton">${icon("download")} Export</button>
      </div>
      <div class="ledger-totals card">
        <div class="ledger-total"><span>Cash-In</span><strong id="reportCashIn">₱0.00</strong></div>
        <div class="ledger-total"><span>Cash-Out</span><strong id="reportCashOut">₱0.00</strong></div>
        <div class="ledger-total highlight"><span>Fees</span><strong id="reportFees">₱0.00</strong></div>
      </div>
      <div class="report-caption" id="reportCaption" aria-live="polite">Loading report…</div>
      <div class="ledger-search">${icon("search")}<input id="ledgerSearch" type="search" aria-label="Search customer or reference" placeholder="Search customer or reference..."></div>
      <div class="chip-row" id="ledgerFilters" role="group" aria-label="Filter transactions by type">
        <button class="chip ${state.ledgerFilter === "all" ? "active" : ""}" type="button" data-filter="all" aria-pressed="${state.ledgerFilter === "all"}">All (0)</button>
        <button class="chip ${state.ledgerFilter === "in" ? "active" : ""}" type="button" data-filter="in" aria-pressed="${state.ledgerFilter === "in"}">Cash-In (0)</button>
        <button class="chip ${state.ledgerFilter === "out" ? "active" : ""}" type="button" data-filter="out" aria-pressed="${state.ledgerFilter === "out"}">Cash-Out (0)</button>
      </div>
      <div class="transaction-list" id="transactionList">
        <div class="demo-login">Loading transactions…</div>
      </div>
    </div>`;
}

function formatReportDate(value) {
  if (!value) return "Choose date";
  const date = new Date(`${value}T12:00:00`);
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatReportRange(from, to) {
  if (from === to) return formatReportDate(from);
  return `${formatReportDate(from)} – ${formatReportDate(to)}`;
}

function transactionCard(txn) {
  const typeLabel = txn.type === "in" ? "Cash-In" : "Cash-Out";
  const directionLabel = txn.type === "in" ? "To" : "From";
  const signedAmount = `${txn.type === "in" ? "+" : "-"}${peso(txn.amount)}`;
  return `<article class="transaction-card card" data-type="${txn.type}" data-search="${escapeHtml(`${txn.name} ${txn.mobile} ${txn.rail} ${txn.ref}`)}" data-amount="${Number(txn.amount)}" data-time="${escapeHtml(txn.time)}">
    <div class="transaction-head"><div class="transaction-info"><div class="feed-icon">${icon(txn.type === "in" ? "arrow_downward" : "arrow_upward")}</div><div><strong>${escapeHtml(txn.rail)} ${typeLabel}</strong><p>${directionLabel}: ${escapeHtml(txn.name)} (${escapeHtml(txn.mobile)})</p></div></div><div class="transaction-meta"><strong>${signedAmount}</strong><span>${escapeHtml(txn.time)} • Fee +${peso(txn.fee)}</span></div></div>
    <div class="transaction-ref"><code>${escapeHtml(txn.ref)}</code><div style="display:flex;align-items:center;gap:6px"><span class="success-badge">${txn.status === "recorded" ? "Manually recorded" : "Success"}</span><button class="icon-button" style="width:36px;height:36px" data-print="${escapeHtml(txn.ref)}" aria-label="Print receipt">${icon("print")}</button></div></div>
  </article>`;
}

function render(view = "dashboard") {
  app.innerHTML = view === "dashboard" ? dashboardView()
    : view === "cash-in" ? cashInView()
    : view === "cash-out" ? cashOutView()
    : ledgerView();

  document.querySelectorAll(".nav-item").forEach(item => {
    const active = item.dataset.view === view;
    item.classList.toggle("active", active);
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  bindView(view);
  window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function bindView(view) {
  document.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => render(button.dataset.go)));
  document.querySelector(".notification-button")?.addEventListener("click", openNotifications);
  loadAccountDashboard();

  if (view === "dashboard") {
    const eyeToggle = document.getElementById("eyeToggle");
    eyeToggle?.addEventListener("click", () => {
      state.hideBalances = !state.hideBalances;
      loadAccountDashboard();
      eyeToggle.setAttribute("aria-label", state.hideBalances ? "Show balance" : "Hide balance");
      eyeToggle.innerHTML = `${icon(state.hideBalances ? "visibility_off" : "visibility")}`;
    });
    document.getElementById("securityStripButton")?.addEventListener("click", openAccountCenter);
    document.getElementById("showWalletQrButton")?.addEventListener("click", openWalletQr);
    document.getElementById("syncBalanceButton")?.addEventListener("click", openBalanceSync);
    document.getElementById("editWalletButton")?.addEventListener("click", openWalletSettings);
    document.getElementById("editFeesButton")?.addEventListener("click", openFeeSettings);
    document.getElementById("setupWalletButton")?.addEventListener("click", openWalletSettings);
    loadSecurityStatus();
  }

  if (view === "cash-in") bindCashIn();
  if (view === "cash-out") bindCashOut();
  if (view === "ledger") bindLedger();
}

function paintSecurityStrip(level, message) {
  const strip = document.getElementById("securityStrip");
  if (!strip) return;
  strip.classList.remove("ok", "warn", "critical");
  strip.classList.add(level);
  const iconElement = document.getElementById("securityStripIcon");
  if (iconElement) iconElement.innerHTML = icon(level === "ok" ? "verified_user" : "warning");
  const text = document.getElementById("securityStripText");
  if (text) text.textContent = message;
}

async function loadSecurityStatus() {
  if (!document.getElementById("securityStripText")) return;
  if (!state.user?.twoFactorEnabled) {
    paintSecurityStrip("warn", "No authenticator app set up");
    return;
  }
  try {
    const response = await fetch("/api/me/recovery-codes");
    const data = response.ok ? await response.json() : null;
    const remaining = data && typeof data.recoveryCodesRemaining === "number" ? data.recoveryCodesRemaining : null;
    if (remaining === null) return paintSecurityStrip("ok", "Authenticator on");
    if (remaining === 0) return paintSecurityStrip("critical", "No backup codes left · regenerate");
    paintSecurityStrip(remaining <= 2 ? "warn" : "ok", `Authenticator on · ${remaining} code${remaining === 1 ? "" : "s"} left`);
  } catch {
    paintSecurityStrip("ok", "Authenticator on");
  }
}

async function loadAccountDashboard() {
  try {
    const response = await fetch("/api/dashboard");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load your wallet.");
    const wallet = data.wallet || null;
    state.wallet = wallet;
    const totals = data.totals || {};
    const recentTransactions = Array.isArray(data.recentTransactions) ? data.recentTransactions : [];
    const balanceText = state.hideBalances ? "₱•••,•••.••" : peso((wallet?.balanceCents || 0) / 100);
    ["dashboardWalletBalance", "dashboardAvailableCash", "cashInWalletBalance", "cashOutWalletBalance"]
      .forEach(id => {
        const element = document.getElementById(id);
        if (element) element.textContent = balanceText;
      });
    const identity = document.getElementById("walletIdentity");
    if (identity) {
      identity.textContent = wallet
        ? [wallet.displayName || "GCash wallet", wallet.mobile].filter(Boolean).join(" · ")
        : "Set up your wallet";
    }
    const synced = document.getElementById("walletSyncedAt");
    if (synced) {
      synced.textContent = wallet?.balanceSyncedAt ? `Synced ${timeAgo(wallet.balanceSyncedAt)}` : "Balance not synced";
    }
    const fees = document.getElementById("dashboardFees");
    if (fees) fees.textContent = `+${peso((totals.fees_cents || 0) / 100)}`;
    document.querySelectorAll("[data-fee-summary]").forEach(element => {
      element.textContent = feeRulesSummary();
    });
    const count = document.getElementById("dashboardTxnCount");
    if (count) count.textContent = `${totals.transaction_count || 0} transactions`;
    const cashOutNumber = document.getElementById("cashOutNumber");
    if (cashOutNumber) cashOutNumber.textContent = wallet?.mobile || "GCash number not saved";
    const cashInWalletName = document.getElementById("cashInWalletName");
    if (cashInWalletName) cashInWalletName.textContent = wallet?.displayName || "GCash";
    const setupAlert = document.getElementById("walletSetupAlert");
    if (setupAlert) setupAlert.hidden = Boolean(wallet?.displayName && wallet?.mobile && wallet?.hasQr);
    const qrTile = document.getElementById("dashboardQr");
    if (qrTile) {
      qrTile.innerHTML = icon("qr_code_2");
      if (wallet?.hasQr) loadWalletQrImage();
    }
    const recent = document.getElementById("recentLedgerList");
    if (recent) {
      recent.innerHTML = recentTransactions.length
        ? recentTransactions.map(row => feedItem(
          row.type, row.customer_name, row.rail,
          `${row.created_at} • ${row.type === "in" ? "Cash In" : "Cash Out"}`,
          row.type === "in" ? row.amount_cents / 100 : -row.amount_cents / 100,
          row.fee_cents / 100
        )).join("")
        : '<div class="demo-login">No transactions yet.</div>';
    }
  } catch (error) {
    showToast(navigator.onLine === false
      ? "You are offline. Reconnect to refresh your wallet."
      : (error.message || "Could not load your wallet."));
  }
}

function bindCashIn() {
  document.querySelectorAll('[data-action="sync-balance"]').forEach(button => button.addEventListener("click", openBalanceSync));
  document.querySelector("[data-open-fees]")?.addEventListener("click", openFeeSettings);
  document.getElementById("openGcashCashIn")?.addEventListener("click", openGcashApp);
  const input = document.getElementById("cashInReceiptInput");
  input?.addEventListener("change", event => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    handleReceiptFiles("in", files);
  });
  document.getElementById("reviewCashInButton")?.addEventListener("click", () => openTransactionReview("in", null));
}

function extractGcashMobile(rawValue) {
  const normalize = value => {
    const mobile = value.trim().replace(/[\s().-]/g, "");
    if (/^09\d{9}$/.test(mobile)) return mobile;
    if (/^9\d{9}$/.test(mobile)) return `0${mobile}`;
    if (/^\+?639\d{9}$/.test(mobile)) return `0${mobile.replace(/^\+?63/, "")}`;
    return "";
  };
  const raw = String(rawValue || "").trim();
  const direct = normalize(raw.replace(/^tel:/i, "").split(/[;?]/, 1)[0]);
  if (direct) return direct;
  if (!/^https?:\/\//i.test(raw)) return "";
  try {
    const url = new URL(raw);
    for (const key of ["mobile", "phone", "number"]) {
      const mobile = normalize(url.searchParams.get(key) || "");
      if (mobile) return mobile;
    }
  } catch {
    return "";
  }
  return "";
}

function bindCashOut() {
  document.querySelectorAll('[data-action="sync-balance"]').forEach(button => button.addEventListener("click", openBalanceSync));
  document.querySelector("[data-open-fees]")?.addEventListener("click", openFeeSettings);
  document.getElementById("openGcashCashOut")?.addEventListener("click", openGcashApp);
  const input = document.getElementById("cashOutReceiptInput");
  input?.addEventListener("change", event => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    handleReceiptFiles("out", files);
  });
  document.getElementById("reviewCashOutButton")?.addEventListener("click", () => openTransactionReview("out", null));
  document.getElementById("showCashOutQr")?.addEventListener("click", openWalletQr);
}

function currentFeeRules() {
  return state.wallet?.feeRules || window.LedgerlyFees.DEFAULT_FEE_RULES;
}

function computeServiceFee(amount) {
  return window.LedgerlyFees.computeFee(currentFeeRules(), amount);
}

function feeRulesSummary() {
  return window.LedgerlyFees.describeRules(currentFeeRules());
}

function feeStripMarkup() {
  return `<button class="fee-strip" type="button" data-open-fees aria-label="Edit service fees">
    <div class="fee-strip-icon">${icon("payments")}</div>
    <div class="fee-strip-copy"><strong>Service fees</strong><span data-fee-summary>${escapeHtml(feeRulesSummary())}</span></div>
    <span class="fee-strip-action">Edit ›</span>
  </button>`;
}

function normalizeMobileDigits(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (/^09\d{9}$/.test(digits)) return digits;
  if (/^9\d{9}$/.test(digits)) return `0${digits}`;
  if (/^639\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
  return digits;
}

function formatMobileDisplay(value) {
  const digits = normalizeMobileDigits(value);
  if (/^09\d{9}$/.test(digits)) return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  return String(value || "").trim();
}

function receiptReadoutPrefix(type) {
  return type === "in" ? "cashIn" : "cashOut";
}

function updateReceiptReadout(type, parsed) {
  const prefix = receiptReadoutPrefix(type);
  const set = (suffix, value) => {
    const element = document.getElementById(`${prefix}${suffix}`);
    if (element) element.textContent = value || "—";
  };
  set("ParsedAmount", parsed && parsed.amount !== null && parsed.amount !== undefined ? peso(parsed.amount) : "");
  set("ParsedFee", parsed && parsed.fee !== null && parsed.fee !== undefined ? peso(parsed.fee) : "");
  set("ParsedCustomer", parsed?.recipient || "");
  set("ParsedReference", parsed?.reference || "");
}

function mergeReceiptParses(results) {
  const valid = results.filter(Boolean);
  if (!valid.length) return {};
  const withAmount = valid.filter(result => result.amount !== null && result.amount !== undefined);
  const base = (withAmount.length ? withAmount : valid)
    .slice()
    .sort((a, b) => (Number(b.confidence) || 0) - (Number(a.confidence) || 0))[0];
  const merged = { ...base };
  for (const key of ["amount", "fee", "reference", "recipient", "mobile", "date", "status"]) {
    if (merged[key] === null || merged[key] === undefined || merged[key] === "") {
      const found = valid.find(result => result[key] !== null && result[key] !== undefined && result[key] !== "");
      if (found) merged[key] = found[key];
    }
  }
  return merged;
}

async function handleReceiptFiles(type, files) {
  const selected = (files || []).filter(file => file && /^image\//.test(file.type || "image/"));
  if (!selected.length) {
    showToast("Choose a screenshot image of the GCash receipt.");
    return;
  }
  const prefix = receiptReadoutPrefix(type);
  const preview = document.getElementById(`${prefix}ScanPreview`);
  const image = document.getElementById(`${prefix}ScanImage`);
  const title = document.getElementById(`${prefix}ScanTitle`);
  const status = document.getElementById(`${prefix}ScanStatus`);
  const bar = document.getElementById(`${prefix}ScanBar`);
  if (preview) preview.hidden = false;
  if (title) title.textContent = "Reading receipt…";
  if (status) status.textContent = "Preparing the receipt reader…";
  if (bar) bar.style.width = "0%";
  if (image) {
    try {
      if (state.receiptPreviewUrl) URL.revokeObjectURL(state.receiptPreviewUrl);
      state.receiptPreviewUrl = URL.createObjectURL(selected[0]);
      image.src = state.receiptPreviewUrl;
    } catch { /* Preview is optional. */ }
  }
  const setProgress = (message, progress) => {
    if (title && message) title.textContent = message;
    if (bar && typeof progress === "number") {
      bar.style.width = `${Math.max(0, Math.min(100, Math.round(progress * 100)))}%`;
    }
  };
  try {
    const results = [];
    const pages = selected.slice(0, 4);
    for (let index = 0; index < pages.length; index++) {
      const label = pages.length > 1 ? `Reading receipt ${index + 1} of ${pages.length}…` : "Reading receipt…";
      setProgress(label, 0.05);
      try {
        results.push(await readReceiptFromImage(pages[index], (message, progress) => setProgress(label, progress)));
      } catch {
        results.push(null);
      }
    }
    const merged = mergeReceiptParses(results);
    updateReceiptReadout(type, merged);
    const hasAnything = (merged.amount !== null && merged.amount !== undefined) ||
      Boolean(merged.recipient || merged.mobile || merged.reference);
    if (bar) bar.style.width = "100%";
    if (!hasAnything) {
      if (title) title.textContent = "Could not read this receipt";
      if (status) status.textContent = "Enter the details manually with Review.";
      showToast("Could not read the receipt. Enter the details manually.");
      return;
    }
    if (title) title.textContent = "Receipt read";
    if (status) {
      status.textContent = merged.amount !== null && merged.amount !== undefined
        ? `Amount found: ${peso(merged.amount)}. Check the details next.`
        : "Check the details before recording.";
    }
    openTransactionReview(type, merged);
  } catch (error) {
    if (title) title.textContent = "Could not read this receipt";
    if (status) status.textContent = error.message || "Enter the details manually with Review.";
    showToast(error.message || "Could not read the receipt.");
  }
}

async function readReceiptFromImage(blob, onStatus) {
  const Tesseract = await loadTesseract();
  if (!window.LedgerlyReceipt) throw new Error("The receipt reader did not load.");
  const worker = await Tesseract.createWorker("eng", Tesseract.OEM?.LSTM_ONLY ?? 1, {
    workerPath: "/vendor/tesseract/worker.min.js",
    corePath: "/vendor/tesseract/core/tesseract-core-lstm.wasm.js",
    langPath: "/vendor/tesseract/lang",
    workerBlobURL: false,
    gzip: true,
    logger: message => {
      if (!onStatus) return;
      if (message.status === "recognizing text") onStatus("Reading the receipt…", message.progress);
      else if (message.status === "loading language traineddata") onStatus("Loading the receipt reader (first scan only)…", message.progress);
      else if (message.status === "loading tesseract core") onStatus("Starting the receipt reader…", message.progress);
      else if (message.status === "initializing api" || message.status === "initializing tesseract") onStatus("Preparing the receipt reader…", message.progress);
    }
  });
  try {
    const image = await loadImageElement(blob);
    const first = await worker.recognize(prepareOcrCanvas(image, false));
    let parsed = window.LedgerlyReceipt.parseReceiptText(first.data.text);
    let confidence = first.data.confidence;
    if (parsed.amount === null) {
      onStatus?.("Trying a high-contrast pass…");
      const second = await worker.recognize(prepareOcrCanvas(image, true));
      const secondParsed = window.LedgerlyReceipt.parseReceiptText(second.data.text);
      if (secondParsed.amount !== null) {
        parsed = secondParsed;
        confidence = second.data.confidence;
      }
    }
    return { ...parsed, confidence };
  } finally {
    await worker.terminate();
  }
}

function readReviewValues(type) {
  const amount = Number(String(document.getElementById("reviewAmountInput")?.value || "").replace(/[^\d.]/g, "")) || 0;
  const fee = Math.max(0, Number(String(document.getElementById("reviewFeeInput")?.value || "").replace(/[^\d.]/g, "")) || 0);
  const name = document.getElementById("reviewNameInput")?.value.trim() || "";
  const mobileRaw = document.getElementById("reviewMobileInput")?.value.trim() || "";
  const gcashRef = document.getElementById("reviewGcashRefInput")?.value.trim() || "";
  const isIn = type === "in";
  const feeAnswered = !isIn || Boolean(bottomSheet.querySelector("[data-fee-included].active"));
  const included = isIn && bottomSheet.querySelector('[data-fee-included="yes"]')?.classList.contains("active");
  const amountToRecord = isIn && included ? Math.max(0, Number((amount - fee).toFixed(2))) : amount;
  const cashCollected = isIn
    ? (included ? amount : Number((amount + fee).toFixed(2)))
    : Math.max(0, Number((amount - fee).toFixed(2)));
  return {
    amount,
    fee,
    name,
    mobile: normalizeMobileDigits(mobileRaw),
    mobileDisplay: formatMobileDisplay(mobileRaw),
    gcashRef,
    isIn,
    feeAnswered,
    included,
    amountToRecord,
    cashCollected
  };
}

function ledgerlyReceiptMarkup(details) {
  return `<div class="receipt-sheet">
    <div class="receipt-brand"><strong>Ledgerly</strong><span>${escapeHtml(details.title || "Transaction Receipt")}</span></div>
    <div class="receipt-line"><span>Reference</span><strong>${escapeHtml(details.reference || "Generated on save")}</strong></div>
    <div class="receipt-line"><span>Customer</span><strong>${escapeHtml(details.name || "GCash customer")}</strong></div>
    <div class="receipt-line"><span>GCash number</span><strong>${escapeHtml(details.mobile || "—")}</strong></div>
    ${details.gcashRef ? `<div class="receipt-line"><span>GCash reference</span><strong>${escapeHtml(details.gcashRef)}</strong></div>` : ""}
    <div class="receipt-line"><span>Amount</span><strong>${peso(details.amount)}</strong></div>
    <div class="receipt-line"><span>Service fee</span><strong>${peso(details.fee)}</strong></div>
    <div class="receipt-total"><span>${escapeHtml(details.totalLabel || "Total")}</span><strong>${peso(details.total)}</strong></div>
  </div>`;
}

function updateReviewPreview(type) {
  const values = readReviewValues(type);
  const totals = document.getElementById("reviewTotals");
  if (totals) {
    totals.innerHTML = `
      <div class="summary-line"><span>Amount on receipt</span><strong>${peso(values.amount)}</strong></div>
      <div class="summary-line"><span>Service fee</span><strong>${peso(values.fee)}</strong></div>
      ${values.isIn ? `<div class="summary-line"><span>Fee included?</span><strong>${values.feeAnswered ? (values.included ? "Yes — deducted" : "No — added on top") : "Choose Yes or No"}</strong></div>` : ""}
      <div class="summary-line"><span>${values.isIn ? "Amount to record" : "Amount received"}</span><strong>${peso(values.isIn ? values.amountToRecord : values.amount)}</strong></div>
      <div class="summary-line total"><span>${values.isIn ? "Customer pays cash" : "Cash to hand"}</span><strong>${peso(values.cashCollected)}</strong></div>
    `;
  }
  const help = document.getElementById("feeHelp");
  if (help) {
    help.textContent = !values.feeAnswered
      ? "Choose whether the fee is already inside the amount on the receipt or added on top."
      : values.included
        ? "Fee included: Ledgerly records the receipt amount minus the fee, because the fee is already inside it."
        : "Fee separate: record the full receipt amount and add the fee on top of the customer's cash.";
  }
  const recordButton = document.getElementById("recordReviewedTransaction");
  if (recordButton) recordButton.disabled = values.isIn && !values.feeAnswered;
  const receipt = document.getElementById("reviewReceipt");
  if (receipt) {
    receipt.innerHTML = ledgerlyReceiptMarkup({
      title: values.isIn ? "Cash-In Receipt" : "Cash-Out Receipt",
      reference: "",
      name: values.name || "GCash customer",
      mobile: values.mobileDisplay,
      gcashRef: values.gcashRef,
      amount: values.isIn ? values.amountToRecord : values.amount,
      fee: values.fee,
      totalLabel: values.isIn ? "Cash to collect" : "Cash to hand",
      total: values.cashCollected
    });
  }
}

function openTransactionReview(type, parsed) {
  const isIn = type === "in";
  const parsedAmount = parsed && parsed.amount !== null && parsed.amount !== undefined ? Number(parsed.amount) : 0;
  const parsedFee = parsed && parsed.fee !== null && parsed.fee !== undefined ? Number(parsed.fee) : computeServiceFee(parsedAmount);
  const name = parsed?.recipient || "";
  const mobile = parsed?.mobile || "";
  const gcashRef = parsed?.reference || "";
  openModal(`
    <div class="sheet-header"><div><h3>${isIn ? "Review cash-in" : "Review cash-out"}</h3><span class="eyebrow">${isIn ? "Receipt · fee · Ledgerly receipt" : "Received receipt · Ledgerly receipt"}</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <div class="form-card card" style="box-shadow:none;border:0;padding:0">
      <div class="field"><label for="reviewAmountInput">Amount on receipt</label><div class="input-wrap amount-input"><span class="currency">PHP</span><input id="reviewAmountInput" inputmode="decimal" autocomplete="off" aria-label="Amount on receipt" value="${parsedAmount ? parsedAmount.toFixed(2) : ""}" placeholder="0.00"></div></div>
      <div class="field"><label for="reviewFeeInput">Service fee</label><div class="input-wrap"><span class="currency">PHP</span><input id="reviewFeeInput" inputmode="decimal" autocomplete="off" aria-label="Service fee" value="${parsedFee ? parsedFee.toFixed(2) : "0.00"}"></div><small class="fee-rule-hint">Tier fee: ${escapeHtml(feeRulesSummary())}. Change it if this customer pays a different fee.</small></div>
      <div class="field"><label for="reviewNameInput">Customer name</label><div class="input-wrap">${icon("person")}<input id="reviewNameInput" maxlength="80" autocomplete="off" value="${escapeHtml(name)}" placeholder="Customer name"></div></div>
      <div class="field"><label for="reviewMobileInput">Customer GCash number</label><div class="input-wrap">${icon("phone_iphone")}<input id="reviewMobileInput" type="tel" inputmode="tel" maxlength="20" autocomplete="off" value="${escapeHtml(formatMobileDisplay(mobile))}" placeholder="09XX XXX XXXX"></div></div>
      <div class="field"><label for="reviewGcashRefInput">GCash reference (optional)</label><div class="input-wrap">${icon("tag")}<input id="reviewGcashRefInput" maxlength="40" autocomplete="off" value="${escapeHtml(gcashRef)}" placeholder="From the GCash receipt"></div></div>
    </div>
    ${isIn ? `
      <div class="fee-question">
        <span class="field-label">Did the customer include the fee in the amount they sent?</span>
        <div class="fee-toggle" role="group" aria-label="Fee inclusion">
          <button type="button" class="fee-choice" data-fee-included="yes" aria-pressed="false">Yes, fee included</button>
          <button type="button" class="fee-choice" data-fee-included="no" aria-pressed="false">No, fee separate</button>
        </div>
        <p class="auth-help" id="feeHelp">Choose whether the fee is already inside the amount on the receipt or added on top.</p>
      </div>` : ""}
    <div class="review-totals" id="reviewTotals"></div>
    <div class="receipt-preview" style="margin-top:12px"><div id="reviewReceipt"></div></div>
    <p class="login-error" id="reviewError" aria-live="polite"></p>
    <button class="button primary" type="button" style="width:100%" id="recordReviewedTransaction">${icon("check_circle")} Record ${isIn ? "cash-in" : "cash-out"}</button>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  const feeChoices = Array.from(bottomSheet.querySelectorAll("[data-fee-included]"));
  feeChoices.forEach(choice => choice.addEventListener("click", () => {
    feeChoices.forEach(item => {
      item.classList.toggle("active", item === choice);
      item.setAttribute("aria-pressed", String(item === choice));
    });
    updateReviewPreview(type);
  }));
  const amountInput = document.getElementById("reviewAmountInput");
  const feeInput = document.getElementById("reviewFeeInput");
  let feeEdited = Boolean(parsed && parsed.fee !== null && parsed.fee !== undefined);
  amountInput?.addEventListener("input", () => {
    if (!feeEdited && feeInput) feeInput.value = computeServiceFee(foldFeeAmount(amountInput.value)).toFixed(2);
    updateReviewPreview(type);
  });
  feeInput?.addEventListener("input", () => {
    feeEdited = true;
    updateReviewPreview(type);
  });
  ["reviewNameInput", "reviewMobileInput", "reviewGcashRefInput"]
    .forEach(id => document.getElementById(id)?.addEventListener("input", () => updateReviewPreview(type)));
  updateReviewPreview(type);
  document.getElementById("recordReviewedTransaction").addEventListener("click", () => recordReviewedTransaction(type));
}

async function recordReviewedTransaction(type) {
  const values = readReviewValues(type);
  const error = document.getElementById("reviewError");
  const button = document.getElementById("recordReviewedTransaction");
  if (values.amount <= 0) {
    error.textContent = "Enter the amount shown on the GCash receipt.";
    return;
  }
  if (values.isIn && !values.feeAnswered) {
    error.textContent = "Choose whether the customer included the fee.";
    return;
  }
  if (values.isIn && values.amountToRecord <= 0) {
    error.textContent = "The amount after the fee must be greater than zero.";
    return;
  }
  if (values.mobile.length < 7) {
    error.textContent = "Enter the customer's GCash number.";
    return;
  }
  if (!values.name) {
    error.textContent = "Enter the customer's name.";
    return;
  }
  if (navigator.onLine === false) {
    error.textContent = "You are offline. Reconnect to record the transaction.";
    return;
  }
  button.disabled = true;
  error.textContent = "";
  try {
    const data = await recordTransaction({
      type,
      customerName: values.name,
      mobile: values.mobileDisplay || values.mobile,
      amount: values.isIn ? values.amountToRecord : values.amount,
      fee: values.fee
    });
    closeModal();
    await loadAccountDashboard();
    if (document.getElementById("transactionList")) refreshLedger();
    showRecordedReceipt(data, {
      type,
      name: values.name,
      mobile: values.mobileDisplay || values.mobile,
      gcashRef: values.gcashRef,
      amount: values.isIn ? values.amountToRecord : values.amount,
      fee: values.fee,
      cashCollected: values.cashCollected
    });
  } catch (recordError) {
    error.textContent = recordError.message || "Could not record the transaction.";
  } finally {
    button.disabled = false;
  }
}

function showRecordedReceipt(data, details) {
  const isIn = details.type === "in";
  const message = isIn
    ? `${peso(details.amount)} sent to ${details.mobile}. Collect ${peso(details.cashCollected)} cash.`
    : `${peso(details.cashCollected)} cash to hand; ${peso(details.amount)} received from ${details.mobile}.`;
  openModal(`
    <div class="success-screen">
      <div class="success-icon">${icon("check_circle")}</div>
      <h3>${isIn ? "Cash-In Recorded" : "Cash-Out Recorded"}</h3>
      <p>${escapeHtml(message)}</p>
    </div>
    <div class="receipt-preview" style="margin-top:12px">
      ${ledgerlyReceiptMarkup({
        title: isIn ? "Cash-In Receipt" : "Cash-Out Receipt",
        reference: data.reference,
        name: details.name,
        mobile: details.mobile,
        gcashRef: details.gcashRef,
        amount: details.amount,
        fee: details.fee,
        totalLabel: isIn ? "Cash to collect" : "Cash to hand",
        total: details.cashCollected
      })}
    </div>
    <div class="sheet-actions" style="margin-top:12px">
      <button class="button" type="button" id="closeRecordedReceipt">${icon("close")} Done</button>
      <button class="button primary" type="button" id="printRecordedReceipt">${icon("print")} Print / Save PDF</button>
    </div>
  `);
  bottomSheet.querySelector("#closeRecordedReceipt").addEventListener("click", closeModal);
  bottomSheet.querySelector("#printRecordedReceipt").addEventListener("click", () => {
    const sheet = bottomSheet.querySelector(".receipt-sheet");
    if (sheet) printReceiptElement(sheet);
  });
}

function printReceiptElement(sheet) {
  const receipt = sheet.outerHTML;
  const printWindow = window.open("", "_blank", "width=420,height=700");
  if (!printWindow) {
    showToast("Allow pop-ups to print the receipt.");
    return;
  }
  printWindow.document.write(`<!doctype html><html><head><title>Ledgerly Receipt</title><style>body{font-family:Arial,sans-serif;padding:24px}.receipt-sheet{max-width:320px;margin:auto}.receipt-brand{text-align:center;border-bottom:1px dashed #333;padding-bottom:12px;margin-bottom:12px}.receipt-brand strong,.receipt-brand span{display:block}.receipt-line,.receipt-total{display:flex;justify-content:space-between;gap:12px;margin:8px 0;font-size:12px}.receipt-total{border-top:1px dashed #333;padding-top:10px;font-size:16px}@media print{body{padding:0}}</style></head><body>${receipt}</body></html>`);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}

function timeAgo(value) {
  if (!value) return "never";
  const then = new Date(`${String(value).replace(" ", "T")}Z`).getTime();
  if (!Number.isFinite(then)) return "just now";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

async function loadWalletQrImage() {
  const tile = document.getElementById("dashboardQr");
  if (!tile) return;
  try {
    const response = await fetch("/api/wallet/qr");
    const data = await response.json();
    if (!response.ok || !data.qr) throw new Error(data.error || "Could not load your QR.");
    tile.innerHTML = `<img alt="Your GCash QR" src="${data.qr}">`;
  } catch (error) {
    tile.innerHTML = icon("qr_code_2");
    showToast(error.message || "Could not load your GCash QR.");
  }
}

async function copyText(value, message) {
  if (!value) {
    showToast("Nothing to copy yet.");
    return;
  }
  if (!navigator.clipboard?.writeText) {
    showToast("Clipboard is not available on this device.");
    return;
  }
  try {
    await navigator.clipboard.writeText(value);
    showToast(message);
  } catch {
    showToast("Could not copy to clipboard.");
  }
}

function openWalletSettings(draft = {}) {
  const wallet = state.wallet || {};
  const displayName = draft.displayName !== undefined ? draft.displayName : wallet.displayName || state.user?.name || "";
  const mobile = draft.mobile !== undefined ? draft.mobile : wallet.mobile || "";
  openModal(`
    <div class="sheet-header"><div><h3>GCash wallet</h3><span class="eyebrow">Your receiving account</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <form id="walletForm" class="form-card card" style="box-shadow:none;border:0;padding:0">
      <div class="field"><label for="walletName">GCash account name</label><div class="input-wrap">${icon("person")}<input id="walletName" maxlength="60" autocomplete="name" value="${escapeHtml(displayName)}" required></div></div>
      <div class="field"><label for="walletMobile">GCash number</label><div class="input-wrap">${icon("phone_iphone")}<input id="walletMobile" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="09XX XXX XXXX" value="${escapeHtml(mobile)}"></div></div>
      <div class="field">
        <label for="walletQrInput">GCash QR</label>
        <label class="qr-upload" for="walletQrInput">
          <div class="wallet-qr-image" id="walletQrUploadPreview">${draft.selectedQr ? `<img alt="Selected GCash QR" src="${draft.selectedQr}">` : wallet.hasQr ? icon("qr_code_2") : icon("add_circle")}</div>
          <div><strong>${wallet.hasQr ? "Replace your QR" : "Upload your GCash QR"}</strong><span id="walletQrStatus" aria-live="polite">PNG, JPEG or WebP. Use the QR customers send payments to.</span></div>
        </label>
        <input id="walletQrInput" type="file" accept="image/png,image/jpeg,image/webp" hidden>
        <button class="button scan-qr-button" type="button" id="scanWalletQr">${icon("qr_code_2")} Scan QR with camera</button>
      </div>
      <p class="login-error" id="walletError" aria-live="polite"></p>
      <button class="button primary" type="submit">${icon("save")} Save wallet</button>
    </form>
    <p class="auth-help">Ledgerly stores the QR image and number only. Never share your MPIN or the OTP sent to your phone.</p>
  `);

  let selectedQr = draft.selectedQr || "";
  const preview = document.getElementById("walletQrUploadPreview");
  const qrStatus = document.getElementById("walletQrStatus");
  if (draft.qrScanned) qrStatus.textContent = "QR scanned. Verify it is your GCash receive QR, then save.";
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  document.getElementById("scanWalletQr").addEventListener("click", () => {
    const scanDraft = {
      displayName: document.getElementById("walletName").value,
      mobile: document.getElementById("walletMobile").value,
      selectedQr
    };
    openQrScanner(rawValue => {
      const scannedQr = createQrImage(rawValue, 720);
      if (!scannedQr) throw new Error("Could not recreate that QR. Try scanning it again in better light.");
      openWalletSettings({ ...scanDraft, selectedQr: scannedQr, qrScanned: true });
      return { accepted: true, message: "QR scanned" };
    });
  });
  document.getElementById("walletQrInput").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const result = await readQrImage(file);
      selectedQr = result.data;
      preview.innerHTML = `<img alt="Selected GCash QR" src="${selectedQr}">`;
      qrStatus.textContent = result.recreated
        ? "QR recreated from its original content for a crisp display."
        : result.decoded
          ? "QR read, but could not be recreated. The uploaded image will be used."
          : "QR content could not be read. The uploaded image will be used.";
      document.getElementById("walletError").textContent = "";
    } catch (error) {
      selectedQr = "";
      document.getElementById("walletError").textContent = error.message || "Could not read that image.";
    }
  });
  document.getElementById("walletForm").addEventListener("submit", async event => {
    event.preventDefault();
    const error = document.getElementById("walletError");
    const displayName = document.getElementById("walletName").value.trim();
    const mobile = document.getElementById("walletMobile").value.trim();
    if (!displayName || !mobile) {
      error.textContent = "Enter the name and mobile number on your GCash account.";
      return;
    }
    error.textContent = "";
    const button = bottomSheet.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const response = await fetch("/api/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, mobile, ...(selectedQr ? { qr: selectedQr } : {}) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save your wallet.");
      state.wallet = data.wallet;
      closeModal();
      await loadAccountDashboard();
      showToast("GCash wallet saved");
    } catch (saveError) {
      error.textContent = saveError.message || "Could not save your wallet.";
    } finally {
      button.disabled = false;
    }
  });
}

const SHARE_CACHE = "ledgerly-share-v1";
const SHARE_IMAGE_KEY = "/__shared-balance-image";
const SHARE_TEXT_KEY = "/__shared-balance-text";
let tesseractLoader = null;

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!tesseractLoader) {
    tesseractLoader = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/vendor/tesseract/tesseract.min.js";
      script.async = true;
      script.onload = () => {
        if (window.Tesseract) resolve(window.Tesseract);
        else reject(new Error("The balance reader could not start."));
      };
      script.onerror = () => reject(new Error("The balance reader could not be loaded. Check your connection and try again."));
      document.head.appendChild(script);
    }).catch(error => {
      tesseractLoader = null;
      throw error;
    });
  }
  return tesseractLoader;
}

function loadImageElement(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file is not a readable image."));
    };
    image.src = url;
  });
}

function prepareOcrCanvas(image, invert) {
  const longest = Math.max(image.naturalWidth, image.naturalHeight);
  const scale = longest < 1200 ? Math.min(2.5, 1600 / longest) : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser cannot read screenshots.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  for (let index = 0; index < data.length; index += 4) {
    const gray = Math.round(0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2]);
    const value = invert ? 255 - gray : gray;
    data[index] = value;
    data[index + 1] = value;
    data[index + 2] = value;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

async function readBalanceFromImage(blob, onStatus) {
  const Tesseract = await loadTesseract();
  if (!window.LedgerlyBalance) throw new Error("The balance reader did not load.");
  const worker = await Tesseract.createWorker("eng", Tesseract.OEM?.LSTM_ONLY ?? 1, {
    workerPath: "/vendor/tesseract/worker.min.js",
    corePath: "/vendor/tesseract/core/tesseract-core-lstm.wasm.js",
    langPath: "/vendor/tesseract/lang",
    workerBlobURL: false,
    gzip: true,
    logger: message => {
      if (!onStatus) return;
      if (message.status === "recognizing text") {
        onStatus("Reading the balance…", message.progress);
      } else if (message.status === "loading language traineddata") {
        onStatus("Loading the balance reader (first scan only)…", message.progress);
      } else if (message.status === "loading tesseract core") {
        onStatus("Starting the balance reader…", message.progress);
      } else if (message.status === "initializing api" || message.status === "initializing tesseract") {
        onStatus("Preparing the balance reader…", message.progress);
      }
    }
  });
  try {
    const image = await loadImageElement(blob);
    const first = await worker.recognize(prepareOcrCanvas(image, false));
    let parsed = window.LedgerlyBalance.parseBalanceText(first.data.text);
    let confidence = first.data.confidence;
    if (parsed.amount === null || parsed.score < 5) {
      onStatus?.("Trying a high-contrast pass…");
      const second = await worker.recognize(prepareOcrCanvas(image, true));
      const secondParsed = window.LedgerlyBalance.parseBalanceText(second.data.text);
      if (secondParsed.amount !== null && (parsed.amount === null || secondParsed.score > parsed.score)) {
        parsed = secondParsed;
        confidence = second.data.confidence;
      }
    }
    return { ...parsed, confidence };
  } finally {
    await worker.terminate();
  }
}

async function readSharedBalance() {
  if (!("caches" in window)) return null;
  try {
    const cache = await caches.open(SHARE_CACHE);
    const [imageResponse, textResponse] = await Promise.all([
      cache.match(SHARE_IMAGE_KEY),
      cache.match(SHARE_TEXT_KEY)
    ]);
    if (!imageResponse && !textResponse) return null;
    return {
      blob: imageResponse ? await imageResponse.blob() : null,
      text: textResponse ? await textResponse.text() : ""
    };
  } catch {
    return null;
  }
}

async function clearSharedBalance() {
  if (!("caches" in window)) return;
  try {
    const cache = await caches.open(SHARE_CACHE);
    await Promise.all([cache.delete(SHARE_IMAGE_KEY), cache.delete(SHARE_TEXT_KEY)]);
  } catch {
    /* Cache Storage can be unavailable in private modes; the share is optional. */
  }
}

const GCASH_PACKAGE = "com.globe.gcash.android";
// GCash's own "Open GCash in the app" link, the one its website's smart banner
// uses. It is the fallback when a browser refuses the intent below.
const GCASH_APP_LINK =
  "https://gcash.onelink.me/GWEy?pid=smart_banner_v2&deep_link_value=home&af_dp=gcash%3A%2F%2Fcom.mynt.gcash%2Fapp";

function gcashIntent() {
  // GCash's launcher activity is not exported to browsers (it has no BROWSABLE
  // category), so a MAIN/LAUNCHER intent is refused and Chrome falls back to
  // the Play Store. `com.mynt.gcash/app` is the app's browser-safe entry point
  // and the same deep link GCash's own site hands off to.
  const fallback = encodeURIComponent(`${location.origin}/?gcash=missing`);
  return [
    "intent://com.mynt.gcash/app#Intent",
    "scheme=gcash",
    `package=${GCASH_PACKAGE}`,
    `S.browser_fallback_url=${fallback}`,
    "end"
  ].join(";");
}

function launchGcashApp() {
  // Chrome documents intent anchors as the reliable hand-off; changing
  // location to an intent URL is ignored by some Android browsers.
  const anchor = document.createElement("a");
  anchor.href = gcashIntent();
  anchor.rel = "noopener";
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function openGcashApp() {
  if (/android/i.test(navigator.userAgent)) {
    state.syncLeftForGcash = true;
    launchGcashApp();
    return;
  }
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
    state.syncLeftForGcash = true;
    window.location.href = "gcash://com.mynt.gcash/app";
    return;
  }
  showToast("Open the GCash app on your phone, then take a screenshot of your balance.");
}

function handleGcashLaunchResult() {
  const params = new URLSearchParams(location.search);
  if (params.get("gcash") !== "missing") return;
  history.replaceState(null, "", location.pathname);
  showToast("GCash did not open. Check that it is installed, or open it from your home screen.");
}

function openBalanceSync(options) {
  const opts = options && !(options instanceof Event) ? options : {};
  const wallet = state.wallet;
  const current = wallet ? (wallet.balanceCents / 100).toFixed(2) : "";
  const android = /android/i.test(navigator.userAgent);
  openModal(`
    <div class="sheet-header"><div><h3>Sync GCash balance</h3><span class="eyebrow">Scan · paste · manual</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <p class="auth-help" style="margin-top:0">GCash does not share your balance with other apps. Open GCash, screenshot the balance, then scan or share the screenshot here. Ledgerly reads it on this device — the image is not uploaded.</p>
    <p class="auth-help" style="margin-top:8px"><strong>Your GCash MPIN stays inside GCash.</strong> Ledgerly never asks for it, stores it, or sends it anywhere.</p>
    <div class="balance-sync-actions">
      <button class="button primary" type="button" id="openGcashButton">${icon("link")} Open GCash</button>
      <label class="button" for="balanceShotInput">${icon("qr_code_scanner")} Scan screenshot</label>
      <button class="button" type="button" id="pasteBalanceButton">${icon("tag")} Paste</button>
    </div>
    <p class="balance-sync-hint">Still on this screen? <a href="${GCASH_APP_LINK}" target="_blank" rel="noopener">Use GCash's app link</a>.</p>
    <input type="file" id="balanceShotInput" accept="image/*" hidden>
    <div class="balance-scan-preview" id="balanceScanPreview" hidden>
      <img id="balanceScanImage" alt="Screenshot being read">
      <div class="balance-scan-copy">
        <strong id="balanceScanTitle">Reading screenshot…</strong>
        <span id="balanceScanStatus"></span>
        <div class="balance-scan-bar"><i id="balanceScanBar"></i></div>
      </div>
    </div>
    <div class="field"><label for="walletBalanceInput">GCash balance</label><div class="input-wrap amount-input"><span class="currency">PHP</span><input id="walletBalanceInput" inputmode="decimal" autocomplete="off" aria-label="GCash balance" value="${current}" placeholder="0.00"></div></div>
    <p class="login-error" id="walletBalanceError" aria-live="polite"></p>
    <button class="button primary" type="button" style="width:100%" id="saveWalletBalance">${icon("sync")} Save balance</button>
    <div class="balance-paste" id="balancePaste" hidden>
      <textarea id="balancePasteText" placeholder="Paste the GCash text here"></textarea>
      <button class="button" type="button" id="usePastedBalance">Use pasted text</button>
    </div>
    <details class="balance-how">
      <summary>How to get the balance</summary>
      <ol>
        <li>Open GCash and check your wallet balance.</li>
        <li>Take a screenshot of the screen.</li>
        ${android
          ? "<li>Share the screenshot to Ledgerly, or tap <strong>Scan screenshot</strong> and pick it.</li>"
          : "<li>Tap <strong>Scan screenshot</strong> and pick it from Photos.</li>"}
        <li>Check the detected amount, then tap <strong>Save balance</strong>.</li>
      </ol>
    </details>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);

  const input = document.getElementById("walletBalanceInput");
  const preview = document.getElementById("balanceScanPreview");
  const previewImage = document.getElementById("balanceScanImage");
  const title = document.getElementById("balanceScanTitle");
  const status = document.getElementById("balanceScanStatus");
  const bar = document.getElementById("balanceScanBar");
  const pasteArea = document.getElementById("balancePaste");
  const pasteText = document.getElementById("balancePasteText");
  const saveButton = document.getElementById("saveWalletBalance");
  let previewUrl = "";
  let scanToken = 0;

  const setProgress = (heading, detail, progress) => {
    title.textContent = heading;
    status.textContent = detail || "";
    if (typeof progress === "number" && Number.isFinite(progress)) {
      const percent = Math.max(0, Math.min(100, Math.round(progress * 100)));
      bar.style.width = `${percent}%`;
    }
  };

  const useText = text => {
    const parsed = window.LedgerlyBalance?.parseBalanceText(text);
    if (!parsed || parsed.amount === null) {
      showToast("No balance found in that text");
      return false;
    }
    input.value = parsed.amount.toFixed(2);
    preview.hidden = true;
    showToast(`Detected ${peso(parsed.amount)} — check it, then save`);
    input.focus({ preventScroll: true });
    input.select?.();
    return true;
  };

  const readImage = async file => {
    if (!file) return;
    if (!/^image\//.test(file.type || "")) {
      showToast("Choose an image file");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast("Use a screenshot under 15 MB");
      return;
    }
    preview.hidden = false;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    previewImage.src = previewUrl;
    setProgress("Reading screenshot…", "The first scan loads the reader (about 7 MB).", 0);
    const token = ++scanToken;
    saveButton.disabled = true;
    try {
      const result = await readBalanceFromImage(file, (heading, progress) => {
        if (token === scanToken) {
          setProgress(heading, typeof progress === "number" ? `${Math.round(progress * 100)}%` : "", progress);
        }
      });
      if (token !== scanToken) return;
      if (result.amount === null) {
        setProgress("No balance found", "Try a clearer screenshot where the balance is visible, or type it below.", 0);
        return;
      }
      input.value = result.amount.toFixed(2);
      const alternatives = (result.alternatives || []).map(item => peso(item.amount)).join(", ");
      setProgress(
        `Detected ${peso(result.amount)}`,
        alternatives
          ? `Check it before saving. Other numbers seen: ${alternatives}.`
          : `Read from your screenshot. Check it, then tap Save balance.`,
        1
      );
      input.focus({ preventScroll: true });
      input.select?.();
    } catch (error) {
      if (token !== scanToken) return;
      setProgress("Could not read the screenshot", error.message || "Try again or type the balance.", 0);
    } finally {
      if (token === scanToken) saveButton.disabled = false;
    }
  };

  const consumeShared = async () => {
    let shared = opts.sharedBlob || opts.sharedText ? { blob: opts.sharedBlob, text: opts.sharedText } : state.pendingShare;
    state.pendingShare = null;
    if (!shared) {
      shared = await readSharedBalance();
      if (shared) await clearSharedBalance();
    }
    if (!shared) return;
    if (shared.blob) readImage(shared.blob);
    else if (shared.text) useText(shared.text);
  };

  const onVisibility = () => {
    if (document.visibilityState !== "visible" || !state.syncLeftForGcash) return;
    state.syncLeftForGcash = false;
    showToast("Welcome back — scan or share the screenshot you took");
  };
  document.addEventListener("visibilitychange", onVisibility);
  state.sheetCleanup = () => {
    document.removeEventListener("visibilitychange", onVisibility);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  };

  document.getElementById("openGcashButton").addEventListener("click", openGcashApp);
  document.getElementById("balanceShotInput").addEventListener("change", event => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) readImage(file);
  });
  document.getElementById("pasteBalanceButton").addEventListener("click", async () => {
    try {
      if (!navigator.clipboard?.readText) throw new Error("Clipboard is not available.");
      const text = await navigator.clipboard.readText();
      if (!text.trim()) throw new Error("Clipboard is empty.");
      useText(text);
    } catch {
      pasteArea.hidden = false;
      pasteText.focus();
      showToast("Paste the GCash text into the box, then tap Use pasted text");
    }
  });
  document.getElementById("usePastedBalance").addEventListener("click", () => {
    if (pasteText.value.trim()) useText(pasteText.value);
  });

  input.focus({ preventScroll: true });
  saveButton.addEventListener("click", async event => {
    const error = document.getElementById("walletBalanceError");
    const button = event.currentTarget;
    const raw = input.value.replace(/[,\s]/g, "");
    const balance = Number(raw);
    if (!raw || !Number.isFinite(balance) || balance < 0 || !/^\d+(\.\d{1,2})?$/.test(raw)) {
      error.textContent = "Enter a valid balance with up to two decimal places.";
      return;
    }
    error.textContent = "";
    button.disabled = true;
    try {
      const response = await fetch("/api/wallet/balance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ balance })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not sync your balance.");
      state.wallet = data.wallet;
      state.pendingShare = null;
      await clearSharedBalance();
      closeModal();
      await loadAccountDashboard();
      showToast("GCash balance synced");
    } catch (syncError) {
      error.textContent = syncError.message || "Could not sync your balance.";
    } finally {
      button.disabled = false;
    }
  });

  consumeShared();
}

async function consumePendingShare() {
  if (!state.user) return;
  const shared = await readSharedBalance();
  if (!shared) return;
  await clearSharedBalance();
  state.pendingShare = shared;
  openBalanceSync();
}

async function handleSharedBalanceOnLoad() {
  const params = new URLSearchParams(location.search);
  const shareState = params.get("share");
  if (!shareState) return;
  history.replaceState(null, "", location.pathname);
  if (shareState === "unavailable") {
    showToast("Open Ledgerly once, then share the screenshot again");
    return;
  }
  if (shareState === "empty") {
    showToast("That share did not include a screenshot");
    return;
  }
  if (shareState === "error") {
    showToast("Could not receive the shared screenshot");
    return;
  }
  if (!state.user) {
    showToast("Sign in, then tap Sync balance to use the shared screenshot");
    return;
  }
  await consumePendingShare();
}

async function openWalletQr() {
  const hasQr = Boolean(state.wallet?.hasQr);
  openModal(`
    <div class="sheet-header"><div><h3>My GCash QR</h3><span class="eyebrow">Customer scans to send</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <div class="qr-preview" id="walletQrPreview"><span class="eyebrow">${hasQr ? "Loading your QR…" : "No QR uploaded yet"}</span></div>
    <div class="summary-line"><span>GCash number</span><strong>${escapeHtml(state.wallet?.mobile || "Not saved")}</strong></div>
    <div class="sheet-actions">
      <button class="button" type="button" id="copyWalletNumber">${icon("tag")} Copy number</button>
      <button class="button" type="button" id="editWalletQr">${icon("qr_code_2")} ${hasQr ? "Replace QR" : "Upload QR"}</button>
    </div>
    <p class="auth-help" id="walletQrNote">The customer completes the send in their own GCash app.</p>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  document.getElementById("copyWalletNumber").addEventListener("click", () => copyText(state.wallet?.mobile, "GCash number copied"));
  document.getElementById("editWalletQr").addEventListener("click", openWalletSettings);
  if (!hasQr) return;
  try {
    const response = await fetch("/api/wallet/qr");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load your QR.");
    const preview = document.getElementById("walletQrPreview");
    const payload = await decodeQrDataUrl(data.qr);
    let generated = false;
    if (payload) {
      preview.innerHTML = '<div class="wallet-qr-generated" id="walletQrGenerated"></div>';
      try {
        generated = renderQrCode(document.getElementById("walletQrGenerated"), payload, 720);
      } catch {
        generated = false;
      }
    }
    if (generated) {
      preview.classList.add("qr-preview-generated");
      document.getElementById("walletQrNote").textContent = "Recreated from the same content as your uploaded GCash QR.";
    } else {
      preview.innerHTML = `<img alt="Your uploaded GCash QR" src="${data.qr}">`;
      document.getElementById("walletQrNote").textContent = "Showing your uploaded GCash QR image.";
    }
  } catch (error) {
    const preview = document.getElementById("walletQrPreview");
    if (preview) preview.innerHTML = `<span class="eyebrow">${escapeHtml(error.message || "Could not load your QR.")}</span>`;
  }
}

function decodeQrDataUrl(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error("Could not load the uploaded QR image."));
    image.onload = () => {
      try {
        const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context || typeof window.jsQR !== "function") return resolve("");
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        const code = window.jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: "attemptBoth" });
        resolve(code?.data || "");
      } catch (error) {
        reject(error);
      }
    };
    image.src = dataUrl;
  });
}

function renderQrCode(container, payload, size) {
  if (!window.QRCode) return false;
  container.replaceChildren();
  new window.QRCode(container, {
    text: payload,
    width: size,
    height: size,
    correctLevel: window.QRCode.CorrectLevel.M,
    colorDark: "#000000",
    colorLight: "#ffffff"
  });
  return Boolean(container.querySelector("canvas, svg, table"));
}

function readQrImage(file) {
  return new Promise((resolve, reject) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      return reject(new Error("Choose a PNG, JPEG or WebP image."));
    }
    if (file.size > 8 * 1024 * 1024) return reject(new Error("That image is larger than 8 MB."));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("That file is not a readable image."));
      image.onload = () => {
        try {
          const scale = Math.min(1, 720 / Math.max(image.width, image.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          const context = canvas.getContext("2d");
          if (!context) return reject(new Error("Could not prepare that QR image."));
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
          const code = typeof window.jsQR === "function"
            ? window.jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: "attemptBoth" })
            : null;
          let generatedQr = "";
          if (code?.data) {
            try {
              generatedQr = createQrImage(code.data, 720);
            } catch {
              generatedQr = "";
            }
          }
          const data = generatedQr || canvas.toDataURL("image/jpeg", 0.8);
          if (data.length > 680000) return reject(new Error("That QR image is too large to save. Choose a smaller image."));
          resolve({ data, decoded: Boolean(code?.data), recreated: Boolean(generatedQr) });
        } catch (error) {
          reject(error);
        }
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function createQrImage(payload, size) {
  const container = document.createElement("div");
  if (!renderQrCode(container, payload, size)) return "";
  const canvas = container.querySelector("canvas");
  return canvas ? canvas.toDataURL("image/png") : "";
}

async function recordTransaction(draft) {
  const response = await fetch("/api/transactions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(draft)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Transaction failed.");
  return data;
}

function bindLedger() {
  refreshLedger();

  const search = document.getElementById("ledgerSearch");
  search.addEventListener("input", filterLedger);
  document.querySelectorAll("#ledgerFilters [data-filter]").forEach(button => button.addEventListener("click", () => {
    state.ledgerFilter = button.dataset.filter;
    document.querySelectorAll("#ledgerFilters [data-filter]").forEach(item => {
      item.classList.remove("active");
      item.setAttribute("aria-pressed", "false");
    });
    button.classList.add("active");
    button.setAttribute("aria-pressed", "true");
    filterLedger();
  }));
  document.getElementById("exportButton")?.addEventListener("click", () => {
    if (navigator.onLine === false) {
      showToast("You are offline. Reconnect to export the ledger.");
      return;
    }
    const params = new URLSearchParams({ from: state.ledgerFrom, to: state.ledgerTo });
    window.location.href = `/api/export?${params}`;
  });
  document.getElementById("reportDateButton")?.addEventListener("click", openDateSelector);
  document.getElementById("printReportButton")?.addEventListener("click", printLedgerReport);
}

async function refreshLedger() {
  const list = document.getElementById("transactionList");
  if (!list) return;
  const printButton = document.getElementById("printReportButton");
  if (printButton) printButton.disabled = true;
  list.innerHTML = '<div class="demo-login">Loading transactions…</div>';
  try {
    const params = new URLSearchParams({ from: state.ledgerFrom, to: state.ledgerTo });
    const response = await fetch(`/api/transactions?${params}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not load report.");
    const rows = Array.isArray(payload) ? payload : [];

    const inRows = rows.filter(row => row.type === "in");
    const outRows = rows.filter(row => row.type === "out");
    const sum = (items, key) => items.reduce((total, row) => total + Number(row[key] || 0), 0) / 100;
    document.getElementById("reportCashIn").textContent = peso(sum(inRows, "amount_cents"));
    document.getElementById("reportCashOut").textContent = peso(sum(outRows, "amount_cents"));
    document.getElementById("reportFees").textContent = peso(sum(rows, "fee_cents"));
    document.getElementById("reportCaption").textContent =
      `${rows.length} transactions • ${formatReportRange(state.ledgerFrom, state.ledgerTo)}`;

    document.querySelector('[data-filter="all"]').textContent = `All (${rows.length})`;
    document.querySelector('[data-filter="in"]').textContent = `Cash-In (${inRows.length})`;
    document.querySelector('[data-filter="out"]').textContent = `Cash-Out (${outRows.length})`;

    list.innerHTML = rows.length ? rows.map(row => transactionCard({
      type: row.type,
      rail: row.rail,
      name: row.customer_name,
      mobile: row.mobile,
      amount: row.amount_cents / 100,
      fee: row.fee_cents / 100,
      time: row.created_at,
      ref: row.reference,
      status: row.status
    })).join("") : '<div class="demo-login">No transactions found for this date range.</div>';
    bindLedgerActions();
    filterLedger();
    if (printButton) printButton.disabled = false;
  } catch (error) {
    list.innerHTML = `<div class="demo-login">${escapeHtml(error.message)}</div>`;
  }
}

function bindLedgerActions() {
  document.querySelectorAll("[data-print]").forEach(button => {
    button.addEventListener("click", () => openReceiptPreview(button.dataset.print));
  });

  const sortSelect = document.getElementById("ledgerSort");
  if (sortSelect) {
    sortSelect.value = state.ledgerSort;
    sortSelect.addEventListener("change", () => {
      state.ledgerSort = sortSelect.value;
      sortLedger();
    });
  }
  sortLedger();
}

function sortLedger() {
  const list = document.getElementById("transactionList");
  if (!list) return;
  const cards = Array.from(list.querySelectorAll(".transaction-card"));
  cards.forEach((card, index) => {
    if (!card.dataset.order) card.dataset.order = String(index);
  });
  cards.sort((a, b) => {
    if (state.ledgerSort === "highest") return Number(b.dataset.amount) - Number(a.dataset.amount);
    if (state.ledgerSort === "lowest") return Number(a.dataset.amount) - Number(b.dataset.amount);
    if (state.ledgerSort === "oldest") return Number(b.dataset.order) - Number(a.dataset.order);
    return Number(a.dataset.order) - Number(b.dataset.order);
  });
  cards.forEach(card => list.appendChild(card));
}

function openReceiptPreview(reference) {
  const card = document.querySelector(`[data-print="${CSS.escape(reference)}"]`)?.closest(".transaction-card");
  const title = card?.querySelector(".transaction-info strong")?.textContent || "Ledgerly Transaction";
  const amount = card?.querySelector(".transaction-meta strong")?.textContent || "";
  const details = card?.querySelector(".transaction-info p")?.textContent || "";
  const safeReference = escapeHtml(reference);

  openModal(`
    <div class="receipt-preview">
      <div class="receipt-sheet">
        <div class="receipt-brand"><strong>Ledgerly</strong><span>Transaction Receipt</span></div>
        <div class="receipt-line"><span>Reference</span><strong>${safeReference}</strong></div>
        <div class="receipt-line"><span>Transaction</span><strong>${escapeHtml(title)}</strong></div>
        <div class="receipt-line"><span>Details</span><strong>${escapeHtml(details)}</strong></div>
        <div class="receipt-total"><span>Amount</span><strong>${escapeHtml(amount)}</strong></div>
      </div>
      <div class="sheet-actions">
        <button class="button" id="closeReceipt">${icon("close")} Close</button>
        <button class="button primary" id="printReceipt">${icon("print")} Print / Save PDF</button>
      </div>
    </div>
  `);
  bottomSheet.querySelector("#closeReceipt").addEventListener("click", closeModal);
  bottomSheet.querySelector("#printReceipt").addEventListener("click", () => {
    const receipt = bottomSheet.querySelector(".receipt-sheet").outerHTML;
    const printWindow = window.open("", "_blank", "width=420,height=700");
    printWindow.document.write(`<!doctype html><html><head><title>${safeReference}</title><style>body{font-family:Arial,sans-serif;padding:24px}.receipt-sheet{max-width:320px;margin:auto}.receipt-brand{text-align:center;border-bottom:1px dashed #333;padding-bottom:12px;margin-bottom:12px}.receipt-brand strong,.receipt-brand span{display:block}.receipt-line,.receipt-total{display:flex;justify-content:space-between;gap:12px;margin:8px 0;font-size:12px}.receipt-total{border-top:1px dashed #333;padding-top:10px;font-size:16px}@media print{body{padding:0}}</style></head><body>${receipt}</body></html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  });
}

function printLedgerReport() {
  const cards = Array.from(document.querySelectorAll("#transactionList .transaction-card"));
  const printWindow = window.open("", "_blank", "width=1000,height=750");
  if (!printWindow) {
    showToast("Allow pop-ups to print the report");
    return;
  }

  const rows = cards.map(card => {
    const text = selector => card.querySelector(selector)?.textContent.trim() || "";
    const timeAndFee = text(".transaction-meta span");
    const feeSeparator = timeAndFee.lastIndexOf(" • Fee ");
    const time = feeSeparator === -1 ? timeAndFee : timeAndFee.slice(0, feeSeparator);
    const fee = feeSeparator === -1 ? "" : timeAndFee.slice(feeSeparator + " • Fee ".length);
    return `<tr>
      <td>${escapeHtml(time)}</td>
      <td>${escapeHtml(text(".transaction-info strong"))}</td>
      <td>${escapeHtml(text(".transaction-info p"))}</td>
      <td>${escapeHtml(text(".transaction-ref code"))}</td>
      <td class="amount">${escapeHtml(text(".transaction-meta strong"))}</td>
      <td class="amount">${escapeHtml(fee)}</td>
      <td>${escapeHtml(text(".success-badge"))}</td>
    </tr>`;
  }).join("");

  const range = formatReportRange(state.ledgerFrom, state.ledgerTo);
  printWindow.document.write(`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Ledgerly Report - ${escapeHtml(range)}</title>
        <style>
          @page { size: landscape; margin: 12mm; }
          body { color: #172033; font: 12px Arial, sans-serif; margin: 0; }
          h1 { font-size: 22px; margin: 0 0 4px; }
          .range { color: #596579; margin-bottom: 20px; }
          .totals { display: flex; gap: 12px; margin-bottom: 16px; }
          .total { border: 1px solid #d6dce5; border-radius: 6px; flex: 1; padding: 10px 12px; }
          .total span { color: #596579; display: block; font-size: 10px; margin-bottom: 4px; }
          .total strong { font-size: 15px; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border-bottom: 1px solid #d6dce5; padding: 8px 6px; text-align: left; vertical-align: top; }
          th { background: #f1f4f8; font-size: 10px; }
          td { overflow-wrap: anywhere; }
          .amount { text-align: right; white-space: nowrap; }
          @media print {
            thead { display: table-header-group; }
            tr { break-inside: avoid; }
          }
        </style>
      </head>
      <body>
        <h1>Ledgerly Report</h1>
        <div class="range">${escapeHtml(range)} · ${cards.length} transactions</div>
        <section class="totals">
          <div class="total"><span>Cash-In</span><strong>${escapeHtml(document.getElementById("reportCashIn")?.textContent || "")}</strong></div>
          <div class="total"><span>Cash-Out</span><strong>${escapeHtml(document.getElementById("reportCashOut")?.textContent || "")}</strong></div>
          <div class="total"><span>Fees</span><strong>${escapeHtml(document.getElementById("reportFees")?.textContent || "")}</strong></div>
        </section>
        <table>
          <thead><tr><th>Date / time</th><th>Transaction</th><th>Details</th><th>Reference</th><th class="amount">Amount</th><th class="amount">Fee</th><th>Status</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="7">No transactions found for this date range.</td></tr>`}</tbody>
        </table>
      </body>
    </html>`);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}

function filterLedger() {
  const query = (document.getElementById("ledgerSearch").value || "").toLowerCase();
  document.querySelectorAll(".transaction-card").forEach(card => {
    const matchesType = state.ledgerFilter === "all" || card.dataset.type === state.ledgerFilter;
    const matchesSearch = card.dataset.search.toLowerCase().includes(query);
    card.style.display = matchesType && matchesSearch ? "flex" : "none";
  });
}

async function openQrScanner(onScan) {
  openModal(`
    <div class="sheet-header"><div><h3>Scan QR</h3><span class="eyebrow">Use phone camera</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <div class="qr-scanner">
      <video id="qrVideo" autoplay playsinline muted></video>
      <div class="qr-frame"></div>
      <p id="qrScanStatus" aria-live="polite">Opening camera...</p>
    </div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", () => stopQrScanner());

  try {
    if (!window.isSecureContext) throw new Error("Camera access requires HTTPS or localhost. Open Ledgerly securely to scan QR codes.");
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera is not available on this device.");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    state.qrStream = stream;
    const video = bottomSheet.querySelector("#qrVideo");
    const status = bottomSheet.querySelector("#qrScanStatus");
    video.srcObject = stream;
    await video.play();

    let running = true;
    state.qrScannerStop = () => { running = false; };
    let processing = false;
    let lastScanned = "";
    const finish = async rawValue => {
      if (processing || rawValue === lastScanned) return;
      processing = true;
      lastScanned = rawValue;
      let outcome;
      try {
        outcome = await onScan(rawValue);
      } catch (error) {
        status.textContent = error.message || "Could not use that QR.";
        processing = false;
        window.setTimeout(() => { lastScanned = ""; }, 1000);
        return;
      }
      const accepted = outcome === true || Boolean(outcome?.accepted);
      status.textContent = typeof outcome === "object" && outcome?.message
        ? outcome.message
        : accepted ? "QR detected" : "QR code not recognized.";
      if (!accepted) {
        processing = false;
        window.setTimeout(() => { lastScanned = ""; }, 1000);
        return;
      }
      stopQrCamera();
      showToast(typeof outcome === "object" && outcome?.message ? outcome.message : "QR code scanned");
    };

    if ("BarcodeDetector" in window) {
      const detector = new BarcodeDetector({ formats: ["qr_code"] });
      const scan = async () => {
        if (!running) return;
        try {
          const codes = await detector.detect(video);
          if (codes.length && running) return finish(codes[0].rawValue);
        } catch {
          status.textContent = "Could not read QR. Keep it steady in view and try again.";
        }
        requestAnimationFrame(scan);
      };
      scan();
      return;
    }

    if (typeof window.jsQR === "function") {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true });
      status.textContent = "Camera ready. Point at a QR code.";
      const scan = () => {
        if (!running) return;
        if (context && video.readyState >= 2 && video.videoWidth) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          const code = window.jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" });
          if (code?.data) return finish(code.data);
        }
        requestAnimationFrame(scan);
      };
      scan();
      return;
    }

    status.textContent = "QR scanning is not supported by this browser.";
  } catch (error) {
    const status = bottomSheet.querySelector("#qrScanStatus");
    if (status) status.textContent = error.message || "Camera permission denied.";
  }
}

function stopQrScanner() {
  stopQrCamera();
  closeModal();
}

function stopQrCamera() {
  if (state.qrScannerStop) state.qrScannerStop();
  state.qrScannerStop = null;
  if (state.qrStream) state.qrStream.getTracks().forEach(track => track.stop());
  state.qrStream = null;
}

function openNotifications() {
  openModal(`
    <div class="sheet-header"><div><h3>Notifications</h3><span class="eyebrow">Wallet updates</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <div class="ledger-preview">
      <article class="feed-card"><div class="feed-left"><div class="feed-icon">${icon("sync")}</div><div class="feed-main"><strong>Balance sync</strong><span>Open Sync balance to scan a GCash screenshot, paste the amount, or type it.</span></div></div></article>
      <article class="feed-card"><div class="feed-left"><div class="feed-icon">${icon("phone_iphone")}</div><div class="feed-main"><strong>GCash handoff</strong><span>Ledgerly cannot verify payments made in the GCash app.</span></div></div></article>
    </div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
}

function openDateSelector() {
  openModal(`
    <div class="sheet-header"><div><h3>Report Date Range</h3><span class="eyebrow">Choose the period to report</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <div class="date-range-fields">
      <div class="field"><label for="reportFromDate">From date</label><input class="date-input" id="reportFromDate" type="date" value="${state.ledgerFrom}" required></div>
      <div class="field"><label for="reportToDate">To date</label><input class="date-input" id="reportToDate" type="date" value="${state.ledgerTo}" required></div>
    </div>
    <button class="button primary" style="width:100%;margin-top:14px" id="applyReportDate">${icon("assessment")} Show Report</button>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#applyReportDate").addEventListener("click", () => {
    const from = bottomSheet.querySelector("#reportFromDate").value;
    const to = bottomSheet.querySelector("#reportToDate").value;
    if (!from || !to) {
      showToast("Choose both report dates");
      return;
    }
    if (from > to) {
      showToast("From date must be on or before To date");
      return;
    }
    state.ledgerFrom = from;
    state.ledgerTo = to;
    const dateButton = document.getElementById("reportDateButton");
    if (dateButton) dateButton.innerHTML = `${icon("calendar_today")} ${formatReportRange(from, to)}`;
    closeModal();
    refreshLedger();
  });
}

function loginView() {
  return `<div class="login-page view-enter">
    <div class="login-brand"><div class="brand-mark">L</div><h1>Ledgerly</h1></div>
    <form class="login-card card" id="loginForm">
      <h2>Sign in to Ledgerly</h2>
      <div class="field"><label for="loginEmail">Email address</label><div class="input-wrap">${icon("mail")}<input id="loginEmail" type="email" autocomplete="username" required></div></div>
      <div class="field"><label for="loginPassword">Password</label><div class="input-wrap">${icon("lock")}<input id="loginPassword" type="password" autocomplete="current-password" required></div></div>
      <p class="login-error" id="loginError"></p>
      <button class="button primary" type="submit" id="loginButton">${icon("login")} Sign in</button>
      <button class="text-button auth-switch" type="button" id="createAccountButton">Create a new account</button>
    </form>
  </div>`;
}

function showLogin() {
  document.querySelector(".app-shell").classList.add("signed-out");
  app.innerHTML = loginView();
  document.getElementById("loginForm").onsubmit = async event => {
    event.preventDefault();
    const button = document.getElementById("loginButton");
    const error = document.getElementById("loginError");
    button.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: document.getElementById("loginEmail").value,
          password: document.getElementById("loginPassword").value
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Sign in failed.");
      if (data.verificationRequired) {
        showSignInVerification(data.email, document.getElementById("loginPassword").value);
        return;
      }
      openAuthenticatedApp(data);
    } catch (loginError) {
      error.textContent = loginError.message;
    } finally {
      button.disabled = false;
    }
  };
  document.getElementById("createAccountButton").addEventListener("click", showRegistration);
}

function openAuthenticatedApp(user) {
  state.user = user;
  document.querySelector(".app-shell").classList.remove("signed-out");
  bindShell();
  render("dashboard");
  consumePendingShare();
}

function showRegistration() {
  document.querySelector(".app-shell").classList.add("signed-out");
  app.innerHTML = `<div class="login-page view-enter">
    <div class="login-brand"><div class="brand-mark">L</div><h1>Ledgerly</h1></div>
    <form class="login-card card" id="registrationForm">
      <h2>Create your account</h2>
      <p class="auth-help">You’ll link a free authenticator app next. No SMS and no paid service is involved.</p>
      <div class="field"><label for="registerName">Full name</label><div class="input-wrap">${icon("person")}<input id="registerName" autocomplete="name" maxlength="80" required></div></div>
      <div class="field"><label for="registerEmail">Email address</label><div class="input-wrap">${icon("mail")}<input id="registerEmail" type="email" autocomplete="email" required></div></div>
      <div class="field"><label for="registerPhone">Mobile number (optional)</label><div class="input-wrap">${icon("phone_iphone")}<input id="registerPhone" type="tel" autocomplete="tel" placeholder="09xx xxx xxxx or +63…"></div></div>
      <div class="field"><label for="registerPassword">Password</label><div class="input-wrap">${icon("lock")}<input id="registerPassword" type="password" autocomplete="new-password" minlength="12" required></div><small>At least 12 characters. Passwords cannot be viewed later.</small></div>
      <div class="field"><label for="registerConfirmPassword">Confirm password</label><div class="input-wrap">${icon("lock")}<input id="registerConfirmPassword" type="password" autocomplete="new-password" minlength="12" required></div></div>
      <p class="login-error" id="registerError" aria-live="polite"></p>
      <button class="button primary" type="submit" id="registerButton">${icon("qr_code_2")} Continue to authenticator setup</button>
      <button class="text-button auth-switch" type="button" id="backToLogin">Already have an account? Sign in</button>
    </form>
  </div>`;
  document.getElementById("backToLogin").addEventListener("click", showLogin);
  document.getElementById("registrationForm").addEventListener("submit", async event => {
    event.preventDefault();
    const error = document.getElementById("registerError");
    const button = document.getElementById("registerButton");
    const password = document.getElementById("registerPassword").value;
    if (password !== document.getElementById("registerConfirmPassword").value) {
      error.textContent = "Passwords do not match.";
      return;
    }
    button.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: document.getElementById("registerName").value,
          email: document.getElementById("registerEmail").value,
          phone: document.getElementById("registerPhone").value,
          password
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not start account registration.");
      state.pendingSignupEmail = document.getElementById("registerEmail").value.trim().toLowerCase();
      showTotpEnrollment(data.secret, data.otpauthUri, data.recoveryCodes);
    } catch (registrationError) {
      error.textContent = registrationError.message;
    } finally {
      button.disabled = false;
    }
  });
}

function showTotpEnrollment(secret, uri, recoveryCodes) {
  document.querySelector(".app-shell").classList.add("signed-out");
  app.innerHTML = `<div class="login-page view-enter">
    <div class="login-brand"><div class="brand-mark">L</div><h1>Set up your code</h1></div>
    <form class="login-card card" id="enrollmentForm">
      <p class="auth-help">Scan this with Google Authenticator, Authy, Microsoft Authenticator, or any TOTP app, then enter the 6-digit code it shows.</p>
      <div id="totpQr" style="display:flex;justify-content:center;padding:8px 0"></div>
      <div class="demo-login" style="word-break:break-all">Can’t scan? Enter this key manually: <strong id="totpSecret">${escapeHtml(secret)}</strong></div>
      ${recoveryCodes && recoveryCodes.length ? `<div class="recovery-panel"><strong>Backup recovery codes</strong><p>Save these somewhere private. Each one signs you in once if you lose your authenticator app.</p><ul class="recovery-codes">${recoveryCodes.map(code => `<li>${escapeHtml(code)}</li>`).join("")}</ul></div>` : ""}
      <div class="field"><label for="enrollmentCode">Authenticator code</label><div class="input-wrap">${icon("password")}<input id="enrollmentCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></div></div>
      <p class="login-error" id="enrollmentError" aria-live="polite"></p>
      <button class="button primary" type="submit" id="enrollmentButton">${icon("verified_user")} Verify and create account</button>
      <button class="text-button auth-switch" type="button" id="restartRegistration">Back to registration</button>
    </form>
  </div>`;
  const qrContainer = document.getElementById("totpQr");
  if (qrContainer && window.QRCode && uri) {
    try {
      new window.QRCode(qrContainer, {
        text: uri,
        width: 168,
        height: 168,
        correctLevel: window.QRCode.CorrectLevel.M
      });
    } catch (qrError) {
      console.error("QR render failed", qrError);
    }
  }
  document.getElementById("restartRegistration").addEventListener("click", showRegistration);
  document.getElementById("enrollmentForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("enrollmentButton");
    const error = document.getElementById("enrollmentError");
    button.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch("/api/auth/register/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: state.pendingSignupEmail,
          code: document.getElementById("enrollmentCode").value
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not confirm the authenticator setup.");
      state.pendingSignupEmail = "";
      openAuthenticatedApp(data);
    } catch (verificationError) {
      error.textContent = verificationError.message;
    } finally {
      button.disabled = false;
    }
  });
}

function showSignInVerification(email, password) {
  document.querySelector(".app-shell").classList.add("signed-out");
  app.innerHTML = `<div class="login-page view-enter">
    <div class="login-brand"><div class="brand-mark">L</div><h1>Confirm it’s you</h1></div>
    <form class="login-card card" id="loginVerificationForm">
      <p class="auth-help">Enter the current 6-digit code from the authenticator app you set up for <strong>${escapeHtml(email)}</strong>.</p>
      <div class="field"><label for="loginVerificationCode">Authenticator code</label><div class="input-wrap">${icon("password")}<input id="loginVerificationCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></div></div>
      <p class="login-error" id="loginVerificationError" aria-live="polite"></p>
      <button class="button primary" type="submit" id="completeLoginButton">${icon("verified_user")} Verify and sign in</button>
      <button class="text-button auth-switch" type="button" id="useRecoveryCode">Use a recovery code instead</button>
      <button class="text-button auth-switch" type="button" id="cancelLoginVerification">Back to sign in</button>
    </form>
  </div>`;
  document.getElementById("cancelLoginVerification").addEventListener("click", showLogin);
  document.getElementById("useRecoveryCode").addEventListener("click", () => showRecoveryLogin(email, password));
  document.getElementById("loginVerificationForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("completeLoginButton");
    const error = document.getElementById("loginVerificationError");
    button.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch("/api/auth/login/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, code: document.getElementById("loginVerificationCode").value })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Sign-in verification failed.");
      openAuthenticatedApp(data);
    } catch (verificationError) {
      error.textContent = verificationError.message;
    } finally {
      button.disabled = false;
    }
  });
}

function showRecoveryLogin(email, password) {
  document.querySelector(".app-shell").classList.add("signed-out");
  app.innerHTML = `<div class="login-page view-enter">
    <div class="login-brand"><div class="brand-mark">L</div><h1>Use a recovery code</h1></div>
    <form class="login-card card" id="recoveryForm">
      <p class="auth-help">Enter one of the backup codes you saved when you set up <strong>${escapeHtml(email)}</strong>. Each code works once.</p>
      <div class="field"><label for="recoveryCodeInput">Recovery code</label><div class="input-wrap">${icon("password")}<input id="recoveryCodeInput" autocomplete="one-time-code" placeholder="XXXX-XXXX-XXXX" required></div></div>
      <p class="login-error" id="recoveryError" aria-live="polite"></p>
      <button class="button primary" type="submit" id="recoveryButton">${icon("login")} Sign in with recovery code</button>
      <button class="text-button auth-switch" type="button" id="backToAuthenticator">Back to authenticator code</button>
    </form>
  </div>`;
  document.getElementById("backToAuthenticator").addEventListener("click", () => showSignInVerification(email, password));
  document.getElementById("recoveryForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("recoveryButton");
    const error = document.getElementById("recoveryError");
    button.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch("/api/auth/login/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, code: document.getElementById("recoveryCodeInput").value })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Recovery sign-in failed.");
      const remaining = data.recoveryCodesRemaining;
      delete data.recoveryCodesRemaining;
      openAuthenticatedApp(data);
      if (typeof remaining === "number") {
        showToast(remaining > 0 ? `Recovery code used. ${remaining} left.` : "All recovery codes are used. Add new ones from your account menu.");
      }
    } catch (recoveryError) {
      error.textContent = recoveryError.message;
    } finally {
      button.disabled = false;
    }
  });
}

function openTwoFactorReset() {
  openModal(`
    <div class="sheet-header"><div><h3>Replace authenticator app</h3><span class="eyebrow">For a new phone</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <form id="resetTwoFactorForm" class="form-card card" style="box-shadow:none;border:0;padding:0">
      <p class="auth-help">Confirm your password to start a new authenticator setup. The entry already in your app stops working, and new backup codes are issued.</p>
      <div class="field"><label for="resetPassword">Password</label><div class="input-wrap">${icon("lock")}<input id="resetPassword" type="password" autocomplete="current-password" required></div></div>
      <p class="login-error" id="resetTwoFactorError" aria-live="polite"></p>
      <button class="button primary" type="submit" id="resetTwoFactorSubmit">${icon("sync")} Start new setup</button>
    </form>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#resetTwoFactorForm").addEventListener("submit", async event => {
    event.preventDefault();
    const error = document.getElementById("resetTwoFactorError");
    const button = document.getElementById("resetTwoFactorSubmit");
    button.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch("/api/me/two-factor/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: document.getElementById("resetPassword").value })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not start a new authenticator setup.");
      showTwoFactorEnrollment(data.secret, data.otpauthUri, data.recoveryCodes);
    } catch (resetError) {
      error.textContent = resetError.message;
      button.disabled = false;
    }
  });
}

function showTwoFactorEnrollment(secret, uri, recoveryCodes) {
  openModal(`
    <div class="sheet-header"><div><h3>Scan the new code</h3><span class="eyebrow">New authenticator</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <p class="auth-help">Scan this with your authenticator app, then enter the 6-digit code it shows.</p>
    <div id="totpQr" style="display:flex;justify-content:center;padding:8px 0"></div>
    <div class="demo-login" style="word-break:break-all">Can’t scan? Enter this key manually: <strong>${escapeHtml(secret)}</strong></div>
    <form id="confirmTwoFactorForm" style="margin-top:12px">
      <div class="field"><label for="confirmTwoFactorCode">Authenticator code</label><div class="input-wrap">${icon("password")}<input id="confirmTwoFactorCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></div></div>
      <p class="login-error" id="confirmTwoFactorError" aria-live="polite"></p>
      <button class="button primary" type="submit" id="confirmTwoFactorButton" style="width:100%">${icon("verified_user")} Activate new app</button>
    </form>
    ${recoveryCodes && recoveryCodes.length ? `<div class="recovery-panel"><strong>New backup recovery codes</strong><p>Save these; the previous codes no longer work.</p><ul class="recovery-codes">${recoveryCodes.map(code => `<li>${escapeHtml(code)}</li>`).join("")}</ul></div>` : ""}
  `);
  const qrContainer = document.getElementById("totpQr");
  if (qrContainer && window.QRCode && uri) {
    try {
      new window.QRCode(qrContainer, { text: uri, width: 160, height: 160, correctLevel: window.QRCode.CorrectLevel.M });
    } catch (qrError) {
      console.error("QR render failed", qrError);
    }
  }
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#confirmTwoFactorForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("confirmTwoFactorButton");
    const error = document.getElementById("confirmTwoFactorError");
    button.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch("/api/auth/register/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: state.user?.email || "", code: document.getElementById("confirmTwoFactorCode").value })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not activate the new authenticator.");
      state.user = data;
      closeModal();
      showToast("Authenticator app replaced");
    } catch (confirmError) {
      error.textContent = confirmError.message;
      button.disabled = false;
    }
  });
}

function feeTierRowMarkup(tier, index, tiers) {
  const last = index === tiers.length - 1;
  return `<div class="fee-tier" data-tier-index="${index}">
    <div class="fee-tier-head">
      ${last
        ? `<strong>No upper limit</strong>`
        : `<label class="field-label" for="feeUpTo${index}">Amount up to</label>
           <div class="input-wrap"><span class="currency">PHP</span><input id="feeUpTo${index}" data-fee-upto inputmode="decimal" autocomplete="off" value="${tier.upTo}"></div>`}
      ${tiers.length > 1 ? `<button class="icon-button fee-remove" type="button" data-fee-remove="${index}" aria-label="Remove this fee tier">${icon("delete")}</button>` : ""}
    </div>
    <div class="fee-tier-range" data-fee-range></div>
    <div class="fee-tier-body">
      <select data-fee-mode aria-label="Fee type">
        <option value="fixed"${tier.mode === "fixed" ? " selected" : ""}>Fixed peso</option>
        <option value="percent"${tier.mode === "percent" ? " selected" : ""}>Percent</option>
      </select>
      <div class="input-wrap"><input id="feeValue${index}" data-fee-value inputmode="decimal" autocomplete="off" aria-label="Fee amount" value="${tier.value}"><span class="currency" data-fee-unit>${tier.mode === "percent" ? "%" : "PHP"}</span></div>
    </div>
  </div>`;
}

function readFeeTiersFromForm() {
  const rows = Array.from(bottomSheet.querySelectorAll("[data-tier-index]"));
  return rows.map((row, index) => {
    const last = index === rows.length - 1;
    return {
      upTo: last ? null : Number(String(row.querySelector("[data-fee-upto]")?.value || "").replace(/[^\d.]/g, "")) || 0,
      mode: row.querySelector("[data-fee-mode]")?.value === "percent" ? "percent" : "fixed",
      value: Number(String(row.querySelector("[data-fee-value]")?.value || "").replace(/[^\d.]/g, "")) || 0
    };
  });
}

function feeDraftRules() {
  return window.LedgerlyFees.normalizeRules({
    tiers: readFeeTiersFromForm(),
    roundPercent: document.getElementById("feeRoundPercent")?.checked !== false
  });
}

function foldFeeAmount(value) {
  const number = Number(String(value || "").replace(/[^\d.]/g, ""));
  return Number.isFinite(number) ? number : 0;
}

function feeTierRows() {
  return Array.from(bottomSheet.querySelectorAll("[data-tier-index]"));
}

function refreshFeeRanges() {
  const rows = feeTierRows();
  let previous = 0;
  rows.forEach((row, index) => {
    const last = index === rows.length - 1;
    const upTo = last ? null : foldFeeAmount(row.querySelector("[data-fee-upto]")?.value);
    const range = row.querySelector("[data-fee-range]");
    if (range) {
      if (last) range.textContent = previous > 0 ? `Applies above ${peso(previous)}` : "Applies to any amount";
      else range.textContent = `Applies ${peso(previous)} – ${peso(upTo)}`;
    }
    if (!last) previous = upTo;
  });
}

function refreshFeeUnits() {
  feeTierRows().forEach(row => {
    const unit = row.querySelector("[data-fee-unit]");
    if (unit) unit.textContent = row.querySelector("[data-fee-mode]")?.value === "percent" ? "%" : "PHP";
  });
}

function updateFeePreview() {
  refreshFeeRanges();
  refreshFeeUnits();
  const result = document.getElementById("feePreviewResult");
  const amount = Number(String(document.getElementById("feePreviewAmount")?.value || "").replace(/[^\d.]/g, "")) || 0;
  const normalized = feeDraftRules();
  if (!result) return;
  if (normalized.error) {
    result.textContent = "—";
    return;
  }
  result.textContent = amount > 0 ? peso(window.LedgerlyFees.computeFee(normalized.rules, amount)) : "—";
}

function renderFeeTiers(tiers) {
  const container = document.getElementById("feeTiers");
  if (!container) return;
  container.innerHTML = tiers.map((tier, index) => feeTierRowMarkup(tier, index, tiers)).join("");
  container.querySelectorAll("[data-fee-remove]").forEach(button => {
    button.addEventListener("click", () => {
      const current = readFeeTiersFromForm();
      current.splice(Number(button.dataset.feeRemove), 1);
      if (current.length) current[current.length - 1].upTo = null;
      renderFeeTiers(current);
    });
  });
  container.querySelectorAll("[data-fee-upto], [data-fee-value], [data-fee-mode]").forEach(input => {
    input.addEventListener("input", updateFeePreview);
    input.addEventListener("change", updateFeePreview);
  });
  updateFeePreview();
}

function openFeeSettings() {
  const rules = window.LedgerlyFees.normalizeRules(currentFeeRules()).rules;
  openModal(`
    <div class="sheet-header"><div><h3>Service fees</h3><span class="eyebrow">Cash-in and cash-out</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <p class="auth-help" style="margin-top:0">Each tier covers an amount range: “Amount up to” closes a tier, and the last tier covers everything above it. Pick a fixed peso or a percentage; the cashier can still change the exact fee on a transaction.</p>
    <div class="fee-tiers" id="feeTiers"></div>
    <button class="button" type="button" id="addFeeTier" style="width:100%;margin-top:8px">${icon("add_circle")} Add a tier</button>
    <label class="toggle-row" style="margin-top:12px"><input type="checkbox" id="feeRoundPercent"${rules.roundPercent !== false ? " checked" : ""}> Round percentage fees to the nearest peso</label>
    <div class="fee-preview">
      <div class="input-wrap"><span class="currency">PHP</span><input id="feePreviewAmount" inputmode="decimal" autocomplete="off" placeholder="Try an amount" aria-label="Preview amount"></div>
      <strong id="feePreviewResult">—</strong>
    </div>
    <p class="login-error" id="feeError" aria-live="polite"></p>
    <div class="sheet-actions">
      <button class="button" type="button" data-close>${icon("close")} Cancel</button>
      <button class="button primary" type="button" id="saveFeeSettings">${icon("check_circle")} Save fees</button>
    </div>
  `);
  bottomSheet.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", closeModal));
  renderFeeTiers(rules.tiers.map(tier => ({ ...tier })));
  document.getElementById("addFeeTier").addEventListener("click", () => {
    const current = readFeeTiersFromForm();
    const previousUpTo = current.length > 1 ? current[current.length - 2].upTo : 500;
    const nextUpTo = Math.max(1000, (Number(previousUpTo) || 0) + 500);
    current.splice(current.length - 1, 0, { upTo: nextUpTo, mode: "fixed", value: 0 });
    renderFeeTiers(current);
  });
  document.getElementById("feeRoundPercent").addEventListener("change", updateFeePreview);
  document.getElementById("feePreviewAmount").addEventListener("input", updateFeePreview);
  document.getElementById("saveFeeSettings").addEventListener("click", saveFeeSettings);
}

async function saveFeeSettings() {
  const error = document.getElementById("feeError");
  const button = document.getElementById("saveFeeSettings");
  const normalized = feeDraftRules();
  if (normalized.error) {
    error.textContent = normalized.error;
    return;
  }
  if (navigator.onLine === false) {
    error.textContent = "You are offline. Reconnect to save your fee rules.";
    return;
  }
  button.disabled = true;
  error.textContent = "";
  try {
    const response = await fetch("/api/fees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(normalized.rules)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not save your fee rules.");
    if (state.wallet) state.wallet.feeRules = data.feeRules;
    const activeView = document.querySelector(".nav-item.active")?.dataset.view || "dashboard";
    closeModal();
    showToast("Service fee rules saved");
    if (activeView === "cash-in" || activeView === "cash-out") render(activeView);
    else openAccountCenter();
  } catch (saveError) {
    error.textContent = saveError.message || "Could not save your fee rules.";
  } finally {
    button.disabled = false;
  }
}

async function openAccountCenter() {
  let walletLoadError = "";
  if (!state.wallet) {
    try {
      const response = await fetch("/api/wallet");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load your GCash wallet.");
      state.wallet = data.wallet;
    } catch (error) {
      walletLoadError = error.message || "Could not load your GCash wallet.";
    }
  }
  const wallet = state.wallet;
  const walletRow = wallet
    ? `<article class="wallet-row">
        <div class="wallet-row-icon">${icon(wallet.hasQr ? "qr_code_2" : "account_balance_wallet")}</div>
        <div class="wallet-row-main">
          <div class="wallet-row-name">GCash <span class="eyebrow">${wallet.hasQr ? "QR saved" : "No QR yet"}</span></div>
          <span>${escapeHtml(wallet.displayName || "Account name not saved")}</span>
          <span>${escapeHtml(wallet.mobile || "GCash number not saved")}</span>
        </div>
        <div class="wallet-row-balance">${state.hideBalances ? "₱•••" : peso((wallet.balanceCents || 0) / 100)}</div>
      </article>`
    : `<div class="${walletLoadError ? "login-error" : "demo-login"}">${escapeHtml(walletLoadError || "No GCash wallet saved yet.")}</div>`;

  openModal(`
    <div class="sheet-header">
      <div><h3>Profile & Security</h3><span class="eyebrow">${escapeHtml(state.user?.name || "Cashier")}</span></div>
      <button class="sheet-close" data-close>${icon("close")}</button>
    </div>
    <div class="account-profile">
      <div class="avatar" style="width:48px;height:48px">${escapeHtml((state.user?.name || "M").charAt(0))}</div>
      <div><strong>${escapeHtml(state.user?.name || "Cashier")}</strong><span>${escapeHtml(state.user?.email || "")}</span><span>${escapeHtml(state.user?.phoneMasked || "No phone on file")}</span></div>
    </div>
    <div class="security-status ${state.user?.twoFactorEnabled ? "verified" : ""}">
      ${icon(state.user?.twoFactorEnabled ? "verified_user" : "pending")}
      <span>${state.user?.twoFactorEnabled ? "Authenticator app enabled" : "Authenticator app not set up"}</span>
    </div>
    <div class="account-security-actions">
      <button class="button" id="editProfileButton">${icon("manage_accounts")} Edit profile</button>
      <button class="button" id="changePasswordButton">${icon("lock_reset")} Change password</button>
      <button class="button" id="recoveryCodesButton" style="grid-column:1/-1">${icon("verified_user")} Backup recovery codes</button>
      <button class="button" id="resetTwoFactorButton" style="grid-column:1/-1">${icon("sync")} Replace authenticator app</button>
    </div>
    <div id="recoveryCodesPanel"></div>
    <p class="auth-help">Passwords are stored as secure hashes and can’t be viewed. Email is your sign-in ID; a 6-digit code from your authenticator app protects sign-ins.</p>
    <p class="auth-help app-version">Ledgerly ${APP_VERSION} · Cloudflare Workers</p>
    <div class="section-title" style="margin:14px 0 8px"><h3>GCash wallet</h3><button class="text-button" id="editWalletFromCenter">Edit ›</button></div>
    <div class="wallet-list">${walletRow}</div>
    <div class="section-title" style="margin:14px 0 8px"><h3>Service fees</h3><button class="text-button" id="editFeesFromCenter">Edit ›</button></div>
    <div class="fee-summary" id="feeSummary">${escapeHtml(feeRulesSummary())}</div>
    <button class="button" style="width:100%;margin-top:14px" id="logoutAllButton">${icon("devices")} Sign out all devices</button>
    <button class="button" style="width:100%;margin-top:8px" id="logoutButton">${icon("logout")} Sign out</button>
  `);

  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#editProfileButton").addEventListener("click", openProfileEditor);
  bottomSheet.querySelector("#changePasswordButton").addEventListener("click", openPasswordChange);
  bottomSheet.querySelector("#editWalletFromCenter").addEventListener("click", openWalletSettings);
  bottomSheet.querySelector("#editFeesFromCenter").addEventListener("click", openFeeSettings);
  bottomSheet.querySelector("#recoveryCodesButton").addEventListener("click", async () => {
    const panel = document.getElementById("recoveryCodesPanel");
    try {
      const response = await fetch("/api/me/recovery-codes", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create recovery codes.");
      const codes = data.recoveryCodes || [];
      panel.innerHTML = `<div class="recovery-panel"><strong>New backup recovery codes</strong><p>These replace any earlier codes. Save them now: they are not shown again.</p><ul class="recovery-codes">${codes.map(code => `<li>${escapeHtml(code)}</li>`).join("")}</ul></div>`;
    } catch (error) {
      panel.innerHTML = `<p class="login-error">${escapeHtml(error.message)}</p>`;
    }
  });
  bottomSheet.querySelector("#resetTwoFactorButton").addEventListener("click", openTwoFactorReset);
  fetch("/api/me/recovery-codes")
    .then(response => {
      if (!response.ok) throw new Error("Could not load recovery-code status.");
      return response.json();
    })
    .then(data => {
      const button = document.getElementById("recoveryCodesButton");
      if (!button || typeof data.recoveryCodesRemaining !== "number") return;
      button.innerHTML = `${icon("verified_user")} Backup recovery codes · ${data.recoveryCodesRemaining} unused`;
    })
    .catch(error => showToast(error.message || "Could not load recovery-code status."));
  bottomSheet.querySelector("#logoutButton").addEventListener("click", async () => {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Could not sign out. Please try again.");
      state.user = null;
      closeModal();
      showLogin();
    } catch (error) {
      showToast(error.message || "Could not sign out. Please try again.");
    }
  });
  bottomSheet.querySelector("#logoutAllButton").addEventListener("click", async () => {
    if (!window.confirm("Sign out of Ledgerly on every device?")) return;
    try {
      const response = await fetch("/api/auth/logout-all", { method: "POST" });
      if (!response.ok) throw new Error("Could not sign out other devices");
      state.user = null;
      closeModal();
      showLogin();
    } catch (error) {
      showToast(error.message || "Could not sign out other devices");
    }
  });
}

function openProfileEditor() {
  openModal(`
    <div class="sheet-header"><div><h3>Edit Profile</h3><span class="eyebrow">Personal account details</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <form id="profileForm" class="form-card card" style="box-shadow:none;border:0;padding:0">
      <div class="field"><label for="profileName">Full name</label><div class="input-wrap">${icon("person")}<input id="profileName" autocomplete="name" maxlength="80" value="${escapeHtml(state.user?.name || "")}" required></div></div>
      <div class="field"><label>Email address (sign-in ID)</label><div class="input-wrap">${icon("mail")}<input value="${escapeHtml(state.user?.email || "")}" disabled></div></div>
      <p class="login-error" id="profileError" aria-live="polite"></p>
      <button class="button primary" type="submit">${icon("save")} Save profile</button>
    </form>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#profileForm").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const response = await fetch("/api/me/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: document.getElementById("profileName").value })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save profile.");
      state.user = data;
      closeModal();
      openAccountCenter();
      showToast("Profile updated");
    } catch (error) {
      bottomSheet.querySelector("#profileError").textContent = error.message || "Could not save profile.";
    }
  });
}

function openPasswordChange() {
  openModal(`
    <div class="sheet-header"><div><h3>Change Password</h3><span class="eyebrow">Protect your account</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <form id="passwordForm" class="form-card card" style="box-shadow:none;border:0;padding:0">
      <div class="field"><label for="currentPassword">Current password</label><div class="input-wrap">${icon("lock")}<input id="currentPassword" type="password" autocomplete="current-password" required></div></div>
      <div class="field"><label for="newPassword">New password</label><div class="input-wrap">${icon("lock_reset")}<input id="newPassword" type="password" autocomplete="new-password" minlength="12" required></div><small>At least 12 characters. You’ll stay signed in here; other sessions will be revoked.</small></div>
      <div class="field"><label for="confirmNewPassword">Confirm new password</label><div class="input-wrap">${icon("lock")}<input id="confirmNewPassword" type="password" autocomplete="new-password" minlength="12" required></div></div>
      <p class="login-error" id="passwordError" aria-live="polite"></p>
      <button class="button primary" type="submit">${icon("verified_user")} Update password</button>
    </form>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#passwordForm").addEventListener("submit", async event => {
    event.preventDefault();
    const error = bottomSheet.querySelector("#passwordError");
    const newPassword = document.getElementById("newPassword").value;
    if (newPassword !== document.getElementById("confirmNewPassword").value) {
      error.textContent = "New passwords do not match.";
      return;
    }
    try {
      const response = await fetch("/api/me/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: document.getElementById("currentPassword").value,
          newPassword
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update password.");
      closeModal();
      showToast("Password updated. Other sessions were signed out.");
    } catch (passwordError) {
      error.textContent = passwordError.message || "Could not update password.";
    }
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[character]);
}

function bindShell() {
  document.querySelectorAll(".nav-item").forEach(button => {
    button.onclick = () => render(button.dataset.view);
  });
  const avatar = document.querySelector(".avatar");
  if (avatar) {
    avatar.textContent = state.user?.name?.charAt(0) || "M";
    avatar.onclick = openAccountCenter;
  }
}

modalBackdrop.addEventListener("click", event => { if (event.target === modalBackdrop) closeModal(); });

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !modalBackdrop.hidden) {
    event.preventDefault();
    closeModal();
    return;
  }
  if (event.key !== "Tab" || modalBackdrop.hidden) return;
  const focusable = bottomSheet.querySelectorAll(
    'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
  );
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

let deferredInstallPrompt = null;
const installButton = document.getElementById("installButton");
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
if (installButton && isIos && !isStandalone) installButton.hidden = false;

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  if (installButton) installButton.hidden = false;
});

installButton?.addEventListener("click", async () => {
  if (!deferredInstallPrompt) {
    showToast("Open browser menu and choose Add to Home Screen");
    return;
  }
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  installButton.hidden = true;
});

window.addEventListener("appinstalled", () => {
  if (installButton) installButton.hidden = true;
  showToast("Ledgerly installed");
});

window.addEventListener("offline", () => showToast("You are offline"));
window.addEventListener("online", () => showToast("Back online"));

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js").catch(() => {});
  });
}

fetch("/api/me")
  .then(async response => {
    if (!response.ok) throw new Error("signed-out");
    state.user = await response.json();
    document.querySelector(".app-shell").classList.remove("signed-out");
    bindShell();
    render("dashboard");
    handleSharedBalanceOnLoad();
  })
  .catch(showLogin);

handleGcashLaunchResult();
