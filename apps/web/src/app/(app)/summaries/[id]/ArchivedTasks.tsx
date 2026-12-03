'use client';

import { SummaryTaskOrigin } from '@cairn/shared';
import { useState } from 'react';

import { EDITOR_TEXTS, isQuoteOpenOf } from '@/components/SummaryTaskEditor';

import { archivedHeadingOf, SUMMARY_TEXTS } from '../constants';
import type { IArchivedProps } from './types';

/**
 * Отложенные задачи: список под активными, свёрнутый по умолчанию.
 *
 * Свёрнут, потому что это не рабочий список: человек правит активные, а
 * сюда заходит, когда вспомнил про отложенное. Число названо на закрытом
 * заголовке — иначе пришлось бы раскрывать, чтобы узнать, есть ли там
 * что-нибудь.
 *
 * Отметок нет: отметка означает «над этим — следующее действие», а здесь
 * действий два, и оба однострочные (дизайн, 4.4). Пустой список не
 * рисуется вовсе — «Архив (0)» рассказывал бы про отсутствующее.
 */
export function ArchivedTasks({
  tasks,
  onRestore,
  onDelete,
  isBusy = false,
  activeQuote,
  onQuoteToggle,
}: IArchivedProps) {
  const [isOpen, setIsOpen] = useState(false);

  if (tasks.length === 0) {
    return null;
  }

  return (
    <section className="space-y-2">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="text-sm font-medium hover:underline"
      >
        {archivedHeadingOf(tasks.length)}
      </button>

      {isOpen && (
        <ul className="space-y-2">
          {tasks.map((task) => {
            // Общая проверка открытости — та же, что у карточек
            // редактора: одна выдержка на весь экран, и в архиве она
            // закрывает раскрытую строку активных так же, как там.
            const isQuoteOpen = isQuoteOpenOf(activeQuote, task);

            return (
              <li key={task.id} className="space-y-2 rounded-md border border-border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  {/* Текстом, а не полем ввода: архив правится после
                      возврата, и ручка замены черновика его не видит
                      (дизайн, 3.4). */}
                  <p className="min-w-0 flex-1 text-sm">{task.title}</p>

                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => onRestore([task.id])}
                      disabled={isBusy}
                      className="rounded-md border border-border px-3 py-1 text-xs disabled:opacity-50"
                    >
                      {SUMMARY_TEXTS.restore}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete([task.id])}
                      disabled={isBusy}
                      className="rounded-md border border-destructive px-3 py-1 text-xs text-destructive disabled:opacity-50"
                    >
                      {SUMMARY_TEXTS.remove}
                    </button>
                  </div>
                </div>

                {/* Отложенная строка с выдержкой ведёт к тексту так же,
                    как активная: свериться с созвоном по ней нужно не
                    меньше, а держать «Участок текста» только в рабочем
                    списке значило бы пройти архив с догадками. Кнопка —
                    только у модельной строки с непустой выдержкой:
                    участок называет только модель, и ручная строка с
                    выдержкой (схемой не запрещено) ссылаться не на что. */}
                {task.origin === SummaryTaskOrigin.Model && task.sourceQuote !== null && (
                  <div className="space-y-1">
                    <button
                      type="button"
                      aria-expanded={isQuoteOpen}
                      onClick={() => onQuoteToggle(task.id, task.sourceQuote ?? '')}
                      className="rounded-md border border-border px-2 py-1 text-xs"
                    >
                      {isQuoteOpen ? EDITOR_TEXTS.quoteHide : EDITOR_TEXTS.quoteToggle}
                    </button>

                    {isQuoteOpen && (
                      // Значением, без Markdown: выдержка пришла из
                      // вывода модели, и доверять ей разметку нельзя.
                      <blockquote className="min-w-0 break-words [overflow-wrap:anywhere] whitespace-pre-wrap border-l-2 border-border pl-3 text-sm text-muted-foreground">
                        {task.sourceQuote}
                      </blockquote>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
