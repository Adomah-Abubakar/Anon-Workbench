import type { Parameters } from "../../api";
import { configErrors, type Dataset } from "../../data";
import { preparationPlan } from "../preparation/preparationPlan";

export type ReadinessInput = { dataset: Dataset; config: Parameters; confirmed: boolean; backend: string; uploadAvailable?: boolean; pendingImport?: boolean; busy: boolean };
export function readinessChecks({ dataset, config, confirmed, backend, uploadAvailable, pendingImport, busy }: ReadinessInput) {
  const plan = preparationPlan(dataset.attributes);
  const errors = configErrors(dataset.rows.length, config.k, config.clusters, config.lambda, config.population, config.iterations);
  if (!Number.isInteger(config.seed) || config.seed < 0 || config.seed > 2 ** 32 - 1) errors.push("Seed must be an integer from 0 to 4,294,967,295.");
  const sourceAvailable = !pendingImport && !!dataset.id && !dataset.demo && !dataset.metadata_only && dataset.rows.length > 0 && uploadAvailable !== false;
  return [
    { id: "backend", label: "Python connected", passed: backend === "online", detail: backend === "online" ? "Local Python is available." : "Start or reconnect the local Python service.", page: undefined },
    { id: "source", label: "Source records available", passed: sourceAvailable, detail: pendingImport ? "Finish or cancel the pending worksheet import first. The previous dataset is not the workbook awaiting import." : sourceAvailable ? `${dataset.rows.length.toLocaleString()} source records are loaded in Python.` : "Upload the original records; a saved report alone cannot start a new trial.", page: "Dataset" as const },
    { id: "roles", label: "Effective privacy roles confirmed", passed: confirmed && plan.qids.length > 0 && plan.sensitive.length > 0, detail: `${plan.qids.length} retained QIDs and ${plan.sensitive.length} retained sensitive attributes. At least one of each is required; excluded columns do not count.`, page: "Attributes" as const },
    { id: "preparation", label: "Retained missingness resolved", passed: plan.issues.length === 0, detail: plan.issues.length ? plan.issues.map(a => a.name).join(", ") + " require a supported policy." : "No unresolved retained-column missingness. Excluded columns are ignored.", page: "Preparation" as const },
    { id: "parameters", label: "Parameters satisfy input conditions", passed: errors.length === 0, detail: errors.length ? errors.join(" ") : "Necessary size and parameter conditions hold; optimizer feasibility is not guaranteed.", page: undefined },
    { id: "worker", label: "No other work in this workspace", passed: !busy, detail: busy ? "Wait for the current upload, save or trial to finish." : "Python executes one trial at a time and rejects submission if another local session is busy.", page: undefined },
  ];
}

export function readinessFingerprint(input: ReadinessInput) {
  return JSON.stringify({ id: input.dataset.id, checksum: input.dataset.checksum, records: input.dataset.rows.length,
    attributes: input.dataset.attributes.map(({ name, type, role, policy }) => ({ name, type, role, policy })),
    parameters: input.config, confirmed: input.confirmed, backend: input.backend, available: input.uploadAvailable !== false, pendingImport: !!input.pendingImport });
}
