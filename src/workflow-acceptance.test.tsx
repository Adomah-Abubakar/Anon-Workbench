import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { profile, type Dataset } from "./data";
import type { WorkspaceState } from "./app/useWorkspaceState";
import type { TrialSummary } from "./api";
import { preparationPlan, policyIssue } from "./features/preparation/preparationPlan";
import { PreparationPlan } from "./features/preparation/PreparationPlan";
import { readinessChecks, readinessFingerprint, type ReadinessInput } from "./features/experiments/readiness";
import { checkPythonValidation, requestPythonValidation } from "./features/experiments/pythonValidation";
import { RunReadiness } from "./features/experiments/RunReadiness";
import { comparableTrials, exposureLabel, filterTrials, outcomeExplanation } from "./features/results/trialPresentation";
import { TrialComparison } from "./features/results/TrialComparison";
import { ProjectExports } from "./features/results/ProjectExports";
import { TrialHistory } from "./features/results/TrialHistory";
import { ReviewedDownloads } from "./features/results/ReviewedDownloads";
import { makeReport } from "./test-fixtures/report";

const state = vi.hoisted(() => ({ value: {} as WorkspaceState }));
vi.mock("./app/WorkspaceContext", () => ({ useWorkspace: () => state.value }));

function data(): Dataset {
  const d = profile("synthetic.csv", [{ age: "0", sa: "A", notes: "" }, { age: "1", sa: "B", notes: "" }]);
  return { ...d, id: "source-1", checksum: "checksum", attributes: d.attributes.map(a => ({ ...a, role: a.name === "age" ? "Quasi-identifier" : a.name === "sa" ? "Sensitive" : "Other" })) };
}
function input(): ReadinessInput { return { dataset: data(), config: { k: 2, clusters: 1, lambda: .5, population: 8, iterations: 2, seed: 7 }, confirmed: true, backend: "online", uploadAvailable: true, busy: false }; }
function trial(id: string, number = 1): TrialSummary {
  const r = makeReport();
  return { id, number, project_id: "project", dataset_id: r.dataset_id, dataset_name: r.dataset_name, source_sha256: r.source_sha256, records: r.records,
    comparison_key: "same", parameters: r.configuration.parameters, status: "completed", created: number, started: number, finished: number,
    archived: false, metrics: r.metrics, privacy: r.privacy, seconds: r.seconds, csv_available: false, csv_expires_at: null };
}
beforeEach(() => { state.value = { ...input(), ledger: { trials: [], total_count: 0, storage_bytes: 0 }, projectId: "project", project: { id: "project" }, pendingProject: null,
  updateAttribute: vi.fn(), go: vi.fn(), runTrial: vi.fn(), exportProjectBackup: vi.fn(), setNotice: vi.fn(), setSelectedRun: vi.fn(), setTab: vi.fn(),
  archiveTrial: vi.fn(), deleteTrial: vi.fn(), refreshHistory: vi.fn(), setIncludeArchived: vi.fn(), includeArchived: false, historyError: "", historyLoading: false } as unknown as WorkspaceState; });
afterEach(() => vi.unstubAllGlobals());

describe("retained-column preparation", () => {
  it("does not let excluded missingness block anonymization", () => {
    const plan = preparationPlan(data().attributes);
    expect(plan.retainedMissing).toBe(0); expect(plan.excludedMissing).toBe(2); expect(plan.issues).toEqual([]);
    expect(plan.qids).toHaveLength(1); expect(plan.sensitive).toHaveLength(1);
  });
  it("does not count excluded QIDs/SAs as effective roles", () => {
    const d = data(); d.attributes[0].policy = "Exclude column";
    const plan = preparationPlan(d.attributes);
    expect(plan.qids).toHaveLength(0); expect(plan.retained).toHaveLength(1);
  });
  it("accepts explicit states only where the existing engine supports them", () => {
    const d = data();
    expect(policyIssue({ ...d.attributes[0], missing: 1, policy: "Explicit state" })).toContain("numerical QIDs");
    expect(policyIssue({ ...d.attributes[1], missing: 1, policy: "Explicit state" })).toBeNull();
    expect(policyIssue({ ...d.attributes[0], type: "Categorical", missing: 1, policy: "Explicit state" })).toBeNull();
    expect(policyIssue({ ...d.attributes[0], missing: 1, policy: "Exclude column" })).toBeNull();
  });
  it("preserves optional legacy median policies without applying them in the browser", () => {
    const d = data(); d.attributes[0] = { ...d.attributes[0], missing: 1, policy: "Median imputation" };
    state.value.dataset = d; const before = JSON.stringify(d);
    const html = renderToStaticMarkup(<PreparationPlan />);
    expect(html).toContain("Existing median imputation is selected");
    expect(html).toContain('<option selected="">Median imputation</option>');
    expect(JSON.stringify(d)).toBe(before); expect(state.value.updateAttribute).not.toHaveBeenCalled();
  });
  it("does not offer median imputation in the main unresolved-numeric flow", () => {
    state.value.dataset.attributes[0] = { ...data().attributes[0], missing: 1, policy: "Unresolved" };
    const html = renderToStaticMarkup(<PreparationPlan />);
    expect(html).toContain("Optional existing imputation support");
    expect(html).not.toContain('<option value="Median imputation"');
  });
  it("shows source-preservation and excluded-column explanations", () => {
    const html = renderToStaticMarkup(<PreparationPlan />);
    expect(html).toContain("no rows are silently dropped");
    expect(html).toContain("2 missing cells do not block execution");
    expect(html).toContain("No missing cells were detected in retained columns");
  });
});

describe("single experiment readiness contract", () => {
  it("allows a locally valid configuration even with missing excluded columns", () => { expect(readinessChecks(input()).every(c => c.passed)).toBe(true); });
  it("blocks the earlier dataset while an Excel import is pending", () => {
    const i = { ...input(), pendingImport: true };
    expect(readinessChecks(i).find(c => c.id === "source")!.passed).toBe(false);
    expect(readinessChecks(i).find(c => c.id === "source")!.detail).toContain("pending worksheet import");
    expect(readinessFingerprint(i)).not.toBe(readinessFingerprint(input()));
  });
  it.each(["id", "availability", "roles", "confirmation", "missingness", "parameters", "seed", "backend", "busy"])("detects the %s blocker", kind => {
    const i = input();
    if (kind === "id") delete i.dataset.id;
    if (kind === "availability") i.uploadAvailable = false;
    if (kind === "roles") i.dataset.attributes[0].policy = "Exclude column";
    if (kind === "confirmation") i.confirmed = false;
    if (kind === "missingness") i.dataset.attributes[0] = { ...i.dataset.attributes[0], missing: 1, policy: "Explicit state" };
    if (kind === "parameters") i.config.clusters = 2;
    if (kind === "seed") i.config.seed = -1;
    if (kind === "backend") i.backend = "offline";
    if (kind === "busy") i.busy = true;
    expect(readinessChecks(i).some(c => !c.passed)).toBe(true);
  });
  it("invalidates Python evidence on changes to identity, configuration, roles or policies", () => {
    const original = readinessFingerprint(input());
    for (const change of [(i: ReadinessInput) => { i.config.seed++; }, (i: ReadinessInput) => { i.dataset.id = "new"; },
      (i: ReadinessInput) => { i.dataset.attributes[0].policy = "Exclude column"; }, (i: ReadinessInput) => { i.dataset.attributes[0].role = "Other"; },
      (i: ReadinessInput) => { i.confirmed = false; }, (i: ReadinessInput) => { i.uploadAvailable = false; }]) {
      const changed = input(); change(changed); expect(readinessFingerprint(changed)).not.toBe(original);
    }
  });
  it("requires explicit Python validation before enabling Run", () => {
    const html = renderToStaticMarkup(<RunReadiness />);
    expect(html).toContain("Validate with Python"); expect(html).toContain("Run validated trial");
    expect(html).toContain("Not validated"); expect((html.match(/<button[^>]*disabled/g) ?? []).length).toBe(1);
    expect(state.value.runTrial).not.toHaveBeenCalled();
  });
  it("rejects undefined IL and mismatched Python responses rather than inventing readiness", () => {
    const good = { valid: true, original_deviation: 1, records: 2, released_columns: ["age", "sa"] };
    expect(checkPythonValidation(good, 2)).toBe(good);
    for (const original_deviation of [0, -1, Infinity, NaN]) expect(() => checkPythonValidation({ ...good, original_deviation }, 2)).toThrow();
    expect(() => checkPythonValidation({ ...good, records: 5 }, 2)).toThrow("match");
    expect(() => checkPythonValidation({ ...good, released_columns: [] }, 2)).toThrow("match");
    expect(() => checkPythonValidation({ ...good, valid: false }, 2)).toThrow();
  });
  it("sends current settings to validation, not a trial submission or raw records", async () => {
    const fetch = vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(url === "/api/health" ? { trial_history_revision: 1, import_revision: 3 } : { valid: true, original_deviation: 1, records: 2, released_columns: ["age", "sa"] }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const i = input(); await requestPythonValidation(i);
    expect(fetch.mock.calls[0][0]).toBe("/api/health");
    expect(fetch.mock.calls[1][0]).toBe("/api/datasets/source-1/validate");
    const body = JSON.parse((fetch.mock.calls[1] as unknown as [string, RequestInit])[1].body as string);
    expect(body.parameters).toEqual(i.config); expect(body.schema_confirmed).toBe(true); expect(body).not.toHaveProperty("rows");
  });
  it("explains an outdated backend before attempting validation or a trial", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await expect(requestPythonValidation(input())).rejects.toThrow("restart the updated Python backend");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("trial comparison, filtering and export clarity", () => {
  it("compares distinct matching completed evidence only", () => {
    const a = trial("a"), b = trial("b", 2);
    expect(comparableTrials(a, b)).toBe(true);
    for (const different of [{ ...b, comparison_key: "different" }, { ...b, source_sha256: "other" }, { ...b, records: 9 }, { ...b, id: a.id }, { ...b, status: "failed" as const }]) expect(comparableTrials(a, different)).toBe(false);
  });
  it("does not compare objective values across lambda weights", () => {
    const a = trial("a"), b = trial("b", 2); b.parameters = { ...b.parameters, lambda: .25 };
    const html = renderToStaticMarkup(<TrialComparison trials={[a, b]} selected="b" onSelect={() => {}} />);
    expect(html).toContain("Not compared: different λ"); expect(html).toContain("not compared or ranked");
    expect(html).toContain("Information loss"); expect(html).toContain("HA-exposed records");
  });
  it("does not render comparison metrics for incompatible sources", () => {
    const a = trial("a"), b = { ...trial("b", 2), comparison_key: "other" };
    const html = renderToStaticMarkup(<TrialComparison trials={[a, b]} selected="b" onSelect={() => {}} />);
    expect(html).toContain("not comparable"); expect(html).not.toContain("Information loss");
  });
  it("initializes two distinct trials even if the earlier one is currently selected", () => {
    const html = renderToStaticMarkup(<TrialComparison trials={[trial("a"), trial("b", 2)]} selected="a" onSelect={() => {}} />);
    expect(html).toContain("Information loss"); expect(html).not.toContain("These selections are not comparable");
  });
  it("filters outcomes and search terms without deleting or modifying ledger rows", () => {
    const trials = [trial("a"), { ...trial("b", 2), status: "failed" as const }, { ...trial("c", 3), status: "running" as const }], before = JSON.stringify(trials);
    expect(filterTrials(trials, { query: "", status: "Failed" }).map(t => t.id)).toEqual(["b"]);
    expect(filterTrials(trials, { query: "c", status: "Active" }).map(t => t.id)).toEqual(["c"]);
    expect(JSON.stringify(trials)).toBe(before);
  });
  it("keeps exposure record counts explicit and missing metrics as unavailable", () => {
    expect(exposureLabel(1, 4)).toBe("1 (25.00%)"); expect(exposureLabel(0, 4)).toBe("0 (0.00%)");
    expect(exposureLabel(undefined, 4)).toBe("—"); expect(exposureLabel(5, 4)).toBe("—");
    expect(outcomeExplanation({ status: "failed", error: "No particle satisfying hard k-anonymity" })).toContain("not proof");
    expect(outcomeExplanation({ status: "interrupted" })).toContain("No optimizer checkpoint");
  });
  it("keeps all-trial exports independent of outcome filters and CSV expiry", () => {
    const report = makeReport(); const html = renderToStaticMarkup(<ProjectExports report={report} />);
    for (const text of ["Configuration backup", "All retained trial results", "Selected trial analysis", "Filters on this page do not restrict", "frozen submitted settings", "/api/projects/project/trials/export.json", "/api/projects/project/trials/export.csv"]) expect(html).toContain(text);
    expect(html).toContain("does not reconstruct");
  });
  it("makes the selected trial and no-new-experiment boundary explicit at download", () => {
    const html = renderToStaticMarkup(<ReviewedDownloads report={makeReport({ trial_number: 9 })} availability={{ id: makeReport().run_id, csv_available: false }} />);
    expect(html).toContain("Selected trial: 9"); expect(html).toContain("does not run a new final or held-out experiment");
    expect(html).not.toContain("Download anonymized CSV");
  });
  it("shows a compact searchable history with details and only 25 rows per page", () => {
    state.value.ledger = { trials: Array.from({ length: 60 }, (_, i) => trial(`id-${i}`, i + 1)), total_count: 60, storage_bytes: 1000 };
    const html = renderToStaticMarkup(<TrialHistory />);
    expect(html).toContain("Search trial history"); expect(html).toContain("Trial outcome"); expect(html).toContain("Page 1 of 3");
    expect((html.match(/Details and actions · trial/g) ?? []).length).toBe(25);
  });
});
