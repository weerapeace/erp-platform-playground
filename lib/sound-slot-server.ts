/**
 * 🔊 ช่องเสียงฝั่งเซิร์ฟเวอร์ (ของกลาง sound-slot) — อ่านรายการ · อ่านไฟล์ · บันทึก (อัป/อัด/ความดัง/คืนค่าเดิม/ย้อนเสียงก่อนหน้า)
 *   ตารางที่ใช้ต้องมีคอลัมน์เดียวกัน: key (pk) · volume · audio_data · audio_name · duration_ms
 *     · prev_audio_data · prev_audio_name · prev_duration_ms · updated_by · updated_by_name · updated_at
 *   ใช้ที่: /api/packing/sounds (packing_sounds · 2 วิ) · /api/tv/sounds (erp_tv_sounds · 5 วิ)
 *   ประวัติ: ไม่เก็บตัวไฟล์ เก็บแค่ชื่อไฟล์ + ความดัง (auditDiff)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { auditDiff, writeAudit } from "@/lib/audit";
import { clampVolume, isValidSoundData } from "@/lib/packing-sound";
import type { SoundSlotMeta } from "@/lib/sound-slot";

type Admin = SupabaseClient;
type Row = {
  key: string; volume: number; audio_data: string | null; audio_name: string | null; duration_ms: number | null;
  prev_audio_data: string | null; prev_audio_name: string | null; prev_duration_ms: number | null; updated_at: string; updated_by_name: string | null;
};
const META = "key, volume, audio_name, duration_ms, prev_audio_name, updated_at, updated_by_name, has_audio:audio_data, has_prev:prev_audio_data";
const fileLabel = (name: string | null, has: boolean) => (has ? name || "ไฟล์เสียง" : "เสียงเดิม");

/** รายการช่องเสียง (ไม่ส่งตัวไฟล์ — ส่งแค่ true/false) */
export async function listSoundSlots(admin: Admin, table: string): Promise<SoundSlotMeta[] | null> {
  const { data, error } = await admin.from(table).select(META);
  if (error) return null;
  return ((data ?? []) as unknown as (Omit<Row, "audio_data" | "prev_audio_data"> & { has_audio: string | null; has_prev: string | null })[]).map((r) => ({
    key: r.key, volume: Number(r.volume), audio_name: r.audio_name, duration_ms: r.duration_ms, has_audio: !!r.has_audio,
    has_prev: !!r.has_prev, prev_audio_name: r.prev_audio_name, updated_at: r.updated_at, updated_by_name: r.updated_by_name,
  }));
}

/** ไฟล์เสียงของช่องเดียว (data URL · เครื่องเก็บแคชตาม updated_at) */
export async function getSoundAudio(admin: Admin, table: string, key: string): Promise<{ audio: string | null; updated_at: string | null } | null> {
  const { data, error } = await admin.from(table).select("key, audio_data, updated_at").eq("key", key).maybeSingle();
  if (error) return null;
  const r = data as { audio_data: string | null; updated_at: string } | null;
  return { audio: r?.audio_data ?? null, updated_at: r?.updated_at ?? null };
}

export type PutSoundOpts = {
  table: string; key: string; body: Record<string, unknown>; maxSec: number;
  actor: { id: string | null; name: string | null };
  audit: { action: string; entityType: string; label?: string };
  t: (th: string, en: string) => string;
};

/** บันทึก 1 ช่อง — คืน { error, status } หรือ { ok, unchanged? }
 *  audio = null → คืนเสียงเดิม · ไฟล์ก่อนหน้าเก็บใน prev_* · restore_prev = สลับกับเสียงปัจจุบัน (กดซ้ำ = กลับมาเหมือนเดิม) */
export async function putSoundSlot(admin: Admin, o: PutSoundOpts): Promise<{ ok: true; unchanged?: boolean } | { error: string; status: number }> {
  const { table, key, body, t } = o;
  const { data: cur } = await admin.from(table).select("*").eq("key", key).maybeSingle();
  const old = (cur as Row | null) ?? { key, volume: 1, audio_data: null, audio_name: null, duration_ms: null, prev_audio_data: null, prev_audio_name: null, prev_duration_ms: null, updated_at: "", updated_by_name: null };
  const next: Omit<Row, "updated_at" | "updated_by_name"> = { ...old };

  if (body.volume !== undefined) next.volume = clampVolume(body.volume);
  if (body.restore_prev === true) {
    if (!old.prev_audio_data && !old.audio_data) return { error: t("ไม่มีเสียงก่อนหน้าให้ย้อน", "No previous sound to restore"), status: 400 };
    Object.assign(next, { audio_data: old.prev_audio_data, audio_name: old.prev_audio_name, duration_ms: old.prev_duration_ms, prev_audio_data: old.audio_data, prev_audio_name: old.audio_name, prev_duration_ms: old.duration_ms });
  } else if (body.audio !== undefined) {
    if (body.audio !== null && !isValidSoundData(body.audio)) return { error: t("ไฟล์เสียงไม่ถูกต้องหรือใหญ่เกิน — ลองเลือกใหม่", "Sound file is invalid or too large — pick another"), status: 400 };
    const dur = Math.round(Number(body.duration_ms) || 0);
    if (dur > o.maxSec * 1000 + 50) return { error: t(`เสียงยาวเกิน ${o.maxSec} วิ`, `Sound is longer than ${o.maxSec} s`), status: 400 };
    // เก็บเสียงเดิม (รวมถึง "เสียงเดิมของระบบ" = null) ไว้ชั้นก่อนหน้า → restore_prev = ย้อนการเปลี่ยนครั้งล่าสุดได้พอดี
    if ((body.audio ?? null) !== old.audio_data) Object.assign(next, { prev_audio_data: old.audio_data, prev_audio_name: old.audio_name, prev_duration_ms: old.duration_ms });
    Object.assign(next, body.audio === null
      ? { audio_data: null, audio_name: null, duration_ms: null }
      : { audio_data: body.audio, audio_name: String(body.audio_name ?? "ไฟล์เสียง").slice(0, 120), duration_ms: dur || null });
  }

  const changes = auditDiff(
    { volume: old.volume, sound: fileLabel(old.audio_name, !!old.audio_data) },
    { volume: next.volume, sound: fileLabel(next.audio_name, !!next.audio_data) },
  );
  const audioChanged = next.audio_data !== old.audio_data;
  if (!changes.length && !audioChanged) return { ok: true, unchanged: true };

  const { error } = await admin.from(table).upsert({ ...next, key, updated_by: o.actor.id, updated_by_name: o.actor.name, updated_at: new Date().toISOString() });
  if (error) return { error: t("บันทึกเสียงไม่สำเร็จ", "Couldn't save the sound"), status: 500 };
  await writeAudit(admin, {
    action: o.audit.action, entityType: o.audit.entityType, entityId: key, actorId: o.actor.id, actorName: o.actor.name,
    metadata: {
      ...(o.audit.label ? { label: o.audit.label } : {}),
      changes: changes.length ? changes : [{ field: "sound", old: fileLabel(old.audio_name, !!old.audio_data), new: `${fileLabel(next.audio_name, !!next.audio_data)} (ไฟล์ใหม่)` }],
      restore_prev: body.restore_prev === true || undefined,
    },
  });
  return { ok: true };
}
