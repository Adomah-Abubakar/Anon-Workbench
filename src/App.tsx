import type { ComponentType } from "react";
import { AppearanceProvider } from "./app/AppearanceContext";
import { WorkspaceProvider, useWorkspace } from "./app/WorkspaceContext";
import type { WorkflowPage } from "./app/workflow";
import { AppShell } from "./components/layout/AppShell";
import { AnalysisPage } from "./pages/AnalysisPage";
import { AttributesPage } from "./pages/AttributesPage";
import { DatasetPage } from "./pages/DatasetPage";
import { ExperimentsPage } from "./pages/ExperimentsPage";
import { FinalizePage } from "./pages/FinalizePage";
import { OverviewPage } from "./pages/OverviewPage";
import { PreparationPage } from "./pages/PreparationPage";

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
      <Page />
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
