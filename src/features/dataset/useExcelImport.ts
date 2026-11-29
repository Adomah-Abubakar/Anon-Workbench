import { useState } from "react";
import {
  ApiError,
  apiRequest,
  inspectWorkbook,
  type WorkbookInfo,
  type WorkbookPreview,
} from "../../api";
import type { Dataset } from "../../data";

export function useExcelImport({
  setUploading,
  setNotice,
  acceptDataset,
  savedImport,
}: {
  setUploading: (value: boolean) => void;
  setNotice: (value: string) => void;
  acceptDataset: (dataset: Dataset) => void | string | Promise<void | string>;
  savedImport?: Pick<
    NonNullable<Dataset["source_import"]>,
    "worksheet" | "header_row"
  >;
}) {
  const [workbook, setWorkbook] = useState<WorkbookInfo | null>(null);
  const [worksheet, setWorksheet] = useState("");
  const [headerRow, setHeaderRow] = useState("1");
  const [noColumnNames, setNoColumnNames] = useState(false);
  const [excelPreview, setExcelPreview] = useState<WorkbookPreview | null>(
    null,
  );
  const [acknowledged, setAcknowledged] = useState(false);
  const [excelError, setExcelError] = useState("");
  function resetPreview() {
    setExcelPreview(null);
    setAcknowledged(false);
    setExcelError("");
  }
  async function cancelExcel() {
    if (workbook) {
      try {
        await apiRequest(`/workbooks/${workbook.id}`, { method: "DELETE" });
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      }
    }
    setWorkbook(null);
    resetPreview();
  }
  async function openExcel(file: File) {
    await cancelExcel();
    const info = await inspectWorkbook(file);
    setWorkbook(info);
    setWorksheet(
      savedImport?.worksheet &&
        info.sheets.some((s) => s.name === savedImport.worksheet)
        ? savedImport.worksheet
        : (info.sheets.find((s) => !s.hidden) ?? info.sheets[0]).name,
    );
    setHeaderRow(String(savedImport?.header_row || 1));
    setNoColumnNames(savedImport?.header_row === 0);
    setNotice(
      "Workbook opened. Choose a worksheet and the row containing column names, then preview. Your active dataset is unchanged.",
    );
  }
  async function previewExcel() {
    if (!workbook) return;
    resetPreview();
    setUploading(true);
    try {
      const preview = await apiRequest<WorkbookPreview>(
        `/workbooks/${workbook.id}/preview`,
        {
          method: "POST",
          body: JSON.stringify({
            worksheet,
            header_row: noColumnNames ? 0 : Number(headerRow),
          }),
        },
      );
      setExcelPreview(preview);
    } catch (error) {
      setExcelError(
        error instanceof Error ? error.message : "Worksheet preview failed.",
      );
    } finally {
      setUploading(false);
    }
  }
  async function importExcel() {
    if (!workbook || !excelPreview || !acknowledged) return;
    setUploading(true);
    try {
      const data = await apiRequest<Dataset>(
        `/workbooks/${workbook.id}/import`,
        {
          method: "POST",
          body: JSON.stringify({
            preview_id: excelPreview.preview_id,
            acknowledged,
          }),
        },
      );
      setWorkbook(null);
      resetPreview();
      const restoredNotice = await acceptDataset(data);
      setNotice(
        restoredNotice ?? `Imported worksheet “${worksheet}” from ${data.name}. Review attribute types, roles and missing-value policies before running.`,
      );
    } catch (error) {
      setExcelError(
        error instanceof Error ? error.message : "Worksheet import failed.",
      );
      setNotice(
        error instanceof Error ? error.message : "Worksheet import failed.",
      );
    } finally {
      setUploading(false);
    }
  }
  async function dismissExcel() {
    setUploading(true);
    try {
      await cancelExcel();
    } catch (error) {
      setExcelError(
        error instanceof Error ? error.message : "Could not discard workbook.",
      );
    } finally {
      setUploading(false);
    }
  }
  return {
    workbook,
    worksheet,
    headerRow,
    noColumnNames,
    excelPreview,
    acknowledged,
    excelError,
    setAcknowledged,
    previewExcel,
    importExcel,
    openExcel,
    cancelExcel,
    dismissExcel,
    selectNoColumnNames: (selected: boolean) => {
      setNoColumnNames(selected);
      resetPreview();
    },
    selectWorksheet: (name: string) => {
      setWorksheet(name);
      resetPreview();
    },
    selectHeaderRow: (row: string) => {
      setHeaderRow(row);
      resetPreview();
    },
  };
}
