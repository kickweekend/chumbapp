import { Update, Extras } from "./Extras";
import { Board } from "./Board";
import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { db, env, useCloud } from "./store";
import "./style.css";
import { HeartHandshake, LogOut } from "lucide-react";
const refresh = () => window.dispatchEvent(new Event("sync-now"));
function Root() {
  const [uid, user] = useState<string>(),
    [reset, recover] = useState(false),
    [note, tell] = useState("");
  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((event, s) => {
      user(s?.user.id || "");
      if (event === "PASSWORD_RECOVERY") recover(true);
      if (event === "SIGNED_OUT") recover(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  if (!env.VITE_KEY || !env.VITE_URL)
    return <main>Подключите Supabase по инструкции README.md</main>;
  if (uid === undefined) return <main>Загрузка…</main>;
  if (uid && !reset) return <Home key={uid} uid={uid} />;
  return (
    <main className="login">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget),
            email = String(f.get("email")),
            password = String(f.get("password")),
            mode = (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
              "value",
            );
          tell("Подождите…");
          const { error } = await (reset
            ? db.auth.updateUser({ password })
            : mode === "new"
              ? db.auth.signUp({ email, password })
              : mode === "forgot"
                ? db.auth.resetPasswordForEmail(email, {
                    redirectTo: location.origin,
                  })
                : db.auth.signInWithPassword({ email, password }));
          tell(
            error
              ? "Проверьте почту, пароль и подключение. Попробуйте снова."
              : reset
                ? "Пароль изменён"
                : "Проверьте почту",
          );
          if (!error) recover(false);
        }}
      >
        <HeartHandshake size={48} />
        <h1>Вдвоём</h1>
        <p>Общие планы и маленькие дела</p>
        {!reset && (
          <input
            required
            type="email"
            name="email"
            placeholder="Электронная почта"
          />
        )}
        <input
          type="password"
          name="password"
          required
          minLength={6}
          placeholder={reset ? "Новый пароль" : "Пароль"}
        />
        <button className="primary">{reset ? "Сохранить" : "Войти"}</button>
        {!reset && (
          <>
            <button value="new">Регистрация</button>
            <button formNoValidate value="forgot">
              Забыли пароль?
            </button>
          </>
        )}
        <p role="status">{note}</p>
      </form>
    </main>
  );
}
export type Cloud = ReturnType<typeof useCloud>;
function Home({ uid }: { uid: string }) {
  const [page, go] = useState(
    new URLSearchParams(location.search).get("quick") === "shop" ? 2 : 0,
  );
  const c = useCloud(uid),
    me = c.people.find((x) => x.id === uid);
  const [selected, choose] = useState(sessionStorage.getItem(uid)),
    [codes, show] = useState<string[]>([]),
    [theme, setTheme] = useState(localStorage.theme || "Системная");
  const link = c.items.find(
    (x) => x.id === new URLSearchParams(location.search).get("item"),
  );
  const home =
    link?.home ||
    c.spaces.find((x) => x.id === selected)?.id ||
    c.spaces[0]?.id;
  const members = c.members.filter((x) => x.home === home),
    owner = members.some((x) => x.person === uid && x.role === "owner");
  async function load() {
    if (owner) {
      const { data } = await db
        .from("invites")
        .select()
        .eq("home", home)
        .gt("expires", new Date().toISOString());
      show(data?.map((x) => x.token) || []);
    }
  }
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.theme = theme;
  }, [theme]);
  useEffect(() => {
    show([]);
    void load();
  }, [home, owner]);
  function pick(id: string) {
    history.replaceState(null, "", "/");
    choose(id);
    sessionStorage.setItem(uid, id);
  }
  async function account(mode: string, args: Record<string, unknown> = {}) {
    if (
      ["leave", "remove", "transfer", "revoke"].includes(mode) &&
      !confirm("Подтвердите действие. Доступ изменится сразу.")
    )
      return;
    const { data, error } = await db.rpc("account", {
      mode,
      args: { home, ...args },
    });
    if (error)
      return alert(
        "Действие недоступно. Проверьте код, права и подключение. Перед выходом передайте владение.",
      );
    if (["create", "join"].includes(mode)) {
      go(0);
      pick(data);
    }
    if (["invite", "revoke"].includes(mode)) await load();
    refresh();
  }
  const profile = (
    <>
      <section>
        <h2>Профиль</h2>
        {me && (
          <form
            key={me.name}
            onSubmit={(e) => {
              e.preventDefault();
              void account(
                "save",
                Object.fromEntries(new FormData(e.currentTarget)),
              );
            }}
          >
            <input
              aria-label="Имя"
              required
              name="name"
              maxLength={40}
              defaultValue={me.name}
            />
            <div className="flex gap-2">
              <input
                aria-label="Аватар"
                name="avatar"
                maxLength={12}
                defaultValue={me.avatar}
              />
              <input
                type="color"
                aria-label="Цвет"
                name="color"
                defaultValue={me.color}
              />
              <button>Сохранить</button>
            </div>
          </form>
        )}
        <label>
          Тема
          <select value={theme} onChange={(e) => setTheme(e.target.value)}>
            {["Системная", "Светлая", "Тёмная"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <h2>Пространства</h2>
        {(["create", "join"] as const).map((m) => (
          <form
            key={m}
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void account(
                m,
                Object.fromEntries(new FormData(e.currentTarget)),
              );
              e.currentTarget.reset();
            }}
          >
            <input
              required
              maxLength={60}
              name={m === "join" ? "code" : "name"}
              placeholder={
                m === "join" ? "Код приглашения" : "Название пространства"
              }
            />
            <button>{m === "join" ? "Вступить" : "Создать"}</button>
          </form>
        ))}
        {home && (
          <>
            <h2>Участники</h2>
            {members.map((m) => {
              const p = c.people.find((x) => x.id === m.person);
              return (
                <details key={m.person}>
                  <summary>
                    {p?.avatar} {p?.name} ·{" "}
                    {m.role === "owner" ? "Владелец" : "Участник"}
                  </summary>
                  {owner && uid !== m.person && (
                    <>
                      <button
                        onClick={() =>
                          account("transfer", { target: m.person })
                        }
                      >
                        Передать владение
                      </button>
                      <button
                        onClick={() => account("remove", { target: m.person })}
                      >
                        Исключить
                      </button>
                    </>
                  )}
                </details>
              );
            })}
            {owner && (
              <>
                <button onClick={() => account("invite")}>
                  Пригласить на 24 часа
                </button>
                {codes.map((code) => (
                  <div key={code}>
                    <code>{code}</code>
                    <button onClick={() => navigator.clipboard.writeText(code)}>
                      Копировать
                    </button>
                    <button onClick={() => account("revoke", { target: code })}>
                      Отозвать
                    </button>
                  </div>
                ))}
              </>
            )}
            <button onClick={() => account("leave")}>
              Покинуть пространство
            </button>
          </>
        )}
        <button
          onClick={async () => {
            if (c.queue.length) return alert("Дождитесь синхронизации");
            if ("serviceWorker" in navigator) {
              const sub = await (
                await navigator.serviceWorker.getRegistration()
              )?.pushManager?.getSubscription();
              if (sub) {
                await db.from("devices").delete().eq("endpoint", sub.endpoint);
                await sub.unsubscribe();
              }
            }
            const { error } = await db.auth.signOut({ scope: "local" });
            if (!error) {
              await c.clear();
              sessionStorage.removeItem(uid);
            } else alert("Ошибка выхода");
          }}
        >
          <LogOut /> Выйти
        </button>
      </section>
      {home && <Extras {...{ uid, c, home }} />}
    </>
  );
  const bad = c.queue.find((o) => o.opid === c.conflict)?.row,
    server = c.items.find((x) => x.id === bad?.id);
  return (
    <main>
      <Update />
      <header>
        <b>Вдвоём</b>
        {home && (
          <select
            aria-label="Пространство"
            value={home}
            onChange={(e) => pick(e.target.value)}
          >
            {c.spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        <small>
          {c.status} {c.queue.length || ""}
        </small>
      </header>
      {bad && (
        <section>
          <h2>Изменения не приняты</h2>
          {!bad.home || c.spaces.some((x) => x.id === bad.home) ? (
            <>
              <p>На устройстве</p>
              <pre>
                {JSON.stringify(
                  c.rows.find((x) => x.id === bad.id)?.data,
                  null,
                  2,
                )}
              </pre>
              {server && (
                <>
                  <p>На сервере</p>
                  <pre>{JSON.stringify(server.data, null, 2)}</pre>
                  <button onClick={() => c.resolve(true)}>
                    Отправить мою версию
                  </button>
                </>
              )}
            </>
          ) : (
            <p>Нет доступа к пространству</p>
          )}
          <button
            onClick={() =>
              confirm("Удалить местные изменения этой записи?") &&
              c.resolve(false)
            }
          >
            Отказаться от правок
          </button>
        </section>
      )}
      {!me && c.status === "Загрузка…" ? (
        <section aria-label="Загрузка" className="skeleton" />
      ) : home && me ? (
        <Board key={home} {...{ home, c, uid, profile, page, go }} />
      ) : (
        profile
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Root />);
