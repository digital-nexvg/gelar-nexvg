export type AdminClientStatus = "active" | "inactive";

export type AdminClientUser = {
  id: string;
  login: string;
  email: string;
  status: AdminClientStatus;
};

export type AdminClient = {
  id: string;
  companyName: string;
  email: string;
  status: AdminClientStatus;
  createdAt: string;
  users: AdminClientUser[];
};
