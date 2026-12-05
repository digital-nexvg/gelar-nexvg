export const COMPANY_SEGMENT_OPTIONS = [
  { value: "climatization", label: "Climatização e refrigeração" },
  { value: "automotive", label: "Loja Automotiva" },
  { value: "aesthetics", label: "Clínica de Estética" },
] as const;

export type CompanySegment =
  (typeof COMPANY_SEGMENT_OPTIONS)[number]["value"];

export const COMPANY_SEGMENT_LABELS: Record<CompanySegment, string> = {
  climatization: "Climatização e refrigeração",
  automotive: "Loja Automotiva",
  aesthetics: "Clínica de Estética",
};
