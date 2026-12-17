"use client";

// ============================================================
// ImageAttach (ของกลาง) — แนบรูปหลายรูป: ลากวาง / Ctrl+V / เลือกไฟล์
// ย่อขนาด ≤ 1600px อัตโนมัติก่อนอัปขึ้น R2 (คมพอสำหรับโพสต์/พิมพ์ย่อ) แล้วเรียก onAttach เก็บเป็น attachment
// รูปที่มีในคลังแล้ว → ถาม "ใช้รูปเดิม / อัปโหลดใหม่" ก่อนส่ง (components/duplicate-upload) — ใช้กับ ImageAttach + ImageAttachKeys
// ระหว่างอัป → ของกลาง UploadProgress (ขั้น ย่อรูป/ตรวจซ้ำ/อัปโหลด + รูปที่เท่าไร) แทนข้อความ "กำลังอัปโหลด..."
// 📁 ปุ่ม "เลือกจากคลังรูป" (เจ้าของสั่ง 2026-12-04) = ของกลาง AssetPicker · เลือกหลายรูป เรียงตามที่กด · รูปที่แนบแล้วขึ้นป้าย "แนบแล้ว" + ข้ามให้
//   จำอัลบั้มล่าสุดต่อจุด (libraryKey ไม่ใส่ = ใช้ folder) · usage = บันทึก "รูปนี้ถูกใช้ที่ไหน" ในคลัง · library={false} = ซ่อนปุ่ม (ช่องที่ต้องการรูปถ่ายใหม่ เช่น หลักฐาน)
// ============================================================

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import type { AssetRow } from "@/app/api/assets/shared";
import { splitLibraryPicks } from "@/lib/library-picks";
import { useUploadResize, fitOriginal, capFileSize } from "@/components/upload-resize";
import { capNoteText } from "@/lib/image-upload-rules";
import type { ResizeDecision } from "@/lib/image-upload-rules";
import { ImageLightbox } from "@/components/image-lightbox";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
// ⚠️ import วนกัน (duplicate-upload ใช้ prepareResizedImage/uploadPreparedImage จากไฟล์นี้) — ปลอดภัยเพราะเรียกใช้ในฟังก์ชันเท่านั้น ไม่มีโค้ดระดับบนสุดที่ใช้ของอีกไฟล์
import { askDuplicateUploads, uploadImagesWithDupCheck } from "@/components/duplicate-upload";
import { UploadProgress, imageStepProgress, type UploadProgressState } from "@/components/upload-progress";
import { imageOpenErrorFor, toDecodableImage } from "@/lib/image-decode";
// ⚠️ import วนกัน (photo-capture ใช้ prepareResizedImage จากไฟล์นี้) — ปลอดภัย เรียกใช้ในฟังก์ชันเท่านั้น
import { usePhotoCapture, PhotoCaptureButtons } from "@/components/photo-capture";

type Img = { id: string; r2_key: string | null; file_name?: string | null };
type ToastFn = (type: "success" | "error" | "info", m: string) => void;

// ตัวเลือกคลังกลาง — โหลดแยกชิ้นตอนกดปุ่ม (ไม่ถ่วงทุกหน้าที่มีช่องแนบรูป)
const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });

/** บันทึก "รูปในช่องนี้ถูกใช้ที่ record ไหน" ในคลังกลาง (กันรูปที่ยังใช้อยู่ถูกลบจากคลัง) — field = ชื่อช่อง */
export type ImageAttachUsage = { module: string; recordId: string; recordLabel?: string; field?: string };

// sync แบบ declarative ทุกครั้งที่ชุดรูปเปลี่ยน (ไม่ยิงตอนเปิดครั้งแรก) · best-effort: ไม่มีสิทธิ์/ล่ม = เงียบ ไม่กระทบการแนบรูป
function useAssetUsageSync(usage: ImageAttachUsage | undefined, keys: string[]) {
  const sig = keys.join("|");
  const first = useRef(true);
  const id = usage ? `${usage.module}:${usage.recordId}:${usage.field ?? ""}` : "";
  const usageRef = useRef(usage); usageRef.current = usage;
  const keysRef = useRef(keys); keysRef.current = keys;
  useEffect(() => { first.current = true; }, [id]);
  useEffect(() => {
    const u = usageRef.current;
    if (!u) return;
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => {
      void apiFetch("/api/assets/usages", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ module: u.module, record_id: u.recordId, record_label: u.recordLabel ?? null, field: u.field ?? null, asset_ids: [], r2_keys: keysRef.current }),
      }).catch(() => {});
    }, 800);
    return () => clearTimeout(t);
  }, [sig, id]);
}

/** ปุ่ม "เลือกจากคลังรูป" (PC = ลิงก์ข้าง "เลือกไฟล์" · มือถือ = ปุ่มเต็มแถวใต้ปุ่มถ่ายรูป) */
function LibraryButton({ touch, onClick, disabled }: { touch: boolean; onClick: () => void; disabled?: boolean }) {
  const t = useT();
  return touch
    ? <button type="button" onClick={onClick} disabled={disabled} className="mt-1.5 w-full h-9 rounded-lg border border-violet-200 bg-violet-50 text-violet-700 text-xs font-medium disabled:opacity-50">📁 {t("เลือกจากคลังรูป", "Pick from library")}</button>
    : <button type="button" onClick={onClick} disabled={disabled} className="ml-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-violet-700 hover:bg-violet-100 disabled:opacity-50">📁 {t("เลือกจากคลังรูป", "Pick from library")}</button>;
}

export { splitLibraryPicks };

// เตรียมไฟล์ตามกฎขนาดรูปตอนอัป (spot image_attach) · เก็บต้นฉบับ = ไม่ย่อ แต่ลดให้พอดีทางส่ง ~4 MB (บอกผู้ใช้)
async function prepareByDecision(f: File, d: ResizeDecision, fallbackMax: number, note: (m: string) => void): Promise<File> {
  if (d.kind === "original") {
    const fit = await fitOriginal(await toDecodableImage(f));
    if (fit.shrunk) note(tr(`${f.name}: ไฟล์ใหญ่เกิน 4 MB — ลดขนาดให้พอดีแล้ว`, `${f.name}: over 4 MB — reduced to fit`));
    return fit.file;
  }
  const resized = await prepareResizedImage(f, d.px ?? fallbackMax, { quality: d.quality / 100 });
  if (!d.maxKb) return resized;
  const c = await capFileSize(resized, { maxKb: d.maxKb, startQuality: d.quality, minQuality: d.minQuality });   // ไฟล์ไม่เกินที่ตั้ง
  if (c.capped) note(capNoteText(f.name, c.capped, d.maxKb));
  return c.file;
}

// ย่อรูปให้ด้านยาวสุด ≤ max (คงสัดส่วน) → คืน Blob
// เปิดไม่ได้ = ImageOpenError บอกสาเหตุ (ไฟล์ว่าง/อ่านไม่ได้/TIFF/PSD/ไฟล์เสีย…) · HEIC แปลงเป็น JPG ก่อน — lib/image-decode
async function resizeImage(original: File, max = 1600, forceJpeg = false, quality = 0.85): Promise<{ blob: Blob; type: string }> {
  const file = await toDecodableImage(original);
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(null); i.src = url; })
      .catch(async () => { throw await imageOpenErrorFor(original); });
    let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (w > max || h > max) { const r = Math.min(max / w, max / h); w = Math.round(w * r); h = Math.round(h * r); }
    const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
    const type = file.type === "image/png" && !forceJpeg ? "image/png" : "image/jpeg";
    const ctx = canvas.getContext("2d");
    if (ctx) {
      if (type === "image/jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h); }   // JPEG ไม่มีพื้นใส — พื้นโปร่งของ PNG/WebP เป็นขาว (ไม่ใช่ดำ)
      ctx.drawImage(img, 0, 0, w, h);
    }
    const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b ?? file), type, quality));
    return { blob, type };
  } finally { URL.revokeObjectURL(url); }
}

// ของกลาง: ย่อรูป (≤max) → ไฟล์ที่พร้อมส่ง (ยังไม่อัป) — แยกไว้ให้ตรวจรูปซ้ำในคลังก่อนส่งได้ (components/duplicate-upload)
//   opts.jpeg = แปลงเป็น JPEG ทุกไฟล์ (ค่าเดิม: PNG คงเป็น PNG) — ใช้ที่หน้า SAMPLE Images
export async function prepareResizedImage(file: File, max = 1600, opts?: { jpeg?: boolean; quality?: number }): Promise<File> {
  const { blob, type } = await resizeImage(file, max, !!opts?.jpeg, opts?.quality ?? 0.85);
  const name = file.name.replace(/\.[^.]+$/, "") + (type === "image/png" ? ".png" : ".jpg");
  return new File([blob], name, { type });
}

// ของกลาง: อัปไฟล์ที่ย่อแล้วขึ้น R2 (เข้าคลังกลางอัตโนมัติ) → คืน r2_key · fileName = ชื่อไฟล์เดิมของผู้ใช้
export async function uploadPreparedImage(prepared: File, opts?: { folder?: string; fileName?: string }): Promise<{ r2_key: string; file_name: string; content_type: string; size_bytes: number }> {
  const fd = new FormData();
  fd.append("file", prepared);
  fd.append("folder", opts?.folder ?? "creative-tasks");
  const res = await apiFetch("/api/admin/upload", { method: "POST", body: fd });
  // เซิร์ฟเวอร์ตอบไม่ใช่ JSON (เช่น หมดเวลา/ไฟล์ใหญ่เกิน) → บอกเป็นภาษาคน แทน "Unexpected token…"
  const j = await res.json().catch(() => null);
  if (!j) throw new Error(res.status === 413 ? tr("ไฟล์ใหญ่เกินที่ส่งได้ — ลองย่อรูปก่อน", "File too large to send — try shrinking the image first") : tr(`ส่งไฟล์ไม่สำเร็จ (รหัส ${res.status}) — ลองลงซ้ำ`, `Upload failed (code ${res.status}) — try again`));
  if (j.error) throw new Error(j.error);
  return { r2_key: j.r2_key as string, file_name: opts?.fileName ?? prepared.name, content_type: (j.content_type as string) || prepared.type, size_bytes: (j.size as number) ?? prepared.size };
}

// ของกลาง: ย่อรูป (≤max) แล้วอัปขึ้น R2 → คืน r2_key (ใช้ซ้ำได้ทั้ง ImageAttach + ฟอร์มสร้าง SKU)
export async function uploadResizedImage(file: File, opts?: { folder?: string; max?: number }): Promise<{ r2_key: string; file_name: string; content_type: string; size_bytes: number }> {
  const prepared = await prepareResizedImage(file, opts?.max ?? 1600);
  return uploadPreparedImage(prepared, { folder: opts?.folder, fileName: file.name });
}

export function ImageAttach({ images, onAttach, onDelete, pushToast, maxSize = 1600, hideList = false, library = true, libraryKey, usage, contextLabel, inbox, onInboxTaken, parentDrop = false }: {
  images: Img[];
  /** รูปที่หน้าแม่รับมาเอง (เช่น ลากไฟล์ลงทั้งการ์ด) → ส่งเข้าช่องนี้ให้ย่อ/ตรวจซ้ำ/อัปตามทางเดิม · n เปลี่ยน = ชุดใหม่ */
  inbox?: { files: File[]; n: number } | null;
  /** เรียกตอนรับชุด inbox แล้ว — หน้าแม่ควรตั้ง inbox เป็น null */
  onInboxTaken?: () => void;
  /** true = หน้าแม่รับลากวางเอง (กรอบนี้ไม่รับ drop ซ้อน · วิดีโอที่ลากมาจะได้ไม่หายในกรอบรูป) */
  parentDrop?: boolean;
  /** original = ไฟล์ต้นฉบับก่อนย่อ (เช่น ป๊อปโพสต์ส่งต้นฉบับต่อขึ้น Google Drive) — ไม่ใช้ก็ไม่ต้องรับ */
  onAttach: (r: { r2_key: string; file_name: string; content_type: string; size_bytes: number }, original?: File) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  pushToast: ToastFn;
  maxSize?: number;   // ด้านยาวสุดที่ย่อก่อนอัป (ดีฟอลต์ 1600)
  hideList?: boolean; // true = โชว์แค่ช่องอัปโหลด (รูปไปโชว์ที่อื่นแล้ว เช่น คลังรูปของคอนเทนต์ — กันโชว์ซ้ำ)
  library?: boolean;  // false = ซ่อนปุ่ม "เลือกจากคลังรูป" (ช่องที่ต้องการรูปถ่ายใหม่เท่านั้น)
  libraryKey?: string; // ชื่อจุด สำหรับจำอัลบั้มล่าสุด/อัลบั้มโปรด (ไม่ใส่ = "image-attach")
  usage?: ImageAttachUsage; // บันทึก "รูปนี้ถูกใช้ที่ไหน" ในคลังกลาง
  contextLabel?: string;    // บอกในตัวเลือกคลังว่าเลือกให้อะไร เช่น เลขงาน
}) {
  const t = useT();
  const [up, setUp] = useState<UploadProgressState | null>(null);   // กำลังอัป → ของกลาง UploadProgress
  const [lbIndex, setLbIndex] = useState(-1);   // รูปที่กำลังเปิดดูเต็มจอ (-1 = ปิด)
  const [libOpen, setLibOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const keys = images.flatMap((im) => (im.r2_key ? [im.r2_key] : []));
  useAssetUsageSync(usage, keys);
  const rz = useUploadResize("image_attach", { fallbackPx: maxSize });   // ขนาดรูปตอนอัป (/master/storage-rules?tab=image)

  // เลือกจากคลัง → แนบทีละรูปตามลำดับที่กด · รูปที่อยู่ในช่องแล้วข้าม
  const attachFromLibrary = async (assets: AssetRow[]) => {
    setLibOpen(false);
    const { fresh, skipped } = splitLibraryPicks(assets, keys);
    if (skipped) pushToast("info", tr(`ข้าม ${skipped} รูปที่แนบอยู่แล้ว`, `Skipped ${skipped} already attached`));
    for (const [i, a] of fresh.entries()) {
      setUp({ label: tr("กำลังแนบรูปจากคลัง", "Attaching from library"), name: a.file_name || a.title, count: { current: i + 1, total: fresh.length }, pct: fresh.length > 1 ? Math.round((i / fresh.length) * 100) : null });
      try { await onAttach({ r2_key: a.r2_key, file_name: a.file_name || a.title, content_type: a.content_type || "image/jpeg", size_bytes: a.size_bytes ?? 0 }); }
      catch (e) { pushToast("error", tr("แนบรูปไม่สำเร็จ: ", "Attach failed: ") + (e as Error).message); }
    }
    setUp(null);
  };

  // รูปที่มีในคลังแล้ว → ถาม "ใช้รูปเดิม / อัปโหลดใหม่" ก่อนส่ง (ของกลาง uploadImagesWithDupCheck) · รูปที่แนบอยู่แล้ว → เสนอ "ข้าม"
  const handleFiles = async (files: FileList | File[]) => {
    const imgs = Array.from(files).filter((f) => f && f.type.startsWith("image/")) as File[];
    if (!imgs.length) return;
    const d = await rz.resolve();
    if (!d) return;
    try {
      const cands: { file: File; original: File }[] = [];
      for (const [i, f] of imgs.entries()) {
        setUp(imageStepProgress("prepare", f, i + 1, imgs.length));
        try { cands.push({ file: await prepareByDecision(f, d, maxSize, (m) => pushToast("info", m)), original: f }); }
        catch (e) { pushToast("error", tr("อัปโหลดรูปไม่สำเร็จ: ", "Image upload failed: ") + (e as Error).message); }
      }
      if (cands.length) setUp(imageStepProgress("check", cands[0].original, 1, cands.length));
      // onAttach ต้องได้ชื่อไฟล์/ชนิด/ขนาดต่อรูป → ใช้ askDuplicateUploads (ได้แผนต่อไฟล์) แทนทางลัดที่คืนแค่ key
      const plan = await askDuplicateUploads(cands, { existingKeys: images.flatMap((im) => (im.r2_key ? [im.r2_key] : [])) });
      const toSend = (plan ?? []).filter((p) => !p.reuse).length;
      let sent = 0;
      for (const { item, reuse } of plan ?? []) {
        try {
          if (!reuse) setUp(imageStepProgress("upload", item.original, ++sent, toSend));
          await onAttach(reuse
            ? { r2_key: reuse.r2_key, file_name: item.original.name, content_type: item.file.type, size_bytes: reuse.size_bytes ?? item.file.size }
            : await uploadPreparedImage(item.file, { folder: "creative-tasks", fileName: item.original.name }), item.original);
        } catch (e) { pushToast("error", tr("อัปโหลดรูปไม่สำเร็จ: ", "Image upload failed: ") + (e as Error).message); }
      }
    } catch (e) { pushToast("error", tr("อัปโหลดรูปไม่สำเร็จ: ", "Image upload failed: ") + (e as Error).message); }
    finally { setUp(null); }
  };

  // วางรูปจากคลิปบอร์ด (Ctrl+V) ขณะ component นี้แสดงอยู่
  const handleRef = useRef(handleFiles); handleRef.current = handleFiles;
  // รูปจากหน้าแม่ (inbox) — ทำชุดละครั้ง
  const inboxDone = useRef(0);
  useEffect(() => {
    if (!inbox || inbox.n === inboxDone.current || !inbox.files.length) return;
    inboxDone.current = inbox.n;
    onInboxTaken?.();   // หน้าแม่ล้างชุดนี้ทิ้ง — ปิด/เปิดช่องใหม่จะไม่อัปซ้ำ
    void handleRef.current(inbox.files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inbox]);
  // มือถือ: ปุ่มถ่ายรูป/เลือกจากคลัง (ของกลาง photo-capture) · ช่องนี้ย่อรูปเองอยู่แล้ว → maxSide 0
  const cap = usePhotoCapture({ onFiles: (fs) => handleFiles(fs), maxSide: 0 });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;   // ช่องอื่น (เช่น useFileDrop ของหน้าแม่) รับไปแล้ว — กันอัปซ้ำ
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName ?? "")) return;
      const fs = Array.from(e.clipboardData?.items ?? []).map((i) => i.getAsFile()).filter((f): f is File => !!f && f.type.startsWith("image/"));
      if (fs.length) { e.preventDefault(); void handleRef.current(fs); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  return (
    <div>
      <div
        onDragOver={parentDrop ? undefined : (e) => e.preventDefault()}
        onDrop={parentDrop ? undefined : (e) => { e.preventDefault(); if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files); }}
        className="border border-dashed border-slate-300 rounded-lg p-2.5 text-center text-xs text-slate-400">
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) void handleFiles(e.target.files); e.target.value = ""; }} />
        {up ? <UploadProgress {...up} className="text-left" /> : cap.touch ? <><PhotoCaptureButtons capture={cap} size="sm" />{library && <LibraryButton touch onClick={() => setLibOpen(true)} />}<div className="mt-1.5">{rz.toggle}</div></> : <>📎 {t("ลากรูปมาวาง · วาง Ctrl+V ·", "Drag images · paste Ctrl+V ·")} <button onClick={() => fileRef.current?.click()} className="text-violet-700 underline">{t("เลือกไฟล์", "choose files")}</button>{library && <LibraryButton touch={false} onClick={() => setLibOpen(true)} />} {rz.toggle} <PhotoCaptureButtons capture={cap} className="ml-1" /></>}
        {cap.ui}
        {libOpen && <AssetPicker open onClose={() => setLibOpen(false)} multiple typeFilter="image" rememberAlbum
          title={t("เลือกรูปจากคลัง", "Pick images from library")} favoriteKey={libraryKey ?? "image-attach"}
          contextLabel={contextLabel} markedKeys={keys} onSelect={(a) => void attachFromLibrary(a)} />}
      </div>
      {!hideList && images.length > 0 && (
        <div className="grid grid-cols-4 gap-2 mt-2">
          {images.map((im, i) => (
            <div key={im.id} className="relative group">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/r2-image?key=${encodeURIComponent(im.r2_key ?? "")}&w=320`} alt={im.file_name ?? ""} onClick={() => setLbIndex(i)} title={t("กดเพื่อดูเต็มจอ", "Click to view full screen")} className="w-full h-20 object-cover rounded-lg border border-slate-200 cursor-zoom-in" />
              <button onClick={() => void onDelete(im.id)} title={t("ลบรูป", "Delete image")} className="absolute top-0.5 right-0.5 h-5 w-5 flex items-center justify-center bg-white/90 rounded-full text-red-500 text-xs [@media(hover:hover)]:opacity-0 group-hover:opacity-100 shadow">✕</button>
            </div>
          ))}
        </div>
      )}
      <ImageLightbox images={images.map((im) => ({ url: `/api/r2-image?key=${encodeURIComponent(im.r2_key ?? "")}&w=1600`, label: im.file_name }))} index={lbIndex} onClose={() => setLbIndex(-1)} onIndex={setLbIndex} />
    </div>
  );
}

// ============================================================
// ImageAttachKeys (ของกลาง) — แนบรูปหลายรูปแบบเก็บเป็น "array ของ r2_key" (ไม่ผูกตาราง attachment)
// เหมาะกับ field ในฟอร์ม/หน้ารายละเอียด (เช่น รูปประกอบบรีฟของงาน) · ย่อ ≤maxSize อัตโนมัติ · ลาก/วาง/เลือกไฟล์
// ============================================================
export function ImageAttachKeys({ value, onChange, folder = "creative-tasks", maxSize = 1600, disabled, library = true, libraryKey, usage, contextLabel }: {
  value: string[];
  onChange: (keys: string[]) => void;
  folder?: string;
  maxSize?: number;
  disabled?: boolean;
  library?: boolean;   // false = ซ่อนปุ่ม "เลือกจากคลังรูป"
  libraryKey?: string; // ชื่อจุด สำหรับจำอัลบั้มล่าสุด (ไม่ใส่ = folder)
  usage?: ImageAttachUsage;
  contextLabel?: string;
}) {
  const t = useT();
  const [libOpen, setLibOpen] = useState(false);
  useAssetUsageSync(usage, value);
  const rz = useUploadResize("image_attach", { fallbackPx: maxSize });
  const [up, setUp] = useState<UploadProgressState | null>(null);   // กำลังอัป → ของกลาง UploadProgress
  const [err, setErr] = useState<string | null>(null);
  const [lbIndex, setLbIndex] = useState(-1);
  const fileRef = useRef<HTMLInputElement>(null);
  const valRef = useRef(value); valRef.current = value;

  const handleFiles = async (files: FileList | File[]) => {
    if (disabled) return;
    const imgs = Array.from(files).filter((f) => f && f.type.startsWith("image/")) as File[];
    if (!imgs.length) return;
    setErr(null);
    const d = await rz.resolve();
    if (!d) return;
    // รูปที่มีในคลังแล้ว → ถาม "ใช้รูปเดิม / อัปโหลดใหม่" ก่อนส่ง (ของกลาง uploadImagesWithDupCheck) · รูปที่อยู่ในช่องนี้แล้ว → เสนอ "ข้าม"
    try {
      const r = await uploadImagesWithDupCheck(imgs, {
        folder, max: maxSize, existingKeys: valRef.current,
        prepare: (f) => prepareByDecision(f, d, maxSize, (m) => setErr(m)),
        onError: (_, e) => setErr(tr("อัปโหลดรูปไม่สำเร็จ: ", "Image upload failed: ") + e.message),
        onProgress: setUp,
      });
      if (r?.keys.length) onChange([...valRef.current, ...r.keys]);
    } catch (e) { setErr(tr("อัปโหลดรูปไม่สำเร็จ: ", "Image upload failed: ") + (e as Error).message); }
    finally { setUp(null); }
  };

  // วางรูปจากคลิปบอร์ด (Ctrl+V) ขณะ component นี้แสดง (ไม่ดักตอนพิมพ์ใน input/textarea)
  const handleRef = useRef(handleFiles); handleRef.current = handleFiles;
  // มือถือ: ปุ่มถ่ายรูป/เลือกจากคลัง (ของกลาง photo-capture) · ช่องนี้ย่อรูปเองอยู่แล้ว → maxSide 0
  const cap = usePhotoCapture({ onFiles: (fs) => handleFiles(fs), maxSide: 0, disabled });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (disabled) return;
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName ?? "")) return;
      const fs = Array.from(e.clipboardData?.items ?? []).map((i) => i.getAsFile()).filter((f): f is File => !!f && f.type.startsWith("image/"));
      if (fs.length) { e.preventDefault(); void handleRef.current(fs); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [disabled]);

  const removeAt = (i: number) => onChange(value.filter((_, j) => j !== i));

  return (
    <div>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files); }}
        className="border border-dashed border-slate-300 rounded-lg p-2.5 text-center text-xs text-slate-400">
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) void handleFiles(e.target.files); e.target.value = ""; }} />
        {up ? <UploadProgress {...up} className="text-left" /> : cap.touch ? <><PhotoCaptureButtons capture={cap} size="sm" />{library && !disabled && <LibraryButton touch onClick={() => setLibOpen(true)} />}{!disabled && <div className="mt-1.5">{rz.toggle}</div>}</> : <>📎 {t("ลากรูปมาวาง · วาง Ctrl+V ·", "Drag images · paste Ctrl+V ·")} <button type="button" onClick={() => fileRef.current?.click()} className="text-violet-700 underline">{t("เลือกไฟล์", "choose files")}</button>{library && !disabled && <LibraryButton touch={false} onClick={() => setLibOpen(true)} />} {rz.toggle} <PhotoCaptureButtons capture={cap} className="ml-1" /></>}
        {cap.ui}
      </div>
      {libOpen && <AssetPicker open onClose={() => setLibOpen(false)} multiple typeFilter="image" rememberAlbum
        title={t("เลือกรูปจากคลัง", "Pick images from library")} favoriteKey={libraryKey ?? `image-attach:${folder}`}
        contextLabel={contextLabel} markedKeys={value}
        onSelect={(assets) => {
          setLibOpen(false);
          const { fresh, skipped } = splitLibraryPicks(assets, valRef.current);
          setErr(skipped ? tr(`ข้าม ${skipped} รูปที่อยู่ในช่องแล้ว`, `Skipped ${skipped} already added`) : null);
          if (fresh.length) onChange([...valRef.current, ...fresh.map((a) => a.r2_key)]);
        }} />}
      {err && <p className="text-[11px] text-red-500 mt-1">{err}</p>}
      {value.length > 0 && (
        <div className="grid grid-cols-4 gap-2 mt-2">
          {value.map((k, i) => (
            <div key={`${k}-${i}`} className="relative group">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/r2-image?key=${encodeURIComponent(k)}&w=320`} alt="" onClick={() => setLbIndex(i)} title={t("กดเพื่อดูเต็มจอ", "Click to view full screen")} className="w-full h-20 object-cover rounded-lg border border-slate-200 cursor-zoom-in" />
              {!disabled && <button type="button" onClick={() => removeAt(i)} title={t("ลบรูป", "Delete image")} className="absolute top-0.5 right-0.5 h-5 w-5 flex items-center justify-center bg-white/90 rounded-full text-red-500 text-xs [@media(hover:hover)]:opacity-0 group-hover:opacity-100 shadow">✕</button>}
            </div>
          ))}
        </div>
      )}
      <ImageLightbox images={value.map((k) => ({ url: `/api/r2-image?key=${encodeURIComponent(k)}&w=1600` }))} index={lbIndex} onClose={() => setLbIndex(-1)} onIndex={setLbIndex} />
    </div>
  );
}
