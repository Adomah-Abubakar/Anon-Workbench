import { Button } from "@heroui/react";
import { FileSpreadsheet } from "lucide-react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { Panel } from "../../components/ui";
import "./excel-import.css";
import { ImportCell } from "./ImportCell";
import { ImportNotes } from "./ImportNotes";
import { ImportWarnings } from "./ImportWarnings";

export function ExcelImport() {
  const {
    workbook,
    worksheet,
    headerRow,
    noColumnNames,
    excelPreview,
    acknowledged,
    excelError,
    busy,
    selectWorksheet,
    selectHeaderRow,
    selectNoColumnNames,
    setAcknowledged,
    previewExcel,
    importExcel,
    dismissExcel,
  } = useWorkspace();
  if (!workbook) return null;
  return (
    <Panel className="excel-import">
      <div className="panel-heading">
        <div>
          <h2>
            <FileSpreadsheet size={20} /> Import Excel worksheet
          </h2>
          <p>
            {workbook.name} · {workbook.sheets.length} worksheet
            {workbook.sheets.length === 1 ? "" : "s"} · Your current dataset
            stays unchanged until import.
          </p>
        </div>
        <Button variant="outline" isDisabled={busy} onPress={dismissExcel}>
          Cancel import
        </Button>
      </div>
      <div className="excel-controls">
        <label>
          Worksheet
          <select
            aria-label="Excel worksheet"
            value={worksheet}
            disabled={busy}
            onChange={(e) => selectWorksheet(e.target.value)}
          >
            {workbook.sheets.map((sheet) => (
              <option key={sheet.name} value={sheet.name}>
                {sheet.name}
                {sheet.hidden ? " (hidden)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          Row containing column names
          <input
            aria-label="Row containing column names"
            aria-describedby="excel-column-names-help"
            type="number"
            min="1"
            max="1048576"
            step="1"
            value={headerRow}
            disabled={busy || noColumnNames}
            onChange={(e) => selectHeaderRow(e.target.value)}
          />
        </label>
        <Button
          variant="outline"
          isDisabled={
            busy ||
            (!noColumnNames &&
              (!Number.isInteger(Number(headerRow)) ||
                Number(headerRow) < 1 ||
                Number(headerRow) > 1048576))
          }
          onPress={previewExcel}
        >
          Preview worksheet
        </Button>
      </div>
      <label className="check-label excel-column-names-option">
        <input
          type="checkbox"
          checked={noColumnNames}
          disabled={busy}
          onChange={(event) => selectNoColumnNames(event.target.checked)}
        />
        My sheet has no column names
      </label>
      <p className="excel-header-help" id="excel-column-names-help">
        Choose the Excel row with names such as Age, Gender and Diagnosis—not a
        patient record.
      </p>
      {excelError && (
        <p className="excel-error" role="alert">
          {excelError}
        </p>
      )}
      {excelPreview && (
        <>
          <div className="excel-preview-title" role="status">
            <strong>
              {excelPreview.records.toLocaleString()} records ·{" "}
              {excelPreview.attributes.length} attributes
            </strong>
            <span>
              {" "}
              {worksheet} ·{" "}
              {noColumnNames
                ? "generated column names"
                : `column names on row ${headerRow}`}{" "}
              · first {excelPreview.rows.length} records
            </span>
          </div>
          <ImportWarnings
            source={excelPreview.source_import}
            total={excelPreview.annotation_summary?.total}
            unavailable={excelPreview.annotation_summary?.unavailable}
          />
          <div
            className="table-scroll"
            tabIndex={0}
            aria-label="Excel worksheet preview"
          >
            <table className="data-table">
              <thead>
                <tr>
                  {excelPreview.attributes.map((a) => (
                    <th key={a.name}>{a.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {excelPreview.rows.map((row, index) => (
                  <tr key={index}>
                    {excelPreview.attributes.map((a) => (
                      <td key={a.name}>
                        <ImportCell
                          value={row[a.name]}
                          annotation={excelPreview.cell_annotations?.find(
                            (cell) =>
                              cell.row_index === index &&
                              cell.column === a.name,
                          )}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="excel-import-actions">
            <label className="check-label">
              <input
                type="checkbox"
                checked={acknowledged}
                disabled={busy}
                onChange={(e) => setAcknowledged(e.target.checked)}
              />
              I have checked the worksheet preview.
            </label>
            <Button isDisabled={busy || !acknowledged} onPress={importExcel}>
              Import selected worksheet
            </Button>
          </div>
          <ImportNotes
            source={excelPreview.source_import}
            total={excelPreview.annotation_summary?.total}
            unavailable={excelPreview.annotation_summary?.unavailable}
          />
        </>
      )}
      {!excelPreview && (
        <details className="excel-notes">
          <summary>Import details (advanced)</summary>
          <ul>
            {workbook.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}
