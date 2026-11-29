import { apiRequest, requireCurrentInputRevision } from "../../api";
import type { ReadinessInput } from "./readiness";

export type PythonValidation = { valid: boolean; original_deviation: number; records: number; released_columns: string[] };
export function checkPythonValidation(result: PythonValidation, expectedRecords: number) {
  if (result.valid !== true || !Number.isFinite(result.original_deviation) || result.original_deviation <= 0)
    throw new Error("Python did not validate a positive finite original deviation. Review the QIDs before running.");
  if (result.records !== expectedRecords || !Array.isArray(result.released_columns) || !result.released_columns.length || result.released_columns.some(name => typeof name !== "string"))
    throw new Error("Python validation did not match the current dataset. Re-upload or review the configuration before running.");
  return result;
}
export async function requestPythonValidation(input: ReadinessInput) {
  const health = await apiRequest<{ trial_history_revision?: number; import_revision?: number }>("/health");
  if ((health.trial_history_revision ?? 0) < 1) throw new Error("Download old-session results and restart the updated Python backend before validating a new trial. This older backend cannot preserve the required trial history.");
  requireCurrentInputRevision(health);
  const result = await apiRequest<PythonValidation>(`/datasets/${input.dataset.id}/validate`, {
    method: "POST", body: JSON.stringify({ attributes: input.dataset.attributes, parameters: input.config, schema_confirmed: input.confirmed }),
  });
  return checkPythonValidation(result, input.dataset.rows.length);
}
