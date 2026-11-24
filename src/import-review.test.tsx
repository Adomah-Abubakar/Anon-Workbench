import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ImportCell } from "./features/dataset/ImportCell";
import { ImportNotes } from "./features/dataset/ImportNotes";
import { ImportWarnings } from "./features/dataset/ImportWarnings";

describe("inspectable import cells", () => {
  it("shows formula text without pretending it is a calculated value", () => {
    const html = renderToStaticMarkup(
      <ImportCell
        value=""
        annotation={{
          row_index: 0,
          column: "age",
          coordinate: "FR2",
          kind: "formula_unavailable",
          display: "=2+2",
          formula: "=2+2",
        }}
      />,
    );
    expect(html).toContain("=2+2");
    expect(html).toContain("No saved result");
    expect(html).not.toContain("Missing");
  });
  it("preserves a cached zero and labels saved formula results", () => {
    const html = renderToStaticMarkup(
      <ImportCell
        value="0"
        annotation={{
          row_index: 0,
          column: "age",
          coordinate: "B2",
          kind: "formula_cached",
          display: "=1-1",
          formula: "=1-1",
        }}
      />,
    );
    expect(html).toContain("<span>0</span>");
    expect(html).toContain("Saved formula result");
  });
  it("distinguishes Excel errors from ordinary missingness", () => {
    const html = renderToStaticMarkup(
      <ImportCell
        value=""
        annotation={{
          row_index: 0,
          column: "age",
          coordinate: "B2",
          kind: "cell_error",
          display: "#DIV/0!",
        }}
      />,
    );
    expect(html).toContain("#DIV/0!");
    expect(html).toContain("Cell issue");
    expect(renderToStaticMarkup(<ImportCell value="" />)).toContain("Missing");
  });
  it("shows original-to-workspace column mapping and non-blocking guidance", () => {
    const html = renderToStaticMarkup(
      <ImportNotes
        total={1}
        unavailable={1}
        source={{
          format: "csv",
          header_row: 1,
          notes: ["No columns dropped."],
          columns: [{ position: 2, original: "", name: "Column_2" }],
        }}
      />,
    );
    expect(html).toContain("Viewing and classification are available");
    expect(html).toContain("Original label");
    expect(html).toContain("Column_2");
    expect(html).toContain("Blank");
    expect(html).toContain("Import details (advanced)");
    expect(html).not.toMatch(/<details[^>]*\sopen(?:[\s=>])/);
  });
  it("warns about repeated or blank labels without guessing a different header row", () => {
    const html = renderToStaticMarkup(
      <ImportWarnings
        source={{
          format: "xlsx",
          header_row: 10,
          notes: [],
          columns: [
            { position: 1, original: "No", name: "No" },
            { position: 2, original: "No", name: "No__2" },
            { position: 3, original: "", name: "Column_3" },
          ],
        }}
      />,
    );
    expect(html).toContain("Some column names in row 10 are blank or repeated");
    expect(html).toContain("You can still preview and import");
    expect(html).not.toContain("Position");
    expect(html).not.toContain("No__2");
  });
  it("does not warn about missing headers when users deliberately choose no column names", () => {
    const html = renderToStaticMarkup(
      <ImportWarnings
        source={{
          format: "xlsx",
          header_row: 0,
          notes: [],
          columns: [{ position: 1, original: "", name: "Column_1" }],
        }}
      />,
    );
    expect(html).toContain("Column names are generated");
    expect(html).not.toContain("blank or repeated");
  });
  it("keeps ordinary named headers quiet and surfaces cell issues outside advanced details", () => {
    const source = {
      format: "xlsx" as const,
      header_row: 1,
      notes: [],
      columns: [{ position: 1, original: "Age", name: "Age" }],
    };
    expect(renderToStaticMarkup(<ImportWarnings source={source} />)).toBe("");
    const html = renderToStaticMarkup(
      <ImportWarnings source={source} total={3} unavailable={1} />,
    );
    expect(html).toContain(
      "3 cells contain formulas or cell issues; 1 has no usable result",
    );
    expect(html).toContain("Saved formula results are not recalculated");
  });
});
