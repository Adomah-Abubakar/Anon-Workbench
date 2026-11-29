import { AlertCircle } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";

export function DatasetBanner() {
  const { dataset, backend, reports, ledger, uploadExpiresAt, uploadAvailable } = useWorkspace();
  const completed = ledger?.trials.filter(t => t.status === "completed").length ?? reports.length;

  return (
    <div className={`info-banner ${dataset.demo ? "" : "real"}`}>
      <span>
        <AlertCircle size={17} />
        {dataset.demo
          ? "Illustrative data — design preview only"
          : dataset.metadata_only ? "Saved project — records not loaded" : backend === "online"
            ? "Local Python API connected — real dataset"
            : "Local Python API unavailable — check the service"}
      </span>
      <span>
        {dataset.demo
          ? "Explore the workspace"
          : dataset.metadata_only ? "View saved analyses or re-upload to run again" : !uploadAvailable ? "Upload no longer available in Python — re-upload before another trial" : uploadExpiresAt ? `Upload idle expiry: ${new Date(uploadExpiresAt * 1000).toLocaleString()}` : completed
            ? `${completed} completed Python trial(s)`
            : "No anonymization has been performed"}
      </span>
    </div>
  );
}
