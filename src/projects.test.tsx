import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { demoDataset } from "./data";
import {
  makeDraft,
  restoreAttributes,
  formatBytes,
  draftSignature,
} from "./features/projects/projectDraft";
import { SavedProjects } from "./features/projects/SavedProjects";
import { WorkspaceProvider } from "./app/WorkspaceContext";

const parameters = {
  k: NaN,
  clusters: -1,
  lambda: 0.2,
  population: 0,
  iterations: 0,
  seed: 42,
};
describe("configuration-only project drafts", () => {
  it("compares server and client drafts independently of JSON key order", () => {
    const draft = makeDraft(demoDataset(), parameters, false, "Attributes");
    const reordered = JSON.parse(
      JSON.stringify(draft, (_key, v) =>
        v && typeof v === "object" && !Array.isArray(v)
          ? Object.fromEntries(Object.entries(v).reverse())
          : v,
      ),
    );
    expect(draftSignature("id", draft)).toBe(draftSignature("id", reordered));
  });
  it("keeps unfinished configuration without copying source values or counts", () => {
    const dataset = demoDataset();
    const draft = makeDraft(dataset, parameters, false, "Attributes");
    expect(Object.keys(draft.attributes[0]).sort()).toEqual([
      "name",
      "policy",
      "role",
      "type",
    ]);
    expect(draft).not.toHaveProperty("rows");
    expect(JSON.parse(JSON.stringify(draft)).parameters.k).toBeNull();
    expect(draft.schema_confirmed).toBe(false);
  });
  it("restores roles and policies while preserving freshly calculated counts", () => {
    const dataset = demoDataset();
    const draft = makeDraft(dataset, parameters, true, "Preparation");
    draft.attributes[0].role = "Identifier";
    dataset.attributes[0].missing = 999;
    const result = restoreAttributes(dataset, draft);
    expect(result[0].role).toBe("Identifier");
    expect(result[0].missing).toBe(999);
  });
  it("refuses a changed column order", () => {
    const dataset = demoDataset();
    const draft = makeDraft(dataset, parameters, false, "Attributes");
    draft.attributes.reverse();
    expect(() => restoreAttributes(dataset, draft)).toThrow("column names");
  });
  it("explains retention and re-upload in the saved projects interface", () => {
    const html = renderToStaticMarkup(
      <WorkspaceProvider>
        <SavedProjects />
      </WorkspaceProvider>,
    );
    expect(html).toContain("Configuration and trial evidence are saved in SQLite");
    expect(html).toContain("re-upload the original data to run again");
    expect(html).toContain("Import configuration backup");
    expect(html).toContain("No autosave version history");
  });
  it("formats storage usage without confusing records and bytes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
  });
});
