"""Input-boundary regressions using synthetic data and disposable SQLite only."""
from __future__ import annotations

import copy
from concurrent.futures import ThreadPoolExecutor
import io
from pathlib import Path
import tempfile
import unittest

from workbench import create_app
from workbench.service import ensure_numeric_precision, prepare, read_csv
from tests import test_workbench_api as api_fixtures
from tests import test_excel_import as excel_fixtures


class PrecisionTests(unittest.TestCase):
    def payload(self, data):
        attrs = [{**a, "role": "Sensitive" if a["name"] == "sa" else "Quasi-identifier"} for a in data["attributes"]]
        return {"attributes": attrs, "schema_confirmed": True,
                "parameters": {"k": 2, "clusters": 1, "lambda": .5, "population": 4, "iterations": 1, "seed": 7}}

    def test_collapsing_large_integers_fail_before_conversion(self):
        data = read_csv(b"big,other,sa\n9007199254740992,0,A\n9007199254740993,1,B\n", "synthetic.csv")
        before = copy.deepcopy(data)
        self.assertEqual(data["attributes"][0]["distinct"], 2)
        with self.assertRaisesRegex(ValueError, "big.*loses precision.*row 2"):
            prepare(data, self.payload(data))
        self.assertEqual(data, before)

    def test_exact_large_integers_and_ordinary_decimals_remain_supported(self):
        for value in ("9007199254740992", "1152921504606846976", "1152921504606846976.0", "0.1", "-0.1", "1.25", ".125", "1e-20", "001", "1.000", "-0"):
            with self.subTest(value=value): ensure_numeric_precision([value], "value")

    def test_high_precision_decimals_underflow_and_rounded_integrals_are_rejected(self):
        for value in ("9007199254740993", "9007199254740993.0", "0.10000000000000001", "1.0000000000000001", "0.1234567890123456789", "1e-400", "1e23", "-9007199254740993"):
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, "loses precision"):
                ensure_numeric_precision([value], "value")

    def test_missing_rows_do_not_shift_error_location_and_median_cannot_hide_loss(self):
        data = read_csv(b"big,other,sa\n,0,A\n9007199254740993,1,B\n", "synthetic.csv")
        payload = self.payload(data)
        payload["attributes"][0]["policy"] = "Median imputation"
        with self.assertRaisesRegex(ValueError, "row 2"):
            prepare(data, payload)
        self.assertEqual(data["rows"][0]["big"], "")

    def test_categorical_and_excluded_representations_are_not_blocked(self):
        data = read_csv(b"big,other,sa\n9007199254740992,0,A\n9007199254740993,1,B\n", "synthetic.csv")
        categorical = self.payload(data)
        categorical["attributes"][0]["type"] = "Categorical"
        model, _, _, _ = prepare(data, categorical)
        self.assertEqual(model.data["big"].nunique(), 2)
        excluded = self.payload(data)
        excluded["attributes"][0]["policy"] = "Exclude column"
        model, _, _, _ = prepare(data, excluded)
        self.assertNotIn("big", model.data)

    def test_safe_preparation_keeps_original_decimal_values_and_unchanged_deviation(self):
        data = read_csv(b"value,sa\n0.1,A\n0.2,B\n", "synthetic.csv")
        model, _, _, _ = prepare(data, self.payload(data))
        self.assertEqual(model.data["value"].tolist(), [.1, .2])
        self.assertAlmostEqual(model.original_deviation, .005)


class ImportAndPrecisionAPITests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.app = create_app({"TESTING": True, "PROJECT_DATABASE": str(Path(self.tmp.name) / "projects.sqlite3")})
        self.addCleanup(self.app.extensions["workbench"]["executor"].shutdown, wait=True)
        self.client = self.app.test_client()

    def upload(self, client=None, content=api_fixtures.CSV, filename="synthetic.csv"):
        result = (client or self.client).post("/api/datasets", data={"file": (io.BytesIO(content), filename)})
        self.assertEqual(result.status_code, 201, result.json)
        return result.json

    def backup(self, data):
        attrs = [{k: a[k] for k in ("name", "type", "role", "policy")} for a in data["attributes"]]
        draft = {"attributes": attrs, "parameters": {"k": 2, "clusters": 1, "lambda": .5, "population": 4, "iterations": 1, "seed": 7}, "schema_confirmed": False, "page": "Attributes"}
        project = self.client.post("/api/projects", json={"dataset_id": data["id"], "draft": draft}).json
        return copy.deepcopy({"format_version": 2, "source": project["source"], "draft": project["draft"]}), project

    def test_repeated_backup_import_reuses_id_revision_and_existing_history(self):
        data = self.upload()
        backup, project = self.backup(data)
        payload = api_fixtures.WorkbenchAPITests.payload(self, data, clusters=1, population=4, iterations=1)
        accepted = self.client.post(f"/api/datasets/{data['id']}/runs", json={**payload, "project_id": project["id"]})
        self.assertEqual(accepted.status_code, 202, accepted.json)
        self.app.extensions["workbench"]["executor"].shutdown(wait=True)
        self.assertEqual(self.client.get(f"/api/runs/{accepted.json['id']}").json["status"], "completed")
        for _ in range(4):
            response = self.client.post("/api/projects/import", json={"dataset_id": data["id"], "backup": backup})
            self.assertEqual(response.status_code, 200, response.json)
            self.assertTrue(response.json["import_reused"])
            self.assertEqual(response.json["id"], project["id"])
            self.assertEqual(response.json["revision"], project["revision"])
        self.assertEqual(len(self.client.get("/api/projects").json["projects"]), 1)
        self.assertEqual(self.client.get(f"/api/projects/{project['id']}").json, project)
        self.assertEqual(self.client.get(f"/api/projects/{project['id']}/trials").json["total_count"], 1)

    def test_filename_and_navigation_do_not_create_duplicates(self):
        data = self.upload()
        backup, project = self.backup(data)
        renamed = self.upload(filename="renamed.csv")
        backup["draft"]["page"] = "Analysis"
        result = self.client.post("/api/projects/import", json={"dataset_id": renamed["id"], "backup": backup})
        self.assertEqual(result.status_code, 200, result.json)
        self.assertEqual(result.json["id"], project["id"])
        self.assertEqual(result.json["draft"]["page"], project["draft"]["page"])

    def test_different_settings_stay_separate_and_never_overwrite_existing_project(self):
        data = self.upload()
        backup, original = self.backup(data)
        backup["draft"]["parameters"]["seed"] = 99
        result = self.client.post("/api/projects/import", json={"dataset_id": data["id"], "backup": backup})
        self.assertEqual(result.status_code, 201, result.json)
        self.assertFalse(result.json["import_reused"])
        self.assertNotEqual(result.json["id"], original["id"])
        self.assertEqual(self.client.get(f"/api/projects/{original['id']}").json, original)
        retry = self.client.post("/api/projects/import", json={"dataset_id": data["id"], "backup": backup})
        self.assertEqual(retry.status_code, 200)
        self.assertEqual(retry.json["id"], result.json["id"])

    def test_matching_is_browser_owner_scoped(self):
        data = self.upload()
        backup, original = self.backup(data)
        other = self.app.test_client()
        uploaded = self.upload(other)
        result = other.post("/api/projects/import", json={"dataset_id": uploaded["id"], "backup": backup})
        self.assertEqual(result.status_code, 201, result.json)
        self.assertNotEqual(result.json["id"], original["id"])

    def test_concurrent_imports_make_one_project_without_extra_schema(self):
        data = self.upload()
        backup, _ = self.backup(data)
        with self.client.session_transaction() as session: owner = session["owner"]
        backup["draft"]["parameters"]["seed"] = 9876
        store = self.app.extensions["projects"]
        with ThreadPoolExecutor(max_workers=2) as executor:
            results = list(executor.map(lambda _: store.import_configuration(owner, backup["source"], backup["draft"]), range(2)))
        self.assertEqual(results[0][0]["id"], results[1][0]["id"])
        self.assertEqual(sorted(r[1] for r in results), [False, True])

    def test_preview_remains_available_but_validation_and_run_stop_precision_loss(self):
        content = b"big,other,sa\n9007199254740992,0,A\n9007199254740993,1,B\n"
        data = self.upload(content=content)
        self.assertEqual(data["rows"][1]["big"], "9007199254740993")
        payload = PrecisionTests().payload(data)
        for route in ("validate", "runs"):
            response = self.client.post(f"/api/datasets/{data['id']}/{route}", json=payload)
            self.assertEqual(response.status_code, 400, response.json)
            self.assertIn("loses precision", response.json["error"])
        with self.app.extensions["projects"].connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM trials").fetchone()[0], 0)
        self.assertEqual(self.client.get("/api/health").json["import_revision"], 3)

    def test_excel_text_precision_is_preserved_for_preview_then_checked_at_run(self):
        content = excel_fixtures.sample_xlsx([["p1", "9007199254740992", "X", "A", "note"], ["p2", "9007199254740993", "Y", "B", "note"]])
        inspected = self.client.post("/api/workbooks", data={"file": (io.BytesIO(content), "synthetic.xlsx")}).json
        path = f"/api/workbooks/{inspected['id']}"
        preview = self.client.post(path + "/preview", json={"worksheet": "Research table", "header_row": 2})
        self.assertEqual(preview.status_code, 200, preview.json)
        self.assertEqual(preview.json["rows"][1]["age"], "9007199254740993")
        imported = self.client.post(path + "/import", json={"preview_id": preview.json["preview_id"], "acknowledged": True}).json
        payload = excel_fixtures.payload(imported)
        payload["parameters"]["clusters"] = 1
        result = self.client.post(f"/api/datasets/{imported['id']}/validate", json=payload)
        self.assertEqual(result.status_code, 400, result.json)
        self.assertIn("loses precision", result.json["error"])


if __name__ == "__main__":
    unittest.main()
