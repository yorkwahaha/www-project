/**
 * Category key normalization for MVP guardrails (spec Part H placeholder).
 * Maps full-width ASCII to ASCII, lowercases, and strips everything except
 * Unicode letters/numbers, so separator/case/width variants of a blocked
 * category cannot bypass detection. This never infers user choices.
 */
export function normalizeCategoryKey(value: string): string {
  const mapped = [...value]
    .map((ch) => {
      const codePoint = ch.codePointAt(0)!;
      if (codePoint >= 0xff01 && codePoint <= 0xff5e) {
        return String.fromCodePoint(codePoint - 0xfee0);
      }
      if (codePoint === 0x3000) {
        return ' ';
      }
      return ch;
    })
    .join('');
  return mapped.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

const BLOCKED_CATEGORY_KEYS = ['highsensitivity'] as const;

export function isBlockedCategory(category: string): boolean {
  const key = normalizeCategoryKey(category);
  return BLOCKED_CATEGORY_KEYS.some((blocked) => key.includes(blocked));
}
