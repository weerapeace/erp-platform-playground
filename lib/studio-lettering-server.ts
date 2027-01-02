/** 🔤 ตัวหนังสือแต่งแบนเนอร์ — อ่านข้อมูลฝั่งเซิร์ฟเวอร์ · ใช้กับ /api/studio/letterings และ /api/studio/psd-jobs */
import type { SupabaseClient } from "@supabase/supabase-js";
import { attachTags } from "@/app/api/assets/shared";
import { r2PutObject } from "@/lib/r2";
import { STUDIO_TYPE_TAG } from "@/lib/creative-studio-type";
import { LETTERINGS_TABLE, LETTERING_R2_PREFIX, cleanJobLettering, isReady, letteringWords, pngSize, type JobLettering, type Lettering } from "@/lib/studio-lettering";
import { typeKey } from "@/lib/studio-type-art";
import { langT } from "@/lib/lang-server";

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : null);

export async function loadLetterings(admin: SupabaseClient, opts: { ids?: string[]; trash?: boolean }): Promise<Lettering[]> {
  let q = admin.from(LETTERINGS_TABLE).select("*");
  q = opts.ids ? q.in("id", opts.ids) : q.eq("is_active", !opts.trash);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(300);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[], who = [...new Set(rows.flatMap((r) => [r.created_by, r.checked_by]).filter((x): x is string => typeof x === "string"))], names = new Map<string, string>();
  if (who.length) for (const u of ((await admin.from("user_profiles").select("id, display_name, username").in("id", who)).data ?? []) as Row[]) names.set(String(u.id), str(u.display_name) || str(u.username) || "");
  return rows.map((r) => ({
    id: String(r.id), kind: r.kind === "ai" ? "ai" : "typed", line1: String(r.line1 ?? ""), line2: String(r.line2 ?? ""), style_key: str(r.style_key), color: str(r.color), decor: str(r.decor),
    r2_key: String(r.r2_key), width: Number(r.width) || 1, height: Number(r.height) || 1, prompt: str(r.prompt),
    asset_id: str(r.asset_id), checked_at: str(r.checked_at), checked_by_name: names.get(String(r.checked_by)) ?? null, created_by_name: names.get(String(r.created_by)) ?? null,
    created_at: String(r.created_at), updated_at: String(r.updated_at), deleted_at: str(r.deleted_at),
  }));
}

/** เก็บ PNG → ที่อยู่ไฟล์ + ขนาดจริง · error = ข้อความให้ผู้ใช้ */
export async function putLetteringPng(bytes: Uint8Array, t = langT("th")): Promise<{ key: string; w: number; h: number } | { error: string }> {
  const z = pngSize(bytes);
  if (!z) return { error: t("รูปตัวหนังสือต้องเป็นไฟล์ PNG", "The lettering image must be a PNG") };
  const key = `${LETTERING_R2_PREFIX}${crypto.randomUUID()}.png`;
  try { await r2PutObject(key, bytes, "image/png"); } catch { return { error: t("อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง", "Could not upload the image. Please try again") }; }
  return { key, ...z };
}

/** คำที่ตรวจแล้ว → คลังรูปกลาง แท็ก "Studio type" (เคยเข้าแล้ว = เปิดกลับ) */
export async function toLibrary(admin: SupabaseClient, x: Lettering, uid: string | null): Promise<string | null> {
  if (x.asset_id) { const { error } = await admin.from("assets").update({ status: "active", trashed_at: null }).eq("id", x.asset_id); return error ? null : x.asset_id; }
  const title = letteringWords(x);
  const { data, error } = await admin.from("assets").insert({ title, file_name: `${title}.png`, r2_key: x.r2_key, asset_type: "image", content_type: "image/png", ext: "png", width: x.width, height: x.height, status: "active", source: "upload", uploaded_by: uid, keywords: title }).select("id").single();
  if (error || !data) return null;
  const id = (data as { id: string }).id;
  await attachTags(admin, id, [STUDIO_TYPE_TAG]);
  return id;
}
/** เอาออกจากคลังรูป เฉพาะไฟล์ที่เกิดจากชิ้นนี้เอง */
export async function outOfLibrary(admin: SupabaseClient, x: Lettering): Promise<void> {
  if (x.asset_id) await admin.from("assets").update({ status: "trashed", trashed_at: new Date().toISOString() }).eq("id", x.asset_id).eq("r2_key", x.r2_key);
}

/** ตัวหนังสือแต่งที่มากับงาน Photoshop → สำเนาที่เก็บในงาน · had = ที่งานนี้ใช้อยู่เดิม (ชุดถูกลบ/แก้ไปแล้วก็ยังแก้งานต่อได้) */
export async function resolveJobLettering(admin: SupabaseClient, raw: unknown, had: JobLettering | null = null, t = langT("th")): Promise<{ ok: true; lettering: JobLettering | null } | { ok: false; error: string }> {
  const c = cleanJobLettering(raw);
  if (c === null) return { ok: true, lettering: null };
  if (!c) return { ok: false, error: t("ตำแหน่งตัวหนังสือไม่ถูกต้อง เลือกตัวหนังสือใหม่แล้วลองอีกครั้ง", "The lettering position is not valid. Pick the lettering again and retry") };
  const x = (await loadLetterings(admin, { ids: [c.id] }))[0];
  if (x && isReady(x)) return { ok: true, lettering: { ...c, key: x.r2_key, label: letteringWords(x), width: x.width, height: x.height, ...(x.kind === "typed" ? { type: typeKey(x) } : {}) } };
  if (had?.id === c.id) return { ok: true, lettering: { ...had, adjust: c.adjust, rect: c.rect } };
  return { ok: false, error: x && !x.deleted_at ? t("ตัวหนังสือนี้ยังไม่มีคนตรวจคำสะกด ตรวจก่อนแล้วค่อยใช้", "No one has checked the spelling of this lettering yet. Check it before using it") : t("ไม่พบตัวหนังสือที่เลือก เลือกใหม่จากคลัง", "The selected lettering was not found. Pick again from the library") };
}
