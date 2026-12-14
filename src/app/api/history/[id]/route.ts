import { requireUser } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, json } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

async function loadOwned(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { admin: null, row: null };
  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from("generations")
    .select("id, user_id, output_path, thumb_path")
    .eq("id", id)
    .maybeSingle();
  if (!data || data.user_id !== userId) return { admin, row: null };
  return { admin, row: data };
}

/** Signed URL for the full-size image (only fetched on tap). */
export async function GET(_req: Request, ctx: Ctx) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await ctx.params;
  const { admin, row } = await loadOwned(auth.user.id, id);
  if (!admin || !row?.output_path) return errorJson("Not found.", 404);
  const { data, error } = await admin.storage.from("catalog").createSignedUrl(row.output_path, 600, {
    download: `vastrai-${id.slice(0, 8)}.webp`,
  });
  if (error || !data) return errorJson("Could not open image.", 500);
  const { data: view } = await admin.storage.from("catalog").createSignedUrl(row.output_path, 600);
  return json({ url: view?.signedUrl ?? data.signedUrl, downloadUrl: data.signedUrl });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await ctx.params;
  const { admin, row } = await loadOwned(auth.user.id, id);
  if (!admin || !row) return errorJson("Not found.", 404);
  const paths = [row.output_path, row.thumb_path].filter((p): p is string => Boolean(p));
  if (paths.length) await admin.storage.from("catalog").remove(paths);
  await admin.from("generations").delete().eq("id", id);
  return json({ ok: true });
}
