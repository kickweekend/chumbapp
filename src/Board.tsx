import { useEffect, useState, type ReactNode } from "react";
import {
  CalendarDays,
  Sun,
  Layers,
  ShoppingBasket,
  UserRound,
  Plus,
  Check,
  Circle,
  Trash2,
  SlidersHorizontal,
} from "lucide-react";
import { day, blank, type Item } from "./store";
import type { Cloud } from "./main";
const normal = ["Сегодня", "Задачи", "Покупки", "Календарь", "Профиль"];
const icons = [Sun, Layers, ShoppingBasket, CalendarDays, UserRound];
function switchIn<T>(a: T[], x: T) {
  return a.includes(x) ? a.filter((v) => v !== x) : [...a, x];
}
export function Board({
  c,
  home,
  uid,
  profile,
  page,
  go,
}: {
  page: number;
  go: (i: number) => void;
  c: Cloud;
  home: string;
  uid: string;
  profile: ReactNode;
}) {
  const [undo, remember] = useState<string>(),
    [draft, edit] = useState<Item>(),
    [title, text] = useState(""),
    [q, search] = useState(""),
    [filter, choose] = useState(""),
    [view, tab] = useState("В работе");
  const shop = page === 2,
    today = day(),
    me = c.people.find((p) => p.id === uid)!;
  const [date, select] = useState(today),
    cal = page === 3,
    month = new Date(date.slice(0, 7) + "-01T12:00");
  const people = c.people.filter((p) =>
    c.members.some((m) => m.home === home && m.person === p.id),
  );
  const name = (id: string) =>
    id === uid
      ? "Я"
      : people.find((p) => p.id === id)?.name || "Бывший участник";
  const all = c.rows.filter(
    (r) => r.home === home || (r.home === null && r.author === uid),
  );
  const inbox = c.alerts
    .filter(
      (a) =>
        all.some((r) => r.id === a.item) && !c.prefs.muted.includes(a.kind),
    )
    .reverse();
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const target = all.find((r) => r.id === params.get("item"));
    if (target) edit(target);
    if (params.has("quick"))
      document.querySelector<HTMLInputElement>(".quick input")?.focus();
    if (target || params.has("quick")) history.replaceState(null, "", "/");
  }, [all]);
  function create(): Item {
    return {
      home,
      author: uid,
      id: crypto.randomUUID(),
      created: new Date().toISOString(),
      rev: 0,
      data: {
        ...blank(shop, cal ? date : page === 0 ? today : "", []),
        title: title.trim(),
      },
    };
  }
  function patch(r: Item, x: Partial<Item["data"]>) {
    return { ...r, data: { ...r.data, ...x } };
  }
  function assigned(r: Item, id: string) {
    return !r.home
      ? id === uid
      : r.data.assignment === "all" || r.data.who.includes(id);
  }
  const list = all
    .filter(
      (r) =>
        r.data.shop === shop &&
        (!filter || shop || assigned(r, filter)) &&
        r.data.title.toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) => (a.data.date || "z").localeCompare(b.data.date || "z"));
  const rows = list
    .filter((r) => !cal || r.data.date === date)
    .filter((r) =>
      view === "Корзина"
        ? r.data.removed
        : !r.data.removed && !!r.data.done === (view === "Готово"),
    );
  const group = (r: Item) =>
    shop
      ? r.data.category || "Остальное"
      : page === 0
        ? r.data.date &&
          (r.data.date < today ||
            (r.data.date === today &&
              r.data.time &&
              r.data.time < new Date().toTimeString().slice(0, 5)))
          ? "Просрочено"
          : r.data.date === today
            ? "Сегодня"
            : r.data.date
              ? "Ближайшее"
              : "Без даты"
        : r.data.date || "Без даты";
  const d = draft?.data;
  function set(x: Partial<Item["data"]>) {
    edit(patch(draft!, x));
  }
  function row(r: Item) {
    const a = r.data,
      can = a.shop || assigned(r, uid),
      marked = a.each ? a.marks.includes(uid) : a.done;
    return (
      <article key={r.id}>
        {a.removed ? (
          <button onClick={() => c.save(patch(r, { removed: null }))}>
            Вернуть
          </button>
        ) : can ? (
          <button
            aria-label={"Отметить " + a.title}
            onClick={() =>
              c.save(
                patch(r, {
                  toggle: true,
                  marks: a.each ? switchIn(a.marks, uid) : a.marks,
                  done: a.each
                    ? !marked &&
                      people
                        .filter((p) => assigned(r, p.id))
                        .every((p) => p.id === uid || a.marks.includes(p.id))
                      ? new Date().toISOString()
                      : null
                    : a.done
                      ? null
                      : new Date().toISOString(),
                }),
              )
            }
          >
            {marked ? <Check /> : <Circle />}
          </button>
        ) : a.assignment === "none" ||
          (!a.who.length && a.assignment === "some") ? (
          <button
            onClick={() => c.save(patch(r, { assignment: "some", who: [uid] }))}
          >
            Взять себе
          </button>
        ) : null}
        <button className="grow text-left" onClick={() => edit(r)}>
          <strong className={a.done ? "line-through" : ""}>
            {a.title} {a.quantity}
          </strong>
          {!shop && (
            <small className="block">
              {!r.home
                ? "Личная"
                : a.assignment === "all"
                  ? "Все"
                  : a.who.map(name).join(", ") || "Свободна"}{" "}
              {a.each ? " · Отметок " + a.marks.length : ""} · {a.date} {a.time}{" "}
              {a.repeat && "↻"} {a.category}{" "}
              {a.priority === "Высокий" ? "• Важно" : ""}
            </small>
          )}
        </button>
        {!a.removed && (
          <button
            aria-label="Удалить"
            onClick={() => {
              remember(r.id);
              void c.save(patch(r, { removed: new Date().toISOString() }));
            }}
          >
            <Trash2 size={18} />
          </button>
        )}
      </article>
    );
  }
  return (
    <>
      <nav>
        {normal.map((label, i) => {
          const Icon = icons[i];
          return (
            <button
              key={i}
              aria-current={i === page ? "page" : undefined}
              onClick={() => {
                remember(undefined);
                go(i);
                tab("В работе");
                search("");
                choose("");
                text("");
              }}
            >
              <Icon />
              {label}
            </button>
          );
        })}
      </nav>
      <div className="content">
        {all
          .filter((r) => r.id === undo && r.data.removed)
          .map((r) => (
            <button
              key={r.id}
              onClick={() => {
                void c.save(patch(r, { removed: null }));
                remember(undefined);
              }}
            >
              Удалено · Отменить
            </button>
          ))}
        {page === 4 ? (
          profile
        ) : (
          <>
            {page === 0 && inbox.length > 0 && (
              <details>
                <summary>Уведомления · {inbox.length}</summary>
                {inbox.slice(0, 50).map((a) => {
                  const r = all.find((t) => t.id === a.item)!;
                  return (
                    <button
                      className="block text-left"
                      key={a.id}
                      onClick={() => edit(r)}
                    >
                      {a.kind} · {r.data.title}
                    </button>
                  );
                })}
              </details>
            )}
            <div className="heading">
              <small>
                {new Date().toLocaleDateString("ru", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </small>
              <h1>
                {page === 0
                  ? "Привет, " + me.name + " " + me.avatar
                  : normal[page]}
              </h1>
              {!page && (
                <p>
                  Сегодня сделано ·{" "}
                  {
                    all.filter(
                      (r) =>
                        !r.data.shop &&
                        r.data.done &&
                        day(new Date(r.data.done)) === today,
                    ).length
                  }
                </p>
              )}
            </div>
            {cal && (
              <section>
                <div className="flex justify-between items-center">
                  {[-1, 0, 1].map((i) =>
                    i ? (
                      <button
                        key={i}
                        aria-label={i < 0 ? "Назад" : "Вперёд"}
                        onClick={() =>
                          select(
                            day(
                              new Date(
                                month.getFullYear(),
                                month.getMonth() + i,
                                1,
                              ),
                            ),
                          )
                        }
                      >
                        {i < 0 ? "‹" : "›"}
                      </button>
                    ) : (
                      <strong key={0}>
                        {month.toLocaleDateString("ru", {
                          month: "long",
                          year: "numeric",
                        })}
                      </strong>
                    ),
                  )}
                </div>
                <div className="grid grid-cols-7 text-center">
                  {"Пн Вт Ср Чт Пт Сб Вс".split(" ").map((t) => (
                    <small key={t}>{t}</small>
                  ))}
                  {Array.from(
                    {
                      length: new Date(
                        month.getFullYear(),
                        month.getMonth() + 1,
                        0,
                      ).getDate(),
                    },
                    (_, i) => {
                      const k = day(
                        new Date(month.getFullYear(), month.getMonth(), i + 1),
                      );
                      const tasks = list.filter(
                        (r) => r.data.date === k && !r.data.removed,
                      );
                      return (
                        <button
                          key={k}
                          style={{
                            padding: 0,
                            gridColumnStart: i
                              ? undefined
                              : ((month.getDay() + 6) % 7) + 1,
                          }}
                          aria-current={k === date ? "page" : undefined}
                          onClick={() => select(k)}
                        >
                          {i + 1}
                          <div className="flex justify-center h-2">
                            {people
                              .filter((p) =>
                                tasks.some((t) => assigned(t, p.id)),
                              )
                              .slice(0, 4)
                              .map((p) => (
                                <span
                                  key={p.id}
                                  style={{ background: p.color }}
                                  className="rounded-full size-1.5"
                                />
                              ))}
                            {tasks.some((t) => t.data.assignment === "none") &&
                              "•"}
                          </div>
                        </button>
                      );
                    },
                  )}
                </div>
              </section>
            )}
            <form
              className="quick"
              onSubmit={async (e) => {
                e.preventDefault();
                if (title.trim()) {
                  if (!(await c.save(create()))) return;
                  text("");
                  tab("В работе");
                  search("");
                  choose("");
                }
              }}
            >
              <input
                list="history"
                value={title}
                maxLength={250}
                placeholder={shop ? "Добавить покупку" : "Добавить задачу"}
                onChange={(e) => text(e.target.value)}
              />
              <datalist id="history">
                {shop &&
                  [
                    ...new Set(
                      all
                        .filter((r) => r.data.shop && r.data.done)
                        .map((r) => r.data.title),
                    ),
                  ].map((t) => <option key={t}>{t}</option>)}
              </datalist>
              <button
                type="button"
                aria-label="Подробнее"
                onClick={() => edit(create())}
              >
                <SlidersHorizontal />
              </button>
              <button aria-label="Добавить" className="primary">
                <Plus />
              </button>
            </form>
            <div className="flex gap-2">
              {["В работе", "Готово", "Корзина"].map((t) => (
                <button
                  key={t}
                  aria-current={view === t ? "page" : undefined}
                  onClick={() => tab(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              {!shop && (
                <select
                  aria-label="Исполнитель"
                  value={filter}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">Все задачи</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {name(p.id)}
                    </option>
                  ))}
                </select>
              )}
              {page !== 0 && (
                <input
                  placeholder="Поиск"
                  value={q}
                  onChange={(e) => search(e.target.value)}
                />
              )}
            </div>
            {shop && view === "Готово" && rows.length > 0 && (
              <button
                onClick={() =>
                  confirm("Переместить купленное в корзину?") &&
                  c.save(
                    ...rows.map((r) =>
                      patch(r, { removed: new Date().toISOString() }),
                    ),
                  )
                }
              >
                Очистить купленное
              </button>
            )}
            {!rows.length && (
              <p className="py-10 text-center">Здесь пока пусто</p>
            )}
            {[...new Set(rows.map(group))].map((g) => (
              <div key={g}>
                <h2>
                  {g} <small>{rows.filter((r) => group(r) === g).length}</small>
                </h2>
                {rows.filter((r) => group(r) === g).map(row)}
              </div>
            ))}
          </>
        )}
      </div>
      {draft && d && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => edit(undefined)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!d.title.trim()) return;
              if (
                ((d.repeat || d.before) && !d.date) ||
                (d.repeat === "Дни недели" && !d.days.length)
              )
                return alert("Выберите дату и дни повтора");
              if (!(await c.save(draft))) return;
              edit(undefined);
              text("");
            }}
          >
            <h2>{shop ? "Покупка" : "Задача"}</h2>
            <input
              required
              maxLength={250}
              placeholder="Название"
              value={d.title}
              onChange={(e) => set({ title: e.target.value })}
            />
            <input
              placeholder="Категория"
              value={d.category}
              onChange={(e) => set({ category: e.target.value })}
            />
            {shop ? (
              <input
                placeholder="Количество и единицы"
                value={d.quantity}
                onChange={(e) => set({ quantity: e.target.value })}
              />
            ) : (
              <>
                <textarea
                  maxLength={20000}
                  placeholder="Описание"
                  value={d.description}
                  onChange={(e) => set({ description: e.target.value })}
                />
                <div className="flex gap-2">
                  <input
                    aria-label="Дата"
                    type="date"
                    value={d.date}
                    onChange={(e) =>
                      set({
                        date: e.target.value,
                        anchor: +e.target.value.slice(-2),
                      })
                    }
                  />
                  <input
                    aria-label="Время"
                    type="time"
                    value={d.time}
                    onChange={(e) => set({ time: e.target.value })}
                  />
                </div>
                {!draft.rev && (
                  <label>
                    <input
                      type="checkbox"
                      checked={!draft.home}
                      onChange={() =>
                        edit({
                          ...patch(draft, {
                            assignment: "all",
                            who: [],
                            each: false,
                          }),
                          home: draft.home ? null : home,
                        })
                      }
                    />{" "}
                    Личная
                  </label>
                )}
                {draft.home && (
                  <>
                    <h2>Кто делает</h2>
                    {["Все", "Без назначения"].map((t, i) => (
                      <button
                        type="button"
                        key={t}
                        aria-pressed={d.assignment === (i ? "none" : "all")}
                        onClick={() =>
                          set({ assignment: i ? "none" : "all", who: [] })
                        }
                      >
                        {t}
                      </button>
                    ))}
                    {people.map((p) => (
                      <button
                        type="button"
                        key={p.id}
                        aria-pressed={d.who.includes(p.id)}
                        onClick={() => {
                          const who = switchIn(d.who, p.id);
                          set({
                            who,
                            assignment: who.length ? "some" : "none",
                          });
                        }}
                      >
                        {p.avatar} {name(p.id)}
                      </button>
                    ))}
                    <label className="block">
                      <input
                        type="checkbox"
                        checked={d.each}
                        onChange={() => set({ each: !d.each })}
                      />{" "}
                      Каждый отмечает отдельно
                    </label>
                  </>
                )}
                <details>
                  <summary>Повтор и напоминание {d.repeat}</summary>
                  <label>
                    Повтор
                    <select
                      value={d.repeat}
                      onChange={(e) =>
                        set({
                          repeat: e.target.value,
                          date: d.date || today,
                          anchor: +(d.date || today).slice(-2),
                          future: true,
                        })
                      }
                    >
                      <option value="">Не повторять</option>
                      {["Дни", "Недели", "Месяцы", "Дни недели"].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  {d.repeat === "Дни недели"
                    ? "Пн Вт Ср Чт Пт Сб Вс".split(" ").map((t, i) => (
                        <button
                          type="button"
                          key={i}
                          aria-pressed={d.days.includes(String(i + 1))}
                          onClick={() =>
                            set({
                              days: switchIn(d.days, String(i + 1)),
                              future: true,
                            })
                          }
                        >
                          {t}
                        </button>
                      ))
                    : d.repeat && (
                        <label>
                          Интервал
                          <input
                            required
                            type="number"
                            min="1"
                            max="999"
                            value={d.step}
                            onChange={(e) =>
                              set({ step: +e.target.value, future: true })
                            }
                          />
                        </label>
                      )}
                  <label>
                    Напомнить за столько минут
                    <input
                      type="number"
                      min="1"
                      max="525600"
                      value={d.before}
                      onChange={(e) => set({ before: e.target.value })}
                    />
                  </label>
                  <small>Время в зоне {d.zone}. Без времени — 09:00.</small>
                </details>
                {!!draft.rev && !d.done && (
                  <label className="block">
                    <input
                      type="checkbox"
                      checked={!!d.future}
                      onChange={() => set({ future: !d.future })}
                    />{" "}
                    Изменить и будущие повторения
                  </label>
                )}
                <select
                  aria-label="Приоритет"
                  value={d.priority}
                  onChange={(e) => set({ priority: e.target.value })}
                >
                  <option>Обычный</option>
                  <option>Высокий</option>
                </select>
                <textarea
                  maxLength={20000}
                  placeholder="Шаги, каждый с новой строки"
                  value={d.list}
                  onChange={(e) => set({ list: e.target.value, checked: [] })}
                />
                {d.list.split("\n").map(
                  (t, i) =>
                    t && (
                      <label key={i} className="block">
                        <input
                          type="checkbox"
                          checked={d.checked.includes(i)}
                          onChange={() =>
                            set({ checked: switchIn(d.checked, i) })
                          }
                        />{" "}
                        {t}
                      </label>
                    ),
                )}
              </>
            )}
            {draft.rev > 0 && (
              <small className="block">
                Автор · {name(draft.author)} ·{" "}
                {new Date(draft.created).toLocaleDateString("ru")}{" "}
                {d.done && " · Готово " + new Date(d.done).toLocaleString("ru")}
              </small>
            )}
            <button className="primary">Сохранить</button>
            <button type="button" onClick={() => edit(undefined)}>
              Отмена
            </button>
          </form>
        </dialog>
      )}
    </>
  );
}
