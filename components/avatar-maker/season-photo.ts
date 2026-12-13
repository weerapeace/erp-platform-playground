"use client";
/**
 * รูปโปรไฟล์ชุดเทศกาล (ข้อเสนอ 5 · เจ้าของเลือก 2026-12-13)
 *   คนที่ใช้ตัวละครเป็นรูปโปรไฟล์ → ช่วงเทศกาล วาดรูปครึ่งตัวชุดเทศกาลแล้วใส่แทนชั่วคราว · หมดเทศกาล = คืนรูปเดิม (API + ตัวตั้งเวลา /api/cron/avatar-season)
 *   วาดในเบราว์เซอร์ (render.ts) เพราะเซิร์ฟเวอร์วาดรูปตัวละครไม่ได้ · โหลดตัววาดเฉพาะตอนต้องทำรูปจริง
 */
import { apiFetch } from "@/lib/api";
import { normalizeAvatar, rowToExtra, type AvatarPartRow } from "@/lib/avatar-parts";
import { applySeason, normalizeSeasonRow, seasonSig, type ActiveSeason, type SeasonPick } from "@/lib/avatar-seasons";

export type SeasonPhotoCheck = {
  need: boolean; restored: boolean; url: string | null; uses_chibi: boolean;
  cfg?: unknown; person_key?: string; active?: ActiveSeason; pick?: SeasonPick | null;
};

export async function checkSeasonPhoto(): Promise<SeasonPhotoCheck | null> {
  const r = await apiFetch("/api/avatar-parts/seasons?photo=1");
  const j = await r.json().catch(() => ({}));
  return r.ok && !j.error ? (j.data as SeasonPhotoCheck) : null;
}

/** เช็ก + ทำรูปเทศกาลถ้าต้อง · คืน url ใหม่ (เปลี่ยน) หรือ undefined (ไม่เปลี่ยน) */
export async function syncSeasonPhoto(pre?: SeasonPhotoCheck | null): Promise<string | null | undefined> {
  const c = pre ?? await checkSeasonPhoto();
  if (!c) return undefined;
  if (!c.need || !c.active || !c.person_key) return c.restored ? c.url : undefined;
  const pr = await apiFetch("/api/avatar-parts");
  const pj = await pr.json().catch(() => ({}));
  if (!pr.ok || pj.error) return c.restored ? c.url : undefined;
  const extra = ((pj.data ?? []) as AvatarPartRow[]).filter((r) => r.status === "approved").map(rowToExtra);
  const active: ActiveSeason = { season: normalizeSeasonRow(c.active.season as unknown as Record<string, unknown>), window: c.active.window };
  const look = applySeason(normalizeAvatar(c.cfg, extra), active, { personKey: c.person_key, extra, pick: c.pick ?? null });
  const { avatarProfileBlob } = await import("./render");
  const blob = await avatarProfileBlob(look, 512, extra);
  const fd = new FormData();
  fd.append("file", new File([blob], "avatar-season.png", { type: "image/png" }));
  fd.append("folder", "avatars");
  const up = await apiFetch("/api/admin/upload", { method: "POST", body: fd });
  const uj = await up.json().catch(() => ({}));
  if (uj.error || !uj.r2_key) return c.restored ? c.url : undefined;
  const sw = await apiFetch("/api/avatar-parts/seasons", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "photo_swap", key: uj.r2_key, sig: seasonSig(look) }) });
  return sw.ok ? (uj.r2_key as string) : c.restored ? c.url : undefined;
}
