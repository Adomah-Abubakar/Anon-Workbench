import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DatasetPage } from "./pages/DatasetPage";

const workspace = vi.hoisted(() => ({
  dataset: { attributes: [{}] },
  workbook: null as null | { id: string },
  backend: "online",
  uploading: false,
  busy: false,
  excelError: "",
  excelPreview: null as null | { records: number },
  go: vi.fn(),
  loadFile: vi.fn(),
}));
vi.mock("./app/WorkspaceContext", () => ({ useWorkspace: () => workspace }));
vi.mock("./components/WorkspaceStats", () => ({
  WorkspaceStats: () => <section>Active dataset statistics</section>,
}));
vi.mock("./features/dataset/DataPreview", () => ({
  DataPreview: () => <section>Active dataset preview</section>,
}));
vi.mock("./features/dataset/ExcelImport", () => ({
  ExcelImport: () =>
    workspace.workbook ? <section>Pending Excel worksheet</section> : null,
}));
vi.mock("./features/dataset/CsvImportSettings", () => ({
  CsvImportSettings: () => <details>CSV settings</details>,
}));

describe("dataset page import boundary", () => {
  beforeEach(() => {
    workspace.dataset = { attributes: [{}] };
    workspace.workbook = null;
    workspace.excelPreview = null;
    workspace.excelError = "";
  });
  it("does not show statistics or a fake preview before a dataset is imported", () => {
    workspace.dataset = { attributes: [] };
    const html = renderToStaticMarkup(<DatasetPage />);
    expect(html).toContain("Choose CSV or Excel");
    expect(html).not.toContain("Active dataset statistics");
    expect(html).not.toContain("Active dataset preview");
  });
  it("shows active dataset cards, preview and classification when no import is pending", () => {
    const html = renderToStaticMarkup(<DatasetPage />);
    expect(html).toContain("Active dataset statistics");
    expect(html).toContain("Active dataset preview");
    expect(html).toContain("Classify attributes");
  });
  it("hides the old dataset even before the pending worksheet has a preview", () => {
    workspace.workbook = { id: "pending" };
    const html = renderToStaticMarkup(<DatasetPage />);
    expect(html).toContain("Pending Excel worksheet");
    expect(html).not.toContain("Active dataset statistics");
    expect(html).not.toContain("Active dataset preview");
    expect(html).not.toContain("Classify attributes");
  });
  it("keeps old cards hidden after preview errors or header changes", () => {
    workspace.workbook = { id: "pending" };
    workspace.excelError = "Select a readable worksheet";
    expect(renderToStaticMarkup(<DatasetPage />)).not.toContain(
      "Active dataset preview",
    );
    workspace.excelError = "";
    workspace.excelPreview = { records: 6 };
    expect(renderToStaticMarkup(<DatasetPage />)).not.toContain(
      "Active dataset statistics",
    );
  });
  it("restores the active view after cancellation or successful import clears the pending workbook", () => {
    workspace.workbook = { id: "pending" };
    expect(renderToStaticMarkup(<DatasetPage />)).not.toContain(
      "Classify attributes",
    );
    workspace.workbook = null;
    const html = renderToStaticMarkup(<DatasetPage />);
    expect(html).toContain("Active dataset statistics");
    expect(html).toContain("Active dataset preview");
    expect(html).toContain("Classify attributes");
  });
});
