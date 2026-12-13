"use client";
/**
 * ป๊อปแก้ชิ้นส่วนในคลัง (ชื่อ · เพศ · ซ่อนผม · แก้รอยตัดด้วย CutEditor) — เปิดจากการ์ดในแกลเลอรี
 */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { avatarSrc } from "@/lib/r2-image";
import { AVATAR_GENDERED, type AvatarGender, type AvatarPartRow } from "@/lib/avatar-parts";
import { CutEditor } from "./cut-editor";
import { imageDataToBlob, urlToImageData } from "./cut-run";
import { callParts } from "./parts-common";

/** ป๊อปแก้ชิ้นส่วน (ชื่อ · เพศ · ซ่อนผม · แก้รอยตัด) */
export function PartEditModal({ row, onClose, onSaved }: { row: AvatarPartRow; onClose: () => void; onSaved: () => void }) {
  const t = useT(); const toast = useToast();
  const [nameTh, setNameTh] = useState(row.name_th); const [nameEn, setNameEn] = useState(row.name_en ?? "");
  const [g, setG] = useState<AvatarGender>(row.gender ?? "f");
  const [clip, setClip] = useState(!!row.meta?.clip_hair);
  const [layer, setLayer] = useState<ImageData | null>(null);
  const [orig, setOrig] = useState<{ layer: ImageData; source: ImageData | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = nameTh !== row.name_th || nameEn !== (row.name_en ?? "") || g !== (row.gender ?? "f") || clip !== !!row.meta?.clip_hair || !!layer;
  const openBrush = async () => {
    try {
      const [l, s] = await Promise.all([urlToImageData(avatarSrc(row.image_key)!), row.source_key ? urlToImageData(avatarSrc(row.source_key)!).catch(() => null) : Promise.resolve(null)]);
      setOrig({ layer: l, source: s });
    } catch { toast.error(t("โหลดรูปไม่ได้", "Couldn't load the image")); }
  };
  const save = async () => {
    if (!nameTh.trim()) { toast.error(t("กรุณาตั้งชื่อชิ้นส่วน", "Enter a name for this part")); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("action", "edit"); fd.append("id", row.id); fd.append("name_th", nameTh.trim()); fd.append("name_en", nameEn.trim());
      if (AVATAR_GENDERED[row.category]) fd.append("gender", g);
      if (row.category === "hat") fd.append("clip_hair", clip ? "1" : "0");
      if (layer) fd.append("file", new File([await imageDataToBlob(layer)], "part.png", { type: "image/png" }));
      await callParts("PATCH", fd);
      toast.success(t("บันทึกแล้ว", "Saved")); onSaved(); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  return (
    <ERPModal open onClose={onClose} title={t("แก้ชิ้นส่วน", "Edit part")} size="lg" hasUnsavedChanges={dirty} defaultExpanded={false} storageKey="avatar-part-edit"
      footer={<div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-300 px-4 text-sm">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={save} disabled={busy} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button></div>}>
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-slate-600">{t("ชื่อไทย", "Thai name")}<input value={nameTh} onChange={(e) => setNameTh(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
          <label className="text-xs text-slate-600">{t("ชื่ออังกฤษ", "English name")}<input value={nameEn} onChange={(e) => setNameEn(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
        </div>
        {AVATAR_GENDERED[row.category] && <div className="flex gap-1.5">{(["f", "m"] as const).map((x) => <button key={x} type="button" onClick={() => setG(x)} className={`h-8 rounded-full px-3 text-xs ${g === x ? "bg-blue-600 text-white" : "border border-slate-300"}`}>{x === "f" ? t("ผู้หญิง", "Female") : t("ผู้ชาย", "Male")}</button>)}</div>}
        {row.category === "hat" && <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={clip} onChange={(e) => setClip(e.target.checked)} /> {t("หมวกครอบหัว — ซ่อนผมที่โผล่เหนือหมวก", "Covers the head. Hide hair above it.")}</label>}
        {!orig ? <button type="button" onClick={openBrush} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs"><Icon name="eraser" /> {t("แก้รอยตัด", "Touch up the cut")}</button>
          : <CutEditor layer={orig.layer} source={orig.source} baseSrc={`/avatar/base_${g}.png`} onChange={(d) => setLayer(new ImageData(new Uint8ClampedArray(d.data), d.width, d.height))} />}
      </div>
    </ERPModal>
  );
}
