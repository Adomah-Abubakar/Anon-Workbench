"""Synthetic Excel adapter/API regression tests. No research or patient data."""
from __future__ import annotations

import copy
import hashlib
import io
import time
import unittest
from datetime import datetime
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from unittest.mock import patch

from openpyxl import Workbook

from workbench import create_app
from workbench.excel import inspect_excel, read_excel
from workbench.service import execute, prepare, read_csv


def cached_result(content, coordinate, value, error=False):
    """Set a known synthetic cached result; this helper does not calculate Excel."""
    output = io.BytesIO()
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    with ZipFile(io.BytesIO(content)) as original, ZipFile(output, "w") as modified:
        for item in original.infolist():
            blob = original.read(item)
            if item.filename == "xl/worksheets/sheet2.xml":
                root = ET.fromstring(blob)
                cell = next(c for c in root.iter(ns + "c") if c.get("r") == coordinate)
                result = cell.find(ns + "v")
                if result is None: result = ET.SubElement(cell, ns + "v")
                if error:
                    cell.set("t", "e")
                    result.text = value
                elif isinstance(value, bool):
                    cell.set("t", "b")
                    result.text = "1" if value else "0"
                elif isinstance(value, str):
                    cell.set("t", "str")
                    result.text = value
                else:
                    result.text = str(value)
                blob = ET.tostring(root)
            modified.writestr(item, blob)
    return output.getvalue()


def sample_xlsx(rows=None):
    book = Workbook()
    cover = book.active
    cover.title = "Read me"
    cover.append(["Synthetic fixture, not patient data"])
    sheet = book.create_sheet("Research table")
    sheet.append(["Research table title"])
    sheet.append(["person", "age", "region", "diagnosis", "unused"])
    for row in rows if rows is not None else [
        ["0001", 0, "X", "A", "note"], ["0002", 1, "X", "B", "note"],
        ["0003", 10, "Y", "A", "note"], ["0004", 11, "Y", "B", "note"],
        ["0005", 20, "X", "A", "note"], ["0006", 21, "X", "B", "note"],
    ]:
        sheet.append(row)
    hidden = book.create_sheet("Hidden sheet")
    hidden.sheet_state = "hidden"
    hidden.append(["value"])
    hidden.append([1])
    output = io.BytesIO()
    book.save(output)
    book.close()
    return output.getvalue()


def payload(data):
    attrs = copy.deepcopy(data["attributes"])
    for attribute in attrs:
        attribute["role"] = {"person": "Identifier", "age": "Quasi-identifier", "region": "Quasi-identifier", "diagnosis": "Sensitive"}.get(attribute["name"], "Other")
    return {"attributes": attrs, "schema_confirmed": True,
            "parameters": {"k": 2, "clusters": 2, "lambda": 0.5, "population": 20, "iterations": 10, "seed": 7}}


class ExcelReaderTests(unittest.TestCase):
    def test_inspect_select_header_and_profile(self):
        content = sample_xlsx()
        info = inspect_excel(content, "sample.XLSX")
        self.assertEqual([s["name"] for s in info["sheets"]], ["Read me", "Research table", "Hidden sheet"])
        self.assertTrue(info["sheets"][-1]["hidden"])
        data = read_excel(content, "sample.XLSX", "Research table", 2)
        self.assertEqual(len(data["rows"]), 6)
        self.assertEqual(data["rows"][0]["person"], "0001")
        self.assertEqual(data["rows"][0]["age"], "0")
        self.assertEqual(data["checksum"], hashlib.sha256(content).hexdigest())
        self.assertEqual(data["source_import"]["header_row"], 2)
        self.assertTrue(all(a["role"] == "Other" for a in data["attributes"]))

    def test_blank_cells_zero_boolean_date_and_text(self):
        content = sample_xlsx([["0001", 0, None, True, datetime(2025, 1, 2, 3, 4, 5)],
                               ["0002", None, " NA ", False, ""]])
        data = read_excel(content, "sample.xlsx", "Research table", 2)
        self.assertEqual(data["rows"][0], {"person": "0001", "age": "0", "region": "", "diagnosis": "True", "unused": "2025-01-02T03:04:05"})
        self.assertEqual(data["rows"][1]["region"], " NA ")
        self.assertEqual(data["attributes"][1]["missing"], 1)
        self.assertEqual(data["attributes"][1]["policy"], "Unresolved")
        self.assertEqual(data["attributes"][4]["type"], "Categorical")

    def test_formulas_and_errors_are_inspectable_not_executed(self):
        for value, kind in [("=2+2", "formula_unavailable"), ("#DIV/0!", "cell_error")]:
            with self.subTest(value=value):
                data = read_excel(sample_xlsx([["0001", value, "X", "A", "note"]]), "sample.xlsx", "Research table", 2)
                self.assertEqual(data["rows"][0]["age"], "")
                annotation = data["cell_annotations"][0]
                self.assertEqual(annotation["kind"], kind)
                self.assertEqual(annotation["display"], value)
                self.assertEqual(annotation["coordinate"], "B3")

    def test_cached_formula_result_preserves_zero(self):
        for result in [0, 4, False, ""]:
            data = read_excel(cached_result(sample_xlsx([["0001", "=2+2", "X", "A", "note"]]), "B3", result), "sample.xlsx", "Research table", 2)
            self.assertEqual(data["rows"][0]["age"], str(result))
            self.assertEqual(data["cell_annotations"][0]["kind"], "formula_cached")
            self.assertEqual(data["attributes"][1]["missing"], int(result == ""))

    def test_error_formula_results_are_not_mislabeled_as_missing_cache(self):
        data = read_excel(cached_result(sample_xlsx([["0001", "=1/0", "X", "A", "note"]]), "B3", "#DIV/0!", error=True), "sample.xlsx", "Research table", 2)
        self.assertEqual(data["cell_annotations"][0]["kind"], "cell_error")
        self.assertEqual(data["cell_annotations"][0]["display"], "#DIV/0!")
        self.assertEqual(data["cell_annotations"][0]["formula"], "=1/0")
        self.assertEqual(data["rows"][0]["age"], "")

    def test_ignored_formula_columns_do_not_block_trials(self):
        content = sample_xlsx([["0001", 0, "X", "A", "=1+1"], ["0002", 1, "X", "B", "#DIV/0!"],
                               ["0003", 10, "Y", "A", "=2+2"], ["0004", 11, "Y", "B", "note"]])
        data = read_excel(content, "sample.xlsx", "Research table", 2)
        model, _, audit, _ = prepare(data, payload(data))
        self.assertEqual(list(model.data.columns), ["age", "region", "diagnosis"])
        selected = payload(data)
        selected["attributes"][-1]["role"] = "Sensitive"
        with self.assertRaisesRegex(ValueError, "Resolve missing"):
            prepare(data, selected)
        selected["attributes"][-1]["policy"] = "Explicit state"
        model, _, audit, _ = prepare(data, selected)
        self.assertIn("unavailable_import_values", [a["action"] for a in audit])
        self.assertNotIn("=1+1", set(model.data["unused"]))

    def test_invalid_selection_and_headers(self):
        content = sample_xlsx()
        for sheet, row in [("missing", 2), ("Research table", -1), ("Research table", True), ("Research table", 1.5), ("Research table", 101), ("Hidden sheet", 4)]:
            with self.subTest(sheet=sheet, row=row), self.assertRaises(ValueError):
                read_excel(content, "sample.xlsx", sheet, row)
        book = Workbook()
        book.active.append(["a", " a "])
        book.active.append([1, 2])
        buffer = io.BytesIO()
        book.save(buffer)
        data = read_excel(buffer.getvalue(), "duplicate.xlsx", "Sheet", 1)
        self.assertEqual([a["name"] for a in data["attributes"]], ["a", "a__2"])
        self.assertEqual(list(data["rows"][0].values()), ["1", "2"])
        self.assertEqual(data["source_import"]["columns"][1]["original"], " a ")
        self.assertEqual(len(read_excel(content, "sample.xlsx", "Research table", 0)["rows"]), 8)

    def test_corrupt_mislabeled_unsupported_and_size_limits(self):
        for content, filename in [(b"not excel", "bad.xlsx"), (b"not excel", "bad.xls"), (sample_xlsx(), "bad.xls"), (sample_xlsx(), "bad.xlsb"), (b"", "bad.xlsx")]:
            with self.subTest(filename=filename), self.assertRaises(ValueError):
                inspect_excel(content, filename)
        with patch("workbench.excel.MAX_BYTES", 10), self.assertRaises(ValueError):
            inspect_excel(sample_xlsx(), "large.xlsx")
        with patch("workbench.excel.MAX_EXPANDED_BYTES", 10), self.assertRaisesRegex(ValueError, "expands"):
            inspect_excel(sample_xlsx(), "large.xlsx")
        with patch("workbench.excel.MAX_ROWS", 2), self.assertRaisesRegex(ValueError, "bounds"):
            read_excel(sample_xlsx(), "large.xlsx", "Research table", 2)
        with patch("workbench.excel.MAX_COLUMNS", 2), self.assertRaisesRegex(ValueError, "bounds"):
            read_excel(sample_xlsx(), "large.xlsx", "Research table", 2)
        with patch("workbench.excel.MAX_CELLS", 2), self.assertRaisesRegex(ValueError, "memory budget"):
            read_excel(sample_xlsx(), "large.xlsx", "Research table", 2)
        self.assertEqual(inspect_excel(sample_xlsx(), "sample.xlsm")["format"], "xlsm")

    def test_excel_and_equivalent_csv_have_identical_scientific_results(self):
        excel = read_excel(sample_xlsx(), "same.xlsx", "Research table", 2)
        csv_data = read_csv(b"person,age,region,diagnosis,unused\n0001,0,X,A,note\n0002,1,X,B,note\n0003,10,Y,A,note\n0004,11,Y,B,note\n0005,20,X,A,note\n0006,21,X,B,note\n", "same.csv")
        self.assertEqual(excel["rows"], csv_data["rows"])
        self.assertEqual(excel["attributes"], csv_data["attributes"])
        excel["id"], csv_data["id"] = "excel", "csv"
        report, output = execute(excel, payload(excel), lambda *args: None)
        csv_report, csv_output = execute(csv_data, payload(csv_data), lambda *args: None)
        for key in ("metrics", "privacy", "baseline_privacy", "original_deviation", "anonymized_deviation", "implementation_sha256"):
            self.assertEqual(report[key], csv_report[key], key)
        self.assertEqual(output, csv_output)
        self.assertEqual(report["source_import"]["worksheet"], "Research table")

    def test_real_legacy_xls_fixture(self):
        content = (Path(__file__).parent / "fixtures" / "workbench.xls").read_bytes()
        info = inspect_excel(content, "workbench.xls")
        data = read_excel(content, "workbench.xls", "Research table", 2)
        self.assertEqual(data["rows"], read_excel(sample_xlsx(), "sample.xlsx", "Research table", 2)["rows"])
        self.assertTrue(any("saved results" in note for note in info["notes"]))


class ExcelAPITests(unittest.TestCase):
    def setUp(self):
        self.app = create_app({"TESTING": True, "SECRET_KEY": "synthetic-test-key"})
        self.client = self.app.test_client()

    def tearDown(self):
        self.app.extensions["workbench"]["executor"].shutdown(wait=True)

    def upload(self):
        response = self.client.post("/api/workbooks", data={"file": (io.BytesIO(sample_xlsx()), "sample.xlsx")})
        self.assertEqual(response.status_code, 201, response.json)
        return response.json["id"]

    def test_preview_acknowledgement_import_and_real_run(self):
        identifier = self.upload()
        self.assertEqual(len(self.app.extensions["workbench"]["datasets"]), 0)
        self.assertEqual(self.client.post(f"/api/workbooks/{identifier}/import", json={"acknowledged": True}).status_code, 400)
        preview = self.client.post(f"/api/workbooks/{identifier}/preview", json={"worksheet": "Research table", "header_row": 2})
        self.assertEqual(preview.status_code, 200, preview.json)
        self.assertEqual(preview.json["records"], 6)
        self.assertEqual(len(self.app.extensions["workbench"]["datasets"]), 0)
        selection = {"preview_id": preview.json["preview_id"], "acknowledged": False}
        self.assertEqual(self.client.post(f"/api/workbooks/{identifier}/import", json=selection).status_code, 400)
        selection["acknowledged"] = True
        data = self.client.post(f"/api/workbooks/{identifier}/import", json=selection)
        self.assertEqual(data.status_code, 201, data.json)
        self.assertNotIn(identifier, self.app.extensions["workbench"]["workbooks"])
        run = self.client.post(f"/api/datasets/{data.json['id']}/runs", json=payload(data.json))
        self.assertEqual(run.status_code, 202, run.json)
        for _ in range(500):
            status = self.client.get(f"/api/runs/{run.json['id']}").json
            if status["status"] in {"completed", "failed"}: break
            time.sleep(0.01)
        self.assertEqual(status["status"], "completed", status)
        self.assertEqual(status["report"]["source_import"]["worksheet"], "Research table")

    def test_isolation_delete_expiry_and_health(self):
        identifier = self.upload()
        other = self.app.test_client()
        path = f"/api/workbooks/{identifier}"
        self.assertEqual(other.delete(path).status_code, 404)
        self.assertEqual(other.post(path + "/preview", json={}).status_code, 404)
        self.assertEqual(other.post(path + "/import", json={}).status_code, 404)
        self.app.extensions["workbench"]["workbooks"][identifier]["last_access"] -= 12 * 3600 + 1
        self.assertEqual(self.client.delete(path).status_code, 404)
        identifier = self.upload()
        self.assertEqual(self.client.delete(f"/api/workbooks/{identifier}").status_code, 204)
        self.assertEqual(self.client.get("/api/health").json["input_formats"], ["csv", "xlsx", "xls", "xlsm"])

    def test_invalid_new_selection_invalidates_old_preview(self):
        identifier = self.upload()
        path = f"/api/workbooks/{identifier}"
        preview = self.client.post(path + "/preview", json={"worksheet": "Research table", "header_row": 2}).json
        self.assertEqual(self.client.post(path + "/preview", json={"worksheet": "Research table", "header_row": -1}).status_code, 400)
        self.assertEqual(self.client.post(path + "/import", json={"preview_id": preview["preview_id"], "acknowledged": True}).status_code, 400)

    def test_upload_capacity_and_invalid_requests(self):
        self.assertEqual(self.client.post("/api/workbooks").status_code, 400)
        for _ in range(8): self.upload()
        response = self.client.post("/api/workbooks", data={"file": (io.BytesIO(sample_xlsx()), "sample.xlsx")})
        self.assertEqual(response.status_code, 409)

    def test_original_fr2_formula_case_previews_and_imports(self):
        book = Workbook()
        book.active.append(["age", "diagnosis", *[f"unused_{i}" for i in range(3, 251)]])
        for age, diagnosis in [(0, "A"), (1, "B")]:
            row = [age, diagnosis, *["note"] * 248]
            row[173] = "=2+2"
            book.active.append(row)
        content = io.BytesIO()
        book.save(content)
        response = self.client.post("/api/workbooks", data={"file": (io.BytesIO(content.getvalue()), "wide.xlsx")})
        self.assertEqual(response.status_code, 201, response.json)
        path = f"/api/workbooks/{response.json['id']}"
        preview = self.client.post(path + "/preview", json={"worksheet": "Sheet", "header_row": 1})
        self.assertEqual(preview.status_code, 200, preview.json)
        self.assertEqual(preview.json["cell_annotations"][0]["coordinate"], "FR2")
        self.assertEqual(preview.json["annotation_summary"]["unavailable"], 2)
        imported = self.client.post(path + "/import", json={"preview_id": preview.json["preview_id"], "acknowledged": True})
        self.assertEqual(imported.status_code, 201, imported.json)
        self.assertEqual(len(imported.json["attributes"]), 250)
        parameters = payload(imported.json)
        parameters["parameters"]["clusters"] = 1
        valid = self.client.post(f"/api/datasets/{imported.json['id']}/validate", json=parameters)
        self.assertEqual(valid.status_code, 200, valid.json)


if __name__ == "__main__":
    unittest.main()
