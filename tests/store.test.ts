import { expect, it } from "vitest";
import { blank, day, merge } from "../src/store";
it("Дата не смещается при переводе в UTC", () =>
  expect(day(new Date(2028, 1, 29, 0, 1))).toBe("2028-02-29"));
it("Повторная доставка не дублирует запись", () => {
  const row = {
    id: "a",
    home: "x",
    data: blank(false, "", []),
    rev: 1,
    created: "",
    author: "u",
  };
  const op = { row: { ...row, rev: 2 }, opid: "x" };
  expect(merge([row], [op, op])).toEqual([op.row]);
});
