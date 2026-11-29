const askCostModel = (() => {
  // Modellkonvention: Alle Beträge in Cent, kaufmännisch auf ganze Cent gerundet.
  function roundRatio(cents, numerator, denominator) {
    return Math.floor((cents * numerator + denominator / 2) / denominator);
  }

  function validateAmounts(...values) {
    if (values.some(value => !Number.isSafeInteger(value) || value < 0 || value > 10_000_000)) {
      throw new RangeError('Bitte gültige Beträge von 0 bis 100.000 Euro eingeben.');
    }
  }

  function basicSecurity({ grossPension, deductions, need, otherIncome, standardRate, qualifiesForExisting }) {
    validateAmounts(grossPension, deductions, need, otherIncome, standardRate);
    if (standardRate === 0) {
      throw new RangeError('Bitte eine Regelbedarfsstufe 1 über 0 Euro eingeben.');
    }
    if (deductions > grossPension) {
      throw new RangeError('Die Abzüge dürfen die Bruttorente nicht übersteigen.');
    }
    const netPension = grossPension - deductions;
    // Einpersonenfall mit einer gesetzlichen Rente ohne nach § 82 Abs. 4 begünstigte Rentenanteile.
    // § 82a Abs. 1 SGB XII, aus der Bruttorente: 100 Euro aus der Rente plus 30 Prozent darüber, höchstens 50 Prozent RBS 1.
    const existingFormula = qualifiesForExisting
      ? Math.min(roundRatio(standardRate, 1, 2),
        Math.min(grossPension, 10_000) + roundRatio(Math.max(0, grossPension - 10_000), 30, 100))
      : 0;
    // Offen ist, ob ein bestehender Freibetrag oberhalb der bereinigten Rente anderes Einkommen mindert.
    // Ohne weiteres Einkommen ist das Ergebnis davon unabhängig. Sonst wird der Fall nicht gerechnet.
    if (existingFormula > netPension && otherIncome > 0) {
      throw new RangeError('Sonderfall außerhalb des Modells. Der bestehende Freibetrag übersteigt die bereinigte Rente und könnte weitere Einkünfte berühren.');
    }
    const existingAllowance = Math.min(netPension, existingFormula);
    // ARM19, § 82a Abs. 3: 20 Prozent der Bruttorente, höchstens zwei Drittel RBS 1 und höchstens die bereinigte Rente.
    const proposedAllowance = Math.min(netPension, roundRatio(grossPension, 20, 100),
      roundRatio(standardRate, 2, 3));
    // Günstigervergleich: nur der höhere Freibetrag, keine Addition.
    const proposalAllowance = Math.max(existingAllowance, proposedAllowance);
    const payment = allowance => Math.max(0, need - (netPension - allowance + otherIncome));
    const draft = payment(existingAllowance);
    const proposal = payment(proposalAllowance);
    const delta = proposal - draft;
    // none: in beiden Fassungen kein Anspruch. new: Anspruch erst durch den Freibetrag, delta kann kleiner sein als dieser.
    const claim = proposal === 0 ? 'none' : draft === 0 ? 'new' : delta === 0 ? 'unchanged' : 'increased';
    return { existingAllowance, proposalAllowance, draft, proposal, delta, claim };
  }

  function earlyPension({ grossPension, months, higherRateApplies }) {
    validateAmounts(grossPension);
    if (!Number.isInteger(months) || months < 0 || months > 48) {
      throw new RangeError('Bitte 0 bis 48 volle Monate eingeben.');
    }
    if (typeof higherRateApplies !== 'boolean') {
      throw new RangeError('Bitte angeben, ob der 0,4-Prozent-Satz des Entwurfs für den Fall gilt.');
    }
    // Abschlag in Hundertstelprozent. Nur wenn der 0,4-Prozent-Satz des RefE tatsächlich anwendbar wäre,
    // weicht der Entwurf ab. Sonst bleibt es in beiden Fassungen bei 0,3 Prozent je Monat.
    const draftCut = months * (higherRateApplies ? 40 : 30);
    const proposalCut = months * 30;
    const draft = roundRatio(grossPension, 10_000 - draftCut, 10_000);
    const proposal = roundRatio(grossPension, 10_000 - proposalCut, 10_000);
    return { draftCut, proposalCut, draft, proposal, delta: proposal - draft };
  }

  // Szenario: konstante Zahl gleichartiger Fälle mit zwölf gleichen Zahlungen. Keine Hochrechnung auf alle Betroffenen.
  function annualEffect(monthlyCents, cases) {
    validateAmounts(monthlyCents);
    if (!Number.isSafeInteger(cases) || cases < 1 || cases > 10_000_000) {
      throw new RangeError('Bitte 1 bis 10.000.000 gleichartige Fälle eingeben.');
    }
    return monthlyCents * 12 * cases;
  }

  return { basicSecurity, earlyPension, annualEffect };
})();

if (typeof module !== 'undefined') {
  module.exports = askCostModel;
}
