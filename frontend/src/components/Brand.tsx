import { Link } from "react-router-dom";
import { APP_ROUTES } from "../types/navigation";

type BrandProps = {
  subtitle?: string;
};

export function Brand({ subtitle = "NEXVG Digital Solutions" }: BrandProps) {
  return (
    <Link
      className="brand"
      to={APP_ROUTES.access}
      aria-label="Gelar NexVG — início"
    >
      <span className="brand__mark" aria-hidden="true">
        G
      </span>
      <span className="brand__copy">
        <span className="brand__name">Gelar NexVG</span>
        <span className="brand__subtitle">{subtitle}</span>
      </span>
    </Link>
  );
}
