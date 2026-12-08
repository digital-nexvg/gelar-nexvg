import type { CompanySegment } from "./companySegment";

export type AdminClientStatus = "active" | "inactive";

export type AdminClientUser = {
  id: string;
  login: string;
  email: string;
  status: AdminClientStatus;
  mustChangePassword: boolean;
  lastSeenAt: string | null;
};

export type AdminClient = {
  id: string;
  companyName: string;
  email: string;
  segment: CompanySegment;
  logoDataUrl: string | null;
  status: AdminClientStatus;
  passwordSetupComplete: boolean;
  createdAt: string;
  users: AdminClientUser[];
};
