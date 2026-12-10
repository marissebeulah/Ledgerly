// Fills the Terms and Privacy pages with the current prices, trial length and
// contact details from the server, so the pages always match the app. The
// page's own text is the fallback if this cannot load.
(async () => {
  let data;
  try {
    const response = await fetch("/api/public/plans");
    if (!response.ok) return;
    data = await response.json();
  } catch {
    return;
  }
  const peso = value => "₱" + Number(value).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const fill = (selector, text) => {
    document.querySelectorAll(selector).forEach(element => { element.textContent = text; });
  };
  if (data.businessName) fill("[data-business-name]", data.businessName);
  if (data.supportContact) fill("[data-support-contact]", data.supportContact);
  if (data.trialDays) fill("[data-trial-days]", String(data.trialDays));
  if (data.graceDays) fill("[data-grace-days]", String(data.graceDays));
  for (const plan of data.plans || []) fill(`[data-plan-price="${plan.id}"]`, peso(plan.price));
})();
