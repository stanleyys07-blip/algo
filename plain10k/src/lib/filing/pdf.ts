import { getDocumentProxy } from "unpdf";
import { UserError } from "@/lib/types";

/** Rebuilds paragraphs from a PDF using the vertical gaps between lines. */
export async function parseFilingPdf(data: Uint8Array): Promise<string[]> {
  let pdf;
  try {
    pdf = await getDocumentProxy(data);
  } catch {
    throw new UserError("We could not open that PDF. It may be damaged or password-protected.");
  }
  const blocks: string[] = [];
  let paragraph = "";
  const flush = () => {
    const text = paragraph.replace(/\s+/g, " ").trim();
    if (text) blocks.push(text);
    paragraph = "";
  };
  for (let n = 1; n <= pdf.numPages; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    const lines: { y: number; height: number; text: string }[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const y = item.transform[5] as number;
      const last = lines.at(-1);
      if (last && Math.abs(last.y - y) < 2) last.text += item.str;
      else if (item.str.trim()) lines.push({ y, height: item.height || 10, text: item.str });
    }
    lines.forEach((line, i) => {
      const gap = i === 0 ? 0 : lines[i - 1].y - line.y;
      if (gap > line.height * 1.7 || gap < 0 || /^\s*item\s+\d/i.test(line.text)) flush();
      paragraph += `${line.text} `;
    });
    // A paragraph that ends a page mid-sentence continues on the next one.
    if (/[.:;!?]["')\u201D]?\s*$/.test(paragraph) || paragraph.length < 40) flush();
  }
  flush();
  if (blocks.join("").length < 2000) throw new UserError("That PDF has almost no readable text. It may be a scan; try the HTML version from the SEC instead.");
  return blocks;
}
