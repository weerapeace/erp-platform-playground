"use client";

/** 📤 ทำไฟล์ภาพขยับ: วิดีโอ / GIF / ภาพนิ่ง ทั้งสองขนาด → ดาวน์โหลด และ/หรือ ส่งเข้าอัลบั้มคอนเทนต์ */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { ERPModal } from "@/components/modal";
import { AlbumSelect } from "@/components/album-picker";
import { createContentAlbum, listContentAlbums, startAlbumUploadTask, type ContentAlbum } from "@/components/asset-library/contents/data";
import { canRecordVideo, downloadBlob, loadMusic, loadPromoImage } from "@/lib/promo-video/media";
import type { PromoMusic } from "@/lib/promo-video/types";
import { REVEAL_SIZES, revealDuration, type RevealSet, type RevealSize } from "@/lib/studio-reveal";
import { revealGif, revealJpg, revealVideo, type RevealWords } from "./reveal-render";
import { mixReveal, type Sfx } from "./reveal-player";

type Kind = "video" | "gif" | "jpg";
const SIZES = Object.keys(REVEAL_SIZES) as RevealSize[];
const clean = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "motion";

export function RevealExport({ name, keys, words, set, music, sfx, albumId, onAlbum, onClose }: {
  name: string; keys: string[]; words: RevealWords; set: RevealSet; music: PromoMusic | null; sfx: Sfx; albumId: string | null; onAlbum: (id: string | null) => void; onClose: () => void;
}) {
  const t = useT();
  const { can } = useAuth();
  const canAlbum = can("assets.upload"), canVideo = canRecordVideo();
  const [sizes, setSizes] = useState<RevealSize[]>(SIZES);
  const [kinds, setKinds] = useState<Kind[]>(canVideo ? ["video", "jpg"] : ["gif", "jpg"]);
  const [download, setDownload] = useState(true);
  const [toAlbum, setToAlbum] = useState(!!albumId);
  const [albums, setAlbums] = useState<ContentAlbum[]>([]);
  const [albumErr, setAlbumErr] = useState(false);
  const [step, setStep] = useState<{ i: number; n: number; p: number; label: string } | null>(null);
  const [done, setDone] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [jerky, setJerky] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { if (canAlbum) listContentAlbums().then(setAlbums).catch(() => setAlbumErr(true)); }, [canAlbum]);

  const KIND: Record<Kind, string> = { video: t("วิดีโอ (มีเสียง)", "Video (with sound)"), gif: t("GIF (ไม่มีเสียง)", "GIF (silent)"), jpg: t("ภาพนิ่งตอนเฉลย", "Still of the reveal") };
  const flip = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);
  const jobs = SIZES.filter((s) => sizes.includes(s)).flatMap((s) => (["video", "gif", "jpg"] as Kind[]).filter((k) => kinds.includes(k)).map((k) => ({ s, k })));
  const wantAlbum = canAlbum && toAlbum, blocked = !jobs.length || (!download && !wantAlbum) || (wantAlbum && !albumId);

  const start = async () => {
    const ac = new AbortController(); abort.current = ac;
    setError(null); setDone([]); setJerky(false); const files: File[] = [];
    try {
      const imgs = (await Promise.all(keys.map((k) => loadPromoImage(k, 1200)))).map((x) => x.img);
      if (imgs.some((x) => !x)) throw new Error(t("โหลดรูปไม่ครบ ลองใหม่อีกครั้ง", "Some photos didn't load. Try again"));
      let audio: AudioBuffer | null = null;
      if (kinds.includes("video")) {
        const buffer = music ? await loadMusic(music.key).catch(() => { throw new Error(t("โหลดเพลงไม่สำเร็จ ลองใหม่ หรือเอาเพลงออก", "Couldn't load the music. Try again or remove it")); }) : null;
        audio = await mixReveal(set, buffer && music ? { buffer, offset: music.offset, volume: music.volume } : null, sfx);
      }
      for (let i = 0; i < jobs.length; i++) {
        if (ac.signal.aborted) break;
        const { s, k } = jobs[i], label = `${KIND[k]} ${s.replace("x", ":")}`, src = { size: s, imgs: imgs as HTMLImageElement[], words, set }, o = { signal: ac.signal, onProgress: (p: number) => setStep({ i, n: jobs.length, p, label }) };
        setStep({ i, n: jobs.length, p: 0, label });
        const out = k === "video" ? await revealVideo(src, audio, o) : k === "gif" ? { blob: await revealGif(src, o), ext: "gif" } : { blob: await revealJpg(src), ext: "jpg" };
        if ("jerky" in out && out.jerky) setJerky(true);
        const f = new File([out.blob], `${clean(name)}-${s}.${out.ext}`, { type: out.blob.type }); files.push(f);
        if (download) downloadBlob(f, f.name);
      }
    } catch (e) { if ((e as Error).name !== "AbortError") setError((e as Error).message || t("ทำไฟล์ไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't make the files. Try again")); }
    setStep(null); setDone(files);
    if (files.length && wantAlbum && albumId && !ac.signal.aborted) startAlbumUploadTask({ albumId, albumName: albums.find((a) => a.id === albumId)?.name ?? name, files, existingKeys: [] });
  };
  const box = "flex items-center gap-2 text-sm text-slate-700";

  return (
    <ERPModal open onClose={onClose} closeOnBackdrop={!step} size="md" title={t("ทำไฟล์ภาพขยับ", "Make the files")}
      footer={<div className="flex w-full items-center gap-2">
        {step ? <button type="button" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" onClick={() => abort.current?.abort()}>{t("ยกเลิก", "Cancel")}</button> : <button type="button" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" onClick={onClose}>{t("ปิด", "Close")}</button>}
        <button type="button" disabled={blocked || !!step} onClick={() => void start()} className="ml-auto rounded-lg bg-violet-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40">{step ? t("กำลังทำ…", "Working…") : done.length ? t("ทำอีกครั้ง", "Make again") : t(`ทำ ${jobs.length} ไฟล์`, `Make ${jobs.length} file(s)`)}</button>
      </div>}>
      <fieldset disabled={!!step} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><h3 className="text-[13px] font-semibold text-slate-700">{t("ขนาด", "Sizes")}</h3>
            {SIZES.map((s) => <label key={s} className={box}><input type="checkbox" checked={sizes.includes(s)} onChange={() => setSizes((l) => flip(l, s))} /> {t(REVEAL_SIZES[s].th, REVEAL_SIZES[s].en)} {s.replace("x", ":")}</label>)}</div>
          <div className="space-y-1.5"><h3 className="text-[13px] font-semibold text-slate-700">{t("ชนิดไฟล์", "File types")}</h3>
            {(["video", "gif", "jpg"] as Kind[]).map((k) => <label key={k} className={`${box} ${k === "video" && !canVideo ? "opacity-50" : ""}`}><input type="checkbox" disabled={k === "video" && !canVideo} checked={kinds.includes(k)} onChange={() => setKinds((l) => flip(l, k))} /> {KIND[k]}</label>)}
            {!canVideo && <p className="text-[12px] text-amber-700">{t("เบราว์เซอร์นี้ทำวิดีโอไม่ได้ ใช้ Chrome หรือ Edge บนคอม", "This browser can't make video. Use Chrome or Edge on a computer")}</p>}</div>
        </div>
        <div className="space-y-1.5"><h3 className="text-[13px] font-semibold text-slate-700">{t("ส่งไปที่", "Send to")}</h3>
          <label className={box}><input type="checkbox" checked={download} onChange={(e) => setDownload(e.target.checked)} /> {t("ดาวน์โหลดลงเครื่องนี้", "Download to this device")}</label>
          {canAlbum && <label className={box}><input type="checkbox" checked={toAlbum} onChange={(e) => setToAlbum(e.target.checked)} /> {t("อัลบั้มคอนเทนต์", "Content album")}</label>}
          {wantAlbum && (albumErr ? <p className="text-[12px] text-rose-600">{t("โหลดรายชื่ออัลบั้มไม่สำเร็จ ปิดแล้วเปิดใหม่", "Couldn't load albums. Close and reopen")}</p>
            : <AlbumSelect albums={albums.map((a) => ({ id: a.id, name: a.name, group: a.brand_name }))} value={albumId ?? ""} onChange={(id) => onAlbum(id || null)} noneLabel={t("เลือกอัลบั้ม", "Pick an album")} createPermission="assets.upload"
                onCreate={async (nm) => { const a = await createContentAlbum({ name: nm }); setAlbums((l) => [a, ...l]); return a.id; }} />)}
        </div>
      </fieldset>
      {step && <div className="mt-4" role="status"><div className="flex justify-between text-[13px] text-slate-700"><span>{t(`ไฟล์ ${step.i + 1} จาก ${step.n}: ${step.label}`, `File ${step.i + 1} of ${step.n}: ${step.label}`)}</span><span className="tabular-nums">{Math.round(step.p * 100)}%</span></div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-violet-600" style={{ width: `${((step.i + step.p) / step.n) * 100}%` }} /></div>
        <p className="mt-1 text-[12px] text-slate-500">{t(`วิดีโอใช้เวลาเท่าความยาวคลิป (${revealDuration(set.hold).toFixed(1)} วิ) เปิดหน้านี้ค้างไว้จนเสร็จ`, `Video takes as long as the clip (${revealDuration(set.hold).toFixed(1)} s). Keep this page open until it finishes`)}</p></div>}
      {error && <p className="mt-3 text-[13px] text-rose-600">{error}</p>}
      {!step && jerky && <p className="mt-3 text-[13px] text-amber-700">{t("วิดีโออาจกระตุก เพราะหน้าต่างนี้ถูกบังหรือสลับแท็บระหว่างทำ เปิดหน้านี้ค้างไว้แล้วกด \"ทำอีกครั้ง\"", "The video may stutter because this window was covered or the tab was switched. Keep the page visible and press \"Make again\"")}</p>}
      {!step && done.length > 0 && <div className="mt-4 space-y-1"><h3 className="text-[13px] font-semibold text-slate-700">{t(`เสร็จแล้ว ${done.length} ไฟล์`, `${done.length} file(s) ready`)}{wantAlbum ? t(" กำลังส่งเข้าอัลบั้ม ดูความคืบหน้าที่มุมจอ", ". Sending to the album; progress is in the corner") : ""}</h3>
        {done.map((f) => <button key={f.name} type="button" onClick={() => downloadBlob(f, f.name)} className="flex w-full items-center gap-2 text-left text-[13px] text-violet-700 hover:underline"><Icon name="download" /> <span className="min-w-0 flex-1 truncate">{f.name}</span><span className="text-slate-500">{(f.size / 1e6).toFixed(1)} MB</span></button>)}</div>}
    </ERPModal>
  );
}
