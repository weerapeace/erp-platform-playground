"use client";

/**
 * การ์ด "ตัวละครของฉัน" ในหน้าโปรไฟล์ (ใช้ AvatarMaker กลาง)
 * บันทึกลง user_profiles.avatar_config · ติ๊ก "ใช้เป็นรูปโปรไฟล์" = เรนเดอร์ครึ่งตัวเป็น PNG อัปโหลด แล้วตั้งเป็น avatar_url
 * จำรูปเดิมไว้ (prev_photo) → กด "กลับไปใช้รูปเดิม" ได้
 * ตัวละคร 3D เป็นรูปโปรไฟล์: Doll3dFrame + /api/avatar-3d/photo (user_profiles.avatar_3d) — การ์ดนี้โชว์รูปที่เก็บไว้และปุ่มกลับ
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { AVATAR_DEFAULT, applyAvatarMood, avatarForPerson, normalizeAvatar, readAvatarMood, type AvatarConfig, type AvatarMoodState } from "@/lib/avatar-parts";
import { LoadingState } from "@/components/state-views";
import { AvatarMoodPicker, ChibiMoodFrame } from "./mood";
import Link from "next/link";
import { AvatarMotion } from "./motion";
import { AvatarMaker, AvatarView, avatarProfileBlob, avatarStageStyle } from "./index";
import { useAvatarParts } from "./use-parts";
import { useMyDeptLook } from "./dept-looks";
import { SeasonOutfitBanner } from "./season-banner";
import { useSeasonLook } from "./use-season";
import { useToast } from "@/components/toast";
import { pic3dOf, type Avatar3dPhoto } from "@/lib/avatar3d-pic";
import { setDollPhoto, type DollPhotoResult } from "./doll3d-photo";

type Stored = AvatarConfig & { use_as_photo?: boolean; prev_photo?: string | null };

export function AvatarProfileCard({ userId, displayName, currentPhoto, onPhotoChanged, startOpen = false }: {
  userId: string;
  displayName: string;
  /** avatar_url ตอนนี้ (r2 key หรือ http) */
  currentPhoto: string | null;
  /** หลังตั้ง/คืนรูปโปรไฟล์ (ให้หน้าโปรไฟล์อัปเดตรูปวงกลม) */
  onPhotoChanged: (v: string | null) => void;
  /** เปิดตัวแต่ง 3D ให้เลย (หน้า /misc/avatar) */
  startOpen?: boolean;
}) {
  const t = useT();
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<Stored | null>(null);
  const [cfg, setCfg] = useState<AvatarConfig>(AVATAR_DEFAULT);
  const [open, setOpen] = useState(startOpen);
  /** กำลังดูแท็บ 3D (บันทึกเอง) → ซ่อนปุ่มบันทึกตัว 2D กันกดผิดแล้วรูปโปรไฟล์เปลี่ยน */
  const [view3D, setView3D] = useState(startOpen);
  const [asPhoto, setAsPhoto] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  /** ใช้ตัวละคร 3D เป็นรูปโปรไฟล์อยู่ (เปลี่ยนรูปจากที่อื่น = ไม่นับ) */
  const [photo3D, setPhoto3D] = useState<Avatar3dPhoto | null>(null);
  const [start3D, setStart3D] = useState(startOpen);
  const active3D = photo3D && photo3D.photo_key === currentPhoto ? photo3D : null;
  const toast = useToast();
  const [mood, setMood] = useState<AvatarMoodState | null>(null);
  const [moodOpen, setMoodOpen] = useState(false);
  const { extra, loading: partsLoading } = useAvatarParts();
  const { look: deptLook, gender: empGender, loading: deptLoading } = useMyDeptLook(extra, !partsLoading);
  // ยังไม่เคยแต่ง → ตัวละครแรก = หน้าสุ่มคงที่ตามคน + ชุดแผนก + เพศตามประวัติพนักงาน
  const starter = avatarForPerson({ look: deptLook, gender: empGender, seed: userId, extra });
  // ช่วงเทศกาล = โชว์ชุดเทศกาลทับ (ตัวแต่งยังแก้ชุดปกติ · ไม่บันทึกทับ)
  const { look: seasonCfg, season } = useSeasonLook(cfg, extra);
  /** ทำ/คืนรูปโปรไฟล์ชุดเทศกาล (ใช้ตัวละครเป็นรูปโปรไฟล์ + มีเทศกาล) */
  const syncSeasonPhoto = () => void import("./season-photo").then((m) => m.syncSeasonPhoto()).then((url) => { if (url !== undefined) onPhotoChanged(url); }).catch(() => {});

  useEffect(() => {
    if (partsLoading || deptLoading) return;
    let live = true;
    void supabaseBrowser.from("user_profiles").select("avatar_config, avatar_mood").eq("id", userId).maybeSingle().then(({ data }) => {
      if (!live) return;
      const raw = (data as { avatar_config?: Stored | null } | null)?.avatar_config ?? null;
      setMood(readAvatarMood((data as { avatar_mood?: unknown } | null)?.avatar_mood));
      if (raw) { setSaved(raw); setCfg(normalizeAvatar(raw, extra)); setAsPhoto(raw.use_as_photo !== false); }
      else setCfg(starter);
      setLoaded(true);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, partsLoading, deptLoading]);

  useEffect(() => {
    let live = true;
    void apiFetch("/api/avatar-3d?photo=1").then((r) => r.json()).then((j: { data?: { photo?: Avatar3dPhoto | null } | null }) => { if (live) setPhoto3D(j.data?.photo ?? null); }).catch(() => {});
    return () => { live = false; };
  }, [userId]);
  /** รูปโปรไฟล์ 3D เปลี่ยน (ใช้/ถ่ายใหม่/กลับรูปเดิม) → การ์ดและวงกลมในหน้าโปรไฟล์เปลี่ยนตาม */
  const on3D = (r: DollPhotoResult) => { setPhoto3D(r.photo); setSaved((s) => (s ? { ...s, use_as_photo: r.use_as_photo } : s)); setAsPhoto((v) => (r.photo ? false : r.use_as_photo || v)); onPhotoChanged(r.avatar_url); };
  const restore3D = async () => {
    setBusy(true); setErr(null); setMsg(null);
    try {
      on3D(await setDollPhoto(false));
      toast.undo(t("กลับไปใช้รูปเดิมแล้ว", "Back to your previous picture"), async () => { try { on3D(await setDollPhoto(true)); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } });
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const patch = async (body: Record<string, unknown>) => {
    const res = await apiFetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: userId, ...body }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
  };

  const save = async () => {
    setBusy(true); setErr(null); setMsg(null);
    try {
      const usingChibi = !!saved?.use_as_photo;
      // รูปเดิมที่ไม่ใช่ตัวละคร → จำไว้คืนได้
      const prev = usingChibi ? saved?.prev_photo ?? null : currentPhoto;
      let photo: string | null = null;
      if (asPhoto) {
        const blob = await avatarProfileBlob(cfg, 512, extra);
        const fd = new FormData();
        fd.append("file", new File([blob], "avatar-chibi.png", { type: "image/png" }));
        fd.append("folder", "avatars");
        const up = await apiFetch("/api/admin/upload", { method: "POST", body: fd });
        const uj = await up.json();
        if (uj.error || !uj.r2_key) throw new Error(uj.error || t("อัปโหลดรูปไม่สำเร็จ", "Upload failed"));
        photo = uj.r2_key as string;
      }
      const next: Stored = { ...cfg, use_as_photo: asPhoto, prev_photo: prev };
      await patch({ avatar_config: next });
      if (photo) { await patch({ display_name: displayName, avatar_url: photo }); onPhotoChanged(photo); }
      else if (usingChibi && !asPhoto) { await patch({ display_name: displayName, avatar_url: prev ?? "" }); onPhotoChanged(prev); }
      setSaved(next); setOpen(false);
      if (season.active || season.seasons.length) syncSeasonPhoto();
      setMsg(asPhoto ? t("บันทึกแล้ว · ตั้งเป็นรูปโปรไฟล์แล้ว", "Saved and set as your profile picture") : t("บันทึกตัวละครแล้ว", "Character saved"));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const restorePhoto = async () => {
    if (!saved) return;
    setBusy(true); setErr(null); setMsg(null);
    try {
      const prev = saved.prev_photo ?? null;
      const next: Stored = { ...saved, use_as_photo: false };
      await patch({ avatar_config: next });
      await patch({ display_name: displayName, avatar_url: prev ?? "" });
      onPhotoChanged(prev); setSaved(next); setAsPhoto(false);
      syncSeasonPhoto();
      setMsg(t("กลับไปใช้รูปเดิมแล้ว", "Back to your previous picture"));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  if (!loaded) return startOpen ? <LoadingState /> : null;
  const edited2D = JSON.stringify(cfg) !== JSON.stringify(saved ? normalizeAvatar(saved, extra) : starter);
  const btn = "h-9 px-4 text-sm font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
      <div className="flex items-center gap-3">
        <div className="text-sm font-semibold text-slate-800 flex-1">{t("ตัวละครของฉัน", "My character")}</div>
        <Link href="/profile/avatar-parts" className="text-xs text-blue-600 hover:underline">{t("คลังชิ้นส่วน (เพิ่มผม/ชุด/หมวก)", "Parts library (add hair/outfits/hats)")}</Link>
        {!open && <button type="button" className={btn} onClick={() => { setOpen(true); setStart3D(!!active3D); setView3D(!!active3D); setMsg(null); }}>{saved || active3D ? t("แต่งตัวละคร", "Edit character") : t("สร้างตัวละคร", "Create character")}</button>}
      </div>
      {err && <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{err}</div>}
      {msg && <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-700">{msg}</div>}
      {!open && !active3D && <SeasonOutfitBanner base={cfg} extra={extra} usesPhoto={!!saved?.use_as_photo} onPhoto={onPhotoChanged} />}
      {!open && active3D && (
        <div className="flex items-center gap-4">
          <div className="rounded-2xl p-1 pt-5" style={{ background: active3D.bg }}><ChibiMoodFrame mood={mood?.mood} note={mood?.note}><AvatarView config={cfg} img3d={pic3dOf(active3D)} className="w-20" title={t("ตัวละครของฉัน", "My character")} /></ChibiMoodFrame></div>
          <div className="text-xs text-slate-500 space-y-1.5">
            <div>{t("ใช้ตัวละคร 3D เป็นรูปโปรไฟล์อยู่", "Your 3D character is your profile picture")}</div>
            <button type="button" onClick={() => setMoodOpen((v) => !v)} className="block text-blue-600 hover:underline">{mood ? t("เปลี่ยนอารมณ์วันนี้", "Change today's mood") : t("ตั้งอารมณ์วันนี้", "Set today's mood")}</button>
            <button type="button" onClick={() => void restore3D()} disabled={busy} className="text-blue-600 hover:underline disabled:opacity-50">{t("กลับไปใช้รูปเดิม", "Use my previous picture")}</button>
          </div>
        </div>
      )}
      {!open && saved && !active3D && (
        <div className="flex items-center gap-4">
          <div className="rounded-2xl p-1 pt-5" style={avatarStageStyle(cfg.bg)}><ChibiMoodFrame mood={mood?.mood} note={mood?.note} animate={false}><AvatarMotion config={applyAvatarMood(seasonCfg, mood?.mood)} extra={extra} mood={mood?.mood} className="w-20" renderWidth={200} title={t("ตัวละครของฉัน", "My character")} tap={t("กดแล้วตัวละครตอบสนอง", "Tap your character")} hover /></ChibiMoodFrame></div>
          <div className="text-xs text-slate-500 space-y-1.5">
            <div>{saved.use_as_photo ? t("ใช้เป็นรูปโปรไฟล์อยู่", "Used as your profile picture") : t("ยังไม่ได้ใช้เป็นรูปโปรไฟล์", "Not used as your profile picture")}</div>
            <button type="button" onClick={() => setMoodOpen((v) => !v)} className="block text-blue-600 hover:underline">{mood ? t("เปลี่ยนอารมณ์วันนี้", "Change today's mood") : t("ตั้งอารมณ์วันนี้", "Set today's mood")}</button>
            {saved.use_as_photo && <button type="button" onClick={restorePhoto} disabled={busy} className="text-blue-600 hover:underline disabled:opacity-50">{t("กลับไปใช้รูปเดิม", "Use my previous picture")}</button>}
          </div>
        </div>
      )}
      {!open && (saved || active3D) && moodOpen && <AvatarMoodPicker userId={userId} config={cfg} extra={extra} value={mood} onSaved={(v) => { setMood(v); if (!v) setMoodOpen(false); }} />}
      {!open && !saved && !active3D && <p className="text-xs text-slate-500">{t("แต่งตัวละครจิบิของคุณเอง แล้วใช้เป็นรูปโปรไฟล์ได้", "Dress up your own chibi character and use it as your profile picture")}</p>}
      {open && (
        <>
          <AvatarMaker realFor={userId} value={cfg} onChange={setCfg} extra={extra} deptLook={deptLook} initial={saved ? normalizeAvatar(saved, extra) : starter} onView3D={setView3D} start3D={start3D} photo3D={{ onChanged: on3D }} />
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
            {view3D ? <p className="flex-1 text-xs text-slate-500">{edited2D && t("ตัว 2D ที่แก้ไว้ยังไม่ได้บันทึก กด 2D ด้านบนเพื่อกลับไปบันทึก", "Your 2D changes aren't saved yet. Press 2D above to go back and save them.")}</p> : <label className="flex flex-1 items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={asPhoto} onChange={(e) => setAsPhoto(e.target.checked)} /> {t("ใช้เป็นรูปโปรไฟล์", "Use as profile picture")}
            </label>}
            <button type="button" className={btn} onClick={() => { setOpen(false); setCfg(saved ? normalizeAvatar(saved, extra) : starter); }} disabled={busy}>{view3D ? t("ปิด", "Close") : t("ยกเลิก", "Cancel")}</button>
            {!view3D && <button type="button" onClick={save} disabled={busy}
              className="h-9 px-4 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {busy ? t("กำลังบันทึก...", "Saving…") : t("บันทึกตัวละคร", "Save character")}
            </button>}
          </div>
        </>
      )}
    </div>
  );
}
