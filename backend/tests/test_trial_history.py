"""Lifecycle acceptance checks use synthetic records and isolated SQLite files."""
from __future__ import annotations

import copy
import csv
import io
from pathlib import Path
import sqlite3
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from workbench import create_app
from workbench.projects import ProjectStore, source_identity
from workbench.service import execute
from workbench.trials import comparison_key
from tests import test_workbench_api as fixtures

CSV = fixtures.CSV


class TrialHistoryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = str(Path(self.tmp.name) / "projects.sqlite3")
        self.app = self.make_app()
        self.client = self.app.test_client()

    def make_app(self):
        app = create_app({"TESTING": True, "PROJECT_DATABASE": self.path})
        self.addCleanup(app.extensions["workbench"]["executor"].shutdown, wait=True)
        return app

    def upload(self, content=CSV):
        result = self.client.post("/api/datasets", data={"file": (io.BytesIO(content), "research.csv")})
        self.assertEqual(result.status_code, 201, result.json)
        return result.json

    def payload(self, data, **parameters):
        return fixtures.WorkbenchAPITests.payload(self, data, population=8, iterations=2, clusters=1, **parameters)

    def start(self, data, payload=None):
        result = self.client.post(f"/api/datasets/{data['id']}/runs", json=payload or self.payload(data))
        self.assertEqual(result.status_code, 202, result.json)
        return result.json

    def wait(self, identifier):
        for _ in range(500):
            result = self.client.get(f"/api/runs/{identifier}")
            self.assertEqual(result.status_code, 200, result.json)
            if result.json["status"] not in {"queued", "running"}:
                return result.json
            time.sleep(0.01)
        self.fail("Synthetic trial did not finish")

    def completed(self):
        data = self.upload()
        submitted = self.start(data)
        run = self.wait(submitted["id"])
        self.assertEqual(run["status"], "completed", run)
        return data, submitted, run

    def test_upgrade_preserves_existing_configuration_and_cookie_key(self):
        # A pre-history DB contains only ProjectStore's tables.
        old_path = str(Path(self.tmp.name) / "old.sqlite3")
        old = ProjectStore(old_path)
        source = {"name": "old.csv", "checksum": "a" * 64, "records": 2, "source_import": {}}
        draft = {"attributes": [], "parameters": {}, "schema_confirmed": False, "page": "Dataset"}
        project = old.create("legacy-owner", source, draft)
        app = create_app({"TESTING": True, "PROJECT_DATABASE": old_path})
        self.addCleanup(app.extensions["workbench"]["executor"].shutdown, wait=True)
        self.assertEqual(app.extensions["projects"].secret, old.secret)
        self.assertEqual(app.extensions["projects"].get("legacy-owner", project["id"]), project)
        self.assertEqual(app.extensions["trials"].list("legacy-owner", project["id"])["total_count"], 0)

    def test_ten_hour_old_upload_survives_and_heartbeat_renews_inactivity(self):
        data = self.upload()
        record = self.app.extensions["workbench"]["datasets"][data["id"]]
        record.update(created=time.time() - 10 * 3600, last_access=time.time() - 10 * 3600)
        self.client.get("/api/health")
        self.assertIn(data["id"], self.app.extensions["workbench"]["datasets"])
        response = self.client.post("/api/workspace/heartbeat", json={"dataset_id": data["id"]})
        self.assertTrue(response.json["dataset_available"])
        self.assertGreater(response.json["upload_expires_at"], time.time() + 11 * 3600)
        record["last_access"] -= 12 * 3600 + 1
        response = self.client.post("/api/workspace/heartbeat", json={"dataset_id": data["id"]})
        self.assertFalse(response.json["dataset_available"])

    def test_long_running_completion_survives_source_expiry_and_csv_has_own_clock(self):
        entered, release = threading.Event(), threading.Event()
        data = self.upload()
        def delayed(*args):
            entered.set()
            if not release.wait(5):
                raise RuntimeError("Test worker was not released")
            return execute(*args)
        with patch("workbench.api.execute", side_effect=delayed):
            submitted = self.start(data)
            try:
                self.assertTrue(entered.wait(3))
                self.app.extensions["workbench"]["datasets"][data["id"]]["last_access"] -= 13 * 3600
                self.assertEqual(self.client.get(f"/api/runs/{submitted['id']}").json["status"], "running")
                self.assertIn(data["id"], self.app.extensions["workbench"]["datasets"])
            finally:
                release.set()
            run = self.wait(submitted["id"])
        self.assertEqual(run["status"], "completed", run)
        # Completion may happen between before_request cleanup and GET's view;
        # the next request must expire source without erasing the report/CSV.
        self.client.get("/api/health")
        self.assertNotIn(data["id"], self.app.extensions["workbench"]["datasets"])
        self.assertTrue(run["csv_available"])
        self.assertGreater(run["csv_expires_at"], time.time() + 11 * 3600)
        result = self.client.post(f"/api/runs/{run['id']}/finalize", json={"acknowledged": True})
        self.assertEqual(result.status_code, 200, result.json)
        self.assertEqual(self.client.get(f"/api/artifacts/{result.json['artifact_id']}/anonymized.csv").status_code, 200)

    def test_artifact_expiry_keeps_completed_report_and_history(self):
        _, submitted, run = self.completed()
        final = self.client.post(f"/api/runs/{run['id']}/finalize", json={"acknowledged": True}).json
        self.app.extensions["workbench"]["jobs"][run["id"]]["finished"] -= 13 * 3600
        retained = self.client.get(f"/api/runs/{run['id']}")
        self.assertEqual(retained.json["report"], run["report"])
        self.assertFalse(retained.json["csv_available"])
        self.assertEqual(self.client.get(f"/api/artifacts/{final['artifact_id']}/anonymized.csv").status_code, 404)
        self.assertEqual(self.client.post(f"/api/runs/{run['id']}/finalize", json={"acknowledged": True}).status_code, 409)
        listing = self.client.get(f"/api/projects/{submitted['project_id']}/trials").json
        self.assertEqual(listing["total_count"], 1)
        self.assertGreater(listing["storage_bytes"], 0)
        self.assertNotIn("report", listing["trials"][0])

    def test_settings_persist_and_are_separate_between_browser_sessions(self):
        self.assertEqual(self.client.get("/api/workspace/settings").json, {"idle_hours": 12, "artifact_hours": 12})
        values = {"idle_hours": 18, "artifact_hours": 24}
        self.assertEqual(self.client.put("/api/workspace/settings", json=values).json, values)
        other = self.app.test_client()
        self.assertEqual(other.get("/api/workspace/settings").json["idle_hours"], 12)
        cookie = self.client.get_cookie("anonworkbench_session")
        restarted = self.make_app().test_client()
        restarted.set_cookie("anonworkbench_session", cookie.value)
        self.assertEqual(restarted.get("/api/workspace/settings").json, values)
        for value in (0, -1, True, 8761, "12"):
            self.assertEqual(restarted.put("/api/workspace/settings", json={**values, "idle_hours": value}).status_code, 400)

    def test_restart_preserves_all_outcomes_and_interrupts_only_unfinished_work(self):
        data, submitted, completed = self.completed()
        with patch("workbench.api.execute", side_effect=RuntimeError("No feasible particle found.")):
            failed = self.wait(self.start(data)["id"])
        self.assertEqual(failed["status"], "failed")
        # Simulate rows left by a dead backend; no old worker remains running.
        with self.client.session_transaction() as session:
            owner = session["owner"]
        store = self.app.extensions["trials"]
        for identifier in ("left-queued", "left-running"):
            store.create(owner, identifier, submitted["project_id"], data["id"], source_identity(data), completed["configuration"])
        store.start(owner, "left-running")
        self.app.extensions["workbench"]["executor"].shutdown(wait=True)
        cookie = self.client.get_cookie("anonworkbench_session")
        restarted_app = self.make_app()
        client = restarted_app.test_client()
        client.set_cookie("anonworkbench_session", cookie.value)
        for identifier in (completed["id"], failed["id"], "left-queued", "left-running"):
            result = client.get(f"/api/runs/{identifier}").json
            expected = "completed" if identifier == completed["id"] else "failed" if identifier == failed["id"] else "interrupted"
            self.assertEqual(result["status"], expected)
            self.assertFalse(result["csv_available"])
        self.assertEqual(client.get(f"/api/runs/{completed['id']}").json["report"], completed["report"])
        self.assertEqual(restarted_app.extensions["workbench"]["jobs"], {})
        self.assertEqual(restarted_app.extensions["workbench"]["datasets"], {})

    def test_trial_configuration_is_frozen_when_project_draft_changes(self):
        data, submitted, run = self.completed()
        path = f"/api/projects/{submitted['project_id']}"
        project = self.client.get(path).json
        project["draft"]["parameters"]["seed"] = 1234
        project["draft"]["attributes"][1]["role"] = "Other"
        self.assertEqual(self.client.put(path, json={"revision": project["revision"], "draft": project["draft"]}).status_code, 200)
        retained = self.client.get(f"/api/runs/{run['id']}").json
        self.assertEqual(retained["configuration"], run["configuration"])
        self.assertEqual(retained["report"]["configuration"], run["configuration"])
        self.assertNotEqual(retained["parameters"]["seed"], 1234)

    def test_archive_export_delete_all_statuses_and_monotonic_trial_numbers(self):
        data, submitted, run = self.completed()
        with patch("workbench.api.execute", side_effect=RuntimeError("No feasible particle found.")):
            failed = self.wait(self.start(data)["id"])
        base = f"/api/projects/{submitted['project_id']}/trials"
        self.assertEqual(self.client.put(f"/api/runs/{run['id']}/archive", json={"archived": True}).status_code, 204)
        self.assertEqual(len(self.client.get(base).json["trials"]), 1)
        self.assertEqual(len(self.client.get(base + "?include_archived=1").json["trials"]), 2)
        exported = self.client.get(base + "/export.json").json
        self.assertEqual(len(exported["trials"]), 2)
        self.assertEqual({t["status"] for t in exported["trials"]}, {"completed", "failed"})
        self.assertFalse(exported["contains_dataset_records"])
        self.assertFalse(exported["optimizer_checkpoint"])
        rows = list(csv.DictReader(io.StringIO(self.client.get(base + "/export.csv").data.decode())))
        self.assertEqual(len(rows), 2)
        self.assertEqual({r["seed"] for r in rows}, {"7"})
        self.assertEqual(rows[1]["information_loss"], "")
        self.assertEqual(self.client.delete(f"/api/runs/{failed['id']}").status_code, 204)
        self.assertEqual(self.client.get(f"/api/runs/{failed['id']}").status_code, 404)
        third = self.wait(self.start(data)["id"])
        self.assertEqual(third["number"], 3)
        self.assertEqual(self.client.delete(f"/api/projects/{submitted['project_id']}").status_code, 204)
        self.assertEqual(self.client.get(f"/api/runs/{third['id']}").status_code, 404)
        with sqlite3.connect(self.path) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM trials").fetchone()[0], 0)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM trial_counters").fetchone()[0], 0)

    def test_history_is_owner_scoped(self):
        _, submitted, run = self.completed()
        other = self.app.test_client()
        base = f"/api/projects/{submitted['project_id']}/trials"
        for path in (base, base + "/export.json", base + "/export.csv", f"/api/runs/{run['id']}"):
            self.assertEqual(other.get(path).status_code, 404)
        self.assertEqual(other.delete(f"/api/runs/{run['id']}").status_code, 404)
        self.assertEqual(other.put(f"/api/runs/{run['id']}/archive", json={"archived": True}).status_code, 404)

    def test_active_trial_cannot_be_deleted_or_archived(self):
        with patch.object(self.app.extensions["workbench"]["executor"], "submit"):
            submitted = self.start(self.upload())
        self.assertEqual(self.client.delete(f"/api/runs/{submitted['id']}").status_code, 409)
        self.assertEqual(self.client.put(f"/api/runs/{submitted['id']}/archive", json={"archived": True}).status_code, 409)
        self.assertEqual(self.client.delete(f"/api/projects/{submitted['project_id']}").status_code, 409)

    def test_only_summaries_not_records_csv_formulas_or_preparation_values_are_saved(self):
        private = CSV.replace(b"p1,", b"PRIVATE_PATIENT_SENTINEL,").replace(b",A,", b",PRIVATE_DIAGNOSIS_SENTINEL,")
        data = self.upload(private)
        submitted = self.start(data)
        run = self.wait(submitted["id"])
        self.assertEqual(run["status"], "completed", run)
        polluted = copy.deepcopy(run["report"])
        polluted.update(rows=data["rows"], csv="PRIVATE_CSV_SENTINEL", cell_annotations=[{"formula": "PRIVATE_FORMULA_SENTINEL"}])
        polluted["preparation"].append({"column": "age", "action": "median_imputation", "value": "PRIVATE_PREPARATION_SENTINEL", "cells": 1})
        with self.client.session_transaction() as session:
            owner = session["owner"]
        self.app.extensions["trials"].finish(owner, run["id"], report=polluted)
        raw = Path(self.path).read_bytes()
        for sentinel in (b"PRIVATE_PATIENT_SENTINEL", b"PRIVATE_DIAGNOSIS_SENTINEL", b"PRIVATE_CSV_SENTINEL", b"PRIVATE_FORMULA_SENTINEL", b"PRIVATE_PREPARATION_SENTINEL"):
            self.assertNotIn(sentinel, raw)
        exported = self.client.get(f"/api/projects/{submitted['project_id']}/trials/export.json").data
        self.assertNotIn(b'"rows"', exported)
        self.assertNotIn(b'"cell_annotations"', exported)

    def test_source_reupload_compares_by_content_and_classification_not_upload_id(self):
        data, submitted, run = self.completed()
        same = self.upload()
        self.assertNotEqual(same["id"], data["id"])
        restore = self.client.post(f"/api/projects/{submitted['project_id']}/restore", json={"dataset_id": same["id"]})
        self.assertEqual(restore.status_code, 200)
        self.assertNotIn(data["id"], self.app.extensions["workbench"]["datasets"])
        second = self.wait(self.start(same)["id"])
        self.assertEqual(run["comparison_key"], second["comparison_key"])
        changed = copy.deepcopy(run["configuration"])
        changed["attributes"][1]["role"] = "Other"
        self.assertNotEqual(comparison_key(source_identity(data), changed), run["comparison_key"])
        self.assertTrue(self.client.get(f"/api/runs/{run['id']}").json["csv_available"])

    def test_completed_report_preserves_scientific_metrics_exactly(self):
        data = self.upload()
        expected, _ = execute(data, self.payload(data), lambda *args: None)
        run = self.wait(self.start(data)["id"])
        for key in ("metrics", "privacy", "original_deviation", "anonymized_deviation", "groups", "configured_cluster_sizes", "attribute_impacts", "configuration_sha256", "implementation_sha256"):
            self.assertEqual(run["report"][key], expected[key], key)

    def test_submission_failure_returns_the_saved_trial_identifier(self):
        with patch.object(self.app.extensions["workbench"]["executor"], "submit", side_effect=RuntimeError("closed")):
            submitted = self.start(self.upload())
        self.assertEqual(submitted["status"], "failed")
        run = self.wait(submitted["id"])
        self.assertEqual(run["status"], "failed")
        self.assertIn("could not start", run["error"])

    def test_database_write_failure_is_not_presented_as_safely_saved(self):
        with patch.object(self.app.extensions["trials"], "finish", side_effect=sqlite3.OperationalError("disk full")):
            submitted = self.start(self.upload())
            run = self.wait(submitted["id"])
        self.assertEqual(run["status"], "failed")
        self.assertFalse(run["evidence_saved"])
        self.assertIn("not safely persisted", run["error"])
        listing = self.client.get(f"/api/projects/{submitted['project_id']}/trials").json
        self.assertFalse(listing["trials"][0]["evidence_saved"])


if __name__ == "__main__":
    unittest.main()
