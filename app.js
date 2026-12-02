const app = document.getElementById("app");
const toast = document.getElementById("toast");
const modalBackdrop = document.getElementById("modalBackdrop");
const bottomSheet = document.getElementById("bottomSheet");

const state = {
  cashInAmount: 5000,
  cashOutAmount: 10000,
  selectedRail: "GCash",
  ledgerFilter: "all",
  selectedOutRail: "GCash",
  ledgerSort: "newest",
  ledgerFrom: (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  })(),
  ledgerTo: (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  })(),
  ledgerRail: "all",
  hideBalances: false,
  pendingSignupEmail: "",
  user: null
};

const transactions = [
  { type: "in", rail: "GCash", name: "Juan D.", mobile: "0917-***-4829", amount: 5000, fee: 10, time: "2:32 PM", ref: "INP-20250518-8823190" },
  { type: "out", rail: "Maya", name: "Angelica R.", mobile: "0928-***-1102", amount: 2500, fee: 10, time: "2:15 PM", ref: "OUT-20250518-5519201" },
  { type: "in", rail: "GrabPay", name: "Maria S.", mobile: "0905-***-1920", amount: 1200, fee: 5, time: "1:58 PM", ref: "INP-20250518-2209145" },
  { type: "out", rail: "GCash", name: "Roberto C.", mobile: "0919-***-7772", amount: 1200, fee: 10, time: "1:43 PM", ref: "OUT-20250518-4918830" },
  { type: "in", rail: "ShopeePay", name: "Carla M.", mobile: "0966-***-4182", amount: 300, fee: 5, time: "12:48 PM", ref: "INP-20250518-3041829" }
];

function peso(value) {
  return "₱" + Number(value).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function openModal(html) {
  bottomSheet.innerHTML = html;
  modalBackdrop.hidden = false;
}

function closeModal() {
  if (state.qrScannerStop) state.qrScannerStop();
  if (state.qrStream) state.qrStream.getTracks().forEach(track => track.stop());
  state.qrScannerStop = null;
  state.qrStream = null;
  modalBackdrop.hidden = true;
}

function dashboardView() {
  return `
    <div class="page view-enter">
      <section class="liquidity-banner">
        <div class="liquidity-left">
          <div class="liquidity-icon"><span class="material-symbols-rounded">account_balance_wallet</span></div>
          <div><p class="liquidity-label">Combined Total Liquidity</p><p class="liquidity-value" id="dashboardLiquidity">₱0.00</p></div>
        </div>
        <div class="balanced-pill"><i></i> Balanced</div>
      </section>

      <section class="hero-card">
        <div class="hero-row">
          <div class="hero-label">Total E-Wallet Float</div>
          <div class="hero-badge">Demo wallet</div>
        </div>
        <div class="hero-amount"><strong id="dashboardFloat">₱0.00</strong><span>PHP</span><button class="eye-button" id="eyeToggle" aria-label="Hide balance"><span class="material-symbols-rounded">visibility</span></button></div>
        <div class="hero-foot"><div><span class="material-symbols-rounded">hub</span> 6 Linked Merchant Rails</div><div class="synced">Synced 2m ago</div></div>
      </section>

      <section class="metrics">
        <article class="metric-card card">
          <div class="metric-head"><span>Total Wallet Float</span><i class="status-dot"></i></div>
          <div><strong id="dashboardAvailableCash">₱0.00</strong><div class="metric-foot">Across your linked rails</div></div>
        </article>
        <article class="metric-card card positive">
          <div class="metric-head"><span>Fees Earned</span><div class="commission">All time</div></div>
          <div><strong id="dashboardFees">+₱0.00</strong><div class="metric-foot" id="dashboardTxnCount">0 transactions</div></div>
        </article>
      </section>

      <section class="alert-card" id="lowFloatAlert" hidden>
        <div class="alert-icon"><span class="material-symbols-rounded">warning</span></div>
        <div class="alert-copy">
          <div class="alert-copy-head"><span>Low Float Alert</span><span id="lowFloatRail"></span></div>
          <p>Balance is <strong id="lowFloatAmount"></strong>, below the recommended float of <strong id="lowFloatThreshold"></strong>.</p>
          <div class="alert-actions"><button class="button small danger" id="topUpButton"><span class="material-symbols-rounded">add_circle</span> One-Tap Top-Up</button><span>Min deposit ₱5k</span></div>
        </div>
      </section>

      <section class="primary-actions">
        <button class="quick-action primary" data-go="cash-in"><div class="action-icon"><span class="material-symbols-rounded">move_to_inbox</span></div><span>Cash-In</span><small>Add to Wallet</small></button>
        <button class="quick-action" data-go="cash-out"><div class="action-icon"><span class="material-symbols-rounded">outbox</span></div><span>Cash-Out</span><small>Disburse Cash</small></button>
        <button class="quick-action" data-go="ledger"><div class="action-icon"><span class="material-symbols-rounded">assessment</span></div><span>Reports</span><small>Audit Ledger</small></button>
      </section>

      <section class="page" style="gap:10px">
        <div class="section-title"><h3>Connected Rails <span class="tier-pill">6 Rails</span></h3><button class="text-button">Manage ›</button></div>
        <div class="rails-grid">
          ${railCard("G", "GCash", "0.00", "100k")}
          ${railCard("M", "Maya", "0.00", "100k")}
          ${railCard("GP", "GrabPay", "0.00", "50k")}
          ${railCard("SP", "ShopeePay", "0.00", "15k")}
          ${railCard("GT", "GoTyme", "0.00", "50k")}
          ${railCard("MB", "MariBank", "0.00", "50k")}
        </div>
      </section>

      <section class="ledger-preview">
        <div class="section-title"><h3>Recent Ledger</h3><button class="text-button" data-go="ledger">View Full ›</button></div>
        <div id="recentLedgerList" class="recent-ledger-list"><div class="demo-login">Loading your transactions…</div></div>
      </section>
    </div>`;
}

function railCard(mark, name, amount, limit, low = false) {
  return `<article class="rail-card card ${low ? "low" : ""}" data-rail="${name}">
    <div class="rail-head"><div class="rail-name"><div class="rail-logo">${mark}</div>${name}</div>${low ? '<span class="low-pill">Low</span>' : '<i class="status-dot"></i>'}</div>
    <strong data-rail-balance>₱${amount}</strong><span class="rail-limit">Limit: ₱${limit}</span>
    <button class="button small ${low ? "danger" : ""}" ${low ? 'data-action="topup"' : ""}>${low ? '<span class="material-symbols-rounded">priority_high</span>Top Up Now' : '<span class="material-symbols-rounded">swap_horiz</span>Transfer'}</button>
  </article>`;
}

function feedItem(type, mobile, rail, meta, amount, fee = 0) {
  const positive = amount > 0;
  return `<article class="feed-card"><div class="feed-left"><div class="feed-icon"><span class="material-symbols-rounded">${positive ? "move_to_inbox" : "outbox"}</span></div><div class="feed-main"><strong>${escapeHtml(mobile)} <span class="status-pill" style="padding:2px 6px;font-size:8px">${escapeHtml(rail)}</span></strong><span>${escapeHtml(meta)}</span></div></div><div class="feed-amount ${positive ? "" : "out"}"><strong>${positive ? "+" : "-"}${peso(Math.abs(amount))}</strong><span>Fee ${peso(fee)}</span></div></article>`;
}

function cashInView() {
  return `
    <div class="page view-enter">
      <section class="float-strip">
        <div class="float-chip"><span>E-Wallet Float</span><strong id="cashInFloat">₱0.00</strong></div>
        <div class="float-chip"><span>Wallet Float</span><strong id="cashInAvailable">₱0.00</strong></div>
      </section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">1</div><h3>Select Customer E-Wallet</h3></div>
        <div class="rail-picker" id="railPicker">
          ${railChip("G", "GCash", "Instant • QR Ph", true)}
          ${railChip("M", "Maya", "Instant")}
          ${railChip("GP", "GrabPay", "Instant")}
          ${railChip("SP", "ShopeePay", "Instant")}
          ${railChip("C", "Coins.ph", "Wallet & Crypto")}
          ${railChip("GT", "GoTyme", "Bank • Instant")}
          ${railChip("MB", "MariBank", "Bank • Instant")}
        </div>
      </section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">2</div><h3>Customer Details & Amount</h3></div>
        <div class="form-card card">
          <div class="field"><label>Recipient Mobile Number</label><div class="input-wrap"><span class="material-symbols-rounded">phone_iphone</span><input id="customerMobile" type="tel" value="0917 842 1930"><button class="icon-button" id="scanButton"><span class="material-symbols-rounded">qr_code_scanner</span></button></div></div>
          <div class="field"><label>Cash-In Amount</label><div class="chip-row" id="cashInChips">${[500,1000,5000,10000].map(v => `<button class="chip ${v === state.cashInAmount ? "active" : ""}" data-amount="${v}">${peso(v).replace(".00","")}</button>`).join("")}</div>
          <div class="input-wrap amount-input"><span class="currency">PHP</span><input id="cashInAmount" inputmode="numeric" value="${state.cashInAmount.toLocaleString("en-PH")}"></div></div>
        </div>
        <div class="summary-card card">
          <div class="summary-line"><span>Cash-In Fee</span><strong id="cashInFee">${state.cashInAmount <= 500 ? "₱5.00" : "₱10.00"}</strong></div>
          <div class="summary-line"><span>Selected Rail</span><strong id="selectedRailName">${state.selectedRail}</strong></div>
          <div class="summary-line total"><span>Customer Receives</span><strong id="cashInTotal">${peso(state.cashInAmount)}</strong></div>
        </div>
      </section>
      <div class="sticky-action">
        <div class="qr-actions">
          <button class="button" id="scanQrButton"><span class="material-symbols-rounded">qr_code_scanner</span> Scan QR</button>
          <button class="button primary" id="generateQrButton"><span class="material-symbols-rounded">qr_code_2</span> Generate QR</button>
        </div>
        <button class="button primary confirm-cashin" id="confirmCashIn"><span class="material-symbols-rounded">check_circle</span> Confirm Cash-In</button>
      </div>
    </div>`;
}

function railChip(mark, name, meta, selected = false) {
  return `<button class="rail-chip ${selected ? "selected" : ""}" data-rail="${name}"><div class="rail-logo">${mark}</div><div><strong>${name}</strong><span>${meta}</span></div></button>`;
}

function cashOutView() {
  return `
    <div class="page view-enter">
      <section class="operating-banner">
        <div class="hero-row"><div class="eyebrow">Cash Disbursement</div><div class="status-pill">Ready</div></div>
        <div class="hero-row" style="margin-top:10px"><div><div class="eyebrow">Available Cash</div><strong style="font-size:24px">₱142,850.00</strong></div><span style="font-size:10px">Mobile POS</span></div>
      </section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">1</div><h3>Select Incoming E-Wallet</h3></div>
        <div class="rail-picker" id="outRailPicker">${railChip("G","GCash","Tiered Fee",true)}${railChip("M","Maya","Tiered Fee")}${railChip("GP","GrabPay","Tiered Fee")}${railChip("SP","ShopeePay","Tiered Fee")}${railChip("GT","GoTyme","Bank • Tiered Fee")}${railChip("MB","MariBank","Bank • Tiered Fee")}</div>
      </section>

      <section class="page" style="gap:10px">
        <div class="step-heading"><div class="step-number">2</div><h3>Verify Cash-Out</h3></div>
        <div class="form-card card">
          <div class="field"><label>Customer Mobile Number</label><div class="input-wrap"><span class="material-symbols-rounded">phone_iphone</span><input type="tel" value="+63 0917 555 0192"></div></div>
          <div class="field"><label>Provider Reference <button type="button" class="text-button" id="matchSmsButton" style="float:right">Match SMS</button></label><div class="input-wrap"><span class="material-symbols-rounded">tag</span><input id="providerReference" value="# GC-8492019482"></div></div>
          <div class="field"><label>Withdrawal Amount</label><div class="input-wrap amount-input"><span class="currency">PHP</span><input id="cashOutAmount" inputmode="numeric" value="${state.cashOutAmount.toLocaleString("en-PH")}"></div>
          <div class="chip-row">${[1000,5000,10000,25000].map(v => `<button class="chip ${v === state.cashOutAmount ? "active" : ""}" data-cashout="${v}">${peso(v).replace(".00","")}</button>`).join("")}</div></div>
        </div>
        <div class="summary-card card">
          <div class="summary-line"><span>Cash-Out Amount</span><strong id="outGross">${peso(state.cashOutAmount)}</strong></div>
          <div class="summary-line"><span>Merchant Fee</span><strong>+₱10.00</strong></div>
          <div class="summary-line total"><span>Cash to Hand</span><strong id="outCash">${peso(state.cashOutAmount - 10)}</strong></div>
        </div>
      </section>
      <div class="sticky-action"><button class="button danger" id="confirmCashOut"><span class="material-symbols-rounded">payments</span> Disburse Cash</button></div>
    </div>`;
}

function ledgerView() {
  return `
    <div class="page view-enter">
      <div class="ledger-toolbar">
        <button class="button" id="reportDateButton"><span class="material-symbols-rounded">calendar_today</span> ${formatReportRange(state.ledgerFrom, state.ledgerTo)}</button>
        <select class="sort-select" id="ledgerRail" aria-label="Filter by rail">
          <option value="all">All rails</option>
          <option>GCash</option><option>Maya</option><option>GrabPay</option><option>ShopeePay</option><option>GoTyme</option><option>MariBank</option><option>Coins.ph</option>
        </select>
        <select class="sort-select" id="ledgerSort" aria-label="Sort transactions">
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
          <option value="highest">Highest amount</option>
          <option value="lowest">Lowest amount</option>
        </select>
        <button class="button" id="exportButton"><span class="material-symbols-rounded">download</span> Export</button>
      </div>
      <div class="ledger-totals card">
        <div class="ledger-total"><span>Cash-In</span><strong id="reportCashIn">₱0.00</strong></div>
        <div class="ledger-total"><span>Cash-Out</span><strong id="reportCashOut">₱0.00</strong></div>
        <div class="ledger-total highlight"><span>Fees</span><strong id="reportFees">₱0.00</strong></div>
      </div>
      <div class="report-caption" id="reportCaption">Loading report…</div>
      <div class="ledger-search"><span class="material-symbols-rounded">search</span><input id="ledgerSearch" placeholder="Search customer or reference..."></div>
      <div class="chip-row" id="ledgerFilters">
        <button class="chip ${state.ledgerFilter === "all" ? "active" : ""}" data-filter="all">All (0)</button>
        <button class="chip ${state.ledgerFilter === "in" ? "active" : ""}" data-filter="in">Cash-In (0)</button>
        <button class="chip ${state.ledgerFilter === "out" ? "active" : ""}" data-filter="out">Cash-Out (0)</button>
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
  return `<article class="transaction-card card" data-type="${txn.type}" data-search="${txn.name} ${txn.mobile} ${txn.rail} ${txn.ref}" data-amount="${txn.amount}" data-time="${txn.time}">
    <div class="transaction-head"><div class="transaction-info"><div class="feed-icon"><span class="material-symbols-rounded">${txn.type === "in" ? "arrow_downward" : "arrow_upward"}</span></div><div><strong>${txn.rail} ${txn.type === "in" ? "Cash-In" : "Cash-Out"}</strong><p>${txn.type === "in" ? "To" : "From"}: ${txn.name} (${txn.mobile})</p></div></div><div class="transaction-meta"><strong>${txn.type === "in" ? "+" : "-"}${peso(txn.amount)}</strong><span>${txn.time} • Fee +₱${txn.fee}</span></div></div>
    <div class="transaction-ref"><code>${txn.ref}</code><div style="display:flex;align-items:center;gap:6px"><span class="success-badge">Success</span><button class="icon-button" style="width:28px;height:28px" data-print="${txn.ref}"><span class="material-symbols-rounded">print</span></button></div></div>
  </article>`;
}

function render(view = "dashboard") {
  app.innerHTML = view === "dashboard" ? dashboardView()
    : view === "cash-in" ? cashInView()
    : view === "cash-out" ? cashOutView()
    : ledgerView();

  document.querySelectorAll(".nav-item").forEach(item => item.classList.toggle("active", item.dataset.view === view));
  bindView(view);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function bindView(view) {
  document.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => render(button.dataset.go)));
  enableHorizontalDrag();
  document.querySelector(".notification-button")?.addEventListener("click", openNotifications);
  loadAccountDashboard();

  if (view === "dashboard") {
    const eyeToggle = document.getElementById("eyeToggle");
    eyeToggle?.addEventListener("click", () => {
      state.hideBalances = !state.hideBalances;
      loadAccountDashboard();
      eyeToggle.setAttribute("aria-label", state.hideBalances ? "Show balance" : "Hide balance");
      eyeToggle.innerHTML = `<span class="material-symbols-rounded">${state.hideBalances ? "visibility_off" : "visibility"}</span>`;
    });
    document.getElementById("topUpButton")?.addEventListener("click", () => openTopUp());
    document.querySelectorAll('[data-action="topup"]').forEach(button => button.addEventListener("click", openTopUp));
    document.querySelectorAll(".rail-card .button").forEach(button => {
      button.addEventListener("click", () => {
        if (button.dataset.action === "topup") openTopUp();
        else openRailTransfer(button.closest(".rail-card").querySelector(".rail-name").textContent.trim());
      });
    });
    document.querySelector(".section-title .text-button")?.addEventListener("click", openRailManager);
  }

  if (view === "cash-in") bindCashIn();
  if (view === "cash-out") bindCashOut();
  if (view === "ledger") bindLedger();
}

async function loadAccountDashboard() {
  try {
    const response = await fetch("/api/dashboard");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load account balances.");
    const totalCents = data.rails.reduce((total, rail) => total + rail.balance_cents, 0);
    const total = state.hideBalances ? "₱•••,•••.••" : peso(totalCents / 100);
    ["dashboardFloat", "dashboardLiquidity", "dashboardAvailableCash", "cashInFloat", "cashInAvailable"]
      .forEach(id => {
        const element = document.getElementById(id);
        if (element) element.textContent = total;
      });
    const fees = document.getElementById("dashboardFees");
    if (fees) fees.textContent = `+${peso(data.totals.fees_cents / 100)}`;
    const count = document.getElementById("dashboardTxnCount");
    if (count) count.textContent = `${data.totals.transaction_count} transactions`;
    data.rails.forEach(rail => {
      const card = document.querySelector(`[data-rail="${CSS.escape(rail.name)}"]`);
      const balance = card?.querySelector("[data-rail-balance]");
      if (balance) balance.textContent = state.hideBalances ? "₱•••,•••.••" : peso(rail.balance_cents / 100);
    });
    const alert = document.getElementById("lowFloatAlert");
    const lowRail = data.rails.find(rail => rail.balance_cents < rail.limit_cents * 0.2);
    if (alert) {
      alert.hidden = !lowRail;
      if (lowRail) {
        document.getElementById("lowFloatRail").textContent = lowRail.name;
        document.getElementById("lowFloatAmount").textContent = peso(lowRail.balance_cents / 100);
        document.getElementById("lowFloatThreshold").textContent = peso(lowRail.limit_cents * 0.2 / 100);
      }
    }
    const recent = document.getElementById("recentLedgerList");
    if (recent) {
      recent.innerHTML = data.recentTransactions.length
        ? data.recentTransactions.map(row => feedItem(
          row.type, row.customer_name, row.rail,
          `${row.created_at} • ${row.type === "in" ? "Cash In" : "Cash Out"}`,
          row.type === "in" ? row.amount_cents / 100 : -row.amount_cents / 100,
          row.fee_cents / 100
        )).join("")
        : '<div class="demo-login">No transactions yet.</div>';
    }
  } catch (error) {
    showToast(error.message || "Could not load account balances.");
  }
}

function bindCashIn() {
  enableHorizontalDrag();
  document.querySelectorAll("#railPicker .rail-chip").forEach(button => button.addEventListener("click", () => {
    document.querySelectorAll("#railPicker .rail-chip").forEach(item => item.classList.remove("selected"));
    button.classList.add("selected");
    state.selectedRail = button.dataset.rail;
    document.getElementById("selectedRailName").textContent = state.selectedRail;
  }));
  const amountInput = document.getElementById("cashInAmount");
  document.querySelectorAll("#cashInChips [data-amount]").forEach(button => button.addEventListener("click", () => {
    document.querySelectorAll("#cashInChips [data-amount]").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    state.cashInAmount = Number(button.dataset.amount);
    amountInput.value = state.cashInAmount.toLocaleString("en-PH");
    updateCashIn();
  }));
  amountInput.addEventListener("input", () => {
    state.cashInAmount = Number(amountInput.value.replace(/[^\d]/g,"")) || 0;
    updateCashIn();
  });
  document.getElementById("scanButton")?.addEventListener("click", openQrScanner);
  document.getElementById("scanQrButton")?.addEventListener("click", openQrScanner);
  document.getElementById("generateQrButton")?.addEventListener("click", openGeneratedQr);
  document.getElementById("confirmCashIn")?.addEventListener("click", confirmCashIn);
}

function updateCashIn() {
  const fee = state.cashInAmount <= 500 ? 5 : 10;
  document.getElementById("cashInFee").textContent = peso(fee);
  document.getElementById("cashInTotal").textContent = peso(state.cashInAmount);
}

function confirmCashIn() {
  const fee = state.cashInAmount <= 500 ? 5 : 10;
  fetch("/api/transactions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "in",
      rail: state.selectedRail,
      customerName: "Customer",
      mobile: document.getElementById("customerMobile")?.value || "0917-***-1930",
      amount: state.cashInAmount,
      fee
    })
  }).then(async response => {
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Transaction failed.");
    openModal(`<div class="success-screen"><div class="success-icon"><span class="material-symbols-rounded">check</span></div><h3>Cash-In Confirmed</h3><p>${peso(state.cashInAmount)} will be credited to ${state.selectedRail}.</p><p><strong>${data.reference}</strong></p><button class="button primary" style="width:100%" id="doneCashIn">Done</button></div>`);
    document.getElementById("doneCashIn").addEventListener("click", closeModal);
  }).catch(error => showToast(error.message));
}

function bindCashOut() {
  enableHorizontalDrag();
  document.getElementById("matchSmsButton")?.addEventListener("click", () => {
    document.getElementById("providerReference").value = "# GC-" + Math.floor(1000000000 + Math.random() * 9000000000);
    showToast("SMS reference matched");
  });
  document.querySelectorAll("#outRailPicker .rail-chip").forEach(button => button.addEventListener("click", () => {
    document.querySelectorAll("#outRailPicker .rail-chip").forEach(item => item.classList.remove("selected"));
    button.classList.add("selected");
    state.selectedOutRail = button.dataset.rail;
  }));
  const amountInput = document.getElementById("cashOutAmount");
  document.querySelectorAll("[data-cashout]").forEach(button => button.addEventListener("click", () => {
    document.querySelectorAll("[data-cashout]").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    state.cashOutAmount = Number(button.dataset.cashout);
    amountInput.value = state.cashOutAmount.toLocaleString("en-PH");
    updateCashOut();
  }));
  amountInput.addEventListener("input", () => {
    state.cashOutAmount = Number(amountInput.value.replace(/[^\d]/g,"")) || 0;
    updateCashOut();
  });
  document.getElementById("confirmCashOut")?.addEventListener("click", () => {
    fetch("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "out",
        rail: state.selectedOutRail,
        customerName: "Customer",
        mobile: "+63 0917 555 0192",
        amount: state.cashOutAmount,
        fee: 10
      })
    }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Transaction failed.");
      openModal(`<div class="success-screen"><div class="success-icon"><span class="material-symbols-rounded">payments</span></div><h3>Cash-Out Disbursed</h3><p>${peso(state.cashOutAmount - 10)} is ready for customer handover.</p><p><strong>${data.reference}</strong></p><button class="button primary" style="width:100%" id="doneCashOut">Done</button></div>`);
      document.getElementById("doneCashOut").addEventListener("click", closeModal);
    }).catch(error => showToast(error.message));
  });
}

function updateCashOut() {
  document.getElementById("outGross").textContent = peso(state.cashOutAmount);
  document.getElementById("outCash").textContent = peso(state.cashOutAmount - 10);
}

function bindLedger() {
  enableHorizontalDrag();
  const railSelect = document.getElementById("ledgerRail");
  railSelect.value = state.ledgerRail;
  railSelect.addEventListener("change", () => {
    state.ledgerRail = railSelect.value;
    refreshLedger();
  });
  refreshLedger();

  const search = document.getElementById("ledgerSearch");
  search.addEventListener("input", filterLedger);
  document.querySelectorAll("#ledgerFilters [data-filter]").forEach(button => button.addEventListener("click", () => {
    state.ledgerFilter = button.dataset.filter;
    document.querySelectorAll("#ledgerFilters [data-filter]").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    filterLedger();
  }));
  document.getElementById("exportButton")?.addEventListener("click", () => {
    const params = new URLSearchParams({ from: state.ledgerFrom, to: state.ledgerTo, rail: state.ledgerRail });
    window.location.href = `/api/export?${params}`;
  });
  document.getElementById("reportDateButton")?.addEventListener("click", openDateSelector);
}

async function refreshLedger() {
  const list = document.getElementById("transactionList");
  if (!list) return;
  list.innerHTML = '<div class="demo-login">Loading transactions…</div>';
  try {
    const params = new URLSearchParams({ from: state.ledgerFrom, to: state.ledgerTo, rail: state.ledgerRail });
    const response = await fetch(`/api/transactions?${params}`);
    const rows = await response.json();
    if (!response.ok) throw new Error(rows.error || "Could not load report.");

    const inRows = rows.filter(row => row.type === "in");
    const outRows = rows.filter(row => row.type === "out");
    const sum = (items, key) => items.reduce((total, row) => total + row[key], 0) / 100;
    document.getElementById("reportCashIn").textContent = peso(sum(inRows, "amount_cents"));
    document.getElementById("reportCashOut").textContent = peso(sum(outRows, "amount_cents"));
    document.getElementById("reportFees").textContent = peso(sum(rows, "fee_cents"));
    document.getElementById("reportCaption").textContent =
      `${rows.length} transactions • ${formatReportRange(state.ledgerFrom, state.ledgerTo)} • ${state.ledgerRail === "all" ? "All rails" : state.ledgerRail}`;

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
      ref: row.reference
    })).join("") : '<div class="demo-login">No transactions found for this date and rail.</div>';
    bindLedgerActions();
    filterLedger();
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

  openModal(`
    <div class="receipt-preview">
      <div class="receipt-sheet">
        <div class="receipt-brand"><strong>Ledgerly</strong><span>Transaction Receipt</span></div>
        <div class="receipt-line"><span>Reference</span><strong>${reference}</strong></div>
        <div class="receipt-line"><span>Transaction</span><strong>${title}</strong></div>
        <div class="receipt-line"><span>Details</span><strong>${details}</strong></div>
        <div class="receipt-total"><span>Amount</span><strong>${amount}</strong></div>
      </div>
      <div class="sheet-actions">
        <button class="button" id="closeReceipt"><span class="material-symbols-rounded">close</span> Close</button>
        <button class="button primary" id="printReceipt"><span class="material-symbols-rounded">print</span> Print / Save PDF</button>
      </div>
    </div>
  `);
  bottomSheet.querySelector("#closeReceipt").addEventListener("click", closeModal);
  bottomSheet.querySelector("#printReceipt").addEventListener("click", () => {
    const receipt = bottomSheet.querySelector(".receipt-sheet").outerHTML;
    const printWindow = window.open("", "_blank", "width=420,height=700");
    printWindow.document.write(`<!doctype html><html><head><title>${reference}</title><style>body{font-family:Arial,sans-serif;padding:24px}.receipt-sheet{max-width:320px;margin:auto}.receipt-brand{text-align:center;border-bottom:1px dashed #333;padding-bottom:12px;margin-bottom:12px}.receipt-brand strong,.receipt-brand span{display:block}.receipt-line,.receipt-total{display:flex;justify-content:space-between;gap:12px;margin:8px 0;font-size:12px}.receipt-total{border-top:1px dashed #333;padding-top:10px;font-size:16px}@media print{body{padding:0}}</style></head><body>${receipt}</body></html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  });
}

function filterLedger() {
  const query = (document.getElementById("ledgerSearch").value || "").toLowerCase();
  document.querySelectorAll(".transaction-card").forEach(card => {
    const matchesType = state.ledgerFilter === "all" || card.dataset.type === state.ledgerFilter;
    const matchesSearch = card.dataset.search.toLowerCase().includes(query);
    card.style.display = matchesType && matchesSearch ? "flex" : "none";
  });
}

function openGeneratedQr() {
  const payload = JSON.stringify({
    app: "Ledgerly",
    rail: state.selectedRail,
    amount: state.cashInAmount,
    currency: "PHP",
    recipient: "Ledgerly Merchant"
  });
  openModal(`
    <div class="sheet-header"><div><h3>${state.selectedRail} Payment QR</h3><span class="eyebrow">Customer scan to pay</span></div><button class="sheet-close" data-close><span class="material-symbols-rounded">close</span></button></div>
    <div class="qr-preview">
      <div id="generatedQr"></div>
      <strong>${state.selectedRail}</strong>
      <span>${peso(state.cashInAmount)}</span>
    </div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  if (window.QRCode) {
    new QRCode(bottomSheet.querySelector("#generatedQr"), {
      text: payload,
      width: 220,
      height: 220,
      correctLevel: QRCode.CorrectLevel.M
    });
  } else {
    bottomSheet.querySelector("#generatedQr").innerHTML = '<span class="eyebrow">QR library unavailable</span>';
  }
}

async function openQrScanner() {
  openModal(`
    <div class="sheet-header"><div><h3>Scan QR</h3><span class="eyebrow">Use phone camera</span></div><button class="sheet-close" data-close><span class="material-symbols-rounded">close</span></button></div>
    <div class="qr-scanner">
      <video id="qrVideo" autoplay playsinline muted></video>
      <div class="qr-frame"></div>
      <p id="qrScanStatus">Opening camera...</p>
    </div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", () => stopQrScanner());

  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera is not available.");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    state.qrStream = stream;
    const video = bottomSheet.querySelector("#qrVideo");
    video.srcObject = stream;
    await video.play();

    if (!("BarcodeDetector" in window)) {
      bottomSheet.querySelector("#qrScanStatus").textContent = "Camera ready. Point at a Ledgerly QR.";
      return;
    }
    const detector = new BarcodeDetector({ formats: ["qr_code"] });
    let running = true;
    state.qrScannerStop = () => { running = false; };
    const scan = async () => {
      if (!running) return;
      try {
        const codes = await detector.detect(video);
        if (codes.length) {
          bottomSheet.querySelector("#qrScanStatus").textContent = "QR detected";
          try {
            const value = JSON.parse(codes[0].rawValue);
            if (value.rail) {
              state.selectedRail = value.rail;
              if (document.getElementById("selectedRailName")) {
                document.getElementById("selectedRailName").textContent = value.rail;
              }
            }
            if (value.amount) {
              state.cashInAmount = Number(value.amount);
              const input = document.getElementById("cashInAmount");
              if (input) input.value = state.cashInAmount.toLocaleString("en-PH");
              updateCashIn();
            }
          } catch (_) {}
          stopQrScanner();
          showToast("QR code scanned");
          return;
        }
      } catch (_) {}
      requestAnimationFrame(scan);
    };
    scan();
  } catch (error) {
    bottomSheet.querySelector("#qrScanStatus").textContent = error.message || "Camera permission denied.";
  }
}

function stopQrScanner() {
  if (state.qrScannerStop) state.qrScannerStop();
  if (state.qrStream) state.qrStream.getTracks().forEach(track => track.stop());
  state.qrStream = null;
  closeModal();
}

function openTopUp() {
  openModal(`
    <div class="sheet-header"><div><h3>Top-Up Merchant Float</h3><span class="eyebrow">ShopeePay • Low balance</span></div><button class="sheet-close" data-close><span class="material-symbols-rounded">close</span></button></div>
    <div class="field" style="margin-bottom:12px"><label>Funding Source</label><div class="chip-row" id="fundingSources">
      <button class="chip active" data-funding-source="BPI"><strong>BPI</strong></button>
    </div><div class="input-wrap" style="margin-top:8px"><span class="material-symbols-rounded">account_balance</span><strong id="fundingSourceName" style="font-size:12px">BPI Merchant Checking (*9941)</strong><span class="eyebrow" id="fundingSourceMode" style="margin-left:auto">Connected</span></div></div>
    <div class="field"><label>Top-Up Amount</label><div class="chip-row" id="topUpAmounts">${[5000,10000,20000].map((v,i) => `<button class="chip ${i === 1 ? "active" : ""}" data-topup-amount="${v}">${peso(v).replace(".00","")}</button>`).join("")}</div></div>
    <div class="summary-card card" style="margin:12px 0"><div class="summary-line"><span>Current Balance</span><strong>₱11,000.00</strong></div><div class="summary-line total"><span>After Top-Up</span><strong style="color:#006f66">₱21,000.00</strong></div></div>
    <button class="button primary" style="width:100%" id="confirmTopUp"><span class="material-symbols-rounded">bolt</span> Load ₱10,000 Float</button>
  `);
  let topUpAmount = 10000;
  bottomSheet.querySelectorAll("[data-funding-source]").forEach(button => button.addEventListener("click", () => {
    bottomSheet.querySelectorAll("[data-funding-source]").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    const source = button.dataset.fundingSource;
    const name = bottomSheet.querySelector("#fundingSourceName");
    const mode = bottomSheet.querySelector("#fundingSourceMode");
    if (source === "BPI") {
      name.textContent = "BPI Merchant Checking (*9941)";
      mode.textContent = "Connected";
    } else {
      name.textContent = `${source} Demo Account`;
      mode.textContent = "Demo";
    }
  }));
  bottomSheet.querySelectorAll("[data-topup-amount]").forEach(button => button.addEventListener("click", () => {
    bottomSheet.querySelectorAll("[data-topup-amount]").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    topUpAmount = Number(button.dataset.topupAmount);
    bottomSheet.querySelector(".summary-line.total strong").textContent = peso(11000 + topUpAmount);
    bottomSheet.querySelector("#confirmTopUp").innerHTML = `<span class="material-symbols-rounded">bolt</span> Load ${peso(topUpAmount).replace(".00","")} Float`;
  }));
  enableHorizontalDrag();
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#confirmTopUp").addEventListener("click", () => {
    fetch("/api/topup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rail: "ShopeePay", amount: topUpAmount })
    }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Top-up failed.");
      closeModal();
      showToast(`${peso(topUpAmount).replace(".00","")} ShopeePay top-up completed`);
    }).catch(error => showToast(error.message));
  });
}

function enableHorizontalDrag() {
  document.querySelectorAll(".rail-picker").forEach(container => {
    if (container.dataset.dragBound === "true") return;
    container.dataset.dragBound = "true";
    let dragging = false;
    let startX = 0;
    let startScroll = 0;

    container.addEventListener("pointerdown", event => {
      if (event.pointerType === "touch") return;
      dragging = true;
      startX = event.clientX;
      startScroll = container.scrollLeft;
      container.classList.add("dragging");
      container.setPointerCapture(event.pointerId);
    });
    container.addEventListener("pointermove", event => {
      if (!dragging) return;
      container.scrollLeft = startScroll - (event.clientX - startX);
    });
    container.addEventListener("pointerup", event => {
      dragging = false;
      container.classList.remove("dragging");
      if (container.hasPointerCapture(event.pointerId)) container.releasePointerCapture(event.pointerId);
    });
    container.addEventListener("pointercancel", () => {
      dragging = false;
      container.classList.remove("dragging");
    });
  });
}

function openNotifications() {
  openModal(`
    <div class="sheet-header"><div><h3>Notifications</h3><span class="eyebrow">3 recent updates</span></div><button class="sheet-close" data-close><span class="material-symbols-rounded">close</span></button></div>
    <div class="ledger-preview">
      <article class="feed-card"><div class="feed-left"><div class="feed-icon" style="color:#d97706;background:#fff7ed"><span class="material-symbols-rounded">warning</span></div><div class="feed-main"><strong>ShopeePay float is low</strong><span>Current balance is ₱11,000.00</span></div></div></article>
      <article class="feed-card"><div class="feed-left"><div class="feed-icon"><span class="material-symbols-rounded">sync</span></div><div class="feed-main"><strong>Ledger synced</strong><span>All transactions are up to date</span></div></div></article>
      <article class="feed-card"><div class="feed-left"><div class="feed-icon"><span class="material-symbols-rounded">phone_iphone</span></div><div class="feed-main"><strong>Mobile POS ready</strong><span>Ledgerly is active on this device</span></div></div></article>
    </div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
}

function openRailManager() {
  openModal(`
    <div class="sheet-header"><div><h3>Manage Connected Rails</h3><span class="eyebrow">6 merchant accounts</span></div><button class="sheet-close" data-close><span class="material-symbols-rounded">close</span></button></div>
    <div class="ledger-preview">
      ${["GCash", "Maya", "GrabPay", "ShopeePay", "GoTyme", "MariBank"].map(name => `<article class="feed-card"><div class="feed-left"><div class="rail-logo">${name === "GoTyme" ? "GT" : name === "MariBank" ? "MB" : name[0]}</div><div class="feed-main"><strong>${name}</strong><span>${name === "GoTyme" || name === "MariBank" ? "Demo account • registration pending" : "Connected • instant settlement"}</span></div></div><button class="button small" data-manage-rail="${name}">Manage</button></article>`).join("")}
    </div>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelectorAll("[data-manage-rail]").forEach(button => button.addEventListener("click", () => openRailTransfer(button.dataset.manageRail)));
}

function openRailTransfer(name) {
  openModal(`
    <div class="sheet-header"><div><h3>${name} Rail</h3><span class="eyebrow">Float transfer</span></div><button class="sheet-close" data-close><span class="material-symbols-rounded">close</span></button></div>
    ${name === "GoTyme" || name === "MariBank" ? `<div class="demo-login" style="margin-bottom:12px"><strong>Demo account</strong><br>${name} live bank registration requires provider credentials and approval.</div>` : ""}
    <div class="field"><label>Transfer Amount</label><div class="input-wrap amount-input"><span class="currency">PHP</span><input id="railTransferAmount" inputmode="numeric" value="5,000"></div></div>
    <div class="field" style="margin-top:12px"><label>Destination</label><div class="input-wrap"><span class="material-symbols-rounded">account_balance</span><strong style="font-size:12px">BPI Merchant Checking (*9941)</strong></div></div>
    <button class="button primary" style="width:100%;margin-top:14px" id="confirmRailTransfer"><span class="material-symbols-rounded">swap_horiz</span> Confirm Transfer</button>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#confirmRailTransfer").addEventListener("click", () => {
    closeModal();
    showToast(`${name} transfer submitted`);
  });
}

function openDateSelector() {
  openModal(`
    <div class="sheet-header"><div><h3>Report Date Range</h3><span class="eyebrow">Choose the period to report</span></div><button class="sheet-close" data-close><span class="material-symbols-rounded">close</span></button></div>
    <div class="date-range-fields">
      <div class="field"><label for="reportFromDate">From date</label><input class="bank-select" id="reportFromDate" type="date" value="${state.ledgerFrom}" required></div>
      <div class="field"><label for="reportToDate">To date</label><input class="bank-select" id="reportToDate" type="date" value="${state.ledgerTo}" required></div>
    </div>
    <button class="button primary" style="width:100%;margin-top:14px" id="applyReportDate"><span class="material-symbols-rounded">assessment</span> Show Report</button>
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
    if (dateButton) dateButton.innerHTML = `<span class="material-symbols-rounded">calendar_today</span> ${formatReportRange(from, to)}`;
    closeModal();
    refreshLedger();
  });
}

function loginView() {
  return `<div class="login-page view-enter">
    <div class="login-brand"><div class="brand-mark">L</div><h1>Ledgerly</h1></div>
    <form class="login-card card" id="loginForm">
      <h2>Sign in to Ledgerly</h2>
      <div class="field"><label for="loginEmail">Email address</label><div class="input-wrap"><span class="material-symbols-rounded">mail</span><input id="loginEmail" type="email" autocomplete="username" required></div></div>
      <div class="field"><label for="loginPassword">Password</label><div class="input-wrap"><span class="material-symbols-rounded">lock</span><input id="loginPassword" type="password" autocomplete="current-password" required></div></div>
      <p class="login-error" id="loginError"></p>
      <button class="button primary" type="submit" id="loginButton"><span class="material-symbols-rounded">login</span> Sign in</button>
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
        showSignInVerification(data.email, data.phoneMasked);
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
}

function showRegistration() {
  document.querySelector(".app-shell").classList.add("signed-out");
  app.innerHTML = `<div class="login-page view-enter">
    <div class="login-brand"><div class="brand-mark">L</div><h1>Ledgerly</h1></div>
    <form class="login-card card" id="registrationForm">
      <h2>Create your account</h2>
      <p class="auth-help">We’ll verify your mobile number by SMS before creating your account.</p>
      <div class="field"><label for="registerName">Full name</label><div class="input-wrap"><span class="material-symbols-rounded">person</span><input id="registerName" autocomplete="name" maxlength="80" required></div></div>
      <div class="field"><label for="registerEmail">Email address</label><div class="input-wrap"><span class="material-symbols-rounded">mail</span><input id="registerEmail" type="email" autocomplete="email" required></div></div>
      <div class="field"><label for="registerPhone">Mobile number</label><div class="input-wrap"><span class="material-symbols-rounded">phone_iphone</span><input id="registerPhone" type="tel" autocomplete="tel" placeholder="09xx xxx xxxx or +63…" required></div></div>
      <div class="field"><label for="registerPassword">Password</label><div class="input-wrap"><span class="material-symbols-rounded">lock</span><input id="registerPassword" type="password" autocomplete="new-password" minlength="12" required></div><small>At least 12 characters. Passwords cannot be viewed later.</small></div>
      <div class="field"><label for="registerConfirmPassword">Confirm password</label><div class="input-wrap"><span class="material-symbols-rounded">lock</span><input id="registerConfirmPassword" type="password" autocomplete="new-password" minlength="12" required></div></div>
      <p class="login-error" id="registerError" aria-live="polite"></p>
      <button class="button primary" type="submit" id="registerButton"><span class="material-symbols-rounded">sms</span> Send verification code</button>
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
      showPhoneVerification(data.phoneMasked);
    } catch (registrationError) {
      error.textContent = registrationError.message;
    } finally {
      button.disabled = false;
    }
  });
}

function showPhoneVerification(phoneMasked) {
  document.querySelector(".app-shell").classList.add("signed-out");
  app.innerHTML = `<div class="login-page view-enter">
    <div class="login-brand"><div class="brand-mark">L</div><h1>Verify your phone</h1></div>
    <form class="login-card card" id="phoneVerificationForm">
      <p class="auth-help">Enter the 6-digit code sent by SMS to <strong>${escapeHtml(phoneMasked || "your phone")}</strong>. The code expires after 10 minutes.</p>
      <div class="field"><label for="verificationCode">SMS verification code</label><div class="input-wrap"><span class="material-symbols-rounded">password</span><input id="verificationCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></div></div>
      <p class="login-error" id="verificationError" aria-live="polite"></p>
      <button class="button primary" type="submit" id="verifyPhoneButton"><span class="material-symbols-rounded">verified_user</span> Verify and create account</button>
      <button class="text-button auth-switch" type="button" id="restartRegistration">Back to registration</button>
    </form>
  </div>`;
  document.getElementById("restartRegistration").addEventListener("click", showRegistration);
  document.getElementById("phoneVerificationForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("verifyPhoneButton");
    const error = document.getElementById("verificationError");
    button.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch("/api/auth/verify-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: state.pendingSignupEmail,
          code: document.getElementById("verificationCode").value
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Phone verification failed.");
      state.pendingSignupEmail = "";
      openAuthenticatedApp(data);
    } catch (verificationError) {
      error.textContent = verificationError.message;
    } finally {
      button.disabled = false;
    }
  });
}

function showSignInVerification(email, phoneMasked) {
  document.querySelector(".app-shell").classList.add("signed-out");
  app.innerHTML = `<div class="login-page view-enter">
    <div class="login-brand"><div class="brand-mark">L</div><h1>Confirm it’s you</h1></div>
    <form class="login-card card" id="loginVerificationForm">
      <p class="auth-help">Enter the 6-digit sign-in code sent to ${escapeHtml(phoneMasked || "your verified phone")}.</p>
      <div class="field"><label for="loginVerificationCode">SMS verification code</label><div class="input-wrap"><span class="material-symbols-rounded">password</span><input id="loginVerificationCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></div></div>
      <p class="login-error" id="loginVerificationError" aria-live="polite"></p>
      <button class="button primary" type="submit" id="completeLoginButton"><span class="material-symbols-rounded">verified_user</span> Verify and sign in</button>
      <button class="text-button auth-switch" type="button" id="cancelLoginVerification">Back to sign in</button>
    </form>
  </div>`;
  document.getElementById("cancelLoginVerification").addEventListener("click", showLogin);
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
        body: JSON.stringify({ email, code: document.getElementById("loginVerificationCode").value })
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

async function openAccountCenter() {
  let accounts = [];
  let accountLoadError = "";
  try {
    const response = await fetch("/api/bank-accounts");
    if (!response.ok) throw new Error("Could not load bound bank accounts.");
    accounts = await response.json();
  } catch (error) {
    accountLoadError = error.message || "Could not load bound bank accounts.";
  }

  const accountRows = accounts.length ? accounts.map(account => `
    <article class="bank-account-row">
      <div class="bank-account-icon"><span class="material-symbols-rounded">account_balance</span></div>
      <div class="bank-account-main">
        <div class="bank-account-name">${escapeHtml(account.bank_name)} <span class="eyebrow">${account.is_default ? "Default" : ""}</span></div>
        <span>${escapeHtml(account.account_name)} • ${escapeHtml(account.account_number_masked)}</span>
        <span class="bank-status ${account.status === "verified" ? "verified" : ""}">${account.status}</span>
      </div>
      <div class="bank-account-actions">
        ${account.is_default ? "" : `<button class="icon-button" data-bank-default="${account.id}" aria-label="Set as default"><span class="material-symbols-rounded">check_circle</span></button>`}
        <button class="icon-button" data-bank-remove="${account.id}" aria-label="Remove bank account"><span class="material-symbols-rounded">delete</span></button>
      </div>
    </article>
  `).join("") : '<div class="demo-login">No bank accounts bound yet.</div>';

  openModal(`
    <div class="sheet-header">
      <div><h3>Profile & Security</h3><span class="eyebrow">${escapeHtml(state.user?.name || "Cashier")}</span></div>
      <button class="sheet-close" data-close><span class="material-symbols-rounded">close</span></button>
    </div>
    <div class="account-profile">
      <div class="avatar" style="width:48px;height:48px">${escapeHtml((state.user?.name || "M").charAt(0))}</div>
      <div><strong>${escapeHtml(state.user?.name || "Cashier")}</strong><span>${escapeHtml(state.user?.email || "")}</span><span>${escapeHtml(state.user?.phoneMasked || "No phone on file")}</span></div>
    </div>
    <div class="security-status ${state.user?.phoneVerified ? "verified" : ""}">
      <span class="material-symbols-rounded">${state.user?.phoneVerified ? "verified_user" : "pending"}</span>
      <span>${state.user?.phoneVerified ? "Mobile number verified" : "Mobile number not verified"}</span>
    </div>
    <div class="account-security-actions">
      <button class="button" id="editProfileButton"><span class="material-symbols-rounded">manage_accounts</span> Edit profile</button>
      <button class="button" id="changePasswordButton"><span class="material-symbols-rounded">lock_reset</span> Change password</button>
    </div>
    <p class="auth-help">Passwords are stored as secure hashes and can’t be viewed. Email is your sign-in ID; SMS codes verify your phone and protect sign-ins.</p>
    <div class="section-title" style="margin:14px 0 8px"><h3>Bound Bank Accounts</h3><button class="text-button" id="addBankAccount">+ Add Bank</button></div>
    <div class="bank-account-list">${accountLoadError ? `<div class="login-error">${escapeHtml(accountLoadError)}</div>` : accountRows}</div>
    <button class="button" style="width:100%;margin-top:14px" id="logoutAllButton"><span class="material-symbols-rounded">devices</span> Sign out all devices</button>
    <button class="button" style="width:100%;margin-top:8px" id="logoutButton"><span class="material-symbols-rounded">logout</span> Sign out</button>
  `);

  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#editProfileButton").addEventListener("click", openProfileEditor);
  bottomSheet.querySelector("#changePasswordButton").addEventListener("click", openPasswordChange);
  bottomSheet.querySelector("#addBankAccount").addEventListener("click", openAddBankAccount);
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
  bottomSheet.querySelectorAll("[data-bank-default]").forEach(button => button.addEventListener("click", async () => {
    const response = await fetch(`/api/bank-accounts/${button.dataset.bankDefault}/default`, { method: "POST" });
    if (response.ok) {
      closeModal();
      showToast("Default bank account updated");
    } else {
      showToast("Could not update default account");
    }
  }));
  bottomSheet.querySelectorAll("[data-bank-remove]").forEach(button => button.addEventListener("click", async () => {
    const response = await fetch(`/api/bank-accounts/${button.dataset.bankRemove}/remove`, { method: "POST" });
    if (response.ok) {
      closeModal();
      showToast("Bank account removed");
    } else {
      showToast("Could not remove bank account");
    }
  }));
}

function openProfileEditor() {
  openModal(`
    <div class="sheet-header"><div><h3>Edit Profile</h3><span class="eyebrow">Personal account details</span></div><button class="sheet-close" data-close><span class="material-symbols-rounded">close</span></button></div>
    <form id="profileForm" class="form-card card" style="box-shadow:none;border:0;padding:0">
      <div class="field"><label for="profileName">Full name</label><div class="input-wrap"><span class="material-symbols-rounded">person</span><input id="profileName" autocomplete="name" maxlength="80" value="${escapeHtml(state.user?.name || "")}" required></div></div>
      <div class="field"><label>Email address (sign-in ID)</label><div class="input-wrap"><span class="material-symbols-rounded">mail</span><input value="${escapeHtml(state.user?.email || "")}" disabled></div></div>
      <p class="login-error" id="profileError" aria-live="polite"></p>
      <button class="button primary" type="submit"><span class="material-symbols-rounded">save</span> Save profile</button>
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
    <div class="sheet-header"><div><h3>Change Password</h3><span class="eyebrow">Protect your account</span></div><button class="sheet-close" data-close><span class="material-symbols-rounded">close</span></button></div>
    <form id="passwordForm" class="form-card card" style="box-shadow:none;border:0;padding:0">
      <div class="field"><label for="currentPassword">Current password</label><div class="input-wrap"><span class="material-symbols-rounded">lock</span><input id="currentPassword" type="password" autocomplete="current-password" required></div></div>
      <div class="field"><label for="newPassword">New password</label><div class="input-wrap"><span class="material-symbols-rounded">lock_reset</span><input id="newPassword" type="password" autocomplete="new-password" minlength="12" required></div><small>At least 12 characters. You’ll stay signed in here; other sessions will be revoked.</small></div>
      <div class="field"><label for="confirmNewPassword">Confirm new password</label><div class="input-wrap"><span class="material-symbols-rounded">lock</span><input id="confirmNewPassword" type="password" autocomplete="new-password" minlength="12" required></div></div>
      <p class="login-error" id="passwordError" aria-live="polite"></p>
      <button class="button primary" type="submit"><span class="material-symbols-rounded">verified_user</span> Update password</button>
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

function openAddBankAccount() {
  openModal(`
    <div class="sheet-header">
      <div><h3>Bind Bank Account</h3><span class="eyebrow">Account setup</span></div>
      <button class="sheet-close" data-close><span class="material-symbols-rounded">close</span></button>
    </div>
    <form id="bankAccountForm" class="form-card card" style="box-shadow:none;border:0;padding:0">
      <div class="field"><label>Bank</label><select class="bank-select" id="bankName" required>
        <option value="">Select bank</option>
        <option>BPI</option><option>GoTyme</option><option>MariBank</option><option>BDO</option><option>Metrobank</option><option>UnionBank</option><option>RCBC</option><option>Other</option>
      </select></div>
      <div class="field"><label>Account Name</label><div class="input-wrap"><input id="bankAccountName" placeholder="Name shown on account" required></div></div>
      <div class="field"><label>Account Number</label><div class="input-wrap"><input id="bankAccountNumber" inputmode="numeric" autocomplete="off" placeholder="Enter account number" required></div></div>
      <div class="field"><label>Account Type</label><select class="bank-select" id="bankAccountType"><option>Checking</option><option>Merchant Checking</option><option>Savings</option></select></div>
      <div class="demo-login">Demo binding is stored locally. Live funds and ownership verification require an approved bank or Open Finance integration.</div>
      <button class="button primary" type="submit"><span class="material-symbols-rounded">link</span> Bind Account</button>
    </form>
  `);
  bottomSheet.querySelector("[data-close]").addEventListener("click", closeModal);
  bottomSheet.querySelector("#bankAccountForm").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const response = await fetch("/api/bank-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankName: document.getElementById("bankName").value,
          accountName: document.getElementById("bankAccountName").value,
          accountNumber: document.getElementById("bankAccountNumber").value,
          accountType: document.getElementById("bankAccountType").value
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not bind bank account.");
      closeModal();
      showToast(`${data.bankName} account bound`);
    } catch (error) {
      showToast(error.message);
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
  })
  .catch(showLogin);
