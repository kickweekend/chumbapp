import { execFileSync } from "node:child_process";
import { writeFileSync, existsSync } from "node:fs";
if (existsSync(".env.local")) console.log("Оставлен существующий .env.local");
else {
  const out = execFileSync("supabase", ["status", "-o", "env"], {
    encoding: "utf8",
  });
  const key = out.match(/(?:ANON_KEY|PUBLISHABLE_KEY)="?([^"\s]+)/)?.[1];
  if (!key) throw Error("В выводе Supabase отсутствует публичный ключ");
  writeFileSync(
    ".env.local",
    "VITE_URL=http://127.0.0.1:54321\nVITE_KEY=" + key + "\n",
    { flag: "wx", mode: 0o600 },
  );
}
