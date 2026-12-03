const short = (n: number) => n.toLocaleString("en-PK", { maximumFractionDigits: 0 });

/** Income, costs and profit for a project card. A dash means the figures are not available. */
export function ProjectFigures({ revenue, costs }: { revenue?: number; costs?: number }) {
  const known = revenue !== undefined && costs !== undefined;
  const rows: [string, string, string?][] = [
    ["Income", known ? short(revenue) : "—"],
    ["Costs", known ? short(costs) : "—"],
    [
      "Profit",
      known ? short(revenue - costs) : "—",
      known ? (revenue - costs < 0 ? "bad" : "good") : undefined,
    ],
  ];
  return (
    <dl className="project-figures">
      {rows.map(([label, value, tone]) => (
        <div key={label} className={tone}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
