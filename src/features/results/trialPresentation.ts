import type { TrialSummary } from "../../api";

export type TrialFilter = { query: string; status: string };
export function filterTrials(trials: TrialSummary[], filter: TrialFilter) {
  const query = filter.query.trim().toLocaleLowerCase();
  return trials.filter(t => (filter.status === "All outcomes" || (filter.status === "Active" ? ["queued", "running"].includes(t.status) : t.status === filter.status.toLocaleLowerCase()))
    && `${t.number} ${t.id} ${t.dataset_name} ${t.status} ${t.parameters.k} ${t.parameters.clusters} ${t.parameters.lambda}`.toLocaleLowerCase().includes(query));
}
export function comparableTrials(a: TrialSummary, b: TrialSummary) {
  return a.id !== b.id && a.status === "completed" && b.status === "completed" && a.records > 0
    && a.records === b.records && !!a.comparison_key && a.comparison_key === b.comparison_key && a.source_sha256 === b.source_sha256;
}
export function exposureLabel(count: number | undefined, records: number) {
  return count === undefined || !Number.isFinite(count) || count < 0 || count > records || records <= 0
    ? "—" : `${count.toLocaleString()} (${(100 * count / records).toFixed(2)}%)`;
}
export function outcomeExplanation(t: Pick<TrialSummary, "status" | "error">) {
  if (t.status === "interrupted") return "Python stopped before completion. No optimizer checkpoint was saved; rerunning is an explicit new trial.";
  if (t.status !== "failed") return "";
  if (/memory/i.test(t.error ?? "")) return "The local run encountered a resource limit. Review machine resources and search size before explicitly retrying.";
  if (/no.*feasible|no particle satisfying|hard k-anonymity/i.test(t.error ?? "")) return "This stochastic search did not find an acceptable particle. This is not proof that every possible configuration is infeasible. Review the settings; a retry is not guaranteed to succeed and k is not relaxed automatically.";
  return "No completed scientific result was produced. Review the recorded message and configuration before explicitly retrying. Missing metrics are not zeros.";
}
