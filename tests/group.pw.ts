import { test, expect, type Page } from "@playwright/test";
test("Семья", async ({ browser }) => {
  async function join(i: number) {
    const p = await browser.newPage({
      viewport: i ? { width: 375, height: 812 } : { width: 1300, height: 850 },
    });
    p.on("pageerror", (e) => console.log(e.message));
    p.on("dialog", (d) => d.accept());
    await p.goto("/");
    await p
      .getByPlaceholder("Электронная почта")
      .fill(crypto.randomUUID() + "@example.org");
    await p.getByPlaceholder("Пароль").fill(crypto.randomUUID());
    await p.getByText("Регистрация").click();
    await expect(p.getByText("В сети")).toBeVisible();
    return p;
  }
  const [a, b, c] = await Promise.all([0, 1, 2].map(join));

  await a.getByPlaceholder("Название пространства").fill("Семья");
  await a.getByText("Создать", { exact: true }).click();
  await a.getByRole("button", { name: "Профиль" }).click();
  async function invite(p: Page) {
    await a.getByText("Пригласить на 24 часа").click();
    const code = await a.locator("code").first().innerText();
    await p.getByPlaceholder("Код приглашения").fill(code);
    await p.getByText("Вступить").click();
    await expect(p.getByLabel("Пространство")).toBeVisible();
    await a.reload();
    await a.getByRole("button", { name: "Профиль" }).click();
  }
  await invite(b);
  await expect(c.getByLabel("Пространство")).toHaveCount(0);
  await invite(c);
  await expect(
    a.locator("summary").filter({ hasText: /Владелец|Участник/ }),
  ).toHaveCount(3);
  await expect(b.getByText("Пригласить на 24 часа")).toHaveCount(0);
  await a.getByRole("button", { name: "Сегодня" }).click();
  await a.getByPlaceholder("Добавить задачу").fill("Посуда");
  await a.getByPlaceholder("Добавить задачу").press("Enter");
  await b.getByLabel("Отметить Посуда").click({ timeout: 8000 });
  await a.getByText("Готово", { exact: true }).click();
  await expect(a.getByText("Посуда", { exact: true })).toBeVisible();
  await c.screenshot({ path: "/tmp/pair.png" });
  await b.getByLabel("Подробнее").click();
  await b.getByPlaceholder("Название", { exact: true }).fill("Полив");
  await b.getByText("Повтор и напоминание").click();
  await b.getByRole("combobox", { name: "Повтор" }).selectOption("Дни");
  await b.getByText("Сохранить").click();
  await c.getByLabel("Отметить Полив").click({ timeout: 7000 });
  await expect(b.getByText("Ближайшее")).toBeVisible();
  await b.getByText("Календарь").click();
  await expect(b.getByLabel("Назад")).toBeVisible();
  await b.getByText("Покупки").click();
  await b.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await b.context().setOffline(true);
  await b.getByPlaceholder("Добавить покупку").fill("Молоко");
  await b.getByPlaceholder("Добавить покупку").press("Enter");
  await expect(b.getByLabel("Отметить Молоко")).toBeVisible();
  await b.reload();
  await b.getByText("Покупки").click({ timeout: 6000 });
  await expect(b.getByLabel("Отметить Молоко")).toBeVisible();
  await b.context().setOffline(false);
  await c.getByText("Покупки").click();
  await expect(c.getByLabel("Отметить Молоко")).toHaveCount(1);
  for (const p of [b, c])
    await p.locator("article strong").filter({ hasText: "Молоко" }).click();
  await c.getByPlaceholder("Название", { exact: true }).fill("Кефир");
  await c.getByText("Сохранить").click();
  await expect(b.locator("article strong")).toContainText("Кефир");
  await b.getByPlaceholder("Название", { exact: true }).fill("Сливки");
  await b.getByText("Сохранить").click();
  await expect(b.getByText("Изменения не приняты")).toBeVisible();
  await b.getByText("Отказаться от правок").click();
  await expect(b.locator("article strong")).toContainText("Кефир");
  await a.getByText("Профиль", { exact: true }).first().click();
  await a.getByPlaceholder("Название пространства").fill("Дача");
  await a.getByText("Создать", { exact: true }).click();
  await expect(
    a.getByLabel("Пространство").locator("option:checked"),
  ).toHaveText("Дача");
  await a.getByText("Покупки").click();
  await expect(a.locator("article")).toHaveCount(0);
  await a.getByLabel("Пространство").selectOption({ label: "Семья" });
  await expect(a.locator("article strong")).toContainText("Кефир");
  await a.screenshot({ path: "/tmp/pair-desktop.png" });
  await a.getByText("Профиль", { exact: true }).first().click();
  await a.getByText("Выйти", { exact: true }).click();
  await expect(a.getByText("Войти")).toBeVisible();
  expect(
    await a.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const r = indexedDB.open("keyval-store");
        r.onsuccess = () => resolve(r.result);
      });
      return new Promise<number>((resolve) => {
        const r = db.transaction("keyval").objectStore("keyval").count();
        r.onsuccess = () => resolve(r.result);
      });
    }),
  ).toBe(0);
});
