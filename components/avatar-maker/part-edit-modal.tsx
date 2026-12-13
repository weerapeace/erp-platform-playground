"use client";
/**
 * ป๊อปแก้ชิ้นส่วนในคลัง (ชื่อ · เพศ · ซ่อนผม · โหมดสี · แต่งชิ้นในตัวแต่งเต็มจอ PartEditor) — เปิดจากการ์ดในแกลเลอรี
 *   ตัวอย่างบนตัวละครโชว์ตลอด (ดับเบิลคลิก = เปิดตัวแต่ง) · ปุ่ม แต่งชิ้นนี้ / ปรับตำแหน่ง-ขนาด / แก้รอยตัด = ตัวแต่งเดียวกัน (เริ่มคนละเครื่องมือ)
 *   ตัวแต่งใช้ชั้นปัจจุบันตัดพอดีเนื้อ + ขอบเผื่อ เป็นรูปชิ้น · ผลแก้เก็บเป็นรอบแต่ง (sess) ในป๊อป → เปิดซ้ำแล้วแก้ต่อได้ไม่เสียรอย
 *   ชั้น/รูปเดิม/แผนที่โซน วางลงตัวละครใหม่ (part-queue.compose) แล้วส่งผ่าน PATCH เดิม (มีบันทึกประวัติ)
 *   แท็กเทศกาล (ชุด/ของบนหัว/ของในมือ/ของบนหน้า) + "ใช้ได้ตลอดปีด้วย" → /api/avatar-parts/seasons part_tags (lib/avatar-seasons)
 */
import { useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { avatarSrc } from "@/lib/r2-image";
import { AVATAR_H, AVATAR_SWATCHES, AVATAR_W, AVATAR_ZONE_KEYS, avatarColourMode, isLayerCat, isZoneCat, normalizePartLayer, rowToExtra, samePartLayer, type AvatarConfig, type AvatarPartLayer, type AvatarGender, type AvatarPartRow } from "@/lib/avatar-parts";
import { ZONE_2, ZONE_3, ZONE_DARK_DEFAULT, autoZonesFor, keepBack, normalizeZoneInfo, zoneHas, type ColourMode, type ZoneInfo } from "@/lib/avatar-zones";
import { AvatarView, avatarStageStyle } from "./index";
import { loadZoneMap } from "./render";
import { zonesBlob, zonesUrl } from "./part-queue";
import { cropImage, imageDataToBlob, imageDataToUrl, urlToImageData } from "./cut-run";
import { cropMap, paddedBox, placeOfBox, type PartPlace } from "@/lib/avatar-place";
import { FullBodyToggle, LayerPick } from "./layer-pick";
import { BaseViewToggle, UnisexFitHint, WearPick, type PartWear } from "./gender-pick";
import { PartEditor, type EditorTool, type PartEditorResult } from "./part-editor";
import { CAND_PAD, compose, type CandEdit } from "./part-queue";
import { PlaceOverlay } from "./place-overlay";
import { useAvatarParts } from "./use-parts";
import { Choice } from "@/components/choice";
import { isSeasonCat } from "@/lib/avatar-seasons";
import { callSeasons, useAvatarSeason } from "./use-season";

import { callParts, cfgWith } from "./parts-common";

const TINT: Partial<Record<AvatarPartRow["category"], "hc" | "oc" | "tc" | "ec" | "hic">> = { hair: "hc", outfit: "oc", hat: "tc", eyes: "ec", held: "hic" };

/** ป๊อปแก้ชิ้นส่วน (ชื่อ · เพศ · ซ่อนผม · แก้รอยตัด) */
export function PartEditModal({ row, onClose, onSaved }: { row: AvatarPartRow; onClose: () => void; onSaved: () => void }) {
  const t = useT(); const toast = useToast();
  const [nameTh, setNameTh] = useState(row.name_th); const [nameEn, setNameEn] = useState(row.name_en ?? "");
  // ใช้กับเพศ: ผู้หญิง / ผู้ชาย / ทั้งสองเพศ (gender null) · ทั้งสองเพศ = สลับดูบนตัวผู้หญิง/ผู้ชายได้
  const wearInit: PartWear = row.gender ?? "both";
  const [wear, setWear] = useState<PartWear>(wearInit);
  const [viewG, setViewG] = useState<AvatarGender>("f");
  const g: AvatarGender = wear === "both" ? viewG : wear;
  const [clip, setClip] = useState(!!row.meta?.clip_hair);
  const [fullBody, setFullBody] = useState(!!row.meta?.full_body);
  // ลำดับชั้น (meta.layer) · ไม่มี = ตามหมวด
  const lyInit = useMemo(() => normalizePartLayer(row.meta?.layer), [row.meta?.layer]);
  const [ly, setLy] = useState<AvatarPartLayer | undefined>(lyInit);
  const layerCat = isLayerCat(row.category) ? row.category : null;
  const cmInit = avatarColourMode(row.meta?.colour_mode);
  const [cmode, setCmode] = useState<ColourMode | null>(cmInit);
  const [layer, setLayer] = useState<ImageData | null>(null);
  const [busy, setBusy] = useState(false);
  const { extra: libExtra } = useAvatarParts();
  // ตัวแต่งเต็มจอ: รอบแต่ง (รูปชิ้น/รูปเดิม/โซน/ตำแหน่ง ในพิกัดของชิ้น · มีรูปเดิมหรือไม่) · เครื่องมือเริ่ม
  const [sess, setSess] = useState<{ e: CandEdit; init: PartPlace; hasRaw: boolean } | null>(null);
  const [editorTool, setEditorTool] = useState<EditorTool | null>(null);
  const [opening, setOpening] = useState(false);
  /** รูปเดิม (source) ที่ขยับตามตำแหน่งใหม่ — ส่งขึ้นไปแทนของเดิมตอนบันทึก */
  const [newSource, setNewSource] = useState<ImageData | null>(null);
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
  // แท็กเทศกาล (เฉพาะหมวดที่เปลี่ยนตามเทศกาล)
  const seasonCat = isSeasonCat(row.category);
  const { tags: seasonTags } = useAvatarSeason("use", seasonCat);
  const tagsInit = useMemo(() => (Array.isArray(row.meta?.tags) ? row.meta.tags : []), [row.meta?.tags]);
  const [tagIds, setTagIds] = useState<string[]>(tagsInit);
  const [allYear, setAllYear] = useState(!row.meta?.season_only);
  const tagsDirty = seasonCat && (JSON.stringify([...tagIds].sort()) !== JSON.stringify([...tagsInit].sort()) || (tagIds.length > 0 && allYear !== !row.meta?.season_only));
  const dirty = tagsDirty || nameTh !== row.name_th || nameEn !== (row.name_en ?? "") || wear !== wearInit || clip !== !!row.meta?.clip_hair || fullBody !== !!row.meta?.full_body || !samePartLayer(ly, lyInit) || cmode !== cmInit || !!layer
    || zones !== undefined || dark !== (row.meta?.dark ?? ZONE_DARK_DEFAULT) || ziDirty || !!newSource;
  // ตัวอย่างบนตัวละคร (ตามรอยแก้ + โซนสีล่าสุด)
  const z = zones === undefined ? zonesInit : zones;
  const layerUrl = useMemo(() => (layer ? imageDataToUrl(layer) : null), [layer]);
  const ex = { ...rowToExtra(row), g: wear === "both" ? null : wear, ...(layerUrl ? { src: layerUrl } : {}), clipHair: row.category === "hat" && clip, fb: row.category === "outfit" && fullBody, cm: cmode ?? undefined, ly: layerCat ? ly : undefined,
    zones: z ? zonesUrl(z) : zones === null ? undefined : rowToExtra(row).zones, dark, z2: zoneHas(z, ZONE_2), z3: zoneHas(z, ZONE_3), zi: normalizeZoneInfo(zinfo) };
  const zdef: Record<string, string> = {};
  if (isZoneCat(row.category) && zinfo?.colors) for (const k of ["main", "c2", "c3"] as const) { const v = zinfo.colors[k]; if (v) zdef[AVATAR_ZONE_KEYS[row.category][k]] = v; }
  const cfg = cfgWith(row.category, g, row.part_key, [ex], { ...zdef, ...(tint && tk ? { [tk]: tint } : {}) } as Partial<AvatarConfig>);
  /** ชั้น / รูปเดิม / แผนที่โซน ล่าสุด (ที่แก้แล้ว หรือโหลดของเดิม) */
  const current = async () => {
    const [l, s] = await Promise.all([layer ? Promise.resolve(layer) : urlToImageData(avatarSrc(row.image_key)!),
      newSource ? Promise.resolve(newSource) : row.source_key ? urlToImageData(avatarSrc(row.source_key)!).catch(() => null) : Promise.resolve(null)]);
    const zk = row.meta?.zone_key ? avatarSrc(row.meta.zone_key) : null;
    const zm = zones !== undefined ? zones : zonesInit ?? (zk ? await loadZoneMap(zk).catch(() => null) : null);
    return { l, s, zm };
  };
  /** เปิดตัวแต่ง (รอบแรก = ตัดชั้นปัจจุบันพอดีเนื้อ + ขอบเผื่อ · รอบต่อไป = แก้ต่อจากรอบเดิม) */
  const openEditor = async (tool: EditorTool) => {
    if (sess) { setEditorTool(tool); return; }
    setOpening(true);
    try {
      const { l, s, zm } = await current();
      const box = paddedBox(l.data, l.width, l.height, CAND_PAD);
      const e: CandEdit = { local: cropImage(l, box), raw: cropImage(s ?? l, box), lz: zm ? cropMap(zm, AVATAR_W, box) : null, place: placeOfBox(box), box, edited: false };
      setZonesInit(zm); setSess({ e, init: placeOfBox(box), hasRaw: !!s }); setEditorTool(tool);
    } catch { toast.error(t("โหลดรูปไม่ได้", "Couldn't load the image")); }
    finally { setOpening(false); }
  };
  /** ผลจากตัวแต่ง → วางลงตัวละครใหม่ (ชั้น + รูปเดิม + โซน) · ยังไม่บันทึกจนกด บันทึก */
  const applyEditor = (r: PartEditorResult) => {
    if (!sess) return;
    const e: CandEdit = { ...sess.e, local: r.local, lz: r.changed.z ? r.lz : sess.e.lz, place: r.place, edited: true };
    const c = compose(e);
    setSess({ ...sess, e });
    setLayer(c.layer);
    if (sess.hasRaw && r.changed.place) setNewSource(c.source);
    if (c.zones && (r.changed.z || r.changed.place)) { setZones(c.zones); setZonesInit(c.zones); }
  };
  const save = async () => {
    if (!nameTh.trim()) { toast.error(t("กรุณาตั้งชื่อชิ้นส่วน", "Enter a name for this part")); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("action", "edit"); fd.append("id", row.id); fd.append("name_th", nameTh.trim()); fd.append("name_en", nameEn.trim());
      if (wear !== wearInit) fd.append("gender", wear);   // "both" = ทั้งสองเพศ (ลง audit log ผ่าน auditDiff)
      if (row.category === "hat") fd.append("clip_hair", clip ? "1" : "0");
      if (row.category === "outfit" && fullBody !== !!row.meta?.full_body) fd.append("full_body", fullBody ? "1" : "0");
      if (layerCat && !samePartLayer(ly, lyInit)) fd.append("layer", ly ? JSON.stringify(ly) : "");   // ลง audit log ผ่าน auditDiff
      if (cmode !== cmInit) {
        fd.append("colour_mode", cmode ?? "");
        // เปลี่ยนโหมดแต่ยังไม่ได้เปิดตัวเก็บขอบ → แบ่งโซนจากรูปให้เลย
        if (cmode && zones === undefined && tk) {
          const l = layer ?? await urlToImageData(avatarSrc(row.image_key)!);
          const zz = autoZonesFor(l.data, row.category === "hair" ? "hair" : "cloth", cmode);
          fd.append("zones", new File([await zonesBlob(zz)], "zones.png", { type: "image/png" })); fd.append("zone2", zoneHas(zz, ZONE_2) ? "1" : "0"); fd.append("zone3", zoneHas(zz, ZONE_3) ? "1" : "0"); fd.append("dark", String(dark));
        }
      }
      if (layer) fd.append("file", new File([await imageDataToBlob(layer)], "part.png", { type: "image/png" }));
      if (newSource) fd.append("source", new File([await imageDataToBlob(newSource)], "source.png", { type: "image/png" }));
      if (zones) { fd.append("zones", new File([await zonesBlob(zones)], "zones.png", { type: "image/png" })); fd.append("zone2", zoneHas(zones, ZONE_2) ? "1" : "0"); fd.append("zone3", zoneHas(zones, ZONE_3) ? "1" : "0"); }
      else if (zones === null && row.meta?.zone_key) fd.append("zones_clear", "1");
      if (zones || (zones === undefined && row.meta?.zone_key)) fd.append("dark", String(dark));
      if (ziDirty) { const zi = normalizeZoneInfo(zinfo); fd.append("zone_info", zi ? JSON.stringify(zi) : ""); }
      await callParts("PATCH", fd);
      if (tagsDirty) await callSeasons({ action: "part_tags", part_id: row.id, tags: tagIds, season_only: tagIds.length > 0 && !allYear });
      toast.success(t("บันทึกแล้ว", "Saved")); onSaved(); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  return (
    <ERPModal open onClose={onClose} title={t("แก้ชิ้นส่วน", "Edit part")} size="lg" hasUnsavedChanges={dirty} defaultExpanded={false} storageKey="avatar-part-edit"
      footer={<div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-300 px-4 text-sm">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={save} disabled={busy} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button></div>}>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_180px]">
      <div className="min-w-0 space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-slate-600">{t("ชื่อไทย", "Thai name")}<input value={nameTh} onChange={(e) => setNameTh(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
          <label className="text-xs text-slate-600">{t("ชื่ออังกฤษ", "English name")}<input value={nameEn} onChange={(e) => setNameEn(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
        </div>
        <div className="space-y-1"><div className="text-xs text-slate-600">{t("ใช้กับเพศ", "Who can wear it")}</div><WearPick value={wear} onChange={setWear} size="sm" />{wear === "both" && <UnisexFitHint cat={row.category} />}</div>
        {seasonCat && seasonTags.some((g) => g.status === "active") && (
          <div className="space-y-1 rounded-xl border border-rose-100 bg-rose-50/40 p-2">
            <Choice use="few" label={t("แท็กเทศกาล", "Festive tags")} note={t("ช่วงเทศกาลของแท็กนี้ ทุกคนสุ่มใส่ชิ้นนี้", "During the season of this tag, everyone may get this part")}
              options={seasonTags.filter((g) => g.status === "active" || tagIds.includes(g.id)).map((g) => ({ key: g.id, label: g.name_th, label_en: g.name_en }))} values={tagIds} onChange={setTagIds} />
            {tagIds.length > 0 && <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={allYear} onChange={(e) => setAllYear(e.target.checked)} /> {t("ใช้ได้ตลอดปีด้วย (ไม่ติ๊ก = โผล่เฉพาะช่วงเทศกาล)", "Also wearable all year (unticked = only shows during the season)")}</label>}
          </div>
        )}
        {row.category === "hat" && <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={clip} onChange={(e) => setClip(e.target.checked)} /> {t("หมวกครอบหัว — ซ่อนผมที่โผล่เหนือหมวก", "Covers the head. Hide hair above it.")}</label>}
        {row.category === "outfit" && <FullBodyToggle value={fullBody} onChange={setFullBody} />}
        {layerCat && <div><div className="mb-1 text-xs text-slate-600">{t("ลำดับชั้น", "Layer order")}</div><LayerPick cat={layerCat} value={ly} onChange={setLy} /></div>}
        {tk && (
          <div>
            <div className="mb-1 text-xs text-slate-600">{t("โหมดสี", "Colour mode")}</div>
            <div className="flex flex-wrap gap-1.5">
              {([[null, t("แบบเดิม", "Classic")], ["key", t("ให้คนเปลี่ยนสีได้ (สีคีย์)", "Recolourable (key colours)")], ["finished", t("ชุดสำเร็จ (เปลี่ยนแค่ผิว)", "Finished colours (skin only)")]] as const).map(([k, l]) => (
                <button key={k ?? "classic"} type="button" aria-pressed={cmode === k} onClick={() => {
                  setCmode(k);
                  if (k && sess) { const lz = keepBack(autoZonesFor(sess.e.local.data, row.category === "hair" ? "hair" : "cloth", k, sess.e.local.width), sess.e.lz); const e = { ...sess.e, lz }; const c = compose(e); setSess({ ...sess, e }); setZonesInit(c.zones); setZones(c.zones); }
                }} className={`h-8 rounded-full px-3 text-xs ${cmode === k ? "bg-blue-600 text-white" : "border border-slate-300"}`}>{l}</button>
              ))}
            </div>
            {cmode && <p className="mt-1 text-[11px] text-slate-500">{sess ? t("แบ่งโซนใหม่จากสีแล้ว ดูและแก้ได้ใน แต่งชิ้นนี้", "Zones were rebuilt from the colours. Check them in Edit this part.") : t("กดบันทึก ระบบแบ่งโซนจากสีให้ · หรือกด แต่งชิ้นนี้ เพื่อดูก่อน", "Saving builds the zones from the colours. Or open Edit this part to check first.")}</p>}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => openEditor("move")} disabled={opening} className="inline-flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white disabled:opacity-50"><Icon name="brush" /> {opening ? t("กำลังเปิด…", "Opening…") : t("แต่งชิ้นนี้", "Edit this part")}</button>
          <button type="button" onClick={() => openEditor("move")} disabled={opening} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs"><Icon name="dimensions" /> {t("ปรับตำแหน่ง/ขนาด", "Position & size")}</button>
          <button type="button" onClick={() => openEditor("erase")} disabled={opening} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs"><Icon name="eraser" /> {t("แก้รอยตัด", "Touch up the cut")}</button>
        </div>
        {sess?.e.edited && <p className="text-[11px] text-slate-500">{t("แต่งแล้ว ดูผลในตัวอย่าง · กด บันทึก เพื่อใช้จริง", "Edited. Check the preview, then press Save to apply.")}</p>}
      </div>
      {/* ขวา: ตัวอย่างบนตัวละคร (โชว์ตลอด) + ลองสี */}
      <div className="space-y-2 md:sticky md:top-0 md:self-start">
        <div className="flex cursor-zoom-in justify-center rounded-xl p-1.5" style={avatarStageStyle("#f9dde3")} onDoubleClick={() => openEditor("move")} title={t("ดับเบิลคลิก = แต่งชิ้นนี้", "Double-click to edit this part")}><AvatarView config={cfg} extra={[ex]} className="h-[240px] w-auto" /></div>
        {wear === "both" && <div className="flex justify-center"><BaseViewToggle value={viewG} onChange={setViewG} /></div>}
        <div className="text-center text-[11px] text-slate-500">{t("ตัวอย่าง (ยังไม่บันทึก)", "Preview (not saved yet)")}</div>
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
      {sess && editorTool && (
        <PartEditor key={editorTool} title={nameTh || row.name_th} local={sess.e.local} raw={sess.hasRaw ? sess.e.raw : null} zones={sess.e.lz} place={sess.e.place} placeInit={sess.init}
          baseSrc={`/avatar/base_${g}.png`} bodyView={wear === "both" ? { g: viewG, onChange: setViewG } : undefined}
          preview={(s) => { const c = compose({ ...sess.e, local: s.local, lz: s.lz, place: s.place }); const exP = { ...ex, src: c.url, ...(c.zones ? { zones: zonesUrl(c.zones), z2: zoneHas(c.zones, ZONE_2), z3: zoneHas(c.zones, ZONE_3) } : {}) };
            return <div className="flex w-full justify-center p-1" style={avatarStageStyle("#f9dde3")}><AvatarView config={cfg} extra={[exP]} className="h-[180px] w-auto sm:h-[280px]" /></div>; }}
          overlay={<PlaceOverlay cat={row.category} g={g} extra={libExtra.filter((x) => x.id !== row.part_key)} />} initialTool={editorTool}
          zonesOn={!!tk} zoneMode={row.category === "hair" ? "hair" : "cloth"} dark={dark} onDark={setDark} zoneInfo={zinfo} onZoneInfo={setZinfo} colourMode={cmode}
          backOn={!!layerCat} previewKey={JSON.stringify([ly ?? null, fullBody])}
          layer={layerCat ? { cat: layerCat, value: ly, onChange: setLy } : undefined}
          fullBody={row.category === "outfit" ? { value: fullBody, onChange: setFullBody } : undefined}
          onCommit={applyEditor} onClose={() => setEditorTool(null)} />
      )}
    </ERPModal>
  );
}
