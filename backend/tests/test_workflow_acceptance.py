"""Local workflow acceptance using synthetic CSV/Excel and disposable databases."""
from __future__ import annotations

import copy
import io
from pathlib import Path
import tempfile
import time
import unittest

from workbench import create_app
from tests import test_workbench_api as api_fixtures
from tests import test_excel_import as excel_fixtures


class WorkflowAcceptanceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = str(Path(self.tmp.name) / "acceptance.sqlite3")
        self.app = self.make_app()
        self.client = self.app.test_client()

    def make_app(self):
        app = create_app({"TESTING": True, "PROJECT_DATABASE": self.path})
        self.addCleanup(app.extensions["workbench"]["executor"].shutdown, wait=True)
        return app

    def upload(self, content=api_fixtures.CSV):
        result = self.client.post("/api/datasets", data={"file": (io.BytesIO(content), "acceptance.csv")})
        self.assertEqual(result.status_code, 201, result.json)
        return result.json

    def payload(self, data):
        return api_fixtures.WorkbenchAPITests.payload(self, data, clusters=1, population=8, iterations=2)

    def wait(self, identifier):
        for _ in range(500):
            result = self.client.get(f"/api/runs/{identifier}")
            self.assertEqual(result.status_code, 200, result.json)
            if result.json["status"] not in {"queued", "running"}:
                return result.json
            time.sleep(0.01)
        self.fail("Synthetic trial did not complete")

    def assert_validation_does_not_create_trial(self, data, payload, expected=200):
        result = self.client.post(f"/api/datasets/{data['id']}/validate", json=payload)
        self.assertEqual(result.status_code, expected, result.json)
        with self.app.extensions["projects"].connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM trials").fetchone()[0], 0)
        self.assertEqual(self.app.extensions["workbench"]["jobs"], {})
        return result

    def test_csv_preparation_validation_run_export_and_restart(self):
        content = api_fixtures.CSV.replace(b"p2,1,X,B,note", b"p2,1,,B,")
        data = self.upload(content)
        payload = self.payload(data)
        for a in payload["attributes"]:
            if a["name"] == "region": a["policy"] = "Explicit state"
        original = copy.deepcopy(data)
        validation = self.assert_validation_does_not_create_trial(data, payload)
        self.assertGreater(validation.json["original_deviation"], 0)
        self.assertEqual(validation.json["records"], 6)
        self.assertNotIn("unused", validation.json["released_columns"])
        self.assertEqual(self.app.extensions["workbench"]["datasets"][data["id"]]["data"], original)
        accepted = self.client.post(f"/api/datasets/{data['id']}/runs", json=payload)
        self.assertEqual(accepted.status_code, 202, accepted.json)
        run = self.wait(accepted.json["id"])
        self.assertEqual(run["status"], "completed", run)
        self.assertEqual(run["report"]["original_deviation"], validation.json["original_deviation"])
        final = self.client.post(f"/api/runs/{run['id']}/finalize", json={"acknowledged": True}).json
        artifact = f"/api/artifacts/{final['artifact_id']}/anonymized.csv"
        released = self.client.get(artifact)
        self.assertEqual(released.status_code, 200)
        self.assertEqual(len(released.data.decode().splitlines()), 7)
        self.assertEqual(released.data.decode().splitlines()[0], "age,region,diagnosis")
        self.assertIn("explicit_missing_state", [a["action"] for a in run["report"]["preparation"]])
        self.assertTrue(run["report"]["validation"]["sensitive_values_preserved_after_preparation"])
        self.assertEqual(self.client.delete(f"/api/datasets/{data['id']}?keep_artifacts=1").status_code, 204)
        self.assertEqual(self.client.get(artifact).status_code, 200)
        project_id = accepted.json["project_id"]
        exported = self.client.get(f"/api/projects/{project_id}/trials/export.json").json
        self.assertEqual(exported["trials"][0]["report"], run["report"])
        cookie = self.client.get_cookie("anonworkbench_session")
        self.app.extensions["workbench"]["executor"].shutdown(wait=True)
        restarted = self.make_app().test_client()
        restarted.set_cookie("anonworkbench_session", cookie.value)
        restored = restarted.get(f"/api/runs/{run['id']}").json
        self.assertEqual(restored["report"], run["report"])
        self.assertFalse(restored["csv_available"])
        self.assertEqual(restarted.post(f"/api/runs/{run['id']}/finalize", json={"acknowledged": True}).status_code, 409)

    def test_python_rejects_unsupported_numeric_missing_state_without_running(self):
        data = self.upload(api_fixtures.CSV.replace(b"p2,1,X", b"p2,,X"))
        payload = self.payload(data)
        payload["attributes"][1]["policy"] = "Explicit state"
        self.assert_validation_does_not_create_trial(data, payload, 400)
        self.assertEqual(self.app.extensions["workbench"]["datasets"][data["id"]]["data"]["rows"][1]["age"], "")

    def test_zero_deviation_and_excluded_only_roles_are_not_ready(self):
        data = self.upload(b"age,diagnosis\n1,A\n1,B\n1,A\n1,B\n")
        payload = self.payload(data)
        result = self.assert_validation_does_not_create_trial(data, payload, 400)
        self.assertIn("deviation", result.json["error"])
        data = self.upload()
        payload = self.payload(data)
        for a in payload["attributes"]:
            if a["role"] == "Quasi-identifier": a["policy"] = "Exclude column"
        self.assert_validation_does_not_create_trial(data, payload, 400)

    def test_excel_preview_import_validate_and_small_real_trial(self):
        inspected = self.client.post("/api/workbooks", data={"file": (io.BytesIO(excel_fixtures.sample_xlsx()), "acceptance.xlsx")})
        self.assertEqual(inspected.status_code, 201, inspected.json)
        path = f"/api/workbooks/{inspected.json['id']}"
        preview = self.client.post(path + "/preview", json={"worksheet": "Research table", "header_row": 2})
        self.assertEqual(preview.status_code, 200, preview.json)
        imported = self.client.post(path + "/import", json={"preview_id": preview.json["preview_id"], "acknowledged": True})
        self.assertEqual(imported.status_code, 201, imported.json)
        data = imported.json
        payload = self.payload(data)
        self.assert_validation_does_not_create_trial(data, payload)
        accepted = self.client.post(f"/api/datasets/{data['id']}/runs", json=payload)
        self.assertEqual(accepted.status_code, 202, accepted.json)
        run = self.wait(accepted.json["id"])
        self.assertEqual(run["status"], "completed", run)
        self.assertEqual(run["report"]["source_import"]["worksheet"], "Research table")
        self.assertEqual(run["report"]["source_import"]["header_row"], 2)


if __name__ == "__main__":
    unittest.main()
