"use client";
/**
 * ป๊อปแก้ชิ้นส่วนในคลัง (ชื่อ · เพศ · ซ่อนผม · แก้รอยตัดด้วย CutEditor) — เปิดจากการ์ดในแกลเลอรี
 */
import { useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { avatarSrc } from "@/lib/r2-image";
import { AVATAR_GENDERED, AVATAR_SWATCHES, AVATAR_ZONE_KEYS, avatarColourMode, isZoneCat, rowToExtra, type AvatarConfig, type AvatarGender, type AvatarPartRow } from "@/lib/avatar-parts";
import { ZONE_2, ZONE_3, ZONE_DARK_DEFAULT, autoZonesFor, normalizeZoneInfo, type ColourMode, type ZoneInfo } from "@/lib/avatar-zones";
import { AvatarView, avatarStageStyle } from "./index";
import { loadZoneMap } from "./render";
import { zonesBlob, zonesUrl } from "./part-queue";
import { CutEditor } from "./cut-editor";
import { imageDataToBlob, imageDataToUrl, urlToImageData } from "./cut-run";
import { callParts, cfgWith } from "./parts-common";

const TINT: Partial<Record<AvatarPartRow["category"], "hc" | "oc" | "tc" | "ec" | "hic">> = { hair: "hc", outfit: "oc", hat: "tc", eyes: "ec", held: "hic" };

/** ป๊อปแก้ชิ้นส่วน (ชื่อ · เพศ · ซ่อนผม · แก้รอยตัด) */
export function PartEditModal({ row, onClose, onSaved }: { row: AvatarPartRow; onClose: () => void; onSaved: () => void }) {
  const t = useT(); const toast = useToast();
  const [nameTh, setNameTh] = useState(row.name_th); const [nameEn, setNameEn] = useState(row.name_en ?? "");
  const [g, setG] = useState<AvatarGender>(row.gender ?? "f");
  const [clip, setClip] = useState(!!row.meta?.clip_hair);
  const [fullBody, setFullBody] = useState(!!row.meta?.full_body);
  const cmInit = avatarColourMode(row.meta?.colour_mode);
  const [cmode, setCmode] = useState<ColourMode | null>(cmInit);
  /** ชั้นที่ตัวเก็บขอบเริ่มจาก (เปลี่ยนโหมดสี = เริ่มใหม่จากรอยแก้ล่าสุด + โซนใหม่) */
  const [editBase, setEditBase] = useState<ImageData | null>(null);
  const [layer, setLayer] = useState<ImageData | null>(null);
  const [orig, setOrig] = useState<{ layer: ImageData; source: ImageData | null } | null>(null);
  const [busy, setBusy] = useState(false);
  // โซนสี: undefined = ยังไม่แตะ · null = ล้าง (กลับไประบายอัตโนมัติ) · ค่า = แผนที่ใหม่
  const [zonesInit, setZonesInit] = useState<Uint8Array | null>(null);
  const [zones, setZones] = useState<Uint8Array | null | undefined>(undefined);
  const [dark, setDark] = useState(row.meta?.dark ?? ZONE_DARK_DEFAULT);
  const [tint, setTint] = useState<string | null>(null);
  // ชื่อโซน + สีตั้งต้น (meta.zone_info)
  const ziInit = useMemo(() => normalizeZoneInfo(row.meta?.zone_info), [row.meta?.zone_info]);
  const [zinfo, setZinfo] = useState<ZoneInfo | undefined>(ziInit);
  const ziDirty = JSON.stringify(normalizeZoneInfo(zinfo) ?? null) !== JSON.stringify(ziInit ?? null);
  const tk = TINT[row.category];
  const dirty = nameTh !== row.name_th || nameEn !== (row.name_en ?? "") || g !== (row.gender ?? "f") || clip !== !!row.meta?.clip_hair || fullBody !== !!row.meta?.full_body || cmode !== cmInit || !!layer
    || zones !== undefined || dark !== (row.meta?.dark ?? ZONE_DARK_DEFAULT) || ziDirty;
  // ตัวอย่างบนตัวละคร (ตามรอยแก้ + โซนสีล่าสุด)
  const z = zones === undefined ? zonesInit : zones;
  const layerUrl = useMemo(() => (layer ? imageDataToUrl(layer) : null), [layer]);
  const ex = { ...rowToExtra(row), g: AVATAR_GENDERED[row.category] ? g : null, ...(layerUrl ? { src: layerUrl } : {}), clipHair: row.category === "hat" && clip, fb: row.category === "outfit" && fullBody, cm: cmode ?? undefined,
    zones: z ? zonesUrl(z) : undefined, dark, z2: !!z?.includes(ZONE_2), z3: !!z?.includes(ZONE_3), zi: normalizeZoneInfo(zinfo) };
  const zdef: Record<string, string> = {};
  if (isZoneCat(row.category) && zinfo?.colors) for (const k of ["main", "c2", "c3"] as const) { const v = zinfo.colors[k]; if (v) zdef[AVATAR_ZONE_KEYS[row.category][k]] = v; }
  const cfg = cfgWith(row.category, g, row.part_key, [ex], { ...zdef, ...(tint && tk ? { [tk]: tint } : {}) } as Partial<AvatarConfig>);
  const openBrush = async () => {
    try {
      const [l, s] = await Promise.all([urlToImageData(avatarSrc(row.image_key)!), row.source_key ? urlToImageData(avatarSrc(row.source_key)!).catch(() => null) : Promise.resolve(null)]);
      const zk = row.meta?.zone_key ? avatarSrc(row.meta.zone_key) : null;
      setZonesInit(zk ? await loadZoneMap(zk).catch(() => null) : null);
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
      if (row.category === "outfit" && fullBody !== !!row.meta?.full_body) fd.append("full_body", fullBody ? "1" : "0");
      if (cmode !== cmInit) {
        fd.append("colour_mode", cmode ?? "");
        // เปลี่ยนโหมดแต่ยังไม่ได้เปิดตัวเก็บขอบ → แบ่งโซนจากรูปให้เลย
        if (cmode && zones === undefined && tk) {
          const l = layer ?? await urlToImageData(avatarSrc(row.image_key)!);
          const zz = autoZonesFor(l.data, row.category === "hair" ? "hair" : "cloth", cmode);
          fd.append("zones", new File([await zonesBlob(zz)], "zones.png", { type: "image/png" })); fd.append("zone2", zz.includes(ZONE_2) ? "1" : "0"); fd.append("zone3", zz.includes(ZONE_3) ? "1" : "0"); fd.append("dark", String(dark));
        }
      }
      if (layer) fd.append("file", new File([await imageDataToBlob(layer)], "part.png", { type: "image/png" }));
      if (zones) { fd.append("zones", new File([await zonesBlob(zones)], "zones.png", { type: "image/png" })); fd.append("zone2", zones.includes(ZONE_2) ? "1" : "0"); fd.append("zone3", zones.includes(ZONE_3) ? "1" : "0"); }
      else if (zones === null && row.meta?.zone_key) fd.append("zones_clear", "1");
      if (zones || (zones === undefined && row.meta?.zone_key)) fd.append("dark", String(dark));
      if (ziDirty) { const zi = normalizeZoneInfo(zinfo); fd.append("zone_info", zi ? JSON.stringify(zi) : ""); }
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
        {row.category === "outfit" && <label className="flex items-start gap-2 text-xs text-slate-600"><input type="checkbox" className="mt-0.5" checked={fullBody} onChange={(e) => setFullBody(e.target.checked)} /> <span>{t("แทนทั้งตัว — ไม่วาดตัวเปล่าใต้คอ (แขน ขา ท่าทาง มาจากรูปชุด)", "Replaces whole body. Hides the plain body below the neck (arms, legs and pose come from the outfit).")}</span></label>}
        {tk && (
          <div>
            <div className="mb-1 text-xs text-slate-600">{t("โหมดสี", "Colour mode")}</div>
            <div className="flex flex-wrap gap-1.5">
              {([[null, t("แบบเดิม", "Classic")], ["key", t("ให้คนเปลี่ยนสีได้ (สีคีย์)", "Recolourable (key colours)")], ["finished", t("ชุดสำเร็จ (เปลี่ยนแค่ผิว)", "Finished colours (skin only)")]] as const).map(([k, l]) => (
                <button key={k ?? "classic"} type="button" aria-pressed={cmode === k} onClick={() => {
                  setCmode(k);
                  if (k && orig) { const base = layer ?? orig.layer; const zz = autoZonesFor(base.data, row.category === "hair" ? "hair" : "cloth", k); setEditBase(base); setZonesInit(zz); setZones(zz); }
                }} className={`h-8 rounded-full px-3 text-xs ${cmode === k ? "bg-blue-600 text-white" : "border border-slate-300"}`}>{l}</button>
              ))}
            </div>
            {cmode && <p className="mt-1 text-[11px] text-slate-500">{orig ? t("แบ่งโซนใหม่จากสีแล้ว ดูและแก้ในตัวเก็บขอบด้านล่าง", "Zones were rebuilt from the colours. Check them in the editor below.") : t("กดบันทึก ระบบแบ่งโซนจากสีให้ · หรือกด แก้รอยตัด เพื่อดูก่อน", "Saving builds the zones from the colours. Or open Touch up to check first.")}</p>}
          </div>
        )}
        {!orig ? <button type="button" onClick={openBrush} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs"><Icon name="eraser" /> {t("แก้รอยตัด", "Touch up the cut")}</button>
          : (
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_170px]">
              <CutEditor key={cmode ?? "classic"} layer={editBase ?? orig.layer} source={orig.source} baseSrc={`/avatar/base_${g}.png`} onChange={(d) => setLayer(new ImageData(new Uint8ClampedArray(d.data), d.width, d.height))}
                {...(tk ? { zones: zonesInit, zoneMode: row.category === "hair" ? "hair" as const : "cloth" as const, onZones: setZones, dark, onDark: setDark, zoneInfo: zinfo, onZoneInfo: setZinfo, colourMode: cmode } : {})} />
              <div className="space-y-2">
                <div className="flex justify-center rounded-xl p-1.5" style={avatarStageStyle("#f9dde3")}><AvatarView config={cfg} extra={[ex]} className="h-[220px] w-auto" /></div>
                {tk && (
                  <div>
                    <div className="mb-1 text-[11px] text-slate-500">{t("ลองสี (ไม่บันทึก)", "Try a colour (not saved)")}</div>
                    <div className="flex flex-wrap gap-1">
                      {AVATAR_SWATCHES[tk].slice(0, 5).map((c) => <button key={c} type="button" onClick={() => setTint(tint === c ? null : c)} aria-label={c} aria-pressed={tint === c}
                        className={`h-6 w-6 rounded-full ring-1 ring-slate-300 ${tint === c ? "ring-2 ring-blue-500 ring-offset-1" : ""}`} style={{ background: c }} />)}
                      <button type="button" onClick={() => setTint(null)} className={`h-6 rounded-full border px-2 text-[10px] ${!tint ? "border-blue-500 text-blue-700" : "border-slate-300 text-slate-600"}`}>{t("สีเดิม", "Original")}</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
      </div>
    </ERPModal>
  );
}
