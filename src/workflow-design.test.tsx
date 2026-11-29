import { describe, expect, it, beforeEach, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { WorkspaceState } from "./app/useWorkspaceState";
import { workflowGuide } from "./app/workflowGuide";
import { emptyDataset, profile, type Attribute, type Dataset } from "./data";
import { classifyAttributes, filterAttributes, attributePage, defaultRegisterFilters } from "./features/attributes/attributeRegister";
import { OverviewPage } from "./pages/OverviewPage";
import { ProjectStatus } from "./components/ProjectStatus";
import { AttributeRegister } from "./features/attributes/AttributeRegister";
import { AttributeTable } from "./features/attributes/AttributeTable";
import { BulkClassification } from "./features/attributes/BulkClassification";
import { DemoPreview } from "./features/demo/DemoPreview";

const state = vi.hoisted(() => ({ value: {} as WorkspaceState }));
vi.mock("./app/WorkspaceContext", () => ({ useWorkspace: () => state.value }));

function dataset(): Dataset {
  const d = profile("sample.csv", [{ age: "31", district: "North", diagnosis: "A", notes: "private" }, { age: "42", district: "", diagnosis: "B", notes: "" }]);
  return { ...d, id: "upload-1", attributes: d.attributes.map(a => ({ ...a, role: a.name === "age" || a.name === "district" ? "Quasi-identifier" : a.name === "diagnosis" ? "Sensitive" : "Other" })) };
}
beforeEach(() => {
  const data = dataset();
  state.value = { dataset: data, confirmed: false, workbook: null, backend: "online", busy: false, uploadAvailable: true,
    activeRun: null, ledger: { trials: [], total_count: 0, storage_bytes: 0 }, page: "Overview", catalog: { projects: [], configuration_bytes: 0, database_bytes: 0 },
    qids: data.attributes.filter(a => a.role === "Quasi-identifier"), sas: data.attributes.filter(a => a.role === "Sensitive"),
    saveStatus: "Saved", projectError: "", project: null, pendingProject: null, reports: [],
    startNewProject: vi.fn(), updateAttribute: vi.fn(), updateAttributes: vi.fn(), go: vi.fn(), setTab: vi.fn(), setNotice: vi.fn(), flushDraft: vi.fn(), exportProjectBackup: vi.fn() } as unknown as WorkspaceState;
});

describe("state-aware next step", () => {
  function guide(overrides: Partial<Parameters<typeof workflowGuide>[0]> = {}) {
    return workflowGuide({ dataset: dataset(), confirmed: true, pendingImport: false, uploadAvailable: true, activeRun: null, trialCount: 0, ...overrides });
  }
  it("starts empty without inventing a demo project", () => {
    expect(emptyDataset().rows).toEqual([]);
    expect(emptyDataset().demo).toBe(false);
    expect(guide({ dataset: emptyDataset() }).page).toBe("Dataset");
  });
  it("prioritizes pending worksheet import", () => { expect(guide({ pendingImport: true }).action).toBe("Continue import"); });
  it("requires real role confirmation", () => { expect(guide({ confirmed: false }).page).toBe("Attributes"); });
  it("flags unresolved retained columns but not excluded columns", () => {
    expect(guide().page).toBe("Preparation");
    const d = dataset();
    d.attributes.find(a => a.name === "district")!.policy = "Exclude column";
    expect(guide({ dataset: d }).page).toBe("Experiments");
  });
  it("does not regard an unsupported numerical missing-state policy as ready", () => {
    const d = dataset(); d.attributes[0] = { ...d.attributes[0], missing: 1, policy: "Explicit state" };
    d.attributes[1].policy = "Exclude column";
    expect(guide({ dataset: d }).page).toBe("Preparation");
    d.attributes[0].policy = "Median imputation";
    expect(guide({ dataset: d }).page).toBe("Experiments");
  });
  it("can open history without source records, and never invents a completed result", () => {
    const d = { ...emptyDataset(), metadata_only: true };
    expect(guide({ dataset: d, trialCount: 2 }).action).toBe("View trial history");
    expect(guide({ dataset: d, trialCount: 2, completedCount: 1 }).action).toBe("View saved analyses");
    expect(guide({ dataset: d }).page).toBe("Dataset");
  });
  it("recognizes an active trial even in a metadata-only saved project", () => {
    expect(guide({ dataset: { ...emptyDataset(), metadata_only: true }, activeRun: { id: "run-1", status: "running" } }).action).toBe("View trial progress");
  });
  it("does not recommend comparing failed-only trials as completed results", () => {
    const d = dataset(); d.attributes[1].policy = "Explicit state";
    expect(guide({ dataset: d, trialCount: 3 }).action).toBe("View trial history");
    expect(guide({ dataset: d, trialCount: 3, completedCount: 1 }).action).toBe("View analysis");
  });
});

describe("explicit classification and bounded table rendering", () => {
  it("combines name, role, type and missingness filters without mutating the register", () => {
    const d = dataset(), before = JSON.stringify(d);
    expect(filterAttributes(d.attributes, { ...defaultRegisterFilters, query: " DIST ", role: "Quasi-identifier", type: "Categorical", missingOnly: true }).map(a => a.name)).toEqual(["district"]);
    expect(filterAttributes(d.attributes, { ...defaultRegisterFilters, query: "not-there" })).toEqual([]);
    expect(JSON.stringify(d)).toBe(before);
  });
  it("changes only the selected names, preserving policies, counts, source order and raw rows", () => {
    const d = dataset(), before = JSON.stringify(d);
    const changed = classifyAttributes(d, ["district"], { role: "Sensitive" });
    expect(changed.attributes[1]).toEqual({ ...d.attributes[1], role: "Sensitive" });
    expect(changed.attributes[0]).toBe(d.attributes[0]);
    expect(changed.attributes[2]).toBe(d.attributes[2]);
    expect(changed.rows).toBe(d.rows);
    expect(changed.attributes.map(a => a.name)).toEqual(d.attributes.map(a => a.name));
    expect(JSON.stringify(d)).toBe(before);
  });
  it("can set role and type together without accepting extra patch fields", () => {
    const d = dataset();
    const changed = classifyAttributes(d, ["age"], { type: "Categorical", role: "Sensitive", missing: 999 } as unknown as Partial<Attribute>);
    expect(changed.attributes[0].type).toBe("Categorical");
    expect(changed.attributes[0].role).toBe("Sensitive");
    expect(changed.attributes[0].missing).toBe(d.attributes[0].missing);
  });
  it("keeps unknown selections, empty patches and already-matching classifications unchanged", () => {
    const d = dataset();
    expect(classifyAttributes(d, ["unknown"], { role: "Sensitive" })).toBe(d);
    expect(classifyAttributes(d, ["age"], {})).toBe(d);
    expect(classifyAttributes(d, ["age"], { role: "Quasi-identifier" })).toBe(d);
  });
  it("clamps pages after filtering and never truncates the full register", () => {
    const d = dataset(); const attributes = Array.from({ length: 1500 }, (_, i) => ({ ...d.attributes[0], name: `column_${i}` }));
    const page = attributePage(attributes, 29);
    expect(page.rows).toHaveLength(50);
    expect(page.rows[49].name).toBe("column_1499");
    expect(attributePage(attributes.slice(0, 3), 29).page).toBe(0);
    expect(attributePage([], 99).rows).toEqual([]);
    expect(attributes).toHaveLength(1500);
  });
  it("limits a select-shown bulk edit to the current page", () => {
    const d = dataset(); d.attributes = Array.from({ length: 106 }, (_, i) => ({ ...d.attributes[0], name: `column_${i}` }));
    const visible = attributePage(d.attributes, 1).rows;
    const changed = classifyAttributes(d, visible.map(a => a.name), { role: "Sensitive" });
    expect(changed.attributes.filter(a => a.role === "Sensitive")).toHaveLength(50);
    expect(changed.attributes[0]).toBe(d.attributes[0]);
    expect(changed.attributes[100]).toBe(d.attributes[100]);
  });
});

describe("workflow design components", () => {
  it("shows distinct entry actions and a project-specific continuation", () => {
    const html = renderToStaticMarkup(<OverviewPage />);
    for (const text of ["New project", "Open saved project", "Explore demo", "Continue classification"]) expect(html).toContain(text);
    expect(html).not.toContain("Candidate configurations");
  });
  it("keeps the demo standalone and clearly illustrative", () => {
    const original = JSON.stringify(state.value.dataset);
    const html = renderToStaticMarkup(<DemoPreview onClose={() => {}} />);
    expect(html).toContain("Illustrative only");
    expect(html).toContain("does not change your project");
    expect(html).not.toContain("sample.csv");
    expect(JSON.stringify(state.value.dataset)).toBe(original);
    expect(state.value.startNewProject).not.toHaveBeenCalled();
  });
  it("renders one compact project status, with backup explanations collapsed", () => {
    const html = renderToStaticMarkup(<ProjectStatus />);
    expect(html).toContain('aria-label="Project status"');
    expect(html).toContain("Records loaded");
    expect(html).toContain("Configuration: Saved");
    expect(html).toContain("Backup configuration");
    expect(html).not.toMatch(/<details[^>]*\sopen(?:[\s=>])/);
  });
  it("keeps saving failures prominent and distinguishes records not loaded from expired", () => {
    state.value.projectError = "Disk unavailable";
    state.value.dataset.metadata_only = true;
    const html = renderToStaticMarkup(<ProjectStatus />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Disk unavailable");
    expect(html).toContain("Records not loaded");
  });
  it("does not label a pending workbook as saved or imported", () => {
    state.value.workbook = { id: "pending", name: "new.xlsx", format: "xlsx", sheets: [], notes: [] };
    const html = renderToStaticMarkup(<ProjectStatus />);
    expect(html).toContain("Import pending");
    expect(html).toContain("new.xlsx");
    expect(html).not.toContain("Configuration: Saved");
  });
  it("provides search, filters, explicit row selection and page controls", () => {
    const html = renderToStaticMarkup(<AttributeRegister />);
    for (const text of ["Search attributes", "All roles", "All types", "With missing values", "Select all 4 shown attributes", "Previous attributes", "Next attributes", "Changing filters or pages clears the selection"]) expect(html).toContain(text);
    expect(html).not.toContain("Apply to 4 selected");
  });
  it("renders at most 50 attributes on a 1500-column register without discarding others", () => {
    state.value.dataset.attributes = Array.from({ length: 1500 }, (_, i) => ({ ...dataset().attributes[0], name: `column_${i}` }));
    const html = renderToStaticMarkup(<AttributeRegister />);
    expect((html.match(/aria-label="Select attribute column_/g) ?? []).length).toBe(50);
    expect(html).toContain("1500 total");
    expect(html).toContain("Page 1 of 30");
    expect(html).not.toContain('aria-label="Select attribute column_50"');
  });
  it("marks a partially selected shown page and names each selection accessibly", () => {
    const html = renderToStaticMarkup(<AttributeTable rows={dataset().attributes} selected={new Set(["age"])} busy={false} onToggle={() => {}} onTogglePage={() => {}} onUpdate={() => {}} />);
    expect(html).toContain('aria-checked="mixed"');
    expect(html).toContain('aria-label="Select attribute age"');
    expect(html).toContain('scope="row"');
  });
  it("requires an explicit bulk choice and apply action", () => {
    const html = renderToStaticMarkup(<BulkClassification count={3} busy={false} onApply={() => {}} onClear={() => {}} />);
    expect(html).toContain("Keep current roles");
    expect(html).toContain("Apply to 3 selected");
    expect(html).toContain("Only selected rows on the current page will change");
    expect(html).toMatch(/<button[^>]*disabled/);
  });
});
