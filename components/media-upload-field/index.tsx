"use client";
/**
 * MediaUploadField — อัปโหลด "รูป หรือ วิดีโอสั้น" ช่องเดียว (ของกลาง)
 * --------------------------------------------------------------------------
 * - รูป / วิดีโอ: อัปโหลด หรือ 📁 เลือกจากคลัง (AssetPicker · ช่องที่รับวิดีโอ = ปุ่มสลับ 🖼 รูป | 🎬 วิดีโอ) · วิดีโอ: MP4/WebM (เล่นได้ทุกเครื่อง)
 * - อัปที่ไหนก็เข้าคลังกลางเอง (ของกลาง lib/media-upload) — ไฟล์ซ้ำ (ชื่อ+ขนาดเท่ากัน) ใช้ไฟล์เดิม
 * - ขนาด: ≤ 4 MB ส่งผ่าน ERP ทันที · ใหญ่กว่านั้น (วิดีโอ ≤ 200 MB · รูป ≤ 20 MB) ส่งตรงเข้า R2 มีแถบ % + ยกเลิกได้
 *   (ของกลาง lib/media-upload · ⚠️ ไฟล์ใหญ่ต้องเปิด CORS ของ bucket ก่อน 1 ครั้ง — ยังไม่เปิด = ขึ้นข้อความบอกวิธี)
 * - พรีวิวในช่อง: รูป = ภาพ · วิดีโอ = เล่นเอง เงียบ วนซ้ำ
 * - 📥 ลากรูป/วิดีโอจากเครื่องมาวางในช่องได้ (ของกลาง useFileDrop · หลายไฟล์ = ใช้ไฟล์แรก)
 * - 📋 คลิกที่ช่องแล้วกด Ctrl+V = วางรูปที่คัดลอกไว้ (เช่น คัดลอกจากเว็บ/โปรแกรมแต่งรูป) — 2026-11-14 เจ้าของขอ "ใช้ได้ทั้งระบบ"
 * - layout="stack" (2026-11-14): พรีวิวเต็มความกว้างอยู่บน · ปุ่มเรียงใต้รูป — ใช้ในคอลัมน์แคบ (ฟอร์มแม่แบบ Design Library) · กดกรอบว่างเพื่อเลือกไฟล์ได้ · ค่าเริ่ม "row" = หน้าตาเดิม
 * ใช้: <MediaUploadField label value={{kind,key}} onChange={(m) => …} allowVideo />
 */
import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useToast } from "@/components/toast";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { MediaUploadError, normalizeMediaFile, uploadMediaFile, type UploadHandle } from "@/lib/media-upload";

const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });

export interface MediaValue { kind: "image" | "video"; key: string }

const keyUrl = (key: string, w?: number) => `/api/r2-image?key=${encodeURIComponent(key)}${w ? `&w=${w}` : ""}`;

export function MediaUploadField({
  label,
  hint,
  value,
  onChange,
  allowVideo = true,
  folder = "storefront-hero",
  previewRatio = "16 / 9",
  layout = "row",
  removeLabel,
  pickerZIndex,
}: {
  label: string;
  hint?: string;
  value: MediaValue | null;
  onChange: (v: MediaValue | null) => void;
  allowVideo?: boolean;
  folder?: string;
  /** สัดส่วนกรอบพรีวิว เช่น "16 / 9" · "4 / 5" */
  previewRatio?: string;
  /** row = พรีวิวซ้าย ปุ่มขวา (เดิม) · stack = พรีวิวเต็มกว้างบน ปุ่มล่าง (คอลัมน์แคบ) */
  layout?: "row" | "stack";
  /** ป้ายปุ่มเอารูปออก (ค่าเริ่ม "เอาออก") เช่น "กลับไปใช้รูปเว็บ" */
  removeLabel?: string;
  /** ชั้นของป๊อปเลือกจากคลัง — ช่องนี้อยู่ในป๊อปที่ตั้ง zIndex สูง ต้องส่งค่าที่สูงกว่า (ไม่ส่ง = ค่าปกติ) */
  pickerZIndex?: number;
}) {
  const toast = useToast();
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  /** กำลังอัปโหลด · pct = ไฟล์ใหญ่ (มีแถบ %) · null = ไฟล์เล็ก (รอสั้น ๆ) */
  const [busy, setBusy] = useState<{ pct: number | null } | null>(null);
  const handleRef = useRef<UploadHandle | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const upload = async (picked: File) => {
    // ชนิดจริงจากหัวไฟล์ (บางเครื่องส่ง MP4 มาไม่บอกชนิด → เคยถูกนึกว่าเป็นรูป)
    const file = await normalizeMediaFile(picked);
    const isVideo = file.type.startsWith("video/");
    if (isVideo && !allowVideo) return toast.error(t("ช่องนี้รับเฉพาะรูป", "This field takes images only"));
    if (file.type === "video/quicktime") toast.warning(t("ไฟล์ .MOV บางไฟล์เล่นบน Chrome/Android ไม่ได้ — แนะนำแปลงเป็น MP4 (H.264)", "Some .MOV files don't play on Chrome/Android — converting to MP4 (H.264) is recommended"));
    setProblem(null);
    setBusy({ pct: null });
    try {
      const key = await uploadMediaFile(file, {
        folder,
        onStart: (h) => (handleRef.current = h),
        onProgress: (pct) => setBusy({ pct }),
        onNotice: (m) => toast.info(m),
      });
      onChange({ kind: isVideo ? "video" : "image", key });
      toast.success(t("อัปโหลดแล้ว", "Uploaded"));
    } catch (e) {
      const err = e instanceof MediaUploadError ? e : null;
      if (err?.code === "aborted") toast.info(err.message);
      else if (err?.code === "blocked") setProblem(err.message);
      else toast.error(err?.message ?? t("เชื่อมต่อไม่ได้", "Could not connect"));
    } finally {
      handleRef.current = null;
      setBusy(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  /** Ctrl+V: เอาไฟล์รูป (หรือวิดีโอ) ตัวแรกจากคลิปบอร์ด — ไม่มีไฟล์ (วางข้อความ) = ปล่อยผ่าน ไม่ทำอะไร */
  const onPaste = (e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/") || (allowVideo && f.type.startsWith("video/")));
    if (!files.length) return;
    e.preventDefault();
    if (busy) { toast.warning(t("กำลังอัปโหลดอยู่ — รอสักครู่แล้ววางใหม่", "Still uploading — wait a moment, then paste again")); return; }
    void upload(files[0]);
  };

  const drop = useFileDrop((files) => void upload(files[0]), {
    accept: allowVideo ? ["image/", "video/"] : "image/",
    disabled: !!busy,
    onReject: () => toast.error(allowVideo ? t("ลากมาได้เฉพาะรูป หรือวิดีโอ MP4/WebM", "Only images or MP4/WebM videos can be dropped") : t("ช่องนี้รับเฉพาะรูป", "This field takes images only")),
    onBusy: () => toast.warning(t("กำลังอัปโหลดอยู่ — รอสักครู่แล้วลากใหม่", "Still uploading — wait a moment, then drop again")),
  });

  const inputEl = <input ref={inputRef} type="file" accept={allowVideo ? "image/*,video/mp4,video/webm,.mp4,.m4v,.webm" : "image/*"} className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />;
  const picker = pickerOpen && (
    <AssetPicker
      open
      onClose={() => setPickerOpen(false)}
      zIndex={pickerZIndex}
      typeFilter={allowVideo ? undefined : "image"}
      kinds={allowVideo ? ["image", "video"] : undefined}
      title={`${allowVideo ? t("เลือกรูป / วิดีโอ", "Pick image / video") : t("เลือกรูป", "Pick image")} — ${label}`}
      onSelect={(rows) => {
        const a = rows[0];
        if (a?.r2_key) onChange({ kind: a.asset_type === "video" ? "video" : "image", key: a.r2_key });
        setPickerOpen(false);
      }}
    />
  );
  if (layout === "stack") {
    const btn = "h-8 px-2 text-[12px] rounded-lg border border-slate-200 bg-white hover:border-slate-400 inline-flex items-center justify-center gap-1 disabled:opacity-50 min-w-0";
    return (
      <div {...drop.zone("field")} onPaste={onPaste} className="relative">
        <FileDropHint show={drop.over === "field"} label={`${allowVideo ? t("วางรูป/วิดีโอเพื่ออัปโหลด", "Drop image/video to upload") : t("วางรูปเพื่ออัปโหลด", "Drop image to upload")} — ${label}`} />
        <label className="block text-[12px] text-slate-500 mb-1">{label}</label>
        {inputEl}
        <div tabIndex={0} role="button" title={t("คลิกเพื่อเลือกไฟล์ · หรือคลิกแล้วกด Ctrl+V เพื่อวางรูปที่คัดลอกไว้", "Click to choose a file · or click then Ctrl+V to paste a copied image")}
          onClick={() => !value && !busy && inputRef.current?.click()}
          onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !value) { e.preventDefault(); inputRef.current?.click(); } }}
          className={`relative w-full rounded-xl border overflow-hidden flex items-center justify-center outline-none focus:ring-2 focus:ring-blue-300 ${value ? "border-slate-200 bg-white" : "border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 cursor-pointer"}`}
          style={{ aspectRatio: previewRatio }}>
          {value ? (
            value.kind === "video"
              ? <video key={value.key} src={keyUrl(value.key)} className="w-full h-full object-contain" autoPlay muted loop playsInline />
              // eslint-disable-next-line @next/next/no-img-element
              : <img src={keyUrl(value.key, 600)} alt="" className="w-full h-full object-contain" />
          ) : (
            <span className="flex flex-col items-center gap-1.5 text-center px-3 text-slate-400">
              <Icon value="i:photo" className="text-[26px]" />
              <span className="text-[12.5px] text-slate-500">{busy ? (busy.pct != null ? t(`กำลังอัปโหลด ${busy.pct}%`, `Uploading ${busy.pct}%`) : t("กำลังอัปโหลด…", "Uploading…")) : t("คลิกเพื่อเลือกรูป", "Click to choose an image")}</span>
              <span className="text-[11px] leading-snug">{t("หรือลากมาวาง · Ctrl+V", "or drag it here · Ctrl+V")}</span>
            </span>
          )}
        </div>
        {busy?.pct != null && (
          <div className="flex items-center gap-2 mt-1.5">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-blue-100"><div className="h-full bg-blue-500 transition-all" style={{ width: `${busy.pct}%` }} /></div>
            <button type="button" onClick={() => handleRef.current?.abort()} className="shrink-0 text-[11px] text-rose-500 hover:underline">{t("ยกเลิก", "Cancel")}</button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-1.5 mt-1.5">
          <button type="button" disabled={!!busy} onClick={() => inputRef.current?.click()} className={btn}><Icon value="i:upload" /><span className="truncate">{value ? t("เปลี่ยนรูป", "Change") : t("อัปโหลด", "Upload")}</span></button>
          <button type="button" onClick={() => setPickerOpen(true)} className={btn}><Icon value="i:photo" /><span className="truncate">{t("เลือกจากคลัง", "From library")}</span></button>
        </div>
        {value && <button type="button" onClick={() => onChange(null)} className="mt-1 text-[11px] text-rose-500 hover:underline">{removeLabel ?? t("เอารูปออก", "Remove image")}</button>}
        {hint && <p className="mt-1 text-[11px] text-slate-400 leading-snug">{hint}</p>}
        {problem && <p className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-800">{problem}</p>}
        {picker}
      </div>
    );
  }

  return (
    <div {...drop.zone("field")} onPaste={onPaste} className="relative">
      <FileDropHint show={drop.over === "field"} label={`${allowVideo ? t("วางรูป/วิดีโอเพื่ออัปโหลด", "Drop image/video to upload") : t("วางรูปเพื่ออัปโหลด", "Drop image to upload")} — ${label}`} />
      <label className="block text-[11px] font-medium text-slate-500 mb-1">{label}</label>
      <div className="flex items-start gap-2">
        <div tabIndex={0} title={t("คลิกแล้วกด Ctrl+V เพื่อวางรูปที่คัดลอกไว้", "Click then Ctrl+V to paste a copied image")} className="shrink-0 w-40 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center text-[11px] text-slate-400 outline-none focus:ring-2 focus:ring-blue-300" style={{ aspectRatio: previewRatio }}>
          {value ? (
            value.kind === "video" ? (
              <video key={value.key} src={keyUrl(value.key)} className="w-full h-full object-cover" autoPlay muted loop playsInline />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={keyUrl(value.key, 400)} alt="" className="w-full h-full object-cover" />
            )
          ) : (
            <span className="text-center leading-snug px-1">
              {t("ยังไม่มี", "None yet")}
              <br />
              <span className="text-[10px] text-slate-300">{allowVideo ? t("ลากรูป/วิดีโอมาวาง หรือคลิกแล้ว Ctrl+V", "Drag an image/video here, or click then Ctrl+V") : t("ลากรูปมาวาง หรือคลิกแล้ว Ctrl+V", "Drag an image here, or click then Ctrl+V")}</span>
            </span>
          )}
        </div>
        <div className="flex flex-col gap-1.5 min-w-0">
          {inputEl}
          <button type="button" disabled={!!busy} onClick={() => inputRef.current?.click()} className="text-xs px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:border-blue-400 disabled:opacity-50">
            {busy ? (busy.pct != null ? t(`กำลังอัปโหลด ${busy.pct}%`, `Uploading ${busy.pct}%`) : t("กำลังอัปโหลด…", "Uploading…")) : allowVideo ? t("⬆ อัปโหลดรูป/วิดีโอ", "⬆ Upload image/video") : t("⬆ อัปโหลดรูป", "⬆ Upload image")}
          </button>
          {busy?.pct != null && (
            <div className="flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-blue-100">
                <div className="h-full bg-blue-500 transition-all" style={{ width: `${busy.pct}%` }} />
              </div>
              <button type="button" onClick={() => handleRef.current?.abort()} className="shrink-0 text-[11px] text-rose-500 hover:underline">
                {t("ยกเลิก", "Cancel")}
              </button>
            </div>
          )}
          <button type="button" onClick={() => setPickerOpen(true)} className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-slate-400">{allowVideo ? t("📁 เลือกจากคลัง (รูป/วิดีโอ)", "📁 From library (image/video)") : t("🖼 เลือกรูปจากคลัง", "🖼 Pick from library")}</button>
          {value && <button type="button" onClick={() => onChange(null)} className="text-[11px] text-rose-500 hover:underline text-left">{removeLabel ?? t("เอาออก", "Remove")}</button>}
          {hint && <p className="text-[10px] text-slate-400 leading-snug">{hint}</p>}
          {problem && <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-800">⚠️ {problem}</p>}
        </div>
      </div>
      {picker}
    </div>
  );
}
