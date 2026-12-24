import { load } from "cheerio";
import type { XbrlFact } from "@/lib/types";

type Node = ReturnType<ReturnType<typeof load>["root"]>[0]["children"][number];

const BLOCK = new Set(
  "address article aside blockquote body center dd div dl dt fieldset footer form h1 h2 h3 h4 h5 h6 header hr li main ol p pre section table tbody tfoot thead tr ul".split(" "),
);
const SKIP = new Set(["script", "style", "head", "ix:header", "noscript"]);

export interface ParsedFiling {
  /** Paragraphs in reading order. A table row becomes one block. */
  blocks: string[];
  facts: XbrlFact[];
  companyName: string | null;
  form: string | null;
}

export function parseFilingHtml(html: string): ParsedFiling {
  // Inline XBRL is XHTML, where <a/> really is closed; ordinary HTML follows looser rules.
  const isXhtml = /<ix:header/i.test(html);
  const root = load(html, isXhtml ? { xml: { xmlMode: true, decodeEntities: true } } : undefined).root()[0];

  const blocks: string[] = [];
  let line = "";
  const flush = () => {
    const text = line.replaceAll("&nbsp;", " ").replace(/\s+/g, " ").trim();
    if (text) blocks.push(text);
    line = "";
  };
  const visit = (node: Node, inRow: boolean): void => {
    if (node.type === "text") {
      line += node.data;
      return;
    }
    if (!("children" in node) || !("name" in node)) return;
    const name = node.name.toLowerCase();
    if (SKIP.has(name) || /display:\s*none/i.test(node.attribs?.style ?? "")) return;
    if (name === "br") {
      line += " ";
      return;
    }
    const isRow = name === "tr" && !inRow;
    const breaks = BLOCK.has(name) && !inRow;
    if (breaks) flush();
    for (const child of node.children) visit(child, inRow || isRow);
    if (name === "td" || name === "th" || (inRow && BLOCK.has(name))) line += " ";
    if (breaks) flush();
  };
  for (const child of root.children) visit(child, false);
  flush();

  return { blocks, ...(isXhtml ? inlineFacts(root.children) : { facts: [], companyName: null, form: null }) };
}

const localName = (qname: string) => qname.split(":").at(-1)!;

function textOf(node: Node): string {
  if (node.type === "text") return node.data;
  return "children" in node ? node.children.map(textOf).join("") : "";
}

/** Reads the tagged numbers inside a filing, including the product and segment splits. */
function inlineFacts(nodes: Node[]): Pick<ParsedFiling, "facts" | "companyName" | "form"> {
  const contexts = new Map<string, { start?: string; end: string; dims?: Record<string, string> }>();
  const units = new Map<string, string>();
  const raw: { attribs: Record<string, string>; text: string }[] = [];
  const names: Record<string, string> = {};

  const childText = (node: Node, wanted: string): string | undefined => {
    if (!("children" in node)) return undefined;
    for (const child of node.children) {
      if ("name" in child && localName(child.name) === wanted) return textOf(child).trim();
      const deeper = childText(child, wanted);
      if (deeper !== undefined) return deeper;
    }
    return undefined;
  };
  const members = (node: Node, dims: Record<string, string>): Record<string, string> => {
    if ("name" in node && "attribs" in node && /^(explicit|typed)Member$/.test(localName(node.name))) {
      dims[node.attribs.dimension] = textOf(node).trim();
    }
    if ("children" in node) node.children.forEach((child) => members(child, dims));
    return dims;
  };
  const visit = (node: Node): void => {
    if (!("children" in node)) return;
    if ("name" in node && "attribs" in node) {
      const name = localName(node.name);
      if (name === "context") {
        const end = childText(node, "endDate") ?? childText(node, "instant");
        const dims = members(node, {});
        if (end) contexts.set(node.attribs.id, { start: childText(node, "startDate"), end, dims: Object.keys(dims).length ? dims : undefined });
        return;
      }
      if (name === "unit") {
        units.set(node.attribs.id, childText(node, "divide") === undefined ? localName(childText(node, "measure") ?? "") : "ratio");
        return;
      }
      if (name === "nonFraction") raw.push({ attribs: node.attribs, text: textOf(node) });
      if (name === "nonNumeric") names[node.attribs.name] ??= textOf(node).trim();
    }
    node.children.forEach(visit);
  };
  nodes.forEach(visit);

  const facts: XbrlFact[] = [];
  for (const { attribs, text } of raw) {
    const context = contexts.get(attribs.contextRef);
    if (!context || !attribs.name?.startsWith("us-gaap:")) continue;
    const value = readNumber(text, attribs);
    if (value === null) continue;
    facts.push({ tag: localName(attribs.name), unit: units.get(attribs.unitRef) ?? "", value, ...context });
  }
  return { facts, companyName: names["dei:EntityRegistrantName"] ?? null, form: names["dei:DocumentType"] ?? null };
}

export function readNumber(text: string, attribs: Record<string, string>): number | null {
  const format = attribs.format ?? "";
  let digits = text.replace(/\s/g, "");
  if (/zero|fixed-zero|numdash/i.test(format) || /^[-\u2013\u2014]$/.test(digits)) return 0;
  digits = /num-?comma-?decimal/i.test(format) ? digits.replaceAll(".", "").replace(",", ".") : digits.replaceAll(",", "");
  if (!/^\d+(\.\d+)?$/.test(digits)) return null;
  const value = Number(`${digits}e${Number(attribs.scale ?? 0)}`);
  return attribs.sign === "-" ? -value : value;
}
