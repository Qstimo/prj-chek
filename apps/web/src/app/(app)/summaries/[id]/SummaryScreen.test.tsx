import {
  AccessLevel,
  PlatformKind,
  RoadmapVersionState,
  SUGGESTER_UNAVAILABLE,
  Section,
  SummaryTaskOrigin,
  SummaryTaskState,
  ModelServicePlacement,
  TranscriberKind,
  TranscriptionState,
  type SummaryDetail,
  type TaskSuggesterInfo,
} from '@cairn/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/api';
import * as hooks from '@/api/hooks';

import { SummaryScreen } from './SummaryScreen';

vi.mock('@/api/hooks');

const PROJECT_ID = '11111111-1111-1111-1111-111111111111';
const SUMMARY_ID = '22222222-2222-2222-2222-222222222222';
const TASK_ID = '33333333-3333-3333-3333-333333333333';
const VERSION_ID = '44444444-4444-4444-4444-444444444444';

const API = {
  id: '66666666-6666-6666-6666-666666666666',
  kind: PlatformKind.Server,
  name: 'API',
  position: 1,
};

const LIST_ITEM = {
  id: SUMMARY_ID,
  projectId: PROJECT_ID,
  projectName: 'CAIRN',
  occurredOn: '2026-11-16',
  title: 'Созвон по релизу',
  taskCount: 0,
  archivedCount: 0,
  releasedCount: 0,
  isReleased: false,
  releasedVersionLabel: null,
  createdAt: '2026-11-16T10:00:00.000Z',
};

const TEXT_ONLY: SummaryDetail = {
  ...LIST_ITEM,
  chronicleEntryId: '55555555-5555-5555-5555-555555555555',
  text: 'обсудили сроки',
  tasks: [],
  suggester: null,
  releasedVersionId: null,
  isTextStale: false,
  suggestedVersionLabel: 'v1.3',
  platforms: [],
  /** Текст вставили руками: записи созвона у такого саммари нет вовсе. */
  recording: null,
  transcription: null,
};

/** Активная задача черновика: такой её отдаёт деталь после разбивки. */
const ACTIVE_TASK = {
  id: TASK_ID,
  title: 'Сделать',
  position: 1,
  origin: SummaryTaskOrigin.Model,
  state: SummaryTaskState.Active,
  releasedVersionId: null,
  releasedVersionLabel: null,
  url: null,
  platformIds: [],
  sourceQuote: null,
};

const ARCHIVED_TASK = {
  ...ACTIVE_TASK,
  id: '88888888-8888-8888-8888-888888888888',
  title: 'Отложить до февраля',
  position: 2,
  state: SummaryTaskState.Archived,
};

/** Уехавшая задача: версия у неё своя, а не саммари (дизайн, 3.6). */
const RELEASED_TASK = {
  ...ACTIVE_TASK,
  id: '99999999-9999-9999-9999-999999999999',
  title: 'Уже уехало',
  position: 3,
  state: SummaryTaskState.Released,
  releasedVersionId: VERSION_ID,
  releasedVersionLabel: 'v1.4',
};

const WITH_TASKS: SummaryDetail = {
  ...TEXT_ONLY,
  taskCount: 1,
  archivedCount: 0,
  releasedCount: 0,
  tasks: [ACTIVE_TASK],
  suggester: { name: 'external', model: 'gpt-4o-mini', at: '2026-11-16T10:00:00.000Z', dropped: 0 },
};

/** Саммари, родившееся из записи созвона: исходник убран на `done`. */
const FROM_RECORDING: SummaryDetail = {
  ...TEXT_ONLY,
  recording: {
    bytes: 11_534_336,
    mediaType: 'audio/ogg',
    uploadBytes: 566_231_040,
    uploadType: 'video/mp4',
    isSourceRemoved: true,
    uploadedAt: '2026-11-17T10:00:00.000Z',
  },
  transcription: {
    id: '77777777-7777-7777-7777-777777777777',
    projectId: PROJECT_ID,
    projectName: 'CAIRN',
    summaryId: SUMMARY_ID,
    occurredOn: null,
    title: null,
    state: TranscriptionState.Done,
    transcriber: TranscriberKind.External,
    model: 'general',
    host: 'stt.api.cloud.yandex.net',
    uploadBytes: 566_231_040,
    uploadType: 'video/mp4',
    audioBytes: 11_534_336,
    audioType: 'audio/ogg',
    hasRecording: true,
    failureCode: null,
    startedAt: '2026-11-17T10:00:00.000Z',
    sentAt: '2026-11-17T10:04:12.000Z',
    finishedAt: '2026-11-17T10:12:00.000Z',
  },
};

const RELEASED_DETAIL: SummaryDetail = {
  ...WITH_TASKS,
  isReleased: true,
  releasedVersionLabel: 'v1.4',
  releasedVersionId: VERSION_ID,
};

const EXTERNAL_SUGGESTER: TaskSuggesterInfo = {
  isEnabled: true,
  placement: ModelServicePlacement.External,
  host: 'api.openai.com',
  model: 'gpt-4o-mini',
  maxChars: 40_000,
};

const LOCAL_SUGGESTER: TaskSuggesterInfo = {
  isEnabled: true,
  placement: ModelServicePlacement.Local,
  host: 'llm.internal',
  model: 'qwen2.5',
  maxChars: 40_000,
};

const DISABLED_SUGGESTER: TaskSuggesterInfo = {
  isEnabled: false,
  placement: ModelServicePlacement.External,
  host: null,
  model: null,
  maxChars: 40_000,
};

/** Успешный query-результат для мока. */
function query<T>(data: T) {
  return { data, isPending: false, isError: false } as never;
}

/** Бездействующая мутация для мока. */
function mutation() {
  return { mutate: vi.fn(), isPending: false, error: null } as never;
}

/** Мутация в полёте: её ждёт бирка состояния в шапке. */
function pending() {
  return { mutate: vi.fn(), isPending: true, error: null } as never;
}

/** Шпион `mutate` у подменённой мутации: мок объявлен как `never`. */
function mutateOf(stub: unknown): ReturnType<typeof vi.fn> {
  return (stub as { mutate: ReturnType<typeof vi.fn> }).mutate;
}

/** Мутация, уже вернувшая отказ с кодом из контракта. */
function failed(code: string, extra: Record<string, unknown> = {}, message = 'ответ сервера') {
  return {
    mutate: vi.fn(),
    isPending: false,
    error: new ApiError(502, message, { code, ...extra }),
  } as never;
}

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** Экран с заданными деталью и настройками предложителя. */
function renderScreen(detail: SummaryDetail, suggester: TaskSuggesterInfo) {
  vi.mocked(hooks.useQuerySummary).mockReturnValue(query(detail));
  vi.mocked(hooks.useQuerySummaries).mockReturnValue(query([{ ...LIST_ITEM, ...detail }]));
  vi.mocked(hooks.useQueryTaskSuggester).mockReturnValue(query(suggester));

  return render(<SummaryScreen summaryId={SUMMARY_ID} />, { wrapper });
}

/** Отметить все активные задачи: действия над выбором иначе выключены. */
async function selectAll(): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: 'Отметить все' }));
}

beforeEach(() => {
  vi.mocked(hooks.useQueryProjectTracker).mockReturnValue(
    query({
      hasConnection: false,
      isOperational: false,
      blockedBy: 'secret_missing',
      binding: null,
    }),
  );
  vi.mocked(hooks.useMutationTransferSummaryTasks).mockReturnValue(mutation());
  vi.mocked(hooks.useMutationExportTasks).mockReturnValue(mutation());
  vi.mocked(hooks.useQuerySections).mockReturnValue(
    query({ [Section.Chronicle]: AccessLevel.Write, [Section.Roadmap]: AccessLevel.Write }),
  );
  vi.mocked(hooks.useQueryPublicLink).mockReturnValue(query(null));
  vi.mocked(hooks.useQueryRoadmap).mockReturnValue(
    query({ stage: { current: null, total: 0 }, versions: [], summary: [] }),
  );
  vi.mocked(hooks.useMutationSuggestSummaryTasks).mockReturnValue(mutation());
  vi.mocked(hooks.useMutationSaveSummaryTasks).mockReturnValue(mutation());
  vi.mocked(hooks.useMutationArchiveSummaryTasks).mockReturnValue(mutation());
  vi.mocked(hooks.useMutationRestoreSummaryTasks).mockReturnValue(mutation());
  vi.mocked(hooks.useMutationRemoveSummaryTasks).mockReturnValue(mutation());
  vi.mocked(hooks.useMutationReleaseSummary).mockReturnValue(mutation());
  vi.mocked(hooks.useMutationUpdateChronicleEntry).mockReturnValue(mutation());
  vi.mocked(hooks.useMutationRetryTranscription).mockReturnValue(mutation());
});

describe('экран саммари', () => {
  it('переносит выбранные задачи в реестр без обязательного создания релиза', async () => {
    const transfer = mutation();
    vi.mocked(hooks.useMutationTransferSummaryTasks).mockReturnValue(transfer);
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);
    await selectAll();
    await userEvent.click(screen.getByRole('button', { name: 'Перенести в «Задачи» (1)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Перенести выбранные' }));
    expect(mutateOf(transfer)).toHaveBeenCalledWith({ taskIds: [TASK_ID] }, expect.anything());
    expect(screen.queryByRole('button', { name: 'Выгрузить в Weeek (1)' })).not.toBeInTheDocument();
  });
  it('с токеном и доской предлагает выгрузку из саммари', async () => {
    vi.mocked(hooks.useQueryProjectTracker).mockReturnValue(
      query({
        hasConnection: true,
        isOperational: true,
        blockedBy: null,
        binding: { boardId: '11', externalProjectId: '7', boardColumnId: '31' },
      }),
    );
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);
    await selectAll();
    await userEvent.click(screen.getByRole('button', { name: 'Выгрузить в Weeek (1)' }));
    expect(screen.getByRole('button', { name: 'Перенести и выгрузить' })).toBeInTheDocument();
  });

  it('работающая разбивка над кнопкой ничего не рассказывает', () => {
    // Узел и модель задаёт тот же человек на `/settings`, и пересказ его
    // же настройки на каждом саммари — шум, за которым перестаёт
    // читаться единственное здесь неочевидное: почему кнопка мертва.
    renderScreen(TEXT_ONLY, EXTERNAL_SUGGESTER);

    expect(screen.queryByText(/api\.openai\.com/)).not.toBeInTheDocument();
    expect(screen.queryByText(/уходит на этот адрес/)).not.toBeInTheDocument();
  });

  it('и локальная разбивка тоже молчит', () => {
    renderScreen(TEXT_ONLY, LOCAL_SUGGESTER);

    expect(screen.queryByText(/в вашем контуре/)).not.toBeInTheDocument();
  });

  it('идущая разбивка показывает лоадер, а не одну надпись', () => {
    // Разбивка идёт до минуты: неподвижная строка на таком сроке
    // читается как «зависло», и человек жмёт кнопку второй раз.
    vi.mocked(hooks.useMutationSuggestSummaryTasks).mockReturnValue(pending());

    renderScreen(TEXT_ONLY, EXTERNAL_SUGGESTER);

    expect(screen.getByRole('status')).toHaveTextContent(/Разбиваем текст/);
    expect(screen.getByRole('button', { name: /Создать задачи/ })).toBeDisabled();
  });

  it('выключенный предложитель объясняет, а не предлагает повтор', () => {
    renderScreen(TEXT_ONLY, DISABLED_SUGGESTER);

    expect(screen.getByRole('button', { name: /Создать задачи/ })).toBeDisabled();
    expect(screen.getByText(/не настроена/)).toBeInTheDocument();
  });

  it('при выключенном предложителе задачи всё равно набираются руками', () => {
    // Установка без модели обязана оставаться полностью рабочей.
    renderScreen(TEXT_ONLY, DISABLED_SUGGESTER);

    expect(screen.getByRole('button', { name: /Добавить задачу/ })).toBeEnabled();
  });

  it('повторная разбивка непустого черновика спрашивает подтверждение', async () => {
    // Заменять правленный список молча нельзя. Сторож стоит у дорогой
    // стороны: платный вызов не должен уйти, пока диалог открыт, — само
    // наличие диалога этого не доказывает.
    const suggest = mutation();
    vi.mocked(hooks.useMutationSuggestSummaryTasks).mockReturnValue(suggest);
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    await userEvent.click(screen.getByRole('button', { name: /Создать задачи/ }));

    expect(
      (suggest as unknown as { mutate: ReturnType<typeof vi.fn> }).mutate,
    ).not.toHaveBeenCalled();
    expect(screen.getByText(/будет заменён/)).toBeInTheDocument();
  });

  it('подтверждение повторной разбивки называет потерю ссылок и тегов', async () => {
    // Диалог, обещающий меньше, чем делает, хуже отсутствия диалога:
    // повторная разбивка уносит теперь и проставленные ссылки с
    // тегами, а не только формулировки (дизайн, 7.4).
    renderScreen({ ...WITH_TASKS, platforms: [API] }, LOCAL_SUGGESTER);

    await userEvent.click(screen.getByRole('button', { name: /Создать задачи/ }));

    expect(screen.getByText(/ссылки и теги/i)).toBeInTheDocument();
  });

  it('чипы платформ приходят из детали саммари', () => {
    // Один запрос и один гейт: платформы едут тем же ответом, что
    // обозначение версии-получателя (дизайн, 3.2).
    renderScreen({ ...WITH_TASKS, platforms: [API] }, LOCAL_SUGGESTER);

    expect(screen.getByRole('checkbox', { name: 'API' })).toBeInTheDocument();
  });

  it('без платформ в детали чипов на экране нет', () => {
    // Неотличимо от проекта без платформ — это и есть нераскрытие.
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    expect(screen.queryByRole('group', { name: 'Платформы' })).not.toBeInTheDocument();
  });

  it('подтверждение отпускает разбивку', async () => {
    // Обратная сторона: диалог не должен стать тупиком.
    const suggest = mutation();
    vi.mocked(hooks.useMutationSuggestSummaryTasks).mockReturnValue(suggest);
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    await userEvent.click(screen.getByRole('button', { name: /Создать задачи/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Заменить' }));

    expect((suggest as unknown as { mutate: ReturnType<typeof vi.fn> }).mutate).toHaveBeenCalled();
  });

  it('первая разбивка пустого черновика подтверждения не спрашивает', async () => {
    const suggest = mutation();
    vi.mocked(hooks.useMutationSuggestSummaryTasks).mockReturnValue(suggest);
    renderScreen(TEXT_ONLY, LOCAL_SUGGESTER);

    await userEvent.click(screen.getByRole('button', { name: /Создать задачи/ }));

    expect(screen.queryByText(/будет заменён/)).not.toBeInTheDocument();
    expect((suggest as unknown as { mutate: ReturnType<typeof vi.fn> }).mutate).toHaveBeenCalled();
  });

  it('неудача разбивки называет узел и причину словами сервера', () => {
    // За одним кодом стоят четыре события, и каждое чинится своим
    // действием: «попробуйте ещё раз» верно только для «узел не ответил»
    // и отправляет жать кнопку там, где жать бесполезно. Ключа и
    // присланного текста в сообщении сервера нет по устройству.
    //
    // «И не очищает список» здесь не проверялось: список рисуется из
    // замоканного запроса, на который состояние ошибки мутации не
    // влияет. Настоящая проверка этого свойства стоит на сервере —
    // `summaries.service.test.ts`, «отказ оставляет прежний черновик».
    vi.mocked(hooks.useMutationSuggestSummaryTasks).mockReturnValue(
      failed(SUGGESTER_UNAVAILABLE, {}, 'Разбивка не удалась: api.proxyapi.ru — узел ответил 400.'),
    );

    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    expect(screen.getByText(/узел ответил 400/)).toBeInTheDocument();
  });

  it('неудача без сообщения объясняется нашей фразой', () => {
    // Отказ, у которого сервер ничего не сказал, оставить без слов
    // нельзя: пустое место читается как «ничего не произошло».
    vi.mocked(hooks.useMutationSuggestSummaryTasks).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
      error: new ApiError(502, '', { code: SUGGESTER_UNAVAILABLE }),
    } as never);

    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    expect(screen.getByText(/не ответила/)).toBeInTheDocument();
  });

  it('платформы проекта экран не запрашивает', () => {
    // Чтобы узнать, есть ли у проекта платформы, нужен уровень на
    // «Инфо», которого у субъекта этого потока может не быть вовсе:
    // экран, спросивший платформы, завёл бы у двух заявленных прав
    // скрытое третье требование (дизайн, раздел 7.5).
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    expect(vi.mocked(hooks.useQueryPlatforms)).not.toHaveBeenCalled();
  });

  it('предел объёма называет настоящее число', () => {
    vi.mocked(hooks.useMutationSuggestSummaryTasks).mockReturnValue(
      failed('summary_text_too_long', { maxChars: 40_000 }),
    );

    renderScreen(TEXT_ONLY, LOCAL_SUGGESTER);

    expect(screen.getByText(/40 000/)).toBeInTheDocument();
  });

  it('число отброшенных предложений называется', () => {
    // Урезанный список без такой подписи читается как «столько и
    // предложили».
    renderScreen(
      { ...WITH_TASKS, suggester: { ...WITH_TASKS.suggester!, dropped: 4 } },
      LOCAL_SUGGESTER,
    );

    expect(screen.getByText(/Отброшено предложений модели: 4/)).toBeInTheDocument();
  });

  it('у прежних разбивок число отброшенных не выдумывается', () => {
    // `null` значит «не сохранено»: показать ноль было бы утверждением.
    renderScreen(
      { ...WITH_TASKS, suggester: { ...WITH_TASKS.suggester!, dropped: null } },
      LOCAL_SUGGESTER,
    );

    expect(screen.queryByText(/Отброшено предложений/)).not.toBeInTheDocument();
  });

  it('ноль отброшенных не показывается', () => {
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    expect(screen.queryByText(/Отброшено предложений/)).not.toBeInTheDocument();
  });

  it('устаревший текст предупреждает, но релиз не блокирует', async () => {
    // Судит человек: он видит и текст, и задачи.
    renderScreen({ ...WITH_TASKS, isTextStale: true }, LOCAL_SUGGESTER);

    await selectAll();

    expect(screen.getByText(/задачи могли устареть/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сформировать релиз (1)' })).toBeEnabled();
  });

  it('без права на роадмап кнопка релиза выключена с объяснением', async () => {
    vi.mocked(hooks.useQuerySections).mockReturnValue(
      query({ [Section.Chronicle]: AccessLevel.Write }),
    );

    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);
    await selectAll();

    expect(screen.getByRole('button', { name: 'Сформировать релиз (1)' })).toBeDisabled();
    expect(screen.getByText(/Нет права на «Роадмап»/)).toBeInTheDocument();
  });

  it('уровень роадмапа ниже записи называется своей причиной', async () => {
    // Роадмап он видит, и «нет права» прочиталось бы как ошибка системы:
    // ручка ответит ему `403`, а не `404` (дизайн, раздел 1.4).
    vi.mocked(hooks.useQuerySections).mockReturnValue(
      query({ [Section.Chronicle]: AccessLevel.Write, [Section.Roadmap]: AccessLevel.Read }),
    );

    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);
    await selectAll();

    expect(screen.getByRole('button', { name: 'Сформировать релиз (1)' })).toBeDisabled();
    expect(screen.getByText(/ниже записи/)).toBeInTheDocument();
    expect(screen.queryByText(/Нет права на «Роадмап»/)).not.toBeInTheDocument();
  });

  it('пустой черновик релиз формировать не даёт', () => {
    renderScreen(TEXT_ONLY, LOCAL_SUGGESTER);

    expect(screen.getByRole('button', { name: 'Сформировать релиз (0)' })).toBeDisabled();
  });

  it('сформированный релиз не замораживает ни разбивку, ни остальные задачи', async () => {
    // Прежнее «релиз замораживает редактор» отменено: саммари с релизом
    // формирует следующий из того, что осталось (дизайн, 2.5 и 2.4).
    renderScreen(RELEASED_DETAIL, LOCAL_SUGGESTER);

    await selectAll();

    expect(screen.getByRole('button', { name: /Создать задачи/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Сформировать релиз (1)' })).toBeEnabled();
  });

  it('формулировки выводятся текстом, а не разметкой', () => {
    // Вывод модели недоверен: никакого Markdown и
    // dangerouslySetInnerHTML.
    renderScreen(
      {
        ...WITH_TASKS,
        tasks: [
          {
            id: TASK_ID,
            title: '<b>жирно</b>',
            position: 1,
            origin: SummaryTaskOrigin.Model,
            state: SummaryTaskState.Active,
            releasedVersionId: null,
            releasedVersionLabel: null,
            url: null,
            platformIds: [],
            sourceQuote: null,
          },
        ],
      },
      LOCAL_SUGGESTER,
    );

    expect(screen.getByDisplayValue('<b>жирно</b>')).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
  });

  it('форма релиза предзаполнена подсказкой обозначения', async () => {
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    await selectAll();
    await userEvent.click(screen.getByRole('button', { name: 'Сформировать релиз (1)' }));

    expect(screen.getByLabelText(/Обозначение/)).toHaveValue('v1.3');
    expect(screen.queryByLabelText(/Дата релиза/)).not.toBeInTheDocument();
  });

  it('опубликованный роадмап предупреждает о публичной выдаче', async () => {
    vi.mocked(hooks.useQueryPublicLink).mockReturnValue(
      query({ token: 'abc', url: '/roadmap/abc' }),
    );

    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    await selectAll();
    await userEvent.click(screen.getByRole('button', { name: 'Сформировать релиз (1)' }));

    expect(screen.getByText(/публичную выдачу/)).toBeInTheDocument();
  });

  it('релиз отправляет отмеченные задачи и три поля новой версии', async () => {
    const release = mutation();
    vi.mocked(hooks.useMutationReleaseSummary).mockReturnValue(release);
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    await selectAll();
    await userEvent.click(screen.getByRole('button', { name: 'Сформировать релиз (1)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Сформировать релиз' }));

    const mutate = (release as unknown as { mutate: ReturnType<typeof vi.fn> }).mutate;

    expect(mutate.mock.calls[0]?.[0]).toEqual({
      taskIds: [TASK_ID],
      target: {
        kind: 'new',
        version: {
          label: 'v1.3',
          state: RoadmapVersionState.Planned,
          plannedDate: expect.any(String),
        },
      },
    });
  });

  it('несохранённые правки черновика релиз не пропускают', async () => {
    // Сервер читает черновик из базы: релиз с правкой, оставшейся в
    // памяти, уехал бы со старой формулировкой.
    const release = mutation();
    vi.mocked(hooks.useMutationReleaseSummary).mockReturnValue(release);
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    await selectAll();
    await userEvent.type(screen.getByLabelText('Формулировка задачи'), ' быстрее');
    await userEvent.click(screen.getByRole('button', { name: 'Сформировать релиз (1)' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      (release as unknown as { mutate: ReturnType<typeof vi.fn> }).mutate,
    ).not.toHaveBeenCalled();
    expect(screen.getByText(/Сначала сохраните правки/)).toBeInTheDocument();
  });

  it('сохранённый черновик релиз пропускает', async () => {
    // Обратная сторона: выключает кнопку именно несохранённое, а не сам
    // факт непустого черновика.
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    await selectAll();
    await userEvent.click(screen.getByRole('button', { name: 'Сформировать релиз (1)' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText(/Сначала сохраните правки/)).not.toBeInTheDocument();
  });

  it('список версий для цели релиза берётся запросом роадмапа', async () => {
    // Второго места для списка версий не появляется: деталь саммари его
    // не отдаёт, а роадмап субъекту с правом на релиз и так открыт
    // (дизайн, 4.5).
    vi.mocked(hooks.useQueryRoadmap).mockReturnValue(
      query({
        stage: { current: 1, total: 1 },
        versions: [
          {
            id: VERSION_ID,
            label: 'v1.2',
            state: RoadmapVersionState.Planned,
            plannedDate: null,
            releasedDate: null,
            position: 1,
            progress: { done: 0, total: 0 },
            unfinished: 0,
            hasUnfinishedOnRelease: false,
          },
        ],
        summary: [],
      }),
    );

    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);
    await selectAll();
    await userEvent.click(screen.getByRole('button', { name: 'Сформировать релиз (1)' }));
    await userEvent.selectOptions(screen.getByLabelText('Цель релиза'), 'existing');

    expect(screen.getByRole('option', { name: 'v1.2' })).toBeInTheDocument();
  });

  it('без выдачи на роадмап версии не запрашиваются', () => {
    // Запрос ответил бы `404`: право на релиз и право читать версии — одно
    // и то же, и спрашивать их тому, кому релиз закрыт, незачем.
    vi.mocked(hooks.useQuerySections).mockReturnValue(
      query({ [Section.Chronicle]: AccessLevel.Write }),
    );

    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    expect(vi.mocked(hooks.useQueryRoadmap)).toHaveBeenCalledWith(PROJECT_ID, false);
  });

  it('отмеченные задачи уходят в архив одним действием', async () => {
    const archive = mutation();
    vi.mocked(hooks.useMutationArchiveSummaryTasks).mockReturnValue(archive);
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    await selectAll();
    await userEvent.click(screen.getByRole('button', { name: 'В архив (1)' }));

    expect(mutateOf(archive)).toHaveBeenCalledWith({ taskIds: [TASK_ID] });
  });

  it('удаление отмеченных уходит только после подтверждения', async () => {
    const remove = mutation();
    vi.mocked(hooks.useMutationRemoveSummaryTasks).mockReturnValue(remove);
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    await selectAll();
    await userEvent.click(screen.getByRole('button', { name: 'Удалить (1)' }));

    expect(mutateOf(remove)).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Да, удалить' }));

    expect(mutateOf(remove)).toHaveBeenCalledWith({ taskIds: [TASK_ID] });
  });

  it('уход со страницы с несохранёнными правками предупреждает', async () => {
    // Закладку, обновление и закрытие вкладки своим диалогом не
    // перехватить: предупреждает браузер по `preventDefault`.
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    await userEvent.type(screen.getByLabelText('Формулировка задачи'), ' быстрее');
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);

    expect(leaving.defaultPrevented).toBe(true);
  });

  it('уход со страницы без правок не предупреждает', () => {
    // Иначе предупреждение теряет смысл: его перестают читать.
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);

    expect(leaving.defaultPrevented).toBe(false);
  });

  it('правка текста открывает панель с полями записи хроники', async () => {
    renderScreen(TEXT_ONLY, LOCAL_SUGGESTER);

    await userEvent.click(screen.getByRole('button', { name: 'Править' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Содержимое')).toHaveValue('обсудили сроки');
  });

  it('у саммари из записи есть плеер дорожки', () => {
    // Человек загружал видео, а слушает звук: ручка отдаёт дорожку.
    renderScreen(FROM_RECORDING, LOCAL_SUGGESTER);

    expect(screen.getByTestId('recording-audio')).toHaveAttribute(
      'src',
      `/api/projects/${PROJECT_ID}/summaries/${SUMMARY_ID}/recording`,
    );
    expect(screen.getByText(/дорожка 11 МБ/)).toBeInTheDocument();
  });

  it('у набранного руками саммари блока записи нет вовсе', () => {
    // «Запись недоступна» у текста, который никто не записывал, было бы
    // рассказом о записи, которой не существовало.
    renderScreen(TEXT_ONLY, LOCAL_SUGGESTER);

    expect(screen.queryByText('Запись')).not.toBeInTheDocument();
    expect(screen.queryByText('Запись недоступна')).not.toBeInTheDocument();
  });

  it('повторная расшифровка уходит после подтверждения', async () => {
    const retry = mutation();

    vi.mocked(hooks.useMutationRetryTranscription).mockReturnValue(retry);
    renderScreen(FROM_RECORDING, LOCAL_SUGGESTER);

    await userEvent.click(screen.getByRole('button', { name: 'Расшифровать снова' }));
    await userEvent.click(screen.getByRole('button', { name: 'Заменить текст' }));

    expect(mutateOf(retry)).toHaveBeenCalledWith({
      projectId: PROJECT_ID,
      summaryId: SUMMARY_ID,
    });
  });

  it('шапка называет проект, дату и заголовок саммари', () => {
    // Колонки прокручиваются каждая своим содержимым, и человек,
    // уехавший к концу списка задач, обязан видеть, что он правит.
    renderScreen(TEXT_ONLY, LOCAL_SUGGESTER);

    expect(screen.getByRole('heading', { level: 1, name: 'Созвон по релизу' })).toBeInTheDocument();
    expect(screen.getByText(/CAIRN/)).toBeInTheDocument();
    expect(screen.getByText(/16\.11\.2026/)).toBeInTheDocument();
  });

  it('идущая расшифровка названа биркой в шапке', () => {
    // Шапка — единственное место, где состояние потока названо целиком
    // (дизайн, 4.1).
    renderScreen(
      {
        ...FROM_RECORDING,
        transcription: { ...FROM_RECORDING.transcription!, state: TranscriptionState.Running },
      },
      LOCAL_SUGGESTER,
    );

    expect(screen.getByText('Идёт расшифровка')).toBeInTheDocument();
  });

  it('законченная расшифровка бирки не держит', () => {
    renderScreen(FROM_RECORDING, LOCAL_SUGGESTER);

    expect(screen.queryByText('Идёт расшифровка')).not.toBeInTheDocument();
  });

  it('идущая разбивка названа биркой в шапке', () => {
    vi.mocked(hooks.useMutationSuggestSummaryTasks).mockReturnValue(pending());

    renderScreen(TEXT_ONLY, LOCAL_SUGGESTER);

    expect(screen.getByText('Идёт разбивка')).toBeInTheDocument();
  });

  it('правленный после разбивки текст назван биркой в шапке', () => {
    renderScreen({ ...WITH_TASKS, isTextStale: true }, LOCAL_SUGGESTER);

    expect(screen.getByText('Текст правили после разбивки')).toBeInTheDocument();
  });

  it('сформированный релиз назван биркой в шапке', () => {
    renderScreen(RELEASED_DETAIL, LOCAL_SUGGESTER);

    expect(screen.getByText('Релиз сформирован')).toBeInTheDocument();
  });

  it('у саммари в работе бирок состояния нет вовсе', () => {
    // Отсутствие бирок и означает «всё обычно»: бирка «в работе» стояла
    // бы всегда и перестала бы читаться.
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    expect(screen.queryByText('Идёт разбивка')).not.toBeInTheDocument();
    expect(screen.queryByText('Текст правили после разбивки')).not.toBeInTheDocument();
    expect(screen.queryByText('Релиз сформирован')).not.toBeInTheDocument();
  });

  it('саммари из чужого проекта не раскрывается', () => {
    // Проект берётся из сводной выдачи: нет строки — нечего показывать.
    vi.mocked(hooks.useQuerySummaries).mockReturnValue(query([]));
    vi.mocked(hooks.useQuerySummary).mockReturnValue(query(undefined));
    vi.mocked(hooks.useQueryTaskSuggester).mockReturnValue(query(LOCAL_SUGGESTER));

    render(<SummaryScreen summaryId={SUMMARY_ID} />, { wrapper });

    expect(screen.getByText(/не найдено/)).toBeInTheDocument();
  });
});

describe('архив и уехавшие задачи саммари', () => {
  /** Деталь с задачей в каждом из трёх состояний. */
  const ALL_STATES: SummaryDetail = {
    ...WITH_TASKS,
    archivedCount: 1,
    releasedCount: 1,
    isReleased: true,
    releasedVersionLabel: 'v1.4',
    releasedVersionId: VERSION_ID,
    tasks: [ACTIVE_TASK, ARCHIVED_TASK, RELEASED_TASK],
  };

  it('архив свёрнут, называет число и строк не показывает', () => {
    renderScreen(ALL_STATES, LOCAL_SUGGESTER);

    expect(screen.getByRole('button', { name: 'Архив (1)' })).toBeInTheDocument();
    expect(screen.queryByText(ARCHIVED_TASK.title)).not.toBeInTheDocument();
  });

  it('раскрытый архив даёт на строку возврат и удаление, без отметки', async () => {
    // Отметка означает «над этим — следующее действие»; в архиве
    // действий два, и оба однострочные (дизайн, 4.4).
    renderScreen(ALL_STATES, LOCAL_SUGGESTER);

    await userEvent.click(screen.getByRole('button', { name: 'Архив (1)' }));

    expect(screen.getByText(ARCHIVED_TASK.title)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Вернуть в список' })).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox', { name: 'Отметить задачу' })).toHaveLength(1);
  });

  it('«Вернуть в список» отдаёт ручке возврата только свою задачу', async () => {
    // Действие однострочное: соседние строки архива остаются на месте.
    const other = { ...ARCHIVED_TASK, id: TASK_ID, title: 'Второе отложенное', position: 4 };
    const restore = mutation();
    vi.mocked(hooks.useMutationRestoreSummaryTasks).mockReturnValue(restore);
    renderScreen({ ...ALL_STATES, tasks: [ARCHIVED_TASK, other] }, LOCAL_SUGGESTER);

    await userEvent.click(screen.getByRole('button', { name: 'Архив (2)' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Вернуть в список' })[1]!);

    expect(mutateOf(restore)).toHaveBeenCalledWith({ taskIds: [other.id] });
  });

  it('удаление из архива тоже спрашивает подтверждение', async () => {
    // Потеря содержимого остаётся потерей, из какого списка её ни
    // запусти.
    const remove = mutation();
    vi.mocked(hooks.useMutationRemoveSummaryTasks).mockReturnValue(remove);
    renderScreen(ALL_STATES, LOCAL_SUGGESTER);

    await userEvent.click(screen.getByRole('button', { name: 'Архив (1)' }));
    // Названо иначе, чем «Удалить» у карточки: та уносит строку из
    // черновика в памяти, эта — из базы и без возврата.
    await userEvent.click(screen.getByRole('button', { name: 'Удалить из архива' }));

    expect(mutateOf(remove)).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Да, удалить' }));

    expect(mutateOf(remove)).toHaveBeenCalledWith({ taskIds: [ARCHIVED_TASK.id] });
  });

  it('в редакторе остаются только активные задачи', () => {
    // Архив и уехавшие правятся не здесь: `PUT …/tasks` их не видит
    // вовсе (дизайн, 3.4).
    renderScreen(ALL_STATES, LOCAL_SUGGESTER);

    expect(screen.getByDisplayValue(ACTIVE_TASK.title)).toBeInTheDocument();
    expect(screen.queryByDisplayValue(ARCHIVED_TASK.title)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue(RELEASED_TASK.title)).not.toBeInTheDocument();
  });

  it('уехавшие только читаются и ведут на свою версию', async () => {
    renderScreen(ALL_STATES, LOCAL_SUGGESTER);

    await userEvent.click(screen.getByRole('button', { name: 'Перенесены в задачи / релизы (1)' }));

    expect(screen.getByText(RELEASED_TASK.title)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'v1.4' })).toHaveAttribute(
      'href',
      `/projects/${PROJECT_ID}/roadmap?version=${VERSION_ID}`,
    );
  });

  it('без обозначения версии ссылки нет, и это штатный случай', async () => {
    // Обозначение — данные роадмапа: без выдачи на него его не выходит, а
    // сама задача видна (дизайн, 4.4 и 3.8).
    renderScreen(
      {
        ...ALL_STATES,
        tasks: [{ ...RELEASED_TASK, releasedVersionId: null, releasedVersionLabel: null }],
      },
      LOCAL_SUGGESTER,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Перенесены в задачи / релизы (1)' }));

    expect(screen.getByText(RELEASED_TASK.title)).toBeInTheDocument();
    // Ни одной ссылки в списке, а не «ни одной с обозначением»: ссылка
    // без обозначения была бы безымянной дорогой в `404`. Вместо неё
    // сказано, что версия скрыта, — молчание читалось бы как «не уехала».
    const list = screen.getByRole('list', { name: 'Задачи, перенесённые в проект' });

    expect(within(list).queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Версия скрыта')).toBeInTheDocument();
  });

  it('пустые списки не рисуются вовсе', () => {
    // «Архив (0)» рассказывал бы про отсутствующее: отсутствие списка и
    // означает, что в нём ничего нет.
    renderScreen(WITH_TASKS, LOCAL_SUGGESTER);

    expect(screen.queryByRole('button', { name: /^Архив/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Перенесены в задачи/ })).not.toBeInTheDocument();
  });

  it('в архиве у строки с выдержкой кнопка раскрывает её и подсвечивает текст', async () => {
    // Просьба владельца: сверяться с текстом по отложенной задаче так же
    // нужно, как по активной, — выдержка у строки уже есть.
    const QUOTED_ARCHIVED = { ...ARCHIVED_TASK, sourceQuote: 'второстепенное отложили' };

    renderScreen(
      {
        ...ALL_STATES,
        text: 'обсудили: сделать главное, второстепенное отложили',
        tasks: [ACTIVE_TASK, QUOTED_ARCHIVED],
      },
      LOCAL_SUGGESTER,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Архив (1)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Участок текста' }));

    // Выдержка — под строкой, как у активных карточек, и в тексте —
    // одна копия в `<mark>`: двух открытых выдержек на экране не бывает.
    expect(screen.getAllByText('второстепенное отложили')).toHaveLength(2);
    expect(document.querySelector('mark')).toHaveTextContent('второстепенное отложили');
    expect(screen.getByRole('button', { name: 'Скрыть' })).toHaveAttribute('aria-expanded', 'true');

    // Повторный клик снимает и раскрытие, и подсветку.
    await userEvent.click(screen.getByRole('button', { name: 'Скрыть' }));

    expect(document.querySelector('mark')).toBeNull();
    expect(screen.queryByText('второстепенное отложили')).not.toBeInTheDocument();
  });

  it('у ручной и без выдержки строк архива кнопки нет', async () => {
    // Ссылаться не на что: у строки от человека участка не бывает, у
    // модельной без выдержки — модель его не назвала.
    renderScreen(
      {
        ...ALL_STATES,
        tasks: [
          ACTIVE_TASK,
          { ...ARCHIVED_TASK, origin: SummaryTaskOrigin.Human, sourceQuote: null },
        ],
      },
      LOCAL_SUGGESTER,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Архив (1)' }));

    expect(screen.queryByRole('button', { name: 'Участок текста' })).not.toBeInTheDocument();
  });

  it('уехавшая строка с выдержкой тоже ведёт к тексту', async () => {
    const QUOTED_RELEASED = { ...RELEASED_TASK, sourceQuote: 'уехавшее уже' };

    renderScreen(
      {
        ...ALL_STATES,
        text: 'обсудили: уехавшее уже в прошлой версии',
        tasks: [ACTIVE_TASK, QUOTED_RELEASED],
      },
      LOCAL_SUGGESTER,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Перенесены в задачи / релизы (1)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Участок текста' }));

    expect(screen.getAllByText('уехавшее уже')).toHaveLength(2);
    expect(document.querySelector('mark')).toHaveTextContent('уехавшее уже');
  });

  it('открытие выдержки в архиве закрывает раскрытую строку редактора', async () => {
    // Одна открытая выдержка на весь экран: подсветка в тексте одна, и
    // две раскрытые карточки разных строк читались бы как две подсветки.
    const QUOTED_ACTIVE = { ...ACTIVE_TASK, sourceQuote: 'сделать главное' };
    const QUOTED_ARCHIVED = { ...ARCHIVED_TASK, sourceQuote: 'второстепенное отложили' };

    renderScreen(
      {
        ...ALL_STATES,
        text: 'обсудили: сделать главное, второстепенное отложили',
        tasks: [QUOTED_ACTIVE, QUOTED_ARCHIVED],
      },
      LOCAL_SUGGESTER,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Участок текста' }));

    // Выдержка показана и в карточке, и в тексте: две копии одного
    // факта, и обе честные.
    expect(screen.getAllByText('сделать главное')).toHaveLength(2);
    expect(document.querySelector('mark')).toHaveTextContent('сделать главное');

    await userEvent.click(screen.getByRole('button', { name: 'Архив (1)' }));
    // У закрытой строки кнопка вернулась к «Участку текста», и в архиве
    // она теперь единственная с таким именем.
    await userEvent.click(screen.getByRole('button', { name: 'Участок текста' }));

    expect(screen.queryByText('сделать главное')).not.toBeInTheDocument();
    expect(screen.getAllByText('второстепенное отложили')).toHaveLength(2);
    expect(document.querySelector('mark')).toHaveTextContent('второстепенное отложили');
  });

  it('кнопка «Участок текста» у активной строки подсвечивает текст саммари', async () => {
    // Первая половина просьбы владельца: клик — это переход к тексту,
    // а не только раскрытие выдержки под карточкой.
    const QUOTED_ACTIVE = { ...ACTIVE_TASK, sourceQuote: 'сделать главное' };

    renderScreen(
      {
        ...ALL_STATES,
        text: 'обсудили: сделать главное к пятнице',
        tasks: [QUOTED_ACTIVE],
      },
      LOCAL_SUGGESTER,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Участок текста' }));

    expect(screen.getAllByText('сделать главное')).toHaveLength(2);
    expect(document.querySelector('mark')).toHaveTextContent('сделать главное');
    // Кнопка называет своё состояние читалке, как всякий раскрытель.
    expect(screen.getByRole('button', { name: 'Скрыть' })).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'Скрыть' }));

    expect(document.querySelector('mark')).toBeNull();
    expect(screen.getByRole('button', { name: 'Участок текста' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('локальное удаление открытой строки гасит подсветку сразу', async () => {
    // Сценарий ревьюера: «Удалить» в карточке уносит строку из черновика
    // в памяти, до «Сохранить», — сервер о ней ещё знает, но держателя
    // подсветки уже нет, и mark обязан погаснуть в тот же клик.
    const QUOTED_ACTIVE = { ...ACTIVE_TASK, sourceQuote: 'сделать главное' };

    renderScreen(
      {
        ...ALL_STATES,
        text: 'обсудили: сделать главное',
        tasks: [QUOTED_ACTIVE],
      },
      LOCAL_SUGGESTER,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Участок текста' }));

    expect(document.querySelector('mark')).not.toBeNull();

    // Кнопка удаления именно карточки: в полосе действий стоит
    // «Удалить (0)» с числом, и это другой орган.
    await userEvent.click(screen.getByRole('button', { name: 'Удалить' }));

    expect(document.querySelector('mark')).toBeNull();
  });

  it('новая разбивка гасит подсветку: открытой строки в свежем черновике нет', async () => {
    // Разбивка пересобирает черновик, и прежнего `id` в данных больше
    // нет: панель обязана молчать сразу при отрисовке, а не показывать
    // место, на которое больше некому ссылаться.
    const QUOTED_ACTIVE = { ...ACTIVE_TASK, sourceQuote: 'сделать главное' };
    const detail: SummaryDetail = {
      ...WITH_TASKS,
      text: 'обсудили: сделать главное',
      tasks: [QUOTED_ACTIVE],
    };
    const view = renderScreen(detail, LOCAL_SUGGESTER);

    await userEvent.click(screen.getByRole('button', { name: 'Участок текста' }));

    expect(document.querySelector('mark')).not.toBeNull();

    // Пришёл свежий черновик с другими строками.
    const fresh: SummaryDetail = {
      ...detail,
      tasks: [{ ...QUOTED_ACTIVE, id: '77777777-7777-4777-8777-777777777777' }],
    };
    vi.mocked(hooks.useQuerySummary).mockReturnValue(query(fresh));
    view.rerender(<SummaryScreen summaryId={SUMMARY_ID} />);

    expect(document.querySelector('mark')).toBeNull();
  });

  it('удаление открытой архивной строки гасит подсветку без зависаний', async () => {
    const QUOTED_ARCHIVED = { ...ARCHIVED_TASK, sourceQuote: 'второстепенное отложили' };
    const detail: SummaryDetail = {
      ...ALL_STATES,
      text: 'обсудили: сделать главное, второстепенное отложили',
      tasks: [ACTIVE_TASK, QUOTED_ARCHIVED],
    };
    const view = renderScreen(detail, LOCAL_SUGGESTER);

    await userEvent.click(screen.getByRole('button', { name: 'Архив (1)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Участок текста' }));

    expect(document.querySelector('mark')).not.toBeNull();

    // Строку удалили из архива: держателя выдержки больше нет.
    vi.mocked(hooks.useQuerySummary).mockReturnValue(
      query({ ...detail, tasks: [ACTIVE_TASK] }),
    );
    view.rerender(<SummaryScreen summaryId={SUMMARY_ID} />);

    expect(document.querySelector('mark')).toBeNull();
  });

  it('у ручной строки с непустой выдержкой в архиве кнопки нет', async () => {
    // Схема выдержку у ручной строки не запрещает, но участок текста
    // называет только модель: ссылаться не на что, и кнопка у такой
    // строки обещала бы то, чего не бывает.
    renderScreen(
      {
        ...ALL_STATES,
        text: 'обсудили: второстепенное отложили',
        tasks: [
          ACTIVE_TASK,
          { ...ARCHIVED_TASK, origin: SummaryTaskOrigin.Human, sourceQuote: 'второстепенное отложили' },
        ],
      },
      LOCAL_SUGGESTER,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Архив (1)' }));

    expect(screen.queryByRole('button', { name: 'Участок текста' })).not.toBeInTheDocument();
  });

  it('у ручной строки с непустой выдержкой уехавших кнопки нет', async () => {
    // Тот же довод, что и для архива: ручная строка участка не имеет.
    renderScreen(
      {
        ...ALL_STATES,
        text: 'обсудили: уехавшее уже',
        tasks: [
          ACTIVE_TASK,
          { ...RELEASED_TASK, origin: SummaryTaskOrigin.Human, sourceQuote: 'уехавшее уже' },
        ],
      },
      LOCAL_SUGGESTER,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Перенесены в задачи / релизы (1)' }));

    expect(screen.queryByRole('button', { name: 'Участок текста' })).not.toBeInTheDocument();
  });
});
