"use client";
/**
 * 🎨 แผงแต่งรูป (ของกลาง · เจ้าของเลือก widget รอบ 4 แบบ B + ข้อเสนอ 1-4 · 2026-12-14)
 *   แต่งรูป/ข้อความแบบ Photoshop โดยไม่แก้ไฟล์ต้นฉบับ — ค่าเก็บเป็น PhotoLook (lib/photo-fx) บนชิ้นงาน
 *   - หัวแผง (ไอคอน + ชื่อใต้ไอคอน): ย้อน · รีเซ็ต · ต้นฉบับ (กดค้างดู) · คัดลอก · วาง · ทั้งชุด
 *   - โหมด "ง่าย": รูปตัวอย่างชุดสำเร็จรูป (เห็นผลบนรูปจริง) + ความแรง + แถบด่วน สว่าง/ความสด/เงา + ⭐ ชุดของฉัน
 *   - โหมด "ละเอียด": ปุ่มไอคอน 18 ช่อง (จุดม่วง = ใช้อยู่) กดแล้วเปิดกล่องปรับทีละกล่อง
 *   - รอบ 3: ชั้นแต่งซ้อน (look.pieces) — รายการด้านบน ลากเรียง/ซ่อน/ลบ/ตั้งชื่อ · กล่องปรับตัวเดียวกันทำงานกับชิ้น (Ctx) · เส้นโค้งจุด (curve-editor) · ระดับแสง
 *   - จำโหมดล่าสุด + ชุดล่าสุด ต่อคน (useUserPref) · ชุดของฉัน เก็บต่อคน (ตั้งชื่อ/แก้ชื่อ/ลบ+ย้อน)
 *   - ความทึบ / กลับซ้าย-ขวา / ยางลบ เป็นค่าของชิ้นงาน → ผู้เรียกส่ง props มาเอง (ไม่ส่ง = ไม่โชว์ช่องนั้น)
 * ใช้ที่: ตัวออกแบบการ์ด (components/card-designer) · คู่มือ docs/photo-fx.md
 */
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { RangeInput } from "@/components/range-input";
import { Choice } from "@/components/choice";
import { useContextMenu } from "@/components/context-menu";
import { LutPicker } from "./lut-picker";
import { ColorInput } from "@/components/color-picker";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { useUserPref } from "@/lib/use-user-pref";
import { DragHandle, moveItem, useDragReorder } from "@/components/sortable-list";
import { CurveEditor, type CurvePts } from "./curve-editor";
import { TeamPresetTiles, useSendToTeam } from "./team-presets";
import {
  PRESET_CATS, type PresetCat, type FxLut,
  BLEND_LABEL, BLEND_MODES, FX_DEFAULTS, FX_RANGE, PRESETS, PRESET_KEYS,
  PIECE_FIELDS, PIECE_KINDS, autoLevels, cleanPhotoLook, fxDefsSvg, fxUid, legacyCurvePts, lookForCopy, neutralizeTemp, newPieceId, renderFx, resolveLook, scaleFx,
  type BlendMode, type FxFields, type FxLevels, type FxNumKey, type FxObjKey, type FxPiece, type FxPieceKind, type FxStroke, type PhotoLook, type PresetKey,
} from "@/lib/photo-fx";
import { tr } from "@/lib/lang";

/** ตัวอย่างบนรูปชุดสำเร็จรูป — รูปของชิ้นนี้ หรือ ข้อความตัวอย่าง (ฟอนต์/สีของชิ้น) */
export type FxPreview = { src?: string | null; text?: { font: string; color: string }; wMm: number; hMm: number };

type MyPreset = { id: string; name: string; look: PhotoLook };
type UiPref = { mode: "simple" | "adv"; last?: PresetKey; cat?: PresetCat };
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
  const cat = PRESET_CATS.some((c) => c.key === o.cat) ? (o.cat as PresetCat) : undefined;
  return { mode: o.mode === "adv" ? "adv" : "simple", last: (PRESET_KEYS as readonly unknown[]).includes(o.last) ? (o.last as PresetKey) : undefined, ...(cat ? { cat } : {}) };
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
  if (look.pieces?.length) out.pieces = look.pieces;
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

type AdvKey = "hueSat" | "bc" | "curve" | "levels" | "lut" | "temp" | "sharp" | "grain" | "vignette" | "overlay" | "gradient" | "stroke" | "shadow" | "glow" | "blur" | "blend" | "opacity" | "flip" | "erase";
type AdvGroup = "color" | "fx" | "piece";
const ADV_GROUPS: { key: AdvGroup; th: string; en: string }[] = [
  { key: "color", th: "สีและแสง", en: "Color & light" },
  { key: "fx", th: "เอฟเฟกต์", en: "Effects" },
  { key: "piece", th: "ชิ้นงาน", en: "Piece" },
];
/** พื้นแถบเลื่อนเป็นสี (RangeInput track) — ให้เห็นว่าเลื่อนไปทางไหนได้สีอะไร (อุณหภูมิ/โทน) */
const TRACK = { temp: "linear-gradient(90deg,#3b82f6,#e2e8f0,#f59e0b)", tint: "linear-gradient(90deg,#22c55e,#e2e8f0,#d946ef)" };
/** ตัวปรับของชั้นหลัก หรือ ของชิ้นซ้อน (รอบ 3) — กล่องปรับใช้ตัวเดียวกัน */
type Ctx = {
  fin: FxFields; base: FxFields; isPiece: boolean;
  /** ค่าตอนเปิดกล่องนี้ (คืนค่าก่อนปรับ · ดับเบิลคลิกแถบ = กลับค่านี้) */
  prev: FxFields;
  setNum: (k: FxNumKey, v: number, key?: string) => void;
  setObj: <K extends FxObjKey>(k: K, v: FxFields[K], key?: string) => void;
  setAdj: (patch: Partial<FxFields>, key?: string) => void;
};
const isIdentLevels = (l: FxLevels) => l.inBlack === 0 && l.inWhite === 255 && l.gamma === 1 && l.outBlack === 0 && l.outWhite === 255;
const isIdentPts = (a: [number, number][] | undefined) => !a || a.length < 2 || (a.length === 2 && a[0][0] === 0 && a[0][1] === 0 && a[1][0] === 255 && a[1][1] === 255);

/** กราฟแสงของรูปต้นฉบับ (64 ช่อง) — อ่านพิกเซลจากรูป (ต้อง crossOrigin) · อ่านไม่ได้ = null */
function useHistogram(src: string | null | undefined): number[] | null {
  const [h, setH] = useState<number[] | null>(null);
  useEffect(() => {
    setH(null);
    if (!src) return;
    let dead = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const k = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight, 1));
        const w = Math.max(1, Math.round(img.naturalWidth * k)), hh = Math.max(1, Math.round(img.naturalHeight * k));
        const cv = document.createElement("canvas");
        cv.width = w; cv.height = hh;
        const ctx = cv.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, hh);
        const d = ctx.getImageData(0, 0, w, hh).data;
        const bins = new Array<number>(64).fill(0);
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 16) continue;
          bins[Math.min(63, Math.floor((0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 4))]++;
        }
        if (!dead) setH(bins);
      } catch { /* รูปข้ามโดเมนที่อ่านพิกเซลไม่ได้ */ }
    };
    img.src = src;
    return () => { dead = true; };
  }, [src]);
  return h;
}

/** หลอดดูดสีของเบราว์เซอร์ (Chrome/Edge บน PC) */
type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };

export function PhotoFxPanel({
  value, onChange, preview, opacity, onOpacity, flipX, onFlipX, onUndo, canUndo, onCompare, onApplyAll, applyAllLabel, erase, pieceMask, prefScope = "card", targetId, noBlend = false, defaultMode = "simple",
}: {
  /** โหมดที่เปิดมาครั้งแรก (หลังจากนั้นจำที่เลือกล่าสุด แยกตาม prefScope) */
  defaultMode?: "simple" | "adv";
  /** ซ่อนโหมดผสม — ที่ที่อบค่าแต่งลงไฟล์รูป (ไม่รู้สีที่อยู่ข้างใต้) เช่น ตัวแก้เทมเพลต Studio */
  noBlend?: boolean;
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
  /** หน้ากากของชิ้นปรับแต่ละชิ้น (รอบ 4) — ผู้เรียกเปิดตัวแก้หน้ากาก (MaskEditor) + อัปไฟล์เอง · thumb = ลิงก์รูปย่อของ mask.src · ไม่ส่ง = ไม่มีปุ่มมาสก์ */
  pieceMask?: { thumb: (src: string) => string | null; onEdit: (pc: FxPiece) => void };
  /** แยกค่าจำ (โหมด/ชุดล่าสุด) ตามที่ใช้ */
  prefScope?: string;
  /** id ของชิ้นที่กำลังแต่ง — เปลี่ยนชิ้น = จำ "ค่าก่อนปรับ" ใหม่ */
  targetId?: string;
}) {
  const t = useT();
  const toast = useToast();
  const [ui, setUi] = useUserPref<UiPref>(`photo-fx-ui:${prefScope}`, { mode: defaultMode }, parseUi);
  const [mine, setMine] = useUserPref<MyPreset[]>("photo-fx-mine", [], parseMine);
  const [open, setOpen] = useState<AdvKey | null>(null);
  const [clip, setClip] = useState<PhotoLook | undefined>(undefined);
  const [canPick, setCanPick] = useState(false);
  const [selPiece, setSelPiece] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const hist = useHistogram(preview.src);
  const menu = useContextMenu();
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


  // ── ชิ้นปรับซ้อน (รอบ 3) ──
  const pieces = look.pieces ?? [];
  const setPieces = (next: FxPiece[], key?: string) => set({ ...look, pieces: next.length ? next : undefined }, key);
  const piece = pieces.find((x) => x.id === selPiece) ?? null;
  const patchPiece = (id: string, patch: Partial<FxPiece>, key?: string) => setPieces(pieces.map((x) => (x.id === id ? { ...x, ...patch } : x)), key);
  const seedFx = (kind: FxPieceKind): FxFields => {
    const f: Record<string, unknown> = {};
    for (const k of PIECE_FIELDS[kind]) { const d = (FX_DEFAULTS as Record<string, unknown>)[k]; if (d && typeof d === "object") f[k] = { ...(d as object) }; }
    if (kind === "blur") f.blur = 0.3;
    return f as FxFields;
  };
  const addPiece = (kind: FxPieceKind) => {
    const pc: FxPiece = { id: newPieceId(), kind, fx: seedFx(kind) };
    setPieces([...pieces, pc]);
    setSelPiece(pc.id);
    setOpen(kind);
    setAdding(false);
  };
  const removePiece = (pc: FxPiece) => {
    const prev = value;
    setPieces(pieces.filter((x) => x.id !== pc.id));
    if (selPiece === pc.id) setSelPiece(null);
    toast.undo(t("ลบชิ้นปรับแล้ว", "Layer deleted"), () => onChange(prev), { label: t("ย้อนกลับ", "Undo") });
  };
  const pieceCtx = (pc: FxPiece): Ctx => {
    const w = (patch: Partial<FxFields>, key?: string) => {
      const fx: Record<string, unknown> = { ...pc.fx, ...patch };
      for (const k of Object.keys(fx)) if (fx[k] === null || fx[k] === undefined || fx[k] === 0) delete fx[k];
      patchPiece(pc.id, { fx: fx as FxFields }, key);
    };
    return { fin: pc.fx, base: {}, prev: snapFor(`p:${pc.id}`)?.pc?.fx ?? {}, isPiece: true, setNum: (k, v, key) => w({ [k]: v }, key), setObj: (k, v, key) => w({ [k]: v } as Partial<FxFields>, key), setAdj: w };
  };
  // ── คืนค่าก่อนปรับ (เจ้าของเลือก 2026-12-14 แบบ A + 1,2,4,5) — จำค่าตอนเปิดกล่องเครื่องมือ/ชิ้นปรับ ──
  const boxKey = `${targetId ?? ""}|${piece ? `p:${piece.id}` : open ? `b:${open}` : ""}`;
  const [snap, setSnap] = useState<{ key: string; adj?: FxFields; pc?: FxPiece } | null>(null);
  const snapRef = useRef(snap);
  snapRef.current = snap;
  useEffect(() => {
    if (snapRef.current?.key !== boxKey) setSnap({ key: boxKey, adj: look.adj, pc: piece ?? undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boxKey]);
  /** snapshot ของกล่องนี้ (ไม่ตรง = ยังไม่จำ → ใช้ค่าตอนนี้) */
  function snapFor(sub: string) { return snap && snap.key === `${targetId ?? ""}|${sub}` ? snap : null; }
  const baseSnap = !piece && open ? snapFor(`b:${open}`) : null;
  const prevBase: FxFields = baseSnap ? resolveLook({ ...look, adj: baseSnap.adj, pieces: undefined }) : base;
  const baseCtx: Ctx = { fin, base, prev: prevBase, isPiece: false, setNum, setObj, setAdj };
  const boxFields = (k: AdvKey): (keyof FxFields)[] => (PIECE_FIELDS as Record<string, (keyof FxFields)[]>)[k] ?? (k === "blend" ? ["blend"] : []);
  const pick = (o: FxFields | undefined, ks: (keyof FxFields)[]) => JSON.stringify(ks.map((k) => o?.[k] ?? null));
  /** สถานะกล่องที่เปิดอยู่: แก้แล้วไหม · คืนค่าก่อนปรับ · ตั้งเป็นศูนย์ (ทุกคำสั่งย้อนได้) */
  const boxState = (): { dirty: boolean; restore: () => void; zero: () => void } | null => {
    const undoToast = (th: string, en: string) => { const prevV = value; return () => toast.undo(t(th, en), () => onChange(prevV), { label: t("ย้อนกลับ", "Undo") }); };
    if (piece) {
      const sp = snapFor(`p:${piece.id}`)?.pc;
      if (!sp) return null;
      const dirty = JSON.stringify([sp.fx, sp.opacity ?? null]) !== JSON.stringify([piece.fx, piece.opacity ?? null]);
      return {
        dirty,
        restore: () => { const u = undoToast("คืนค่าก่อนปรับแล้ว", "Restored to before"); patchPiece(piece.id, { fx: sp.fx, opacity: sp.opacity }); u(); },
        zero: () => { const u = undoToast("ตั้งเป็นศูนย์แล้ว", "Reset to zero"); patchPiece(piece.id, { fx: {} }); u(); },
      };
    }
    if (!open || !baseSnap) return null;
    const ks = boxFields(open);
    if (!ks.length) return null;
    return {
      dirty: pick(look.adj, ks) !== pick(baseSnap.adj, ks),
      restore: () => { const u = undoToast("คืนค่าก่อนปรับแล้ว", "Restored to before"); setAdj(Object.fromEntries(ks.map((k) => [k, baseSnap.adj?.[k]])) as Partial<FxFields>); u(); },
      zero: () => {
        const u = undoToast("ตั้งเป็นศูนย์แล้ว", "Reset to zero");
        setAdj(Object.fromEntries(ks.map((k) => {
          const b = (base as Record<string, unknown>)[k];
          return [k, typeof b === "number" ? r2(-b) : typeof (fin as Record<string, unknown>)[k] === "number" ? 0 : (b ? null : undefined)];
        })) as Partial<FxFields>);
        u();
      },
    };
  };
  const bs = boxState();
  /** หัวกล่อง: ● แก้แล้ว + ปุ่มคืนค่าก่อนปรับ (โชว์เมื่อมีการเปลี่ยน) + ⋮ (ตั้งเป็นศูนย์) */
  const boxHead = (label: ReactNode) => bs && (
    <div className="flex items-center gap-1 text-[12px]">
      <span className="min-w-0 flex-1 truncate font-medium text-violet-800">{label}</span>
      {bs.dirty && <span className="inline-flex items-center gap-1 text-[10px] text-amber-600"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" />{t("แก้แล้ว", "Edited")}</span>}
      {bs.dirty && <button type="button" onClick={bs.restore} title={t("คืนค่าของกล่องนี้เป็นค่าตอนเปิดกล่อง (ย้อนได้) · ดับเบิลคลิกแถบ = คืนเฉพาะแถบนั้น", "Restore this box to how it was when opened (undoable) · double-click a slider to restore just that one")}
        className="inline-flex h-6 items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 text-[11px] text-slate-700 hover:border-violet-300 hover:text-violet-700">
        <Icon value="i:arrow-back-up" /><span>{t("คืนค่าก่อนปรับ", "Restore")}</span></button>}
      <button type="button" aria-label={t("เมนูเพิ่ม", "More")} title={t("เมนูเพิ่ม", "More")}
        onClick={(e) => menu.open(e, [
          { key: "restore", label: t("คืนค่าก่อนปรับ", "Restore to before"), icon: "i:arrow-back-up", disabled: !bs.dirty, onSelect: bs.restore },
          { key: "zero", label: t("ตั้งเป็นศูนย์ (ล้างเครื่องมือนี้)", "Set to zero (clear this tool)"), icon: "i:circle-dashed", onSelect: bs.zero },
        ], { sheet: false })}
        className="rounded-md p-0.5 text-slate-500 hover:bg-white hover:text-violet-700"><Icon value="i:dots-vertical" /></button>
    </div>
  );
  const display = [...pieces].reverse();   // บนสุดแสดงบน
  const { rowProps, handleProps, rowCls } = useDragReorder((from, to) => setPieces(moveItem(display, from, to).reverse()), { group: "photo-fx-pieces" });

  // ── หัวแผง ──
  const reset = () => {
    const prev = value;
    setSelPiece(null);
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
    { key: "reset", icon: "i:refresh", th: "รีเซ็ต", en: "Reset", tip: ["ล้างการแต่งทั้งหมดของชิ้นนี้ (ย้อนได้)", "Clear all effects on this piece (undoable)"], on: reset, disabled: !value || (!value.preset && !value.adj && !value.pieces) },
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
  const sendToTeam = useSendToTeam();
  const removeMine = async (m: MyPreset) => {
    if (!(await askConfirm({ title: t(`ลบชุด "${m.name}"?`, `Delete preset "${m.name}"?`), variant: "danger", confirmText: t("ลบ", "Delete") }))) return;
    const before = mine;
    setMine(mine.filter((x) => x.id !== m.id));
    toast.undo(t("ลบชุดแล้ว", "Preset deleted"), () => setMine(before), { label: t("ย้อนกลับ", "Undo") });
  };

  const tile = (on: boolean) => `group relative flex w-full flex-col items-center gap-0.5 rounded-lg border p-1 text-[10px] leading-tight ${on ? "border-violet-500 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`;
  const cat: PresetCat = ui.cat ?? "all";
  const order: PresetKey[] = (ui.last ? [ui.last, ...PRESET_KEYS.filter((k) => k !== ui.last)] : [...PRESET_KEYS]).filter((k) => cat === "all" || PRESETS[k].cat === cat);
  const lutThumb = (l: FxLut | null, uid: string) => <FxSample look={l ? { adj: { lut: l } } : undefined} preview={preview} uid={uid} />;

  const simple = (
    <div className="space-y-2">
      <TeamPresetTiles current={lookForCopy(value)} onApply={(l) => set({ ...l, erase: look.erase })} tile={tile}
        sample={(l, uid) => <FxSample look={l} preview={preview} uid={uid} />} />
      <Choice use="section" options={PRESET_CATS.map((c) => ({ key: c.key, label: c.th, label_en: c.en }))} value={cat} onChange={(k) => setUi({ ...ui, cat: k })} />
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
        {cat === "all" && mine.map((m) => (
          <div key={m.id} className={tile(false)}>
            <button type="button" className="flex w-full flex-col items-center gap-0.5" onClick={() => set({ ...m.look, erase: look.erase })} title={m.name}>
              <FxSample look={m.look} preview={preview} uid={`pfxt_${m.id}`} />
              <span className="w-full truncate text-center"><Icon value="i:star" className="mr-0.5 inline text-amber-500" />{m.name}</span>
            </button>
            <span className="absolute right-0.5 top-0.5 flex gap-0.5">
              {sendToTeam && <button type="button" onClick={() => void sendToTeam(m)} title={t("ส่งเป็นชุดของทีม (ทุกคนเห็น)", "Share as a team preset (everyone sees it)")} className="rounded bg-white/90 p-0.5 text-slate-500 shadow-sm hover:text-sky-700"><Icon value="i:share" /></button>}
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
      <div className="space-y-1 pt-1">
        <div className="text-[10px] font-medium text-slate-400">{t("โทนสีแบบหนัง (LUT)", "Film look (LUT)")}</div>
        <LutPicker value={fin.lut} onChange={(l, key) => setObj("lut", l, key)} thumb={lutThumb} />
      </div>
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
    { key: "lut", grp: "color", icon: "i:movie", th: "โทนหนัง", en: "Film look", on: !!fin.lut },
    { key: "curve", grp: "color", icon: "i:chart-line", th: "เส้นโค้ง", en: "Curves", on: !!fin.curve },
    { key: "levels", grp: "color", icon: "i:adjustments-horizontal", th: "ระดับแสง", en: "Levels", on: !!fin.levels },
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
    { key: "blend", grp: "piece", icon: "i:layers-subtract", th: "โหมดผสม", en: "Blend", on: !!fin.blend, hide: noBlend },
    { key: "opacity", grp: "piece", icon: "i:eye", th: "ความทึบ", en: "Opacity", on: (opacity ?? 1) < 1, hide: !onOpacity },
    { key: "flip", grp: "piece", icon: "i:arrows-horizontal", th: "กลับด้าน", en: "Flip", on: !!flipX || !!fin.flipY },
    { key: "erase", grp: "piece", icon: "i:eraser", th: "ยางลบ", en: "Eraser", on: !!erase?.erased, hide: !erase },
  ];
  const onOffC = (c: Ctx, k: FxObjKey, label: [string, string]) => (
    <label className="flex items-center gap-2 text-[12px] font-medium text-slate-700">
      <input type="checkbox" checked={!!c.fin[k]} onChange={(e) => c.setObj(k, e.target.checked ? ((c.fin[k] ?? FX_DEFAULTS[k]) as never) : null)} className="accent-violet-600" />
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
  const pickWhite = async (c: Ctx) => {
    const { fin, base, setAdj } = c;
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
  const box = (k: AdvKey, c: Ctx = baseCtx): ReactNode => {
    const { fin, prev, setNum, setObj, setAdj } = c;
    const onOff = (kk: FxObjKey, label: [string, string]) => onOffC(c, kk, label);
    switch (k) {
      case "hueSat": return <>
        <RangeInput label={t("เฉดสี", "Hue")} track={HUE_TRACK} unit="°" value={fin.hue ?? 0} defaultValue={prev.hue ?? 0} min={FX_RANGE.hue[0]} max={FX_RANGE.hue[1]} onChange={(v) => setNum("hue", v, "fx-hue")} />
        <RangeInput label={t("ความสด", "Saturation")} track={satTrack(fin.hue)} value={fin.sat ?? 0} defaultValue={prev.sat ?? 0} min={-100} max={100} onChange={(v) => setNum("sat", v, "fx-sat")} />
        <RangeInput label={t("ความสว่าง", "Lightness")} track={lightTrack(fin.hue)} value={fin.light ?? 0} defaultValue={prev.light ?? 0} min={-100} max={100} onChange={(v) => setNum("light", v, "fx-light")} />
      </>;
      case "bc": return <>
        <RangeInput label={t("ความสว่าง", "Brightness")} value={fin.bright ?? 0} defaultValue={prev.bright ?? 0} min={-100} max={100} onChange={(v) => setNum("bright", v, "fx-bright")} />
        <RangeInput label={t("คอนทราสต์", "Contrast")} value={fin.contrast ?? 0} defaultValue={prev.contrast ?? 0} min={-100} max={100} onChange={(v) => setNum("contrast", v, "fx-con")} />
      </>;
      case "curve": {
        const cv = fin.curve;
        const val: CurvePts = cv?.pts ?? (cv && (cv.lo || cv.mid || cv.hi) ? { rgb: legacyCurvePts(cv) } : {});
        return <CurveEditor value={val} hist={hist} onChange={(pts, key) => {
          const keep = Object.fromEntries(Object.entries(pts).filter(([, a]) => !isIdentPts(a))) as CurvePts;
          setObj("curve", Object.keys(keep).length ? { lo: 0, mid: 0, hi: 0, pts: keep } : null, key);
        }} />;
      }
      case "lut": return <LutPicker value={fin.lut} onChange={(l, key) => setObj("lut", l, key)} thumb={lutThumb} />;
      case "levels": {
        const l = fin.levels ?? FX_DEFAULTS.levels;
        const setL = (p: Partial<FxLevels>, key?: string) => { const n = { ...l, ...p }; setObj("levels", isIdentLevels(n) ? null : n, key); };
        const hmax = hist?.length ? Math.max(...hist) : 0;
        return <>
          <svg viewBox="0 0 256 60" preserveAspectRatio="none" className="h-14 w-full rounded border border-slate-200 bg-slate-50">
            {hist && hmax > 0 && hist.map((v, i) => <rect key={i} x={i * 4} y={60 - (v / hmax) * 56} width="3.5" height={(v / hmax) * 56} fill="#cbd5e1" />)}
            <line x1={l.inBlack} y1="0" x2={l.inBlack} y2="60" stroke="#0f172a" strokeWidth="1.5" />
            <line x1={l.inBlack + (l.inWhite - l.inBlack) * Math.pow(0.5, l.gamma)} y1="0" x2={l.inBlack + (l.inWhite - l.inBlack) * Math.pow(0.5, l.gamma)} y2="60" stroke="#94a3b8" strokeDasharray="3 2" />
            <line x1={l.inWhite} y1="0" x2={l.inWhite} y2="60" stroke="#64748b" strokeWidth="1.5" />
          </svg>
          {!hist && <p className="text-[11px] text-slate-400">{t("ไม่มีกราฟแสงของรูปนี้ (ข้อความ/รูปที่อ่านพิกเซลไม่ได้) — ยังปรับได้ตามปกติ", "No histogram for this piece — you can still adjust")}</p>}
          <RangeInput label={t("จุดดำ", "Black point")} value={l.inBlack} defaultValue={(prev.levels ?? FX_DEFAULTS.levels).inBlack} min={0} max={250} onChange={(v) => setL({ inBlack: Math.min(v, l.inWhite - 4) }, "fx-lvb")} />
          <RangeInput label={t("จุดกลาง", "Midtones")} value={l.gamma} defaultValue={(prev.levels ?? FX_DEFAULTS.levels).gamma} min={0.1} max={3} step={0.05} onChange={(v) => setL({ gamma: v }, "fx-lvg")} />
          <RangeInput label={t("จุดขาว", "White point")} value={l.inWhite} defaultValue={(prev.levels ?? FX_DEFAULTS.levels).inWhite} min={5} max={255} onChange={(v) => setL({ inWhite: Math.max(v, l.inBlack + 4) }, "fx-lvw")} />
          <RangeInput label={t("ดำสุดที่ออก", "Output black")} value={l.outBlack} defaultValue={(prev.levels ?? FX_DEFAULTS.levels).outBlack} min={0} max={255} onChange={(v) => setL({ outBlack: v }, "fx-lvob")} />
          <RangeInput label={t("ขาวสุดที่ออก", "Output white")} value={l.outWhite} defaultValue={(prev.levels ?? FX_DEFAULTS.levels).outWhite} min={0} max={255} onChange={(v) => setL({ outWhite: v }, "fx-lvow")} />
          <button type="button" disabled={!hist} onClick={() => hist && setL(autoLevels(hist))} title={t("หาจุดดำ/ขาวจากกราฟแสงให้เอง", "Find black/white points from the histogram")}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:border-violet-300 disabled:opacity-40">
            <Icon value="i:wand" /> {t("อัตโนมัติ", "Auto")}</button>
        </>;
      }
      case "temp": return <>
        <RangeInput label={t("เย็น ↔ อุ่น", "Cool ↔ Warm")} track={TRACK.temp} value={fin.temp ?? 0} defaultValue={prev.temp ?? 0} min={-100} max={100} onChange={(v) => setNum("temp", v, "fx-temp")} />
        <RangeInput label={t("เขียว ↔ ม่วง", "Green ↔ Magenta")} track={TRACK.tint} value={fin.tint ?? 0} defaultValue={prev.tint ?? 0} min={-100} max={100} onChange={(v) => setNum("tint", v, "fx-tint")} />
        {canPick && <button type="button" onClick={() => void pickWhite(c)} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:border-violet-300">
          <Icon value="i:color-picker" /> {t("ดูดสีจุดที่ควรเป็นสีขาว", "Pick a spot that should be white")}</button>}
      </>;
      case "sharp": { const s = fin.sharp; return <>
        {onOff("sharp", ["เพิ่มความคม", "Sharpen"])}
        {s && <><RangeInput label={t("ความแรง", "Amount")} unit="%" value={s.amount} defaultValue={prev.sharp?.amount ?? FX_DEFAULTS.sharp.amount} min={0} max={100} onChange={(v) => setObj("sharp", { ...s, amount: v }, "fx-spa")} />
          <RangeInput label={t("รัศมี", "Radius")} unit={t("มม.", "mm")} value={s.radius} defaultValue={prev.sharp?.radius ?? FX_DEFAULTS.sharp.radius} min={FX_RANGE.sharpRadius[0]} max={FX_RANGE.sharpRadius[1]} step={0.1} onChange={(v) => setObj("sharp", { ...s, radius: v }, "fx-spr")} />
          <p className="text-[11px] text-slate-500">{t("รัศมีเล็ก = เส้นคมละเอียด · ใหญ่ = ภาพดูชัดขึ้นทั้งภาพ", "Small radius = fine detail · large = punchier overall")}</p></>}
      </>; }
      case "grain": { const g = fin.grain; return <>
        {onOff("grain", ["เกรนฟิล์ม", "Film grain"])}
        {g && <><RangeInput label={t("ความแรง", "Amount")} unit="%" value={g.amount} defaultValue={prev.grain?.amount ?? FX_DEFAULTS.grain.amount} min={0} max={100} onChange={(v) => setObj("grain", { ...g, amount: v }, "fx-gna")} />
          <RangeInput label={t("ขนาดเม็ด", "Size")} value={g.size} defaultValue={prev.grain?.size ?? FX_DEFAULTS.grain.size} min={FX_RANGE.grainSize[0]} max={FX_RANGE.grainSize[1]} step={0.1} onChange={(v) => setObj("grain", { ...g, size: v }, "fx-gns")} />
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
          <RangeInput label={t("ความแรง", "Amount")} unit="%" value={v.amount} defaultValue={prev.vignette?.amount ?? FX_DEFAULTS.vignette.amount} min={0} max={100} onChange={(x) => setObj("vignette", { ...v, amount: x }, "fx-vga")} />
          <RangeInput label={t("ขนาด", "Size")} value={v.size} defaultValue={prev.vignette?.size ?? FX_DEFAULTS.vignette.size} min={0} max={100} onChange={(x) => setObj("vignette", { ...v, size: x }, "fx-vgs")} />
          <RangeInput label={t("ความนุ่ม", "Softness")} value={v.soft} defaultValue={prev.vignette?.soft ?? FX_DEFAULTS.vignette.soft} min={0} max={100} onChange={(x) => setObj("vignette", { ...v, soft: x }, "fx-vgf")} />
          <p className="text-[11px] text-slate-500">{t("เลือกสีขาว = ขอบสว่าง (ลุคฝัน ๆ)", "Pick white for a bright, dreamy edge")}</p></>}
      </>; }
      case "overlay": { const o = fin.overlay; return <>
        {onOff("overlay", ["ทับสี", "Color overlay"])}
        {o && <>{colorRow(["สี", "Color"], o.color, (color) => setObj("overlay", { ...o, color }))}
          <RangeInput label={t("ความเข้ม", "Amount")} unit="%" value={o.amount} defaultValue={prev.overlay?.amount ?? FX_DEFAULTS.overlay.amount} min={0} max={100} onChange={(v) => setObj("overlay", { ...o, amount: v }, "fx-ov")} />
          {blendSelect(o.blend, (blend) => setObj("overlay", { ...o, blend }))}</>}
      </>; }
      case "gradient": { const g = fin.gradient; return <>
        {onOff("gradient", ["ทับไล่สี", "Gradient overlay"])}
        {g && <>{colorRow(["จากสี", "From"], g.from, (from) => setObj("gradient", { ...g, from }))}
          {colorRow(["ไปสี", "To"], g.to, (to) => setObj("gradient", { ...g, to }))}
          <RangeInput label={t("มุม", "Angle")} unit="°" value={g.angle} defaultValue={prev.gradient?.angle ?? FX_DEFAULTS.gradient.angle} min={0} max={360} step={5} onChange={(v) => setObj("gradient", { ...g, angle: v }, "fx-gra")} />
          <RangeInput label={t("ความเข้ม", "Amount")} unit="%" value={g.amount} defaultValue={prev.gradient?.amount ?? FX_DEFAULTS.gradient.amount} min={0} max={100} onChange={(v) => setObj("gradient", { ...g, amount: v }, "fx-gam")} />
          {blendSelect(g.blend, (blend) => setObj("gradient", { ...g, blend }))}</>}
      </>; }
      case "stroke": { const s = fin.stroke; return <>
        {onOff("stroke", ["เส้นขอบ", "Stroke"])}
        {s && <>
          <div className="flex items-center gap-1 text-[12px]"><span className="w-14 text-slate-500">{t("ตำแหน่ง", "Position")}</span>
            {([["in", "ด้านใน", "Inside"], ["center", "กึ่งกลาง", "Center"], ["out", "ด้านนอก", "Outside"]] as const).map(([pos, th, en]) => (
              <button key={pos} type="button" onClick={() => { const { pos: _p, ...rest } = s; void _p; setObj("stroke", pos === "out" ? rest : { ...rest, pos }); }}
                className={`inline-flex h-6 items-center rounded-md border px-1.5 text-[11px] ${(s.pos ?? "out") === pos ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600"}`}>{t(th, en)}</button>
            ))}</div>
          <div className="flex items-center gap-1 text-[12px]"><span className="w-14 text-slate-500">{t("สีเส้น", "Fill")}</span>
            {([[false, "สีเดียว", "Solid"], [true, "ไล่สี", "Gradient"]] as const).map(([g, th, en]) => (
              <button key={th} type="button" onClick={() => { const { fill: _f, ...rest } = s; void _f; setObj("stroke", g ? { ...rest, fill: s.fill ?? { to: "#ec4899", angle: 135 } } : rest); }}
                className={`inline-flex h-6 items-center rounded-md border px-1.5 text-[11px] ${!!s.fill === g ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600"}`}>{t(th, en)}</button>
            ))}</div>
          {colorRow(s.fill ? ["จากสี", "From"] : ["สี", "Color"], s.color, (color) => setObj("stroke", { ...s, color }))}
          {s.fill && <>{colorRow(["ไปสี", "To"], s.fill.to, (to) => setObj("stroke", { ...s, fill: { ...s.fill!, to } }))}
            <RangeInput label={t("มุม", "Angle")} unit="°" value={s.fill.angle} defaultValue={135} min={0} max={360} step={5} onChange={(v) => setObj("stroke", { ...s, fill: { ...s.fill!, angle: v } }, "fx-sta")} /></>}
          <RangeInput label={t("ความหนา", "Size")} unit={t("มม.", "mm")} value={s.size} defaultValue={prev.stroke?.size ?? FX_DEFAULTS.stroke.size} min={0} max={FX_RANGE.stroke[1]} step={0.1} onChange={(v) => setObj("stroke", { ...s, size: v }, "fx-st")} />
          <RangeInput label={t("ความทึบเส้น", "Stroke opacity")} unit="%" value={s.opacity ?? 100} defaultValue={prev.stroke?.opacity ?? 100} min={0} max={100} onChange={(v) => { const { opacity: _o, ...rest } = s; void _o; setObj("stroke", (v >= 100 ? rest : { ...rest, opacity: v }) as FxStroke, "fx-sto"); }} /></>}
      </>; }
      case "shadow": { const s = fin.shadow; return <>
        {onOff("shadow", ["เงาตกกระทบ", "Drop shadow"])}
        {s && <>{colorRow(["สี", "Color"], s.color, (color) => setObj("shadow", { ...s, color }))}
          <RangeInput label={t("ความเข้ม", "Amount")} unit="%" value={s.amount} defaultValue={prev.shadow?.amount ?? FX_DEFAULTS.shadow.amount} min={0} max={100} onChange={(v) => setObj("shadow", { ...s, amount: v }, "fx-sha")} />
          <RangeInput label={t("เลื่อนแนวนอน", "Offset X")} unit={t("มม.", "mm")} value={s.x} defaultValue={prev.shadow?.x ?? FX_DEFAULTS.shadow.x} min={FX_RANGE.offset[0]} max={FX_RANGE.offset[1]} step={0.1} onChange={(v) => setObj("shadow", { ...s, x: v }, "fx-shx")} />
          <RangeInput label={t("เลื่อนแนวตั้ง", "Offset Y")} unit={t("มม.", "mm")} value={s.y} defaultValue={prev.shadow?.y ?? FX_DEFAULTS.shadow.y} min={FX_RANGE.offset[0]} max={FX_RANGE.offset[1]} step={0.1} onChange={(v) => setObj("shadow", { ...s, y: v }, "fx-shy")} />
          <RangeInput label={t("ความฟุ้ง", "Softness")} unit={t("มม.", "mm")} value={s.blur} defaultValue={prev.shadow?.blur ?? FX_DEFAULTS.shadow.blur} min={0} max={FX_RANGE.shadowBlur[1]} step={0.1} onChange={(v) => setObj("shadow", { ...s, blur: v }, "fx-shb")} /></>}
      </>; }
      case "glow": { const g = fin.glow; return <>
        {onOff("glow", ["เรืองแสงรอบนอก", "Outer glow"])}
        {g && <>{colorRow(["สี", "Color"], g.color, (color) => setObj("glow", { ...g, color }))}
          <RangeInput label={t("ความเข้ม", "Amount")} unit="%" value={g.amount} defaultValue={prev.glow?.amount ?? FX_DEFAULTS.glow.amount} min={0} max={100} onChange={(v) => setObj("glow", { ...g, amount: v }, "fx-gla")} />
          <RangeInput label={t("ขนาด", "Size")} unit={t("มม.", "mm")} value={g.size} defaultValue={prev.glow?.size ?? FX_DEFAULTS.glow.size} min={0} max={FX_RANGE.glow[1]} step={0.1} onChange={(v) => setObj("glow", { ...g, size: v }, "fx-gls")} /></>}
      </>; }
      case "blur": return <RangeInput label={t("เบลอ", "Blur")} unit={t("มม.", "mm")} value={fin.blur ?? 0} defaultValue={prev.blur ?? 0} min={0} max={FX_RANGE.blur[1]} step={0.05} onChange={(v) => setNum("blur", v, "fx-blur")} />;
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

  const kindItem = (kind: FxPieceKind) => advItems.find((x) => x.key === kind)!;
  const pieceLabel = (pc: FxPiece) => {
    if (pc.name) return pc.name;
    const it = kindItem(pc.kind);
    const st = pc.kind === "stroke" ? pc.fx.stroke : null;
    const posTh = { out: tr("ด้านนอก", "Outside"), in: tr("ด้านใน", "Inside"), center: tr("กึ่งกลาง", "Centre") } as const, posEn = { out: "outside", in: "inside", center: "center" } as const;
    return st ? `${t(it.th, it.en)} · ${t(posTh[st.pos ?? "out"], posEn[st.pos ?? "out"])} ${st.size} ${t("มม.", "mm")}` : t(it.th, it.en);
  };
  const renamePiece = async (pc: FxPiece) => {
    const name = await askText({ title: t("ตั้งชื่อชิ้นปรับ", "Name this layer"), rows: 1, initial: pc.name ?? pieceLabel(pc) });
    if (name !== null) patchPiece(pc.id, { name: name.trim() ? name.trim().slice(0, 60) : undefined });
  };
  const layers = (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] font-medium text-slate-400">{pieces.length ? t("ชั้นแต่ง · บนสุด = ทำทีหลัง · ลาก ⠿ เรียง", "Layers · top = applied last · drag ⠿ to reorder") : t("ชั้นแต่ง", "Layers")}</span>
        <button type="button" onClick={() => setAdding(!adding)} className={`inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-[11px] ${adding ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`}>
          <Icon value="i:plus" /> {t("เพิ่มชิ้นปรับ", "Add layer")}</button>
      </div>
      {adding && <div className="grid grid-cols-5 gap-1 rounded-md border border-dashed border-violet-300 bg-violet-50/40 p-1">
        {PIECE_KINDS.map((kind) => { const it = kindItem(kind); return (
          <button key={kind} type="button" onClick={() => addPiece(kind)} title={t(it.th, it.en)} className="flex flex-col items-center gap-0.5 rounded px-0.5 py-1 text-[10px] text-slate-600 hover:bg-white">
            <Icon value={it.icon} className="text-base" /><span className="w-full truncate text-center">{t(it.th, it.en)}</span></button>
        ); })}
      </div>}
      {display.map((pc, i) => { const it = kindItem(pc.kind); const on = piece?.id === pc.id; return (
        <div key={pc.id} {...rowProps(i)} onClick={() => { setSelPiece(pc.id); setOpen(pc.kind); setAdding(false); }}
          className={`${rowCls(i)} flex cursor-pointer items-center gap-1 rounded-md border px-1 py-0.5 text-[11px] ${on ? "border-violet-500 bg-violet-50" : "border-slate-200 bg-white"} ${pc.hidden ? "opacity-50" : ""}`}>
          <DragHandle {...handleProps(i)} title={t("ลากเพื่อเรียง · แตะ = เมนู", "Drag to reorder · tap for menu")} />
          <button type="button" onClick={(e) => { e.stopPropagation(); patchPiece(pc.id, { hidden: pc.hidden ? undefined : true }); }} title={pc.hidden ? t("แสดง", "Show") : t("ซ่อน", "Hide")} className="p-0.5 text-slate-500 hover:text-violet-700"><Icon value={pc.hidden ? "i:eye-off" : "i:eye"} /></button>
          <Icon value={it.icon} className="text-violet-600" />
          <span className="min-w-0 flex-1 truncate" onDoubleClick={(e) => { e.stopPropagation(); void renamePiece(pc); }} title={t("ดับเบิลคลิกเพื่อตั้งชื่อ", "Double-click to rename")}>{pieceLabel(pc)}</span>
          {pc.opacity !== undefined && <span className="text-[10px] text-slate-400">{pc.opacity}%</span>}
          {pieceMask && <MaskThumb pc={pc} thumb={pieceMask.thumb} onClick={(e) => {
            e.stopPropagation();
            if (e.shiftKey && pc.mask) patchPiece(pc.id, { mask: { ...pc.mask, off: pc.mask.off ? undefined : true } });
            else pieceMask.onEdit(pc);
          }} />}
          <button type="button" onClick={(e) => { e.stopPropagation(); removePiece(pc); }} title={t("ลบ (ย้อนได้)", "Delete (undoable)")} className="p-0.5 text-slate-400 hover:text-rose-600"><Icon value="i:trash" /></button>
        </div>
      ); })}
      {pieces.length > 0 && <button type="button" onClick={() => setSelPiece(null)}
        className={`flex w-full items-center gap-1 rounded-md border px-1 py-0.5 text-left text-[11px] ${!piece ? "border-violet-500 bg-violet-50" : "border-slate-200 bg-white"}`}>
        <span className="p-0.5 text-slate-400"><Icon value="i:lock" /></span>
        <Icon value="i:stack-2" className="text-violet-600" />
        <span className="min-w-0 flex-1 truncate">{t("ชั้นหลัก (ชุดสำเร็จรูป + ไอคอนด้านล่าง)", "Base (preset + icons below)")}</span>
      </button>}
    </div>
  );
  const pieceBox = piece && (
    <div className="space-y-2 rounded-lg border border-violet-300 bg-violet-50/60 p-2">
      <div className="flex items-center gap-1 text-[12px] font-medium text-violet-800"><Icon value={kindItem(piece.kind).icon} /><span className="min-w-0 flex-1 truncate">{pieceLabel(piece)}</span>
        <button type="button" onClick={() => setSelPiece(null)} className="text-[11px] font-normal text-slate-500 hover:text-violet-700">{t("กลับชั้นหลัก", "Back to base")}</button></div>
      {boxHead(t("ค่าของชิ้นนี้", "This layer"))}
      {box(piece.kind, pieceCtx(piece))}
      <RangeInput label={t("ความทึบชิ้นนี้", "Layer opacity")} unit="%" value={piece.opacity ?? 100} defaultValue={snapFor(`p:${piece.id}`)?.pc?.opacity ?? 100} min={0} max={100} onChange={(v) => patchPiece(piece.id, { opacity: v >= 100 ? undefined : v }, "fx-pco")} />
      {pieceMask && <div className="space-y-1">
        <div className="text-[10px] font-medium text-slate-500">{t("มาสก์ · ขาว = โดนปรับ · ดำ = ไม่โดน", "Mask · white = adjusted · black = not")}</div>
        <div className="flex flex-wrap items-center gap-1">
          <MaskThumb pc={piece} thumb={pieceMask.thumb} big onClick={() => pieceMask.onEdit(piece)} />
          <button type="button" onClick={() => pieceMask.onEdit(piece)} className="inline-flex h-7 items-center gap-1 rounded-md bg-violet-600 px-2 text-[12px] font-medium text-white hover:bg-violet-700">
            <Icon value="i:mask" /> {piece.mask ? t("แก้มาสก์", "Edit mask") : t("เพิ่มมาสก์", "Add mask")}</button>
          {piece.mask && <>
            <button type="button" onClick={() => patchPiece(piece.id, { mask: { ...piece.mask!, invert: piece.mask!.invert ? undefined : true } })} title={t("สลับส่วนที่โดน/ไม่โดน", "Swap adjusted / not adjusted")}
              className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[12px] ${piece.mask.invert ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-700"}`}><Icon value="i:contrast-2" /> {t("กลับด้าน", "Invert")}</button>
            <button type="button" onClick={() => patchPiece(piece.id, { mask: { ...piece.mask!, off: piece.mask!.off ? undefined : true } })} title={t("Shift+คลิกรูปย่อในแถวชั้นก็ได้", "Or Shift+click the thumbnail in the layer row")}
              className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[12px] ${piece.mask.off ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 bg-white text-slate-700"}`}><Icon value={piece.mask.off ? "i:eye-off" : "i:eye"} /> {piece.mask.off ? t("ปิดมาสก์อยู่", "Mask off") : t("ปิดมาสก์ชั่วคราว", "Turn mask off")}</button>
            <button type="button" onClick={() => { const prev = value; patchPiece(piece.id, { mask: undefined }); toast.undo(t("ลบมาสก์แล้ว", "Mask removed"), () => onChange(prev), { label: t("ย้อนกลับ", "Undo") }); }}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-600 hover:text-rose-600"><Icon value="i:trash" /> {t("ลบมาสก์", "Remove mask")}</button>
          </>}
        </div>
      </div>}
    </div>
  );
  const usedKinds = new Set(pieces.map((x) => x.kind as AdvKey));
  const adv = (
    <div className="space-y-2">
      {layers}
      {ADV_GROUPS.map((gp) => { const items = advItems.filter((x) => x.grp === gp.key && !x.hide); return items.length ? <div key={gp.key} className="space-y-1">
      <div className="text-[10px] font-medium text-slate-400">{t(gp.th, gp.en)}</div>
      <div className="grid grid-cols-5 gap-1">
        {items.map((x) => (
          <button key={x.key} type="button" onClick={() => { setSelPiece(null); setOpen(open === x.key && !piece ? null : x.key); }} title={t(x.th, x.en)}
            className={`relative flex flex-col items-center gap-0.5 rounded-md border px-0.5 py-1 text-[10px] leading-tight ${open === x.key && !piece ? "border-violet-500 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`}>
            <Icon value={x.icon} className="text-base" />
            <span className="w-full truncate text-center">{t(x.th, x.en)}</span>
            {(x.on || usedKinds.has(x.key)) && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-violet-600" />}
          </button>
        ))}
      </div></div> : null; })}
      {pieceBox}
      {!piece && open && <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/40 p-2">{boxHead((() => { const it = advItems.find((x) => x.key === open); return it ? t(it.th, it.en) : null; })())}{box(open)}
        {(PIECE_KINDS as readonly string[]).includes(open) && <button type="button" onClick={() => addPiece(open as FxPieceKind)}
          className="inline-flex h-7 w-full items-center justify-center gap-1 rounded-md border border-dashed border-violet-300 bg-white text-[12px] text-violet-700 hover:bg-violet-50">
          <Icon value="i:plus" /> {t("เพิ่มอีกชิ้น (ซ้อนบนชั้นหลัก)", "Add another (stacked on top)")}</button>}
      </div>}
      {!piece && !open && <p className="text-[11px] text-slate-400">{t("กดไอคอนเพื่อเปิดตัวปรับ · จุดม่วง = ใช้อยู่", "Tap an icon to open its controls · purple dot = in use")}</p>}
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
      {menu.element}
    </div>
  );
}

/** รูปย่อมาสก์ของชิ้นปรับ (ขาว = โดนปรับ) · ยังไม่มีมาสก์ = กรอบเส้นประ · ปิดอยู่ = กากบาทแดง (แบบ Photoshop) */
function MaskThumb({ pc, thumb, onClick, big }: { pc: FxPiece; thumb: (src: string) => string | null; onClick: (e: ReactMouseEvent) => void; big?: boolean }) {
  const t = useT();
  const m = pc.mask;
  const url = m ? thumb(m.src) : null;
  const size = big ? "h-9 w-9" : "h-5 w-5";
  return (
    <button type="button" onClick={onClick}
      title={m ? t("คลิก = แก้มาสก์ · Shift+คลิก = ปิด/เปิดมาสก์", "Click = edit mask · Shift+click = turn mask off/on") : t("เพิ่มมาสก์ (ปรับแค่บางส่วน)", "Add a mask (adjust only part)")}
      className={`relative flex flex-none items-center justify-center overflow-hidden rounded-sm border ${size} ${m ? (m.off ? "border-rose-400" : "border-slate-300") : "border-dashed border-slate-300 bg-white text-slate-400 hover:text-violet-700"} ${m ? (m.invert ? "bg-white" : "bg-slate-800") : ""}`}>
      {m ? (url ? <img src={url} alt="" className="h-full w-full object-fill" style={m.invert ? { filter: "brightness(0)" } : undefined} /> : <Icon value="i:mask" className="text-slate-400" />) : <Icon value="i:mask" />}
      {m?.off && <span className="absolute inset-0 flex items-center justify-center bg-white/40 text-rose-600"><Icon value="i:x" /></span>}
    </button>
  );
}
