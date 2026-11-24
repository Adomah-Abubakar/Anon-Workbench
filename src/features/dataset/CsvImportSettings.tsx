import { useWorkspace } from "../../app/WorkspaceContext";

export function CsvImportSettings() {
  const { csvOptions, setCsvOptions, busy } = useWorkspace();
  return (
    <details className="excel-notes csv-settings">
      <summary>CSV import settings</summary>
      <p>
        Auto-detection handles common CSV files. Adjust these before choosing or
        dropping a CSV if its preview is not interpreted correctly.
      </p>
      <div className="excel-controls">
        <label>
          Encoding
          <select
            aria-label="CSV encoding"
            value={csvOptions.encoding}
            disabled={busy}
            onChange={(e) =>
              setCsvOptions((options) => ({
                ...options,
                encoding: e.target.value,
              }))
            }
          >
            <option value="auto">Auto-detect</option>
            <option value="utf-8-sig">UTF-8</option>
            <option value="utf-16">UTF-16 (with BOM)</option>
            <option value="utf-16-le">UTF-16 LE</option>
            <option value="utf-16-be">UTF-16 BE</option>
            <option value="cp1252">Windows-1252</option>
            <option value="latin-1">Latin-1</option>
          </select>
        </label>
        <label>
          Separator
          <select
            aria-label="CSV separator"
            value={csvOptions.delimiter}
            disabled={busy}
            onChange={(e) =>
              setCsvOptions((options) => ({
                ...options,
                delimiter: e.target.value,
              }))
            }
          >
            <option value="auto">Auto-detect</option>
            <option value=",">Comma</option>
            <option value=";">Semicolon</option>
            <option value={"\t"}>Tab</option>
            <option value="|">Pipe</option>
          </select>
        </label>
        <label>
          Header row (0 = none)
          <input
            aria-label="CSV header row"
            type="number"
            min="0"
            max="1048576"
            step="1"
            value={csvOptions.header_row}
            disabled={busy}
            onChange={(e) =>
              setCsvOptions((options) => ({
                ...options,
                header_row: Number(e.target.value),
              }))
            }
          />
        </label>
      </div>
    </details>
  );
}
