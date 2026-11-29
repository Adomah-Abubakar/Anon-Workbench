import { Button } from "@heroui/react";
import { useEffect, useState } from "react";
import { apiRequest, type RunReport, type RunStatus } from "../../api";
export function ReviewedDownloads({ report, availability }: { report: RunReport; availability?: Pick<RunStatus, "id" | "csv_available" | "csv_expires_at"> | null }) {
  const [acknowledged, setAcknowledged] = useState(false);
  const [artifact, setArtifact] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const unavailable = availability?.id === report.run_id && availability.csv_available === false;
  useEffect(() => { if (unavailable) setArtifact(""); }, [unavailable]);
  async function prepareDownloads() {
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ artifact_id: string }>(
        `/runs/${report.run_id}/finalize`,
        { method: "POST", body: JSON.stringify({ acknowledged }) },
      );
      setArtifact(result.artifact_id);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not finalize this trial.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel connected-summary">
      <div className="panel-heading">
        <h2>Review before downloading</h2>
      </div>
      <div className="download-trial-identity"><strong>Selected trial: {report.trial_number ?? report.run_id.slice(0, 8)}</strong><small>{report.dataset_name} · {report.records.toLocaleString()} records · k={report.configuration.parameters.k}, C={report.configuration.parameters.clusters}, λ={report.configuration.parameters.lambda}</small><small>Downloads use this completed trial. This action does not run a new final or held-out experiment.</small></div>
      <p>
        The backend independently checked membership, recomputed the metrics,
        verified released k, and checked that sensitive values were preserved
        after your declared preparation. This is not release approval.
      </p>
      <ul>
        {report.limitations.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
      <label className="check-label">
        <input
          type="checkbox"
          checked={acknowledged}
          onChange={(e) => {
            setAcknowledged(e.target.checked);
            setArtifact("");
          }}
        />
        I have reviewed this trial and understand that residual disclosure risks
        remain.
      </label>
      {unavailable ? <p role="status">The anonymized CSV expired or was cleared by a Python restart or Forget upload. The saved analysis is still available above. Re-upload and explicitly rerun this configuration if you need a new CSV; it is not reconstructed or rerun automatically.</p> : availability?.csv_expires_at && <p className="fineprint">CSV available until {new Date(availability.csv_expires_at * 1000).toLocaleString()}. Saved trial reports do not expire with the CSV.</p>}
      {error && (
        <p role="alert" className="validation-errors">
          {error}
        </p>
      )}
      {!artifact ? (
        <Button isDisabled={!acknowledged || busy || unavailable} onPress={prepareDownloads}>
          {busy ? "Preparing downloads…" : "Prepare reviewed downloads"}
        </Button>
      ) : (
        <div className="button-row">
          <a
            className="artifact-link"
            href={`/api/artifacts/${artifact}/anonymized.csv`}
            download
          >
            Download anonymized CSV
          </a>
          <a
            className="artifact-link secondary"
            href={`/api/artifacts/${artifact}/report.json`}
            download
          >
            Download validation report
          </a>
        </div>
      )}
    </section>
  );
}
