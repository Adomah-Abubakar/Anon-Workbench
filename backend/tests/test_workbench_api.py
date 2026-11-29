from __future__ import annotations

import copy
import io
import time
import unittest
from unittest.mock import patch

from workbench import create_app
from workbench.service import prepare, read_csv

CSV = b"person,age,region,diagnosis,unused\np1,0,X,A,note\np2,1,X,B,note\np3,10,Y,A,note\np4,11,Y,B,note\np5,20,X,A,note\np6,21,X,B,note\n"


class WorkbenchAPITests(unittest.TestCase):
    def setUp(self):
        self.app = create_app({"TESTING": True, "SECRET_KEY": "test-session-key"})
        self.client = self.app.test_client()

    def tearDown(self):
        self.app.extensions["workbench"]["executor"].shutdown(wait=True)

    def upload(self, content=CSV):
        response = self.client.post("/api/datasets", data={"file": (io.BytesIO(content), "sample.csv")})
        self.assertEqual(response.status_code, 201, response.json)
        return response.json

    def payload(self, dataset, **parameters):
        attributes = copy.deepcopy(dataset["attributes"])
        for a in attributes:
            a["role"] = {"age": "Quasi-identifier", "region": "Quasi-identifier", "diagnosis": "Sensitive", "person": "Identifier"}.get(a["name"], "Other")
        return {"attributes": attributes, "schema_confirmed": True,
                "parameters": {"k": 2, "clusters": 2, "lambda": 0.5, "population": 20, "iterations": 10, "seed": 7, **parameters}}

    def wait(self, identifier):
        for _ in range(500):
            response = self.client.get(f"/api/runs/{identifier}")
            self.assertEqual(response.status_code, 200, response.json)
            if response.json["status"] in {"completed", "failed"}:
                return response.json
            time.sleep(0.01)
        self.fail("Small scientific trial did not terminate.")

    def test_health_and_python_profile(self):
        self.assertEqual(self.client.get("/api/health").json["service"], "anonworkbench")
        data = self.upload()
        self.assertEqual(len(data["rows"]), 6)
        self.assertEqual(data["attributes"][1]["type"], "Numerical")
        self.assertEqual(data["attributes"][2]["distinct"], 2)
        self.assertTrue(all(a["role"] == "Other" for a in data["attributes"]))

    def test_upload_validation(self):
        for content in (b'a,b\n"unterminated,2', b""):
            with self.subTest(content=repr(content)):
                response = self.client.post("/api/datasets", data={"file": (io.BytesIO(content), "bad.csv")})
                self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.post("/api/datasets").status_code, 400)

    def test_csv_layout_variations_are_preserved_for_preview(self):
        for content in (b"a,a\n1,2", b"a,\n1,2", b"a,b\n1,2,3", b"a\n\xff"):
            with self.subTest(content=content):
                data = self.upload(content)
                self.assertEqual(len(data["rows"]), 1)
                self.assertEqual(len(set(a["name"] for a in data["attributes"])), len(data["attributes"]))

    def test_session_isolation_and_cross_site_denial(self):
        data = self.upload()
        other = self.app.test_client()
        self.assertEqual(other.post(f"/api/datasets/{data['id']}/validate", json=self.payload(data)).status_code, 404)
        self.assertEqual(other.delete(f"/api/datasets/{data['id']}").status_code, 404)
        self.assertEqual(self.client.get("/api/health", headers={"Origin": "https://example.org"}).status_code, 403)
        self.assertEqual(self.client.get("/api/health", headers={"Host": "evil.example"}).status_code, 403)

    def test_parameters_and_schema_validated_on_server(self):
        data = self.upload()
        path = f"/api/datasets/{data['id']}/runs"
        for overrides in ({"k": 4}, {"seed": True}, {"iterations": 0}, {"iterations": 1.5}, {"iterations": True},
                          {"population": 1}, {"population": 2.5}, {"population": True},
                          {"lambda": float("nan")}, {"clusters": 1.5}, {"clusters": 0}):
            self.assertEqual(self.client.post(path, json=self.payload(data, **overrides)).status_code, 400)
        invalid = self.payload(data)
        invalid["schema_confirmed"] = False
        self.assertEqual(self.client.post(path, json=invalid).status_code, 400)
        invalid = self.payload(data)
        invalid["attributes"][1]["role"] = []
        self.assertEqual(self.client.post(path, json=invalid).status_code, 400)
        invalid = self.payload(data)
        invalid["attributes"][1]["name"] = "not-a-column"
        self.assertEqual(self.client.post(path, json=invalid).status_code, 400)

    def test_zero_deviation_and_unresolved_missingness_rejected(self):
        data = self.upload(CSV.replace(b"p2,1,X", b"p2,,X"))
        self.assertEqual(self.client.post(f"/api/datasets/{data['id']}/validate", json=self.payload(data)).status_code, 400)
        constant = self.upload(b"age,diagnosis\n1,A\n1,B\n")
        response = self.client.post(f"/api/datasets/{constant['id']}/validate", json=self.payload(constant, clusters=1))
        self.assertEqual(response.status_code, 400)
        self.assertIn("deviation", response.json["error"])

    def test_explicit_preparation_does_not_mutate_source(self):
        data = self.upload(CSV.replace(b"p2,1,X,B", b"p2,,,B"))
        payload = self.payload(data, clusters=1)
        for a in payload["attributes"]:
            if a["name"] == "age": a["policy"] = "Median imputation"
            if a["name"] == "region": a["policy"] = "Explicit state"
        original = copy.deepcopy(data)
        model, _, audit, _ = prepare(data, payload)
        self.assertEqual(data, original)
        self.assertEqual(model.data["age"].iloc[1], 11.0)
        self.assertEqual(model.data["region"].iloc[1], "__MISSING__")
        self.assertEqual(list(model.data.columns), ["age", "region", "diagnosis"])
        self.assertIn("median_imputation", [item["action"] for item in audit])

    def test_end_to_end_real_metrics_review_and_download(self):
        data = self.upload()
        payload = self.payload(data)
        response = self.client.post(f"/api/datasets/{data['id']}/runs", json=payload)
        self.assertEqual(response.status_code, 202)
        identifier = response.json["id"]
        run = self.wait(identifier)
        self.assertEqual(run["status"], "completed", run.get("error"))
        report = run["report"]
        self.assertFalse(report["illustrative"])
        self.assertGreaterEqual(report["privacy"]["minimum_equivalence_class_size"], 2)
        self.assertAlmostEqual(report["metrics"]["information_loss"], report["anonymized_deviation"] / report["original_deviation"])
        self.assertAlmostEqual(report["metrics"]["objective"], report["metrics"]["information_loss"] - 0.5 * report["metrics"]["entropy_sum"])
        self.assertEqual(report["source_sha256"], data["checksum"])
        self.assertEqual(sum(g["size"] for g in report["groups"]), 6)
        self.assertEqual(len(report["attribute_impacts"]), 2)
        self.assertEqual(self.client.post(f"/api/runs/{identifier}/finalize", json={"acknowledged": False}).status_code, 400)
        final = self.client.post(f"/api/runs/{identifier}/finalize", json={"acknowledged": True})
        self.assertEqual(final.status_code, 200)
        artifact = final.json["artifact_id"]
        csv = self.client.get(f"/api/artifacts/{artifact}/anonymized.csv")
        self.assertEqual(csv.status_code, 200)
        self.assertEqual(csv.data.decode().splitlines()[0], "age,region,diagnosis")
        self.assertNotIn(b"person", csv.data)
        self.assertEqual(self.client.get(f"/api/artifacts/{artifact}/report.json").json["run_id"], identifier)
        other = self.app.test_client()
        self.assertEqual(other.get(f"/api/runs/{identifier}").status_code, 404)
        self.assertEqual(other.get(f"/api/artifacts/{artifact}/anonymized.csv").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/datasets/{data['id']}").status_code, 204)
        saved = self.client.get(f"/api/runs/{identifier}")
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json["status"], "completed")
        self.assertFalse(saved.json["csv_available"])

    def test_failed_optimizer_does_not_produce_downloads(self):
        data = self.upload()
        with patch("workbench.api.execute", side_effect=RuntimeError("No feasible particle found in this stochastic trial.")):
            response = self.client.post(f"/api/datasets/{data['id']}/runs", json=self.payload(data))
            identifier = response.json["id"]
            run = self.wait(identifier)
        self.assertEqual(run["status"], "failed")
        self.assertIn("No feasible", run["error"])
        self.assertNotIn("report", run)
        self.assertEqual(self.client.post(f"/api/runs/{identifier}/finalize", json={"acknowledged": True}).status_code, 409)

    def test_uploaded_multipart_file_stays_in_memory(self):
        from flask import request
        from werkzeug.test import EnvironBuilder
        builder = EnvironBuilder(path="/api/datasets", method="POST", data={"file": (io.BytesIO(b"x" * 600_000), "large.csv")})
        environ = builder.get_environ()
        try:
            with self.app.request_context(environ):
                self.assertIsInstance(request.files["file"].stream, io.BytesIO)
        finally:
            environ["wsgi.input"].close()
            builder.close()

    def test_expiration_and_client_profile_counts_not_trusted(self):
        data = self.upload()
        payload = self.payload(data)
        payload["attributes"][1]["missing"] = 500
        payload["attributes"][1]["distinct"] = 9999
        _, _, _, snapshot = prepare(data, payload)
        self.assertEqual(snapshot["attributes"][1]["missing"], 0)
        self.assertEqual(snapshot["attributes"][1]["distinct"], 6)
        self.app.extensions["workbench"]["datasets"][data["id"]]["last_access"] = time.time() - 12 * 3600 - 1
        self.client.get("/api/health")
        self.assertEqual(self.client.post(f"/api/datasets/{data['id']}/validate", json=payload).status_code, 404)


if __name__ == "__main__":
    unittest.main()
