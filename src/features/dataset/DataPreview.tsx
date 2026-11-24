import { Button } from "@heroui/react";
import { flexRender } from "@tanstack/react-table";
import { FileSpreadsheet, Search } from "lucide-react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { Panel } from "../../components/ui";
import { useDatasetPreview } from "./useDatasetPreview";
import { ImportNotes } from "./ImportNotes";
import { ImportWarnings } from "./ImportWarnings";

export function DataPreview() {
  const { dataset, query, setQuery } = useWorkspace();

  const table = useDatasetPreview();
  return (
    <Panel>
      <div className="panel-heading">
        <div>
          <h2>Data preview</h2>
          <p>
            <FileSpreadsheet size={14} />
            {dataset.name}{" "}
            {dataset.source_import?.worksheet && (
              <span>
                · {dataset.source_import.worksheet} ·{" "}
                {dataset.source_import.header_row === 0
                  ? "generated column names"
                  : `column names on row ${dataset.source_import.header_row}`}{" "}
              </span>
            )}
            <span>
              ·{" "}
              {dataset.demo
                ? "Synthetic browser demo"
                : "Profiled by Python · server RAM session"}
            </span>
          </p>
        </div>
        <label className="search">
          <Search size={16} />
          <input
            aria-label="Search dataset"
            placeholder="Search values…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              table.setPageIndex(0);
            }}
          />
        </label>
      </div>
      <ImportWarnings
        source={dataset.source_import}
        total={dataset.cell_annotations?.length}
        unavailable={
          dataset.cell_annotations?.filter(
            (cell) => cell.kind !== "formula_cached",
          ).length
        }
      />
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            {table.getHeaderGroups().map((g) => (
              <tr key={g.id}>
                {g.headers.map((h) => (
                  <th key={h.id}>
                    {flexRender(h.column.columnDef.header, h.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((r) => (
              <tr key={r.id}>
                {r.getVisibleCells().map((c) => (
                  <td key={c.id}>
                    {flexRender(c.column.columnDef.cell, c.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-footer">
        <span>
          {table.getFilteredRowModel().rows.length.toLocaleString()} records ·
          Page {table.getState().pagination.pageIndex + 1} of{" "}
          {Math.max(1, table.getPageCount())}
        </span>
        <div className="button-row">
          <Button
            variant="outline"
            size="sm"
            isDisabled={!table.getCanPreviousPage()}
            onPress={() => table.previousPage()}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            isDisabled={!table.getCanNextPage()}
            onPress={() => table.nextPage()}
          >
            Next
          </Button>
        </div>
      </div>
      <ImportNotes
        key={dataset.id ?? dataset.name}
        source={dataset.source_import}
        total={dataset.cell_annotations?.length}
        unavailable={
          dataset.cell_annotations?.filter(
            (cell) => cell.kind !== "formula_cached",
          ).length
        }
      />
    </Panel>
  );
}
