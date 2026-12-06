const app = document.getElementById("app");
const toast = document.getElementById("toast");
const modalBackdrop = document.getElementById("modalBackdrop");
const bottomSheet = document.getElementById("bottomSheet");
let lastFocusedElement = null;
const APP_VERSION = "2.16.3";

// The four wallets a store can run. Each one works the same way: its own
// account, QR, synced balance and service fees. `rail` on a transaction is the
// wallet's name.
const WALLETS = [
  { id: "gcash", name: "GCash", logo: "G", send: "Send Money", pin: "MPIN", package: "com.globe.gcash.android" },
  { id: "maya", name: "Maya", logo: "M", send: "Send Money", pin: "MPIN", package: "com.paymaya" },
  { id: "gotyme", name: "GoTyme", logo: "GT", send: "Send Money", pin: "passcode", package: "ph.com.gotyme" },
  { id: "maribank", name: "MariBank", logo: "MB", send: "Transfer", pin: "passcode", package: "ph.seabank.seabank" }
];
const WALLET_KEY = "ledgerly.wallet";

function walletInfo(id = state.walletId) {
  return WALLETS.find(wallet => wallet.id === id) || WALLETS[0];
}

function walletInfoForRail(rail) {
  return WALLETS.find(wallet => wallet.name.toLowerCase() === String(rail || "").toLowerCase()) || WALLETS[0];
}

// Name of the wallet the cashier is working in, for screen text.
function W() {
  return walletInfo().name;
}

function enabledWallets() {
  return (state.wallets || []).filter(wallet => wallet.enabled);
}

function walletLogo(id, extraClass = "") {
  const info = walletInfo(id);
  return `<span class="rail-logo wallet-logo-${info.id}${extraClass ? ` ${extraClass}` : ""}">${info.logo}</span>`;
}

// Picks the wallet to show: the last one used on this phone if it is still
// on, otherwise the first wallet that is on.
function resolveWallet() {
  const enabled = enabledWallets();
  if (enabled.length && !enabled.some(wallet => wallet.id === state.walletId)) {
    state.walletId = enabled[0].id;
  }
  state.wallet = (state.wallets || []).find(wallet => wallet.id === state.walletId) || null;
  return state.wallet;
}

function selectWallet(id) {
  if (!WALLETS.some(wallet => wallet.id === id)) return;
  state.walletId = id;
  state.wallet = (state.wallets || []).find(wallet => wallet.id === id) || null;
  try { localStorage.setItem(WALLET_KEY, id); } catch { /* Only remembers the choice. */ }
}

// Dashboards saved by 2.12 (in the offline profile) carry a single GCash wallet.
function walletsFromDashboard(data) {
  if (Array.isArray(data?.wallets)) return data.wallets;
  return data?.wallet ? [{ ...data.wallet, id: "gcash", name: "GCash", enabled: true }] : [];
}

function savedWalletId() {
  try { return localStorage.getItem(WALLET_KEY) || "gcash"; } catch { return "gcash"; }
}

// Chips for switching wallets; hidden while the store runs only one.
function walletSwitcherMarkup() {
  const enabled = enabledWallets();
  if (enabled.length < 2) return "";
  return `<div class="wallet-switch" role="group" aria-label="Choose wallet">${enabled.map(wallet => {
    const active = wallet.id === state.walletId;
    return `<button type="button" class="wallet-chip${active ? " active" : ""}" data-wallet="${wallet.id}" aria-pressed="${active}">
      ${walletLogo(wallet.id)}<span><strong>${escapeHtml(wallet.name)}</strong><small data-wallet-balance="${wallet.id}">${state.hideBalances ? "₱•••" : peso((wallet.balanceCents || 0) / 100)}</small></span>
    </button>`;
  }).join("")}</div>`;
}

function ledgerWalletFilterMarkup() {
  if (enabledWallets().length < 2 && state.ledgerWallet === "all") return "";
  return `<select class="sort-select ledger-wallet-select" id="ledgerWallet" aria-label="Filter by wallet">
    <option value="all"${state.ledgerWallet === "all" ? " selected" : ""}>All wallets</option>
    ${WALLETS.map(wallet => `<option value="${wallet.id}"${state.ledgerWallet === wallet.id ? " selected" : ""}>${wallet.name}</option>`).join("")}
  </select>`;
}

function ledgerWalletLabel() {
  return state.ledgerWallet === "all" ? "" : `${walletInfo(state.ledgerWallet).name} • `;
}

/* ---------- wallet manager (owner) ---------- */

function openWalletManager() {
  const wallets = state.wallets?.length ? state.wallets : WALLETS.map(info => ({ id: info.id, name: info.name, enabled: info.id === "gcash" }));
  openModal(`
    <div class="sheet-header"><div><h3>Wallets</h3><span class="eyebrow">GCash · Maya · GoTyme · MariBank</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <p class="auth-help" style="margin-top:0">Turn on each wallet your store uses. Every wallet keeps its own number, QR, balance and service fees, and cashiers switch between them on the dashboard. Turning one off hides it but keeps its records.</p>
    <div class="wallet-manager">${wallets.map(wallet => {
      const ready = wallet.displayName && wallet.mobile;
      return `<article class="wallet-manage-row${wallet.enabled ? "" : " off"}">
        <div class="wallet-manage-head">
          ${walletLogo(wallet.id)}
          <div class="wallet-manage-copy">
            <strong>${escapeHtml(wallet.name)}</strong>
            <span>${wallet.enabled
              ? ready ? `${escapeHtml(wallet.displayName)} · ${escapeHtml(wallet.mobile)}` : "On · needs number and QR"
              : "Off"}</span>
          </div>
          <label class="switch" aria-label="${escapeHtml(wallet.name)} on or off">
            <input type="checkbox" data-wallet-toggle="${wallet.id}"${wallet.enabled ? " checked" : ""}>
            <span></span>
          </label>
        </div>
        ${wallet.enabled ? `<div class="wallet-manage-meta">
          <span>Balance ${state.hideBalances ? "₱•••" : peso((wallet.balanceCents || 0) / 100)}</span>
          <span>${wallet.hasQr ? "QR saved" : "No QR yet"}</span>
          <span>Fees: ${escapeHtml(window.LedgerlyFees.describeRules(wallet.feeRules || window.LedgerlyFees.DEFAULT_FEE_RULES))}</span>
        </div>
        <div class="wallet-manage-actions">
          <button class="button small" type="button" data-wallet-edit="${wallet.id}">${icon("qr_code_2")} Number & QR</button>
          <button class="button small" type="button" data-wallet-fees="${wallet.id}">${icon("payments")} Service fees</button>
        </div>` : ""}
      </article>`;
    }).join("")}</div>
    <p class="login-error" id="walletManagerError" aria-live="polite"></p>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelectorAll("[data-wallet-edit]").forEach(button => button.addEventListener("click", () => {
    openWalletSettings({ walletId: button.dataset.walletEdit });
  }));
  bottomSheet.querySelectorAll("[data-wallet-fees]").forEach(button => button.addEventListener("click", () => {
    openFeeSettings(button.dataset.walletFees);
  }));
  bottomSheet.querySelectorAll("[data-wallet-toggle]").forEach(input => input.addEventListener("change", async () => {
    const error = bottomSheet.querySelector("#walletManagerError");
    error.textContent = "";
    input.disabled = true;
    try {
      if (navigator.onLine === false) throw new Error("You are offline. Reconnect to change wallets.");
      const response = await fetch("/api/wallet/enabled", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet: input.dataset.walletToggle, enabled: input.checked })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not change this wallet.");
      state.wallets = data.wallets || [];
      if (state.dashboard) state.dashboard.wallets = state.wallets;
      saveProfile();
      // A wallet just turned on becomes the one shown, ready to set up.
      if (input.checked) selectWallet(input.dataset.walletToggle);
      render(state.view);
      openWalletManager();
      const name = walletInfo(input.dataset.walletToggle).name;
      showToast(input.checked ? `${name} turned on` : `${name} turned off`);
    } catch (toggleError) {
      input.checked = !input.checked;
      input.disabled = false;
      error.textContent = toggleError.message;
    }
  }));
}

function bindWalletSwitcher(view) {
  document.querySelectorAll("[data-wallet]").forEach(button => button.addEventListener("click", () => {
    if (button.dataset.wallet === state.walletId) return;
    selectWallet(button.dataset.wallet);
    render(view);
  }));
}

// Ledgerly stores times in UTC; the store works in Philippine time, which is
// also what the server uses for report dates and "today".
const STORE_TIME_ZONE = "Asia/Manila";

function storeDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: STORE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit"
  }).format(date);
}

function parseUtc(value) {
  if (!value) return null;
  const text = String(value);
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? text : `${text.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatStoreTime(value, { date = true } = {}) {
  const parsed = parseUtc(value);
  if (!parsed) return String(value || "");
  const sameDay = storeDate(parsed) === storeDate();
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: STORE_TIME_ZONE,
    ...(date && !sameDay ? { month: "short", day: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit"
  }).format(parsed);
}

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function isOwner() {
  return Boolean(state.user?.isOwner);
}

const state = {
  ledgerFilter: "all",
  ledgerSort: "newest",
  ledgerFrom: storeDate(),
  ledgerTo: storeDate(),
  ledgerRows: new Map(),
  dashboard: null,
  teamSize: 1,
  cashInPlan: null,
  offline: false,
  hideBalances: false,
  pendingSignupEmail: "",
  user: null,
  wallet: null,
  wallets: [],
  walletId: "gcash",
  view: "dashboard",
  ledgerWallet: "all",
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
  // The wallet manager can open a wallet that is still off. If the sheet closes
  // without turning it on, go back to a wallet that is on, so the screen and
  // what gets recorded never disagree.
  if (state.user && state.renderedWalletId) {
    resolveWallet();
    if (state.walletId !== state.renderedWalletId) render(state.view);
  }
}

function dashboardView() {
  const owner = isOwner();
  return `
    <div class="page view-enter">
      ${walletSwitcherMarkup()}
      <section class="wallet-hero">
        <div class="hero-card wallet-hero-card">
          <div class="hero-row">
            <div class="hero-label">${W()} Wallet Balance</div>
            <div class="wallet-badge">${walletLogo()} ${W()}</div>
          </div>
          <div class="hero-amount"><strong id="dashboardWalletBalance">₱0.00</strong><span>PHP</span><button class="eye-button" id="eyeToggle" aria-label="Hide balance">${icon("visibility")}</button></div>
          <div class="hero-foot"><div id="walletIdentity">Set up your wallet</div><div class="synced" id="walletSyncedAt">Balance not synced</div></div>
        </div>
        <button class="wallet-qr-tile" type="button" id="showWalletQrButton" aria-label="Show my ${W()} QR">
          <div class="wallet-qr-image" id="dashboardQr">${icon("qr_code_2")}</div>
          <span>Show QR</span>
        </button>
      </section>

      <section class="primary-actions">
        <button class="quick-action primary" data-go="cash-in"><div class="action-icon">${icon("outbox")}</div><span>Cash-In</span><small>You send ${W()}, get cash</small></button>
        <button class="quick-action" data-go="cash-out"><div class="action-icon">${icon("move_to_inbox")}</div><span>Cash-Out</span><small>You get ${W()}, give cash</small></button>
        <button class="quick-action" data-go="load"><div class="action-icon">${icon("phone_iphone")}</div><span>Load</span><small>Buy load in ${W()}, get cash</small></button>
        <button class="quick-action" data-go="ledger"><div class="action-icon">${icon("assessment")}</div><span>Reports</span><small>Audit Ledger</small></button>
      </section>

      <section class="queue-banner" data-queue-banner hidden></section>

      <section class="alert-card" id="walletSetupAlert" hidden>
        <div class="alert-icon">${icon("warning")}</div>
        <div class="alert-copy">
          <div class="alert-copy-head"><span>Finish ${W()} setup</span></div>
          ${owner
            ? `<p>Add the ${W()} number and QR your customers pay into, then sync your balance.</p>
               <div class="alert-actions"><button class="button small" type="button" id="setupWalletButton">${icon("qr_code_2")} Set up wallet</button></div>`
            : `<p>The store owner still needs to add the store’s ${W()} number and QR.</p>`}
        </div>
      </section>

      <section class="shift-card card" id="shiftCard">
        <div class="shift-card-copy"><strong>Cash drawer</strong><span>Loading your shift…</span></div>
      </section>

      <section class="metrics">
        <article class="metric-card card positive">
          <div class="metric-head"><span>Fees today</span><div class="commission" id="dashboardTodayLabel">Today</div></div>
          <div><strong id="dashboardFees">+₱0.00</strong><div class="metric-foot" id="dashboardTxnCount">0 transactions</div></div>
        </article>
        <article class="metric-card card">
          <div class="metric-head"><span>Volume today</span></div>
          <div><strong id="dashboardTodayIn">₱0.00 cash-in</strong><div class="metric-foot" id="dashboardTodayOut">₱0.00 cash-out</div><div class="metric-foot" id="dashboardTodayLoad">₱0.00 load</div></div>
        </article>
      </section>

      <section class="wallet-actions">
        <button class="button primary" type="button" id="syncBalanceButton">${icon("sync")} Sync balance</button>
        ${owner
          ? `<button class="button" type="button" id="editWalletButton">${icon("account_balance_wallet")} Wallets</button>
             <button class="button" type="button" id="editFeesButton">${icon("payments")} Service fees</button>
             <button class="button" type="button" id="teamButton">${icon("manage_accounts")} Team</button>`
          : `<button class="button" type="button" id="shiftHistoryButton">${icon("receipt_long")} My shifts</button>`}
      </section>

      <div id="installCardSlot" data-where="dashboard">${installCardHtml("dashboard")}</div>

      <section class="security-strip" id="securityStrip" hidden>
        <div class="security-strip-icon" id="securityStripIcon">${icon("verified_user")}</div>
        <div class="security-strip-copy"><strong>Sign-in protection</strong><span id="securityStripText">Checking your security settings…</span></div>
        <button class="text-button" id="securityStripButton">Manage ›</button>
      </section>

      <section class="ledger-preview">
        <div class="section-title"><h3>Recent Ledger</h3><button class="text-button" data-go="ledger">View Full ›</button></div>
        <div id="recentLedgerList" class="recent-ledger-list"><div class="demo-login">Loading your transactions…</div></div>
      </section>
    </div>`;
}

// Every record moves the wallet and the cash drawer in opposite directions.
// Cash-in: the store sends wallet money to the customer (the balance goes down
// by the amount plus any wallet fee) and collects cash (receipt + service fee).
// Cash-out: the customer sends wallet money to the store (the balance goes up)
// and the store hands over cash (receipt − service fee).
// A load is stored as a cash-in (type "in", category "load"): it moves the
// wallet and the drawer the same way, for a load bought for the customer.
function recordFlows(row) {
  const isIn = row.type === "in";
  const kind = recordKind(row);
  const walletFeeCents = isIn ? Number(row.wallet_fee_cents) || 0 : 0;
  return {
    isIn,
    kind,
    isLoad: kind === "load",
    walletFeeCents,
    walletCents: isIn ? -row.amount_cents : row.amount_cents,
    walletTotalCents: isIn ? -(row.amount_cents + walletFeeCents) : row.amount_cents,
    cashCents: row.cash_cents ?? (isIn ? row.amount_cents + row.fee_cents : -(row.amount_cents - row.fee_cents))
  };
}

// "in", "out" or "load", for a saved record or a draft's type.
function recordKind(row) {
  return row?.category === "load" || row?.type === "load" ? "load" : row?.type === "out" ? "out" : "in";
}

function kindLabel(kind) {
  return kind === "load" ? "Load" : kind === "out" ? "Cash-Out" : "Cash-In";
}

function kindIcon(kind) {
  return kind === "load" ? "phone_iphone" : kind === "out" ? "move_to_inbox" : "outbox";
}

function signedPeso(cents) {
  const value = Number(cents) || 0;
  return `${value < 0 ? "−" : "+"}${peso(Math.abs(value) / 100)}`;
}

function feedItem(row) {
  const flows = recordFlows(row);
  const voided = Boolean(row.voided_at);
  const meta = [
    formatStoreTime(row.created_at),
    flows.isLoad ? `Load${row.product ? ` · ${row.product}` : ""}` : flows.isIn ? "Cash In" : "Cash Out",
    state.teamSize > 1 && row.recorded_by ? row.recorded_by : "",
    voided ? "Voided" : ""
  ].filter(Boolean).join(" • ");
  return `<article class="feed-card${voided ? " voided" : ""}"><div class="feed-left"><div class="feed-icon">${icon(kindIcon(flows.kind))}</div><div class="feed-main"><strong>${escapeHtml(row.customer_name)} <span class="status-pill" style="padding:2px 6px;font-size:8px">${escapeHtml(row.rail)}</span></strong><span>${escapeHtml(meta)}</span></div></div><div class="feed-amount ${flows.isIn ? "out" : ""}"><strong>${signedPeso(flows.walletCents)}</strong><span>Cash ${signedPeso(flows.cashCents)} · Fee ${peso(row.fee_cents / 100)}</span></div></article>`;
}

function cashInView() {
  return `
    <div class="page view-enter">
      ${walletSwitcherMarkup()}
      <section class="wallet-strip">
        <div><span>${walletLogo()} ${W()} balance</span><strong id="cashInWalletBalance">₱0.00</strong></div>
        <button class="text-button" type="button" data-action="sync-balance">Sync</button>
      </section>
      ${feeStripMarkup()}
      <section class="queue-banner" data-queue-banner hidden></section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">1</div><h3>Work out how much to send</h3></div>
        <div class="form-card card">
          <div class="field"><label for="planCash">Cash the customer hands you</label><div class="input-wrap amount-input"><span class="currency">PHP</span><input id="planCash" inputmode="decimal" autocomplete="off" placeholder="0.00" aria-label="Cash the customer hands you"></div></div>
          <div class="fee-question" style="margin-top:0">
            <span class="field-label">Is the service fee included in that cash?</span>
            <div class="fee-toggle" role="group" aria-label="Fee included in the cash">
              <button type="button" class="fee-choice" data-plan-included="yes" aria-pressed="false">Yes, fee included</button>
              <button type="button" class="fee-choice" data-plan-included="no" aria-pressed="false">No, fee on top</button>
            </div>
          </div>
          <div class="review-totals" id="cashInPlanResult"><p class="auth-help" style="margin:0">Enter the cash and answer the fee question to see exactly how much to send in ${W()}.</p></div>
        </div>
      </section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">2</div><h3>Send ${W()} to the customer</h3></div>
        <div class="form-card card">
          <p class="auth-help" style="margin-top:0">Open ${W()}, choose <strong>${walletInfo().send}</strong>, and send the amount above. When ${W()} shows the receipt, download or screenshot it.</p>
          <div class="receipt-actions">
            <button class="button primary" type="button" id="openGcashCashIn">${icon("login")} Open ${W()}</button>
            <label class="button" for="cashInReceiptInput">${icon("qr_code_scanner")} Add receipt</label>
          </div>
          <input type="file" id="cashInReceiptInput" accept="image/*" multiple hidden>
          <p class="auth-help"><strong>Your ${W()} ${walletInfo().pin} stays inside ${W()}.</strong> Ledgerly never asks for it, stores it, or sends it anywhere.</p>
          ${walletAppHint()}
        </div>
      </section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">3</div><h3>Read the receipt</h3></div>
        <div class="form-card card">
          <div class="balance-scan-preview" id="cashInScanPreview" hidden>
            <img id="cashInScanImage" alt="${W()} receipt being read">
            <div class="balance-scan-copy">
              <strong id="cashInScanTitle">Reading receipt…</strong>
              <span id="cashInScanStatus"></span>
              <div class="balance-scan-bar"><i id="cashInScanBar"></i></div>
            </div>
          </div>
          <p class="auth-help" id="cashInReceiptHint">Add a screenshot of the ${W()} ${walletInfo().send} receipt. Ledgerly reads it on this device and never uploads the image.</p>
          <div class="receipt-readout">
            <div class="summary-line"><span>Amount on receipt</span><strong id="cashInParsedAmount">—</strong></div>
            <div class="summary-line"><span>${W()} fee charged to you</span><strong id="cashInParsedFee">—</strong></div>
            <div class="summary-line"><span>Customer</span><strong id="cashInParsedCustomer">—</strong></div>
            <div class="summary-line"><span>${W()} reference</span><strong id="cashInParsedReference">—</strong></div>
          </div>
        </div>
      </section>

      <div class="sticky-action">
        <button class="button primary" type="button" id="reviewCashInButton">${icon("receipt_long")} Review cash-in</button>
        <p class="auth-help" style="margin:0;text-align:center">Check the receipt details, then record it.</p>
      </div>
    </div>`;
}

function cashOutView() {
  return `
    <div class="page view-enter">
      ${walletSwitcherMarkup()}
      <section class="wallet-strip">
        <div><span>${walletLogo()} ${W()} balance</span><strong id="cashOutWalletBalance">₱0.00</strong></div>
        <button class="text-button" type="button" data-action="sync-balance">Sync</button>
      </section>
      ${feeStripMarkup()}
      <section class="queue-banner" data-queue-banner hidden></section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">1</div><h3>Customer sends to you</h3></div>
        <div class="qr-card card">
          <button class="wallet-qr-tile" type="button" id="showCashOutQr" aria-label="Show my ${W()} QR">
            <div class="wallet-qr-image">${icon("qr_code_2")}</div>
            <span>Show QR</span>
          </button>
          <div class="qr-card-copy">
            <strong id="cashOutNumber">${W()} number not saved</strong>
            <span>Let the customer scan your saved QR or send to this number in their ${W()} app.</span>
          </div>
        </div>
      </section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">2</div><h3>Read the received receipt</h3></div>
        <div class="form-card card">
          <p class="auth-help" style="margin-top:0">After the ${W()} credit appears, download or screenshot the received receipt, then add it here.</p>
          <div class="receipt-actions">
            <button class="button primary" type="button" id="openGcashCashOut">${icon("login")} Open ${W()}</button>
            <label class="button" for="cashOutReceiptInput">${icon("qr_code_scanner")} Add receipt</label>
          </div>
          <input type="file" id="cashOutReceiptInput" accept="image/*" multiple hidden>
          <div class="balance-scan-preview" id="cashOutScanPreview" hidden>
            <img id="cashOutScanImage" alt="${W()} receipt being read">
            <div class="balance-scan-copy">
              <strong id="cashOutScanTitle">Reading receipt…</strong>
              <span id="cashOutScanStatus"></span>
              <div class="balance-scan-bar"><i id="cashOutScanBar"></i></div>
            </div>
          </div>
          <div class="receipt-readout">
            <div class="summary-line"><span>Amount on receipt</span><strong id="cashOutParsedAmount">—</strong></div>
            <div class="summary-line"><span>Customer</span><strong id="cashOutParsedCustomer">—</strong></div>
            <div class="summary-line"><span>${W()} reference</span><strong id="cashOutParsedReference">—</strong></div>
          </div>
          ${walletAppHint()}
        </div>
      </section>

      <div class="sticky-action">
        <button class="button danger" type="button" id="reviewCashOutButton">${icon("receipt_long")} Review cash-out</button>
      </div>
    </div>`;
}

// Load: the store buys load in its wallet for the customer's number and the
// customer pays cash. The wallet pays the load and its convenience fee, just
// like a cash-in send.
function loadView() {
  return `
    <div class="page view-enter">
      ${walletSwitcherMarkup()}
      <section class="wallet-strip">
        <div><span>${walletLogo()} ${W()} balance</span><strong id="loadWalletBalance">₱0.00</strong></div>
        <button class="text-button" type="button" data-action="sync-balance">Sync</button>
      </section>
      ${feeStripMarkup()}
      <section class="queue-banner" data-queue-banner hidden></section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">1</div><h3>Buy the load in ${W()}</h3></div>
        <div class="form-card card">
          <p class="auth-help" style="margin-top:0">Open ${W()}, choose <strong>Load</strong>, enter the customer’s number and pick the promo. When ${W()} shows the receipt, download or screenshot it.</p>
          <div class="receipt-actions">
            <button class="button primary" type="button" id="openWalletLoad">${icon("login")} Open ${W()}</button>
            <label class="button" for="loadReceiptInput">${icon("qr_code_scanner")} Add receipt</label>
          </div>
          <input type="file" id="loadReceiptInput" accept="image/*" multiple hidden>
          <p class="auth-help"><strong>Your ${W()} ${walletInfo().pin} stays inside ${W()}.</strong> Ledgerly never asks for it, stores it, or sends it anywhere.</p>
          ${walletAppHint()}
        </div>
      </section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">2</div><h3>Read the load receipt</h3></div>
        <div class="form-card card">
          <div class="balance-scan-preview" id="loadScanPreview" hidden>
            <img id="loadScanImage" alt="${W()} load receipt being read">
            <div class="balance-scan-copy">
              <strong id="loadScanTitle">Reading receipt…</strong>
              <span id="loadScanStatus"></span>
              <div class="balance-scan-bar"><i id="loadScanBar"></i></div>
            </div>
          </div>
          <p class="auth-help">Add a screenshot of the ${W()} load receipt. Ledgerly reads it on this device and never uploads the image.</p>
          <div class="receipt-readout">
            <div class="summary-line"><span>Load</span><strong id="loadParsedProduct">—</strong></div>
            <div class="summary-line"><span>Amount on receipt</span><strong id="loadParsedAmount">—</strong></div>
            <div class="summary-line"><span>${W()} fee charged to you</span><strong id="loadParsedFee">—</strong></div>
            <div class="summary-line"><span>Number loaded</span><strong id="loadParsedMobile">—</strong></div>
            <div class="summary-line"><span>${W()} reference</span><strong id="loadParsedReference">—</strong></div>
          </div>
        </div>
      </section>

      <div class="sticky-action">
        <button class="button primary" type="button" id="reviewLoadButton">${icon("receipt_long")} Review load</button>
        <p class="auth-help" style="margin:0;text-align:center">Check the receipt details, then record it.</p>
      </div>
    </div>`;
}

function ledgerView() {
  return `
    <div class="page view-enter">
      <section class="queue-banner" data-queue-banner hidden></section>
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
        <div class="ledger-total"><span>Cash-In · sent</span><strong id="reportCashIn">₱0.00</strong></div>
        <div class="ledger-total"><span>Cash-Out · received</span><strong id="reportCashOut">₱0.00</strong></div>
        <div class="ledger-total"><span>Load · sent</span><strong id="reportLoad">₱0.00</strong></div>
        <div class="ledger-total"><span>Service fees</span><strong id="reportFees">₱0.00</strong></div>
        <div class="ledger-total"><span>Wallet change</span><strong id="reportWalletNet">₱0.00</strong></div>
        <div class="ledger-total"><span>Cash change</span><strong id="reportCashNet">₱0.00</strong></div>
        <div class="ledger-total highlight wide"><span>Earnings</span><strong id="reportEarnings">₱0.00</strong></div>
      </div>
      <div class="report-caption" id="reportCaption" aria-live="polite">Loading report…</div>
      <p class="report-legend">Amounts follow the wallet: <strong>−</strong> is what you sent on a cash-in or load, <strong>+</strong> what you received on a cash-out. <strong>Cash</strong> is the drawer: + collected on a cash-in or load, − handed out on a cash-out. Earnings are service fees minus wallet fees you paid.</p>
      <p class="report-note" id="reportTruncated" hidden></p>
      ${ledgerWalletFilterMarkup()}
      <div class="ledger-search">${icon("search")}<input id="ledgerSearch" type="search" aria-label="Search customer or reference" placeholder="Search customer, number or reference..."></div>
      <div class="chip-row" id="ledgerFilters" role="group" aria-label="Filter transactions by type">
        ${[["all", "All"], ["in", "Cash-In"], ["out", "Cash-Out"], ["load", "Load"], ["voided", "Voided"]].map(([value, label]) =>
          `<button class="chip ${state.ledgerFilter === value ? "active" : ""}" type="button" data-filter="${value}" aria-pressed="${state.ledgerFilter === value}">${label} (0)</button>`
        ).join("")}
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

function canVoid(row) {
  return !row.voided_at && (isOwner() || row.user_id === state.user?.id);
}

function transactionCard(row) {
  const flows = recordFlows(row);
  const isIn = flows.isIn;
  const voided = Boolean(row.voided_at);
  const amount = row.amount_cents / 100;
  const fee = row.fee_cents / 100;
  const reference = escapeHtml(row.reference);
  const meta = [formatStoreTime(row.created_at), state.teamSize > 1 && row.recorded_by ? `by ${row.recorded_by}` : ""]
    .filter(Boolean).join(" · ");
  const search = `${row.customer_name} ${row.mobile} ${row.rail} ${row.reference} ${row.receipt_reference || ""} ${row.recorded_by || ""} ${row.product || ""} ${flows.isLoad ? "load" : ""}`;
  return `<article class="transaction-card card${voided ? " voided" : ""}" data-type="${flows.kind}" data-voided="${voided ? 1 : 0}" data-search="${escapeHtml(search)}" data-amount="${amount}">
    <div class="transaction-head"><div class="transaction-info"><div class="feed-icon">${icon(flows.isLoad ? "phone_iphone" : isIn ? "arrow_upward" : "arrow_downward")}</div><div><strong>${walletLogo(walletInfoForRail(row.rail).id, "small")} ${escapeHtml(row.rail)} ${kindLabel(flows.kind)}</strong>${flows.isLoad && row.product ? `<p class="txn-product">${escapeHtml(row.product)}</p>` : ""}<p>${isIn ? "To" : "From"}: ${escapeHtml(row.customer_name)} (${escapeHtml(row.mobile)})</p>${row.receipt_reference ? `<p class="txn-gcash-ref">${escapeHtml(row.rail)} ref ${escapeHtml(row.receipt_reference)}</p>` : ""}</div></div><div class="transaction-meta"><strong class="${isIn ? "wallet-down" : "wallet-up"}">${escapeHtml(row.rail)} ${signedPeso(flows.walletCents)}</strong><span>Cash ${signedPeso(flows.cashCents)} • Fee +${peso(fee)}${flows.walletFeeCents > 0 ? ` • ${escapeHtml(row.rail)} fee −${peso(flows.walletFeeCents / 100)}` : ""}</span><span>${escapeHtml(meta)}</span></div></div>
    ${voided ? `<p class="void-note">${icon("warning")} Voided${row.voided_by_name ? ` by ${escapeHtml(row.voided_by_name)}` : ""}: ${escapeHtml(row.void_reason)}</p>` : ""}
    <div class="transaction-ref"><code>${reference}</code><div style="display:flex;align-items:center;gap:6px"><span class="success-badge${voided ? " voided" : ""}">${voided ? "Voided" : "Recorded"}</span>${canVoid(row) ? `<button class="icon-button" style="width:36px;height:36px" data-void="${reference}" aria-label="Void this record">${icon("delete")}</button>` : ""}<button class="icon-button" style="width:36px;height:36px" data-print="${reference}" aria-label="Print receipt">${icon("print")}</button></div></div>
  </article>`;
}

function render(view = "dashboard") {
  state.view = view;
  if (state.dashboard) state.wallets = walletsFromDashboard(state.dashboard);
  resolveWallet();
  state.renderedWalletId = state.walletId;
  app.innerHTML = view === "dashboard" ? dashboardView()
    : view === "cash-in" ? cashInView()
    : view === "cash-out" ? cashOutView()
    : view === "load" ? loadView()
    : ledgerView();

  document.querySelectorAll(".nav-item").forEach(item => {
    const active = item.dataset.view === view;
    item.classList.toggle("active", active);
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  bindView(view);
  bindWalletSwitcher(view);
  paintQueueBanners();
  window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function bindView(view) {
  document.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => render(button.dataset.go)));
  document.querySelector(".notification-button")?.addEventListener("click", openNotifications);
  if (state.dashboard) paintDashboard(state.dashboard);
  loadAccountDashboard();

  if (view === "dashboard") {
    const eyeToggle = document.getElementById("eyeToggle");
    eyeToggle?.addEventListener("click", () => {
      state.hideBalances = !state.hideBalances;
      if (state.dashboard) paintDashboard(state.dashboard);
      eyeToggle.setAttribute("aria-label", state.hideBalances ? "Show balance" : "Hide balance");
      eyeToggle.innerHTML = `${icon(state.hideBalances ? "visibility_off" : "visibility")}`;
    });
    document.getElementById("securityStripButton")?.addEventListener("click", openAccountCenter);
    wireInstallCard();
    document.getElementById("showWalletQrButton")?.addEventListener("click", openWalletQr);
    document.getElementById("syncBalanceButton")?.addEventListener("click", openBalanceSync);
    document.getElementById("editWalletButton")?.addEventListener("click", openWalletManager);
    document.getElementById("editFeesButton")?.addEventListener("click", openFeeSettings);
    document.getElementById("setupWalletButton")?.addEventListener("click", openWalletSettings);
    document.getElementById("teamButton")?.addEventListener("click", openTeam);
    document.getElementById("shiftHistoryButton")?.addEventListener("click", openShiftHistory);
    loadSecurityStatus();
  }

  if (view === "cash-in") bindCashIn();
  if (view === "cash-out") bindCashOut();
  if (view === "load") bindLoad();
  if (view === "ledger") bindLedger();
}

function paintSecurityStrip(level, message) {
  const strip = document.getElementById("securityStrip");
  if (!strip) return;
  // The strip only appears when something needs attention.
  strip.hidden = level === "ok";
  strip.classList.remove("ok", "warn", "critical");
  strip.classList.add(level);
  const iconElement = document.getElementById("securityStripIcon");
  if (iconElement) iconElement.innerHTML = icon(level === "ok" ? "verified_user" : "warning");
  const text = document.getElementById("securityStripText");
  if (text) text.textContent = message;
}

async function loadSecurityStatus() {
  if (!document.getElementById("securityStripText") || state.offline) return;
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

function paintDashboard(data) {
  state.wallets = walletsFromDashboard(data);
  const wallet = resolveWallet();
  // The wallet shown changed (for example the owner turned one off), or the
  // switcher should appear or disappear: draw the screen again.
  const switcherShown = Boolean(document.querySelector(".wallet-switch"));
  const switcherWanted = enabledWallets().length > 1 && state.view !== "ledger";
  if (state.renderedWalletId !== state.walletId || switcherShown !== switcherWanted) {
    render(state.view);
    return;
  }
  document.querySelectorAll("[data-wallet-balance]").forEach(element => {
    const entry = state.wallets.find(item => item.id === element.dataset.walletBalance);
    element.textContent = state.hideBalances ? "₱•••" : peso((entry?.balanceCents || 0) / 100);
  });
  state.teamSize = Number(data.teamSize) || 1;
  const totals = data.todayTotals || {};
  const recentTransactions = Array.isArray(data.recentTransactions) ? data.recentTransactions : [];
  const balanceText = state.hideBalances ? "₱•••,•••.••" : peso((wallet?.balanceCents || 0) / 100);
  ["dashboardWalletBalance", "cashInWalletBalance", "cashOutWalletBalance", "loadWalletBalance"].forEach(id => {
    const element = document.getElementById(id);
    if (element) element.textContent = balanceText;
  });
  const identity = document.getElementById("walletIdentity");
  if (identity) {
    identity.textContent = wallet
      ? [wallet.displayName || `${W()} wallet`, wallet.mobile].filter(Boolean).join(" · ")
      : "Set up your wallet";
  }
  const synced = document.getElementById("walletSyncedAt");
  if (synced) {
    synced.textContent = state.offline
      ? "Offline · showing last saved data"
      : wallet?.balanceSyncedAt ? `Synced ${timeAgo(wallet.balanceSyncedAt)}` : "Balance not synced";
  }
  const setText = (id, text) => {
    const element = document.getElementById(id);
    if (element) element.textContent = text;
  };
  setText("dashboardFees", `+${peso((totals.fees_cents || 0) / 100)}`);
  const count = (Number(totals.in_count) || 0) + (Number(totals.out_count) || 0) + (Number(totals.load_count) || 0);
  setText("dashboardTxnCount", `${count} transaction${count === 1 ? "" : "s"}${totals.voided_count ? ` · ${totals.voided_count} voided` : ""}${totals.wallet_fees_cents > 0 ? ` · wallet fees −${peso(totals.wallet_fees_cents / 100)}` : ""}`);
  setText("dashboardTodayIn", `${peso((totals.cash_in_cents || 0) / 100)} sent (cash-in)`);
  setText("dashboardTodayOut", `${peso((totals.cash_out_cents || 0) / 100)} received (cash-out)`);
  setText("dashboardTodayLoad", `${peso((totals.load_cents || 0) / 100)} load sent`);
  if (data.today) setText("dashboardTodayLabel", formatReportDate(data.today));
  document.querySelectorAll("[data-fee-summary]").forEach(element => {
    element.textContent = feeRulesSummary();
  });
  setText("cashOutNumber", wallet?.mobile || `${W()} number not saved`);
  setText("cashInWalletName", wallet?.displayName || W());
  const setupAlert = document.getElementById("walletSetupAlert");
  if (setupAlert) setupAlert.hidden = Boolean(wallet?.displayName && wallet?.mobile && wallet?.hasQr);
  const qrTile = document.getElementById("dashboardQr");
  if (qrTile && !qrTile.querySelector("img")) {
    qrTile.innerHTML = icon("qr_code_2");
    if (wallet?.hasQr && !state.offline) loadWalletQrImage();
  }
  const recent = document.getElementById("recentLedgerList");
  if (recent) {
    recent.innerHTML = recentTransactions.length
      ? recentTransactions.map(feedItem).join("")
      : '<div class="demo-login">No transactions yet.</div>';
  }
  paintShiftCard(data.shift || null);
  paintSubscriptionBanner(data.subscription);
}

async function loadAccountDashboard() {
  try {
    const response = await fetch("/api/dashboard");
    if (isOfflineResponse(response)) throw offlineError();
    if (response.status === 401) {
      // The session ended (expired, signed out elsewhere, or removed from the
      // store). Saved offline records stay on the phone for the next sign-in.
      state.user = null;
      state.dashboard = null;
      clearProfile();
      closeModal();
      showLogin();
      showToast("Please sign in again.");
      return;
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load your wallet.");
    state.offline = false;
    state.dashboard = data;
    saveProfile();
    paintDashboard(data);
    if (loadQueue().some(item => !item.error)) syncQueue({ quiet: true });
  } catch (error) {
    if (error.offline || navigator.onLine === false) {
      state.offline = true;
      if (state.dashboard) paintDashboard(state.dashboard);
      return;
    }
    showToast(error.message || "Could not load your wallet.");
  }
}

function bindCashIn() {
  document.querySelectorAll('[data-action="sync-balance"]').forEach(button => button.addEventListener("click", openBalanceSync));
  document.querySelector("[data-open-fees]")?.addEventListener("click", openFeeSettings);
  document.getElementById("openGcashCashIn")?.addEventListener("click", openWalletApp);
  const input = document.getElementById("cashInReceiptInput");
  input?.addEventListener("change", event => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    handleReceiptFiles("in", files);
  });
  document.getElementById("reviewCashInButton")?.addEventListener("click", () => openTransactionReview("in", null));

  const cashInput = document.getElementById("planCash");
  const choices = Array.from(document.querySelectorAll("[data-plan-included]"));
  if (state.cashInPlan) {
    // Another wallet can have other fee tiers, so the plan is worked out again.
    state.cashInPlan = computeCashInPlan(state.cashInPlan.cash, state.cashInPlan.included);
  }
  if (state.cashInPlan) {
    cashInput.value = state.cashInPlan.cash.toFixed(2);
    choices.forEach(choice => choice.classList.toggle("active", choice.dataset.planIncluded === (state.cashInPlan.included ? "yes" : "no")));
  }
  const update = () => {
    const chosen = choices.find(choice => choice.classList.contains("active"));
    const cash = Number(String(cashInput.value || "").replace(/[^\d.]/g, ""));
    state.cashInPlan = chosen && cash > 0 ? computeCashInPlan(cash, chosen.dataset.planIncluded === "yes") : null;
    paintCashInPlan();
  };
  cashInput?.addEventListener("input", update);
  choices.forEach(choice => choice.addEventListener("click", () => {
    choices.forEach(item => {
      item.classList.toggle("active", item === choice);
      item.setAttribute("aria-pressed", String(item === choice));
    });
    update();
  }));
  paintCashInPlan();
}

// How much to send in GCash for the cash a customer hands over. With the fee
// included, the fee comes out of that cash, so the send amount is the cash
// minus the tier fee for the send amount (solved by iteration, because the
// fee depends on the amount). Without it, the fee is collected on top.
function computeCashInPlan(cash, included) {
  const handed = round2(cash);
  if (!(handed > 0)) return null;
  if (!included) {
    const fee = computeServiceFee(handed);
    return { cash: handed, included: false, send: handed, fee, collect: round2(handed + fee) };
  }
  let send = round2(handed - computeServiceFee(handed));
  for (let step = 0; step < 8; step++) {
    const next = round2(handed - computeServiceFee(send));
    if (next === send) break;
    send = next;
  }
  if (!(send > 0)) return null;
  return { cash: handed, included: true, send, fee: round2(handed - send), collect: handed };
}

function paintCashInPlan() {
  const result = document.getElementById("cashInPlanResult");
  if (!result) return;
  const plan = state.cashInPlan;
  if (!plan) {
    result.innerHTML = `<p class="auth-help" style="margin:0">Enter the cash and answer the fee question to see exactly how much to send in ${W()}.</p>`;
    return;
  }
  result.innerHTML = `
    <div class="summary-line total"><span>Send in ${W()}</span><strong>${peso(plan.send)}</strong></div>
    <div class="summary-line"><span>Service fee you keep</span><strong>${peso(plan.fee)}</strong></div>
    <div class="summary-line"><span>Cash to collect</span><strong>${peso(plan.collect)}</strong></div>
    <p class="auth-help" style="margin:0">${plan.included
      ? `The ${peso(plan.fee)} fee comes out of the customer’s ${peso(plan.cash)}.`
      : `The customer pays the ${peso(plan.fee)} fee on top of ${peso(plan.cash)}.`}</p>`;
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
  document.getElementById("openGcashCashOut")?.addEventListener("click", openWalletApp);
  const input = document.getElementById("cashOutReceiptInput");
  input?.addEventListener("change", event => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    handleReceiptFiles("out", files);
  });
  document.getElementById("reviewCashOutButton")?.addEventListener("click", () => openTransactionReview("out", null));
  document.getElementById("showCashOutQr")?.addEventListener("click", openWalletQr);
}

function bindLoad() {
  document.querySelectorAll('[data-action="sync-balance"]').forEach(button => button.addEventListener("click", openBalanceSync));
  document.querySelector("[data-open-fees]")?.addEventListener("click", openFeeSettings);
  document.getElementById("openWalletLoad")?.addEventListener("click", openWalletApp);
  const input = document.getElementById("loadReceiptInput");
  input?.addEventListener("change", event => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    handleReceiptFiles("load", files);
  });
  document.getElementById("reviewLoadButton")?.addEventListener("click", () => openTransactionReview("load", null));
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
  if (!isOwner()) {
    return `<div class="fee-strip">
      <div class="fee-strip-icon">${icon("payments")}</div>
      <div class="fee-strip-copy"><strong>${W()} service fees</strong><span data-fee-summary>${escapeHtml(feeRulesSummary())}</span></div>
    </div>`;
  }
  return `<button class="fee-strip" type="button" data-open-fees aria-label="Edit service fees">
    <div class="fee-strip-icon">${icon("payments")}</div>
    <div class="fee-strip-copy"><strong>${W()} service fees</strong><span data-fee-summary>${escapeHtml(feeRulesSummary())}</span></div>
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
  return type === "load" ? "load" : type === "in" ? "cashIn" : "cashOut";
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
  set("ParsedProduct", parsed?.product || "");
  set("ParsedMobile", parsed?.mobile ? formatMobileDisplay(parsed.mobile) : "");
}

function mergeReceiptParses(results) {
  const valid = results.filter(Boolean);
  if (!valid.length) return {};
  const withAmount = valid.filter(result => result.amount !== null && result.amount !== undefined);
  const base = (withAmount.length ? withAmount : valid)
    .slice()
    .sort((a, b) => (Number(b.confidence) || 0) - (Number(a.confidence) || 0))[0];
  const merged = { ...base };
  for (const key of ["amount", "fee", "reference", "recipient", "mobile", "date", "status", "product"]) {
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
    showToast(`Choose a screenshot image of the ${W()} receipt.`);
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

function readReviewValues(type) {
  const amount = round2(String(document.getElementById("reviewAmountInput")?.value || "").replace(/[^\d.]/g, ""));
  const fee = Math.max(0, round2(String(document.getElementById("reviewFeeInput")?.value || "").replace(/[^\d.]/g, "")));
  const name = document.getElementById("reviewNameInput")?.value.trim() || "";
  const mobileRaw = document.getElementById("reviewMobileInput")?.value.trim() || "";
  const gcashRef = document.getElementById("reviewGcashRefInput")?.value.trim() || "";
  const product = document.getElementById("reviewProductInput")?.value.replace(/\s+/g, " ").trim() || "";
  const isLoad = type === "load";
  // A load sends wallet money for the customer like a cash-in, so it counts
  // as one for the wallet, the wallet fee and the cash.
  const isIn = type === "in" || isLoad;
  // What the wallet charged the store for a cash-in or load send; it comes
  // off the wallet balance, not the customer's cash.
  const walletFee = isIn
    ? Math.max(0, round2(String(document.getElementById("reviewWalletFeeInput")?.value || "").replace(/[^\d.]/g, "")))
    : 0;
  // The receipt amount is what actually left (cash-in, load) or reached
  // (cash-out) the wallet, so it is always the amount recorded. The fee only
  // changes the cash: collected on top for a cash-in or load, kept back on a
  // cash-out.
  const cashCollected = isIn ? round2(amount + fee) : Math.max(0, round2(amount - fee));
  return {
    amount,
    fee,
    name,
    mobile: normalizeMobileDigits(mobileRaw),
    mobileDisplay: formatMobileDisplay(mobileRaw),
    gcashRef,
    product,
    isIn,
    isLoad,
    walletFee,
    cashCollected
  };
}

function ledgerlyReceiptMarkup(details) {
  return `<div class="receipt-sheet">
    <div class="receipt-brand"><strong>Ledgerly</strong><span>${escapeHtml(details.title || "Transaction Receipt")}</span></div>
    ${details.status ? `<div class="receipt-line"><span>Status</span><strong>${escapeHtml(details.status)}</strong></div>` : ""}
    <div class="receipt-line"><span>Reference</span><strong>${escapeHtml(details.reference || "Generated on save")}</strong></div>
    ${details.time ? `<div class="receipt-line"><span>Date</span><strong>${escapeHtml(details.time)}</strong></div>` : ""}
    ${details.walletName ? `<div class="receipt-line"><span>Wallet</span><strong>${escapeHtml(details.walletName)}</strong></div>` : ""}
    ${details.product ? `<div class="receipt-line"><span>Load</span><strong>${escapeHtml(details.product)}</strong></div>` : ""}
    <div class="receipt-line"><span>Customer</span><strong>${escapeHtml(details.name || "Customer")}</strong></div>
    <div class="receipt-line"><span>${escapeHtml(details.mobileLabel || `${details.walletName || "Wallet"} number`)}</span><strong>${escapeHtml(details.mobile || "—")}</strong></div>
    ${details.gcashRef ? `<div class="receipt-line"><span>${escapeHtml(details.walletName || "Wallet")} reference</span><strong>${escapeHtml(details.gcashRef)}</strong></div>` : ""}
    ${details.cashier ? `<div class="receipt-line"><span>Cashier</span><strong>${escapeHtml(details.cashier)}</strong></div>` : ""}
    <div class="receipt-line"><span>${escapeHtml(details.amountLabel || "Amount")}</span><strong>${peso(details.amount)}</strong></div>
    <div class="receipt-line"><span>Service fee</span><strong>${peso(details.fee)}</strong></div>
    <div class="receipt-total"><span>${escapeHtml(details.totalLabel || "Total")}</span><strong>${peso(details.total)}</strong></div>
  </div>`;
}

// Words that change with the kind of record, for the review sheet and receipts.
function kindWords(kind, walletName = W()) {
  if (kind === "load") {
    return {
      title: "Load Receipt", recorded: "Load Recorded", review: "Review load", record: "Record load",
      sent: "Load amount", receiptLine: `Load amount (receipt)`, total: "Cash to collect", totalSaved: "Cash collected",
      mobileLabel: "Number loaded"
    };
  }
  if (kind === "out") {
    return {
      title: "Cash-Out Receipt", recorded: "Cash-Out Recorded", review: "Review cash-out", record: "Record cash-out",
      sent: `${walletName} received`, receiptLine: `${walletName} received (receipt)`, total: "Cash to hand", totalSaved: "Cash handed",
      mobileLabel: `${walletName} number`
    };
  }
  return {
    title: "Cash-In Receipt", recorded: "Cash-In Recorded", review: "Review cash-in", record: "Record cash-in",
    sent: `${walletName} sent`, receiptLine: `${walletName} sent (receipt)`, total: "Cash to collect", totalSaved: "Cash collected",
    mobileLabel: `${walletName} number`
  };
}

function updateReviewPreview(type) {
  const values = readReviewValues(type);
  const words = kindWords(type);
  const totals = document.getElementById("reviewTotals");
  if (totals) {
    totals.innerHTML = `
      <div class="summary-line"><span>${escapeHtml(words.receiptLine)}</span><strong>${peso(values.amount)}</strong></div>
      <div class="summary-line"><span>Service fee</span><strong>${values.isIn ? "+" : "−"}${peso(values.fee)}</strong></div>
      <div class="summary-line total"><span>${values.isIn ? "Customer pays cash" : "Cash to hand"}</span><strong>${peso(values.cashCollected)}</strong></div>
      ${values.walletFee > 0 ? `<div class="summary-line"><span>${W()} fee (from your balance)</span><strong>−${peso(values.walletFee)}</strong></div>
      <div class="summary-line"><span>${W()} balance goes down by</span><strong>${peso(round2(values.amount + values.walletFee))}</strong></div>` : ""}
    `;
  }
  const planNote = document.getElementById("reviewPlanNote");
  if (planNote) {
    const plan = type === "in" ? state.cashInPlan : null;
    const mismatch = plan && values.amount > 0 && Math.abs(values.amount - plan.send) >= 0.005;
    planNote.hidden = !plan;
    planNote.className = mismatch ? "review-plan mismatch" : "review-plan";
    planNote.textContent = !plan ? ""
      : mismatch
        ? `Check this: the plan was to send ${peso(plan.send)} for ${peso(plan.cash)} cash, but the receipt shows ${peso(values.amount)}. Record what the receipt shows and collect ${peso(values.cashCollected)}.`
        : `Matches the plan: ${peso(plan.cash)} cash, fee ${plan.included ? "included" : "on top"}.`;
  }
  const receipt = document.getElementById("reviewReceipt");
  if (receipt) {
    receipt.innerHTML = ledgerlyReceiptMarkup({
      title: words.title,
      reference: "",
      walletName: W(),
      product: values.isLoad ? values.product : "",
      name: values.name || (values.isLoad ? "Load customer" : `${W()} customer`),
      mobile: values.mobileDisplay,
      mobileLabel: words.mobileLabel,
      gcashRef: values.gcashRef,
      amountLabel: words.sent,
      amount: values.amount,
      fee: values.fee,
      totalLabel: words.total,
      total: values.cashCollected
    });
  }
}

function openTransactionReview(type, parsed) {
  const isLoad = type === "load";
  const isIn = type === "in" || isLoad;
  const words = kindWords(type);
  const plan = type === "in" ? state.cashInPlan : null;
  let parsedAmount = parsed && parsed.amount !== null && parsed.amount !== undefined ? Number(parsed.amount) : 0;
  if (!parsedAmount && plan) parsedAmount = plan.send;
  const matchesPlan = plan && Math.abs(parsedAmount - plan.send) < 0.005;
  // The fee on a wallet receipt is what the wallet charged, never this
  // store's service fee: that comes from the cash-in plan or the fee tiers.
  // On a cash-in or load it is the store's cost (the wallet fee field: a
  // load's convenience fee, say); on a cash-out the customer paid it, so it is
  // not recorded.
  const parsedFee = matchesPlan ? plan.fee : computeServiceFee(parsedAmount);
  const receiptWalletFee = isIn && parsed && Number(parsed.fee) > 0 ? Number(parsed.fee) : 0;
  const name = parsed?.recipient || "";
  const mobile = parsed?.mobile || "";
  const gcashRef = parsed?.reference || "";
  const product = parsed?.product || "";
  const eyebrow = isLoad ? "Load receipt · fee · Ledgerly receipt" : isIn ? "Receipt · fee · Ledgerly receipt" : "Received receipt · Ledgerly receipt";
  openModal(`
    <div class="sheet-header"><div><h3>${words.review}</h3><span class="eyebrow">${W()} · ${eyebrow}</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <p class="review-plan" id="reviewPlanNote" hidden></p>
    <div class="form-card card" style="box-shadow:none;border:0;padding:0">
      ${isLoad ? `<div class="field"><label for="reviewProductInput">Load / promo</label><div class="input-wrap">${icon("phone_iphone")}<input id="reviewProductInput" maxlength="80" autocomplete="off" value="${escapeHtml(product)}" placeholder="e.g. Regular load, GOSURF50"></div></div>` : ""}
      <div class="field"><label for="reviewAmountInput">Amount on receipt</label><div class="input-wrap amount-input"><span class="currency">PHP</span><input id="reviewAmountInput" inputmode="decimal" autocomplete="off" aria-label="Amount on receipt" value="${parsedAmount ? parsedAmount.toFixed(2) : ""}" placeholder="0.00"></div>${isLoad ? `<small class="fee-rule-hint">The load price, without ${W()}’s convenience fee.</small>` : ""}</div>
      <div class="field"><label for="reviewFeeInput">Service fee</label><div class="input-wrap"><span class="currency">PHP</span><input id="reviewFeeInput" inputmode="decimal" autocomplete="off" aria-label="Service fee" value="${parsedFee ? parsedFee.toFixed(2) : "0.00"}"></div><small class="fee-rule-hint">${isLoad ? "What you charge the customer on top of the load. " : ""}Tier fee: ${escapeHtml(feeRulesSummary())}. Change it if this customer pays a different fee.</small></div>
      ${isIn ? `<div class="field"><label for="reviewWalletFeeInput">${W()} fee charged to you</label><div class="input-wrap"><span class="currency">PHP</span><input id="reviewWalletFeeInput" inputmode="decimal" autocomplete="off" aria-label="${W()} fee charged to you" value="${receiptWalletFee.toFixed(2)}"></div><small class="fee-rule-hint">${isLoad
        ? `${W()}’s convenience fee on the load receipt. It comes off your ${W()} balance; the customer's cash does not change.`
        : `Only if ${W()} charged you for this send (it shows on its receipt, e.g. a bank transfer fee). It comes off your ${W()} balance; the customer's cash does not change.`}</small></div>` : ""}
      <div class="field"><label for="reviewNameInput">Customer name${isLoad ? " (optional)" : ""}</label><div class="input-wrap">${icon("person")}<input id="reviewNameInput" maxlength="80" autocomplete="off" value="${escapeHtml(name)}" placeholder="Customer name"></div></div>
      <div class="field"><label for="reviewMobileInput">${isLoad ? "Number loaded" : `Customer ${W()} number`}</label><div class="input-wrap">${icon("phone_iphone")}<input id="reviewMobileInput" type="tel" inputmode="tel" maxlength="20" autocomplete="off" value="${escapeHtml(formatMobileDisplay(mobile))}" placeholder="09XX XXX XXXX"></div></div>
      <div class="field"><label for="reviewGcashRefInput">${W()} reference</label><div class="input-wrap">${icon("tag")}<input id="reviewGcashRefInput" maxlength="40" autocomplete="off" value="${escapeHtml(gcashRef)}" placeholder="From the ${W()} receipt"></div><small class="fee-rule-hint">Saved with the record so the same receipt can’t be recorded twice.</small></div>
    </div>
    <div class="review-totals" id="reviewTotals"></div>
    <div class="receipt-preview" style="margin-top:12px"><div id="reviewReceipt"></div></div>
    <p class="login-error" id="reviewError" aria-live="polite"></p>
    <button class="button primary" type="button" style="width:100%" id="recordReviewedTransaction">${icon("check_circle")} ${words.record}</button>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  const amountInput = document.getElementById("reviewAmountInput");
  const feeInput = document.getElementById("reviewFeeInput");
  let feeEdited = false;
  amountInput?.addEventListener("input", () => {
    if (!feeEdited && feeInput) {
      const amount = foldFeeAmount(amountInput.value);
      const planFee = plan && Math.abs(amount - plan.send) < 0.005 ? plan.fee : null;
      feeInput.value = (planFee ?? computeServiceFee(amount)).toFixed(2);
    }
    updateReviewPreview(type);
  });
  feeInput?.addEventListener("input", () => {
    feeEdited = true;
    updateReviewPreview(type);
  });
  ["reviewNameInput", "reviewMobileInput", "reviewGcashRefInput", "reviewWalletFeeInput", "reviewProductInput"]
    .forEach(id => document.getElementById(id)?.addEventListener("input", () => updateReviewPreview(type)));
  updateReviewPreview(type);
  document.getElementById("recordReviewedTransaction").addEventListener("click", () => recordReviewedTransaction(type));
}

function newClientId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
}

function normalizeGcashRef(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function recordReviewedTransaction(type) {
  const values = readReviewValues(type);
  const error = document.getElementById("reviewError");
  const button = document.getElementById("recordReviewedTransaction");
  if (values.amount <= 0) {
    error.textContent = `Enter the amount shown on the ${W()} receipt.`;
    return;
  }
  if (!values.isIn && values.fee > values.amount) {
    error.textContent = "The fee cannot be more than the amount received.";
    return;
  }
  if (values.mobile.length < 7) {
    error.textContent = values.isLoad ? "Enter the number the load was sent to." : `Enter the customer's ${W()} number.`;
    return;
  }
  // A load receipt often shows only the number, so a load's name is optional.
  if (!values.name && !values.isLoad) {
    error.textContent = "Enter the customer's name.";
    return;
  }
  const gcashRef = normalizeGcashRef(values.gcashRef);
  const walletId = state.walletId;
  if (gcashRef && loadQueue().some(item =>
    (item.draft.wallet || "gcash") === walletId &&
    normalizeGcashRef(item.draft.receiptReference ?? item.draft.gcashReference) === gcashRef)) {
    error.textContent = `This ${W()} receipt is already saved on this phone and waiting to sync.`;
    return;
  }
  const customerName = values.name || (values.isLoad ? "Load customer" : "");
  const draft = {
    wallet: walletId,
    type,
    customerName,
    mobile: values.mobileDisplay || values.mobile,
    amount: values.amount,
    fee: values.fee,
    walletFee: values.walletFee,
    receiptReference: values.gcashRef,
    clientId: newClientId()
  };
  if (values.isLoad) draft.product = values.product;
  const details = {
    walletName: W(),
    type,
    name: customerName,
    mobile: values.mobileDisplay || values.mobile,
    gcashRef: values.gcashRef,
    product: values.isLoad ? values.product : "",
    amount: values.amount,
    fee: values.fee,
    cashCollected: values.cashCollected
  };
  button.disabled = true;
  error.textContent = "";
  try {
    let data;
    try {
      data = await recordTransaction(draft);
    } catch (recordError) {
      if (!recordError.offline) throw recordError;
      // No connection: keep the record on this phone and sync it later. The
      // client id makes the later upload safe to retry.
      enqueueTransaction(draft, details);
      closeModal();
      if (type === "in") state.cashInPlan = null;
      showRecordedReceipt({ reference: "", pending: true }, details);
      return;
    }
    closeModal();
    if (type === "in") state.cashInPlan = null;
    await loadAccountDashboard();
    if (document.getElementById("transactionList")) refreshLedger();
    if (document.getElementById("cashInPlanResult")) render("cash-in");
    showRecordedReceipt(data, details);
  } catch (recordError) {
    error.textContent = recordError.message || "Could not record the transaction.";
  } finally {
    button.disabled = false;
  }
}

function showRecordedReceipt(data, details) {
  const kind = recordKind(details);
  const isIn = kind !== "out";
  const words = kindWords(kind, details.walletName || W());
  const message = kind === "load"
    ? `${peso(details.amount)} load${details.product ? ` (${details.product})` : ""} sent to ${details.mobile}. Collect ${peso(details.cashCollected)} cash.`
    : isIn
      ? `${peso(details.amount)} sent to ${details.mobile}. Collect ${peso(details.cashCollected)} cash.`
      : `${peso(details.cashCollected)} cash to hand; ${peso(details.amount)} received from ${details.mobile}.`;
  openModal(`
    <div class="success-screen">
      <div class="success-icon">${icon(data.pending ? "pending" : "check_circle")}</div>
      <h3>${data.pending ? "Saved offline" : words.recorded}</h3>
      <p>${escapeHtml(message)}</p>
      ${data.pending ? "<p class=\"auth-help\">No connection right now. Ledgerly kept this record on this phone and will sync it automatically when you are back online.</p>" : ""}
    </div>
    <div class="receipt-preview" style="margin-top:12px">
      ${ledgerlyReceiptMarkup({
        title: words.title,
        status: data.pending ? "Waiting to sync" : "",
        reference: data.pending ? "Assigned when synced" : data.reference,
        time: formatStoreTime(data.created_at || new Date().toISOString()),
        name: details.name,
        mobile: details.mobile,
        mobileLabel: words.mobileLabel,
        walletName: details.walletName,
        product: details.product,
        gcashRef: details.gcashRef,
        cashier: state.teamSize > 1 ? state.user?.name : "",
        amountLabel: words.sent,
        amount: details.amount,
        fee: details.fee,
        totalLabel: words.total,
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

// Prints a standalone page: a pop-up in the browser, Android's print screen in
// the app (mobile/native.js), where pop-ups and window.print() do not exist.
function printDocument(html, features, blockedMessage) {
  if (window.LedgerlyNative) {
    window.LedgerlyNative.print(html).catch(error => showToast(error.message));
    return;
  }
  const printWindow = window.open("", "_blank", features);
  if (!printWindow) {
    showToast(blockedMessage);
    return;
  }
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}

function printReceiptElement(sheet) {
  const receipt = sheet.outerHTML;
  printDocument(`<!doctype html><html><head><title>Ledgerly Receipt</title><style>body{font-family:Arial,sans-serif;padding:24px}.receipt-sheet{max-width:320px;margin:auto}.receipt-brand{text-align:center;border-bottom:1px dashed #333;padding-bottom:12px;margin-bottom:12px}.receipt-brand strong,.receipt-brand span{display:block}.receipt-line,.receipt-total{display:flex;justify-content:space-between;gap:12px;margin:8px 0;font-size:12px}.receipt-total{border-top:1px dashed #333;padding-top:10px;font-size:16px}@media print{body{padding:0}}</style></head><body>${receipt}</body></html>`, "width=420,height=700", "Allow pop-ups to print the receipt.");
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
    const walletId = state.walletId;
    const response = await fetch(`/api/wallet/qr?wallet=${walletId}`);
    const data = await response.json();
    if (!response.ok || !data.qr) throw new Error(data.error || "Could not load your QR.");
    // The cashier may have switched wallets while the image loaded.
    if (walletId !== state.walletId || !document.contains(tile)) return;
    tile.innerHTML = `<img alt="Your ${W()} QR" src="${data.qr}">`;
  } catch (error) {
    tile.innerHTML = icon("qr_code_2");
    showToast(error.message || `Could not load your ${W()} QR.`);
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
  // Called from a click handler the first argument is an event, not a draft.
  if (draft instanceof Event) draft = {};
  if (draft.walletId && draft.walletId !== state.walletId) selectWallet(draft.walletId);
  const wallet = state.wallet || {};
  const displayName = draft.displayName !== undefined ? draft.displayName : wallet.displayName || state.user?.name || "";
  const mobile = draft.mobile !== undefined ? draft.mobile : wallet.mobile || "";
  openModal(`
    <div class="sheet-header"><div><h3>${walletLogo()} ${W()} wallet</h3><span class="eyebrow">Your receiving account</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <form id="walletForm" class="form-card card" style="box-shadow:none;border:0;padding:0">
      <div class="field"><label for="walletName">${W()} account name</label><div class="input-wrap">${icon("person")}<input id="walletName" maxlength="60" autocomplete="name" value="${escapeHtml(displayName)}" required></div></div>
      <div class="field"><label for="walletMobile">${W()} number</label><div class="input-wrap">${icon("phone_iphone")}<input id="walletMobile" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="09XX XXX XXXX" value="${escapeHtml(mobile)}"></div></div>
      <div class="field">
        <label for="walletQrInput">${W()} QR</label>
        <label class="qr-upload" for="walletQrInput">
          <div class="wallet-qr-image" id="walletQrUploadPreview">${draft.selectedQr ? `<img alt="Selected ${W()} QR" src="${draft.selectedQr}">` : wallet.hasQr ? icon("qr_code_2") : icon("add_circle")}</div>
          <div><strong>${wallet.hasQr ? "Replace your QR" : `Upload your ${W()} QR`}</strong><span id="walletQrStatus" aria-live="polite">PNG, JPEG or WebP. Use the QR customers send payments to.</span></div>
        </label>
        <input id="walletQrInput" type="file" accept="image/png,image/jpeg,image/webp" hidden>
        <button class="button scan-qr-button" type="button" id="scanWalletQr">${icon("qr_code_2")} Scan QR with camera</button>
      </div>
      <p class="login-error" id="walletError" aria-live="polite"></p>
      <button class="button primary" type="submit">${icon("save")} Save wallet</button>
    </form>
    <p class="auth-help">Ledgerly stores the QR image and number only. Never share your ${walletInfo().pin} or the OTP sent to your phone.</p>
  `);

  let selectedQr = draft.selectedQr || "";
  const preview = document.getElementById("walletQrUploadPreview");
  const qrStatus = document.getElementById("walletQrStatus");
  if (draft.qrScanned) qrStatus.textContent = `QR scanned. Verify it is your ${W()} receive QR, then save.`;
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  document.getElementById("scanWalletQr").addEventListener("click", () => {
    const scanDraft = {
      displayName: document.getElementById("walletName").value,
      mobile: document.getElementById("walletMobile").value,
      selectedQr,
      walletId: state.walletId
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
      preview.innerHTML = `<img alt="Selected ${W()} QR" src="${selectedQr}">`;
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
      error.textContent = `Enter the name and mobile number on your ${W()} account.`;
      return;
    }
    error.textContent = "";
    const button = bottomSheet.querySelector('button[type="submit"]');
    button.disabled = true;
    const walletId = state.walletId;
    try {
      const response = await fetch("/api/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet: walletId, displayName, mobile, ...(selectedQr ? { qr: selectedQr } : {}) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save your wallet.");
      closeModal();
      selectWallet(walletId);
      await loadAccountDashboard();
      showToast(`${data.wallet?.name || W()} wallet saved`);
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

// How a screenshot is read. Screenshots arrive at every size: a phone's own
// 1080-pixel capture, or a 400–600-pixel copy squeezed by a chat app.
// Tesseract reads best when text is about 20–60 pixels tall: it drops a
// 90-pixel headline amount outright, and small print loses digits. So each
// screenshot is read more than once, at different sizes, and the reads are
// merged field by field (see mergeReceiptReads / mergeBalanceReads): the value
// most reads agree on wins.
const OCR_PLANS = [
  // Sparse-text layout at a size where headline amounts fit: finds the big
  // "₱500.00" that block layout skips, and keeps body text about 25 pixels tall.
  { width: 760, psm: 11 },
  // Block layout with more pixels: keeps each label beside its value.
  { width: 1000 },
  // Local contrast as one column of rows, most pixels: light text on dark or
  // coloured backgrounds becomes dark on white, faint grey labels darken.
  { width: 1280, contrast: true, psm: 4 }
];
// Megapixels a single read may use; long scrolling screenshots are scaled down.
const OCR_MAX_PIXELS = 6000000;

function prepareOcrCanvas(image, plan = {}) {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  let scale = Math.min(3, (plan.width || width) / width);
  scale = Math.min(scale, Math.sqrt(OCR_MAX_PIXELS / (width * height)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser cannot read screenshots.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  const gray = new Uint8ClampedArray(canvas.width * canvas.height);
  for (let index = 0, pixel = 0; index < data.length; index += 4, pixel++) {
    gray[pixel] = 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
  }
  const output = plan.contrast ? normalizeLocalContrast(gray, canvas.width, canvas.height) : gray;
  for (let index = 0, pixel = 0; index < data.length; index += 4, pixel++) {
    const value = plan.invert ? 255 - output[pixel] : output[pixel];
    data[index] = value;
    data[index + 1] = value;
    data[index + 2] = value;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

// Stretches each neighbourhood between its darkest and lightest pixel so the
// text is black on white, whatever its colours. A neighbourhood whose
// background is dark (dark mode, a coloured header) is flipped first. Block
// statistics keep it fast enough for a phone: the min, max and mean of 16-pixel
// blocks, widened to their 5×5 neighbourhood (about 80 pixels) and blended
// between block centres.
function normalizeLocalContrast(gray, width, height) {
  const size = 16;
  const columns = Math.ceil(width / size);
  const rows = Math.ceil(height / size);
  const blockMin = new Uint8Array(columns * rows).fill(255);
  const blockMax = new Uint8Array(columns * rows);
  const blockSum = new Float64Array(columns * rows);
  const blockCount = new Uint32Array(columns * rows);
  for (let y = 0; y < height; y++) {
    const row = ((y / size) | 0) * columns;
    for (let x = 0; x < width; x++) {
      const value = gray[y * width + x];
      const block = row + ((x / size) | 0);
      if (value < blockMin[block]) blockMin[block] = value;
      if (value > blockMax[block]) blockMax[block] = value;
      blockSum[block] += value;
      blockCount[block]++;
    }
  }
  const reach = 2;
  const low = new Float32Array(columns * rows);
  const high = new Float32Array(columns * rows);
  const mean = new Float32Array(columns * rows);
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < columns; bx++) {
      let min = 255, max = 0, sum = 0, count = 0;
      for (let dy = -reach; dy <= reach; dy++) {
        const ny = by + dy;
        if (ny < 0 || ny >= rows) continue;
        for (let dx = -reach; dx <= reach; dx++) {
          const nx = bx + dx;
          if (nx < 0 || nx >= columns) continue;
          const block = ny * columns + nx;
          if (blockMin[block] < min) min = blockMin[block];
          if (blockMax[block] > max) max = blockMax[block];
          sum += blockSum[block];
          count += blockCount[block];
        }
      }
      const block = by * columns + bx;
      low[block] = min;
      high[block] = max;
      mean[block] = sum / Math.max(1, count);
    }
  }
  const sample = (grid, gx, gy) => {
    const x0 = Math.max(0, Math.min(columns - 1, Math.floor(gx)));
    const y0 = Math.max(0, Math.min(rows - 1, Math.floor(gy)));
    const x1 = Math.min(columns - 1, x0 + 1);
    const y1 = Math.min(rows - 1, y0 + 1);
    const fx = Math.max(0, Math.min(1, gx - x0));
    const fy = Math.max(0, Math.min(1, gy - y0));
    const top = grid[y0 * columns + x0] * (1 - fx) + grid[y0 * columns + x1] * fx;
    const bottom = grid[y1 * columns + x0] * (1 - fx) + grid[y1 * columns + x1] * fx;
    return top * (1 - fy) + bottom * fy;
  };
  const output = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    const gy = (y + 0.5) / size - 0.5;
    for (let x = 0; x < width; x++) {
      const gx = (x + 0.5) / size - 0.5;
      const lo = sample(low, gx, gy);
      const hi = sample(high, gx, gy);
      const range = hi - lo;
      const value = gray[y * width + x];
      if (range < 40) {
        output[y * width + x] = 255;
        continue;
      }
      // Text is the minority of a neighbourhood, so its mean sits near the background.
      const darkBackground = sample(mean, gx, gy) - lo < hi - sample(mean, gx, gy);
      const ink = darkBackground ? (hi - value) / range : (value - lo) / range;
      output[y * width + x] = 255 * Math.min(1, Math.max(0, (ink - 0.15) / 0.7));
    }
  }
  return output;
}

async function createOcrWorker(labels, onStatus, plans) {
  const Tesseract = await loadTesseract();
  let pass = 0;
  const worker = await Tesseract.createWorker("eng", Tesseract.OEM?.LSTM_ONLY ?? 1, {
    workerPath: "/vendor/tesseract/worker.min.js",
    corePath: "/vendor/tesseract/core/tesseract-core-lstm.wasm.js",
    langPath: "/vendor/tesseract/lang",
    workerBlobURL: false,
    // The Android build unzips eng.traineddata.gz (mobile/scripts/build-www.mjs),
    // since Android's packager would do it anyway and drop the .gz name.
    gzip: !window.LedgerlyNative,
    logger: message => {
      if (!onStatus) return;
      if (message.status === "recognizing text") {
        onStatus(pass > 1 ? labels.again : labels.reading, ((pass - 1) + (message.progress || 0)) / plans);
      } else if (message.status === "loading language traineddata") onStatus(labels.loading, message.progress);
      else if (message.status === "loading tesseract core") onStatus(labels.starting, message.progress);
      else if (message.status === "initializing api" || message.status === "initializing tesseract") onStatus(labels.preparing, message.progress);
    }
  });
  return {
    async read(image, plan) {
      pass++;
      // Page segmentation: 3 finds blocks itself; 4 and 6 read the page as one
      // column of rows, which keeps a big headline amount that 3 can skip.
      await worker.setParameters({ tessedit_pageseg_mode: String(plan.psm || 3) });
      const result = await worker.recognize(prepareOcrCanvas(image, plan));
      return { text: result.data.text || "", confidence: Number(result.data.confidence) || 0 };
    },
    terminate: () => worker.terminate()
  };
}

// Reads with each plan in turn and stops as soon as two reads agree on the
// fields that matter, so a clear screenshot costs two reads and a hard one three.
async function readScreenshot(blob, { labels, onStatus, parse, merge, settled }) {
  const worker = await createOcrWorker(labels, onStatus, OCR_PLANS.length);
  try {
    const image = await loadImageElement(blob);
    const reads = [];
    for (const plan of OCR_PLANS) {
      const { text, confidence } = await worker.read(image, plan);
      reads.push({ ...parse(text), confidence });
      if (reads.length >= 2 && settled(merge(reads))) break;
    }
    return merge(reads);
  } finally {
    await worker.terminate();
  }
}

async function readReceiptFromImage(blob, onStatus) {
  if (!window.LedgerlyReceipt) throw new Error("The receipt reader did not load.");
  const { parseReceiptText, mergeReceiptReads } = window.LedgerlyReceipt;
  return readScreenshot(blob, {
    onStatus,
    labels: {
      reading: "Reading the receipt…",
      again: "Checking the receipt again…",
      loading: "Loading the receipt reader (first scan only)…",
      starting: "Starting the receipt reader…",
      preparing: "Preparing the receipt reader…"
    },
    // The store's own wallet numbers are never the customer's number.
    parse: text => parseReceiptText(text, { ownNumbers: (state.wallets || []).map(wallet => wallet.mobile).filter(Boolean) }),
    merge: mergeReceiptReads,
    settled: merged => merged.agreed.amount && merged.agreed.reference
  });
}

async function readBalanceFromImage(blob, onStatus) {
  if (!window.LedgerlyBalance) throw new Error("The balance reader did not load.");
  const { parseBalanceText, mergeBalanceReads } = window.LedgerlyBalance;
  return readScreenshot(blob, {
    onStatus,
    labels: {
      reading: "Reading the balance…",
      again: "Checking the balance again…",
      loading: "Loading the balance reader (first scan only)…",
      starting: "Starting the balance reader…",
      preparing: "Preparing the balance reader…"
    },
    parse: parseBalanceText,
    merge: mergeBalanceReads,
    settled: merged => merged.agreed
  });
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

// How each "Open" button reaches the wallet app's home screen. Every link here
// is one the app itself accepts from a browser, read from its Android manifest
// or its published app-link records (assetlinks.json / apple-app-site-association).
// A plain MAIN/LAUNCHER intent does not work: Chrome only hands a page's intent
// to an activity marked BROWSABLE, and launcher activities usually are not.
//   android: the deep link Chrome hands to the app's package (scheme + target).
//   web:     the app's own https link (OneLink or verified app link). It is the
//            "did not open?" fallback, and what an iPhone opens.
//   ios:     a custom scheme, used on iPhone instead of web when one is known.
const WALLET_LAUNCH = {
  // GCash's own "Open GCash in the app" link, the one its website's smart banner uses.
  gcash: {
    scheme: "gcash",
    target: "com.mynt.gcash/app",
    web: "https://gcash.onelink.me/GWEy?pid=smart_banner_v2&deep_link_value=home&af_dp=gcash%3A%2F%2Fcom.mynt.gcash%2Fapp",
    ios: "gcash://com.mynt.gcash/app"
  },
  // Maya's DeepLinkActivity takes any paymaya:// link; walletdashboard is the
  // home screen with the balance. www.maya.ph/app/* is its verified app link.
  maya: { scheme: "paymaya", target: "walletdashboard", web: "https://www.maya.ph/app/walletdashboard" },
  // GoTyme opens through its AppsFlyer OneLink (gotyme.onelink.me, verified for
  // ph.com.gotyme). With no deep-link value it starts on the home screen; when
  // the app is missing it goes to Google Play. The fallback is the same link.
  gotyme: { scheme: "https", target: "gotyme.onelink.me/YCuh", web: "https://gotyme.onelink.me/YCuh", fallbackToWeb: true },
  // MariBank's ExternalLinksActivity takes seabankph://app/main for its main
  // screen; app.seabank.ph/app/main is the verified https form of the same link.
  maribank: { scheme: "seabankph", target: "app/main", web: "https://app.seabank.ph/app/main" }
};

function walletLaunch(info = walletInfo()) {
  return WALLET_LAUNCH[info.id] || WALLET_LAUNCH.gcash;
}

function walletIntent(info) {
  const launch = walletLaunch(info);
  // If the app is not installed, Chrome comes back to Ledgerly, which says so.
  const back = info.id === "gcash" ? `${location.origin}/?gcash=missing` : `${location.origin}/?walletapp=${info.id}`;
  const fallback = encodeURIComponent(launch.fallbackToWeb ? launch.web : back);
  return [
    `intent://${launch.target}#Intent`,
    `scheme=${launch.scheme}`,
    `package=${info.package}`,
    `S.browser_fallback_url=${fallback}`,
    "end"
  ].join(";");
}

function followLink(href) {
  // Chrome documents intent anchors as the reliable hand-off; changing
  // location to an intent URL is ignored by some Android browsers. A tapped
  // anchor is also what lets iOS open a universal link in its app.
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.rel = "noopener";
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

// Hint under the "Open" buttons for when the wallet app does not open.
function walletAppHint() {
  const info = walletInfo();
  return `<p class="balance-sync-hint">${info.name} did not open? <a href="${walletLaunch(info).web}" target="_blank" rel="noopener">Use ${info.name}'s app link</a>.</p>`;
}

function openWalletApp() {
  const info = walletInfo();
  const launch = walletLaunch(info);
  // In the Android app (mobile/native.js) the wallet opens by its package name.
  if (window.LedgerlyNative) {
    state.syncLeftForGcash = true;
    window.LedgerlyNative.openWallet(info).then(opened => {
      if (opened) return;
      state.syncLeftForGcash = false;
      showToast(`${info.name} did not open. Check that it is installed, or open it from your home screen.`);
    });
    return;
  }
  if (/android/i.test(navigator.userAgent)) {
    state.syncLeftForGcash = true;
    followLink(walletIntent(info));
    return;
  }
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
    state.syncLeftForGcash = true;
    if (launch.ios) window.location.href = launch.ios;
    else followLink(launch.web);
    return;
  }
  showToast(info.id === "gcash"
    ? "Open the GCash app on your phone, then take a screenshot of your balance."
    : `Open the ${info.name} app on your phone, then come back to Ledgerly.`);
}

function handleWalletLaunchResult() {
  const params = new URLSearchParams(location.search);
  const id = params.get("gcash") === "missing" ? "gcash" : params.get("walletapp");
  if (!id) return;
  history.replaceState(null, "", location.pathname);
  const name = WALLETS.find(wallet => wallet.id === id)?.name || "The wallet app";
  showToast(`${name} did not open. Check that it is installed, or open it from your home screen.`);
}

function openBalanceSync(options) {
  const opts = options && !(options instanceof Event) ? options : {};
  const wallet = state.wallet;
  const current = wallet ? (wallet.balanceCents / 100).toFixed(2) : "";
  const android = /android/i.test(navigator.userAgent);
  openModal(`
    <div class="sheet-header"><div><h3>Sync ${W()} balance</h3><span class="eyebrow">Scan · paste · manual</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <p class="auth-help" style="margin-top:0">${W()} does not share your balance with other apps. Open ${W()}, screenshot the balance, then scan or share the screenshot here. Ledgerly reads it on this device — the image is not uploaded.</p>
    <p class="auth-help" style="margin-top:8px"><strong>Your ${W()} ${walletInfo().pin} stays inside ${W()}.</strong> Ledgerly never asks for it, stores it, or sends it anywhere.</p>
    <div class="balance-sync-actions">
      <button class="button primary" type="button" id="openGcashButton">${icon("link")} Open ${W()}</button>
      <label class="button" for="balanceShotInput">${icon("qr_code_scanner")} Scan screenshot</label>
      <button class="button" type="button" id="pasteBalanceButton">${icon("tag")} Paste</button>
    </div>
    ${walletAppHint()}
    <input type="file" id="balanceShotInput" accept="image/*" hidden>
    <div class="balance-scan-preview" id="balanceScanPreview" hidden>
      <img id="balanceScanImage" alt="Screenshot being read">
      <div class="balance-scan-copy">
        <strong id="balanceScanTitle">Reading screenshot…</strong>
        <span id="balanceScanStatus"></span>
        <div class="balance-scan-bar"><i id="balanceScanBar"></i></div>
      </div>
    </div>
    <div class="field"><label for="walletBalanceInput">${W()} balance</label><div class="input-wrap amount-input"><span class="currency">PHP</span><input id="walletBalanceInput" inputmode="decimal" autocomplete="off" aria-label="${W()} balance" value="${current}" placeholder="0.00"></div></div>
    <p class="login-error" id="walletBalanceError" aria-live="polite"></p>
    <button class="button primary" type="button" style="width:100%" id="saveWalletBalance">${icon("sync")} Save balance</button>
    <div class="balance-paste" id="balancePaste" hidden>
      <textarea id="balancePasteText" placeholder="Paste the ${W()} text here"></textarea>
      <button class="button" type="button" id="usePastedBalance">Use pasted text</button>
    </div>
    <details class="balance-how">
      <summary>How to get the balance</summary>
      <ol>
        <li>Open ${W()} and check your balance.</li>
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

  document.getElementById("openGcashButton").addEventListener("click", openWalletApp);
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
      showToast(`Paste the ${W()} text into the box, then tap Use pasted text`);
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
    const walletId = state.walletId;
    try {
      const response = await fetch("/api/wallet/balance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet: walletId, balance })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not sync your balance.");
      state.pendingShare = null;
      await clearSharedBalance();
      closeModal();
      await loadAccountDashboard();
      showToast(`${data.wallet?.name || W()} balance synced`);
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
    <div class="sheet-header"><div><h3>My ${W()} QR</h3><span class="eyebrow">Customer scans to send</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <div class="qr-preview" id="walletQrPreview"><span class="eyebrow">${hasQr ? "Loading your QR…" : "No QR uploaded yet"}</span></div>
    <div class="summary-line"><span>${W()} number</span><strong>${escapeHtml(state.wallet?.mobile || "Not saved")}</strong></div>
    <div class="sheet-actions">
      <button class="button" type="button" id="copyWalletNumber">${icon("tag")} Copy number</button>
      ${isOwner() ? `<button class="button" type="button" id="editWalletQr">${icon("qr_code_2")} ${hasQr ? "Replace QR" : "Upload QR"}</button>` : ""}
    </div>
    <p class="auth-help" id="walletQrNote">The customer completes the send in their own ${W()} app.</p>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  document.getElementById("copyWalletNumber").addEventListener("click", () => copyText(state.wallet?.mobile, `${W()} number copied`));
  document.getElementById("editWalletQr")?.addEventListener("click", openWalletSettings);
  if (!hasQr) return;
  try {
    const response = await fetch(`/api/wallet/qr?wallet=${state.walletId}`);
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
      document.getElementById("walletQrNote").textContent = `Recreated from the same content as your uploaded ${W()} QR.`;
    } else {
      preview.innerHTML = `<img alt="Your uploaded ${W()} QR" src="${data.qr}">`;
      document.getElementById("walletQrNote").textContent = `Showing your uploaded ${W()} QR image.`;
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

function offlineError() {
  const error = new Error("You are offline.");
  error.offline = true;
  return error;
}

// The service worker answers API calls with this header when the network is
// unreachable, so "offline" can be told apart from a real server error.
function isOfflineResponse(response) {
  return response.status === 503 && response.headers.get("X-Ledgerly-Offline") === "1";
}

async function recordTransaction(draft) {
  if (navigator.onLine === false) throw offlineError();
  let response;
  try {
    response = await fetch("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft)
    });
  } catch {
    throw offlineError();
  }
  if (isOfflineResponse(response)) throw offlineError();
  const data = await response.json();
  if (response.status === 402) loadAccountDashboard();
  if (!response.ok) throw new Error(data.error || "Transaction failed.");
  return data;
}

/* ---------- offline queue and cached profile ---------- */

const QUEUE_PREFIX = "ledgerly.queue.";
const PROFILE_KEY = "ledgerly.profile";

function queueKey() {
  return state.user?.id ? `${QUEUE_PREFIX}${state.user.id}` : "";
}

function loadQueue() {
  const key = queueKey();
  if (!key) return [];
  try {
    const items = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

function saveQueue(items) {
  const key = queueKey();
  if (!key) return;
  try {
    if (items.length) localStorage.setItem(key, JSON.stringify(items));
    else localStorage.removeItem(key);
  } catch {
    showToast("This phone's storage is full. Reconnect to sync saved transactions.");
  }
  paintQueueBanners();
}

function enqueueTransaction(draft, details) {
  const items = loadQueue();
  items.push({ clientId: draft.clientId, recordedAt: new Date().toISOString(), draft, details, error: "" });
  saveQueue(items);
}

let syncingQueue = false;

// Uploads queued records in order. A record the server refuses (for example a
// duplicate receipt, or a cash-in above the recorded balance) stays on the
// phone marked "needs attention" until it is retried or discarded.
async function syncQueue({ quiet = false } = {}) {
  if (syncingQueue || !state.user || navigator.onLine === false) return;
  if (!loadQueue().length) return;
  syncingQueue = true;
  let synced = 0;
  let stillOffline = false;
  try {
    for (const item of loadQueue()) {
      if (item.error && quiet) continue;
      let response;
      try {
        response = await fetch("/api/transactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...item.draft, clientId: item.clientId, recordedAt: item.recordedAt })
        });
      } catch {
        stillOffline = true;
        break;
      }
      if (isOfflineResponse(response)) {
        stillOffline = true;
        break;
      }
      if (response.status === 401) break;
      const data = await response.json().catch(() => ({}));
      const items = loadQueue();
      const index = items.findIndex(entry => entry.clientId === item.clientId);
      if (index === -1) continue;
      if (response.ok) {
        items.splice(index, 1);
        synced++;
      } else {
        items[index].error = data.error || `Could not sync (HTTP ${response.status}).`;
      }
      saveQueue(items);
    }
  } finally {
    syncingQueue = false;
  }
  if (synced) {
    showToast(`${synced} offline transaction${synced === 1 ? "" : "s"} synced`);
    loadAccountDashboard();
    if (document.getElementById("transactionList")) refreshLedger();
  } else if (!quiet && stillOffline) {
    showToast("Still offline. Saved transactions will sync when you reconnect.");
  }
  paintQueueBanners();
}

function paintQueueBanners() {
  const items = loadQueue();
  const failing = items.filter(item => item.error).length;
  document.querySelectorAll("[data-queue-banner]").forEach(banner => {
    banner.hidden = !items.length;
    if (!items.length) {
      banner.innerHTML = "";
      return;
    }
    banner.classList.toggle("attention", failing > 0);
    banner.innerHTML = `
      <div class="queue-banner-icon">${icon(failing ? "warning" : "pending")}</div>
      <div class="queue-banner-copy">
        <strong>${items.length} transaction${items.length === 1 ? "" : "s"} saved on this phone</strong>
        <span>${failing ? `${failing} need${failing === 1 ? "s" : ""} attention before syncing` : "Waiting to sync when the connection returns"}</span>
      </div>
      <button class="text-button" type="button" data-open-queue>Review ›</button>`;
    banner.querySelector("[data-open-queue]").addEventListener("click", openQueueSheet);
  });
}

function openQueueSheet() {
  const items = loadQueue();
  openModal(`
    <div class="sheet-header"><div><h3>Saved on this phone</h3><span class="eyebrow">Waiting to sync</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <p class="auth-help" style="margin-top:0">These were recorded while Ledgerly could not reach the internet. They sync automatically when you reconnect; each one is stored only once, however often it is retried.</p>
    <div class="queue-list">${items.length ? items.map(item => `
      <article class="queue-item${item.error ? " attention" : ""}">
        <div class="queue-item-main">
          <strong>${kindLabel(recordKind(item.draft))} · ${peso(item.draft.amount)} · ${escapeHtml(item.draft.customerName)}</strong>
          <span>${escapeHtml(formatStoreTime(item.recordedAt))} · ${escapeHtml(walletInfo(item.draft.wallet || "gcash").name)}${(item.draft.receiptReference ?? item.draft.gcashReference) ? ` · ref ${escapeHtml(item.draft.receiptReference ?? item.draft.gcashReference)}` : ""}</span>
          ${item.error ? `<span class="queue-item-error">${escapeHtml(item.error)}</span>` : ""}
        </div>
        <button class="text-button" type="button" data-discard="${escapeHtml(item.clientId)}">Discard</button>
      </article>`).join("") : '<div class="demo-login">Nothing is waiting to sync.</div>'}
    </div>
    <div class="sheet-actions" style="margin-top:12px">
      <button class="button" type="button" data-close>${icon("close")} Close</button>
      <button class="button primary" type="button" id="syncQueueNow"${items.length ? "" : " disabled"}>${icon("sync")} Sync now</button>
    </div>
  `);
  bottomSheet.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", closeModal));
  bottomSheet.querySelectorAll("[data-discard]").forEach(button => button.addEventListener("click", () => {
    if (!window.confirm("Discard this saved transaction? It will not be recorded in the ledger.")) return;
    saveQueue(loadQueue().filter(item => item.clientId !== button.dataset.discard));
    openQueueSheet();
  }));
  bottomSheet.querySelector("#syncQueueNow")?.addEventListener("click", async () => {
    // A retry clears earlier errors, for example after syncing the balance.
    saveQueue(loadQueue().map(item => ({ ...item, error: "" })));
    await syncQueue();
    if (loadQueue().length) openQueueSheet();
    else closeModal();
  });
}

function saveProfile() {
  if (!state.user) return;
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ user: state.user, dashboard: state.dashboard, savedAt: Date.now() }));
  } catch { /* The cache only helps offline start-up. */ }
}

function loadProfile() {
  try {
    const profile = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
    return profile && profile.user ? profile : null;
  } catch {
    return null;
  }
}

function clearProfile() {
  localStorage.removeItem(PROFILE_KEY);
}

/* ---------- ledger ---------- */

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
    const params = new URLSearchParams({ from: state.ledgerFrom, to: state.ledgerTo, wallet: state.ledgerWallet });
    if (window.LedgerlyNative) {
      window.LedgerlyNative.download(`/api/export?${params}`, `ledgerly-${state.ledgerFrom}-to-${state.ledgerTo}.csv`)
        .catch(error => showToast(error.message));
      return;
    }
    window.location.href = `/api/export?${params}`;
  });
  document.getElementById("reportDateButton")?.addEventListener("click", openDateSelector);
  document.getElementById("ledgerWallet")?.addEventListener("change", event => {
    state.ledgerWallet = event.target.value;
    refreshLedger();
  });
  document.getElementById("printReportButton")?.addEventListener("click", printLedgerReport);
  const sortSelect = document.getElementById("ledgerSort");
  if (sortSelect) {
    sortSelect.value = state.ledgerSort;
    sortSelect.addEventListener("change", () => {
      state.ledgerSort = sortSelect.value;
      sortLedger();
    });
  }
}

async function refreshLedger() {
  const list = document.getElementById("transactionList");
  if (!list) return;
  const printButton = document.getElementById("printReportButton");
  if (printButton) printButton.disabled = true;
  list.innerHTML = '<div class="demo-login">Loading transactions…</div>';
  try {
    const params = new URLSearchParams({ from: state.ledgerFrom, to: state.ledgerTo, wallet: state.ledgerWallet });
    let response;
    try {
      response = await fetch(`/api/transactions?${params}`);
    } catch {
      throw offlineError();
    }
    if (isOfflineResponse(response)) throw offlineError();
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not load report.");
    const rows = Array.isArray(payload.transactions) ? payload.transactions : [];
    const totals = payload.totals || {};
    state.ledgerTotals = totals;
    state.ledgerRows = new Map(rows.map(row => [row.reference, row]));

    // Totals come from the server and cover the whole range, even when the
    // list below is cut off.
    document.getElementById("reportCashIn").textContent = peso((totals.cash_in_cents || 0) / 100);
    document.getElementById("reportCashOut").textContent = peso((totals.cash_out_cents || 0) / 100);
    document.getElementById("reportLoad").textContent = peso((totals.load_cents || 0) / 100);
    document.getElementById("reportFees").textContent = peso((totals.fees_cents || 0) / 100);
    const net = reportNetTotals(totals);
    document.getElementById("reportWalletNet").textContent = signedPeso(net.walletCents);
    document.getElementById("reportCashNet").textContent = signedPeso(net.cashCents);
    document.getElementById("reportEarnings").textContent = signedPeso(net.earningsCents);
    const recorded = (Number(totals.in_count) || 0) + (Number(totals.out_count) || 0) + (Number(totals.load_count) || 0);
    document.getElementById("reportCaption").textContent =
      `${recorded} transaction${recorded === 1 ? "" : "s"}${totals.voided_count ? ` · ${totals.voided_count} voided` : ""}${totals.wallet_fees_cents > 0 ? ` · wallet fees paid ${peso(totals.wallet_fees_cents / 100)}` : ""} • ${ledgerWalletLabel()}${formatReportRange(state.ledgerFrom, state.ledgerTo)}`;
    const truncated = document.getElementById("reportTruncated");
    if (truncated) {
      truncated.hidden = !payload.truncated;
      truncated.textContent = payload.truncated
        ? `Showing the latest ${rows.length} of ${totals.transaction_count} records. The totals above include all of them; use Export for the full list.`
        : "";
    }

    document.querySelector('[data-filter="all"]').textContent = `All (${totals.transaction_count || 0})`;
    document.querySelector('[data-filter="in"]').textContent = `Cash-In (${totals.in_count || 0})`;
    document.querySelector('[data-filter="out"]').textContent = `Cash-Out (${totals.out_count || 0})`;
    document.querySelector('[data-filter="load"]').textContent = `Load (${totals.load_count || 0})`;
    document.querySelector('[data-filter="voided"]').textContent = `Voided (${totals.voided_count || 0})`;

    list.innerHTML = rows.length
      ? rows.map(transactionCard).join("")
      : '<div class="demo-login">No transactions found for this date range.</div>';
    bindLedgerActions();
    filterLedger();
    if (printButton) printButton.disabled = false;
  } catch (error) {
    list.innerHTML = `<div class="demo-login">${escapeHtml(error.offline
      ? "You are offline. The ledger loads when you reconnect; transactions you record now are saved on this phone."
      : error.message)}</div>`;
  }
}

function bindLedgerActions() {
  document.querySelectorAll("[data-print]").forEach(button => {
    button.addEventListener("click", () => openReceiptPreview(button.dataset.print));
  });
  document.querySelectorAll("[data-void]").forEach(button => {
    button.addEventListener("click", () => openVoidSheet(button.dataset.void));
  });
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

// Range totals from the server, turned into what moved: the wallet goes down
// by cash-ins, loads and wallet fees and up by cash-outs; the drawer is the
// sum of each record's cash; earnings are service fees less the wallet fees paid.
function reportNetTotals(totals) {
  const walletFees = Number(totals.wallet_fees_cents) || 0;
  return {
    walletCents: (Number(totals.cash_out_cents) || 0) - (Number(totals.cash_in_cents) || 0) -
      (Number(totals.load_cents) || 0) - walletFees,
    cashCents: Number(totals.cash_net_cents) || 0,
    earningsCents: (Number(totals.fees_cents) || 0) - walletFees
  };
}

function receiptDetailsForRow(row) {
  const isIn = row.type === "in";
  const kind = recordKind(row);
  const words = kindWords(kind, row.rail);
  const amount = row.amount_cents / 100;
  const fee = row.fee_cents / 100;
  return {
    title: words.title,
    status: row.voided_at ? `Voided: ${row.void_reason}` : "",
    reference: row.reference,
    time: formatStoreTime(row.created_at),
    name: row.customer_name,
    mobile: row.mobile,
    mobileLabel: words.mobileLabel,
    walletName: row.rail,
    product: kind === "load" ? row.product : "",
    gcashRef: row.receipt_reference,
    cashier: state.teamSize > 1 ? row.recorded_by : "",
    amountLabel: words.sent,
    amount,
    fee,
    totalLabel: words.totalSaved,
    total: Math.abs((row.cash_cents ?? (isIn ? row.amount_cents + row.fee_cents : -(row.amount_cents - row.fee_cents))) / 100)
  };
}

function openReceiptPreview(reference) {
  const row = state.ledgerRows.get(reference);
  if (!row) return;
  openModal(`
    <div class="receipt-preview">
      ${ledgerlyReceiptMarkup(receiptDetailsForRow(row))}
      <div class="sheet-actions">
        <button class="button" id="closeReceipt">${icon("close")} Close</button>
        <button class="button primary" id="printReceipt">${icon("print")} Print / Save PDF</button>
      </div>
    </div>
  `);
  bottomSheet.querySelector("#closeReceipt").addEventListener("click", closeModal);
  bottomSheet.querySelector("#printReceipt").addEventListener("click", () => {
    printReceiptElement(bottomSheet.querySelector(".receipt-sheet"));
  });
}

function openVoidSheet(reference) {
  const row = state.ledgerRows.get(reference);
  if (!row) return;
  const flows = recordFlows(row);
  const isIn = flows.isIn;
  openModal(`
    <div class="sheet-header"><div><h3>Void this record</h3><span class="eyebrow">${escapeHtml(row.reference)}</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <p class="auth-help" style="margin-top:0">Use this for a record entered by mistake, such as a duplicate or a wrong amount. The record stays in the ledger marked <strong>Voided</strong> with your reason, it drops out of the totals, and the recorded ${escapeHtml(row.rail)} balance is ${isIn ? "given back" : "reduced"} by ${peso(Math.abs(flows.walletTotalCents) / 100)}${flows.walletFeeCents > 0 ? ` (the amount plus the ${peso(flows.walletFeeCents / 100)} ${escapeHtml(row.rail)} fee)` : ""}. If the transaction really happened with different details, record it again correctly.</p>
    <div class="field"><label for="voidReason">Reason</label><div class="input-wrap">${icon("receipt_long")}<input id="voidReason" maxlength="120" autocomplete="off" placeholder="e.g. Recorded twice"></div></div>
    <p class="login-error" id="voidError" aria-live="polite"></p>
    <div class="sheet-actions">
      <button class="button" type="button" data-close>${icon("close")} Keep it</button>
      <button class="button danger" type="button" id="confirmVoid">${icon("delete")} Void record</button>
    </div>
  `);
  bottomSheet.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", closeModal));
  bottomSheet.querySelector("#confirmVoid").addEventListener("click", async () => {
    const button = bottomSheet.querySelector("#confirmVoid");
    const error = bottomSheet.querySelector("#voidError");
    button.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch(`/api/transactions/${encodeURIComponent(row.reference)}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: bottomSheet.querySelector("#voidReason").value })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not void this record.");
      closeModal();
      showToast(`${row.reference} voided`);
      refreshLedger();
      loadAccountDashboard();
    } catch (voidError) {
      error.textContent = voidError.message;
      button.disabled = false;
    }
  });
}

function printLedgerReport() {
  const rows = Array.from(state.ledgerRows.values());
  const totals = state.ledgerTotals || {};

  const tableRows = rows.map(row => {
    const flows = recordFlows(row);
    return `<tr class="${row.voided_at ? "voided" : ""}">
      <td>${escapeHtml(formatStoreTime(row.created_at))}</td>
      <td>${kindLabel(flows.kind)}${flows.isLoad && row.product ? `<br><small>${escapeHtml(row.product)}</small>` : ""}</td>
      <td>${escapeHtml(row.rail)}</td>
      <td>${escapeHtml(`${row.customer_name} (${row.mobile})`)}</td>
      <td>${escapeHtml(row.reference)}${row.receipt_reference ? `<br><small>${escapeHtml(row.rail)} ${escapeHtml(row.receipt_reference)}</small>` : ""}</td>
      <td>${escapeHtml(row.recorded_by || "")}</td>
      <td class="amount">${signedPeso(flows.walletCents)}</td>
      <td class="amount">${flows.walletFeeCents > 0 ? `−${peso(flows.walletFeeCents / 100)}` : "—"}</td>
      <td class="amount">${peso(row.fee_cents / 100)}</td>
      <td class="amount">${signedPeso(flows.cashCents)}</td>
      <td>${row.voided_at ? `Voided: ${escapeHtml(row.void_reason)}` : "Recorded"}</td>
    </tr>`;
  }).join("");

  const range = formatReportRange(state.ledgerFrom, state.ledgerTo);
  const recorded = (Number(totals.in_count) || 0) + (Number(totals.out_count) || 0) + (Number(totals.load_count) || 0);
  const net = reportNetTotals(totals);
  printDocument(`<!doctype html>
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
          tr.voided td { color: #8a94a6; text-decoration: line-through; }
          tr.voided td:last-child { text-decoration: none; }
          .amount { text-align: right; white-space: nowrap; }
          .note { color: #596579; margin: 0 0 12px; }
          @media print {
            thead { display: table-header-group; }
            tr { break-inside: avoid; }
          }
        </style>
      </head>
      <body>
        <h1>Ledgerly Report</h1>
        <div class="range">${escapeHtml(ledgerWalletLabel())}${escapeHtml(range)} · ${recorded} transactions${totals.voided_count ? ` · ${totals.voided_count} voided (not in totals)` : ""} · times in Philippine time</div>
        <section class="totals">
          <div class="total"><span>Cash-In · wallet sent</span><strong>${peso((totals.cash_in_cents || 0) / 100)}</strong></div>
          <div class="total"><span>Cash-Out · wallet received</span><strong>${peso((totals.cash_out_cents || 0) / 100)}</strong></div>
          <div class="total"><span>Load · wallet sent</span><strong>${peso((totals.load_cents || 0) / 100)}</strong></div>
          <div class="total"><span>Service fees</span><strong>${peso((totals.fees_cents || 0) / 100)}</strong></div>
          <div class="total"><span>Wallet fees paid</span><strong>${peso((totals.wallet_fees_cents || 0) / 100)}</strong></div>
        </section>
        <section class="totals">
          <div class="total"><span>Wallet change</span><strong>${signedPeso(net.walletCents)}</strong></div>
          <div class="total"><span>Cash change</span><strong>${signedPeso(net.cashCents)}</strong></div>
          <div class="total"><span>Earnings (service fees − wallet fees)</span><strong>${signedPeso(net.earningsCents)}</strong></div>
        </section>
        <p class="note">Wallet amount: − sent for the customer on a cash-in or load, + received from the customer on a cash-out. Cash column: + collected on a cash-in or load, − handed out on a cash-out.</p>
        ${rows.length < (Number(totals.transaction_count) || 0) ? `<p class="note">Listing the latest ${rows.length} of ${totals.transaction_count} records; the totals include all of them.</p>` : ""}
        <table>
          <thead><tr><th>Time</th><th>Type</th><th>Wallet</th><th>Customer</th><th>Reference</th><th>Cashier</th><th class="amount">Wallet amount</th><th class="amount">Wallet fee</th><th class="amount">Service fee</th><th class="amount">Cash</th><th>Status</th></tr></thead>
          <tbody>${tableRows || `<tr><td colspan="11">No transactions found for this date range.</td></tr>`}</tbody>
        </table>
      </body>
    </html>`, "width=1000,height=750", "Allow pop-ups to print the report");
}

function filterLedger() {
  const query = (document.getElementById("ledgerSearch")?.value || "").toLowerCase();
  document.querySelectorAll(".transaction-card").forEach(card => {
    const voided = card.dataset.voided === "1";
    const matchesType = state.ledgerFilter === "all"
      || (state.ledgerFilter === "voided" ? voided : !voided && card.dataset.type === state.ledgerFilter);
    const matchesSearch = card.dataset.search.toLowerCase().includes(query);
    card.style.display = matchesType && matchesSearch ? "flex" : "none";
  });
}

/* ---------- cash drawer shifts ---------- */

function paintShiftCard(shift) {
  state.shift = shift;
  const card = document.getElementById("shiftCard");
  if (!card) return;
  if (!shift) {
    card.className = "shift-card card";
    card.innerHTML = `
      <div class="shift-card-copy">
        <strong>Cash drawer</strong>
        <span>No shift open. Count the drawer and open a shift so Ledgerly can tell you how much cash should be there.</span>
      </div>
      <div class="shift-card-actions">
        <button class="button small primary" type="button" id="openShiftButton"${state.offline ? " disabled" : ""}>${icon("payments")} Open shift</button>
        <button class="text-button" type="button" id="shiftHistoryLink">History ›</button>
      </div>`;
  } else {
    card.className = "shift-card card open";
    card.innerHTML = `
      <div class="shift-card-copy">
        <strong>Shift open · since ${escapeHtml(formatStoreTime(shift.openedAt))}</strong>
        <span class="shift-expected">Expected in drawer: <b>${state.hideBalances ? "₱•••" : peso(shift.expectedCashCents / 100)}</b></span>
        <span>Start ${peso(shift.openingCashCents / 100)} · +${peso(shift.cashReceivedCents / 100)} received · −${peso(shift.cashPaidCents / 100)} paid out · ${shift.transactionCount} transaction${shift.transactionCount === 1 ? "" : "s"}</span>
      </div>
      <div class="shift-card-actions">
        <button class="button small" type="button" id="closeShiftButton"${state.offline ? " disabled" : ""}>${icon("lock")} Close shift</button>
        <button class="text-button" type="button" id="shiftHistoryLink">History ›</button>
      </div>`;
  }
  card.querySelector("#openShiftButton")?.addEventListener("click", openShiftSheet);
  card.querySelector("#closeShiftButton")?.addEventListener("click", () => openCloseShiftSheet(shift));
  card.querySelector("#shiftHistoryLink")?.addEventListener("click", openShiftHistory);
}

function openShiftSheet() {
  openModal(`
    <div class="sheet-header"><div><h3>Open shift</h3><span class="eyebrow">Count the drawer first</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <p class="auth-help" style="margin-top:0">Enter the cash in the drawer right now. Ledgerly adds the cash you collect on cash-ins and subtracts the cash you hand out on cash-outs, so at closing it knows how much should be there.</p>
    <div class="field"><label for="openingCash">Starting cash</label><div class="input-wrap amount-input"><span class="currency">PHP</span><input id="openingCash" inputmode="decimal" autocomplete="off" placeholder="0.00"></div></div>
    <p class="login-error" id="openShiftError" aria-live="polite"></p>
    <button class="button primary" type="button" style="width:100%" id="confirmOpenShift">${icon("payments")} Open shift</button>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#confirmOpenShift").addEventListener("click", async () => {
    const error = bottomSheet.querySelector("#openShiftError");
    const value = String(bottomSheet.querySelector("#openingCash").value || "").replace(/[^\d.]/g, "");
    if (value === "") {
      error.textContent = "Enter the starting cash (0 if the drawer is empty).";
      return;
    }
    try {
      const response = await fetch("/api/shifts/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ openingCash: Number(value) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not open the shift.");
      closeModal();
      showToast("Shift opened");
      loadAccountDashboard();
    } catch (openError) {
      error.textContent = openError.message;
    }
  });
}

function openCloseShiftSheet(shift) {
  if (loadQueue().length) {
    showToast("Sync the transactions saved on this phone before closing the shift.");
    openQueueSheet();
    return;
  }
  openModal(`
    <div class="sheet-header"><div><h3>Close shift</h3><span class="eyebrow">Opened ${escapeHtml(formatStoreTime(shift.openedAt))}</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <div class="review-totals">
      <div class="summary-line"><span>Starting cash</span><strong>${peso(shift.openingCashCents / 100)}</strong></div>
      <div class="summary-line"><span>Cash received (cash-ins)</span><strong>+${peso(shift.cashReceivedCents / 100)}</strong></div>
      <div class="summary-line"><span>Cash paid out (cash-outs)</span><strong>−${peso(shift.cashPaidCents / 100)}</strong></div>
      <div class="summary-line total"><span>Expected in drawer</span><strong>${peso(shift.expectedCashCents / 100)}</strong></div>
    </div>
    <div class="field" style="margin-top:12px"><label for="countedCash">Cash you counted</label><div class="input-wrap amount-input"><span class="currency">PHP</span><input id="countedCash" inputmode="decimal" autocomplete="off" placeholder="0.00"></div></div>
    <p class="shift-difference" id="shiftDifference" aria-live="polite"></p>
    <div class="field"><label for="shiftNote">Note (optional)</label><div class="input-wrap">${icon("receipt_long")}<input id="shiftNote" maxlength="200" autocomplete="off" placeholder="e.g. ₱20 given as change by mistake"></div></div>
    <p class="login-error" id="closeShiftError" aria-live="polite"></p>
    <button class="button primary" type="button" style="width:100%" id="confirmCloseShift">${icon("lock")} Close shift</button>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  const counted = bottomSheet.querySelector("#countedCash");
  const difference = bottomSheet.querySelector("#shiftDifference");
  counted.addEventListener("input", () => {
    const value = String(counted.value || "").replace(/[^\d.]/g, "");
    if (value === "") {
      difference.textContent = "";
      return;
    }
    const diff = round2(Number(value) - shift.expectedCashCents / 100);
    difference.className = `shift-difference ${diff === 0 ? "even" : diff > 0 ? "over" : "short"}`;
    difference.textContent = diff === 0 ? "The drawer balances." : diff > 0 ? `Over by ${peso(diff)}` : `Short by ${peso(Math.abs(diff))}`;
  });
  bottomSheet.querySelector("#confirmCloseShift").addEventListener("click", async () => {
    const error = bottomSheet.querySelector("#closeShiftError");
    const value = String(counted.value || "").replace(/[^\d.]/g, "");
    if (value === "") {
      error.textContent = "Count the drawer and enter the total.";
      return;
    }
    try {
      const response = await fetch("/api/shifts/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ countedCash: Number(value), note: bottomSheet.querySelector("#shiftNote").value })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not close the shift.");
      showShiftSummary(data.shift);
      loadAccountDashboard();
    } catch (closeError) {
      error.textContent = closeError.message;
    }
  });
}

function shiftDifferenceLabel(shift) {
  if (shift.differenceCents === null || shift.differenceCents === undefined) return shift.closedAt ? "Not counted" : "Open";
  if (shift.differenceCents === 0) return "Balanced";
  return shift.differenceCents > 0
    ? `Over ${peso(shift.differenceCents / 100)}`
    : `Short ${peso(Math.abs(shift.differenceCents) / 100)}`;
}

function showShiftSummary(shift) {
  const tone = shift.differenceCents === 0 ? "even" : shift.differenceCents > 0 ? "over" : "short";
  openModal(`
    <div class="success-screen">
      <div class="success-icon">${icon(tone === "even" ? "check_circle" : "warning")}</div>
      <h3>Shift closed</h3>
      <p class="shift-difference ${tone}">${escapeHtml(shiftDifferenceLabel(shift))}</p>
    </div>
    <div class="review-totals">
      <div class="summary-line"><span>Opened</span><strong>${escapeHtml(formatStoreTime(shift.openedAt))}</strong></div>
      <div class="summary-line"><span>Closed</span><strong>${escapeHtml(formatStoreTime(shift.closedAt))}</strong></div>
      <div class="summary-line"><span>Transactions</span><strong>${shift.transactionCount}</strong></div>
      <div class="summary-line"><span>Expected in drawer</span><strong>${peso(shift.expectedCashCents / 100)}</strong></div>
      <div class="summary-line total"><span>Counted</span><strong>${peso((shift.countedCashCents || 0) / 100)}</strong></div>
    </div>
    <button class="button primary" type="button" style="width:100%;margin-top:12px" data-close>${icon("check_circle")} Done</button>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
}

async function openShiftHistory() {
  openModal(`
    <div class="sheet-header"><div><h3>${isOwner() ? "Shift history" : "My shifts"}</h3><span class="eyebrow">Latest 30 shifts</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <div class="shift-list" id="shiftList"><div class="demo-login">Loading shifts…</div></div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  const list = bottomSheet.querySelector("#shiftList");
  try {
    const response = await fetch("/api/shifts");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load shifts.");
    const shifts = data.shifts || [];
    list.innerHTML = shifts.length ? shifts.map(shift => {
      const tone = !shift.closedAt ? "open" : shift.differenceCents === 0 ? "even" : shift.differenceCents > 0 ? "over" : "short";
      return `<article class="shift-row">
        <div class="shift-row-main">
          <strong>${isOwner() && state.teamSize > 1 ? `${escapeHtml(shift.userName)} · ` : ""}${escapeHtml(formatStoreTime(shift.openedAt))}${shift.closedAt ? ` – ${escapeHtml(formatStoreTime(shift.closedAt))}` : ""}</strong>
          <span>Expected ${peso(shift.expectedCashCents / 100)}${shift.countedCashCents !== null ? ` · counted ${peso(shift.countedCashCents / 100)}` : ""} · ${shift.transactionCount} txn</span>
          ${shift.note ? `<span>${escapeHtml(shift.note)}</span>` : ""}
        </div>
        <span class="shift-badge ${tone}">${escapeHtml(shiftDifferenceLabel(shift))}</span>
      </article>`;
    }).join("") : '<div class="demo-login">No shifts yet. Open one from the dashboard.</div>';
  } catch (error) {
    list.innerHTML = `<div class="demo-login">${escapeHtml(navigator.onLine === false ? "You are offline. Shift history loads when you reconnect." : error.message)}</div>`;
  }
}

/* ---------- team (owner) ---------- */

async function openTeam() {
  openModal(`
    <div class="sheet-header"><div><h3>Team</h3><span class="eyebrow">Cashiers share this store’s wallets</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <p class="auth-help" style="margin-top:0">Each cashier signs in with their own email, password and authenticator. They record cash-ins and cash-outs on the same wallets and ledger; only you can change the wallets, QR codes, fees and team.</p>
    <div id="teamMembers"><div class="demo-login">Loading team…</div></div>
    <div class="section-title" style="margin:14px 0 8px"><h3>Invite a cashier</h3></div>
    <div id="inviteResult"></div>
    <button class="button primary" type="button" style="width:100%" id="createInviteButton">${icon("add_circle")} Create invite code</button>
    <div id="teamInvites" style="margin-top:10px"></div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#createInviteButton").addEventListener("click", async () => {
    const result = bottomSheet.querySelector("#inviteResult");
    try {
      const response = await fetch("/api/team/invites", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create an invite.");
      result.innerHTML = `<div class="invite-code-card">
        <span>Invite code · works once · expires in ${data.expiresInDays} days</span>
        <strong>${escapeHtml(data.code)}</strong>
        <p>On the cashier’s phone: open Ledgerly, choose <b>Create a new account</b>, and enter this code in <b>Store invite code</b>. It is shown only now.</p>
        <button class="button small" type="button" id="copyInvite">${icon("link")} Copy code</button>
      </div>`;
      result.querySelector("#copyInvite").addEventListener("click", () => copyText(data.code, "Invite code copied"));
      loadTeam();
    } catch (error) {
      result.innerHTML = `<p class="login-error">${escapeHtml(error.message)}</p>`;
    }
  });
  loadTeam();
}

async function loadTeam() {
  const membersBox = bottomSheet.querySelector("#teamMembers");
  const invitesBox = bottomSheet.querySelector("#teamInvites");
  if (!membersBox) return;
  try {
    const response = await fetch("/api/team");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load your team.");
    membersBox.innerHTML = `<div class="team-list">${(data.members || []).map(member => `
      <article class="team-row">
        <div class="avatar" style="width:36px;height:36px">${escapeHtml(member.name.charAt(0))}</div>
        <div class="team-row-main">
          <strong>${escapeHtml(member.name)}${member.isYou ? " (you)" : ""}</strong>
          <span>${escapeHtml(member.email)}</span>
        </div>
        <span class="shift-badge ${member.role === "owner" ? "even" : member.setupComplete ? "open" : "short"}">${member.role === "owner" ? "Owner" : member.setupComplete ? "Cashier" : "Setup pending"}</span>
        ${member.role === "cashier" ? `<button class="text-button" type="button" data-remove-member="${member.id}" data-name="${escapeHtml(member.name)}">Remove</button>` : ""}
      </article>`).join("")}</div>`;
    membersBox.querySelectorAll("[data-remove-member]").forEach(button => button.addEventListener("click", async () => {
      if (!window.confirm(`Remove ${button.dataset.name} from the store? They are signed out at once and can no longer sign in. Their past records stay in the ledger.`)) return;
      try {
        const removeResponse = await fetch(`/api/team/members/${button.dataset.removeMember}/remove`, { method: "POST" });
        const result = await removeResponse.json();
        if (!removeResponse.ok) throw new Error(result.error || "Could not remove this cashier.");
        showToast(`${button.dataset.name} removed`);
        loadTeam();
      } catch (error) {
        showToast(error.message);
      }
    }));
    const invites = data.invites || [];
    invitesBox.innerHTML = invites.length ? `<span class="field-label">Unused invite codes</span>${invites.map(invite => `
      <article class="team-row">
        <div class="team-row-main"><strong>Invite created ${escapeHtml(formatStoreTime(invite.created_at))}</strong><span>Expires ${escapeHtml(formatStoreTime(invite.expires_at))}</span></div>
        <button class="text-button" type="button" data-revoke-invite="${invite.id}">Revoke</button>
      </article>`).join("")}` : "";
    invitesBox.querySelectorAll("[data-revoke-invite]").forEach(button => button.addEventListener("click", async () => {
      await fetch(`/api/team/invites/${button.dataset.revokeInvite}/revoke`, { method: "POST" });
      showToast("Invite revoked");
      loadTeam();
    }));
  } catch (error) {
    membersBox.innerHTML = `<p class="login-error">${escapeHtml(error.message)}</p>`;
  }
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
      <article class="feed-card"><div class="feed-left"><div class="feed-icon">${icon("sync")}</div><div class="feed-main"><strong>Balance sync</strong><span>Open Sync balance to scan a wallet screenshot, paste the amount, or type it.</span></div></div></article>
      <article class="feed-card"><div class="feed-left"><div class="feed-icon">${icon("phone_iphone")}</div><div class="feed-main"><strong>Wallet handoff</strong><span>Ledgerly cannot verify payments made in the GCash, Maya, GoTyme or MariBank apps.</span></div></div></article>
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
    <p class="login-about">A record book for cash-in, cash-out and load stores: track transactions, wallet balances, the cash drawer and service fees.</p>
    <form class="login-card card" id="loginForm">
      <h2>Sign in to Ledgerly</h2>
      <div class="field"><label for="loginEmail">Email address</label><div class="input-wrap">${icon("mail")}<input id="loginEmail" type="email" autocomplete="username" required></div></div>
      <div class="field"><label for="loginPassword">Password</label><div class="input-wrap">${icon("lock")}<input id="loginPassword" type="password" autocomplete="current-password" required></div></div>
      <p class="login-error" id="loginError"></p>
      <button class="button primary" type="submit" id="loginButton">${icon("login")} Sign in</button>
      <button class="text-button auth-switch" type="button" id="forgotPasswordButton">Forgot password?</button>
      <button class="text-button auth-switch" type="button" id="createAccountButton">Create a new account</button>
    </form>
    <div id="installCardSlot" data-where="login">${installCardHtml("login")}</div>
    ${independenceNoticeHtml()}
  </div>`;
}

// Shown under the sign-in form, and repeated in index.html for visitors without
// JavaScript, so anyone landing here sees at once that this is Ledgerly's own
// account, not a wallet or bank login.
function independenceNoticeHtml() {
  return `<div class="login-notice">
    <p>Ledgerly is an independent app and is <strong>not affiliated with GCash, Maya, GoTyme, MariBank</strong> or any bank or e-wallet. Sign in with your Ledgerly account only. Ledgerly never asks for your wallet MPIN, passcode or OTP.</p>
    <p class="legal-links"><a href="/terms" target="_blank" rel="noopener">Terms of Service</a> · <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a></p>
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
  document.getElementById("forgotPasswordButton").addEventListener("click", () =>
    showForgotPassword(document.getElementById("loginEmail").value.trim()));
  wireInstallCard();
}

function openAuthenticatedApp(user) {
  if (state.user?.id !== user.id) {
    state.dashboard = null;
    state.wallet = null;
    state.wallets = [];
    state.cashInPlan = null;
    state.ledgerWallet = "all";
  }
  state.user = user;
  state.offline = false;
  saveProfile();
  document.querySelector(".app-shell").classList.remove("signed-out");
  bindShell();
  render("dashboard");
  consumePendingShare();
}

// Signing out keeps unsynced records on this phone (they sync at the next
// sign-in for the same account) but clears the cached profile.
function confirmSignOutWithQueue() {
  const waiting = loadQueue().length;
  if (!waiting) return true;
  return window.confirm(`${waiting} transaction${waiting === 1 ? " is" : "s are"} saved on this phone and not synced yet. They stay here and sync the next time this account signs in on this phone. Sign out anyway?`);
}

function finishSignOut() {
  state.user = null;
  state.dashboard = null;
  state.wallet = null;
  state.wallets = [];
  clearProfile();
  closeModal();
  showLogin();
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
      <div class="field"><label for="registerInvite">Store invite code (cashiers only)</label><div class="input-wrap">${icon("manage_accounts")}<input id="registerInvite" autocomplete="off" autocapitalize="characters" placeholder="XXXXX-XXXXX"></div><small>Joining a store? Enter the code from the store owner. Leave it empty to start your own store.</small></div>
      <p class="auth-help legal-links">By creating an account you agree to the <a href="/terms" target="_blank" rel="noopener">Terms of Service</a> and the <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</p>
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
          password,
          inviteCode: document.getElementById("registerInvite").value
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not start account registration.");
      state.pendingSignupEmail = document.getElementById("registerEmail").value.trim().toLowerCase();
      showTotpEnrollment(data.secret, data.otpauthUri, data.recoveryCodes, { emailRequired: Boolean(data.emailVerificationRequired) });
    } catch (registrationError) {
      error.textContent = registrationError.message;
    } finally {
      button.disabled = false;
    }
  });
}

function showTotpEnrollment(secret, uri, recoveryCodes, { emailRequired = false } = {}) {
  document.querySelector(".app-shell").classList.add("signed-out");
  app.innerHTML = `<div class="login-page view-enter">
    <div class="login-brand"><div class="brand-mark">L</div><h1>Set up your code</h1></div>
    <form class="login-card card" id="enrollmentForm">
      <p class="auth-help">Scan this with Google Authenticator, Authy, Microsoft Authenticator, or any TOTP app, then enter the 6-digit code it shows.</p>
      <div id="totpQr" style="display:flex;justify-content:center;padding:8px 0"></div>
      <div class="demo-login" style="word-break:break-all">Can’t scan? Enter this key manually: <strong id="totpSecret">${escapeHtml(secret)}</strong></div>
      ${recoveryCodes && recoveryCodes.length ? `<div class="recovery-panel"><strong>Backup recovery codes</strong><p>Save these somewhere private. Each one signs you in once if you lose your authenticator app.</p><ul class="recovery-codes">${recoveryCodes.map(code => `<li>${escapeHtml(code)}</li>`).join("")}</ul></div>` : ""}
      ${emailRequired ? `<div class="field"><label for="enrollmentEmailCode">Code from your email</label><div class="input-wrap">${icon("mail")}<input id="enrollmentEmailCode" inputmode="numeric" autocomplete="one-time-code" maxlength="9" placeholder="1234 5678" required></div><small>Ledgerly sent an 8-digit code to <b>${escapeHtml(state.pendingSignupEmail)}</b>. Not there? Check spam, or <button class="text-button" type="button" id="resendEmailCode">send a new code</button>.</small></div>` : ""}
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
  document.getElementById("resendEmailCode")?.addEventListener("click", async () => {
    const error = document.getElementById("enrollmentError");
    try {
      const response = await fetch("/api/auth/register/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: state.pendingSignupEmail })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not send a new code.");
      error.textContent = "";
      showToast("New code sent. Use the latest email.");
    } catch (resendError) {
      error.textContent = resendError.message;
    }
  });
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
          code: document.getElementById("enrollmentCode").value,
          emailCode: document.getElementById("enrollmentEmailCode")?.value || ""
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
      <p class="auth-help">Confirm your password to start a new authenticator setup. New backup codes are issued now; the entry already in your app keeps working until you confirm the new one, and other devices are then signed out.</p>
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
      const response = await fetch("/api/me/two-factor/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: document.getElementById("confirmTwoFactorCode").value })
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

function openFeeSettings(walletId) {
  if (typeof walletId === "string" && walletId !== state.walletId) selectWallet(walletId);
  const rules = window.LedgerlyFees.normalizeRules(currentFeeRules()).rules;
  openModal(`
    <div class="sheet-header"><div><h3>${walletLogo()} ${W()} service fees</h3><span class="eyebrow">Cash-in and cash-out on ${W()}</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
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
      body: JSON.stringify({ ...normalized.rules, wallet: state.walletId })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not save your fee rules.");
    // state.wallets is the same list as state.dashboard.wallets, so this also
    // updates the copy saved for offline use.
    const saved = (state.wallets || []).find(wallet => wallet.id === (data.wallet || state.walletId));
    if (saved) saved.feeRules = data.feeRules;
    saveProfile();
    const activeView = document.querySelector(".nav-item.active")?.dataset.view || "dashboard";
    closeModal();
    showToast(`${W()} service fees saved`);
    render(activeView);
    if (!["cash-in", "cash-out", "load"].includes(activeView) && isOwner()) openWalletManager();
  } catch (saveError) {
    error.textContent = saveError.message || "Could not save your fee rules.";
  } finally {
    button.disabled = false;
  }
}

async function openAccountCenter() {
  let walletLoadError = "";
  if (!state.wallets?.length) {
    try {
      const response = await fetch("/api/wallets");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load your wallets.");
      state.wallets = data.wallets || [];
      resolveWallet();
    } catch (error) {
      walletLoadError = error.message || "Could not load your wallets.";
    }
  }
  const wallet = state.wallet;
  const shown = enabledWallets();
  const walletRow = shown.length
    ? shown.map(entry => `<article class="wallet-row">
        <div class="wallet-row-icon">${walletLogo(entry.id)}</div>
        <div class="wallet-row-main">
          <div class="wallet-row-name">${escapeHtml(entry.name)} <span class="eyebrow">${entry.hasQr ? "QR saved" : "No QR yet"}</span></div>
          <span>${escapeHtml(entry.displayName || "Account name not saved")}</span>
          <span>${escapeHtml(entry.mobile || `${entry.name} number not saved`)}</span>
          <span>Fees: ${escapeHtml(window.LedgerlyFees.describeRules(entry.feeRules || window.LedgerlyFees.DEFAULT_FEE_RULES))}</span>
        </div>
        <div class="wallet-row-balance">${state.hideBalances ? "₱•••" : peso((entry.balanceCents || 0) / 100)}</div>
      </article>`).join("")
    : `<div class="${walletLoadError ? "login-error" : "demo-login"}">${escapeHtml(walletLoadError || "No wallet saved yet.")}</div>`;

  openModal(`
    <div class="sheet-header">
      <div><h3>Profile & Security</h3><span class="eyebrow">${escapeHtml(state.user?.name || "Cashier")}</span></div>
      <button class="sheet-close" data-close>${icon("close")}</button>
    </div>
    <div class="account-profile">
      <div class="avatar" style="width:48px;height:48px">${escapeHtml((state.user?.name || "M").charAt(0))}</div>
      <div><strong>${escapeHtml(state.user?.name || "Cashier")}</strong><span>${escapeHtml(state.user?.email || "")}</span><span>${escapeHtml(state.user?.phoneMasked || "No phone on file")}</span><span>${isOwner() ? "Store owner" : "Cashier"}${wallet?.displayName ? ` · ${escapeHtml(wallet.displayName)}` : ""}</span></div>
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
    <button class="button" style="width:100%;margin-top:12px" id="plansFromCenter">${icon("payments")} Plan & billing</button>
    ${state.user?.isAdmin ? `<button class="button" style="width:100%;margin-top:8px" id="adminFromCenter">${icon("hub")} Ledgerly admin</button>` : ""}
    <p class="auth-help app-version legal-links">Ledgerly ${APP_VERSION} · <a href="/terms" target="_blank" rel="noopener">Terms</a> · <a href="/privacy" target="_blank" rel="noopener">Privacy</a></p>
    <div class="section-title" style="margin:14px 0 8px"><h3>Wallets</h3>${isOwner() ? '<button class="text-button" id="editWalletFromCenter">Manage ›</button>' : ""}</div>
    <div class="wallet-list">${walletRow}</div>
    ${isOwner() ? `<button class="button" style="width:100%;margin-top:14px" id="teamFromCenter">${icon("manage_accounts")} Team & cashiers</button>` : ""}
    <button class="button" style="width:100%;margin-top:8px" id="shiftsFromCenter">${icon("receipt_long")} ${isOwner() ? "Shift history" : "My shifts"}</button>
    <button class="button" style="width:100%;margin-top:14px" id="logoutAllButton">${icon("devices")} Sign out all devices</button>
    <button class="button" style="width:100%;margin-top:8px" id="logoutButton">${icon("logout")} Sign out</button>
  `);

  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#editProfileButton").addEventListener("click", openProfileEditor);
  bottomSheet.querySelector("#changePasswordButton").addEventListener("click", openPasswordChange);
  bottomSheet.querySelector("#editWalletFromCenter")?.addEventListener("click", openWalletManager);
  bottomSheet.querySelector("#teamFromCenter")?.addEventListener("click", openTeam);
  bottomSheet.querySelector("#shiftsFromCenter").addEventListener("click", openShiftHistory);
  bottomSheet.querySelector("#plansFromCenter").addEventListener("click", openPlans);
  bottomSheet.querySelector("#adminFromCenter")?.addEventListener("click", () => openAdmin());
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
    if (!confirmSignOutWithQueue()) return;
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Could not sign out. Please try again.");
      finishSignOut();
    } catch (error) {
      showToast(error.message || "Could not sign out. Please try again.");
    }
  });
  bottomSheet.querySelector("#logoutAllButton").addEventListener("click", async () => {
    if (!window.confirm("Sign out of Ledgerly on every device?")) return;
    if (!confirmSignOutWithQueue()) return;
    try {
      const response = await fetch("/api/auth/logout-all", { method: "POST" });
      if (!response.ok) throw new Error("Could not sign out other devices");
      finishSignOut();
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

/* ---------- forgot password ---------- */

function showForgotPassword(prefill = "") {
  document.querySelector(".app-shell").classList.add("signed-out");
  app.innerHTML = `<div class="login-page view-enter">
    <div class="login-brand"><div class="brand-mark">L</div><h1>Reset password</h1></div>
    <form class="login-card card" id="forgotForm">
      <p class="auth-help">Enter the email you sign in with. Ledgerly emails you a code to set a new password. You will still need your authenticator app to sign in.</p>
      <div class="field"><label for="forgotEmail">Email address</label><div class="input-wrap">${icon("mail")}<input id="forgotEmail" type="email" autocomplete="username" required value="${escapeHtml(prefill)}"></div></div>
      <p class="login-error" id="forgotError" aria-live="polite"></p>
      <button class="button primary" type="submit" id="forgotButton">${icon("mail")} Email me a code</button>
      <button class="text-button auth-switch" type="button" id="forgotBack">Back to sign in</button>
    </form>
  </div>`;
  document.getElementById("forgotBack").addEventListener("click", showLogin);
  document.getElementById("forgotForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("forgotButton");
    const error = document.getElementById("forgotError");
    const email = document.getElementById("forgotEmail").value.trim().toLowerCase();
    button.disabled = true;
    error.textContent = "";
    try {
      await requestPasswordCode(email);
      showResetPassword(email);
    } catch (forgotError) {
      error.textContent = forgotError.message;
    } finally {
      button.disabled = false;
    }
  });
}

async function requestPasswordCode(email) {
  const response = await fetch("/api/auth/password/forgot", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not send a reset code.");
}

function showResetPassword(email) {
  document.querySelector(".app-shell").classList.add("signed-out");
  app.innerHTML = `<div class="login-page view-enter">
    <div class="login-brand"><div class="brand-mark">L</div><h1>Set a new password</h1></div>
    <form class="login-card card" id="resetForm">
      <p class="auth-help">If <strong>${escapeHtml(email)}</strong> has a Ledgerly account, a code is on its way. It works for 15 minutes; check spam if you do not see it.</p>
      <div class="field"><label for="resetCode">Code from your email</label><div class="input-wrap">${icon("password")}<input id="resetCode" inputmode="numeric" autocomplete="one-time-code" maxlength="9" placeholder="1234 5678" required></div></div>
      <div class="field"><label for="resetNewPassword">New password</label><div class="input-wrap">${icon("lock_reset")}<input id="resetNewPassword" type="password" autocomplete="new-password" minlength="12" required></div><small>At least 12 characters. Every device signed in to this account is signed out.</small></div>
      <div class="field"><label for="resetConfirmPassword">Confirm new password</label><div class="input-wrap">${icon("lock")}<input id="resetConfirmPassword" type="password" autocomplete="new-password" minlength="12" required></div></div>
      <p class="login-error" id="resetError" aria-live="polite"></p>
      <button class="button primary" type="submit" id="resetButton">${icon("verified_user")} Set new password</button>
      <button class="text-button auth-switch" type="button" id="resetResend">Send a new code</button>
      <button class="text-button auth-switch" type="button" id="resetBack">Back to sign in</button>
    </form>
  </div>`;
  document.getElementById("resetBack").addEventListener("click", showLogin);
  document.getElementById("resetResend").addEventListener("click", async () => {
    const error = document.getElementById("resetError");
    try {
      await requestPasswordCode(email);
      error.textContent = "";
      showToast("New code sent. Use the latest email.");
    } catch (resendError) {
      error.textContent = resendError.message;
    }
  });
  document.getElementById("resetForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("resetButton");
    const error = document.getElementById("resetError");
    const newPassword = document.getElementById("resetNewPassword").value;
    if (newPassword !== document.getElementById("resetConfirmPassword").value) {
      error.textContent = "Passwords do not match.";
      return;
    }
    button.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch("/api/auth/password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: document.getElementById("resetCode").value, newPassword })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not set the new password.");
      showLogin();
      document.getElementById("loginEmail").value = email;
      showToast("Password changed. Sign in with it and your authenticator code.");
    } catch (resetError) {
      error.textContent = resetError.message;
      button.disabled = false;
    }
  });
}

/* ---------- plan and billing ---------- */

function shortDate(value) {
  const date = parseUtc(value);
  return date ? formatReportDate(storeDate(date)) : "";
}

function planName(plan) {
  return { trial: "Free trial", comp: "Free access", monthly: "Monthly", annual: "Annual", lifetime: "Lifetime" }[plan] || plan;
}

function planStatusText(sub) {
  if (!sub) return "";
  if (sub.status === "suspended") return `Suspended${sub.suspendedReason ? `: ${sub.suspendedReason}` : ""}. Read-only.`;
  if (sub.plan === "comp") return "Free access, with no end date.";
  if (sub.plan === "lifetime") return "Paid once. No renewals.";
  if (sub.status === "trial") return `${sub.daysLeft} day${sub.daysLeft === 1 ? "" : "s"} left · ends ${shortDate(sub.endsAt)}`;
  if (sub.status === "active") return `Paid until ${shortDate(sub.endsAt)}`;
  if (sub.status === "grace") return `Ended ${shortDate(sub.endsAt)}. Recording stops ${shortDate(sub.recordingEndsAt)}.`;
  return `Ended ${shortDate(sub.endsAt)}. Read-only until a plan is paid.`;
}

function planBadge(sub, suffix = "") {
  const look = { trial: ["open", "Trial"], active: ["even", "Active"], grace: ["over", "Grace"], expired: ["short", "Ended"], suspended: ["short", "Suspended"] };
  const [className, label] = look[sub?.status] || ["", sub?.status || ""];
  return `<span class="shift-badge ${className}">${escapeHtml(label + suffix)}</span>`;
}

function subscriptionBannerHtml(sub) {
  if (!sub) return "";
  const owner = isOwner();
  const banner = (attention, title, text) => `<section class="queue-banner plan-banner${attention ? " attention" : ""}" data-plan-banner>
      <div class="queue-banner-icon">${icon(attention ? "warning" : "verified_user")}</div>
      <div class="queue-banner-copy"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(text)}</span></div>
      <button class="text-button" type="button" data-open-plans>${owner ? "Plans ›" : "Details ›"}</button>
    </section>`;
  const askOwner = owner ? "" : " Ask the store owner to renew.";
  if (sub.status === "suspended") {
    return banner(true, "Store suspended", `${sub.suspendedReason ? `${sub.suspendedReason}. ` : ""}Ledgerly is read-only. Contact Ledgerly support.`);
  }
  if (sub.status === "expired") {
    return banner(true, sub.plan === "trial" ? "Free trial ended" : `${sub.planName} plan ended`,
      `Read-only: records can be viewed and exported, not added.${owner ? " Pay for a plan to keep recording." : askOwner}`);
  }
  if (sub.status === "grace") {
    return banner(true, `${sub.planName} plan ended ${shortDate(sub.endsAt)}`,
      `Recording stops ${shortDate(sub.recordingEndsAt)}.${owner ? " Pay now to keep recording." : askOwner}`);
  }
  if (sub.status === "trial") {
    return banner(false, `Free trial · ${sub.daysLeft} day${sub.daysLeft === 1 ? "" : "s"} left`,
      `Ends ${shortDate(sub.endsAt)}.${owner ? " Paying early keeps the trial days." : ""}`);
  }
  if (sub.status === "active" && sub.daysLeft !== null && sub.daysLeft <= 7) {
    return banner(false, `${sub.planName} plan ends ${shortDate(sub.endsAt)}`, owner ? "Renew before then to keep recording." : "The store owner can renew it.");
  }
  return "";
}

function paintSubscriptionBanner(sub) {
  const page = app.querySelector(":scope > .page");
  if (!page) return;
  page.querySelector(":scope > [data-plan-banner]")?.remove();
  const html = subscriptionBannerHtml(sub);
  if (!html) return;
  page.insertAdjacentHTML("afterbegin", html);
  page.querySelector(":scope > [data-plan-banner] [data-open-plans]")?.addEventListener("click", openPlans);
}

function planPeriod(plan) {
  if (plan.months === 1) return "per month";
  if (plan.months === 12) return "per year";
  if (plan.months) return `per ${plan.months} months`;
  return "one payment";
}

async function openPlans() {
  openModal(`
    <div class="sheet-header"><div><h3>Plan & billing</h3><span class="eyebrow">Ledgerly subscription</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <div id="plansBody"><div class="demo-login">Loading your plan…</div></div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  const body = bottomSheet.querySelector("#plansBody");
  try {
    const response = await fetch("/api/subscription");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load your plan.");
    const sub = data.subscription;
    const payments = data.payments || [];
    body.innerHTML = `
      <div class="plan-status${sub.readOnly ? " attention" : ""}">
        <div><strong>${escapeHtml(sub.planName)}</strong> ${planBadge(sub)}</div>
        <span>${escapeHtml(planStatusText(sub))}</span>
      </div>
      <div class="plan-list">${(data.plans || []).map(plan => `
        <article class="plan-card${sub.plan === plan.id ? " current" : ""}">
          <strong>${escapeHtml(plan.name)}</strong>
          <span class="plan-price">${peso(plan.price)}</span>
          <span class="plan-period">${planPeriod(plan)}</span>
          ${plan.regularPrice > plan.price ? `<span class="plan-save">Save ${peso(plan.regularPrice - plan.price)} (${Math.round((1 - plan.price / plan.regularPrice) * 100)}%)</span>` : ""}
        </article>`).join("")}</div>
      <p class="auth-help">One plan covers one store and all its cashiers, with free tech support and fixes. New stores get a ${data.trialDays}-day free trial. A paid plan keeps recording for ${data.graceDays} days after it ends while your payment arrives; after that Ledgerly is read-only until it is paid, and your records stay.</p>
      ${isOwner() ? `
        <div class="section-title" style="margin:14px 0 8px"><h3>How to pay</h3></div>
        <div class="pay-instructions">${escapeHtml(data.paymentInstructions || "Payment details are not set up yet. Contact Ledgerly support.")}</div>
        <p class="auth-help" style="margin-top:8px">Put your sign-in email (${escapeHtml(state.user?.email || "")}) in the payment note. Your plan is updated once the payment is confirmed; paying early never loses days.</p>`
        : `<p class="auth-help" style="margin-top:8px">Only the store owner can pay for the plan.</p>`}
      ${data.supportContact ? `<p class="auth-help" style="margin-top:8px">Support: <strong>${escapeHtml(data.supportContact)}</strong></p>` : ""}
      ${payments.length ? `
        <div class="section-title" style="margin:14px 0 8px"><h3>Payments</h3></div>
        ${payments.map(payment => `<article class="team-row">
          <div class="team-row-main"><strong>${escapeHtml(planName(payment.plan))} · ${peso(payment.amount_cents / 100)}</strong>
          <span>${escapeHtml(shortDate(payment.created_at))}${payment.access_until ? ` · paid until ${escapeHtml(shortDate(payment.access_until))}` : ""}${payment.reference ? ` · ref ${escapeHtml(payment.reference)}` : ""}</span></div>
        </article>`).join("")}` : ""}
      <p class="auth-help legal-links" style="margin-top:12px"><a href="/terms" target="_blank" rel="noopener">Terms of Service</a> · <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a></p>
    `;
  } catch (error) {
    body.innerHTML = `<p class="login-error">${escapeHtml(error.message)}</p>`;
  }
}

/* ---------- Ledgerly admin (the person who runs Ledgerly) ---------- */

async function adminRequest(path, body) {
  const response = await fetch(path, body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (HTTP ${response.status}).`);
  return data;
}

function openAdmin(query = "") {
  openModal(`
    <div class="sheet-header"><div><h3>Ledgerly admin</h3><span class="eyebrow">Every store on Ledgerly</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <div class="input-wrap" style="margin-bottom:10px">${icon("search")}<input id="adminSearch" autocomplete="off" placeholder="Search store, owner or email" value="${escapeHtml(query)}"></div>
    <div class="admin-summary" id="adminSummary"></div>
    <div id="adminStores"><div class="demo-login">Loading stores…</div></div>
    <button class="button" type="button" style="width:100%;margin-top:12px" id="adminSettingsButton">${icon("payments")} Payment details & support contact</button>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#adminSettingsButton").addEventListener("click", openAdminSettings);
  const search = bottomSheet.querySelector("#adminSearch");
  let timer = null;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => loadAdminStores(search.value.trim()), 300);
  });
  loadAdminStores(query);
}

async function loadAdminStores(query) {
  const list = bottomSheet.querySelector("#adminStores");
  const summary = bottomSheet.querySelector("#adminSummary");
  if (!list) return;
  try {
    const data = await adminRequest(`/api/admin/stores?q=${encodeURIComponent(query)}`);
    const stores = data.stores || [];
    if (!list.isConnected) return;
    const counts = {};
    stores.forEach(store => { counts[store.subscription.status] = (counts[store.subscription.status] || 0) + 1; });
    summary.innerHTML = Object.entries(counts).map(([status, count]) => planBadge({ status }, ` · ${count}`)).join("");
    list.innerHTML = stores.length ? stores.map(store => `
      <button class="admin-store-row" type="button" data-store-id="${store.id}">
        <div class="admin-store-main">
          <strong>${escapeHtml(store.name)} <span class="eyebrow">#${store.id}</span></strong>
          <span>${escapeHtml(store.ownerEmail || "No owner")}</span>
          <span>${escapeHtml(store.subscription.planName)} · ${escapeHtml(planStatusText(store.subscription))} · ${store.transactions} record${store.transactions === 1 ? "" : "s"}</span>
        </div>
        ${planBadge(store.subscription)}
      </button>`).join("") : '<div class="demo-login">No stores match.</div>';
    list.querySelectorAll("[data-store-id]").forEach(button =>
      button.addEventListener("click", () => openAdminStore(Number(button.dataset.storeId), query)));
  } catch (error) {
    list.innerHTML = `<p class="login-error">${escapeHtml(error.message)}</p>`;
  }
}

async function openAdminStore(id, query = "") {
  openModal(`
    <div class="sheet-header"><div><h3>Store #${id}</h3><span class="eyebrow">Ledgerly admin</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <button class="text-button" type="button" id="adminBack" style="margin-bottom:8px">‹ All stores</button>
    <div id="adminStoreBody"><div class="demo-login">Loading store…</div></div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#adminBack").addEventListener("click", () => openAdmin(query));
  const body = bottomSheet.querySelector("#adminStoreBody");
  let data;
  try {
    data = await adminRequest(`/api/admin/stores/${id}`);
  } catch (error) {
    body.innerHTML = `<p class="login-error">${escapeHtml(error.message)}</p>`;
    return;
  }
  const { store, payments = [], plans = [] } = data;
  const sub = store.subscription;
  const canExtend = ["trial", "monthly", "annual"].includes(sub.plan);
  const ownStore = store.id === state.user?.storeId;
  body.innerHTML = `
    <div class="plan-status${sub.readOnly ? " attention" : ""}">
      <div><strong>${escapeHtml(store.name)}</strong> ${planBadge(sub)}</div>
      <span>${escapeHtml(sub.planName)} · ${escapeHtml(planStatusText(sub))}</span>
    </div>
    <div class="admin-facts">
      <div><span>Owner</span>${escapeHtml(store.ownerName || "—")}</div>
      <div><span>Email</span>${escapeHtml(store.ownerEmail || "—")}${store.ownerEmailVerified ? "" : " (not confirmed)"}</div>
      <div><span>People</span>${store.members}</div>
      <div><span>Records</span>${store.transactions}</div>
      <div><span>Last record</span>${store.lastActivity ? escapeHtml(shortDate(store.lastActivity)) : "None yet"}</div>
      <div><span>Joined</span>${escapeHtml(shortDate(store.createdAt))}</div>
    </div>

    <div class="section-title" style="margin:16px 0 8px"><h3>Record a payment</h3></div>
    ${sub.plan === "lifetime" ? '<p class="auth-help">This store has Lifetime. No payments are needed.</p>' : `
    <form id="adminPaymentForm" class="form-card card" style="box-shadow:none;border:0;padding:0">
      <div class="field"><label for="adminPayPlan">Plan</label><div class="input-wrap"><select id="adminPayPlan">${plans.map(plan =>
        `<option value="${plan.id}" data-price="${plan.price}">${escapeHtml(plan.name)} · ${peso(plan.price)}</option>`).join("")}</select></div></div>
      <div class="field"><label for="adminPayAmount">Amount received</label><div class="input-wrap"><span class="currency">PHP</span><input id="adminPayAmount" inputmode="decimal" value="${plans[0] ? plans[0].price.toFixed(2) : ""}"></div></div>
      <div class="field"><label for="adminPayMethod">Paid by</label><div class="input-wrap"><input id="adminPayMethod" maxlength="40" placeholder="GCash, Maya, bank, cash…"></div></div>
      <div class="field"><label for="adminPayReference">Payment reference</label><div class="input-wrap">${icon("tag")}<input id="adminPayReference" maxlength="80" placeholder="From their receipt"></div></div>
      <div class="field"><label for="adminPayNote">Note (optional)</label><div class="input-wrap"><input id="adminPayNote" maxlength="200"></div></div>
      <button class="button primary" type="submit">${icon("check_circle")} Record payment</button>
    </form>`}

    <div class="section-title" style="margin:16px 0 8px"><h3>Access</h3></div>
    <div class="admin-actions">
      ${canExtend ? `<div class="input-wrap" style="height:44px"><input id="adminExtendDays" inputmode="numeric" value="7" aria-label="Days to add"><span class="currency">days</span></div>
      <button class="button" type="button" id="adminExtend">${icon("calendar_today")} Add days</button>` : ""}
      ${sub.plan !== "comp" ? `<button class="button" type="button" id="adminComp">${icon("verified_user")} Free access</button>` : ""}
      <button class="button" type="button" id="adminTrial">${icon("pending")} New 7-day trial</button>
      ${ownStore ? "" : sub.status === "suspended"
        ? `<button class="button" type="button" id="adminUnsuspend">${icon("check")} Lift suspension</button>`
        : `<button class="button" type="button" id="adminSuspend">${icon("warning")} Suspend</button>`}
    </div>

    ${payments.length ? `<div class="section-title" style="margin:16px 0 8px"><h3>Payments</h3></div>
      ${payments.map(payment => `<article class="team-row"><div class="team-row-main">
        <strong>${escapeHtml(planName(payment.plan))} · ${peso(payment.amount_cents / 100)}${payment.method ? ` · ${escapeHtml(payment.method)}` : ""}</strong>
        <span>${escapeHtml(shortDate(payment.created_at))}${payment.access_until ? ` · until ${escapeHtml(shortDate(payment.access_until))}` : ""}${payment.reference ? ` · ref ${escapeHtml(payment.reference)}` : ""}${payment.recorded_by ? ` · by ${escapeHtml(payment.recorded_by)}` : ""}</span>
        ${payment.note ? `<span>${escapeHtml(payment.note)}</span>` : ""}
      </div></article>`).join("")}` : ""}

    <div class="section-title" style="margin:16px 0 8px"><h3>Data</h3></div>
    <div class="admin-actions">
      <a class="button" href="/api/admin/stores/${store.id}/export" download>${icon("download")} Download data</a>
      <button class="button" type="button" id="adminRestore">${icon("sync")} Restore…</button>
      ${ownStore ? "" : `<button class="button danger" type="button" id="adminDelete" style="grid-column:1/-1">${icon("delete")} Delete store and its people…</button>`}
    </div>
    <p class="login-error" id="adminStoreError" aria-live="polite"></p>
  `;
  const error = body.querySelector("#adminStoreError");
  const act = async (path, payload, message) => {
    error.textContent = "";
    try {
      await adminRequest(path, payload);
      showToast(message);
      openAdminStore(id, query);
    } catch (actionError) {
      error.textContent = actionError.message;
    }
  };
  const planSelect = body.querySelector("#adminPayPlan");
  planSelect?.addEventListener("change", () => {
    body.querySelector("#adminPayAmount").value = Number(planSelect.selectedOptions[0].dataset.price).toFixed(2);
  });
  body.querySelector("#adminPaymentForm")?.addEventListener("submit", event => {
    event.preventDefault();
    const plan = planSelect.value;
    const amount = body.querySelector("#adminPayAmount").value.replace(/[^\d.]/g, "");
    if (!window.confirm(`Record ${peso(amount || 0)} for the ${planName(plan)} plan of ${store.name}?`)) return;
    act(`/api/admin/stores/${id}/payments`, {
      plan,
      amount,
      method: body.querySelector("#adminPayMethod").value,
      reference: body.querySelector("#adminPayReference").value,
      note: body.querySelector("#adminPayNote").value
    }, "Payment recorded");
  });
  body.querySelector("#adminExtend")?.addEventListener("click", () =>
    act(`/api/admin/stores/${id}/extend`, { days: Number(body.querySelector("#adminExtendDays").value) }, "Days added"));
  body.querySelector("#adminComp")?.addEventListener("click", () => {
    if (window.confirm(`Give ${store.name} free access with no end date?`)) act(`/api/admin/stores/${id}/plan`, { plan: "comp" }, "Free access given");
  });
  body.querySelector("#adminTrial")?.addEventListener("click", () => {
    if (window.confirm(`Start a new 7-day trial for ${store.name}? Any paid time left is replaced.`)) act(`/api/admin/stores/${id}/plan`, { plan: "trial" }, "Trial started");
  });
  body.querySelector("#adminSuspend")?.addEventListener("click", () => {
    const reason = window.prompt(`Suspend ${store.name}? It becomes read-only. Reason shown to the store (optional):`, "");
    if (reason !== null) act(`/api/admin/stores/${id}/suspend`, { suspended: true, reason }, "Store suspended");
  });
  body.querySelector("#adminUnsuspend")?.addEventListener("click", () =>
    act(`/api/admin/stores/${id}/suspend`, { suspended: false }, "Suspension lifted"));
  body.querySelector("#adminRestore").addEventListener("click", () => openAdminRestore(store, query));
  body.querySelector("#adminDelete")?.addEventListener("click", async () => {
    const typed = window.prompt(`This deletes ${store.name}, its ${store.members} account(s), wallets, shifts and ${store.transactions} record(s). It cannot be undone here (nightly backups keep a copy for up to 6 months). Download the data first if they want it.\n\nType the store name to delete it:`);
    if (typed === null) return;
    try {
      await adminRequest(`/api/admin/stores/${id}/delete`, { confirm: typed });
      showToast("Store deleted");
      openAdmin(query);
    } catch (deleteError) {
      error.textContent = deleteError.message;
    }
  });
}

async function openAdminRestore(store, query) {
  openModal(`
    <div class="sheet-header"><div><h3>Restore ${escapeHtml(store.name)}</h3><span class="eyebrow">Only this store changes</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <button class="text-button" type="button" id="restoreBack" style="margin-bottom:8px">‹ Back to the store</button>
    <p class="auth-help" style="margin-top:0">Puts this store’s records and wallet balances back as they were at that point. Records made since then are replaced. Its people, plan and payments do not change. The current records are saved as a snapshot first, so a restore can be undone.</p>
    <div id="restoreBody"><div class="demo-login">Loading restore points…</div></div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#restoreBack").addEventListener("click", () => openAdminStore(store.id, query));
  const body = bottomSheet.querySelector("#restoreBody");
  let data;
  try {
    data = await adminRequest(`/api/admin/stores/${store.id}/restore-points`);
  } catch (error) {
    body.innerHTML = `<p class="login-error">${escapeHtml(error.message)}</p>`;
    return;
  }
  const backups = data.backups || [];
  const snapshots = data.snapshots || [];
  body.innerHTML = `
    <div class="section-title" style="margin:8px 0"><h3>Nightly backups</h3></div>
    ${backups.length ? backups.map(backup => `<article class="team-row">
      <div class="team-row-main"><strong>${escapeHtml(formatReportDate(backup.day))}</strong><span>Taken ${escapeHtml(formatStoreTime(backup.created_at))}</span></div>
      <button class="text-button" type="button" data-restore-backup="${escapeHtml(backup.day)}">Restore</button>
    </article>`).join("") : '<div class="demo-login">No nightly backups yet.</div>'}
    <div class="section-title" style="margin:14px 0 8px"><h3>Snapshots</h3></div>
    ${snapshots.length ? snapshots.map(snapshot => `<article class="team-row">
      <div class="team-row-main"><strong>${escapeHtml(formatStoreTime(snapshot.created_at))} · ${snapshot.rows} row${snapshot.rows === 1 ? "" : "s"}</strong><span>${escapeHtml(snapshot.reason)}</span></div>
      <button class="text-button" type="button" data-restore-snapshot="${snapshot.id}">Restore</button>
    </article>`).join("") : '<div class="demo-login">No snapshots yet. One is saved before every restore.</div>'}
    <p class="login-error" id="restoreError" aria-live="polite"></p>
  `;
  const run = async (payload, label) => {
    if (!window.confirm(`Restore ${store.name} to ${label}? Records made since then are replaced. The current records are saved as a snapshot first.`)) return;
    const error = body.querySelector("#restoreError");
    error.textContent = "";
    try {
      const result = await adminRequest(`/api/admin/stores/${store.id}/restore`, { ...payload, confirm: true });
      const restored = result.restored || {};
      showToast(`Restored: ${restored.transactions || 0} records, ${restored.shifts || 0} shifts, ${restored.wallets || 0} wallets`);
      openAdminRestore(store, query);
    } catch (restoreError) {
      error.textContent = restoreError.message;
    }
  };
  body.querySelectorAll("[data-restore-backup]").forEach(button => button.addEventListener("click", () =>
    run({ source: "backup", day: button.dataset.restoreBackup }, `the ${formatReportDate(button.dataset.restoreBackup)} backup`)));
  body.querySelectorAll("[data-restore-snapshot]").forEach(button => button.addEventListener("click", () =>
    run({ source: "snapshot", snapshotId: Number(button.dataset.restoreSnapshot) }, "that snapshot")));
}

async function openAdminSettings() {
  openModal(`
    <div class="sheet-header"><div><h3>Payment details</h3><span class="eyebrow">Shown to every store owner</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <button class="text-button" type="button" id="settingsBack" style="margin-bottom:8px">‹ All stores</button>
    <div id="settingsBody"><div class="demo-login">Loading…</div></div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#settingsBack").addEventListener("click", () => openAdmin());
  const body = bottomSheet.querySelector("#settingsBody");
  let data;
  try {
    data = await adminRequest("/api/admin/settings");
  } catch (error) {
    body.innerHTML = `<p class="login-error">${escapeHtml(error.message)}</p>`;
    return;
  }
  const settings = data.settings || {};
  body.innerHTML = `
    <div class="${data.emailReady ? "demo-login" : "queue-banner attention"}" style="margin-bottom:12px">${data.emailReady
      ? "Email is set up: sign-up codes and password reset work."
      : "Email is not set up yet, so sign-ups are not confirmed by email and password reset is off. See “Email” in the README."}</div>
    <form id="settingsForm" class="form-card card" style="box-shadow:none;border:0;padding:0">
      <div class="field"><label for="settingPayment">How to pay</label><textarea id="settingPayment" maxlength="2000" placeholder="e.g. Send to GCash 09XX XXX XXXX (Juan D.)">${escapeHtml(settings.payment_instructions || "")}</textarea><small>Shown on every owner’s Plan & billing screen.</small></div>
      <div class="field"><label for="settingSupport">Support contact</label><div class="input-wrap">${icon("mail")}<input id="settingSupport" maxlength="200" value="${escapeHtml(settings.support_contact || "")}" placeholder="Email, Messenger page or mobile number"></div><small>Shown in the app and on the Terms and Privacy pages.</small></div>
      <div class="field"><label for="settingBusiness">Business name</label><div class="input-wrap">${icon("account_balance")}<input id="settingBusiness" maxlength="100" value="${escapeHtml(settings.business_name || "")}" placeholder="Ledgerly"></div><small>The name that runs Ledgerly, on the Terms and Privacy pages.</small></div>
      <p class="login-error" id="settingsError" aria-live="polite"></p>
      <button class="button primary" type="submit">${icon("save")} Save</button>
    </form>
  `;
  body.querySelector("#settingsForm").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      await adminRequest("/api/admin/settings", {
        payment_instructions: body.querySelector("#settingPayment").value,
        support_contact: body.querySelector("#settingSupport").value,
        business_name: body.querySelector("#settingBusiness").value
      });
      showToast("Saved");
      openAdmin();
    } catch (error) {
      body.querySelector("#settingsError").textContent = error.message;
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

/* ---------- installing on the home screen ---------- */

// Android's Chrome offers an install prompt (beforeinstallprompt). iPhones and
// iPads never do: Ledgerly is added from Safari's Share menu (since iOS 16.4
// also from Chrome, Edge or Firefox), so the app shows the steps instead.
// In-app browsers (Messenger, Facebook, Instagram, TikTok…) can do neither:
// they are told to open the page in Safari or Chrome first. A Home Screen icon
// added as a plain bookmark opens Safari; it must be added again as a web app.
// `var` because the sign-in screen can be drawn before this line has run.
var deferredInstallPrompt = null;
const INSTALL_DISMISSED_KEY = "ledgerly-install-dismissed";
const IOS_SHARE_ICON = `<svg class="icon inline-icon" viewBox="0 -960 960 960" aria-label="Share"><path d="M240-40q-33 0-56.5-23.5T160-120v-440q0-33 23.5-56.5T240-640h120v80H240v440h480v-440H600v-80h120q33 0 56.5 23.5T800-560v440q0 33-23.5 56.5T720-40H240Zm200-280v-447l-64 64-56-57 160-160 160 160-56 57-64-64v447h-80Z"/></svg>`;

function installContext() {
  const ua = navigator.userAgent || "";
  // iPadOS asks for desktop sites and reports itself as a Mac with a touch screen.
  const ios = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /android/i.test(ua);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const appMatch = ua.match(/Messenger|Instagram|TikTok|musical_ly|Line\/|Snapchat|Viber/i);
  const facebook = /FBAN|FBAV|FB_IAB|FBIOS/.test(ua);
  const inApp = Boolean(appMatch) || facebook || /GSA\//.test(ua)
    // An iPhone web view inside some other app has no "Safari/" in its name.
    || (ios && !/Safari\//.test(ua))
    || (android && /; wv\)/.test(ua));
  const appName = appMatch
    ? { musical_ly: "TikTok", "line/": "LINE" }[appMatch[0].toLowerCase()] || appMatch[0]
    : facebook ? "Facebook" : /GSA\//.test(ua) ? "the Google app" : "this app";
  const browser = /CriOS/.test(ua) ? "Chrome" : /FxiOS/.test(ua) ? "Firefox" : /EdgiOS/.test(ua) ? "Edge" : /OPiOS|OPT\//.test(ua) ? "Opera" : "Safari";
  const version = ua.match(/OS (\d+)[_.](\d+)/);
  // 0 when unknown (iPadOS's desktop-style name): treat as current.
  const iosVersion = version ? Number(version[1]) + Number(version[2]) / 100 : 0;
  return { ios, android, standalone, inApp, appName, browser, iosVersion };
}

// Whether to offer installing at all on this phone and browser.
function installOffered(ctx = installContext()) {
  return !ctx.standalone && (ctx.ios || ctx.inApp || Boolean(deferredInstallPrompt));
}

function installGuideHtml(ctx = installContext()) {
  const steps = items => `<ol class="install-steps">${items.map(item => `<li>${item}</li>`).join("")}</ol>`;
  const copyLink = `<button class="button" type="button" id="installCopyLink">${icon("link")} Copy Ledgerly's link</button>`;
  const afterIos = `
    <div class="install-note"><strong>Already have a Ledgerly icon that opens Safari?</strong> It was saved as a bookmark. Press and hold it, remove it, then add it again with the steps above.</div>
    <div class="install-note"><strong>Sign in once more in the new app.</strong> The Home Screen app keeps its own sign-in, separate from ${ctx.browser}. Let any records waiting to sync finish here first.</div>`;
  if (ctx.inApp) {
    const target = ctx.ios ? "Safari" : "Chrome";
    return `
      <p class="auth-help">You opened Ledgerly inside ${escapeHtml(ctx.appName)}. Its built-in browser can't add apps to your Home Screen, so open Ledgerly in ${target} first.</p>
      ${ctx.android ? `<button class="button primary" type="button" id="installOpenChrome">${icon("link")} Open in Chrome</button>` : ""}
      ${steps(ctx.ios
        ? ["Tap <strong>•••</strong> (or the compass or share button) in a corner of this screen.", "Choose <strong>Open in Safari</strong> or <strong>Open in external browser</strong>.", "In Safari, tap the install button again for the next steps."]
        : ["Tap <strong>⋮</strong> in a corner of this screen.", "Choose <strong>Open in Chrome</strong> or <strong>Open in browser</strong>.", "In Chrome, tap <strong>Install</strong> when Ledgerly offers it."])}
      <p class="auth-help">No such option? Copy the link and paste it into ${target}'s address bar.</p>
      ${copyLink}`;
  }
  if (ctx.ios) {
    if (ctx.browser !== "Safari" && ctx.iosVersion && ctx.iosVersion < 16.04) {
      return `
        <p class="auth-help">On this iOS version only Safari can add Ledgerly to your Home Screen. Open Ledgerly in Safari, then tap the install button there.</p>
        ${copyLink}`;
    }
    const share = ctx.browser === "Safari"
      ? `Tap the Share button ${IOS_SHARE_ICON} — at the bottom of the screen on iPhone, at the top on iPad. Don't see it? Tap <strong>•••</strong> first, then <strong>Share</strong>.`
      : ctx.browser === "Firefox"
        ? `Tap the menu <strong>☰</strong>, then <strong>Share</strong> ${IOS_SHARE_ICON}.`
        : `Tap the Share button ${IOS_SHARE_ICON} in the address bar (or in the <strong>•••</strong> menu).`;
    return `
      ${steps([
        share,
        "Scroll down the list and tap <strong>Add to Home Screen</strong>.",
        "Keep <strong>Open as Web App</strong> switched on, then tap <strong>Add</strong>.",
        `Close ${ctx.browser} and open <strong>Ledgerly</strong> from its new Home Screen icon. It opens full screen, without the browser.`
      ])}
      ${afterIos}`;
  }
  if (deferredInstallPrompt) {
    return `
      <p class="auth-help">Install Ledgerly to open it from your Home Screen, full screen and without the browser.</p>
      <button class="button primary" type="button" id="installPromptButton">${icon("install_mobile")} Install Ledgerly</button>`;
  }
  return `
    ${steps([
      "Open your browser's menu (<strong>⋮</strong> or <strong>☰</strong>).",
      "Tap <strong>Install app</strong> or <strong>Add to Home screen</strong> (in Samsung Internet: <strong>Add page to</strong> → <strong>Home screen</strong>).",
      "Open Ledgerly from its new Home Screen icon."
    ])}
    <p class="auth-help">No such option? Open Ledgerly in Chrome.</p>`;
}

function wireInstallGuide(root) {
  root.querySelector("#installCopyLink")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.origin);
      showToast("Link copied. Paste it into your browser's address bar.");
    } catch {
      showToast(`Ledgerly's link: ${location.origin}`);
    }
  });
  root.querySelector("#installOpenChrome")?.addEventListener("click", () => {
    followLink(`intent://${location.host}/#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(location.origin)};end`);
  });
  root.querySelector("#installPromptButton")?.addEventListener("click", promptInstall);
}

function openInstallGuide() {
  const ctx = installContext();
  const title = ctx.inApp ? "Open in your browser first" : ctx.ios ? `Add Ledgerly to your ${/ipad/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent) ? "iPad" : "iPhone"}` : "Install Ledgerly";
  openModal(`
    <div class="sheet-header"><div><h3>${title}</h3><span class="eyebrow">Home Screen app</span></div><button class="sheet-close" data-close>${icon("close")}</button></div>
    <div class="install-guide">${installGuideHtml(ctx)}</div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  wireInstallGuide(bottomSheet);
}

async function promptInstall() {
  if (!deferredInstallPrompt) {
    openInstallGuide();
    return;
  }
  const prompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  prompt.prompt();
  await prompt.userChoice.catch(() => null);
  refreshInstallUi();
}

// A short card on the sign-in screen and a dismissible strip on the dashboard.
function installCardHtml(where) {
  const ctx = installContext();
  if (!installOffered(ctx)) return "";
  if (where === "dashboard" && localStorage.getItem(INSTALL_DISMISSED_KEY)) return "";
  const text = ctx.inApp
    ? `Open Ledgerly in ${ctx.ios ? "Safari" : "Chrome"} to install it on your Home Screen.`
    : ctx.ios
      ? "Add Ledgerly to your Home Screen so it opens like an app, without Safari."
      : "Install Ledgerly so it opens like an app from your Home Screen.";
  return `<section class="install-card" id="installCard" data-where="${where}">
    <div class="security-strip-icon">${icon("install_mobile")}</div>
    <div class="security-strip-copy"><strong>${ctx.inApp ? "Open in your browser" : "Install Ledgerly"}</strong><span>${text}</span></div>
    <button class="text-button" type="button" id="installCardButton">${ctx.inApp ? "How" : ctx.ios ? "Show me" : "Install"} ›</button>
    ${where === "dashboard" ? `<button class="install-card-close" type="button" id="installCardDismiss" aria-label="Hide this">${icon("close")}</button>` : ""}
  </section>`;
}

function wireInstallCard() {
  document.getElementById("installCardButton")?.addEventListener("click", () => {
    const ctx = installContext();
    if (deferredInstallPrompt && !ctx.ios && !ctx.inApp) promptInstall();
    else openInstallGuide();
  });
  document.getElementById("installCardDismiss")?.addEventListener("click", () => {
    localStorage.setItem(INSTALL_DISMISSED_KEY, "1");
    document.getElementById("installCard")?.remove();
  });
}

function refreshInstallUi() {
  const ctx = installContext();
  const offered = installOffered(ctx);
  const button = document.getElementById("installButton");
  if (button) button.hidden = !offered;
  const card = document.getElementById("installCard");
  if (card && !offered) card.remove();
  // The prompt can arrive after the sign-in screen is drawn.
  const slot = document.getElementById("installCardSlot");
  if (slot && !card && offered) {
    slot.innerHTML = installCardHtml(slot.dataset.where);
    wireInstallCard();
  }
}

document.getElementById("installButton")?.addEventListener("click", () => {
  const ctx = installContext();
  if (deferredInstallPrompt && !ctx.ios && !ctx.inApp) promptInstall();
  else openInstallGuide();
});

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  refreshInstallUi();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  refreshInstallUi();
  showToast("Ledgerly installed. Open it from your Home Screen.");
});

refreshInstallUi();

/* ---------- the phone's Back button ---------- */

// Android's Back button (and the back swipe) leaves a web app as soon as its
// history runs out. Ledgerly keeps one extra history entry, so Back acts inside
// the app first: it closes an open sheet, goes from Cash-In, Cash-Out or
// Reports to the dashboard, and from the sign-up form to sign in. On the
// dashboard or the sign-in screen the first Back only says how to close; a
// second Back within two seconds closes Ledgerly. Chrome skips history entries
// a page adds before anyone has touched it, so the entry is added on a touch.
const BACK_GUARD = "ledgerlyBack";
const BACK_EXIT_WINDOW_MS = 2000;
let backGuarded = false;
let backExitTimer = null;

function armBackGuard() {
  if (backGuarded || backExitTimer) return;
  history.pushState({ [BACK_GUARD]: true }, "", location.href);
  backGuarded = true;
}

// Does what Back means on the current screen; false when there is nowhere
// left to go back to inside Ledgerly.
function handleInAppBack() {
  if (!modalBackdrop.hidden) {
    // The sheet's own close button, so anything it does on closing still runs.
    const close = bottomSheet.querySelector("[data-close], [id^='close']");
    if (close) close.click();
    else closeModal();
    return true;
  }
  if (state.user) {
    if (state.view !== "dashboard") {
      render("dashboard");
      return true;
    }
    return false;
  }
  // Signed out: the sign-up form and the sign-in code step go back to sign
  // in. Other steps (a new authenticator, recovery codes) stay put.
  if ((document.getElementById("registerName") && !document.getElementById("totpSecret")) ||
      document.getElementById("loginVerificationForm")) {
    showLogin();
    return true;
  }
  return false;
}

window.addEventListener("popstate", event => {
  if (event.state && event.state[BACK_GUARD]) {
    backGuarded = true; // Forward again, onto the guard.
    return;
  }
  if (!backGuarded) return;
  backGuarded = false;
  if (handleInAppBack()) {
    armBackGuard();
    return;
  }
  showToast("Press back again to close Ledgerly");
  backExitTimer = setTimeout(() => {
    backExitTimer = null;
    armBackGuard();
  }, BACK_EXIT_WINDOW_MS);
});

["pointerdown", "keydown", "touchstart"].forEach(type =>
  window.addEventListener(type, armBackGuard, { capture: true, passive: true }));

window.addEventListener("offline", () => {
  state.offline = true;
  showToast("You are offline. New transactions are saved on this phone.");
});
window.addEventListener("online", () => {
  showToast("Back online");
  if (!state.user) return;
  loadAccountDashboard();
  syncQueue({ quiet: true });
});
// A safety net for connections that come back without an "online" event.
window.setInterval(() => {
  if (state.user && loadQueue().some(item => !item.error)) syncQueue({ quiet: true });
}, 60000);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js").catch(() => {});
  });
}

function startSignedIn(user, { offline = false } = {}) {
  state.user = user;
  state.walletId = savedWalletId();
  state.offline = offline;
  document.querySelector(".app-shell").classList.remove("signed-out");
  bindShell();
  render("dashboard");
  if (!offline) handleSharedBalanceOnLoad();
}

// Start-up: with no connection, a phone that was signed in opens on its last
// saved data so cashiers can keep recording; everything syncs on reconnect.
(async () => {
  let response;
  try {
    response = await fetch("/api/me");
  } catch {
    response = null;
  }
  if (response && response.ok) {
    const user = await response.json();
    const cached = loadProfile();
    if (cached?.user?.id === user.id) state.dashboard = cached.dashboard || null;
    state.user = user;
    saveProfile();
    startSignedIn(user);
    return;
  }
  const offline = !response || isOfflineResponse(response);
  const cached = offline ? loadProfile() : null;
  if (cached) {
    state.dashboard = cached.dashboard || null;
    startSignedIn(cached.user, { offline: true });
    showToast("Offline: showing your last saved data. New transactions sync when you reconnect.");
    return;
  }
  if (!offline) clearProfile();
  showLogin();
})();

handleWalletLaunchResult();
