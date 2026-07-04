// Money is always integer euro cents (CONTEXT.md). EUR is the only currency.
// No floats anywhere in domain math — parsing and formatting are integer-only.

export function assertIntegerCents(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be integer cents, got ${value}`);
  }
}

// Parses user input like "12345", "12345.67", "12 345,67" into cents.
// Returns null on anything ambiguous or invalid. Integer math only.
export function parseEuroToCents(input: string): number | null {
  const cleaned = input.trim().replace(/[\s  ]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0") || "0");
  return Number.isSafeInteger(cents) ? cents : null;
}

// "1234,56" — plain form-input representation, integer math only.
export function formatCentsPlain(cents: number): string {
  assertIntegerCents(cents, "amount");
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.trunc(abs / 100)},${(abs % 100).toString().padStart(2, "0")}`;
}

// "12 345,67 €" — manual integer formatting so no float ever enters the path.
export function formatCents(cents: number): string {
  assertIntegerCents(cents, "amount");
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const whole = Math.trunc(abs / 100).toString();
  const frac = (abs % 100).toString().padStart(2, "0");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${sign}${grouped},${frac} €`;
}
