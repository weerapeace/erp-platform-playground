"use client";
/**
 * กล่อง "รูปอ้างอิง / ลิงก์" ของป๊อปเพิ่มแผน + สร้างคอนเทนต์ (เจ้าของเลือก 2027-01-02)
 *   = ช่อง Ref กลาง BriefRefSlots แบบ board + กฎขนาดรูปกลาง (จุด content_plan_brief) + หยิบจากคลัง Ref
 * เก็บ: ref_image_keys · ref_links · ref_notes (คีย์ = ไฟล์รูป หรือ url ของลิงก์) — ผู้เรียกบันทึก
 */
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useUploadResize, resizeAndCap } from "@/components/upload-resize";
import { mergeLibraryRefs, refNotesFor, type RefSet } from "@/lib/content-plan-refs";
import type { LibraryRef } from "@/lib/content-ref-library";
import { BriefRefSlots } from "./brief-ref-slots";

const RefLibraryPicker = dynamic(() => import("@/components/asset-library/contents/ref-library-picker").then((m) => m.RefLibraryPicker), { ssr: false });

export function RefBox({ value, onChange, brandId }: { value: RefSet; onChange: (patch: Partial<RefSet>) => void; brandId?: string | null }) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const rz = useUploadResize("content_plan_brief", { fallbackPx: 1600 });
  const [lib, setLib] = useState(false);
  const message = useMemo(() => (type: "success" | "error" | "warning" | "info", m: string) => toast.show(m, type), [toast]);
  const has = (r: LibraryRef) => (r.kind === "image" ? !!r.r2_key && value.images.includes(r.r2_key) : !!r.url && value.links.some((l) => l.url === r.url));
  const addFromLibrary = (items: LibraryRef[]) => {
    const r = mergeLibraryRefs(value, items);
    onChange(r.next);
    if (r.skipped) toast.info(t(`ใส่แล้ว ${r.added} ชิ้น · ข้าม ${r.skipped} ชิ้น (ซ้ำหรือเต็มแล้ว)`, `Added ${r.added} · skipped ${r.skipped} (duplicate or full)`));
    setLib(false);
  };
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-xs font-medium text-slate-600">{t("รูปอ้างอิง / ลิงก์", "Reference images / links")}</span>
        <span className="flex-1" />
        {can("assets.view" as Parameters<typeof can>[0]) && (
          <button type="button" onClick={() => setLib(true)} className="text-[11px] text-violet-700 hover:underline"><Icon value="i:bookmark" size={11} className="mr-0.5" />{t("หยิบจากคลัง Ref", "Pick from library")}</button>
        )}
        {can("assets.manage" as Parameters<typeof can>[0]) && (
          <a href="/master/storage-rules?tab=image&spot=content_plan_brief" target="_blank" rel="noopener" title={t("ตั้งค่าขนาดรูป", "Image size settings")} aria-label={t("ตั้งค่าขนาดรูป", "Image size settings")} className="text-slate-400 hover:text-violet-700"><Icon value="i:settings" size={13} /></a>
        )}
      </div>
      <BriefRefSlots board images={value.images} links={value.links} notes={refNotesFor(value)}
        onImages={(images) => onChange({ images })} onLinks={(links) => onChange({ links })} onNotes={(notes) => onChange({ notes })} onMessage={message}
        prepare={async () => { const d = await rz.resolve(); return d ? async (f) => (await resizeAndCap(f, d, "long")).file : null; }} />
      {lib && <RefLibraryPicker brandId={brandId ?? null} isAdded={has} onClose={() => setLib(false)} onPick={addFromLibrary} />}
    </div>
  );
}
