import { lazy, Suspense, type ComponentType } from "react";
import { AppearanceProvider } from "./app/AppearanceContext";
import { WorkspaceProvider, useWorkspace } from "./app/WorkspaceContext";
import type { WorkflowPage } from "./app/workflow";
import { AppShell } from "./components/layout/AppShell";
import { AttributesPage } from "./pages/AttributesPage";
import { DatasetPage } from "./pages/DatasetPage";
import { ExperimentsPage } from "./pages/ExperimentsPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PreparationPage } from "./pages/PreparationPage";

const AnalysisPage = lazy(() => import("./pages/AnalysisPage").then(module => ({ default: module.AnalysisPage })));
const FinalizePage = lazy(() => import("./pages/FinalizePage").then(module => ({ default: module.FinalizePage })));

const pages: Record<WorkflowPage, ComponentType> = {
  Overview: OverviewPage,
  Dataset: DatasetPage,
  Attributes: AttributesPage,
  Preparation: PreparationPage,
  Experiments: ExperimentsPage,
  Analysis: AnalysisPage,
  "Finalize & Download": FinalizePage,
};

function Workspace() {
  const { page } = useWorkspace();
  const Page = pages[page];
  return (
    <AppShell>
      <Suspense fallback={<section className="panel empty" role="status">Loading workspace view…</section>}><Page /></Suspense>
    </AppShell>
  );
}

export default function App() {
  return (
    <AppearanceProvider>
      <WorkspaceProvider>
        <Workspace />
      </WorkspaceProvider>
    </AppearanceProvider>
  );
}
