#!/usr/bin/env python3
"""Build the public Pages artifact and, optionally, the local package view."""

import argparse
from collections import Counter
from datetime import date, datetime
from difflib import SequenceMatcher
from hashlib import sha256
from html import escape
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parent
TEMPLATE = (ROOT / 'template.html').read_text(encoding='utf-8')
SECTIONS = ROOT / 'seiten'
STYLES = {
    'Vollständig umgesetzt': ('#83dfae', '#e0f3e8', '#17563c'),
    'Materiell gleichwertig umgesetzt': ('#86ded7', '#d9f4ef', '#145955'),
    'Teilweise umgesetzt': ('#eed27e', '#fbefcf', '#644607'),
    'Abweichend umgesetzt': ('#f5a293', '#fce5df', '#83372a'),
    'Konkret später vorgesehen': ('#b2bef9', '#e9ecff', '#3f4c89'),
    'Nicht im Entwurf geregelt': ('#c5b0e8', '#eee6fb', '#55416f'),
    'Nicht unmittelbar gesetzgeberisch': ('#b5c8d0', '#e8eef1', '#394d58'),
    'Unklar': ('#d1d5db', '#edf0f3', '#485662'),
}
STATUS_IDS = {label: f's{index}' for index, label in enumerate(STYLES, start=1)}
TOPICS = [
    (1, 4, 'Gesamtversorgungsniveau und Rentenübersicht'),
    (5, 13, 'Renteneintritt, Rehabilitation und Prävention'),
    (14, 17, 'Finanzierung der gesetzlichen Rentenversicherung'),
    (18, 20, 'Vermeidung von Altersarmut'),
    (21, 26, 'Einbeziehung weiterer Gruppen'),
    (27, 32, 'Kapitaldeckung und zusätzliche Vorsorge'),
    (33, 33, 'Organisation der Rentenversicherung'),
]
MONTHS = 'Januar Februar März April Mai Juni Juli August September Oktober November Dezember'.split()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique_by_id(entries, pattern):
    result = {}
    for entry in entries:
        ref = entry['id']
        require(re.fullmatch(pattern, ref) and ref not in result, f'Ungültige oder doppelte ID: {ref}')
        result[ref] = entry
    return result


def german_date(value):
    return f'{value.day}. {MONTHS[value.month - 1]} {value.year}'


def list_of(value):
    return value if isinstance(value, list) else [value]


def pdf_link(path, label, page=None):
    href = path + (f'#page={page}' if page is not None else '')
    return f'<a href="{escape(href)}" target="_blank" rel="noopener">{escape(label)}</a>'


def badge(label):
    _, tint, tone = STYLES[label]
    return f'<span class="badge" style="--tint:{tint};--tone:{tone}">{escape(label)}</span>'


def field(label, content, wide=False):
    klass = ' class="whole"' if wide else ''
    return f'<div{klass}><dt>{escape(label)}</dt><dd>{content}</dd></div>'


def unordered(items, klass=''):
    return f'<ul class="{klass}">' + ''.join(f'<li>{item}</li>' for item in items) + '</ul>'


def options(items):
    return ''.join(f'<option value="{value}">{escape(label)}</option>' for value, label in items)


def diff_tokens(text):
    """Keep punctuation separate and retain the original spacing for display."""
    matches = list(re.finditer(r'\w+|[^\w\s]', text))
    if not matches:
        return [], [], text
    parts = []
    end = 0
    for match in matches:
        parts.append(text[end:match.end()])
        end = match.end()
    return [match[0] for match in matches], parts, text[end:]


def marked_diff(before, after):
    old, old_parts, _ = diff_tokens(before)
    new, new_parts, trailing = diff_tokens(after)
    chunks = []
    for kind, i, j, k, l in SequenceMatcher(None, old, new, autojunk=False).get_opcodes():
        removed = escape(''.join(old_parts[i:j]))
        added = escape(''.join(new_parts[k:l]))
        if kind == 'equal':
            chunks.append(added)
            continue
        if removed:
            chunks.append(f'<del>{removed}</del>')
        if added:
            chunks.append(f'<ins>{added}</ins>')
    return ''.join(chunks) + escape(trailing)


def project_link():
    repo = os.environ.get('GITHUB_REPOSITORY', '')
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9_.-]+', repo):
        return ''
    return f' · <a href="https://github.com/{repo}">Diskussion und Beiträge auf GitHub</a>'


class Edition:
    def __init__(self, path):
        data = json.loads(path.read_text(encoding='utf-8'))
        self.data = data
        self.release = data['release']
        self.sources = data['sources']
        self.draft_time = datetime.strptime(self.sources['draft_timestamp'], '%d.%m.%Y %H:%M')
        self.publication_date = date.fromisoformat(data['publication_date'])
        require(self.release == path.stem == self.draft_time.strftime('%Y-%m-%d-%H%M'), f'Fassungs-ID und Entwurfsstand passen nicht zusammen: {path.name}')
        for key in ('draft', 'report'):
            url = urlsplit(self.sources[f'{key}_url'])
            require(url.scheme == 'https' and url.hostname and not url.fragment, f'Ungültige Quellen-URL: {url.geturl()}')
            require(re.fullmatch('[a-f0-9]{64}', self.sources[f'{key}_sha256']), f'Ungültiger SHA-256-Wert: {key}')
            require(isinstance(self.sources[f'{key}_pages'], int) and self.sources[f'{key}_pages'] > 0, f'Ungültige Seitenzahl: {key}')
        government_source = urlsplit(self.sources['government_package_url'])
        require(government_source.scheme == 'https' and government_source.hostname and not government_source.fragment,
                'Ungültige Quellen-URL zum Beschluss über das Gesamtpaket')
        self.recs = unique_by_id(data['recommendations'], r'ASK-\d{2}')
        self.points = unique_by_id([q for rec in self.recs.values() for q in rec['requirements']], r'ASK-\d{2}\.\d{2}')
        self.modules = unique_by_id(data['modules'], r'(?:[FRS]-\d{2}|ARM\d{2}|MIN26-\d{2})')
        self.decisions = unique_by_id(data['decisions'], r'D-\d{2}')
        self.comparisons = unique_by_id(data['comparisons'], r'vergleich-[A-Z0-9-]+')
        self.counts = Counter(q['status'] for q in self.points.values())
        self.report = self.sources['report_url']
        self.draft = self.sources['draft_url']
        self.local = False
        self.excerpts = {}
        self.validate()

    def validate(self):
        require(self.points and self.recs, f'Leere Prüfansicht: {self.release}')
        for rec in self.recs.values():
            require(rec['id'] == f"ASK-{rec['number']:02d}" and rec['requirements'], f"Falsche oder leere Empfehlung: {rec['id']}")
            require(all(q['id'].startswith(rec['id'] + '.') for q in rec['requirements']), f"Falsche Empfehlung für Prüfpunkt: {rec['id']}")
            require(all(f'ASK-{n:02d}' in self.recs for n in rec['dependencies']), f"Verwaister Empfehlungslink: {rec['id']}")
        for item in [*self.recs.values(), *self.points.values()]:
            for key, refs in [('modules', self.modules), ('decisions', self.decisions)]:
                require(len(set(item[key])) == len(item[key]) and all(ref in refs for ref in item[key]), f"Ungültiger {key}-Verweis: {item['id']}")
            label = item.get('status') or item['summary_status']
            require(label in STATUS_IDS and label in self.data['status_legend'], f"Unbekannter Status: {label}")
        for example in self.data['examples']:
            ref = example['id']
            require(ref in self.points, f'Einstiegsbeispiel ohne Prüfpunkt: {ref}')
            require(all(example.get(key) for key in ('title', 'commission', 'draft', 'reason')), f'Unvollständiges Einstiegsbeispiel: {ref}')
            if example.get('proposal'):
                require(self.points[ref]['modules'], f'Einstiegsbeispiel ohne verknüpften Vorschlag: {ref}')
        for ref, module in self.modules.items():
            origin = module.get('origin', {})
            require(all(origin.get(key) for key in ('commission', 'contribution')), f'Herkunft des Formulierungsvorschlags unklar: {ref}')
        if self.comparisons:
            require(self.data.get('comparison_review_sha256') == self.sources['draft_sha256'], f'Gesetzesvergleich für die neue Entwurfsfassung prüfen: {self.release}')
        for ref, case in self.comparisons.items():
            module = case['module']
            require(module in self.modules, f'Vergleich ohne Modul: {ref}')
            self.check_page('draft', case['page'])
            require(case['kind'] in {'replacement', 'insertion'} and case['proposal'], f'Unvollständige Vergleichsstelle: {ref}')
            if case.get('point'):
                require(case['point'] in self.points and module in self.points[case['point']]['modules'], f'Vergleich ohne passenden Prüfpunkt: {ref}')

    def use_local_files(self, package):
        self.local = True
        pdfs = {sha256(path.read_bytes()).hexdigest(): path for path in (package / 'Quellen').glob('*.pdf')}
        for key in ('report', 'draft'):
            pdf = pdfs.get(self.sources[f'{key}_sha256'])
            require(pdf is not None, f'Lokale PDF für {key} mit dem richtigen SHA-256 fehlt in Quellen/')
            setattr(self, key, quote(pdf.relative_to(package).as_posix()))
        path = ROOT / '.local' / f'{self.release}.json'
        if path.is_file():
            data = json.loads(path.read_text(encoding='utf-8'))
            require(data['sha256'] == self.sources['draft_sha256'], f'Lokale Textauszüge gehören zu einer anderen Entwurfsfassung: {path.name}')
            self.excerpts = data['excerpts']
            require(all(ref in self.comparisons and excerpt for ref, excerpt in self.excerpts.items()), f'Unbekannte oder leere lokale Textauszüge: {path.name}')

    def check_page(self, source, page):
        require(isinstance(page, int) and 1 <= page <= self.sources[f'{source}_pages'], f'PDF-Seite außerhalb der Quelle: {source} {page}')
        return page

    def report_links(self, pages):
        return ', '.join(pdf_link(self.report, 'S. ' + part.strip(), self.check_page('report', int(re.match(r'\d+', part.strip())[0])))
                         for part in pages.split(','))

    def draft_locator(self, text):
        parts = []
        end = 0
        for match in re.finditer(r'(?P<report>(?:Kommissionsbericht|Bericht) )?S\.\s*(?P<page>\d{1,3})(?!\d)(?:[–-]\d{1,3})?', text):
            source = 'report' if match['report'] else 'draft'
            page = self.check_page(source, int(match['page']))
            parts.append(escape(text[end:match.start()]))
            parts.append(pdf_link(getattr(self, source), match[0], page))
            end = match.end()
        return ''.join(parts) + escape(text[end:])

    def reference_list(self, ids, entries, label):
        if not ids:
            return ''
        links = (f'<a href="#{ref}">{escape(entries[ref]["title"])}</a> <span class="code">{ref}</span>' for ref in ids)
        return f'<p><strong>{label}</strong></p>' + unordered(links, 'paths-list')

    def pathways(self, item, show_fallback=False):
        ready = self.reference_list(item['modules'], self.modules, 'Formulierungsvorschläge')
        open_questions = self.reference_list(item['decisions'], self.decisions, 'Offene Entscheidungen')
        if not (ready or open_questions) and not show_fallback:
            return ''
        if not ready and show_fallback:
            ready = '<p>Für diesen Prüfpunkt ist noch kein eigener Änderungstext zugeordnet.</p>'
        return f'<div class="point-path">{ready}{open_questions}</div>'

    def norm_context(self, point):
        note = self.data.get('norm_context', {}).get(point['id'].split('.')[0])
        if not note:
            return ''
        source = pdf_link(self.sources['factsheet_url'], f'BMAS-Faktenpapier, S. {note["printed_page"]}', note['pdf_page'])
        return field('Ankündigung des BMAS', f'{escape(note["text"])} {source}', wide=True)

    def point_html(self, point):
        ref = point['id']
        label = point['status']
        return f'''
        <details class="point" data-status="{STATUS_IDS[label]}">
          <summary>
            <span class="code">{ref}</span>
            <span class="point-text">{escape(point['text'])}</span>
            {badge(label)}
            <span class="chevron" aria-hidden="true"></span>
          </summary>
          <div class="point-body" id="{ref}">
            <dl>
              {field('Bewertung', escape(point['assessment']))}
              {field('Handlungsbedarf', escape(point['action']))}
              {field('Fundstelle im ASK-Bericht', self.report_links(point['page']))}
              {field('Fundstelle zum Abgleich', self.draft_locator(point['draft_locator']))}
              {self.norm_context(point)}
            </dl>
            {self.pathways(point, show_fallback=True)}
            <div class="point-links">
              <span>Art der Anforderung · {escape(point['kind'])}</span>
              <span class="related">
                <a href="#zeile-{ref}">Zur Tabellenzeile</a>
                <a href="#{ref}">Direktlink zu {ref}</a>
              </span>
            </div>
          </div>
        </details>'''

    def group_html(self, rec):
        ref = rec['id']
        related = ' '.join(f'<a href="#ASK-{n:02d}">ASK-{n:02d}</a>' for n in rec['dependencies'])
        draft_pages = ', '.join(pdf_link(self.draft, f'S. {n}', self.check_page('draft', n)) for n in rec['draft_pages'])
        count = len(rec['requirements'])
        return f'''
        <article class="group" id="{ref}" aria-labelledby="{ref}-title">
          <header class="group-head">
            <div class="group-title">
              <h3 tabindex="-1" id="{ref}-title"><span class="code">{ref}</span> {escape(rec['title'])}</h3>
              <div><span class="group-header-label">Gesamturteil</span>{badge(rec['summary_status'])}</div>
            </div>
            <details class="group-meta">
              <summary>Empfehlung im Kontext · <span class="group-count">{count} {'Prüfpunkt' if count == 1 else 'Prüfpunkte'}</span></summary>
              <div class="group-details"><dl>
                {field('Gesamtbewertung der Empfehlung', escape(rec['summary_assessment']), wide=True)}
                {field('Begründung der Kommission', escape(rec['report_reasons']))}
                {field('Politische Entscheidungen', escape(rec['policy_decisions']))}
                {field('ASK-Bericht', self.report_links(rec['report_pages']))}
                {field('Entwurfsseiten im Überblick', draft_pages) if draft_pages else ''}
                {field('Verknüpfte Empfehlungen', '<span class="related">' + related + '</span>', wide=True) if related else ''}
              </dl>{self.pathways(rec)}</div>
            </details>
          </header>
          {''.join(self.point_html(point) for point in rec['requirements'])}
        </article>'''

    def overview_rows(self):
        groups = []
        for rec in self.recs.values():
            rows = []
            for point in rec['requirements']:
                ref = point['id']
                label = point['status']
                rows.append(f'''<tr id="zeile-{ref}">
                  <th scope="row"><div class="table-point"><span class="code">{ref}</span>
                    <span>{escape(point['text'])}</span></div></th>
                  <td>{badge(label)}
                    <a class="table-detail outline-button" href="#{ref}" aria-label="Details zu {ref}">Details</a>
                  </td>
                </tr>''')
            ref = rec['id']
            groups.append(f'<tbody id="tabelle-{ref}"><tr class="table-group"><th colspan="2" scope="rowgroup"><span class="code">{ref}</span> {escape(rec["title"])}</th></tr>' + ''.join(rows) + '</tbody>')
        return ''.join(groups)

    def examples_html(self):
        items = []
        for example in self.data['examples']:
            ref = example['id']
            proposal = example.get('proposal')
            lines = [
                field('Kommission', escape(example['commission'])),
                field('Referentenentwurf', escape(example['draft'])),
                field('Warum das wichtig ist', escape(example['reason'])),
            ]
            if proposal:
                lines.append(field('Unser Vorschlag', escape(proposal)))
            link = 'Befund und Vorschlag ansehen' if proposal else 'Befund ansehen'
            items.append(f'<article class="example">{badge(self.points[ref]["status"])}<h3>{escape(example["title"])}</h3><dl>{"".join(lines)}</dl><a href="#{ref}">{link}</a></article>')
        return ''.join(items)

    def bar(self, label, count):
        width = count / max(self.counts.values()) * 100
        color = STYLES[label][0]
        return f'''
        <button type="button" class="bar" data-status="{STATUS_IDS[label]}" aria-pressed="false" style="--bar:{color};--width:{width:.3f}%" disabled>
          <span>{escape(label)}</span><span class="track" aria-hidden="true"><i></i></span><strong>{count}</strong>
        </button>'''

    def comparison_html(self, case):
        ref = case['id']
        proposal = case['proposal']
        before = self.excerpts.get(ref, case.get('baseline'))
        can_diff = before is not None or case['kind'] == 'insertion'
        if can_diff:
            diff = marked_diff(before or '', proposal)
            diff_text = f'''
              <div class="diff-options" hidden>
                <label><input class="diff-toggle" type="checkbox" checked aria-controls="{ref}-diff"> Änderungen markieren</label>
              </div>
              <div class="diff" id="{ref}-diff">
                <p class="marked">{diff}</p><p class="clean" hidden>{escape(proposal)}</p>
              </div>'''
        else:
            diff_text = f'<div class="diff"><p>{escape(proposal)}</p></div>'
        old_label = 'Ausgangstext' if before is not None else 'Ausgangslage im Entwurf'
        old_text = escape(before or case['summary'])
        point = f'<a href="#{case["point"]}">Zum Prüfpunkt {case["point"]}</a>' if case.get('point') else ''
        page = case['page']
        return f'''
        <details class="compare-card">
          <summary><strong>{escape(case['title'])}</strong></summary>
          <div class="compare-layout" id="{ref}">
            <div class="compare-body">
              <p class="compare-label">{escape(case['norm'])}</p>
              <h3>{old_label}</h3>
              <p>{old_text}</p>
              <h3>Vorschlag der ASK-Ergänzungsfassung</h3>
              {diff_text}
              <div class="compare-actions">
                {pdf_link(self.draft, f'Referentenentwurf, S. {page} (PDF)', page)}
                <button type="button" class="outline-button pdf-toggle" data-page="{page}" aria-controls="{ref}-pdf" aria-expanded="false" hidden>PDF daneben öffnen</button>
                {point}
              </div>
            </div>
            <div class="pdf-pane" id="{ref}-pdf" hidden></div>
          </div>
        </details>'''

    def text_field(self, label, value):
        if not value:
            return ''
        strings = list_of(value)
        content = unordered(escape(line) for line in strings) if isinstance(value, list) else f'<span class="long-text">{escape(value)}</span>'
        return field(label, content)

    def entries_html(self):
        entries = []
        for entry in [*self.modules.values(), *self.decisions.values()]:
            ref = entry['id']
            is_module = ref in self.modules
            back = [q['id'] for q in self.points.values() if ref in q['modules' if is_module else 'decisions']]
            cases = [case for case in self.comparisons.values() if case['module'] == ref]
            related = ' '.join(f'<a href="#{q}">{q}</a>' for q in back)
            if is_module:
                anchors = ' · '.join(escape(value) for value in list_of(entry['anchors']))
                body = f'<p class="compare-label">{anchors}</p><p>{escape(entry["status"])}</p>'
                origin = entry['origin']
                body += '<dl class="origin">' + field('Bezug zur Kommission', escape(origin['commission']))
                body += field('Eigene Ausgestaltung', escape(origin['contribution'])) + '</dl>'
                body += '<dl>'
                if entry.get('review'):
                    body += field('Offener Prüfhinweis', f'<p class="review-note">{escape(entry["review"])}</p>')
                body += field('Änderungstext', f'<p class="norm-text">{escape(entry["change"])}</p>')
                fields = [('reason','Begründung'), ('effective','Inkrafttreten'), ('followups','Folgeänderungen'), ('cost','Finanzielle Folgen'), ('risks','Offene Fragen und Risiken'), ('tests','Prüffälle'), ('choices','Varianten'), ('source','Quellenhinweise')]
            else:
                body = '<dl>' + self.text_field('Entscheidungsbedarf', entry['text'])
                fields = [('source','Quellenhinweise')]
            body += ''.join(self.text_field(label, entry.get(key)) for key, label in fields)
            body += (field('Verknüpfte Prüfpunkte', related) if related else '') + '</dl>'
            body += ''.join(self.comparison_html(case) for case in cases)
            entries.append(f'<details class="module-card"><summary><span class="code">{ref}</span> · {escape(entry["title"])}</summary><div class="module-info" id="{ref}">{body}</div></details>')
        entries.append(f'<details class="module-card"><summary>Gemeinsame Nummerierung und Inkrafttreten</summary><div class="module-info" id="integration"><p class="long-text">{escape(self.data["integration"])}</p></div></details>')
        return ''.join(entries)

    def recommendation_options(self):
        groups = []
        for start, end, label in TOPICS:
            choices = [(rec['id'], rec['id'] + ' · ' + rec['title']) for rec in self.recs.values() if start <= rec['number'] <= end]
            if choices:
                groups.append(f'<optgroup label="{escape(label)}">{options(choices)}</optgroup>')
        return ''.join(groups)

    def cost_panel(self):
        if not self.data.get('cost_examples_sha256'):
            return ''
        require(self.data['cost_examples_sha256'] == self.sources['draft_sha256'], 'Kostenmodelle gehören zu einer anderen Entwurfsfassung.')
        content = (ROOT / 'costs.html').read_text(encoding='utf-8')
        sources = {
            'DRAFT_ARM19': pdf_link(self.draft, 'Referentenentwurf, Art. 13', self.check_page('draft', 86)),
            'REPORT_ARM19': pdf_link(self.report, 'Kommissionsbericht, S. 48–49', self.check_page('report', 48)),
            'DRAFT_F01': pdf_link(self.draft, 'Referentenentwurf, § 77 Abs. 5', self.check_page('draft', 15)),
            'FACTSHEET_ARM19': pdf_link(self.sources['factsheet_url'], 'BMAS-Faktenpapier, S. 11', 10) if self.sources.get('factsheet_url') else '',
        }
        return re.sub(r'\{\{([A-Z0-9_]+)\}\}', lambda match: sources[match[1]], content)

    def finance_panel(self):
        data = self.data.get('finances')
        if not data:
            return '', ''
        require(data['draft_sha256'] == self.sources['draft_sha256'],
                'Finanzdaten gehören zu einer anderen Entwurfsfassung.')
        rows = data['series']
        keys = ('rateCurrent', 'rateDraft', 'capitalDraft', 'pensionCurrent', 'pensionDraft',
                'levelCurrent', 'levelDraft', 'federalDelta')
        years = [row['year'] for row in rows]
        year = data['scenario_year']
        require(len(rows) >= 2 and all(isinstance(y, int) for y in years)
                and years == sorted(set(years)) and year in years,
                'Finanzdaten brauchen geordnete Stützjahre und ein gültiges Szenariojahr.')
        require(all(isinstance(row[key], (int, float)) for row in rows for key in keys),
                'Ungültige Werte in den Finanztabellen.')

        def number(value):
            return f'{value:.1f}'.replace('.', ',')

        table = ''.join(
            f'<tr><th scope="row">{row["year"]}</th>'
            + ''.join(f'<td>{number(row[key])}</td>' for key in keys) + '</tr>'
            for row in rows
        )
        rows_by_year = {row['year']: row for row in rows}
        differences = data['spending_differences']
        financial_fields = {
            'pensions': 'GRV-Ausgaben',
            'contributions': 'GRV-Beiträge',
            'transfer': 'Bundesmittel an die GRV',
            'federal': 'Übrige Bundesausgaben netto',
            'regional': 'Länder und Kommunen netto',
        }
        module_rows = []
        for ref, module in self.modules.items():
            cells = ''.join(
                f'<td><input type="number" step="any" data-field="{key}" aria-label="{label}, {ref}, Millionen Euro"></td>'
                for key, label in financial_fields.items()
            )
            module_rows.append(f'<tr data-module="{ref}"><th scope="row"><a href="#{ref}">{ref} · {escape(module["title"])}</a></th>{cells}</tr>')
        values = {
            'YEAR_OPTIONS': ''.join(f'<option value="{y}"{" selected" if y == year else ""}>{y}</option>' for y in years),
            'FINANCE_ROWS': table,
            'SPENDING_FOREWORD': ' / '.join(number(rows_by_year[d['year']]['pensionDraft']) for d in differences),
            'SPENDING_JUSTIFICATION': ' / '.join(number(d['justification']) for d in differences),
            'SCENARIO_YEAR': str(year),
            'PACKAGE_ROWS': ''.join(module_rows),
            'DEFAULT_CASES': str(data['scenario_defaults']['cases']),
            'DEFAULT_MONTHLY': str(data['scenario_defaults']['extraMonthly']),
            'DEFAULT_BASIC': str(data['scenario_defaults']['basicSecurity']),
            'DEFAULT_BASE': str(data['scenario_defaults']['contributionBase']),
            'DEFAULT_SHARE': str(data['scenario_defaults']['federalShare']),
            'SOURCE_FOREWORD': pdf_link(self.draft, 'Vorblatt, S. 2', self.check_page('draft', 2)),
            'SOURCE_LONG_TERM': pdf_link(self.draft, 'Langfristige Projektion, S. 3', self.check_page('draft', 3)),
            'SOURCE_FEDERAL': pdf_link(self.draft, 'Bundesmittel, S. 4', self.check_page('draft', 4)),
            'SOURCE_CAPITAL': pdf_link(self.draft, 'Kapitalbeitrag, S. 23', self.check_page('draft', 23)),
            'SOURCE_JUSTIFICATION': pdf_link(self.draft, 'Begründung, S. 120–121', self.check_page('draft', 120)),
            'SOURCE_OTHER': pdf_link(self.draft, 'Begründung, S. 125–126', self.check_page('draft', 125)),
            'SOURCE_REPORT': pdf_link(self.report, 'Kommissionsbericht, S. 48–49', self.check_page('report', 48)),
        }
        template = (ROOT / 'finances.html').read_text(encoding='utf-8')
        html = re.sub(r'\{\{([A-Z_]+)\}\}', lambda match: values[match[1]], template)
        payload_rows = [{key: row[key] for key in ('year', *keys)} for row in rows]
        payload = json.dumps({'series': payload_rows, 'scenarioYear': year}, allow_nan=False)
        return html, f'<script type="application/json" id="finance-data">{payload}</script>'

    def render_pages(self, home_file='index.html', version_links=''):
        source_links = pdf_link(self.report, 'ASK-Abschlussbericht (PDF)') + pdf_link(self.draft, 'Referentenentwurf (PDF)')
        if self.sources.get('factsheet_url'):
            source_links += pdf_link(self.sources['factsheet_url'], 'BMAS-Faktenpapier (PDF)')
        if self.local:
            source_links += pdf_link('01_Kurzfassung.pdf', 'Kurzfassung (PDF)') + pdf_link('03_Formulierungshilfe.pdf', 'Formulierungshilfe (PDF)')
        counts = self.counts.most_common()
        costs = self.cost_panel()
        finance, finance_data = self.finance_panel()
        draft_location = self.sources.get('draft_location')
        imprint = os.environ.get('PAGES_IMPRESSUM', '').strip()
        imprint_address = '<br>'.join(escape(line) for line in imprint.splitlines())
        privacy = (SECTIONS / 'datenschutz.html').read_text(encoding='utf-8') if imprint else ''
        ai_notice = 'Die Analysen, Texte und Formulierungsvorschläge des Projekts wurden mit generativer KI erstellt und bearbeitet.'
        values = {
            'DATE': german_date(self.publication_date),
            'VERSION': escape(self.data['version']),
            'DRAFT_DATE': german_date(self.draft_time),
            'DRAFT_TIMESTAMP': escape(self.sources['draft_timestamp']),
            'DRAFT_HASH': self.sources['draft_sha256'],
            'LOCAL_DRAFT': self.draft if self.local else '',
            'REC_COUNT': str(len(self.recs)),
            'POINT_COUNT': str(len(self.points)),
            'EXAMPLES': self.examples_html(),
            'OVERVIEW_ROWS': self.overview_rows(),
            'BARS': ''.join(self.bar(label, count) for label, count in counts),
            'STATUS_OPTIONS': options((STATUS_IDS[label], label) for label, _ in counts),
            'REC_OPTIONS': self.recommendation_options(),
            'GROUPS': ''.join(self.group_html(rec) for rec in self.recs.values()),
            'PDF_PICKER': '' if self.local else '''
              <details class="document-picker" hidden><summary>Original-PDF daneben anzeigen</summary>
                <div><p>Wähle die verlinkte Entwurfsfassung als lokale Datei. Dein Browser prüft die Prüfsumme und öffnet die passende Seite neben dem Vorschlag.</p>
                <label for="source-pdf">Entwurfs-PDF auswählen</label>
                <input type="file" id="source-pdf" accept="application/pdf,.pdf">
                <p id="pdf-status" role="status"></p></div>
              </details>''',
            'DRAFT_LOCATION': f'<p class="section-intro">PDF-Bezugsfassung über {escape(draft_location)}.</p>' if draft_location else '',
            'MODULES': self.entries_html(),
            'SOURCE_LINKS': source_links,
            'GOVERNMENT_SOURCE': pdf_link(self.sources['government_package_url'], 'Antwort der Bundesregierung, S. 2', 2),
            'PROJECT_LINK': project_link(),
            'AI_NOTICE': ai_notice,
            'IMPRINT_LINK': '<a href="#impressum">Impressum</a>' if imprint else '',
            'IMPRINT': f'''
              <footer class="sources" id="impressum">
                <div class="wrap">
                  <nav class="legal-links" aria-label="Rechtliche Hinweise">
                    <a href="#impressum">Impressum</a>
                    <a href="#datenschutz">Datenschutz</a>
                  </nav>
                  <h2>Impressum</h2>
                  <address>{imprint_address}</address>
                  <h3>KI-Transparenz</h3>
                  <p>{ai_notice} Amtliche Quellen sind als solche verlinkt.</p>
                  {privacy}
                </div>
              </footer>''' if imprint else '',
            'REVIEW_SUMMARY': f'<p class="review-summary">{escape(self.data["review_summary"])}</p>' if self.data.get('review_summary') else '',
            'VERSIONS': version_links,
            'METHOD': '''<p>Die Ansicht konzentriert sich auf Anforderungen mit Bezug zu einer Regelung, gesetzlichen Berichtspflicht oder konkreten gesetzlichen Alternative. Die Status stammen aus der Umsetzungsmatrix des Bürgerbeitrags. Das Gesamturteil bezieht sich auf die jeweilige Empfehlung in der vollständigen Matrix.</p>
                <p>Prüfpunkt und Änderungstext sind dort verknüpft, wo das Modul die konkrete Anforderung aufgreift. Ein Modul kann mehrere Prüfpunkte betreffen oder nur einen Teil eines Prüfpunkts abdecken. Offene Entscheidungen haben eigene Verweise. Die Verteilung zeigt die Anzahl der angezeigten Prüfpunkte je Status.</p>''',
            'LEGEND': ''.join(f'<dt>{escape(label)}</dt><dd>{escape(note)}</dd>' for label, note in self.data['status_legend'].items()),
        }
        def render(text):
            return re.sub(r'\{\{([A-Z_]+)\}\}', lambda match: values[match[1]], text)

        sections = {
            home_file: ('Einführung', 'einfuehrung.html', None),
            'pruefmatrix.html': ('Prüfmatrix', 'pruefmatrix.html', 'pruefmatrix.js'),
            'finanzen.html': ('Finanzen', None, None),
            'formulierungen.html': ('Formulierungen', 'formulierungen.html', 'formulierungen.js'),
            'quellen.html': ('Quellen', 'quellen.html', None),
        }
        if not (finance or costs):
            del sections['finanzen.html']
        pages = {}
        for file, (label, section, script) in sections.items():
            navigation = ''.join(
                f'<a href="{link}"{current}>{name}</a>'
                for link, (name, _, _) in sections.items()
                for current in [' aria-current="page"' if file == link else '']
            )
            content = render((SECTIONS / section).read_text(encoding='utf-8')) if section else finance + costs
            page_script = (SECTIONS / script).read_text(encoding='utf-8') if script else ''
            if file == 'finanzen.html':
                scripts = (
                    *(('finance_model.js', 'finance_view.js') if finance else ()),
                    *(('cost_model.js', 'cost_view.js') if costs else ()),
                )
                page_script = '\n'.join((ROOT / name).read_text(encoding='utf-8') for name in scripts)
            values.update(
                PAGE_TITLE=f'{label} · Rentenpaket im Abgleich',
                HOME_URL=home_file,
                NAVIGATION=navigation,
                CONTENT=content,
                PAGE_SCRIPT=page_script,
                FINANCE_DATA=finance_data if file == 'finanzen.html' else '',
                LEGACY_ROUTES='{{LEGACY_ROUTES}}',
            )
            pages[file] = render(TEMPLATE)

        anchors = {file: Markup(html).ids for file, html in pages.items()}
        routes = {ref: f'{file}#{ref}' for file, ids in anchors.items() for ref in ids}
        routes['gesetzesvergleich'] = 'formulierungen.html#formulierungen'
        for file, html in pages.items():
            pages[file] = re.sub(
                r'\bhref="#([^"]+)"',
                lambda match: f'href="{routes[match[1]]}"' if match[1] not in anchors[file] and match[1] in routes else match[0],
                html,
            ).replace(
                '{{LEGACY_ROUTES}}',
                json.dumps({ref: target for ref, target in routes.items() if ref not in anchors[file]}, sort_keys=True)
                if file == home_file else '{}',
            )
        return pages


class Markup(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.ids = set()
        self.anchors = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if ref := attrs.get('id'):
            require(ref not in self.ids, f'Doppelte HTML-ID: {ref}')
            self.ids.add(ref)
        if tag == 'a' and 'href' in attrs:
            self.anchors.append(attrs['href'])


def verify_pages(pages, base, public):
    markup_by_page = {file: Markup(html) for file, html in pages.items()}
    for file, html in pages.items():
        markup = markup_by_page[file]
        for link in markup.anchors:
            parts = urlsplit(link)
            if parts.scheme in {'https', 'mailto'}:
                continue
            require(not parts.scheme and not parts.netloc, f'Ungültiger Link in {file}: {link}')
            if not parts.path:
                require(parts.fragment in markup.ids, f'Fehlender Anker in {file}: {link}')
            else:
                target = (file.parent / unquote(parts.path)).resolve()
                require(target in pages or (not public and target.is_file()), f'Fehlendes Linkziel in {file}: {link}')
                require(not public or target.suffix == '.html', f'Nicht freigegebener Dateityp im Build: {link}')
                if parts.fragment and target in markup_by_page:
                    require(unquote(parts.fragment) in markup_by_page[target].ids, f'Fehlender Anker in {file}: {link}')
        require(file.is_relative_to(base), f'Build-Pfad außerhalb des Ausgabeordners: {file}')


def assemble():
    editions = [Edition(path) for path in sorted((ROOT / 'data').glob('*.json'))]
    require(editions, 'Keine Entwurfsfassungen in data/')
    out = ROOT / 'dist'
    pages = {}
    latest = editions[-1]
    for active, path in [(latest, out / 'index.html'), *((edition, out / 'versionen' / edition.release / 'index.html') for edition in editions)]:
        prefix = '' if path == out / 'index.html' else '../../'
        title = '<p class="version-note"><strong>Geprüfte Entwurfsfassungen</strong></p>'
        links = []
        for edition in reversed(editions):
            label = escape(edition.sources['draft_timestamp'])
            if edition is active and path != out / 'index.html':
                links.append(f'<span aria-current="page">{label}</span>')
            else:
                links.append(f'<a href="{prefix}versionen/{edition.release}/index.html">{label}</a>')
        versions = title + unordered(links, 'version-list')
        if active is not latest:
            versions += f'<p><a href="{prefix}index.html">Zur aktuellen Fassung</a></p>'
        pages.update({path.parent / name: html for name, html in active.render_pages(version_links=versions).items()})
    verify_pages(pages, out, public=True)
    return pages, latest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--local', action='store_true', help='zusätzlich die HTML-Ansicht im entpackten Paket aktualisieren')
    args = parser.parse_args()
    pages, latest = assemble()
    if args.local:
        package = ROOT.parent
        latest.use_local_files(package)
        local_pages = {package / name: html for name, html in latest.render_pages(home_file='Pruefpunkte.html').items()}
        verify_pages(local_pages, package, public=False)
        pages.update(local_pages)
    for path, html in pages.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(html, encoding='utf-8')
    print(f'{len(pages)} HTML-Dateien gebaut und geprüft, aktuelle Fassung {latest.release}: {len(latest.points)} Prüfpunkte')


if __name__ == '__main__':
    main()
