import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ExperimentsPage } from "./pages/ExperimentsPage";

const state = vi.hoisted(() => ({
  dataset: { id: "uploaded", demo: false, rows: new Array(1485), attributes: [
    { name: "age", type: "Numerical", role: "Quasi-identifier", missing: 0, distinct: 100, policy: "Explicit state" },
    { name: "diagnosis", type: "Categorical", role: "Sensitive", missing: 0, distinct: 2, policy: "Explicit state" },
  ] },
  confirmed: true,
  backend: "online",
  busy: false,
  config: {
    k: 10,
    clusters: 60,
    population: 101,
    iterations: 101,
    lambda: 0.0000001,
    seed: 7,
  },
  errors: [],
  qids: [{}],
  sas: [{}],
  unresolved: [],
  setConfig: vi.fn(),
  exportConfig: vi.fn(),
  runTrial: vi.fn(),
}));
vi.mock("./app/WorkspaceContext", () => ({ useWorkspace: () => state }));

describe("local execution resource guidance", () => {
  it("warns about machine resources without disabling a valid large configuration", () => {
    const html = renderToStaticMarkup(<ExperimentsPage />);
    expect(html).toContain('aria-label="Local execution resources"');
    expect(html).toContain("no fixed trial-size caps");
    expect(html).toContain("consume substantial CPU and memory");
    expect(html).toContain("one trial at a time");
    expect(html).not.toMatch(
      /<button[^>]*disabled[^>]*>Validate with Python/,
    );
    expect(html).not.toContain("at most 50");
    expect(html).not.toContain('max="100"');
    expect(html).toContain("Run validated trial");
  });
});
