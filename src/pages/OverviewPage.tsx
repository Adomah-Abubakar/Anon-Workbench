import { useRef, useState } from "react";
import { Button } from "@heroui/react";
import { ArrowRight, FolderOpen, Plus, Presentation } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";
import { workflowGuide } from "../app/workflowGuide";
import { Panel, Badge } from "../components/ui";
import { WorkspaceStats } from "../components/WorkspaceStats";
import { SavedProjects } from "../features/projects/SavedProjects";
import { DemoPreview } from "../features/demo/DemoPreview";
import "../features/overview/overview.css";

export function OverviewPage() {
  const { dataset, confirmed, workbook, uploadAvailable, activeRun, ledger, busy, startNewProject, go, setTab } = useWorkspace();
  const [showDemo, setShowDemo] = useState(false);
  const savedProjects = useRef<HTMLDivElement>(null);
  const guide = workflowGuide({ dataset, confirmed, pendingImport: !!workbook, uploadAvailable,
    activeRun, trialCount: ledger.total_count, completedCount: ledger.trials.filter(t => t.status === "completed").length });
  const hasProject = !!(dataset.id || dataset.metadata_only || workbook);
  return <>
    <Panel className="overview-intro"><h2>Your research, one project at a time</h2>
      <p>Import a dataset, define its attributes, and compare trial evidence before downloading an anonymized output.</p>
      <div className="overview-actions">
        <Button isDisabled={busy} onPress={() => { void startNewProject(); }}><Plus size={16} />New project</Button>
        <Button variant="outline" onPress={() => { savedProjects.current?.scrollIntoView({ behavior: "smooth", block: "start" }); savedProjects.current?.focus({ preventScroll: true }); }}><FolderOpen size={16} />Open saved project</Button>
        <Button variant="outline" onPress={() => setShowDemo(value => !value)}><Presentation size={16} />{showDemo ? "Hide demo" : "Explore demo"}</Button>
      </div>
    </Panel>
    {showDemo && <DemoPreview onClose={() => setShowDemo(false)} />}
    <Panel className="overview-next"><div><Badge>{hasProject ? "Continue your project" : "Getting started"}</Badge><h2>Your next step</h2><h3>{guide.title}</h3><p>{guide.description}</p></div>
      <Button onPress={() => { if (guide.page === "Analysis") setTab(guide.action === "View trial history" || guide.action === "View trial progress" ? "Run history" : "Comparison"); go(guide.page); }}>{guide.action}<ArrowRight size={16} /></Button>
    </Panel>
    {hasProject && !workbook && <WorkspaceStats />}
    <div ref={savedProjects} tabIndex={-1} aria-label="Saved project list"><SavedProjects /></div>
  </>;
}
