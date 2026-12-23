"use client";
/**
 * 🪂 DrapePanel — แท็บ "ทิ้งตัว" ในป๊อปโมเดล 3D ของแบบตัด (2026-12-22 · เจ้าของเลือกแบบ B + ข้อ 1–5)
 *   ซ้าย = ภาพ 3D ขยับสด (Bag3DView live) · ขวา = วัสดุ + ความแข็งรายชิ้น (RangeInput) + ของข้างใน + วิธีวาง
 *   เครื่องมือ: หมุนดู · ปักหมุด (กดซ้ำ = เอาออก) · จับลากผ้า
 *   บันทึก = ไฟล์รูปทรงชุดใหม่เก็บที่ model.drape (ทรงเดิมไม่ถูกแตะ) → กระดานวาง/หน้าลูกค้าใช้ผ่าน bagParts · ปิดสวิตช์ = กลับทรงเดิม
 *   สูตรทั้งหมดอยู่ lib/bag-drape · คู่มือ docs/fabric-lay.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { LoadingState } from "@/components/state-views";
import { RangeInput } from "@/components/range-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { useToast } from "@/components/toast";
import { letterOf, type LayGroup, type LayPiece } from "@/lib/fabric-lay";
import { meshPiece, packModel, type Lay3d, type ShapeMesh } from "@/lib/fabric-lay-3d";
import { DRAPE_DEFAULT, DRAPE_MATS, MAX_PINS, buildDrape, createDrape, type Drape, type DrapeMesh, type DrapeParams, type Vec3 } from "@/lib/bag-drape";
import { Bag3DView, type Bag3dLive, type Bag3dPart } from "./bag-3d";
import { bagParts, defaultMeshLook, loadShapes } from "./bag3d-build";

export type StiffRow = { keys: string[]; label: string; hint?: string };
const pct = (v: number) => Math.round(v * 100);

/** แถวความแข็ง: 1 ผืนที่ขยับด้วยกัน = 1 แถว · ผืนที่ใช้ชิ้นแบบตัดเดียวกัน (เช่น ข้างซ้าย/ขวา) รวมแถว */
function rowsOf(m: DrapeMesh, keysOf: (mesh: number) => string[], nameOf: (key: string) => string): StiffRow[] {
  const rows: StiffRow[] = [];
  for (const b of m.bodies) {
    if (b.rigid) continue;
    const keys = [...new Set([b.mesh, ...b.riders].map((h) => keysOf(h)[0]))];
    const hit = rows.find((r) => r.keys.some((k) => keys.includes(k)));
    if (hit) hit.keys = [...new Set([...hit.keys, ...keys])]; else rows.push({ keys, label: "" });
  }
  for (const r of rows) {
    const real = r.keys.filter((k) => !/^m\d+$/.test(k));   // มีชิ้นแบบตัด = ใช้ชื่อชิ้น (ซับในที่ประกบไม่ต้องบอกชื่อ)
    r.label = (real.length ? real : r.keys.slice(0, 1)).map(nameOf).join(" + ");
  }
  return rows;
}

/** ชั้นในโมเดล → รหัสชิ้นที่ใช้ตั้งความแข็ง · ชั้นคู่ใช้ชิ้นเดียวกับชั้นที่จับแล้วในผืนเดียวกัน */
export function stiffKeys(mesh: DrapeMesh | null, meshes: Lay3d["meshes"], pieces: LayPiece[], i: number): string[] {
  const same = mesh ? meshes.map((_, k) => k).filter((k) => mesh.sheet[k] === mesh.sheet[i]) : [i];
  for (const k of same) { const q = meshes[k]; const pc = q ? meshPiece(q, pieces) : null; if (pc) return [pc.id]; }
  return [`m${mesh ? mesh.sheet[i] : i}`];
}
/** ภาพโทนผ้าอ่อนของโมเดล + ตำแหน่งสำเนา (outs) ให้ภาพขยับสด */
export async function softParts(model: Lay3d, pieces: LayPiece[], groups: LayGroup[], keep: Float32Array[]): Promise<{ parts: Bag3dPart[]; outs: Float32Array[] }> {
  const tint = ["#c9b79c", "#b9a58a", "#d6c7ae", "#a8957a"];
  const r = await bagParts(model, pieces, (x) => ({ color: x.fill?.kind === "plain" ? x.fill.color : tint[Math.max(0, pieces.findIndex((y) => y.id === x.id)) % tint.length] }), "#71717a", null,
    { meshLook: (f) => (f.kind === "fabric" ? { color: tint[1] } : defaultMeshLook(f, groups)) });
  const outs: Float32Array[] = [];
  const parts = r.parts.map((x) => { const i = Number(x.key.slice(1)), q = keep[i]?.length === x.pos.length ? keep[i] : Float32Array.from(x.pos); outs[i] = q; return { ...x, pos: q }; });
  return { parts, outs };
}
export const drapeChip = (on: boolean) => `inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-3 text-xs md:min-h-[32px] ${on ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;

/** วัสดุสำเร็จรูป + ความแข็งรายชิ้น (ใช้ร่วม: ทิ้งตัว · ปิดปากกระเป๋า) */
export function StiffControls({ mesh, meshes, pieces, stiff, per, onChange }: {
  mesh: DrapeMesh | null; meshes: Lay3d["meshes"]; pieces: LayPiece[]; stiff: number; per?: Record<string, number>; onChange: (v: { stiff?: number; per?: Record<string, number> }) => void;
}) {
  const t = useT();
  const rows = useMemo(() => (mesh ? rowsOf(mesh, (i) => stiffKeys(mesh, meshes, pieces, i), (k) => {
    const i = pieces.findIndex((x) => x.id === k);
    return i >= 0 ? `${letterOf(i)} · ${pieces[i].name}` : t(`ผ้า ${k.slice(1)}`, `Fabric ${k.slice(1)}`);
  }) : []), [mesh, meshes, pieces, t]);
  const valOf = (r: StiffRow) => { for (const k of r.keys) if (per?.[k] != null) return per[k]; return stiff; };
  const matKey = Object.keys(DRAPE_MATS).find((k) => rows.length > 0 && rows.every((r) => Math.abs(valOf(r) - DRAPE_MATS[k].s) < 0.005));
  const head = "mb-1 text-xs text-slate-500";
  return (
    <>
      <div>
        <div className={head}>{t("วัสดุ (ตั้งทุกชิ้น)", "Material (sets every piece)")}</div>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(DRAPE_MATS).map(([k, m]) => <button key={k} type="button" onClick={() => onChange({ stiff: m.s, per: undefined })} aria-pressed={matKey === k} className={drapeChip(matKey === k)}>{t(m.th, m.en)}</button>)}
        </div>
      </div>
      <div>
        <div className={head}>{t("ความแข็งรายชิ้น · 0 = นิ่มมาก · 100 = อยู่ทรง", "Stiffness per piece · 0 = very soft · 100 = holds shape")}</div>
        <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
          {!mesh ? <LoadingState /> : rows.map((r) => <RangeInput key={r.keys.join()} label={<span className="block truncate text-xs text-slate-700" title={r.label}>{r.label}</span>} ariaLabel={r.label} value={pct(valOf(r))} min={0} max={100} defaultValue={pct(stiff)} onChange={(v) => onChange({ per: { ...per, ...Object.fromEntries(r.keys.map((k) => [k, v / 100])) } })} />)}
        </div>
      </div>
    </>
  );
}

export function DrapePanel({ model, pieces, groups, ro, upload, onChange }: {
  model: Lay3d; pieces: LayPiece[]; groups: LayGroup[]; ro: boolean;
  upload: (blob: Blob, name: string) => Promise<string>; onChange: (m: Lay3d | null, msg: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [shapes, setShapes] = useState<ShapeMesh[] | null | "err">(null);
  const [parts, setParts] = useState<Bag3dPart[] | null>(null);
  const [p, setP] = useState<DrapeParams>(() => model.drape?.params ?? DRAPE_DEFAULT);
  const [mesh, setMesh] = useState<DrapeMesh | null>(null);
  const [run, setRun] = useState(true);
  const [tool, setTool] = useState<Bag3dLive["tool"]>("view");
  const [info, setInfo] = useState<{ h: number; h0: number; still: boolean }>({ h: 0, h0: 0, still: false });
  const [busy, setBusy] = useState(false);
  const sim = useRef<Drape | null>(null);
  const outs = useRef<Float32Array[]>([]);
  const runRef = useRef(true); runRef.current = run;
  const pRef = useRef(p); pRef.current = p;
  const force = useRef(true);
  const cost = useRef(8);   // เวลาคิดต่อก้าว (มิลลิวินาที)
  const lastInfo = useRef(0);

  const keysOf = useCallback((i: number): string[] => stiffKeys(mesh, model.meshes, pieces, i), [mesh, model.meshes, pieces]);

  useEffect(() => { let ok = true; setShapes(null); void loadShapes(model.file).then((s) => ok && setShapes(s), () => ok && setShapes("err")); return () => { ok = false; }; }, [model.file]);

  // ภาพ: สำเนาตำแหน่งของตัวเอง (ห้ามแก้ของที่จำไว้ทั้งหน้า)
  const look3 = JSON.stringify([model.meshes, pieces.map((x) => [x.id, x.fill]), groups]);
  useEffect(() => {
    if (!shapes || shapes === "err") return undefined;
    let ok = true;
    void softParts({ ...model, drape: undefined }, pieces, groups, outs.current).then((r) => {
      if (!ok) return;
      outs.current = r.outs; force.current = true; setParts(r.parts);
    }, () => ok && setShapes("err"));
    return () => { ok = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapes, look3]);

  // เตรียมจุดจำลอง (~0.5 วิ) หลังภาพขึ้นแล้ว · มือถือใช้จุดน้อยลงให้ลื่น
  const none = model.meshes.map((x) => (x.piece === "none" ? "1" : "0")).join("");
  useEffect(() => {
    if (!shapes || shapes === "err" || !parts) return undefined;
    const tm = setTimeout(() => {
      sim.current = null;
      setMesh(buildDrape(shapes, (i) => none[i] === "1", { maxPts: window.innerWidth < 768 ? 1000 : 1700, seamGap: p.seamGap }));
    }, 60);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapes, !parts, none, p.seamGap]);
  useEffect(() => { if (mesh) { sim.current = createDrape(mesh, pRef.current, keysOf); force.current = true; } }, [mesh, keysOf]);
  const hold = useRef(p.hold);
  useEffect(() => {
    const s = sim.current; if (!s) return;
    if (hold.current !== p.hold) { hold.current = p.hold; s.reset(); }
    s.setParams(p);
  }, [p]);

  const change = (n: Partial<DrapeParams>) => { setP((x) => ({ ...x, ...n })); setRun(true); };
  const live: Bag3dLive = {
    tool: ro && tool === "pin" ? "view" : tool,
    tick: () => {
      const s = sim.current; if (!s) return false;
      let moved = force.current;
      if (runRef.current && !s.settled()) {
        const a = performance.now(), k = Math.max(1, Math.min(3, Math.floor(10 / cost.current)));
        s.advance(k); cost.current = cost.current * 0.8 + ((performance.now() - a) / k) * 0.2; moved = true;
      }
      if (!moved) return false;
      force.current = false; s.skinTo(outs.current);
      const now = performance.now();
      if (now - lastInfo.current > 250 || s.settled()) { lastInfo.current = now; setInfo({ h: s.height(), h0: s.mesh.hi[1] - s.mesh.lo[1], still: s.settled() }); }
      return true;
    },
    marks: () => (sim.current ? (p.pins ?? []).map((q) => sim.current!.at(q)) : []),
    groundY: () => { const m = sim.current?.mesh; if (!m) return null; return p.hold === "hang" ? m.lo[1] - (m.hi[1] - m.lo[1]) * 0.6 : m.lo[1]; },
    onPin: (at) => {
      const s = sim.current; if (!s) return;
      const q = s.toRest(at), old = p.pins ?? [], near = old.findIndex((x) => Math.hypot(x[0] - q[0], x[1] - q[1], x[2] - q[2]) < s.mesh.cell * 1.5);
      if (near < 0 && old.length >= MAX_PINS) { toast.info(t(`ปักได้ไม่เกิน ${MAX_PINS} หมุด`, `Up to ${MAX_PINS} pins`)); return; }
      change({ pins: near >= 0 ? old.filter((_, i) => i !== near) : [...old, q as Vec3] });
    },
    onGrab: (at) => { const ok = sim.current?.grab(at) ?? false; if (ok) setRun(true); return ok; },
    onMove: (at) => sim.current?.moveGrab(at),
    onDrop: () => sim.current?.release(),
  };

  const release = () => { sim.current?.reset(); sim.current?.setParams(p); force.current = true; setRun(true); };
  const flat = () => { sim.current?.reset(); force.current = true; setRun(false); };
  const save = async () => {
    const s = sim.current; if (!s || busy || !shapes || shapes === "err") return;
    setBusy(true);
    try {
      const out = shapes.map((x) => new Float32Array(x.pos.length)); s.skinTo(out);
      const json = JSON.stringify(packModel(shapes.map((x, i) => ({ ...x, pos: out[i] })), 1));
      const file = await upload(new Blob([json], { type: "application/json" }), "model3d-drape.json");
      onChange({ ...model, drape: { file, on: true, params: p, at: new Date().toISOString() } }, t("ใช้ทรงที่ทิ้งตัวแล้ว · กดบันทึกแบบตัดเพื่อเก็บ", "Draped shape applied · save the pattern to keep it"));
    } catch { toast.error(t("บันทึกทรงไม่สำเร็จ กรุณาลองใหม่", "Couldn't save the shape — please try again")); }
    finally { setBusy(false); }
  };
  const dropSaved = () => { const { drape: _d, ...rest } = model; void _d; onChange(rest, t("ลบทรงที่ทิ้งตัวแล้ว (กลับไปใช้ทรงเดิม)", "Draped shape deleted (original shape again)")); };

  const chip = drapeChip;
  const head = "mb-1 text-xs text-slate-500";
  if (shapes === "err") return <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">{t("โหลดโมเดลไม่ได้ กรุณาลองใหม่", "Couldn't load the model — please try again")}</div>;
  if (!parts) return <LoadingState />;
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("เมาส์ใช้ทำอะไร", "Pointer tool")}>
          <button type="button" onClick={() => setTool("view")} aria-pressed={tool === "view"} className={chip(tool === "view")}><Icon value="i:refresh" /> {t("หมุนดู", "Rotate")}</button>
          <button type="button" onClick={() => setTool("pin")} aria-pressed={tool === "pin"} className={chip(tool === "pin")}><Icon value="i:pin" /> {t("ปักหมุด", "Pin")}{p.pins?.length ? ` (${p.pins.length})` : ""}</button>
          <button type="button" onClick={() => setTool("grab")} aria-pressed={tool === "grab"} className={chip(tool === "grab")}><Icon value="i:hand-stop" /> {t("จับผ้าลาก", "Drag fabric")}</button>
          {!!p.pins?.length && <button type="button" onClick={() => change({ pins: undefined })} className="h-8 px-2 text-xs text-indigo-700 hover:underline">{t("เอาหมุดออกทั้งหมด", "Remove all pins")}</button>}
        </div>
        <Bag3DView parts={parts} height={360} live={live} />
        <div className="text-xs text-slate-500" aria-live="polite">
          {!mesh ? t("กำลังเตรียมผ้า…", "Preparing the fabric…")
            : `${!run ? t("หยุดค้างไว้", "Paused") : info.still ? t("นิ่งแล้ว", "Settled") : t("กำลังทิ้งตัว…", "Draping…")} · ${t("สูง", "Height")} ${info.h.toFixed(1)} ${t("ซม.", "cm")} (${t("เดิม", "was")} ${info.h0.toFixed(1)})`}
          {tool === "pin" && <span> · {t("กดบนโมเดล = ตรึงจุดนั้นไว้กับที่ · กดซ้ำ = เอาออก", "Tap the model to hold that spot · tap again to remove")}</span>}
          {tool === "grab" && <span> · {t("กดที่ผ้าค้างแล้วลาก · ลากที่ว่าง = หมุนดู", "Press on the fabric and drag · drag empty space to rotate")}</span>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={release} disabled={!mesh} className={chip(false)}><Icon value="i:player-play" /> {t("ปล่อยทิ้งตัวใหม่", "Drape again")}</button>
          <button type="button" onClick={() => setRun((x) => !x)} disabled={!mesh} aria-pressed={!run} className={chip(!run)}>{run ? t("หยุดค้าง", "Pause") : t("ทำต่อ", "Resume")}</button>
          <button type="button" onClick={flat} disabled={!mesh} className={chip(false)}><Icon name="arrow-back-up" /> {t("ดูทรงเดิม", "Original shape")}</button>
        </div>
      </div>

      <div className="min-w-0 space-y-3">
        <StiffControls mesh={mesh} meshes={model.meshes} pieces={pieces} stiff={p.stiff} per={p.per} onChange={change} />
        <RangeInput label={<span className="text-xs text-slate-700">{t("ของข้างใน (ดันทรง)", "Contents (fills the bag)")}</span>} ariaLabel={t("ของข้างใน", "Contents")} value={pct(p.fill)} min={0} max={100} defaultValue={0} onChange={(v) => change({ fill: v / 100 })} />
        <div>
          <div className={head}>{t("วิธีวาง", "Placement")}</div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => change({ hold: "table" })} aria-pressed={p.hold === "table"} className={chip(p.hold === "table")}>{t("วางบนโต๊ะ", "On a table")}</button>
            <button type="button" onClick={() => change({ hold: "hang" })} aria-pressed={p.hold === "hang"} title={t("ตรึงส่วนที่สูงสุดของโมเดล (ปกติคือหู)", "Holds the highest part of the model (usually the handle)")} className={chip(p.hold === "hang")}>{t("ถือหู", "Held by the handle")}</button>
          </div>
        </div>
        <details className="text-xs text-slate-600">
          <summary className="cursor-pointer py-1 text-slate-500">{t("ชิ้นหลุดจากกัน หรือติดกันผิดที่?", "Pieces coming apart, or stuck in the wrong place?")}</summary>
          <RangeInput label={<span className="text-xs text-slate-700">{t("ขอบที่ห่างไม่เกินนี้ = เย็บติดกัน", "Edges closer than this = sewn together")}</span>} ariaLabel={t("ระยะตะเข็บ", "Seam distance")} value={Math.round((p.seamGap ?? 0.5) * 10)} min={1} max={15} unit={t("มม.", "mm")} defaultValue={5} onChange={() => undefined} onCommit={(v) => change({ seamGap: v / 10 })} />
        </details>
        <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
          {!ro && <button type="button" onClick={() => void save()} disabled={!mesh || busy} className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"><Icon value="i:device-floppy" /> {busy ? t("กำลังบันทึก…", "Saving…") : model.drape ? t("เปลี่ยนเป็นทรงนี้", "Replace with this shape") : t("ใช้ทรงนี้กับแบบตัด", "Use this shape")}</button>}
          {model.drape && (
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <ToggleSwitch on={model.drape.on} disabled={ro} onChange={(v) => onChange({ ...model, drape: { ...model.drape!, on: v } }, v ? t("ใช้ทรงที่ทิ้งตัวแล้ว", "Using the draped shape") : t("กลับไปใช้ทรงเดิมแล้ว", "Using the original shape"))} label={t("ใช้ทรงที่ทิ้งตัว", "Use the draped shape")} />
              <span className="flex-1" />
              {!ro && <button type="button" onClick={dropSaved} aria-label={t("ลบทรงที่บันทึก", "Delete the saved shape")} title={t("ลบทรงที่บันทึก (ย้อนกลับได้)", "Delete the saved shape (undo available)")} className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600"><Icon name="trash" /></button>}
            </div>
          )}
          {model.drape?.hand && <p className="text-xs text-amber-700">{t("ทรงที่บันทึกไว้ดัดด้วยมือ — บันทึกจากแท็บนี้จะแทนที่ (ย้อนกลับได้)", "The saved shape was shaped by hand — saving here replaces it (undo available)")}</p>}
          <p className="text-xs text-slate-500">{t("กระดานวางผ้าและหน้าลูกค้าจะเห็นทรงนี้ · ทรงเดิมจาก CLO ยังอยู่ · เป็นภาพประมาณ ไม่ใช่ค่าวัสดุจริง", "The layout board and customer page show this shape · the CLO original is kept · an approximation, not real material data")}</p>
        </div>
      </div>
    </div>
  );
}
