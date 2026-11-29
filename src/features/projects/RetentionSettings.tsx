import { useEffect, useState } from "react";
import { Button } from "@heroui/react";
import { useWorkspace } from "../../app/WorkspaceContext";

export function RetentionSettings() {
  const { retentionPolicy, saveRetentionPolicy, retentionError } = useWorkspace();
  const [idle, setIdle] = useState("12"), [artifact, setArtifact] = useState("12");
  const [saving, setSaving] = useState(false), [message, setMessage] = useState("");
  useEffect(() => { if (retentionPolicy) { setIdle(String(retentionPolicy.idle_hours)); setArtifact(String(retentionPolicy.artifact_hours)); } }, [retentionPolicy]);
  async function save() {
    setSaving(true); setMessage("");
    try { await saveRetentionPolicy({ idle_hours: Number(idle), artifact_hours: Number(artifact) }); setMessage("Retention settings saved for this browser workspace."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not save retention settings."); }
    finally { setSaving(false); }
  }
  return <section aria-label="Workspace retention"><h3>Data retention</h3>
    <p>Configuration and trial reports stay in SQLite until deleted. Uploaded records and anonymized CSVs stay only in Python memory. These reports contain private research summaries; protect your database and exports.</p>
    <label className="field"><span>Upload inactivity retention (hours)</span><input type="number" min="0.25" max="8760" step="0.25" value={idle} onChange={e => setIdle(e.target.value)} /></label>
    <label className="field"><span>CSV retention after completion (hours)</span><input type="number" min="0.25" max="8760" step="0.25" value={artifact} onChange={e => setArtifact(e.target.value)} /></label>
    <p>An open project sends a heartbeat. Running trials are always protected; their completed CSV gets its own retention clock. Python restart still clears uploaded records and CSVs, but preserves saved trial analyses and marks unfinished trials Interrupted.</p>
    {retentionError && <p role="alert">{retentionError}</p>}{message && <p role="status">{message}</p>}
    <Button variant="outline" isDisabled={saving || !retentionPolicy} onPress={save}>{saving ? "Saving retention…" : "Save retention settings"}</Button>
  </section>;
}
