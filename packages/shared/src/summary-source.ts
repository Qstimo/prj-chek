/** Находит цитату с учётом пробелов, возвращая точный фрагмент исходника. */
export function summarySourceQuoteOf(text: string, quote: string | null | undefined): string | undefined {
  if (!quote?.trim()) return undefined;
  if (text.includes(quote)) return quote;

  // Модель часто сворачивает переносы строк. Карта позиций позволяет
  // сохранить именно исходный текст, а не переписанную моделью цитату.
  const needle = quote.replace(/\s+/gu, ' ').trim();
  const positions: number[] = [];
  let normalized = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (/\s/u.test(char)) {
      if (normalized.endsWith(' ')) continue;
      normalized += ' ';
    } else {
      normalized += char;
    }
    positions.push(index);
  }
  const start = normalized.indexOf(needle);
  if (start < 0) return undefined;
  return text.slice(positions[start], positions[start + needle.length - 1]! + 1);
}
