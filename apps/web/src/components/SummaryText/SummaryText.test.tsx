import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SummaryText } from './SummaryText';

const HREF = '/projects/11111111-1111-1111-1111-111111111111/chronicle';

describe('текст саммари', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('показывает текст целиком, а не разметкой', () => {
    // Текст созвона недоверен: ни Markdown-рендера, ни
    // dangerouslySetInnerHTML здесь быть не должно.
    render(<SummaryText text={'<b>жирно</b>\nвторая строка'} chronicleHref={HREF} />);

    expect(screen.getByText(/<b>жирно<\/b>/)).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
  });

  it('длинный текст прокручивается сам, а страницу не растягивает', () => {
    // Мера, а не картинка: высоты в jsdom нет вовсе, и проверить можно
    // только то, что у блока есть предел высоты и своя полоса прокрутки.
    // Без них правая колонка рабочего экрана уезжала бы за край у
    // часового созвона (дизайн, 4.2).
    render(<SummaryText text={'строка созвона\n'.repeat(500)} chronicleHref={HREF} />);

    const block = screen.getByText(/строка созвона/);

    expect(block.className).toContain('overflow-y-auto');
    // Предел считается от окна, а не задан числом: в колонке текст обязан
    // занять её высоту целиком, а не четверть экрана.
    expect(block.className).toMatch(/lg:max-h-\[/);
  });

  it('ведёт на запись в хронике проекта', () => {
    render(<SummaryText text="текст" chronicleHref={HREF} />);

    expect(screen.getByRole('link', { name: /хронике/ })).toHaveAttribute('href', HREF);
  });

  it('копирует текст в буфер', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    render(<SummaryText text="обсудили сроки" chronicleHref={HREF} />);

    await userEvent.click(screen.getByRole('button', { name: 'Скопировать' }));

    expect(writeText).toHaveBeenCalledWith('обсудили сроки');
  });

  it('отказ буфера объясняет, что текст можно выделить', async () => {
    // Буфер отдаётся не всякой странице: без объяснения кнопка выглядела
    // бы сломанной, а текст рядом и его можно выделить руками.
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });

    render(<SummaryText text="обсудили сроки" chronicleHref={HREF} />);

    await userEvent.click(screen.getByRole('button', { name: 'Скопировать' }));

    expect(await screen.findByText(/выделите/i)).toBeInTheDocument();
  });

  it('без буфера в браузере кнопка не падает', async () => {
    vi.stubGlobal('navigator', {});

    render(<SummaryText text="обсудили сроки" chronicleHref={HREF} />);

    await userEvent.click(screen.getByRole('button', { name: 'Скопировать' }));

    expect(await screen.findByText(/выделите/i)).toBeInTheDocument();
  });
});

describe('подсветка участка текста', () => {
  it('рисует буквальный фрагмент с цветами для обеих тем и снимает подсветку', () => {
    const text = 'До <b>цитата</b> после';
    const quote = '<b>цитата</b>';
    const { rerender } = render(
      <SummaryText text={text} chronicleHref={HREF} selection={{ quote, key: 1 }} />,
    );

    const mark = document.querySelector('mark');
    expect(mark).toHaveTextContent(quote);
    expect(mark).toHaveClass('bg-amber-300/70', 'text-amber-950', 'dark:bg-amber-500/30', 'dark:text-foreground');
    expect(document.querySelector('pre')).toHaveTextContent(text);
    expect(document.querySelector('b')).toBeNull();

    rerender(<SummaryText text={text} chronicleHref={HREF} />);
    expect(document.querySelector('mark')).toBeNull();
    expect(document.querySelector('pre')).toHaveTextContent(text);
  });

  it('не подсвечивает исчезнувший фрагмент', () => {
    render(
      <SummaryText text="изменённый текст" chronicleHref={HREF} selection={{ quote: 'устаревшая цитата', key: 1 }} />,
    );

    expect(document.querySelector('mark')).toBeNull();
    expect(document.querySelector('pre')).toHaveTextContent('изменённый текст');
  });
});
