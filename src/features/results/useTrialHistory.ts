import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { apiRequest, ApiError, type RunReport, type RunStatus, type TrialList, type TrialPlot } from "../../api";

export function useTrialHistory({ projectId, backend, selectedRun, setSelectedRun, reports, setReports, activeRun, setActiveRun }: {
  projectId: string | null; backend: string; selectedRun: string; setSelectedRun: Dispatch<SetStateAction<string>>;
  reports: RunReport[]; setReports: Dispatch<SetStateAction<RunReport[]>>;
  activeRun: RunStatus | null; setActiveRun: Dispatch<SetStateAction<RunStatus | null>>;
}) {
  const [ledger, setLedger] = useState<TrialList>({ trials: [], total_count: 0, storage_bytes: 0 });
  const [includeArchived, setIncludeArchived] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [downloadState, setDownloadState] = useState<Pick<RunStatus, "id" | "csv_available" | "csv_expires_at"> | null>(null);
  const scope = useRef(projectId);
  scope.current = projectId;
  const selectedRef = useRef(selectedRun);
  selectedRef.current = selectedRun;
  const requestVersion = useRef(0);
  const refreshHistory = useCallback(async () => {
    if (!projectId || scope.current !== projectId) return;
    const version = ++requestVersion.current;
    const selectionAtStart = selectedRef.current;
    try {
      const result = await apiRequest<TrialList>(`/projects/${projectId}/trials${includeArchived ? "?include_archived=1" : ""}`);
      if (scope.current !== projectId || version !== requestVersion.current) return;
      setLedger(result); setHistoryError("");
      const completed = result.trials.filter(t => t.status === "completed");
      if (selectedRef.current === selectionAtStart && !completed.some(t => t.id === selectedRef.current)) setSelectedRun(completed.at(-1)?.id ?? "");
      const running = result.trials.find(t => t.status === "queued" || t.status === "running");
      if (running) setActiveRun(previous => previous?.id === running.id && previous.status === running.status ? previous : { id: running.id, project_id: projectId, status: running.status });
    } catch (error) {
      if (scope.current === projectId && version === requestVersion.current) setHistoryError(error instanceof ApiError && error.status === 404 ? "Saved project or trial-history endpoint not found. Reopen Saved projects; if Python has not been updated, export old-session results before restarting it." : error instanceof Error ? error.message : "Could not load saved trials.");
      throw error;
    }
  }, [projectId, includeArchived, setSelectedRun, setActiveRun]);

  useEffect(() => {
    setLedger({ trials: [], total_count: 0, storage_bytes: 0 }); setHistoryError(""); setDownloadState(null); setReportLoading(false);
  }, [projectId]);
  useEffect(() => {
    if (!projectId || backend !== "online") return;
    let cancelled = false;
    setHistoryLoading(true);
    void refreshHistory().catch(() => {}).finally(() => { if (!cancelled) setHistoryLoading(false); });
    const timer = window.setInterval(() => { void refreshHistory().catch(() => {}); }, 5000);
    return () => { cancelled = true; requestVersion.current++; window.clearInterval(timer); };
  }, [projectId, backend, refreshHistory]);
  useEffect(() => {
    if (projectId && activeRun && ["completed", "failed", "interrupted"].includes(activeRun.status)) void refreshHistory().catch(() => {});
  }, [projectId, activeRun?.id, activeRun?.status, refreshHistory]);

  useEffect(() => {
    if (!projectId || !selectedRun || backend !== "online") return;
    let cancelled = false;
    // Fetch the selected full report only. The history/graph endpoint returns
    // compact summaries, not every group's full evidence on each polling tick.
    setReportLoading(!reports.some(r => r.run_id === selectedRun));
    void apiRequest<RunStatus>(`/runs/${selectedRun}`).then(result => {
      if (cancelled || scope.current !== projectId) return;
      if (result.report) setReports(previous => [...previous.filter(r => r.run_id !== result.id), result.report!]);
      setDownloadState({ id: result.id, csv_available: result.csv_available, csv_expires_at: result.csv_expires_at });
    }).catch(error => { if (!cancelled) setHistoryError(error.message); }).finally(() => { if (!cancelled) setReportLoading(false); });
    return () => { cancelled = true; };
    // A report is immutable; do not refetch just because the report cache grows.
  }, [projectId, selectedRun, backend, setReports]);

  const comparisonReports: TrialPlot[] = ledger.trials.flatMap(t => t.status === "completed" && t.metrics && t.privacy ? [{
    run_id: t.id, trial_number: t.number, dataset_id: t.dataset_id, dataset_name: t.dataset_name, source_sha256: t.source_sha256,
    records: t.records, seconds: t.seconds ?? 0, comparison_key: t.comparison_key,
    configuration: { parameters: t.parameters }, metrics: t.metrics, privacy: t.privacy,
  }] : []);

  async function archiveTrial(id: string, archived: boolean) {
    await apiRequest(`/runs/${id}/archive`, { method: "PUT", body: JSON.stringify({ archived }) });
    await refreshHistory();
  }
  async function deleteTrial(id: string) {
    if (!window.confirm("Delete this trial's saved report and any in-memory CSV? This cannot be undone. Your source file and project configuration are not deleted.")) return;
    await apiRequest(`/runs/${id}`, { method: "DELETE" });
    setReports(previous => previous.filter(r => r.run_id !== id));
    await refreshHistory();
  }
  const selectedSummary = ledger.trials.find(t => t.id === selectedRun);
  return { ledger, includeArchived, setIncludeArchived, historyError, historyLoading, reportLoading, refreshHistory,
    comparisonReports, archiveTrial, deleteTrial,
    selectedDownload: selectedSummary ? { id: selectedSummary.id, csv_available: selectedSummary.csv_available, csv_expires_at: selectedSummary.csv_expires_at } : downloadState };
}
