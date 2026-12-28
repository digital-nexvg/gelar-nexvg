type CompanyLogoProps = {
  companyName: string;
  logoDataUrl: string | null;
  className: string;
};

export function CompanyLogo({
  companyName,
  logoDataUrl,
  className,
}: CompanyLogoProps) {
  if (!logoDataUrl) return null;

  return (
    <img
      alt={companyName}
      className={className}
      src={logoDataUrl}
    />
  );
}
