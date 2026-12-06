"""Unit tests for pipeline/top_terms.py. Run: python3 pipeline/test_top_terms.py"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import top_terms as tt  # noqa: E402

ZH = set("的了是不")


class Tokens(unittest.TestCase):
    def test_short_words_dropped(self):
        self.assertEqual(tt.tokens("AI is on the rise", ZH), {"the", "rise"})

    def test_case_and_width_folded(self):
        self.assertEqual(tt.tokens("ＣｈａｔＧＰＴ ChatGPT", ZH), {"chatgpt"})

    def test_combining_marks_stay_in_the_word(self):
        self.assertEqual(tt.tokens("हिन्दी भाषा", ZH), {"हिन्दी", "भाषा"})

    def test_japanese_keeps_kanji_and_katakana_runs(self):
        self.assertEqual(tt.tokens("生成AIのイラストが話題です", ZH), {"生成", "イラスト", "話題"})

    def test_chinese_pairs_without_function_characters(self):
        self.assertEqual(tt.tokens("大模型的发展", ZH), {"大模", "模型", "发展"})

    def test_korean_two_syllable_words_kept(self):
        self.assertEqual(tt.tokens("기업 데이터", ZH), {"기업", "데이터"})


class Ranking(unittest.TestCase):
    def test_stopwords_dropped_keep_list_wins(self):
        posts = [{"x": "the jobs and work", "ti": ""}] * 2 + [{"x": "other words here", "ti": ""}] * 8
        out = tt.top_terms(posts, stop={"the", "and", "work"}, keep={"work"}, zh_function=ZH)
        self.assertEqual([t for t, _ in out][:2], ["jobs", "work"])

    def test_terms_in_more_than_35_percent_of_posts_dropped(self):
        posts = [{"x": "common rare", "ti": ""}] * 2 + [{"x": "common", "ti": ""}] * 4 + [{"x": "other", "ti": ""}] * 2
        self.assertEqual(tt.top_terms(posts, set(), set(), ZH), [["other", 2], ["rare", 2]])


if __name__ == "__main__":
    unittest.main(verbosity=2)
