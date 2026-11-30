"use client";
/**
 * ✂️ โยนไฟล์แพทเทิร์น → เลือกชิ้น + เช็กขนาด ก่อนเพิ่มเข้าแบบตัด (เจ้าของขอ 2026-11-30)
 *   อ่านได้: .ai (บันทึกแบบ PDF Compatible) · .pdf (ทุกหน้า สูงสุด 10) · .dxf (AAMA/ASTM จาก CLO3D หรือเส้นล้วน) · .svg
 *     .ai/.pdf → lib/pdf-to-svg (MuPDF · โหลดตอนใช้) → lib/pattern-shape parseSvgShapes · .dxf → lib/pattern-dxf-import
 *   ขนาดอ่านจากไฟล์ (1:1) · ปรับทั้งไฟล์เป็น % · หรือ "วัดเส้นจริง 1 ชิ้น" ให้ระบบคิด % · แก้ทีละชิ้นได้ (ย่อ/ขยายตามสัดส่วน)
 *   ชื่อชิ้น: พิมพ์เองหรือเลือก (PIECE_NAMES) · ส่วนของกระเป๋า: เดาจากชื่อในไฟล์ก่อน ไม่รู้ = เดาจากรูปทรง (guessPieceTypes) · แก้ได้
 *   ชิ้นเล็กมาก (ตัวหนังสือ/รอยบาก) และกรอบหน้ากระดาษ = ไม่ติ๊กไว้ให้
 * ใช้ที่: components/fabric-lay/pattern-editor (ปุ่ม "โยนไฟล์")
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";
import {
  LAY_PARTS, MAX_COUNT, PIECE_NAMES, guessPartFromName, newId, partFromShapeType, partLabel, scalePctFromMeasure, scalePiece,
  type LayPart, type LayPiece,
} from "@/lib/fabric-lay";
import { moveShape, normalizeShape, parseSvgShapes, shapeBox, type Shape } from "@/lib/pattern-shape";
import { parseDxfPattern, type DxfUnit } from "@/lib/pattern-dxf-import";
import { guessPieceTypes } from "@/lib/pattern-import-assist";
import { PieceThumb } from "./piece-thumb";

type Raw = { shape: Shape; holes: Shape[]; name?: string; count?: number; allow?: number; page: number };
type Row = {
  id: string; src: string; shape: Shape; holes: Shape[]; w: number; h: number;
  name: string; part: LayPart; count: number; allow: number | null; on: boolean;
  /** เท่าที่ปรับเฉพาะชิ้นนี้ (ไม่ตั้ง = ใช้ % ทั้งไฟล์) */ k: number | null;
  flag: "small" | "frame" | null;
};
const r1 = (n: number) => Math.round(n * 10) / 10;
const SMALL = 3;          // ด้านยาวไม่ถึง 3 ซม. = น่าจะเป็นตัวหนังสือ / รอยบาก
const DXF_UNITS: { key: DxfUnit; th: string }[] = [{ key: "mm", th: "มิลลิเมตร" }, { key: "cm", th: "เซนติเมตร" }, { key: "inch", th: "นิ้ว" }];
const extOf = (f: File) => f.name.split(".").pop()?.toLowerCase() ?? "";
export const IMPORT_EXTS = ["ai", "pdf", "dxf", "svg"];

async function readRaw(file: File, unit: DxfUnit | null): Promise<{ raws: Raw[]; dxf: { unit: DxfUnit; detected: DxfUnit | null } | null; pages: number }> {
  const ext = extOf(file);
  if (ext === "dxf") {
    const r = parseDxfPattern(await file.text(), unit ?? undefined);
    if (!r) throw new Error("อ่านไฟล์ DXF ไม่ได้ — ต้องเป็น DXF แบบข้อความ (ASCII) เช่น ส่งออกจาก CLO3D เป็น DXF (AAMA/ASTM)");
    return { raws: r.pieces.map((p) => ({ shape: p.shape, holes: p.holes, name: p.name, count: p.count, allow: p.allow, page: 1 })), dxf: { unit: r.unit, detected: r.detected }, pages: 1 };
  }
  if (ext === "svg") {
    const r = parseSvgShapes(await file.text());
    return { raws: (r?.pieces ?? []).map((p) => ({ ...p, page: 1 })), dxf: null, pages: 1 };
  }
  if (ext === "ai" || ext === "pdf") {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { pdfPagesToSvg } = await import("@/lib/pdf-to-svg");
    let pages;
    try { pages = await pdfPagesToSvg(bytes, 10); }
    catch (e) {
      const m = e instanceof Error ? e.message : "";
      throw new Error(m.startsWith("โหลดตัวแปลง") ? m : ext === "ai" ? "เปิดไฟล์ .ai นี้ไม่ได้ — ใน Illustrator ให้ Save As แล้วติ๊ก \"Create PDF Compatible File\" หรือส่งออกเป็น PDF/SVG" : "เปิดไฟล์ PDF นี้ไม่ได้ — ไฟล์อาจเสียหรือมีรหัสผ่าน");
    }
    const raws: Raw[] = [];
    pages.forEach((pg, i) => { const r = parseSvgShapes(pg.svg); for (const p of r?.pieces ?? []) raws.push({ ...p, page: i + 1 }); });
    return { raws, dxf: null, pages: pages.length };
  }
  throw new Error("รองรับไฟล์ AI · PDF · DXF · SVG");
}

/** ติดธง: ชิ้นเล็กมาก · กรอบที่ล้อมชิ้นอื่นตั้งแต่ 2 ชิ้น (กรอบหน้ากระดาษ / artboard) */
function flagsOf(raws: Raw[]): Row["flag"][] {
  const boxes = raws.map((r) => ({ ...shapeBox(r.shape), page: r.page }));
  return boxes.map((b, i) => {
    if (Math.max(b.w, b.h) < SMALL) return "small";
    const inside = boxes.filter((o, j) => j !== i && o.page === b.page && Math.max(o.w, o.h) >= SMALL && o.x >= b.x - 0.01 && o.y >= b.y - 0.01 && o.x + o.w <= b.x + b.w + 0.01 && o.y + o.h <= b.y + b.h + 0.01).length;
    return inside >= 2 ? "frame" : null;
  });
}

function buildRows(raws: Raw[], file: File, takenBodies: number): Row[] {
  const flags = flagsOf(raws);
  const types = guessPieceTypes(raws.map((r, i) => (flags[i] ? { shape: { k: "rect", x: 0, y: 0, w: 1, h: 1 } as Shape } : { shape: r.shape, holes: r.holes })));
  const base = file.name.replace(/\.[a-z0-9]+$/i, "");
  let body = takenBodies, n = 0;
  return raws.map((r, i) => {
    const shape = normalizeShape(r.shape), b = shapeBox(r.shape);
    const fileName = (r.name ?? "").trim();
    const meaningful = fileName && !/^(pattern|piece|shape|path)?[\s_-]*\d+$/i.test(fileName);
    let part = meaningful ? guessPartFromName(fileName) : null;
    if (!part && !flags[i]) { part = partFromShapeType(types[i], body); }
    if (part === "front" || part === "back") body++;
    if (!flags[i]) n++;
    const name = meaningful ? fileName.slice(0, 80) : part && part !== "other" ? partLabel(part) : `${base} ${n}`;
    const holes = r.holes.map((h) => moveShape(h, -b.x, -b.y));   // รูปเจาะเลื่อนตามชิ้น (normalizeShape เลื่อนชิ้นมาเริ่มที่ 0,0)
    return {
      id: newId("r"), src: r.name || `${r.page > 1 ? `หน้า ${r.page} · ` : ""}รูปที่ ${i + 1}`, shape, holes, w: b.w, h: b.h,
      name, part: part ?? "other", count: Math.max(1, Math.min(MAX_COUNT, r.count ?? 1)), allow: r.allow ?? null,
      on: !flags[i], k: null, flag: flags[i],
    };
  });
}

export function PatternImportModal({ file, sizeLabel, takenBodies, room, onClose, onImport }: {
  file: File | null; sizeLabel: string; takenBodies: number;
  /** เพิ่มได้อีกกี่ชิ้น (เพดานต่อแบบตัด) */ room: number;
  onClose: () => void; onImport: (ps: LayPiece[]) => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pct, setPct] = useState("100");
  const [allow, setAllow] = useState("1");
  const [dxf, setDxf] = useState<{ unit: DxfUnit; detected: DxfUnit | null } | null>(null);
  const [pages, setPages] = useState(1);
  const [showSmall, setShowSmall] = useState(false);
  const [refRow, setRefRow] = useState("");
  const [realW, setRealW] = useState("");

  const load = async (f: File, unit: DxfUnit | null) => {
    setRows(null); setErr(null);
    try {
      const r = await readRaw(f, unit);
      if (!r.raws.length) throw new Error("ไม่พบรูปปิดในไฟล์นี้ — ชิ้นต้องเป็นเส้นปิด (ไม่ใช่รูปภาพ หรือเส้นที่ต่อไม่ครบวง)");
      const built = buildRows(r.raws, f, takenBodies);
      setRows(built); setDxf(r.dxf); setPages(r.pages);
      setRefRow(built.find((x) => !x.flag)?.id ?? "");
    } catch (e) { setErr(e instanceof Error ? e.message : "เปิดไฟล์ไม่สำเร็จ"); }
  };
  useEffect(() => {
    if (!file) return;
    setPct("100"); setAllow("1"); setShowSmall(false); setRealW("");
    void load(file, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  const k = Math.max(0.01, (Number(pct) || 100) / 100);
  const isDxf = !!dxf;
  const setRow = (id: string, patch: Partial<Row>) => setRows((rs) => rs && rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const main = (rows ?? []).filter((r) => !r.flag);
  const extra = (rows ?? []).filter((r) => r.flag);
  const picked = (rows ?? []).filter((r) => r.on);
  const over = picked.length > room;
  const measure = () => {
    const r = rows?.find((x) => x.id === refRow);
    const p = r ? scalePctFromMeasure(r.w, Number(realW)) : null;
    if (!p || p < 1 || p > 10000) return;
    setPct(String(p)); setRows((rs) => rs && rs.map((x) => ({ ...x, k: null })));
  };
  const confirm = () => {
    if (!rows || !picked.length || over) return;
    const a = Math.max(0, Math.min(5, Number(allow) || 0));
    onImport(picked.map((r) => {
      const f = r.k ?? k;
      const sc = scalePiece({ shape: r.shape, holes: r.holes }, f);
      const p: LayPiece = {
        id: newId("p"), part: r.part, name: r.name.trim() || partLabel(r.part), shape: normalizeShape(sc.shape), count: r.count, mirror: false,
        allow: isDxf && r.allow != null ? Math.min(5, r.allow) : a, src: isDxf ? "dxf" : "svg",
      };
      if (sc.holes?.length) p.holes = sc.holes;
      return p;
    }));
  };

  const title = file ? `เลือกชิ้นจาก ${file.name}` : "เลือกชิ้น";
  return (
    <ERPModal open={!!file} onClose={onClose} title={title} size="xl"
      description={`เพิ่มเข้าไซส์ ${sizeLabel} · ติ๊กชิ้นที่จะเอา · ขนาดอ่านจากไฟล์ (1:1) ปกติตรงอยู่แล้ว ปรับได้ถ้าไฟล์ถูกย่อไว้`}
      footer={<div className="flex w-full flex-wrap items-center justify-between gap-2">
        <span className={`text-xs ${over ? "text-rose-600" : "text-slate-500"}`}>{over ? `แบบตัดนี้เพิ่มได้อีก ${room} ชิ้น — เอาติ๊กออกบ้าง` : `เลือก ${picked.length} ชิ้น`}</span>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">ยกเลิก</button>
          <button type="button" disabled={!picked.length || over} onClick={confirm} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40">เพิ่ม {picked.length} ชิ้นเข้าไซส์ {sizeLabel}</button>
        </div>
      </div>}>
      {err ? <ErrorState title={err} onRetry={file ? () => void load(file, dxf?.unit ?? null) : undefined} /> : !rows ? <LoadingState label={file && ["ai", "pdf"].includes(extOf(file)) ? "กำลังอ่านเส้นจากไฟล์ (ครั้งแรกโหลดตัวแปลง ~10MB)…" : "กำลังอ่านไฟล์…"} /> : (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-slate-50 p-2 text-xs">
            <span className="text-slate-500">เจอ {main.length} ชิ้น{pages > 1 ? ` จาก ${pages} หน้า` : ""}{extra.length ? ` · ชิ้นเล็ก/กรอบ ${extra.length}` : ""}</span>
            {isDxf && dxf && (
              <label className="flex items-center gap-1">หน่วยในไฟล์
                <select value={dxf.unit} onChange={(e) => file && void load(file, e.target.value as DxfUnit)} className="h-7 rounded border border-slate-200 bg-white px-1">
                  {DXF_UNITS.map((u) => <option key={u.key} value={u.key}>{u.th}{dxf.detected === u.key ? " (ตามไฟล์)" : ""}</option>)}
                </select>
              </label>
            )}
            <label className="flex items-center gap-1">ปรับทั้งไฟล์
              <input type="number" min={1} max={10000} step={0.1} value={pct} onChange={(e) => { setPct(e.target.value); setRows((rs) => rs && rs.map((x) => ({ ...x, k: null }))); }} className="h-7 w-20 rounded border border-slate-200 bg-white px-1 text-right tabular-nums" />%
            </label>
            {!isDxf && (
              <label className="flex items-center gap-1" title="เส้นในไฟล์ = เส้นเย็บ (ขนาดสำเร็จ) · ใส่ 0 ถ้าเส้นในไฟล์เป็นเส้นตัดที่รวมเผื่อแล้ว">เผื่อเย็บรอบชิ้น
                <input type="number" min={0} max={5} step={0.1} value={allow} onChange={(e) => setAllow(e.target.value)} className="h-7 w-14 rounded border border-slate-200 bg-white px-1 text-right" /> ซม.
              </label>
            )}
          </div>
          {main.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-slate-300 p-2 text-xs">
              <span className="font-medium text-slate-600">วัดเส้นจริง 1 ชิ้น:</span>
              <select value={refRow} onChange={(e) => setRefRow(e.target.value)} className="h-7 max-w-[12rem] rounded border border-slate-200 bg-white px-1">
                {main.map((r) => <option key={r.id} value={r.id}>{r.name} (ไฟล์ {r1(r.w)} ซม.)</option>)}
              </select>
              <span>กว้างจริง</span>
              <input type="number" min={0.1} step={0.1} value={realW} onChange={(e) => setRealW(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") measure(); }} className="h-7 w-20 rounded border border-slate-200 bg-white px-1 text-right" placeholder="ซม." />
              <button type="button" onClick={measure} disabled={!(Number(realW) > 0)} className="h-7 rounded border border-indigo-200 bg-white px-2 text-indigo-700 hover:bg-indigo-50 disabled:opacity-40">คำนวณ %</button>
              <span className="text-slate-400">ระบบย่อ/ขยายทุกชิ้นตามนี้</span>
            </div>
          )}

          <datalist id="fl-piece-names">{PIECE_NAMES.map((n) => <option key={n} value={n} />)}</datalist>
          <div className="hidden grid-cols-[24px_52px_minmax(0,1.3fr)_minmax(0,1fr)_170px_64px] gap-2 px-1 text-xs text-slate-500 md:grid">
            <span /><span /><span>ชื่อชิ้น (พิมพ์หรือเลือก)</span><span>ส่วนของกระเป๋า</span><span>กว้าง × สูง (ซม.)</span><span>จำนวน</span>
          </div>
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {main.map((r) => <RowView key={r.id} r={r} k={k} onChange={(p) => setRow(r.id, p)} />)}
            {!main.length && <p className="p-3 text-xs text-slate-500">ไม่เจอชิ้นขนาดปกติ — ดูในชิ้นเล็ก/กรอบด้านล่าง</p>}
          </div>
          {extra.length > 0 && (
            <div>
              <button type="button" onClick={() => setShowSmall((v) => !v)} className="text-xs text-slate-500 hover:underline">
                {showSmall ? "ซ่อน" : "ดู"}ชิ้นเล็ก / ตัวหนังสือ / กรอบหน้า {extra.length} รายการ (ไม่ได้ติ๊กไว้)
              </button>
              {showSmall && <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">{extra.map((r) => <RowView key={r.id} r={r} k={k} onChange={(p) => setRow(r.id, p)} />)}</div>}
            </div>
          )}
        </div>
      )}
    </ERPModal>
  );
}

function RowView({ r, k, onChange }: { r: Row; k: number; onChange: (p: Partial<Row>) => void }) {
  const f = r.k ?? k;
  const W = r1(r.w * f), H = r1(r.h * f);
  const [w, setW] = useState(String(W)), [h, setH] = useState(String(H));
  useEffect(() => { setW(String(W)); setH(String(H)); }, [W, H]);
  const commit = (v: string, side: "w" | "h") => {
    const n = Number(v), base = side === "w" ? r.w : r.h;
    if (n > 0 && n <= 500 && base > 0) onChange({ k: n / base }); else { setW(String(W)); setH(String(H)); }
  };
  const thumb = useMemo<LayPiece>(() => ({ id: r.id, part: r.part, name: r.name, shape: r.shape, holes: r.holes, count: 1, mirror: false, allow: 0, src: "svg" }), [r.id, r.part, r.name, r.shape, r.holes]);
  const inp = "h-8 w-full rounded border border-slate-200 bg-white px-1.5 text-sm";
  return (
    <div className={`grid grid-cols-[24px_52px_minmax(0,1fr)] items-start gap-2 p-2 md:grid-cols-[24px_52px_minmax(0,1.3fr)_minmax(0,1fr)_170px_64px] md:items-center ${r.on ? "" : "bg-slate-50/60"}`}>
      <input type="checkbox" checked={r.on} onChange={(e) => onChange({ on: e.target.checked })} className="mt-2 h-4 w-4 md:mt-0" aria-label={`เลือก ${r.name}`} />
      <PieceThumb piece={thumb} size={48} />
      <div className="min-w-0 space-y-1 md:contents">
        <div className="min-w-0">
          <div className="truncate text-[11px] text-slate-400">{r.src}{r.flag === "small" ? " · เล็กมาก อาจเป็นตัวหนังสือ/รอยบาก" : r.flag === "frame" ? " · น่าจะเป็นกรอบหน้า" : ""}</div>
          <input list="fl-piece-names" value={r.name} onChange={(e) => onChange({ name: e.target.value.slice(0, 80) })} placeholder="ชื่อชิ้น" className={inp} />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_64px] gap-1 md:contents">
          <select value={r.part} onChange={(e) => onChange({ part: e.target.value as LayPart })} className={inp} aria-label="ส่วนของกระเป๋า">
            {LAY_PARTS.map((x) => <option key={x.key} value={x.key}>{x.th}</option>)}
          </select>
          <span className="contents md:hidden"><input type="number" min={1} max={MAX_COUNT} value={r.count} onChange={(e) => onChange({ count: Math.max(1, Math.min(MAX_COUNT, Math.round(Number(e.target.value) || 1))) })} className={inp} aria-label="จำนวน" /></span>
        </div>
        <div className="flex items-center gap-1">
          <input value={w} onChange={(e) => setW(e.target.value)} onBlur={() => commit(w, "w")} onKeyDown={(e) => { if (e.key === "Enter") commit(w, "w"); }} className={`${inp} w-16 text-right tabular-nums`} aria-label="กว้าง ซม." />
          <span className="text-slate-400">×</span>
          <input value={h} onChange={(e) => setH(e.target.value)} onBlur={() => commit(h, "h")} onKeyDown={(e) => { if (e.key === "Enter") commit(h, "h"); }} className={`${inp} w-16 text-right tabular-nums`} aria-label="สูง ซม." />
          {r.k != null && <button type="button" onClick={() => onChange({ k: null })} title="กลับไปใช้ % ทั้งไฟล์" className="text-[11px] text-indigo-600 hover:underline">คืน</button>}
        </div>
        <input type="number" min={1} max={MAX_COUNT} value={r.count} onChange={(e) => onChange({ count: Math.max(1, Math.min(MAX_COUNT, Math.round(Number(e.target.value) || 1))) })} className={`${inp} hidden md:block`} aria-label="จำนวน" />
      </div>
    </div>
  );
}
