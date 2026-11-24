import { Button } from "@heroui/react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";
import { Badge, Panel } from "../components/ui";
import { type Attribute } from "../data";

export function PreparationPage() {
  const {
    dataset,
    confirmed,
    busy,
    missingCells,
    unresolved,
    go,
    updateAttribute,
  } = useWorkspace();

  return (
    <>
      <div className="stat-grid compact">
        <Panel className="simple-stat">
          <span>Missing or unavailable cells</span>
          <strong>{missingCells}</strong>
        </Panel>
        <Panel className="simple-stat">
          <span>Policies to review</span>
          <strong>{unresolved.length}</strong>
        </Panel>
        <Panel className="simple-stat">
          <span>Attribute roles</span>
          <strong>{confirmed ? "Confirmed" : "Review needed"}</strong>
        </Panel>
      </div>
      <Panel>
        <div className="panel-heading">
          <div>
            <h2>Missing-value policies</h2>
            <p>
              The Python adapter applies these explicit policies to a copy
              before a trial. Raw records are not overwritten. Numeric QIDs
              support median imputation; categorical QIDs and SAs support an
              explicit missing state. Counts include unavailable formula results
              and Excel errors; their original cell details remain visible in
              the dataset preview.
            </p>
          </div>
          <Badge>Preparation plan</Badge>
        </div>
        {!missingCells ? (
          <div className="success-state">
            <CheckCircle2 size={28} />
            <h3>No missing values detected</h3>
            <p>All cells in the current preview contain values.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Attribute</th>
                  <th>Missing cells</th>
                  <th>Proposed policy</th>
                </tr>
              </thead>
              <tbody>
                {dataset.attributes
                  .filter((a) => a.missing)
                  .map((a) => (
                    <tr key={a.name}>
                      <td>{a.name}</td>
                      <td>{a.missing}</td>
                      <td>
                        <select
                          aria-label={`Missing policy for ${a.name}`}
                          value={a.policy}
                          disabled={busy}
                          onChange={(e) =>
                            updateAttribute(a.name, {
                              policy: e.target.value as Attribute["policy"],
                            })
                          }
                        >
                          <option>Unresolved</option>
                          {(a.type === "Categorical" ||
                            a.role === "Sensitive") && (
                            <option>Explicit state</option>
                          )}
                          <option>Exclude column</option>
                          {a.type === "Numerical" &&
                            a.role === "Quasi-identifier" && (
                              <option>Median imputation</option>
                            )}
                        </select>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <div className="context-callout">
        <AlertCircle size={20} />
        <div>
          <strong>Missingness changes privacy measurements.</strong>
          <p>
            Treating a missing value as a state can change entropy, diversity,
            and homogeneity exposure. Numeric QID missing values need an
            explicit supported transformation in the backend. Only blank or
            whitespace-only cells are treated as missing; strings such as NA
            remain observed values.
          </p>
        </div>
      </div>
      <div className="bottom-action">
        <span>Source data remains unchanged.</span>
        <Button onPress={() => go("Experiments")}>Configure experiment</Button>
      </div>
    </>
  );
}
