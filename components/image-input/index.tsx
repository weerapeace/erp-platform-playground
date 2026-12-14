"use client";

/**
 * ImageInput — Sprint 6
 *
 * Single image upload + preview + clear
 * Stores R2 object key in field value
 * แสดง signed URL preview ผ่าน /api/master-v2/r2-signed-url
 */

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { withImageWidth } from "@/lib/r2-image";
import { apiFetch } from "@/lib/api";
import { useFileUploadAccess } from "@/components/upload-permission";
import { AssetPicker } from "@/components/asset-picker";
import { useUploadResize, resizeAndCap, fitOriginal } from "@/components/upload-resize";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { usePhotoCapture, PhotoCaptureButtons } from "@/components/photo-capture";

interface ImageInputProps {
  value:    string | null;        // r2_key
  onChange: (r2_key: string | null) => void;
  folder?:  string;               // default: 'uploads'
  required?: boolean;
  disabled?: boolean;
  hasError?: boolean;
  compact?: boolean;              // ช่องสี่เหลี่ยมเล็ก (ลากวาง/คลิก/วาง) เช่นในแถวตาราง
}

export function ImageInput({
  value, onChange, folder = "uploads", required, disabled, hasError, compact,
}: ImageInputProps) {
  const t = useT();
  const toast = useToast();
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { uploadDisabled, uploadDeniedMessage } = useFileUploadAccess(disabled);
  const [pickerOpen, setPickerOpen] = useState(false);   // เลือกรูปจากคลังไฟล์กลาง

  // F15: ใช้ /api/r2-image proxy ตรงๆ (ไม่ติด CORS + เร็วขึ้น)
  useEffect(() => {
    setPreviewUrl(value ? `/api/r2-image?key=${encodeURIComponent(value)}` : null);
  }, [value]);

  // ขนาดรูปตอนอัป (จุด image_input · /master/storage-rules?tab=image) — ค่าเริ่ม = ไม่ย่อ (เหมือนเดิม)
  const rz = useUploadResize("image_input");
  const handleFile = async (orig: File) => {
    if (uploadDisabled) { setErr(uploadDeniedMessage ?? tr("ไม่สามารถอัปโหลดไฟล์ได้", "Can't upload files")); return; }
    setErr(null);
    const d = (orig.type || "").startsWith("image/") ? await rz.resolve() : { kind: "original" as const };
    if (!d) return;
    setUploading(true);
    try {
      // ไม่ย่อ = ส่งตัวเต็ม · ใหญ่เกินทางส่ง (~4 MB) ลดให้พอดี · ย่อ = ด้านยาวสุดตามที่ตั้ง
      const r = d.kind === "original" ? { file: (await fitOriginal(orig)).file, note: null } : await resizeAndCap(orig, d, "long");
      const file = r.file;
      if (r.note) toast.info(r.note);
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", folder);

      const res = await apiFetch("/api/admin/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (json.error) { setErr(json.error); return; }
      onChange(json.r2_key);
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  // มือถือ: ปุ่มถ่ายรูป / เลือกจากคลัง (ของกลาง photo-capture · ถาดตรวจรูป · ย่อ ≤2400px กันเกินเพดาน 5MB)
  const cap = usePhotoCapture({ onFiles: (fs) => { if (fs[0]) void handleFile(fs[0]); }, multiple: false, disabled: uploadDisabled || uploading });

  // ลากรูปมาวาง (drag & drop)
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false);
    if (uploadDisabled || uploading) return;
    const f = Array.from(e.dataTransfer.files).find((x) => x.type.startsWith("image/"));
    if (f) void handleFile(f);
  };
  // วางรูปจากคลิปบอร์ด (Ctrl+V / print screen → วาง)
  const onPaste = (e: React.ClipboardEvent) => {
    if (uploadDisabled || uploading) return;
    const items = e.clipboardData?.items ?? [];
    for (const it of items) {
      if (it.type.startsWith("image/")) {
        const f = it.getAsFile();
        if (f) { e.preventDefault(); void handleFile(f); return; }
      }
    }
  };
  // ปุ่ม "วางรูป" — อ่านรูปจากคลิปบอร์ดให้เลย (ไม่ต้องกด Ctrl+V เอง)
  const pasteFromClipboard = async () => {
    if (uploadDisabled || uploading) return;
    setErr(null);
    try {
      const clip = navigator.clipboard as Clipboard & { read?: () => Promise<ClipboardItems> };
      if (!clip?.read) { setErr(tr("เบราว์เซอร์นี้กดวางไม่ได้ — คลิกที่ช่องแล้วกด Ctrl+V แทน", "This browser can't paste via button — click the box and press Ctrl+V instead")); return; }
      const items = await clip.read();
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith("image/"));
        if (type) {
          const blob = await it.getType(type);
          void handleFile(new File([blob], `paste.${type.split("/")[1] || "png"}`, { type }));
          return;
        }
      }
      setErr(tr("ไม่พบรูปในคลิปบอร์ด — ลองพิมพ์หน้าจอ (PrtSc) ก่อน", "No image in clipboard — try a screenshot (PrtSc) first"));
    } catch {
      setErr(tr("อ่านคลิปบอร์ดไม่ได้ (ต้องอนุญาตสิทธิ์) — คลิกที่ช่องแล้วกด Ctrl+V แทน", "Can't read clipboard (permission needed) — click the box and press Ctrl+V instead"));
    }
  };

  // โหมดเล็ก (compact) — ช่องสี่เหลี่ยมจิ๋ว สำหรับวางในเซลล์ตาราง: ลากวาง/คลิก/วาง (Ctrl+V)
  if (compact) {
    return (
      <div
        tabIndex={uploadDisabled ? -1 : 0}
        onPaste={onPaste}
        onClick={() => { if (!uploadDisabled && !uploading) fileRef.current?.click(); }}
        onDragOver={(e) => { if (!uploadDisabled && !uploading) { e.preventDefault(); setDragOver(true); } }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        title={t("ลากรูปมาวาง · คลิกเลือก · วาง (Ctrl+V)", "Drag an image here · click to choose · paste (Ctrl+V)")}
        className={`relative w-10 h-10 rounded-md border-2 border-dashed flex items-center justify-center overflow-hidden cursor-pointer outline-none transition-colors ${
          dragOver ? "border-orange-400 bg-orange-50" : hasError ? "border-red-300" : "border-slate-200 hover:border-orange-300"
        } ${uploadDisabled ? "opacity-50" : ""}`}
      >
        {uploading ? (
          <span className="text-[9px] text-slate-400">…</span>
        ) : previewUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewUrl} alt="" className="w-full h-full object-cover" />
            {!disabled && (
              <button type="button" onClick={(e) => { e.stopPropagation(); onChange(null); }}
                title={t("ลบรูป", "Remove image")}
                className="absolute top-0 right-0 bg-white/85 text-red-600 text-[9px] leading-none w-3.5 h-3.5 rounded-bl flex items-center justify-center">✕</button>
            )}
          </>
        ) : (
          <span className="text-slate-300 text-base leading-none">＋</span>
        )}
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif"
          disabled={uploadDisabled || uploading}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
          className="hidden" />
      </div>
    );
  }

  return (
    <div className="mt-0.5">
      <div
        tabIndex={uploadDisabled ? -1 : 0}
        onPaste={onPaste}
        onDragOver={(e) => { if (!uploadDisabled && !uploading) { e.preventDefault(); setDragOver(true); } }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={`relative w-full rounded-md border-2 border-dashed transition-colors outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 ${
          dragOver ? "border-orange-400 bg-orange-50" : hasError ? "border-red-300" : "border-slate-200 hover:border-orange-300"
        } ${uploadDisabled ? "opacity-50" : ""}`}
        style={{ minHeight: previewUrl ? 120 : 80 }}
      >
        {previewUrl ? (
          // preview mode
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewUrl} alt="preview" className="w-full max-h-48 object-contain rounded-md bg-slate-50" />
            {!disabled && (
              <div className="absolute top-1 right-1 flex gap-1">
                <button
                  type="button"
                  onClick={() => { if (!uploadDisabled) fileRef.current?.click(); }}
                  disabled={uploading || uploadDisabled}
                  className="px-2 py-1 text-xs bg-white border border-slate-200 rounded shadow hover:bg-slate-50 disabled:opacity-50"
                >
                  {t("📷 เปลี่ยน", "📷 Change")}
                </button>
                <button
                  type="button"
                  onClick={pasteFromClipboard}
                  disabled={uploading || uploadDisabled}
                  className="px-2 py-1 text-xs bg-white border border-slate-200 rounded shadow hover:bg-slate-50 disabled:opacity-50"
                >
                  {t("📋 วาง", "📋 Paste")}
                </button>
                <button
                  type="button"
                  onClick={() => onChange(null)}
                  disabled={uploading}
                  className="px-2 py-1 text-xs bg-white border border-slate-200 text-red-600 rounded shadow hover:bg-red-50 disabled:opacity-50"
                >
                  {t("✕ ลบ", "✕ Remove")}
                </button>
              </div>
            )}
          </div>
        ) : cap.touch && !uploading ? (
          <div className="p-2.5 text-center">
            <PhotoCaptureButtons capture={cap} size="sm" />
            {required && <span className="text-[11px] text-red-500">{t("* จำเป็น", "* Required")}</span>}
          </div>
        ) : (
          // upload mode
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploadDisabled || uploading}
            className="w-full h-20 flex flex-col items-center justify-center gap-1 text-slate-500 hover:text-orange-600"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="9" cy="9" r="2" />
              <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
            </svg>
            <span className="text-xs">
              {uploading ? t("กำลังอัปโหลด...", "Uploading...") : t("คลิกเลือกรูป · ลากวาง · วาง (Ctrl+V)", "Click to choose · drag & drop · paste (Ctrl+V)")}
              {required && <span className="text-red-500 ml-1">*</span>}
            </span>
            <span className="text-[10px] text-slate-400">{t("JPG / PNG / WebP · พิมพ์หน้าจอแล้ววางได้", "JPG / PNG / WebP · screenshots can be pasted")}</span>
          </button>
        )}
      </div>

      {/* ปุ่มลัดวางรูปจากคลิปบอร์ด (คลิกที่กรอบ = เลือกไฟล์อยู่แล้ว ไม่ต้องมีปุ่มซ้ำ) */}
      {!disabled && (
        <div className="mt-1.5 flex items-center gap-2">
          <button type="button" onClick={pasteFromClipboard} disabled={uploading || uploadDisabled}
            className="h-8 px-3 text-xs font-medium border border-blue-200 rounded-md text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50">{t("📋 วางรูป (จากคลิปบอร์ด)", "📋 Paste image (from clipboard)")}</button>
          <button type="button" onClick={() => setPickerOpen(true)} disabled={uploading}
            className="h-8 px-3 text-xs font-medium border border-indigo-200 rounded-md text-indigo-700 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50">{t("📁 เลือกจากคลัง", "📁 Choose from library")}</button>
          {rz.toggle}
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        disabled={uploadDisabled || uploading}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
        }}
        className="hidden"
      />

      {cap.ui}
      {err && (
        <div className="mt-1 text-[11px] text-red-600">⚠ {err}</div>
      )}
      {uploadDeniedMessage && (
        <div className="mt-1 text-[11px] text-amber-700">{uploadDeniedMessage}</div>
      )}

      {/* เลือกรูปจากคลังไฟล์กลาง (ของกลาง) — ได้ทุกฟอร์มที่มีช่องรูป */}
      <AssetPicker open={pickerOpen} onClose={() => setPickerOpen(false)} typeFilter="image"
        title={t("เลือกรูปจากคลังไฟล์กลาง", "Choose an image from the file library")}
        onSelect={(assets) => { if (assets[0]) onChange(assets[0].r2_key); setPickerOpen(false); }} />
    </div>
  );
}

// ============================================================
// ImageCell — แสดง thumbnail ในตาราง (auto load signed URL)
// ============================================================

/**
 * F25: ImageGallery — รูปใหญ่ใน detail drawer (รองรับหลายรูป เผื่ออนาคต)
 * ตอนนี้รับ r2Key เดียว → โชว์เต็มกรอบ + คลิกเปิดเต็มจอ
 */
export function ImageGallery({ r2Key }: { r2Key: string }) {
  const [full, setFull] = useState(false);
  const src = `/api/r2-image?key=${encodeURIComponent(r2Key)}`;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        className="w-full h-full object-contain cursor-zoom-in"
        onClick={() => setFull(true)}
      />
      {full && createPortal(
        <div className="fixed inset-0 z-[110] bg-black/80 flex items-center justify-center p-8 cursor-zoom-out"
          onClick={() => setFull(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" className="max-w-full max-h-full object-contain rounded-lg shadow-2xl" />
        </div>,
        document.body,
      )}
    </>
  );
}

/**
 * F15: ImageCell ใช้ /api/r2-image?key=X (Worker proxy)
 * - ไม่ติด CORS เพราะ same-origin
 * - ไม่ต้องสร้าง signed URL ผ่าน fetch แยก (เร็วขึ้น 1 round trip)
 * - <img src> โหลดตรงจาก proxy → Cloudflare Edge cache อัตโนมัติ
 * - ยังคง lazy load ด้วย IntersectionObserver
 */
export function ImageCell({ r2Key, size = 40 }: { r2Key: string | null | undefined; size?: number }) {
  const [visible, setVisible] = useState(false);
  // F22: hover preview — hover thumbnail → รูปใหญ่เด้งลอยตามเมาส์
  const [hover, setHover] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current || visible) return;
    const obs = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); obs.disconnect(); }
    }, { rootMargin: "200px" });
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, [visible]);

  if (!r2Key) {
    return (
      <div ref={ref} className="flex items-center justify-center rounded bg-slate-100 text-slate-300" style={{ width: size, height: size }}>
        <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
        </svg>
      </div>
    );
  }

  if (!visible) {
    return <div ref={ref} className="rounded bg-slate-100 animate-pulse" style={{ width: size, height: size }} />;
  }

  const src = `/api/r2-image?key=${encodeURIComponent(r2Key)}`;
  // วาง preview ฝั่งที่ไม่ตกขอบจอ (default ขวาของ cursor, ถ้าชิดขวาจอ → ซ้าย)
  const PREVIEW = 320;
  const flipLeft = typeof window !== "undefined" && pos.x + 24 + PREVIEW > window.innerWidth;
  const px = flipLeft ? pos.x - PREVIEW - 24 : pos.x + 24;
  const py = Math.max(8, Math.min(pos.y - PREVIEW / 2, (typeof window !== "undefined" ? window.innerHeight : 800) - PREVIEW - 8));

  return (
    <div
      ref={ref}
      className="inline-block cursor-zoom-in"
      onMouseEnter={(e) => { setHover(true); setPos({ x: e.clientX, y: e.clientY }); }}
      onMouseMove={(e) => setPos({ x: e.clientX, y: e.clientY })}
      onMouseLeave={() => setHover(false)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {/* object-contain (fit): รูปไม่จัตุรัสเห็นทั้งใบ ไม่ถูกครอบตัด (เช่นโลโก้แนวนอน) · รูปจัตุรัสยังเต็มกรอบ */}
      <img
        src={src}
        alt=""
        loading="lazy"
        className="rounded object-contain border border-slate-200 bg-white"
        style={{ width: size, height: size }}
      />
      {/* F22: floating zoom preview (fixed → ลอยเหนือทุกอย่าง) */}
      {hover && createPortal(
        <div
          className="fixed z-[100] pointer-events-none rounded-lg shadow-2xl border-2 border-white bg-white overflow-hidden"
          style={{ left: px, top: py, width: PREVIEW, height: PREVIEW }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" className="w-full h-full object-contain bg-slate-50" />
        </div>,
        document.body,
      )}
    </div>
  );
}

/**
 * HoverZoomImage (ของกลาง) — รูปที่เอาเมาส์ชี้แล้วเด้งรูปใหญ่ลอยตามเมาส์
 * ใช้ครอบรูปการ์ด/thumbnail ที่อยากให้ดูใหญ่ตอน hover (คลิกยังส่งต่อไปยัง element แม่ได้ปกติ)
 */
export function HoverZoomImage({ src, alt = "", className = "", previewSize = 320 }: {
  src: string; alt?: string; className?: string; previewSize?: number;
}) {
  const [hover, setHover] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  // ซูมเฉพาะอุปกรณ์ที่มีเมาส์จริง — iPad/iPhone (สัมผัส) จะไม่เด้งรูปใหญ่ตอนแตะ (กวนเวลากดเลือกสินค้า)
  const [canHover] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches);

  const flipLeft = typeof window !== "undefined" && pos.x + 24 + previewSize > window.innerWidth;
  const px = flipLeft ? pos.x - previewSize - 24 : pos.x + 24;
  const py = Math.max(8, Math.min(pos.y - previewSize / 2, (typeof window !== "undefined" ? window.innerHeight : 800) - previewSize - 8));

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={withImageWidth(src, 512) ?? src} alt={alt} className={className} loading="lazy" decoding="async"
        onMouseEnter={canHover ? (e) => { setHover(true); setPos({ x: e.clientX, y: e.clientY }); } : undefined}
        onMouseMove={canHover ? (e) => setPos({ x: e.clientX, y: e.clientY }) : undefined}
        onMouseLeave={canHover ? () => setHover(false) : undefined} />
      {canHover && hover && createPortal(
        <div className="fixed z-[120] pointer-events-none rounded-lg shadow-2xl border-2 border-white bg-white overflow-hidden"
          style={{ left: px, top: py, width: previewSize, height: previewSize }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withImageWidth(src, previewSize * 2) ?? src} alt="" className="w-full h-full object-contain bg-slate-50" />
        </div>,
        document.body,
      )}
    </>
  );
}
