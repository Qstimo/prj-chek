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
  /** Панель текста: единственный `<pre>` на экране. */
  function panel(): HTMLElement {
    return document.querySelector('pre')!;
  }

  /**
   * jsdom раскладку не считает: числа задаются руками на самих
   * элементах, а проверяется формула — по значению, записанному в
   * `scrollTop` панели.
   */
  function fakeGeometry(top: number, height: number, client: number): void {
    Object.defineProperty(panel(), 'clientHeight', { configurable: true, value: client });
    Object.defineProperty(document.querySelector('mark'), 'offsetTop', {
      configurable: true,
      value: top,
    });
    Object.defineProperty(document.querySelector('mark'), 'offsetHeight', {
      configurable: true,
      value: height,
    });
  }

  it('фрагмент выделяется <mark>, а текст вокруг остаётся целым', () => {
    render(
      <SummaryText
        text={'обсудили, что нужно сделать к пятнице'}
        chronicleHref={HREF}
        highlight={{ id: 'row-1', quote: 'что нужно сделать' }}
      />,
    );

    const mark = document.querySelector('mark');

    expect(mark).not.toBeNull();
    expect(mark).toHaveTextContent('что нужно сделать');
    expect(mark?.previousSibling?.textContent).toBe('обсудили, ');
    expect(mark?.nextSibling?.textContent).toBe(' к пятнице');
  });

  it('переводы строк в тексте не мешают найти выдержку с пробелом', () => {
    render(
      <SummaryText
        text={'обсудили\r\nсделать к пятнице'}
        chronicleHref={HREF}
        highlight={{ id: 'row-1', quote: 'обсудили сделать' }}
      />,
    );

    // Сырой `textContent`, а не матчер: он нормализует пробелы, а здесь
    // важно, что панель показывает текст как он сохранён, с переводами.
    expect(document.querySelector('mark')?.textContent).toBe('обсудили\r\nсделать');
  });

  it('подсветка — жёлтая с явным цветом текста в обеих темах, без геометрии', () => {
    // Явные цвета, а не умолчание UA: браузер красит `mark` своим
    // чёрным по жёлтому, и в тёмной теме контраст падал ниже нормы.
    // Гамма — та же amber, что у предупреждений проекта.
    render(
      <SummaryText
        text="сделать к пятнице"
        chronicleHref={HREF}
        highlight={{ id: 'row-1', quote: 'к пятнице' }}
      />,
    );

    const mark = document.querySelector('mark');

    expect(mark?.className).toMatch(/bg-amber-300\/70/);
    expect(mark?.className).toMatch(/dark:bg-amber-500\/30/);
    expect(mark?.className).toMatch(/text-amber-950/);
    expect(mark?.className).toMatch(/dark:text-foreground/);
    // Геометрию текста подсветка менять не имеет права.
    expect(mark?.className).not.toMatch(/p[xty]?-\d|block|inline-block/);
  });

  it('панель прокручивается собственным скроллом, а не страницей', () => {
    // Прежний `scrollIntoView` крутил и страницу: панель обязана
    // двигать только свой `scrollTop`. Панель при этом `relative` —
    // `offsetTop` фрагмента отсчитывается от неё, а не от документа.
    const { rerender } = render(
      <SummaryText
        text="обсудили, что нужно сделать"
        chronicleHref={HREF}
        highlight={{ id: 'row-1', quote: 'что нужно сделать' }}
      />,
    );

    expect(panel().className).toContain('relative');
    expect(panel().className).toContain('overflow-y-auto');

    // Записанное значение затирается руками: следующий запуск эффекта
    // обязан его переписать, а не оставить как есть.
    fakeGeometry(900, 40, 200);
    panel().scrollTop = 999;

    rerender(
      <SummaryText
        text="обсудили, что нужно сделать"
        chronicleHref={HREF}
        highlight={{ id: 'row-2', quote: 'что нужно сделать' }}
      />,
    );

    expect(panel().scrollTop).toBe(900 - 200 / 2 + 40 / 2);
  });

  it('смена выдержки прокручивает к новому фрагменту', () => {
    // Не к прежнему: иначе панель честно подсвечивала бы одно место и
    // показывала другое.
    const { rerender } = render(
      <SummaryText
        text="сделать одно и сделать другое"
        chronicleHref={HREF}
        highlight={{ id: 'row-1', quote: 'одно' }}
      />,
    );

    fakeGeometry(500, 20, 100);

    rerender(
      <SummaryText
        text="сделать одно и сделать другое"
        chronicleHref={HREF}
        highlight={{ id: 'row-1', quote: 'другое' }}
      />,
    );

    expect(panel().scrollTop).toBe(500 - 100 / 2 + 20 / 2);
    expect(document.querySelector('mark')).toHaveTextContent('другое');
  });

  it('не найденная выдержка не рисует пустоты и не прокручивает', () => {
    // Текст саммари уже не тот (`isTextStale`): панель обязана молчать,
    // а не показывать подсветку «где-то» или прыгать.
    const { rerender } = render(
      <SummaryText
        text="текст уже другой"
        chronicleHref={HREF}
        highlight={{ id: 'row-1', quote: 'которого больше нет' }}
      />,
    );

    panel().scrollTop = 55;

    rerender(
      <SummaryText
        text="текст уже другой"
        chronicleHref={HREF}
        highlight={{ id: 'row-2', quote: 'и этой тоже нет' }}
      />,
    );

    expect(document.querySelector('mark')).toBeNull();
    expect(panel().scrollTop).toBe(55);
    expect(screen.getByText('текст уже другой')).toBeInTheDocument();
  });

  it('снятие подсветки возвращает цельный текст', () => {
    const { rerender } = render(
      <SummaryText
        text="сделать к пятнице"
        chronicleHref={HREF}
        highlight={{ id: 'row-1', quote: 'к пятнице' }}
      />,
    );

    rerender(<SummaryText text="сделать к пятнице" chronicleHref={HREF} highlight={null} />);

    expect(document.querySelector('mark')).toBeNull();
    expect(screen.getByText('сделать к пятнице')).toBeInTheDocument();
  });

  it('без подсветки <mark> не появляется вовсе', () => {
    render(<SummaryText text="сделать к пятнице" chronicleHref={HREF} />);

    expect(document.querySelector('mark')).toBeNull();
  });

  it('строки с одной и той же выдержкой не теряют прокрутку', () => {
    // Две задачи бывают с одинаковым фрагментом: переключение между
    // ними меняет `id`, а не выдержку, и панель обязана заново
    // приезжать к фрагменту, а не стоять где стояла.
    const { rerender } = render(
      <SummaryText
        text="сделать одно и сделать другое"
        chronicleHref={HREF}
        highlight={{ id: 'row-1', quote: 'сделать' }}
      />,
    );

    // Одинаковая выдержка может попасть и на то же место текста —
    // важна сама запись, а не другое число.
    fakeGeometry(300, 10, 60);
    panel().scrollTop = 0;

    rerender(
      <SummaryText
        text="сделать одно и сделать другое"
        chronicleHref={HREF}
        highlight={{ id: 'row-2', quote: 'сделать' }}
      />,
    );

    expect(panel().scrollTop).toBe(300 - 60 / 2 + 10 / 2);
  });
});
