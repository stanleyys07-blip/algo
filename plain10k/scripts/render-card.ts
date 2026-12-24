import { readFile } from "node:fs/promises";
import path from "node:path";
import tailwind from "@tailwindcss/postcss";
import { build, type Plugin } from "esbuild";
import postcss from "postcss";
import type { HealthCard } from "../src/lib/types";

/** Outside the app there are no other pages to link to. */
const noLinks: Plugin = {
  name: "no-links",
  setup(b) {
    b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export default () => null" }));
  },
};

/** Fonts are inlined, but only the Latin files that English filings need. */
async function fontCss(name: "inter" | "newsreader", family: string): Promise<string> {
  const data = await readFile(path.resolve(`node_modules/@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`), "base64");
  return `@font-face{font-family:"${family}";font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,${data}) format("woff2")}`;
}

/** One self-contained HTML file: same card as the app, source drawers included. */
export async function renderStandalone(card: HealthCard): Promise<string> {
  const css = path.resolve("src/app/globals.css");
  const [script, styles, inter, newsreader] = await Promise.all([
    build({
      stdin: {
        contents: `import { createRoot } from "react-dom/client";
import { HealthCardView } from "@/components/HealthCardView";
const card = JSON.parse(document.getElementById("card").textContent);
createRoot(document.getElementById("root")).render(<HealthCardView card={card} />);`,
        loader: "tsx",
        resolveDir: process.cwd(),
      },
      bundle: true,
      minify: true,
      write: false,
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [noLinks],
    }),
    postcss([tailwind({ optimize: true })]).process(await readFile(css, "utf8"), { from: css }),
    fontCss("inter", "Inter Variable"),
    fontCss("newsreader", "Newsreader Variable"),
  ]);
  const title = `${card.company}: Business Health Card`.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  // "<" is escaped so filing text can never close the script tag it sits in.
  const data = JSON.stringify(card).replaceAll("<", "\\u003c");
  const js = script.outputFiles[0].text.replaceAll("</script", "<\\/script");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>${inter}${newsreader}${styles.css}</style></head>
<body><main id="root" class="mx-auto w-full max-w-5xl px-5 pb-16 sm:px-8"></main>
<script type="application/json" id="card">${data}</script><script>${js}</script></body></html>
`;
}
