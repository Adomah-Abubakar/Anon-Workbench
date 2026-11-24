import { candidates, eligible } from "../../data";
export function DemoChart({
  selected,
  onSelect,
}: {
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <svg
      className="tradeoff"
      viewBox="0 0 660 270"
      role="img"
      aria-label="Illustrative candidate information loss versus homogeneity exposure. Select a dot to inspect a candidate."
    >
      {[0, 10, 20, 30, 40].map((v) => (
        <g key={v}>
          <line
            x1="63"
            x2="635"
            y1={216 - v * 4.3}
            y2={216 - v * 4.3}
            stroke="var(--chart-grid, #e8edef)"
          />
          <text x="49" y={220 - v * 4.3} textAnchor="end">
            {v}
          </text>
        </g>
      ))}
      {[0.2, 0.25, 0.3, 0.35, 0.4].map((v) => (
        <g key={v}>
          <line
            x1={63 + (v - 0.2) * 2860}
            x2={63 + (v - 0.2) * 2860}
            y1="44"
            y2="216"
            stroke="var(--chart-grid, #e8edef)"
          />
          <text x={63 + (v - 0.2) * 2860} y="239" textAnchor="middle">
            {v.toFixed(2)}
          </text>
        </g>
      ))}
      <text x="350" y="264" textAnchor="middle">
        Information loss
      </text>
      <text transform="translate(16 137) rotate(-90)" textAnchor="middle">
        Homogeneity exposure (%)
      </text>
      {candidates.map((c) => (
        <g
          key={c.id}
          tabIndex={0}
          role="button"
          aria-label={`Select ${c.id}`}
          onClick={() => onSelect(c.id)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelect(c.id);
            }
          }}
          className="chart-dot"
        >
          <title>{`${c.id}: IL ${c.il}, HA ${c.ha}`}</title>
          <circle
            cx={63 + (c.il - 0.2) * 2860}
            cy={216 - (c.ha / 2400) * 100 * 4.3}
            r="15"
            fill="transparent"
          />
          {c.id === selected && (
            <circle
              cx={63 + (c.il - 0.2) * 2860}
              cy={216 - (c.ha / 2400) * 100 * 4.3}
              r="10"
              fill="none"
              stroke="var(--chart-accent, #13867e)"
            />
          )}
          <circle
            cx={63 + (c.il - 0.2) * 2860}
            cy={216 - (c.ha / 2400) * 100 * 4.3}
            r="5.5"
            fill={
              eligible(c)
                ? "var(--chart-good, #09847c)"
                : "var(--chart-review, #eeaa36)"
            }
            stroke="var(--chart-marker-stroke, white)"
            strokeWidth="2"
          />
        </g>
      ))}
    </svg>
  );
}
