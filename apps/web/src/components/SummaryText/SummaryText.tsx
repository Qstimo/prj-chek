'use client';

import Link from 'next/link';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import { TEXT_TEXTS } from './constants';
import { findQuoteRange } from './quote-range';
import type { IProps } from './types';

/** Чем кончилось копирование: сказать надо и про успех, и про отказ. */
enum CopyOutcome {
  Copied = 'copied',
  Failed = 'failed',
}

/**
 * Текст саммари с копированием и ссылкой на запись хроники.
 *
 * Текст живёт в `<pre>` со значением, а не в Markdown-рендере: он пришёл
 * от человека и может содержать что угодно, а разметка из него не
 * получается никогда (дизайн, раздел 5.6, пункт 4).
 */
export function SummaryText({ text, chronicleHref, highlight = null, actions }: IProps) {
  const [outcome, setOutcome] = useState<CopyOutcome>();
  const panel = useRef<HTMLPreElement>(null);
  const mark = useRef<HTMLElement>(null);

  // Поиск — в памяти по содержимому, а не на каждый рендер: панель
  // перерисовывается на каждое копирование и на смену бирки исхода, а
  // текст с выдержкой при этом не меняются. Не нашлась — честный
  // `null`: текст правили после разбивки, и выдумывать положение
  // панель не имеет права.
  const range = useMemo(
    () => (highlight === null ? null : findQuoteRange(text, highlight.quote)),
    [text, highlight?.quote],
  );

  // Прокрутка — арифметикой по собственному скроллу панели, а не
  // `scrollIntoView`: тот крутит и прокрутителя за пределами панели, и
  // страница прыгала к тексту, дёргая соседнюю колонку задач. Записи
  // `scrollTop` браузер сам ограничивает диапазоном прокрутки.
  // В зависимостях — `id` активной строки, а не только выдержка: у двух
  // задач бывает одинаковый фрагмент, и переключение между ними обязано
  // заново приводить панель к фрагменту.
  useLayoutEffect(() => {
    const scrollable = panel.current;
    const target = mark.current;

    if (scrollable === null || target === null) {
      return;
    }

    scrollable.scrollTop = target.offsetTop - scrollable.clientHeight / 2 + target.offsetHeight / 2;
  }, [highlight?.id, highlight?.quote, text]);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setOutcome(CopyOutcome.Copied);
    } catch {
      setOutcome(CopyOutcome.Failed);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void copy()}
          className="rounded-md border border-border px-3 py-1 text-sm"
        >
          {TEXT_TEXTS.copy}
        </button>
        {actions}
        {outcome && (
          <span role="status" className="text-sm text-muted-foreground">
            {outcome === CopyOutcome.Copied ? TEXT_TEXTS.copied : TEXT_TEXTS.copyFailed}
          </span>
        )}
      </div>

      {/* Своя полоса прокрутки, и на широком экране предел считается от
          окна: текст живёт в колонке рабочего экрана и обязан занять её
          высоту целиком, а не растянуть страницу — иначе соседняя колонка
          с задачами уезжает за край у часового созвона (дизайн, 4.2).
          `16rem` — то, что над текстом: полоса навигации, шапка страницы
          и собственная кнопочная строка.

          `relative` — контекст `offsetParent` для фрагмента: без него
          `offsetTop` отсчитывался бы от документа, и арифметика
          прокрутки панели уходила бы мимо. */}
      <pre
        ref={panel}
        className="relative max-h-96 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border bg-surface p-3 text-sm lg:max-h-[calc(100vh-16rem)]"
      >
        {range === null ? (
          text
        ) : (
          // Фрагмент — `<mark>` значением: выдержка пришла из вывода
          // модели, и доверять ей разметку нельзя, как и формулировку.
          // Цвета заданы явно для обеих тем: умолчание UA красит `mark`
          // чёрным по жёлтому, и в тёмной теме контраст падал ниже
          // нормы. Гамма — amber от предупреждений проекта, без полей
          // и блочности: подсветка не имеет права менять геометрию
          // текста.
          <>
            {text.slice(0, range.start)}
            <mark
              ref={mark}
              className="rounded-sm bg-amber-300/70 text-amber-950 dark:bg-amber-500/30 dark:text-foreground"
            >
              {text.slice(range.start, range.end)}
            </mark>
            {text.slice(range.end)}
          </>
        )}
      </pre>

      <Link href={chronicleHref} className="text-sm text-muted-foreground hover:underline">
        {TEXT_TEXTS.chronicleLink}
      </Link>
    </div>
  );
}
