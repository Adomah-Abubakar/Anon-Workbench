import { Button } from "@heroui/react";
import { ArrowUpRight, CheckCircle2, Clock3, Sparkles } from "lucide-react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { Badge, Panel } from "../../components/ui";
import { eligible } from "../../data";
import { CandidateDetails } from "./CandidateDetails";
import { DemoChart } from "./DemoChart";

export function DemoComparison() {
  const { selected, setSelected, filter, setFilter, setModal, go, showing } =
    useWorkspace();

  return (
    <>
      <div className="analysis-grid">
        <Panel>
          <div className="panel-heading chart-heading">
            <div>
              <h2>Privacy–utility trade-off</h2>
              <p>Lower loss and lower exposure are preferred</p>
            </div>
            <div className="legend">
              <span>
                <i />
                Eligible
              </span>
              <span>
                <i />
                Review
              </span>
            </div>
          </div>
          <DemoChart selected={selected} onSelect={setSelected} />
          <div className="chart-footnote">
            <Sparkles size={14} />
            Select a point to inspect its configuration.
          </div>
        </Panel>
        <Panel className="candidate-panel">
          <div className="panel-heading">
            <h2>Selected candidate</h2>
            <button
              className="icon-button"
              aria-label="Inspect selected candidate"
              onClick={() => setModal("inspect")}
            >
              <ArrowUpRight size={17} />
            </button>
          </div>
          <CandidateDetails />
        </Panel>
      </div>
      <Panel className="candidate-table-panel">
        <div className="panel-heading">
          <div>
            <h2>Candidate configurations</h2>
            <p>
              Illustrative results · selection does not execute an algorithm
            </p>
          </div>
          <select
            aria-label="Filter candidate status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {["All results", "Eligible", "Requires review"].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </div>
        <div className="table-scroll">
          <table className="data-table candidates">
            <thead>
              <tr>
                <th aria-label="Selection" />
                <th>Configuration</th>
                <th>k</th>
                <th>Clusters</th>
                <th>IL</th>
                <th>HA records</th>
                <th>Linkage &gt;5%</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {showing.map((c) => (
                <tr
                  key={c.id}
                  className={selected === c.id ? "selected-row" : ""}
                  onClick={() => setSelected(c.id)}
                >
                  <td>
                    <input
                      type="radio"
                      name="candidate"
                      aria-label={`Select ${c.id}`}
                      checked={selected === c.id}
                      onChange={() => setSelected(c.id)}
                    />
                  </td>
                  <td>
                    <strong>{c.id}</strong>
                  </td>
                  <td>{c.k}</td>
                  <td>{c.clusters}</td>
                  <td>{c.il.toFixed(4)}</td>
                  <td>{c.ha.toLocaleString()}</td>
                  <td>{c.linkage}</td>
                  <td>
                    <Badge tone={eligible(c) ? "green" : "amber"}>
                      {eligible(c) ? "Eligible" : "Review"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="table-footer">
          <span>{showing.length} illustrative configurations</span>
          <span>
            <Clock3 size={13} />
            Synthetic results for interface review
          </span>
        </div>
      </Panel>
      <div className="bottom-action selection">
        <span>
          <CheckCircle2 size={21} />
          <span>
            <strong>{selected} selected</strong>
            <small>
              Final output will require independent validation before export.
            </small>
          </span>
        </span>
        <div className="button-row">
          <Button variant="outline" onPress={() => setModal("inspect")}>
            Inspect candidate
          </Button>
          <Button onPress={() => go("Finalize & Download")}>
            Continue to finalization
          </Button>
        </div>
      </div>
    </>
  );
}
