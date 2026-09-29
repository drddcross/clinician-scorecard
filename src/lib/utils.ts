import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Parse a stored date (ISO string or Date) as a LOCAL date at midnight,
// avoiding timezone shifts that turn "2026-06-01T00:00:00Z" into May 31 in US timezones.
export function parseLocalDate(value: any): Date {
  if (!value) return new Date("2000-01-01");
  const str = typeof value === "string" ? value : new Date(value).toISOString();
  const datePart = str.split("T")[0];
  const d = new Date(datePart + "T00:00:00");
  return isNaN(d.getTime()) ? new Date("2000-01-01") : d;
}
