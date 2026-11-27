type MetricCardProps = {
  label: string;
  value: string;
  detail: string;
  tone?: "teal" | "blue" | "amber" | "rose";
};

export function MetricCard({
  label,
  value,
  detail,
  tone = "teal",
}: MetricCardProps) {
  return (
    <article className={`metric-card metric-card--${tone}`}>
      <span className="metric-card__label">{label}</span>
      <strong className="metric-card__value">{value}</strong>
      <span className="metric-card__detail">{detail}</span>
    </article>
  );
}
