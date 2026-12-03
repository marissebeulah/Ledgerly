#!/usr/bin/env node
// Exercises the service-fee tiers used by the cash-in and cash-out review
// sheets. Run with `npm run test:fees`.

import "../public/fee-rules.js";

const { DEFAULT_FEE_RULES, normalizeRules, computeFee, describeRules } = globalThis.LedgerlyFees;

const cases = [
  {
    name: "default rule charges ₱5 up to ₱500 and ₱10 above",
    run: () => [computeFee(DEFAULT_FEE_RULES, 100), computeFee(DEFAULT_FEE_RULES, 500), computeFee(DEFAULT_FEE_RULES, 501), computeFee(DEFAULT_FEE_RULES, 1000)],
    expect: [5, 5, 10, 10]
  },
  {
    name: "fixed and percentage tiers resolve by amount",
    rules: normalizeRules({
      tiers: [
        { upTo: 500, mode: "fixed", value: 5 },
        { upTo: 999, mode: "fixed", value: 10 },
        { upTo: null, mode: "percent", value: 1.5 }
      ],
      roundPercent: true
    }).rules,
    run: rules => [computeFee(rules, 500), computeFee(rules, 501), computeFee(rules, 999), computeFee(rules, 1000), computeFee(rules, 1234)],
    expect: [5, 10, 10, 15, 19]
  },
  {
    name: "percentage can stay unrounded",
    rules: normalizeRules({
      tiers: [{ upTo: null, mode: "percent", value: 1.5 }],
      roundPercent: false
    }).rules,
    run: rules => [computeFee(rules, 1234), computeFee(rules, 1000)],
    expect: [18.51, 15]
  },
  {
    name: "zero and negative amounts have no fee",
    run: () => [computeFee(DEFAULT_FEE_RULES, 0), computeFee(DEFAULT_FEE_RULES, -5)],
    expect: [0, 0]
  },
  {
    name: "rules describe themselves",
    run: () => describeRules(DEFAULT_FEE_RULES),
    expect: ["Up to ₱500 → ₱5.00 · Above ₱500 → ₱10.00"]
  },
  {
    name: "range tiers charge a fixed fee then a percentage above ₱1,000",
    rules: normalizeRules({
      tiers: [
        { upTo: 500, mode: "fixed", value: 5 },
        { upTo: 1000, mode: "fixed", value: 8 },
        { upTo: null, mode: "percent", value: 2 }
      ],
      roundPercent: true
    }).rules,
    run: rules => [computeFee(rules, 300), computeFee(rules, 500), computeFee(rules, 750), computeFee(rules, 1000), computeFee(rules, 1500), computeFee(rules, 2345)],
    expect: [5, 5, 8, 8, 30, 47]
  },
  {
    name: "range tiers can stay fixed above ₱1,000",
    rules: normalizeRules({
      tiers: [
        { upTo: 500, mode: "fixed", value: 5 },
        { upTo: 1000, mode: "fixed", value: 8 },
        { upTo: null, mode: "fixed", value: 15 }
      ]
    }).rules,
    run: rules => [computeFee(rules, 1200), computeFee(rules, 1000), computeFee(rules, 700)],
    expect: [15, 8, 8]
  },
  {
    name: "range tiers describe their boundaries",
    rules: normalizeRules({
      tiers: [
        { upTo: 500, mode: "fixed", value: 5 },
        { upTo: 1000, mode: "fixed", value: 8 },
        { upTo: null, mode: "percent", value: 2 }
      ]
    }).rules,
    run: rules => describeRules(rules),
    expect: ["Up to ₱500 → ₱5.00 · ₱500 – ₱1,000 → ₱8.00 · Above ₱1,000 → 2%"]
  },
  {
    name: "a single open-ended tier covers any amount",
    run: () => describeRules({ tiers: [{ upTo: null, mode: "percent", value: 2 }] }),
    expect: ["Any amount → 2%"]
  }
];

const invalidCases = [
  { name: "no tiers", rules: { tiers: [] } },
  { name: "zero boundary", rules: { tiers: [{ upTo: 0, mode: "fixed", value: 5 }, { upTo: null, mode: "fixed", value: 10 }] } },
  { name: "decreasing boundaries", rules: { tiers: [{ upTo: 500, mode: "fixed", value: 5 }, { upTo: 400, mode: "fixed", value: 10 }, { upTo: null, mode: "fixed", value: 15 }] } },
  { name: "negative fee", rules: { tiers: [{ upTo: null, mode: "fixed", value: -1 }] } },
  { name: "percentage above 100", rules: { tiers: [{ upTo: null, mode: "percent", value: 150 }] } }
];

let failures = 0;

for (const testCase of cases) {
  const rules = testCase.rules || DEFAULT_FEE_RULES;
  const actual = testCase.run(rules);
  const actualValues = Array.isArray(actual) ? actual : [actual];
  const expectedValues = Array.isArray(testCase.expect) ? testCase.expect : [testCase.expect];
  const mismatches = actualValues
    .map((value, index) => (value === expectedValues[index] ? null : `index ${index}: expected ${expectedValues[index]}, got ${value}`))
    .filter(Boolean);
  if (mismatches.length) {
    failures += 1;
    console.log(`FAIL  ${testCase.name}`);
    for (const mismatch of mismatches) console.log(`      ${mismatch}`);
  } else {
    console.log(`PASS  ${testCase.name}`);
  }
}

for (const testCase of invalidCases) {
  const result = normalizeRules(testCase.rules);
  if (result.error) {
    console.log(`PASS  rejects ${testCase.name}`);
  } else {
    failures += 1;
    console.log(`FAIL  should reject ${testCase.name}`);
  }
}

const total = cases.length + invalidCases.length;
console.log(`\n${total - failures}/${total} fee cases passed`);
if (failures) process.exit(1);
