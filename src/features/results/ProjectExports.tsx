import { Button } from "@heroui/react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { download } from "../../data";
import type { RunReport } from "../../api";

export function ProjectExports({ report }: { report?: RunReport }) {
  const { projectId, project, pendingProject, dataset, exportProjectBackup, setNotice } = useWorkspace();
  const canBackup = !!(project || pendingProject || (!dataset.demo && dataset.id));
  return <section className="panel project-exports" aria-label="Export choices"><div className="panel-heading"><h2>Choose what to export</h2></div><div className="export-choice-grid">
    <div><h3>Configuration backup</h3><p>The current editable project settings, including unfinished edits. No trial history or dataset records. This may differ from the selected trial's frozen settings.</p><Button variant="outline" isDisabled={!canBackup} onPress={() => { void exportProjectBackup().catch(e => setNotice(e.message)); }}>Backup configuration</Button></div>
    <div><h3>All retained trial results</h3><p>Completed, failed, interrupted and archived outcomes. JSON includes saved analyses; CSV is a comparison summary. Filters on this page do not restrict these exports.</p>{projectId ? <div className="button-row"><a className="artifact-link secondary" href={`/api/projects/${projectId}/trials/export.json`} download>Export all trial results (JSON)</a><a className="artifact-link secondary" href={`/api/projects/${projectId}/trials/export.csv`} download>Export comparison CSV</a></div> : <p>Open a saved project to export trial history.</p>}</div>
    {report && <div><h3>Selected trial analysis</h3><p>Trial {report.trial_number ?? report.run_id.slice(0, 8)} · frozen submitted settings and computed evidence. This survives CSV expiry but does not reconstruct its records.</p><Button variant="outline" onPress={() => download(`anonworkbench-trial-${report.trial_number ?? report.run_id}-analysis.json`, JSON.stringify(report, null, 2))}>Download selected analysis JSON</Button></div>}
  </div><p className="export-footnote">Configuration backups restore settings only. Results-history import and optimizer checkpoint recovery are not implemented. Download the anonymized CSV separately through reviewed downloads before it expires.</p></section>;
}
