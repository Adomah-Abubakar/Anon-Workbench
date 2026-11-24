import {
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { createElement, useMemo } from "react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { ImportCell } from "./ImportCell";
export function useDatasetPreview() {
  const { dataset, query, setQuery, previewPagination, setPreviewPagination } =
    useWorkspace();
  const annotations = useMemo(
    () =>
      new Map(
        dataset.cell_annotations?.map((cell) => [
          `${cell.row_index}:${cell.column}`,
          cell,
        ]),
      ),
    [dataset.cell_annotations],
  );
  const previewColumns = useMemo<ColumnDef<Record<string, string>>[]>(
    () =>
      dataset.attributes.map((a) => ({
        id: a.name,
        accessorFn: (row, index) =>
          row[a.name] || annotations.get(`${index}:${a.name}`)?.display || "",
        header: a.name,
        cell: (info) =>
          createElement(ImportCell, {
            value: info.row.original[a.name],
            annotation: annotations.get(`${info.row.index}:${a.name}`),
          }),
      })),
    [dataset.attributes, annotations],
  );
  const table = useReactTable({
    data: dataset.rows,
    columns: previewColumns,
    state: { globalFilter: query, pagination: previewPagination },
    onGlobalFilterChange: setQuery,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onPaginationChange: setPreviewPagination,
  });
  return table;
}
