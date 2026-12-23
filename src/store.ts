import { createClient } from "@supabase/supabase-js";
import { get, update, del } from "idb-keyval";
import { useEffect, useState } from "react";
export const env = import.meta.env;
export const db = createClient(
  env.VITE_URL || "http://127.0.0.1:54321",
  env.VITE_KEY || "unset",
);
export const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
export function day(d = new Date()) {
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export function blank(shop: boolean, date: string, who: string[]) {
  return {
    future: false,
    assignment: "all",
    each: false,
    marks: [] as string[],
    toggle: false,
    title: "",
    shop,
    date,
    time: "",
    who,
    zone,
    description: "",
    category: "",
    priority: "Обычный",
    before: "",
    repeat: "",
    step: 1,
    anchor: 1,
    days: [] as string[],
    list: "",
    checked: [] as number[],
    quantity: "",
    done: null as string | null,
    removed: null as string | null,
  };
}
export type Item = {
  id: string;
  home: string | null;
  author: string;
  created: string;
  rev: number;
  data: ReturnType<typeof blank>;
};
type Op = { opid: string; row: Item };
type Person = {
  id: string;
  name: string;
  color: string;
  avatar: string;
  home: string | null;
};
type State = {
  spaces: { id: string; name: string }[];
  members: { person: string; home: string; role: string }[];
  people: Person[];
  items: Item[];
  queue: Op[];
  alerts: { id: number; item: string; kind: string }[];
  prefs: { muted: string[]; quiet: number[] };
};
const empty: State = {
  spaces: [],
  members: [],
  people: [],
  items: [],
  queue: [],
  alerts: [],
  prefs: { muted: [], quiet: [23, 8] },
};
export function merge(rows: Item[], queue: Op[]) {
  const m = new Map(rows.map((r) => [r.id, r]));
  for (const o of queue) {
    const row = o.row;
    m.set(
      row.id,
      row.data.toggle || row.data.future
        ? { ...row, data: { ...row.data, toggle: false, future: false } }
        : row,
    );
  }
  return Array.from(m.values());
}
export function useCloud(uid: string) {
  const [state, set] = useState(empty),
    [status, msg] = useState("Загрузка…"),
    [conflict, block] = useState("");
  const change = async (fn: (s: State) => State) => {
    try {
      await update<State>(uid, (s) => fn(s || empty));
      set((await get(uid)) ?? empty);
      window.dispatchEvent(new Event("sync-now"));
      return true;
    } catch {
      alert("Не удалось сохранить на устройстве. Проверьте свободное место.");
      return false;
    }
  };
  useEffect(() => {
    let live = true,
      busy = false,
      again = false,
      initialized = false;
    async function sync() {
      if (!live) return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        const s: State = (await get(uid)) || empty;
        if (!live) return;
        set(s);
        if (!navigator.onLine) throw Error();
        if (!initialized) {
          await db.rpc("account", { mode: "init" }).throwOnError();
          initialized = true;
        }
        let failed = "";
        const blocked = new Set<string>();
        for (const { row, opid } of s.queue) {
          if (!live) return;
          if (blocked.has(row.id)) continue;
          const { data, error } = await db.rpc("apply_item", {
            opid,
            keyid: row.id,
            version: row.rev - 1,
            space: row.home,
            body: row.data,
          });

          if (error && (!error.code || error.code.startsWith("PGRST")))
            throw error;
          if (!data) {
            failed ||= opid;
            blocked.add(row.id);
            continue;
          }
          if (!live) return;
          await update<State>(uid, (x) => ({
            ...x!,
            items: merge(x!.items, [{ row, opid }]),
            queue: x!.queue.filter((a) => a.opid !== opid),
          }));
        }
        async function read<T>(table: string) {
          const all: T[] = [];
          for (;;) {
            const { data } = await db
              .from(table)
              .select()
              .order("id")
              .range(all.length, all.length + 499)
              .throwOnError();
            all.push(...(data as T[]));
            if (data.length < 500) return all;
          }
        }
        const [items, people, alerts, spaces, members, prefs] =
          await Promise.all([
            read<Item>("items"),
            read<Person>("people"),
            read<State["alerts"][number]>("alerts"),
            read<State["spaces"][number]>("workspaces"),
            read<State["members"][number]>("workspace_members"),
            read<State["prefs"]>("prefs"),
          ]);
        if (!live) return;
        await update<State>(uid, (x) => ({
          items,
          people,
          alerts,
          spaces,
          members,
          prefs: prefs[0] || empty.prefs,
          queue: x?.queue || [],
        }));
        set((await get(uid)) ?? empty);
        block(failed);
        msg(failed ? "Конфликт" : "В сети");
      } catch {
        msg(navigator.onLine ? "Связь прервана · повторяем" : "Без сети");
      } finally {
        busy = false;
        if (again) {
          again = false;
          void sync();
        }
      }
    }
    const ch = db.channel("space-" + uid);
    for (const table of [
      "items",
      "workspace_members",
      "people",
      "alerts",
      "prefs",
    ])
      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => void sync(),
      );
    ch.subscribe((x) => {
      if (x === "SUBSCRIBED") void sync();
    });
    const events = ["focus", "online", "offline", "sync-now", "pageshow"];
    events.forEach((e) => window.addEventListener(e, sync));
    const timer = setInterval(sync, 30000);
    void sync();
    return () => {
      live = false;
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, sync));
      void db.removeChannel(ch);
    };
  }, [uid]);
  return {
    ...state,
    rows: merge(state.items, state.queue),
    status,
    conflict,
    save: (...rows: Item[]) =>
      change((s) => ({
        ...s,
        queue: s.queue.concat(
          rows.map((row) => ({
            opid: crypto.randomUUID(),
            row: { ...row, rev: row.rev + 1 },
          })),
        ),
      })),
    resolve: (overwrite: boolean) =>
      change((s) => {
        const a = s.queue.find((x) => x.opid === conflict);
        if (!a) return s;
        const id = a.row.id,
          server = s.items.find((r) => r.id === id);
        if (server?.rev !== state.items.find((x) => x.id === id)?.rev) return s;
        const queue = s.queue.filter((o) => o.row.id !== id);
        if (overwrite && server)
          queue.push({
            opid: crypto.randomUUID(),
            row: {
              ...server,
              data: s.queue.filter((o) => o.row.id === id).at(-1)!.row.data,
              rev: server.rev + 1,
            },
          });
        return { ...s, queue };
      }),
    clear: () => del(uid),
  };
}
