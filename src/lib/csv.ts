/**
 * RFC 4180 CSV serialisation with spreadsheet formula-injection protection.
 * Cells beginning with = + - @ tab or carriage return are prefixed with a
 * single quote so spreadsheet apps treat them as text (OWASP guidance).
 */
export type CsvColumn<T> = { header: string; value: (row: T) => string | number | boolean | null | undefined };

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function escapeCsvCell(raw: string | number | boolean | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  let value = String(raw);
  if (typeof raw === "string" && FORMULA_PREFIX.test(value)) value = `'${value}`;
  if (/[",\r\n]/.test(value) || value.startsWith("'")) value = `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function toCsv<T>(rows: readonly T[], columns: readonly CsvColumn<T>[]): string {
  const lines = [columns.map((c) => escapeCsvCell(c.header)).join(",")];
  for (const row of rows) lines.push(columns.map((c) => escapeCsvCell(c.value(row))).join(","));
  return lines.join("\r\n") + "\r\n";
}
