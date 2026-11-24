import { Button } from "@heroui/react";
import type { RunReport } from "../../api";
import { download } from "../../data";
export function ReportProvenance({ report }: { report: RunReport }) {
  return (
    <section className="panel connected-summary">
      <div className="panel-heading">
        <h2>Preparation & provenance</h2>
      </div>
      <p>
        Released columns: {report.released_columns.join(", ")}. No scaling was
        applied.
      </p>
      {report.preparation.length ? (
        <ul>
          {report.preparation.map((a, index) => (
            <li key={`${a.column}:${a.action}:${index}`}>
              {a.column}: {a.action.replaceAll("_", " ")}
              {a.cells ? ` (${a.cells} cells)` : ""}
              {a.reason ? ` — ${a.reason}` : ""}
            </li>
          ))}
        </ul>
      ) : (
        <p>
          No missing-value transformations or column exclusions were required.
        </p>
      )}
      <p className="fineprint provenance">
        Source SHA-256: {report.source_sha256}
        <br />
        Configuration SHA-256: {report.configuration_sha256}
        <br />
        Scientific implementation SHA-256: {report.implementation_sha256}
      </p>
      <Button
        variant="outline"
        onPress={() =>
          download(
            "anonworkbench-analysis.json",
            JSON.stringify(report, null, 2),
          )
        }
      >
        Download analysis JSON
      </Button>
    </section>
  );
}
