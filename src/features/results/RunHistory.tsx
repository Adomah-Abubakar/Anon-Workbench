import type { RunReport } from "../../api";
export function RunHistory({
  reports,
  onSelect,
  selected,
}: {
  reports: RunReport[];
  onSelect: (id: string) => void;
  selected: string;
}) {
  return (
    <section className="panel computed-run-history">
      <div className="panel-heading">
        <h2>Completed Python trials</h2>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Trial</th>
              <th>k</th>
              <th>C</th>
              <th>λ</th>
              <th>IL</th>
              <th>HA records</th>
            </tr>
          </thead>
          <tbody>
            {reports.map((r, i) => (
              <tr
                key={r.run_id}
                className={selected === r.run_id ? "selected-row" : ""}
              >
                <td>
                  <button
                    aria-pressed={selected === r.run_id}
                    onClick={() => onSelect(r.run_id)}
                  >
                    Trial {i + 1}
                  </button>
                </td>
                <td>{r.configuration.parameters.k}</td>
                <td>{r.configuration.parameters.clusters}</td>
                <td>{r.configuration.parameters.lambda}</td>
                <td>{r.metrics.information_loss.toFixed(6)}</td>
                <td>{r.privacy.homogeneity_attack_records}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
