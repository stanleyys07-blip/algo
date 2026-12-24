import { notFound } from "next/navigation";
import { contrast, INKS, OTHER, SURFACES } from "@/lib/tokens";

export default function Design() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="py-12">
      <h1 className="text-4xl">Design tokens</h1>
      <p className="mt-2 text-muted">Text needs a contrast of at least 4.5 to meet WCAG AA.</p>
      {Object.entries(SURFACES).map(([surface, background]) => (
        <section key={surface} className="mt-10 border-t border-hairline pt-6">
          <h2 className="text-2xl">On {surface} <span className="font-sans text-sm text-muted">{background}</span></h2>
          <div className="mt-4 grid gap-px sm:grid-cols-2" style={{ background }}>
            {Object.entries(INKS).map(([name, color]) => {
              const ratio = contrast(color, background);
              return (
                <p key={name} className="flex items-baseline justify-between p-4" style={{ color }}>
                  <span className="font-serif text-xl">{name} {color}</span>
                  <span className="tabular-nums">{ratio.toFixed(2)} {ratio >= 4.5 ? "pass" : "FAIL"}</span>
                </p>
              );
            })}
          </div>
        </section>
      ))}
      <p className="mt-8 text-sm text-muted">Decoration only, never text: hairline {OTHER.hairline}. Chart fill only: gold {OTHER.gold}.</p>
    </div>
  );
}
