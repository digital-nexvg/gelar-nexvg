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
      <img className="brand__logo" src="/logo.jpg" alt="Gelar NexVG" />
      <span className="brand__subtitle">{subtitle}</span>
    </Link>
  );
}
