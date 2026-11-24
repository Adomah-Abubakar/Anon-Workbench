import type { ReactNode } from "react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { DatasetBanner } from "../DatasetBanner";
import { WorkspaceNotifications } from "../WorkspaceNotifications";
import { Footer } from "./Footer";
import { PageHeading } from "./PageHeading";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { WorkspaceDialog } from "./WorkspaceDialog";

export function AppShell({ children }: { children: ReactNode }) {
  const { mobileNav, setMobileNav, modal } = useWorkspace();
  return (
    <div className="app-shell">
      {mobileNav && (
        <button
          className="nav-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileNav(false)}
        />
      )}
      <Sidebar />
      <div className="workspace">
        <Topbar />
        <main>
          <PageHeading />
          <DatasetBanner />
          <WorkspaceNotifications />
          {children}
          <Footer />
        </main>
      </div>
      {modal && <WorkspaceDialog />}
    </div>
  );
}
