/*
 * Balance text parsing for the GCash screenshot reader.
 *
 * This file has no DOM dependencies so it can be exercised from Node during
 * development. It accepts the raw text returned by OCR (or text pasted from
 * the clipboard) and returns the most likely GCash wallet balance.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LedgerlyBalance = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const MAX_BALANCE = 1000000000; // ₱1,000,000,000.00
  // OCR reads the peso sign as P, F, £, $ or €; on a wallet screen all mean pesos.
  const CURRENCY = "(?:PHP|Php|php|PhP|₱|₽|£|\\$|€|P|F)";

  // Characters Tesseract commonly confuses with digits. Only applied inside
  // tokens that already look like an amount, never to whole words.
  const CONFUSIONS = { O: "0", o: "0", I: "1", l: "1", "|": "1", S: "5", s: "5", B: "8", Z: "2" };

  function normalizeDigits(token) {
    return String(token).replace(/[OoIlSsBZ|]/g, ch => CONFUSIONS[ch] || ch);
  }

  function normalizeNumberString(value) {
    let text = normalizeDigits(value).replace(/\s+/g, "").replace(/[^\d.,]/g, "");
    if (!text) return "";
    const lastComma = text.lastIndexOf(",");
    const lastDot = text.lastIndexOf(".");
    if (lastComma > lastDot) {
      const decimals = text.length - lastComma - 1;
      const commaCount = (text.match(/,/g) || []).length;
      if (decimals === 2 && commaCount === 1) {
        text = text.replace(/\./g, "").replace(",", ".");
      } else {
        text = text.replace(/,/g, "");
      }
    } else if (lastDot > lastComma) {
      const decimals = text.length - lastDot - 1;
      if (decimals >= 1 && decimals <= 2) {
        text = text.replace(/,/g, "");
      } else {
        text = text.replace(/\./g, "");
      }
    } else {
      text = text.replace(/[,.]/g, "");
    }
    return text;
  }

  function parseAmountToken(token) {
    const cleaned = normalizeNumberString(token);
    if (!cleaned || !/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
    const amount = Number(cleaned);
    if (!Number.isFinite(amount) || amount < 0 || amount > MAX_BALANCE) return null;
    return amount;
  }

  function lineContext(lines, index) {
    return lines
      .slice(Math.max(0, index - 2), Math.min(lines.length, index + 3))
      .join(" ")
      .toLowerCase();
  }

  function extractCandidates(text) {
    const lines = String(text || "")
      .replace(/\u00a0/g, " ")
      .split(/\r?\n/);
    const balanceLine = lines.findIndex(line => /(available\s+balance|wallet\s+balance|balance)/i.test(line));
    const candidates = [];

    lines.forEach((rawLine, index) => {
      const line = rawLine.trim();
      if (!line) return;
      const context = lineContext(lines, index);
      const nearBalance = /(available\s+balance|wallet\s+balance|balance|available)/.test(context);

      // Currency marker is optional, but a bare integer (phone numbers, dates,
      // reference numbers) is not accepted: require a decimal point, thousands
      // separator, or an explicit currency marker.
      const tokenPattern = new RegExp(
        "(" + CURRENCY + ")?\\s*((?:\\d|[OoIlSsBZ|])[\\dOoIlSsBZ|,.]{0,17})",
        "g"
      );
      let match;
      while ((match = tokenPattern.exec(line))) {
        const raw = match[0].trim().replace(/[,.]+$/, "");
        const hasCurrency = Boolean(match[1]);
        // A trailing comma or period is punctuation ("Dec 3, 2026"), not a separator.
        const hasSeparator = /[,.]/.test((match[2] || "").replace(/[,.]+$/, ""));
        if (!hasCurrency && !hasSeparator) continue;

        const normalized = normalizeDigits(match[2] || "");
        const digitCount = (normalized.match(/\d/g) || []).length;
        if (digitCount < 2) continue;
        // Reject 11-digit mobile numbers even when they contain separators.
        if (!hasCurrency && !/[.,]/.test(match[2] || "")) continue;

        const amount = parseAmountToken(raw);
        if (amount === null) continue;

        let score = 0;
        if (hasCurrency) score += 4;
        if (nearBalance) score += 6;
        if (/\.\d{2}$/.test(normalized)) score += 3;
        if (/,/.test(match[2] || "")) score += 1;
        if (balanceLine >= 0) score += Math.max(0, 3 - Math.abs(index - balanceLine));
        if (amount === 0) score -= 2;
        // Very long strings are usually reference numbers, not balances.
        if (normalized.replace(/[.,]/g, "").length > 10) score -= 6;

        candidates.push({ amount, score, raw, line: index });
      }
    });

    return candidates;
  }

  function parseBalanceText(text) {
    const candidates = extractCandidates(text);
    if (!candidates.length) return { amount: null, score: 0, raw: "", alternatives: [] };
    candidates.sort((a, b) => b.score - a.score || b.amount - a.amount);
    const best = candidates[0];
    const alternatives = [];
    for (const candidate of candidates) {
      if (candidate.amount === best.amount) continue;
      if (alternatives.some(item => item.amount === candidate.amount)) continue;
      alternatives.push({ amount: candidate.amount, score: candidate.score, raw: candidate.raw });
      if (alternatives.length === 3) break;
    }
    return { amount: best.amount, score: best.score, raw: best.raw, alternatives };
  }

  // Several OCR reads of one screenshot are combined: the balance most reads
  // found wins, then the one scored highest. "agreed" says two reads matched.
  function mergeBalanceReads(reads) {
    const found = (reads || []).filter(read => read && read.amount !== null);
    if (!found.length) return { amount: null, score: 0, raw: "", alternatives: [], agreed: false, reads: (reads || []).length };
    const tally = new Map();
    for (const read of found) {
      const entry = tally.get(read.amount) || { read, count: 0 };
      entry.count++;
      if (read.score > entry.read.score) entry.read = read;
      tally.set(read.amount, entry);
    }
    const ranked = [...tally.values()].sort((a, b) => b.count - a.count || b.read.score - a.read.score);
    const best = ranked[0];
    const alternatives = [];
    for (const entry of ranked.slice(1)) alternatives.push({ amount: entry.read.amount, score: entry.read.score, raw: entry.read.raw });
    for (const alternative of best.read.alternatives || []) {
      if (alternative.amount !== best.read.amount && !alternatives.some(item => item.amount === alternative.amount)) alternatives.push(alternative);
    }
    return { ...best.read, alternatives: alternatives.slice(0, 3), agreed: best.count >= 2, reads: (reads || []).length };
  }

  return {
    MAX_BALANCE,
    normalizeDigits,
    normalizeNumberString,
    parseAmountToken,
    extractCandidates,
    parseBalanceText,
    mergeBalanceReads
  };
});
