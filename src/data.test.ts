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
  it("accepts user-controlled local trial sizes above the former caps", () => {
    expect(configErrors(1485, 10, 40, 0.0000001, 100, 100)).toEqual([]);
    expect(configErrors(1485, 10, 60, 0.0000001, 101, 101)).toEqual([]);
    expect(configErrors(1485, 10, 40, 0.0000001, 1_000_000, 1_000_000)).toEqual(
      [],
    );
  });
  it("still rejects invalid search inputs without imposing size caps", () => {
    expect(configErrors(1485, 10, 40, 0.5, 1, 100)).toContain(
      "Population must be an integer of at least 2.",
    );
    expect(configErrors(1485, 10, 40, 0.5, 100, 0)).toContain(
      "Iterations must be a positive integer.",
    );
    expect(configErrors(1485, 10, 40.5, 0.5, 100, 100)).toContain(
      "Cluster count must be a positive integer.",
    );
  });
  it("uses demonstrative eligibility consistently", () => {
    expect(eligible(candidates[0])).toBe(true);
    expect(eligible(candidates[1])).toBe(false);
    const d = demoDataset();
    expect(d.rows).toHaveLength(2400);
    expect(d.attributes.filter((a) => a.role === "Sensitive")).toHaveLength(12);
  });
});
