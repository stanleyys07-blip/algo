export interface Piece {
  text: string;
  changed: boolean;
}

/** Marks the words on each side that the other side does not have, in order. */
export function wordDiff(before: string, after: string): { before: Piece[]; after: Piece[] } {
  const a = before.split(" ");
  const b = after.split(" ");
  const same = (i: number, j: number) => a[i].toLowerCase() === b[j].toLowerCase();
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) table[i][j] = same(i, j) ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  }
  const out = { before: [] as Piece[], after: [] as Piece[] };
  const push = (list: Piece[], word: string, changed: boolean) => {
    const last = list.at(-1);
    if (last?.changed === changed) last.text += ` ${word}`;
    else list.push({ text: word, changed });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(i, j)) {
      push(out.before, a[i++], false);
      push(out.after, b[j++], false);
    } else if (j >= b.length || (i < a.length && table[i + 1][j] >= table[i][j + 1])) push(out.before, a[i++], true);
    else push(out.after, b[j++], true);
  }
  return out;
}
