import { describe, expect, it } from 'vitest';

import { MAX_TASK_SOURCE_QUOTE } from '@cairn/shared';

import { MAX_TASK_TITLE, tasksOf } from './validate';

/** Исходный текст саммари: по нему проверяется вхождение выдержки. */
const SOURCE = 'обсудили сроки:\nнужно сделать к пятнице\nи проверить стенд';

describe('разбор вывода модели', () => {
  it('разбирает ожидаемую форму', () => {
    expect(tasksOf('{"tasks":["раз","два"]}', 50, SOURCE).tasks).toEqual([
      { title: 'раз', sourceQuote: null },
      { title: 'два', sourceQuote: null },
    ]);
  });

  it('разбирает объектную форму с выдержкой', () => {
    // Системная инструкция просит именно её: у каждой задачи — формулировка
    // и дословный участок текста, по которому она построена.
    const raw = JSON.stringify({
      tasks: [{ title: 'Сделать к пятнице', quote: 'нужно сделать к пятнице' }],
    });

    expect(tasksOf(raw, 50, SOURCE).tasks).toEqual([
      { title: 'Сделать к пятнице', sourceQuote: 'нужно сделать к пятнице' },
    ]);
  });

  it('снимает обёртку в заборе из кавычек', () => {
    // Маленькие модели ставят её постоянно, несмотря на запрос JSON.
    // Строгий отказ здесь означал бы неработающую кнопку.
    const raw = '```json\n{"tasks":["раз"]}\n```';

    expect(tasksOf(raw, 50, SOURCE).tasks).toEqual([{ title: 'раз', sourceQuote: null }]);
  });

  it('снимает болтовню вокруг объекта', () => {
    const raw = 'Вот задачи:\n{"tasks":["раз"]}\nГотово.';

    expect(tasksOf(raw, 50, SOURCE).tasks).toEqual([{ title: 'раз', sourceQuote: null }]);
  });

  it('негодный элемент выбрасывается поштучно', () => {
    // Один мусорный элемент не рушит весь ответ.
    expect(tasksOf('{"tasks":["раз",42,null,"два"]}', 50, SOURCE).tasks).toEqual([
      { title: 'раз', sourceQuote: null },
      { title: 'два', sourceQuote: null },
    ]);
  });

  it('объект без строковой формулировки выбрасывается, как и прежде', () => {
    // `{ quote }` без `title` — мусорный элемент: у задачи нет даже
    // формулировки, «ремонтировать» её нечем.
    const raw = JSON.stringify({
      tasks: [{ quote: 'нужно сделать к пятнице' }, 42, null, { title: 7 }],
    });

    const result = tasksOf(raw, 50, SOURCE);

    expect(result.tasks).toEqual([]);
    expect(result.dropped).toBe(4);
  });

  it('снимает ведущие маркеры списка', () => {
    const raw = '{"tasks":["- раз","1. два","• три","2) четыре"]}';

    expect(tasksOf(raw, 50, SOURCE).tasks.map((task) => task.title)).toEqual([
      'раз',
      'два',
      'три',
      'четыре',
    ]);
  });

  it('сворачивает пробелы', () => {
    expect(tasksOf('{"tasks":["раз   \\n  два"]}', 50, SOURCE).tasks[0]?.title).toBe('раз два');
  });

  it('снимает управляющие и невидимые символы', () => {
    // Невидимый пробел в формулировке сделал бы две одинаковые на вид
    // строки разными — и для дедупликации, и для человека.
    expect(tasksOf('{"tasks":["раз\\u0007\\u200bдва"]}', 50, SOURCE).tasks[0]?.title).toBe('раз два');
  });

  it('режет до предела чекпоинта по границе слова', () => {
    const long = `${'слово '.repeat(60)}хвост`;
    const title = tasksOf(JSON.stringify({ tasks: [long] }), 50, SOURCE).tasks[0]?.title ?? '';

    expect(title.length).toBeLessThanOrEqual(MAX_TASK_TITLE);
    expect(MAX_TASK_TITLE).toBe(300);
    expect(title.endsWith('слово')).toBe(true);
  });

  it('длинное слово без пробелов всё равно укладывается в предел', () => {
    // Границы слова в строке может не оказаться вовсе; предел чекпоинта
    // при этом остаётся пределом, иначе отказ пришёл бы из базы.
    const title = tasksOf(JSON.stringify({ tasks: ['я'.repeat(400)] }), 50, SOURCE).tasks[0]?.title ?? '';

    expect(title).toHaveLength(MAX_TASK_TITLE);
  });

  it('выбрасывает пустые строки', () => {
    expect(tasksOf('{"tasks":["","   ","раз"]}', 50, SOURCE).tasks).toHaveLength(1);
  });

  it('выбрасывает дубли без учёта регистра и пробелов', () => {
    expect(tasksOf('{"tasks":["Сделать Х","сделать   х"]}', 50, SOURCE).tasks).toHaveLength(1);
  });

  it('режет до предела и называет отброшенное числом', () => {
    // Тихое урезание читалось бы как «столько и предложили».
    const raw = JSON.stringify({ tasks: Array.from({ length: 7 }, (_, i) => `задача ${i}`) });
    const result = tasksOf(raw, 5, SOURCE);

    expect(result.tasks).toHaveLength(5);
    expect(result.dropped).toBe(2);
  });

  it('мусор даёт пустой список, а не исключение', () => {
    // Решение «пусто» принимает вызывающий: он и отвечает отказом.
    expect(tasksOf('я не умею в json', 50, SOURCE)).toEqual({
      tasks: [],
      dropped: 0,
      isParsed: false,
    });
  });

  it('объект без tasks даёт пустой список', () => {
    expect(tasksOf('{"items":["раз"]}', 50, SOURCE)).toEqual({
      tasks: [],
      dropped: 0,
      isParsed: false,
    });
  });

  it('честный пустой список отличается от неразобранного ответа', () => {
    // Системная инструкция сама просит вернуть {"tasks":[]}, когда задач
    // в тексте нет. Свести это с «ответ не разобрался» значило бы
    // объявить отказом узла то, о чём мы попросили сами.
    expect(tasksOf('{"tasks":[]}', 50, SOURCE)).toEqual({ tasks: [], dropped: 0, isParsed: true });
  });

  it('вывод, из которого ничего не выжило, разобран, но пуст', () => {
    // Отличимо от честного пустого списка числом отброшенного: решение,
    // что с этим делать, принимает вызывающий.
    expect(tasksOf('{"tasks":["","   "]}', 50, SOURCE)).toEqual({
      tasks: [],
      dropped: 2,
      isParsed: true,
    });
  });

  it('разметку в формулировке оставляет текстом', () => {
    // Экранирование — дело рендера, не валидации; калечить формулировку
    // здесь значило бы терять осмысленные задачи.
    expect(tasksOf('{"tasks":["<script>alert(1)</script>"]}', 50, SOURCE).tasks[0]?.title).toBe(
      '<script>alert(1)</script>',
    );
  });

  it('из вывода не берётся ничего, кроме формулировки и выдержки', () => {
    // Ни адресов, ни тегов платформ, ни идентификаторов, ни обозначения
    // версии: модель не может назвать объект системы — ей нечем. Задача
    // при этом остаётся: формулировка годная, а лишние поля просто
    // игнорируются.
    const raw = '{"tasks":[{"title":"раз","url":"http://x","platformIds":["a"],"id":"b"}]}';

    expect(tasksOf(raw, 50, SOURCE).tasks).toEqual([{ title: 'раз', sourceQuote: null }]);
  });

  it('упоминание даты в формулировке остаётся', () => {
    // Инвариант ТЗ 1.4 соблюдён устройством черновика — колонки даты нет;
    // цензурировать текст значило бы ломать осмысленные задачи.
    expect(tasksOf('{"tasks":["успеть к демо в пятницу"]}', 50, SOURCE).tasks[0]?.title).toBe(
      'успеть к демо в пятницу',
    );
  });
});

describe('выдержка задачи', () => {
  it('выдержка не из текста теряется, а задача остаётся', () => {
    // Модель не имеет права подсунуть выдуманный «участок», но негодная
    // выдержка не тянет за собой потерю задачи: человек всё равно
    // вычитывает формулировки перед нажатием.
    const raw = JSON.stringify({
      tasks: [{ title: 'Сделать к пятнице', quote: 'этого в тексте никогда не было' }],
    });

    expect(tasksOf(raw, 50, SOURCE).tasks).toEqual([
      { title: 'Сделать к пятнице', sourceQuote: null },
    ]);
  });

  it('негодная выдержка не меняет числа отброшенного', () => {
    // Отброшенное — про задачи, а не про выдержки: человек обязан
    // сосчитать потерянные формулировки, а не потерянные цитаты.
    const raw = JSON.stringify({
      tasks: [
        { title: 'Сделать к пятнице', quote: 'нужно сделать к пятнице' },
        { title: 'Проверить стенд', quote: 'этого в тексте никогда не было' },
      ],
    });
    const result = tasksOf(raw, 50, SOURCE);

    expect(result.tasks).toHaveLength(2);
    expect(result.dropped).toBe(0);
  });

  it('другая раскладка пробелов и переводы строк всё равно вхождение', () => {
    // Свернули пробелы с обеих сторон — и выдержка с лишним пробелом или
    // переносом узнаётся: дословность у модели получается не всегда, а
    // отказываться из-за этого от выдержки значило бы терять её всегда.
    const raw = JSON.stringify({
      tasks: [{ title: 'Сделать', quote: 'нужно   сделать \n к пятнице' }],
    });

    expect(tasksOf(raw, 50, SOURCE).tasks[0]?.sourceQuote).toBe('нужно сделать к пятнице');
  });

  it('объект без выдержки даёт задачу с пустой выдержкой', () => {
    const raw = JSON.stringify({ tasks: [{ title: 'Сделать к пятнице' }] });

    expect(tasksOf(raw, 50, SOURCE).tasks).toEqual([
      { title: 'Сделать к пятнице', sourceQuote: null },
    ]);
  });

  it('нестроковая выдержка — то же, что никакая', () => {
    const raw = JSON.stringify({
      tasks: [{ title: 'Сделать', quote: 42 }, { title: 'Проверить', quote: null }],
    });

    expect(tasksOf(raw, 50, SOURCE).tasks).toEqual([
      { title: 'Сделать', sourceQuote: null },
      { title: 'Проверить', sourceQuote: null },
    ]);
  });

  it('выдержка режется до предела по границе слова и остаётся вхождением', () => {
    // Обрезанный кусок — всё ещё кусок исходного текста, поэтому проверка
    // вхождения его пропускает: предел не имеет права терять выдержку,
    // которая нашлась.
    const quote = `${'слово '.repeat(400)}хвост`;
    const source = `обсудили ${quote}`;

    const result = tasksOf(JSON.stringify({ tasks: [{ title: 'Сделать', quote }] }), 50, source);

    const sourceQuote = result.tasks[0]?.sourceQuote ?? '';

    expect(sourceQuote.length).toBeLessThanOrEqual(MAX_TASK_SOURCE_QUOTE);
    expect(MAX_TASK_SOURCE_QUOTE).toBe(2000);
    expect(sourceQuote.endsWith('слово')).toBe(true);
  });

  it('чистится невидимыми символами, как формулировка', () => {
    // Два одинаковых на вид «участка» не имеют права быть разными: чистка
    // та же, что у формулировки, одним способом на оба поля.
    const raw = JSON.stringify({
      tasks: [{ title: 'Сделать', quote: 'нужно\u0007сделать к пятнице' }],
    });

    expect(tasksOf(raw, 50, SOURCE).tasks[0]?.sourceQuote).toBe('нужно сделать к пятнице');
  });

  it('выдержка с невидимым символом узнаётся в тексте с ним же', () => {
    // `normalizeSummaryText` U+200B не запрещает — он остаётся в тексте
    // саммари, и модель, вернувшая дословную выдержку с ним, права.
    // Нормализация обязана быть одной на обе стороны: чистить выдержку,
    // не чистя текст, значило бы превращать настоящую выдержку в null.
    const source = 'нужно\u200bсделать к пятнице';
    const raw = JSON.stringify({
      tasks: [{ title: 'Сделать', quote: 'нужно\u200bсделать к пятнице' }],
    });

    expect(tasksOf(raw, 50, source).tasks[0]?.sourceQuote).toBe('нужно сделать к пятнице');
  });

  it('обрезание выдержки не режет суррогатную пару', () => {
    // Срез по кодовым единицам разрезал бы эмодзи пополам: одиночный
    // суррогат при кодировании — байт-мусор в выдержке. Предел считается
    // по кодовым точкам, и пара остаётся целой.
    const emoji = '🙂'.repeat(2100);
    const source = `обсудили а${emoji}`;
    const raw = JSON.stringify({ tasks: [{ title: 'Сделать', quote: `а${emoji}` }] });

    const quote = tasksOf(raw, 50, source).tasks[0]?.sourceQuote ?? '';

    expect([...quote].length).toBeLessThanOrEqual(MAX_TASK_SOURCE_QUOTE);
    expect(hasNoLoneSurrogate(quote)).toBe(true);
  });

  it('предел формулировки тоже не режет эмодзи', () => {
    // Помощник обрезания один на оба поля: проверка на границе 300
    // держит и заголовок.
    const raw = JSON.stringify({ tasks: [`а${'🙂'.repeat(310)}`] });

    const title = tasksOf(raw, 50, SOURCE).tasks[0]?.title ?? '';

    expect([...title].length).toBeLessThanOrEqual(MAX_TASK_TITLE);
    expect(hasNoLoneSurrogate(title)).toBe(true);
  });
});

/** Ни одного одиночного суррогата: суррогатные пары целы. */
function hasNoLoneSurrogate(text: string): boolean {
  return [...text].every((char) => {
    const code = char.codePointAt(0)!;

    return code < 0xd800 || code > 0xdfff;
  });
}
