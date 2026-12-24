/** Mirrors the variables in globals.css; tests keep the two in step. */
export const SURFACES = { canvas: "#FDF9F4", panel: "#FFFDF9", blush: "#F6E9DC" } as const;
export const INKS = {
  ink: "#1F1B18",
  muted: "#5C534B",
  claret: "#9E2F50",
  forest: "#1E6B52",
  amber: "#9A5B13",
  crimson: "#A62639",
} as const;
export const OTHER = { hairline: "#E8DFD1", gold: "#B87F1F" } as const;

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}
