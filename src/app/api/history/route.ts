import { requireUser } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, json } from "@/lib/http";
import type { Aspect } from "@/lib/types";

const MAX_IMAGE = 3 * 1024 * 1024;
const MAX_THUMB = 300 * 1024;
const ASPECTS: Aspect[] = ["9:16", "4:5", "1:1"];

async function requirePro(userId: string) {
  const admin = getSupabaseAdmin();
  const { data: plan } = await admin.rpc("effective_plan", { p_user_id: userId });
  return { admin, isPro: plan === "active_pro" };
}

/** Cloud history (Pro only): thumbnails only, via short-lived signed URLs to protect egress. */
export async function GET(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { admin, isPro } = await requirePro(auth.user.id);
  if (!isPro) return json({ cloud: false, items: [] });

  const url = new URL(req.url);
  const before = url.searchParams.get("before");
  let q = admin
    .from("generations")
    .select("id, mode, preset_id, thumb_path, sku_code, fabric, price, sizes, aspect, created_at")
    .eq("user_id", auth.user.id)
    .not("thumb_path", "is", null)
    .not("output_path", "like", "tmp/%")
    .order("created_at", { ascending: false })
    .limit(30);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) return errorJson(error.message, 500);

  const paths = (data ?? []).map((g) => g.thumb_path as string);
  const signed = paths.length
    ? (await admin.storage.from("catalog").createSignedUrls(paths, 3600)).data ?? []
    : [];
  const byPath = new Map(signed.map((s) => [s.path, s.signedUrl]));
  return json({
    cloud: true,
    items: (data ?? []).map((g) => ({ ...g, thumbUrl: byPath.get(g.thumb_path as string) ?? null })),
  });
}

/** Save a final export to cloud history. Server-enforced Pro gate. */
export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { admin, isPro } = await requirePro(auth.user.id);
  if (!isPro) return errorJson("Cloud history is a Pro feature.", 402);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorJson("Invalid upload.");
  }
  const image = form.get("image");
  const thumb = form.get("thumb");
  if (!(image instanceof Blob) || !(thumb instanceof Blob)) return errorJson("Image and thumbnail are required.");
  if (image.size > MAX_IMAGE || thumb.size > MAX_THUMB) return errorJson("Export is too large.");

  const str = (k: string, max = 60) => {
    const v = form.get(k);
    return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
  };
  const mode = str("mode") === "ai_tryon" ? "ai_tryon" : "studio";
  const aspect = ASPECTS.includes(str("aspect") as Aspect) ? str("aspect") : null;
  let sizes: string[] | null = null;
  try {
    const parsed = JSON.parse(String(form.get("sizes") ?? "[]"));
    if (Array.isArray(parsed)) sizes = parsed.map(String).slice(0, 8);
  } catch {
    sizes = null;
  }

  const id = crypto.randomUUID();
  const ext = image.type === "image/jpeg" ? "jpg" : "webp";
  const outputPath = `${auth.user.id}/exports/${id}.${ext}`;
  const thumbPath = `${auth.user.id}/thumbs/${id}.webp`;

  const [up1, up2] = await Promise.all([
    admin.storage.from("catalog").upload(outputPath, await image.arrayBuffer(), { contentType: image.type || "image/webp" }),
    admin.storage.from("catalog").upload(thumbPath, await thumb.arrayBuffer(), { contentType: thumb.type || "image/webp" }),
  ]);
  if (up1.error || up2.error) {
    await admin.storage.from("catalog").remove([outputPath, thumbPath]);
    return errorJson("Could not save to cloud history.", 500);
  }

  const { error } = await admin.from("generations").insert({
    id,
    user_id: auth.user.id,
    mode,
    preset_id: str("preset_id", 64),
    output_path: outputPath,
    thumb_path: thumbPath,
    sku_code: str("sku_code"),
    fabric: str("fabric"),
    price: str("price", 20),
    sizes,
    aspect,
  });
  if (error) {
    await admin.storage.from("catalog").remove([outputPath, thumbPath]);
    return errorJson("Could not save to cloud history.", 500);
  }
  return json({ ok: true, id });
}
