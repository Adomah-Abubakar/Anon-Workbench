import { useEffect, useState } from "react";
import { apiRequest } from "../api";
export function useBackendConnection() {
  const [backend, setBackend] = useState<"checking" | "online" | "offline">(
    "checking",
  );
  useEffect(() => {
    let cancelled = false;
    async function check() {
      try {
        const health = await apiRequest<{ service: string; status: string }>(
          "/health",
        );
        if (!cancelled)
          setBackend(
            health.service === "anonworkbench" && health.status === "ok"
              ? "online"
              : "offline",
          );
      } catch {
        if (!cancelled) setBackend("offline");
      }
    }
    void check();
    const timer = window.setInterval(check, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);
  return { backend, setBackend };
}
