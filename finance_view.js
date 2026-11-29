(() => {
  const node = document.querySelector('#finance-data');
  if (!node) return;

  const data = JSON.parse(node.textContent);
  const series = data.series.map(row => ({
    ...row,
    rateWithCapital: row.rateDraft + row.capitalDraft,
    pensionDelta: row.pensionDraft - row.pensionCurrent,
  }));
  const baseline = series.find(row => row.year === data.scenarioYear);
  const minYear = series[0].year;
  const maxYear = series[series.length - 1].year;
  const yearPicker = document.querySelector('#finance-year');
  const plots = [...document.querySelectorAll('[data-chart]')];
  const pensionMode = document.querySelector('#pension-chart-mode');
  const formatter = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
  const decimal = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const smallRate = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 });
  const fmt = amount => formatter.format(amount);
  const cleanZero = amount => Math.abs(amount) < 0.0005 ? 0 : amount;
  const signed = (amount, format) => {
    const value = cleanZero(amount);
    return (value > 0 ? '+' : '') + format.format(value);
  };
  const million = amount => (amount > 0 && amount < 0.01 ? '< 0,01' : fmt(amount)) + ' Mio. €';
  const points = value => (value > 0 && value < 0.001 ? '< 0,001' : signed(value, smallRate)) + ' Prozentpunkte';

  const draft = { color: '#176c55', dash: [] };
  const current = { color: '#596274', dash: [5, 4] };
  const capital = { color: '#985b22', dash: [3, 3] };
  const charts = {
    rates: { ticks: [18, 19, 20, 21, 22, 23], lines: [
      ['rateDraft', draft], ['rateCurrent', current], ['rateWithCapital', capital],
    ] },
    pensions: { ticks: [400, 500, 600, 700, 800, 900], lines: [
      ['pensionDraft', draft], ['pensionCurrent', current],
    ] },
    pensionDelta: { ticks: [-4, -3, -2, -1, 0, 1], lines: [['pensionDelta', draft]] },
    level: { ticks: [46, 47, 48, 49], lines: [
      ['levelDraft', draft], ['levelCurrent', current],
    ] },
    federal: { ticks: [-7, -5, -3, -1, 0], lines: [['federalDelta', draft]] },
  };

  function draw(plot, selected) {
    const canvas = plot.querySelector('canvas');
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(scale, 0, 0, scale, 0, 0);

    const key = plot.dataset.chart === 'pensions' && pensionMode.value === 'difference'
      ? 'pensionDelta' : plot.dataset.chart;
    const { ticks, lines } = charts[key];
    const yMin = ticks[0];
    const yMax = ticks[ticks.length - 1];
    const left = 43;
    const right = width - 20;
    const top = 12;
    const bottom = height - 27;
    const x = year => left + (year - minYear) * (right - left) / (maxYear - minYear);
    const y = amount => bottom - (amount - yMin) * (bottom - top) / (yMax - yMin);

    context.font = '12px system-ui, sans-serif';
    context.fillStyle = '#46605b';
    context.textAlign = 'right';
    context.textBaseline = 'middle';
    for (const tick of ticks) {
      context.beginPath();
      context.moveTo(left, y(tick));
      context.lineTo(right, y(tick));
      context.lineWidth = 1;
      context.strokeStyle = tick === 0 ? '#9bada6' : '#e3ebe6';
      context.stroke();
      context.fillText(fmt(tick), left - 7, y(tick));
    }

    const axisYears = width > 460 ? [minYear, 2031, 2035, 2040, 2045, maxYear]
      : [minYear, 2031, 2040, maxYear];
    context.textAlign = 'center';
    for (const year of [...new Set(axisYears)]) {
      if (year >= minYear && year <= maxYear) context.fillText(String(year), x(year), height - 10);
    }

    context.beginPath();
    context.moveTo(x(selected.year), top);
    context.lineTo(x(selected.year), bottom);
    context.strokeStyle = '#98b4a8';
    context.setLineDash([2, 3]);
    context.stroke();
    context.setLineDash([]);

    for (const [key, style] of lines) {
      context.strokeStyle = style.color;
      context.lineWidth = 2;
      context.setLineDash(style.dash);
      context.beginPath();
      series.forEach((point, index) => {
        if (index === 0) context.moveTo(x(point.year), y(point[key]));
        else context.lineTo(x(point.year), y(point[key]));
      });
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = style.color;
      for (const point of series) {
        context.beginPath();
        context.arc(x(point.year), y(point[key]), point.year === selected.year ? 4.5 : 2, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function showYear() {
    const selected = series.find(row => row.year === Number(yearPicker.value));
    for (const plot of plots) {
      draw(plot, selected);
      for (const output of plot.querySelectorAll('[data-value]')) {
        const key = output.dataset.value;
        const amount = selected[key];
        const unit = /^(rate|level)/.test(key) ? ' %' : ' Mrd. €';
        const value = key.endsWith('Delta') ? signed(amount, decimal) : decimal.format(amount);
        output.textContent = value + unit;
      }
    }
    document.querySelector('#finance-capital-value').textContent = decimal.format(selected.capitalDraft) + ' %';
  }

  document.querySelector('#finance-charts').hidden = false;
  yearPicker.closest('label').hidden = false;
  yearPicker.addEventListener('change', showYear);
  pensionMode.addEventListener('change', showYear);
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(showYear);
    for (const plot of plots) observer.observe(plot.querySelector('canvas'));
  } else {
    window.addEventListener('resize', showYear);
  }
  showYear();

  const form = document.querySelector('#finance-form');
  const resultPanel = form.querySelector('#finance-scenario-result');
  const error = form.querySelector('.finance-error');
  const assumptions = () => Object.fromEntries([...form.querySelectorAll('input')].map(input => [input.name, input.valueAsNumber]));

  function scenario() {
    try {
      if (!form.checkValidity()) throw new RangeError('Bitte die markierten Werte prüfen.');
      const inputs = assumptions();
      const result = askFinance.fundingScenario(baseline, inputs);
      const scenarioValues = {
        draftRate: fmt(baseline.rateDraft) + ' %',
        revisedRate: smallRate.format(result.rateEquivalent) + ' %',
        draftPensions: fmt(baseline.pensionDraft) + ' Mrd. €',
        revisedPensions: fmt(baseline.pensionDraft + result.extraPensions / 1_000) + ' Mrd. €',
        draftFederal: signed(baseline.federalDelta, formatter) + ' Mrd. €',
        revisedFederal: signed(baseline.federalDelta + result.federalTransfer / 1_000, formatter) + ' Mrd. €',
      };
      for (const target of resultPanel.querySelectorAll('[data-scenario-value]')) {
        target.textContent = scenarioValues[target.dataset.scenarioValue];
      }
      for (const target of resultPanel.querySelectorAll('[data-result]')) {
        const key = target.dataset.result;
        target.textContent = key === 'ratePoints' ? points(result[key])
          : key === 'federalVsCurrent' ? signed(result[key] / 1_000, decimal) + ' Mrd. €' : million(result[key]);
      }
      for (const bar of resultPanel.querySelectorAll('[data-bar]')) {
        const max = Math.max(result.extraContributions, result.extraFederalSpending, 1);
        bar.style.width = (result[bar.dataset.bar] / max * 100) + '%';
      }

      const expressions = {
        pensions: `${fmt(inputs.cases)} × ${fmt(inputs.extraMonthly)} € × 12`,
        transfer: `${fmt(inputs.federalShare)} % von ${million(result.extraPensions)}`,
        rate: `${million(result.extraContributions)} ÷ (${fmt(inputs.contributionBase)} × 1.000 Mio. €) × 100`,
        federal: `${signed(baseline.federalDelta, decimal)} Mrd. € (Bundesmittel laut Entwurf) + ${million(result.extraFederalSpending)}`,
      };
      for (const target of resultPanel.querySelectorAll('[data-formula]')) {
        target.textContent = expressions[target.dataset.formula];
      }

      resultPanel.hidden = false;
      error.hidden = true;
    } catch (problem) {
      resultPanel.hidden = true;
      error.textContent = problem.message;
      error.hidden = false;
    }
  }

  form.addEventListener('input', scenario);
  form.addEventListener('submit', event => event.preventDefault());
  form.hidden = false;
  scenario();

  const packageForm = document.querySelector('#package-form');
  if (!packageForm) return;
  const rows = [...packageForm.querySelectorAll('[data-module]')];
  const coverage = document.querySelector('#package-coverage');
  const importButton = document.querySelector('#package-import');
  const importStatus = document.querySelector('#package-import-status');

  function showPackage() {
    const result = askFinance.packageScenario(rows.map(row => Object.fromEntries(
      [...row.querySelectorAll('input')].map(input => [input.dataset.field, input.valueAsNumber]),
    )));
    coverage.textContent = `${result.complete} von ${rows.length} Modulen vollständig erfasst. Die Summe enthält die eingetragenen Werte.`;
    for (const output of packageForm.querySelectorAll('[data-package-result]')) {
      output.textContent = result.entered ? signed(result[output.dataset.packageResult], formatter) + ' Mio. €' : '—';
    }
  }

  const pensionRow = rows.find(row => row.dataset.module === 'F-01');
  const allowanceRow = rows.find(row => row.dataset.module === 'ARM19');
  importButton.hidden = !(pensionRow && allowanceRow);
  importButton.addEventListener('click', () => {
    try {
      if (!form.checkValidity()) throw new RangeError();
      const result = askFinance.fundingScenario(baseline, assumptions());
      const pensions = { pensions: result.extraPensions, transfer: result.federalTransfer };
      const allowance = { federal: result.basicSecurity };
      for (const [row, values] of [[pensionRow, pensions], [allowanceRow, allowance]]) {
        for (const input of row.querySelectorAll('input')) input.value = values[input.dataset.field] ?? 0;
      }
      importStatus.textContent = 'Die Beispielwerte für Abschläge und Freibetrag wurden übernommen.';
      showPackage();
    } catch {
      importStatus.textContent = 'Bitte zuerst die Eingaben der Teilrechnung prüfen.';
    }
  });
  packageForm.addEventListener('input', showPackage);
  packageForm.addEventListener('submit', event => event.preventDefault());
  packageForm.hidden = false;
  showPackage();
})();
