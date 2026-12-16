"use client";
/**
 * หน้าต่างส่งออกวิดีโอ — อัดจากผืนภาพในเบราว์เซอร์ (ตัววาดเดียวกับจอตัวอย่าง) แล้วดาวน์โหลดลงเครื่อง
 *   MP4 ถ้าเบราว์เซอร์อัดได้ (Chrome/Edge รุ่นใหม่ · Safari) ไม่งั้นได้ WebM · ใช้เวลาเท่าความยาวคลิป (อัดตามเวลาจริง)
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ASPECT_SIZE, drawVideoFrame, videoDuration, type PromoScene } from "@/lib/promo-video/render";
import { canRecordVideo, downloadBlob, pickVideoMime, recordCanvas } from "@/lib/promo-video/media";
import type { PromoAspect } from "@/lib/promo-video/types";

const btnLine = "h-9 rounded-lg border border-[#DCDBD6] bg-white px-3 text-[13px] text-[#1C1C1B] hover:bg-[#F6F5F2] disabled:opacity-40";
const btnMain = "h-9 rounded-lg bg-[#F26B1D] px-3 text-[13px] font-semibold text-white hover:bg-[#DB5C12] disabled:opacity-40";
const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "promo-video";

export function ExportModal({ open, onClose, scenes, aspect, name, loading }: {
  open: boolean; onClose: () => void; scenes: PromoScene[]; aspect: PromoAspect; name: string; loading: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const [state, setState] = useState<"idle" | "rec" | "done">("idle");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ ext: string; size: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [W, H] = ASPECT_SIZE[aspect];
  const duration = videoDuration(scenes);
  const hasItems = scenes.some((s) => s.items.length > 0);
  const supported = typeof window !== "undefined" && canRecordVideo();
  const willMp4 = typeof window !== "undefined" && pickVideoMime().includes("mp4");

  useEffect(() => { if (open) { setState("idle"); setProgress(0); setResult(null); } }, [open]);

  const start = async () => {
    const c = canvasRef.current; if (!c) return;
    c.width = W; c.height = H;
    const ctx = c.getContext("2d"); if (!ctx) return;
    abort.current = new AbortController();
    setState("rec"); setProgress(0);
    try {
      const out = await recordCanvas(c, duration, (tt) => { drawVideoFrame(ctx, W, H, tt, scenes); }, { onProgress: setProgress, signal: abort.current.signal });
      downloadBlob(out.blob, `${safeName(name)}-${aspect.replace(":", "x")}.${out.ext}`);
      setResult({ ext: out.ext, size: out.blob.size }); setState("done");
    } catch (e) {
      setState("idle");
      if ((e as Error).name !== "AbortError") toast.error(t("ส่งออกไม่สำเร็จ", "Export failed"), { details: (e as Error).message });
    }
  };
  const close = () => { abort.current?.abort(); onClose(); };

  return (
    <ERPModal open={open} onClose={close} title={t("ส่งออกวิดีโอ", "Export video")} size="sm" closeOnBackdrop={state !== "rec"}
      footer={state === "rec"
        ? <button className={btnLine} onClick={() => abort.current?.abort()}>{t("ยกเลิก", "Cancel")}</button>
        : <><button className={btnLine} onClick={close}>{t("ปิด", "Close")}</button>
            <button className={btnMain} onClick={start} disabled={!supported || loading || !hasItems}><Icon name="download" /> {state === "done" ? t("ส่งออกอีกครั้ง", "Export again") : t("เริ่มส่งออก", "Start export")}</button></>}>
      <div className="space-y-3 text-[13px] text-[#1C1C1B]">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg bg-[#F6F5F2] p-2"><div className="text-[11px] text-[#6B6B66]">{t("ขนาด", "Size")}</div><div className="font-semibold">{aspect} · {W}×{H}</div></div>
          <div className="rounded-lg bg-[#F6F5F2] p-2"><div className="text-[11px] text-[#6B6B66]">{t("ความยาว", "Length")}</div><div className="font-semibold">{duration.toFixed(1)} {t("วิ", "s")} · {scenes.length} {t("ฉาก", "scenes")}</div></div>
          <div className="rounded-lg bg-[#F6F5F2] p-2"><div className="text-[11px] text-[#6B6B66]">{t("ไฟล์", "File")}</div><div className="font-semibold">{willMp4 ? "MP4" : "WebM"}</div></div>
        </div>
        {!supported && <div className="rounded-lg bg-[#FDECEA] p-2 text-[#9B2C20]">{t("เบราว์เซอร์นี้อัดวิดีโอไม่ได้ ลองเปิดด้วย Chrome หรือ Edge", "This browser can't record video. Try Chrome or Edge.")}</div>}
        {supported && !willMp4 && <div className="rounded-lg bg-[#FFF8E6] p-2 text-[#7A5A00]">{t("เบราว์เซอร์นี้อัด MP4 ไม่ได้ จะได้ไฟล์ WebM แทน (ใช้ Chrome/Edge รุ่นใหม่จะได้ MP4)", "This browser can't record MP4, so you'll get WebM. Use a recent Chrome or Edge for MP4.")}</div>}
        {loading && <div className="text-[#6B6B66]">{t("รอรูปสินค้าโหลดให้ครบก่อน…", "Waiting for product photos to load…")}</div>}
        {state === "rec" && (
          <div>
            <div className="mb-1 text-[#55534E]">{t("กำลังอัด… ห้ามปิดหน้านี้", "Recording… keep this page open")} {Math.round(progress * 100)}%</div>
            <div className="h-2 overflow-hidden rounded-full bg-[#ECEAE5]"><div className="h-full bg-[#F26B1D] transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
          </div>
        )}
        {state === "done" && result && <div className="rounded-lg bg-[#E8F6EE] p-2 text-[#1E6B41]">{t(`ดาวน์โหลดแล้ว (.${result.ext} · ${(result.size / 1048576).toFixed(1)} MB) — ดูในโฟลเดอร์ดาวน์โหลด`, `Downloaded (.${result.ext} · ${(result.size / 1048576).toFixed(1)} MB) — check your Downloads folder`)}</div>}
        <p className="text-[11.5px] text-[#8A8984]">{t("อัดตามเวลาจริง ใช้เวลาเท่าความยาวคลิป · ไฟล์ยังไม่เก็บในระบบ (ระยะ 3 จะส่งเข้าอัลบั้มคอนเทนต์ได้)", "Records in real time, as long as the clip · the file isn't stored in the ERP yet (phase 3 sends it to content albums)")}</p>
      </div>
      <canvas ref={canvasRef} className="hidden" />
    </ERPModal>
  );
}
