import type { Dataset } from "../../data";

export function ImportWarnings({
  source,
  total = 0,
  unavailable = 0,
}: {
  source?: Dataset["source_import"];
  total?: number;
  unavailable?: number;
}) {
  const labels = source?.columns?.map((column) => column.original.trim()) ?? [];
  const named = labels.filter(Boolean);
  const questionable =
    source?.header_row !== 0 &&
    (labels.some((label) => !label) || new Set(named).size < named.length);
  return (
    <>
      {questionable && (
        <p className="import-warning" role="note">
          Some column names in row {source?.header_row} are blank or repeated.
          Check “Row containing column names” before importing. You can still
          preview and import.
        </p>
      )}
      {source?.header_row === 0 && (
        <p className="excel-header-help">
          Column names are generated because this file has no column-name row.
        </p>
      )}
      {total > 0 && (
        <p className="import-warning" role="note">
          {total} {total === 1 ? "cell contains" : "cells contain"} formulas or
          cell issues
          {unavailable > 0
            ? `; ${unavailable} ${unavailable === 1 ? "has" : "have"} no usable result`
            : ""}
          . You can still preview and import.{" "}
          {total > unavailable
            ? "Saved formula results are not recalculated. "
            : ""}
          Resolve unavailable values or exclude their columns before
          anonymization.
        </p>
      )}
    </>
  );
}
