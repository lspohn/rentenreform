const askFinance = (() => {
  function inRange(value, minimum, maximum) {
    return Number.isFinite(value) && value >= minimum && value <= maximum;
  }

  const INPUT_ERROR = 'Bitte die Eingaben für das Finanzierungsszenario prüfen.';

  // Zulässige Eingaben als [Minimum, Maximum] in der jeweils genannten Einheit.
  const LIMITS = {
    cases: [0, 50_000_000], // laufende Renten, die im Bezugsjahr zwölf Monate gezahlt werden (ganzzahlig)
    extraMonthly: [0, 100_000], // durchschnittliche Mehr-Bruttorente in Euro je Fall und Monat
    basicSecurity: [0, 100_000], // pauschale Mehrzahlungen im SGB XII in Mio. Euro je Jahr
    contributionBase: [1, 10_000], // angenommene beitragspflichtige Basis in Mrd. Euro je Jahr
    federalShare: [0, 100], // hypothetischer Bundesanteil an den Mehr-Renten in Prozent, nicht als Bruchteil
  };

  function checkedInputs(assumptions) {
    const source = assumptions !== null && typeof assumptions === 'object' ? assumptions : {};
    const inputs = {};
    for (const [field, [minimum, maximum]] of Object.entries(LIMITS)) {
      const value = source[field];
      if (!inRange(value, minimum, maximum) || (field === 'cases' && !Number.isSafeInteger(value))) {
        throw Object.assign(new RangeError(INPUT_ERROR), { field });
      }
      inputs[field] = value + 0; // macht aus −0 eine einfache Null
    }
    return inputs;
  }

  // Partielle statische Jahresrechnung für ein Bezugsjahr. baseline ist die Zeile dieses Jahres aus den
  // Modellwerten des Referentenentwurfs: rateDraft in Prozent, federalDelta (Bundesmittel an die RV
  // gegenüber geltendem Recht) in Mrd. Euro. Alle Ergebnisbeträge sind Jahresbeträge in Mio. Euro,
  // ratePoints in Prozentpunkten, rateEquivalent in Prozent. KVdR-Zuschüsse auf die Mehr-Renten sowie
  // Verhaltens- und Transferwechselwirkungen sind nicht enthalten.
  function fundingScenario(baseline, assumptions) {
    if (baseline === null || typeof baseline !== 'object'
        || !inRange(baseline.rateDraft, 0, 100) || !Number.isFinite(baseline.federalDelta)) {
      throw new TypeError('Die Modellwerte des Referentenentwurfs für das Bezugsjahr fehlen oder sind unvollständig.');
    }
    const { cases, extraMonthly, basicSecurity, contributionBase, federalShare } = checkedInputs(assumptions);

    const extraPensions = cases * extraMonthly * 12 / 1_000_000;
    // Erst teilen, dann multiplizieren: So sind 0 % und 100 % exakt und der Beitragsrest wird nie negativ.
    const federalTransfer = extraPensions * (federalShare / 100);
    const extraContributions = extraPensions - federalTransfer;
    const extraFederalSpending = basicSecurity + federalTransfer;
    // Mio. Euro geteilt durch (Mrd. Euro × 1.000) × 100: rechnerisches Äquivalent, kein Beitragssatz nach SGB VI.
    const ratePoints = extraContributions / (contributionBase * 1_000) * 100;
    const rateEquivalent = baseline.rateDraft + ratePoints;
    if (rateEquivalent > 100) {
      throw new RangeError('Das rechnerische Beitragssatz-Äquivalent läge über 100 Prozent. '
        + 'Bitte Fallzahl, Mehrbetrag und Bemessungsbasis samt Einheiten prüfen.');
    }

    return {
      extraPensions,
      basicSecurity,
      federalTransfer,
      extraContributions,
      extraFederalSpending,
      // Der Bundesanteil ist nur eine Umbuchung zur RV und wird hier nicht noch einmal gezählt.
      totalExtraSpending: extraPensions + basicSecurity,
      ratePoints,
      rateEquivalent,
      // Enthält nur die modellierten Posten: Bundesmittel an die RV laut Entwurf, Bundesanteil und SGB XII.
      federalVsCurrent: baseline.federalDelta * 1_000 + extraFederalSpending,
    };
  }

  function packageScenario(rows) {
    const sums = { pensions: 0, contributions: 0, transfer: 0, federal: 0, regional: 0 };
    const fields = Object.keys(sums);
    let complete = 0;
    let entered = 0;
    for (const row of rows) {
      const known = fields.filter(field => Number.isFinite(row[field]));
      for (const field of known) sums[field] += row[field];
      complete += Number(known.length === fields.length);
      entered += known.length;
    }
    const gap = sums.pensions - sums.contributions - sums.transfer;
    const federal = sums.federal + sums.transfer;
    return {
      complete, entered,
      pensions: sums.pensions,
      contributions: sums.contributions,
      gap, federal, regional: sums.regional,
      total: gap + federal + sums.regional,
    };
  }

  return { fundingScenario, packageScenario };
})();

if (typeof module !== 'undefined') {
  module.exports = askFinance;
}
