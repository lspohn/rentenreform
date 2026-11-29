const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fundingScenario, packageScenario } = require('./finance_model');

const baseline = { rateDraft: 19.9, federalDelta: -2.1 };
const assumptions = {
  cases: 100_000, extraMonthly: 36, basicSecurity: 500, contributionBase: 2_000, federalShare: 0,
};

const closeTo = (actual, expected) => assert.ok(
  Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)), [actual, expected].join(' ≠ '),
);
const inputError = 'Bitte die Eingaben für das Finanzierungsszenario prüfen.';

test('the package reports partial coverage and counts a federal transfer once', () => {
  const result = packageScenario([
    { pensions: 100, contributions: 20, transfer: 30, federal: 5, regional: -2 },
    { federal: 12 },
    {},
  ]);
  assert.equal(result.complete, 1);
  assert.equal(result.entered, 6);
  assert.equal(result.gap, 50);
  assert.equal(result.federal, 47);
  assert.equal(result.total, 95);
});

test('separates pension payments, basic security and the contribution-rate equivalent', () => {
  const result = fundingScenario(baseline, assumptions);
  closeTo(result.extraPensions, 43.2);
  closeTo(result.extraContributions, 43.2);
  closeTo(result.extraFederalSpending, 500);
  closeTo(result.totalExtraSpending, 543.2);
  closeTo(result.ratePoints, 0.00216);
  closeTo(result.rateEquivalent, 19.90216);
  closeTo(result.federalVsCurrent, -1600);
});

test('a federal transfer shifts funding without changing total extra payments', () => {
  const result = fundingScenario(baseline, { ...assumptions, federalShare: 25 });
  closeTo(result.federalTransfer, 10.8);
  closeTo(result.extraContributions, 32.4);
  closeTo(result.extraFederalSpending, 510.8);
  closeTo(result.extraContributions + result.extraFederalSpending, result.totalExtraSpending);
  closeTo(result.federalVsCurrent, -1589.2);
  assert.equal(fundingScenario(baseline, { ...assumptions, federalShare: 100 }).ratePoints, 0);
});

test('a zero-change scenario returns the draft baseline', () => {
  const result = fundingScenario(baseline, { ...assumptions, cases: 0, basicSecurity: 0 });
  assert.equal(result.totalExtraSpending, 0);
  assert.equal(result.rateEquivalent, 19.9);
  assert.equal(result.federalVsCurrent, -2100);
});

test('rejects missing bases and invalid case counts or financing shares', () => {
  for (const invalid of [{ contributionBase: 0 }, { cases: 1.5 }, { federalShare: 105 }, { extraMonthly: NaN }]) {
    assert.throws(() => fundingScenario(baseline, { ...assumptions, ...invalid }), RangeError);
  }
});

test('the test fixtures match the finances block of the recorded draft', () => {
  const { finances } = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', '2026-11-27-0903.json'), 'utf8'));
  const rows = finances.series.filter((row) => row.year === finances.scenario_year);
  assert.equal(finances.scenario_year, 2031);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].rateDraft, baseline.rateDraft);
  assert.equal(rows[0].federalDelta, baseline.federalDelta);
  assert.deepEqual(finances.scenario_defaults, assumptions);
  closeTo(fundingScenario(rows[0], finances.scenario_defaults).federalVsCurrent, -1600);
});

test('units: euros per month become million euros per year and percentage points of a billion-euro base', () => {
  // 10 Mio. Fälle × 1.000 Euro × 12 Monate = 120 Mrd. Euro = 120.000 Mio. Euro = 6 % von 2.000 Mrd. Euro.
  const big = { ...assumptions, cases: 10_000_000, extraMonthly: 1_000, basicSecurity: 0 };
  const result = fundingScenario(baseline, big);
  closeTo(result.extraPensions, 120_000);
  closeTo(result.ratePoints, 6);
  closeTo(result.rateEquivalent, 25.9);
  closeTo(result.federalVsCurrent, -2_100);
  closeTo(fundingScenario(baseline, { ...big, contributionBase: 4_000 }).ratePoints, 3);
  closeTo(fundingScenario(baseline, { ...big, federalShare: 50 }).ratePoints, 3);
  closeTo(fundingScenario(baseline, { ...big, federalShare: 50 }).federalVsCurrent, 57_900);
  // Ein Fall mit einem Euro im Monat sind zwölf Euro im Jahr.
  closeTo(fundingScenario(baseline, { ...assumptions, cases: 1, extraMonthly: 1 }).extraPensions, 0.000012);
});

test('basic security is federal spending only and never moves the contribution-rate equivalent', () => {
  const without = fundingScenario(baseline, { ...assumptions, basicSecurity: 0 });
  const withIt = fundingScenario(baseline, { ...assumptions, basicSecurity: 750 });
  assert.equal(withIt.ratePoints, without.ratePoints);
  assert.equal(withIt.rateEquivalent, without.rateEquivalent);
  assert.equal(withIt.extraPensions, without.extraPensions);
  assert.equal(withIt.basicSecurity, 750);
  closeTo(withIt.extraFederalSpending - without.extraFederalSpending, 750);
  closeTo(withIt.totalExtraSpending - without.totalExtraSpending, 750);
  closeTo(withIt.federalVsCurrent - without.federalVsCurrent, 750);
});

test('financing shares split the extra pensions exactly and never produce negative contributions', () => {
  for (const cases of [1, 7, 333, 100_000, 1_234_567, 50_000_000]) {
    for (const extraMonthly of [0.01, 0.07, 3.3, 36, 41.37, 999.99]) {
      const full = fundingScenario(baseline, { ...assumptions, cases, extraMonthly, federalShare: 100 });
      assert.equal(full.federalTransfer, full.extraPensions);
      assert.equal(full.extraContributions, 0);
      assert.equal(full.ratePoints, 0);
      assert.equal(full.rateEquivalent, baseline.rateDraft);

      const none = fundingScenario(baseline, { ...assumptions, cases, extraMonthly, federalShare: 0 });
      assert.equal(none.federalTransfer, 0);
      assert.equal(none.extraContributions, none.extraPensions);
      assert.equal(none.extraFederalSpending, assumptions.basicSecurity);

      for (const federalShare of [0.1, 12.5, 33.3, 50, 66.7, 99.9]) {
        const part = fundingScenario(baseline, { ...assumptions, cases, extraMonthly, federalShare });
        assert.ok(part.federalTransfer >= 0 && part.federalTransfer <= part.extraPensions);
        assert.ok(part.extraContributions >= 0 && part.extraContributions <= part.extraPensions);
        closeTo(part.federalTransfer + part.extraContributions, part.extraPensions);
        closeTo(part.federalTransfer, part.extraPensions * federalShare / 100);
        // Der Bundesanteil ist eine Umbuchung: Die Summe der Mehrleistungen bleibt gleich.
        assert.equal(part.totalExtraSpending, none.totalExtraSpending);
        closeTo(part.extraContributions + part.extraFederalSpending, part.totalExtraSpending);
      }
    }
  }
});

test('zero inputs give plain zeros, also for a negative zero', () => {
  const zeros = { cases: 0, extraMonthly: 0, basicSecurity: 0, federalShare: 0 };
  for (const key of Object.keys(zeros)) {
    for (const zero of [0, -0]) {
      const result = fundingScenario(baseline, { ...assumptions, ...zeros, [key]: zero, federalShare: zero });
      for (const field of ['extraPensions', 'basicSecurity', 'federalTransfer', 'extraContributions',
        'extraFederalSpending', 'totalExtraSpending', 'ratePoints']) {
        assert.equal(result[field], 0, field);
      }
      assert.equal(result.rateEquivalent, 19.9);
      assert.equal(result.federalVsCurrent, -2100);
    }
  }
  // Fälle ohne Aufschlag und Aufschlag ohne Fälle kosten beide nichts; ein Bundesanteil an null bleibt null.
  for (const zero of [{ cases: 0 }, { extraMonthly: 0 }]) {
    const result = fundingScenario(baseline, { ...assumptions, ...zero, federalShare: 100 });
    assert.equal(result.extraPensions, 0);
    assert.equal(result.federalTransfer, 0);
    assert.equal(result.extraFederalSpending, 500);
    assert.equal(result.rateEquivalent, 19.9);
  }
  // Eine Basis ohne Bundesdifferenz liefert ebenfalls eine einfache Null.
  assert.equal(fundingScenario({ rateDraft: 18.6, federalDelta: -0 }, { ...assumptions, ...zeros }).federalVsCurrent, 0);
});

test('every input is range-checked on its own and the error names the field', () => {
  const invalid = {
    cases: [-1, 1.5, 50_000_001, NaN, Infinity, '100000', null, undefined],
    extraMonthly: [-0.01, 100_000.01, NaN, Infinity, '36', null, undefined],
    basicSecurity: [-1, 100_001, NaN, Infinity, '500', null, undefined],
    contributionBase: [0, -2_000, 0.5, 10_001, 2_000_000, NaN, Infinity, '2000', null, undefined],
    federalShare: [-1, 100.01, NaN, Infinity, '25', null, undefined],
  };
  for (const [field, values] of Object.entries(invalid)) {
    for (const value of values) {
      assert.throws(
        () => fundingScenario(baseline, { ...assumptions, [field]: value }),
        (error) => error instanceof RangeError && error.message === inputError && error.field === field,
        `${field}: ${String(value)}`,
      );
    }
    const { [field]: omitted, ...rest } = assumptions;
    assert.throws(() => fundingScenario(baseline, rest), { name: 'RangeError', message: inputError, field });
  }
  for (const missing of [undefined, null, 'x', 5]) {
    assert.throws(() => fundingScenario(baseline, missing), { name: 'RangeError', message: inputError });
  }
});

test('the documented limits themselves are accepted', () => {
  const low = fundingScenario(baseline, { cases: 0, extraMonthly: 0, basicSecurity: 0, contributionBase: 1, federalShare: 0 });
  assert.equal(low.rateEquivalent, 19.9);
  const high = fundingScenario(baseline, {
    cases: 50_000_000, extraMonthly: 100, basicSecurity: 100_000, contributionBase: 10_000, federalShare: 100,
  });
  closeTo(high.extraPensions, 60_000);
  closeTo(high.extraFederalSpending, 160_000);
  assert.equal(high.ratePoints, 0);
});

test('a missing or incomplete draft baseline is reported as such instead of yielding NaN', () => {
  for (const broken of [undefined, null, {}, { rateDraft: 19.9 }, { federalDelta: -2.1 },
    { rateDraft: NaN, federalDelta: -2.1 }, { rateDraft: 19.9, federalDelta: Infinity },
    { rateDraft: '19.9', federalDelta: -2.1 }, { rateDraft: -1, federalDelta: -2.1 },
    { rateDraft: 101, federalDelta: -2.1 }]) {
    assert.throws(() => fundingScenario(broken, assumptions), (error) => error instanceof TypeError
      && /Bezugsjahr/.test(error.message) && error.message !== inputError);
  }
});

test('results that exceed the assumed base are rejected instead of shown as a rate', () => {
  // 600 Mio. Euro auf 1 Mrd. Euro Basis wären 60 Punkte: rechnerisch zulässig, mit 19,9 % unter 100 %.
  const tiny = { ...assumptions, cases: 1_000_000, extraMonthly: 50, contributionBase: 1 };
  closeTo(fundingScenario(baseline, tiny).ratePoints, 60);
  // 1.200 Mio. Euro auf 1 Mrd. Euro Basis wären 120 Punkte und damit kein Beitragssatz mehr.
  assert.throws(() => fundingScenario(baseline, { ...tiny, extraMonthly: 100 }), (error) => error instanceof RangeError
    && error.message !== inputError && /100 Prozent/.test(error.message) && error.field === undefined);
  assert.equal(fundingScenario(baseline, { ...tiny, extraMonthly: 100, federalShare: 100 }).ratePoints, 0);
});

test('every result is a finite number and the inputs stay untouched', () => {
  const frozenBaseline = Object.freeze({ ...baseline });
  const frozenAssumptions = Object.freeze({ ...assumptions, federalShare: 25 });
  const result = fundingScenario(frozenBaseline, frozenAssumptions);
  assert.deepEqual(Object.keys(result).sort(), ['basicSecurity', 'extraContributions', 'extraFederalSpending',
    'extraPensions', 'federalTransfer', 'federalVsCurrent', 'rateEquivalent', 'ratePoints', 'totalExtraSpending']);
  for (const [field, value] of Object.entries(result)) {
    assert.ok(Number.isFinite(value), field);
  }
  assert.deepEqual(frozenAssumptions, { ...assumptions, federalShare: 25 });
});
