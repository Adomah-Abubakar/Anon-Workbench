import { Button } from "@heroui/react";
import { BookOpen, ChevronRight, ShieldCheck, Upload } from "lucide-react";
import { steps } from "../app/workflow";
import { useWorkspace } from "../app/WorkspaceContext";
import { Badge, Panel } from "../components/ui";
import { WorkspaceStats } from "../components/WorkspaceStats";

export function OverviewPage() {
  const { go } = useWorkspace();

  return (
    <>
      <WorkspaceStats />
      <div className="overview-grid">
        <Panel className="welcome">
          <div className="feature-icon">
            <ShieldCheck size={28} />
          </div>
          <Badge tone="green">A considered approach to data privacy</Badge>
          <h2>
            Good research starts
            <br />
            with informed decisions.
          </h2>
          <p>
            Explore your data, define its privacy requirements, and compare the
            evidence before finalizing an anonymized dataset.
          </p>
          <div className="button-row">
            <Button onPress={() => go("Dataset")}>
              <Upload size={16} />
              Upload your dataset
            </Button>
            <Button variant="outline" onPress={() => go("Analysis")}>
              Explore demo analysis
            </Button>
          </div>
        </Panel>
        <Panel>
          <div className="panel-heading">
            <h2>Your next steps</h2>
            <Badge>Getting started</Badge>
          </div>
          {[
            "Upload and inspect your dataset",
            "Confirm attribute roles and types",
            "Choose preparation policies",
            "Design and compare configurations",
          ].map((s, i) => (
            <button
              className="next-step"
              key={s}
              onClick={() => go(steps[i + 1].name)}
            >
              <span>{i + 1}</span>
              {s}
              <ChevronRight size={16} />
            </button>
          ))}
        </Panel>
      </div>
      <div className="capability-note">
        <BookOpen size={20} />
        <div>
          <strong>A connected local research workspace</strong>
          <p>
            Uploaded CSVs and selected Excel worksheets are profiled by Python.
            Confirm your schema, resolve missing values, and run a bounded trial
            to obtain real metrics. The design demo remains illustrative only.
          </p>
        </div>
      </div>
    </>
  );
}
