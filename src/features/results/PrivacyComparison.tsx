import type { RunReport } from "../../api";
export function PrivacyComparison({ report }: { report: RunReport }) {
  const p = report.privacy;
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Before / after privacy checks</h2>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Measure</th>
              <th>Prepared original</th>
              <th>Anonymized</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Released-QID equivalence classes</td>
              <td>{report.baseline_privacy.equivalence_classes}</td>
              <td>{p.equivalence_classes}</td>
            </tr>
            <tr>
              <td>Minimum class size</td>
              <td>{report.baseline_privacy.minimum_equivalence_class_size}</td>
              <td>{p.minimum_equivalence_class_size}</td>
            </tr>
            <tr>
              <td>HA-exposed records</td>
              <td>{report.baseline_privacy.homogeneity_attack_records}</td>
              <td>{p.homogeneity_attack_records}</td>
            </tr>
            {Object.keys(p.linkage_attack_records).map((tau) => (
              <tr key={tau}>
                <td>Linkage risk &gt; {Number(tau) * 100}%</td>
                <td>{report.baseline_privacy.linkage_attack_records[tau]}</td>
                <td>{p.linkage_attack_records[tau]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
