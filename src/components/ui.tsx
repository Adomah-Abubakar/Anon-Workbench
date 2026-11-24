import { Check, FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "green" | "amber" | "neutral";
}) {
  return (
    <span className={`badge ${tone}`}>
      {tone === "green" && <Check size={12} />} {children}
    </span>
  );
}
export function Panel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={`panel ${className}`}>{children}</section>;
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <Panel className="empty">
      <FlaskConical size={36} />
      <h2>{title}</h2>
      <p>{children}</p>
    </Panel>
  );
}
