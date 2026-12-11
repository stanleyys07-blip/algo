// Number / date formatting helpers. All financial figures render in tabular mono.

const SYMBOL: Record<string, string> = { USD: "$", GBP: "£", EUR: "€", JPY: "¥", CHF: "CHF ", MYR: "RM ", SGD: "S$", HKD: "HK$" };

export function money(value: number, currency = "USD", opts: { compact?: boolean; decimals?: number; sign?: boolean } = {}) {
  const { compact = false, decimals, sign = false } = opts;
  const abs = Math.abs(value);
  let body: string;
  if (compact && abs >= 1_000_000) body = (abs / 1_000_000).toFixed(decimals ?? 2) + "M";
  else if (compact && abs >= 10_000) body = (abs / 1_000).toFixed(decimals ?? 1) + "k";
  else
    body = abs.toLocaleString("en-US", {
      minimumFractionDigits: decimals ?? 2,
      maximumFractionDigits: decimals ?? 2,
    });
  const prefix = value < 0 ? "−" : sign && value > 0 ? "+" : "";
  return `${prefix}${SYMBOL[currency] ?? currency + " "}${body}`;
}

export function pct(value: number, opts: { decimals?: number; sign?: boolean } = {}) {
  const { decimals = 2, sign = false } = opts;
  const s = (Math.abs(value) * 100).toFixed(decimals);
  const prefix = value < 0 ? "−" : sign && value > 0 ? "+" : "";
  return `${prefix}${s}%`;
}

/** Format a mark already expressed in percent units (e.g. 68.4 → "68.4%"). */
export function mark(value: number | null | undefined, decimals = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value.toFixed(decimals)}%`;
}

export function num(value: number, decimals = 2) {
  return value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function qty(value: number) {
  return value.toLocaleString("en-US", { maximumFractionDigits: value < 10 ? 6 : 2 });
}

export function shortDate(d: Date | string) {
  return new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function dayMonth(d: Date | string) {
  return new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

export function toInputDate(d: Date | string | null | undefined) {
  if (!d) return "";
  const date = new Date(d);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export const MS_DAY = 86_400_000;

export function daysUntil(d: Date | string, now = new Date()) {
  return (new Date(d).getTime() - now.getTime()) / MS_DAY;
}

export function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function signClass(v: number) {
  return v > 0 ? "text-emerald" : v < 0 ? "text-crimson" : "text-mist";
}
