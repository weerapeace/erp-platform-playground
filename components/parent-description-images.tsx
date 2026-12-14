"use client";

/**
 * ParentDescriptionImages — ช่อง "รูป Description (มีลำดับ)" ในฟอร์ม Parent SKU
 *
 * อัปรูป → เข้าคลังกลาง (assets) + ผูกเป็น Description ของ Parent (asset_usages module=parent_sku_description)
 * → โผล่ในโฟลเดอร์ Description ของมุมมอง "ดูตามแบรนด์". ลากเรียงลำดับได้.
 * กดรูป → ดูใหญ่ (โชว์ขนาด) · ตอนอัปมี animation · ปุ่มลบ = ลบจากคลังด้วย (กู้คืนได้ 30 วัน)
 * ใช้ของกลาง: /api/assets (อัป/ลบ) · /api/assets/description (ผูก/ลบลิงก์/ลิสต์) · /api/assets/brand-tree POST (ลำดับ)
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { apiFetch } from "@/lib/api";
import { withImageWidth } from "@/lib/r2-image";
import { useUploadResize, resizeAndCap, fitOriginal } from "@/components/upload-resize";
import { formatBytes } from "@/lib/assets";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { ConfirmDialog } from "@/components/modal";
import { AssetPicker } from "@/components/asset-picker";
import { useGalleryColumns, GalleryColumnsControl } from "@/components/gallery-columns";   // ขนาดรูป − N + / Ctrl+ลูกกลิ้ง
import type { AssetRow } from "@/app/api/assets/shared";

const imgDims = (file: File) => new Promise<{ w: number; h: number } | null>((res) => {
  if (!file.type.startsWith("image/")) return res(null);
  const img = new Image(); const u = URL.createObjectURL(file);
  img.onload = () => { res({ w: img.naturalWidth, h: img.naturalHeight }); URL.revokeObjectURL(u); };
  img.onerror = () => { res(null); URL.revokeObjectURL(u); };
  img.src = u;
});

// ข้อความขนาดรูป: กว้าง×สูง (ถ้ามี) ไม่งั้นใช้ขนาดไฟล์
const sizeText = (a: AssetRow) => (a.width && a.height ? `${a.width}×${a.height}` : formatBytes(a.size_bytes));

export function ParentDescriptionImages({ parentId, readonly, actor }: { parentId: string | null; readonly?: boolean; actor?: string }) {
  const t = useT();
  const toast = useToast();
  const [images, setImages] = useState<AssetRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);   // อัปโหลดอยู่ → โชว์ animation
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);   // กดรูป → ดูใหญ่ (เลื่อนซ้าย/ขวาได้)
  const [delTarget, setDelTarget] = useState<AssetRow | null>(null); // ยืนยันก่อนลบจากคลัง
  const inputRef = useRef<HTMLInputElement>(null);
  // ขนาดรูป (ของกลาง มุมมองการ์ดกลาง) — จำรายคน · Ctrl+ลูกกลิ้งบนรูป = ย่อ/ขยาย
  const gallery = useGalleryColumns("parent-desc-images", 8, "0.5rem");
  const dragIdx = useRef<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);   // ลากไฟล์จากนอกมาวาง
  const [hovering, setHovering] = useState(false);    // ชี้อยู่ในกล่อง → รับ Ctrl+V
  const busy = progress !== null;

  const load = useCallback(async () => {
    if (!parentId) return;
    setLoading(true);
    try { const j = await apiFetch(`/api/assets/description?parent_id=${parentId}`).then((r) => r.json()); setImages(j.images ?? []); }
    catch { /* ignore */ } finally { setLoading(false); }
  }, [parentId]);
  useEffect(() => { void load(); }, [load]);

  const rz = useUploadResize("parent_description", { fallbackPx: 1500 });
  const upload = async (files: FileList | File[]) => {
    if (!parentId) return;
    const arr = Array.from(files);
    if (arr.length === 0) return;
    const resize = await rz.resolve();   // ขนาดรูปตอนอัป (ตั้งที่ /master/storage-rules?tab=image) · ถามทุกครั้ง = เด้งถาม
    if (!resize) return;
    setProgress({ done: 0, total: arr.length });
    let ok = 0;
    for (let i = 0; i < arr.length; i++) {
      try {
        let file: File;
        if (resize.kind === "original") {
          const fit = await fitOriginal(arr[i]);   // ทางส่งผ่าน ERP ~4 MB
          file = fit.file;
          if (fit.shrunk) toast.info(tr(`${arr[i].name}: ไฟล์ใหญ่เกิน 4 MB — ลดขนาดให้พอดีแล้ว`, `${arr[i].name}: file over 4 MB — resized to fit`));
        } else {
          const r = await resizeAndCap(arr[i], resize, "width");   // ย่อ + คุมขนาดไฟล์ไม่เกินที่ตั้ง
          file = r.file;
          if (r.note) toast.info(r.note);
        }
        const fd = new FormData();
        fd.append("file", file); fd.append("source", "upload");
        if (actor) fd.append("actor", actor);
        const d = await imgDims(file); if (d) { fd.append("width", String(d.w)); fd.append("height", String(d.h)); }
        const res = await apiFetch("/api/assets", { method: "POST", body: fd });
        const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || tr("อัปไม่สำเร็จ", "Upload failed"));
        const assetId = j.data?.id as string | undefined; if (!assetId) throw new Error(tr("อัปไม่สำเร็จ", "Upload failed"));
        const lr = await apiFetch("/api/assets/description", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_id: parentId, asset_id: assetId }) });
        const lj = await lr.json().catch(() => ({})); if (!lr.ok || lj.error) throw new Error(lj.error || tr("ผูกไม่สำเร็จ", "Link failed"));
        ok++;
      } catch (e) { toast.error(e instanceof Error ? e.message : tr("อัปไม่สำเร็จ", "Upload failed")); }
      setProgress({ done: i + 1, total: arr.length });
    }
    setProgress(null);
    if (ok) { toast.success(tr(`เพิ่มรูป Description ${ok} รูป`, `Added ${ok} description image(s)`)); await load(); }
  };

  // วางจาก clipboard (Ctrl+V) — เฉพาะตอนเมาส์ชี้อยู่ในกล่องนี้ (กันชนกับ ImageManager ในหน้าเดียวกัน)
  const uploadRef = useRef(upload); uploadRef.current = upload;
  useEffect(() => {
    if (readonly || !hovering || !parentId) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length) { e.preventDefault(); void uploadRef.current(files); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [readonly, hovering, parentId]);

  // ลบ = เอาออกจาก Description + ลบไฟล์ออกจากคลัง (→ ถังขยะ กู้คืนได้ 30 วัน) · ถ้าไฟล์ถูกใช้ที่อื่นจะคงไว้ในคลัง
  const removeFromLibrary = async (a: AssetRow) => {
    if (!parentId) return;
    setDelTarget(null);
    try {
      const r = await apiFetch(`/api/assets/description?parent_id=${parentId}&asset_id=${a.id}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || tr("เอาออกไม่สำเร็จ", "Remove failed"));
      const dr = await apiFetch(`/api/assets/${a.id}`, { method: "DELETE" });
      const dj = await dr.json().catch(() => ({}));
      setImages((s) => s.filter((x) => x.id !== a.id));
      if (!dr.ok || dj.error) toast.success(tr("เอาออกจาก Description แล้ว (ไฟล์ยังถูกใช้ที่อื่น เลยยังเก็บไว้ในคลัง)", "Removed from description (file is still used elsewhere, so it stays in the library)"));
      else toast.success(tr("ลบรูปออกจากคลังแล้ว (กู้คืนได้ 30 วัน)", "Image deleted from library (recoverable for 30 days)"));
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("ลบไม่สำเร็จ", "Delete failed")); }
  };

  // เลือกรูปจากคลังไฟล์กลาง (media) มาเป็นรูป Description — ไม่ต้องอัปซ้ำ ไฟล์เดียวใช้ได้หลายที่
  const [pickOpen, setPickOpen] = useState(false);
  const [linking, setLinking] = useState(false);
  const linkFromLibrary = async (assets: AssetRow[]) => {
    setPickOpen(false);
    const ids = assets.map((a) => String(a.id)).filter(Boolean);
    if (!parentId || ids.length === 0) return;
    setLinking(true);
    let ok = 0;
    for (const assetId of ids) {
      try {
        const r = await apiFetch("/api/assets/description", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ parent_id: parentId, asset_id: assetId }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.error) throw new Error(j.error || tr("ผูกไม่สำเร็จ", "Link failed"));
        ok++;
      } catch (e) { toast.error(e instanceof Error ? e.message : tr("ผูกรูปไม่สำเร็จ", "Couldn't link image")); }
    }
    setLinking(false);
    if (ok) { toast.success(tr(`เพิ่มรูปจากคลัง ${ok} รูป`, `Added ${ok} image(s) from library`)); await load(); }
  };

  // ล้างรูป Description ทั้งหมด — เอาออกจาก Description ทุกใบ + ลบไฟล์ออกจากคลัง (ถังขยะ 30 วัน)
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing]   = useState(false);
  const clearAll = async () => {
    setClearOpen(false);
    if (!parentId) return;
    const all = [...images];
    setClearing(true);
    let removed = 0;
    for (const a of all) {
      try {
        await apiFetch(`/api/assets/description?parent_id=${parentId}&asset_id=${a.id}`, { method: "DELETE" });
        await apiFetch(`/api/assets/${a.id}`, { method: "DELETE" });
        removed++;
      } catch { /* ข้ามใบที่พลาด ทำต่อ */ }
    }
    setClearing(false);
    if (removed) toast.success(tr(`ล้างรูป Description ${removed} รูปแล้ว`, `Cleared ${removed} description image(s)`));
    await load();
  };

  const saveOrder = async (ids: string[]) => {
    if (!parentId) return;
    try {
      await apiFetch("/api/assets/brand-tree", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ module: "parent_sku_description", record_id: parentId, ordered_asset_ids: ids }) });
    } catch { toast.error(tr("บันทึกลำดับไม่สำเร็จ", "Couldn't save order")); }
  };
  const drop = (toIdx: number) => {
    const from = dragIdx.current; dragIdx.current = null; setOverIdx(null);
    if (from == null || from === toIdx) return;
    const next = [...images]; const [m] = next.splice(from, 1); next.splice(toIdx, 0, m);
    setImages(next); void saveOrder(next.map((a) => a.id));
  };

  // จอซูม: เลื่อนรูปด้วยปุ่มคีย์บอร์ด (← → / Esc)
  useEffect(() => {
    if (lightboxIdx == null) return;
    const onKey = (e: KeyboardEvent) => {
      const n = images.length; if (n === 0) return;
      if (e.key === "Escape") setLightboxIdx(null);
      else if (e.key === "ArrowLeft") setLightboxIdx((i) => (i == null ? i : (i - 1 + n) % n));
      else if (e.key === "ArrowRight") setLightboxIdx((i) => (i == null ? i : (i + 1) % n));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIdx, images.length]);

  if (!parentId) return <div className="text-xs text-slate-400 text-center py-3">{t("บันทึก Parent SKU ก่อน แล้วค่อยเพิ่มรูป Description", "Save the Parent SKU first, then add description images")}</div>;

  const upRemaining = progress ? Math.max(0, progress.total - progress.done) : 0;
  const lightbox = lightboxIdx != null && lightboxIdx < images.length ? images[lightboxIdx] : null;

  return (
    <div
      onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}
      onDragOver={(e) => { if (!readonly && dragIdx.current == null) { e.preventDefault(); setDragOver(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragOver(false); }}
      onDrop={(e) => { if (dragIdx.current == null) { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files?.length) void upload(e.dataTransfer.files); } }}>
      {/* ช่องแคบ (เช่น คอลัมน์ข้าง) = ปุ่มขึ้นบรรทัดใหม่ทั้งปุ่ม ไม่บีบตัวหนังสือในปุ่มจนตกบรรทัด/ล้นกรอบ */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 mb-2">
        <p className="shrink-0 whitespace-nowrap text-[13px] font-medium text-slate-700">{t("📂 รูป Description", "📂 Description images")} <span className="text-slate-400 font-normal">({images.length})</span></p>
        <div className="flex flex-wrap items-center justify-end gap-1.5 [&>*]:shrink-0 [&_button]:whitespace-nowrap">
          {!readonly && images.length > 0 && <button type="button" onClick={() => setClearOpen(true)} disabled={busy || clearing}
            title={t("ลบรูป Description ทั้งหมด (ลบไฟล์ออกจากคลัง/R2 ด้วย)", "Delete all description images (also deletes files from the library/R2)")}
            className="h-8 px-2.5 text-[12px] border border-rose-200 text-rose-600 bg-rose-50 rounded-lg hover:bg-rose-100 disabled:opacity-50 flex items-center gap-1">
            {clearing ? <span className="w-3.5 h-3.5 border-2 border-rose-300 border-t-rose-600 rounded-full animate-spin" /> : "🗑"} {t("ล้างทั้งหมด", "Clear all")}</button>}
          {/* เลือกรูปที่มีอยู่แล้วในคลังไฟล์กลาง — ไฟล์เดียวใช้ได้หลายที่ ไม่ต้องอัปซ้ำ */}
          {!readonly && <button type="button" onClick={() => setPickOpen(true)} disabled={busy || linking}
            title={t("เลือกรูปจากคลังไฟล์กลาง (media) มาเป็นรูป Description", "Choose images from the file library (media) as description images")}
            className="h-8 px-2.5 text-[12px] border border-indigo-200 text-indigo-700 bg-indigo-50 rounded-lg hover:bg-indigo-100 disabled:opacity-50 flex items-center gap-1">
            {linking ? <span className="w-3.5 h-3.5 border-2 border-indigo-300 border-t-indigo-600 rounded-full animate-spin" /> : "📁"} {t("เลือกจากคลัง", "Choose from library")}</button>}
          {!readonly && rz.toggle}
          {images.length > 0 && <GalleryColumnsControl as="stepper" cols={gallery.cols} onChange={gallery.setCols} options={gallery.options} />}
          {!readonly && <button type="button" onClick={() => inputRef.current?.click()} disabled={busy}
            className="h-8 px-3 text-[12px] border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1.5">
            {busy ? <><span className="w-3.5 h-3.5 border-2 border-slate-300 border-t-indigo-600 rounded-full animate-spin" />{t(`กำลังอัป ${progress?.done}/${progress?.total}`, `Uploading ${progress?.done}/${progress?.total}`)}</> : t("＋ เพิ่มรูป", "＋ Add images")}</button>}
        </div>
        <input ref={inputRef} type="file" accept="image/*" multiple className="hidden"
          onChange={(e) => { if (e.target.files?.length) void upload(e.target.files); e.currentTarget.value = ""; }} />
      </div>
      {loading ? <div className="text-xs text-slate-400 py-3 text-center">{t("กำลังโหลด…", "Loading…")}</div>
        : images.length === 0 && !busy ? (
          <div onClick={() => { if (!readonly) inputRef.current?.click(); }}
            className={`text-xs text-center py-5 border border-dashed rounded-lg transition-colors ${dragOver ? "border-indigo-400 bg-indigo-50 text-indigo-600" : "border-slate-200 text-slate-400"} ${!readonly ? "cursor-pointer hover:bg-slate-50" : ""}`}>
            {dragOver ? t("วางรูปที่นี่", "Drop images here") : <>{t("ยังไม่มีรูป Description", "No description images yet")}{!readonly && t(" — ลากรูปมาวาง · คลิก · หรือกด Ctrl+V", " — drag images here · click · or press Ctrl+V")}</>}
          </div>
        ) : (
          <div ref={gallery.wheelRef} className={`rounded-lg ${dragOver ? "ring-2 ring-indigo-300 p-1" : ""}`} style={gallery.gridStyle}>
            {images.map((a, idx) => (
              <div key={a.id} draggable={!readonly}
                onDragStart={() => { dragIdx.current = idx; }}
                onDragOver={(e) => { if (!readonly) { e.preventDefault(); if (dragIdx.current != null && overIdx !== idx) setOverIdx(idx); } }}
                onDrop={(e) => { e.preventDefault(); if (dragIdx.current != null) drop(idx); else if (e.dataTransfer.files?.length) { setDragOver(false); void upload(e.dataTransfer.files); } }}
                onDragEnd={() => { dragIdx.current = null; setOverIdx(null); }}
                className={`relative group rounded-lg border overflow-hidden bg-white ${overIdx === idx ? "ring-2 ring-indigo-400" : "border-slate-200"} ${!readonly ? "cursor-grab active:cursor-grabbing" : ""}`}>
                <div className="aspect-[4/3] bg-slate-100 flex items-center justify-center overflow-hidden cursor-zoom-in"
                  onClick={() => a.asset_type === "image" && setLightboxIdx(idx)} title={t("กดเพื่อดูรูปใหญ่", "Click to view larger")}>
                  {a.asset_type === "image"
                    ? <img src={withImageWidth(a.url, 200) ?? a.url} alt={a.title} loading="lazy" draggable={false} className="w-full h-full object-cover" />
                    : <span className="text-xl">🖼️</span>}
                </div>
                <span className="absolute top-0.5 left-0.5 text-[9px] bg-black/50 text-white rounded px-1">{idx + 1}</span>
                {/* ขนาดรูป */}
                <span className="block px-1 py-0.5 text-[9px] text-slate-400 text-center truncate">{sizeText(a)}</span>
                {!readonly && <button type="button" onClick={(e) => { e.stopPropagation(); setDelTarget(a); }} title={t("ลบรูปนี้ (เอาออกจาก Description + ลบจากคลัง)", "Delete this image (remove from description + delete from library)")}
                  className="absolute top-0.5 right-0.5 w-5 h-5 rounded bg-white/90 border border-slate-200 text-rose-500 text-[11px] opacity-0 group-hover:opacity-100 hover:bg-rose-50">✕</button>}
              </div>
            ))}
            {/* tiles กำลังอัป (animation) */}
            {Array.from({ length: upRemaining }).map((_, i) => (
              <div key={`up-${i}`} className="rounded-lg border border-indigo-200 overflow-hidden">
                <div className="h-20 bg-indigo-50/60 flex flex-col items-center justify-center gap-1.5">
                  <span className="w-5 h-5 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
                  <span className="text-[9px] text-indigo-500">{t("กำลังอัป…", "Uploading…")}</span>
                </div>
                <span className="block px-1 py-0.5 text-[9px] text-transparent">.</span>
              </div>
            ))}
          </div>
        )}
      {!readonly && images.length > 0 && <p className="text-[10px] text-slate-300 mt-1">{t("ลากรูปย่อยจัดลำดับ · ลากไฟล์มาวาง / Ctrl+V เพื่อเพิ่ม · กดรูปเพื่อดูใหญ่", "Drag thumbnails to reorder · drop files / Ctrl+V to add · click an image to enlarge")}</p>}

      {/* ดูรูปใหญ่ + ขนาด + เลื่อนซ้าย/ขวา */}
      {lightbox && (
        <div className="fixed inset-0 z-[300] bg-black/85 flex items-center justify-center p-6" onClick={() => setLightboxIdx(null)}>
          <img src={lightbox.url} alt={lightbox.title} className="max-w-full max-h-full object-contain rounded-lg" onClick={(e) => e.stopPropagation()} />
          <div className="absolute top-4 left-4 px-3 py-1.5 rounded-lg bg-white/90 text-slate-700 text-xs">
            {lightbox.width && lightbox.height ? `${lightbox.width} × ${lightbox.height} px · ` : ""}{formatBytes(lightbox.size_bytes)}
          </div>
          {images.length > 1 && (
            <>
              <button onClick={(e) => { e.stopPropagation(); const n = images.length; setLightboxIdx((i) => (i == null ? i : (i - 1 + n) % n)); }}
                title={t("รูปก่อนหน้า (←)", "Previous image (←)")} className="absolute left-3 top-1/2 -translate-y-1/2 h-12 w-12 rounded-full bg-white/15 hover:bg-white/30 text-white text-2xl flex items-center justify-center">‹</button>
              <button onClick={(e) => { e.stopPropagation(); const n = images.length; setLightboxIdx((i) => (i == null ? i : (i + 1) % n)); }}
                title={t("รูปถัดไป (→)", "Next image (→)")} className="absolute right-3 top-1/2 -translate-y-1/2 h-12 w-12 rounded-full bg-white/15 hover:bg-white/30 text-white text-2xl flex items-center justify-center">›</button>
              <span className="absolute bottom-4 left-1/2 -translate-x-1/2 text-white/80 text-xs bg-white/15 px-2.5 py-1 rounded-full">{(lightboxIdx ?? 0) + 1} / {images.length}</span>
            </>
          )}
          <a href={lightbox.url} download={lightbox.title || "image"} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
            className="absolute top-4 right-16 h-9 px-3 rounded-lg bg-white/90 text-slate-700 text-sm font-medium flex items-center hover:bg-white">{t("⬇ ดาวน์โหลด", "⬇ Download")}</a>
          <button onClick={() => setLightboxIdx(null)} className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/90 text-slate-700 text-lg flex items-center justify-center hover:bg-white">✕</button>
        </div>
      )}

      <ConfirmDialog open={delTarget !== null} onClose={() => setDelTarget(null)}
        onConfirm={() => { if (delTarget) void removeFromLibrary(delTarget); }}
        title={t("ลบรูปนี้?", "Delete this image?")} message={t("รูปจะถูกเอาออกจาก Description และลบออกจากคลังไฟล์กลางด้วย (กู้คืนได้ 30 วัน) — ถ้ารูปยังถูกใช้ที่อื่นจะคงไว้ในคลัง", "The image is removed from the description and deleted from the file library (recoverable for 30 days) — if it's still used elsewhere it stays in the library")}
        confirmText={t("ลบ", "Delete")} variant="danger" />

      <ConfirmDialog open={clearOpen} onClose={() => setClearOpen(false)} onConfirm={() => void clearAll()}
        title={t("ล้างรูป Description ทั้งหมด?", "Clear all description images?")} message={t(`ลบรูป Description ทั้งหมด ${images.length} รูป ออกจากสินค้านี้ และลบไฟล์ออกจากคลัง/R2 ด้วย (กู้คืนได้ 30 วัน)`, `Remove all ${images.length} description images from this product and delete the files from the library/R2 (recoverable for 30 days)`)}
        confirmText={t("ล้างทั้งหมด", "Clear all")} variant="danger" />

      {/* เลือกรูปจากคลังไฟล์กลาง (ของกลาง AssetPicker) */}
      <AssetPicker open={pickOpen} onClose={() => setPickOpen(false)} onSelect={(a) => void linkFromLibrary(a)}
        multiple typeFilter="image" title={t("เลือกรูปจากคลัง → รูป Description", "Choose from library → description images")} />
    </div>
  );
}
