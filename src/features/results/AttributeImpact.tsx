import type { RunReport } from "../../api";
export function AttributeImpact({ report }: { report: RunReport }) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>QID changes relative to prepared input</h2>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Attribute</th>
              <th>Type</th>
              <th>Changed records</th>
              <th>Squared deviation</th>
              <th>Mean absolute error</th>
            </tr>
          </thead>
          <tbody>
            {report.attribute_impacts.map((a) => (
              <tr key={a.column}>
                <td>{a.column}</td>
                <td>{a.type}</td>
                <td>{a.changed_records}</td>
                <td>{a.squared_deviation?.toFixed(6) ?? "Not applicable"}</td>
                <td>{a.mean_absolute_error?.toFixed(6) ?? "Not applicable"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
