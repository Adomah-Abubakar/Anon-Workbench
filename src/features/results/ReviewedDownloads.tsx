import { Button } from "@heroui/react";
import { useState } from "react";
import { apiRequest, type RunReport } from "../../api";
export function ReviewedDownloads({ report }: { report: RunReport }) {
  const [acknowledged, setAcknowledged] = useState(false);
  const [artifact, setArtifact] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
      {error && (
        <p role="alert" className="validation-errors">
          {error}
        </p>
      )}
      {!artifact ? (
        <Button isDisabled={!acknowledged || busy} onPress={prepareDownloads}>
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
