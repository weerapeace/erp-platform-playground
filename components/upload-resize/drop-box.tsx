"use client";
/**
 * 📥 ImageDropBox — กล่องโยนรูปกลาง (ของกลาง · เจ้าของสั่ง 2026-12-14)
 *
 *   const rz = useUploadResize("gift_card");
 *   <ImageDropBox rz={rz} onFiles={(files) => start(files)} busy={uploading} result={lastResult} />
 *   … ตอนอัป: const d = await rz.resolve(); const out = await resizeAndCap(f, d, "long"); setLastResult(await resizeResult(f, out.file));
 *
 * ทำได้: ลากรูปมาวาง · ชี้แล้ว Ctrl+V · ลากทั้งโฟลเดอร์ · ปุ่มเลือกไฟล์ · มือถือ = ถ่ายรูป / เลือกจากคลังเครื่อง
 * ในกล่องมี "ขนาดรูปรอบนี้" (ตามที่ตั้ง · 800 · 1,200 · 1,600 · 2,400 · ต้นฉบับ) = rz.toggle ตัวเดียวกับทุกช่องอัปรูป
 * ค่าเริ่มต้นของแต่ละจุดตั้งที่ /master/storage-rules?tab=image · result = แถบบอกผลการย่อหลังอัป (resizeResult)
 * ไม่ทำ: อัปโหลดเอง — ส่งไฟล์ให้หน้า (หน้าย่อด้วย rz.resolve + applyResize/resizeAndCap แล้วส่งทางเดิมของมัน)
 * ห้ามใช้: ไฟล์งานใหญ่ AI/PSD/PDF → DriveUploadBox · ช่องรูปเดี่ยวในฟอร์ม → ImageInput · แนบหลายรูปในคอมเมนต์/งาน → ImageAttach
 */
import { useRef, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useFileDrop } from "@/components/file-drop";
import { usePhotoCapture, PhotoCaptureButtons } from "@/components/photo-capture";
import { resizeResultText, type ResizeResult } from "@/lib/upload-resize-apply";
import type { UploadResize } from "./index";

export function ImageDropBox({
  rz, onFiles, busy = false, disabled = false, multiple = true, accept = "image/png,image/jpeg,image/webp", title, hint, result, resultCount = 1,
  onReject, extra, camera = true, className = "", compact = false,
}: {
  /** แถวเดียวเตี้ย ๆ — หน้าที่มีกล่องหลายใบ (วาง rz.toggle ไว้ที่เดียวบนสุดเอง) */
  compact?: boolean;
  rz: UploadResize;
  /** ไฟล์ที่ลาก/วาง/เลือก/ถ่าย (กรองชนิดแล้ว) */
  onFiles: (files: File[]) => void;
  busy?: boolean;
  disabled?: boolean;
  multiple?: boolean;
  /** ชนิดไฟล์ (ใช้ทั้งปุ่มเลือกไฟล์ และกรองตอนลากวาง) */
  accept?: string;
  title?: ReactNode;
  hint?: ReactNode;
  /** ผลการย่อล่าสุด (โชว์แถบเขียวใต้กล่อง) */
  result?: ResizeResult | null;
  resultCount?: number;
  onReject?: () => void;
  /** ของเสริมท้ายกล่อง (เช่น ปุ่ม "จากคลัง") */
  extra?: ReactNode;
  /** มือถือ: ปุ่มถ่ายรูป */
  camera?: boolean;
  className?: string;
}) {
  const t = useT();
  const lang = t("th", "en") as "th" | "en";
  const inputRef = useRef<HTMLInputElement>(null);
  const prefixes = accept.split(",").map((a) => a.trim().replace(/\*$/, "")).filter(Boolean);   // "image/*" → "image/"
  const off = disabled || busy;
  const drop = useFileDrop((files) => onFiles(multiple ? files : files.slice(0, 1)), { accept: prefixes, disabled: off, onReject });
  const cap = usePhotoCapture({ onFiles: (fs) => onFiles(multiple ? fs : fs.slice(0, 1)), maxSide: 0, multiple, disabled: off });
  const over = drop.over === "box";

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div {...drop.zone("box")}
        className={`flex items-center rounded-lg border-dashed ${compact ? "gap-2 border px-2 py-1.5 text-left" : "flex-col gap-1 border-2 p-4 text-center"} transition-colors ${over ? "border-violet-400 bg-violet-50" : "border-slate-300 bg-slate-50"} ${disabled ? "opacity-60" : ""}`}>
        <Icon value={cap.touch ? "i:camera" : "i:upload"} className={compact ? "text-violet-500" : "text-xl text-violet-500"} />
        <span className={`text-[12px] font-medium text-slate-700 ${compact ? "min-w-0 flex-1" : ""}`}>
          {busy ? t("กำลังอัป…", "Uploading…") : over ? t("ปล่อยเลย", "Drop now") : title ?? (cap.touch ? t("แตะเพื่อเลือกรูป", "Tap to choose images") : multiple ? t("ลากรูปมาวาง · หลายไฟล์ได้", "Drag images here · several at once") : t("ลากรูปมาวาง", "Drag an image here"))}
        </span>
        {!compact && !cap.touch && <span className="text-[11px] text-slate-500">{hint ?? t("หรือชี้ที่นี่แล้วกด Ctrl+V", "or point here and press Ctrl+V")}</span>}
        {!compact && <div className="mt-1.5 flex max-w-full flex-col items-center gap-1">
          <span className="text-[11px] text-slate-500">{t("ขนาดรูปรอบนี้", "Image size this time")}</span>
          {rz.toggle}
        </div>}
        <div className={`${compact ? "" : "mt-1.5 "}flex flex-wrap items-center justify-center gap-1.5`}>
          {cap.touch && camera
            ? <PhotoCaptureButtons capture={cap} size="sm" webLink={false} />
            : <button type="button" disabled={off} onClick={() => inputRef.current?.click()}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-3 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                <Icon value="i:folder" /> {t("เลือกไฟล์", "Choose files")}
              </button>}
          {extra}
        </div>
        <input ref={inputRef} type="file" accept={accept} multiple={multiple} className="hidden"
          onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) onFiles(fs); }} />
      </div>
      {result && !busy && (
        <div className="flex items-start gap-1.5 rounded-md bg-emerald-50 px-2 py-1.5 text-[11px] text-emerald-800">
          <Icon value="i:check" className="mt-px shrink-0" /><span className="min-w-0 break-words">{resizeResultText(result, lang, resultCount)}</span>
        </div>
      )}
    </div>
  );
}
