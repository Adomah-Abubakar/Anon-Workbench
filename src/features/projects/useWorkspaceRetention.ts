import { useEffect, useState } from "react";
import { apiRequest, type WorkspaceRetention } from "../../api";

export function useWorkspaceRetention(backend: string, projectId: string | null, datasetId?: string, workbookId?: string) {
  const [retentionPolicy, setRetentionPolicy] = useState<WorkspaceRetention | null>(null);
  const [uploadExpiresAt, setUploadExpiresAt] = useState<number | null>(null);
  const [uploadAvailable, setUploadAvailable] = useState(true);
  const [retentionError, setRetentionError] = useState("");
  useEffect(() => {
    if (backend !== "online") return;
    let cancelled = false;
    void apiRequest<WorkspaceRetention>("/workspace/settings").then(value => { if (!cancelled) setRetentionPolicy(value); }).catch(error => { if (!cancelled) setRetentionError(error.message); });
    return () => { cancelled = true; };
  }, [backend]);
  useEffect(() => {
    if (backend !== "online" || !(projectId || datasetId || workbookId)) return;
    let cancelled = false;
    async function heartbeat() {
      try {
        const result = await apiRequest<{ dataset_available: boolean; upload_expires_at: number | null }>("/workspace/heartbeat", {
          method: "POST", body: JSON.stringify({ ...(projectId ? { project_id: projectId } : {}), ...(datasetId ? { dataset_id: datasetId } : {}), ...(workbookId ? { workbook_id: workbookId } : {}) }),
        });
        if (!cancelled) { setUploadExpiresAt(result.upload_expires_at); setUploadAvailable(!datasetId || result.dataset_available); setRetentionError(""); }
      } catch (error) { if (!cancelled) setRetentionError(error instanceof Error ? error.message : "Workspace heartbeat failed."); }
    }
    void heartbeat();
    const timer = window.setInterval(heartbeat, 60000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [backend, projectId, datasetId, workbookId]);
  async function saveRetentionPolicy(value: WorkspaceRetention) {
    const saved = await apiRequest<WorkspaceRetention>("/workspace/settings", { method: "PUT", body: JSON.stringify(value) });
    setRetentionPolicy(saved); setRetentionError("");
  }
  return { retentionPolicy, saveRetentionPolicy, retentionError, uploadExpiresAt, uploadAvailable };
}
