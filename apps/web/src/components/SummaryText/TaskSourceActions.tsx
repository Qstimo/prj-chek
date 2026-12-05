'use client';

import { createContext, useContext, useState } from 'react';
import { summarySourceQuoteOf } from '@cairn/shared';

export const SummarySourceContext = createContext<{
  text: string;
  onNavigate: (quote: string, taskId?: string) => void;
  onRemoveTask?: (taskId: string) => void;
} | null>(null);

/** Цитата остаётся доступной, даже если исходный текст уже отредактирован. */
export function TaskSourceActions({ task }: {
  task: { id?: string; title: string; sourceQuote?: string | null };
}) {
  const source = useContext(SummarySourceContext);
  const [isOpen, setIsOpen] = useState(false);
  if (!source) return null;

  // Старую задачу можно привязать без догадок, если её формулировка есть в тексте дословно.
  const quote = task.sourceQuote || summarySourceQuoteOf(source.text, task.title);
  const currentQuote = summarySourceQuoteOf(source.text, quote);
  const canNavigate = !!currentQuote;

  return (
    <div className="w-full space-y-2 text-sm">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className="rounded-md border border-primary px-3 py-1 text-primary"
        >
          {isOpen ? 'Скрыть оригинал' : 'Показать оригинал'}
        </button>
        <button
          type="button"
          disabled={!canNavigate}
          onClick={() => currentQuote && source.onNavigate(currentQuote, task.id)}
          title={canNavigate ? undefined : quote ? 'Фрагмент изменён или удалён из саммари' : 'Основание задачи не сохранено'}
          className="rounded-md border border-primary px-3 py-1 text-primary disabled:opacity-50"
        >
          Показать в саммари
        </button>
      </div>
      {isOpen && (
        quote ? (
          <div className="space-y-1">
            <p className="font-medium">Основание задачи</p>
            <blockquote className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] border-l-2 border-primary bg-surface p-3">{quote}</blockquote>
            {!canNavigate && <p className="text-muted-foreground">Этот фрагмент изменён или удалён из текущего текста саммари.</p>}
          </div>
        ) : (
          // Обещание обязано быть честным: недисциплинированная модель и при
          // повторной разбивке оставит строку без основания — основание
          // появится, только если она приведёт дословную цитату, а у задач,
          // заведённых руками, его нет вовсе.
          <p className="text-muted-foreground">Основание задачи не сохранено. Повторная разбивка может дать основание — но лишь если модель приведёт дословную цитату из текста; у задач, заведённых руками, основания нет вовсе.</p>
        )
      )}
    </div>
  );
}
