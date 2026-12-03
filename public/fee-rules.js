/*
 * Service-fee rules shared by the app and the Node tests.
 *
 * A rule set is an ordered list of amount tiers. Every tier except the last
 * has an inclusive "upTo" peso boundary; the last tier is open-ended. Each
 * tier charges either a fixed peso amount or a percentage of the transaction.
 * The cashier can still override the computed fee on any transaction.
 *
 * This file has no DOM dependencies so it can be exercised from Node.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LedgerlyFees = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DEFAULT_FEE_RULES = Object.freeze({
    tiers: [
      { upTo: 500, mode: "fixed", value: 5 },
      { upTo: null, mode: "fixed", value: 10 }
    ],
    roundPercent: true
  });

  const MAX_TIERS = 12;
  const MAX_PERCENT = 100;

  function toNumber(value) {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function roundMoney(value) {
    return Number(Number(value).toFixed(2));
  }

  function normalizeRules(input) {
    const source = input && typeof input === "object" ? input : {};
    const rawTiers = Array.isArray(source.tiers) ? source.tiers : DEFAULT_FEE_RULES.tiers;
    if (!rawTiers.length) return { error: "Add at least one fee tier." };
    if (rawTiers.length > MAX_TIERS) return { error: `Use ${MAX_TIERS} fee tiers or fewer.` };

    const tiers = [];
    for (let index = 0; index < rawTiers.length; index++) {
      const raw = rawTiers[index] && typeof rawTiers[index] === "object" ? rawTiers[index] : {};
      const last = index === rawTiers.length - 1;
      const mode = raw.mode === "percent" ? "percent" : "fixed";
      const value = toNumber(raw.value);
      if (value === null || value < 0) return { error: "Enter a fee of zero or more." };
      if (mode === "percent" && value > MAX_PERCENT) {
        return { error: "A percentage fee must be 100% or less." };
      }
      let upTo = null;
      if (!last) {
        upTo = toNumber(raw.upTo);
        if (upTo === null || upTo <= 0) {
          return { error: "Each tier needs an amount greater than zero." };
        }
        if (tiers.length && upTo <= tiers[tiers.length - 1].upTo) {
          return { error: "Tier amounts must increase from top to bottom." };
        }
      }
      tiers.push({ upTo: last ? null : roundMoney(upTo), mode, value: roundMoney(value) });
    }

    return {
      rules: {
        tiers,
        roundPercent: source.roundPercent !== false
      }
    };
  }

  function resolveRules(rules) {
    const normalized = rules && Array.isArray(rules.tiers) && rules.tiers.length ? rules : DEFAULT_FEE_RULES;
    return normalized;
  }

  function computeFee(rules, amount) {
    const active = resolveRules(rules);
    const value = toNumber(amount);
    if (value === null || value <= 0) return 0;
    let tier = active.tiers[active.tiers.length - 1];
    for (const candidate of active.tiers) {
      if (candidate.upTo === null || candidate.upTo === undefined || value <= candidate.upTo) {
        tier = candidate;
        break;
      }
    }
    let fee = tier.mode === "percent" ? value * (tier.value / 100) : tier.value;
    if (tier.mode === "percent" && active.roundPercent !== false) fee = Math.round(fee);
    return Math.max(0, roundMoney(fee));
  }

  function describeRules(rules) {
    const active = resolveRules(rules);
    const parts = [];
    let previous = 0;
    active.tiers.forEach((tier, index) => {
      const fee = tier.mode === "percent" ? `${tier.value}%` : `₱${tier.value.toFixed(2)}`;
      if (tier.upTo === null || tier.upTo === undefined) {
        parts.push(index === 0
          ? `Any amount → ${fee}`
          : `Above ₱${previous.toLocaleString("en-PH")} → ${fee}`);
      } else {
        parts.push(index === 0
          ? `Up to ₱${tier.upTo.toLocaleString("en-PH")} → ${fee}`
          : `₱${previous.toLocaleString("en-PH")} – ₱${tier.upTo.toLocaleString("en-PH")} → ${fee}`);
        previous = tier.upTo;
      }
    });
    return parts.join(" · ");
  }

  return {
    DEFAULT_FEE_RULES,
    MAX_TIERS,
    normalizeRules,
    computeFee,
    describeRules
  };
});
