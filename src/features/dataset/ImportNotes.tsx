import type { Dataset } from "../../data";
import "./excel-import.css";

export function ImportNotes({
  source,
  total = 0,
  unavailable = 0,
}: {
  source?: Dataset["source_import"];
  total?: number;
  unavailable?: number;
}) {
  if (!source) return null;
  const changed = source.columns?.filter((c) => c.original !== c.name) ?? [];
  return (
    <details className="excel-notes import-review">
      <summary>
        Import details (advanced)
        {total
          ? ` · ${total} annotated cells (${unavailable} without usable results)`
          : ""}
      </summary>
      {source.format === "csv" && (
        <p>
          CSV interpretation: {source.encoding}; separator{" "}
          {source.delimiter === "\t" ? "tab" : JSON.stringify(source.delimiter)}
          ; header row {source.header_row || "none"}.
        </p>
      )}
      {total > 0 && (
        <p>
          Viewing and classification are available. For a run, exclude affected
          columns or explicitly resolve unavailable values using the preparation
          policies. Saved formula results are not recalculated; verify their
          freshness in the source application.
        </p>
      )}
      <ul>
        {source.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
      {changed.length > 0 && (
        <div>
          <h3>Column-name changes</h3>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Position</th>
                  <th>Original label</th>
                  <th>Workspace name</th>
                </tr>
              </thead>
              <tbody>
                {changed.map((c) => (
                  <tr key={c.position}>
                    <td>{c.position}</td>
                    <td>{c.original || <em>Blank</em>}</td>
                    <td>{c.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </details>
  );
}
