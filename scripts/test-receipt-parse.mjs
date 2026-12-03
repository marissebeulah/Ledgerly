#!/usr/bin/env node
// Exercises the GCash receipt parser with the layouts a cashier is likely to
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
  }
];

let failures = 0;
for (const testCase of cases) {
  const parsed = parseReceiptText(testCase.text);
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

console.log(`\n${cases.length - failures}/${cases.length} receipt cases passed`);
if (failures) process.exit(1);
