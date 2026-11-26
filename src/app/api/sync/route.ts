import { runSync } from "@/lib/sync";

export const dynamic = "force-dynamic";

/** Trigger a data refresh, e.g. from a cron job: POST /api/sync with header "x-sync-secret" */
export async function POST(req: Request) {
  const secret = process.env.SYNC_SECRET;
  if (!secret || req.headers.get("x-sync-secret") !== secret) return new Response("Forbidden", { status: 403 });
  const log: string[] = [];
  await runSync((s) => log.push(s));
  return Response.json({ ok: true, log });
}
