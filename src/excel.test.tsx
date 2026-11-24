import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExcelImport } from "./features/dataset/ExcelImport";
import type { Dataset } from "./data";

const state = vi.hoisted(() => ({
  workbook: null as null | {
    name: string;
    sheets: { name: string; hidden: boolean }[];
    notes: string[];
  },
  worksheet: "Research table",
  headerRow: "2",
  noColumnNames: false,
  busy: false,
  excelError: "",
  acknowledged: false,
  excelPreview: null as null | {
    records: number;
    attributes: { name: string }[];
    rows: Record<string, string>[];
    source_import?: Dataset["source_import"];
  },
  selectWorksheet: vi.fn(),
  selectHeaderRow: vi.fn(),
  selectNoColumnNames: vi.fn(),
  setAcknowledged: vi.fn(),
  previewExcel: vi.fn(),
  importExcel: vi.fn(),
  dismissExcel: vi.fn(),
}));
vi.mock("./app/WorkspaceContext", () => ({ useWorkspace: () => state }));

describe("Excel import review", () => {
  beforeEach(() => {
    state.workbook = {
      name: "synthetic.xlsx",
      sheets: [
        { name: "Research table", hidden: false },
        { name: "Hidden", hidden: true },
      ],
      notes: ["Blank cells stay missing."],
    };
    state.excelPreview = null;
    state.excelError = "";
    state.acknowledged = false;
    state.noColumnNames = false;
    state.headerRow = "2";
  });
  it("does not show an import panel without a workbook", () => {
    state.workbook = null;
    expect(renderToStaticMarkup(<ExcelImport />)).toBe("");
  });
  it("offers sheet and header selection without importing automatically", () => {
    const html = renderToStaticMarkup(<ExcelImport />);
    expect(html).toContain('aria-label="Excel worksheet"');
    expect(html).toContain('aria-label="Row containing column names"');
    expect(html).toContain("My sheet has no column names");
    expect(html).not.toContain("Use 0");
    expect(html).toContain("Hidden (hidden)");
    expect(html).toContain("Preview worksheet");
    expect(html).not.toContain("Import selected worksheet");
  });
  it("distinguishes missing cells from zero and escapes untrusted cell text", () => {
    state.excelPreview = {
      records: 2,
      attributes: [{ name: "age" }, { name: "note" }],
      rows: [
        { age: "0", note: "<script>not code</script>" },
        { age: "", note: "text" },
      ],
    };
    const html = renderToStaticMarkup(<ExcelImport />);
    expect(html).toContain("<td>0</td>");
    expect(html).toContain("<em>Missing</em>");
    expect(html).toContain("&lt;script&gt;not code&lt;/script&gt;");
    expect(html).toContain("I have checked the worksheet preview");
    expect(html).toMatch(
      /<button[^>]*disabled[^>]*>Import selected worksheet<\/button>/,
    );
  });
  it("shows actionable import errors inline", () => {
    state.excelError = "Could not read this workbook. Check the file format.";
    expect(renderToStaticMarkup(<ExcelImport />)).toContain('role="alert"');
    expect(renderToStaticMarkup(<ExcelImport />)).toContain(state.excelError);
  });
  it("shows the data table before collapsed technical details", () => {
    state.excelPreview = {
      records: 1,
      attributes: [{ name: "Column_1" }],
      rows: [{ Column_1: "A" }],
      source_import: {
        format: "xlsx",
        header_row: 1,
        worksheet: "Research table",
        notes: [],
        columns: [{ position: 1, original: "", name: "Column_1" }],
      },
    };
    const html = renderToStaticMarkup(<ExcelImport />);
    expect(html.indexOf('aria-label="Excel worksheet preview"')).toBeLessThan(
      html.indexOf("Import details (advanced)"),
    );
    expect(html).toContain("Some column names in row 1 are blank or repeated");
    expect(html).toContain("Original label");
    expect(html).not.toMatch(/<details[^>]*\sopen(?:[\s=>])/);
  });
  it("makes the no-column-names choice explicit and disables row input", () => {
    state.noColumnNames = true;
    const html = renderToStaticMarkup(<ExcelImport />);
    expect(html).toMatch(
      /aria-label="Row containing column names"[^>]*disabled/,
    );
    expect(html).toContain("My sheet has no column names");
    expect(html).not.toContain("Use 0");
  });
});
