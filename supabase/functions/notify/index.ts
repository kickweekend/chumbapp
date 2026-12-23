import push from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";
const env = (k: string) => Deno.env.get(k)!;
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
Deno.serve(async (req) => {
  if (!env("CRON_TOKEN") || req.headers.get("x-token") !== env("CRON_TOKEN"))
    return new Response(null, { status: 403 });
  await db.rpc("schedule_alerts").throwOnError();
  if (!env("VAPID_PRIVATE")) return new Response("ok");
  push.setVapidDetails(
    env("VAPID_CONTACT"),
    env("VAPID_PUBLIC"),
    env("VAPID_PRIVATE"),
  );
  const { data } = await db.rpc("claim_push").throwOnError();
  for (const a of data) {
    const { data: p } = await db
      .from("prefs")
      .select()
      .eq("id", a.recipient)
      .maybeSingle()
      .throwOnError();
    const [start, end] = p?.quiet || [23, 8];
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        timeZone: p?.zone || "UTC",
      }).format(new Date()),
    );
    const silent =
      start > end ? hour >= start || hour < end : hour >= start && hour < end;
    let retry = false;
    if (!silent && !p?.muted?.includes(a.kind)) {
      const { data: list } = await db
        .from("devices")
        .select()
        .eq("owner", a.recipient)
        .throwOnError();
      for (const d of list)
        try {
          await push.sendNotification(
            d.subscription,
            JSON.stringify({ kind: a.kind, item: a.item, id: a.id }),
            { TTL: 1800, timeout: 5000 },
          );
        } catch (error) {
          if ([404, 410].includes((error as { statusCode: number }).statusCode))
            await db.from("devices").delete().eq("endpoint", d.endpoint);
          else retry = true;
        }
    }
    if (!retry) await db.from("alerts").update({ sent: true }).eq("id", a.id);
  }
  return new Response("ok");
});
