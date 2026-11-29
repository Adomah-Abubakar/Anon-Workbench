import { Button } from "@heroui/react";
import { CheckCircle2, Upload } from "lucide-react";
import { useRef } from "react";
import { useWorkspace } from "../app/WorkspaceContext";
import { WorkspaceStats } from "../components/WorkspaceStats";
import { DataPreview } from "../features/dataset/DataPreview";
import { ExcelImport } from "../features/dataset/ExcelImport";
import { CsvImportSettings } from "../features/dataset/CsvImportSettings";
export function DatasetPage() {
  const { dataset, backend, uploading, busy, go, loadFile, workbook, pendingProject } =
    useWorkspace();
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <div
        className="upload-zone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          loadFile(e.dataTransfer.files[0]);
        }}
      >
        <div className="feature-icon">
          <Upload size={24} />
        </div>
        <div>
          <h2>Bring your own research data</h2>
          <p>
            Drop a CSV or Excel workbook (.xlsx, .xls, .xlsm) here, or choose a
            file. Select an Excel worksheet and preview it before import.
            Uploaded to your local Python service: up to 10 MB and 1,000,000
            cells per table. Formulas and cell issues do not block preview. Data
            is held in process memory until forgotten, expired or the service
            stops.
          </p>
        </div>
        <Button
          variant="outline"
          isDisabled={busy || backend !== "online"}
          onPress={() => fileRef.current?.click()}
        >
          {uploading ? "Reading file…" : "Choose CSV or Excel"}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.xlsx,.xls,.xlsm,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/vnd.ms-excel.sheet.macroEnabled.12"
          className="sr-only"
          onChange={(e) => {
            loadFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      <CsvImportSettings />
      <ExcelImport />
      {!workbook && !pendingProject && dataset.attributes.length > 0 && (
        <>
          <WorkspaceStats />
          <DataPreview />
          <div className="bottom-action">
            <span>
              <CheckCircle2 size={17} />
              Original values are never edited in this preview.
            </span>
            <Button onPress={() => go("Attributes")}>
              Classify attributes
            </Button>
          </div>
        </>
      )}
    </>
  );
}
