"use client";
/**
 * 🎨 แผงแต่งรูป (ของกลาง · เจ้าของเลือก widget รอบ 4 แบบ B + ข้อเสนอ 1-4 · 2026-12-14)
 *   แต่งรูป/ข้อความแบบ Photoshop โดยไม่แก้ไฟล์ต้นฉบับ — ค่าเก็บเป็น PhotoLook (lib/photo-fx) บนชิ้นงาน
 *   - หัวแผง (ไอคอน + ชื่อใต้ไอคอน): ย้อน · รีเซ็ต · ต้นฉบับ (กดค้างดู) · คัดลอก · วาง · ทั้งชุด
 *   - โหมด "ง่าย": รูปตัวอย่างชุดสำเร็จรูป (เห็นผลบนรูปจริง) + ความแรง + แถบด่วน สว่าง/ความสด/เงา + ⭐ ชุดของฉัน
 *   - โหมด "ละเอียด": ปุ่มไอคอน 13 ช่อง (จุดม่วง = ใช้อยู่) กดแล้วเปิดกล่องปรับทีละกล่อง
 *   - จำโหมดล่าสุด + ชุดล่าสุด ต่อคน (useUserPref) · ชุดของฉัน เก็บต่อคน (ตั้งชื่อ/แก้ชื่อ/ลบ+ย้อน)
 *   - ความทึบ / กลับซ้าย-ขวา / ยางลบ เป็นค่าของชิ้นงาน → ผู้เรียกส่ง props มาเอง (ไม่ส่ง = ไม่โชว์ช่องนั้น)
 * ใช้ที่: ตัวออกแบบการ์ด (components/card-designer) · คู่มือ docs/photo-fx.md
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { RangeInput } from "@/components/range-input";
import { ColorInput } from "@/components/color-picker";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { useUserPref } from "@/lib/use-user-pref";
import {
  BLEND_LABEL, BLEND_MODES, FX_DEFAULTS, FX_RANGE, PRESETS, PRESET_KEYS,
  cleanPhotoLook, fxDefsSvg, fxUid, lookForCopy, neutralizeTemp, renderFx, resolveLook, scaleFx,
  type BlendMode, type FxFields, type FxNumKey, type FxObjKey, type PhotoLook, type PresetKey,
} from "@/lib/photo-fx";

/** ตัวอย่างบนรูปชุดสำเร็จรูป — รูปของชิ้นนี้ หรือ ข้อความตัวอย่าง (ฟอนต์/สีของชิ้น) */
export type FxPreview = { src?: string | null; text?: { font: string; color: string }; wMm: number; hMm: number };

type MyPreset = { id: string; name: string; look: PhotoLook };
type UiPref = { mode: "simple" | "adv"; last?: PresetKey };
const MAX_MINE = 12;
const CLIP_KEY = "photo-fx:clip";
const noSrc = () => null;
/** พื้นแถบเห็นสีจริง (เจ้าของเลือก รอบ 1 ข้อ 1+2) — เฉดสี = สีรุ้ง · ความสด = เทา→สีสด · ความสว่าง = ดำ→สี→ขาว · ความสด/สว่างใช้เฉดที่เลือกอยู่ */
const HUE_TRACK = `linear-gradient(90deg, ${[-180, -120, -60, 0, 60, 120, 180].map((h) => `hsl(${(h + 360) % 360} 85% 55%)`).join(", ")})`;
const hueOf = (h: number | undefined) => ((h ?? 0) % 360 + 360) % 360;
const satTrack = (h: number | undefined) => `linear-gradient(90deg, hsl(${hueOf(h)} 0% 55%), hsl(${hueOf(h)} 100% 50%))`;
const lightTrack = (h: number | undefined) => `linear-gradient(90deg, #000, hsl(${hueOf(h)} 85% 50%), #fff)`;
const r2 = (n: number) => Math.round(n * 100) / 100;

const parseUi = (v: unknown): UiPref | null => {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  if (!o) return null;
  return { mode: o.mode === "adv" ? "adv" : "simple", last: (PRESET_KEYS as readonly unknown[]).includes(o.last) ? (o.last as PresetKey) : undefined };
};
const parseMine = (v: unknown): MyPreset[] | null => {
  if (!Array.isArray(v)) return null;
  return v.flatMap((x) => {
    const o = x && typeof x === "object" ? (x as Record<string, unknown>) : null;
    const look = o ? cleanPhotoLook(o.look, noSrc) : undefined;
    return o && typeof o.id === "string" && typeof o.name === "string" && look ? [{ id: o.id, name: o.name.slice(0, 40), look }] : [];
  }).slice(0, MAX_MINE);
};
const readClip = (): PhotoLook | undefined => {
  try { const raw = localStorage.getItem(CLIP_KEY); return raw ? cleanPhotoLook(JSON.parse(raw), noSrc) : undefined; } catch { return undefined; }
};

/** ตัดค่าว่างทิ้ง (ปรับเองที่เท่ากับชุด = ไม่ต้องเก็บ) — ว่างหมด = undefined */
function prune(look: PhotoLook): PhotoLook | undefined {
  const base: FxFields = look.preset ? scaleFx(PRESETS[look.preset].fx, (look.amt ?? 100) / 100) : {};
  const adj: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(look.adj ?? {})) {
    if (v === undefined || v === 0 || v === false || (k === "blend" && v === "normal" && !base.blend)) continue;
    if (v === null && !(base as Record<string, unknown>)[k]) continue;
    if (v && typeof v === "object" && JSON.stringify(v) === JSON.stringify((base as Record<string, unknown>)[k])) continue;
    adj[k] = v;
  }
  const out: PhotoLook = {};
  if (look.preset) { out.preset = look.preset; if (look.amt !== undefined && look.amt !== 100) out.amt = look.amt; }
  if (Object.keys(adj).length) out.adj = adj as FxFields;
  if (look.erase) out.erase = look.erase;
  return Object.keys(out).length ? out : undefined;
}

/** รูปตัวอย่างหนึ่งช่อง (วาดด้วยสูตรเดียวกับการ์ด) */
function FxSample({ look, preview, uid, size = 52 }: { look: PhotoLook | undefined; preview: FxPreview; uid: string; size?: number }) {
  const w = Math.max(preview.wMm, 1), h = Math.max(preview.hMm, 1);
  const ppm = (size * 0.72) / Math.max(w, h);
  const fx = renderFx(resolveLook(look), uid, ppm);
  const st: CSSProperties = { ...(fx.filter ? { filter: fx.filter } : {}), ...(fx.blend ? { mixBlendMode: fx.blend } : {}), ...(fx.flipY ? { transform: "scaleY(-1)" } : {}) };
  return (
    <span className="relative flex items-center justify-center overflow-hidden rounded-md bg-slate-200" style={{ width: size, height: size, isolation: "isolate" }}>
      {fx.defs && <span style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: fxDefsSvg(fx.defs) }} />}
      {preview.src
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={preview.src} alt="" draggable={false} style={{ width: w * ppm, height: h * ppm, objectFit: "contain", ...st }} />
        : <span style={{ fontFamily: preview.text?.font, color: preview.text?.color ?? "#1f2937", fontSize: size * 0.42, lineHeight: 1, fontWeight: 700, ...st }}>Aa</span>}
    </span>
  );
}

type AdvKey = "hueSat" | "bc" | "curve" | "temp" | "sharp" | "grain" | "vignette" | "overlay" | "gradient" | "stroke" | "shadow" | "glow" | "blur" | "blend" | "opacity" | "flip" | "erase";
type AdvGroup = "color" | "fx" | "piece";
const ADV_GROUPS: { key: AdvGroup; th: string; en: string }[] = [
  { key: "color", th: "สีและแสง", en: "Color & light" },
  { key: "fx", th: "เอฟเฟกต์", en: "Effects" },
  { key: "piece", th: "ชิ้นงาน", en: "Piece" },
];
/** พื้นแถบเลื่อนเป็นสี (RangeInput track) — ให้เห็นว่าเลื่อนไปทางไหนได้สีอะไร (อุณหภูมิ/โทน) */
const TRACK = { temp: "linear-gradient(90deg,#3b82f6,#e2e8f0,#f59e0b)", tint: "linear-gradient(90deg,#22c55e,#e2e8f0,#d946ef)" };
/** หลอดดูดสีของเบราว์เซอร์ (Chrome/Edge บน PC) */
type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };

export function PhotoFxPanel({
  value, onChange, preview, opacity, onOpacity, flipX, onFlipX, onUndo, canUndo, onCompare, onApplyAll, applyAllLabel, erase, prefScope = "card",
}: {
  value: PhotoLook | undefined;
  /** key = รวมการลากแถบเป็นขั้นย้อนเดียว (ส่งต่อให้ตัวเก็บประวัติของผู้เรียก) */
  onChange: (look: PhotoLook | undefined, key?: string) => void;
  preview: FxPreview;
  /** ความทึบของชิ้น 0-1 (ไม่ส่ง = ไม่มีช่องนี้) */
  opacity?: number; onOpacity?: (v: number, key?: string) => void;
  flipX?: boolean; onFlipX?: (v: boolean) => void;
  onUndo?: () => void; canUndo?: boolean;
  /** กดค้างปุ่ม "ต้นฉบับ" = true · ปล่อย = false (ผู้เรียกวาดชิ้นแบบไม่แต่ง) */
  onCompare?: (on: boolean) => void;
  /** ใช้การแต่งนี้กับทุกชิ้นในชุด (ไม่ส่ง = ซ่อนปุ่ม) */
  onApplyAll?: (look: PhotoLook | undefined) => void;
  applyAllLabel?: string;
  /** ยางลบ (รูปเท่านั้น) */
  erase?: { erased: boolean; onOpen: () => void; onReset: () => void };
  /** แยกค่าจำ (โหมด/ชุดล่าสุด) ตามที่ใช้ */
  prefScope?: string;
}) {
  const t = useT();
  const toast = useToast();
  const [ui, setUi] = useUserPref<UiPref>(`photo-fx-ui:${prefScope}`, { mode: "simple" }, parseUi);
  const [mine, setMine] = useUserPref<MyPreset[]>("photo-fx-mine", [], parseMine);
  const [open, setOpen] = useState<AdvKey | null>(null);
  const [clip, setClip] = useState<PhotoLook | undefined>(undefined);
  const [canPick, setCanPick] = useState(false);
  useEffect(() => { setCanPick(typeof window !== "undefined" && "EyeDropper" in window); }, []);
  useEffect(() => {
    setClip(readClip());
    const on = (e: StorageEvent) => { if (e.key === CLIP_KEY) setClip(readClip()); };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);

  const look: PhotoLook = value ?? {};
  const base: FxFields = look.preset ? scaleFx(PRESETS[look.preset].fx, (look.amt ?? 100) / 100) : {};
  const fin = resolveLook(look);
  const set = (next: PhotoLook, key?: string) => onChange(prune(next), key);
  const setAdj = (patch: Partial<FxFields>, key?: string) => set({ ...look, adj: { ...look.adj, ...patch } }, key);
  const setNum = (k: FxNumKey, v: number, key?: string) => setAdj({ [k]: r2(v - (base[k] ?? 0)) }, key);
  const setObj = <K extends FxObjKey>(k: K, v: FxFields[K], key?: string) => setAdj({ [k]: v } as Partial<FxFields>, key);
  const pickPreset = (k: PresetKey | undefined) => {
    set({ ...look, preset: k, amt: k && look.preset === k ? look.amt : undefined });
    if (k) setUi({ ...ui, last: k });
  };

  // ── หัวแผง ──
  const reset = () => {
    const prev = value;
    set(look.erase ? { erase: look.erase } : {});
    toast.undo(t("รีเซ็ตการแต่งแล้ว", "Effects reset"), () => onChange(prev), { label: t("ย้อนกลับ", "Undo") });
  };
  const copy = () => {
    const c = lookForCopy(value);
    try { if (c) localStorage.setItem(CLIP_KEY, JSON.stringify(c)); else localStorage.removeItem(CLIP_KEY); } catch { /* เก็บไม่ได้ */ }
    setClip(c);
    toast.success(c ? t("คัดลอกการแต่งแล้ว — เลือกชิ้นอื่นแล้วกด \"วาง\"", "Effects copied — select another piece and press \"Paste\"") : t("ชิ้นนี้ยังไม่ได้แต่ง", "This piece has no effects yet"));
  };
  const paste = () => { if (clip) set({ ...clip, erase: look.erase }); };
  const head: { key: string; icon: string; th: string; en: string; tip: [string, string]; on?: () => void; disabled?: boolean; hold?: boolean }[] = [
    { key: "undo", icon: "i:arrow-back-up", th: "ย้อน", en: "Undo", tip: ["ย้อนขั้นล่าสุด (Ctrl+Z)", "Undo the last step (Ctrl+Z)"], on: onUndo, disabled: !onUndo || canUndo === false },
    { key: "reset", icon: "i:refresh", th: "รีเซ็ต", en: "Reset", tip: ["ล้างการแต่งทั้งหมดของชิ้นนี้ (ย้อนได้)", "Clear all effects on this piece (undoable)"], on: reset, disabled: !value || (!value.preset && !value.adj) },
    { key: "orig", icon: "i:eye", th: "ต้นฉบับ", en: "Original", tip: ["กดค้างเพื่อดูรูปก่อนแต่ง", "Hold to see the piece before effects"], hold: true, disabled: !onCompare },
    { key: "copy", icon: "i:copy", th: "คัดลอก", en: "Copy", tip: ["คัดลอกการแต่งของชิ้นนี้", "Copy this piece's effects"], on: copy },
    { key: "paste", icon: "i:clipboard", th: "วาง", en: "Paste", tip: ["วางการแต่งที่คัดลอกไว้ลงชิ้นนี้", "Paste copied effects onto this piece"], on: paste, disabled: !clip },
    ...(onApplyAll ? [{ key: "all", icon: "i:stack-2", th: "ทั้งชุด", en: "All", tip: [applyAllLabel ?? "ใช้การแต่งนี้กับทุกชิ้นแบบเดียวกัน", "Apply these effects to every similar piece"] as [string, string], on: () => onApplyAll(lookForCopy(value)) }] : []),
  ];

  // ── ชุดของฉัน ──
  const saveMine = async () => {
    const c = lookForCopy(value);
    if (!c) { toast.info(t("แต่งชิ้นนี้ก่อน แล้วค่อยบันทึกเป็นชุดของฉัน", "Add some effects first, then save them as your preset")); return; }
    if (mine.length >= MAX_MINE) { toast.warning(t(`ชุดของฉันเก็บได้ ${MAX_MINE} ชุด — ลบชุดเก่าก่อน`, `You can keep ${MAX_MINE} presets — delete one first`)); return; }
    const name = await askText({ title: t("ตั้งชื่อชุดของฉัน", "Name your preset"), required: true, rows: 1, initial: look.preset ? t(PRESETS[look.preset].th, PRESETS[look.preset].en) : "" });
    if (!name) return;
    setMine([...mine, { id: `m${Date.now().toString(36)}`, name: name.slice(0, 40), look: c }]);
    toast.success(t("บันทึกชุดของฉันแล้ว", "Preset saved"));
  };
  const renameMine = async (m: MyPreset) => {
    const name = await askText({ title: t("แก้ชื่อชุด", "Rename preset"), required: true, rows: 1, initial: m.name });
    if (name) setMine(mine.map((x) => (x.id === m.id ? { ...x, name: name.slice(0, 40) } : x)));
  };
  const removeMine = async (m: MyPreset) => {
    if (!(await askConfirm({ title: t(`ลบชุด "${m.name}"?`, `Delete preset "${m.name}"?`), variant: "danger", confirmText: t("ลบ", "Delete") }))) return;
    const before = mine;
    setMine(mine.filter((x) => x.id !== m.id));
    toast.undo(t("ลบชุดแล้ว", "Preset deleted"), () => setMine(before), { label: t("ย้อนกลับ", "Undo") });
  };

  const tile = (on: boolean) => `group relative flex w-full flex-col items-center gap-0.5 rounded-lg border p-1 text-[10px] leading-tight ${on ? "border-violet-500 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`;
  const order: PresetKey[] = ui.last ? [ui.last, ...PRESET_KEYS.filter((k) => k !== ui.last)] : [...PRESET_KEYS];

  const simple = (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-1.5">
        <button type="button" className={tile(!look.preset)} onClick={() => pickPreset(undefined)} title={t("ไม่ใช้ชุดสำเร็จรูป", "No preset")}>
          <FxSample look={look.adj ? { adj: look.adj } : undefined} preview={preview} uid="pfxt_none" />
          <span>{t("ไม่มี", "None")}</span>
        </button>
        {order.map((k) => (
          <button key={k} type="button" className={tile(look.preset === k)} onClick={() => pickPreset(k)} title={t(PRESETS[k].th, PRESETS[k].en)}>
            <FxSample look={{ preset: k }} preview={preview} uid={`pfxt_${k}`} />
            <span className="w-full truncate text-center">{t(PRESETS[k].th, PRESETS[k].en)}</span>
            {ui.last === k && <span className="absolute left-0.5 top-0.5 rounded bg-violet-600 px-1 text-[8px] text-white">{t("ล่าสุด", "Last")}</span>}
          </button>
        ))}
        {mine.map((m) => (
          <div key={m.id} className={tile(false)}>
            <button type="button" className="flex w-full flex-col items-center gap-0.5" onClick={() => set({ ...m.look, erase: look.erase })} title={m.name}>
              <FxSample look={m.look} preview={preview} uid={`pfxt_${m.id}`} />
              <span className="w-full truncate text-center"><Icon value="i:star" className="mr-0.5 inline text-amber-500" />{m.name}</span>
            </button>
            <span className="absolute right-0.5 top-0.5 flex gap-0.5">
              <button type="button" onClick={() => void renameMine(m)} title={t("แก้ชื่อ", "Rename")} className="rounded bg-white/90 p-0.5 text-slate-500 shadow-sm hover:text-violet-700"><Icon value="i:pencil" /></button>
              <button type="button" onClick={() => void removeMine(m)} title={t("ลบ", "Delete")} className="rounded bg-white/90 p-0.5 text-slate-500 shadow-sm hover:text-rose-600"><Icon value="i:trash" /></button>
            </span>
          </div>
        ))}
        <button type="button" className={`${tile(false)} justify-center border-dashed`} onClick={() => void saveMine()} title={t("บันทึกการแต่งตอนนี้เป็นชุดของฉัน", "Save the current effects as your preset")}>
          <span className="flex h-[52px] w-[52px] items-center justify-center text-lg text-violet-500"><Icon value="i:star" /></span>
          <span>{t("+ ชุดของฉัน", "+ My preset")}</span>
        </button>
      </div>
      {look.preset && (
        <RangeInput label={t("ความแรง", "Strength")} unit="%" value={look.amt ?? 100} defaultValue={100} min={0} max={100} step={5} onChange={(v) => set({ ...look, amt: v }, "fx-amt")} />
      )}
      <RangeInput label={t("สว่าง", "Brightness")} value={fin.bright ?? 0} defaultValue={base.bright ?? 0} min={-100} max={100} step={1} onChange={(v) => setNum("bright", v, "fx-bright")} />
      <RangeInput label={t("ความสด", "Saturation")} track={satTrack(fin.hue)} value={fin.sat ?? 0} defaultValue={base.sat ?? 0} min={-100} max={100} step={1} onChange={(v) => setNum("sat", v, "fx-sat")} />
      <RangeInput label={t("อุ่น / เย็น", "Warm / cool")} track={TRACK.temp} value={fin.temp ?? 0} defaultValue={base.temp ?? 0} min={-100} max={100} step={1} onChange={(v) => setNum("temp", v, "fx-temp")} />
      <RangeInput label={t("เงา", "Shadow")} unit="%" value={fin.shadow?.amount ?? 0} defaultValue={0} min={0} max={100} step={1}
        onChange={(v) => setObj("shadow", v > 0 ? { ...(fin.shadow ?? FX_DEFAULTS.shadow), amount: v } : null, "fx-sh")} />
    </div>
  );

  // ── โหมดละเอียด ──
  const advItems: { key: AdvKey; grp: AdvGroup; icon: string; th: string; en: string; on: boolean; hide?: boolean }[] = [
    { key: "hueSat", grp: "color", icon: "i:palette", th: "สี/ความสด", en: "Hue/Sat", on: !!(fin.hue || fin.sat || fin.light) },
    { key: "bc", grp: "color", icon: "i:sun", th: "สว่าง/ตัด", en: "Light/Contrast", on: !!(fin.bright || fin.contrast) },
    { key: "curve", grp: "color", icon: "i:chart-line", th: "เส้นโค้ง", en: "Curves", on: !!fin.curve },
    { key: "temp", grp: "color", icon: "i:temperature", th: "อุ่น/เย็น", en: "Warm/Cool", on: !!(fin.temp || fin.tint) },
    { key: "sharp", grp: "fx", icon: "i:diamond", th: "ความคม", en: "Sharpen", on: !!fin.sharp },
    { key: "grain", grp: "fx", icon: "i:chart-dots", th: "เกรนฟิล์ม", en: "Film grain", on: !!fin.grain },
    { key: "vignette", grp: "fx", icon: "i:circle-dot", th: "ขอบมืด", en: "Vignette", on: !!fin.vignette },
    { key: "blur", grp: "fx", icon: "i:droplet", th: "เบลอ", en: "Blur", on: !!fin.blur },
    { key: "overlay", grp: "fx", icon: "i:color-picker", th: "ทับสี", en: "Color", on: !!fin.overlay },
    { key: "gradient", grp: "fx", icon: "i:color-swatch", th: "ไล่สี", en: "Gradient", on: !!fin.gradient },
    { key: "stroke", grp: "fx", icon: "i:square-rounded", th: "เส้นขอบ", en: "Stroke", on: !!fin.stroke },
    { key: "shadow", grp: "fx", icon: "i:moon", th: "เงา", en: "Shadow", on: !!fin.shadow },
    { key: "glow", grp: "fx", icon: "i:sparkles", th: "เรืองแสง", en: "Glow", on: !!fin.glow },
    { key: "blend", grp: "piece", icon: "i:layers-subtract", th: "โหมดผสม", en: "Blend", on: !!fin.blend },
    { key: "opacity", grp: "piece", icon: "i:eye", th: "ความทึบ", en: "Opacity", on: (opacity ?? 1) < 1, hide: !onOpacity },
    { key: "flip", grp: "piece", icon: "i:arrows-horizontal", th: "กลับด้าน", en: "Flip", on: !!flipX || !!fin.flipY },
    { key: "erase", grp: "piece", icon: "i:eraser", th: "ยางลบ", en: "Eraser", on: !!erase?.erased, hide: !erase },
  ];
  const onOff = (k: FxObjKey, label: [string, string]) => (
    <label className="flex items-center gap-2 text-[12px] font-medium text-slate-700">
      <input type="checkbox" checked={!!fin[k]} onChange={(e) => setObj(k, e.target.checked ? ((fin[k] ?? FX_DEFAULTS[k]) as never) : null)} className="accent-violet-600" />
      {t(...label)}
    </label>
  );
  const colorRow = (label: [string, string], v: string, on: (c: string) => void) => (
    <div className="flex items-center gap-2 text-[12px]"><span className="w-14 text-slate-500">{t(...label)}</span><ColorInput value={v} allowText={false} onChange={(c) => /^#[0-9a-f]{6}$/i.test(c) && on(c.toLowerCase())} /></div>
  );
  const blendSelect = (v: BlendMode, on: (b: BlendMode) => void) => (
    <label className="flex items-center gap-2 text-[12px]"><span className="w-14 text-slate-500">{t("โหมดผสม", "Blend")}</span>
      <select value={v} onChange={(e) => on(e.target.value as BlendMode)} className="h-7 flex-1 rounded-md border border-slate-200 bg-white px-1 text-[12px]">
        {BLEND_MODES.map((b) => <option key={b} value={b}>{t(...BLEND_LABEL[b])}</option>)}
      </select></label>
  );
  /** หลอดดูดสี: แตะจุดที่ควรเป็นสีขาว/เทา → ตั้งอุ่น/เย็น + โทน ให้จุดนั้นเป็นกลาง (ย้อนได้) */
  const pickWhite = async () => {
    const Ctor = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;
    if (!Ctor) return;
    try {
      const { sRGBHex } = await new Ctor().open();
      const n = neutralizeTemp(sRGBHex, { temp: fin.temp, tint: fin.tint });
      if (!n) { toast.info(t("จุดนี้มืดเกินไป ลองแตะจุดที่สว่างกว่า", "That spot is too dark — try a brighter one")); return; }
      setAdj({ temp: r2(n.temp - (base.temp ?? 0)), tint: r2(n.tint - (base.tint ?? 0)) });
      toast.success(t("ปรับสีให้จุดนั้นเป็นสีกลางแล้ว (กดย้อนได้)", "Colors balanced to that spot (undo available)"));
    } catch { /* กด Esc ยกเลิก */ }
  };
  const box = (k: AdvKey): ReactNode => {
    switch (k) {
      case "hueSat": return <>
        <RangeInput label={t("เฉดสี", "Hue")} track={HUE_TRACK} unit="°" value={fin.hue ?? 0} defaultValue={base.hue ?? 0} min={FX_RANGE.hue[0]} max={FX_RANGE.hue[1]} onChange={(v) => setNum("hue", v, "fx-hue")} />
        <RangeInput label={t("ความสด", "Saturation")} track={satTrack(fin.hue)} value={fin.sat ?? 0} defaultValue={base.sat ?? 0} min={-100} max={100} onChange={(v) => setNum("sat", v, "fx-sat")} />
        <RangeInput label={t("ความสว่าง", "Lightness")} track={lightTrack(fin.hue)} value={fin.light ?? 0} defaultValue={base.light ?? 0} min={-100} max={100} onChange={(v) => setNum("light", v, "fx-light")} />
      </>;
      case "bc": return <>
        <RangeInput label={t("ความสว่าง", "Brightness")} value={fin.bright ?? 0} defaultValue={base.bright ?? 0} min={-100} max={100} onChange={(v) => setNum("bright", v, "fx-bright")} />
        <RangeInput label={t("คอนทราสต์", "Contrast")} value={fin.contrast ?? 0} defaultValue={base.contrast ?? 0} min={-100} max={100} onChange={(v) => setNum("contrast", v, "fx-con")} />
      </>;
      case "curve": {
        const c = fin.curve ?? FX_DEFAULTS.curve;
        const pts = [0 + c.lo / 400, 0.25 + c.lo * 0.0015, 0.5 + c.mid * 0.002, 0.75 + c.hi * 0.0015, 1 + c.hi / 400].map((y, i) => `${i * 30},${60 - Math.min(1, Math.max(0, y)) * 60}`).join(" ");
        const setC = (p: Partial<typeof c>) => { const n = { ...c, ...p }; setObj("curve", n.lo || n.mid || n.hi ? n : null, "fx-curve"); };
        return <>
          <svg viewBox="0 0 120 60" className="h-14 w-full rounded border border-slate-200 bg-slate-50"><line x1="0" y1="60" x2="120" y2="0" stroke="#cbd5e1" strokeDasharray="3 3" /><polyline points={pts} fill="none" stroke="#7c3aed" strokeWidth="2" /></svg>
          <RangeInput label={t("ส่วนมืด", "Shadows")} value={c.lo} defaultValue={0} min={-100} max={100} onChange={(v) => setC({ lo: v })} />
          <RangeInput label={t("ส่วนกลาง", "Midtones")} value={c.mid} defaultValue={0} min={-100} max={100} onChange={(v) => setC({ mid: v })} />
          <RangeInput label={t("ส่วนสว่าง", "Highlights")} value={c.hi} defaultValue={0} min={-100} max={100} onChange={(v) => setC({ hi: v })} />
        </>;
      }
      case "temp": return <>
        <RangeInput label={t("เย็น ↔ อุ่น", "Cool ↔ Warm")} track={TRACK.temp} value={fin.temp ?? 0} defaultValue={base.temp ?? 0} min={-100} max={100} onChange={(v) => setNum("temp", v, "fx-temp")} />
        <RangeInput label={t("เขียว ↔ ม่วง", "Green ↔ Magenta")} track={TRACK.tint} value={fin.tint ?? 0} defaultValue={base.tint ?? 0} min={-100} max={100} onChange={(v) => setNum("tint", v, "fx-tint")} />
        {canPick && <button type="button" onClick={() => void pickWhite()} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:border-violet-300">
          <Icon value="i:color-picker" /> {t("ดูดสีจุดที่ควรเป็นสีขาว", "Pick a spot that should be white")}</button>}
      </>;
      case "sharp": { const s = fin.sharp; return <>
        {onOff("sharp", ["เพิ่มความคม", "Sharpen"])}
        {s && <><RangeInput label={t("ความแรง", "Amount")} unit="%" value={s.amount} defaultValue={FX_DEFAULTS.sharp.amount} min={0} max={100} onChange={(v) => setObj("sharp", { ...s, amount: v }, "fx-spa")} />
          <RangeInput label={t("รัศมี", "Radius")} unit={t("มม.", "mm")} value={s.radius} defaultValue={FX_DEFAULTS.sharp.radius} min={FX_RANGE.sharpRadius[0]} max={FX_RANGE.sharpRadius[1]} step={0.1} onChange={(v) => setObj("sharp", { ...s, radius: v }, "fx-spr")} />
          <p className="text-[11px] text-slate-500">{t("รัศมีเล็ก = เส้นคมละเอียด · ใหญ่ = ภาพดูชัดขึ้นทั้งภาพ", "Small radius = fine detail · large = punchier overall")}</p></>}
      </>; }
      case "grain": { const g = fin.grain; return <>
        {onOff("grain", ["เกรนฟิล์ม", "Film grain"])}
        {g && <><RangeInput label={t("ความแรง", "Amount")} unit="%" value={g.amount} defaultValue={FX_DEFAULTS.grain.amount} min={0} max={100} onChange={(v) => setObj("grain", { ...g, amount: v }, "fx-gna")} />
          <RangeInput label={t("ขนาดเม็ด", "Size")} value={g.size} defaultValue={FX_DEFAULTS.grain.size} min={FX_RANGE.grainSize[0]} max={FX_RANGE.grainSize[1]} step={0.1} onChange={(v) => setObj("grain", { ...g, size: v }, "fx-gns")} />
          <div className="flex gap-1.5">
            {([[false, "ขาวดำ", "Mono"], [true, "มีสี", "Color"]] as const).map(([c, th, en]) => (
              <button key={th} type="button" onClick={() => setObj("grain", c ? { ...g, color: true } : { amount: g.amount, size: g.size })}
                className={`inline-flex h-7 items-center rounded-md border px-2 text-[12px] ${!!g.color === c ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600"}`}>{t(th, en)}</button>
            ))}
          </div></>}
      </>; }
      case "vignette": { const v = fin.vignette; return <>
        {onOff("vignette", ["ขอบมืด", "Vignette"])}
        {v && <>{colorRow(["สี", "Color"], v.color, (color) => setObj("vignette", { ...v, color }))}
          <RangeInput label={t("ความแรง", "Amount")} unit="%" value={v.amount} defaultValue={FX_DEFAULTS.vignette.amount} min={0} max={100} onChange={(x) => setObj("vignette", { ...v, amount: x }, "fx-vga")} />
          <RangeInput label={t("ขนาด", "Size")} value={v.size} defaultValue={FX_DEFAULTS.vignette.size} min={0} max={100} onChange={(x) => setObj("vignette", { ...v, size: x }, "fx-vgs")} />
          <RangeInput label={t("ความนุ่ม", "Softness")} value={v.soft} defaultValue={FX_DEFAULTS.vignette.soft} min={0} max={100} onChange={(x) => setObj("vignette", { ...v, soft: x }, "fx-vgf")} />
          <p className="text-[11px] text-slate-500">{t("เลือกสีขาว = ขอบสว่าง (ลุคฝัน ๆ)", "Pick white for a bright, dreamy edge")}</p></>}
      </>; }
      case "overlay": { const o = fin.overlay; return <>
        {onOff("overlay", ["ทับสี", "Color overlay"])}
        {o && <>{colorRow(["สี", "Color"], o.color, (color) => setObj("overlay", { ...o, color }))}
          <RangeInput label={t("ความเข้ม", "Amount")} unit="%" value={o.amount} defaultValue={FX_DEFAULTS.overlay.amount} min={0} max={100} onChange={(v) => setObj("overlay", { ...o, amount: v }, "fx-ov")} />
          {blendSelect(o.blend, (blend) => setObj("overlay", { ...o, blend }))}</>}
      </>; }
      case "gradient": { const g = fin.gradient; return <>
        {onOff("gradient", ["ทับไล่สี", "Gradient overlay"])}
        {g && <>{colorRow(["จากสี", "From"], g.from, (from) => setObj("gradient", { ...g, from }))}
          {colorRow(["ไปสี", "To"], g.to, (to) => setObj("gradient", { ...g, to }))}
          <RangeInput label={t("มุม", "Angle")} unit="°" value={g.angle} defaultValue={FX_DEFAULTS.gradient.angle} min={0} max={360} step={5} onChange={(v) => setObj("gradient", { ...g, angle: v }, "fx-gra")} />
          <RangeInput label={t("ความเข้ม", "Amount")} unit="%" value={g.amount} defaultValue={FX_DEFAULTS.gradient.amount} min={0} max={100} onChange={(v) => setObj("gradient", { ...g, amount: v }, "fx-gam")} />
          {blendSelect(g.blend, (blend) => setObj("gradient", { ...g, blend }))}</>}
      </>; }
      case "stroke": { const s = fin.stroke; return <>
        {onOff("stroke", ["เส้นขอบ", "Stroke"])}
        {s && <>{colorRow(["สี", "Color"], s.color, (color) => setObj("stroke", { ...s, color }))}
          <RangeInput label={t("ความหนา", "Size")} unit={t("มม.", "mm")} value={s.size} defaultValue={FX_DEFAULTS.stroke.size} min={0} max={FX_RANGE.stroke[1]} step={0.1} onChange={(v) => setObj("stroke", { ...s, size: v }, "fx-st")} /></>}
      </>; }
      case "shadow": { const s = fin.shadow; return <>
        {onOff("shadow", ["เงาตกกระทบ", "Drop shadow"])}
        {s && <>{colorRow(["สี", "Color"], s.color, (color) => setObj("shadow", { ...s, color }))}
          <RangeInput label={t("ความเข้ม", "Amount")} unit="%" value={s.amount} defaultValue={FX_DEFAULTS.shadow.amount} min={0} max={100} onChange={(v) => setObj("shadow", { ...s, amount: v }, "fx-sha")} />
          <RangeInput label={t("เลื่อนแนวนอน", "Offset X")} unit={t("มม.", "mm")} value={s.x} defaultValue={FX_DEFAULTS.shadow.x} min={FX_RANGE.offset[0]} max={FX_RANGE.offset[1]} step={0.1} onChange={(v) => setObj("shadow", { ...s, x: v }, "fx-shx")} />
          <RangeInput label={t("เลื่อนแนวตั้ง", "Offset Y")} unit={t("มม.", "mm")} value={s.y} defaultValue={FX_DEFAULTS.shadow.y} min={FX_RANGE.offset[0]} max={FX_RANGE.offset[1]} step={0.1} onChange={(v) => setObj("shadow", { ...s, y: v }, "fx-shy")} />
          <RangeInput label={t("ความฟุ้ง", "Softness")} unit={t("มม.", "mm")} value={s.blur} defaultValue={FX_DEFAULTS.shadow.blur} min={0} max={FX_RANGE.shadowBlur[1]} step={0.1} onChange={(v) => setObj("shadow", { ...s, blur: v }, "fx-shb")} /></>}
      </>; }
      case "glow": { const g = fin.glow; return <>
        {onOff("glow", ["เรืองแสงรอบนอก", "Outer glow"])}
        {g && <>{colorRow(["สี", "Color"], g.color, (color) => setObj("glow", { ...g, color }))}
          <RangeInput label={t("ความเข้ม", "Amount")} unit="%" value={g.amount} defaultValue={FX_DEFAULTS.glow.amount} min={0} max={100} onChange={(v) => setObj("glow", { ...g, amount: v }, "fx-gla")} />
          <RangeInput label={t("ขนาด", "Size")} unit={t("มม.", "mm")} value={g.size} defaultValue={FX_DEFAULTS.glow.size} min={0} max={FX_RANGE.glow[1]} step={0.1} onChange={(v) => setObj("glow", { ...g, size: v }, "fx-gls")} /></>}
      </>; }
      case "blur": return <RangeInput label={t("เบลอ", "Blur")} unit={t("มม.", "mm")} value={fin.blur ?? 0} defaultValue={base.blur ?? 0} min={0} max={FX_RANGE.blur[1]} step={0.05} onChange={(v) => setNum("blur", v, "fx-blur")} />;
      case "blend": return <>
        {blendSelect(fin.blend ?? "normal", (b) => setAdj({ blend: b }))}
        <p className="text-[11px] text-slate-500">{t("ผสมกับพื้น/ชิ้นที่อยู่ข้างล่าง เช่น \"คูณ\" = พื้นขาวหายไป", "Mixes with the background/pieces below, e.g. \"Multiply\" hides white areas")}</p>
      </>;
      case "opacity": return onOpacity ? <RangeInput label={t("ความทึบ", "Opacity")} unit="%" value={Math.round((opacity ?? 1) * 100)} defaultValue={100} min={5} max={100} onChange={(v) => onOpacity(v / 100, "op")} /> : null;
      case "flip": return <div className="flex gap-1.5">
        {onFlipX && <button type="button" onClick={() => onFlipX(!flipX)} className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[12px] ${flipX ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600"}`}><Icon value="i:arrows-horizontal" /> {t("ซ้าย-ขวา", "Horizontal")}</button>}
        <button type="button" onClick={() => setAdj({ flipY: !fin.flipY })} className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[12px] ${fin.flipY ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600"}`}><Icon value="i:arrows-vertical" /> {t("บน-ล่าง", "Vertical")}</button>
      </div>;
      case "erase": return erase ? <div className="space-y-1.5">
        <p className="text-[11px] text-slate-500">{t("ระบายลบบางส่วนของรูป · เก็บรูปต้นฉบับไว้ คืนได้ทุกเมื่อ", "Paint to erase parts of the image · the original is kept and can be restored anytime")}</p>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={erase.onOpen} className="inline-flex h-7 items-center gap-1 rounded-md bg-violet-600 px-2 text-[12px] font-medium text-white hover:bg-violet-700"><Icon value="i:eraser" /> {erase.erased ? t("ลบต่อ / คืนบางส่วน", "Erase more / restore") : t("เปิดยางลบ", "Open eraser")}</button>
          {erase.erased && <button type="button" onClick={erase.onReset} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-700"><Icon value="i:arrow-back-up" /> {t("คืนรูปต้นฉบับ", "Restore original")}</button>}
        </div>
      </div> : null;
    }
  };

  const adv = (
    <div className="space-y-2">
      {ADV_GROUPS.map((gp) => { const items = advItems.filter((x) => x.grp === gp.key && !x.hide); return items.length ? <div key={gp.key} className="space-y-1">
      <div className="text-[10px] font-medium text-slate-400">{t(gp.th, gp.en)}</div>
      <div className="grid grid-cols-5 gap-1">
        {items.map((x) => (
          <button key={x.key} type="button" onClick={() => setOpen(open === x.key ? null : x.key)} title={t(x.th, x.en)}
            className={`relative flex flex-col items-center gap-0.5 rounded-md border px-0.5 py-1 text-[10px] leading-tight ${open === x.key ? "border-violet-500 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`}>
            <Icon value={x.icon} className="text-base" />
            <span className="w-full truncate text-center">{t(x.th, x.en)}</span>
            {x.on && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-violet-600" />}
          </button>
        ))}
      </div></div> : null; })}
      {open && <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/40 p-2">{box(open)}</div>}
      {!open && <p className="text-[11px] text-slate-400">{t("กดไอคอนเพื่อเปิดตัวปรับ · จุดม่วง = ใช้อยู่", "Tap an icon to open its controls · purple dot = in use")}</p>}
    </div>
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[12px] font-medium text-slate-700">{t("แต่งรูป", "Effects")}</span>
        <div className="flex rounded-md bg-slate-100 p-0.5 text-[11px]">
          {(["simple", "adv"] as const).map((m) => (
            <button key={m} type="button" onClick={() => setUi({ ...ui, mode: m })} className={`rounded px-2 py-0.5 ${ui.mode === m ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-500"}`}>{m === "simple" ? t("ง่าย", "Simple") : t("ละเอียด", "Detailed")}</button>
          ))}
        </div>
      </div>
      <div className="flex justify-between gap-0.5">
        {head.map((h) => (
          <button key={h.key} type="button" disabled={h.disabled} title={t(...h.tip)}
            onClick={h.hold ? undefined : h.on}
            onPointerDown={h.hold ? (e) => { e.preventDefault(); onCompare?.(true); } : undefined}
            onPointerUp={h.hold ? () => onCompare?.(false) : undefined}
            onPointerLeave={h.hold ? () => onCompare?.(false) : undefined}
            onPointerCancel={h.hold ? () => onCompare?.(false) : undefined}
            className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-md px-0.5 py-1 text-[10px] text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent">
            <Icon value={h.icon} className="text-base" />
            <span className="truncate">{t(h.th, h.en)}</span>
          </button>
        ))}
      </div>
      {ui.mode === "simple" ? simple : adv}
    </div>
  );
}
