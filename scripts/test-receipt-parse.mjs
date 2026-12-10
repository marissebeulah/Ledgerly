#!/usr/bin/env node
// Exercises the wallet receipt parser (GCash, Maya, GoTyme, MariBank) with the layouts a cashier is likely to
// screenshot. Run with `npm run test:receipt`.

import "../public/receipt-parse.js";

const { parseReceiptText } = globalThis.LedgerlyReceipt;

const cases = [
  {
    name: "Send Money with labelled amount and fee",
    text: `GCash
Send Money
Successful
You sent PHP 1,000.00
to Juan Dela Cruz
0917 123 4567
Reference No. 1234567890123
Date: Nov 30, 2026 10:30 AM
Service Fee PHP 10.00
Total Amount Sent PHP 1,000.00`,
    expect: { amount: 1000, fee: 10, reference: "1234567890123", recipient: "Juan Dela Cruz", mobile: "09171234567", date: "Nov 30, 2026 10:30 AM" }
  },
  {
    name: "Stacked labels with total",
    text: `GCash
Transaction Receipt
Amount Sent
PHP 2,500.00
Fee
PHP 10.00
Total
PHP 2,510.00
Recipient
Maria Santos
09171234567
Ref No. 0123456789012
Nov 30, 2026
Status: Successful`,
    expect: { amount: 2500, fee: 10, reference: "0123456789012", recipient: "Maria Santos", mobile: "09171234567", date: "Nov 30, 2026" }
  },
  {
    name: "Total includes the fee",
    text: `GCash
Send Money
Total Amount
PHP 1,010.00
Service Fee
PHP 10.00
Sent to
Pedro Reyes
0999 888 7777
Reference 9876543210123`,
    expect: { amount: 1000, fee: 10, reference: "9876543210123", recipient: "Pedro Reyes", mobile: "09998887777" }
  },
  {
    name: "Bare amounts and OCR noise",
    text: `GCash
You sent
2,OOO
Maria Santos
0917-123-4567
Ref: 1234567890123
Fee 1O.OO`,
    expect: { amount: 2000, fee: 10, reference: "1234567890123", recipient: "Maria Santos", mobile: "09171234567" }
  },
  {
    name: "Balance noise does not hide the sent amount",
    text: `GCash
Available Balance ₱50,000.00
You sent ₱750.00 to
Ana Cruz
0918 222 3333
Reference No. 5556667778889
Service Fee ₱5.00
Total ₱755.00`,
    expect: { amount: 750, fee: 5, reference: "5556667778889", recipient: "Ana Cruz", mobile: "09182223333" }
  },
  {
    name: "Reference on the next line",
    text: `GCash
Send Money
You sent PHP 1,200.00
to
Juan Dela Cruz
0917 123 4567
Reference No.
1234567890123
Service Fee PHP 10.00`,
    expect: { amount: 1200, fee: 10, reference: "1234567890123", recipient: "Juan Dela Cruz", mobile: "09171234567" }
  },
  {
    name: "Whitespace-separated reference on the same line",
    text: `GCash
You sent PHP 800.00
Reference No. 123 456 789 0123`,
    expect: { amount: 800, reference: "1234567890123" }
  },
  {
    name: "Whitespace-separated reference after its label",
    text: `GCash
You sent PHP 1,500.00
Reference No.
123 456 789 0123`,
    expect: { amount: 1500, reference: "1234567890123" }
  },
  {
    name: "Maya send with a letter-and-digit reference",
    text: `Maya
Send money
Sent successfully
PHP 1,500.00
to Ana Reyes
+63 917 555 1234
Reference ID
6A1B 2C3D 4E5F
Date Dec 4, 2026`,
    expect: { amount: 1500, reference: "6A1B2C3D4E5F", recipient: "Ana Reyes", mobile: "09175551234" }
  },
  {
    name: "Maya reference on the label line",
    text: `Maya
You sent PHP 300.00
Reference ID 6A1B 2C3D 4E5F`,
    expect: { amount: 300, reference: "6A1B2C3D4E5F" }
  },
  {
    name: "MariBank transfer with a transaction ID",
    text: `MariBank
Transfer Successful
Amount ₱2,000.00
Transfer to
Juan Cruz
0918 222 3333
Transaction ID 202612041234567
Fee ₱0.00`,
    expect: { amount: 2000, fee: 0, reference: "202612041234567", recipient: "Juan Cruz", mobile: "09182223333" }
  },
  {
    name: "GoTyme send with a transaction reference",
    text: `GoTyme Bank
Send Money
You sent PHP 750.00
to Lea Santos
09175550000
Transaction reference 98765432109`,
    expect: { amount: 750, reference: "98765432109", recipient: "Lea Santos", mobile: "09175550000" }
  },
  {
    name: "A name after a reference label is not a reference",
    text: `Ref No.
Juan Cruz
PHP 5.00`,
    expect: { reference: "" }
  },
  // OCR text as Tesseract really returns it from receipt screenshots.
  {
    name: "Total Amount Sent includes the fee; the Amount line is the money sent",
    text: `Express Send
Sent via GCash
Lea Villanueva
+63 999 438 8391
Amount 10,000.00
Service Fee 20.00
Total Amount Sent £10,020.00
Ref No. 2227 308 379831 Dec 3, 2026 12:30 PM
Available Balance $29,769.37`,
    expect: { amount: 10000, fee: 20, reference: "2227308379831", recipient: "Lea Villanueva", mobile: "09994388391" }
  },
  {
    name: "Peso sign read as a dollar or pound sign",
    text: `Sent successfully
$5,000.00
Dec 3, 2026 12:30 PM`,
    expect: { amount: 5000 }
  },
  {
    name: "A day of the month is not an amount",
    text: `Transfer details
Amount
Sent to
Juan Dela Cruz
Date
Nov 30, 2026 10:02 AM`,
    expect: { amount: null }
  },
  {
    name: "A reference keeps its letter prefix",
    text: `Transaction ID
GT55827173047854
Date`,
    expect: { reference: "GT55827173047854" }
  },
  {
    name: "Letter-and-digit groups are not cut down to their digits",
    text: `Reference ID 8B65 A588 4166
Earn 2% cashback on your next transfer`,
    expect: { reference: "8B65A5884166" }
  },
  {
    name: "A date glued to the reference is dropped",
    text: `Ref No. 3988 400 344518Dec 1, 2026 8:47 PM`,
    expect: { reference: "3988400344518" }
  },
  {
    name: "O and l inside a reference are read as 0 and 1",
    text: `Reference No. 12O4 567 89l123`,
    expect: { reference: "1204567891123" }
  },
  {
    name: "A wrapped 13-digit reference is joined",
    text: `Ref No. 1709 756 Nov 30, 2026 10:02
627263 AM`,
    expect: { reference: "1709756627263" }
  },
  {
    name: "Labels read as one column and values as another are paired",
    text: `Transfer Successful
£250.00
Transfer to
Mobile number
Fee
Transaction reference
Date
Juan Dela Cruz
09272814168
£10.00
585765288326949
Dec 4, 2026 3:15 PM`,
    expect: { amount: 250, fee: 10, reference: "585765288326949", recipient: "Juan Dela Cruz", mobile: "09272814168", date: "Dec 4, 2026 3:15 PM" }
  },
  {
    name: "A free fee is zero, on the same line or the next",
    text: `Recipient
Ana Reyes
Fee
Free`,
    expect: { fee: 0, recipient: "Ana Reyes" }
  },
  {
    name: "A masked name is not taken as the customer's name",
    text: `MA*** S.
+63 905 492 2575
Amount 2,350.00`,
    expect: { recipient: "", mobile: "09054922575", amount: 2350 }
  },
  // Shaped on real receipts as OCR reads them (numbers, names and references changed).
  {
    name: "Real GCash Express Send under a notification banner",
    text: `12:52 co (©) Fe 1) B.a G2)
Your one-time pin. - Please use.. * now ® VV
JUeeE N.
+63 917 555 0101
Sent via GCash
6,000.00
Total Amount Sent P 6,000.00
Ref No. 4047 111 222333 Nov 29, 2026 12:52 PM
@ 279g (gcoze)
By going digital, you reduce your carbon footprint from
transportation, paper, and plastic.`,
    expect: { amount: 6000, reference: "4047111222333", mobile: "09175550101", recipient: "", date: "Nov 29, 2026 12:52 PM" }
  },
  {
    name: "Real GCash receipt read as sparse text, date without a space",
    text: `Express Send
JAeeee AFReeZY.
+63 918 555 0202
Sent via GCash
Amount
391.00
Total Amount Sent
£391.00
Ref No. 4047 333 444555
Dec 02,2026 2:10 PM
@5 279g core)`,
    expect: { amount: 391, reference: "4047333444555", mobile: "09185550202", recipient: "", date: "Dec 02,2026 2:10 PM" }
  },
  {
    name: "Real Maya Sent money: nickname, own wallet under Source, ₱0.00 fee",
    text: `Sent money X
lo
My Chip
+639195550303
- £20.00
(v] Completed
Source My Wallet
+63 975 555 0404
Destination Jeeeee AF---ZY.
My Chip
+639195550303
Transaction details N
Transaction fee £0.00
Reference ID A1B2C3D4E5F6
- from ANA STORE
maya
MORE ACTIONS`,
    expect: { amount: 20, fee: 0, reference: "A1B2C3D4E5F6", mobile: "09195550303", recipient: "" }
  },
  {
    name: "The store's own wallet number is never the customer's",
    text: `Source
+63 975 555 0404
Sent to
+63 919 555 0303`,
    options: { ownNumbers: ["09755550404"] },
    expect: { mobile: "09195550303" }
  },
  {
    name: "Real MariBank receipt: avatar scrap before the name, struck-out fee shown FREE, 6-digit reference",
    text: `© MariBank
Transaction Receipt
pHP 750.00
From
@ Ana Store R.
@ MariBank: *******1234
To
(ic) Lorna B.delacruz
G-Xchange | GCash
Acct No.: 09175550505
Transfer Amount
PHP 750.00
Transfer Fee
PHP-15:00 FREE
Total Amount
PHP 750.00
Reference Number
061824
Transfer Method
instaFay’
Transaction Date & Time
18 Feb 2026, 14:20`,
    expect: { amount: 750, fee: 0, reference: "061824", mobile: "09175550505", recipient: "Lorna B.delacruz", date: "18 Feb 2026, 14:20" }
  },
  {
    name: "Real MariBank to a GCash account number: no mobile, the account number is not the reference",
    text: `Transaction Details ES
pHp 425.00
From
© MariBank:
To c kr
G-Xchange / GCash
Acct No.: ABCD4EF5GHI0K731MNP
Transfer Amount PHP 425.00
Reference Number 520731
Transfer Method instaFay’
Transaction Date & Time 11 Jan 2026, 09:45`,
    expect: { amount: 425, reference: "520731", mobile: "", date: "11 Jan 2026, 09:45" }
  },
  {
    name: "Real MariBank transfer result: '(o)' avatar on the name, sender's account not a mobile",
    text: `Transfer Result
Payment Successful!
pep 10.00
From (8) Juan Santos
© SeaBank: 01234567890
To o Metro Water
BPI/ BPI Family Bank
Mobile No.: 09185550606
Transfer Amount PHP 10.00
Transfer Fee PHP-15:00 FREE
Total Amount PHP 10.00
Reference Number 016208
Transfer Method instaFay
Processing Time Realtime`,
    expect: { amount: 10, fee: 0, reference: "016208", mobile: "09185550606", recipient: "Metro Water" }
  },
  {
    name: "Real GoTyme transfer with the labels hidden: lettered reference, date with 'at'",
    text: `9:15
Transferred
£12,340.00
Share
Instant tri
GOtyme
Thank
you
$12,340.00
£0.00
£12,340.00
ITR250101000000001
January 5, 2026 at 9:15AM`,
    expect: { amount: 12340, reference: "ITR250101000000001", recipient: "", date: "January 5, 2026 at 9:15AM" }
  },
  {
    name: "Real GoTyme InstaPay: masked names, Trace ID used when no reference shows",
    text: `Transferred
£2,500.00
Share
Instant transfer
instaFay
To
JO**N DEkkskskkk R*
FHF FHF K KK 4821
G-Xchange, Inc (GCash)
From
ANA Bkkokk Ckskokskokkok
GoTyme Bank
Transfer amount
£2,500.00
Fee
£0.00
Total
£2,500.00
Trace ID 555012`,
    expect: { amount: 2500, fee: 0, reference: "555012", mobile: "", recipient: "" }
  },
  {
    name: "GoTyme with both a Trace ID and a Reference No.: the reference wins",
    text: `Transfer amount P500.00
Trace ID 555012
Reference No. ITR250101000000002`,
    expect: { reference: "ITR250101000000002" }
  },
  {
    name: "Real GoTyme refund: a number in the description is not the reference",
    text: `Adjustment
$41,250.50
To
ANA CRUZ
GoTyme Bank
Description
REFUND OF CARD TRANSACTION
MAY 10 2025 TRAN
400000000000264
Reference No.
Date
20 Jun 2025 at 6:30 PM`,
    expect: { amount: 41250.50, reference: "", date: "20 Jun 2025 at 6:30 PM" }
  },
  // GCash GLoad receipts, as the app's three OCR passes read a real one (names,
  // numbers and reference made up). The copy icon after the reference reads as
  // a lone "0"; the contact's name sits in front of the number.
  {
    name: "GLoad: sparse read, labels and values on separate lines",
    text: `9:40 GQ © 1 0m
Gload
X
NEW SAYA ALL 99
a
f
o,
+63 918 204 7735
2
Paid via GCash
Amount
99.00
Convenience Fee
3.00
Total
P 102.00
Date
Dec 04, 2026 9:40 PM
Reference No.
5307182460
Mas swak na load`,
    expect: { amount: 99, fee: 3, mobile: "09182047735", recipient: "", product: "NEW SAYA ALL 99", date: "Dec 04, 2026 9:40 PM" }
  },
  {
    name: "GLoad: block read loses the amount column, copy icon after the reference",
    text: `X
NEW SAYA ALL 99
+63 918 204 7735
Paid via GCash
Amount
Convenience Fee
Total P 102.00
Schedule for Autoload
Date Dec 04, 2026 9:40 PM
Reference No. 530718246 0
"“Gload
Mas swak na load`,
    expect: { reference: "530718246", recipient: "", mobile: "09182047735", product: "NEW SAYA ALL 99" }
  },
  {
    name: "GLoad: contrast read, name glued in front of the number",
    text: `9:40 (£] 0 CRC [+ FN 3 ill =
K
Gload vd
r h
NEW SAYA ALL 99 ®
{i RowenaDalisay +63918 2047735
Paid via GCash
Amount 99.00
Convenience Fee 3.00
Total P 102.00
Schedule for Autoload
Date Dec 04, 2026 9:40 PM |
Reference No. 530718246 0`,
    expect: { amount: 99, fee: 3, reference: "530718246", recipient: "Rowena Dalisay", mobile: "09182047735", product: "NEW SAYA ALL 99" }
  },
  {
    name: "A send-money receipt has no load product",
    text: `GCash
Send Money
You sent PHP 500.00
to Juan Dela Cruz
0917 123 4567
Reference No. 1234567890123`,
    expect: { amount: 500, product: "" }
  }
];

let failures = 0;
for (const testCase of cases) {
  const parsed = parseReceiptText(testCase.text, testCase.options);
  const mismatches = Object.entries(testCase.expect)
    .filter(([key, value]) => parsed[key] !== value)
    .map(([key, value]) => `${key}: expected ${JSON.stringify(value)}, got ${JSON.stringify(parsed[key])}`);
  if (mismatches.length) {
    failures += 1;
    console.log(`FAIL  ${testCase.name}`);
    for (const mismatch of mismatches) console.log(`      ${mismatch}`);
  } else {
    console.log(`PASS  ${testCase.name}`);
  }
}

// Several reads of one screenshot are merged field by field.
const { mergeReceiptReads } = globalThis.LedgerlyReceipt;
const mergeCases = [
  {
    name: "Merge: the value most reads agree on wins",
    reads: [
      { amount: 500, reference: "46A0E679D8SE", mobile: "09171234567", confidence: 95 },
      { amount: 500, reference: "46A0E679D88E", mobile: "09171234567", confidence: 90 },
      { amount: null, reference: "46A0E679D88E", mobile: "", confidence: 80 }
    ],
    expect: { amount: 500, reference: "46A0E679D88E", mobile: "09171234567" }
  },
  {
    name: "Merge: a field only one read found is kept",
    reads: [{ amount: null, reference: "GT1234567", confidence: 95 }, { amount: 750, reference: "GT1234567", confidence: 90 }],
    expect: { amount: 750, reference: "GT1234567" }
  },
  {
    name: "Merge: three different reads of a reference settle character by character",
    reads: [
      { reference: "1234567890X23", confidence: 90 },
      { reference: "12345678Y0123", confidence: 92 },
      { reference: "1Z34567890123", confidence: 94 }
    ],
    expect: { reference: "1234567890123" }
  },
  {
    name: "Merge: a GLoad receipt's three reads give the amount, fee, reference, name and product",
    reads: [
      { amount: 99, fee: 3, reference: "5307182460", recipient: "", mobile: "09182047735", product: "NEW SAYA ALL 99", confidence: 77 },
      { amount: 102, fee: null, reference: "530718246", recipient: "", mobile: "09182047735", product: "NEW SAYA ALL 99", confidence: 81 },
      { amount: 99, fee: 3, reference: "530718246", recipient: "Rowena Dalisay", mobile: "09182047735", product: "NEW SAYA ALL 99", confidence: 72 }
    ],
    expect: { amount: 99, fee: 3, reference: "530718246", recipient: "Rowena Dalisay", product: "NEW SAYA ALL 99" }
  }
];
for (const testCase of mergeCases) {
  const merged = mergeReceiptReads(testCase.reads);
  const mismatches = Object.entries(testCase.expect).filter(([key, value]) => merged[key] !== value)
    .map(([key, value]) => `${key}: expected ${JSON.stringify(value)}, got ${JSON.stringify(merged[key])}`);
  if (mismatches.length) {
    failures += 1;
    console.log(`FAIL  ${testCase.name}`);
    for (const mismatch of mismatches) console.log(`      ${mismatch}`);
  } else {
    console.log(`PASS  ${testCase.name}`);
  }
}

// Balance reads.
await import("../public/balance-parse.js");
const { parseBalanceText, mergeBalanceReads } = globalThis.LedgerlyBalance;
const balanceChecks = [
  ["Balance: a date is not the balance", parseBalanceText("Wallet balance\nLast transfer on Dec 3, 2026").amount, null],
  ["Balance: peso sign read as £", parseBalanceText("AVAILABLE BALANCE\n£ 12,345.67").amount, 12345.67],
  ["Balance: two reads that agree win over a higher-scored stray", mergeBalanceReads([
    { amount: 1234.5, score: 9, raw: "1,234.50", alternatives: [] },
    { amount: 1284.5, score: 12, raw: "1,284.50", alternatives: [] },
    { amount: 1234.5, score: 8, raw: "1,234.50", alternatives: [] }
  ]).amount, 1234.5]
];
for (const [name, got, want] of balanceChecks) {
  if (got === want) console.log(`PASS  ${name}`);
  else { failures += 1; console.log(`FAIL  ${name}\n      expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`); }
}

const total = cases.length + mergeCases.length + balanceChecks.length;
console.log(`\n${total - failures}/${total} receipt cases passed`);
if (failures) process.exit(1);
