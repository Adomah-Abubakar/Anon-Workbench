import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { WorkspaceState } from "./app/useWorkspaceState";
import type { TrialSummary } from "./api";
import { makeReport } from "./test-fixtures/report";
import { TrialHistory } from "./features/results/TrialHistory";
import { RetentionSettings } from "./features/projects/RetentionSettings";
import { ConnectedResults } from "./ConnectedResults";
import { ReviewedDownloads } from "./features/results/ReviewedDownloads";
import { buildTradeoff } from "./features/results/tradeoff";
import { PageHeading } from "./components/layout/PageHeading";

const state = vi.hoisted(() => ({ value: {} as WorkspaceState }));
vi.mock("./app/WorkspaceContext", () => ({ useWorkspace: () => state.value }));

const report = makeReport({ comparison_key: "same-source-and-schema", trial_number: 8 });
function trial(status: TrialSummary["status"], number: number): TrialSummary {
  return { id: `trial-${number}`, number, project_id: "project-1", dataset_id: "upload-1", dataset_name: "sample.csv",
    source_sha256: report.source_sha256, records: report.records, comparison_key: report.comparison_key!,
    parameters: report.configuration.parameters, status, created: 1000, started: 1001, finished: status === "running" ? null : 1002,
    archived: status === "interrupted", csv_available: false, csv_expires_at: null,
    ...(status === "completed" ? { metrics: report.metrics, privacy: report.privacy } : {}),
    ...(status === "failed" ? { error: "No feasible particle found." } : {}) };
}
beforeEach(() => {
  state.value = { projectId: "project-1", ledger: { trials: [trial("completed", 8), trial("failed", 9), trial("interrupted", 10), trial("running", 11)], total_count: 4, storage_bytes: 4096 },
    includeArchived: true, setIncludeArchived: vi.fn(), archiveTrial: vi.fn(), deleteTrial: vi.fn(), refreshHistory: vi.fn(),
    setSelectedRun: vi.fn(), setTab: vi.fn(), setNotice: vi.fn(), historyError: "", historyLoading: false,
    retentionPolicy: { idle_hours: 12, artifact_hours: 12 }, saveRetentionPolicy: vi.fn(), retentionError: "" } as unknown as WorkspaceState;
  Object.assign(state.value, { dataset: { demo: false, id: "upload-1" }, project: { id: "project-1" }, exportProjectBackup: vi.fn() });
});

describe("durable trial history interface", () => {
  it("shows all outcomes and frozen search parameters, without inventing metrics for failures", () => {
    const html = renderToStaticMarkup(<TrialHistory />);
    for (const text of ["Trial 8", "Trial 9", "Trial 10", "Trial 11", "failed", "interrupted", "No feasible particle found.", "No completed result", "Population / iterations / seed", "Started", "Finished", "CSV expired or cleared; report saved"])
      expect(html).toContain(text);
    expect(html).toContain("Delete trial 8");
    expect(html).not.toContain("Delete trial 11");
    expect(html).not.toContain("View trial 9");
  });
  it("separates results exports from configuration backups and explains archived storage", () => {
    const html = renderToStaticMarkup(<TrialHistory />);
    expect(html).toContain('/api/projects/project-1/trials/export.json');
    expect(html).toContain('/api/projects/project-1/trials/export.csv');
    expect(html).toContain("Completed, failed, interrupted and archived outcomes");
    expect(html).toContain("Configuration backups restore settings only");
    expect(html).toContain("Archived reports remain stored");
  });
  it("renders history even when there are no completed reports", () => {
    const html = renderToStaticMarkup(<ConnectedResults reports={[]} selected="" onSelect={() => {}} tab="Run history" history={<TrialHistory />} />);
    expect(html).toContain("Saved trial history");
    expect(html).toContain("No feasible particle found.");
  });
  it("never substitutes a different cached report for the selected lazy-loaded report", () => {
    const html = renderToStaticMarkup(<ConnectedResults reports={[report]} selected="not-loaded" onSelect={() => {}} tab="Comparison" reportLoading history={<TrialHistory />} />);
    expect(html).toContain("Loading saved analysis");
    expect(html).not.toContain("Python-calculated results");
  });
  it("does not redisplay an archived or deleted cached report when selection is empty", () => {
    const html = renderToStaticMarkup(<ConnectedResults reports={[report]} selected="" onSelect={() => {}} tab="Comparison" history={<TrialHistory />} />);
    expect(html).toContain("No completed trial selected");
    expect(html).not.toContain("Python-calculated results");
  });
  it("does not finalize a cached report when no retained trial is selected", () => {
    const html = renderToStaticMarkup(<ConnectedResults reports={[report]} selected="" onSelect={() => {}} tab="Comparison" finalize comparisonReports={[]} />);
    expect(html).toContain("No completed trial selected");
    expect(html).not.toContain("Review before downloading");
  });
  it("disables header export and review actions instead of using an unselected cached report", () => {
    Object.assign(state.value, { page: "Analysis", dataset: { demo: false }, reports: [report], selectedRun: "", go: vi.fn() });
    const html = renderToStaticMarkup(<PageHeading />);
    expect(html.match(/<button[^>]*disabled/g)).toHaveLength(2);
  });
  it("disables expired CSV downloads without implying the report is lost", () => {
    const html = renderToStaticMarkup(<ReviewedDownloads report={report} availability={{ id: report.run_id, csv_available: false, csv_expires_at: null }} />);
    expect(html).toContain("saved analysis is still available");
    expect(html).toContain("not reconstructed or rerun automatically");
    expect(html).toMatch(/<button[^>]*disabled/);
    expect(html).not.toContain("Download anonymized CSV");
  });
  it("describes persistent evidence separately from temporary records and restart recovery", () => {
    const html = renderToStaticMarkup(<RetentionSettings />);
    expect(html).toContain("Upload inactivity retention");
    expect(html).toContain("CSV retention after completion");
    expect(html).toContain("marks unfinished trials Interrupted");
    expect(html).toContain("only in Python memory");
  });
  it("compares matching reuploads using content/schema identity and durable trial numbers", () => {
    const second = makeReport({ ...report, run_id: "second", dataset_id: "reuploaded", trial_number: 12 });
    const mismatch = makeReport({ ...report, run_id: "changed-schema", comparison_key: "different" });
    const plot = buildTradeoff([report, second, mismatch], second);
    expect(plot.points.map(point => point.trial)).toEqual([8, 12]);
    expect(plot.omitted).toBe(1);
  });
});
