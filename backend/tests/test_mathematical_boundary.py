"""Small synthetic regression checks for the existing scalar MO-OBAM boundary.

These tests do not add objectives, transformations, constraints or solver repairs.
"""

from __future__ import annotations

import copy
import unittest
from unittest.mock import Mock

import numpy as np
import pandas as pd

from mo_obam.formulation import MOOBAMFormulation
from mo_obam.privacy_metrics import PrivacyRiskEvaluator
from mo_obam.pso_solver import MOOBAMParticleSwarmOptimizer, NoFeasibleParticleError, PSOConfig
from mo_obam.schema import MOOBAMConfig, MOOBAMSchema
from workbench.service import prepare, read_csv


class MathematicalBoundaryTests(unittest.TestCase):
    def mixed(self, scale=1.0, offset=0.0):
        frame = pd.DataFrame({
            "measurement": np.array([0.0, 2.0, 8.0, 10.0]) * scale + offset,
            "category": ["A", "B", "A", "B"],
            "sa": ["low", "high", "low", "high"],
            "second_sa": ["X", "X", "Y", "Y"],
        })
        return MOOBAMFormulation(frame, MOOBAMSchema(("measurement",), ("category",), ("sa", "second_sa")),
                                MOOBAMConfig(k=2, n_clusters=2, lambda_weight=0.2))

    def decisions(self, model):
        membership = model.membership_from_assignments(np.array([0, 0, 1, 1]))
        return membership, model.optimal_centroids(membership)

    def test_independent_mixed_deviation_entropy_and_objective_arithmetic(self):
        model = self.mixed()
        membership, centroids = self.decisions(model)
        metrics = model.evaluate(membership, centroids)
        self.assertEqual(model.original_deviation, 68.0 + 2.0)
        self.assertEqual(model.deviation_after_anonymization(membership, centroids), 4.0 + 2.0)
        self.assertEqual(metrics.entropy_by_sensitive_attribute, {"sa": 1.0, "second_sa": 0.0})
        self.assertAlmostEqual(metrics.information_loss, 3.0 / 35.0)
        self.assertAlmostEqual(metrics.entropy_sum, 1.0)
        self.assertAlmostEqual(metrics.objective, -4.0 / 35.0)

    def test_original_deviation_is_fixed_before_and_after_assignments(self):
        model = self.mixed()
        before = model.original_deviation
        for labels in ([0, 0, 1, 1], [0, 1, 0, 1]):
            membership = model.membership_from_assignments(np.array(labels))
            model.evaluate(membership, model.optimal_centroids(membership))
            self.assertEqual(model.original_deviation, before)

    def test_sensitive_values_do_not_enter_information_loss(self):
        first = self.mixed()
        changed = first.data.copy()
        changed["sa"] = ["constant"] * 4
        changed["second_sa"] = ["one", "two", "three", "four"]
        second = MOOBAMFormulation(changed, first.schema, first.config)
        membership, centroids = self.decisions(first)
        self.assertEqual(first.original_deviation, second.original_deviation)
        self.assertEqual(first.information_loss(membership, centroids), second.information_loss(membership, centroids))

    def test_numerical_only_qids(self):
        frame = pd.DataFrame({"x": [0.0, 2.0, 8.0, 10.0], "s": [0, 1, 0, 1]})
        model = MOOBAMFormulation(frame, MOOBAMSchema(("x",), (), ("s",)), MOOBAMConfig(2, 2, 0.2))
        membership, centroids = self.decisions(model)
        self.assertEqual(model.original_deviation, 68.0)
        self.assertAlmostEqual(model.information_loss(membership, centroids), 4.0 / 68.0)

    def test_categorical_only_qids(self):
        frame = pd.DataFrame({"code": ["001", "001", "002", "003"], "s": [0, 1, 0, 1]})
        model = MOOBAMFormulation(frame, MOOBAMSchema((), ("code",), ("s",)), MOOBAMConfig(2, 2, 0.2))
        membership, centroids = self.decisions(model)
        self.assertEqual(model.original_deviation, 2.0)
        self.assertEqual(model.information_loss(membership, centroids), 0.5)
        self.assertEqual(centroids["code"].tolist(), ["001", "002"])

    def test_column_renaming_and_source_order_do_not_change_metrics(self):
        original = self.mixed()
        frame = original.data.rename(columns={"measurement": "annual_amount", "category": "office", "sa": "decision", "second_sa": "outcome"})
        frame = frame.loc[:, ["outcome", "office", "decision", "annual_amount"]]
        renamed = MOOBAMFormulation(frame, MOOBAMSchema(("annual_amount",), ("office",), ("decision", "outcome")), original.config)
        w1, q1 = self.decisions(original)
        w2, q2 = self.decisions(renamed)
        self.assertEqual(original.original_deviation, renamed.original_deviation)
        self.assertEqual(original.evaluate(w1, q1).objective, renamed.evaluate(w2, q2).objective)

    def test_one_to_one_categorical_relabeling_does_not_create_numeric_distances(self):
        original = self.mixed()
        renamed = original.data.copy()
        renamed["category"] = renamed["category"].map({"A": "000001", "B": "999999"})
        model = MOOBAMFormulation(renamed, original.schema, original.config)
        w1, q1 = self.decisions(original)
        w2, q2 = self.decisions(model)
        self.assertEqual(original.information_loss(w1, q1), model.information_loss(w2, q2))

    def test_numeric_translation_preserves_deviations(self):
        original = self.mixed()
        translated = self.mixed(offset=100.0)
        w1, q1 = self.decisions(original)
        w2, q2 = self.decisions(translated)
        self.assertEqual(original.original_deviation, translated.original_deviation)
        self.assertEqual(original.information_loss(w1, q1), translated.information_loss(w2, q2))

    def test_numeric_scaling_is_not_silently_normalized(self):
        model = self.mixed(scale=10.0)
        membership, centroids = self.decisions(model)
        self.assertEqual(model.original_deviation, 6800.0 + 2.0)
        self.assertAlmostEqual(model.information_loss(membership, centroids), 402.0 / 6802.0)
        self.assertNotAlmostEqual(model.information_loss(membership, centroids), 6.0 / 70.0)

    def test_entropy_takes_minimum_per_sa_before_sum(self):
        frame = pd.DataFrame({"x": [0.0, 1.0, 2.0, 3.0], "s1": ["A", "B", "A", "A"], "s2": ["X", "X", "X", "Y"]})
        model = MOOBAMFormulation(frame, MOOBAMSchema(("x",), (), ("s1", "s2")), MOOBAMConfig(2, 2, 1.0))
        membership, _ = self.decisions(model)
        entropies = model.cluster_entropies(membership)
        self.assertEqual(model.entropy_sum(membership), 0.0)
        self.assertEqual(float(entropies.sum(axis=1).min()), 1.0)

    def test_positive_entropy_sum_does_not_guarantee_zero_homogeneity(self):
        model = self.mixed()
        membership, centroids = self.decisions(model)
        released = model.anonymize(membership, centroids)
        self.assertGreater(model.entropy_sum(membership), 0.0)
        self.assertEqual(PrivacyRiskEvaluator(released, model.schema).evaluate().homogeneity_attack_records, 4)

    def test_linkage_threshold_equality_is_not_flagged(self):
        frame = pd.DataFrame({"qid": ["A"] * 20 + ["B"] * 10, "s": [0, 1] * 15})
        privacy = PrivacyRiskEvaluator(frame, MOOBAMSchema((), ("qid",), ("s",))).evaluate()
        self.assertEqual(privacy.linkage_attack_records, {"0.05": 10, "0.075": 10, "0.1": 0})

    def test_homogeneity_union_counts_each_record_once(self):
        frame = pd.DataFrame({"qid": ["A", "A", "B", "B", "C", "C"],
                              "s1": ["X", "X", "Y", "Y", "A", "B"],
                              "s2": ["M", "M", "M", "N", "Z", "Z"]})
        privacy = PrivacyRiskEvaluator(frame, MOOBAMSchema((), ("qid",), ("s1", "s2"))).evaluate()
        self.assertEqual(privacy.homogeneity_attack_records_by_sensitive_attribute, {"s1": 4, "s2": 4})
        self.assertEqual(privacy.homogeneity_attack_records, 6)

    def test_configured_clusters_and_released_equivalence_classes_are_distinct_concepts(self):
        model = self.mixed()
        membership, centroids = self.decisions(model)
        # A valid decision-variable example, not a claim that nearest-centroid PSO emits this pair.
        centroids.loc[1] = centroids.loc[0]
        model.validate_membership(membership)
        released = model.anonymize(membership, centroids)
        self.assertEqual(model.config.n_clusters, 2)
        self.assertEqual(PrivacyRiskEvaluator(released, model.schema).evaluate().equivalence_classes, 1)

    def test_information_loss_is_not_clipped_to_one(self):
        frame = pd.DataFrame({"x": [0.0, 2.0, 8.0, 10.0], "s": [0, 1, 0, 1]})
        model = MOOBAMFormulation(frame, MOOBAMSchema(("x",), (), ("s",)), MOOBAMConfig(2, 1, 0.2))
        membership = model.membership_from_assignments(np.zeros(4, dtype=int))
        loss = model.information_loss(membership, pd.DataFrame({"x": [0.0]}))
        self.assertAlmostEqual(loss, 168.0 / 68.0)
        self.assertGreater(loss, 1.0)

    def test_pso_retains_searched_centroid_without_posthoc_mean_replacement(self):
        frame = pd.DataFrame({"x": [0.0, 2.0, 8.0, 10.0], "s": [0, 1, 0, 1]})
        model = MOOBAMFormulation(frame, MOOBAMSchema(("x",), (), ("s",)), MOOBAMConfig(2, 1, 0.2))
        result = MOOBAMParticleSwarmOptimizer(model, PSOConfig(population_size=2, iterations=1, seed=7)).solve()
        self.assertIn(result.centroids["x"].iloc[0], frame["x"].tolist())
        self.assertNotEqual(result.centroids["x"].iloc[0], frame["x"].mean())
        self.assertGreater(result.metrics.information_loss, 1.0)
        self.assertEqual(result.metrics, model.evaluate(result.membership, result.centroids))

    def test_existing_continuous_and_categorical_pso_updates_are_preserved(self):
        model = self.mixed()
        optimizer = MOOBAMParticleSwarmOptimizer(model, PSOConfig(population_size=2, iterations=1, seed=7))
        shape = (2, 2, 1)
        rng = Mock()
        rng.uniform.side_effect = [np.full((2, 1, 1), 0.005), np.full((2, 1, 1), 0.005), np.full(shape, 0.205)]
        rng.integers.return_value = np.ones((2, 2), dtype=int)
        numeric, categorical, numeric_velocity, categorical_velocity = optimizer._update_particles(
            np.full(shape, 2.0), np.zeros(shape, dtype=int), np.ones(shape), np.full(shape, 0.2),
            np.full(shape, 4.0), np.ones(shape, dtype=int), np.full((2, 1), 8.0), np.ones((2, 1), dtype=int), rng)
        np.testing.assert_allclose(numeric_velocity, 0.99 + 0.005 * 2 + 0.005 * 6)
        np.testing.assert_allclose(numeric, 3.03)
        np.testing.assert_allclose(categorical_velocity, 0.99 * 0.2 + 0.005 + 0.005)
        np.testing.assert_array_equal(categorical, np.zeros(shape, dtype=int))
        self.assertEqual(optimizer.pso_config.random_coefficient_max, 0.01)
        # A draw just below the existing transfer probability triggers resampling;
        # numerical values outside the original bounds reset to the global mean.
        rng.uniform.side_effect = [np.full((2, 1, 1), 0.005), np.full((2, 1, 1), 0.005), np.full(shape, 0.2)]
        numeric, categorical, _, _ = optimizer._update_particles(
            np.full(shape, 20.0), np.zeros(shape, dtype=int), np.zeros(shape), np.full(shape, 0.2),
            np.full(shape, 20.0), np.ones(shape, dtype=int), np.full((2, 1), 20.0), np.ones((2, 1), dtype=int), rng)
        np.testing.assert_allclose(numeric, 5.0)
        np.testing.assert_array_equal(categorical, np.ones(shape, dtype=int))

    def test_search_failure_is_not_a_proof_that_assignment_constraints_are_infeasible(self):
        frame = pd.DataFrame({"x": [0.0] * 8 + [10.0] * 2, "s": [0, 1] * 5})
        model = MOOBAMFormulation(frame, MOOBAMSchema(("x",), (), ("s",)), MOOBAMConfig(5, 2, 0.2))
        feasible = model.membership_from_assignments(np.array([0] * 5 + [1] * 5))
        model.validate_membership(feasible)
        with self.assertRaises(NoFeasibleParticleError):
            MOOBAMParticleSwarmOptimizer(model, PSOConfig(population_size=10, iterations=5, seed=7)).solve()

    def test_missing_values_are_rejected_by_the_core_not_imputed_in_equations(self):
        frame = pd.DataFrame({"x": [0.0, np.nan, 8.0, 10.0], "s": [0, 1, 0, 1]})
        with self.assertRaisesRegex(ValueError, "missing-value handling"):
            MOOBAMFormulation(frame, MOOBAMSchema(("x",), (), ("s",)), MOOBAMConfig(2, 2, 0.2))

    def test_fast_multi_sa_profile_weighting_matches_reference_and_hand_counts(self):
        frame = pd.DataFrame({"x": [0.0, 0.0, 10.0, 10.0, 20.0, 20.0, 30.0, 30.0],
                              "category": ["X", "X", "Y", "Y", "X", "X", "Y", "Y"],
                              "s1": ["A", "B"] * 4,
                              "s2": ["U", "U", "U", "V", "U", "V", "V", "V"]})
        model = MOOBAMFormulation(frame, MOOBAMSchema(("x",), ("category",), ("s1", "s2")), MOOBAMConfig(2, 2, 0.2))
        optimizer = MOOBAMParticleSwarmOptimizer(model, PSOConfig(population_size=2, iterations=1, seed=7))
        numeric, categorical = np.array([[0.0], [30.0]]), np.array([[0], [1]])
        candidate = optimizer._evaluate_particle(numeric, categorical)
        self.assertIsNotNone(candidate)
        membership = model.membership_from_assignments(candidate.assignments)
        reference = model.evaluate(membership, optimizer._centroid_frame(numeric, categorical))
        expected_entropy = -0.75 * np.log2(0.75) - 0.25 * np.log2(0.25)
        self.assertEqual(optimizer._n_profiles, 4)
        self.assertAlmostEqual(candidate.information_loss, 404.0 / 1004.0)
        self.assertAlmostEqual(candidate.entropy_by_sa["s1"], 1.0)
        self.assertAlmostEqual(candidate.entropy_by_sa["s2"], expected_entropy)
        self.assertAlmostEqual(candidate.entropy_sum, 1.0 + expected_entropy)
        self.assertAlmostEqual(candidate.entropy_sum, reference.entropy_sum)
        self.assertAlmostEqual(candidate.information_loss, reference.information_loss)

    def test_generic_adapter_uses_explicit_column_roles_and_preserves_category_codes(self):
        data = read_csv(b"record_key,postal_code,credit_band\nr1,001,A\nr2,001,B\nr3,002,A\nr4,003,B\n", "synthetic.csv")
        before = copy.deepcopy(data)
        payload = {"schema_confirmed": True, "attributes": copy.deepcopy(data["attributes"]),
                   "parameters": {"k": 2, "clusters": 2, "lambda": 0.2, "population": 10, "iterations": 5, "seed": 7}}
        for attribute in payload["attributes"]:
            attribute["role"] = {"record_key": "Identifier", "postal_code": "Quasi-identifier", "credit_band": "Sensitive"}[attribute["name"]]
            if attribute["name"] == "postal_code":
                attribute["type"] = "Categorical"
        model, _, audit, _ = prepare(data, payload)
        self.assertEqual(data, before)
        self.assertEqual(model.schema.categorical_qids, ("postal_code",))
        self.assertEqual(model.data["postal_code"].tolist(), ["001", "001", "002", "003"])
        self.assertEqual(model.original_deviation, 2.0)
        self.assertEqual(audit, [{"column": "record_key", "action": "excluded", "reason": "Identifier"}])


if __name__ == "__main__":
    unittest.main()
