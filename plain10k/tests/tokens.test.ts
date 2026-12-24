import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, INKS, OTHER, SURFACES } from "@/lib/tokens";
import { wordDiff } from "@/lib/word-diff";

describe("design tokens", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  it.each(Object.entries({ ...SURFACES, ...INKS, ...OTHER }))("%s matches the stylesheet", (name, hex) => {
    expect(css).toContain(`--color-${name}: ${hex};`);
  });
  it("keeps every text color at WCAG AA on every surface", () => {
    for (const ink of Object.values(INKS)) for (const surface of Object.values(SURFACES)) expect(contrast(ink, surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(SURFACES.panel, INKS.claret)).toBeGreaterThanOrEqual(4.5); // button label
  });
});

describe("wordDiff", () => {
  it("marks only the words that changed", () => {
    const { before, after } = wordDiff("we may face tariffs", "we now face new tariffs");
    expect(before).toEqual([{ text: "we", changed: false }, { text: "may", changed: true }, { text: "face tariffs", changed: false }]);
    expect(after.filter((p) => p.changed).map((p) => p.text)).toEqual(["now", "new"]);
  });
});
