  const search = document.querySelector('#search');
  const status = document.querySelector('#status');
  const recommendation = document.querySelector('#recommendation');
  const resultCount = document.querySelector('#result-count');
  const reset = document.querySelector('#reset');
  const empty = document.querySelector('#empty');
  const bars = Array.from(document.querySelectorAll('.bar'));
  const catalog = document.querySelector('#catalog-panel');
  const overview = document.querySelector('#overview-panel');
  const overviewSearch = document.querySelector('#overview-search');
  const overviewStatus = document.querySelector('#overview-status');
  const overviewReset = document.querySelector('#overview-reset');
  const overviewCount = document.querySelector('#overview-count');
  const overviewEmpty = document.querySelector('#overview-empty');

  function normalize(text) {
    return text.toLocaleLowerCase('de').replace(/ß/g, 'ss')
      .replace(/[‐‑‒–—−]/g, '-').normalize('NFD').replace(/\p{M}/gu, '');
  }

  const groups = Array.from(document.querySelectorAll('.group'), group => {
    const title = group.querySelector('h3').textContent;
    const points = Array.from(group.querySelectorAll('.point'), point => ({
      point,
      row: document.getElementById('zeile-' + point.querySelector('.point-body').id),
      text: normalize(title + ' ' + point.textContent)
    }));
    return { group, points, rows: document.getElementById('tabelle-' + group.id) };
  });

  function searchTerms(value) {
    return normalize(value).trim().split(/\s+/).filter(Boolean);
  }

  function matchesPoint(point, text, state, terms) {
    return (!state || point.dataset.status === state) && terms.every(term => text.includes(term));
  }

  function updateResults() {
    const terms = searchTerms(search.value);
    let pointCount = 0;
    let recommendationCount = 0;
    for (const { group, points } of groups) {
      let matchingPoints = 0;
      for (const { point, text } of points) {
        const visible = (!recommendation.value || group.id === recommendation.value)
          && matchesPoint(point, text, status.value, terms);
        point.hidden = !visible;
        matchingPoints += Number(visible);
      }
      group.hidden = matchingPoints === 0;
      group.querySelector('.group-count').textContent = matchingPoints + (matchingPoints === 1 ? ' Prüfpunkt' : ' Prüfpunkte');
      pointCount += matchingPoints;
      recommendationCount += Number(matchingPoints > 0);
    }
    const pointLabel = pointCount === 1 ? 'Prüfpunkt' : 'Prüfpunkte';
    const recommendationLabel = recommendationCount === 1 ? 'Empfehlung' : 'Empfehlungen';
    resultCount.textContent = `${pointCount} ${pointLabel} in ${recommendationCount} ${recommendationLabel}`;
    reset.hidden = !(search.value || status.value || recommendation.value);
    empty.hidden = pointCount !== 0;
    for (const bar of bars) bar.setAttribute('aria-pressed', String(bar.dataset.status === status.value));
  }

  function clearFilters() {
    search.value = '';
    status.value = '';
    recommendation.value = '';
    updateResults();
  }

  function updateOverview() {
    const terms = searchTerms(overviewSearch.value);
    let count = 0;
    for (const { points, rows } of groups) {
      let groupCount = 0;
      for (const { point, row, text } of points) {
        const visible = matchesPoint(point, text, overviewStatus.value, terms);
        row.hidden = !visible;
        groupCount += Number(visible);
      }
      rows.hidden = groupCount === 0;
      count += groupCount;
    }
    overviewCount.textContent = count + (count === 1 ? ' Prüfpunkt' : ' Prüfpunkte');
    overviewEmpty.hidden = count !== 0;
    overviewReset.hidden = !(overviewSearch.value || overviewStatus.value);
  }

  function clearOverview() {
    overviewSearch.value = '';
    overviewStatus.value = '';
    updateOverview();
  }

  function fragmentTarget(hash) {
    try {
      return document.getElementById(decodeURIComponent(hash.slice(1)));
    } catch {
      return null;
    }
  }

  function revealLink(hash) {
    const anchor = fragmentTarget(hash);
    if (!anchor) return;
    const target = anchor.closest('.point, .module-card, .compare-card') || anchor;
    if (target.id === 'pruefpunkte') catalog.open = true;
    if (target.id === 'uebersicht') overview.open = true;
    if (target.matches('tr[id^="zeile-"]') && target.hidden) clearOverview();
    if (target.matches('.point, .group') && (target.hidden || target.closest('.group').hidden)) clearFilters();

    if (!target.matches('.point, .group, .module-card, .compare-card, tr[id^="zeile-"]')) return;
    for (let parent = target; parent; parent = parent.parentElement) {
      if (parent.matches('details')) parent.open = true;
    }
    target.scrollIntoView({ block: 'start' });
    target.querySelector('summary, h3, .table-detail')?.focus({ preventScroll: true });
  }

  overviewSearch.addEventListener('input', updateOverview);
  overviewStatus.addEventListener('change', updateOverview);
  overviewReset.addEventListener('click', () => {
    clearOverview();
    overviewSearch.focus();
  });
  document.querySelector('#overview-controls').hidden = false;
  document.querySelector('#overview-results').hidden = false;

  search.addEventListener('input', updateResults);
  status.addEventListener('change', updateResults);
  recommendation.addEventListener('change', updateResults);
  reset.addEventListener('click', () => {
    clearFilters();
    search.focus();
  });

  for (const bar of bars) {
    bar.disabled = false;
    bar.addEventListener('click', () => {
      status.value = status.value === bar.dataset.status ? '' : bar.dataset.status;
      updateResults();
      document.querySelector('#pruefpunkte').scrollIntoView({ block: 'start' });
      status.focus();
    });
  }
  document.querySelector('#filters').hidden = false;
  document.querySelector('#chart-hint').textContent = 'Balken auswählen, um die Liste zu filtern';

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey
        || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    if (link.matches('.table-detail')) {
      try {
        history.replaceState(history.state, '', '#' + link.closest('tr').id);
      } catch {
        // Restricted previews may block history updates while allowing fragment links.
      }
    }
    revealLink(link.hash);
  });
  window.addEventListener('hashchange', () => revealLink(location.hash));
  window.addEventListener('pageshow', () => revealLink(location.hash));
  updateResults();
  updateOverview();
  revealLink(location.hash);
