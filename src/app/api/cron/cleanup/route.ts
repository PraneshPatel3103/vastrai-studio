import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, json } from "@/lib/http";
import { serverEnv } from "@/lib/env";
import { timingSafeEqual } from "@/lib/crypto";

/**
 * Called hourly by pg_cron (via pg_net) with x-cron-secret.
 * Supabase blocks direct SQL deletes on storage.objects, so storage files are
 * removed through the Storage API here, then cleanup_finalize() deletes rows.
 */
export async function POST(req: Request) {
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (!secret || !timingSafeEqual(secret, serverEnv.cronSecret())) return errorJson("Forbidden", 403);

  const admin = getSupabaseAdmin();
  const { data: candidates, error } = await admin.rpc("cleanup_candidates");
  if (error) return errorJson(error.message, 500);

  const byBucket = new Map<string, string[]>();
  for (const c of (candidates ?? []) as { bucket: string; path: string }[]) {
    const list = byBucket.get(c.bucket) ?? [];
    list.push(c.path);
    byBucket.set(c.bucket, list);
  }

  let removed = 0;
  for (const [bucket, paths] of byBucket) {
    for (let i = 0; i < paths.length; i += 100) {
      const batch = paths.slice(i, i + 100);
      const { data } = await admin.storage.from(bucket).remove(batch);
      removed += data?.length ?? 0;
    }
  }

  const { data: finalize, error: finErr } = await admin.rpc("cleanup_finalize");
  if (finErr) return errorJson(finErr.message, 500);
  return json({ ok: true, storageRemoved: removed, rows: finalize });
}
