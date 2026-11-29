import { Button } from "@heroui/react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Download,
  FlaskConical,
  ShieldCheck,
} from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";
import { Panel } from "../components/ui";
import { AwaitDataset } from "../features/dataset/AwaitDataset";
import { RunReadiness } from "../features/experiments/RunReadiness";

export function ExperimentsPage() {
  const {
    dataset,
    confirmed,
    backend,
    busy,
    config,
    setConfig,
    errors,
    qids,
    sas,
    unresolved,
    exportConfig,
    runTrial,
  } = useWorkspace();

  if (dataset.metadata_only || !dataset.rows.length) return <AwaitDataset />;
  return (
    <>
      <div
        className="context-callout"
        role="note"
        aria-label="Local execution resources"
      >
        <AlertCircle size={20} />
        <div>
          <strong>Local execution — no fixed trial-size caps</strong>
          <p>
            Clusters, swarm population and iterations are your choice, subject
            to valid inputs and k × C ≤ n. Large trials can take a long time,
            consume substantial CPU and memory, or fail if your machine runs out
            of resources. Save your configuration or download a backup before a
            large run, and keep Python running until it finishes.
          </p>
        </div>
      </div>
      <div className="experiment-grid">
        <Panel>
          <div className="panel-heading">
            <div>
              <h2>MO-OBAM configuration</h2>
              <p>Scalar objective · IL − λ × entropy sum</p>
            </div>
            <FlaskConical size={20} />
          </div>
          <div className="form-grid">
            {[
              [
                "k",
                "Minimum group size (k)",
                "Every configured group must contain at least k records.",
                1,
              ],
              [
                "clusters",
                "Number of clusters",
                "The number of groups to search for.",
                1,
              ],
              [
                "lambda",
                "Entropy weight (λ)",
                "A value from 0 to 1. Objective scores depend on this weight.",
                0.0001,
              ],
              [
                "population",
                "Swarm population",
                "Candidate solutions evaluated in each iteration.",
                1,
              ],
              [
                "iterations",
                "Search iterations",
                "Controls the computational search budget.",
                1,
              ],
              [
                "seed",
                "Random seed",
                "Reproducible optimizer initialization; change it deliberately between trials.",
                1,
              ],
            ].map(([key, label, hint, step]) => (
              <label className="field" key={key}>
                <span>{label}</span>
                <input
                  disabled={busy}
                  type="number"
                  aria-label={String(label)}
                  value={
                    Number.isFinite(config[key as keyof typeof config])
                      ? config[key as keyof typeof config]
                      : ""
                  }
                  step={step}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      [key]:
                        e.target.value === "" ? NaN : Number(e.target.value),
                    }))
                  }
                />
                <small>{hint}</small>
              </label>
            ))}
          </div>
        </Panel>
        <RunReadiness />
      </div>
      <div className="context-callout">
        <ShieldCheck size={20} />
        <div>
          <strong>Feasibility is only the starting point.</strong>
          <p>
            Passing k × C ≤ n does not guarantee the optimizer will discover a
            feasible result. Every final output needs its own privacy and
            utility assessment.
          </p>
        </div>
      </div>
    </>
  );
}
