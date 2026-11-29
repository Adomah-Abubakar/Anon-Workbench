import type { RunReport, TrialPlot } from "../../api";
import { TrialSelector } from "./TrialSelector";
export function ReportSummary({
  report,
  reports,
  onSelect,
  finalize,
}: {
  report: RunReport;
  reports: TrialPlot[];
  onSelect: (id: string) => void;
  finalize: boolean;
}) {
  const p = report.privacy;
  return (
    <section className="panel connected-summary">
      <div className="panel-heading">
        <div>
          <h2>
            {finalize
              ? "Review this completed trial"
              : "Python-calculated results"}
          </h2>
          <p>
            {report.dataset_name} · {report.records.toLocaleString()} records ·{" "}
            {report.seconds.toFixed(2)} seconds
          </p>
        </div>
        <span className="badge green">Real computation</span>
      </div>
      {finalize && (
        <TrialSelector report={report} reports={reports} onSelect={onSelect} />
      )}
      <dl className="metrics">
        <div>
          <dt>Information loss (IL)</dt>
          <dd>{report.metrics.information_loss.toFixed(6)}</dd>
        </div>
        <div>
          <dt>Objective (IL − λH)</dt>
          <dd>{report.metrics.objective.toFixed(6)}</dd>
        </div>
        <div>
          <dt>Entropy sum</dt>
          <dd>{report.metrics.entropy_sum.toFixed(6)}</dd>
        </div>
        <div>
          <dt>Original deviation</dt>
          <dd>{report.original_deviation.toFixed(6)}</dd>
        </div>
        <div>
          <dt>Anonymized deviation</dt>
          <dd>{report.anonymized_deviation.toFixed(6)}</dd>
        </div>
        <div>
          <dt>Configured clusters / released classes</dt>
          <dd>
            {report.configuration.parameters.clusters} / {p.equivalence_classes}
          </dd>
        </div>
        <div>
          <dt>Achieved minimum released class size</dt>
          <dd>{p.minimum_equivalence_class_size}</dd>
        </div>
        <div>
          <dt>HA-exposed records (any SA)</dt>
          <dd>{p.homogeneity_attack_records}</dd>
        </div>
        {Object.entries(p.linkage_attack_records).map(([tau, count]) => (
          <div key={tau}>
            <dt>Linkage-exposed records (risk &gt; {Number(tau) * 100}%)</dt>
            <dd>{count}</dd>
          </div>
        ))}
      </dl>
      <p className="fineprint">
        IL = anonymized deviation ÷ original deviation. Exposure values count
        records, not groups. Objective values with different λ weights must not
        be ranked against each other.
      </p>
    </section>
  );
}
