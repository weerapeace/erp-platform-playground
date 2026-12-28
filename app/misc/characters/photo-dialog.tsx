"use client";

/** 🧍 ตัวละคร 3D — ดูรูป/วิดีโอที่เพิ่งถ่าย: ดาวน์โหลด · ถ่ายใหม่ · ส่งเข้าคลังไฟล์กลาง (uploadMediaAsset · โฟลเดอร์ characters-3d · เก็บขนาดเต็ม) */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { MediaUploadError, fileMb, uploadMaxBytes, uploadMediaAsset, type UploadHandle } from "@/lib/media-upload";

/** ผลจากห้องถ่ายในหน้าปั้น (char-all/viewer/studio.js) */
export type Shot = { blob: Blob; w: number; h: number; kind: "image" | "video" };

const FOLDER = "characters-3d";
const EXT: Record<string, string> = { "image/png": "png", "video/mp4": "mp4", "video/webm": "webm" };

export function ShotDialog({ shot, name, onClose }: { shot: Shot; name: string; onClose: () => void }) {
  const t = useT(), toast = useToast();
  const [busy, setBusy] = useState<number | null>(null);
  const [url, setUrl] = useState("");
  const handle = useRef<UploadHandle | null>(null);
  useEffect(() => { const u = URL.createObjectURL(shot.blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [shot]);
  useEffect(() => () => handle.current?.abort(), []);
  const type = shot.blob.type.split(";")[0], max = uploadMaxBytes(type), big = shot.blob.size > max, video = shot.kind === "video";
  const file = `${name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "character"} ${shot.w}x${shot.h}.${EXT[type] ?? "png"}`;
  const send = async () => {
    setBusy(0);
    try {
      const f = new File([shot.blob], file, { type }), opts = { folder: FOLDER, onProgress: setBusy, onStart: (h: UploadHandle) => { handle.current = h; }, onNotice: (m: string) => toast.info(m) };
      const r = await uploadMediaAsset(f, { ...opts, keepOriginal: true }).catch((e) => {
        // ที่เก็บไฟล์ยังไม่รับไฟล์ใหญ่จากโดเมนนี้ → รูปส่งแบบย่อแทน (ไฟล์เต็มกดดาวน์โหลดได้)
        if (video || !(e instanceof MediaUploadError) || e.code !== "blocked") throw e;
        return uploadMediaAsset(f, opts);
      });
      if (r.asset) toast.action(r.duplicate ? t("ไฟล์นี้มีในคลังไฟล์กลางอยู่แล้ว", "This file is already in the file library") : t("ส่งเข้าคลังไฟล์กลางแล้ว", "Sent to the file library"), t("เปิดคลังไฟล์", "Open library"), () => { window.open("/master/assets", "_blank"); });
      else toast.warning(t("อัปโหลดแล้ว แต่ยังไม่ขึ้นในคลังไฟล์ ลองส่งใหม่อีกครั้ง", "It uploaded but isn't in the library yet. Try sending it again."));
      onClose();
    } catch (e) { toast.error(e instanceof MediaUploadError && e.code === "blocked" ? t("ที่เก็บไฟล์ยังไม่รับวิดีโอใหญ่จากเว็บนี้ กดดาวน์โหลดเก็บไว้ก่อน", "The file store doesn't accept large videos from this site yet. Download it for now.") : e instanceof Error ? e.message : t("ส่งไฟล์ไม่สำเร็จ", "Couldn't send the file")); } finally { handle.current = null; setBusy(null); }
  };
  return (
    <ERPModal open size="md" onClose={onClose} hasUnsavedChanges={busy !== null} title={video ? t("วิดีโอตัวละคร", "Character video") : t("รูปตัวละคร", "Character picture")} defaultExpanded={false}
      footer={<div className="flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto text-xs text-slate-500">{shot.w.toLocaleString()} × {shot.h.toLocaleString()} · {fileMb(shot.blob.size)}</span>
        <button type="button" disabled={busy !== null} onClick={onClose} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">{t("ถ่ายใหม่", "Retake")}</button>
        <a href={url || undefined} download={file} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="download" />{t("ดาวน์โหลด", "Download")}</a>
        {!big && <button type="button" disabled={busy !== null} onClick={() => void send()} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"><Icon name={busy !== null ? "loading" : "upload"} />{busy !== null ? `${t("กำลังส่ง…", "Sending…")}${busy ? ` ${busy}%` : ""}` : t("ส่งเข้าคลังไฟล์กลาง", "Send to file library")}</button>}
      </div>}>
      <div className="flex justify-center rounded-xl bg-[repeating-conic-gradient(#e2e8f0_0_25%,#fff_0_50%)] bg-[length:20px_20px]">
        {url && (video ? <video src={url} controls autoPlay loop muted playsInline className="max-h-[60dvh] w-auto max-w-full" />
          // eslint-disable-next-line @next/next/no-img-element
          : <img src={url} alt={name} className="max-h-[60dvh] w-auto max-w-full object-contain" />)}
      </div>
      {big && <p className="mt-2 text-xs text-slate-500">{t(`คลังไฟล์กลางรับได้ไม่เกิน ${fileMb(max)} ไฟล์นี้ดาวน์โหลดเก็บไว้ได้`, `The file library accepts up to ${fileMb(max)}. You can still download this file.`)}</p>}
    </ERPModal>
  );
}
