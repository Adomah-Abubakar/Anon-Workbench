import { createContext, useContext, type ReactNode } from "react";
import { useWorkspaceState, type WorkspaceState } from "./useWorkspaceState";

const WorkspaceContext = createContext<WorkspaceState | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const workspace = useWorkspaceState();
  return (
    <WorkspaceContext.Provider value={workspace}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace)
    throw new Error(
      "Workspace components must be rendered inside WorkspaceProvider.",
    );
  return workspace;
}
