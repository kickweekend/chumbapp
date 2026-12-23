import { useState, useEffect } from "react";
import { db, env, zone } from "./store";
import type { Cloud } from "./main";
export function Update() {
  const [next, set] = useState<ServiceWorker>();
  useEffect(() => {
    if (import.meta.env.PROD && "serviceWorker" in navigator)
      navigator.serviceWorker
        .register("/sw.js")
        .then((r) => {
          if (r.waiting) set(r.waiting);
          r.onupdatefound = () => {
            const w = r.installing;
            if (w)
              w.onstatechange = () => {
                if (
                  w.state === "installed" &&
                  navigator.serviceWorker.controller
                )
                  set(w);
              };
          };
        })
        .catch(() => console.warn("Офлайн-загрузка недоступна"));
  }, []);
  return (
    next && (
      <button
        onClick={() => {
          if (
            confirm(
              "Обновить страницу? Сохраните открытые формы. Очередь останется на устройстве.",
            )
          ) {
            navigator.serviceWorker.addEventListener(
              "controllerchange",
              () => location.reload(),
              { once: true },
            );
            next.postMessage("activate");
          }
        }}
      >
        Доступна новая версия
      </button>
    )
  );
}
export function Extras({
  uid,
  c,
  home,
}: {
  uid: string;
  c: Cloud;
  home: string;
}) {
  const { muted, quiet } = c.prefs;
  async function prefs(m: string[], q: number[]) {
    const { error } = await db
      .from("prefs")
      .upsert({ id: uid, muted: m, quiet: q, zone });
    if (error) alert("Не удалось сохранить настройки");
    window.dispatchEvent(new Event("sync-now"));
  }
  async function push() {
    try {
      if ((await Notification.requestPermission()) !== "granted") throw Error();
      const r = await navigator.serviceWorker.ready;
      const sub =
        (await r.pushManager.getSubscription()) ||
        (await r.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: env.VITE_VAPID,
        }));
      await db
        .from("devices")
        .upsert({
          endpoint: sub.endpoint,
          subscription: sub.toJSON(),
          owner: uid,
        })
        .throwOnError();
      await prefs(muted, quiet);
      alert("Устройство подключено");
    } catch {
      alert("Push недоступны. Уведомления остаются в приложении.");
    }
  }
  return (
    <section>
      <details>
        <summary>Уведомления</summary>
        {["Назначено", "Выполнено", "Изменено", "Скоро", "Срок"].map((t) => (
          <label className="block" key={t}>
            <input
              type="checkbox"
              checked={!muted.includes(t)}
              onChange={() =>
                prefs(
                  muted.includes(t)
                    ? muted.filter((x) => x !== t)
                    : [...muted, t],
                  quiet,
                )
              }
            />{" "}
            {t}
          </label>
        ))}
        <p>Тихие часы для push</p>
        <div className="flex gap-2">
          {["С", "До"].map((l, i) => (
            <label key={l}>
              {l}
              <select
                value={quiet[i]}
                onChange={(e) =>
                  prefs(
                    muted,
                    quiet.map((x, j) => (i === j ? +e.target.value : x)),
                  )
                }
              >
                {Array.from({ length: 24 }, (_, j) => (
                  <option key={j}>{j}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {env.VITE_VAPID &&
        import.meta.env.PROD &&
        "PushManager" in window &&
        "serviceWorker" in navigator ? (
          <button onClick={push}>Включить push</button>
        ) : (
          <p>
            Доступны уведомления внутри приложения. На iPhone добавьте сайт на
            экран «Домой» через меню «Поделиться» и откройте с иконки.
          </p>
        )}
      </details>
      <details>
        <summary>Резервная копия</summary>
        <p>
          Задачи и покупки этого пространства и личные дела. Сначала дождитесь
          синхронизации. Общие записи восстанавливает владелец.
        </p>
        <button
          disabled={!!c.queue.length}
          onClick={async () => {
            const { data, error } = await db.rpc("backup", { space: home });
            if (error) return alert("Нет связи с сервером");
            const a = document.createElement("a");
            a.href = URL.createObjectURL(
              new Blob([JSON.stringify(data)], { type: "application/json" }),
            );
            a.download = "Вдвоём.json";
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 5000);
          }}
        >
          Скачать JSON
        </button>
        <label className="block">
          Восстановить из файла
          <input
            type="file"
            accept=".json"
            disabled={!!c.queue.length}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (
                !file ||
                !confirm(
                  "Вернуть удалённые записи? Действующие записи останутся без изменений.",
                )
              )
                return;
              try {
                const doc = JSON.parse(await file.text());
                if (doc.space !== home) throw Error();
                const { data } = await db
                  .rpc("restore_backup", { doc })
                  .throwOnError();
                alert("Восстановлено записей — " + data);
                window.dispatchEvent(new Event("sync-now"));
              } catch {
                alert("Проверьте формат, пространство, права и подключение");
              }
            }}
          />
        </label>
      </details>
    </section>
  );
}
