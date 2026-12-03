import { describe, expect, it } from 'vitest';
import { summarySourceQuoteOf } from './summary-source';

describe('привязка цитаты к исходному тексту', () => {
  it('возвращает дословный текст, восстановив переносы и отступы', () => {
    expect(summarySourceQuoteOf('Начало.\nНужно\n  исправить\tвалюту.\nКонец.', 'Нужно исправить валюту.'))
      .toBe('Нужно\n  исправить\tвалюту.');
  });
  it('сопоставляет неразрывные пробелы и переносы Windows', () => {
    expect(summarySourceQuoteOf('До\r\nНужно\u00a0исправить\r\nвалюту.\r\nПосле', 'Нужно исправить валюту.'))
      .toBe('Нужно\u00a0исправить\r\nвалюту.');
  });
  it('не выдумывает основание и не подменяет его похожей формулировкой', () => {
    expect(summarySourceQuoteOf('Нужно исправить валюту.', 'Нужно исправить отчёт.')).toBeUndefined();
    expect(summarySourceQuoteOf('текст', '  ')).toBeUndefined();
    expect(summarySourceQuoteOf('текст', null)).toBeUndefined();
  });
  it('сохраняет дословную цитату, включая символы вне BMP', () => {
    expect(summarySourceQuoteOf('😀 Нужно\nсделать 🚀', 'Нужно сделать 🚀')).toBe('Нужно\nсделать 🚀');
  });
});
