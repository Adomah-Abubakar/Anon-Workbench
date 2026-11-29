"""Local trial size is user-controlled; scientific validity is still mandatory."""
from __future__ import annotations

import copy
import io
import time
import unittest
from unittest.mock import patch

from workbench import create_app
from workbench.service import prepare, read_csv


class LocalExecutionTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app({"TESTING": True, "SECRET_KEY": "local-execution-test"})
        self.client = self.app.test_client()
        self.addCleanup(self.app.extensions["workbench"]["executor"].shutdown, wait=True)

    def upload(self, records=1485):
        # Entirely synthetic records, not a user's research dataset.
        content = "age,region,diagnosis\n" + "".join(f"{i},region_{i % 3},s{i % 2}\n" for i in range(records))
        response = self.client.post("/api/datasets", data={"file": (io.BytesIO(content.encode()), "synthetic.csv")})
        self.assertEqual(response.status_code, 201, response.json)
        return response.json

    def payload(self, data, **overrides):
        attributes = copy.deepcopy(data["attributes"])
        for a in attributes:
            a["role"] = "Sensitive" if a["name"] == "diagnosis" else "Quasi-identifier"
        return {"attributes": attributes, "schema_confirmed": True,
                "parameters": {"k": 10, "clusters": 40, "population": 100, "iterations": 100,
                               "lambda": 0.0000001, "seed": 7, **overrides}}

    def wait(self, identifier):
        for _ in range(1000):
            result = self.client.get(f"/api/runs/{identifier}").json
            if result["status"] in {"completed", "failed"}:
                return result
            time.sleep(0.01)
        self.fail("Small synthetic trial did not finish.")

    def test_exact_requested_settings_pass_validation_above_old_work_budget(self):
        data = self.upload()
        payload = self.payload(data)
        response = self.client.post(f"/api/datasets/{data['id']}/validate", json=payload)
        self.assertEqual(response.status_code, 200, response.json)
        model, pso, _, snapshot = prepare(data, payload)
        self.assertEqual(model.config.n_clusters, 40)
        self.assertEqual(pso.population_size, 100)
        self.assertEqual(pso.iterations, 100)
        self.assertEqual(snapshot["parameters"], payload["parameters"])

    def test_old_parameter_caps_are_not_replaced_with_larger_caps(self):
        data = self.upload()
        for overrides in ({"clusters": 60, "population": 101, "iterations": 101},
                          {"population": 10**9, "iterations": 10**9}):
            # Validation only: do not run a huge scientific search in a test.
            payload = self.payload(data, **overrides)
            response = self.client.post(f"/api/datasets/{data['id']}/validate", json=payload)
            self.assertEqual(response.status_code, 200, response.json)
            self.assertEqual(prepare(data, payload)[3]["parameters"], payload["parameters"])

    def test_old_distance_array_cap_no_longer_blocks_preparation(self):
        headers = [f"q{i}" for i in range(100)] + ["diagnosis"]
        content = (",".join(headers) + "\n" + "".join(
            ",".join([str(i % 11)] * 100 + [f"s{i % 2}"]) + "\n" for i in range(1000))).encode()
        data = read_csv(content, "wide-synthetic.csv")
        payload = self.payload(data, k=2, clusters=100, population=2, iterations=1)
        model, _, _, _ = prepare(data, payload)
        self.assertGreater(model.n_records * model.config.n_clusters * len(model.schema.protected_columns), 10_000_000)

    def test_start_accepts_exact_settings_without_clipping_or_running_a_large_test(self):
        data = self.upload()
        payload = self.payload(data)
        with patch.object(self.app.extensions["workbench"]["executor"], "submit") as submit:
            response = self.client.post(f"/api/datasets/{data['id']}/runs", json=payload)
        self.assertEqual(response.status_code, 202, response.json)
        self.assertEqual(submit.call_args.args[4]["parameters"], payload["parameters"])

    def test_small_real_runs_above_previous_population_and_iteration_caps(self):
        data = self.upload(records=6)
        for population, iterations in ((101, 2), (2, 101)):
            payload = self.payload(data, k=2, clusters=1, population=population, iterations=iterations)
            response = self.client.post(f"/api/datasets/{data['id']}/runs", json=payload)
            self.assertEqual(response.status_code, 202, response.json)
            run = self.wait(response.json["id"])
            self.assertEqual(run["status"], "completed", run.get("error"))
            report = run["report"]
            self.assertEqual(report["configuration"]["parameters"], payload["parameters"])
            self.assertAlmostEqual(report["metrics"]["information_loss"], report["anonymized_deviation"] / report["original_deviation"])
            self.assertAlmostEqual(report["metrics"]["objective"], report["metrics"]["information_loss"] - payload["parameters"]["lambda"] * report["metrics"]["entropy_sum"])

    def test_memory_exhaustion_is_reported_without_exposing_data(self):
        data = self.upload(records=6)
        with patch("workbench.api.execute", side_effect=MemoryError("private details")):
            response = self.client.post(f"/api/datasets/{data['id']}/runs", json=self.payload(data, k=2, clusters=1))
            self.assertEqual(response.status_code, 202)
            run = self.wait(response.json["id"])
        self.assertEqual(run["status"], "failed")
        self.assertIn("ran out of memory", run["error"])
        self.assertNotIn("private details", run["error"])

    def test_health_identifies_updated_local_execution(self):
        self.assertEqual(self.client.get("/api/health").json["local_execution_revision"], 1)


if __name__ == "__main__":
    unittest.main()
