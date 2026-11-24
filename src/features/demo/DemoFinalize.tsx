import { Button } from "@heroui/react";
import { AlertCircle, Download, ShieldCheck } from "lucide-react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { Panel } from "../../components/ui";
import { download } from "../../data";
import { CandidateDetails } from "./CandidateDetails";

export function DemoFinalize() {
  const { candidate, exportConfig } = useWorkspace();

  return (
    <div className="experiment-grid">
      <Panel>
        <div className="panel-heading">
          <div>
            <h2>Review the selected candidate</h2>
            <p>Demonstration only · no real release artifact</p>
          </div>
          <ShieldCheck size={22} />
        </div>
        <CandidateDetails />
        <div className="context-callout">
          <AlertCircle size={19} />
          <div>
            <strong>Passing these checks is not release approval.</strong>
            <p>
              Real output must be validated against the declared project
              requirements before download.
            </p>
          </div>
        </div>
      </Panel>
      <Panel className="downloads">
        <div className="panel-heading">
          <h2>Download center</h2>
          <Download size={20} />
        </div>
        <div className="download-item">
          <div>
            <strong>Illustrative analysis</strong>
            <p>Selected synthetic metrics · JSON</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onPress={() =>
              download(
                "illustrative-analysis.json",
                JSON.stringify({ illustrative: true, candidate }, null, 2),
              )
            }
          >
            <Download size={15} />
            Download
          </Button>
        </div>
        <div className="download-item">
          <div>
            <strong>Configuration draft</strong>
            <p>Schema and proposed settings · JSON</p>
          </div>
          <Button variant="outline" size="sm" onPress={exportConfig}>
            <Download size={15} />
            Download
          </Button>
        </div>
        <div className="download-item muted">
          <div>
            <strong>Anonymized dataset</strong>
            <p>Requires connected Python engine</p>
          </div>
          <Button variant="outline" size="sm" isDisabled>
            Unavailable
          </Button>
        </div>
        <div className="download-item muted">
          <div>
            <strong>Validated release package</strong>
            <p>Requires final run and validation</p>
          </div>
          <Button variant="outline" size="sm" isDisabled>
            Unavailable
          </Button>
        </div>
      </Panel>
    </div>
  );
}
