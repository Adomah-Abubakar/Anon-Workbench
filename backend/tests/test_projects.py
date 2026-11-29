from __future__ import annotations

import copy
import io
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

from workbench import create_app
from workbench.projects import source_identity

CSV = b"patient,age,diagnosis\nCONFIDENTIAL_PATIENT_001,31,RARE_PRIVATE_DIAGNOSIS\nCONFIDENTIAL_PATIENT_002,44,Other\n"


class ProjectTests(unittest.TestCase):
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

    def upload(self, content=CSV, **options):
        response = self.client.post("/api/datasets", data={"file": (io.BytesIO(content), "patients.csv"), **options})
        self.assertEqual(response.status_code, 201, response.json)
        return response.json

    def draft(self, data):
        return {"attributes": [{k: a[k] for k in ("name", "type", "role", "policy")} for a in data["attributes"]],
                "parameters": {"k": None, "clusters": -2, "lambda": 5, "population": 0, "iterations": 0, "seed": -1},
                "schema_confirmed": False, "page": "Attributes"}

    def create(self, data=None):
        data = data or self.upload()
        response = self.client.post("/api/projects", json={"dataset_id": data["id"], "draft": self.draft(data)})
        self.assertEqual(response.status_code, 201, response.json)
        return response.json

    def test_incomplete_draft_is_saved_but_not_a_scientific_run(self):
        p = self.create()
        self.assertIsNone(p["draft"]["parameters"]["k"])
        self.assertEqual(len(self.app.extensions["workbench"]["jobs"]), 0)
        self.assertEqual(len(self.client.get("/api/projects").json["projects"]), 1)

    def test_lost_creation_response_retry_does_not_duplicate_or_overwrite(self):
        data = self.upload()
        payload = {"dataset_id": data["id"], "draft": self.draft(data), "request_id": "a" * 32}
        first = self.client.post("/api/projects", json=payload)
        self.assertEqual(first.status_code, 201)
        payload["draft"]["parameters"]["seed"] = 987
        retry = self.client.post("/api/projects", json=payload)
        self.assertEqual(retry.status_code, 201)
        self.assertEqual(retry.json["id"], first.json["id"])
        self.assertEqual(retry.json["revision"], 1)
        self.assertNotEqual(retry.json["draft"]["parameters"]["seed"], 987)
        self.assertEqual(len(self.client.get("/api/projects").json["projects"]), 1)

    def test_creation_request_id_does_not_bypass_ownership_or_source_identity(self):
        data = self.upload()
        payload = {"dataset_id": data["id"], "draft": self.draft(data), "request_id": "b" * 32}
        self.assertEqual(self.client.post("/api/projects", json=payload).status_code, 201)
        wrong = self.upload(CSV.replace(b",31,", b",32,"))
        self.assertEqual(self.client.post("/api/projects", json={**payload, "dataset_id": wrong["id"]}).status_code, 409)
        self.client = self.app.test_client()
        other = self.upload()
        self.assertEqual(self.client.post("/api/projects", json={**payload, "dataset_id": other["id"]}).status_code, 409)
        self.assertEqual(self.client.get("/api/projects").json["projects"], [])

    def test_autosave_updates_one_row_and_conflicting_tab_cannot_overwrite(self):
        p = self.create()
        path = f"/api/projects/{p['id']}"
        for _ in range(25):
            p["draft"]["parameters"]["seed"] += 1
            response = self.client.put(path, json={"revision": p["revision"], "draft": p["draft"]})
            self.assertEqual(response.status_code, 200, response.json)
            p = response.json
        self.assertEqual(p["revision"], 26)
        self.assertEqual(len(self.client.get("/api/projects").json["projects"]), 1)
        self.assertEqual(self.client.put(path, json={"revision": 1, "draft": p["draft"]}).status_code, 409)

    def test_config_only_no_rows_or_sensitive_values_on_disk(self):
        self.create()
        raw = Path(self.path).read_bytes()
        for value in (b"CONFIDENTIAL_PATIENT_001", b"RARE_PRIVATE_DIAGNOSIS", b"cell_annotations"):
            self.assertNotIn(value, raw)
        with sqlite3.connect(self.path) as db:
            source, draft = db.execute("SELECT source,draft FROM projects").fetchone()
        self.assertNotIn("rows", json.loads(source))
        self.assertEqual(set(json.loads(draft)["attributes"][0]), {"name", "role", "type", "policy"})

    def test_source_rows_and_extra_attribute_fields_are_rejected(self):
        data = self.upload()
        for mutate in (lambda d: d.update(rows=data["rows"]), lambda d: d["attributes"][0].update(value="private"),
                       lambda d: d["attributes"][0].update(name="wrong"), lambda d: d.update(page=[]),
                       lambda d: d["parameters"].update(k="private")):
            draft = self.draft(data)
            mutate(draft)
            self.assertEqual(self.client.post("/api/projects", json={"dataset_id": data["id"], "draft": draft}).status_code, 400)
        self.assertEqual(self.client.get("/api/projects").json["projects"], [])

    def test_projects_are_isolated_and_local_only(self):
        p = self.create()
        other = self.app.test_client()
        self.assertEqual(other.get("/api/projects").json["projects"], [])
        for method in (other.get, other.delete):
            self.assertEqual(method(f"/api/projects/{p['id']}").status_code, 404)
        self.assertEqual(other.put(f"/api/projects/{p['id']}", json={}).status_code, 404)
        self.assertEqual(self.client.get("/api/projects", headers={"Origin": "https://evil.example"}).status_code, 403)

    def test_restart_preserves_key_cookie_and_draft_but_not_source(self):
        data = self.upload()
        p = self.create(data)
        cookie = self.client.get_cookie("anonworkbench_session")
        self.assertIsNotNone(cookie.expires)
        restarted = self.make_app()
        client = restarted.test_client()
        client.set_cookie("anonworkbench_session", cookie.value)
        self.assertEqual(client.get(f"/api/projects/{p['id']}").json, p)
        self.assertEqual(restarted.extensions["workbench"]["datasets"], {})
        self.assertEqual(client.post(f"/api/projects/{p['id']}/restore", json={"dataset_id": data["id"]}).status_code, 404)
        self.assertEqual(Path(self.path).stat().st_mode & 0o777, 0o600)

    def test_restore_exact_bytes_not_filename(self):
        data = self.upload()
        p = self.create(data)
        wrong = self.upload(CSV.replace(b",31,", b",32,"))
        path = f"/api/projects/{p['id']}/restore"
        self.assertEqual(self.client.post(path, json={"dataset_id": wrong["id"]}).status_code, 409)
        renamed = self.client.post("/api/datasets", data={"file": (io.BytesIO(CSV), "renamed.csv")}).json
        self.assertEqual(self.client.post(path, json={"dataset_id": renamed["id"]}).status_code, 200)

    def test_same_bytes_with_different_header_interpretation_rejected(self):
        data = self.upload()
        p = self.create(data)
        changed = self.upload(header_row="0")
        self.assertEqual(self.client.post(f"/api/projects/{p['id']}/restore", json={"dataset_id": changed["id"]}).status_code, 409)

    def test_draft_survives_forget_upload_and_can_still_be_updated(self):
        data = self.upload()
        p = self.create(data)
        self.client.delete(f"/api/datasets/{data['id']}")
        self.assertEqual(self.client.put(f"/api/projects/{p['id']}", json={"revision": 1, "draft": p["draft"]}).status_code, 200)

    def test_delete_removes_configuration_and_space_is_reusable(self):
        p = self.create()
        self.assertEqual(self.client.delete(f"/api/projects/{p['id']}").status_code, 204)
        self.assertEqual(self.client.get(f"/api/projects/{p['id']}").status_code, 404)
        listing = self.client.get("/api/projects").json
        self.assertEqual(listing["configuration_bytes"], 0)
        self.assertGreater(listing["database_bytes"], 0)
        with sqlite3.connect(self.path) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM projects").fetchone()[0], 0)

    def test_backup_import_verifies_source_and_whitelists_configuration(self):
        data = self.upload()
        p = self.create(data)
        backup = {"format_version": 2, "source": p["source"], "draft": p["draft"]}
        response = self.client.post("/api/projects/import", json={"dataset_id": data["id"], "backup": backup})
        self.assertEqual(response.status_code, 200, response.json)
        self.assertTrue(response.json["import_reused"])
        self.assertEqual(response.json["id"], p["id"])
        bad = copy.deepcopy(backup)
        bad["source"]["checksum"] = "wrong"
        self.assertEqual(self.client.post("/api/projects/import", json={"dataset_id": data["id"], "backup": bad}).status_code, 409)
        bad = copy.deepcopy(backup)
        bad["draft"]["attributes"][0]["records"] = ["private"]
        self.assertEqual(self.client.post("/api/projects/import", json={"dataset_id": data["id"], "backup": bad}).status_code, 400)

    def test_large_attribute_register_is_preserved(self):
        headers = [f"column_{i}" for i in range(1500)]
        content = (",".join(headers) + "\n" + ",".join(["value"] * 1500)).encode()
        p = self.create(self.upload(content))
        self.assertEqual(len(p["draft"]["attributes"]), 1500)


if __name__ == "__main__":
    unittest.main()
