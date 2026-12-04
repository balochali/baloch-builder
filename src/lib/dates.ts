import { format, parseISO, isValid } from "date-fns";

/** Format an ISO date string to a readable date (DD MMM YYYY) */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = parseISO(iso);
  return isValid(d) ? format(d, "dd MMM yyyy") : "—";
}

/** Return current time as ISO string */
export function nowISO(): string {
  return new Date().toISOString();
}

/** True for a plain "YYYY-MM-DD" date, which tables show as "08 Nov 2026". */
export const isPlainDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
