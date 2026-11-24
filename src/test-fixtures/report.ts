// Synthetic unit-test data only; never imported by application components.
import type { RunReport } from "../api";

const privacy = {
  equivalence_classes: 2,
  minimum_equivalence_class_size: 2,
  maximum_equivalence_class_size: 2,
  linkage_attack_records: { "0.05": 4 },
  homogeneity_attack_records: 0,
  homogeneity_attack_records_by_sensitive_attribute: { sa: 0 },
};
export function makeReport(overrides: Partial<RunReport> = {}): RunReport {
  return {
    run_id: "synthetic-run-1",
    dataset_id: "synthetic-dataset",
    dataset_name: "synthetic.csv",
    source_sha256: "synthetic-source",
    configuration_sha256: "synthetic-config",
    implementation_sha256: "synthetic-core",
    configuration: {
      attributes: [],
      parameters: {
        k: 2,
        clusters: 2,
        lambda: 0.5,
        population: 10,
        iterations: 5,
        seed: 7,
      },
      schema_confirmed: true,
    },
    illustrative: false,
    records: 4,
    released_columns: ["age", "sa"],
    seconds: 0.1,
    original_deviation: 4,
    anonymized_deviation: 2,
    metrics: {
      information_loss: 0.5,
      entropy_sum: 1,
      objective: 0,
      entropy_by_sensitive_attribute: { sa: 1 },
    },
    baseline_privacy: privacy,
    privacy,
    configured_cluster_sizes: [2, 2],
    preparation: [],
    groups: [
      {
        id: 1,
        size: 2,
        distinct_sensitive: { sa: 2 },
        homogeneous_sensitive: [],
      },
      {
        id: 2,
        size: 2,
        distinct_sensitive: { sa: 2 },
        homogeneous_sensitive: [],
      },
    ],
    attribute_impacts: [
      {
        column: "age",
        type: "Numerical",
        changed_records: 4,
        squared_deviation: 2,
        mean_absolute_error: 0.5,
      },
    ],
    validation: {
      membership_valid: true,
      metrics_recomputed: true,
      released_k_valid: true,
      sensitive_values_preserved_after_preparation: true,
      release_approval: false,
    },
    limitations: ["Synthetic test fixture; not research evidence."],
    ...overrides,
  };
}
