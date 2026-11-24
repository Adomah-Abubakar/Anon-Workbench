import { X } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";

export function WorkspaceNotifications() {
  const { notice, setNotice, activeRun, config } = useWorkspace();
  return (
    <>
      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {activeRun && ["queued", "running"].includes(activeRun.status) && (
        <div className="panel job-progress" role="status">
          <strong>Python trial {activeRun.status}</strong>
          <progress
            aria-label="Scientific trial progress"
            value={activeRun.progress?.iteration ?? 0}
            max={activeRun.progress?.total ?? config.iterations}
          />
          <span>
            {activeRun.progress
              ? `Iteration ${activeRun.progress.iteration} of ${activeRun.progress.total} · best objective ${activeRun.progress.best_objective.toFixed(6)}`
              : "Waiting for the first feasible particle…"}
          </span>
        </div>
      )}
    </>
  );
}
