"use client";
/**
 * 🖼 การ์ดรูปพรีวิวไฟล์งาน + ปุ่มแนบรูปพรีวิว — ของกลาง (SAMPLE Images รอบ 4 · 2026-12-09 · คู่กับ lib/file-preview)
 *   FilePreviewBadge  = ป้ายมุมรูป: ชนิดไฟล์ (PDF/AI/EPS/PSD) · ชื่อไฟล์ · ขนาด (สเปก: ทุกไฟล์มีป้ายนี้ทับมุมพรีวิว)
 *   FilePreviewThumb  = รูปพรีวิว + ป้าย + (ยังไม่มีพรีวิว) แถบเตือน "สร้างรูปพรีวิวไม่ได้" + ปุ่มแนบรูปพรีวิว
 *   AttachPreviewButton = ปุ่มเลือกรูปจากเครื่องมาเป็นพรีวิว (ส่งไฟล์กลับทาง onPick — คนเรียกอัป/บันทึกเอง)
 *   ใช้ที่: หน้า SAMPLE Images · ห้องใบเสนอราคา/ใบสั่งขาย (ไฟล์แนบจากลูกค้า)
 *   ไม่ทำ: ทำพรีวิว/อัปโหลด — ทำพรีวิวใช้ makeFilePreview (lib/file-preview)
 */
import { useRef, type ReactNode } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { fileSizeText } from "@/lib/customer-files";

const extOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toUpperCase();

export function FilePreviewBadge({ name, ext, size, className = "" }: { name: string; ext?: string | null; size?: number | null; className?: string }) {
  const kind = (ext || extOf(name)).toUpperCase();
  return (
    <span className={`pointer-events-none inline-flex max-w-full items-center gap-1 rounded-md bg-white/95 px-1.5 py-0.5 text-[10.5px] text-slate-700 shadow-sm ${className}`} title={name}>
      {kind && <b className="shrink-0 rounded bg-slate-800 px-1 text-[9.5px] font-semibold text-white">{kind}</b>}
      <span className="truncate">{name}</span>
      {size ? <span className="shrink-0 text-slate-400">{fileSizeText(size)}</span> : null}
    </span>
  );
}

export function AttachPreviewButton({ onPick, busy, className = "", children }: { onPick: (file: File) => void; busy?: boolean; className?: string; children?: ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPick(f); }} />
      <button type="button" disabled={busy} onClick={(e) => { e.stopPropagation(); ref.current?.click(); }}
        className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 text-[12.5px] font-medium text-amber-800 hover:bg-amber-50 disabled:opacity-60 sm:h-8 ${className}`}>
        <Icon value="i:photo" />{busy ? t("กำลังแนบ…", "Attaching…") : children ?? t("แนบรูปพรีวิว", "Attach preview")}
      </button>
    </>
  );
}

export function FilePreviewThumb({ src, name, ext, size, missing, onAttach, attaching, className = "" }: {
  src: string | null; name: string; ext?: string | null; size?: number | null;
  /** ยังไม่มีรูปพรีวิวจริง (ทำไม่ได้) → แถบเตือน + ปุ่มแนบ (ถ้าส่ง onAttach) */
  missing?: boolean; onAttach?: (file: File) => void; attaching?: boolean; className?: string;
}) {
  const t = useT();
  return (
    <div className={`relative overflow-hidden rounded-lg bg-slate-50 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt={name} loading="lazy" draggable={false} className="aspect-square w-full object-contain" /> : <div className="flex aspect-square w-full items-center justify-center text-3xl text-slate-300"><Icon value="i:file" /></div>}
      <FilePreviewBadge name={name} ext={ext} size={size} className="absolute left-1.5 top-1.5 max-w-[calc(100%-12px)]" />
      {missing && (
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-1 bg-amber-50/95 p-2 text-center text-[11.5px] text-amber-800">
          <span className="inline-flex items-center gap-1"><Icon value="i:alert-triangle" />{t("สร้างรูปพรีวิวไม่ได้", "Couldn't make a preview")}</span>
          {onAttach && <AttachPreviewButton onPick={onAttach} busy={attaching} />}
        </div>
      )}
    </div>
  );
}
