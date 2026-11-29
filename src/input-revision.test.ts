import { describe, expect, it, vi } from "vitest";
import { requireCurrentInputRevision } from "./api";
import { requestPythonValidation } from "./features/experiments/pythonValidation";
import { profile } from "./data";

describe("precision-aware backend compatibility", () => {
  it("accepts current input adapters and clearly identifies older ones", () => {
    expect(() => requireCurrentInputRevision({ import_revision: 3 })).not.toThrow();
    expect(() => requireCurrentInputRevision({ import_revision: 4 })).not.toThrow();
    for (const revision of [undefined, 1, 2]) {
      expect(() => requireCurrentInputRevision({ import_revision: revision })).toThrow("restart the updated Python backend");
    }
  });
  it("does not validate or run against an older precision-unchecked backend", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ trial_history_revision: 1, import_revision: 2 }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    try {
      const dataset = { ...profile("synthetic.csv", [{ age: "0", sa: "A" }, { age: "1", sa: "B" }]), id: "source" };
      await expect(requestPythonValidation({ dataset, config: { k: 2, clusters: 1, lambda: .5, population: 2, iterations: 1, seed: 7 }, confirmed: true, backend: "online", busy: false })).rejects.toThrow("precision-safe validation");
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally { vi.unstubAllGlobals(); }
  });
});
