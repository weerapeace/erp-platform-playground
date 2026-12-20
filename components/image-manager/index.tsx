"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import type { Attachment, AttachmentsResponse } from "@/app/api/attachments/route";
import { ImageMarkupButton } from "@/components/image-markup-editor";
import { apiFetch } from "@/lib/api";
import { withImageWidth } from "@/lib/r2-image";
import { uploadGalleryFile } from "@/lib/gallery-upload";
import { useUploadResize } from "@/components/upload-resize";
import dynamic from "next/dynamic";
// ⚡ ตัวเลือกจากคลังกลาง (~38KB) โหลดตอนกดปุ่ม "คลัง" ครั้งแรก — ไม่ถ่วงทุกหน้าที่มีช่องรูป (ตรวจความเร็ว 2026-12-07)
const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });
import { ConfirmDialog } from "@/components/modal";
import { useAuth } from "@/components/auth";
import { canDeleteAttachment } from "@/lib/attachment-delete-perm";
import { copyImageToClipboard, downloadImageAsJpg, canCopyImage } from "@/lib/image-clipboard";
import { ImageThumbnail, printImageWindow } from "./thumbnail";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
// รูปย่อแยกไฟล์แล้ว (เบา) — export ต่อให้ที่เคย import จากที่นี่ใช้ได้เหมือนเดิม · ที่ใหม่ควร import จาก "@/components/image-manager/thumbnail"
export { ImageThumbnail, printImageWindow };

// ============================================================
// ImageThumbnail — รูปเล็กในตาราง + hover ขยาย (component กลาง)
//   enlargeable = คลิกแล้วเปิดเต็มจอ (lightbox) + ปุ่มพิมพ์เฉพาะรูป (opt-in ไม่กระทบที่อื่น)
// ============================================================

// ปุ่มคัดลอกรูปลงคลิปบอร์ด (ของกลาง · ใช้ helper lib/image-clipboard) — โชว์ ✓ ชั่วครู่ · ซ่อนถ้าเบราว์เซอร์ไม่รองรับ
function CopyImgBtn({ url, className }: { url: string; className?: string }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "ok" | "err">("idle");
  if (!canCopyImage()) return null;
  const onClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try { await copyImageToClipboard(url); setState("ok"); } catch { setState("err"); }
    setTimeout(() => setState("idle"), 1400);
  };
  return (
    <button type="button" onClick={onClick} title={t("คัดลอกรูปลงคลิปบอร์ด (Ctrl+V วางได้)", "Copy image to clipboard (paste with Ctrl+V)")} className={className}>
      {state === "ok" ? t("✓ คัดลอกแล้ว", "✓ Copied") : state === "err" ? t("✕ คัดลอกไม่ได้", "✕ Copy failed") : t("📋 คัดลอก", "📋 Copy")}
    </button>
  );
}

// ปุ่มดาวน์โหลดรูปเป็น JPG (ของกลาง) — fallback เปิดแท็บใหม่ถ้า export ไม่ได้
function DownloadJpgBtn({ url, filename, className }: { url: string; filename: string; className?: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const onClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try { await downloadImageAsJpg(url, filename); } catch { window.open(url, "_blank"); }
    finally { setBusy(false); }
  };
  return (
    <button type="button" onClick={onClick} disabled={busy} title={t("ดาวน์โหลดรูปเป็น JPG", "Download image as JPG")} className={className}>
      {busy ? "…" : "⬇ JPG"}
    </button>
  );
}

// ============================================================
// ImageManager — อัปโหลด/จัดการรูป-ไฟล์ (component กลาง)
// เก็บไฟล์ที่ Cloudflare R2 ผ่าน API route
// ใช้ได้ทุก entity: product, PR, ฯลฯ
// ============================================================

const isImage = (ct: string | null) => !!ct && ct.startsWith("image/");

export function ImageManager({
  entityType, entityId, actor, readonly = false,
  maxItems = 0,
  maxSizeBytes = 10 * 1024 * 1024,
  imageOnly = false,
  title,
  description,
  layout = "grid",
  fallbackImageUrl = null,
  fallbackLabel,
  onCountChange,
  extraTiles,
  itemMenu,
  itemBadge,
}: {
  entityType: string;
  entityId:   string;
  actor?:     string;
  readonly?:  boolean;
  maxItems?: number;
  maxSizeBytes?: number;
  imageOnly?: boolean;
  title?: string;
  description?: string;
  /** "grid" (เริ่มต้น) = กริดเต็มความกว้าง · "gallery" = รูปย่อฝั่งซ้าย + พรีวิวใหญ่ฝั่งขวา */
  layout?: "grid" | "gallery";
  /** รูปตัวอย่าง (read-only) โชว์เมื่อยังไม่มีรูปจริง เช่น Parent ยืมรูปจาก SKU ลูก */
  fallbackImageUrl?: string | null;
  fallbackLabel?: string;
  /** แจ้งจำนวนรูปทุกครั้งที่โหลด/เพิ่ม/ลบ (เช่น โหมดลงรายละเอียดเช็ก "อย่างน้อย N รูป") */
  onCountChange?: (imageCount: number) => void;
  /**
   * รูปที่ระบบต่อท้ายให้เอง (ไม่ใช่ไฟล์ของแกลเลอรีนี้ · ไม่นับในจำนวนสูงสุด) เช่น รูปตารางไซส์จากคำอธิบายขนาด
   * muted = ซ่อนอยู่ (โชว์จาง) · onAction = ปุ่มเล็กบนรูป เช่น ซ่อน / แสดง
   */
  extraTiles?: { key: string; r2Key: string; label: string; hint?: string; muted?: boolean; actionLabel?: string; onAction?: () => void }[];
  /**
   * คำสั่งเพิ่มของรูปแต่ละใบ (หน้าเจ้าของเป็นคนทำงานจริง) — มีแล้วรูปได้: คลิกขวา · กดค้างบนมือถือ · ปุ่มในหน้าดูรูปใหญ่ (ไม่มีปุ่มบนรูปย่อ — รก)
   * (ของกลาง components/context-menu) · คืน [] = ไม่มีเมนูสำหรับรูปนั้น · reload = โหลดรายการใหม่หลังทำเสร็จ
   */
  itemMenu?: (a: Attachment, ctx: { reload: () => void }) => ContextMenuItem[];
  /** ป้ายเล็กมุมล่างซ้ายของรูป เช่น "จากคอมเมนต์" (null = ไม่มีป้าย) */
  itemBadge?: (a: Attachment) => string | null;
}) {
  const t = useT();
  const [items,   setItems]   = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const maxSizeMb = Math.round((maxSizeBytes / 1024 / 1024) * 10) / 10;
  const atMaxItems = maxItems > 0 && items.length >= maxItems;
  const [pickerOpen, setPickerOpen] = useState(false);   // เลือกไฟล์จากคลังกลาง
  const pickerSeen = useRef(false);                      // ⚡ โหลดตัวเลือกคลังครั้งแรกตอนกดเปิด แล้วค้างไว้ (2026-12-07)
  if (pickerOpen) pickerSeen.current = true;
  // 🗑 ปุ่มลบ/ล้างทั้งหมด เฉพาะคนที่ลบได้จริง (กฎเดียวกับ DB — lib/attachment-delete-perm) · เดิมปุ่มขึ้นแต่กดแล้วขึ้น "ไม่มีสิทธิ์"
  const { can } = useAuth();
  const canDelete = !readonly && canDeleteAttachment(can, entityType);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/attachments?entity_type=${entityType}&entity_id=${entityId}`);
      const json: AttachmentsResponse = await res.json();
      setItems(json.data ?? []);
    } catch { /* ignore */ } finally { setLoading(false); }
  }, [entityType, entityId]);

  useEffect(() => { fetchList(); }, [fetchList]);
  const ctxMenu = useContextMenu();
  const menuFor = (a: Attachment) => (itemMenu ? itemMenu(a, { reload: () => void fetchList() }) : []);

  // gallery: รูปที่โชว์ใหญ่ฝั่งขวา = รูปหลัก (หรือรูปแรก) · คงไว้ถ้าตัวที่เลือกยังอยู่
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => {
    if (items.length === 0) { setSelectedId(null); return; }
    setSelectedId((cur) => (cur && items.some((a) => a.id === cur)) ? cur : (items.find((a) => a.is_primary)?.id ?? items[0].id));
  }, [items]);

  // ----- Lightbox (ดูรูปเต็มจอ) — กดรูปเล็ก/รูปใหญ่เพื่อขยาย, ←→ เลื่อน, Esc ปิด -----
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const imageItems = items.filter((a) => isImage(a.content_type));
  const onCountRef = useRef(onCountChange);
  onCountRef.current = onCountChange;
  useEffect(() => { if (!loading) onCountRef.current?.(imageItems.length); }, [loading, imageItems.length]);
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const lbIndex = imageItems.findIndex((a) => a.id === lightboxId);
  const lbImage = lbIndex >= 0 ? imageItems[lbIndex] : null;
  const openLightbox = (id: string) => setLightboxId(id);
  const lbStep = useCallback((d: number) => {
    setLightboxId((cur) => {
      const idx = imageItems.findIndex((a) => a.id === cur);
      if (idx < 0 || imageItems.length === 0) return cur;
      return imageItems[(idx + d + imageItems.length) % imageItems.length].id;
    });
  }, [imageItems]);
  useEffect(() => {
    if (!lbImage) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxId(null);
      else if (e.key === "ArrowLeft") lbStep(-1);
      else if (e.key === "ArrowRight") lbStep(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lbImage, lbStep]);

  // ขนาดรูปตอนอัป (ตั้งที่ /master/storage-rules?tab=image) — เฉพาะแกลเลอรี Parent / SKU · ที่อื่นย่อ 1500px แบบเดิม
  const resizeSpot = imageOnly ? (entityType === "parent_skus_v2" ? "parent_gallery" : entityType === "skus_v2" ? "sku_gallery" : null) : null;
  // Parent / SKU เริ่มที่ "ไม่ย่อขนาด (ต้นฉบับ)" — ย่อแล้วเบลอ + ร้านบีบซ้ำอีกรอบ (เจ้าของสั่ง 2026-12-20) · ยังกดเลือกขนาดได้ · กฎกลางในฐานข้อมูลไม่แตะ
  const rz = useUploadResize(resizeSpot ?? "parent_gallery", { fallbackPx: 1500, initial: resizeSpot ? "original" : undefined });

  const upload = useCallback(async (files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (incoming.length === 0) return;
    const resize = resizeSpot ? await rz.resolve() : undefined;
    if (resizeSpot && !resize) return;
    const notes: string[] = [];
    if (maxItems > 0 && items.length + incoming.length > maxItems) {
      setError(tr(`เพิ่มได้สูงสุด ${maxItems} รูป`, `Up to ${maxItems} images allowed`));
      return;
    }
    const wrongType = imageOnly ? incoming.find(file => !(file.type || "").startsWith("image/")) : null;
    if (wrongType) {
      setError(tr("รับเฉพาะไฟล์รูปภาพเท่านั้น", "Only image files are accepted"));
      return;
    }
    setUploading(true); setError(null);
    try {
      for (const orig of incoming) {
        // ของกลาง lib/gallery-upload: ย่อด้านกว้าง ≤ 1500px (เฉพาะรูป) · เช็กขนาดหลังย่อ · POST /api/attachments
        try {
          await uploadGalleryFile(orig, { entityType, entityId, actor, imageOnly, maxItems, maxSizeBytes, resize: resize ?? undefined, onNote: (m) => notes.push(m) });
        } catch (e) {
          const msg = e instanceof Error ? e.message : tr("อัปโหลดไม่สำเร็จ", "Upload failed");
          if (msg.includes("ใหญ่เกิน")) { setError(msg); continue; }   // ไฟล์ใหญ่เกิน = ข้ามไฟล์นี้ (เหมือนเดิม)
          throw e;
        }
      }
      await fetchList();
      if (notes.length) setError(notes.join(" · "));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : tr("อัปโหลดไม่สำเร็จ", "Upload failed"));
    } finally { setUploading(false); }
  }, [entityType, entityId, actor, fetchList, imageOnly, items.length, maxItems, maxSizeBytes, maxSizeMb, resizeSpot, rz]);

  // วางรูปจาก clipboard (Ctrl+V) — ทำงานเฉพาะตอนเมาส์ชี้อยู่ในกล่องนี้
  // (กันชนกันเมื่อหน้าเดียวมี ImageManager หลายตัว เช่น รูปใบงาน + รูปประกอบ comment)
  const [hovering, setHovering] = useState(false);
  useEffect(() => {
    if (readonly || !hovering) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length > 0) { e.preventDefault(); void upload(files); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [readonly, hovering, upload]);

  const remove = async (id: string) => {
    try {
      const res = await apiFetch(`/api/attachments/${id}?actor=${encodeURIComponent(actor ?? "")}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (json.error) { setError(json.error); return; }
      if (json.warning) {
        // ลบ DB แล้วแต่ R2 มีปัญหา → เตือน user
        setError(`⚠ ${json.warning}`);
      } else {
        setError(null);
      }
      await fetchList();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("ลบไฟล์ไม่สำเร็จ", "Couldn't delete file"));
    }
  };

  const setPrimary = async (id: string) => {
    try {
      await apiFetch(`/api/attachments/${id}`, { method: "PATCH" });
      await fetchList();
    } catch { /* ignore */ }
  };

  // ล้างรูปทั้งหมด — ลบทุกใบออกจาก entity นี้ + ย้ายไฟล์ R2 เข้าถังขยะ (กู้คืนได้ 30 วัน)
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing]   = useState(false);
  const clearAll = async () => {
    setClearOpen(false);
    setClearing(true); setError(null);
    try {
      for (const a of [...items]) {
        const res = await apiFetch(`/api/attachments/${a.id}?actor=${encodeURIComponent(actor ?? "")}`, { method: "DELETE" });
        const j = await res.json().catch(() => ({}));
        if (j.error) throw new Error(j.error);
      }
      await fetchList();
    } catch (err) { setError(err instanceof Error ? err.message : tr("ล้างรูปไม่สำเร็จ", "Couldn't clear images")); }
    finally { setClearing(false); }
  };

  // ลากเรียงลำดับรูป (โหมด gallery) — optimistic แล้วยิงเก็บ sort_order
  const dragIdx = useRef<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const saveOrder = async (orderedIds: string[]) => {
    try { await apiFetch("/api/attachments/reorder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entity_type: entityType, entity_id: entityId, ordered_ids: orderedIds }) }); }
    catch { /* ignore */ }
  };
  const dropReorder = (toIdx: number) => {
    const from = dragIdx.current; dragIdx.current = null; setOverIdx(null);
    if (from == null || from === toIdx) return;
    const next = [...items];
    const [m] = next.splice(from, 1);
    next.splice(toIdx, 0, m);
    setItems(next);
    void saveOrder(next.map((a) => a.id));
  };

  // แนบไฟล์เดิมจากคลังกลาง (ไม่อัปซ้ำ)
  const attachFromLibrary = async (assets: { id: string }[]) => {
    if (assets.length === 0) return;
    if (maxItems > 0 && items.length + assets.length > maxItems) { setError(tr(`เพิ่มได้สูงสุด ${maxItems} รูป`, `Up to ${maxItems} images allowed`)); return; }
    setUploading(true); setError(null);
    try {
      const res = await apiFetch("/api/attachments/from-library", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity_type: entityType, entity_id: entityId, asset_ids: assets.map((a) => a.id), actor }),
      });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      await fetchList();
    } catch (err) { setError(err instanceof Error ? err.message : tr("แนบจากคลังไม่สำเร็จ", "Couldn't attach from library")); }
    finally { setUploading(false); }
  };

  const selected = items.find((a) => a.id === selectedId) ?? null;

  // รูปย่อ 1 ใบ (ใช้ทั้งกริดและแกลเลอรี) — pickable=true → กดเลือกมาโชว์ใหญ่ฝั่งขวา (โหมด gallery)
  const renderTile = (a: Attachment, pickable: boolean) => (
    <div key={a.id} {...(itemMenu ? ctxMenu.bind(() => menuFor(a), { title: a.file_name }) : {})} onClick={pickable ? () => { setSelectedId(a.id); if (isImage(a.content_type)) openLightbox(a.id); } : undefined}
      title={pickable && isImage(a.content_type) ? t("กดเพื่อดูเต็มจอ", "Click to view full screen") : undefined}
      className={`relative group aspect-square rounded-lg overflow-hidden border bg-slate-50 ${pickable ? "cursor-pointer" : ""} ${pickable && selectedId === a.id ? "border-blue-500 ring-2 ring-blue-300" : "border-slate-200"}`}>
      {isImage(a.content_type) ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={a.public_url} alt={a.file_name} className="w-full h-full object-cover" />
      ) : (
        <a href={a.public_url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="w-full h-full flex flex-col items-center justify-center text-slate-400 hover:text-slate-600">
          <span className="text-2xl">📄</span>
          <span className="text-[10px] px-1 truncate max-w-full">{a.file_name}</span>
        </a>
      )}
      {a.is_primary && (
        <span className="absolute top-1 left-1 text-[10px] bg-blue-600 text-white px-1.5 rounded-full">{t("หลัก", "Main")}</span>
      )}
      {itemBadge?.(a) && (
        <span className="absolute bottom-1 left-1 z-[1] max-w-[90%] truncate text-[10px] bg-amber-100 text-amber-800 px-1.5 rounded">{itemBadge(a)}</span>
      )}
      {!readonly && (
        // overlay กดทะลุได้ (pointer-events-none) → กดรูปเปิดดูใหญ่ · ปุ่มเท่านั้นที่กดได้ (pointer-events-auto) + กันเปิดรูปใหญ่
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 pointer-events-none">
          <div className="flex items-center gap-1.5 pointer-events-auto" onClick={(e) => e.stopPropagation()}>
            {isImage(a.content_type) && (
              <ImageMarkupButton sourceUrl={a.public_url} fileName={a.file_name} entityType={entityType} entityId={entityId} actor={actor} onSaved={fetchList}
                triggerClassName="h-7 w-7 flex items-center justify-center bg-white rounded-full text-xs hover:bg-blue-50 text-blue-600" />
            )}
            {!a.is_primary && (
              <button onClick={() => setPrimary(a.id)} title={t("ตั้งเป็นรูปหลัก", "Set as main image")}
                className="h-7 w-7 flex items-center justify-center bg-white rounded-full text-xs hover:bg-blue-50">⭐</button>
            )}
            {canDelete && (
              <button onClick={() => remove(a.id)} title={t("ลบ", "Delete")}
                className="h-7 w-7 flex items-center justify-center bg-white rounded-full text-xs hover:bg-red-50 text-red-600">🗑</button>
            )}
          </div>
        </div>
      )}
    </div>
  );

  // กล่องลากวาง/อัปโหลด (compact = ใช้ในคอลัมน์ซ้ายของแกลเลอรี ให้เล็กลง)
  const renderUpload = (compact: boolean) => !readonly && (
    <div
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={e => { e.preventDefault(); setDragging(false); }}
      onDrop={e => { e.preventDefault(); setDragging(false); if (!atMaxItems && e.dataTransfer.files.length) upload(e.dataTransfer.files); }}
      onClick={() => { if (!atMaxItems) fileRef.current?.click(); }}
      className={`image-manager-upload ${imageOnly ? "image-only-upload [&>p]:hidden" : ""} border-2 border-dashed rounded-lg ${compact ? "p-3" : "p-4"} text-center transition-colors ${
        atMaxItems ? "border-slate-200 bg-slate-50 cursor-not-allowed" : dragging ? "border-blue-400 bg-blue-50 cursor-pointer" : "border-slate-200 hover:border-blue-300 hover:bg-slate-50 cursor-pointer"
      }`}
    >
      <input ref={fileRef} type="file" accept={imageOnly ? "image/*" : "image/*,application/pdf"} multiple className="hidden"
        onChange={e => { if (e.target.files?.length) upload(e.target.files); }} />
      {uploading ? (
        <p className="text-sm text-blue-600">{t("⏳ กำลังอัปโหลด...", "⏳ Uploading...")}</p>
      ) : atMaxItems ? (
        <p className="text-sm text-slate-500">{t(`ครบ ${maxItems} รูปแล้ว`, `Reached ${maxItems} images`)}</p>
      ) : (
        <>
          {imageOnly && (
            <div>
              <p className={`${compact ? "text-xs" : "text-sm"} text-slate-600`}>{dragging ? t("วางรูปที่นี่", "Drop images here") : compact ? t("ลาก/คลิก/Ctrl+V", "Drag/click/Ctrl+V") : t("ลากรูปมาวาง · คลิกเลือก · หรือกด Ctrl+V", "Drag images here · click to choose · or press Ctrl+V")}</p>
              {!compact && <p className="text-xs text-slate-400 mt-0.5">{t(`รับเฉพาะรูปภาพ · ไม่เกิน ${maxSizeMb}MB/รูป`, `Images only · max ${maxSizeMb}MB each`)}</p>}
              {resizeSpot && <div className="mt-1">{rz.toggle}</div>}
            </div>
          )}
          <p className={`${compact ? "text-xs" : "text-sm"} text-slate-600`}>{dragging ? t("วางไฟล์ที่นี่", "Drop files here") : compact ? t("＋ ลาก/คลิก/Ctrl+V", "＋ Drag/click/Ctrl+V") : t("ลากรูป/ไฟล์มาวาง · คลิกเลือก · หรือชี้ที่กล่องนี้แล้วกด Ctrl+V", "Drag images/files here · click to choose · or hover this box and press Ctrl+V")}</p>
          {!compact && <p className="text-xs text-slate-400 mt-0.5">{t("รูปภาพ หรือ PDF · ไม่เกิน 10MB", "Images or PDF · max 10MB")}</p>}
        </>
      )}
    </div>
  );

  // รูปที่ระบบต่อท้ายให้ (เช่น ตารางไซส์) — กรอบเส้นประ + ป้าย · กดรูป = เปิดรูปเต็ม
  const extrasRow = extraTiles && extraTiles.length > 0 ? (
    <div className="grid grid-cols-4 gap-1.5">
      {extraTiles.map((t) => (
        <div key={t.key} title={t.hint ?? t.label}
          className={`relative aspect-square rounded-lg border border-dashed border-blue-300 bg-blue-50/40 overflow-hidden ${t.muted ? "opacity-45" : ""}`}>
          <a href={`/api/r2-image?key=${encodeURIComponent(t.r2Key)}`} target="_blank" rel="noreferrer" className="block w-full h-full">
            <img src={`/api/r2-image?key=${encodeURIComponent(t.r2Key)}&w=240`} alt={t.label} className="w-full h-full object-contain" loading="lazy" />
          </a>
          <span className="absolute left-1 bottom-1 max-w-[calc(100%-0.5rem)] truncate rounded bg-blue-600/90 px-1 text-[10px] text-white">{t.label}</span>
          {!readonly && t.onAction && t.actionLabel && (
            <button type="button" onClick={t.onAction}
              className="absolute right-1 top-1 rounded bg-white/90 px-1.5 py-0.5 text-[10px] text-slate-600 shadow-sm hover:bg-white hover:text-blue-700">{t.actionLabel}</button>
          )}
        </div>
      ))}
    </div>
  ) : null;

  const libraryBtn = !readonly && !atMaxItems && (
    <button type="button" onClick={() => setPickerOpen(true)} disabled={uploading}
      className="mt-2 h-8 px-3 text-xs font-medium border border-indigo-200 rounded-md text-indigo-700 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50">{t("📁 เลือกจากคลังไฟล์กลาง", "📁 Choose from file library")}</button>
  );

  return (
    <div onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}>
      <div className="flex items-start justify-between gap-3 mb-2">
        <div>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            {title ?? (imageOnly ? t("รูปภาพ", "Images") : t("รูปภาพ & ไฟล์แนบ", "Images & attachments"))} {maxItems > 0 ? `(${items.length}/${maxItems})` : items.length > 0 ? `(${items.length})` : ""}
          </p>
          {description && <p className="mt-0.5 text-[11px] text-slate-400">{description}</p>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {layout === "gallery" && canDelete && items.length > 0 && (
            <button type="button" onClick={() => setClearOpen(true)} disabled={clearing || uploading}
              title={t("ลบรูปทั้งหมดออกจากสินค้านี้ (ลบไฟล์ออกจากคลัง/R2 ด้วย)", "Remove all images from this product (also deletes files from the library/R2)")}
              className="h-7 px-2.5 text-[11px] border border-rose-200 text-rose-600 bg-rose-50 rounded-md hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap flex items-center gap-1">
              {clearing ? <span className="w-3 h-3 border-2 border-rose-300 border-t-rose-600 rounded-full animate-spin" /> : "🗑"} {t("ล้างทั้งหมด", "Clear all")}</button>
          )}
          {imageOnly && <span className="text-[11px] text-slate-400 whitespace-nowrap">{t(`ไม่เกิน ${maxSizeMb}MB/รูป`, `Max ${maxSizeMb}MB each`)}</span>}
        </div>
      </div>
      <div className="hidden">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{t("รูปภาพ & ไฟล์แนบ", "Images & attachments")} {items.length > 0 && `(${items.length})`}</p>
      </div>

      {error && <div className="mb-2 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">⚠️ {error}</div>}

      {loading ? (
        <div className="grid grid-cols-3 gap-2">
          {[0,1,2].map(i => <div key={i} className="aspect-square bg-slate-100 rounded-lg animate-pulse" />)}
        </div>
      ) : layout === "gallery" ? (
        // แกลเลอรีแนวตั้ง (เหมาะกับคอลัมน์แคบ): พรีวิวรูปใหญ่ด้านบน + รูปย่อด้านล่าง
        <div className="space-y-2">
          <div className="relative w-full min-h-[220px] rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
            {selected && isImage(selected.content_type) && (
              <CopyImgBtn url={selected.public_url} className="absolute top-2 right-2 z-10 h-7 px-2 flex items-center gap-1 rounded-md bg-white/90 border border-slate-200 text-slate-600 text-[11px] font-medium hover:bg-white shadow-sm" />
            )}
            {selected ? (
              isImage(selected.content_type) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={withImageWidth(selected.public_url, 1024) ?? selected.public_url} alt={selected.file_name}
                  onClick={() => openLightbox(selected.id)} title={t("กดเพื่อดูเต็มจอ", "Click to view full screen")}
                  className="max-w-full max-h-[340px] object-contain cursor-zoom-in" />
              ) : (
                <a href={selected.public_url} target="_blank" rel="noopener noreferrer" className="flex flex-col items-center gap-2 text-slate-500 hover:text-slate-700 py-6">
                  <span className="text-5xl">📄</span><span className="text-sm px-3 text-center break-all">{selected.file_name}</span>
                  <span className="text-xs text-blue-600 underline">{t("เปิดไฟล์", "Open file")}</span>
                </a>
              )
            ) : fallbackImageUrl ? (
              // ยังไม่มีรูปของตัวเอง → โชว์รูปตัวอย่าง (เช่น Parent ยืมรูปจาก SKU ลูก) แบบจาง + ป้ายบอก
              <div className="relative w-full h-full flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={withImageWidth(fallbackImageUrl, 1024) ?? fallbackImageUrl} alt={t("ตัวอย่าง", "Sample")} className="max-w-full max-h-[340px] object-contain opacity-70" />
                <span className="absolute bottom-1.5 left-1.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-800/70 text-white">{fallbackLabel ?? t("รูปตัวอย่าง", "Sample image")}</span>
              </div>
            ) : <span className="text-sm text-slate-300 py-10">{readonly ? t("ไม่มีรูป", "No images") : t("ยังไม่มีรูป — ลากมาวางด้านล่าง", "No images yet — drag them in below")}</span>}
          </div>
          {items.length > 0 && (
            <div className="grid grid-cols-4 gap-1.5">
              {items.map((a, idx) => (
                <div key={a.id}
                  draggable={!readonly}
                  onDragStart={() => { dragIdx.current = idx; }}
                  onDragOver={(e) => { if (!readonly) { e.preventDefault(); if (overIdx !== idx) setOverIdx(idx); } }}
                  onDrop={(e) => { e.preventDefault(); dropReorder(idx); }}
                  onDragEnd={() => { dragIdx.current = null; setOverIdx(null); }}
                  className={`${!readonly ? "cursor-grab active:cursor-grabbing" : ""} ${overIdx === idx ? "ring-2 ring-blue-400 rounded-lg" : ""}`}>
                  {renderTile(a, true)}
                </div>
              ))}
            </div>
          )}
          {extrasRow}
          {!readonly && items.length > 1 && <p className="text-[10px] text-slate-400 -mt-1">{t("ลากรูปย่อยเพื่อจัดลำดับ · กด ⭐ ตั้งรูปหลัก", "Drag thumbnails to reorder · click ⭐ to set main image")}</p>}
          {renderUpload(false)}
          {libraryBtn}
        </div>
      ) : (
        // กริด (เริ่มต้น)
        <>
          {items.length > 0 && (
            <div className="grid grid-cols-3 gap-2 mb-3">{items.map(a => renderTile(a, false))}</div>
          )}
          {extrasRow && <div className="mb-3">{extrasRow}</div>}
          {renderUpload(false)}
          {libraryBtn}
        </>
      )}

      {!readonly && pickerSeen.current && (
        <AssetPicker open={pickerOpen} onClose={() => setPickerOpen(false)} multiple
          typeFilter={imageOnly ? "image" : undefined}
          title={t("เลือกไฟล์จากคลังกลาง", "Choose files from library")}
          onSelect={(assets) => { setPickerOpen(false); void attachFromLibrary(assets); }} />
      )}

      {readonly && items.length === 0 && <p className="text-sm text-slate-400 text-center py-3">{t("ไม่มีไฟล์แนบ", "No attachments")}</p>}

      {/* Lightbox: ดูรูปเต็มจอ (กดรูปเล็ก/รูปใหญ่เพื่อขยาย) */}
      {mounted && lbImage && createPortal(
        <div className="fixed inset-0 z-[10000] bg-black/90 flex items-center justify-center select-none"
          onClick={() => setLightboxId(null)}>
          <div className="absolute top-3 right-3 flex items-center gap-1.5 z-10" onClick={(e) => e.stopPropagation()}>
            {/* คำสั่งของหน้าเจ้าของ (itemMenu) — ทางกดปกติแทนปุ่ม ⋯ บนรูปย่อ (เจ้าของว่ารก 2026-12-11) · มือถือ/แท็บเล็ตเข้าทางนี้หรือกดค้างรูปย่อ */}
            {itemMenu && menuFor(lbImage).map((m) => (m.type === undefined || m.type === "item") && m.onSelect ? (
              <button key={m.key} type="button" onClick={() => { setLightboxId(null); m.onSelect?.(); }}
                className="h-10 px-3 flex items-center justify-center gap-1 rounded-full bg-white/10 hover:bg-white/25 text-white text-sm whitespace-nowrap">{m.label}</button>
            ) : null)}
            <CopyImgBtn url={lbImage.public_url} className="h-10 px-3 flex items-center justify-center gap-1 rounded-full bg-white/10 hover:bg-white/25 text-white text-sm whitespace-nowrap" />
            <DownloadJpgBtn url={lbImage.public_url} filename={lbImage.file_name} className="h-10 px-3 flex items-center justify-center gap-1 rounded-full bg-white/10 hover:bg-white/25 text-white text-sm whitespace-nowrap disabled:opacity-50" />
            <button onClick={() => printImageWindow(withImageWidth(lbImage.public_url, 2000) ?? lbImage.public_url)} title={t("พิมพ์เฉพาะรูปนี้", "Print this image only")}
              className="h-10 px-3 flex items-center justify-center gap-1 rounded-full bg-white/10 hover:bg-white/25 text-white text-sm whitespace-nowrap">{t("🖨 พิมพ์", "🖨 Print")}</button>
            <button onClick={() => setLightboxId(null)} title={t("ปิด (Esc)", "Close (Esc)")}
              className="h-10 w-10 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/25 text-white text-xl">✕</button>
          </div>
          {imageItems.length > 1 && (
            <>
              <button onClick={(e) => { e.stopPropagation(); lbStep(-1); }} title={t("ก่อนหน้า (←)", "Previous (←)")}
                className="absolute left-3 top-1/2 -translate-y-1/2 h-12 w-12 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/25 text-white text-2xl">‹</button>
              <button onClick={(e) => { e.stopPropagation(); lbStep(1); }} title={t("ถัดไป (→)", "Next (→)")}
                className="absolute right-3 top-1/2 -translate-y-1/2 h-12 w-12 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/25 text-white text-2xl">›</button>
              <span className="absolute bottom-4 left-1/2 -translate-x-1/2 text-white/80 text-xs bg-white/10 px-2.5 py-1 rounded-full">{lbIndex + 1} / {imageItems.length}</span>
            </>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withImageWidth(lbImage.public_url, 1920) ?? lbImage.public_url} alt={lbImage.file_name}
            onClick={(e) => e.stopPropagation()}
            className="max-w-[94vw] max-h-[92vh] object-contain rounded shadow-2xl" />
          <span className="absolute bottom-4 right-4 text-white/60 text-[11px] truncate max-w-[40vw]">{lbImage.file_name}</span>
        </div>,
        document.body,
      )}

      {itemMenu && ctxMenu.element}
      <ConfirmDialog open={clearOpen} onClose={() => setClearOpen(false)} onConfirm={() => void clearAll()}
        title={t("ล้างรูปทั้งหมด?", "Clear all images?")} message={t(`ลบรูปทั้งหมด ${items.length} รูป ออกจากสินค้านี้ และลบไฟล์ออกจากคลัง/R2 ด้วย (กู้คืนได้ 30 วัน)`, `Remove all ${items.length} images from this product and delete the files from the library/R2 (recoverable for 30 days)`)}
        confirmText={t("ล้างทั้งหมด", "Clear all")} variant="danger" />
    </div>
  );
}
