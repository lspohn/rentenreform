const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const model = require('./cost_model');
const { basicSecurity, earlyPension, annualEffect } = model;

const arm19 = {
  grossPension: 85_000, deductions: 9_000, need: 110_000, otherIncome: 0,
  standardRate: 56_300, qualifiesForExisting: false,
};
const qualified = { ...arm19, deductions: 0, need: 300_000, qualifiesForExisting: true };
const f01 = { grossPension: 150_000, months: 24, higherRateApplies: true };

test('ARM19 adds the allowance for a current recipient without the old allowance', () => {
  assert.deepEqual(basicSecurity(arm19), {
    existingAllowance: 0, proposalAllowance: 17_000, draft: 34_000, proposal: 51_000, delta: 17_000,
    claim: 'increased',
  });
});

test('ARM19 uses the favourable existing allowance rather than adding the allowances', () => {
  assert.deepEqual(basicSecurity({ ...arm19, qualifiesForExisting: true }), {
    existingAllowance: 28_150, proposalAllowance: 28_150, draft: 62_150, proposal: 62_150, delta: 0,
    claim: 'unchanged',
  });
});

test('ARM19 prefers the new allowance once 20 percent exceed half of RBS 1', () => {
  assert.equal(basicSecurity({ ...qualified, grossPension: 140_750 }).delta, 0);
  assert.equal(basicSecurity({ ...qualified, grossPension: 140_755 }).delta, 1);
  assert.deepEqual(basicSecurity({ ...qualified, grossPension: 200_000, deductions: 22_000, need: 200_000 }), {
    existingAllowance: 28_150, proposalAllowance: 37_533, draft: 50_150, proposal: 59_533, delta: 9_383,
    claim: 'increased',
  });
});

test('ARM19 reproduces the check cases of the proposal with RBS 1 of 600 euros', () => {
  const allowance = (grossPension, qualifiesForExisting) => {
    const result = basicSecurity({ ...qualified, standardRate: 60_000, grossPension, qualifiesForExisting });
    return [result.existingAllowance, result.proposalAllowance];
  };
  assert.deepEqual(allowance(50_000, false), [0, 10_000]);
  assert.deepEqual(allowance(50_000, true), [22_000, 22_000]);
  assert.deepEqual(allowance(120_000, true), [30_000, 30_000]);
  assert.deepEqual(allowance(200_000, true), [30_000, 40_000]);
});

test('ARM19 pays only the uncovered need when the allowance creates the claim', () => {
  const created = basicSecurity({ ...arm19, need: 67_000 });
  assert.deepEqual([created.draft, created.proposal, created.delta, created.claim], [0, 8_000, 8_000, 'new']);
  assert.ok(created.delta < created.proposalAllowance);
  const high = basicSecurity({ ...qualified, grossPension: 200_000, deductions: 22_000, need: 145_000 });
  assert.deepEqual([high.draft, high.proposal, high.delta, high.claim], [0, 4_533, 4_533, 'new']);
});

test('ARM19 keeps payments at zero and flags cases without any claim', () => {
  const claim = need => {
    const result = basicSecurity({ ...arm19, need });
    return [result.draft, result.proposal, result.delta, result.claim];
  };
  assert.deepEqual(claim(50_000), [0, 0, 0, 'none']);
  assert.deepEqual(claim(59_000), [0, 0, 0, 'none']);
  assert.deepEqual(claim(59_001), [0, 1, 1, 'new']);
  assert.deepEqual(claim(76_000), [0, 17_000, 17_000, 'new']);
  assert.deepEqual(claim(76_001), [1, 17_001, 17_000, 'increased']);
  assert.deepEqual(basicSecurity({ ...arm19, otherIncome: 40_000 }).claim, 'new');
  assert.deepEqual(basicSecurity({ ...arm19, otherIncome: 51_000 }).claim, 'none');
});

test('ARM19 applies the thresholds of the existing allowance to the gross pension', () => {
  const existing = grossPension => basicSecurity({ ...qualified, grossPension }).existingAllowance;
  assert.equal(existing(8_000), 8_000);
  assert.equal(existing(10_000), 10_000);
  assert.equal(existing(10_005), 10_002);
  assert.equal(existing(10_100), 10_030);
  assert.equal(existing(70_400), 28_120);
  assert.equal(existing(70_500), 28_150);
  assert.equal(existing(70_600), 28_150);
});

test('ARM19 clips the allowance to cleaned pension income and to two thirds of RBS 1', () => {
  assert.equal(basicSecurity({ ...arm19, deductions: 80_000 }).proposalAllowance, 5_000);
  assert.equal(basicSecurity({ ...arm19, deductions: 85_000 }).proposalAllowance, 0);
  assert.equal(basicSecurity({ ...arm19, grossPension: 300_000 }).proposalAllowance, 37_533);
  assert.equal(basicSecurity({ ...arm19, grossPension: 187_665 }).proposalAllowance, 37_533);
  assert.equal(basicSecurity({ ...arm19, grossPension: 187_660 }).proposalAllowance, 37_532);
});

test('ARM19 rounds half up to whole cents', () => {
  assert.equal(basicSecurity({ ...arm19, grossPension: 85_002 }).proposalAllowance, 17_000);
  assert.equal(basicSecurity({ ...arm19, grossPension: 85_003 }).proposalAllowance, 17_001);
  assert.equal(basicSecurity({ ...arm19, grossPension: 300_000, standardRate: 56_200 }).proposalAllowance, 37_467);
  assert.equal(basicSecurity({ ...qualified, standardRate: 56_301 }).existingAllowance, 28_151);
});

test('ARM19 leaves the open case of an existing allowance above the cleaned pension uncalculated', () => {
  const small = { ...qualified, grossPension: 12_000, deductions: 1_500 };
  assert.throws(() => basicSecurity({ ...small, otherIncome: 5_000 }), /Sonderfall außerhalb/);
  assert.deepEqual(basicSecurity(small), {
    existingAllowance: 10_500, proposalAllowance: 10_500, draft: 300_000, proposal: 300_000, delta: 0,
    claim: 'unchanged',
  });
  assert.equal(basicSecurity({ ...small, deductions: 1_400, otherIncome: 5_000 }).existingAllowance, 10_600);
});

test('ARM19 rejects amounts outside the model', () => {
  assert.throws(() => basicSecurity({ ...arm19, deductions: 86_000 }), RangeError);
  assert.throws(() => basicSecurity({ ...arm19, standardRate: 0 }), RangeError);
  assert.throws(() => basicSecurity({ ...arm19, need: -1 }), RangeError);
  assert.throws(() => basicSecurity({ ...arm19, need: 110_000.5 }), RangeError);
  assert.throws(() => basicSecurity({ ...arm19, grossPension: 10_000_001 }), RangeError);
});

test('F-01 compares only the monthly rates for a fixed early retirement case', () => {
  assert.deepEqual(earlyPension(f01), {
    draftCut: 960, proposalCut: 720, draft: 135_600, proposal: 139_200, delta: 3_600,
  });
  assert.deepEqual(earlyPension({ ...f01, months: 1 }), {
    draftCut: 40, proposalCut: 30, draft: 149_400, proposal: 149_550, delta: 150,
  });
  assert.deepEqual(earlyPension({ ...f01, months: 48 }), {
    draftCut: 1_920, proposalCut: 1_440, draft: 121_200, proposal: 128_400, delta: 7_200,
  });
});

test('F-01 shows a difference only where the 0.4 percent rate applies', () => {
  assert.deepEqual(earlyPension({ ...f01, higherRateApplies: false }), {
    draftCut: 720, proposalCut: 720, draft: 139_200, proposal: 139_200, delta: 0,
  });
  assert.deepEqual(earlyPension({ ...f01, months: 0 }), {
    draftCut: 0, proposalCut: 0, draft: 150_000, proposal: 150_000, delta: 0,
  });
  assert.throws(() => earlyPension({ grossPension: 150_000, months: 24 }), RangeError);
});

test('F-01 rounds each pension to whole cents and limits the months', () => {
  const odd = earlyPension({ ...f01, grossPension: 100_001, months: 1 });
  assert.deepEqual([odd.draft, odd.proposal, odd.delta], [99_601, 99_701, 100]);
  const tiny = earlyPension({ ...f01, grossPension: 125, months: 1 });
  assert.deepEqual([tiny.draft, tiny.proposal, tiny.delta], [125, 125, 0]);
  for (const months of [-1, 1.5, 49]) {
    assert.throws(() => earlyPension({ ...f01, months }), RangeError);
  }
});

test('Annual scenarios scale twelve equal months and a constant number of cases', () => {
  assert.equal(annualEffect(17_000, 1), 204_000);
  assert.equal(annualEffect(17_000, 10_000), 2_040_000_000);
  assert.equal(annualEffect(0, 10_000), 0);
  assert.ok(Number.isSafeInteger(annualEffect(10_000_000, 10_000_000)));
  for (const cases of [0, 1.5, 10_000_001]) {
    assert.throws(() => annualEffect(17_000, cases), RangeError);
  }
  assert.throws(() => annualEffect(-1, 1), RangeError);
});

// Liest die Formulare aus costs.html und führt cost_view.js mit einem minimalen Ersatz-DOM aus.
function renderCalculators(inputs = {}) {
  const html = fs.readFileSync(path.join(__dirname, 'costs.html'), 'utf8');
  const forms = {};
  for (const [, id, body] of html.matchAll(/<form[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/form>/g)) {
    const elements = {};
    for (const [tag] of body.matchAll(/<input[^>]*>/g)) {
      const attribute = name => (tag.match(new RegExp('\\b' + name + '="([^"]*)"')) || [])[1];
      const name = attribute('name');
      const entered = (inputs[id] || {})[name];
      elements[name] = attribute('type') === 'checkbox'
        ? { checked: entered === undefined ? /\schecked\b/.test(tag) : entered }
        : { valueAsNumber: Number(entered === undefined ? attribute('value') : entered) };
    }
    const cells = { '.cost-results': { hidden: false }, '.cost-error': { hidden: true, textContent: '' } };
    for (const [selector] of body.matchAll(/data-result="[^"]+"/g)) {
      cells['[' + selector + ']'] = { hidden: true, textContent: '' };
    }
    forms['#' + id] = {
      elements, hidden: true, checkValidity: () => true, addEventListener() {},
      querySelector: selector => cells[selector] || null,
      text: key => cells['[data-result="' + key + '"]'].textContent,
      cell: selector => cells[selector],
    };
  }
  const document = { querySelector: selector => (selector === '#kosten' ? {} : forms[selector]) };
  const view = fs.readFileSync(path.join(__dirname, 'cost_view.js'), 'utf8');
  new Function('document', 'askCostModel', view)(document, model);
  return { arm19: forms['#arm19-calculator'], f01: forms['#f01-calculator'] };
}

test('The page shows euro amounts, the allowances and the scenario label for the start values', () => {
  const { arm19: basic, f01: early } = renderCalculators();
  assert.match(basic.text('draft'), /^340,00\s€$/);
  assert.match(basic.text('proposal'), /^510,00\s€$/);
  assert.match(basic.text('delta'), /^170,00\s€$/);
  assert.match(basic.text('existingAllowance'), /^0,00\s€$/);
  assert.match(basic.text('proposalAllowance'), /^170,00\s€$/);
  assert.match(basic.text('annual'), /^2\.040,00\s€$/);
  assert.equal(basic.text('cases'), '1 Fall, 12 gleiche Zahlungen');
  assert.equal(basic.cell('[data-result="note"]').hidden, true);
  assert.match(early.text('draft'), /^1\.356,00\s€$/);
  assert.match(early.text('proposal'), /^1\.392,00\s€$/);
  assert.match(early.text('delta'), /^36,00\s€$/);
  assert.match(early.text('draftCut'), /^9,6\s%$/);
  assert.match(early.text('proposalCut'), /^7,2\s%$/);
  assert.match(early.text('annual'), /^432,00\s€$/);
  assert.equal(basic.hidden, false);
  assert.equal(early.hidden, false);
});

test('The page explains new claims, missing claims and cases without the 0.4 percent rate', () => {
  const created = renderCalculators({
    'arm19-calculator': { need: 670, cases: 10000 }, 'f01-calculator': { higher: false },
  });
  assert.match(created.arm19.text('delta'), /^80,00\s€$/);
  assert.match(created.arm19.text('annual'), /^9\.600\.000,00\s€$/);
  assert.equal(created.arm19.text('cases'), '10.000 gleichartige Fälle, 12 gleiche Zahlungen');
  assert.match(created.arm19.text('note'), /durch den Freibetrag/);
  assert.equal(created.arm19.cell('[data-result="note"]').hidden, false);
  assert.match(created.f01.text('delta'), /^0,00\s€$/);
  assert.match(created.f01.text('note'), /^Beide Fassungen/);

  const none = renderCalculators({ 'arm19-calculator': { need: 500 }, 'f01-calculator': { months: 0 } });
  assert.match(none.arm19.text('note'), /deckt den Bedarf in beiden Fassungen/);
  assert.match(none.arm19.text('annual'), /^0,00\s€$/);
  assert.match(none.f01.text('note'), /^Bei Rentenbeginn zur Altersgrenze/);

  const open = renderCalculators({ 'arm19-calculator': { gross: 120, deductions: 15, other: 50, existing: true } });
  assert.match(open.arm19.cell('.cost-error').textContent, /^Sonderfall außerhalb/);
  assert.equal(open.arm19.cell('.cost-results').hidden, true);
  assert.equal(open.arm19.cell('[data-result="note"]').hidden, true);
});
