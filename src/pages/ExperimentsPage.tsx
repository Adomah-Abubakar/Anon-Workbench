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

  return (
    <>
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
        <Panel className="run-summary">
          <div className="panel-heading">
            <h2>Before you run</h2>
            <Activity size={19} />
          </div>
          <dl className="metrics">
            <div>
              <dt>Dataset records</dt>
              <dd>{dataset.rows.length.toLocaleString()}</dd>
            </div>
            <div>
              <dt>Required minimum (k × C)</dt>
              <dd>
                {Number.isFinite(config.k * config.clusters)
                  ? config.k * config.clusters
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>Evaluation budget</dt>
              <dd>
                {Number.isFinite(config.population * config.iterations)
                  ? (config.population * config.iterations).toLocaleString()
                  : "—"}
              </dd>
            </div>
          </dl>
          {errors.length ? (
            <div className="validation-errors">
              {errors.map((e) => (
                <p key={e}>
                  <AlertCircle size={15} />
                  {e}
                </p>
              ))}
            </div>
          ) : (
            <div className="inline-success">
              <CheckCircle2 size={17} />
              Necessary size condition satisfied
            </div>
          )}
          <div className="backend-status">
            <span className="status-dot" />
            <div>
              <strong>
                {backend === "online"
                  ? "Python backend connected"
                  : "Python backend unavailable"}
              </strong>
              <p>
                {dataset.demo
                  ? "Upload a CSV or import an Excel worksheet to compute real results; the design demo does not execute the optimizer."
                  : "Trials run in one bounded local worker. Identifiers and unclassified columns are not released."}
              </p>
            </div>
          </div>
          {!confirmed && (
            <p className="fineprint">Confirm attribute roles before running.</p>
          )}
          {!!unresolved.length && (
            <p className="fineprint">
              Resolve missing-value policies before running.
            </p>
          )}
          <Button
            isDisabled={
              busy ||
              backend !== "online" ||
              dataset.demo ||
              !confirmed ||
              !!errors.length ||
              !!unresolved.filter(
                (a) => a.role === "Quasi-identifier" || a.role === "Sensitive",
              ).length
            }
            onPress={runTrial}
            className="full-width"
          >
            {busy ? "Trial or upload in progress…" : "Run anonymization trial"}
          </Button>
          <Button
            variant="outline"
            className="full-width"
            isDisabled={!!errors.length || !qids.length || !sas.length}
            onPress={exportConfig}
          >
            <Download size={16} />
            Export configuration
          </Button>
        </Panel>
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
