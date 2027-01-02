"use client";
/**
 * กล่อง "รูปจริงที่จะโพสต์" ของป๊อปสร้างคอนเทนต์ + เพิ่มแผน (เจ้าของเลือก 2027-01-02 แบบ A + ข้อเสนอ 1, 2, 3, 5)
 *   หยิบจากคลังกลาง (AssetPicker · ค้นสินค้าที่เลือกไว้ให้) · อัปโหลด · ลากเรียง ตัวแรก = ปก
 *   แต่ง = ImageEditor กลาง → เซฟกลับช่องเดิมเป็น JPEG · จำรูปก่อนแต่งไว้ กดกลับเป็นรูปเดิมได้
 *   เตือนสัดส่วน/จำนวนตามช่องทางที่เลือก (ไม่ห้าม) · Ctrl+V ไม่รับที่นี่ (เข้าช่องอ้างอิง)
 * ผู้เรียกเก็บรายการ + บันทึกด้วย saveRealMedia · กติกา lib/content-real-media · docs/marketing-content-plan.md
 */
import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { moveItem, useDragReorder } from "@/components/sortable-list";
import { ImageLightbox } from "@/components/image-lightbox";
import { uploadPreparedImage } from "@/components/image-attach";
import { uploadImagesWithDupCheck } from "@/components/duplicate-upload";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { r2ImageUrl } from "@/lib/r2-image";
import { MAX_REAL_MEDIA, addMedia, applyEdit, igRatioOff, mediaFromLibrary, mediaWarnings, putBack, revertEdit, type RealMedia } from "@/lib/content-real-media";
import { platformLabel } from "../use-options";
import { useImageRatios } from "./use-image-ratios";

const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });
const ImageEditor = dynamic(() => import("@/components/image-editor").then((m) => m.ImageEditor), { ssr: false });
const SourceImagePicker = dynamic(() => import("./source-image-picker").then((m) => m.SourceImagePicker), { ssr: false });
const FOLDER = "creative-content";
const VIDEO_MAX = 25 * 1024 * 1024;

export function RealMediaBox({ value, onChange, platforms, productCode, brandId = null, story = false, loading = false, error = null, onRetry, readOnly = false, hint }: {
  value: RealMedia[];
  onChange: (fn: (cur: RealMedia[]) => RealMedia[]) => void;
  /** ช่องทางที่เลือก → ใช้เตือนสัดส่วน/จำนวน */
  platforms: string[];
  /** รหัสรุ่นที่เลือก → คลังเปิดมาค้นรุ่นนี้ให้เลย */
  productCode?: string | null;
  /** แบรนด์ของโพสต์ → อัลบั้มแบรนด์นี้ขึ้นก่อน */
  brandId?: string | null;
  story?: boolean;
  /** กำลังโหลดรูปของแผนเดิม */
  loading?: boolean; error?: string | null; onRetry?: () => void;
  readOnly?: boolean;
  hint?: string;
}) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const valueRef = useRef(value); valueRef.current = value;
  const fileRef = useRef<HTMLInputElement>(null);
  const [lib, setLib] = useState(false);
  const [fromAlbum, setFromAlbum] = useState(false);
  const [editKey, setEditKey] = useState<string | null>(null);
  const [lb, setLb] = useState(-1);
  const [up, setUp] = useState<UploadProgressState | null>(null);
  const [busyVideo, setBusyVideo] = useState(false);
  const images = useMemo(() => value.filter((m) => m.kind === "image"), [value]);
  const ratios = useImageRatios(images.map((m) => m.key));
  const warns = mediaWarnings(value, platforms, ratios, story);
  const igWarn = warns.some((w) => w.kind === "ratio");
  const drag = useDragReorder((from, to) => onChange((cur) => moveItem(cur, from, to)));
  const canLib = can("assets.view" as Parameters<typeof can>[0]);
  const editing = value.find((m) => m.key === editKey) ?? null;
  const busy = !!up || busyVideo;

  const add = (items: RealMedia[]) => {
    const r = addMedia(valueRef.current, items);
    onChange((cur) => addMedia(cur, items).next);
    if (r.skipped) toast.info(t(`ใส่แล้ว ${r.added} ไฟล์ · ข้าม ${r.skipped} ไฟล์ (ซ้ำ หรือเกิน ${MAX_REAL_MEDIA} ไฟล์)`, `Added ${r.added} · skipped ${r.skipped} (duplicate or over ${MAX_REAL_MEDIA})`));
  };
  const addFiles = async (files: File[]) => {
    if (busy || readOnly || loading) return;
    const pics = files.filter((f) => f.type.startsWith("image/")), vids = files.filter((f) => f.type.startsWith("video/"));
    if (files.length > pics.length + vids.length) toast.info(t("รับเฉพาะรูปและวิดีโอ", "Images and videos only"));
    try {
      if (pics.length) {
        const r = await uploadImagesWithDupCheck(pics, { folder: FOLDER, max: 1600, existingKeys: valueRef.current.map((m) => m.key), onProgress: setUp,
          onError: (_, e) => toast.error(t("อัปโหลดรูปไม่สำเร็จ: ", "Upload failed: ") + e.message) });
        if (r?.keys.length) add(r.keys.map((key) => ({ key, kind: "image" as const })));
      }
      setUp(null);
      for (const f of vids) {
        if (f.size > VIDEO_MAX) { toast.error(t(`${f.name} เกิน 25MB — หยิบจากคลัง หรือใส่จาก Google Drive ในหน้าโพสต์หลังสร้าง`, `${f.name} is over 25MB — pick it from the library, or add it from Google Drive in the post later`)); continue; }
        setBusyVideo(true);
        const r = await uploadPreparedImage(f, { folder: FOLDER, fileName: f.name });
        add([{ key: r.r2_key, kind: "video", file_name: r.file_name, content_type: r.content_type, size_bytes: r.size_bytes }]);
      }
    } catch (e) { toast.error(t("อัปโหลดไม่สำเร็จ: ", "Upload failed: ") + (e as Error).message); }
    finally { setUp(null); setBusyVideo(false); }
  };
  const remove = (m: RealMedia) => {
    const at = valueRef.current.findIndex((x) => x.key === m.key);
    onChange((cur) => cur.filter((x) => x.key !== m.key));
    toast.undo(t("เอาออกจากโพสต์แล้ว (ไฟล์ยังอยู่ในคลัง)", "Removed from the post (still in the library)"), () => onChange((cur) => putBack(cur, m, at)), { label: t("ย้อนกลับ", "Undo") });
  };
  const revert = (m: RealMedia) => {
    if (valueRef.current.some((x) => x.key === m.orig?.key)) { toast.info(t("รูปเดิมอยู่ในโพสต์นี้แล้ว", "The original is already in this post")); return; }
    onChange((cur) => revertEdit(cur, m.key));
    toast.undo(t("กลับเป็นรูปก่อนแต่งแล้ว", "Back to the original image"), () => onChange((cur) => cur.map((x) => (x.key === m.orig?.key ? m : x))), { label: t("ย้อนกลับ", "Undo") });
  };

  const mini = "absolute flex h-6 items-center justify-center bg-white/95 shadow";
  return (
    <div onDragOver={(e) => { if (!readOnly) e.preventDefault(); }} onDrop={(e) => { if (readOnly || !e.dataTransfer.files?.length) return; e.preventDefault(); void addFiles(Array.from(e.dataTransfer.files)); }}>
      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-xs font-medium text-slate-600">{t("รูปจริงที่จะโพสต์", "Final images to post")}</span>
        {value.length > 1 && !readOnly && <span className="text-[11px] text-slate-400">{t("ลากสลับได้ · รูปแรก = ปก", "Drag to reorder · first = cover")}</span>}
      </div>
      {error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{t("โหลดรูปของแผนนี้ไม่สำเร็จ — รูปเดิมไม่ถูกแตะ", "Couldn't load this plan's images — existing ones are untouched")}{onRetry && <button type="button" onClick={onRetry} className="ml-2 font-medium underline">{t("ลองใหม่", "Retry")}</button>}</div>
      ) : loading ? (
        <div className="flex gap-2">{[0, 1].map((i) => <div key={i} className="h-[88px] w-[88px] animate-pulse rounded-lg bg-slate-100" />)}</div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {value.map((m, i) => {
            const off = igWarn && igRatioOff(ratios[m.key]);
            return (
              <div key={m.key} {...(readOnly ? {} : drag.rowProps(i))} {...(readOnly ? {} : drag.holdProps(i))}
                className={`relative h-[88px] w-[88px] shrink-0 overflow-hidden rounded-lg border bg-white ${off ? "border-amber-400" : "border-slate-200"} ${readOnly ? "" : drag.rowCls(i)}`}>
                {m.kind === "video"
                  ? <span className="flex h-full w-full flex-col items-center justify-center gap-1 bg-slate-800 px-1 text-white"><Icon value="i:movie" size={22} /><span className="w-full truncate text-center text-[10px]">{m.file_name || t("วิดีโอ", "Video")}</span></span>
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img src={r2ImageUrl(m.key, 320) ?? ""} alt={m.file_name ?? ""} draggable={false} onClick={() => setLb(images.findIndex((x) => x.key === m.key))} title={t("กดดูเต็มจอ", "Click to enlarge")} className="h-full w-full cursor-zoom-in object-cover" />}
                <span className={`pointer-events-none absolute left-1 top-1 rounded px-1 text-[10px] font-medium leading-4 ${i === 0 ? "bg-violet-600 text-white" : "bg-white/90 text-slate-700"}`}>{i === 0 ? t("ปก", "Cover") : i + 1}</span>
                {!readOnly && <>
                  <button type="button" data-no-hold-drag onClick={() => remove(m)} title={t("เอาออก", "Remove")} aria-label={t("เอาออก", "Remove")} className={`${mini} right-0.5 top-0.5 w-6 rounded-full text-rose-600`}><Icon name="cancel" size={12} /></button>
                  {m.kind === "image" && <button type="button" data-no-hold-drag onClick={() => setEditKey(m.key)} title={t("แต่งรูป แล้วเซฟกลับช่องนี้เป็น JPEG", "Edit, then save back here as JPEG")} className={`${mini} bottom-0.5 left-0.5 gap-0.5 rounded-md px-1.5 text-[11px] font-medium text-violet-700`}><Icon value="i:edit" size={11} />{t("แต่ง", "Edit")}</button>}
                  {m.orig && <button type="button" data-no-hold-drag onClick={() => revert(m)} title={t("กลับเป็นรูปก่อนแต่ง", "Back to the original")} aria-label={t("กลับเป็นรูปก่อนแต่ง", "Back to the original")} className={`${mini} bottom-0.5 right-0.5 w-6 rounded-md text-slate-600`}><Icon value="i:arrow-back-up" size={13} /></button>}
                </>}
              </div>
            );
          })}
          {value.length === 0 && <div className="flex h-[88px] min-w-[160px] flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 px-2 text-center text-[11px] text-slate-500"><Icon value="i:photo" size={20} className="mb-1" />{readOnly ? t("ยังไม่มีรูปจริง", "No final images yet") : t("ยังไม่มีรูปจริง ใส่ทีหลังได้", "No final images yet — you can add them later")}</div>}
        </div>
      )}
      {!readOnly && !loading && !error && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {canLib && <button type="button" onClick={() => setLib(true)} disabled={busy} className="h-9 rounded-lg border border-violet-300 px-3 text-sm font-medium text-violet-700 hover:bg-violet-50 disabled:opacity-50"><Icon value="i:photo" size={14} className="mr-1" />{t("หยิบจากคลัง", "Pick from library")}</button>}
          {canLib && <button type="button" onClick={() => setFromAlbum(true)} disabled={busy} title={t("รูปในอัลบั้มของเมนู Contents", "Images in your Contents albums")} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Icon name="library" size={14} className="mr-1" />{t("จากคอนเทนต์", "From Contents")}</button>}
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Icon value={busyVideo ? "i:hourglass" : "i:upload"} size={14} className="mr-1" />{busyVideo ? t("กำลังอัปวิดีโอ…", "Uploading video…") : t("อัปโหลด", "Upload")}</button>
          <input ref={fileRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) void addFiles(fs); }} />
        </div>
      )}
      {up && <div className="mt-2 text-xs"><UploadProgress {...up} /></div>}
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
      {warns.map((w) => (
        <p key={`${w.platform}-${w.kind}`} className="mt-1 text-[11px] text-amber-700"><Icon value="i:alert-triangle" size={12} className="mr-0.5" />
          {w.kind === "ratio"
            ? t(`${platformLabel(w.platform)}: ${w.n} รูปสูงหรือกว้างเกินที่รับ (4:5 ถึง 1.91:1) — กดแต่งเพื่อครอป หรือปล่อยไว้ ระบบเติมขอบขาวให้`, `${platformLabel(w.platform)}: ${w.n} image(s) outside 4:5–1.91:1 — edit to crop, or leave it and white edges are added`)
            : t(`${platformLabel(w.platform)}: ลงได้สูงสุด ${w.max} ไฟล์ ตอนนี้มี ${w.n}`, `${platformLabel(w.platform)}: up to ${w.max} files, you have ${w.n}`)}
        </p>
      ))}
      <ImageLightbox images={images.map((m) => ({ url: r2ImageUrl(m.key, 1600) ?? "", label: m.file_name || null }))} index={lb} onClose={() => setLb(-1)} onIndex={setLb} thumbnails={images.length > 1} />
      {fromAlbum && <SourceImagePicker kind="album" brandId={brandId} productCode={productCode} markedKeys={value.map((m) => m.key)} onClose={() => setFromAlbum(false)}
        onPick={(xs) => { add(xs.map(({ note: _n, ...m }) => m)); setFromAlbum(false); }} />}
      {lib && <AssetPicker open multiple kinds={["image", "video"]} defaultSearch={productCode || undefined} favoriteKey="content-real-media" markedKeys={value.map((m) => m.key)}
        title={t("หยิบรูปจริงจากคลัง", "Pick final images")} contextLabel={productCode ? t(`ค้น ${productCode} ให้แล้ว · ลบคำค้นเพื่อดูทั้งคลัง`, `Searching ${productCode} · clear the search to see everything`) : undefined}
        onClose={() => setLib(false)} onSelect={(rows) => { add(rows.filter((r) => r.asset_type === "image" || r.asset_type === "video").map(mediaFromLibrary)); setLib(false); }} />}
      {editing && <ImageEditor open src={r2ImageUrl(editing.key, 2400) ?? ""} fileName={editing.file_name || "photo.jpg"} outType="image/jpeg" saveLabel={t("เซฟกลับเป็น JPEG", "Save back as JPEG")} zIndex={10000} onClose={() => setEditKey(null)}
        onSave={async (r) => {
          const u = await uploadPreparedImage(new File([r.blob], r.fileName, { type: r.type }), { folder: FOLDER, fileName: r.fileName });
          const from = editing.key;
          onChange((cur) => applyEdit(cur, from, { key: u.r2_key, kind: "image", file_name: u.file_name, content_type: u.content_type, size_bytes: u.size_bytes }));
          setEditKey(null);
          toast.success(t("แต่งแล้ว เซฟกลับช่องเดิมเป็น JPEG", "Edited and saved back as JPEG"));
        }} />}
    </div>
  );
}
