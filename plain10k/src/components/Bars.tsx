import { formatMoney } from "@/lib/metrics/format";

export interface Bar {
  label: string;
  value: number | null;
  color: string;
  detail?: string;
}

/** Horizontal bars on one shared scale. Every bar is labelled, so color is never the only cue. */
export function Bars({ bars }: { bars: Bar[] }) {
  const values = bars.map((b) => b.value ?? 0);
  const low = Math.min(0, ...values);
  const range = Math.max(0, ...values) - low || 1;
  const zero = (-low / range) * 100;
  return (
    <dl className="space-y-4">
      {bars.map(({ label, value, color, detail }) => (
        <div key={label}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <dt>{label}</dt>
            <dd className="font-medium tabular-nums">
              {value === null ? <span className="font-normal text-muted">not reported</span> : formatMoney(value)}
              {detail && <span className="ml-2 font-normal text-muted">{detail}</span>}
            </dd>
          </div>
          <div aria-hidden className="relative mt-1.5 h-3">
            <div className="absolute -inset-y-0.5 w-px bg-muted" style={{ left: `min(${zero}%, 100% - 1px)` }} />
            {value !== null && (
              <div
                className={`absolute inset-y-0 min-w-0.5 ${value < 0 ? "rounded-l" : "rounded-r"}`}
                style={{ background: color, width: `${(Math.abs(value) / range) * 100}%`, ...(value < 0 ? { right: `${100 - zero}%` } : { left: `${zero}%` }) }}
              />
            )}
          </div>
        </div>
      ))}
    </dl>
  );
}
