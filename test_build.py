from html import unescape
import re
import unittest
from unittest.mock import patch

from build import ROOT, assemble, marked_diff


class MarkedDiffTests(unittest.TestCase):
    def test_keeps_word_when_its_punctuation_changes(self):
        before = 'Sie bleiben nicht versicherungspflichtig.'
        after = 'Sie bleiben nicht versicherungspflichtig, solange die Tätigkeit fortbesteht.'
        diff = marked_diff(before, after)

        self.assertNotRegex(diff, r'<(?:del|ins)>[^<]*versicherungspflichtig')
        self.assertEqual(self.accept_changes(diff), after)

    def test_keeps_the_new_text_spacing_and_punctuation(self):
        before = 'Alt: A & B.  '
        after = 'Neu: A & C, dazu D.\n'
        self.assertEqual(self.accept_changes(marked_diff(before, after)), after)

    @staticmethod
    def accept_changes(diff):
        without_deletions = re.sub(r'<del>.*?</del>', '', diff, flags=re.S)
        return unescape(re.sub(r'</?ins>', '', without_deletions))


class DetailLinkTests(unittest.TestCase):
    def test_home_preserves_legacy_card_and_finance_fragments(self):
        pages, _ = assemble()
        intro = pages[ROOT / 'dist' / 'index.html']
        self.assertIn('"ASK-19.03": "pruefmatrix.html#ASK-19.03"', intro)
        self.assertIn('"ergaenzungsrechnung": "finanzen.html#ergaenzungsrechnung"', intro)
        self.assertNotIn('id="catalog-panel"', intro)

    def test_table_links_target_the_collapsible_card_content(self):
        pages, edition = assemble()
        html = pages[ROOT / 'dist' / 'pruefmatrix.html']
        for ref in edition.points:
            with self.subTest(point=ref):
                self.assertIn(f'class="table-detail outline-button" href="#{ref}"', html)
                self.assertRegex(
                    html,
                    rf'</summary>\s*<div class="point-body" id="{re.escape(ref)}">',
                )


class ImprintTests(unittest.TestCase):
    @patch.dict('os.environ', {'PAGES_IMPRESSUM': 'Beispiel & Partner\nMusterstraße 12'})
    def test_imprint_is_linked_and_escaped_in_each_public_page(self):
        pages, _ = assemble()
        for path, html in pages.items():
            with self.subTest(page=path):
                self.assertIn('href="#impressum">Impressum</a>', html)
                self.assertIn('<address>Beispiel &amp; Partner<br>Musterstraße 12</address>', html)
                self.assertIn('href="#datenschutz">Datenschutz</a>', html)
                self.assertIn('id="datenschutz" aria-labelledby="privacy-title"', html)


if __name__ == '__main__':
    unittest.main()
