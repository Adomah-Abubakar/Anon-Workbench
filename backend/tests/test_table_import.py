"""Flexible import regression tests; scientific validation stays separate."""
import io
import unittest
from unittest.mock import patch

from workbench import create_app
from workbench.service import read_csv
from workbench.tables import assemble_table


class TableImportTests(unittest.TestCase):
    def test_duplicate_and_blank_names_never_overwrite_columns(self):
        headers, rows, mapping, notes = assemble_table(["a", "a", "a__2", "", "Column_4"], [["1", "2", "3", "4", "5"]])
        self.assertEqual(headers, ["a", "a__3", "a__2", "Column_4__2", "Column_4"])
        self.assertEqual(list(rows[0].values()), ["1", "2", "3", "4", "5"])
        self.assertTrue(notes)
        self.assertEqual(mapping[1]["original"], "a")

    def test_uneven_rows_preserve_extra_values_and_pad_missing(self):
        data = read_csv(b"a,b\n1,2,3\n4\n", "ragged.csv", delimiter=",")
        self.assertEqual(data["rows"], [{"a": "1", "b": "2", "Column_3": "3"}, {"a": "4", "b": "", "Column_3": ""}])

    def test_common_encodings_separators_quotes_and_unicode(self):
        for encoding in ["utf-8-sig", "utf-16", "utf-16-le", "utf-16-be", "cp1252", "latin-1"]:
            for delimiter in [",", ";", "\t", "|"]:
                with self.subTest(encoding=encoding, delimiter=delimiter):
                    text = f'name{delimiter}age\n"José"{delimiter}0\n"Ana"{delimiter}2\n'
                    data = read_csv(text.encode(encoding), "sample.csv")
                    self.assertEqual(data["rows"][0], {"name": "José", "age": "0"})
        data = read_csv('name,comment\n"A","comma, and\nnewline"\n'.encode(), "quoted.csv")
        self.assertEqual(data["rows"][0]["comment"], "comma, and\nnewline")

    def test_header_selection_and_headerless_data(self):
        data = read_csv(b"0,A\n1,B\n", "headerless.csv", header_row=0)
        self.assertEqual(data["rows"], [{"Column_1": "0", "Column_2": "A"}, {"Column_1": "1", "Column_2": "B"}])
        data = read_csv(b"Title\nage,sa\n0,A\n1,B\n", "title.csv", header_row=2, delimiter=",")
        self.assertEqual(list(data["rows"][0]), ["age", "sa"])
        self.assertEqual(len(read_csv(b"age,sa\n", "empty-table.csv")["rows"]), 0)

    def test_native_width_and_memory_budget_not_old_200_column_cap(self):
        text = ",".join(f"field_{i}" for i in range(250)) + "\n" + ",".join("0" for _ in range(250))
        data = read_csv(text.encode(), "wide.csv")
        self.assertEqual(len(data["attributes"]), 250)
        self.assertEqual(len(read_csv(b"age,sa\n" + b"0,A\n" * 6000, "tall.csv")["rows"]), 6000)
        with patch("workbench.service.MAX_CELLS", 2), self.assertRaisesRegex(ValueError, "memory budget"):
            read_csv(b"a,b\n1,2\n3,4\n", "budget.csv")

    def test_invalid_options_and_unreadable_csv_remain_actionable(self):
        for options in [{"header_row": -1}, {"header_row": True}, {"encoding": "unknown"}, {"delimiter": "invalid"}, {"encoding": "utf-16"}]:
            with self.subTest(options=options), self.assertRaises(ValueError):
                read_csv(b"a,b\n1,2\n", "sample.csv", **options)
        with self.assertRaises(ValueError):
            read_csv(b'a,b\n"unclosed,2', "broken.csv")

    def test_csv_api_accepts_explicit_import_choices(self):
        app = create_app({"TESTING": True})
        try:
            response = app.test_client().post("/api/datasets", data={"file": (io.BytesIO("José;0\nAna;1\n".encode("cp1252")), "data.csv"),
                "encoding": "cp1252", "delimiter": ";", "header_row": "0"})
            self.assertEqual(response.status_code, 201, response.json)
            self.assertEqual(response.json["rows"][0], {"Column_1": "José", "Column_2": "0"})
            self.assertEqual(response.json["source_import"]["encoding"], "cp1252")
        finally:
            app.extensions["workbench"]["executor"].shutdown(wait=True)
