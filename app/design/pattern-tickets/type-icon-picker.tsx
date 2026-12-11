"use client";

/**
 * ตัวเลือกไอคอนประเภทงาน (ใช้ในป๊อปเปลี่ยนไอคอนบนแผ่น + หน้าตั้งค่าประเภทงาน)
 *   2026-12-11: ย้ายมาใช้ตัวเลือกไอคอนกลาง (IconPickerModal) — ไอคอนเส้น · ขยับ (ชิ้นส่วนขยับ · ฉาก · งานผลิต · คลังอัปโหลด) ในที่เดียว
 *   ยังอัปโหลดรูปนิ่งเฉพาะประเภทงานได้ (R2 folder pattern-icons) · ค่าเดิม img:pattern-icons/… ใช้ต่อได้
 *   ไม่บันทึกเอง — คืนค่าที่เลือกผ่าน onChange (ผู้เรียกกดบันทึก)
 */
import { useRef, useState } from "react";
import { IconPickerModal } from "@/components/icon/icon-picker-modal";
import { Icon, useIconSettings } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { MediaUploadError, uploadMediaFile } from "@/lib/media-upload";
import { PATTERN_ICON_FOLDER, typeColorCls, typeIconKind, typeIconSize } from "@/lib/pattern-tickets";

const IMAGE_TYPES = /^image\/(png|jpeg|webp|gif)$/;

/** กรอบตัวอย่างไอคอน (สีพื้นตามประเภท · รูปอัปเองพื้นเทาอ่อน) */
export function TypeIconBox({ value, color, box }: { value: string; color: string; box: number }) {
  const kind = typeIconKind(value);
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl ${kind === "uploaded" ? "bg-slate-50" : typeColorCls(color)}`}
      style={{ width: box, height: box, fontSize: Math.round(box / 2) }}>
      <Icon value={value} size={typeIconSize(value, box)} />
    </span>
  );
}

export function TypeIconPicker({ value, color, defaultValue, onChange, onBusy }: {
  value: string;
  color: string;
  /** ค่าตั้งต้นของประเภท (ปุ่ม "กลับเป็นไอคอนเดิม") */
  defaultValue?: string;
  onChange: (v: string) => void;
  /** แจ้งว่ากำลังอัปโหลด (ผู้เรียกปิดปุ่มบันทึกระหว่างนี้) */
  onBusy?: (busy: boolean) => void;
}) {
  const t = useT();
  const toast = useToast();
  const settings = useIconSettings();
  const kind = typeIconKind(value);
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState<UploadProgressState | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /** รูปนิ่งเฉพาะประเภทงาน (ไอคอนขยับอัปที่ตัวเลือกกลาง › ขยับ › อัปโหลดเอง) */
  const upload = async (file: File) => {
    if (!IMAGE_TYPES.test(file.type)) { toast.warning(t("ใช้รูป PNG / JPG / WEBP / GIF — ไอคอนขยับ (Lottie) อัปที่ “เลือกไอคอน” › ขยับ › อัปโหลดเอง", "Use a PNG / JPG / WEBP / GIF image — animated icons (Lottie) go in “Choose icon” › Animated › Uploaded")); return; }
    setUp({ name: file.name, size: file.size, pct: null }); onBusy?.(true);
    try {
      const key = await uploadMediaFile(file, { folder: PATTERN_ICON_FOLDER, onProgress: (pct) => setUp((u) => u && { ...u, pct }) });
      onChange(`img:${key}`);
    } catch (e) {
      if (!(e instanceof MediaUploadError && e.code === "aborted")) toast.error(t(`อัปโหลดไม่สำเร็จ: ${(e as Error).message}`, `Upload failed: ${(e as Error).message}`));
    } finally {
      setUp(null); onBusy?.(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setOpen(true)} title={t("เลือกไอคอน", "Choose icon")} className="rounded-xl hover:ring-2 hover:ring-blue-200">
          <TypeIconBox value={value} color={color} box={64} />
        </button>
        <div className="min-w-0 text-xs text-slate-500">
          <div>{kind === "library" ? t("ไอคอนขยับ (ขยับเมื่อเอาเมาส์ชี้)", "Animated icon (animates on hover)") : kind === "uploaded" ? t("รูปที่อัปโหลด", "Uploaded image") : t("ไอคอนเส้น", "Line icon")}</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline">
              <Icon value="i:palette" /> {t("เลือกไอคอน…", "Choose icon…")}
            </button>
            {!up && (
              <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 text-slate-600 hover:underline">
                <Icon value="i:upload" /> {t("อัปโหลดรูปเอง", "Upload image")}
              </button>
            )}
            {defaultValue && value !== defaultValue && (
              <button type="button" onClick={() => onChange(defaultValue)} className="inline-flex items-center gap-1 text-slate-600 hover:underline">
                <Icon value="i:refresh" /> {t("กลับเป็นไอคอนเดิม", "Reset to default")}
              </button>
            )}
          </div>
        </div>
      </div>
      {up && <UploadProgress {...up} />}
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
      {open && (
        <IconPickerModal open title={t("เลือกไอคอนประเภทงาน", "Choose job type icon")} value={value} settings={settings}
          defaultValue={defaultValue}
          onPick={(v) => onChange(v ?? defaultValue ?? value)} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}
