import { Button } from "@heroui/react";
import { Tags } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";
import { Badge, Panel } from "../components/ui";
import { type Attribute, type Role } from "../data";

export function AttributesPage() {
  const {
    dataset,
    confirmed,
    setConfirmed,
    busy,
    qids,
    sas,
    go,
    updateAttribute,
  } = useWorkspace();

  return (
    <>
      <div className="context-callout">
        <Tags size={20} />
        <div>
          <strong>Privacy roles are research decisions.</strong>
          <p>
            A detected numerical type does not automatically make a column a
            numerical QID. Confirm the meaning and role of every attribute. Only
            QIDs and sensitive attributes will be included in output;
            Identifier, Other and excluded columns are removed. Review numeric
            units: no scaling is applied.
          </p>
        </div>
      </div>
      <Panel>
        <div className="panel-heading">
          <div>
            <h2>Attribute register</h2>
            <p>
              {dataset.attributes.length} attributes · {qids.length} QIDs ·{" "}
              {sas.length} sensitive
            </p>
          </div>
          <Badge tone={confirmed ? "green" : "amber"}>
            {confirmed ? "Roles confirmed" : "Needs confirmation"}
          </Badge>
        </div>
        <div className="table-scroll">
          <table className="data-table attribute-table">
            <thead>
              <tr>
                <th>Attribute</th>
                <th>Data type</th>
                <th>Privacy role</th>
                <th>Distinct values</th>
                <th>Missing</th>
              </tr>
            </thead>
            <tbody>
              {dataset.attributes.map((a) => (
                <tr key={a.name}>
                  <td>
                    <span className="attribute-name">
                      <Tags size={14} />
                      {a.name}
                    </span>
                  </td>
                  <td>
                    <select
                      aria-label={`Type for ${a.name}`}
                      value={a.type}
                      disabled={busy}
                      onChange={(e) =>
                        updateAttribute(a.name, {
                          type: e.target.value as Attribute["type"],
                        })
                      }
                    >
                      {["Numerical", "Categorical"].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      aria-label={`Role for ${a.name}`}
                      value={a.role}
                      disabled={busy}
                      onChange={(e) =>
                        updateAttribute(a.name, {
                          role: e.target.value as Role,
                        })
                      }
                    >
                      {[
                        "Identifier",
                        "Quasi-identifier",
                        "Sensitive",
                        "Other",
                      ].map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </td>
                  <td>{a.distinct}</td>
                  <td>
                    {a.missing ? <Badge tone="amber">{a.missing}</Badge> : "0"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <div className="bottom-action">
        <span>
          {!qids.length || !sas.length
            ? "Choose at least one QID and one sensitive attribute."
            : "Review all roles before continuing."}
        </span>
        <Button
          isDisabled={busy || !qids.length || !sas.length}
          onPress={() => {
            setConfirmed(true);
            go("Preparation");
          }}
        >
          Confirm attribute roles
        </Button>
      </div>
    </>
  );
}
