"use client";
/**
 * ✂️ แบบตัดของสินค้า 1 ตัว (/master/fabric-lay/patterns/<id>)
 *   ชิ้นแบบ: เลือกว่าเป็นส่วนไหน (หน้า/หลัง/ข้าง/…) · ขนาดสำเร็จ (ยืดได้) · จำนวนชิ้น · คู่ซ้าย-ขวา (พลิกให้เอง) · เผื่อเย็บ · โน้ต
 *   เพิ่มชิ้น: สี่เหลี่ยม (ใส่ขนาด) · โยนไฟล์ SVG/DXF (รูปทรงจริง · lib/pattern-shape + lib/pattern-dxf-import) · รูป PNG/JPG (เป็นรูปอ้างอิง + ใส่ขนาด)
 *            · ดึงจากสตูดิโอแพทเทิร์น (/api/pattern-projects — ชิ้น/จำนวน/เผื่อเย็บตามแพทเทิร์น)
 *   แก้ได้ทุกช่อง · ย้อนกลับ/ทำซ้ำ (Ctrl+Z / Ctrl+Y) · บันทึก (Ctrl+S) · ออกโดยไม่บันทึก = เตือน
 */
import { useSaveShortcut } from "@/components/save-bar/use-save-shortcut";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";
import {
  LAY_PARTS, MAX_COUNT, guessPartFromName, pieceCodes, withAutoNames, viewsOf, type BagView, type LayGroup, type LayHardware, MAX_PIECES, MAX_SIZES, newId, piecesOfSize, rectShape, scalePiece, sizeTabs,
  type LayPart, type LayPiece, type LaySize,
} from "@/lib/fabric-lay";
import { cleanShape, fitShape, normalizeShape, shapeBox, type Shape } from "@/lib/pattern-shape";
import { PieceThumb } from "./piece-thumb";
import { IMPORT_EXTS, PatternImportModal } from "./import-modal";
import { useAsk } from "./ask-modal";
import { BagViewsEditor, CalloutPreview } from "./bag-views";
import { FillEditor, GroupManager, HardwareEditor } from "./fill-editor";
import { SelectModeBar, useSelectMode } from "@/components/select-mode";
import { RecordFilesField, uploadRecordFile } from "@/components/record-files";
import { API, HOME, api, shrinkToJpeg, studioThumbUrl, uploadImage, useLeaveGuard, type Pattern } from "./shared";

type Doc = { name: string; note: string; bag_views: BagView[]; pieces: LayPiece[]; sizes: LaySize[]; hardware: LayHardware | null; groups: LayGroup[] };
const r1 = (n: number) => Math.round(n * 10) / 10;
const key = (d: Doc) => JSON.stringify(d);

export function PatternEditor({ id }: { id: string }) {
  const toast = useToast();
  const canEdit = usePermission("fabric_lay.edit");
  const [row, setRow] = useState<Pattern | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const past = useRef<Doc[]>([]), future = useRef<Doc[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [studio, setStudio] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [cur, setCur] = useState("");          // ไซส์ที่เปิดอยู่ (key)
  const [ask, askNode] = useAsk();
  const [viewKey, setViewKey] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filesTick, setFilesTick] = useState(0);   // เก็บไฟล์ต้นฉบับแล้ว → โหลดกล่องไฟล์ใหม่   // ติ๊กหลายชิ้น (ตั้งพร้อมกัน)   // รูปด้านที่เปิดอยู่ (ลูกศรสดใช้ด้านเดียวกัน)             // ป๊อปถามค่า (ของกลาง ERPModal — แทน window.prompt)
  const [, force] = useState(0);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const p = await api<Pattern>(`${API}/patterns/${id}`);
      const d: Doc = migrateGroups({ name: p.name, note: p.note ?? "", bag_views: viewsOf(p), pieces: p.pieces ?? [], sizes: p.sizes ?? [], hardware: p.defaults?.hardware ?? null, groups: p.defaults?.groups ?? [] });
      setRow(p); setDoc(d); setSaved(key(d)); past.current = []; future.current = [];
      setCur((c) => (sizeTabs(d.sizes).some((s) => s.key === c) ? c : sizeTabs(d.sizes)[0].key));
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  const dirty = !!doc && key(doc) !== saved;
  useLeaveGuard(dirty);

  const apply = (fn: (d: Doc) => Doc) => {
    if (!doc) return;
    past.current.push(doc); if (past.current.length > 100) past.current.shift();
    future.current = [];
    setDoc(fn(doc));
  };
  const undo = () => { const p = past.current.pop(); if (!p || !doc) return; future.current.push(doc); setDoc(p); };
  const redo = () => { const f = future.current.pop(); if (!f || !doc) return; past.current.push(doc); setDoc(f); };
  const setPiece = (pid: string, patch: Partial<LayPiece>) => apply((d) => ({ ...d, pieces: d.pieces.map((p) => (p.id === pid ? { ...p, ...patch } : p)) }));
  /** เพิ่มชิ้นเข้าไซส์ที่เปิดอยู่ */
  const addPieces = (ps: LayPiece[]) => {
    if (!ps.length || !doc) return;
    const room = MAX_PIECES - doc.pieces.length;
    if (room <= 0) { toast.warning(`แบบตัด 1 แบบมีได้ไม่เกิน ${MAX_PIECES} ชิ้น (ทุกไซส์รวมกัน)`); return; }
    const add = ps.slice(0, room).map((p) => { const q = { ...p }; if (cur) q.size = cur; else delete q.size; return q; });
    apply((d) => ({ ...d, pieces: [...d.pieces, ...add] }));
    toast.action(`เพิ่ม ${add.length} ชิ้นเข้าไซส์ ${curLabel} แล้ว${add.length < ps.length ? ` (เต็มเพดาน ตัด ${ps.length - add.length} ชิ้น)` : ""}`, "ย้อนกลับ", () => keyRef.current.undo());
  };
  const removePiece = (p: LayPiece) => { apply((d) => ({ ...d, pieces: d.pieces.filter((x) => x.id !== p.id) })); toast.undo(`ลบชิ้น ${p.name} แล้ว`, () => keyRef.current.undo()); };
  /** เลื่อนชิ้นขึ้น/ลง ภายในไซส์เดียวกัน */
  const move = (pid: string, dir: -1 | 1) => apply((d) => {
    const mine = piecesOfSize(d.pieces, cur);
    const i = mine.findIndex((p) => p.id === pid), j = i + dir;
    if (i < 0 || j < 0 || j >= mine.length) return d;
    const ps = [...d.pieces], a = ps.indexOf(mine[i]), b = ps.indexOf(mine[j]);
    [ps[a], ps[b]] = [ps[b], ps[a]];
    return { ...d, pieces: ps };
  });

  // ── ไซส์ ──
  const tabs = sizeTabs(doc?.sizes);
  const curLabel = tabs.find((s) => s.key === cur)?.label ?? tabs[0].label;
  const dupSize = (list: LaySize[], v: string, skip?: string) => list.some((s) => s.key !== skip && s.label.toLowerCase() === v.toLowerCase());
  const addSize = async () => {
    if (!doc) return;
    if (tabs.length >= MAX_SIZES) { toast.warning(`แบบตัด 1 แบบมีได้ไม่เกิน ${MAX_SIZES} ไซส์`); return; }
    const firstTime = !doc.sizes.length;   // ครั้งแรก: ตั้งชื่อไซส์ของชิ้นที่มีอยู่ด้วย
    const r = await ask({
      title: "เพิ่มไซส์", description: firstTime ? "ชิ้นที่มีอยู่ตอนนี้จะอยู่ในไซส์แรก" : undefined, okLabel: "เพิ่มไซส์",
      fields: [
        ...(firstTime ? [{ key: "first", label: "ชิ้นที่มีอยู่ตอนนี้เป็นไซส์", type: "text" as const, value: "M", list: ["S", "M", "L", "XL"] }] : []),
        { key: "name", label: "ชื่อไซส์ใหม่ (เช่น S · L · 30 ซม.)", type: "text", value: "", list: ["S", "M", "L", "XL"] },
      ],
      validate: (v) => {
        const base = firstTime ? [{ key: "", label: v.first }] : doc.sizes;
        if (firstTime && v.first.toLowerCase() === v.name.toLowerCase()) return "ชื่อไซส์ 2 ช่องต้องไม่ซ้ำกัน";
        return dupSize(base, v.name) ? `มีไซส์ "${v.name}" อยู่แล้ว` : null;
      },
    });
    if (!r) return;
    const sizes = firstTime ? [{ key: "", label: r.first.slice(0, 30) }] : doc.sizes;
    const v = r.name.slice(0, 30);
    const k = newId("s");
    apply((d) => ({ ...d, sizes: [...sizes, { key: k, label: v }] }));
    setCur(k);
    toast.action(`เพิ่มไซส์ ${v} แล้ว — โยนไฟล์ของไซส์นี้ หรือคัดลอกจากไซส์อื่น`, "ย้อนกลับ", () => keyRef.current.undo());
  };
  const renameSize = async () => {
    if (!doc) return;
    const r = await ask({ title: "เปลี่ยนชื่อไซส์", okLabel: "บันทึกชื่อ", fields: [{ key: "name", label: "ชื่อไซส์", type: "text", value: curLabel, list: ["S", "M", "L", "XL"] }],
      validate: (x) => (dupSize(tabs, x.name, cur) ? `มีไซส์ "${x.name}" อยู่แล้ว` : null) });
    const v = r?.name.slice(0, 30);
    if (!v || v === curLabel) return;
    const sizes = doc.sizes.length ? doc.sizes : [{ key: "", label: curLabel }];
    apply((d) => ({ ...d, sizes: sizes.map((s) => (s.key === cur ? { ...s, label: v } : s)) }));
  };
  const removeSize = () => {
    if (!doc || tabs.length < 2) return;
    const n = piecesOfSize(doc.pieces, cur).length;
    const left = doc.sizes.filter((s) => s.key !== cur);
    apply((d) => ({ ...d, sizes: left, pieces: d.pieces.filter((p) => (p.size ?? "") !== cur) }));
    setCur(left[0].key);
    toast.undo(`ลบไซส์ ${curLabel}${n ? ` และชิ้น ${n} ชิ้น` : ""} แล้ว (ยังไม่บันทึก)`, () => { keyRef.current.undo(); setCur(cur); });
  };
  const copyFrom = (src: string, pct: number) => {
    if (!doc) return;
    const f = pct / 100;
    const ps = piecesOfSize(doc.pieces, src).map((p) => { const s = scalePiece(p, f); return { ...s, id: newId("p"), shape: normalizeShape(s.shape) }; });
    if (!ps.length) { toast.warning("ไซส์ต้นทางยังไม่มีชิ้น"); return; }
    addPieces(ps);
  };

  const save = async () => {
    if (!doc || !row) return;
    if (!doc.name.trim()) { toast.warning("ใส่ชื่อแบบตัด"); return; }
    setBusy("กำลังบันทึก…");
    try {
      const p = await api<Pattern>(`${API}/patterns/${row.id}`, { method: "PATCH", json: { name: doc.name.trim(), note: doc.note.trim() || null, bag_image: doc.bag_views[0]?.image ?? null, bag_views: doc.bag_views, sizes: doc.sizes, pieces: doc.pieces, defaults: { ...(doc.hardware ? { hardware: doc.hardware } : {}), ...(doc.groups.length ? { groups: doc.groups } : {}) } } });
      setRow(p); setSaved(key(doc)); toast.success("บันทึกแบบตัดแล้ว");
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    setBusy(null);
  };

  const keyRef = useRef({ undo, redo, save });
  keyRef.current = { undo, redo, save };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
      const k = e.code;
      if (!typing && k === "KeyZ" && !e.shiftKey) { e.preventDefault(); keyRef.current.undo(); force((n) => n + 1); }
      else if (!typing && (k === "KeyY" || (k === "KeyZ" && e.shiftKey))) { e.preventDefault(); keyRef.current.redo(); force((n) => n + 1); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  // Ctrl+S = บันทึก (ของกลาง useSaveShortcut · มีป๊อปเปิดทับ = ป๊อปได้บันทึกก่อน)
  useSaveShortcut(() => keyRef.current.save(), { enabled: dirty && !busy, active: canEdit });

  // ── เพิ่มชิ้น ──
  const addRect = async () => {
    const r = await ask({
      title: "เพิ่มชิ้นสี่เหลี่ยม", description: "ขนาดสำเร็จ (หลังเย็บ) — เผื่อเย็บตั้งในตารางทีหลังได้", okLabel: "เพิ่มชิ้น",
      fields: [
        { key: "w", label: "กว้าง", type: "number", value: 30, min: 0.5, max: 500, suffix: "ซม.", narrow: true },
        { key: "h", label: "ยาว", type: "number", value: 24, min: 0.5, max: 500, suffix: "ซม.", narrow: true },
        { key: "n", label: "จำนวน", type: "number", value: 1, min: 1, max: MAX_COUNT, step: 1, suffix: "ชิ้น", narrow: true },
      ],
    });
    if (!r) return;
    const w = Number(r.w), h = Number(r.h), count = Math.round(Number(r.n));
    const mine = piecesOfSize(doc?.pieces ?? [], cur);
    const part: LayPart = mine.some((p) => p.part === "front") ? (mine.some((p) => p.part === "back") ? "side" : "back") : "front";
    addPieces([{ id: newId("p"), part, name: "", shape: rectShape(w, h), count, mirror: false, allow: 1, src: "rect" }]);
  };
  const openFile = async (file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    try {
      if (IMPORT_EXTS.includes(ext)) {   // .ai .pdf .dxf .svg → หน้าต่างเลือกชิ้น + เช็กขนาด · เก็บไฟล์ต้นฉบับไว้ในแบบตัดด้วย (ไว้แก้ไข)
        setImportFile(file);
        if (row && canEdit && file.size <= 50 * 1024 * 1024) {
          uploadRecordFile({ entityType: "fabric_lay_patterns", entityId: row.id, file })
            .then(() => { setFilesTick((n) => n + 1); toast.info(`เก็บไฟล์ ${file.name} ไว้ในไฟล์ต้นฉบับแล้ว`); })
            .catch(() => toast.warning(`เก็บไฟล์ต้นฉบับ ${file.name} ไม่สำเร็จ — ชิ้นยังนำเข้าได้ตามปกติ`));
        } else if (file.size > 50 * 1024 * 1024) toast.warning("ไฟล์ใหญ่เกิน 50MB — ไม่ได้เก็บไฟล์ต้นฉบับ (ชิ้นยังนำเข้าได้)");
      }
      else if (file.type.startsWith("image/")) {
        setBusy("กำลังอัปรูปชิ้น…");
        const s = await shrinkToJpeg(file, 1600);
        const ref = await uploadImage(s.blob, "fabric-lay-piece.jpg");
        setBusy(null);
        const r = await ask({ title: "ขนาดจริงของชิ้นในรูป", description: "ใส่ความกว้าง — ความยาวคิดตามสัดส่วนรูป", okLabel: "เพิ่มชิ้น",
          fields: [{ key: "w", label: "กว้าง (ขนาดสำเร็จ)", type: "number", value: 30, min: 0.5, max: 500, suffix: "ซม." }] });
        if (!r) return;
        const w = Number(r.w);
        const h = r1((w * s.h) / s.w);
        addPieces([{ id: newId("p"), part: "other", name: file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 80), shape: rectShape(w, h), count: 1, mirror: false, allow: 1, src: "image", ref }]);
        setBusy(null);
      } else toast.error("รองรับไฟล์ AI · PDF · DXF · SVG · PNG · JPG");
    } catch (e) { toast.error(e instanceof Error ? e.message : "เปิดไฟล์ไม่สำเร็จ"); setBusy(null); }
  };
  const uploadBag = async (file: File): Promise<string | null> => {
    setBusy("กำลังอัปรูปกระเป๋า…");
    try { const s = await shrinkToJpeg(file, 1600); return await uploadImage(s.blob, "fabric-lay-bag.jpg"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "อัปรูปไม่สำเร็จ"); return null; }
    finally { setBusy(null); }
  };

  const sm = useSelectMode({ order: doc ? piecesOfSize(doc.pieces, cur).map((p) => p.id) : [], selected: picked, onChange: setPicked, enabled: canEdit });   // ติ๊กหลายชิ้น (ต้องอยู่ก่อน return)
  if (err) return <div className="p-6"><ErrorState title={err} onRetry={() => void load()} /></div>;
  if (!doc || !row) return <div className="p-6"><LoadingState /></div>;
  const ro = !canEdit;
  const shown = piecesOfSize(doc.pieces, cur);
  const codes = pieceCodes(doc.pieces);
  const shownNamed = withAutoNames(shown);
  const groupCount = Object.fromEntries(doc.groups.map((g) => [g.key, doc.pieces.filter((p) => p.fill?.kind === "group" && p.fill.group === g.key).length]));
  const removeGroup = (key: string) => {
    const g = doc.groups.find((x) => x.key === key); if (!g) return;
    apply((d) => ({ ...d, groups: d.groups.filter((x) => x.key !== key), pieces: d.pieces.map((p) => (p.fill?.kind === "group" && p.fill.group === key ? { ...p, fill: undefined } : p)) }));
    toast.undo(`ลบกลุ่ม ${g.name} แล้ว — ชิ้นในกลุ่มกลับเป็นผ้าลาย`, () => keyRef.current.undo());
  };
  /** ตั้งหลายชิ้นพร้อมกัน (แบบ B) */
  const bulk = (patch: (p: LayPiece) => Partial<LayPiece>, msg: string) => {
    const ids = picked; if (!ids.size) return;
    apply((d) => ({ ...d, pieces: d.pieces.map((p) => (ids.has(p.id) ? { ...p, ...patch(p) } : p)) }));
    toast.action(`${msg} ${ids.size} ชิ้นแล้ว`, "ย้อนกลับ", () => keyRef.current.undo());
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`${HOME}?tab=patterns`} className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-100"><Icon value="i:arrow-left" /> แบบตัดทั้งหมด</Link>
        <span className="font-mono text-xs text-slate-500">{row.code}</span>
        {row.parent_code && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">{row.parent_code}</span>}
        {row.design_sheet_code && <span className="text-xs text-violet-700">ใบงาน {row.design_sheet_code}</span>}
        <span className="flex-1" />
        {canEdit && <>
          <button type="button" onClick={undo} disabled={!past.current.length} title="ย้อนกลับ (Ctrl+Z)" className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"><Icon name="arrow-back-up" /></button>
          <button type="button" onClick={redo} disabled={!future.current.length} title="ทำซ้ำ (Ctrl+Y)" className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"><Icon name="arrow-forward-up" /></button>
          <button type="button" onClick={() => void save()} disabled={!dirty || !!busy} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40">{busy ?? (dirty ? "บันทึก (Ctrl+S)" : "บันทึกแล้ว")}</button>
        </>}
      </div>

      <div className="grid gap-4 md:grid-cols-[300px_minmax(0,1fr)]">
        <div className="space-y-1">
          <BagViewsEditor views={doc.bag_views} pieces={shownNamed} ro={ro} cur={viewKey} setCur={setViewKey} ask={ask} upload={uploadBag} onToast={(m) => toast.info(m)}
            onChange={(v, msg) => { apply((d) => ({ ...d, bag_views: v })); if (msg) toast.action(msg, "ย้อนกลับ", () => keyRef.current.undo()); }} />
          <p className="text-[11px] text-slate-500">รูปแต่ละด้าน + หมุด ไปอยู่ใน JPEG ให้ AI — บอกว่าชิ้นไหนอยู่ตรงไหนของกระเป๋า (ไซส์ {curLabel})</p>
        </div>
        <div className="space-y-3">
          <label className="block"><span className="text-xs text-slate-500">ชื่อแบบตัด</span>
            <input disabled={ro} value={doc.name} onChange={(e) => apply((d) => ({ ...d, name: e.target.value }))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm font-medium" /></label>
          <label className="block"><span className="text-xs text-slate-500">โน้ต (เช่น วิธีเย็บ / ทิศลาย)</span>
            <textarea disabled={ro} value={doc.note} onChange={(e) => apply((d) => ({ ...d, note: e.target.value }))} rows={2} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 text-sm" /></label>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void addRect()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50"><Icon value="i:square" /> ชิ้นสี่เหลี่ยม</button>
              <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50"><Icon name="upload" /> โยนไฟล์ (AI · PDF · DXF/CLO3D · SVG · PNG)</button>
              <button type="button" onClick={() => setStudio(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-50 px-3 text-sm font-medium text-indigo-700 hover:bg-indigo-100"><Icon value="i:shopping-bag" /> ดึงจากสตูดิโอแพทเทิร์น</button>
              <input ref={fileRef} type="file" accept=".ai,.pdf,.dxf,.svg,image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void openFile(f); }} />
            </div>
          )}
        </div>
      </div>

      <CalloutPreview view={doc.bag_views.find((v) => v.key === viewKey) ?? doc.bag_views[0] ?? null} pieces={shownNamed} />

      <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
        <RecordFilesField entityType="fabric_lay_patterns" entityId={row.id} readonly={ro} title="ไฟล์ต้นฉบับ (ไว้แก้ไข)"
          description="ไฟล์ที่โยนเข้ามา (AI · PDF · DXF · SVG) เก็บไว้ให้เอง · ดาวน์โหลดไปแก้แล้วโยนใหม่ได้ · ไฟล์ละไม่เกิน 50MB" key={filesTick} />
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <span className="text-xs font-medium text-slate-600">สีอะไหล่ (ค่าเริ่มต้น)</span>
        <HardwareEditor value={doc.hardware} ro={ro} onChange={(h) => apply((d) => ({ ...d, hardware: h }))} />
        <span className="text-[11px] text-slate-400">หัวซิป · ห่วง · ตัวล็อก — แต่ละใบในแผนเปลี่ยนได้</span>
      </div>

      <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
        <div className="flex flex-wrap items-baseline gap-2"><span className="text-xs font-medium text-slate-600">กลุ่มวัสดุ (สีพื้น)</span><span className="text-[11px] text-slate-400">ตั้งสี + วัตถุดิบครั้งเดียว แล้วให้ชิ้นเลือกกลุ่ม · แก้กลุ่ม = ทุกชิ้นในกลุ่มเปลี่ยนตาม · แต่ละใบในแผนเปลี่ยนทั้งกลุ่มได้</span></div>
        <GroupManager groups={doc.groups} counts={groupCount} ro={ro} onChange={(g) => apply((d) => ({ ...d, groups: g }))} onRemove={removeGroup} />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-slate-500">ไซส์:</span>
        {tabs.map((s) => {
          const n = piecesOfSize(doc.pieces, s.key).length, on = s.key === cur;
          return <button key={s.key || "_"} type="button" onClick={() => setCur(s.key)} onDoubleClick={() => { if (canEdit && on) void renameSize(); }}
            className={`h-8 rounded-lg border px-3 text-xs ${on ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{s.label} · {n} ชิ้น</button>;
        })}
        {canEdit && <>
          <button type="button" onClick={() => void addSize()} className="inline-flex h-8 items-center gap-1 rounded-lg border border-dashed border-slate-300 px-3 text-xs text-slate-600 hover:bg-slate-50"><Icon name="plus" /> เพิ่มไซส์</button>
          {tabs.length > 1 && <button type="button" onClick={() => setCopyOpen(true)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50"><Icon name="copy" /> คัดลอกจากไซส์อื่น</button>}
          <button type="button" onClick={() => void renameSize()} title="เปลี่ยนชื่อไซส์ (หรือดับเบิลคลิกที่แท็บ)" aria-label="เปลี่ยนชื่อไซส์" className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><Icon name="pencil" /></button>
          {tabs.length > 1 && <button type="button" onClick={removeSize} title={`ลบไซส์ ${curLabel}`} aria-label="ลบไซส์" className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50"><Icon name="trash" /></button>}
        </>}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="hidden grid-cols-[64px_150px_minmax(0,1fr)_150px_70px_80px_80px_96px] gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-500 lg:grid">
          <span /> <span>ส่วนของกระเป๋า</span><span>ชื่อชิ้น / โน้ต</span><span>ขนาดสำเร็จ (ซม.)</span><span>จำนวน</span><span>คู่ซ้าย-ขวา</span><span>เผื่อเย็บ</span><span />
        </div>
        {!shown.length && <div className="p-6 text-center text-sm text-slate-500">ไซส์ {curLabel} ยังไม่มีชิ้นแบบ — เพิ่มชิ้นสี่เหลี่ยม · โยนไฟล์{tabs.length > 1 ? " · คัดลอกจากไซส์อื่น" : ""} · หรือดึงจากสตูดิโอแพทเทิร์น</div>}
        {!ro && sm.mode && (
          <div className="space-y-1.5 border-b border-slate-100 p-2">
            <SelectModeBar count={picked.size} total={shown.length} onAll={sm.selectAll} onClear={sm.exit} />
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500">ตั้ง {picked.size} ชิ้นเป็น:</span>
              <button type="button" onClick={() => bulk(() => ({ fill: undefined }), "ตั้งเป็นผ้าลาย")} className="h-7 rounded-md border border-slate-200 bg-white px-2 hover:bg-slate-50">ผ้าลาย</button>
              {doc.groups.map((g) => (
                <button key={g.key} type="button" onClick={() => bulk(() => ({ fill: { kind: "group", group: g.key } }), `ใส่กลุ่ม ${g.name}`)} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 hover:bg-slate-50">
                  <span className="h-3 w-3 rounded-full border border-slate-300" style={{ background: g.color }} />{g.name}
                </button>
              ))}
              <span className="mx-1 h-4 w-px bg-slate-200" />
              <button type="button" onClick={() => bulk(() => ({ skip: true }), "ติ๊กไม่ต้องวาง")} className="h-7 rounded-md border border-slate-200 bg-white px-2 hover:bg-slate-50">ไม่ต้องวางบนผ้า</button>
              <button type="button" onClick={() => bulk(() => ({ skip: undefined }), "เอาติ๊กไม่ต้องวางออก")} className="h-7 rounded-md border border-slate-200 bg-white px-2 hover:bg-slate-50">ต้องวาง</button>
            </div>
          </div>
        )}
        {shown.map((p, i) => <PieceRow key={p.id} p={p} code={codes.get(p.id) ?? ""} ro={ro} first={i === 0} last={i === shown.length - 1} groups={doc.groups}
          checked={picked.has(p.id)} onPick={(e) => sm.pick(p.id, e)}
          onChange={(patch) => setPiece(p.id, patch)} onRemove={() => removePiece(p)} onMove={(d) => move(p.id, d)}
          onDup={() => addPieces([{ ...p, id: newId("p"), name: `${p.name} (สำเนา)` }])} />)}
      </div>
      <p className="text-xs text-slate-500">ขนาดสำเร็จ = ขนาดหลังเย็บ · เส้นตัดจริง = บวกเผื่อเย็บรอบชิ้น · คู่ซ้าย-ขวา = ชิ้นที่ 2, 4… ถูกพลิกกระจกให้อัตโนมัติตอนวางบนผ้า</p>

      {askNode}
      <PatternImportModal file={importFile} sizeLabel={curLabel} room={MAX_PIECES - doc.pieces.length}
        takenBodies={shown.filter((p) => p.part === "front" || p.part === "back").length}
        onClose={() => setImportFile(null)} onImport={(ps) => { setImportFile(null); addPieces(ps); }} />
      <CopySizeModal open={copyOpen} sizes={tabs.filter((s) => s.key !== cur)} counts={Object.fromEntries(tabs.map((s) => [s.key, piecesOfSize(doc.pieces, s.key).length]))} target={curLabel}
        onClose={() => setCopyOpen(false)} onCopy={(src, pct) => { setCopyOpen(false); copyFrom(src, pct); }} />
      <StudioImport open={studio} onClose={() => setStudio(false)} onImport={(ps) => { setStudio(false); addPieces(ps); }} />
    </div>
  );
}

function PieceRow({ p, code, ro, first, last, groups, checked, onPick, onChange, onRemove, onMove, onDup }: { p: LayPiece; code: string; ro: boolean; first: boolean; last: boolean; groups: LayGroup[]; checked: boolean; onPick: (e: React.MouseEvent) => void; onChange: (patch: Partial<LayPiece>) => void; onRemove: () => void; onMove: (d: -1 | 1) => void; onDup: () => void }) {
  const b = shapeBox(p.shape);
  const [w, setW] = useState(String(r1(b.w))), [h, setH] = useState(String(r1(b.h)));
  useEffect(() => { setW(String(r1(b.w))); setH(String(r1(b.h))); }, [b.w, b.h]);
  const commitSize = () => {
    const nw = Number(w), nh = Number(h);
    if (!(nw > 0 && nh > 0 && nw <= 500 && nh <= 500)) { setW(String(r1(b.w))); setH(String(r1(b.h))); return; }
    if (Math.abs(nw - b.w) < 0.01 && Math.abs(nh - b.h) < 0.01) return;
    const sx = nw / b.w, sy = nh / b.h;
    onChange({ shape: fitShape(p.shape, 0, 0, nw, nh), holes: p.holes?.map((hs) => { const hb = shapeBox(hs); return fitShape(hs, (hb.x - b.x) * sx, (hb.y - b.y) * sy, hb.w * sx, hb.h * sy); }),
      ...(p.inner?.length ? { inner: p.inner.map((L) => L.map(([x, y]) => [(x - b.x) * sx, (y - b.y) * sy] as [number, number])) } : {}) });
  };
  const inp = "h-8 rounded-md border border-slate-200 px-2 text-sm disabled:bg-slate-50";
  return (
    <div className="grid grid-cols-[64px_minmax(0,1fr)] gap-2 border-b border-slate-100 px-3 py-2 last:border-0 lg:grid-cols-[64px_150px_minmax(0,1fr)_150px_70px_80px_80px_96px] lg:items-center">
      <div className="flex flex-col items-center gap-1">
        <PieceThumb piece={p} size={56} />
        <span className="flex items-center gap-1">
          {!ro && <span onClick={(e) => { e.stopPropagation(); onPick(e); }} className="flex cursor-pointer items-center" title="ติ๊กหลายชิ้นเพื่อตั้งพร้อมกัน (Shift = เลือกเป็นช่วง)"><input type="checkbox" checked={checked} readOnly aria-label={`เลือก ${p.name || code}`} /></span>}
          <span className="rounded bg-indigo-50 px-1 font-mono text-[11px] font-semibold text-indigo-700" title="รหัสชิ้นอัตโนมัติ (ตามส่วน + ลำดับ)">{code}</span>
        </span>
      </div>
      <div className="grid gap-1.5 sm:grid-cols-2 lg:contents">
        <select disabled={ro} value={p.part} onChange={(e) => { const part = e.target.value as LayPart; const old = LAY_PARTS.find((x) => x.key === p.part)?.th; onChange({ part, ...(p.name === old ? { name: LAY_PARTS.find((x) => x.key === part)!.th } : {}) }); }} className={inp} aria-label="ส่วนของกระเป๋า">
          {LAY_PARTS.map((x) => <option key={x.key} value={x.key}>{x.th}</option>)}
        </select>
        <div className="min-w-0 space-y-1">
          <input disabled={ro} value={p.name} onChange={(e) => onChange({ name: e.target.value.slice(0, 80) })} placeholder={`ไม่ใส่ = ${code}`} className={`${inp} w-full`} aria-label="ชื่อชิ้น" />
          <input disabled={ro} value={p.note ?? ""} onChange={(e) => onChange({ note: e.target.value.slice(0, 300) || undefined })} placeholder="โน้ต เช่น ลายหัวขึ้น / อยู่ฝั่งหูจับ" className={`${inp} w-full text-xs`} aria-label="โน้ตชิ้น" />
        </div>
        <div className="flex items-center gap-1 text-sm">
          <input disabled={ro} inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} onBlur={commitSize} onKeyDown={(e) => e.key === "Enter" && commitSize()} className={`${inp} w-16 text-right`} aria-label="กว้าง" />
          <span>×</span>
          <input disabled={ro} inputMode="decimal" value={h} onChange={(e) => setH(e.target.value)} onBlur={commitSize} onKeyDown={(e) => e.key === "Enter" && commitSize()} className={`${inp} w-16 text-right`} aria-label="สูง" />
        </div>
        <label className="flex items-center gap-1 text-xs text-slate-500 lg:block"><span className="lg:hidden">จำนวน</span>
          <input disabled={ro} type="number" min={1} max={MAX_COUNT} value={p.count} onChange={(e) => onChange({ count: Math.max(1, Math.min(MAX_COUNT, Math.round(Number(e.target.value) || 1))) })} className={`${inp} w-16`} /></label>
        <label className="flex items-center gap-1.5 text-xs text-slate-600"><input disabled={ro} type="checkbox" checked={p.mirror} onChange={(e) => onChange({ mirror: e.target.checked })} /> พลิกคู่</label>
        <label className="flex items-center gap-1 text-xs text-slate-500"><span className="lg:hidden">เผื่อเย็บ</span>
          <input disabled={ro} inputMode="decimal" value={p.allow} onChange={(e) => onChange({ allow: Math.max(0, Math.min(5, Number(e.target.value) || 0)) })} className={`${inp} w-14 text-right`} /> ซม.</label>
        {!ro && (
          <div className="flex items-center justify-end gap-0.5">
            <button type="button" disabled={first} onClick={() => onMove(-1)} aria-label="เลื่อนขึ้น" className="h-7 w-7 rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30"><Icon value="i:chevron-up" /></button>
            <button type="button" disabled={last} onClick={() => onMove(1)} aria-label="เลื่อนลง" className="h-7 w-7 rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30"><Icon value="i:chevron-down" /></button>
            <button type="button" onClick={onDup} aria-label="ทำสำเนา" className="h-7 w-7 rounded text-slate-500 hover:bg-slate-100"><Icon name="copy" /></button>
            <button type="button" onClick={onRemove} aria-label="ลบชิ้น" className="h-7 w-7 rounded text-red-500 hover:bg-red-50"><Icon name="trash" /></button>
          </div>
        )}
        <div className="col-span-full flex items-center gap-2 sm:col-span-2 lg:col-span-full lg:pl-[72px]">
          <span className="shrink-0 text-[11px] text-slate-500">ทำจาก</span>
          <FillEditor value={p.fill ?? { kind: "fabric" }} ro={ro} compact groups={groups} onChange={(f) => onChange({ fill: f.kind === "fabric" ? undefined : f })} />
          {(() => {
            const forced = p.fill?.kind === "plain" || p.fill?.kind === "group", off = forced || !!p.skip;
            return (
              <span className="ml-1 inline-flex overflow-hidden rounded-md border border-slate-200 text-[11px]" title={forced ? "ชิ้นสีพื้นไม่ต้องวางบนผ้า" : "วาง = ต้องวางบนผ้าลาย · ไม่วาง = ไม่ขึ้นในรายการวาง ไม่นับว่าขาด (เช่น หูหิ้วหนังสำเร็จ / ตัดจากผ้าอื่น)"}>
                <button type="button" disabled={ro || forced} onClick={() => onChange({ skip: undefined })} className={`px-2 py-0.5 ${!off ? "bg-emerald-50 font-medium text-emerald-700" : "bg-white text-slate-400"}`}>วางบนผ้า</button>
                <button type="button" disabled={ro || forced} onClick={() => onChange({ skip: true })} className={`border-l border-slate-200 px-2 py-0.5 ${off ? "bg-amber-50 font-medium text-amber-700" : "bg-white text-slate-400"}`}>ไม่วาง</button>
              </span>
            );
          })()}
        </div>
      </div>
    </div>
  );
}

type StudioRow = { id: string; pattern_no: string; name: string; sku_code: string | null; piece_count: number; thumb: string | null };
type StudioPiece = { pid: string; name: string; count: number; allow: number; shape: unknown; holes?: unknown[] };

/** ดึงชิ้นจากแพทเทิร์นในสตูดิโอแพทเทิร์น — เลือกแพทเทิร์น → ติ๊กชิ้น → เพิ่ม (ส่วนของกระเป๋าเดาจากชื่อชิ้น) */
function StudioImport({ open, onClose, onImport }: { open: boolean; onClose: () => void; onImport: (ps: LayPiece[]) => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<StudioRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<{ row: StudioRow; pieces: StudioPiece[] } | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setPick(null); setErr(null); setRows(null);
    fetchJson<StudioRow[]>("/api/pattern-projects?status=all").then(setRows).catch((e) => setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"));
  }, [open]);

  const openRow = async (r: StudioRow) => {
    try {
      const d = await fetchJson<{ pieces: StudioPiece[] }>(`/api/pattern-projects/${r.id}`);
      setPick({ row: r, pieces: d.pieces ?? [] }); setSel(new Set((d.pieces ?? []).map((p) => p.pid)));
    } catch (e) { toast.error(e instanceof Error ? e.message : "เปิดแพทเทิร์นไม่สำเร็จ"); }
  };
  const doImport = () => {
    if (!pick) return;
    const out: LayPiece[] = [];
    for (const p of pick.pieces) {
      if (!sel.has(p.pid)) continue;
      const shape = cleanShape(p.shape); if (!shape) continue;
      const b = shapeBox(shape);
      const holes = (p.holes ?? []).map(cleanShape).filter((h): h is Shape => !!h).map((h) => { const hb = shapeBox(h); return fitShape(h, hb.x - b.x, hb.y - b.y, hb.w, hb.h); });
      out.push({ id: newId("p"), part: guessPartFromName(p.name) ?? "other", name: p.name.slice(0, 80) || "ชิ้น", shape: normalizeShape(shape), ...(holes.length ? { holes } : {}), count: Math.max(1, Math.min(MAX_COUNT, p.count || 1)), mirror: false, allow: Math.min(5, Math.max(0, p.allow || 0)), src: "pattern", note: `จากแพทเทิร์น ${pick.row.pattern_no}` });
    }
    if (!out.length) { toast.warning("ติ๊กชิ้นที่จะเอามาก่อน"); return; }
    onImport(out);
  };

  const shown = (rows ?? []).filter((r) => !q || `${r.pattern_no} ${r.name} ${r.sku_code ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <ERPModal open={open} onClose={onClose} title={pick ? `เลือกชิ้นจาก ${pick.row.pattern_no}` : "ดึงชิ้นจากสตูดิโอแพทเทิร์น"} size="lg"
      footer={pick ? <div className="flex w-full justify-between gap-2">
        <button type="button" onClick={() => setPick(null)} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">← เลือกแพทเทิร์นอื่น</button>
        <button type="button" onClick={doImport} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700">เพิ่ม {sel.size} ชิ้น</button>
      </div> : undefined}>
      {err ? <ErrorState title={err} /> : rows === null ? <LoadingState /> : pick ? (
        <div className="space-y-1">
          {!pick.pieces.length && <p className="text-sm text-slate-500">แพทเทิร์นนี้ยังไม่มีชิ้น</p>}
          {pick.pieces.map((p) => {
            const shape = cleanShape(p.shape); const b = shape ? shapeBox(shape) : null;
            return (
              <label key={p.pid} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
                <input type="checkbox" checked={sel.has(p.pid)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(p.pid); else n.delete(p.pid); return n; })} />
                {shape && <PieceThumb piece={{ id: p.pid, part: "other", name: p.name, shape, count: 1, mirror: false, allow: p.allow || 0, src: "pattern" }} size={40} />}
                <span className="flex-1">{p.name}</span>
                <span className="text-xs text-slate-500">{b ? `${r1(b.w)}×${r1(b.h)} ซม.` : "รูปทรงใช้ไม่ได้"} · ×{p.count || 1}</span>
              </label>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นเลข / ชื่อแพทเทิร์น / SKU" className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />
          {!shown.length && <p className="text-sm text-slate-500">ไม่พบแพทเทิร์น</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            {shown.slice(0, 120).map((r) => (
              <button key={r.id} type="button" onClick={() => void openRow(r)} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-left text-sm hover:bg-slate-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {studioThumbUrl(r.thumb) ? <img src={studioThumbUrl(r.thumb) ?? ""} alt="" className="h-10 w-10 rounded bg-slate-50 object-contain" /> : <span className="h-10 w-10 rounded bg-slate-100" />}
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.name}</span><span className="text-xs text-slate-500">{r.pattern_no}{r.sku_code ? ` · ${r.sku_code}` : ""} · {r.piece_count} ชิ้น</span></span>
              </button>
            ))}
          </div>
        </div>
      )}
    </ERPModal>
  );
}

async function fetchJson<T>(url: string): Promise<T> {
  const { apiFetch } = await import("@/lib/api");
  const res = await apiFetch(url);
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || (res.status === 403 ? "คุณไม่มีสิทธิ์เปิดสตูดิโอแพทเทิร์น" : "โหลดไม่สำเร็จ"));
  return j.data as T;
}

/** คัดลอกชิ้นจากไซส์อื่น + ย่อ/ขยาย % (ขนาดเป็นค่าประมาณ — มีไฟล์จริงของไซส์นั้นแม่นกว่า) */
function CopySizeModal({ open, sizes, counts, target, onClose, onCopy }: { open: boolean; sizes: LaySize[]; counts: Record<string, number>; target: string; onClose: () => void; onCopy: (src: string, pct: number) => void }) {
  const [src, setSrc] = useState("");
  const [pct, setPct] = useState("100");
  useEffect(() => { if (open) { setSrc(sizes[0]?.key ?? ""); setPct("100"); } }, [open, sizes]);
  const n = Number(pct);
  const ok = sizes.some((s) => s.key === src) && n >= 10 && n <= 500 && (counts[src] ?? 0) > 0;
  return (
    <ERPModal open={open} onClose={onClose} title={`คัดลอกชิ้นเข้าไซส์ ${target}`} size="sm"
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">ยกเลิก</button>
        <button type="button" disabled={!ok} onClick={() => onCopy(src, n)} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40">คัดลอก {counts[src] ?? 0} ชิ้น</button>
      </div>}>
      <div className="space-y-3 text-sm">
        <label className="block"><span className="text-xs text-slate-500">จากไซส์</span>
          <select value={src} onChange={(e) => setSrc(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2">
            {sizes.map((s) => <option key={s.key || "_"} value={s.key}>{s.label} · {counts[s.key] ?? 0} ชิ้น</option>)}
          </select></label>
        <label className="block"><span className="text-xs text-slate-500">ย่อ/ขยาย (%) — 100 = เท่าเดิม · 110 = ใหญ่ขึ้น 10%</span>
          <input type="number" min={10} max={500} step={0.5} value={pct} onChange={(e) => setPct(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-right" /></label>
        <p className="text-xs text-slate-500">ย่อ/ขยายทุกด้านเท่ากัน — ขนาดเป็นค่าประมาณ เช็กและแก้ทีละชิ้นในตารางได้หลังคัดลอก</p>
      </div>
    </ERPModal>
  );
}

/** ข้อ 3: ยังไม่มีกลุ่ม → สร้างให้เอง · ชิ้นสีพื้นเดิมย้ายเข้ากลุ่มตามสี+วัตถุดิบที่ตรงกัน (กลุ่มแรก = "หนังหลัก") · ไม่มีชิ้นสีพื้น = กลุ่มเริ่มต้น 1 กลุ่ม */
function migrateGroups(d: Doc): Doc {
  if (d.groups.length) return d;
  const groups: LayGroup[] = [];
  const keyOf = (f: { color: string; material?: { id: string } }) => `${f.color}|${f.material?.id ?? ""}`;
  const pieces = d.pieces.map((p) => {
    if (p.fill?.kind !== "plain") return p;
    const f = p.fill;
    let g = groups.find((x) => keyOf(x) === keyOf(f));
    if (!g) { g = { key: newId("g"), name: groups.length ? `สีพื้น ${groups.length + 1}` : "หนังหลัก", color: f.color, ...(f.th ? { th: f.th } : {}), ...(f.en ? { en: f.en } : {}), ...(f.material ? { material: f.material } : {}) }; groups.push(g); }
    return { ...p, fill: { kind: "group" as const, group: g.key } };
  });
  if (!groups.length) groups.push({ key: newId("g"), name: "หนังหลัก", color: "#1f1f1f", th: "ดำ", en: "black" });
  return { ...d, groups, pieces };
}
