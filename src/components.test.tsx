import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import App from "./App";
import { WorkspaceProvider, useWorkspace } from "./app/WorkspaceContext";
import { ConnectedResults } from "./ConnectedResults";
import type { RunReport } from "./api";
import { OverviewPage } from "./pages/OverviewPage";
import { DatasetPage } from "./pages/DatasetPage";
import { AttributesPage } from "./pages/AttributesPage";
import { PreparationPage } from "./pages/PreparationPage";
import { ExperimentsPage } from "./pages/ExperimentsPage";
import { AnalysisPage } from "./pages/AnalysisPage";
import { FinalizePage } from "./pages/FinalizePage";

describe("componentized workflow", () => {
  it("starts with Overview and does not substitute illustrative records or metrics", () => {
    const html = renderToStaticMarkup(<App />);
    expect(html).toContain("Your anonymization workspace");
    expect(html).toContain('aria-label="Project workflow"');
    expect(html).toContain("New project");
    expect(html).toContain("Explore demo");
    expect(html).not.toContain("Privacy–utility trade-off");
    expect(html).not.toContain("2400");
  });

  it.each([
    [OverviewPage, "Your next step"],
    [DatasetPage, "Choose CSV or Excel"],
    [AttributesPage, "Load a dataset to classify attributes"],
    [PreparationPage, "Choose a dataset to continue"],
    [ExperimentsPage, "Choose a dataset to continue"],
    [AnalysisPage, "No completed trial selected"],
    [FinalizePage, "No completed trial selected"],
  ] as const)("renders %s with shared workspace state", (Page, expected) => {
    const html = renderToStaticMarkup(
      <WorkspaceProvider>
        <Page />
      </WorkspaceProvider>,
    );
    expect(html).toContain(expected);
  });

  it("fails clearly when a workspace component has no provider", () => {
    function Orphan() {
      useWorkspace();
      return null;
    }
    expect(() => renderToStaticMarkup(<Orphan />)).toThrow("WorkspaceProvider");
  });
});

const privacy = {
  equivalence_classes: 1,
  minimum_equivalence_class_size: 2,
  maximum_equivalence_class_size: 2,
  linkage_attack_records: { "0.05": 2 },
  homogeneity_attack_records: 0,
  homogeneity_attack_records_by_sensitive_attribute: { sa: 0 },
};
const report: RunReport = {
  run_id: "unit-test-run",
  dataset_id: "unit-test-dataset",
  dataset_name: "unit-test.csv",
  source_sha256: "test-source",
  configuration_sha256: "test-configuration",
  implementation_sha256: "test-implementation",
  configuration: {
    attributes: [],
    parameters: {
      k: 2,
      clusters: 1,
      lambda: 0.5,
      population: 2,
      iterations: 1,
      seed: 7,
    },
    schema_confirmed: true,
  },
  illustrative: false,
  records: 2,
  released_columns: ["qid", "sa"],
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
  configured_cluster_sizes: [2],
  preparation: [],
  groups: [
    {
      id: 1,
      size: 2,
      distinct_sensitive: { sa: 2 },
      homogeneous_sensitive: [],
    },
  ],
  attribute_impacts: [
    {
      column: "qid",
      type: "Numerical",
      changed_records: 2,
      squared_deviation: 2,
      mean_absolute_error: 1,
    },
  ],
  validation: {
    membership_valid: true,
    metrics_recomputed: true,
    released_k_valid: true,
    sensitive_values_preserved_after_preparation: true,
    release_approval: false,
  },
  limitations: ["Unit-test fixture, not scientific evidence."],
};

describe("computed-result component boundaries", () => {
  it("does not show demo data when no computed report exists", () => {
    const html = renderToStaticMarkup(
      <ConnectedResults
        reports={[]}
        selected=""
        onSelect={() => {}}
        tab="Comparison"
      />,
    );
    expect(html).toContain("No completed trial selected");
    expect(html).not.toContain("Real computation");
  });
  it.each([
    ["Comparison", "Before / after privacy checks"],
    ["Attribute impact", "QID changes relative to prepared input"],
    ["Group analysis", "Released equivalence classes"],
    ["Run history", "Completed Python trials"],
    ["Preparation & provenance", "Preparation &amp; provenance"],
  ])("renders the %s evidence component", (tab, expected) => {
    const html = renderToStaticMarkup(
      <ConnectedResults
        reports={[report]}
        selected={report.run_id}
        onSelect={() => {}}
        tab={tab}
      />,
    );
    expect(html).toContain(expected);
    expect(html.includes("Python-calculated results")).toBe(
      tab === "Comparison",
    );
    expect(html.includes("Preparation &amp; provenance")).toBe(
      tab === "Preparation & provenance",
    );
    expect(html.includes("Privacy–utility trade-off")).toBe(
      tab === "Comparison",
    );
    expect(html.match(/aria-label="Select completed trial"/g)?.length).toBe(1);
  });
  it("keeps the review gate separate from result rendering", () => {
    const html = renderToStaticMarkup(
      <ConnectedResults
        reports={[report]}
        selected={report.run_id}
        onSelect={() => {}}
        tab="Comparison"
        finalize
      />,
    );
    expect(html).toContain("Review before downloading");
    expect(html).toContain("Prepare reviewed downloads");
    expect(html).not.toContain("/api/artifacts/");
    expect(html).not.toContain("Before / after privacy checks");
    expect(html).not.toContain("Privacy–utility trade-off");
    expect(html).toContain("Preparation &amp; provenance");
  });
});
