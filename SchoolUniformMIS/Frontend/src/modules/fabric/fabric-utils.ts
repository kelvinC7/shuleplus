export function fmtMoney(n: number) {
  return `RWF ${Math.round(n).toLocaleString("en-RW")}`;
}

export function fmtMeters(n: number) {
  return `${Number(n).toLocaleString("en-RW", { maximumFractionDigits: 1 })} m`;
}

export function fabricStatus(remaining: number, reorderLevel = 50) {
  if (remaining <= 0)
    return { label: "Out", tone: "rose" as const, emoji: "🔴" };
  if (remaining < reorderLevel)
    return { label: "Low", tone: "amber" as const, emoji: "🟡" };
  return { label: "Healthy", tone: "emerald" as const, emoji: "🟢" };
}

export function estimatePieces(meters: number, metersPerItem = 1.8) {
  if (metersPerItem <= 0) return 0;
  return Math.floor(meters / metersPerItem);
}

/** Academic-module format: "2025-2026" */
export function formatAcademicYear(startYear: number) {
  return `${startYear}-${startYear + 1}`;
}

/** Current academic year label in Academic format (e.g. 2026-2027). */
export function currentAcademicYear(date = new Date()) {
  const y = date.getFullYear();
  // School year spans calendar year → next year (same as Academic module).
  return formatAcademicYear(y);
}

/** Select options around the current year, Academic format. */
export function academicYearOptions(around = new Date().getFullYear()) {
  return [around - 2, around - 1, around, around + 1, around + 2].map(
    formatAcademicYear,
  );
}

export const TERM_OPTIONS = ["Term 1", "Term 2", "Term 3"] as const;

/** Academic year (e.g. 2025-2026) that a date belongs to. */
export function academicYearOfDate(value?: string | Date | null): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const year = d.getFullYear();
  const start = d.getMonth() >= 8 ? year : year - 1;
  return `${start}-${start + 1}`;
}

/** Term that a date belongs to (Term 1: Sep–Dec, Term 2: Jan–Apr, Term 3: May–Aug). */
export function termOfDate(value?: string | Date | null): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const month = d.getMonth();
  if (month >= 8) return "Term 1";
  if (month <= 3) return "Term 2";
  return "Term 3";
}

/** Filter records by academic year and/or term using their date value. */
export function matchesAcademicPeriod(
  value: string | Date | null | undefined,
  year: string,
  term: string,
): boolean {
  if (!year && !term) return true;
  if (!value) return false;
  if (year && academicYearOfDate(value) !== year) return false;
  if (term && termOfDate(value) !== term) return false;
  return true;
}
