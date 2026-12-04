/*
 * Wallet receipt text parsing (GCash, Maya, GoTyme, MariBank) for the
 * cash-in and cash-out readers.
 *
 * This file has no DOM dependencies so it can be exercised from Node during
 * development. It accepts the raw text returned by OCR (or text pasted from
 * the clipboard) and returns the fields Ledgerly needs to record a cash-in:
 * amount sent, service fee, reference, recipient, mobile, and date.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LedgerlyReceipt = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const MAX_AMOUNT = 1000000000; // ₱1,000,000,000.00
  const CURRENCY = "(?:PHP|Php|php|PhP|₱|₽|P)";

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
    if (!Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT) return null;
    return amount;
  }

  function moneyTokens(line) {
    const results = [];
    const tokenPattern = new RegExp(
      "(" + CURRENCY + ")?\\s*((?:\\d|[OoIlSsBZ|])[\\dOoIlSsBZ|,.]{0,17})",
      "g"
    );
    let match;
    while ((match = tokenPattern.exec(line))) {
      const raw = match[0].trim();
      const digits = match[2] || "";
      const hasCurrency = Boolean(match[1]);
      const hasSeparator = /[,.]/.test(digits);
      if (!hasCurrency && !hasSeparator) continue;
      const normalized = normalizeDigits(digits);
      if ((normalized.match(/\d/g) || []).length < 2) continue;
      const amount = parseAmountToken(raw);
      if (amount === null) continue;
      results.push({ amount, raw, hasCurrency, hasSeparator, normalized });
    }
    return results;
  }

  function cleanLines(text) {
    return String(text || "")
      .replace(/\u00a0/g, " ")
      .split(/\r?\n/)
      .map(line => line.replace(/\s+/g, " ").trim())
      .filter(Boolean);
  }

  function pickAmount(lines) {
    const candidates = [];
    lines.forEach((line, index) => {
      const tokens = moneyTokens(line);
      if (!tokens.length) return;
      const own = line.toLowerCase();
      const previous = index > 0 ? lines[index - 1].toLowerCase() : "";
      // Receipts often put the label on its own line ("Amount Sent") and the
      // number on the next line. Only borrow the previous line when this line
      // is a bare amount; otherwise a nearby "Available Balance" would hide the
      // "You sent" amount on the next line.
      const hasOwnLabel = /[a-z]/.test(own.replace(/\bphp\b|₱|₽/gi, "").replace(/[\d.,\s]/g, ""));
      const context = hasOwnLabel ? own : `${previous} ${own}`;
      // The fee and the wallet balance are never the amount sent.
      if (/\b(fee|charge|vat|tax|balance)\b/.test(context)) return;
      let lineScore = 0;
      if (/\b(amount sent|you sent|sent amount|amount you sent|send amount)\b/.test(context)) lineScore += 12;
      else if (/\bsent\b/.test(context)) lineScore += 8;
      else if (/\b(total amount|total)\b/.test(context)) lineScore += 6;
      else if (/\bamount\b/.test(context)) lineScore += 5;
      if (index < 8) lineScore += 1;
      for (const token of tokens) {
        let score = lineScore;
        if (token.hasCurrency) score += 3;
        if (/\.\d{2}$/.test(token.normalized)) score += 2;
        if (/,/.test(token.normalized)) score += 1;
        // A long unseparated string is a reference, not money.
        if (token.normalized.replace(/[.,]/g, "").length > 9) score -= 8;
        candidates.push({ amount: token.amount, score, line: index, label: context });
      }
    });
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.score - a.score || b.amount - a.amount);
    return candidates[0];
  }

  function pickFee(lines) {
    for (let index = 0; index < lines.length; index++) {
      const lower = lines[index].toLowerCase();
      if (!/\b(fee|service fee|transaction fee|convenience fee|charge)\b/.test(lower)) continue;
      const tokens = moneyTokens(lines[index]);
      if (tokens.length) return tokens[0].amount;
      // "Fee" on one line, "PHP 10.00" on the next.
      const next = lines[index + 1] || "";
      const nextTokens = moneyTokens(next);
      if (nextTokens.length && !/\b(total|amount|reference|date|sent)\b/.test(next.toLowerCase())) {
        return nextTokens[0].amount;
      }
    }
    return null;
  }

  function referenceDigitRuns(text) {
    return (String(text || "").match(/\d+(?:[ \t]+\d+)*/g) || [])
      .map(run => run.replace(/[ \t]+/g, ""))
      .filter(run => run.length >= 6 && !/^09\d{9}$/.test(run) && !/^639\d{9}$/.test(run));
  }

  function preferredReference(runs) {
    return runs.sort((a, b) => Number(b.length === 13) - Number(a.length === 13) || b.length - a.length)[0] || "";
  }

  // Maya and some bank receipts print letter-and-digit references in groups,
  // such as "6A1B 2C3D 4E5F". Only a line made of such groups counts, so a
  // name or a date next to the label is never taken for a reference.
  function groupedReference(text) {
    const value = String(text || "").trim().replace(/^[:#.\-\s]+/, "");
    if (!/^[A-Za-z0-9]+(?:[ -][A-Za-z0-9]+)*$/.test(value)) return "";
    const joined = value.replace(/[ -]/g, "").toUpperCase();
    if (joined.length < 6 || joined.length > 40 || !/\d/.test(joined)) return "";
    if (/^(09\d{9}|639\d{9})$/.test(joined)) return "";
    return joined;
  }

  function pickReference(lines) {
    const labelPattern = /\b(reference(?:\s*(?:no|number|id|code)\b)?|ref\.?\s*(no|number|id)?|transaction\s*(no|id|number|ref)|transfer\s*(no|id)|invoice\s*(no|number)|trace\s*(no|number)?|control\s*(no|number)?)\b/i;
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      const label = labelPattern.exec(line);
      if (!label) continue;

      const afterLabel = line.slice(label.index + label[0].length);
      const labelledRuns = referenceDigitRuns(afterLabel);
      if (labelledRuns.length) return preferredReference(labelledRuns);
      const labelledGroups = groupedReference(afterLabel);
      if (labelledGroups) return labelledGroups;

      const nextLineRuns = referenceDigitRuns(lines[index + 1]);
      if (nextLineRuns.length) return preferredReference(nextLineRuns);
      const nextLineGroups = groupedReference(lines[index + 1]);
      if (nextLineGroups) return nextLineGroups;

      const tokens = afterLabel
        .replace(/[^A-Za-z0-9]/g, " ")
        .split(/\s+/)
        .filter(token => token.length >= 6 && /\d/.test(token));
      if (tokens.length) return tokens.sort((a, b) => b.length - a.length)[0];
    }

    // Fall back to a long digit group that is not a mobile number.
    for (const line of lines) {
      const runs = referenceDigitRuns(line).filter(run => run.length >= 10 && run.length <= 20);
      if (runs.length) return preferredReference(runs);
    }
    return "";
  }

  function normalizeMobile(value) {
    const digits = String(value || "").replace(/\D/g, "");
    if (/^09\d{9}$/.test(digits)) return digits;
    if (/^9\d{9}$/.test(digits)) return `0${digits}`;
    if (/^639\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
    return "";
  }

  function pickMobile(lines) {
    const mobilePattern = /(?:\+?63|0)\s*9\d{2}[\s.-]?\d{3}[\s.-]?\d{4}/;
    const labelled = lines.find(line => /\b(to|recipient|send to|gcash number|maya number|account number|mobile)\b/i.test(line) && mobilePattern.test(line));
    if (labelled) {
      const mobile = normalizeMobile(labelled.match(mobilePattern)[0]);
      if (mobile) return mobile;
    }
    for (const line of lines) {
      const match = line.match(mobilePattern);
      if (match) {
        const mobile = normalizeMobile(match[0]);
        if (mobile) return mobile;
      }
    }
    return "";
  }

  function pickRecipient(lines) {
    const skip = /^(gcash|maya|gotyme|go tyme|maribank|mari bank|seabank|send money|transfer successful|transfer|successful|success|completed|reference|ref|date|time|amount|fee|total|status|transaction|receipt|you sent|sent to|send to|to|recipient)\b/i;
    const isName = value => Boolean(value) &&
      !/^[\d\s+()\-]+$/.test(value) &&
      !skip.test(value) &&
      !moneyTokens(value).length &&
      /[A-Za-z]/.test(value);
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      const inline = line.match(/\b(?:sent to|send to|recipient|to)\s*[:\-]?\s+(.+)$/i);
      if (inline && isName(inline[1].trim())) return inline[1].trim();
      if (/\b(?:sent to|send to|recipient|to)\s*[:\-]?\s*$/i.test(line)) {
        const next = lines[index + 1];
        if (isName(next)) return next.trim();
      }
    }
    // Fallback: a name-like line just after the amount.
    const amountIndex = lines.findIndex(line => moneyTokens(line).length);
    for (let index = amountIndex + 1; index < Math.min(lines.length, amountIndex + 5); index++) {
      const value = lines[index];
      if (isName(value) && value.split(/\s+/).length >= 2) return value.trim();
    }
    return "";
  }

  function pickDate(lines) {
    for (const line of lines) {
      if (/\b(date|time|transaction date)\b/i.test(line)) {
        return line.replace(/^.*?\b(date|time|transaction date)\b\s*[:\-]?\s*/i, "").trim();
      }
    }
    const match = lines.find(line => /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/i.test(line));
    return match ? match.trim() : "";
  }

  function pickStatus(lines) {
    const text = lines.join(" ").toLowerCase();
    if (/\b(pending|processing|failed|declined|cancelled|canceled)\b/.test(text)) return "pending";
    if (/\b(successful|success|completed|sent|received)\b/.test(text)) return "success";
    return "";
  }

  function parseReceiptText(text) {
    const raw = String(text || "");
    const lines = cleanLines(raw);
    const amountCandidate = pickAmount(lines);
    const fee = pickFee(lines);
    let amount = amountCandidate ? amountCandidate.amount : null;
    // If the only amount found is a "total" that already includes the fee,
    // remove the fee so the recorded amount is the money actually sent.
    if (amount !== null && fee !== null && amountCandidate &&
        /\btotal\b/.test(amountCandidate.label) &&
        !/\b(amount sent|you sent|sent amount|sent)\b/.test(amountCandidate.label) &&
        amount > fee) {
      amount = Number((amount - fee).toFixed(2));
    }
    return {
      amount,
      fee,
      reference: pickReference(lines),
      recipient: pickRecipient(lines),
      mobile: pickMobile(lines),
      date: pickDate(lines),
      status: pickStatus(lines),
      raw
    };
  }

  return {
    MAX_AMOUNT,
    normalizeDigits,
    normalizeNumberString,
    parseAmountToken,
    moneyTokens,
    parseReceiptText
  };
});
