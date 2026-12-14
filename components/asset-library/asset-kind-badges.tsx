"use client";
/**
 * คลังไฟล์: ป้าย "ประเภท + ไฟล์จริงอยู่ไหน" บนบัตรรูป/หน้ารายละเอียด (เจ้าของเลือก 2026-12-14)
 *   ประเภท = รูปทั่วไป / Artwork / ไฟล์พิมพ์ (upload-type-chooser)
 *   ไฟล์จริง (เฉพาะ Artwork/ไฟล์พิมพ์) = ในคลัง (เก็บขนาดเต็ม · full_file) / ต้นฉบับใน Drive / ยังไม่มีไฟล์จริง
 * รูปทั่วไปเป็นไฟล์จริงในคลังอยู่แล้ว → ไม่ต้องมีป้ายที่อยู่
 */
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { isUploadKind, uploadKindOptions } from "@/lib/asset-upload-kind";

const KIND_TONE: Record<string, string> = {
  upload: "bg-slate-100 text-slate-600 border-slate-200",
  artwork: "bg-violet-50 text-violet-700 border-violet-200",
  print: "bg-sky-50 text-sky-700 border-sky-200",
};

export function AssetKindBadges({ a, small }: { a: { source: string; full_file?: boolean; master_url?: string | null }; small?: boolean }) {
  const t = useT();
  if (!isUploadKind(a.source)) return null;
  const opt = uploadKindOptions(t).find((o) => o.kind === a.source)!;
  const cls = `inline-flex items-center gap-0.5 rounded border font-medium ${small ? "px-1 py-px text-[9px]" : "px-1.5 py-0.5 text-[11px]"}`;
  const onDrive = /drive\.google\.com|\/folders\//i.test(a.master_url ?? "");
  const where = a.source === "upload" ? null
    : a.full_file ? { tone: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: "database", label: t("ไฟล์จริงในคลัง", "Real file in library"), tip: t("รูปในคลังเป็นไฟล์ขนาดเต็ม โหลดไปใช้/พิมพ์ได้เลย", "The library copy is the full-size file — download and print it") }
    : onDrive ? { tone: "bg-blue-50 text-blue-700 border-blue-200", icon: "cloud", label: t("ต้นฉบับใน Drive", "Original on Drive"), tip: t("ในคลังเป็นรูปย่อ ไฟล์จริงอยู่ Google Drive", "The library has a smaller preview — the real file is on Google Drive") }
    : { tone: "bg-amber-50 text-amber-700 border-amber-200", icon: "alert-triangle", label: t("ยังไม่มีไฟล์จริง", "No real file yet"), tip: t("ในคลังเป็นรูปย่อ และยังไม่ได้ผูกไฟล์จริง", "The library has a preview only and no real file is linked") };
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className={`${cls} ${KIND_TONE[a.source]}`}><Icon name={opt.icon} size={small ? 10 : 12} />{opt.label}</span>
      {where && <span className={`${cls} ${where.tone}`} title={where.tip}><Icon name={where.icon} size={small ? 10 : 12} />{where.label}</span>}
    </span>
  );
}
