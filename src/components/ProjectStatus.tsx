import { Button } from "@heroui/react";
import { Database, FlaskConical, FolderOpen } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";
import "./project-status.css";

export function ProjectStatus() {
  const { dataset, backend, workbook, pendingProject, project, page, busy, catalog, saveStatus, projectError,
    ledger, uploadAvailable, uploadExpiresAt, flushDraft, exportProjectBackup, go, setNotice, startNewProject } = useWorkspace();
  const empty = !dataset.demo && !dataset.id && !dataset.metadata_only;
  const canSave = !!dataset.id && !workbook && !dataset.demo;
  const canBackup = !workbook && !dataset.demo && !!(dataset.id || pendingProject || project);
  const completed = ledger.trials.filter(t => t.status === "completed").length;
  const title = workbook?.name ?? (empty ? "No project open" : dataset.name);
  const source = workbook ? "Import pending" : empty ? "Create or open a project" : dataset.demo ? "Illustrative demo — not research results" : dataset.metadata_only ? "Records not loaded" : !uploadAvailable ? "Upload expired or cleared" : "Records loaded";
  const perform = (promise: Promise<unknown>) => { void promise.catch(e => setNotice(e instanceof Error ? e.message : "Project action failed.")); };
  return <section className="project-status" aria-label="Project status">
    <div className="project-status-main"><Database size={18} aria-hidden="true" /><div><strong title={title}>{title}</strong><span>{source}</span></div></div>
    <div className="project-status-facts">
      <span className={`connection-pill ${backend === "online" ? "online" : "offline"}`} role="status"><i />{backend === "online" ? "Python connected" : backend === "checking" ? "Checking Python…" : "Python offline"}</span>
      {canSave && <span className="save-indicator" role="status">Configuration: {saveStatus}</span>}
      {!dataset.demo && !empty && !workbook && <span><FlaskConical size={14} aria-hidden="true" />{ledger.total_count} saved trials</span>}
    </div>
    <div className="project-status-actions">
      {canSave && <Button variant="outline" isDisabled={busy} onPress={() => perform(flushDraft())}>Save now</Button>}
      {canBackup && <Button variant="outline" onPress={() => perform(exportProjectBackup())}>Backup configuration</Button>}
      {pendingProject?.id && completed > 0 && page !== "Analysis" && <Button variant="outline" onPress={() => go("Analysis")}>View saved analyses</Button>}
      {pendingProject && <Button variant="outline" isDisabled={busy} onPress={() => perform(startNewProject())}>Cancel resume</Button>}
      {page !== "Overview" && <Button variant="outline" onPress={() => go("Overview")}><FolderOpen size={14} />Saved projects{catalog.projects.length ? ` (${catalog.projects.length})` : ""}</Button>}
    </div>
    {(canBackup || workbook) && <details className="project-status-details"><summary>Storage &amp; backup details</summary>
      {workbook ? <p>The selected workbook is awaiting import. Its contents have not replaced your current project.</p> : <>
        <p>Configuration backups contain settings only. Trial reports are saved separately; export them from Analysis → Run history. Uploaded records and anonymized CSV contents are temporary.</p>
        {pendingProject && <p>{pendingProject.id ? "Saved analyses can be viewed without loading records. Re-upload the original file only for record inspection or new trials." : "This imported backup must be matched with its original dataset before the configuration is restored."}</p>}
        {uploadExpiresAt && !dataset.metadata_only && <p>Upload inactivity deadline: {new Date(uploadExpiresAt * 1000).toLocaleString()}. Active trials protect their source.</p>}
      </>}
    </details>}
    {projectError && <p className="project-status-error" role="alert">Configuration could not be saved: {projectError}</p>}
  </section>;
}
