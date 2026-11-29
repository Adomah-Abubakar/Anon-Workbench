import type { Dataset } from "../data";
import type { RunStatus } from "../api";
import type { WorkflowPage } from "./workflow";
import { preparationPlan } from "../features/preparation/preparationPlan";

export function workflowGuide({ dataset, confirmed, pendingImport, uploadAvailable, activeRun, trialCount, completedCount = 0 }: {
  dataset: Dataset; confirmed: boolean; pendingImport: boolean; uploadAvailable: boolean;
  activeRun: RunStatus | null; trialCount: number; completedCount?: number;
}): { title: string; description: string; action: string; page: WorkflowPage } {
  if (pendingImport) return { title: "Finish importing your worksheet", description: "Preview the selected sheet and header row, then confirm the import.", action: "Continue import", page: "Dataset" };
  if (dataset.demo || (!dataset.id && !dataset.metadata_only)) return { title: "Start with your research data", description: "Create a project from a CSV or Excel file, or open a saved project below.", action: "Choose a dataset", page: "Dataset" };
  if (activeRun && ["queued", "running"].includes(activeRun.status)) return { title: "Your trial is in progress", description: "Keep Python running. Progress and saved trial history are available in Analysis.", action: "View trial progress", page: "Analysis" };
  if (dataset.metadata_only || !uploadAvailable) return trialCount > 0
    ? { title: "Your saved trial history is ready", description: "View previous outcomes now. Re-upload the original dataset only to inspect records or run another trial.", action: completedCount > 0 ? "View saved analyses" : "View trial history", page: "Analysis" }
    : { title: "Load the original dataset to continue", description: "Your configuration is saved. Re-upload the matching file to restore the attribute register.", action: "Re-upload original dataset", page: "Dataset" };
  const plan = preparationPlan(dataset.attributes);
  const retained = plan.retained;
  if (!confirmed || !retained.some(a => a.role === "Quasi-identifier") || !retained.some(a => a.role === "Sensitive")) return { title: "Confirm your attribute classifications", description: "Review data types and choose the identifiers, quasi-identifiers and sensitive attributes.", action: "Continue classification", page: "Attributes" };
  const unresolved = plan.issues.length > 0;
  if (unresolved) return { title: "Review missing-value decisions", description: "Some retained attributes need a supported policy before a trial can run. Excluded columns do not block this step.", action: "Review preparation", page: "Preparation" };
  if (activeRun && ["failed", "interrupted"].includes(activeRun.status)) return { title: "Review the last trial outcome", description: "The last trial did not complete. Read its saved explanation before deciding whether to change settings or retry.", action: "View trial history", page: "Analysis" };
  if (trialCount > 0 && !completedCount) return { title: "Review your previous trial outcomes", description: "No completed result is available in the current history view. Review unsuccessful outcomes or include archived trials before deciding what to run next.", action: "View trial history", page: "Analysis" };
  return completedCount > 0
    ? { title: "Compare your completed trials", description: "Review privacy and information loss before selecting a trial for download. You can also configure another experiment.", action: "View analysis", page: "Analysis" }
    : { title: "Configure your first trial", description: "Attribute roles are confirmed and no unresolved retained-column missingness was detected. Python will validate your configuration before running.", action: "Configure experiment", page: "Experiments" };
}
