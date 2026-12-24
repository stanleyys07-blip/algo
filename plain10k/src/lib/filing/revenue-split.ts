import type { RevenuePart, XbrlFact } from "@/lib/types";
import { isAnnual } from "@/lib/xbrl/parse";
import { FLOW_TAGS } from "@/lib/xbrl/tags";

/** "us-gaap:IPhoneMember" -> "iPhone", "aapl:WearablesHomeandAccessoriesMember" -> "Wearables Home and Accessories". */
export function memberLabel(member: string): string {
  const name = member.split(":").at(-1)!.replace(/(Segment)?Member$/, "");
  if (name === "Product" || name === "Service") return `${name}s`; // the standard tags are singular
  return name
    .replace(/(?<!Br|Dem|Isl|Thail|Finl)and(?=[A-Z])/g, " And ")
    .replace(/^I(?=(Phone|Pad|Cloud|Tunes)(?![a-z]))/, "i")
    .replace(/(?<=[a-z0-9])(?=[A-Z])/g, " ")
    .replace(/(?<=[A-Z])(?=[A-Z][a-z])/g, " ")
    .replace(/^i (?=[A-Z])/, "i")
    .replace(/\s+/g, " ")
    .replace(/ (And|Of|The|For|To) /g, (w) => w.toLowerCase())
    .trim();
}

/** Returns the split only when its parts add up to total revenue, so a partial one is never shown. */
export function revenueSplit(facts: XbrlFact[], total: number, periodEnd: string): RevenuePart[] | null {
  const axes = ["srt:ProductOrServiceAxis", "us-gaap:StatementBusinessSegmentsAxis"];
  for (const axis of axes) {
    for (const tag of FLOW_TAGS.revenue) {
      const parts = new Map<string, number>();
      for (const f of facts) {
        const dims = Object.entries(f.dims ?? {});
        if (f.tag === tag && f.end === periodEnd && isAnnual(f) && dims.length === 1 && dims[0][0] === axis && f.value > 0) {
          parts.set(dims[0][1], f.value);
        }
      }
      const exact = reconcile([...parts], total);
      if (exact) {
        return exact
          .sort((a, b) => b[1] - a[1])
          .map(([member, value]) => ({ label: memberLabel(member), value, share: value / total }));
      }
    }
  }
  return null;
}

type Part = [string, number];

function reconcile(parts: Part[], total: number): Part[] | null {
  const sum = (list: Part[]) => list.reduce((s, [, v]) => s + v, 0);
  const valid = (list: Part[], tolerance: number) =>
    list.length >= 2 && list.length <= 12 && Math.abs(sum(list) - total) <= total * tolerance;
  if (valid(parts, 0.01)) return parts;
  // Subtotals such as "Products" sit beside the items they contain. Remove one, if that makes the sum exact.
  for (const [subtotal] of parts) {
    const rest = parts.filter(([m]) => m !== subtotal);
    if (valid(rest, 0.0005)) return rest;
  }
  return null;
}
