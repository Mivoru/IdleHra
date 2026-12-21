// A boss's Ascension ladder is up to ten titles that differ only in the roman
// numeral ("... IV"). Listed one by one they were most of the picker's length,
// so the picker shows the highest rung of each and folds the rest.

const RANKED = /^(.+) ([IVX]+)$/;
const DIGIT: Record<string, number> = { I: 1, V: 5, X: 10 };

export function romanValue(text: string): number {
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const here = DIGIT[text[i]] ?? 0;
    total += here < (DIGIT[text[i + 1]] ?? 0) ? -here : here;
  }
  return total;
}

/** The highest rung of each ladder, the worn title, and every unranked title, in the given order. */
export function foldLadders<T extends { Slug: string; Name: string }>(titles: readonly T[], wornSlug: string | null): T[] {
  const top = new Map<string, number>();
  for (const t of titles) {
    const m = RANKED.exec(t.Name);
    if (m) top.set(m[1], Math.max(top.get(m[1]) ?? 0, romanValue(m[2])));
  }
  return titles.filter((t) => {
    const m = RANKED.exec(t.Name);
    return !m || t.Slug === wornSlug || romanValue(m[2]) === top.get(m[1]);
  });
}
