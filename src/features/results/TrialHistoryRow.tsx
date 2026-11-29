import { Button } from "@heroui/react";
import type { TrialSummary } from "../../api";
import { exposureLabel, outcomeExplanation } from "./trialPresentation";

export function TrialHistoryRow({ trial: t, onView, onArchive, onDelete }: {
  trial: TrialSummary; onView: () => void; onArchive: () => void; onDelete: () => void;
}) {
  return <tr><td><strong>Trial {t.number}</strong><small>{new Date(t.created * 1000).toLocaleString()}</small></td>
    <td><span className={`trial-state ${t.status}`}>{t.status}{t.archived ? " · archived" : ""}</span></td>
    <td>k={t.parameters.k} · C={t.parameters.clusters}<small>λ={t.parameters.lambda}</small></td>
    <td>{t.metrics && t.privacy ? <>IL {t.metrics.information_loss.toPrecision(6)}<small>HA {exposureLabel(t.privacy.homogeneity_attack_records, t.records)}</small></> : "No completed result"}</td>
    <td><details className="history-detail"><summary>Details and actions · trial {t.number}</summary>
      <p>Trial ID: {t.id}</p><p>{t.dataset_name} · {t.records} records</p>
      <p>Population / iterations / seed: {t.parameters.population} / {t.parameters.iterations} / {t.parameters.seed}</p>
      {t.started && <p>Started {new Date(t.started * 1000).toLocaleString()}</p>}{t.finished && <p>Finished {new Date(t.finished * 1000).toLocaleString()}</p>}
      {t.metrics && <p>Objective: {t.metrics.objective.toPrecision(6)} · entropy sum: {t.metrics.entropy_sum.toPrecision(6)}. Different λ objectives are not ranked.</p>}
      {t.status === "completed" && <p>{t.csv_available ? `CSV available until ${new Date(t.csv_expires_at! * 1000).toLocaleString()}` : "CSV expired or cleared; report saved"}</p>}
      {t.error && <p className="trial-error">{t.error}</p>}{outcomeExplanation(t) && <p>{outcomeExplanation(t)}</p>}
      <div className="history-actions">{t.status === "completed" && <Button variant="outline" onPress={onView}>View trial {t.number}</Button>}
        {!["queued", "running"].includes(t.status) && <><Button variant="outline" onPress={onArchive}>{t.archived ? "Restore" : "Archive"}</Button><Button variant="outline" onPress={onDelete}>Delete trial {t.number}</Button></>}
      </div>
    </details></td>
  </tr>;
}
