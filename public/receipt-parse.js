/*
 * Wallet receipt text parsing (GCash, Maya, GoTyme, MariBank) for the
 * cash-in and cash-out readers.
 *
 * This file has no DOM dependencies so it can be exercised from Node during
 * development. It accepts the raw text returned by OCR (or text pasted from
 * the clipboard) and returns the fields Ledgerly needs to record a cash-in or
 * a load: amount sent, the wallet's fee, reference, recipient, mobile, date,
 * and for a load receipt the product bought ("NEW SAYA ALL 99").
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LedgerlyReceipt = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const MAX_AMOUNT = 1000000000; // ₱1,000,000,000.00
  // OCR often reads the peso sign as £, $ or €; on a wallet receipt none of
  // those is a real currency, so they count as a peso marker.
  const CURRENCY = "(?:PHP|Php|php|PhP|₱|₽|£|\\$|€|P)";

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
      // A trailing comma or period is punctuation ("Nov 30, 2026"), not a separator.
      const digits = (match[2] || "").replace(/[,.]+$/, "");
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

  // Labels a receipt prints beside or above a value.
  const FIELD_LABEL = /^(transfer to|sent to|send to|recipient|recipient name|account name|mobile number|mobile no\.?|account number|account no\.?|gcash number|maya number|fee|service fee|transfer fee|transaction fee|convenience fee|transaction reference|transaction id|transaction no\.?|reference|reference no\.?|reference number|reference id|ref no\.?|trace id|date|time|date and time|date & time|transaction date & time|transaction date and time|amount|amount sent|transfer amount|total|total amount|total amount sent|transfer method|processing time|status|bank|purpose|message|notes?)\s*:?$/i;

  // OCR sometimes reads a two-column receipt one column at a time: every
  // label, then every value. A run of three or more bare labels followed by
  // the same number of values is put back together as "label value" rows.
  function rejoinColumns(lines) {
    const out = [];
    for (let index = 0; index < lines.length;) {
      let labels = 0;
      while (index + labels < lines.length && FIELD_LABEL.test(lines[index + labels])) labels++;
      const values = lines.slice(index + labels, index + labels * 2);
      if (labels >= 3 && values.length === labels && !values.some(value => FIELD_LABEL.test(value))) {
        for (let k = 0; k < labels; k++) out.push(lines[index + k] + " " + values[k]);
        index += labels * 2;
      } else if (labels) {
        out.push(...lines.slice(index, index + labels));
        index += labels;
      } else {
        out.push(lines[index]);
        index++;
      }
    }
    return out;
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
      // "Total Amount Sent" includes any fee, so a total ranks below a plain
      // "Amount" line; parseReceiptText takes the fee off when only a total is found.
      if (/\btotal\b/.test(context)) lineScore += 5;
      else if (/\b(amount sent|you sent|sent amount|amount you sent|send amount)\b/.test(context)) lineScore += 12;
      else if (/\bsent\b/.test(context)) lineScore += 8;
      else if (/\bamount\b/.test(context)) lineScore += 7;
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
      if (/\b(free|waived|no fee)\b/.test(lower)) return 0;
      const tokens = moneyTokens(lines[index]);
      if (tokens.length) return tokens[0].amount;
      // "Fee" on one line, "PHP 10.00" on the next.
      const next = lines[index + 1] || "";
      // "FREE" alone, or after a struck-out price ("PHP 15.00 FREE" on MariBank).
      if (/^(free|waived|none)$/i.test(next.trim()) || /\b(free|waived)\b/i.test(next)) return 0;
      const nextTokens = moneyTokens(next);
      if (nextTokens.length && !/\b(total|amount|reference|date|sent)\b/.test(next.toLowerCase())) {
        return nextTokens[0].amount;
      }
    }
    return null;
  }

  const MONTHS = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?$/i;
  const isMobileNumber = value => /^(09\d{9}|639\d{9})$/.test(value);

  // Reads the reference at the start of a value: digit groups ("1234 567
  // 890123"), a letter prefix ("GT5582…") or letter-and-digit groups ("8B65
  // A588 4166"). It stops at the first word that is not part of it, such as
  // the date GCash prints on the same line. O, I and l inside a group that
  // has digits are read as 0 and 1: references do not use those letters.
  function referenceFromValue(text) {
    const tokens = String(text || "").trim().replace(/^[:#.\-\s]+/, "").split(/\s+/).filter(Boolean);
    const taken = [];
    let started = false;
    for (const raw of tokens) {
      // OCR sometimes glues the date on: "344518Dec".
      const glued = raw.match(/^(.*\d)(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?$/i);
      const token = glued ? glued[1] : raw;
      if (!/^[A-Za-z0-9]+$/.test(token) || MONTHS.test(token)) break;
      // A lone character after the reference is the copy icon printed beside
      // it (GCash's GLoad receipt: "249577224 0"); no wallet groups one digit.
      if (started && token.length === 1) break;
      if (/\d/.test(token)) {
        // A letter prefix such as "ITR" or "GT" stays as printed; a lone
        // leading O, I or l is a misread digit.
        const prefix = token.match(/^[A-Za-z]*/)[0];
        const keep = prefix.length >= 2 && /[^OoIl]/.test(prefix) ? prefix : "";
        taken.push(keep + token.slice(keep.length).replace(/[OoIl]/g, ch => (ch === "O" || ch === "o" ? "0" : "1")));
        started = true;
      } else if (!started && token.length <= 4 && token === token.toUpperCase()) {
        taken.push(token); // a prefix such as "GT"
      } else if (started && token === token.toUpperCase() && token.length === taken[taken.length - 1].length) {
        taken.push(token); // an all-letter group between letter-and-digit groups
      } else {
        break;
      }
      if (glued) break;
    }
    const joined = taken.join("").toUpperCase();
    if (joined.length < 6 || joined.length > 40) return "";
    if ((joined.match(/\d/g) || []).length < 3 || isMobileNumber(joined)) return "";
    return joined;
  }

  function referenceDigitRuns(text) {
    return (String(text || "").match(/\d+(?:[ \t]+\d+)*/g) || [])
      .map(run => run.replace(/[ \t]+/g, ""))
      .filter(run => run.length >= 6 && !isMobileNumber(run));
  }

  function preferredReference(runs) {
    return runs.sort((a, b) => Number(b.length === 13) - Number(a.length === 13) || b.length - a.length)[0] || "";
  }

  function labelledReference(lines, labelPattern) {
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      const label = labelPattern.exec(line);
      if (!label) continue;

      const afterLabel = line.slice(label.index + label[0].length);
      const inline = referenceFromValue(afterLabel);
      // A 13-digit GCash reference can wrap, the rest starting the next line.
      if (/^\d{6,12}$/.test(inline)) {
        const rest = String(lines[index + 1] || "").match(/^(\d+(?: \d+)*)/);
        if (rest && (inline + rest[1].replace(/ /g, "")).length === 13) return inline + rest[1].replace(/ /g, "");
      }
      if (inline) return inline;
      // The label stands alone and the value is on the next line.
      if (!/[A-Za-z0-9]/.test(afterLabel.replace(/\b(no|number|id)\b/gi, ""))) {
        const next = referenceFromValue(lines[index + 1]);
        if (next) return next;
      }
      const labelledRuns = referenceDigitRuns(afterLabel);
      if (labelledRuns.length) return preferredReference(labelledRuns);
    }
    return "";
  }

  function pickReference(lines) {
    const reference = labelledReference(lines, /\b(reference(?:\s*(?:no|number|id|code)\b)?|ref\.?\s*(no|number|id)?|transaction\s*(no|id|number|ref|reference)|transfer\s*(no|id)|invoice\s*(no|number)|control\s*(no|number)?)\b\.?/i);
    if (reference) return reference;
    // InstaPay's trace ID (GoTyme prints it above the reference number) is
    // used only when no reference number can be read.
    const trace = labelledReference(lines, /\btrace\s*(?:no|number|id)?\b\.?/i);
    if (trace) return trace;

    // A description or message is the sender's text (GoTyme puts a card
    // refund's transaction number there), never this transfer's reference.
    const ignored = new Set();
    lines.forEach((line, index) => {
      if (!/^(description|message|notes?|purpose|remarks)\b/i.test(line)) return;
      // The text runs until the next field label, up to four lines.
      ignored.add(index);
      for (let next = index + 1; next <= index + 4 && next < lines.length; next++) {
        if (/^(reference|ref\b|trace|date|time|amount|transfer|fee|total|status)/i.test(lines[next])) break;
        ignored.add(next);
      }
    });
    const usable = lines.filter((line, index) => !ignored.has(index));
    // Fall back to a reference with a letter prefix ("ITR250101000000001"),
    // read when OCR separated it from its label…
    for (const line of usable) {
      const prefixed = line.match(/(?:^|\s)([A-Z]{2,4}\d{10,20})(?=\s|$)/);
      if (prefixed) return prefixed[1];
    }
    // …or to a long digit group that is not a mobile number.
    for (const line of usable) {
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

  // The sending wallet's own number (Maya prints it under "Source") is never
  // the customer's. ownNumbers are the store's wallet numbers, when known.
  function pickMobile(lines, ownNumbers = []) {
    const mobilePattern = /(?:\+?63|0)\s*9\d{2}[\s.-]?\d{3}[\s.-]?\d{4}/;
    const own = new Set(ownNumbers.map(normalizeMobile).filter(Boolean));
    const found = [];
    lines.forEach((line, index) => {
      const match = line.match(mobilePattern);
      const mobile = match ? normalizeMobile(match[0]) : "";
      if (!mobile || own.has(mobile)) return;
      const context = `${lines[index - 1] || ""} ${line}`.toLowerCase();
      if (/\b(source|from|my wallet|sender)\b/.test(context)) return;
      const labelled = /\b(to|recipient|send to|destination|gcash number|maya number|account number|mobile)\b/i.test(line);
      found.push({ mobile, labelled });
    });
    return (found.find(item => item.labelled) || found[0] || { mobile: "" }).mobile;
  }

  // Wallets hide most of a name: "JU••E N.", "JA•••••A FR••Z Y.", which OCR
  // returns as "JUeeE N.", "JeeeesAFeeZY." or "AF---ZY.". Such a name is not
  // the customer's name, and neither is the nickname printed under it.
  function looksMasked(line) {
    return String(line || "").split(/\s+/).some(word =>
      /[A-Z](?:e{2,}s?|[•·*\-~]{2,}|[•·*])[A-Z]?/.test(word) && /[A-Z].*[A-Z]/.test(word.replace(/e/g, "")));
  }

  // A contact's picture in front of the name ("(o) Globe Telecom", "To c kr")
  // comes out of OCR as a stray letter or a bracketed scrap.
  function stripAvatar(value) {
    let words = String(value || "").trim().split(/\s+/);
    while (words.length > 1 && /^(?:\(\w{0,3}[):]?|\w{0,3}\)|[{[|]\w{0,2}[}\]]?|[a-z0-9]|[@©®°•·*«»]+|[A-Za-z]?[«»©®@])$/.test(words[0])) words = words.slice(1);
    return words.join(" ");
  }

  function pickRecipient(lines) {
    const skip = /^(gcash|maya|gotyme|go tyme|maribank|mari bank|seabank|send money|sent money|sent via|transfer successful|transferred|transfer|successful|success|completed|payment|instant|adjustment|description|processing|realtime|reference|ref|trace|date|time|amount|fee|total|status|transaction|receipt|you sent|sent to|send to|to|from|recipient|source|destination|my wallet|download|share|more actions|express send|by going digital|paid via|schedule|autoload|buy load|gload|load)\b/i;
    // A name is letters, spaces, dots, apostrophes and hyphens, two to five words.
    const isName = value => Boolean(value) &&
      /^[A-Za-zÀ-ÿÑñ][A-Za-zÀ-ÿÑñ .'\-]*$/.test(value.trim()) &&
      value.trim().split(/\s+/).length <= 5 &&
      !FIELD_LABEL.test(value) &&
      !/^(mobile|account|number|phone|contact|details|bank)\b/i.test(value) &&
      !looksMasked(value) &&
      !skip.test(value);
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      const inline = line.match(/\b(?:sent to|send to|recipient|to)\s*[:\-]?\s+(.+)$/i);
      if (inline && isName(stripAvatar(inline[1]))) return stripAvatar(inline[1]);
      if (/\b(?:sent to|send to|recipient|to)\s*[:\-]?\s*$/i.test(line)) {
        const next = stripAvatar(lines[index + 1]);
        if (isName(next)) return next;
      }
    }
    // A receipt that masks the name never shows the real one: any unlabelled
    // name on it is a saved nickname ("My Chip") or a label.
    if (lines.some(looksMasked)) return "";
    // A name printed in front of the recipient's number on the same line
    // (GCash's GLoad receipt: the contact's name, then "+63 907 …"). OCR can
    // drop the space between the words: "EdithaYecyec".
    const mobileAtEnd = /^(.*?)\s*(?:\+?63|0)\s*9\d{2}[\s.-]?\d{3}[\s.-]?\d{4}\s*$/;
    for (const line of lines) {
      const match = line.match(mobileAtEnd);
      if (!match || !match[1]) continue;
      const value = stripAvatar(match[1]).replace(/([a-zà-ÿñ])([A-ZÑ])/g, "$1 $2").trim();
      if (isName(value) && value.split(/\s+/).length >= 2 && !/\b(via|send|sent|transfer|successful)\b/i.test(value)) {
        return value;
      }
    }
    // A name printed just above the recipient's number, with no label, unless
    // a masked name sits just above it (then it is a saved nickname).
    const bareMobile = /^(?:\+?63|0)\s*9\d{2}[\s.-]?\d{3}[\s.-]?\d{4}$/;
    for (let index = 1; index < lines.length; index++) {
      const value = lines[index - 1];
      if (bareMobile.test(lines[index]) && isName(value) && value.split(/\s+/).length >= 2 &&
          !looksMasked(lines[index - 2]) &&
          !/\b(via|send|sent|transfer|successful)\b/i.test(value)) {
        return value.trim();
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

  // The date as printed ("Nov 29, 2026 12:52 PM", "Dec 02,2026 2:10 PM",
  // "12/04/2026 3:15 PM"), taken from the text itself so a notification
  // banner ("Your one-time pin…") is never read as the date.
  // The time after it: " 2:10 PM", ", 17:02" (MariBank), " at 2:21 PM" (GoTyme).
  const DATE_TIME = "(?:,?\\s+(?:at\\s+)?\\d{1,2}:\\d{2}(?::\\d{2})?\\s*(?:[AP]\\.?M\\.?)?)?";
  const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
  const DATE_PATTERN = new RegExp(
    "\\b(" +
      MONTH + "\\s+\\d{1,2},?\\s*\\d{4}" + DATE_TIME + "|" +
      "\\d{1,2}\\s+" + MONTH + ",?\\s+\\d{4}" + DATE_TIME + "|" +
      "\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}" + DATE_TIME + "|" +
      "\\d{4}-\\d{2}-\\d{2}" + DATE_TIME +
    ")",
    "i"
  );

  function pickDate(lines) {
    const isLabel = line => /^(transaction\s+)?(date|date\s*(?:&|and)\s*time|time)\b/i.test(line);
    // The date beside its label, or on the line under a bare label; only then
    // any date in the text (a refund's description can hold another date).
    let line = lines.find(item => isLabel(item) && DATE_PATTERN.test(item));
    if (!line) {
      const index = lines.findIndex((item, at) => isLabel(item) && DATE_PATTERN.test(lines[at + 1] || ""));
      if (index >= 0) line = lines[index + 1];
    }
    line = line || lines.find(item => DATE_PATTERN.test(item));
    return line ? line.match(DATE_PATTERN)[1].trim() : "";
  }

  // The product on a load receipt ("NEW SAYA ALL 99", "GOSURF50", "Regular
  // Load 100"), printed above the number it was loaded to. Read only when the
  // receipt is for load.
  function pickProduct(lines) {
    if (!lines.some(line => /\b(g\s?load|buy load|autoload|load)\b/i.test(line))) return "";
    const mobile = /(?:\+?63|0)\s*9\d{2}[\s.-]?\d{3}[\s.-]?\d{4}/;
    let end = lines.findIndex(line => mobile.test(line));
    if (end < 0) end = lines.findIndex(line => /^amount\b/i.test(line));
    if (end < 0) return "";
    for (let index = end - 1; index >= Math.max(0, end - 6); index--) {
      // Icons beside the name come out as stray symbols ("NEW SAYA ALL 99 ®").
      const value = lines[index].replace(/[^A-Za-z0-9 +&./-]+/g, " ").replace(/\s+/g, " ").trim();
      const letters = value.replace(/[^A-Za-z]/g, "");
      if (letters.length < 4 || /^(g\s?load|gcash|maya|paid via|buy load)\b/i.test(value)) continue;
      if (/\d{1,2}:\d{2}/.test(value)) continue;
      const upper = letters.replace(/[^A-Z]/g, "").length / letters.length;
      if (upper >= 0.8 || (/\bload\b/i.test(value) && /\d/.test(value))) return value;
    }
    return "";
  }

  function pickStatus(lines) {
    const text = lines.join(" ").toLowerCase();
    if (/\b(pending|processing|failed|declined|cancelled|canceled)\b/.test(text)) return "pending";
    if (/\b(successful|success|completed|sent|received)\b/.test(text)) return "success";
    return "";
  }

  // options.ownNumbers: the store's own wallet numbers, never the customer's.
  function parseReceiptText(text, options = {}) {
    const raw = String(text || "");
    const lines = rejoinColumns(cleanLines(raw));
    const amountCandidate = pickAmount(lines);
    const fee = pickFee(lines);
    let amount = amountCandidate ? amountCandidate.amount : null;
    // If the only amount found is a "total" that already includes the fee,
    // remove the fee so the recorded amount is the money actually sent.
    if (amount !== null && fee !== null && amountCandidate &&
        /\btotal\b/.test(amountCandidate.label) &&
        amount > fee) {
      amount = Number((amount - fee).toFixed(2));
    }
    return {
      amount,
      fee,
      reference: pickReference(lines),
      recipient: pickRecipient(lines),
      mobile: pickMobile(lines, options.ownNumbers || []),
      date: pickDate(lines),
      status: pickStatus(lines),
      product: pickProduct(lines),
      raw
    };
  }

  // Several OCR reads of one screenshot (different sizes and contrast) are
  // combined field by field: the value most reads agree on wins, and a tie
  // goes to the read Tesseract was most confident in. A reference read three
  // or more times at the same length is also settled character by character,
  // so one misread digit in each read still gives the right reference.
  function mergeReceiptReads(reads) {
    const ordered = (reads || []).filter(Boolean).slice()
      .sort((a, b) => (Number(b.confidence) || 0) - (Number(a.confidence) || 0));
    const agreed = {};
    const vote = (field, empty) => {
      const counts = new Map();
      for (const read of ordered) {
        const value = read[field];
        if (value === null || value === undefined || value === "") continue;
        const entry = counts.get(value) || { value, count: 0 };
        entry.count++;
        counts.set(value, entry);
      }
      let best = null;
      for (const entry of counts.values()) if (!best || entry.count > best.count) best = entry;
      agreed[field] = Boolean(best && best.count >= 2);
      return best ? best.value : empty;
    };
    let reference = vote("reference", "");
    if (!agreed.reference) {
      const sameLength = ordered.map(read => read.reference).filter(value => value && value.length === reference.length);
      if (sameLength.length >= 3) {
        reference = Array.from(reference, (_, position) => {
          const tally = {};
          for (const value of sameLength) tally[value[position]] = (tally[value[position]] || 0) + 1;
          return Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0];
        }).join("");
        agreed.reference = sameLength.filter(value => value === reference).length >= 2;
      }
    }
    return {
      amount: vote("amount", null),
      fee: vote("fee", null),
      reference,
      recipient: vote("recipient", ""),
      mobile: vote("mobile", ""),
      date: vote("date", ""),
      status: vote("status", ""),
      product: vote("product", ""),
      raw: ordered.length ? ordered[0].raw : "",
      confidence: ordered.length ? ordered[0].confidence : 0,
      reads: ordered.length,
      agreed
    };
  }

  return {
    MAX_AMOUNT,
    normalizeDigits,
    normalizeNumberString,
    parseAmountToken,
    moneyTokens,
    parseReceiptText,
    mergeReceiptReads
  };
});
