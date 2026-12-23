"use client";
/**
 * 🧊 หน้าแบบตัด → กล่อง "โมเดล 3D" (รอบ 2 · 2026-12-12) — อัป .glb จาก CLO3D ครั้งเดียวต่อแบบ
 *   กล่องเล็ก (ใต้รูปกระเป๋า) = สถานะ + อัป/เปลี่ยน/ลบ (ลบ = ย้อนกลับได้ด้วยปุ่มย้อนของหน้า · ไฟล์ยังอยู่)
 *   ป๊อป = ภาพ 3D (ลายทดสอบลูกศร / สีตามชิ้น) + รายการชิ้นในโมเดล ↔ ชิ้นแบบตัด (เลือกเอง · หมุน 90° · พลิก) · คลิกชิ้นในภาพ = ไปที่แถวนั้น
 *   ไม่มีโมเดล = ดูทรงกล่องอัตโนมัติได้ (กระดานวางก็ใช้ทรงนี้)
 *   บันทึกพร้อมแบบตัด (defaults.model3d) · กติกา lib/fabric-lay-3d · ประกอบชิ้น bag3d-build
 *   รอบ 3 (2026-12-15 · ข้อ 1–6): จับคู่บนรูปชิ้น (กดชิ้นใน 3D → กดรูปชิ้นแบบตัด) · สีคู่ 3D↔รูปชิ้น · รูปเส้นรอบชิ้นแทนชื่อ Cloth_mesh
 *     · แนบไฟล์ vector ในป๊อป (PatternImportModal ของหน้าแบบตัด) · จับคู่อัตโนมัติจากพื้นที่+สัดส่วน (rematchByShape) · ชิ้นเล็ก → ไม่ใช่ผ้า
 *     · "ชิ้นนี้ทำจาก" (FillCapsules ของกลาง) เปลี่ยนในป๊อปได้
 *   รอบ 4 (2026-12-17 · ข้อ 1–5): สวิตช์ วาง/ไม่วาง บนการ์ดชิ้น (ค่าเดียวกับตาราง = piece.skip) · การ์ดไม่วางจาง · กรอง ทั้งหมด/วาง/ไม่วาง
 *   รอบ 5 (2026-12-17 · แบบ A + ข้อ 1–4): ชิ้นในโมเดลที่เป็นผ้าแต่ไม่มีชิ้นแบบตัด → ปุ่ม 3 ทาง "ชิ้นแบบตัด / ผ้า (ไม่มีชิ้น) / ไม่ใช่ผ้า"
 *     · ผ้า = เลือก ผ้าลาย/สีพื้น/กลุ่ม (FillCapsules) · กลุ่มเปลี่ยนสีตามใบในแผน · ผ้าลาย = ปูลายต่อเนื่อง (ไม่นับเป็นชิ้นที่วาง)
 *     · ติ๊กหลายชิ้นในโมเดล (useSelectMode) → ตั้งทีเดียว
 *     · ลายทดสอบ: ชิ้นไม่วาง = เทา · ติ๊กหลายการ์ด → ตั้งวาง/ไม่วางทีเดียว · ชิ้นสีพื้น/กลุ่มวัสดุ = ไม่วางเสมอ (เหมือนตาราง)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { LoadingState } from "@/components/state-views";
import { ToggleSwitch } from "@/components/toggle-switch";
import { letterOf, type LayFill, type LayGroup, type LayPiece } from "@/lib/fabric-lay";
import { MESH_FABRIC, MODEL3D_ACCEPT, keepMatches, meshFill, meshPiece, meshTwins, pairByPlace, pieceSewArea, rematchByShape, shapeFile, tinyMeshes, unitScale, type Lay3d, type Lay3dMesh, type ShapeMesh } from "@/lib/fabric-lay-3d";
import { Bag3DView, type Bag3dPart } from "./bag-3d";
import { bagParts, defaultMeshLook, importClo, loadShapes, type MeshLook } from "./bag3d-build";
import { SelectModeBar, useSelectMode } from "@/components/select-mode";
import { FillCapsules } from "./fill-editor";
import { IMPORT_EXTS } from "./import-modal";
import { PieceThumb } from "./piece-thumb";
import { testTexture } from "./mockup";
import { DrapePanel } from "./drape-panel";
import { ClosePanel } from "./close-panel";
import type { Bag3dFold } from "./bag-fold";
import { SculptPanel, type SculptStash } from "./sculpt-panel";

const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

export function Model3dBox({ model, pieces, groups = [], ro, upload, onChange, onError, onFill, onLay, onNewGroup, onVector }: {
  model: Lay3d | null; pieces: LayPiece[]; groups?: LayGroup[]; ro: boolean;
  /** เปลี่ยน "ชิ้นนี้ทำจาก" ในป๊อป */ onFill?: (pid: string, f: LayFill) => void; onNewGroup?: (pid: string) => void;
  /** สวิตช์ วาง/ไม่วาง (หลายชิ้นได้) */ onLay?: (pids: string[], lay: boolean) => void;
  /** แนบไฟล์ vector ในป๊อป → ตัวนำเข้าของหน้าแบบตัด */ onVector?: (f: File) => void;
  upload: (blob: Blob, name: string) => Promise<string>;
  onChange: (m: Lay3d | null, msg: string) => void; onError: (msg: string) => void;
}) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  // โมเดลตอนเปิดกระเป๋า (2026-12-22 · ข้อ 1-2): ช่องที่ 2 · จับคู่ตามตอนปิดให้เอง
  const openRef = useRef<HTMLInputElement>(null);
  const [busyO, setBusyO] = useState(false);
  const [openO, setOpenO] = useState(false);
  const stash: SculptStash = useRef(new Map());   // ทรงที่ดัดค้างไว้ (ยังไม่กดใช้)
  const matched = model ? model.meshes.filter((m) => m.piece).length : 0;
  const pickOpen = async (f: File | undefined) => {
    if (!f || !model) return;
    setBusyO(true);
    try {
      const m = await importClo(f, pieces, upload, t, model);
      const { open: _old, ...base } = m; void _old;
      base.meshes = keepMatches(model.open?.meshes, base.meshes) ?? base.meshes;
      const n = base.meshes.filter((x) => x.piece).length;
      onChange({ ...model, open: base }, t(`อัปโมเดลตอนเปิดแล้ว · จับคู่ชิ้นได้ ${n}/${base.meshes.length}`, `Open-bag model added · matched ${n}/${base.meshes.length} pieces`));
      setOpenO(true);
    } catch (e) { onError(e instanceof Error && e.message ? e.message : t("อ่านไฟล์ไม่ได้ — ต้องเป็น .glb จาก CLO3D", "Couldn't read the file — use a .glb exported from CLO3D")); }
    finally { setBusyO(false); if (openRef.current) openRef.current.value = ""; }
  };
  const dropOpen = () => { if (!model) return; const { open: _o, ...rest } = model; void _o; onChange(rest, t("เอาโมเดลตอนเปิดออกแล้ว", "Open-bag model removed")); };
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const m = await importClo(f, pieces, upload, t);
      m.meshes = keepMatches(model?.meshes, m.meshes) ?? m.meshes;
      const n = m.meshes.filter((x) => x.piece).length;
      onChange(model?.open ? { ...m, open: model.open } : m, t(`อัปโมเดล 3D แล้ว · จับคู่ชิ้นได้ ${n}/${m.meshes.length}`, `3D model added · matched ${n}/${m.meshes.length} pieces`));
      setOpen(true);
    } catch (e) { onError(e instanceof Error && e.message ? e.message : t("อ่านไฟล์ไม่ได้ — ต้องเป็น .glb จาก CLO3D", "Couldn't read the file — use a .glb exported from CLO3D")); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  return (
    <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
      <div className="flex items-center gap-2">
        <Icon value="i:cube#4f46e5" />
        <span className="flex-1 text-sm font-medium text-slate-800">{t("โมเดล 3D", "3D model")}</span>
        <button type="button" onClick={() => setOpen(true)} className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50">{model ? t("เปิด · จับคู่ชิ้น", "Open · match") : t("ดูทรงอัตโนมัติ", "Preview auto shape")}</button>
      </div>
      {model
        ? <div className="mt-1.5 space-y-0.5 text-xs text-slate-600">
            <div className="truncate" title={model.src}>{model.src || "model.glb"} · {kb(model.bytes)}{model.srcBytes ? ` (${t("จาก", "from")} ${kb(model.srcBytes)})` : ""}</div>
            <div>{t(`จับคู่ชิ้น ${matched}/${model.meshes.length}`, `Matched ${matched}/${model.meshes.length}`)}{model.diff != null ? ` · ${t(`ขนาดต่างจากแบบตัด ${model.diff}%`, `size differs from pattern by ${model.diff}%`)}` : ""}</div>
            {model.diff != null && model.diff > 25 && <div className="text-amber-700">{t("ขนาดต่างกันมาก — เช็กว่าเป็นแบบเดียวกัน / หน่วยตอนส่งออก", "Big size difference — check it's the same pattern / export units")}</div>}
          </div>
        : <div className="mt-1.5 text-xs text-slate-500">{t("ยังไม่มี — ลูกค้าเห็นทรงกล่องอัตโนมัติ · ใน CLO3D: File → Export → GLB (แยกวัตถุตามชิ้นแบบตัด · ไม่ต้องใส่ตัวคน)", "None yet — customers see an auto box shape · In CLO3D: File → Export → GLB (one object per pattern piece · no avatar)")}</div>}
      {model?.file && <ModelPreview model={model} pieces={pieces} groups={groups} onOpen={() => setOpen(true)} />}
      {!ro && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"><Icon value="i:upload" /> {busy ? t("กำลังอ่านไฟล์…", "Reading…") : model ? t("เปลี่ยนไฟล์", "Replace file") : t("อัป GLB จาก CLO3D", "Upload GLB from CLO3D")}</button>
          {model && <button type="button" disabled={busy} onClick={() => onChange(null, t("เอาโมเดล 3D ออกแล้ว (กลับไปใช้ทรงอัตโนมัติ)", "3D model removed (auto shape again)"))} aria-label={t("เอาโมเดลออก", "Remove model")} title={t("เอาโมเดลออก (ย้อนกลับได้)", "Remove model (undo available)")} className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600"><Icon name="trash" /></button>}
          <input ref={fileRef} type="file" accept={MODEL3D_ACCEPT} className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
        </div>
      )}
      {model && (
        <div className="mt-3 border-t border-indigo-100 pt-2.5">
          <div className="flex items-center gap-2">
            <Icon value="i:lock-open#4f46e5" />
            <span className="flex-1 text-sm font-medium text-slate-800">{t("ตอนเปิดกระเป๋า", "Bag open")} <span className="text-xs font-normal text-slate-500">({t("ไม่บังคับ", "optional")})</span></span>
            {model.open && <button type="button" onClick={() => setOpenO(true)} className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50">{t("เปิด · จับคู่ชิ้น", "Open · match")}</button>}
          </div>
          {model.open
            ? <div className="mt-1.5 space-y-0.5 text-xs text-slate-600">
                <div className="truncate" title={model.open.src}>{model.open.src || "open.glb"} · {kb(model.open.bytes)}{model.open.srcBytes ? ` (${t("จาก", "from")} ${kb(model.open.srcBytes)})` : ""}</div>
                <div>{t(`จับคู่ชิ้น ${model.open.meshes.filter((m) => m.piece).length}/${model.open.meshes.length}`, `Matched ${model.open.meshes.filter((m) => m.piece).length}/${model.open.meshes.length}`)} · {t("กระดานวาง/หน้าลูกค้ามีปุ่ม \"เปิดกระเป๋า\" บน 3D", "Layout board/customer page get an \"Open bag\" button on 3D")}</div>
              </div>
            : <div className="mt-1.5 text-xs text-slate-500">{t("แนบ .glb ท่าเปิดจากงาน CLO เดียวกัน → 3D มีปุ่ม \"เปิดกระเป๋า\" ภาพค่อย ๆ เปลี่ยน · ชิ้นที่ตรงกับตอนปิดจับคู่ให้เอง", "Attach the open-pose .glb from the same CLO project → 3D gets an \"Open bag\" button · pieces matching the closed model are paired for you")}</div>}
          {!ro && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" disabled={busyO} onClick={() => openRef.current?.click()} className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-300 bg-white px-3 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-60"><Icon value="i:upload" /> {busyO ? t("กำลังอ่านไฟล์…", "Reading…") : model.open ? t("เปลี่ยนไฟล์ตอนเปิด", "Replace open model") : t("อัป GLB ตอนเปิด", "Upload open-bag GLB")}</button>
              {model.open && <button type="button" disabled={busyO} onClick={dropOpen} aria-label={t("เอาโมเดลตอนเปิดออก", "Remove open model")} title={t("เอาโมเดลตอนเปิดออก (ย้อนกลับได้)", "Remove open model (undo available)")} className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600"><Icon name="trash" /></button>}
              <input ref={openRef} type="file" accept={MODEL3D_ACCEPT} className="hidden" onChange={(e) => void pickOpen(e.target.files?.[0])} />
            </div>
          )}
          <Model3dModal root={model} pose="open" onRoot={onChange} stash={stash} upload={upload} open={openO} model={model.open ?? null} pieces={pieces} groups={groups} ro={ro} onClose={() => setOpenO(false)} onChange={(m, msg) => { if (m) onChange({ ...model, open: m }, msg); else dropOpen(); }} onFill={onFill} onLay={onLay} onNewGroup={onNewGroup} onVector={onVector} />
        </div>
      )}
      <Model3dModal root={model} pose="closed" onRoot={onChange} stash={stash} upload={upload} open={open} model={model} pieces={pieces} groups={groups} ro={ro} onClose={() => setOpen(false)} onChange={onChange} onFill={onFill} onLay={onLay} onNewGroup={onNewGroup} onVector={onVector} />
    </div>
  );
}

/** พรีวิว 3D เล็กในกล่อง (สีพื้น = สีนั้น · ผ้าลาย = ลายทดสอบ) · กดลากหมุนได้ · กดที่ชิ้น = เปิดป๊อปจับคู่ */
function ModelPreview({ model, pieces, groups, onOpen }: { model: Lay3d; pieces: LayPiece[]; groups: LayGroup[]; onOpen: () => void }) {
  const t = useT();
  const [parts, setParts] = useState<Bag3dPart[] | null | "err">(null);
  const [fold, setFold] = useState<Bag3dFold | undefined>();
  // ปุ่มเปิด/ปิดกระเป๋า (มีโมเดลตอนเปิด) · โหลดตอนกดครั้งแรก
  const [openOn, setOpenOn] = useState(false);
  const [alt, setAlt] = useState<Bag3dPart[] | null>(null);
  const sig = JSON.stringify([model.file, model.meshes, model.open?.file, model.open?.meshes, model.drape, model.close, model.open?.drape, pieces.map((p) => [p.id, p.fill]), groups]);
  useEffect(() => {
    let ok = true;
    const cache = new Map<string, HTMLCanvasElement>();
    const look = (p: LayPiece) => {
      if (p.fill?.kind === "plain") return { color: p.fill.color };
      const k = letterOf(Math.max(0, pieces.findIndex((q) => q.id === p.id)));
      let c = cache.get(k); if (!c) { c = testTexture(k); cache.set(k, c); }
      return { tex: c };
    };
    const meshLook: MeshLook = (f) => { if (f.kind !== "fabric") return defaultMeshLook(f, groups); let c = cache.get("~"); if (!c) { c = testTexture(""); cache.set("~", c); } return { tex: c }; };
    void bagParts(model, pieces, look, "#a1a1aa", null, { meshLook }).then((r) => { if (ok) { setParts(r.parts); setFold(r.fold); } }, () => ok && setParts("err"));
    if (openOn && model.open) void bagParts(model.open, pieces, look, "#a1a1aa", null, { meshLook }).then((r) => ok && setAlt(r.parts), () => ok && setOpenOn(false));
    return () => { ok = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, openOn]);
  useEffect(() => { if (!model.open) { setOpenOn(false); setAlt(null); } }, [model.open]);
  if (parts === "err") return <div className="mt-2 rounded-lg bg-white p-3 text-center text-xs text-slate-500">{t("โหลดภาพ 3D ไม่ได้", "Couldn't load the 3D preview")}</div>;
  if (!parts) return <div className="mt-2"><LoadingState /></div>;
  return <div className="mt-2 overflow-hidden rounded-lg bg-white"><Bag3DView parts={parts} fold={fold} height={220} onPick={() => onOpen()} alt={alt} altOn={openOn} onAlt={model.open ? () => setOpenOn((x) => !x) : undefined} /></div>;
}

/** สีคู่: ชิ้นแบบตัดลำดับที่ i ↔ ชิ้นใน 3D ที่จับคู่กัน (สีเดียวกันทั้งสองฝั่ง) · ยังไม่จับคู่ = เทา */
/** สีของชิ้น "ผ้าไม่มีชิ้นแบบตัด" ในโหมดสีคู่ */
const OWN_FAB = "#7c3aed";
const PAIR = ["#3b82f6", "#f97316", "#10b981", "#a855f7", "#ef4444", "#eab308", "#06b6d4", "#ec4899", "#84cc16", "#6366f1", "#14b8a6", "#f59e0b"];

/** รูปเส้นรอบชิ้นใน 3D (จาก UV) — แทนชื่อ Cloth_mesh_xx */
function meshThumb(s: ShapeMesh, px = 64): string {
  const cv = document.createElement("canvas"); cv.width = px; cv.height = px;
  const c = cv.getContext("2d"); if (!c) return "";
  const [w, h] = s.uvBox, k = (px - 6) / Math.max(w, h, 1e-6), sx = w * k, sy = h * k, ox = (px - sx) / 2, oy = (px - sy) / 2;
  c.fillStyle = "#64748b"; c.beginPath();
  const step = Math.max(3, Math.floor(s.idx.length / 3 / 4000) * 3);   // ชิ้นละเอียดมาก: วาดบางส่วนก็พอเห็นรูป
  for (let t = 0; t + 2 < s.idx.length; t += step) {
    for (let j = 0; j < 3; j++) { const v = s.idx[t + j]; const x = ox + s.uv[v * 2] * sx, y = oy + s.uv[v * 2 + 1] * sy; if (j) c.lineTo(x, y); else c.moveTo(x, y); }
    c.closePath();
  }
  c.fill();
  return cv.toDataURL("image/png");
}

function Model3dModal({ root, pose, onRoot, stash, upload, open, model, pieces, groups, ro, onClose, onChange, onFill, onLay, onNewGroup, onVector }: {
  /** โมเดลทั้งชุด (ปิด + เปิด) สำหรับแท็บดัดทรง */ root: Lay3d | null; pose: "closed" | "open"; onRoot: (m: Lay3d, msg: string) => void; stash: SculptStash;
  upload: (blob: Blob, name: string) => Promise<string>; open: boolean; model: Lay3d | null; pieces: LayPiece[]; groups: LayGroup[]; ro: boolean; onClose: () => void; onChange: (m: Lay3d | null, msg: string) => void;
  onFill?: (pid: string, f: LayFill) => void; onNewGroup?: (pid: string) => void; onVector?: (f: File) => void; onLay?: (pids: string[], lay: boolean) => void;
}) {
  const t = useT();
  const [view, setView] = useState<"pair" | "test" | "drape" | "sculpt">("pair");
  const [fall, setFall] = useState<"drape" | "close">("drape");   // ในแท็บทิ้งตัว: ทิ้งตัว / ปิดปากกระเป๋า
  /** มีโมเดลเปิด/ปิดจาก CLO แล้ว = ใช้ของ CLO */ const canClose = pose === "closed" && !!model && (!model.open || !!model.close);
  const [sel, setSel] = useState<number | null>(null);          // ชิ้นใน 3D ที่เลือกอยู่
  const [selP, setSelP] = useState<string | null>(null);        // ชิ้นแบบตัดที่เลือก (ยังไม่ได้เลือกชิ้นใน 3D)
  const [showTiny, setShowTiny] = useState(false);
  const [layF, setLayF] = useState<"all" | "lay" | "off">("all");   // กรองการ์ดชิ้นแบบตัด
  const [picked, setPicked] = useState<Set<string>>(new Set());    // ติ๊กหลายการ์ด
  const [mPicked, setMPicked] = useState<Set<string>>(new Set());  // ติ๊กหลายชิ้นในโมเดล (key = เลขชิ้น)
  const [parts, setParts] = useState<Bag3dPart[] | null | "err">(null);
  const [shapes, setShapes] = useState<ShapeMesh[] | null>(null);
  const vecRef = useRef<HTMLInputElement>(null);
  const letters = useMemo(() => new Map(pieces.map((p, i) => [p.id, letterOf(i)])), [pieces]);
  const colorOf = useMemo(() => { const m = new Map(pieces.map((p, i) => [p.id, PAIR[i % PAIR.length]])); return (id?: string | null) => (id ? m.get(id) ?? null : null); }, [pieces]);
  const texCache = useRef(new Map<string, HTMLCanvasElement>());
  const meshes = model?.meshes ?? [];
  const pieceOf = (m?: Lay3dMesh | null) => (m ? meshPiece(m, pieces) : null);
  /** จับคู่ชิ้น = ดูบนทรงเดิมเสมอ */ const flat = useMemo(() => (model?.drape ? { ...model, drape: undefined } : model), [model]);
  const hot = sel != null ? `m${sel}` : selP;
  const sig = JSON.stringify([model?.file, model?.meshes, view, hot, pieces.map((p) => [p.id, p.fill, p.skip]), groups]);
  useEffect(() => { if (!open) { setSel(null); setSelP(null); setPicked(new Set()); setMPicked(new Set()); } }, [open]);
  useEffect(() => {
    if (!open || !model?.file) { setShapes(null); return; }
    let ok = true;
    void loadShapes(model.file).then((s) => ok && setShapes(s), () => ok && setShapes(null));
    return () => { ok = false; };
  }, [open, model?.file]);
  useEffect(() => {
    if (!open) return;
    let ok = true;
    const look = (p: LayPiece) => {
      if (view === "pair") return { color: colorOf(p.id) ?? "#c7d2fe" };
      if (p.fill?.kind === "plain") return { color: p.fill.color };
      if (p.skip) return { color: "#cbd5e1" };   // ไม่วางบนผ้าลาย = เทา
      const k = letters.get(p.id) ?? "";
      let c = texCache.current.get(k); if (!c) { c = testTexture(k); texCache.current.set(k, c); }
      return { tex: c };
    };
    const meshLook: MeshLook = (f) => {
      if (view === "pair") return { color: OWN_FAB };
      if (f.kind !== "fabric") return defaultMeshLook(f, groups);
      let c = texCache.current.get("~"); if (!c) { c = testTexture(""); texCache.current.set("~", c); }
      return { tex: c };
    };
    void bagParts(flat, pieces, look, "#a1a1aa", hot, { meshLook }).then((r) => ok && setParts(r.parts), () => ok && setParts("err"));
    return () => { ok = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sig]);
  const thumbs = useMemo(() => (shapes ? shapes.map((s) => (s.idx.length ? meshThumb(s) : "")) : []), [shapes]);
  const aspects = useMemo(() => meshes.map((_, i) => { const b = shapes?.[i]?.uvBox; return b && b[1] > 0 ? b[0] / b[1] : null; }), [meshes, shapes]);
  const tiny = useMemo(() => new Set(tinyMeshes(meshes.map((m) => ({ area: m.area, piece: undefined })))), [meshes]);
  const twins = useMemo(() => meshTwins(meshes, shapes ? pairByPlace(shapes) : undefined), [meshes, shapes]);
  const tinyUnset = meshes.map((m, i) => (tiny.has(i) && !m.piece && twins[i] == null ? i : -1)).filter((i) => i >= 0);
  const matched = meshes.filter((m, i) => m.piece || twins[i] != null).length;
  /** ชิ้นแบบตัดของชั้นนี้ (ชั้นคู่ = ของชั้นหลัก) */
  const pieceAt = (i: number) => { const m = meshes[i]; if (!m) return null; const tw = !m.piece ? twins[i] : null; return pieceOf(tw != null ? meshes[tw] : m); };

  const setMeshes = (next: Lay3dMesh[], msg: string) => { if (model) onChange({ ...model, meshes: next }, msg); };
  const setMesh = (i: number, patch: Partial<Lay3dMesh>, msg: string) => setMeshes(meshes.map((m, j) => {
    if (j !== i) return m;
    const n: Lay3dMesh = { ...m, ...patch };
    for (const k of Object.keys(patch) as (keyof Lay3dMesh)[]) if (patch[k] === undefined) delete n[k];
    return n;
  }), msg);
  /** ค่าที่เปลี่ยนของชิ้นในโมเดล: "" = ล้าง · none = ไม่ใช่ผ้า · fabric = ผ้าไม่มีชิ้น (เก็บผ้าที่เลือกไว้) · อื่น = ชิ้นแบบตัด */
  const patchOf = (v: string): Partial<Lay3dMesh> => {
    const p = pieces.find((x) => x.id === v);
    return v === "" ? { piece: undefined, pname: undefined, by: undefined, fill: undefined }
      : v === "none" ? { piece: "none", pname: undefined, by: "user", fill: undefined }
      : v === MESH_FABRIC ? { piece: MESH_FABRIC, pname: undefined, by: "user" }
      : { piece: v, pname: p?.name, by: "user", fill: undefined };
  };
  const fillPatch = (f: LayFill): Partial<Lay3dMesh> => ({ piece: MESH_FABRIC, pname: undefined, by: "user", fill: f.kind === "fabric" ? undefined : f });
  const fillName = (f: LayFill) => (f.kind === "plain" ? t("สีพื้น", "Plain") : f.kind === "group" ? (groups.find((g) => g.key === f.group)?.name ?? t("กลุ่ม", "Group")) : t("ผ้าลาย", "Patterned"));
  /** ตั้งหลายชิ้นในโมเดลทีเดียว (ย้อนได้ครั้งเดียวด้วยปุ่มย้อนของหน้า) */
  const setMany = (ids: number[], patch: Partial<Lay3dMesh>, msg: string) => {
    const on = new Set(ids);
    setMeshes(meshes.map((m, j) => { if (!on.has(j)) return m; const n: Lay3dMesh = { ...m, ...patch }; for (const k of Object.keys(patch) as (keyof Lay3dMesh)[]) if (patch[k] === undefined) delete n[k]; return n; }), msg);
  };
  /** จับคู่แล้วไปชิ้นถัดไปที่ยังไม่จับ */
  const assign = (i: number, v: string) => {
    const p = pieces.find((x) => x.id === v);
    setMesh(i, patchOf(v), v === "" ? t("เอาการจับคู่ออกแล้ว", "Match cleared") : v === "none" ? t(`${meshes[i]?.name} = ไม่ใช่ผ้า`, `${meshes[i]?.name} = not fabric`) : v === MESH_FABRIC ? t(`${meshes[i]?.name} = ผ้า (ไม่มีชิ้นแบบตัด)`, `${meshes[i]?.name} = fabric (no pattern piece)`) : t(`${meshes[i]?.name} ↔ ${letters.get(v)} ${p?.name ?? ""}`, `${meshes[i]?.name} ↔ ${letters.get(v)} ${p?.name ?? ""}`));
    if (v === "" || v === MESH_FABRIC) return;
    const order = meshes.map((_, j) => j).filter((j) => (showTiny || !tiny.has(j)));
    const nx = [...order.filter((j) => j > i), ...order.filter((j) => j < i)].find((j) => !meshes[j].piece);
    setSel(nx ?? null);
  };
  const clickPiece = (pid: string) => {
    if (sel != null && model && !ro) { assign(sel, pid); return; }
    setSel(null); setSelP((x) => (x === pid ? null : pid));
  };
  const auto = () => {
    const r = rematchByShape(meshes, aspects, pieces);
    // ไฟล์เก่าที่อัปตอนยังไม่มีชิ้นแบบ = หน่วยผิด (พื้นที่เกิน/ขาดหลายสิบเท่า) จับคู่ไม่ได้ → บอกให้อัปไฟล์ซ้ำ
    const fa = meshes.reduce((s, m) => s + (m.area || 0), 0), pa = pieces.filter((p) => !p.skip).reduce((s, p) => s + pieceSewArea(p) * Math.max(1, p.count), 0);
    const offUnit = fa > 0 && pa > 0 && unitScale(fa, pa).scale !== 1;
    setMeshes(r.meshes, offUnit
      ? t(`จับคู่ได้ ${r.guessed} ชิ้น — หน่วยไฟล์ 3D ไม่ตรงกับแบบตัด กด "เปลี่ยนไฟล์" แล้วอัปไฟล์เดิมซ้ำ จะจับคู่ได้ครบขึ้น`, `Matched ${r.guessed} — the 3D file's unit doesn't fit the pattern. Use "Change file" and upload the same file again`)
      : t(`จับคู่อัตโนมัติจากรูปทรงแล้ว ${r.guessed} ชิ้น — ป้ายเหลือง = เดา ตรวจอีกที`, `Auto-matched ${r.guessed} pieces by shape — yellow = guess, please check`));
  };
  const tinyToNone = () => setMeshes(meshes.map((m, i) => (tinyUnset.includes(i) ? { ...m, piece: "none", by: "user" } : m)), t(`ตั้งชิ้นเล็ก ${tinyUnset.length} ชิ้นเป็น "ไม่ใช่ผ้า" แล้ว`, `${tinyUnset.length} tiny pieces set to "not fabric"`));

  const cur = sel != null ? meshes[sel] : null;
  const curP = cur && sel != null ? pieceAt(sel) : selP ? pieces.find((p) => p.id === selP) ?? null : null;
  const isForced = (p: LayPiece) => p.fill?.kind === "plain" || p.fill?.kind === "group";
  const nLay = pieces.filter((p) => !isForced(p) && !p.skip).length;
  const shownP = pieces.filter((p) => { const lay = !isForced(p) && !p.skip; return layF === "all" || (layF === "lay") === lay; });
  const togglePick = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const layMany = (lay: boolean) => { if (!onLay) return; onLay([...picked].filter((id) => { const p = pieces.find((x) => x.id === id); return p && !isForced(p); }), lay); setPicked(new Set()); };
  const fillLabel = (p: LayPiece) => (p.fill?.kind === "plain" ? t("สีพื้น", "Plain") : p.fill?.kind === "group" ? (groups.find((g) => g.key === (p.fill as { group: string }).group)?.name ?? t("กลุ่ม", "Group")) : t("ผ้าลาย", "Patterned"));
  const chip = (m: Lay3dMesh, i?: number) => (i != null && !m.piece && twins[i] != null) ? { c: "bg-slate-100 text-slate-600", l: t(`ผิวใน/ขอบของ ${meshes[twins[i]!]?.name}`, `Inner/edge of ${meshes[twins[i]!]?.name}`) }
    : m.piece === "none" ? { c: "bg-slate-100 text-slate-600", l: t("ไม่ใช่ผ้า", "Not fabric") }
    : m.piece === MESH_FABRIC ? { c: "bg-violet-50 text-violet-700", l: t(`ผ้า · ${fillName(meshFill(m))}`, `Fabric · ${fillName(meshFill(m))}`) }
    : !m.piece ? { c: "bg-amber-100 text-amber-800", l: t("ยังไม่จับคู่", "Not matched") }
    : m.by === "area" ? { c: "bg-amber-50 text-amber-700", l: t("เดา · ตรวจด้วย", "Guess · check") }
    : m.by === "user" ? { c: "bg-indigo-50 text-indigo-700", l: t("เลือกเอง", "Set by you") }
    : { c: "bg-emerald-50 text-emerald-700", l: t("ตรงชื่อ", "Name match") };
  const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  /** ปุ่ม 3 ทาง: ชิ้นแบบตัด / ผ้า (ไม่มีชิ้น) / ไม่ใช่ผ้า · m = ชิ้นที่ดู (หลายชิ้น = ตัวแรก) */
  const modeRow = (m: Lay3dMesh | null, onPick: (v: string) => void, onFillPick: (f: LayFill) => void) => {
    const mode = m?.piece === MESH_FABRIC ? "fab" : m?.piece === "none" ? "none" : "piece";
    return (
      <div className="flex w-full min-w-0 flex-col gap-1.5">
        <div className="flex w-full rounded-lg bg-slate-100 p-0.5" role="group" aria-label={t("ชิ้นนี้คืออะไร", "What is this piece")}>
          {([["piece", t("ชิ้นแบบตัด", "Pattern piece")], ["fab", t("ผ้า (ไม่มีชิ้น)", "Fabric (no piece)")], ["none", t("ไม่ใช่ผ้า", "Not fabric")]] as const).map(([k, l]) => (
            <button key={k} type="button" disabled={ro} aria-pressed={mode === k} className={`${seg(mode === k)} flex-1`}
              onClick={() => { if (k === "fab") onPick(MESH_FABRIC); else if (k === "none") onPick("none"); else if (mode !== "piece") onPick(""); }}>{l}</button>
          ))}
        </div>
        {mode === "piece" && (
          <select disabled={ro} value={m?.piece ?? ""} onChange={(e) => onPick(e.target.value)} aria-label={t("ชิ้นแบบตัด", "Pattern piece")} className="h-8 w-full min-w-0 rounded-md border border-slate-200 bg-white px-1 text-xs">
            <option value="">{t("— ยังไม่จับคู่ —", "— not matched —")}</option>
            {pieces.map((p) => <option key={p.id} value={p.id}>{letters.get(p.id)} · {p.name}</option>)}
          </select>
        )}
        {mode === "fab" && m && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-500">{t("ทำจาก", "Made of")}</span>
            <div className="overflow-x-auto"><FillCapsules value={meshFill(m)} groups={groups} ro={ro} onChange={onFillPick} /></div>
          </div>
        )}
        {mode === "none" && <div className="text-slate-500">{t("ทาสีอะไหล่ (ทอง · เงิน · ดำ) ตามที่ตั้งในแบบตัด", "Painted in the hardware colour set on the pattern")}</div>}
      </div>
    );
  };
  const mOrder = meshes.map((_, i) => String(i)).filter((k) => { const i = Number(k); return showTiny || !(tiny.has(i) || twins[i] != null) || sel === i; });
  const msm = useSelectMode({ order: mOrder, selected: mPicked, onChange: setMPicked, enabled: !ro && !!model });
  const mIds = [...mPicked].map(Number).filter((i) => i >= 0 && i < meshes.length);
  const mFirst = mIds.length ? meshes[mIds[0]] : null;
  const bulkPick = (v: string) => setMany(mIds, patchOf(v), v === "" ? t(`ล้างการจับคู่ ${mIds.length} ชิ้นแล้ว`, `Cleared ${mIds.length} pieces`) : v === "none" ? t(`ตั้ง ${mIds.length} ชิ้นเป็นไม่ใช่ผ้าแล้ว`, `${mIds.length} pieces set to not fabric`) : v === MESH_FABRIC ? t(`ตั้ง ${mIds.length} ชิ้นเป็นผ้า (ไม่มีชิ้นแบบตัด) แล้ว`, `${mIds.length} pieces set to fabric (no pattern piece)`) : t(`จับคู่ ${mIds.length} ชิ้นกับ ${letters.get(v) ?? ""}`, `${mIds.length} pieces matched to ${letters.get(v) ?? ""}`));
  const bulkFill = (f: LayFill) => setMany(mIds, fillPatch(f), t(`ตั้ง ${mIds.length} ชิ้นเป็นผ้า · ${fillName(f)} แล้ว`, `${mIds.length} pieces set to fabric · ${fillName(f)}`));
  const seg = (on: boolean) => `h-7 rounded-md px-2.5 text-xs ${on ? "bg-white font-medium text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`;

  return (
    <ERPModal open={open} onClose={onClose} title={t("โมเดล 3D ของแบบตัด", "Pattern 3D model")} size="xl" defaultExpanded={false}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5" role="group" aria-label={t("ดูแบบ", "View")}>
          <button type="button" onClick={() => setView("pair")} aria-pressed={view === "pair"} className={seg(view === "pair")}>{t("สีคู่", "Pair colours")}<span className="hidden sm:inline"> {t("(ดูการจับคู่)", "(matching)")}</span></button>
          <button type="button" onClick={() => setView("test")} aria-pressed={view === "test"} className={seg(view === "test")}>{t("ลายทดสอบ", "Test pattern")}<span className="hidden sm:inline"> {t("(ดูทิศผ้า)", "(direction)")}</span></button>
          {model && <button type="button" onClick={() => setView("drape")} aria-pressed={view === "drape"} className={seg(view === "drape")}>{t("ทิ้งตัว", "Drape")}<span className="hidden sm:inline"> {t("(แรงโน้มถ่วง)", "(gravity)")}</span></button>}
          {model && <button type="button" onClick={() => setView("sculpt")} aria-pressed={view === "sculpt"} className={seg(view === "sculpt")}>{t("ดัดทรง", "Shape")}<span className="hidden sm:inline"> {t("(ด้วยมือ)", "(by hand)")}</span></button>}
        </div>
        {model && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{t("จับคู่แล้ว", "Matched")} {matched}/{meshes.length}</span>}
        <span className="flex-1" />
        {!ro && onVector && <>
          <button type="button" onClick={() => vecRef.current?.click()} className={btn} title={t("เพิ่มชิ้นแบบตัดจากไฟล์ .ai .pdf .dxf .svg .eps — เพิ่มแล้วกดจับคู่ต่อได้เลย", "Add pattern pieces from .ai .pdf .dxf .svg .eps, then match")}><Icon value="i:vector-bezier" /> {t("แนบไฟล์ vector", "Attach vector file")}</button>
          <input ref={vecRef} type="file" accept={IMPORT_EXTS.map((e) => `.${e}`).join(",")} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onVector(f); e.target.value = ""; }} />
        </>}
        {!ro && model && <button type="button" onClick={auto} disabled={!pieces.length} className={btn} title={t("เดาจากพื้นที่ + สัดส่วนชิ้น · คู่ที่เลือกเอง/ตรงชื่อไม่ถูกแตะ", "Guess by area + proportions · your own picks are kept")}><Icon value="i:wand" /> {t("จับคู่อัตโนมัติ", "Auto-match")}</button>}
        {!ro && model && tinyUnset.length > 0 && <button type="button" onClick={tinyToNone} className={btn} title={t("ชิ้นที่เล็กกว่า 1% (ด้าย · ป้าย · ฝีเข็ม)", "Pieces under 1% (threads · labels · stitches)")}>{t(`ชิ้นเล็ก ${tinyUnset.length} → ไม่ใช่ผ้า`, `${tinyUnset.length} tiny → not fabric`)}</button>}
      </div>

      {view === "sculpt" && model && root ? <SculptPanel root={root} start={pose} onRoot={onRoot} stash={stash} pieces={pieces} groups={groups} ro={ro} upload={upload} /> : view === "drape" && model ? (
        <div className="space-y-3">
          {canClose && (
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5" role="group" aria-label={t("ท่าของกระเป๋า", "Bag motion")}>
              <button type="button" onClick={() => setFall("drape")} aria-pressed={fall === "drape"} className={seg(fall === "drape")}>{t("ทิ้งตัว", "Drape")}</button>
              <button type="button" onClick={() => setFall("close")} aria-pressed={fall === "close"} className={seg(fall === "close")}>{t("ปิดปากกระเป๋า", "Close the bag")}</button>
            </div>
          )}
          {canClose && fall === "close"
            ? <ClosePanel key={shapeFile(model)} model={model} pieces={pieces} groups={groups} ro={ro} upload={upload} onChange={onChange} />
            : <DrapePanel key={model.file} model={model} pieces={pieces} groups={groups} ro={ro} upload={upload} onChange={onChange} />}
        </div>
      ) : (
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-2">
          {parts === "err" ? <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">{t("โหลดโมเดลไม่ได้ กรุณาลองใหม่", "Couldn't load the model — please try again")}</div>
            : parts === null ? <LoadingState />
            : parts.length === 0 ? <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 p-4 text-center text-sm text-slate-500">{t("ยังสร้างทรงไม่ได้ — ต้องมีชิ้นตัวกระเป๋าอย่างน้อย 1 ชิ้น", "No shape yet — needs at least one body piece")}</div>
            : <Bag3DView parts={parts} height={340} onPick={model ? (k) => { const i = Number(k.slice(1)); if (Number.isFinite(i)) { setSel(i); setSelP(null); } } : undefined} />}
          {!model && <p className="text-xs text-slate-500">{t("นี่คือทรงกล่องอัตโนมัติจากขนาดชิ้น — อัป GLB จาก CLO3D เพื่อให้ได้ทรงจริง", "This is the auto box shape from piece sizes — upload a GLB from CLO3D for the real shape")}</p>}

          {/* ชิ้นที่เลือก: จับคู่ · หมุน/พลิกผ้า · ชิ้นนี้ทำจาก */}
          {model && mIds.length > 0 && !ro ? (
            <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-2.5 text-xs">
              <SelectModeBar count={mIds.length} total={mOrder.length} onAll={msm.selectAll} onClear={msm.exit} unit={t("ชิ้น", "pieces")} />
              {modeRow(mFirst, bulkPick, bulkFill)}
            </div>
          ) : model && (cur && sel != null ? (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-2.5 text-xs">
              <div className="flex items-center gap-2">
                {thumbs[sel] ? <img src={thumbs[sel]} alt="" className="h-10 w-10 shrink-0 rounded bg-white" /> : null}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-slate-800" title={cur.name}>{cur.name}</div>
                  <div className="text-slate-500">~{Math.round(cur.area)} {t("ตร.ซม.", "cm²")}</div>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${chip(cur, sel).c}`}>{chip(cur, sel).l}</span>
                <button type="button" onClick={() => setSel(null)} aria-label={t("ปิด", "Close")} className="h-7 w-7 shrink-0 rounded-md text-slate-500 hover:bg-white"><Icon value="i:x" /></button>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                {modeRow(cur, (v) => assign(sel, v), (f) => setMesh(sel, fillPatch(f), t(`${cur.name} = ผ้า · ${fillName(f)}`, `${cur.name} = fabric · ${fillName(f)}`)))}
                {!ro && cur.piece && cur.piece !== "none" && <>
                  <button type="button" onClick={() => setMesh(sel, { rot: (((cur.rot ?? 0) + 1) % 4) as 0 | 1 | 2 | 3 || undefined }, t("หมุนผ้าบนชิ้น 90°", "Fabric turned 90°"))} title={t("หมุนผ้า 90°", "Turn fabric 90°")} aria-label={t("หมุนผ้า 90°", "Turn fabric 90°")} className="h-8 w-8 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"><Icon value="i:refresh" /></button>
                  <button type="button" onClick={() => setMesh(sel, { flip: cur.flip ? undefined : true }, t("พลิกผ้าบนชิ้น", "Fabric flipped"))} title={t("พลิกผ้า (กระจก)", "Mirror fabric")} aria-label={t("พลิกผ้า", "Mirror fabric")} className={`h-8 w-8 rounded-md border ${cur.flip ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="i:arrows-exchange" /></button>
                </>}
              </div>
              {cur.piece === MESH_FABRIC && <div className="mt-1.5 text-slate-500">{t("ไม่นับเป็นชิ้นที่ต้องวางบนผ้า และไม่คิดเป็นผ้าที่ใช้ · ผ้าลาย = ปูลายต่อเนื่องในภาพ 3D", "Not laid on the fabric and not counted in usage · patterned = continuous print in 3D")}</div>}
              {!cur.piece && twins[sel] == null && <div className="mt-1.5 text-indigo-800">{t("กดรูปชิ้นแบบตัดทางขวา เพื่อจับคู่กับชิ้นนี้", "Tap a pattern piece on the right to match it")}</div>}
            </div>
          ) : <div className="rounded-xl border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-500">{t("กดชิ้นบนโมเดล หรือรูปชิ้นข้างล่าง → แล้วกดรูปชิ้นแบบตัดทางขวา = จับคู่", "Tap a piece on the model or below → then tap a pattern piece on the right to match")}</div>)}

          {/* ชิ้นนี้ทำจาก (ของชิ้นแบบตัด · มีผลกับทุกแผนที่ใช้แบบนี้) */}
          {curP && onFill && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-xs">
              <span className="text-slate-500">{letters.get(curP.id)} · {curP.name} {t("ทำจาก", "is made of")}</span>
              <div className="overflow-x-auto"><FillCapsules value={curP.fill ?? { kind: "fabric" }} groups={groups} ro={ro} onChange={(f) => onFill(curP.id, f)} onNewGroup={onNewGroup ? () => onNewGroup(curP.id) : undefined} /></div>
            </div>
          )}

          {/* ชิ้นในโมเดล = รูปเส้นรอบชิ้น */}
          {model && (
            <div>
              <div className="mb-1 flex items-center gap-2 text-xs text-slate-500">
                <span>{t("ชิ้นในโมเดล", "Model pieces")}</span>
                {(tiny.size > 0 || twins.some((x) => x != null)) && <button type="button" onClick={() => setShowTiny((x) => !x)} className="text-indigo-700 hover:underline">{showTiny ? t("ซ่อนชิ้นเล็ก/ผิวใน", "Hide tiny/inner") : t(`แสดงชิ้นเล็ก/ผิวใน (${meshes.filter((_, i) => tiny.has(i) || twins[i] != null).length})`, `Show tiny/inner (${meshes.filter((_, i) => tiny.has(i) || twins[i] != null).length})`)}</button>}
              </div>
              <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
                {meshes.map((m, i) => {
                  if (!showTiny && (tiny.has(i) || twins[i] != null) && sel !== i) return null;
                  const pa = pieceAt(i), linked = !!m.piece || twins[i] != null;
                  const own = m.piece === MESH_FABRIC || (twins[i] != null && meshes[twins[i]!]?.piece === MESH_FABRIC);
                  const c = m.piece === "none" ? "#94a3b8" : own ? OWN_FAB : colorOf(pa?.id);
                  const ticked = mPicked.has(String(i));
                  return (
                    <div key={i} className="relative">
                    <button type="button" onClick={(e) => { if (msm.mode) { msm.pick(String(i), e); return; } setSel(i); setSelP(null); }} {...msm.pressProps(String(i))} title={`${m.name} · ${chip(m, i).l}`} aria-pressed={sel === i}
                      className={`relative h-11 w-11 shrink-0 rounded-lg border-2 bg-white p-0.5 ${sel === i ? "ring-2 ring-indigo-500 ring-offset-1" : ""} ${!linked ? "border-dashed border-amber-400" : ""}`} style={linked ? { borderColor: c ?? undefined } : undefined}>
                      {thumbs[i] ? <img src={thumbs[i]} alt={m.name} className="h-full w-full object-contain" /> : <span className="text-[10px] text-slate-500">{i + 1}</span>}
                      {pa && <span className="absolute -right-1 -top-1 rounded-full px-1 text-[10px] font-semibold text-white" style={{ background: c ?? "#64748b" }}>{letters.get(pa.id) ?? ""}</span>}
                      {own && <span className="absolute -right-1 -top-1 rounded-full px-1 text-[10px] font-semibold text-white" style={{ background: OWN_FAB }}>{t("ผ้า", "Fab")}</span>}
                    </button>
                    {!ro && <input type="checkbox" checked={ticked} onClick={(e) => e.stopPropagation()} onChange={(e) => msm.pick(String(i), e.nativeEvent as MouseEvent)} aria-label={t("เลือกชิ้นนี้", "Select this piece")}
                      className={`absolute -bottom-1 -left-1 h-4 w-4 accent-indigo-600 ${ticked || msm.mode ? "" : "opacity-40 hover:opacity-100"}`} />}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* ชิ้นแบบตัด (จากไฟล์ vector) — กดเพื่อจับคู่ */}
        <div className="min-w-0">
          <div className="mb-1.5 text-xs text-slate-500">{sel != null && model ? t("กดชิ้นแบบตัด = จับคู่กับชิ้นที่เลือก", "Tap a pattern piece to match") : t("ชิ้นแบบตัด · กดเพื่อดูว่าอยู่ตรงไหนในโมเดล", "Pattern pieces · tap to see where it is")}</div>
          {pieces.length === 0 ? <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">{t("ยังไม่มีชิ้นแบบตัด — กด “แนบไฟล์ vector”", "No pattern pieces yet — use “Attach vector file”")}</div> : (
            <>
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              {([["all", t("ทั้งหมด", "All"), pieces.length], ["lay", t("วาง", "Lay"), nLay], ["off", t("ไม่วาง", "Not laid"), pieces.length - nLay]] as const).map(([k, l, n]) => (
                <button key={k} type="button" onClick={() => setLayF(k)} aria-pressed={layF === k}
                  className={`h-7 rounded-full border px-2.5 text-xs ${layF === k ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{l} {n}</button>
              ))}
            </div>
            {!ro && onLay && picked.size > 0 && (
              <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-lg bg-indigo-50 px-2 py-1.5 text-xs text-indigo-800">
                <span className="mr-auto">{t(`เลือก ${picked.size} ชิ้น`, `${picked.size} selected`)}</span>
                <button type="button" onClick={() => layMany(true)} className="h-7 rounded-md border border-indigo-200 bg-white px-2 hover:bg-indigo-100">{t("ตั้งเป็นวาง", "Set to lay")}</button>
                <button type="button" onClick={() => layMany(false)} className="h-7 rounded-md border border-indigo-200 bg-white px-2 hover:bg-indigo-100">{t("ตั้งเป็นไม่วาง", "Set to not laid")}</button>
                <button type="button" onClick={() => setPicked(new Set())} className="h-7 rounded-md px-2 hover:bg-indigo-100">{t("ล้าง", "Clear")}</button>
              </div>
            )}
            <div className="grid max-h-[560px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-2">
              {shownP.length === 0 && <div className="col-span-full rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">{t("ไม่มีชิ้นในตัวกรองนี้", "No pieces in this filter")}</div>}
              {shownP.map((p) => {
                const c = colorOf(p.id) ?? "#64748b";
                const n = meshes.filter((m) => meshPiece(m, pieces)?.id === p.id).length;
                const on = curP?.id === p.id;
                const forced = isForced(p), lay = !forced && !p.skip;
                return (
                  <div key={p.id} className={`relative flex flex-col items-center gap-1 rounded-xl border bg-white p-2 text-center text-xs ${on ? "ring-2 ring-indigo-500" : "border-slate-200"} ${lay ? "" : "opacity-60"}`}>
                    {!ro && onLay && <input type="checkbox" checked={picked.has(p.id)} onChange={() => togglePick(p.id)} aria-label={t("เลือกชิ้นนี้", "Select this piece")} className="absolute left-2 top-2 h-4 w-4 accent-indigo-600" />}
                    {!lay && <span className="absolute right-2 top-2 rounded bg-slate-100 px-1.5 text-[10px] text-slate-600">{t("ไม่วาง", "Not laid")}</span>}
                    <button type="button" onClick={() => clickPiece(p.id)} aria-pressed={on} className="flex w-full flex-col items-center gap-1 rounded-lg hover:bg-slate-50">
                      <PieceThumb piece={p} size={64} color={c} />
                      <span className="flex w-full items-center justify-center gap-1 truncate"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c }} /><b>{letters.get(p.id)}</b> <span className="truncate">{p.name}</span></span>
                      <span className="text-[11px] text-slate-500">{fillLabel(p)}{model ? ` · ${t(`ใน 3D ${n}/${Math.max(1, p.count)}`, `in 3D ${n}/${Math.max(1, p.count)}`)}` : ""}</span>
                    </button>
                    {onLay && (
                      <ToggleSwitch size="sm" tone="blue" on={lay} disabled={ro || forced} onChange={(v) => onLay([p.id], v)}
                        title={forced ? t("ชิ้นสีพื้น (กลุ่มวัสดุ) ไม่ต้องวางบนผ้า", "Plain / material-group pieces are never laid") : t("วาง = ต้องวางบนผ้าลาย · ไม่วาง = ไม่ขึ้นในรายการวาง", "Lay = must be laid on the patterned fabric · Not laid = left out of the lay list")}
                        label={<span className={`text-[11px] ${lay ? "text-indigo-700" : "text-slate-500"}`}>{lay ? t("วาง", "Lay") : t("ไม่วาง", "Not laid")}</span>} />
                    )}
                  </div>
                );
              })}
            </div>
            </>
          )}
        </div>
      </div>)}
    </ERPModal>
  );
}
