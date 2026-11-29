(() => {
  if (!document.querySelector('#arm19-calculator')) return;

  const asCurrency = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
  const asPercent = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 1 });
  const money = cents => asCurrency.format(cents / 100);
  const percent = hundredths => asPercent.format(hundredths / 10_000);
  const cents = element => Math.round(element.valueAsNumber * 100);
  const casesLabel = new Intl.NumberFormat('de-DE');

  function bindCalculator(form, calculate, describe) {
    const results = form.querySelector('.cost-results');
    const error = form.querySelector('.cost-error');
    const note = form.querySelector('[data-result="note"]');
    const fields = form.elements;
    const write = (key, value) => {
      const cell = form.querySelector('[data-result="' + key + '"]');
      if (cell) cell.textContent = value;
    };

    function refresh() {
      try {
        if (!form.checkValidity()) throw new RangeError('Bitte die markierten Eingaben prüfen.');
        const result = calculate(fields);
        const cases = fields.cases.valueAsNumber;
        const annual = askCostModel.annualEffect(result.delta, cases);
        for (const key of ['draft', 'proposal', 'delta']) write(key, money(result[key]));
        for (const [key, text] of Object.entries(describe(result))) write(key, text);
        write('annual', money(annual));
        write('cases', (cases === 1 ? '1 Fall' : casesLabel.format(cases) + ' gleichartige Fälle') + ', 12 gleiche Zahlungen');
        note.hidden = !note.textContent;
        error.hidden = true;
        results.hidden = false;
      } catch (problem) {
        error.textContent = problem.message;
        error.hidden = false;
        results.hidden = true;
        note.hidden = true;
      }
    }

    form.addEventListener('input', refresh);
    form.addEventListener('submit', event => event.preventDefault());
    form.hidden = false;
    refresh();
  }

  const claimNotes = {
    none: 'Das angerechnete Einkommen deckt den Bedarf in beiden Fassungen.',
    new: 'Der Anspruch entsteht im Modell durch den Freibetrag. Die Leistung entspricht dem ungedeckten Bedarf.',
    unchanged: 'Der bestehende Freibetrag bleibt maßgeblich.',
    increased: '',
  };

  bindCalculator(document.querySelector('#arm19-calculator'), fields => askCostModel.basicSecurity({
    grossPension: cents(fields.gross),
    deductions: cents(fields.deductions),
    need: cents(fields.need),
    otherIncome: cents(fields.other),
    standardRate: cents(fields.standard),
    qualifiesForExisting: fields.existing.checked,
  }), result => ({
    existingAllowance: money(result.existingAllowance),
    proposalAllowance: money(result.proposalAllowance),
    note: claimNotes[result.claim],
  }));

  bindCalculator(document.querySelector('#f01-calculator'), fields => askCostModel.earlyPension({
    grossPension: cents(fields.gross),
    months: fields.months.valueAsNumber,
    higherRateApplies: fields.higher.checked,
  }), result => ({
    draftCut: percent(result.draftCut),
    proposalCut: percent(result.proposalCut),
    note: result.proposalCut === 0 ? 'Bei Rentenbeginn zur Altersgrenze beträgt der Abschlag 0 Prozent.'
      : result.draftCut === result.proposalCut ? 'Beide Fassungen ergeben 0,3 Prozent Abschlag pro Monat.'
        : '',
  }));
})();
