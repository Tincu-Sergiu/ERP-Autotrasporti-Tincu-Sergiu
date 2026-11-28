import { refreshSession } from "@netlify/identity";

function readJwt(): string | null {
  const m = document.cookie.match(/(?:^|;\s*)nf_jwt=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public data?: unknown) {
    super(message);
  }
}

async function authHeaders(): Promise<Record<string, string>> {
  await refreshSession().catch(() => null);
  const token = readJwt();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = { ...(await authHeaders()), ...((init.headers as Record<string, string>) ?? {}) };
  if (init.body && typeof init.body === "string") headers["Content-Type"] = "application/json";
  const res = await fetch(`/api${path}`, { ...init, headers });
  if (!res.ok) {
    let data: { error?: string } | undefined;
    try {
      data = await res.json();
    } catch {
      /* not json */
    }
    throw new ApiError(data?.error ?? `Eroare ${res.status}`, res.status, data);
  }
  return res;
}

export const api = {
  get: async <T>(path: string) => (await apiFetch(path)).json() as Promise<T>,
  post: async <T>(path: string, body: unknown) =>
    (await apiFetch(path, { method: "POST", body: JSON.stringify(body) })).json() as Promise<T>,
  put: async <T>(path: string, body: unknown) =>
    (await apiFetch(path, { method: "PUT", body: JSON.stringify(body) })).json() as Promise<T>,
  patch: async <T>(path: string, body: unknown) =>
    (await apiFetch(path, { method: "PATCH", body: JSON.stringify(body) })).json() as Promise<T>,
  del: async (path: string) => {
    await apiFetch(path, { method: "DELETE" });
  },
};

// Types shared with the server responses
export type Role = "owner" | "admin" | "operator";
export type Me = { email: string; name: string; role: Role };
export type Vehicle = { id: number; plate: string; kind: string; model: string; year: number | null; notes: string };
export type Driver = { id: number; fullName: string; phone: string; email: string; notes: string };
export type Deadline = {
  id: number;
  vehicleId: number | null;
  driverId: number | null;
  docType: string;
  dueDate: string;
  notes: string;
  vehiclePlate: string | null;
  driverName: string | null;
};
export type Task = { id: number; month: string; title: string; done: boolean; doneBy: string };
export type DocRow = {
  id: number;
  title: string;
  category: string;
  fileName: string;
  contentType: string;
  size: number;
  vehicleId: number | null;
  driverId: number | null;
  uploadedBy: string;
  createdAt: string;
  vehiclePlate: string | null;
  driverName: string | null;
};
export type TeamMember = { id: number; email: string; name: string; role: "admin" | "operator" };
