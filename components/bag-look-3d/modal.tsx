"use client";
/**
 * 👜 BagLookModal — แต่งกระเป๋าพรีเมียม (เจ้าของเลือก 2026-12-23): ผิววัสดุแยกชิ้น · ซิป · อะไหล่ · ซับใน · แสง · ถ่ายภาพ 4 มุม
 *   แก้แล้วเห็นในภาพทันที · ย้อน/ทำซ้ำได้ในป๊อป · บันทึก = ส่ง look + แถวอะไหล่กลับให้หน้าแพทเทิร์น (บันทึกอัตโนมัติต่อ)
 *   ของกลาง: ERPModal · Choice · RangeInput · ColorFamilyPicker · AssetPicker · SearchableSelect · SaveButton · surface-tex
 * คู่มือ: docs/bag-look-3d.md
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { Choice, ChoiceLabel } from "@/components/choice";
import { RangeInput } from "@/components/range-input";
import { SaveButton } from "@/components/save-button";
import { SearchableSelect } from "@/components/searchable-select";
import { AssetPicker } from "@/components/asset-picker";
import { GRAIN } from "@/lib/surface-skins";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { surfaceThumb, useSurfaceVersion } from "@/components/fabric-lay/surface-tex";
import type { KitParams } from "@/lib/bag-kits";
import { FINISHES, FINISH_HEX, HANDS, LININGS, LOOK_DEFAULT, LOOK_PHOTO_THB, LOOK_PARTS, LOOK_SCENES, LOOK_TEX, MAX_LOOK_PHOTOS, MOODS, PULLS, TAGS, TEETH, lookHardware, mergeLookTrims, partOf, type BagLook, type LookPart, type LookScene, type PartLook } from "@/lib/bag-look";
import { apiFetch } from "@/lib/api";
import { downloadBlob } from "@/lib/image-clipboard";
import { trimModeOf, type ProjectTrim, type TrimMat } from "@/lib/pattern-trims";
import { r2ImageUrl } from "@/lib/r2-image";
import { liningCanvas, type BagView, type PickPart } from "./engine";
import { BagLookStage, kitDims, type BagStageApi } from "./stage";

type Tab = "body" | "zip" | "hw" | "lining" | "light" | "photo";
type Mat = { id: string; name: string; group: string | null; calc?: string | null };
type Tile<K extends string> = { key: K; label: string; pic: ReactNode };

/** ปุ่มเลือกแบบมีรูป (ตัวเลือก 1 อัน) */
function Tiles<K extends string>({ label, items, value, onChange, ro }: { label: string; items: Tile<K>[]; value: K; onChange: (k: K) => void; ro: boolean }) {
  return (
    <div className="space-y-1.5"><ChoiceLabel>{label}</ChoiceLabel>
      <div role="group" aria-label={label} className="grid grid-cols-4 gap-1.5">
        {items.map((o) => <button key={o.key} type="button" data-look={o.key} disabled={ro} aria-pressed={value === o.key} onClick={() => onChange(o.key)}
          className={`min-w-0 rounded-lg border p-1 text-center text-[11.5px] leading-tight ${value === o.key ? "border-blue-600 bg-blue-50 text-blue-800 ring-1 ring-blue-600" : "border-slate-200 bg-white text-slate-700 hover:border-blue-300"}`}>
          <span className="mb-1 block h-10 overflow-hidden rounded-md bg-slate-50">{o.pic}</span>{o.label}</button>)}
      </div>
    </div>
  );
}
const glyph = (d: ReactNode) => <svg viewBox="-20 -11 40 22" aria-hidden className="h-full w-full" fill="none" stroke="currentColor" strokeWidth={1.6}>{d}</svg>;
const PULL_PIC = {
  flower: glyph(<>{[0, 1, 2, 3, 4].map((i) => <circle key={i} cx={5 * Math.sin((i * 2 * Math.PI) / 5)} cy={-5 * Math.cos((i * 2 * Math.PI) / 5)} r={3.6} />)}<circle r={2.4} /></>), heart: glyph(<path d="M0 8C-13-1-7-10 0-4 7-10 13-1 0 8Z" />),
  ring: glyph(<><circle r={7.5} /><circle r={4.6} /></>), bar: glyph(<><path d="M-2.5-9h5l1.5 15q-4 4-8 0Z" /><circle cy={-6} r={1} /></>), tassel: glyph(<><circle cy={-7} r={2.5} /><path d="M-3-4-6 9M-1.5-4-2 9M1.5-4 2 9M3-4 6 9" /></>),
};
const HAND_PIC = { flat: glyph(<path strokeWidth={4.5} d="M-14 8Q-8-8 0-8T14 8" />), roll: glyph(<><path strokeWidth={2.5} d="M-12 4Q-8-8 0-8T12 4" /><circle cx={-12} cy={7} r={2.5} /><circle cx={12} cy={7} r={2.5} /></>), chain: glyph(<path strokeWidth={3} strokeDasharray="4 2.5" d="M-13 8Q-8-8 0-8T13 8" />) };
const TEETH_PIC = { plastic: glyph(<path strokeWidth={5} strokeDasharray="3 2.5" d="M-18-3H18M-15 3H18" />), metal: glyph(<path strokeWidth={5} strokeDasharray="1.6 1.8" d="M-18-3H18M-16 3H18" />), coil: glyph(<path d="M-18 0q2-6 4 0t4 0 4 0 4 0 4 0 4 0 4 0 4 0 4 0" />) };

export function BagLookModal({ open, onClose, kparams, look: saved, readonly = false, onSave, trims = [], materials = [], fileBase = "bag", projectId, photos = [], onPhotos }: {
  open: boolean; onClose: () => void; kparams: KitParams; look: BagLook; readonly?: boolean;
  onSave: (look: BagLook, trims: ProjectTrim[]) => void;
  trims?: ProjectTrim[]; /** วัสดุตีราคา (ไม่มีราคา) */ materials?: Mat[]; fileBase?: string;
  /** รูปนางแบบจาก AI: รหัสแพทเทิร์น + รหัสไฟล์รูปที่มี · onPhotos เก็บทันที (ไม่รอปุ่มบันทึก — รูปเสียเงินแล้วต้องไม่หาย) */
  projectId?: string; photos?: string[]; onPhotos?: (fn: (keys: string[]) => string[]) => void;
}) {
  const toast = useToast();
  const [scene, setScene] = useState<LookScene>("studio");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState<string | null>(null);
  const t = useT(); useSurfaceVersion();
  const [hist, setHist] = useState<{ list: BagLook[]; at: number }>({ list: [saved], at: 0 });
  const look = hist.list[hist.at];
  const lastEdit = useRef({ tag: "", at: 0 });
  /** แก้ค่า · tag เดียวกันติดกัน (ลากแถบ) = ย้อนครั้งเดียว */
  const edit = useCallback((fn: (l: BagLook) => BagLook, tag = "") => {
    if (readonly) return;
    const now = Date.now(), merge = !!tag && lastEdit.current.tag === tag && now - lastEdit.current.at < 900; lastEdit.current = { tag, at: now };
    setHist((h) => { const next = fn(h.list[h.at]), base = h.list.slice(0, h.at + (merge && h.at > 0 ? 0 : 1)); const list = [...base, next].slice(-60); return { list, at: list.length - 1 }; });
  }, [readonly]);
  const step = (d: number) => { lastEdit.current = { tag: "", at: 0 }; setHist((h) => ({ ...h, at: Math.max(0, Math.min(h.list.length - 1, h.at + d)) })); };
  const [mats, setMats] = useState<Record<string, TrimMat | null>>(() => Object.fromEntries(trims.filter((x) => x.id.startsWith("look_")).map((x) => [x.id, x.mat])));
  const [mats0] = useState(mats);
  const [tab, setTab] = useState<Tab>("body");
  const [part, setPart] = useState<LookPart>("body");
  const [up, setUp] = useState(kparams.up === 1);
  const [lib, setLib] = useState<null | "lining" | "logo">(null);
  const api = useRef<BagStageApi | null>(null);
  const [shots, setShots] = useState<{ v: BagView; url: string }[]>([]);
  const [shotErr, setShotErr] = useState(false);
  const dims = useMemo(() => kitDims(kparams), [kparams]);
  const dirty = !readonly && (JSON.stringify(look) !== JSON.stringify(saved) || JSON.stringify(mats) !== JSON.stringify(mats0));
  const onApi = useCallback((a: BagStageApi | null) => { api.current = a; }, []);
  const onPick = useCallback((p: PickPart) => { setTab(p === "lining" ? "lining" : p === "zip" ? "zip" : p === "body" ? "body" : "hw"); if (p === "body") setPart("body"); }, []);
  useEffect(() => { setShots([]); }, [look, up]);   // แต่งใหม่แล้ว ภาพชุดเก่าไม่ตรง

  const q = partOf(look, part), same = part !== "body" && !look.parts[part];
  const setQ = (patch: Partial<PartLook>, tag = "") => edit((l) => ({ ...l, parts: { ...l.parts, [part]: { ...partOf(l, part), ...patch } } }), tag && `${part}.${tag}`);
  const color = (label: string, value: string, on: (c: string) => void) => (
    <div className="space-y-1.5"><ChoiceLabel>{label}</ChoiceLabel><ColorFamilyPicker set="general" allowClear={false} ro={readonly} value={{ color: value, th: value, en: value }} onChange={(s) => { if (s) on(s.color); }} /></div>
  );
  const slider = (label: string, value: number, min: number, max: number, s: number, unit: string, on: (v: number) => void, def?: number) => <RangeInput label={label} ariaLabel={label} value={value} min={min} max={max} step={s} unit={unit} disabled={readonly} defaultValue={def} onChange={on} />;
  const finishTiles = (hexMatch: string) => FINISHES.map((f) => ({ key: f.key, label: t(f.th, f.en), pic: <span className="block h-full w-full" style={{ background: `linear-gradient(120deg, transparent 30%, rgba(255,255,255,.65) 42%, transparent 56%), ${f.key === "match" ? hexMatch : FINISH_HEX[f.key]}` }} /> }));
  const liningPics = useMemo(() => Object.fromEntries(LININGS.filter((l) => l.key !== "own").map((l) => { const src = liningCanvas(l.key), c = document.createElement("canvas"); c.width = 128; c.height = 96; c.getContext("2d")!.drawImage(src, 0, 0, 128, 96); return [l.key, c.toDataURL("image/jpeg", 0.8)]; })), []);
  const picImg = (src: string | null | undefined) => (src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-slate-400"><Icon value="i:photo-plus" /></span>);

  const VIEWS: { v: BagView; th: string; en: string; open: number }[] = [{ v: "iso", th: "เฉียง", en: "Angle", open: 0 }, { v: "front", th: "หน้า", en: "Front", open: 0 }, { v: "back", th: "หลัง", en: "Back", open: 0 }, { v: "inside", th: "เปิดกระเป๋า", en: "Open", open: 1 }];
  const stamp = (c: HTMLCanvasElement) => { const g = c.getContext("2d")!, s = c.width; if (look.tag.text.trim()) { g.fillStyle = "#8a8a8a"; g.textAlign = "right"; g.font = `italic ${Math.round(s / 38)}px Georgia, serif`; g.fillText(look.tag.text.trim(), s * 0.96, s * 0.965); } return c; };
  const takeShots = () => { try { const a = api.current; if (!a) return; setShots(VIEWS.map((x) => ({ v: x.v, url: stamp(a.shot(x.v, 1600, x.open)).toDataURL("image/jpeg", 0.92) }))); setShotErr(false); } catch { setShotErr(true); } };
  const saveShot = async (url: string, name: string) => downloadBlob(await (await fetch(url)).blob(), `${fileBase}-${name}.jpg`);
  const saveSheet = async () => {
    const c = document.createElement("canvas"); c.width = c.height = 2400; const g = c.getContext("2d")!;
    await Promise.all(shots.map(async (s, i) => { const im = new Image(); im.src = s.url; await im.decode(); g.drawImage(im, (i % 2) * 1200, Math.floor(i / 2) * 1200, 1200, 1200); }));
    c.toBlob((b) => { if (b) downloadBlob(b, `${fileBase}-4-views.jpg`); }, "image/jpeg", 0.92);
  };
  const makePhoto = async () => {
    const a = api.current; if (!a || !projectId || aiBusy) return;
    setAiBusy(true); setAiErr(null);
    try {
      const f = new FormData(); f.set("scene", scene); f.set("w", String(kparams.W)); f.set("h", String(kparams.H)); f.set("d", String(kparams.D));
      for (const v of ["iso", "front", "back"] as BagView[]) { const c = a.shot(v, 1024, 0); f.append("images", await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("shot"))), "image/jpeg", 0.92)), `${v}.jpg`); }
      const res = await apiFetch(`/api/pattern-projects/${projectId}/look-photo`, { method: "POST", body: f });
      const j = (await res.json().catch(() => null)) as { data?: { key: string; cost_thb?: number }; error?: string } | null;
      if (!res.ok || !j?.data?.key) { setAiErr(j?.error || t("สร้างรูปไม่สำเร็จ กรุณาลองใหม่", "Couldn't create the photo. Try again.")); return; }
      const key = j.data.key; onPhotos?.((ks) => [...ks, key]);
      const thb = j.data.cost_thb ?? LOOK_PHOTO_THB; toast.success(t(`ได้รูปนางแบบแล้ว · ประมาณ ${thb} บาท`, `Model photo ready · about ฿${thb}`));
    } catch { setAiErr(t("สร้างรูปไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่", "Couldn't create the photo. Check your connection and try again.")); }
    finally { setAiBusy(false); }
  };
  const dropPhoto = (key: string) => { onPhotos?.((ks) => ks.filter((k) => k !== key)); toast.undo(t("เอารูปออกแล้ว", "Photo removed"), () => onPhotos?.((ks) => (ks.includes(key) ? ks : [...ks, key]))); };
  const matOpts = useMemo(() => materials.filter((m) => trimModeOf(m.calc)).map((m) => ({ value: m.id, label: m.group ? `${m.name} · ${m.group}` : m.name })), [materials]);
  const pickMat = (row: string, id: string) => { const m = materials.find((x) => x.id === id), mode = trimModeOf(m?.calc); setMats((o) => ({ ...o, [row]: m && mode ? { id: m.id, name: m.name, mode } : null })); };
  const save = () => { onSave(look, mergeLookTrims(trims, look, mats)); onClose(); };
  const tool = "inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  const swap = (label: string, key: string | undefined, kind: "lining" | "logo", clear: () => void) => !readonly && (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" data-look-file={kind} className={tool} onClick={() => setLib(kind)}><Icon value="i:photo" />{label}</button>
      {key && <button type="button" className={tool} onClick={clear}><Icon value="i:trash" />{t("เอารูปออก", "Remove image")}</button>}
    </div>
  );

  return (
    <ERPModal open={open} onClose={onClose} size="xl" storageKey="bag-look-modal" hasUnsavedChanges={dirty || aiBusy} title={t("แต่งกระเป๋าพรีเมียม 3D", "Premium 3D bag look")}
      description={t(`ขนาด ${kparams.W} × ${kparams.H} × ${kparams.D} ซม. จากแม่แบบ · แตะชิ้นในภาพเพื่อไปหน้าตั้งค่าของชิ้นนั้น`, `${kparams.W} × ${kparams.H} × ${kparams.D} cm from the template · tap a part to jump to its settings`)}
      footer={<div className="flex w-full flex-wrap items-center gap-2">
        {!readonly && <>
          <button type="button" data-look-undo className={tool} disabled={hist.at === 0} onClick={() => step(-1)}><Icon value="i:arrow-back-up" />{t("ย้อนกลับ", "Undo")}</button>
          <button type="button" className={tool} disabled={hist.at >= hist.list.length - 1} onClick={() => step(1)}><Icon value="i:arrow-forward-up" />{t("ทำซ้ำ", "Redo")}</button>
          <button type="button" data-look-reset className={tool} onClick={() => edit(() => LOOK_DEFAULT)}><Icon value="i:refresh" />{t("ล้างการแต่ง", "Reset look")}</button>
        </>}
        <span className="ml-auto" /><button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">{t("ปิด", "Close")}</button>
        {!readonly && <SaveButton onSave={save} disabled={!dirty} label={t("บันทึกการแต่ง", "Save look")} />}
      </div>}>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]" data-bag-look>
        <div className="min-w-0 space-y-2 md:sticky md:top-0 md:self-start">
          <BagLookStage dims={dims} look={look} up={up} onUp={setUp} onPick={onPick} onApi={onApi} />
          {up !== (kparams.up === 1) && <p className="rounded-md bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">{t("ดูตัวอย่างอีกท่าอยู่ — ชิ้นแพทเทิร์นยังเป็นท่าเดิม ถ้าจะเปลี่ยนจริงให้แก้ที่ 'สร้างจากแม่แบบ'", "Previewing the other opening. The pattern pieces keep the original one; change it in 'Create from template'.")}</p>}
        </div>
        <div className="min-w-0 space-y-3">
          <Choice use="section" options={[{ key: "body", label: "ผิววัสดุ", label_en: "Material" }, { key: "zip", label: "ซิป", label_en: "Zip" }, { key: "hw", label: "อะไหล่", label_en: "Hardware" }, { key: "lining", label: "ซับใน", label_en: "Lining" }, { key: "light", label: "แสง", label_en: "Light" }, { key: "photo", label: "ถ่ายภาพ", label_en: "Photos" }]} value={tab} onChange={(k) => setTab(k as Tab)} />
          {tab === "body" && <>
            <Choice use="one" label={t("แต่งชิ้นไหน", "Part to style")} fill options={LOOK_PARTS.map((p) => ({ key: p.key, label: p.th, label_en: p.en }))} value={part} onChange={setPart} />
            {part !== "body" && <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" data-look-same className="h-4 w-4 accent-blue-600" disabled={readonly} checked={same} onChange={(e) => { const on = e.target.checked; edit((l) => ({ ...l, parts: { ...l.parts, [part]: on ? null : { ...l.parts.body } } })); }} />{t("เหมือนตัวกระเป๋า", "Same as the body")}</label>}
            {!same && <>
              <Tiles label={t("ผิววัสดุ", "Surface")} ro={readonly} value={q.tex} onChange={(tex) => setQ({ tex })} items={LOOK_TEX.map((x) => ({ key: x.key, label: t(x.th, x.en), pic: <img src={surfaceThumb(x.key, q.color, q.gloss)} alt="" className="h-full w-full object-cover" /> }))} />
              {slider(t("ความเงา", "Gloss"), q.gloss, 0, 100, 5, "%", (gloss) => setQ({ gloss }, "gloss"), 45)}{slider(t("ขนาดลาย", "Grain size"), q.grain, GRAIN.min, GRAIN.max, 5, "%", (grain) => setQ({ grain }, "grain"), 100)}{slider(t("ความนูนของลาย", "Grain depth"), q.deep, 0, 150, 10, "%", (deep) => setQ({ deep }, "deep"), 60)}
              {color(t("สี", "Colour"), q.color, (c) => setQ({ color: c }))}
            </>}
            {part === "body" && <>{color(t("สีด้าย", "Thread colour"), look.thread, (thread) => edit((l) => ({ ...l, thread })))}
              <Choice use="one" label={t("แผ่นหน้า", "Front panel")} disabled={readonly} options={[{ key: "clear", label: "พลาสติกใส", label_en: "Clear PVC" }, { key: "solid", label: "หนังทึบ", label_en: "Solid leather" }]} value={look.front} onChange={(front) => edit((l) => ({ ...l, front }))} /></>}
          </>}
          {tab === "zip" && <>
            <Tiles label={t("ฟันซิป", "Teeth")} ro={readonly} value={look.zip.teeth} onChange={(teeth) => edit((l) => ({ ...l, zip: { ...l.zip, teeth } }))} items={TEETH.map((x) => ({ key: x.key, label: t(x.th, x.en), pic: TEETH_PIC[x.key] }))} />
            <Tiles label={t("สีฟันซิป", "Teeth colour")} ro={readonly} value={look.zip.finish} onChange={(finish) => edit((l) => ({ ...l, zip: { ...l.zip, finish } }))} items={finishTiles(look.zip.tape)} />
            {color(t("สีผ้าซิป", "Zip tape colour"), look.zip.tape, (tape) => edit((l) => ({ ...l, zip: { ...l.zip, tape } })))}
          </>}
          {tab === "hw" && <>
            <Tiles label={t("ตัวดึงซิป", "Zip pull")} ro={readonly} value={look.pull} onChange={(pull) => edit((l) => ({ ...l, pull }))} items={PULLS.map((x) => ({ key: x.key, label: t(x.th, x.en), pic: PULL_PIC[x.key] }))} />
            <Tiles label={t("หูหิ้ว", "Handle")} ro={readonly} value={look.hand} onChange={(hand) => edit((l) => ({ ...l, hand }))} items={HANDS.map((x) => ({ key: x.key, label: t(x.th, x.en), pic: HAND_PIC[x.key] }))} />
            <Tiles label={t("สีอะไหล่", "Hardware colour")} ro={readonly} value={look.metal} onChange={(metal) => edit((l) => ({ ...l, metal }))} items={finishTiles(look.zip.tape)} />
            <Choice use="one" label={t("ป้ายแบรนด์ด้านหลัง", "Brand tag on the back")} disabled={readonly} options={TAGS.map((x) => ({ key: x.key, label: x.th, label_en: x.en }))} value={look.tag.kind} onChange={(kind) => edit((l) => ({ ...l, tag: { ...l.tag, kind } }))} />
            {look.tag.kind !== "none" && <>
              <label className="block text-xs text-slate-600">{t("ข้อความบนป้าย", "Tag text")}<input data-look-tag value={look.tag.text} maxLength={30} disabled={readonly || !!look.tag.key} onChange={(e) => { const text = e.target.value; edit((l) => ({ ...l, tag: { ...l.tag, text } }), "tag"); }} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm disabled:bg-slate-50" /></label>
              {swap(look.tag.key ? t("เปลี่ยนรูปโลโก้", "Change logo image") : t("ใช้รูปโลโก้", "Use a logo image"), look.tag.key, "logo", () => edit((l) => ({ ...l, tag: { kind: l.tag.kind, text: l.tag.text } })))}
            </>}
            {matOpts.length > 0 && <div className="space-y-2 rounded-lg border border-slate-200 p-2.5" data-look-costing>
              <ChoiceLabel note={t("เลือกวัสดุแล้วไปอยู่ใน 'ซิป / อะไหล่' พร้อมส่งตีราคา", "Pick a material to add it to 'Zips / hardware' for costing")}>{t("อะไหล่ต่อกระเป๋า 1 ใบ", "Hardware per bag")}</ChoiceLabel>
              {lookHardware(look).map((h) => <div key={h.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-center gap-2 text-xs"><span>{t(h.th, h.en)} ×{h.qty}</span><SearchableSelect value={mats[h.id]?.id ?? ""} options={matOpts} disabled={readonly} placeholder={t("— เลือกวัสดุ —", "— Pick material —")} onChange={(v) => pickMat(h.id, v)} /></div>)}
              <p className="text-[11px] text-slate-500">{t("ตัวซิปคิดความยาวจากแพทเทิร์นให้แล้ว เลือกวัสดุซิปที่ปุ่ม 'ซิป / อะไหล่'", "Zip length already comes from the pattern. Pick the zip material under 'Zips / hardware'.")}</p>
            </div>}
          </>}
          {tab === "lining" && <>
            <Tiles label={t("ผ้าซับใน", "Lining fabric")} ro={readonly} value={look.lining.kind} onChange={(kind) => { if (kind === "own" && !look.lining.key) { setLib("lining"); return; } edit((l) => ({ ...l, lining: { ...l.lining, kind } })); }} items={LININGS.map((x) => ({ key: x.key, label: t(x.th, x.en), pic: picImg(x.key === "own" ? r2ImageUrl(look.lining.key, 200) : liningPics[x.key]) }))} />
            {swap(t("เลือกลายจากคลังไฟล์ / อัปโหลด", "Pick a print from files / upload"), look.lining.key, "lining", () => edit((l) => ({ ...l, lining: { kind: l.lining.kind === "own" ? LOOK_DEFAULT.lining.kind : l.lining.kind, cm: l.lining.cm } })))}
            {slider(t("ลาย 1 ชุดกว้างจริง", "Real width of one repeat"), look.lining.cm, 4, 60, 1, t("ซม.", "cm"), (cm) => edit((l) => ({ ...l, lining: { ...l.lining, cm } }), "cm"), 24)}
          </>}
          {tab === "light" && <>
            <Choice use="one" label={t("บรรยากาศ", "Mood")} disabled={readonly} options={MOODS.map((x) => ({ key: x.key, label: x.th, label_en: x.en }))} value={look.light.mood} onChange={(mood) => edit((l) => ({ ...l, light: { ...l.light, mood } }))} />
            {slider(t("ทิศแสง", "Light direction"), look.light.dir, -90, 90, 5, "°", (dir) => edit((l) => ({ ...l, light: { ...l.light, dir } }), "dir"), 35)}{slider(t("ความแรงแสง", "Light strength"), look.light.power, 40, 160, 5, "%", (power) => edit((l) => ({ ...l, light: { ...l.light, power } }), "power"), 100)}{slider(t("ความเข้มเงา", "Shadow strength"), look.light.shadow, 0, 100, 5, "%", (shadow) => edit((l) => ({ ...l, light: { ...l.light, shadow } }), "shadow"), 50)}
          </>}
          {tab === "photo" && <>
            <p className="text-xs text-slate-600">{t("ภาพ JPG 1600 × 1600 พื้นขาว มีชื่อแบรนด์มุมขวาล่าง (ใช้ข้อความบนป้าย)", "1600 × 1600 JPG on white, with the brand name bottom right (from the tag text)")}</p>
            <button type="button" data-look-shots className={tool} onClick={takeShots}><Icon value="i:camera" />{shots.length ? t("ถ่ายใหม่ 4 มุม", "Retake 4 views") : t("ถ่าย 4 มุม", "Take 4 views")}</button>
            {shotErr && <p className="rounded-md bg-red-50 px-2 py-1.5 text-xs text-red-700">{t("ถ่ายภาพไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't take the photos. Try again.")}</p>}
            {shots.length > 0 && <>
              <div className="grid grid-cols-2 gap-2">{shots.map((s) => { const x = VIEWS.find((y) => y.v === s.v)!; return <button key={s.v} type="button" onClick={() => void saveShot(s.url, x.en.toLowerCase())} className="overflow-hidden rounded-lg border border-slate-200 bg-white text-xs text-slate-700 hover:border-blue-400"><img src={s.url} alt={t(x.th, x.en)} className="aspect-square w-full object-cover" /><span className="flex items-center justify-center gap-1 py-1.5"><Icon value="i:download" />{t(x.th, x.en)}</span></button>; })}</div>
              <button type="button" className={tool} onClick={() => void saveSheet()}><Icon value="i:download" />{t("ดาวน์โหลดรวมเป็นภาพเดียว", "Download as one sheet")}</button>
            </>}
            {projectId && <div className="space-y-2 border-t border-slate-200 pt-3" data-look-ai>
              <Choice use="one" label={t("รูปนางแบบถือกระเป๋า (AI)", "Model photo (AI)")} disabled={readonly || aiBusy} options={LOOK_SCENES.map((x) => ({ key: x.key, label: x.th, label_en: x.en }))} value={scene} onChange={setScene} />
              {!readonly && <div className="flex flex-wrap items-center gap-2"><button type="button" data-look-ai-go className={tool} disabled={aiBusy || photos.length >= MAX_LOOK_PHOTOS} onClick={() => void makePhoto()}><Icon value="i:sparkles" />{aiBusy ? t("กำลังสร้าง (ราว 1 นาที)…", "Creating (about 1 min)…") : t("สร้างรูปนางแบบ", "Create model photo")}</button><span className="text-xs text-slate-600">{t(`ประมาณ ${LOOK_PHOTO_THB} บาทต่อรูป`, `About ฿${LOOK_PHOTO_THB} per photo`)}</span></div>}
              <p className="text-[11px] text-slate-500">{photos.length >= MAX_LOOK_PHOTOS ? t(`ครบ ${MAX_LOOK_PHOTOS} รูปแล้ว เอารูปที่ไม่ใช้ออกก่อน`, `${MAX_LOOK_PHOTOS} photos is the limit. Remove one first.`) : t("AI วาดจากภาพ 3D ของชุดที่แต่งอยู่ รายละเอียดเล็กอาจเพี้ยน ตรวจก่อนใช้จริง · อย่าปิดหน้านี้ระหว่างสร้าง", "Drawn by AI from the current 3D look. Small details may differ, so check before use. Keep this open while it works.")}</p>
              {aiErr && <p className="rounded-md bg-red-50 px-2 py-1.5 text-xs text-red-700">{aiErr}</p>}
              {photos.length > 0 && <div className="grid grid-cols-3 gap-2">{[...photos].reverse().map((k) => <div key={k} className="overflow-hidden rounded-lg border border-slate-200 text-xs"><a href={r2ImageUrl(k) ?? "#"} target="_blank" rel="noreferrer"><img src={r2ImageUrl(k, 400) ?? ""} alt={t("รูปนางแบบถือกระเป๋า", "Model holding the bag")} loading="lazy" className="aspect-[2/3] w-full object-cover" /></a>{!readonly && <button type="button" className="w-full py-1.5 text-slate-600 hover:bg-slate-50" onClick={() => dropPhoto(k)}><Icon value="i:trash" className="mr-1" />{t("เอาออก", "Remove")}</button>}</div>)}</div>}
            </div>}
          </>}
        </div>
      </div>
      <AssetPicker open={!!lib} onClose={() => setLib(null)} typeFilter="image" rememberAlbum favoriteKey={lib === "logo" ? "bag_look_logo" : "bag_look_lining"} title={lib === "logo" ? t("เลือกรูปโลโก้", "Pick a logo image") : t("เลือกลายผ้าซับใน", "Pick a lining print")}
        onSelect={(as) => { const key = as[0]?.r2_key, kind = lib; setLib(null); if (!key) return; edit((l) => (kind === "logo" ? { ...l, tag: { ...l.tag, key } } : { ...l, lining: { ...l.lining, kind: "own", key } })); }} />
    </ERPModal>
  );
}
