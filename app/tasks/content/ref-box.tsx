"use client";
/**
 * กล่อง "รูปอ้างอิง / ลิงก์" ของป๊อปเพิ่มแผน + สร้างคอนเทนต์ (เจ้าของเลือก 2027-01-02)
 *   = ช่อง Ref กลาง BriefRefSlots แบบ board + กฎขนาดรูปกลาง (จุด content_plan_brief) + หยิบจากคลังรูปกลาง (AssetPicker ค้นสินค้าที่เลือกไว้ให้) + ที่กดดาวไว้ (คลัง Ref)
 *   ไว้ดูเป็นแนวเท่านั้น ไม่ถูกโพสต์ — รูปที่จะโพสต์อยู่กล่อง real-media-box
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
const SourceImagePicker = dynamic(() => import("./source-image-picker").then((m) => m.SourceImagePicker), { ssr: false });
const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });

export function RefBox({ value, onChange, brandId, productCode, campaignId }: { value: RefSet; onChange: (patch: Partial<RefSet>) => void; brandId?: string | null; productCode?: string | null; /** แคมเปญที่เลือกในฟอร์ม → เปิดแคมเปญนั้นให้เลย */ campaignId?: string | null }) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const rz = useUploadResize("content_plan_brief", { fallbackPx: 1600 });
  const [lib, setLib] = useState<"all" | "star" | "campaign" | "trend" | null>(null);
  const message = useMemo(() => (type: "success" | "error" | "warning" | "info", m: string) => toast.show(m, type), [toast]);
  const has = (r: LibraryRef) => (r.kind === "image" ? !!r.r2_key && value.images.includes(r.r2_key) : !!r.url && value.links.some((l) => l.url === r.url));
  const addFromLibrary = (items: Parameters<typeof mergeLibraryRefs>[1]) => {
    const r = mergeLibraryRefs(value, items);
    onChange(r.next);
    if (r.skipped) toast.info(t(`ใส่แล้ว ${r.added} ชิ้น · ข้าม ${r.skipped} ชิ้น (ซ้ำหรือเต็มแล้ว)`, `Added ${r.added} · skipped ${r.skipped} (duplicate or full)`));
    setLib(null);
  };
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-xs font-medium text-slate-600">{t("อ้างอิง", "References")}</span>
        <span className="text-[11px] text-slate-400">{t("ดูเป็นแนว ไม่ถูกโพสต์", "For guidance, never posted")}</span>
        <span className="flex-1" />
        {can("assets.manage" as Parameters<typeof can>[0]) && (
          <a href="/master/storage-rules?tab=image&spot=content_plan_brief" target="_blank" rel="noopener" title={t("ตั้งค่าขนาดรูป", "Image size settings")} aria-label={t("ตั้งค่าขนาดรูป", "Image size settings")} className="text-slate-400 hover:text-violet-700"><Icon value="i:settings" size={13} /></a>
        )}
      </div>
      <BriefRefSlots board images={value.images} links={value.links} notes={refNotesFor(value)}
        onImages={(images) => onChange({ images })} onLinks={(links) => onChange({ links })} onNotes={(notes) => onChange({ notes })} onMessage={message}
        prepare={async () => { const d = await rz.resolve(); return d ? async (f) => (await resizeAndCap(f, d, "long")).file : null; }} />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {can("assets.view" as Parameters<typeof can>[0]) && <>
          <button type="button" onClick={() => setLib("all")} className="h-9 rounded-lg border border-violet-300 px-3 text-sm font-medium text-violet-700 hover:bg-violet-50"><Icon value="i:photo" size={14} className="mr-1" />{t("หยิบจากคลัง", "Pick from library")}</button>
          <button type="button" onClick={() => setLib("star")} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:star" size={14} className="mr-1" />{t("ที่กดดาวไว้", "Starred")}</button>
          </>}
          {can("tasks.view" as Parameters<typeof can>[0]) && <button type="button" onClick={() => setLib("campaign")} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:speakerphone" size={14} className="mr-1" />{t("จากแคมเปญ", "From a campaign")}</button>}
          {can("tasks.view" as Parameters<typeof can>[0]) && <button type="button" onClick={() => setLib("trend")} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:trending-up" size={14} className="mr-1" />{t("จากเทรนด์", "From trends")}</button>}
        </div>
      {(lib === "campaign" || lib === "trend") && <SourceImagePicker key={lib} kind={lib} brandId={brandId ?? null} productCode={productCode} startId={lib === "campaign" ? campaignId : null} markedKeys={value.images} onClose={() => setLib(null)}
        onPick={(xs) => addFromLibrary(xs.map((x) => ({ kind: "image" as const, r2_key: x.key, url: null, title: null, note: null })))} />}
      {lib === "star" && <RefLibraryPicker brandId={brandId ?? null} isAdded={has} onClose={() => setLib(null)} onPick={addFromLibrary} />}
      {lib === "all" && <AssetPicker open multiple typeFilter="image" defaultSearch={productCode || undefined} favoriteKey="content-ref" markedKeys={value.images} title={t("หยิบรูปอ้างอิงจากคลัง", "Pick reference images")}
        contextLabel={productCode ? t(`ค้น ${productCode} ให้แล้ว · ลบคำค้นเพื่อดูทั้งคลัง`, `Searching ${productCode} · clear the search to see everything`) : undefined}
        onClose={() => setLib(null)} onSelect={(rows) => addFromLibrary(rows.map((r) => ({ kind: "image" as const, r2_key: r.r2_key, url: null, title: r.title, note: null })))} />}
    </div>
  );
}
