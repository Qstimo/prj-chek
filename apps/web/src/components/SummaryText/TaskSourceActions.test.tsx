import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SummaryText } from './SummaryText';
import { SummarySourceContext, TaskSourceActions } from './TaskSourceActions';

function Workspace({ quote = 'Нужно исправить валюту.' }: { quote?: string }) {
  const [selection, setSelection] = useState<{ quote: string; key: number }>();
  const text = 'Начало созвона.\nНужно\n  исправить валюту.\nКонец созвона.';
  return <SummarySourceContext.Provider value={{ text, onNavigate: (next) =>
    setSelection((previous) => ({ quote: next, key: (previous?.key ?? 0) + 1 })) }}>
    <SummaryText text={text} chronicleHref="/chronicle" selection={selection} />
    <TaskSourceActions task={{ title: 'Исправить валюту', sourceQuote: quote }} />
  </SummarySourceContext.Provider>;
}

describe('основание задачи', () => {
  afterEach(() => vi.restoreAllMocks());

  it('раскрывает цитату сразу, а переход выделяет и прокручивает её повторно', async () => {
    const scroll = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll });
    render(<Workspace />);
    await userEvent.click(screen.getByRole('button', { name: 'Показать оригинал' }));
    expect(screen.getByRole('blockquote')).toHaveTextContent('Нужно исправить валюту.');
    expect(scroll).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Показать в саммари' }));
    expect(document.querySelector('mark')).toHaveTextContent('Нужно исправить валюту.');
    expect(document.querySelector('mark')?.textContent).toBe('Нужно\n  исправить валюту.');
    expect(document.querySelector('mark')).toHaveFocus();
    expect(scroll).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Показать в саммари' }));
    expect(scroll).toHaveBeenCalledTimes(2);
  });

  it('сохраняет оригинал после правки текста, объясняя недоступность перехода', async () => {
    render(<Workspace quote="Удалённая цитата" />);
    expect(screen.getByRole('button', { name: 'Показать в саммари' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Показать оригинал' }));
    expect(screen.getByRole('blockquote')).toHaveTextContent('Удалённая цитата');
    expect(screen.getByText(/изменён или удалён из текущего текста/)).toBeInTheDocument();
  });

  it('не выдаёт догадку за основание прежней задачи', async () => {
    render(<Workspace quote="" />);
    await userEvent.click(screen.getByRole('button', { name: 'Показать оригинал' }));
    expect(screen.getByText(/Основание задачи не сохранено/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Показать в саммари' })).toBeDisabled();
  });
});
