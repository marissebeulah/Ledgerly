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
