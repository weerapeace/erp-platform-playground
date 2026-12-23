"use client";
/**
 * 👜 ClosePanel — ตั้งท่าปิดปากกระเป๋า (ในแท็บ "ทิ้งตัว" ของโมเดล 3D แบบตัด · 2026-12-23 · เจ้าของเลือกแบบ B + ข้อ 1, 2, 3, 5)
 *   ซ้าย = ดูกระเป๋าปิดสด แล้วลองเล่นด้วยปุ่ม/แถบเลื่อน (FoldBar) · ขวา = ช่วงที่ประกบ · ชิดแค่ไหน · ความเร็ว · วัสดุรายชิ้น
 *   ระบบหากลางปากหน้า/หลังเอง · ทายผิด = แตะเลือกเองบนโมเดล
 *   บันทึก = ไฟล์ท่าปิดเก็บที่ model.close (ทรงเปิดไม่ถูกแตะ) → กระดานวาง/หน้าลูกค้า/ใบตัด มีปุ่มให้เองผ่าน Bag3DView
 *   สูตรทั้งหมดอยู่ lib/bag-close · คู่มือ docs/fabric-lay.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { LoadingState } from "@/components/state-views";
import { RangeInput } from "@/components/range-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { useToast } from "@/components/toast";
import { type LayGroup, type LayPiece } from "@/lib/fabric-lay";
import { shapeFile, type Lay3d, type ShapeMesh } from "@/lib/fabric-lay-3d";
import { buildDrape, type DrapeMesh, type Vec3 } from "@/lib/bag-drape";
import { CLOSE_DEFAULT, closePlan, createClose, foldPos, guessMouth, packClose, type CloseParams, type CloseRun } from "@/lib/bag-close";
import { Bag3DView, type Bag3dLive, type Bag3dPart } from "./bag-3d";
import { FoldBar } from "./bag-fold";
import { loadShapes } from "./bag3d-build";
import { StiffControls, drapeChip as chip, softParts, stiffKeys } from "./drape-panel";

const pct = (v: number) => Math.round(v * 100);
const ease = (k: number) => k * k * (3 - 2 * k);

export function ClosePanel({ model, pieces, groups, ro, upload, onChange }: {
  model: Lay3d; pieces: LayPiece[]; groups: LayGroup[]; ro: boolean;
  upload: (blob: Blob, name: string) => Promise<string>; onChange: (m: Lay3d | null, msg: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const base = shapeFile(model);
  const [shapes, setShapes] = useState<ShapeMesh[] | null | "err">(null);
  const [parts, setParts] = useState<Bag3dPart[] | null>(null);
  const [mesh, setMesh] = useState<DrapeMesh | null>(null);
  // ยังไม่เคยทำท่าปิด = เริ่มจากความแข็งที่ตั้งไว้ในแท็บทิ้งตัว
  const [p, setP] = useState<CloseParams>(() => model.close?.params ?? { ...CLOSE_DEFAULT, ...(model.drape ? { stiff: model.drape.params.stiff, ...(model.drape.params.per ? { per: model.drape.params.per } : {}) } : {}) });
  const [first, setFirst] = useState(!!model.close?.first);
  const [state, setState] = useState<"wait" | "run" | "done" | "bad">("wait");
  const [prog, setProg] = useState(0);
  const [pickAt, setPickAt] = useState<"front" | "back" | null>(null);
  const [half, setHalf] = useState<Vec3 | null>(null);   // แตะจุดหน้าแล้ว รอจุดหลัง
  const [e, setE] = useState(0);
  const [closing, setClosing] = useState(false);
  const [loop, setLoop] = useState(false);
  const [busy, setBusy] = useState(false);
  const outs = useRef<Float32Array[]>([]);
  const run = useRef<CloseRun | null>(null);
  const cost = useRef(6);
  const ui = useRef(0);
  const play = useRef({ e: 0, k: 0, to: null as number | null, loop: false, at: 0, dirty: false });
  const secs = useRef(p.secs); secs.current = p.secs;
  const sh = useRef<ShapeMesh[]>([]);

  useEffect(() => { let ok = true; void loadShapes(base).then((s) => { if (ok) { sh.current = s; setShapes(s); } }, () => ok && setShapes("err")); return () => { ok = false; }; }, [base]);
  const look3 = JSON.stringify([model.meshes, pieces.map((x) => [x.id, x.fill]), groups]);
  useEffect(() => {
    if (!shapes || shapes === "err") return undefined;
    let ok = true;
    void softParts(model, pieces, groups, outs.current).then((r) => { if (ok) { outs.current = r.outs; play.current.dirty = true; setParts(r.parts); } }, () => ok && setShapes("err"));
    return () => { ok = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapes, look3]);
  const none = model.meshes.map((x) => (x.piece === "none" ? "1" : "0")).join("");
  useEffect(() => {
    if (!shapes || shapes === "err" || !parts) return undefined;
    const tm = setTimeout(() => setMesh(buildDrape(shapes, (i) => none[i] === "1", { maxPts: window.innerWidth < 768 ? 1000 : 1700, seamGap: model.drape?.params.seamGap })), 60);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapes, !parts, none]);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- ดูที่เนื้อหา: บันทึกแล้วได้ก้อนใหม่ที่เหมือนเดิม ไม่ต้องคำนวณซ้ำ
  const keysOf = useCallback((i: number) => stiffKeys(mesh, model.meshes, pieces, i), [mesh, look3]);
  const mouth = useMemo(() => (p.front && p.back ? { front: p.front, back: p.back } : mesh ? guessMouth(mesh) : null), [mesh, p.front, p.back]);
  // ค่าเปลี่ยน → คำนวณท่าปิดใหม่ (รอหยุดปรับ 0.4 วิ) · ความเร็วไม่ต้องคำนวณใหม่
  const calc = JSON.stringify([p.width, p.tight, p.stiff, p.per ?? null, p.front ?? null, p.back ?? null]);
  useEffect(() => {
    if (!mesh) return undefined;
    setState("wait");
    const tm = setTimeout(() => {
      const plan = closePlan(mesh, p, mouth);
      play.current.to = null; play.current.loop = false; setLoop(false);
      if (!plan) { run.current = null; setState("bad"); return; }
      run.current = createClose(mesh, p, plan, keysOf); setProg(0); setState("run");
    }, 400);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesh, keysOf, calc]);

  const put = (v: number) => { const f = run.current?.frames; sh.current.forEach((s, i) => { const o = outs.current[i]; if (!o) return; if (f?.length === 2) foldPos(s.pos, f[0][i], f[1][i], v, o); else o.set(s.pos); }); };
  const toOpen = () => { const q = play.current; q.to = null; q.loop = false; q.e = q.k = 0; q.dirty = true; setLoop(false); setE(0); setClosing(false); };
  const live: Bag3dLive = {
    tool: pickAt ? "pin" : "view",
    tick: () => {
      const r = run.current, q = play.current, now = performance.now();
      if (r && state === "run" && !pickAt) {
        const k = Math.max(2, Math.min(10, Math.floor(14 / cost.current))), done = r.advance(k);
        r.skinTo(outs.current); cost.current = cost.current * 0.7 + ((performance.now() - now) / k) * 0.3;
        if (now - ui.current > 150 || done) { ui.current = now; setProg(r.progress()); }
        if (done) { q.e = q.k = 1; q.dirty = true; setE(1); setClosing(true); setState("done"); }
        return true;
      }
      if (q.to != null && now >= q.at) {
        const dt = q.at ? Math.min(0.1, (now - q.at) / 1000) : 0; q.at = now;
        if (dt > 0) {
          q.k = q.to > q.k ? Math.min(q.to, q.k + dt / secs.current) : Math.max(q.to, q.k - dt / secs.current); q.e = ease(q.k); q.dirty = true;
          const end = q.k === q.to;
          if (end || now - ui.current > 70) { ui.current = now; setE(q.e); }
          if (end) { if (q.loop) { q.to = q.to ? 0 : 1; q.at = now + 500; setClosing(q.to === 1); } else q.to = null; }
        }
      }
      if (!q.dirty) return false;
      q.dirty = false; put(q.e); return true;
    },
    marks: () => (pickAt || play.current.e < 0.02 ? [half ?? mouth?.front, half ? null : mouth?.back].filter((x): x is Vec3 => !!x) : []),
    groundY: () => mesh?.lo[1] ?? null,
    onPin: (at) => {
      if (pickAt === "front") { setHalf(at); setPickAt("back"); return; }
      if (pickAt !== "back" || !half || !mesh) return;
      setPickAt(null); setHalf(null);
      if (!closePlan(mesh, p, { front: half, back: at })) { toast.info(t("สองจุดนี้ใช้ไม่ได้ — ต้องอยู่ที่ขอบปากคนละฝั่ง ระดับใกล้กัน", "Those two spots don't work — pick the rim on opposite sides, at a similar height")); return; }
      setP((x) => ({ ...x, front: half, back: at }));
    },
    onGrab: () => false, onMove: () => undefined, onDrop: () => undefined,
  };
  const go = (to: 0 | 1, lp: boolean) => { const q = play.current; q.loop = lp; q.at = 0; q.to = to; setLoop(lp); setClosing(to === 1); };
  const pickStart = () => { toOpen(); setHalf(null); setPickAt("front"); };
  const pickEnd = () => { setPickAt(null); setHalf(null); };

  const save = async () => {
    const r = run.current; if (!r || state !== "done" || busy) return;
    setBusy(true);
    try {
      const file = await upload(new Blob([JSON.stringify(packClose(sh.current, r.frames))], { type: "application/json" }), "model3d-close.json");
      onChange({ ...model, close: { file, base, on: true, ...(first ? { first: true } : {}), params: p, at: new Date().toISOString() } }, t("ใช้ท่าปิดกระเป๋านี้แล้ว · กดบันทึกแบบตัดเพื่อเก็บ", "Closing motion applied · save the pattern to keep it"));
    } catch { toast.error(t("บันทึกท่าปิดไม่สำเร็จ กรุณาลองใหม่", "Couldn't save the closing motion — please try again")); }
    finally { setBusy(false); }
  };
  const dropSaved = () => { const { close: _c, ...rest } = model; void _c; onChange(rest, t("ลบท่าปิดกระเป๋าแล้ว", "Closing motion deleted")); };
  const changeFirst = (v: boolean) => { setFirst(v); if (model.close) { const { first: _f, ...c } = model.close; void _f; onChange({ ...model, close: { ...c, ...(v ? { first: true } : {}) } }, v ? t("เปิดหน้ามาจะเห็นตอนปิดก่อน", "The bag now shows closed first") : t("เปิดหน้ามาจะเห็นตอนเปิดก่อน", "The bag now shows open first")); } };

  if (shapes === "err") return <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">{t("โหลดโมเดลไม่ได้ กรุณาลองใหม่", "Couldn't load the model — please try again")}</div>;
  if (!parts) return <LoadingState />;
  const stale = !!model.close && model.close.base !== base;
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-2">
        <Bag3DView parts={parts} height={360} live={live} />
        <FoldBar e={e} closing={closing} loop={loop} disabled={state !== "done" || !!pickAt} onToggle={() => go(closing ? 0 : 1, false)} onLoop={() => (loop ? go(closing ? 1 : 0, false) : go(play.current.k > 0.5 ? 0 : 1, true))}
          onE={(v) => { const q = play.current; q.to = null; q.loop = false; q.e = v; q.k = 0.5 - Math.sin(Math.asin(1 - 2 * v) / 3); q.dirty = true; setLoop(false); setE(v); setClosing(v > 0.5); }} />
        <div className="text-xs text-slate-500" aria-live="polite">
          {pickAt ? <span className="font-medium text-indigo-700">{pickAt === "front" ? t("1/2 · แตะกลางขอบปากด้านหน้า", "1/2 · Tap the middle of the front rim") : t("2/2 · หมุนไปอีกฝั่ง แล้วแตะกลางขอบปากด้านหลัง", "2/2 · Rotate, then tap the middle of the back rim")}</span>
            : state === "bad" ? <span className="text-amber-700">{t("หาปากกระเป๋าไม่เจอ — กด \"เลือกจุดเอง\" แล้วแตะขอบปากหน้าและหลัง", "Couldn't find the opening — press \"Pick the spots\" and tap the front and back rims")}</span>
            : state === "done" ? t("พร้อมแล้ว · ลองกดปุ่มหรือลากแถบดู", "Ready · try the button or drag the slider")
            : state === "run" ? `${t("กำลังปิดกระเป๋า…", "Closing the bag…")} ${pct(prog)}%` : t("กำลังเตรียมผ้า…", "Preparing the fabric…")}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {pickAt ? <button type="button" onClick={pickEnd} className={chip(false)}>{t("ยกเลิก", "Cancel")}</button>
            : <button type="button" onClick={pickStart} disabled={!mesh} className={chip(false)}><Icon value="i:pin" /> {t("เลือกจุดเอง", "Pick the spots")}</button>}
          {!pickAt && p.front && <button type="button" onClick={() => setP(({ front: _a, back: _b, ...x }) => { void _a; void _b; return x; })} className={chip(false)}><Icon value="i:wand" /> {t("ให้ระบบหาเอง", "Find them for me")}</button>}
        </div>
      </div>

      <div className="min-w-0 space-y-3">
        <RangeInput label={<span className="text-xs text-slate-700">{t("ช่วงปากที่ประกบกัน", "How much of the rim meets")}</span>} ariaLabel={t("ช่วงปากที่ประกบกัน", "How much of the rim meets")} value={pct(p.width)} min={10} max={80} unit="%" defaultValue={pct(CLOSE_DEFAULT.width)} onChange={(v) => setP((x) => ({ ...x, width: v / 100 }))} />
        <RangeInput label={<span className="text-xs text-slate-700">{t("ปิดชิดแค่ไหน", "How tightly it closes")}</span>} ariaLabel={t("ปิดชิดแค่ไหน", "How tightly it closes")} value={pct(p.tight)} min={30} max={100} unit="%" defaultValue={pct(CLOSE_DEFAULT.tight)} onChange={(v) => setP((x) => ({ ...x, tight: v / 100 }))} />
        <RangeInput label={<span className="text-xs text-slate-700">{t("เวลาเล่น", "Play time")}</span>} ariaLabel={t("เวลาเล่น", "Play time")} value={p.secs} min={0.5} max={5} step={0.1} unit={t("วิ", "s")} defaultValue={CLOSE_DEFAULT.secs} onChange={(v) => setP((x) => ({ ...x, secs: v }))} />
        <StiffControls mesh={mesh} meshes={model.meshes} pieces={pieces} stiff={p.stiff} per={p.per} onChange={(v) => setP((x) => { const n = { ...x, ...v }; if (!n.per) delete n.per; return n; })} />
        <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
          {model.open && <p className="text-xs text-amber-700">{t("แบบนี้มีโมเดลตอนเปิดจาก CLO แล้ว — ระบบใช้ของ CLO แทนท่าปิดนี้", "This pattern has an open model from CLO — that one is used instead of this motion")}</p>}
          {stale && <p className="text-xs text-amber-700">{t("ทรงกระเป๋าเปลี่ยนไปหลังบันทึกท่าปิด — บันทึกใหม่ ปุ่มปิดกระเป๋าถึงจะกลับมา", "The bag shape changed after this motion was saved — save again to bring the button back")}</p>}
          <ToggleSwitch on={first} disabled={ro} onChange={changeFirst} label={t("เปิดหน้ามาเห็นตอนปิดก่อน", "Show the bag closed first")} />
          {!ro && <button type="button" onClick={() => void save()} disabled={state !== "done" || busy} className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"><Icon value="i:device-floppy" /> {busy ? t("กำลังบันทึก…", "Saving…") : model.close ? t("เปลี่ยนเป็นท่านี้", "Replace with this motion") : t("ใช้ท่าปิดนี้กับแบบตัด", "Use this motion")}</button>}
          {model.close && (
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <ToggleSwitch on={model.close.on} disabled={ro} onChange={(v) => onChange({ ...model, close: { ...model.close!, on: v } }, v ? t("แสดงปุ่มปิดกระเป๋าแล้ว", "Close button shown") : t("ซ่อนปุ่มปิดกระเป๋าแล้ว", "Close button hidden"))} label={t("แสดงปุ่มปิดกระเป๋า", "Show the close button")} />
              <span className="flex-1" />
              {!ro && <button type="button" onClick={dropSaved} aria-label={t("ลบท่าปิดที่บันทึก", "Delete the saved motion")} title={t("ลบท่าปิดที่บันทึก (ย้อนกลับได้)", "Delete the saved motion (undo available)")} className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600"><Icon name="trash" /></button>}
            </div>
          )}
          <p className="text-xs text-slate-500">{t("กระดานวางผ้า หน้าลูกค้า และใบตัด จะมีปุ่มปิดกระเป๋าให้กด · ทรงเปิดเดิมยังอยู่", "The layout board, customer page and cut sheet get a close button · the open shape is kept")}</p>
        </div>
      </div>
    </div>
  );
}
