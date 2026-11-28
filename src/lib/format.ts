export function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
}

export function daysUntil(iso: string, today = todayISO()): number {
  const a = Date.parse(`${today}T12:00:00Z`);
  const b = Date.parse(`${iso}T12:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export type Status = "expired" | "warning" | "ok";
export function statusOf(iso: string, today = todayISO()): Status {
  const d = daysUntil(iso, today);
  return d < 0 ? "expired" : d <= 30 ? "warning" : "ok";
}

export function relLabel(iso: string, today = todayISO()): string {
  const d = daysUntil(iso, today);
  if (d === 0) return "azi";
  if (d === 1) return "mâine";
  if (d === -1) return "ieri";
  if (d < 0) return `expirat de ${-d} zile`;
  return `în ${d} zile`;
}

export function fmtDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

export function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const MONTHS_RO = [
  "Ianuarie", "Februarie", "Martie", "Aprilie", "Mai", "Iunie",
  "Iulie", "August", "Septembrie", "Octombrie", "Noiembrie", "Decembrie",
];
export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTHS_RO[m - 1]} ${y}`;
}
export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export const VEHICLE_KINDS: Record<string, string> = {
  trattore: "Trattore stradale",
  semirimorchio: "Semirimorchio",
  motrice: "Motrice / Camion",
  furgone: "Furgone",
  auto: "Autovettura",
};

export const VEHICLE_DOCS = [
  "Revisione",
  "Assicurazione RCA",
  "Bollo",
  "Tachigrafo (taratura)",
  "Cronotachigrafo – scarico",
  "Licenza conto terzi",
  "ATP",
  "ADR veicolo",
  "Tagliando",
];
export const DRIVER_DOCS = [
  "Patente",
  "CQC",
  "Carta tachigrafica",
  "ADR conducente",
  "Visita medica",
  "Carta d'identità",
  "Permesso di soggiorno",
];
export const COMPANY_DOCS = ["DURC", "Iscrizione Albo", "Polizza merci", "Certificato camerale", "Altro"];

export const DOC_CATEGORIES = ["CMR", "Fattura gasolio", "Fattura cliente", "Contratto", "Libretto", "Assicurazione", "F24", "Busta paga", "Multa", "Altro"];
