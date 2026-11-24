import { AlertCircle } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";

export function DatasetBanner() {
  const { dataset, backend, reports } = useWorkspace();

  return (
    <div className={`info-banner ${dataset.demo ? "" : "real"}`}>
      <span>
        <AlertCircle size={17} />
        {dataset.demo
          ? "Illustrative data — design preview only"
          : backend === "online"
            ? "Local Python API connected — real dataset"
            : "Local Python API unavailable — check the service"}
      </span>
      <span>
        {dataset.demo
          ? "Explore the workspace"
          : reports.length
            ? `${reports.length} completed Python trial(s)`
            : "No anonymization has been performed"}
      </span>
    </div>
  );
}
