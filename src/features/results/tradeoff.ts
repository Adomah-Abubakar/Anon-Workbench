import type { TrialPlot } from "../../api";

export function buildTradeoff(reports: TrialPlot[], selected: TrialPlot) {
  // Different lambda weights are allowed on the plot, but objectives are never ranked.
  const schema = JSON.stringify(selected.configuration.attributes);
  const points = reports.flatMap((report, index) => {
    const sameInput = report.comparison_key && selected.comparison_key
      ? report.comparison_key === selected.comparison_key
      : report.dataset_id === selected.dataset_id && JSON.stringify(report.configuration.attributes) === schema;
    if (
      !sameInput ||
      report.source_sha256 !== selected.source_sha256 ||
      report.records !== selected.records ||
      report.records <= 0 ||
      !Number.isFinite(report.metrics.information_loss) ||
      report.metrics.information_loss < 0 ||
      !Number.isFinite(report.privacy.homogeneity_attack_records) ||
      report.privacy.homogeneity_attack_records < 0 ||
      report.privacy.homogeneity_attack_records > report.records
    )
      return [];
    return [
      {
        report,
        trial: report.trial_number ?? index + 1,
        il: report.metrics.information_loss,
        exposure:
          (100 * report.privacy.homogeneity_attack_records) / report.records,
      },
    ];
  });
  // Keep zero visible and allow IL > 1; never clamp measured results to [0, 1].
  const xMax = Math.max(0.1, ...points.map((p) => p.il)) * 1.15;
  const yMax = Math.min(
    100,
    Math.max(10, ...points.map((p) => p.exposure)) * 1.15,
  );
  const groups = new Map<string, typeof points>();
  for (const point of points) {
    const key = `${point.il}:${point.exposure}`;
    groups.set(key, [...(groups.get(key) ?? []), point]);
  }
  return {
    points,
    groups: [...groups.values()],
    xMax,
    yMax,
    omitted: reports.length - points.length,
  };
}
