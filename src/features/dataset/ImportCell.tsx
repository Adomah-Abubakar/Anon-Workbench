import type { CellAnnotation } from "../../data";

export function ImportCell({
  value,
  annotation,
}: {
  value: string;
  annotation?: CellAnnotation;
}) {
  if (!annotation) return <>{value === "" ? <em>Missing</em> : value}</>;
  const cached = annotation.kind === "formula_cached";
  return (
    <span
      className="import-cell"
      title={`${annotation.coordinate}: ${annotation.formula ?? annotation.display}`}
    >
      <span>
        {cached ? (
          value === "" ? (
            <em>Empty result</em>
          ) : (
            value
          )
        ) : (
          annotation.display
        )}
      </span>
      <small>
        {cached
          ? "Saved formula result"
          : annotation.kind === "formula_unavailable"
            ? "No saved result"
            : "Cell issue"}
      </small>
    </span>
  );
}
