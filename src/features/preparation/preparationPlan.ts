import type { Attribute } from "../../data";

export function isRetained(a: Attribute) {
  return (a.role === "Quasi-identifier" || a.role === "Sensitive") && a.policy !== "Exclude column";
}

export function policyIssue(a: Attribute): string | null {
  if (!isRetained(a) || !a.missing) return null;
  if (a.policy === "Explicit state" && (a.type === "Categorical" || a.role === "Sensitive")) return null;
  if (a.policy === "Median imputation" && a.type === "Numerical" && a.role === "Quasi-identifier") return null;
  if (a.type === "Numerical" && a.role === "Quasi-identifier") return "Missing numerical QIDs cannot use an explicit category under the current formulation. Supply prepared complete data, exclude this column, or deliberately choose the existing optional median policy.";
  return "Choose an explicit missing state or exclude this column. The current policy does not resolve its missing cells.";
}

export function preparationPlan(attributes: Attribute[]) {
  const retained = attributes.filter(isRetained), excluded = attributes.filter(a => !isRetained(a));
  return { retained, excluded, issues: retained.filter(a => policyIssue(a)),
    qids: retained.filter(a => a.role === "Quasi-identifier"), sensitive: retained.filter(a => a.role === "Sensitive"),
    retainedMissing: retained.reduce((n, a) => n + a.missing, 0),
    excludedMissing: excluded.reduce((n, a) => n + a.missing, 0),
    medianColumns: retained.filter(a => a.policy === "Median imputation") };
}
