"use client";
/**
 * ✋ SculptPanel — แท็บ "ดัดทรง" ในป๊อปโมเดล 3D ของแบบตัด (2026-12-22 · เจ้าของเลือกแบบ A + ข้อ 1–5)
 *   ดึงตรงไหนค้างตรงนั้น · เกลี่ยเรียบ · ย้ายทั้งชิ้น · สองข้างพร้อมกัน · ย้อน/ทำซ้ำทีละครั้ง · ดัดได้ทั้งตอนปิดและตอนเปิด
 *   เริ่มจากทรงที่ใช้อยู่ (ทรงทิ้งตัว/ทรงที่ดัดไว้ ถ้าเปิดใช้) · "ใช้ทรงนี้" = เก็บที่ model.drape ที่เดียวกับแท็บทิ้งตัว → กระดานวาง/หน้าลูกค้าเห็นเอง
 *   งานที่ยังไม่กดใช้ค้างใน stash (สลับแท็บ/ปิดป๊อปแล้วกลับมาทำต่อได้) · สูตรอยู่ lib/bag-sculpt · คู่มือ docs/fabric-lay.md
 */
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { LoadingState } from "@/components/state-views";
import { RangeInput } from "@/components/range-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { useToast } from "@/components/toast";
import { DRAPE_DEFAULT, type Vec3 } from "@/lib/bag-drape";
import { createSculpt, type Sculpt } from "@/lib/bag-sculpt";
import type { LayGroup, LayPiece } from "@/lib/fabric-lay";
import { packModel, shapeFile, type Lay3d, type ShapeMesh } from "@/lib/fabric-lay-3d";
import { shortcutKey } from "@/lib/shortcut-key";
import { Bag3DView, type Bag3dLive, type Bag3dPart } from "./bag-3d";
import { bagParts, defaultMeshLook, loadShapes } from "./bag3d-build";

/** งานดัดที่ค้างอยู่ของแต่ละโมเดล (คีย์ = ไฟล์ทรงเดิม) · src = ทรงที่เริ่มดัด */
type Work = { s: Sculpt; shapes: ShapeMesh[]; src: string; dirty: boolean };
export type SculptStash = MutableRefObject<Map<string, Work>>;
type Tool = "view" | "pull" | "smooth" | "move";
type Props = { pieces: LayPiece[]; groups: LayGroup[]; ro: boolean; stash: SculptStash; upload: (blob: Blob, name: string) => Promise<string> };

export function SculptPanel({ root, start, onRoot, ...rest }: Props & { root: Lay3d; /** เปิดจากช่องไหน */ start: "closed" | "open"; onRoot: (m: Lay3d, msg: string) => void }) {
  const t = useT();
  const [which, setWhich] = useState(start);
  const isOpen = which === "open" && !!root.open, model = isOpen ? root.open! : root;
  const seg = (on: boolean) => `min-h-[36px] rounded-md px-3 text-xs md:min-h-[32px] ${on ? "bg-white font-medium text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`;
  const pose = root.open ? (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5" role="group" aria-label={t("ท่าของกระเป๋า", "Bag pose")}>
      <button type="button" onClick={() => setWhich("closed")} aria-pressed={!isOpen} className={seg(!isOpen)}>{t("ตอนปิด", "Closed")}</button>
      <button type="button" onClick={() => setWhich("open")} aria-pressed={isOpen} className={seg(isOpen)}>{t("ตอนเปิด", "Open")}</button>
    </div>
  ) : null;
  return <Body key={model.file} {...rest} model={model} pose={pose} onChange={(m, msg) => onRoot(isOpen ? { ...root, open: m } : { ...m, ...(root.open ? { open: root.open } : {}) }, msg)} />;
}

function Body({ model, pieces, groups, ro, upload, stash, pose, onChange }: Props & { model: Lay3d; pose: React.ReactNode; onChange: (m: Lay3d, msg: string) => void }) {
  const t = useT();
  const toast = useToast();
  const [work, setWork] = useState<Work | null | "err">(null);
  const [parts, setParts] = useState<Bag3dPart[] | null>(null);
  const [tool, setTool] = useState<Tool>(ro ? "view" : "pull");
  const [size, setSize] = useState(6);
  const [power, setPower] = useState(100);
  const [mirror, setMirror] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, bump] = useState(0);
  const redraw = useRef(false);
  const hold = useRef<{ tool: Tool; from: Vec3; at: Vec3 } | null>(null);
  const src = shapeFile(model);

  useEffect(() => {
    const kept = stash.current.get(model.file);
    if (kept && kept.src === src) { setWork(kept); return undefined; }
    let ok = true;
    void Promise.all([loadShapes(model.file), src === model.file ? null : loadShapes(src).catch(() => null)]).then(([shapes, from]) => {
      if (!ok) return;
      const w: Work = { s: createSculpt(shapes, (from ?? shapes).map((x) => x.pos), (i) => model.meshes[i]?.piece === "none"), shapes, src, dirty: false };
      stash.current.set(model.file, w); setWork(w);
    }).catch(() => ok && setWork("err"));
    return () => { ok = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.file, src]);

  // ภาพ: ใช้สีเดียวกับแท็บทิ้งตัว · ตำแหน่งชี้ไปที่ค่าที่กำลังดัด
  const look = JSON.stringify([model.meshes, pieces.map((x) => [x.id, x.fill]), groups]);
  useEffect(() => {
    if (!work || work === "err") return undefined;
    let ok = true;
    const tint = ["#c9b79c", "#b9a58a", "#d6c7ae", "#a8957a"];
    void bagParts({ ...model, drape: undefined }, pieces, (x) => ({ color: x.fill?.kind === "plain" ? x.fill.color : tint[Math.max(0, pieces.findIndex((y) => y.id === x.id)) % tint.length] }), "#71717a", null,
      { meshLook: (f) => (f.kind === "fabric" ? { color: tint[1] } : defaultMeshLook(f, groups)) })
      .then((r) => ok && setParts(r.parts.map((x) => ({ ...x, pos: work.s.pos[Number(x.key.slice(1))] ?? x.pos }))), () => ok && setWork("err"));
    return () => { ok = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [work, look]);

  const w = work && work !== "err" ? work : null, s = w?.s;
  const changed = () => { if (w) w.dirty = true; redraw.current = true; bump((x) => x + 1); };
  const undo = () => { if (s?.undo()) changed(); };
  const redo = () => { if (s?.redo()) changed(); };
  const reset = () => { if (s?.reset()) changed(); };
  const keys = useRef({ undo, redo }); keys.current = { undo, redo };
  // Ctrl+Z ของแท็บนี้มาก่อนของหน้าแบบตัดที่อยู่ข้างหลัง
  useEffect(() => {
    if (ro) return undefined;
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (!(e.ctrlKey || e.metaKey) || (el && (el.isContentEditable || el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && (el as HTMLInputElement).type !== "range")))) return;
      const k = shortcutKey(e); if (k !== "z" && k !== "y") return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (k === "y" || e.shiftKey) keys.current.redo(); else keys.current.undo();
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [ro]);
  // ออกจากแท็บทั้งที่ยังไม่กดใช้ = บอกว่าไม่หาย
  const leave = useRef(() => undefined as void);
  leave.current = () => { if (stash.current.get(model.file)?.dirty) toast.info(t("ทรงที่ดัดยังไม่ได้กดใช้ · กลับมาที่แท็บดัดทรงเพื่อทำต่อได้", "Your shaping isn't applied yet · come back to the Shape tab to continue")); };
  useEffect(() => () => leave.current(), []);

  const brush = { r: size, strength: power / 100, mirror };
  const live: Bag3dLive = {
    tool: tool === "view" ? "view" : "grab",
    surface: tool === "smooth",
    brush: tool === "pull" || tool === "smooth" ? size : 0,
    tick: () => {
      const h = hold.current;
      if (s && h?.tool === "smooth") { s.smooth(h.at, brush); redraw.current = true; }   // ถูค้าง = เรียบขึ้นเรื่อย ๆ
      if (!redraw.current) return false;
      redraw.current = false; return true;
    },
    marks: () => [], groundY: () => null, onPin: () => undefined,
    onGrab: (at, key) => {
      if (!s || ro) return false;
      if (tool === "pull") s.grabPull(at, brush); else if (tool === "move") s.grabMove(Number(key.slice(1))); else s.startSmooth();
      hold.current = { tool, from: at, at }; return true;
    },
    onMove: (at) => {
      const h = hold.current; if (!h || !s) return;
      h.at = at;
      if (h.tool !== "smooth") { s.drag([at[0] - h.from[0], at[1] - h.from[1], at[2] - h.from[2]]); redraw.current = true; }
    },
    onDrop: () => { hold.current = null; if (s?.end()) changed(); },
  };

  const save = async () => {
    if (!w || busy) return;
    if (w.s.isOriginal()) {   // ดัดกลับจนเหมือนเดิม = เลิกใช้ทรงที่เก็บไว้
      const { drape: _d, ...rest } = model; void _d;
      w.dirty = false; w.src = model.file; onChange(rest, t("กลับไปใช้ทรงเดิมจากไฟล์แล้ว · กดบันทึกแบบตัดเพื่อเก็บ", "Back to the original shape · save the pattern to keep it")); bump((x) => x + 1);
      return;
    }
    setBusy(true);
    try {
      const json = JSON.stringify(packModel(w.shapes.map((x, i) => ({ ...x, pos: w.s.pos[i] })), 1));
      const file = await upload(new Blob([json], { type: "application/json" }), "model3d-shape.json");
      w.dirty = false; w.src = file;
      onChange({ ...model, drape: { file, on: true, hand: true, params: model.drape?.params ?? DRAPE_DEFAULT, at: new Date().toISOString() } }, t("ใช้ทรงที่ดัดแล้ว · กดบันทึกแบบตัดเพื่อเก็บ", "Your shape is applied · save the pattern to keep it"));
    } catch { toast.error(t("บันทึกทรงไม่สำเร็จ กรุณาลองใหม่", "Couldn't save the shape — please try again")); }
    finally { setBusy(false); }
  };
  const dropSaved = () => { const { drape: _d, ...rest } = model; void _d; onChange(rest, t("ลบทรงที่บันทึกแล้ว (กลับไปใช้ทรงเดิม)", "Saved shape deleted (original shape again)")); };

  const chip = (on: boolean) => `inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-3 text-xs disabled:opacity-40 md:min-h-[32px] ${on ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;
  const tools: { k: Tool; icon: string; label: string; hint: string }[] = useMemo(() => [
    { k: "view", icon: "i:refresh", label: t("หมุนดู", "Rotate"), hint: t("ลาก = หมุนดูรอบกระเป๋า", "Drag to look around the bag") },
    { k: "pull", icon: "i:hand-stop", label: t("ดัดด้วยมือ", "Pull"), hint: t("กดบนกระเป๋าแล้วลาก = ดัด · ลากที่ว่าง = หมุนดู", "Press on the bag and drag to shape it · drag empty space to rotate") },
    { k: "smooth", icon: "i:wand", label: t("เกลี่ยเรียบ", "Smooth"), hint: t("ถูหรือกดค้างตรงที่ปูด/ยับ = ค่อย ๆ เรียบลง", "Rub or hold on a bump to flatten it") },
    { k: "move", icon: "i:arrows-move", label: t("ย้ายทั้งชิ้น", "Move piece"), hint: t("กดที่หู ฝา หรืออะไหล่แล้วลาก = ย้ายทั้งชิ้น ไม่บิดงอ", "Press on a handle, flap or part and drag to move it whole") },
  ], [t]);
  if (work === "err") return <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">{t("โหลดโมเดลไม่ได้ กรุณาลองใหม่", "Couldn't load the model — please try again")}</div>;
  if (!w || !s || !parts) return <div className="space-y-2">{pose}<LoadingState /></div>;
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {!ro && tools.map((x) => <button key={x.k} type="button" onClick={() => setTool(x.k)} aria-pressed={tool === x.k} className={chip(tool === x.k)}><Icon value={x.icon} /> {x.label}</button>)}
          <span className="flex-1" />
          {pose}
        </div>
        <Bag3DView parts={parts} height={360} live={live} />
        <div className="text-xs text-slate-500">{tools.find((x) => x.k === tool)?.hint}</div>
        {!ro && (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={undo} disabled={!s.canUndo()} title="Ctrl+Z" className={chip(false)}><Icon value="i:arrow-back-up" /> {t("ย้อน", "Undo")}</button>
            <button type="button" onClick={redo} disabled={!s.canRedo()} title="Ctrl+Y" className={chip(false)}><Icon value="i:arrow-forward-up" /> {t("ทำซ้ำ", "Redo")}</button>
            <button type="button" onClick={reset} title={t("กลับทรงจากไฟล์ CLO (กดย้อนได้)", "Back to the CLO file's shape (undo available)")} className={chip(false)}>{t("ทรงเดิม", "Original shape")}</button>
          </div>
        )}
      </div>
      <div className="min-w-0 space-y-3">
        {!ro && (tool === "pull" || tool === "smooth") && (
          <>
            <RangeInput label={<span className="text-xs text-slate-700">{t("ขนาดมือ", "Hand size")}</span>} ariaLabel={t("ขนาดมือ", "Hand size")} value={size} min={1} max={20} unit={t("ซม.", "cm")} defaultValue={6} onChange={setSize} />
            <RangeInput label={<span className="text-xs text-slate-700">{tool === "pull" ? t("แรงดัด", "Strength") : t("แรงเกลี่ย", "Smoothing")}</span>} ariaLabel={t("แรง", "Strength")} value={power} min={10} max={100} step={5} unit="%" defaultValue={100} onChange={setPower} />
            <div className="flex items-center gap-2 text-xs text-slate-700"><ToggleSwitch on={mirror} onChange={setMirror} label={t("ดัดสองข้างพร้อมกัน (ซ้าย–ขวา)", "Shape both sides together (left–right)")} /></div>
          </>
        )}
        <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
          {w.dirty && <p className="text-xs text-amber-700" role="status">{t("มีการดัดที่ยังไม่ได้กดใช้", "You have shaping that isn't applied yet")}</p>}
          {!ro && <button type="button" onClick={() => void save()} disabled={!w.dirty || busy} className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"><Icon value="i:device-floppy" /> {busy ? t("กำลังบันทึก…", "Saving…") : t("ใช้ทรงนี้", "Use this shape")}</button>}
          {model.drape && (
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <ToggleSwitch on={model.drape.on} disabled={ro || w.dirty} onChange={(v) => onChange({ ...model, drape: { ...model.drape!, on: v } }, v ? t("ใช้ทรงที่บันทึกแล้ว", "Using the saved shape") : t("กลับไปใช้ทรงเดิมแล้ว", "Using the original shape"))} label={t("ใช้ทรงที่บันทึก", "Use the saved shape")} />
              <span className="flex-1" />
              {!ro && <button type="button" onClick={dropSaved} disabled={w.dirty} aria-label={t("ลบทรงที่บันทึก", "Delete the saved shape")} title={t("ลบทรงที่บันทึก (ย้อนกลับได้)", "Delete the saved shape (undo available)")} className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"><Icon name="trash" /></button>}
            </div>
          )}
          <p className="text-xs text-slate-500">{t("กระดานวางผ้าและหน้าลูกค้าจะเห็นทรงนี้ · ทรงเดิมจาก CLO ยังอยู่ · ชิ้นตัดผ้าไม่เปลี่ยน", "The layout board and customer page show this shape · the CLO original is kept · cutting pieces don't change")}</p>
        </div>
      </div>
    </div>
  );
}
