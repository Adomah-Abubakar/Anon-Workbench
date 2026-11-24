import type { RunReport } from "../../api";
export function GroupAnalysis({ report }: { report: RunReport }) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Released equivalence classes</h2>
          <p>
            Groups with identical released QIDs can merge; these are not
            necessarily the configured clusters.
          </p>
        </div>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Class</th>
              <th>Records</th>
              <th>Homogeneous sensitive attributes</th>
              <th>Distinct values per SA</th>
            </tr>
          </thead>
          <tbody>
            {report.groups.map((g) => (
              <tr key={g.id}>
                <td>{g.id}</td>
                <td>{g.size}</td>
                <td>{g.homogeneous_sensitive.join(", ") || "None"}</td>
                <td>
                  {Object.entries(g.distinct_sensitive)
                    .map(([name, count]) => `${name}: ${count}`)
                    .join(" · ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
