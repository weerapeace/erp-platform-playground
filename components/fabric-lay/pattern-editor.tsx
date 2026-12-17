"use client";
/**
 * ✂️ แบบตัดของสินค้า 1 ตัว (/master/fabric-lay/patterns/<id>)
 *   ชิ้นแบบ: เลือกว่าเป็นส่วนไหน (หน้า/หลัง/ข้าง/…) · ขนาดสำเร็จ (ยืดได้) · จำนวนชิ้น · คู่ซ้าย-ขวา (พลิกให้เอง) · เผื่อเย็บ · โน้ต
 *   เพิ่มชิ้น: สี่เหลี่ยม (ใส่ขนาด) · โยนไฟล์ SVG/DXF (รูปทรงจริง · lib/pattern-shape + lib/pattern-dxf-import) · รูป PNG/JPG (เป็นรูปอ้างอิง + ใส่ขนาด)
 *            · ดึงจากสตูดิโอแพทเทิร์น (/api/pattern-projects — ชิ้น/จำนวน/เผื่อเย็บตามแพทเทิร์น)
 *   แก้ได้ทุกช่อง · ย้อนกลับ/ทำซ้ำ (Ctrl+Z / Ctrl+Y) · บันทึก (Ctrl+S) · ออกโดยไม่บันทึก = เตือน
 *   ดีไซน์ใหม่ 2026-12-08 (รูป 5): ซ้าย = จิ้มหมุดบนรูปกระเป๋า (bag-views) · ขวา = ชื่อ + "+ เพิ่มโน้ต" · สีอะไหล่ค่าเริ่มต้น = เงิน
 *     · ตาราง 10 คอลัมน์: ชิ้น · ส่วนของกระเป๋า (เลือก/พิมพ์เอง) · รหัส A/B/C + โน้ต · วางบนผ้า (สวิตช์) · ขนาด · จำนวน · คู่ · เผื่อเย็บ · ทำจาก (ผ้าลาย / กลุ่มวัสดุ ▾) · คัดลอก/ลบ
 */
import { useSaveShortcut } from "@/components/save-bar/use-save-shortcut";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";
import {
  ATTACH_HOWS, isLining, legacyLiningFix, liningFrom, type LayAttach,
  HARDWARE_PRESETS, LAY_PARTS, MAX_COUNT, MAX_GROUPS, guessPartFromName, resizePieceTo, turnPiece, pieceLaid, letterOf, partLabel, pieceCodes, withAutoNames, viewsOf, type BagView, type LayGroup, type LayHardware, MAX_PIECES, MAX_SIZES, newId, piecesOfSize, rectShape, scalePiece, sizeTabs,
  type LayPart, type LayPiece, type LaySize,
} from "@/lib/fabric-lay";
import { cleanShape, fitShape, normalizeShape, shapeBox, type Shape } from "@/lib/pattern-shape";
import { PieceThumb } from "./piece-thumb";
import { IMPORT_EXTS, PatternImportModal } from "./import-modal";
import { useAsk } from "./ask-modal";
import { BagViewsEditor } from "./bag-views";
import { Model3dBox } from "./model3d-editor";
import type { Lay3d } from "@/lib/fabric-lay-3d";
import { FillCapsules, GroupManager, HardwareEditor } from "./fill-editor";
import { Popover } from "@/components/popover";
import { ToggleSwitch } from "@/components/toggle-switch";
import { RecordFilesField, uploadRecordFile } from "@/components/record-files";
import { useUserPref } from "@/lib/use-user-pref";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import type { ImportState } from "@/lib/fabric-lay-import";
import { API, HOME, api, shrinkToJpeg, uploadImage, useLeaveGuard, type Pattern } from "./shared";
import dynamic from "next/dynamic";
import { PieceScaleView } from "./piece-scale-view";
import type { ProjectPiece } from "@/lib/pattern-project";

// ป๊อป "นำเข้าไฟล์" ตัวกลาง (ไฟล์ในเครื่อง · ตั๋วงานช่าง Pattern/Drive · สตูดิโอแพทเทิร์น) — โหลดเมื่อกด
const ImportFileModal = dynamic(() => import("@/components/pattern-studio/import-file-modal").then((m) => m.ImportFileModal), { ssr: false });

type Doc = { name: string; note: string; bag_views: BagView[]; pieces: LayPiece[]; sizes: LaySize[]; hardware: LayHardware | null; groups: LayGroup[]; model3d: Lay3d | null };
const r1 = (n: number) => Math.round(n * 10) / 10;
/** สีอะไหล่ค่าเริ่มต้น = เงิน (ดีไซน์ 2026-12-08) — แบบตัดที่ยังไม่ตั้ง โชว์เป็นเงิน · บันทึกครั้งถัดไปเก็บเป็นเงิน */
const SILVER: LayHardware = HARDWARE_PRESETS.find((h) => h.en === "silver") ?? HARDWARE_PRESETS[0];
const key = (d: Doc) => JSON.stringify(d);

export function PatternEditor({ id }: { id: string }) {
  const toast = useToast();
  const t = useT();
  const canEdit = usePermission("fabric_lay.edit");
  const [row, setRow] = useState<Pattern | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const past = useRef<Doc[]>([]), future = useRef<Doc[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [srcOpen, setSrcOpen] = useState(false);      // ป๊อปดึงจากตั๋วช่าง / Drive / สตูดิโอ
  const [importFrom, setImportFrom] = useState<string | null>(null);   // แหล่งของไฟล์ที่กำลังเลือกชิ้น (จดลงโน้ตชิ้น)
  const [importFile, setImportFile] = useState<File | null>(null);
  const importSrc = useRef<{ fileId: string | null; pending: Promise<string | null> | null }>({ fileId: null, pending: null });   // ไฟล์ต้นฉบับของหน้าต่างเลือกชิ้น (จำการเลือกต่อไฟล์)
  const [imports, setImports] = useState<Record<string, ImportState>>({});
  const [reopening, setReopening] = useState<string | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [cur, setCur] = useState("");          // ไซส์ที่เปิดอยู่ (key)
  const [ask, askNode] = useAsk();
  const [viewKey, setViewKey] = useState("");
  const [filesTick, setFilesTick] = useState(0);   // เก็บไฟล์ต้นฉบับแล้ว → โหลดกล่องไฟล์ใหม่
  const [noteOpen, setNoteOpen] = useState(false); // "+ เพิ่มโน้ต" ของแบบตัด (มีโน้ตอยู่แล้ว = เปิดไว้)
  const [, force] = useState(0);
  // ตาราง | ภาพรวม (การ์ดรูปชิ้น กดสลับ วาง/ไม่วาง) — จำต่อคน (เจ้าของขอ 2026-12-10)
  // กลุ่ม วาง / ไม่วาง: เปิด-ซ่อนต่อคน · ค่าเริ่มต้น = ซ่อนกลุ่มไม่วาง (เจ้าของขอ 2026-12-10)
  const [grpOpen, setGrpOpen] = useUserPref<{ lay: boolean; skip: boolean }>("fabric_lay_piece_groups", { lay: true, skip: false },
    (v) => (v && typeof v === "object" && typeof (v as { lay?: unknown }).lay === "boolean" && typeof (v as { skip?: unknown }).skip === "boolean" ? (v as { lay: boolean; skip: boolean }) : null));
  const [delP, setDelP] = useState<LayPiece | null>(null);   // ชิ้นที่รอยืนยันลบ
  const [pieceView, setPieceView] = useUserPref<"table" | "overview" | "scale">("fabric_lay_piece_view", "table", (v) => (v === "table" || v === "overview" || v === "scale" ? v : null));

  const load = useCallback(async () => {
    setErr(null);
    try {
      const p = await api<Pattern>(`${API}/patterns/${id}`);
      const d: Doc = migrateGroups({ name: p.name, note: p.note ?? "", bag_views: viewsOf(p), pieces: p.pieces ?? [], sizes: p.sizes ?? [], hardware: p.defaults?.hardware ?? SILVER, groups: p.defaults?.groups ?? [], model3d: p.defaults?.model3d ?? null });
      setRow(p); setDoc(d); setSaved(key(d)); setImports(p.defaults?.imports ?? {}); past.current = []; future.current = []; setNoteOpen(!!d.note.trim());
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
  const turn = (p: LayPiece, op: "cw" | "ccw" | "flip") => setPiece(p.id, turnPiece(p, op));
  const removePiece = (p: LayPiece) => { apply((d) => ({ ...d, pieces: d.pieces.filter((x) => x.id !== p.id) })); toast.undo(`ลบชิ้น ${p.name} แล้ว`, () => keyRef.current.undo()); };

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
      const p = await api<Pattern>(`${API}/patterns/${row.id}`, { method: "PATCH", json: { name: doc.name.trim(), note: doc.note.trim() || null, bag_image: doc.bag_views[0]?.image ?? null, bag_views: doc.bag_views, sizes: doc.sizes, pieces: doc.pieces, defaults: { ...(doc.hardware ? { hardware: doc.hardware } : {}), ...(doc.groups.length ? { groups: doc.groups } : {}), ...(doc.model3d ? { model3d: doc.model3d } : {}) } } });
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
  /** จำการเลือกชิ้นของไฟล์นี้ (ไฟล์ใหม่ = รออัปไฟล์ต้นฉบับเสร็จก่อน จะได้รหัสไฟล์) */
  const saveImportState = async (s: ImportState) => {
    if (!row) return;
    const fid = importSrc.current.fileId ?? (importSrc.current.pending ? await importSrc.current.pending : null);
    if (!fid) return;
    importSrc.current.fileId = fid;
    setImports((m) => ({ ...m, [fid]: s }));
    try {
      const p = await api<Pattern>(`${API}/patterns/${row.id}`, { method: "PATCH", json: { import_state: { file: fid, state: s } } });
      if (p.defaults?.imports) setImports(p.defaults.imports);
    } catch (e) { toast.warning(tr("จำการเลือกชิ้นของไฟล์นี้ไม่สำเร็จ", "Could not save this file's piece choices") + (e instanceof Error ? ` — ${e.message}` : "")); }
  };
  /** เปิดไฟล์ต้นฉบับที่เก็บไว้ → หน้าต่างเลือกชิ้น (ไม่ต้องอัปใหม่) */
  const reopenFile = async (fileId: string, name: string, url: string) => {
    setReopening(fileId);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      await openFile(new File([blob], name, { type: blob.type }), fileId);
    } catch { toast.error(tr("เปิดไฟล์ต้นฉบับไม่สำเร็จ — ลองดาวน์โหลดแล้วโยนเข้าใหม่", "Could not open the source file — download it and drop it in again")); }
    finally { setReopening(null); }
  };
  /** fileId = เปิดไฟล์ที่เก็บไว้แล้ว (ไม่อัปซ้ำ · ใช้การเลือกที่จำไว้) */
  const openFile = async (file: File, fileId?: string) => {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    try {
      if (IMPORT_EXTS.includes(ext)) {   // .ai .pdf .dxf .svg → หน้าต่างเลือกชิ้น + เช็กขนาด · เก็บไฟล์ต้นฉบับไว้ในแบบตัดด้วย (ไว้แก้ไข)
        importSrc.current = { fileId: fileId ?? null, pending: null };
        setImportFile(file);
        if (fileId) return;
        if (row && canEdit && file.size <= 50 * 1024 * 1024) {
          const up = uploadRecordFile({ entityType: "fabric_lay_patterns", entityId: row.id, file });
          importSrc.current.pending = up.then((r) => r.id, () => null);
          up.then(() => { setFilesTick((n) => n + 1); toast.info(tr(`เก็บไฟล์ ${file.name} ไว้ในไฟล์ต้นฉบับแล้ว — เปิดเลือกชิ้นต่อได้จากกล่องไฟล์ต้นฉบับ`, `Saved ${file.name} to source files — reopen it from there to pick more pieces`)); })
            .catch(() => toast.warning(tr(`เก็บไฟล์ต้นฉบับ ${file.name} ไม่สำเร็จ — ชิ้นยังนำเข้าได้ตามปกติ`, `Could not save ${file.name} — pieces can still be imported`)));
        } else if (file.size > 50 * 1024 * 1024) toast.warning(tr("ไฟล์ใหญ่เกิน 50MB — ไม่ได้เก็บไฟล์ต้นฉบับ (ชิ้นยังนำเข้าได้)", "File over 50MB — not saved as a source file (pieces can still be imported)"));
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

  if (err) return <div className="p-6"><ErrorState title={err} onRetry={() => void load()} /></div>;
  if (!doc || !row) return <div className="p-6"><LoadingState /></div>;
  const ro = !canEdit;
  const shown = piecesOfSize(doc.pieces, cur);
  const codes = pieceCodes(doc.pieces);
  const letterMap = new Map(shown.map((p, i) => [p.id, letterOf(i)]));
  const groupsOf = ([["lay", "วางบนผ้า"], ["skip", "ไม่วาง"]] as const).map(([k, label]) => ({ k, label, items: shown.filter((p) => pieceLaid(p) === (k === "lay")) }));
  const scalePieces = groupsOf.flatMap((g) => (grpOpen[g.k] ? g.items : []));
  const shownNamed = withAutoNames(shown);
  const groupCount = Object.fromEntries(doc.groups.map((g) => [g.key, doc.pieces.filter((p) => p.fill?.kind === "group" && p.fill.group === g.key).length]));
  const removeGroup = (key: string) => {
    const g = doc.groups.find((x) => x.key === key); if (!g) return;
    apply((d) => ({ ...d, groups: d.groups.filter((x) => x.key !== key), pieces: d.pieces.map((p) => (p.fill?.kind === "group" && p.fill.group === key ? { ...p, fill: undefined } : p)) }));
    toast.undo(`ลบกลุ่ม ${g.name} แล้ว — ชิ้นในกลุ่มกลับเป็นผ้าลาย`, () => keyRef.current.undo());
  };
  /** "+ เพิ่มกลุ่มใหม่" จากช่องทำจาก: ตั้งชื่อ → สร้างกลุ่ม (สีดำ ไปแก้สี/วัตถุดิบในกล่องกลุ่มวัสดุ) + ใส่ชิ้นนี้เข้ากลุ่ม ในขั้นเดียว */
  const newGroupFor = async (pid: string) => {
    if (doc.groups.length >= MAX_GROUPS) { toast.warning(`กลุ่มวัสดุได้ไม่เกิน ${MAX_GROUPS} กลุ่ม`); return; }
    const r = await ask({ title: "เพิ่มกลุ่มวัสดุใหม่", description: "ตั้งสี + วัตถุดิบของกลุ่มได้ในกล่อง “กลุ่มวัสดุ (สีพื้น)”", okLabel: "เพิ่มกลุ่ม",
      fields: [{ key: "name", label: "ชื่อกลุ่ม", type: "text", value: "", list: ["หนังหลัก", "หนังรอง", "ซับใน"] }],
      validate: (v) => (doc.groups.some((g) => g.name.toLowerCase() === v.name.trim().toLowerCase()) ? `มีกลุ่ม "${v.name}" อยู่แล้ว` : null) });
    const name = r?.name.trim().slice(0, 40); if (!name) return;
    const g: LayGroup = { key: newId("g"), name, color: "#1f1f1f", th: "ดำ", en: "black" };
    apply((d) => ({ ...d, groups: [...d.groups, g], pieces: d.pieces.map((p) => (p.id === pid ? { ...p, fill: { kind: "group" as const, group: g.key } } : p)) }));
    toast.action(`เพิ่มกลุ่ม ${name} แล้ว — ตั้งสี/วัตถุดิบในกล่องกลุ่มวัสดุ`, "ย้อนกลับ", () => keyRef.current.undo());
  };
  /** สร้างชิ้นซับจากชิ้นตัวนอก: รูปเดียวกัน · ชั้นซับ · ประกบชิ้นนั้น · ทำจากกลุ่ม "ผ้าซับ" (ไม่มี = สร้างกลุ่มให้ สีครีม) */
  const makeLining = (p: LayPiece) => {
    if (doc.pieces.length >= MAX_PIECES) { toast.warning(t(`แบบตัด 1 แบบมีได้ไม่เกิน ${MAX_PIECES} ชิ้น`, `Up to ${MAX_PIECES} pieces per pattern`)); return; }
    const have = doc.groups.find((g) => /ซับ|lining/i.test(g.name));
    const g: LayGroup | null = have ? null : doc.groups.length < MAX_GROUPS ? { key: newId("g"), name: "ผ้าซับ", color: "#efe7d6", th: "ครีม", en: "cream" } : null;
    const lin = liningFrom(p, newId("p"), have?.key ?? g?.key ?? null);
    apply((d) => { const ps = [...d.pieces]; ps.splice(ps.findIndex((x) => x.id === p.id) + 1, 0, lin); return { ...d, groups: g ? [...d.groups, g] : d.groups, pieces: ps }; });
    toast.undo(t(`สร้าง “${lin.name || "ซับ"}” ประกบ ${p.name || codes.get(p.id) || ""} แล้ว${g ? " · เพิ่มกลุ่ม “ผ้าซับ” (ตั้งสี/วัตถุดิบในกล่องกลุ่มวัสดุ)" : ""}`, `Made a lining for ${p.name || codes.get(p.id) || ""}${g ? " · added group “lining fabric”" : ""}`), () => keyRef.current.undo());
  };
  /** ชิ้นเก่าที่ตั้งส่วน "ซับใน" ไว้ → เดาส่วน + ชิ้นที่ประกบ · เจ้าของกดยืนยันก่อน (ไม่แก้เอง) */
  const legacy = legacyLiningFix(shown);
  const applyLegacy = () => {
    const m = new Map(legacy.map((x) => [x.id, x]));
    apply((d) => ({ ...d, pieces: d.pieces.map((p) => { const f = m.get(p.id); return f ? { ...p, part: f.part, layer: "lining" as const, ...(f.attach ? { attach: f.attach } : {}) } : p; }) }));
    toast.undo(t(`ตั้งชั้นซับให้ ${legacy.length} ชิ้นแล้ว — เช็กแล้วกดบันทึก`, `Set ${legacy.length} pieces as lining — check and save`), () => keyRef.current.undo());
  };
  /** คัดลอกชิ้น → วางต่อท้ายชิ้นเดิม (ไซส์เดียวกัน) */
  const dupPiece = (p: LayPiece) => {
    if (doc.pieces.length >= MAX_PIECES) { toast.warning(`แบบตัด 1 แบบมีได้ไม่เกิน ${MAX_PIECES} ชิ้น (ทุกไซส์รวมกัน)`); return; }
    const copy: LayPiece = { ...p, id: newId("p"), name: p.name ? `${p.name} (สำเนา)`.slice(0, 80) : "" };
    apply((d) => { const ps = [...d.pieces]; ps.splice(ps.findIndex((x) => x.id === p.id) + 1, 0, copy); return { ...d, pieces: ps }; });
    toast.action(`คัดลอกชิ้น ${p.name || codes.get(p.id) || ""} แล้ว`, "ย้อนกลับ", () => keyRef.current.undo());
  };
  const th = "whitespace-nowrap border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-semibold text-slate-600";
  const sheetHref = row.design_sheet_id ? `/master/design-sheets?open=${row.design_sheet_id}` : null;

  return (
    <div className="min-h-full bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 md:px-5">
        <Link href={`${HOME}?tab=patterns`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-slate-700 hover:bg-slate-100"><Icon value="i:arrow-left" /> แบบตัดทั้งหมด</Link>
        <span className="font-mono text-xs text-slate-500">{row.code}</span>
        {row.design_sheet_code && (sheetHref
          ? <Link href={sheetHref} className="text-sm text-violet-700 hover:underline">ใบงาน {row.design_sheet_code}</Link>
          : <span className="text-sm text-violet-700">ใบงาน {row.design_sheet_code}</span>)}
        <span className="flex-1" />
        {canEdit && <>
          <button type="button" onClick={undo} disabled={!past.current.length} title="ย้อนกลับ (Ctrl+Z)" aria-label="ย้อนกลับ" className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"><Icon name="arrow-back-up" /></button>
          <button type="button" onClick={redo} disabled={!future.current.length} title="ทำซ้ำ (Ctrl+Y)" aria-label="ทำซ้ำ" className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"><Icon name="arrow-forward-up" /></button>
          <button type="button" onClick={() => void save()} disabled={!dirty || !!busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"><Icon name="check" /> {busy ?? (dirty ? "บันทึก (Ctrl+S)" : "บันทึกแล้ว")}</button>
        </>}
      </div>

      <div className="grid gap-5 p-3 md:grid-cols-[300px_minmax(0,1fr)] md:p-5">
        <div>
          <BagViewsEditor views={doc.bag_views} pieces={shownNamed} ro={ro} cur={viewKey} setCur={setViewKey} ask={ask} upload={uploadBag} onToast={(m) => toast.info(m)}
            onChange={(v, msg) => { apply((d) => ({ ...d, bag_views: v })); if (msg) toast.action(msg, "ย้อนกลับ", () => keyRef.current.undo()); }} />
          <Model3dBox model={doc.model3d} pieces={shownNamed} groups={doc.groups} ro={ro} upload={(b, n) => uploadImage(b, n)} onError={(m) => toast.error(m)}
            onFill={(pid, f) => setPiece(pid, { fill: f.kind === "fabric" ? undefined : f })}
            onLay={(ids, lay) => {
              if (!ids.length) return;
              apply((d) => ({ ...d, pieces: d.pieces.map((p) => (ids.includes(p.id) && p.fill?.kind !== "plain" && p.fill?.kind !== "group" ? { ...p, skip: lay ? undefined : true } : p)) }));
              toast.action(lay ? tr(`ตั้ง ${ids.length} ชิ้นเป็น "วาง" แล้ว`, `${ids.length} piece(s) set to lay`) : tr(`ตั้ง ${ids.length} ชิ้นเป็น "ไม่วาง" แล้ว`, `${ids.length} piece(s) set to not laid`), tr("ย้อนกลับ", "Undo"), () => keyRef.current.undo());
            }} onNewGroup={(pid) => void newGroupFor(pid)} onVector={(f) => void openFile(f)}
            onChange={(m, msg) => { apply((d) => ({ ...d, model3d: m })); toast.action(msg, "ย้อนกลับ", () => keyRef.current.undo()); }} />
        </div>

        <div className="min-w-0 space-y-3">
          <div>
            <span className="text-xs text-slate-500">ชื่อแบบตัด</span>
            <div className="mt-1 flex gap-2">
              <input disabled={ro} value={doc.name} onChange={(e) => apply((d) => ({ ...d, name: e.target.value }))} aria-label="ชื่อแบบตัด" className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm font-medium" />
              {!ro && (
                <button type="button" onClick={() => setNoteOpen((v) => !v)} className="inline-flex h-10 shrink-0 items-center gap-1 rounded-lg border border-dashed border-slate-300 px-3 text-sm text-slate-600 hover:bg-slate-50">
                  <Icon name="plus" /> {noteOpen ? "ปิดโน้ต" : "เพิ่มโน้ต"}
                </button>
              )}
            </div>
            {(noteOpen || (ro && doc.note)) && (
              <label className="mt-2 block"><span className="text-xs text-slate-500">โน้ต (เช่น วิธีเย็บ / ทิศลาย)</span>
                <textarea disabled={ro} value={doc.note} onChange={(e) => apply((d) => ({ ...d, note: e.target.value }))} rows={2} placeholder="พิมพ์โน้ตที่นี่…" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
            )}
          </div>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void addRect()} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50"><Icon value="i:square" /> ชิ้นสี่เหลี่ยม</button>
              <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50"><Icon name="upload" /> โยนไฟล์ (AI · PDF · DXF/CLO3D · SVG · PNG)</button>
              <button type="button" onClick={() => setSrcOpen(true)} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-sm font-medium text-indigo-700 hover:bg-indigo-100"><Icon value="i:folder-down" /> ดึงจากตั๋วช่าง / Drive / สตูดิโอ</button>
              <input ref={fileRef} type="file" accept=".ai,.pdf,.dxf,.svg,image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void openFile(f); }} />
            </div>
          )}

          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2">
            <RecordFilesField entityType="fabric_lay_patterns" entityId={row.id} readonly={ro} title={t("ไฟล์ต้นฉบับ (ไว้แก้ไข)", "Source files (for editing)")}
              description={t("ไฟล์ที่โยนเข้ามา (AI · PDF · DXF · SVG) เก็บไว้ให้เอง · กด \"เลือกชิ้นต่อ\" = เปิดไฟล์เดิมเลือกชิ้นเพิ่ม (จำการตั้งค่าไว้) · ไฟล์ละไม่เกิน 50MB", "Imported files (AI · PDF · DXF · SVG) are kept here · \"Pick more\" reopens a file with its saved settings · up to 50MB each")} key={filesTick}
              fileAction={(f) => {
                const ext = f.file_name.split(".").pop()?.toLowerCase() ?? "";
                if (!f.url || !IMPORT_EXTS.includes(ext) || ro) return null;
                const used = imports[f.id]?.done.length ?? 0;
                return (
                  <button type="button" disabled={!!reopening} onClick={() => void reopenFile(f.id, f.file_name, f.url!)}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50">
                    <Icon value="i:shape" size={12} /> {reopening === f.id ? t("กำลังเปิด…", "Opening…") : t("เลือกชิ้นต่อ", "Pick more")}{used ? <span className="font-normal text-indigo-500">· {t(`ใช้แล้ว ${used}`, `${used} used`)}</span> : null}
                  </button>
                );
              }} />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
              <b className="block text-sm text-slate-800">สีอะไหล่ (ค่าเริ่มต้น)</b>
              <HardwareEditor value={doc.hardware} ro={ro} onChange={(h) => apply((d) => ({ ...d, hardware: h }))} />
              <p className="text-[11px] text-slate-500">ค่าเริ่มต้น: เงิน · หัวซิป · ห่วง · ตัวล็อก — แต่ละใบในแผนเปลี่ยนได้</p>
            </div>
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
              <b className="block text-sm text-slate-800">กลุ่มวัสดุ (สีพื้น)</b>
              <GroupManager groups={doc.groups} counts={groupCount} ro={ro} onChange={(g) => apply((d) => ({ ...d, groups: g }))} onRemove={removeGroup} />
              <p className="text-[11px] text-slate-500">แก้กลุ่ม = ทุกชิ้นในกลุ่มเปลี่ยนตาม</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <b className="mr-1 text-sm text-slate-700">ไซส์:</b>
            {tabs.map((s) => {
              const n = piecesOfSize(doc.pieces, s.key).length, on = s.key === cur;
              return <button key={s.key || "_"} type="button" onClick={() => setCur(s.key)} onDoubleClick={() => { if (canEdit && on) void renameSize(); }}
                className={`h-8 rounded-lg border px-3 text-xs ${on ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{s.label} · {n} ชิ้น</button>;
            })}
            {canEdit && <>
              <button type="button" onClick={() => void addSize()} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50">+ เพิ่มไซส์</button>
              {tabs.length > 1 && <button type="button" onClick={() => setCopyOpen(true)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50"><Icon name="copy" /> คัดลอกจากไซส์อื่น</button>}
              {tabs.length > 1 && <button type="button" onClick={() => void renameSize()} title="เปลี่ยนชื่อไซส์ (หรือดับเบิลคลิกที่แท็บ)" aria-label="เปลี่ยนชื่อไซส์" className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><Icon name="pencil" /></button>}
              {tabs.length > 1 && <button type="button" onClick={removeSize} title={`ลบไซส์ ${curLabel}`} aria-label="ลบไซส์" className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50"><Icon name="trash" /></button>}
            </>}
          </div>

          {legacy.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <Icon value="i:stack" size={16} />
              <span className="min-w-0 flex-1">{t(`มี ${legacy.length} ชิ้นที่ตั้งส่วนเป็น “ซับใน” แบบเดิม — แนะนำ: `, `${legacy.length} pieces use the old “lining” part — suggested: `)}
                {legacy.map((f) => { const p = shown.find((x) => x.id === f.id)!; const h = f.attach ? shown.find((x) => x.id === f.attach!.to) : null;
                  return <b key={f.id} className="mr-2 font-medium">{p.name || codes.get(p.id)} → {t("ซับของ", "lining of")} {partLabel(f.part)}{h ? ` · ${t("ประกบ", "lines")} ${h.name || codes.get(h.id)}` : ""}</b>; })}</span>
              {!ro && <button type="button" onClick={applyLegacy} className="h-8 rounded-md bg-amber-600 px-3 font-medium text-white hover:bg-amber-700">{t("ใช้ตามที่แนะนำ", "Apply suggestion")}</button>}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="มุมมองชิ้น">
              {([["table", "ตาราง", "i:table"], ["overview", "ภาพรวม", "i:layout-grid"], ["scale", "ขนาดจริง", "i:ruler-measure"]] as const).map(([k, th, ic]) => (
                <button key={k} type="button" aria-pressed={pieceView === k} onClick={() => setPieceView(k)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs ${pieceView === k ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-600 hover:bg-slate-50"}`}><Icon value={ic} size={14} /> {th}</button>
              ))}
            </div>
            {pieceView === "overview" && <span className="text-xs text-slate-500">กดที่ชิ้น = สลับ วาง / ไม่วาง · วาง {shown.filter((p) => !(p.fill?.kind === "plain" || p.fill?.kind === "group") && !p.skip).length} / {shown.length} ชิ้น{!ro ? " · พลาด = กดย้อนกลับ" : ""}</span>}
          </div>

          {pieceView === "scale" ? (
            !shown.length ? <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">ไซส์ {curLabel} ยังไม่มีชิ้นแบบ</div> : (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  {groupsOf.map((g) => <GroupHead key={g.k} label={g.label} count={g.items.length} open={grpOpen[g.k]} chip onToggle={() => setGrpOpen({ ...grpOpen, [g.k]: !grpOpen[g.k] })} />)}
                </div>
                {scalePieces.length ? <PieceScaleView pieces={scalePieces} codes={codes} letters={letterMap} ro={ro} onPatch={setPiece} />
                  : <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">ซ่อนอยู่ทุกกลุ่ม — กดชื่อกลุ่มด้านบนเพื่อแสดง</div>}
              </div>
            )
          ) : pieceView === "overview" ? (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              {!shown.length ? <div className="p-6 text-center text-sm text-slate-500">ไซส์ {curLabel} ยังไม่มีชิ้นแบบ</div> : groupsOf.map((g) => (
                <div key={g.k}>
                  <GroupHead label={g.label} count={g.items.length} open={grpOpen[g.k]} onToggle={() => setGrpOpen({ ...grpOpen, [g.k]: !grpOpen[g.k] })} />
                  {grpOpen[g.k] && !!g.items.length && (
                    <div className="grid grid-cols-2 gap-2 py-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                      {g.items.map((p) => <PieceCard key={p.id} p={p} code={codes.get(p.id) ?? ""} letter={letterMap.get(p.id) ?? ""} ro={ro} onToggle={(lay) => setPiece(p.id, { skip: lay ? undefined : true })} onTurn={(op) => turn(p, op)} />)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[1180px] border-collapse">
              <thead><tr>
                <th className={th}>ชิ้น</th><th className={th}>ส่วนของกระเป๋า</th><th className={th}>{t("ชั้น / ติดกับ", "Layer / attached to")}</th><th className={th}>รหัสชิ้น / โน้ต</th><th className={th}>วางบนผ้า</th>
                <th className={th}>ขนาดสำเร็จ (ซม.)</th><th className={th}>จำนวน</th><th className={th}>คู่ซ้าย-ขวา</th><th className={th}>เผื่อเย็บ</th><th className={th}>ทำจาก</th>{!ro && <th className={th}>จัดการ</th>}
              </tr></thead>
              {!!shown.length && groupsOf.map((g) => (
                <tbody key={g.k}>
                  <tr><td colSpan={ro ? 10 : 11} className="border-b border-slate-200 bg-slate-50/60 px-2"><GroupHead label={g.label} count={g.items.length} open={grpOpen[g.k]} onToggle={() => setGrpOpen({ ...grpOpen, [g.k]: !grpOpen[g.k] })} /></td></tr>
                  {grpOpen[g.k] && g.items.map((p) => <PieceRow key={p.id} p={p} code={codes.get(p.id) ?? ""} letter={letterMap.get(p.id) ?? ""} ro={ro} groups={doc.groups}
                    hosts={shown.filter((x) => x.id !== p.id)} codes={codes} onLining={() => makeLining(p)}
                    onChange={(patch) => setPiece(p.id, patch)} onRemove={() => setDelP(p)} onDup={() => dupPiece(p)} onTurn={(op) => turn(p, op)} onNewGroup={() => void newGroupFor(p.id)} />)}
                </tbody>
              ))}
            </table>
            {!shown.length && <div className="p-6 text-center text-sm text-slate-500">ไซส์ {curLabel} ยังไม่มีชิ้นแบบ — เพิ่มชิ้นสี่เหลี่ยม · โยนไฟล์{tabs.length > 1 ? " · คัดลอกจากไซส์อื่น" : ""} · หรือดึงจากสตูดิโอแพทเทิร์น</div>}
          </div>
          )}
          <p className="text-xs text-slate-500">ขนาดสำเร็จ = ขนาดหลังเย็บ · เส้นตัดจริง = บวกเผื่อเย็บรอบชิ้น · คู่ซ้าย-ขวา = ชิ้นที่ 2, 4… ถูกพลิกกระจกให้อัตโนมัติตอนวางบนผ้า</p>
        </div>
      </div>

      {askNode}
      <ConfirmDialog open={!!delP} onClose={() => setDelP(null)} onConfirm={() => { if (delP) removePiece(delP); setDelP(null); }} variant="danger"
        title="ลบชิ้นนี้?" confirmText="ลบชิ้น"
        message={<>ลบ <b>{delP ? `${letterMap.get(delP.id) ?? ""} · ${delP.name || partLabel(delP.part)}` : ""}</b> ออกจากแบบตัด ไซส์ {curLabel} · แผนวางที่ใช้แบบตัดนี้จะไม่มีชิ้นนี้หลังบันทึก · ลบแล้วยังกด “ย้อนกลับ” ได้ก่อนบันทึก</>} />
      <PatternImportModal file={importFile} sizeLabel={curLabel} room={MAX_PIECES - doc.pieces.length}
        saved={importSrc.current.fileId ? imports[importSrc.current.fileId] ?? null : null} onState={canEdit ? (s) => void saveImportState(s) : undefined}
        takenBodies={shown.filter((p) => p.part === "front" || p.part === "back").length}
        onClose={() => { setImportFile(null); setImportFrom(null); }}
        onImport={(ps) => { setImportFile(null); addPieces(importFrom ? ps.map((p) => ({ ...p, note: p.note ? p.note : importFrom.slice(0, 300) })) : ps); setImportFrom(null); }} />
      <CopySizeModal open={copyOpen} sizes={tabs.filter((s) => s.key !== cur)} counts={Object.fromEntries(tabs.map((s) => [s.key, piecesOfSize(doc.pieces, s.key).length]))} target={curLabel}
        onClose={() => setCopyOpen(false)} onCopy={(src, pct) => { setCopyOpen(false); copyFrom(src, pct); }} />
      {srcOpen && <ImportFileModal open initialTab="ticket" dest="แบบตัด" skuCode={row.parent_code ?? null} onClose={() => setSrcOpen(false)}
        onFile={(file, from) => { setSrcOpen(false); setImportFrom(from.startsWith("ตั๋ว") ? `จาก${from}` : null); void openFile(file); }}
        onProject={(pick) => { setSrcOpen(false); const ps = studioToLay(pick.pieces, `จากแพทเทิร์น ${pick.name}`); if (ps.length) addPieces(ps); else toast.warning("ไม่มีชิ้นที่อ่านได้"); }} />}
    </div>
  );
}

/** หัวกลุ่ม วาง / ไม่วาง — กดเพื่อซ่อน/แสดง · chip = แบบปุ่มเม็ด (มุมมองขนาดจริง) */
function GroupHead({ label, count, open, chip, onToggle }: { label: string; count: number; open: boolean; chip?: boolean; onToggle: () => void }) {
  if (chip) return (
    <button type="button" aria-pressed={open} onClick={onToggle}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs ${open ? "border-indigo-200 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-500"}`}>
      <Icon value={open ? "i:eye" : "i:eye-off"} size={14} /> {label} ({count})
    </button>
  );
  return (
    <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-2 py-2 text-left text-sm font-medium text-slate-700">
      <Icon value={open ? "i:chevron-down" : "i:chevron-right"} size={16} /> {label} <span className="font-normal text-slate-500">({count})</span>
      <span className="ml-auto text-xs font-normal text-slate-400">{open ? "กดเพื่อซ่อน" : "ซ่อนอยู่ · กดเพื่อแสดง"}</span>
    </button>
  );
}

/** ปุ่มหมุน 90° ทวน/ตามเข็ม + พลิกซ้าย-ขวา (รูเจาะ/เส้นในตามไปด้วย · ย้อนกลับได้) */
export function TurnButtons({ onTurn }: { onTurn: (op: "cw" | "ccw" | "flip") => void }) {
  const b = "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50";
  return (
    <span className="inline-flex gap-1">
      <button type="button" onClick={() => onTurn("ccw")} title="หมุนทวนเข็ม 90°" aria-label="หมุนทวนเข็ม 90°" className={b}><Icon value="i:rotate-2" size={16} /></button>
      <button type="button" onClick={() => onTurn("cw")} title="หมุนตามเข็ม 90°" aria-label="หมุนตามเข็ม 90°" className={b}><Icon value="i:rotate-clockwise-2" size={16} /></button>
      <button type="button" onClick={() => onTurn("flip")} title="พลิกซ้าย-ขวา (กระจก)" aria-label="พลิกซ้าย-ขวา" className={b}><Icon value="i:flip-vertical" size={16} /></button>
    </span>
  );
}

/** การ์ดชิ้นในโหมดภาพรวม — รูปชิ้น + รหัส + ส่วน + ขนาด · กด = สลับ วาง/ไม่วาง (ชิ้นสีพื้น/กลุ่มวัสดุ ไม่ต้องวางเสมอ) */
function PieceCard({ p, code, letter, ro, onToggle, onTurn }: { p: LayPiece; code: string; letter: string; ro: boolean; onToggle: (lay: boolean) => void; onTurn: (op: "cw" | "ccw" | "flip") => void }) {
  const b = shapeBox(p.shape);
  const forced = p.fill?.kind === "plain" || p.fill?.kind === "group", lay = !forced && !p.skip;
  const off = !lay;
  return (
    <div className={`flex flex-col rounded-xl border ${off ? "border-dashed border-slate-300 bg-slate-50" : "border-indigo-200 bg-white"}`}>
    <button type="button" disabled={ro || forced} onClick={() => onToggle(!lay)} aria-pressed={lay}
      title={forced ? "ชิ้นสีพื้น (กลุ่มวัสดุ) ไม่ต้องวางบนผ้า" : lay ? "กดเพื่อตั้งเป็น ไม่วาง" : "กดเพื่อตั้งเป็น วาง"}
      className={`flex flex-col items-center gap-1 rounded-t-xl p-2 text-center transition ${off ? "opacity-60" : "hover:bg-indigo-50/40"} ${ro || forced ? "cursor-default" : "cursor-pointer"}`}>
      <PieceThumb piece={p} size={96} centerLine color={off ? "#94a3b8" : "#4f46e5"} />
      <div className="flex items-center gap-1">
        <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white ${off ? "bg-slate-400" : "bg-indigo-600"}`}>{letter}</span>
        <span className="font-mono text-[11px] font-bold text-slate-500">{code}</span>
      </div>
      <div className="w-full truncate text-xs font-medium text-slate-800">{isLining(p) && <span className="mr-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800">ซับ</span>}{p.name || partLabel(p.part)}</div>
      <div className="text-[11px] text-slate-500">{r1(b.w)}×{r1(b.h)} ซม.{p.count > 1 ? ` · ×${p.count}` : ""}{p.mirror ? " · คู่" : ""}</div>
      <span className={`rounded-full px-2 py-px text-[11px] ${forced ? "bg-slate-100 text-slate-500" : lay ? "bg-indigo-50 text-indigo-700" : "bg-slate-200 text-slate-500"}`}>{forced ? "สีพื้น · ไม่ต้องวาง" : lay ? "วาง" : "ไม่วาง"}</span>
      {p.note && <div className="line-clamp-2 w-full text-[11px] text-amber-700">{p.note}</div>}
    </button>
    {!ro && <div className="flex justify-center border-t border-slate-100 py-1"><TurnButtons onTurn={onTurn} /></div>}
    </div>
  );
}

/** ส่วนของกระเป๋า: เลือกจากรายการ (ตั้งประเภท + ชื่อ) หรือพิมพ์ชื่อเอง (ประเภทเดาจากชื่อ · เดาไม่ได้ = ประเภทเดิม) */
function PartCombo({ p, ro, onChange }: { p: LayPiece; ro: boolean; onChange: (patch: Partial<LayPiece>) => void }) {
  const typed = (v: string) => {
    const name = v.slice(0, 80), hit = LAY_PARTS.find((x) => x.th === name.trim());
    onChange({ name, part: hit?.key ?? (name.trim() ? guessPartFromName(name) ?? p.part : p.part) });
  };
  return (
    <div className="w-44">
      <div className="flex h-9 items-center rounded-md border border-slate-300 bg-white focus-within:border-indigo-400">
        <input disabled={ro} value={p.name} onChange={(e) => typed(e.target.value)} placeholder={partLabel(p.part)} aria-label="ส่วนของกระเป๋า" title={`ประเภท: ${partLabel(p.part)}`} className="h-full min-w-0 flex-1 rounded-l-md bg-transparent px-2 text-sm outline-none disabled:text-slate-500" />
        {!ro && (
          <Popover align="right" panelClassName="w-48 overflow-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
            trigger={(toggle) => <button type="button" onClick={toggle} aria-label="เลือกส่วนของกระเป๋า" className="flex h-full w-7 shrink-0 items-center justify-center text-slate-500 hover:text-slate-700"><Icon name="chevron-down" /></button>}>
            {(close) => (
              <div className="text-sm">
                {LAY_PARTS.map((x) => (
                  <button key={x.key} type="button" onClick={() => { onChange({ part: x.key, name: x.th }); close(); }}
                    className={`block w-full rounded-md px-2 py-1.5 text-left hover:bg-slate-50 ${p.part === x.key ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-700"}`}>{x.th}</button>
                ))}
              </div>
            )}
          </Popover>
        )}
      </div>
      <div className="mt-1 text-[11px] text-slate-400">เลือก หรือพิมพ์ชื่อเอง</div>
    </div>
  );
}

/** ชั้น (ตัวนอก/ซับใน) + ติดกับชิ้นไหน (ประกบ / เย็บบน) · ชิ้นที่ติดถูกลบ = เตือน */
function LayerCell({ p, ro, hosts, codes, onChange }: { p: LayPiece; ro: boolean; hosts: LayPiece[]; codes: Map<string, string>; onChange: (patch: Partial<LayPiece>) => void }) {
  const t = useT();
  const lin = isLining(p), host = p.attach ? hosts.find((h) => h.id === p.attach!.to) : null;
  const setAttach = (a: LayAttach | undefined) => onChange({ attach: a });
  const sel = "h-8 rounded-md border border-slate-300 bg-white px-1 text-xs disabled:bg-slate-50";
  return (
    <div className="flex w-48 flex-col gap-1">
      <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-xs" role="group" aria-label={t("ชั้น", "Layer")}>
        {([[false, t("ตัวนอก", "Outer")], [true, t("ซับใน", "Lining")]] as const).map(([v, label]) => (
          <button key={String(v)} type="button" disabled={ro || (p.part === "lining" && !v)} aria-pressed={lin === v} onClick={() => onChange({ layer: v ? "lining" : undefined })}
            className={`h-7 flex-1 rounded ${lin === v ? (v ? "bg-amber-100 font-semibold text-amber-800" : "bg-indigo-50 font-semibold text-indigo-700") : "text-slate-500 hover:bg-slate-50"}`}>{label}</button>
        ))}
      </div>
      <div className="flex gap-1">
        <select disabled={ro} value={p.attach?.how ?? "backs"} onChange={(e) => p.attach && setAttach({ ...p.attach, how: e.target.value as LayAttach["how"] })} aria-label={t("ติดแบบไหน", "How attached")} className={`${sel} w-16`}>
          {ATTACH_HOWS.map((h) => <option key={h.key} value={h.key}>{t(h.th, h.en)}</option>)}
        </select>
        <select disabled={ro} value={p.attach?.to ?? ""} onChange={(e) => setAttach(e.target.value ? { to: e.target.value, how: p.attach?.how ?? (lin ? "backs" : "sewn") } : undefined)} aria-label={t("ติดกับชิ้น", "Attached to piece")} className={`${sel} min-w-0 flex-1`}>
          <option value="">{t("— ไม่ติดกับชิ้นไหน", "— not attached")}</option>
          {p.attach && !host && <option value={p.attach.to}>{t("(ชิ้นที่ติดถูกลบ)", "(deleted piece)")}</option>}
          {hosts.map((h) => <option key={h.id} value={h.id}>{codes.get(h.id)} · {h.name || partLabel(h.part)}</option>)}
        </select>
      </div>
      {p.attach && !host && <span className="text-[11px] text-red-600">{t("ชิ้นที่ประกบถูกลบแล้ว — เลือกใหม่", "The attached piece was deleted — pick again")}</span>}
    </div>
  );
}

function PieceRow({ p, code, letter, ro, groups, hosts, codes, onLining, onChange, onRemove, onDup, onTurn, onNewGroup }: { p: LayPiece; code: string; letter: string; ro: boolean; groups: LayGroup[]; hosts: LayPiece[]; codes: Map<string, string>; onLining: () => void; onChange: (patch: Partial<LayPiece>) => void; onRemove: () => void; onDup: () => void; onTurn: (op: "cw" | "ccw" | "flip") => void; onNewGroup: () => void }) {
  const b = shapeBox(p.shape);
  const [w, setW] = useState(String(r1(b.w))), [h, setH] = useState(String(r1(b.h)));
  const [noteOpen, setNoteOpen] = useState(!!p.note);
  useEffect(() => { setW(String(r1(b.w))); setH(String(r1(b.h))); }, [b.w, b.h]);
  const commitSize = () => {
    const nw = Number(w), nh = Number(h);
    if (!(nw > 0 && nh > 0 && nw <= 500 && nh <= 500)) { setW(String(r1(b.w))); setH(String(r1(b.h))); return; }
    const r = resizePieceTo(p, nw, nh);
    if (r) onChange(r);
  };
  const inp = "h-9 rounded-md border border-slate-300 bg-white px-2 text-sm disabled:bg-slate-50";
  const td = "border-b border-slate-100 px-3 py-3 align-middle";
  const forced = p.fill?.kind === "plain" || p.fill?.kind === "group", lay = !forced && !p.skip;
  return (
    <tr>
      <td className={td}>
        <div className="flex w-14 flex-col items-center gap-1">
          <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-indigo-50"><PieceThumb piece={p} size={44} centerLine /></span>
          <span className="font-mono text-xs font-bold text-indigo-700" title="รหัสชิ้นอัตโนมัติ (ตามส่วน + ลำดับ)">{code}</span>
        </div>
      </td>
      <td className={td}><PartCombo p={p} ro={ro} onChange={onChange} /></td>
      <td className={td}><LayerCell p={p} ro={ro} hosts={hosts} codes={codes} onChange={onChange} /></td>
      <td className={td}>
        <div className="flex flex-col items-start gap-1.5">
          <span className="flex h-9 w-28 items-center gap-2 rounded-md border border-slate-300 bg-white px-1.5" title="รหัสชิ้นตามลำดับ — ตัวเดียวกับหมุดบนรูปกระเป๋า">
            <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-indigo-600 px-1 text-xs font-bold text-white">{letter}</span>
            <span className="text-sm text-slate-700">{letter}</span>
          </span>
          {noteOpen || p.note ? (
            <input disabled={ro} autoFocus={noteOpen && !p.note} value={p.note ?? ""} onChange={(e) => onChange({ note: e.target.value.slice(0, 300) || undefined })} onBlur={() => { if (!p.note) setNoteOpen(false); }}
              placeholder="โน้ต เช่น ลายหัวขึ้น" aria-label="โน้ตชิ้น" className="h-8 w-40 rounded-md border border-slate-300 px-2 text-xs" />
          ) : !ro && (
            <button type="button" onClick={() => setNoteOpen(true)} className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 text-[11px] text-slate-500 hover:bg-slate-50"><Icon name="plus" /> เพิ่มโน้ต</button>
          )}
        </div>
      </td>
      <td className={td}>
        <ToggleSwitch on={lay} disabled={ro || forced} onChange={(v) => onChange({ skip: v ? undefined : true })}
          title={forced ? "ชิ้นสีพื้น (กลุ่มวัสดุ) ไม่ต้องวางบนผ้า" : "วาง = ต้องวางบนผ้าลาย · ไม่วาง = ไม่ขึ้นในรายการวาง ไม่นับว่าขาด (เช่น หูหิ้วหนังสำเร็จ / ตัดจากผ้าอื่น)"}
          label={<span className={`whitespace-nowrap text-xs ${lay ? "text-indigo-700" : "text-slate-400"}`}>{lay ? "วาง" : "ไม่วาง"}</span>} />
      </td>
      <td className={td}>
        <div className="flex items-center gap-1 whitespace-nowrap text-sm text-slate-500">
          <input disabled={ro} inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} onBlur={commitSize} onKeyDown={(e) => e.key === "Enter" && commitSize()} className={`${inp} w-14 text-center text-slate-800`} aria-label="กว้าง" />
          <span>×</span>
          <input disabled={ro} inputMode="decimal" value={h} onChange={(e) => setH(e.target.value)} onBlur={commitSize} onKeyDown={(e) => e.key === "Enter" && commitSize()} className={`${inp} w-14 text-center text-slate-800`} aria-label="สูง" />
          <span className="text-xs">ซม.</span>
        </div>
      </td>
      <td className={td}>
        <input disabled={ro} type="number" min={1} max={MAX_COUNT} value={p.count} onChange={(e) => onChange({ count: Math.max(1, Math.min(MAX_COUNT, Math.round(Number(e.target.value) || 1))) })} aria-label="จำนวน" className={`${inp} w-14 text-center`} />
      </td>
      <td className={td}>
        <label className="flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-600"><input disabled={ro} type="checkbox" checked={p.mirror} onChange={(e) => onChange({ mirror: e.target.checked })} /> พลิกคู่</label>
      </td>
      <td className={td}>
        <div className="flex items-center gap-1 whitespace-nowrap text-xs text-slate-500">
          <input disabled={ro} inputMode="decimal" value={p.allow} onChange={(e) => onChange({ allow: Math.max(0, Math.min(5, Number(e.target.value) || 0)) })} aria-label="เผื่อเย็บ" className={`${inp} w-14 text-center text-slate-800`} /> ซม.
        </div>
      </td>
      <td className={td}>
        <FillCapsules value={p.fill ?? { kind: "fabric" }} groups={groups} ro={ro} onChange={(f) => onChange({ fill: f.kind === "fabric" ? undefined : f })} onNewGroup={onNewGroup} />
      </td>
      {!ro && (
        <td className={td}>
          <div className="flex items-center gap-1">
            <TurnButtons onTurn={onTurn} />
            {!isLining(p) && <button type="button" onClick={onLining} title="สร้างซับจากชิ้นนี้ (รูปเดียวกัน · ประกบชิ้นนี้ · ทำจากกลุ่มผ้าซับ)" aria-label="สร้างซับจากชิ้นนี้" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50"><Icon value="i:stack" /></button>}
            <button type="button" onClick={onDup} title="คัดลอกชิ้น" aria-label="คัดลอกชิ้น" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Icon name="copy" /></button>
            <button type="button" onClick={onRemove} title="ลบชิ้น" aria-label="ลบชิ้น" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-500 hover:bg-rose-50"><Icon name="trash" /></button>
          </div>
        </td>
      )}
    </tr>
  );
}

/** ชิ้นจากสตูดิโอแพทเทิร์น (ป๊อปนำเข้าไฟล์ › แท็บสตูดิโอ) → ชิ้นแบบตัด · ส่วนของกระเป๋าเดาจากชื่อชิ้น · โน้ตบอกแหล่ง */
function studioToLay(pieces: ProjectPiece[], from: string): LayPiece[] {
  const out: LayPiece[] = [];
  for (const p of pieces) {
    const shape = cleanShape(p.shape); if (!shape) continue;
    const b = shapeBox(shape);
    const holes = (p.holes ?? []).map(cleanShape).filter((h): h is Shape => !!h).map((h) => { const hb = shapeBox(h); return fitShape(h, hb.x - b.x, hb.y - b.y, hb.w, hb.h); });
    out.push({ id: newId("p"), part: guessPartFromName(p.name) ?? "other", name: p.name.slice(0, 80) || "ชิ้น", shape: normalizeShape(shape), ...(holes.length ? { holes } : {}), count: Math.max(1, Math.min(MAX_COUNT, p.count || 1)), mirror: false, allow: Math.min(5, Math.max(0, p.allow || 0)), src: "pattern", note: from.slice(0, 300) });
  }
  return out;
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
