import { describe, it, expect } from "vitest";
import {
  configErrors,
  profile,
  demoDataset,
  eligible,
  candidates,
} from "./data";
describe("dataset preparation contracts", () => {
  it("profiles missingness and categories without assigning privacy roles", () => {
    const d = profile("test", [
      { age: "20", code: "A" },
      { age: "", code: "B" },
    ]);
    expect(d.attributes[0]).toMatchObject({
      type: "Numerical",
      missing: 1,
      role: "Other",
      policy: "Unresolved",
    });
    expect(d.attributes[1]).toMatchObject({ type: "Categorical", distinct: 2 });
  });
  it("does not claim empty columns are numeric", () =>
    expect(profile("test", [{ a: "" }]).attributes[0].type).toBe(
      "Categorical",
    ));
  it("rejects infeasible assignments and non-finite weights", () => {
    expect(configErrors(100, 20, 6, 0.01, 100, 100)).toHaveLength(1);
    expect(configErrors(100, 5, 6, NaN, 100, 100)).toHaveLength(1);
  });
  it("uses demonstrative eligibility consistently", () => {
    expect(eligible(candidates[0])).toBe(true);
    expect(eligible(candidates[1])).toBe(false);
    const d = demoDataset();
    expect(d.rows).toHaveLength(2400);
    expect(d.attributes.filter((a) => a.role === "Sensitive")).toHaveLength(12);
  });
});
