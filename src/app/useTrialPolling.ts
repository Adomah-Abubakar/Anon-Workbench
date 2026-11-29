import { useEffect, type Dispatch, type SetStateAction } from "react";
import { ApiError, apiRequest, type RunReport, type RunStatus } from "../api";
import type { WorkflowPage } from "./workflow";
type PollingOptions = {
  activeRun: RunStatus | null;
  setActiveRun: Dispatch<SetStateAction<RunStatus | null>>;
  setReports: Dispatch<SetStateAction<RunReport[]>>;
  setSelectedRun: Dispatch<SetStateAction<string>>;
  setPage: Dispatch<SetStateAction<WorkflowPage>>;
  setTab: Dispatch<SetStateAction<string>>;
  setNotice: Dispatch<SetStateAction<string>>;
};
export function useTrialPolling({
  activeRun,
  setActiveRun,
  setReports,
  setSelectedRun,
  setPage,
  setTab,
  setNotice,
}: PollingOptions) {
  useEffect(() => {
    if (!activeRun || !["queued", "running"].includes(activeRun.status)) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await apiRequest<RunStatus>(`/runs/${activeRun!.id}`);
        if (cancelled) return;
        setActiveRun(result);
        if (result.status === "completed" && result.report) {
          setReports((previous) => [
            ...previous.filter((r) => r.run_id !== result.id),
            result.report!,
          ]);
          setSelectedRun(result.id);
          setPage("Analysis");
          setTab("Comparison");
          setNotice(
            "Python trial completed. These metrics were computed from your prepared dataset; review the evidence before downloading.",
          );
        } else if (result.status === "failed" || result.status === "interrupted") {
          setNotice(result.error ?? "The optimizer did not produce a result.");
        } else timer = setTimeout(poll, 600);
      } catch (cause) {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 404) {
          setActiveRun({
            id: activeRun!.id,
            status: "failed",
            error: cause.message,
          });
          setNotice(
            "The backend no longer has this run. It may have restarted; upload the CSV again before retrying.",
          );
          return;
        }
        setNotice(
          `${cause instanceof Error ? cause.message : "Run status unavailable."} Retrying while the trial may still be running.`,
        );
        timer = setTimeout(poll, 3000);
      }
    }
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeRun?.id, activeRun?.status]);
}
