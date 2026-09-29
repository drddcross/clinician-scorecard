import { parseISO } from "date-fns";

// Parse ISO date strings safely (treats date-only strings as local time).
export const parseISODate = (s: string) => {
  try {
    return parseISO(s);
  } catch {
    return new Date(s);
  }
};
