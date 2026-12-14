"use client";

/**
 * 🖼 PngSlot — ช่องใหญ่ใส่รูป PNG พื้นใส (ของกลาง)
 *
 * ใช้ใน: Parent SKU คอลัมน์ซ้ายใต้รูปสินค้า (config.sideImageSlots ของ MasterCRUD) · ตัวจัดหน้าเว็บ แผง "🖼 รูป PNG ของสินค้า" (การ์ดบนฉาก)
 * ทำได้: ลากรูปมาวาง · คลิกเลือก · วาง (Ctrl+V) · เปลี่ยน · เอาออก (ถามยืนยันก่อน)
 * พื้นตารางหมากรุก = เห็นทันทีว่าพื้นใสจริงไหม · รับเฉพาะ PNG/WebP · รูปไม่มีพื้นใส = บันทึกได้แต่เตือน
 * บันทึกทันทีผ่าน onSave(key) — ผู้ใช้ส่งที่บันทึกเอง (ทั้ง 2 ที่ใช้ /api/website/product-png: สิทธิ์ + audit + ล้างแคชเว็บ)
 * อัปโหลดไฟล์ผ่าน /api/admin/upload (สิทธิ์ files.upload · ไม่แปลงไฟล์ = ความใสอยู่ครบ)
 * ห้ามใช้: รูปทั่วไปที่ไม่ต้องใสพื้น → ใช้ ImageInput / ImageManager
 */
import { useRef, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { useFileUploadAccess } from "@/components/upload-permission";
import { ConfirmDialog } from "@/components/modal";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";

const ACCEPT = "image/png,image/webp";
/** พื้นตารางหมากรุก (เห็นส่วนที่ใส) */
const CHECKER: React.CSSProperties = {
  backgroundColor: "#fff",
  backgroundImage: "conic-gradient(#e8ecf1 25%, transparent 0 50%, #e8ecf1 0 75%, transparent 0)",
  backgroundSize: "16px 16px",
};

/** r2 key | URL → ลิงก์รูปย่อ */
export function pngSlotUrl(v: string | null | undefined, w = 480): string | null {
  if (!v) return null;
  if (/^https?:\/\//.test(v) || v.startsWith("/")) return v;
  return `/api/r2-image?key=${encodeURIComponent(v)}&w=${w}`;
}

/** มีพิกเซลใส/โปร่งไหม (ย่อเหลือ 64px ก่อนตรวจ) · อ่านไม่ได้ = null */
async function hasTransparency(file: File): Promise<boolean | null> {
  try {
    const bmp = await createImageBitmap(file);
    const w = 64;
    const h = Math.max(1, Math.round((64 * bmp.height) / Math.max(1, bmp.width)));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    return false;
  } catch {
    return null;
  }
}

export function PngSlot({
  value,
  onSave,
  label,
  hint,
  ghost,
  caption,
  size = "lg",
  readonly,
}: {
  /** r2 key หรือ URL ของรูปตอนนี้ · null = ยังไม่มี */
  value: string | null;
  /** บันทึกค่าใหม่ (null = เอาออก) → คืนข้อความผิดพลาด หรือ null = สำเร็จ */
  onSave: (key: string | null) => Promise<string | null>;
  label?: string;
  hint?: string;
  /** รูปจาง ๆ ในช่องว่าง (เช่น รูปสินค้าปกติ) ให้รู้ว่าช่องนี้ของสินค้าไหน */
  ghost?: string | null;
  /** ใต้ช่อง (เช่น รหัส + ชื่อสินค้า) */
  caption?: ReactNode;
  /** lg = ช่องในหน้าสินค้า (กว้าง 1/3 ของคอลัมน์ — เจ้าของขอย่อ 2026-10-23) · md = ช่องในตาราง (แผงหลายสินค้า) */
  size?: "lg" | "md";
  readonly?: boolean;
}) {
  const t = useT();
  const [busy, setBusy] = useState<"" | "upload" | "save">("");
  const [err, setErr] = useState<string | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [askRemove, setAskRemove] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { uploadDisabled, uploadDeniedMessage } = useFileUploadAccess(readonly);
  const url = pngSlotUrl(value, size === "lg" ? 480 : 320);
  const md = size === "md";
  const locked = !!readonly || !!busy;

  const handleFile = async (file: File) => {
    if (uploadDisabled) return setErr(uploadDeniedMessage ?? tr("อัปโหลดไม่ได้", "Can't upload"));
    if (!/^image\/(png|webp)$/.test(file.type)) return setErr(tr("ต้องเป็นไฟล์ PNG พื้นใส (หรือ WebP)", "Must be a transparent PNG (or WebP)"));
    setErr(null);
    setWarn(null);
    setBusy("upload");
    try {
      const clear = await hasTransparency(file);
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "parent-skus/png");
      const j = await apiFetch("/api/admin/upload", { method: "POST", body: fd }).then((r) => r.json());
      if (j.error || !j.r2_key) return setErr(j.error || tr("อัปโหลดไม่สำเร็จ", "Upload failed"));
      setBusy("save");
      const e = await onSave(String(j.r2_key));
      if (e) return setErr(e);
      if (clear === false) setWarn(tr("รูปนี้ไม่มีพื้นใส — บนการ์ดจะเห็นเป็นกล่องสี่เหลี่ยม", "This image has no transparency — it will show as a box on the card"));
    } catch (e) {
      setErr(e instanceof Error ? e.message : tr("อัปโหลดไม่สำเร็จ", "Upload failed"));
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const remove = async () => {
    setAskRemove(false);
    setBusy("save");
    setErr(null);
    setWarn(null);
    const e = await onSave(null).catch((x: unknown) => (x instanceof Error ? x.message : tr("เอาออกไม่สำเร็จ", "Couldn't remove")));
    setBusy("");
    if (e) setErr(e);
  };
  const pick = () => !locked && !uploadDisabled && fileRef.current?.click();

  return (
    <div className="min-w-0">
      {label && (
        <div className="mb-1 flex items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-700">{label}</span>
          {value ? <span className="rounded bg-emerald-50 px-1.5 text-[10px] text-emerald-700">{t("✓ มีแล้ว", "✓ Added")}</span> : <span className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-500">{t("ยังไม่มี", "None yet")}</span>}
        </div>
      )}
      <div
        role="button"
        tabIndex={locked ? -1 : 0}
        aria-label={(value ? t("เปลี่ยนรูป PNG", "Change PNG image") : t("ใส่รูป PNG", "Add PNG image")) + (label ? ` ${label}` : "")}
        onClick={() => !value && pick()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), pick())}
        onPaste={(e) => {
          if (locked) return;
          const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
          if (f) {
            e.preventDefault();
            void handleFile(f);
          }
        }}
        onDragOver={(e) => {
          if (locked) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (locked) return;
          const f = Array.from(e.dataTransfer.files).find((x) => x.type.startsWith("image/"));
          if (f) void handleFile(f);
        }}
        className={`group relative aspect-square ${md ? "w-full" : "w-1/3 min-w-[150px]"} overflow-hidden rounded-xl border-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-orange-200 ${
          over ? "border-orange-400" : value ? "border-slate-200" : "cursor-pointer border-dashed border-slate-300 hover:border-orange-300"
        }`}
        style={CHECKER}
        title={readonly ? undefined : t("ลากรูป PNG มาวาง · คลิกเลือก · วาง (Ctrl+V)", "Drag a PNG here · click to choose · paste (Ctrl+V)")}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={label ?? "PNG"} className="absolute inset-0 h-full w-full object-contain p-[6%]" draggable={false} />
        ) : (
          <>
            {ghost && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={ghost} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover opacity-20 grayscale" draggable={false} />
            )}
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-2 text-center text-slate-500">
              <span className={md ? "text-xl leading-none" : "text-3xl leading-none"}>＋</span>
              <span className={`${md ? "text-[10px]" : "text-xs"} font-medium`}>{readonly ? t("ยังไม่มีรูป PNG", "No PNG image yet") : md ? t("ลาก PNG มาวาง", "Drop PNG here") : t("ลากรูป PNG มาวาง", "Drag a PNG image here")}</span>
              {!md && !readonly && <span className="text-[10px] text-slate-400">{t("คลิกเลือก · วาง (Ctrl+V) · พื้นใสเท่านั้น", "Click to choose · paste (Ctrl+V) · transparent only")}</span>}
            </span>
          </>
        )}
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center bg-white/70 text-[11px] font-medium text-slate-600">
            {busy === "upload" ? t("กำลังอัปโหลด…", "Uploading…") : t("กำลังบันทึก…", "Saving…")}
          </span>
        )}
        {value && !readonly && !busy && (
          <span className="absolute right-1.5 top-1.5 flex gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
            <button type="button" onClick={pick} className="rounded-md border border-slate-200 bg-white/95 px-1.5 py-0.5 text-[10px] shadow-sm hover:bg-slate-50" title={t("เปลี่ยนรูป", "Change image")}>
              📷{md ? "" : t(" เปลี่ยน", " Change")}
            </button>
            <button type="button" onClick={() => setAskRemove(true)} className="rounded-md border border-slate-200 bg-white/95 px-1.5 py-0.5 text-[10px] text-rose-600 shadow-sm hover:bg-rose-50" title={t("เอารูป PNG ออก", "Remove PNG image")}>
              ✕{md ? "" : t(" เอาออก", " Remove")}
            </button>
          </span>
        )}
        <input ref={fileRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => e.target.files?.[0] && void handleFile(e.target.files[0])} />
      </div>
      {caption && <div className="mt-1 min-w-0">{caption}</div>}
      {hint && !err && !warn && <p className="mt-1 text-[11px] leading-snug text-slate-400">{hint}</p>}
      {warn && <p className="mt-1 text-[11px] leading-snug text-amber-600">⚠ {warn}</p>}
      {err && <p className="mt-1 text-[11px] leading-snug text-rose-600">{err}</p>}
      <ConfirmDialog
        open={askRemove}
        onClose={() => setAskRemove(false)}
        onConfirm={() => void remove()}
        title={t("เอารูป PNG ออก?", "Remove PNG image?")}
        message={t("สินค้านี้จะไม่โชว์ใน Section การ์ดบนฉาก จนกว่าจะใส่รูป PNG ใหม่ (ไฟล์รูปเดิมไม่ถูกลบ)", "This product won't show in the scene card section until a new PNG is added (the original file is not deleted)")}
        confirmText={t("เอาออก", "Remove")}
        variant="danger"
      />
    </div>
  );
}
