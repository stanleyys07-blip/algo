import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CardLoader } from "@/components/CardLoader";
import { HealthCardView } from "@/components/HealthCardView";
import { loadExample } from "@/lib/analyze";
import { cleanTicker } from "@/lib/sec/filings";

type Props = { params: Promise<{ ticker: string }> };

function parse(value: string): string {
  try {
    return cleanTicker(decodeURIComponent(value));
  } catch {
    notFound();
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: parse((await params).ticker) };
}

export default async function Page({ params }: Props) {
  const ticker = parse((await params).ticker);
  const example = await loadExample(ticker);
  return example ? <HealthCardView card={example} isExample /> : <CardLoader key={ticker} ticker={ticker} />;
}
