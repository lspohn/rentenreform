# Rentenpaket im Abgleich

[**Website öffnen**](https://renten-reformpaket.de/) · [Prüfmatrix](https://renten-reformpaket.de/pruefmatrix.html) · [Befund oder Korrektur melden](https://github.com/lspohn/rentenreform/issues/new)

Die Bundesregierung hatte angekündigt, die Empfehlungen der Alterssicherungskommission als Gesamtpaket umzusetzen. Dieses unabhängige Projekt macht überprüfbar, welche Empfehlungen der erste Referentenentwurf übernimmt, wo er abweicht und welche Punkte offenbleiben. [Antwort der Bundesregierung, BT-Drs. 21/7990, S. 2](https://dserver.bundestag.de/btd/21/079/2107990.pdf#page=2)

**Geprüfter Stand** ist der BMAS-Referentenentwurf vom 27. November 2026, 09:03 Uhr. Die Website zeigt 111 gesetzlich relevante Prüfpunkte aus 28 der insgesamt 33 Kommissionsempfehlungen. Die Prüfkarten führen zu den Fundstellen. Die Formulierungshilfe erklärt den Bezug zur Kommission und kennzeichnet die eigenen Vorschläge. Die Texte wurden mit generativer KI erarbeitet. Die fachjuristische Freigabe der Formulierungsvorschläge steht aus. [Quellen und Fassungen](https://renten-reformpaket.de/quellen.html)

Die eigenen Texte, kuratierten Daten und der Code sind als Gemeingut freigegeben. [Lizenz CC0 1.0](LICENSE)

## Mitwirken

- **Einen Befund korrigieren.** Öffne ein [Issue](https://github.com/lspohn/rentenreform/issues/new) mit der ASK-ID oder dem Direktlink, der Fundstelle und einer kurzen Erklärung.
- **Eine Regelung oder Rechnung ergänzen.** Gib den konkreten Änderungsvorschlag oder Rechenweg an. Nenne die Quelle und kennzeichne eigene Annahmen und offene Entscheidungen.
- **Eine Änderung am Repository beitragen.** Die Entwurfsdaten stehen in [`data/`](data/), die Seitenvorlagen in [`seiten/`](seiten/) und der Build in [`build.py`](build.py). Änderungen kannst du per Pull Request einreichen.

## Lokal bauen

Python 3.9 oder neuer genügt.

```sh
python3 build.py
```

Die öffentliche Vorschau beginnt in `dist/index.html`. Die gebauten, datierten Ansichten liegen unter `dist/versionen/`. Im entpackten Originalpaket aktualisiert `python3 build.py --local` zusätzlich `../Pruefpunkte.html` und die zugehörigen Unterseiten. Dazu sucht der Build die zur Prüfsumme passenden PDFs in `../Quellen/` und verwendet, falls vorhanden, geprüfte lokale Textauszüge aus `.local/<Entwurfsstand>.json`.

## GitHub Pages einrichten

1. Lege ein GitHub-Repository mit `main` als Hauptbranch an. Übernimm den Inhalt dieses Ordners als Repository-Wurzel einschließlich `.github/` und `.gitignore`. Die Build-Datei, Vorlage und Daten liegen gemeinsam im Repository.
2. Wähle unter **Settings → Pages → Build and deployment** als Quelle **GitHub Actions**.
3. Starte den Workflow im Tab **Actions** oder pushe eine Änderung nach `main`. Die URL steht anschließend unter **Settings → Pages** und im Deployment-Job. Bei einem Repository namens `rentenreform` ergibt sich standardmäßig `https://<github-konto>.github.io/rentenreform/`.

Der [Workflow](.github/workflows/pages.yml) baut und prüft die statische Website auf Pull Requests nach `main`. Nach einem Merge veröffentlicht er `dist/` auf GitHub Pages. Dieser Build enthält HTML und verlinkt die Original-PDFs. Private Korrespondenz und lokale PDF-Auszüge sind außerhalb des Build-Artefakts. [GitHub-Dokumentation zu Pages-Workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

Die freigegebene Anbieterkennzeichnung wird als mehrzeiliger Text in der Repository-Variable `PAGES_IMPRESSUM` hinterlegt. Der Build zeigt sie unter „Impressum“ an. Mit gesetzter Variable kann der Workflow veröffentlichen. Dieselbe Umgebungsvariable kann beim lokalen Build gesetzt werden.

Eine eigene .de-Domain kann auf dieselbe Website zeigen. Nach der Registrierung in GitHub verifizieren, unter **Settings → Pages → Custom domain** eintragen, die erforderlichen DNS-Einträge beim Anbieter setzen und HTTPS aktivieren. [Eigene Domain für GitHub Pages](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site)

## Neue Fassung des Referentenentwurfs

1. Lege eine neue JSON-Datei in `data/` mit dem Bearbeitungsstand als Dateiname an, beispielsweise `JJJJ-MM-TT-HHMM.json`. Trage Quellenlink, Seitenzahl, PDF-SHA-256 und Veröffentlichungsdatum ein. Die vollständige Prüfmatrix bleibt die redaktionelle Ausgangsbasis für die Auswahl der gesetzlichen Punkte.
2. Prüfe die betroffenen Punkte, behalte die ASK-IDs bei und aktualisiere Status, Fundstellen, Änderungstexte und offene Entscheidungen. Ein Punkt mit einer konkreten Formulierung verweist über `modules` auf die Modul-ID. In `decisions` stehen die IDs offener Entscheidungen. Die Zuordnungen auf Empfehlungsebene sind optionaler Kontext. Jedes Modul hält in `origin` fest, worauf es sich im Kommissionsbericht stützt und welche Ausgestaltung der Bürgerbeitrag ergänzt.
3. Prüfe bei jeder Vergleichsstelle die Norm, die Seite und den Änderungstext gegen die neue Fassung. Trage danach deren SHA-256 unter `comparison_review_sha256` ein. Weggefallene Vergleichsstellen können aus der neuen Fassung entfernt werden. Frühere Fassungen bleiben in den datierten Verzeichnissen zugänglich.
4. Öffne einen Pull Request. Der Build prüft unter anderem Fassungs-ID, Prüfsummenformat, Übereinstimmung des Vergleichsstands, Seitenbereiche und Verweise. Ein Merge baut den aktuellen Stand und die datierten Fassungen neu.

Für den tatsächlichen Versionswechsel braucht es eine fachliche Freigabe der Fundstellen und Vorschläge. CI übernimmt die technischen Prüfungen und Veröffentlichung. Die Browseransicht verwendet die PDF-Prüfsumme auch beim Öffnen einer vom Leser ausgewählten Originaldatei. Das Öffnen hängt vom PDF-Viewer des Browsers ab. Der Link zur Originalseite bleibt verfügbar.

### Finanzübersicht

Die Diagramme verwenden die veröffentlichten Modellwerte aus dem Vorblatt des Referentenentwurfs, S. 2–4, und die Beitragsschritte der Kapitalrente aus dem vorgesehenen § 323 Abs. 2 SGB VI. Die Kapitalbeitragsreihe wird als Summe zur Umlage nur bei gleicher Bemessungsgrundlage gezeigt. Die abweichenden Ausgabenwerte für 2028 und 2029 aus der Begründung bleiben am Chart dokumentiert.

Das statische Szenario für 2031 verbindet die Mehr-Bruttorenten aus F-01 und einen **veränderbaren** Ansatz für ARM19. Die Eingabewerte sind kein Schätzer für Betroffenenzahl oder Beitragsbasis. Das Szenario verteilt den jährlichen Mehrbedarf auf Beiträge und Bundesmittel. Die ausgewiesenen erfassten Bundesposten umfassen die Differenz der Bundesmittel an die RV laut RefE und die zwei im Szenario berücksichtigten Bundeszahlungen. Die zusätzlichen Leistungen werden einmal gezählt. Der Bundestransfer verschiebt ihre Finanzierung. Für eine vollständige Kostenschätzung sind eine konsistente GRV-Projektion und eine Transfer-Mikrosimulation erforderlich.

Die Finanztabellen und das Bezugsjahr stehen im Block `finances` der Entwurfsdaten. Der Build verlangt die dazu passende PDF-Prüfsumme. `node --test test_finance_model.js` prüft Rechenweg und Einheiten.

Das Paketszenario summiert eingegebene Jahresdifferenzen gegenüber dem Referentenentwurf pro Formulierungsvorschlag. Offene Eingaben bleiben sichtbar. Bundesmittel an die Rentenversicherung verschieben die Finanzierung zwischen den beiden Haushalten. Die Finanzseite erläutert die Annahmen, Datengrundlagen und Grenzen in der ausklappbaren Methodik.

### Kosten in Modellfällen

Die beiden Rechenbeispiele vergleichen die Grundsicherung mit dem Rentenfreibetrag aus ARM19 und die Bruttorente mit den Abschlägen aus F-01. Bei der Jahresrechnung stehen Bedarf, Rentenbeginn und die eingegebene Zahl gleichartiger Fälle über zwölf Monate fest. Für eine Hochrechnung auf alle Betroffenen wären gemeinsame Daten zu Bedarf, Renten, Anspruch, Inanspruchnahme und Verhalten erforderlich. Der Betrag von 500 Mio. € aus dem ASK-Bericht dient als Quellenbenchmark für dessen 20-Prozent-Variante im damaligen Leistungsbestand.

`node --test test_cost_model.js` prüft die Rechenregeln. Beim Wechsel des Referentenentwurfs die Modellannahmen und Fundstellen prüfen und danach `cost_examples_sha256` aktualisieren.

### Textvergleiche in den Formulierungen

Vier Formulierungsmodule enthalten jeweils einen aufklappbaren Textvergleich. Die lokale Ansicht markiert die Änderungen am Wortlaut und kann das mitgelieferte Original daneben einblenden. Im Pages-Build werden längere Originalpassagen durch Kurzbeschreibungen mit Fundstellen ersetzt. Der Originalentwurf lässt sich über eine lokal ausgewählte Datei daneben öffnen.

Für eine vollständige konsolidierte Bürgerfassung müssen die Änderungsbefehle als geprüfte Einfügungen, Ersetzungen und Streichungen am strukturierten Entwurf erfasst werden. Artikelnummern, Folgeänderungen und Inkrafttreten brauchen dabei eigene Prüfungen. Die HTML-Änderungsansicht und eine PDF-Lesefassung könnten aus derselben strukturierten Quelle erzeugt werden.

## Lizenz und Quellen

Eigene Projekttexte, kuratierte Daten und eigener Code stehen unter [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/deed.de). Die Erklärung in [LICENSE](LICENSE) erfasst Rechte, die die Projektverantwortlichen selbst freigeben können. Sie enthält für den Fall eines unwirksamen Rechteverzichts eine Auffanglizenz.

Originalquellen sind an der jeweiligen Fundstelle verlinkt. Für den Referentenentwurf und den Kommissionsbericht richtet sich eine Übernahme nach ihrem eigenen Rechtsstatus. § 5 Abs. 1 UrhG erfasst unter anderem Gesetze und Verordnungen. Bei sonstigen amtlichen Werken setzt Abs. 2 eine Veröffentlichung im amtlichen Interesse zur allgemeinen Kenntnisnahme voraus. Dafür gelten Änderungsverbot und Quellenangabe entsprechend. Bei Zitaten richten sich Zweck und Umfang nach § 51 UrhG und die Quellenangabe nach § 63 UrhG. [Urheberrechtsgesetz](https://www.gesetze-im-internet.de/urhg/BJNR012730965.html)

Beim Pages-Build wird der Link zum Projekt-Quellcode aus dem GitHub-Repository des Workflows erzeugt.
