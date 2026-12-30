"use client";

/**
 * กรอบตัวละคร 3D (public/doll3d) + เก็บกับบัญชี + ใช้เป็นรูปโปรไฟล์ — ใช้ผ่าน AvatarMaker (โหลดเฉพาะตอนกด 3D)
 *   ตัวเชื่อมกับบัญชี = doll3d-sync · หน้าต่างเลือกครอป/มุม/พื้นหลัง = photo-3d-dialog · กติกา = lib/avatar3d · คู่มือ docs/avatar-3d.md
 *   ใช้รูป 3D อยู่ + ตั้ง "ถ่ายใหม่เมื่อแก้" → หยุดแก้สักพักหรือปิดหน้า 3D แล้วรูปโปรไฟล์/รูปในผังเปลี่ยนตาม
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { lookSig, normalizeShot, type A3dRow, type Avatar3dPhoto } from "@/lib/avatar3d";
import { dollReady, startDollSync, type DollPage, type DollSync, type DollSyncState, type DollWindow } from "./doll3d-sync";
import { syncAround } from "./doll3d-around";
import { postDollPhoto, setDollPhoto, shootDoll, type DollPhotoResult } from "./doll3d-photo";

const Photo3dDialog = dynamic(() => import("./photo-3d-dialog").then((m) => m.Photo3dDialog), { ssr: false });

/** หน้าแม่ (การ์ดโปรไฟล์) รับรู้เมื่อรูปโปรไฟล์เปลี่ยน */
export type Doll3dPhotoHooks = { onChanged: (r: DollPhotoResult) => void };

const KIND: Record<A3dRow["kind"], [string, string]> = {
  look: ["ตัวที่แต่งอยู่", "Current character"], slot: ["ตัวละคร", "Character"], makeup: ["ลุคแต่งหน้า", "Make-up look"], hair: ["ชุดผม", "Hair set"], piece: ["ชิ้นที่นำเข้า", "Imported piece"], logo: ["โลโก้กระเป๋า", "Bag logo"], hand: ["ท่ามือของฉัน", "My hand shape"], fest: ["เทศกาล", "Festival"], face: ["หน้าของฉัน", "My face"], real: ["3D สมจริง", "Realistic 3D"],
};
const mb = (n: number) => (n / 1048576).toLocaleString("th-TH", { maximumFractionDigits: n < 10_485_760 ? 1 : 0 });

export function Doll3dFrame({ photo: hooks, active = true }: { photo?: Doll3dPhotoHooks; /** false = ซ่อนอยู่ (กลับไปดู 2D) แต่ยังเก็บตัวที่เปิดไว้ */ active?: boolean }) {
  const t = useT(), toast = useToast();
  const { lang } = useLang();
  const frame = useRef<HTMLIFrameElement>(null), sync = useRef<DollSync | null>(null), page = useRef<DollPage | null>(null), life = useRef(0);
  const [st, setSt] = useState<DollSyncState | null>(null);
  const [ready, setReady] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [bin, setBin] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = useRef({ photo: null as Avatar3dPhoto | null, hooks, shooting: false, tried: "" });
  useEffect(() => { now.current.hooks = hooks; now.current.photo = st?.photo ?? null; }, [hooks, st?.photo]);

  // กรอบโหลดเสร็จ (รวมถึงตอนสลับบัญชีแล้วโหลดใหม่) → ต่อกับบัญชี
  const onLoad = useCallback(() => {
    const id = ++life.current, win = frame.current?.contentWindow as DollWindow | null | undefined;
    sync.current?.stop(); sync.current = null; page.current = null; setReady(false);
    if (!win) return;
    void dollReady(win, () => life.current === id).then((p) => {
      if (!p || life.current !== id) return;
      page.current = p; setReady(true);
      sync.current = startDollSync(win, p, (s) => { if (life.current === id) setSt(s); });
    });
  }, []);

  /** ถ่ายใหม่ถ้าตัวละครเปลี่ยนไปจากรูปที่ใช้อยู่ */
  const follow = useCallback((force = false) => {
    const p = page.current, n = now.current, ph = n.photo;
    if (!p || !ph?.follow || n.shooting) return;
    let sig = "";
    try { const { tab: _t, ...look } = p.get().look; void _t; sig = lookSig(look); if (sig === ph.sig || sig === n.tried || (!force && p.busy()) || !p.dressed()) return; } catch { return; }
    n.shooting = true; n.tried = sig;
    void (async () => {
      try {
        const pics = await shootDoll(p, normalizeShot(ph)); const r = await postDollPhoto(pics, { ...normalizeShot(ph), sig, follow: true }, true);
        if (r) { now.current.photo = r.photo; sync.current?.setPhoto(r.photo); now.current.hooks?.onChanged(r); }
      } catch { /* รอบหน้าลองใหม่ (รูปเดิมยังใช้ได้) */ n.tried = ""; } finally { n.shooting = false; }
    })();
  }, []);
  useEffect(() => { if (st?.mode !== "ok" || !st.photo?.follow) return; const id = setTimeout(() => follow(), 5000); return () => clearTimeout(id); }, [st?.mode, st?.at, st?.photo, follow]);

  // ตัวฉันในผังโกดัง 3D: หยุดแก้ 6 วิแล้วถ่ายรอบตัวเก็บไว้ (ไม่เกี่ยวกับการใช้เป็นรูปโปรไฟล์)
  useEffect(() => {
    if (st?.mode !== "ok" || !active) return;
    const id = setTimeout(() => {
      const p = page.current; if (!p) return;
      try { const s = p.get(); if (s.isNew) return; const { tab: _t, ...look } = s.look; void _t; void syncAround(p, lookSig(look)); } catch { /* รอบหน้า */ }
    }, 6000);
    return () => clearTimeout(id);
  }, [st?.mode, st?.at, active, ready]);

  // กลับไปดู 2D: กรอบยังอยู่ แต่ให้รูปโปรไฟล์ตามทันทีเหมือนตอนปิด
  useEffect(() => { if (!active) follow(true); }, [active, follow]);
  // ปิดหน้า 3D: ถ่ายรูปและส่งที่ค้าง ก่อนกรอบหายไป (layout effect = ยังอยู่ในหน้า)
  useLayoutEffect(() => () => { follow(true); life.current = -1; sync.current?.stop(); sync.current = null; }, [follow]);

  const backToOld = async () => {
    setBusy(true);
    try {
      const r = await setDollPhoto(false); sync.current?.setPhoto(r.photo); hooks?.onChanged(r);
      toast.undo(t("กลับไปใช้รูปเดิมแล้ว", "Back to your previous picture"), async () => { try { const b = await setDollPhoto(true); sync.current?.setPhoto(b.photo); now.current.hooks?.onChanged(b); } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); } });
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const restore = async (row: A3dRow) => {
    setBusy(true);
    const ok = await sync.current?.restore(row); setBusy(false);
    if (ok) toast.success(t("เอาคืนแล้ว", "Restored")); else toast.error(t("เอาคืนไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't restore. Try again."));
  };

  const mode = st?.mode ?? "start", link = "text-blue-600 hover:underline disabled:opacity-50";
  const line = mode === "ok" ? t("เก็บกับบัญชีของคุณแล้ว เปิดเครื่องไหนก็เจอตัวเดิม", "Saved to your account. The same character is on all your devices.")
    : mode === "busy" ? t("กำลังบันทึกกับบัญชี…", "Saving to your account…")
    : mode === "offline" ? t("ส่งขึ้นบัญชีไม่ได้ตอนนี้ เก็บในเครื่องนี้ไว้ก่อน แล้วจะลองใหม่เอง", "Can't reach your account right now. Kept on this device, and it will try again by itself.")
    : mode === "off" ? t("ตอนนี้เก็บในเบราว์เซอร์เครื่องนี้เท่านั้น", "Kept in this browser only for now.")
    : t("กำลังเปิดตัวละครของคุณ…", "Opening your character…");
  const why = { big: t("ใหญ่เกิน 10 MB", "larger than 10 MB"), quota: t("ที่เก็บเต็ม", "storage is full"), full: t("เก็บครบจำนวนแล้ว", "too many items"), bad: t("บันทึกไม่ได้", "couldn't be saved") };
  return (
    <div className="space-y-2">
      <iframe ref={frame} onLoad={onLoad} src={`/doll3d/index.html?lang=${lang === "en" ? "en" : "th"}`} title={t("ตัวแต่งตัวละคร 3D", "3D character creator")}
        className="block h-[min(82dvh,820px)] min-h-[560px] w-full rounded-2xl border-0 bg-slate-200" />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1" role="status"><Icon name={mode === "ok" ? "check" : mode === "offline" ? "warning" : mode === "off" ? "info" : "loading"} />{line}</span>
        {mode === "offline" && <button type="button" className={link} onClick={() => sync.current?.now()}>{t("ลองใหม่", "Try again")}</button>}
        {!!st?.used && <span>{t(`ใช้ที่เก็บ ${mb(st.used)} จาก ${mb(st.max)} MB`, `${mb(st.used)} of ${mb(st.max)} MB used`)}</span>}
        {!!st?.trash.length && <button type="button" className={link} aria-expanded={bin} onClick={() => setBin((v) => !v)}>{t(`ที่ลบไว้ (${st.trash.length})`, `Deleted (${st.trash.length})`)}</button>}
      </div>
      {!!st?.kept.length && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <b className="font-medium">{t("อยู่ในเครื่องนี้เท่านั้น:", "On this device only:")}</b> {st.kept.map((k) => `${k.name} (${why[k.why]})`).join(" · ")}{" "}
          <button type="button" className="underline" onClick={() => sync.current?.now()}>{t("ลองใหม่", "Try again")}</button>
        </div>
      )}
      {bin && !!st?.trash.length && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="mb-2 text-xs text-slate-500">{t("เก็บไว้ 30 วันหลังลบ กดเอาคืนได้", "Kept for 30 days after deleting. You can bring them back.")}</p>
          <div className="flex flex-wrap gap-2">
            {st.trash.map((r) => {
              const pic = typeof r.data.img === "string" && r.data.img ? r.data.img : typeof r.data.th === "string" ? r.data.th : "";
              return (
                <div key={r.id} className="flex w-24 flex-col items-center gap-1 rounded-lg border border-slate-200 bg-white p-2 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {pic ? <img src={pic} alt="" className="h-14 w-14 rounded-lg object-cover" /> : <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-slate-100 text-slate-400"><Icon value="i:user" /></span>}
                  <span className="w-full truncate text-[11px] text-slate-700">{r.name || t(...KIND[r.kind])}</span>
                  <button type="button" disabled={busy} className={`text-[11px] ${link}`} onClick={() => void restore(r)}>{t("เอาคืน", "Restore")}</button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {hooks && mode !== "off" && mode !== "start" && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={!ready || busy} onClick={() => setDialog(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
            <Icon name="image" />{st?.photo ? t("ปรับรูปโปรไฟล์ 3D", "Adjust 3D profile picture") : t("ใช้เป็นรูปโปรไฟล์", "Use as profile picture")}
          </button>
          {st?.photo && <button type="button" disabled={busy} onClick={() => void backToOld()} className={`text-sm ${link}`}>{t("กลับไปใช้รูปเดิม", "Use my previous picture")}</button>}
          {st?.photo && <span className="text-xs text-slate-500">{st.photo.follow ? t("แก้ตัวละครแล้ว รูปเปลี่ยนตามเอง", "The picture follows your edits") : t("รูปไม่เปลี่ยนตามที่แก้", "The picture stays as it is")}</span>}
        </div>
      )}
      {dialog && page.current && (
        <Photo3dDialog page={page.current} current={st?.photo ?? null} onClose={() => setDialog(false)}
          onDone={(r) => { setDialog(false); now.current.photo = r.photo; sync.current?.setPhoto(r.photo); hooks?.onChanged(r); toast.success(t("ใช้ตัวละคร 3D เป็นรูปโปรไฟล์แล้ว", "Your 3D character is now your profile picture")); }} />
      )}
    </div>
  );
}
