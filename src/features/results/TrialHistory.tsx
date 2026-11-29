import { useState } from "react";
import { Button } from "@heroui/react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { formatBytes } from "../projects/projectDraft";
import { filterTrials } from "./trialPresentation";
import { TrialHistoryRow } from "./TrialHistoryRow";
import { ProjectExports } from "./ProjectExports";
import "./history.css";
import "./workflow-results.css";

export function TrialHistory() {
  const { ledger, includeArchived, setIncludeArchived, historyError, historyLoading,
    archiveTrial, deleteTrial, refreshHistory, setSelectedRun, setTab, setNotice } = useWorkspace();
  const [query, setQuery] = useState(""), [status, setStatus] = useState("All outcomes"), [page, setPage] = useState(0);
  const filtered = filterTrials(ledger.trials, { query, status }).slice().reverse();
  const lastPage = Math.max(0, Math.ceil(filtered.length / 25) - 1), currentPage = Math.min(page, lastPage);
  const visible = filtered.slice(currentPage * 25, currentPage * 25 + 25);
  const act = (operation: Promise<unknown>) => { void operation.catch(e => setNotice(e.message)); };
  return <>
    <section className="panel durable-history">
      <div className="panel-heading"><div><h2>Saved trial history</h2><p>Successful, failed and interrupted trials · settings are frozen when submitted</p></div>
        <Button variant="outline" onPress={() => act(refreshHistory())}>Refresh history</Button></div>
      <div className="history-tools"><div className="history-filters">
        <label className="field"><span>Search trial history</span><input type="search" value={query} placeholder="Trial number, ID, dataset or setting…" onChange={e => { setQuery(e.target.value); setPage(0); }} /></label>
        <label className="field"><span>Trial outcome</span><select value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}>{["All outcomes", "Completed", "Failed", "Interrupted", "Active"].map(value => <option key={value}>{value}</option>)}</select></label>
        <label className="check-label"><input type="checkbox" checked={includeArchived} onChange={e => { setIncludeArchived(e.target.checked); setPage(0); }} />Include archived trials</label>
      </div><span>{filtered.length} matching · {ledger.total_count} retained trials · {formatBytes(ledger.storage_bytes)} evidence</span>
        {historyLoading && <p role="status">Loading saved trials…</p>}{historyError && <p role="alert">{historyError}</p>}
      </div>
      {visible.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Trial / submitted</th><th>Status</th><th>Configuration</th><th>IL / HA records</th><th>Details</th></tr></thead><tbody>
        {visible.map(t => <TrialHistoryRow key={t.id} trial={t}
          onView={() => { setSelectedRun(t.id); setTab("Comparison"); }}
          onArchive={() => act(archiveTrial(t.id, !t.archived))} onDelete={() => act(deleteTrial(t.id))} />)}
      </tbody></table></div> : <div className="history-tools"><p>No saved trials match this view. Clear the search/outcome filter or include archived trials. New accepted trials and outcomes save automatically; pre-run validation errors are not trial records.</p></div>}
      <div className="attribute-pagination"><span>Page {currentPage + 1} of {lastPage + 1} · newest first</span><div className="button-row"><Button variant="outline" isDisabled={currentPage === 0} onPress={() => setPage(currentPage - 1)}>Previous trials</Button><Button variant="outline" isDisabled={currentPage >= lastPage} onPress={() => setPage(currentPage + 1)}>Next trials</Button></div></div>
      <p className="history-tools fineprint">Archived reports remain stored until explicitly deleted. Objective values with different λ weights are not directly comparable.</p>
    </section>
    <ProjectExports />
  </>;
}
