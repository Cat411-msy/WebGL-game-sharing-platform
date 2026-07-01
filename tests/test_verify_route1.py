import sys
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))

from output_text import decode_utf8


class VerifyRoute1EncodingTest(unittest.TestCase):
    def test_decodes_node_utf8_output_independently_of_windows_code_page(self):
        self.assertEqual(decode_utf8('处理完成'.encode('utf-8')), '处理完成')

    def test_preserves_diagnostics_when_output_contains_an_invalid_byte(self):
        self.assertEqual(decode_utf8(b'error:\xff'), 'error:�')


if __name__ == '__main__':
    unittest.main()
