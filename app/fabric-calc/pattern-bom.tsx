"use client";

/**
 * แพตเทิร์น → สูตร BOM — แท็บที่ 3 ของหน้า /fabric-calc (สเปก BOM §2 + §5 · เจ้าของเลือก 2026-12-07 "เอาตามตัวอย่าง + ข้อเสนอ 1–5")
 *   ① นำเข้า: ไฟล์ .dxf (CLO3D/AAMA) .ai .pdf .svg ผ่านตัวนำเข้าเดิม (PatternImportModal) · หรือถ่ายรูปแบบกระดาษ (PhotoModal traceOnly
 *      + แผ่น/การ์ดเครื่องหมาย แก้เอียง/เลนส์ด้วยเรขาคณิต — ไม่ให้ AI เดาขนาด) → ถามว่าเส้นที่ลอก = เส้นตัด หรือ เส้นเย็บ
 *      · โมเดล 3D .glb (model-import.tsx · 2026-12-26) แกะเป็นชิ้น + ชั้นวัสดุ + อะไหล่
 *   ② ตรวจชิ้น: ชื่อ · จำนวนต่อใบ · เผื่อเย็บ (ชิ้นที่ไฟล์บอกเผื่อมาแล้ว ล็อกไว้ ไม่บวกซ้ำ) · หมุนได้ไหม · วัสดุ (ไฟล์เขียนชื่อวัสดุไว้ = เสนอให้เลือก ไม่ผูกเอง)
 *   ③ อะไหล่ที่ไฟล์ไม่มี (ซิป ห่วง ป้าย ฯลฯ) — ComponentPicker
 *   ④ จัดวางผ้าด้วยตัวเดิม (components/pattern-sheet/nest.worker → lib/pattern-nest) แยกตามวัสดุ — โชว์ "พื้นที่ชิ้นงาน" แยกจาก "ปริมาณเบิกจริง"
 *   ⑤ เลือกสินค้า + เวอร์ชันสูตร → ส่งเข้าคิวขอแก้สูตร (bom_change_requests) — ไม่เขียน bom_lines ตรง · หัวหน้าอนุมัติในคิวเดิม
 *   ร่างงานเก็บต่อคน (user-prefs · ไม่ต้องเพิ่มตาราง) — เปิดแก้ · ทำซ้ำ · ลบ (ย้อนกลับได้) · ส่งแล้วยกเลิกคำขอได้จากแจ้งผลมุมจอ
 * สูตร: lib/pattern-bom.ts (เทสต์ lib/__tests__/pattern-bom.test.ts) · คู่มือ docs/pattern-to-bom.md
 * ของกลาง: PatternImportModal · PhotoModal · ShapeEditor · ComponentPicker · SkuPicker · BomChangeRequestQueue · ERPModal · ConfirmDialog · ScrollTabs · useToast · useUserPref · Icon
 */
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ComponentPicker, type BomComponent } from "@/components/material-picker";
import { useFileDrop } from "@/components/file-drop";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { PatternImportModal, IMPORT_EXTS } from "@/components/fabric-lay/import-modal";
import type { LayPiece } from "@/lib/fabric-lay";
import type { EditorPiece, ShapeEditorResult } from "@/components/pattern-sheet/shape-editor";
import type { NestItem, NestResult } from "@/lib/pattern-nest";
import { parseDxfPattern, type DxfPiece } from "@/lib/pattern-dxf-import";
import { flattenShape, type Pt } from "@/lib/pattern-shape";
import { useUserPref } from "@/lib/use-user-pref";
import { YARD_CM } from "@/lib/fabric-calc";
import type { BomVersion } from "@/app/api/bom/versions/route";
import type { BomReqLine } from "@/app/api/bom/change-requests/route";
import {
  buildPatternLines, cleanDraft, draftProblems, exportPatternFile, fromGeneric, issueFromNest, mergeLines, nestItemsFor, pbId, pieceStats, rawToSaveLine, setAllow,
  type MatIssue, type PBDraft, type PBGroupRule, type PBMat, type PBPiece, type PBTrim,
} from "@/lib/pattern-bom";

const ShapeEditor = dynamic(() => import("@/components/pattern-sheet/shape-editor").then((m) => m.ShapeEditor), { ssr: false });
const PhotoModal = dynamic(() => import("@/components/pattern-studio/photo-modal").then((m) => m.PhotoModal), { ssr: false });
const ModelImportModal = dynamic(() => import("./model-import").then((m) => m.ModelImportModal), { ssr: false });
const BomChangeRequestQueue = dynamic(() => import("@/components/bom-change-request").then((m) => m.BomChangeRequestQueue), { ssr: false });

type Step = "import" | "pieces" | "trims" | "nest" | "send";
const STEPS: { key: Step; label: string; en: string }[] = [
  { key: "import", label: "① นำเข้า", en: "① Import" }, { key: "pieces", label: "② ตรวจชิ้น", en: "② Check pieces" }, { key: "trims", label: "③ อะไหล่", en: "③ Trims" }, { key: "nest", label: "④ จัดวางผ้า", en: "④ Nest fabric" }, { key: "send", label: "⑤ ส่งเป็นร่างสูตร", en: "⑤ Send recipe draft" },
];
type Saved = { id: string; at: string; d: PBDraft };
const DRAFTS_KEY = "fabric-calc.pattern-bom.drafts";
const MAX_DRAFTS = 8;
const parseDrafts = (raw: unknown): Saved[] | null => Array.isArray(raw)
  ? raw.flatMap((x) => { const o = x as Partial<Saved>; const d = cleanDraft(o?.d); return d && typeof o.id === "string" ? [{ id: o.id, at: String(o.at ?? ""), d }] : []; }) : null;
const emptyDraft = (): PBDraft => ({ v: 1, title: "", pieces: [], trims: [], sets: 10, extra: {}, face: {}, product: null, source: "" });
const toMat = (c: BomComponent): PBMat => ({ sku: c.code, name: c.name, uom: c.uom_name, group: c.material_type, face_width_cm: c.fabric_width_cm, loss_percent: c.loss_percent, sheet_width_cm: c.sheet_width_cm ?? null, sheet_length_cm: c.sheet_length_cm ?? null, image_key: c.image_key });
const fmt = (v: number, d = 2) => v.toLocaleString("th-TH", { maximumFractionDigits: d });
const inputCls = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm focus:border-indigo-400 focus:outline-none";
const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50 disabled:opacity-40";
const btnMain = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40";

/** จัดวางใน Web Worker เดิม (หน้าจอไม่ค้าง) — คืน ตัวยกเลิก + ผลลัพธ์ */
function nestInWorker(tx: ReturnType<typeof useT>, items: NestItem[], width: number, gap: number): { stop: () => void; done: Promise<NestResult> } {
  let w: Worker | null = null;
  const done = new Promise<NestResult>((resolve, reject) => {
    try { w = new Worker(new URL("../../components/pattern-sheet/nest.worker.ts", import.meta.url)); } catch (e) { reject(e); return; }
    w.onmessage = (e: MessageEvent<{ type: string; result?: NestResult; message?: string }>) => {
      if (e.data.type === "done" && e.data.result) { w?.terminate(); resolve(e.data.result); }
      else if (e.data.type === "error") { w?.terminate(); reject(new Error(e.data.message || tx("จัดวางไม่สำเร็จ", "Nesting failed"))); }
    };
    w.onerror = () => { w?.terminate(); reject(new Error(tx("จัดวางไม่สำเร็จ", "Nesting failed"))); };
    w.postMessage({ items, opts: { width, gap } });
  });
  return { stop: () => w?.terminate(), done };
}

/** รูปชิ้น: เส้นตัด (ทึบ) + เส้นเย็บ (ประ) + ทางผ้า */
function PieceThumb({ p, size = 72 }: { p: PBPiece; size?: number }) {
  const st = pieceStats(p);
  const xs = st.cut.map((q) => q[0]), ys = st.cut.map((q) => q[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(1, st.cutW), h = Math.max(1, st.cutH), k = (size - 6) / Math.max(w, h);
  const pts = (P: Pt[]) => P.map(([x, y]) => `${((x - x0) * k + 3).toFixed(1)},${((y - y0) * k + 3).toFixed(1)}`).join(" ");
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 rounded-md bg-slate-50" aria-hidden>
      <polygon points={pts(st.cut)} fill="#e0e7ff" stroke="#4f46e5" strokeWidth={1.2} />
      {p.allow > 0 && <polygon points={pts(flattenShape(p.shape))} fill="none" stroke="#64748b" strokeWidth={0.8} strokeDasharray="3 2" />}
      {p.grain && <polyline points={pts([p.grain[0], p.grain[1]])} stroke="#0f766e" strokeWidth={1} />}
    </svg>
  );
}

/** ไฟล์เขียนชื่อวัสดุไว้ → ค้นในคลังแล้วเสนอ 3 ตัว (ผู้ใช้กดเลือกเอง · ข้อเสนอ 4) */
function MatSuggest({ hint, onPick }: { hint: string; onPick: (c: BomComponent) => void }) {
  const tx = useT();
  const [opts, setOpts] = useState<BomComponent[] | null>(null);
  useEffect(() => {
    let off = false;
    const q = hint.replace(/[%_,()]/g, " ").trim().slice(0, 40);
    apiFetch(`/api/bom/components?limit=3&search=${encodeURIComponent(q)}`).then((r) => r.json()).then((j: { data?: BomComponent[] }) => { if (!off) setOpts(j.data ?? []); }).catch(() => { if (!off) setOpts([]); });
    return () => { off = true; };
  }, [hint]);
  return (
    <div className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
      {tx("ไฟล์เขียนว่า “", "The file says “")}{hint}” {opts === null ? tx("· กำลังค้น…", "· searching…") : opts.length ? tx("· เลือกวัสดุที่ตรง:", "· pick the matching material:") : tx("· ไม่พบในคลัง ค้นเองด้านบน", "· not found, search above")}
      {opts?.map((c) => <button key={c.id} type="button" onClick={() => onPick(c)} className="ml-1 mt-0.5 rounded border border-amber-300 bg-white px-1.5 py-0.5 hover:bg-amber-100">{c.code} {c.name}</button>)}
    </div>
  );
}

export function PatternBomTab() {
  const toast = useToast(), tx = useT();
  const [step, setStep] = useState<Step>("import");
  const [d, setD] = useState<PBDraft>(emptyDraft);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useUserPref<Saved[]>(DRAFTS_KEY, [], parseDrafts);
  const edit = (fn: (x: PBDraft) => PBDraft) => { setD(fn); setDirty(true); };
  const setPieces = (fn: (ps: PBPiece[]) => PBPiece[]) => edit((x) => ({ ...x, pieces: fn(x.pieces) }));

  // ── ① นำเข้า ──
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const dxfRef = useRef<DxfPiece[]>([]);
  const [photoAsk, setPhotoAsk] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [photoLine, setPhotoLine] = useState<"sew" | "cut">("cut");
  const [photoAllow, setPhotoAllow] = useState("1");
  const pickFile = async (f: File | null) => {
    if (!f) return;
    dxfRef.current = [];
    if (/\.dxf$/i.test(f.name)) { try { dxfRef.current = parseDxfPattern(await f.text())?.pieces ?? []; } catch { /* ตัวนำเข้าแจ้งเอง */ } }
    setFile(f);
  };
  const fromFile = (ls: LayPiece[]) => {
    const name = file?.name ?? tx("ไฟล์", "File");
    const isDxf = /\.dxf$/i.test(name);
    // DXF: เติมทางผ้า/รอยบาก/ชื่อวัสดุ/ที่มาของเผื่อ จากตัวอ่านเดิม (จับคู่ตามชื่อชิ้น แล้วตามลำดับ)
    const used = new Set<number>();
    const made = ls.map((l, i) => {
      let j = dxfRef.current.findIndex((x, k) => !used.has(k) && x.name === l.name);
      if (j < 0 && dxfRef.current[i] && !used.has(i)) j = i;
      const src = j >= 0 ? dxfRef.current[j] : null;
      if (j >= 0) used.add(j);
      const allowSrc = isDxf && src && !src.cutOnly && src.allow > 0 ? "file" as const : "user" as const;
      const [p] = fromGeneric([{ name: l.name, count: l.count, shape: l.shape, holes: l.holes, allow: l.allow, grain: src?.grain ?? null, notches: src?.notches, mats: src?.material ? [{ name: src.material }] : [] }], name, allowSrc);
      return p;
    });
    setPieces((ps) => [...ps, ...made]);
    edit((x) => ({ ...x, title: x.title || name.replace(/\.[^.]+$/, ""), source: [x.source, name].filter(Boolean).join(" + ").slice(0, 200) }));
    setFile(null); setStep("pieces");
    const fromFileAllow = made.filter((p) => p.allowSrc === "file").length;
    toast.success(tx(`เพิ่ม ${made.length} ชิ้นจาก ${name}${fromFileAllow ? ` · ${fromFileAllow} ชิ้นมีเผื่อเย็บจากไฟล์แล้ว (ล็อกไว้ ไม่บวกซ้ำ)` : ""}`, `Added ${made.length} pieces from ${name}${fromFileAllow ? ` · ${fromFileAllow} already include seam allowance (locked, not added twice)` : ""}`));
  };
  // โมเดล 3D (.glb) — แกะชิ้นในเครื่อง ไม่อัปไฟล์ (model-import.tsx)
  const modelRef = useRef<HTMLInputElement>(null);
  const [glb, setGlb] = useState<File | null>(null);
  const pickGlb = (f: File | null) => { if (!f) return; if (!/\.glb$/i.test(f.name)) { toast.warning(tx("ต้องเป็นไฟล์ .glb", "It must be a .glb file")); return; } setGlb(f); };
  const glbDrop = useFileDrop((fs) => pickGlb(fs[0] ?? null), { paste: false });
  const fromModel = (ps: PBPiece[], ts: PBTrim[], name: string) => {
    const before = d;
    edit((x) => ({ ...x, pieces: [...x.pieces, ...ps], trims: [...x.trims, ...ts], title: x.title || name.replace(/\.[^.]+$/, ""), source: [x.source, name].filter(Boolean).join(" + ").slice(0, 200) }));
    setGlb(null); setStep("pieces");
    toast.undo(tx(`เพิ่ม ${ps.length} ชิ้น${ts.length ? ` + อะไหล่ ${ts.length}` : ""} จาก ${name}`, `Added ${ps.length} pieces${ts.length ? ` + ${ts.length} trims` : ""} from ${name}`), () => setD(before), { ms: 10000 });
  };
  const fromPhoto = (ps: EditorPiece[]) => {
    setPhotoOpen(false);
    if (!ps.length) return;
    const cut = photoLine === "cut", a = Math.max(0, Math.min(5, Number(photoAllow) || 0));
    // เส้นตัด = รวมเผื่อแล้ว → ล็อกเผื่อ 0 (ห้ามบวกเพิ่มโดยไม่ยืนยัน) · เส้นเย็บ = บวกเผื่อที่ผู้ใช้ใส่
    const made = fromGeneric(ps.map((p) => ({ name: p.name, count: p.count, shape: p.shape, holes: p.holes, allow: cut ? 0 : a, grain: p.grain ?? null, notches: p.notches })), "รูปถ่าย", "user")
      .map((p) => cut ? { ...p, allow: 0, allowSrc: "file" as const } : p);
    setPieces((x) => [...x, ...made]);
    edit((x) => ({ ...x, title: x.title || tx("แบบจากรูปถ่าย", "Pattern from photo"), source: [x.source, "รูปถ่าย"].filter(Boolean).join(" + ").slice(0, 200) }));
    setStep("pieces");
    toast.success(tx(`ลอกได้ ${made.length} ชิ้น — ตรวจขนาดกับของจริงก่อนใช้`, `Traced ${made.length} pieces — check sizes against the real thing first`));
  };

  // ── ② ชิ้น ──
  const [shapeFor, setShapeFor] = useState<string | null>(null);
  const [allowAsk, setAllowAsk] = useState<{ id: string; v: number } | null>(null);
  const patch = (id: string, v: Partial<PBPiece>) => setPieces((ps) => ps.map((p) => (p.id === id ? { ...p, ...v } : p)));
  const changeAllow = (p: PBPiece, v: number) => { const n = setAllow(p, v); if (n) patch(p.id, n); else setAllowAsk({ id: p.id, v }); };
  const removePiece = (p: PBPiece) => {
    const idx = d.pieces.findIndex((x) => x.id === p.id);
    setPieces((ps) => ps.filter((x) => x.id !== p.id));
    toast.undo(tx(`ลบชิ้น “${p.name}” แล้ว`, `Piece “${p.name}” deleted`), () => setPieces((ps) => { const n = [...ps]; n.splice(Math.min(idx, n.length), 0, p); return n; }));
  };
  const dupPiece = (p: PBPiece) => setPieces((ps) => { const i = ps.findIndex((x) => x.id === p.id); const n = [...ps]; n.splice(i + 1, 0, { ...p, id: pbId(), name: tx(`${p.name} (สำเนา)`, `${p.name} (copy)`) }); return n; });
  const matAll = (m: PBMat) => { const n = d.pieces.filter((p) => !p.mat).length; setPieces((ps) => ps.map((p) => (p.mat ? p : { ...p, mat: m }))); toast.success(tx(`ใส่ ${m.name} ให้ ${n} ชิ้นที่ยังว่าง`, `Set ${m.name} on ${n} empty pieces`)); };
  const shapePiece = d.pieces.find((p) => p.id === shapeFor) ?? null;
  const applyShape = (r: ShapeEditorResult) => {
    const q = r.pieces[0];
    if (shapePiece && q) patch(shapePiece.id, { shape: q.shape, holes: q.holes, count: Math.max(1, q.count), name: q.name || shapePiece.name, allow: q.allow, allowSrc: q.allow > 0 ? (shapePiece.allowSrc === "file" && q.allow === shapePiece.allow ? "file" : "user") : shapePiece.allowSrc === "file" ? "file" : "none", grain: q.grain && q.grain.length >= 2 ? [q.grain[0], q.grain[1]] : null, notches: q.notches });
    setShapeFor(null);
  };
  const download = (kind: "dxf" | "dxf-aama" | "svg") => {
    if (!d.pieces.length) return;
    const text = exportPatternFile(d.pieces, kind);
    const url = URL.createObjectURL(new Blob([text], { type: kind === "svg" ? "image/svg+xml" : "application/dxf" }));
    const a = document.createElement("a"); a.href = url; a.download = `${(d.title || "pattern").replace(/[\\/:*?"<>|]/g, "_")}.${kind === "svg" ? "svg" : "dxf"}`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  // ── ③ อะไหล่ ──
  const addTrim = (c: BomComponent) => edit((x) => ({ ...x, trims: [...x.trims, { key: pbId("t"), sku: c.code, name: c.name, qty: 1, uom: c.uom_name }] }));
  const patchTrim = (k: string, v: Partial<PBTrim>) => edit((x) => ({ ...x, trims: x.trims.map((t) => (t.key === k ? { ...t, ...v } : t)) }));
  const removeTrim = (t: PBTrim) => { const before = d.trims; edit((x) => ({ ...x, trims: x.trims.filter((y) => y.key !== t.key) })); toast.undo(tx(`ลบ ${t.name} แล้ว`, `${t.name} deleted`), () => edit((x) => ({ ...x, trims: before }))); };

  // ── ④ จัดวาง ──
  const mats = useMemo(() => { const m = new Map<string, PBMat>(); for (const p of d.pieces) if (p.mat && !m.has(p.mat.sku)) m.set(p.mat.sku, p.mat); return [...m.values()]; }, [d.pieces]);
  const [issues, setIssues] = useState<Record<string, MatIssue & { sig: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const gap = 0.3;
  const faceOf = (m: PBMat) => d.face[m.sku] ?? m.face_width_cm ?? 0;
  const extraOf = (m: PBMat) => d.extra[m.sku] ?? 3;
  const sigs = useMemo(() => Object.fromEntries(mats.map((m) => [m.sku, JSON.stringify([d.pieces.filter((p) => p.mat?.sku === m.sku).map((p) => [p.shape, p.holes ?? null, p.allow, p.count, p.rot]), d.face[m.sku] ?? m.face_width_cm ?? 0, d.extra[m.sku] ?? 3, d.sets])])), [mats, d.pieces, d.face, d.extra, d.sets]);
  const sigOf = (m: PBMat) => sigs[m.sku] ?? "";
  const fresh = (m: PBMat) => !!issues[m.sku] && issues[m.sku].sig === sigOf(m);
  const runNest = async (only?: string) => {
    for (const m of mats) {
      if (only && m.sku !== only) continue;
      const face = faceOf(m);
      if (!(face > 0)) { toast.warning(tx(`${m.name}: ใส่หน้ากว้างผ้าก่อน`, `${m.name}: enter the fabric width first`)); continue; }
      const ps = d.pieces.filter((p) => p.mat?.sku === m.sku), sig = sigOf(m);
      setBusy(m.sku);
      const job = nestInWorker(tx, nestItemsFor(ps, d.sets), face, gap);
      stopRef.current = job.stop;
      try {
        const r = await job.done;
        setIssues((x) => ({ ...x, [m.sku]: { ...issueFromNest(ps, m, face, d.sets, r, extraOf(m)), sig } }));
      } catch (e) { toast.error(tx(`จัดวาง ${m.name} ไม่สำเร็จ`, `Couldn't nest ${m.name}`), { details: e }); }
      finally { setBusy(null); stopRef.current = null; }
    }
  };
  useEffect(() => () => stopRef.current?.(), []);
  const freshIssues = useMemo(() => mats.filter((m) => issues[m.sku]?.sig === sigs[m.sku]).map((m) => issues[m.sku]), [mats, issues, sigs]);
  const [rules, setRules] = useState<PBGroupRule[]>([]);
  useEffect(() => { apiFetch("/api/bom/material-groups").then((r) => r.json()).then((j: { data?: PBGroupRule[] }) => setRules(j.data ?? [])).catch(() => { /* ใช้ค่าเริ่ม area_face ÷ 90 */ }); }, []);

  // ── ⑤ ส่ง ──
  const [attachShape, setAttachShape] = useState(true);
  const [mode, setMode] = useState<"append" | "replace_cut">("replace_cut");
  const [note, setNote] = useState("");
  const [versions, setVersions] = useState<BomVersion[] | null>(null);
  const [verId, setVerId] = useState("");
  const [base, setBase] = useState<{ id: string; lines: BomReqLine[] } | null>(null);
  const [sending, setSending] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const productSku = d.product?.sku ?? "";
  useEffect(() => {
    setVersions(null); setVerId(""); setBase(null);
    if (!productSku) return;
    let off = false;
    apiFetch(`/api/bom/versions?product_sku=${encodeURIComponent(productSku)}`).then((r) => r.json()).then((j: { data?: BomVersion[] }) => {
      if (off) return;
      const vs = j.data ?? []; setVersions(vs);
      setVerId((vs.find((v) => v.is_default) ?? vs[0])?.id ?? "");
    }).catch(() => { if (!off) setVersions([]); });
    return () => { off = true; };
  }, [productSku]);
  useEffect(() => {
    if (!verId) { setBase(null); return; }
    let off = false;
    apiFetch(`/api/bom/${encodeURIComponent(verId)}`).then((r) => r.json()).then((j: { data?: { lines?: Record<string, unknown>[] } }) => {
      if (!off) setBase({ id: verId, lines: (j.data?.lines ?? []).map(rawToSaveLine) });
    }).catch(() => { if (!off) setBase(null); });
    return () => { off = true; };
  }, [verId]);
  const newLines = useMemo(() => buildPatternLines(d.pieces, freshIssues, d.trims, rules, { attachShape }), [d.pieces, freshIssues, d.trims, rules, attachShape]);
  const merged = useMemo(() => (base && base.id === verId ? mergeLines(base.lines, newLines, mode) : null), [base, verId, newLines, mode]);
  const problems = [...draftProblems(d.pieces, freshIssues, tx), ...(productSku && versions && !versions.length ? [tx("สินค้านี้ยังไม่มีสูตร BOM — สร้างสูตรเปล่าที่หน้าสูตร BOM ก่อน (คำขอต้องผูกกับสูตร)", "This product has no BOM yet — create an empty one on the BOM page first (a request must belong to a recipe)")] : []), ...(!productSku ? [tx("ยังไม่เลือกสินค้า", "No product selected")] : [])];
  const ver = versions?.find((v) => v.id === verId) ?? null;
  const send = async () => {
    if (!merged || !ver || problems.length) return;
    if (merged.lines.length > 300) { toast.error(tx("รายการรวมเกิน 300 บรรทัด — แยกส่งเป็นหลายครั้ง", "Over 300 lines in total — send in several parts")); return; }
    setSending(true);
    try {
      const summary = freshIssues.map((i) => `${i.name}: ชิ้นงาน ${fmt(i.pieceArea / 10000, 3)} ตร.ม./ใบ · ใช้ผ้า ${i.efficiency}% · เผื่อเสียบรรทัด ${i.lineWaste}%`).join(" | ");
      const res = await apiFetch("/api/bom/change-requests", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bom_id: ver.id, bom_code: ver.bom_code, bom_version: ver.version, product_sku: productSku, product_name: d.product?.name ?? null, mo_no: null,
          base_lines: base?.lines ?? [], lines: merged.lines,
          note: [`นำเข้าจากแพตเทิร์น (${d.source || d.title || "ไม่ระบุ"}) · ${mode === "replace_cut" ? `แทนชิ้นตัดเดิม ${merged.removed.length} บรรทัด` : "ต่อท้ายสูตรเดิม"} · จัดวาง ${d.sets} ใบ`, summary, note.trim()].filter(Boolean).join("\n").slice(0, 2000),
        }),
      });
      const j = await res.json() as { data?: { id: string }; error?: string };
      if (!res.ok || !j.data?.id) throw new Error(j.error || tx("ส่งไม่สำเร็จ", "Couldn't send"));
      const id = j.data.id;
      toast.undo(tx(`ส่งร่างสูตร ${productSku} เข้าคิวขอแก้สูตรแล้ว — รอหัวหน้าอนุมัติ`, `Recipe draft for ${productSku} is in the change queue — waiting for approval`), async () => {
        const r = await apiFetch("/api/bom/change-requests", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action: "cancel" }) });
        if (r.ok) toast.info(tx("ยกเลิกคำขอแล้ว", "Request cancelled")); else toast.error(tx("ยกเลิกไม่สำเร็จ — คำขออาจถูกดำเนินการไปแล้ว", "Couldn't cancel — it may already have been handled"));
      }, { ms: 10000, label: tx("ยกเลิกคำขอ", "Cancel request") });
    } catch (e) { toast.error(e instanceof Error ? e.message : tx("ส่งไม่สำเร็จ", "Couldn't send"), { details: e }); }
    finally { setSending(false); }
  };

  // ── ร่างงาน ──
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [newAsk, setNewAsk] = useState(false);
  const full = () => { toast.warning(tx(`เก็บร่างได้ ${MAX_DRAFTS} ชุด — ลบชุดเก่าก่อน`, `You can keep ${MAX_DRAFTS} drafts — delete an old one first`)); setDraftsOpen(true); };
  const saveDraft = () => {
    const id = draftId ?? pbId("d");
    const rest = saved.filter((s) => s.id !== id);
    if (!draftId && rest.length >= MAX_DRAFTS) { full(); return; }
    setSaved([{ id, at: new Date().toISOString(), d: { ...d, title: d.title || tx("ไม่มีชื่อ", "Untitled") } }, ...rest]);
    setDraftId(id); setDirty(false);
    toast.success(tx("บันทึกร่างแล้ว", "Draft saved"));
  };
  const dupDraft = (s: Saved) => {
    if (saved.length >= MAX_DRAFTS) { full(); return; }
    const row: Saved = { id: pbId("d"), at: new Date().toISOString(), d: { ...s.d, title: tx(`${s.d.title || "ไม่มีชื่อ"} (สำเนา)`, `${s.d.title || "Untitled"} (copy)`).slice(0, 120) } };
    setSaved([row, ...saved]);
    toast.success(tx("ทำสำเนาร่างแล้ว", "Draft copied"));
  };
  const openDraft = (s: Saved) => { setD(s.d); setDraftId(s.id); setDirty(false); setIssues({}); setDraftsOpen(false); setStep(s.d.pieces.length ? "pieces" : "import"); };
  const deleteDraft = (s: Saved) => {
    const before = saved;
    setSaved(saved.filter((x) => x.id !== s.id));
    if (draftId === s.id) setDraftId(null);
    toast.undo(tx(`ลบร่าง “${s.d.title}” แล้ว`, `Draft “${s.d.title}” deleted`), () => setSaved(before));
  };
  const startNew = () => { setD(emptyDraft()); setDraftId(null); setDirty(false); setIssues({}); setStep("import"); setNewAsk(false); };

  const doneOf: Record<Step, boolean> = {
    import: d.pieces.length > 0, pieces: d.pieces.length > 0 && d.pieces.every((p) => p.mat), trims: d.trims.length > 0,
    nest: mats.length > 0 && mats.every(fresh), send: false,
  };

  return (
    <div className="space-y-3">
      {/* หัว: ชื่องาน + ร่าง */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-100 bg-white p-3">
        <input value={d.title} onChange={(e) => edit((x) => ({ ...x, title: e.target.value.slice(0, 120) }))} placeholder={tx("ชื่องาน เช่น กระเป๋าโท้ท รุ่น A", "Job name, e.g. Tote model A")} className={`${inputCls} min-w-0 flex-1 sm:max-w-sm`} />
        {dirty && <span className="text-xs text-amber-600">{tx("ยังไม่บันทึก", "Not saved")}</span>}
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={() => saveDraft()} disabled={!d.pieces.length && !d.trims.length}><Icon name="device-floppy" />{tx(" บันทึกร่าง", " Save draft")}</button>
          <button type="button" className={btn} onClick={() => setDraftsOpen(true)}><Icon name="file" />{tx(" ร่างของฉัน (", " My drafts (")}{saved.length})</button>
          <button type="button" className={btn} onClick={() => (dirty ? setNewAsk(true) : startNew())}><Icon name="plus" />{tx(" งานใหม่", " New job")}</button>
        </div>
      </div>

      <ScrollTabs activeKey={step} className="border-b border-indigo-100">
        {STEPS.map((s) => (
          <button key={s.key} type="button" data-tab-key={s.key} onClick={() => setStep(s.key)}
            className={`-mb-px inline-flex shrink-0 items-center gap-1 border-b-2 px-3 py-2 text-sm font-medium ${step === s.key ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
            {tx(s.label, s.en)}{doneOf[s.key] && <Icon name="circle-check" className="text-emerald-500" />}
          </button>
        ))}
      </ScrollTabs>

      {step === "import" && (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="mb-1 flex items-center gap-2 font-semibold text-slate-700"><Icon name="upload" />{tx(" ไฟล์แพตเทิร์น", " Pattern file")}</h3>
            <p className="mb-3 text-sm text-slate-500">{tx("CLO3D ส่งออกเป็น DXF (AAMA/ASTM) · Illustrator บันทึกแบบ PDF Compatible (.ai) · .pdf · .svg — ขนาดอ่านจากไฟล์ 1:1 (DXF ไม่บอกหน่วย เลือกหน่วยได้ในหน้าถัดไป)", "CLO3D exports DXF (AAMA/ASTM) · Illustrator saved as PDF Compatible (.ai) · .pdf · .svg — sizes are read 1:1 (DXF has no unit; choose it on the next screen)")}</p>
            <input ref={fileRef} type="file" hidden accept={IMPORT_EXTS.map((e) => `.${e}`).join(",")} onChange={(e) => { void pickFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            <button type="button" className={btnMain} onClick={() => fileRef.current?.click()}><Icon name="upload" />{tx(" เลือกไฟล์", " Choose file")}</button>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="mb-1 flex items-center gap-2 font-semibold text-slate-700"><Icon name="camera" />{tx(" ถ่ายรูปแบบกระดาษ", " Photo of a paper pattern")}</h3>
            <p className="mb-3 text-sm text-slate-500">{tx("วางแบบบนพื้นเรียบ ใส่แผ่น A4/A3 หรือการ์ด 10×10 ซม. ที่มีเครื่องหมาย 4–8 ใบรอบ ๆ — ระบบหาเครื่องหมายเอง แก้เอียงและเลนส์ด้วยการคำนวณ (ไม่ให้ AI เดาขนาด) ถ้าคมไม่พอหรือเครื่องหมายไม่ครอบชิ้นจะบอกให้ถ่ายใหม่", "Lay the pattern flat with an A4/A3 sheet or 10×10 cm marker cards (4–8) around it — markers are found automatically and tilt/lens are corrected by calculation (AI does not guess sizes). You'll be asked to retake it if it's blurry or not covered")}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnMain} onClick={() => setPhotoAsk(true)}><Icon name="camera" />{tx(" เลือกรูป", " Choose photo")}</button>
              <a href="/print/pattern-markers" target="_blank" rel="noreferrer" className={btn}><Icon name="printer" />{tx(" พิมพ์แผ่นเครื่องหมาย", " Print marker sheet")}</a>
            </div>
          </div>
          <div {...glbDrop.zone("glb")} className={`rounded-xl border bg-white p-4 md:col-span-2 ${glbDrop.over ? "border-indigo-500 ring-2 ring-indigo-200" : "border-slate-200"}`}>
            <h3 className="mb-1 flex items-center gap-2 font-semibold text-slate-700"><Icon name="box" /> {tx("โมเดล 3D (.glb)", "3D model (.glb)")}</h3>
            <p className="mb-3 text-sm text-slate-500">{tx("ลากไฟล์มาวางได้เลย — ไฟล์จาก CLO3D ได้แบบตัดตามที่ออกแบบไว้ · ไฟล์จากโปรแกรมอื่นระบบคลี่ผิวให้เป็นร่างประเมิน แล้วแก้แนวเย็บได้ · เลือกชั้นวัสดุ วางอะไหล่ และดูลำดับเย็บบนภาพ 3D", "Drop the file here — CLO3D files give the designed pattern · other files are unfolded as an estimate you can correct · choose layers, place trims and see the sewing order in 3D")}</p>
            <input ref={modelRef} type="file" hidden accept=".glb" onChange={(e) => { pickGlb(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            <button type="button" className={btnMain} onClick={() => modelRef.current?.click()}><Icon name="upload" /> {tx("เลือกโมเดล", "Choose model")}</button>
          </div>
          {d.pieces.length > 0 && <p className="text-sm text-slate-500 md:col-span-2">{tx("มีแล้ว ", "Already ")}{d.pieces.length}{tx(" ชิ้น — นำเข้าเพิ่มจะต่อท้าย · ", " pieces — new imports are added after them · ")}<button type="button" className="text-indigo-600 underline" onClick={() => setStep("pieces")}>{tx("ไปตรวจชิ้น", "Check pieces")}</button></p>}
        </div>
      )}

      {step === "pieces" && (
        <div className="space-y-3">
          {!d.pieces.length ? <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">{tx("ยังไม่มีชิ้น — ", "No pieces yet — ")}<button type="button" className="text-indigo-600 underline" onClick={() => setStep("import")}>{tx("นำเข้าไฟล์หรือรูป", "import a file or photo")}</button></div> : <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-500">{d.pieces.length}{tx(" ชิ้น · ตัด ", " pieces · cut ")}{d.pieces.reduce((s, p) => s + p.count, 0)}{tx(" ชิ้น/ใบ · ยังไม่เลือกวัสดุ ", " per bag · no material yet ")}{d.pieces.filter((p) => !p.mat).length}</span>
              <div className="ml-auto flex flex-wrap gap-2">
                {d.pieces.some((p) => !p.mat) && <div className="w-64"><ComponentPicker sku="" name="" placeholder={tx("ใส่วัสดุให้ทุกชิ้นที่ว่าง…", "Set material for all empty pieces…")} onPick={(c) => matAll(toMat(c))} /></div>}
                <button type="button" className={btn} onClick={() => download("dxf")}><Icon name="download" /> DXF</button>
                <button type="button" className={btn} onClick={() => download("dxf-aama")}><Icon name="download" /> DXF (AAMA)</button>
                <button type="button" className={btn} onClick={() => download("svg")}><Icon name="download" /> SVG</button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {d.pieces.map((p) => {
                const st = pieceStats(p);
                return (
                  <div key={p.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
                    <div className="flex gap-3">
                      <button type="button" onClick={() => setShapeFor(p.id)} title={tx("แก้ทรง (ขนาดจริง)", "Edit shape (real size)")}><PieceThumb p={p} /></button>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <input value={p.name} onChange={(e) => patch(p.id, { name: e.target.value.slice(0, 80) })} className={inputCls} />
                        <div className="text-xs text-slate-500">{tx("ตัด ", "Cut ")}{fmt(st.cutW, 1)}×{fmt(st.cutH, 1)}{tx(" ซม. · สำเร็จ ", " cm · finished ")}{fmt(st.sewW, 1)}×{fmt(st.sewH, 1)}{tx(" · พื้นที่ ", " · area ")}{fmt(st.cutArea, 0)}{tx(" ตร.ซม. · รอบรูป ", " cm² · perimeter ")}{fmt(st.cutPerimeter, 0)}{tx(" ซม.", " cm")}</div>
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                      <label className="min-w-0">{tx("จำนวน/ใบ", "Per bag")}<input type="number" min={1} max={99} value={p.count} onChange={(e) => patch(p.id, { count: Math.max(1, Math.min(99, Math.round(Number(e.target.value) || 1))) })} className={inputCls} /></label>
                      <label className="min-w-0">{tx("เผื่อเย็บ ซม.", "Allowance cm")}
                        <input type="number" step={0.1} min={0} max={5} value={p.allow} onChange={(e) => changeAllow(p, Number(e.target.value))} className={`${inputCls} ${p.allowSrc === "file" ? "bg-slate-100" : ""}`} />
                      </label>
                      <label className="min-w-0">{tx("หมุน", "Rotate")}
                        <select value={p.rot} onChange={(e) => patch(p.id, { rot: e.target.value as PBPiece["rot"] })} className={inputCls}>
                          <option value="grain">{tx("ตามทางผ้า", "Along grain")}</option><option value="free">{tx("ทีละ 90°", "90° steps")}</option><option value="none">{tx("ห้ามหมุน", "No rotation")}</option>
                        </select>
                      </label>
                    </div>
                    {p.allowSrc === "file" && <div className="mt-1 text-[11px] text-slate-500">{p.allow > 0 ? tx("เผื่อเย็บจากไฟล์ (มีทั้งเส้นตัด+เส้นเย็บ)", "Allowance from file (has both cut and sew lines)") : tx("เส้นนี้คือเส้นตัด รวมเผื่อแล้ว", "This is the cut line, allowance included")}{tx(" — ล็อกไว้ไม่ให้บวกซ้ำ", " — locked so it isn't added twice")}</div>}
                    <div className="mt-2"><ComponentPicker sku={p.mat?.sku ?? ""} name={p.mat?.name ?? ""} imageKey={p.mat?.image_key} placeholder={tx("— เลือกวัสดุ —", "— Choose material —")} onPick={(c) => patch(p.id, { mat: toMat(c) })} /></div>
                    {!p.mat && p.matHint && <MatSuggest hint={p.matHint} onPick={(c) => patch(p.id, { mat: toMat(c) })} />}
                    <div className="mt-2 flex justify-end gap-1">
                      <button type="button" className={btn} onClick={() => setShapeFor(p.id)}><Icon name="pencil" />{tx(" แก้ทรง", " Edit shape")}</button>
                      <button type="button" className={btn} onClick={() => dupPiece(p)}><Icon name="copy" /></button>
                      <button type="button" className={`${btn} text-rose-600`} onClick={() => removePiece(p)}><Icon name="trash" /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>}
        </div>
      )}

      {step === "trims" && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">{tx("อะไหล่/วัสดุที่ไฟล์แพตเทิร์นไม่มี เช่น ซิป หัวซิป ห่วง ป้าย ด้าย — จำนวนต่อ 1 ใบ", "Trims the pattern file doesn't have, e.g. zips, sliders, rings, labels, thread — quantity per bag")}</p>
          <div className="max-w-md"><ComponentPicker sku="" name="" placeholder={tx("+ ค้นอะไหล่ / วัตถุดิบ", "+ Find trims / materials")} onPick={addTrim} /></div>
          {d.trims.length > 0 && (
            <div className="divide-y divide-slate-100">
              {d.trims.map((t) => (
                <div key={t.key} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate"><b>{t.sku}</b> {t.name}</span>
                  <input type="number" min={0} step="any" value={t.qty} onChange={(e) => patchTrim(t.key, { qty: Math.max(0, Number(e.target.value) || 0) })} className={`${inputCls} w-24`} />
                  <span className="w-12 text-slate-500">{t.uom ?? ""}</span>
                  <button type="button" className={`${btn} text-rose-600`} onClick={() => removeTrim(t)}><Icon name="trash" /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {step === "nest" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
            <label>{tx("จัดวางทีละ (ใบ)", "Nest at a time (bags)")}<input type="number" min={1} max={500} value={d.sets} onChange={(e) => edit((x) => ({ ...x, sets: Math.max(1, Math.min(500, Math.round(Number(e.target.value) || 1))) }))} className={`${inputCls} w-24`} /></label>
            <p className="max-w-md text-xs text-slate-500">{tx("วางหลายใบพร้อมกันได้ผลใกล้การตัดจริง (ชิ้นเล็กแทรกช่องว่างได้) — ผลหารกลับเป็นต่อ 1 ใบ", "Nesting several bags together is closer to real cutting (small pieces fill gaps) — the result is divided back per bag")}</p>
            <button type="button" className={`${btnMain} ml-auto`} disabled={!mats.length || !!busy} onClick={() => void runNest()}><Icon name="layout-grid" /> {busy ? tx("กำลังจัดวาง…", "Nesting…") : tx("จัดวางทุกวัสดุ", "Nest all materials")}</button>
            {busy && <button type="button" className={btn} onClick={() => stopRef.current?.()}><Icon name="x" />{tx(" หยุด", " Stop")}</button>}
          </div>
          {!mats.length && <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">{tx("เลือกวัสดุให้ชิ้นก่อน (② ตรวจชิ้น)", "Choose materials for the pieces first (② Check pieces)")}</div>}
          <div className="grid gap-3 lg:grid-cols-2">
            {mats.map((m) => {
              const i = issues[m.sku], ok = fresh(m), n = d.pieces.filter((p) => p.mat?.sku === m.sku).length;
              const yard = (cm2: number) => cm2 / Math.max(1, faceOf(m)) / YARD_CM;
              return (
                <div key={m.sku} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
                  <div className="mb-2 flex items-center gap-2"><b className="truncate">{m.name}</b><span className="text-xs text-slate-400">{m.sku} · {n}{tx(" ชิ้น", " pieces")}</span></div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label>{tx("หน้ากว้าง ซม.", "Width cm")}<input type="number" min={1} value={faceOf(m) || ""} onChange={(e) => edit((x) => ({ ...x, face: { ...x.face, [m.sku]: Math.max(0, Number(e.target.value) || 0) } }))} className={inputCls} /></label>
                    <label>{tx("เผื่อเสียเพิ่ม %", "Extra waste %")}<input type="number" min={0} max={50} value={extraOf(m)} onChange={(e) => edit((x) => ({ ...x, extra: { ...x.extra, [m.sku]: Math.max(0, Math.min(50, Number(e.target.value) || 0)) } }))} className={inputCls} /></label>
                  </div>
                  {i && ok ? (
                    <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                      <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">{tx("พื้นที่ชิ้นงาน / ใบ", "Piece area / bag")}</div><b>{fmt(i.pieceArea / 10000, 4)}{tx(" ตร.ม.", " m²")}</b></div>
                      <div className="rounded-lg bg-indigo-50 p-2"><div className="text-xs text-indigo-500">{tx("ปริมาณเบิกจริง / ใบ", "Actual issue / bag")}</div><b className="text-indigo-700">{fmt(yard(i.issueArea), 3)}{tx(" หลา", " yd")}</b><div className="text-[11px] text-slate-500">{tx("ยาว ", "Length ")}{fmt(i.usedLenPerSet, 1)}{tx(" ซม. + เผื่อ ", " cm + waste ")}{i.extraWaste}%</div></div>
                      <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">{tx("ใช้ผ้าได้", "Fabric used")}</div><b>{i.efficiency}%</b></div>
                      <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">{tx("เผื่อเสียที่ลงสูตร", "Waste on recipe")}</div><b>{i.lineWaste}%</b></div>
                      {i.failed.length > 0 && <div className="col-span-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-700"><Icon name="alert-triangle" />{tx(" ชิ้นใหญ่กว่าหน้ากว้าง: ", " Pieces wider than the fabric: ")}{i.failed.join(", ")}</div>}
                    </div>
                  ) : (
                    <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span>{i ? tx("ชิ้น/ค่าตั้งเปลี่ยน — จัดวางใหม่", "Pieces or settings changed — nest again") : tx("ยังไม่จัดวาง", "Not nested yet")}</span>
                      <button type="button" className={btn} disabled={!!busy} onClick={() => void runNest(m.sku)}>{busy === m.sku ? tx("กำลังจัดวาง…", "Nesting…") : tx("จัดวาง", "Nest")}</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {step === "send" && (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <label className="block">{tx("สินค้า (SKU ที่จะใช้สูตรนี้)", "Product (SKU that will use this recipe)")}
              <SkuPicker value={null} placeholder={d.product ? `${d.product.sku} ${d.product.name}` : tx("ค้นรหัส / ชื่อสินค้า...", "Search code / product name...")} onChange={(v: SkuPickerValue | null) => { if (v) edit((x) => ({ ...x, product: { sku: v.code, name: v.name } })); }} />
            </label>
            {d.product && <div className="text-xs text-slate-500">{tx("เลือกแล้ว: ", "Selected: ")}<b>{d.product.sku}</b> {d.product.name}</div>}
            {versions && versions.length > 0 && (
              <label className="block">{tx("เวอร์ชันสูตร", "Recipe version")}
                <select value={verId} onChange={(e) => setVerId(e.target.value)} className={inputCls}>
                  {versions.map((v) => <option key={v.id} value={v.id}>{v.bom_code}{v.version ? ` · v${v.version}` : ""}{v.is_default ? tx(" (ใช้อยู่)", " (in use)") : ""}{v.status ? ` · ${v.status}` : ""}</option>)}
                </select>
              </label>
            )}
            <fieldset className="space-y-1">
              <legend className="mb-1">{tx("รวมกับสูตรเดิมแบบไหน", "How to combine with the current recipe")}</legend>
              <label className="flex items-start gap-2"><input type="radio" checked={mode === "replace_cut"} onChange={() => setMode("replace_cut")} className="mt-1" /><span>{tx("แทนชิ้นตัดเดิมของวัสดุเดียวกัน ", "Replace existing cut lines of the same material ")}<span className="text-xs text-slate-500">{tx("(อะไหล่/วัสดุอื่นในสูตรเดิมคงไว้)", "(other trims/materials stay)")}</span></span></label>
              <label className="flex items-start gap-2"><input type="radio" checked={mode === "append"} onChange={() => setMode("append")} className="mt-1" /><span>{tx("ต่อท้ายสูตรเดิม", "Add after the current recipe")}</span></label>
            </fieldset>
            <label className="flex items-center gap-2"><input type="checkbox" checked={attachShape} onChange={(e) => setAttachShape(e.target.checked)} />{tx(" แนบรูปทรงชิ้นไปกับบรรทัด (เปิดดู/พิมพ์แบบตัดได้ภายหลัง)", " Attach piece shapes to the lines (view/print cutting patterns later)")}</label>
            <label className="block">{tx("หมายเหตุถึงผู้อนุมัติ", "Note to approver")}<textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} rows={2} className="w-full rounded-lg border border-slate-200 p-2 text-sm" /></label>
            {problems.length > 0 && <ul className="space-y-0.5 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{problems.map((x) => <li key={x}>• {x}</li>)}</ul>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnMain} disabled={!!problems.length || !merged || sending} onClick={() => void send()}><Icon name="send" /> {sending ? tx("กำลังส่ง…", "Sending…") : tx("ส่งเข้าคิวขอแก้สูตร", "Send to change queue")}</button>
              <button type="button" className={btn} onClick={() => setQueueOpen(true)}>{tx("ดูคิวคำขอ", "View queue")}</button>
            </div>
            <p className="text-xs text-slate-400">{tx("ส่งแล้วยังไม่เปลี่ยนสูตรจริง — หัวหน้ากดอนุมัติในคิวก่อน · ส่งผิดกด “ยกเลิกคำขอ” ในแจ้งผลมุมจอได้", "Sending does not change the live recipe — a manager approves it in the queue first · to take it back press “Cancel request” in the corner message")}</p>
          </div>
          <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <h3 className="mb-2 font-semibold text-slate-700">{tx("บรรทัดที่จะเพิ่ม (", "Lines to add (")}{newLines.length})</h3>
            {merged && merged.removed.length > 0 && <p className="mb-2 rounded bg-rose-50 p-2 text-xs text-rose-700">{tx("จะเอาออก ", "Will remove ")}{merged.removed.length}{tx(" บรรทัด: ", " lines: ")}{merged.removed.map((l) => `${l.component_sku}${l.piece_name ? ` (${String(l.piece_name)})` : ""}`).join(", ")}</p>}
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-white text-left text-slate-500"><tr><th className="py-1">{tx("วัสดุ / ชิ้น", "Material / piece")}</th><th className="text-right">{tx("ชิ้น", "Pcs")}</th><th className="text-right">{tx("ขนาดตัด", "Cut size")}</th><th className="text-right">{tx("เผื่อ%", "Waste %")}</th><th className="text-right">{tx("จำนวน", "Qty")}</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {newLines.map((l, k) => (
                    <tr key={k}><td className="py-1"><b>{l.component_sku}</b> {l.piece_name ? String(l.piece_name) : l.component_name}</td><td className="text-right">{l.pieces != null ? String(l.pieces) : ""}</td><td className="text-right">{l.cut_width ? `${String(l.cut_width)}×${String(l.cut_length)}` : ""}</td><td className="text-right">{l.waste_percent ?? 0}</td><td className="text-right">{fmt(l.qty, 4)} {l.uom ?? ""}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {merged && <p className="mt-2 text-xs text-slate-500">{tx("สูตรหลังรวม: ", "Recipe after merge: ")}{merged.lines.length}{tx(" บรรทัด (เดิม ", " lines (was ")}{base?.lines.length ?? 0})</p>}
          </div>
        </div>
      )}

      {/* ป๊อป */}
      {glb && <ModelImportModal file={glb} room={Math.max(0, 200 - d.pieces.length)} onClose={() => setGlb(null)} onImport={fromModel} />}
      {file && <PatternImportModal file={file} sizeLabel={tx("งานนี้", "This job")} takenBodies={0} room={Math.max(0, 200 - d.pieces.length)} onClose={() => setFile(null)} onImport={fromFile} />}
      <ERPModal open={photoAsk} onClose={() => setPhotoAsk(false)} title={tx("เส้นในรูปคือเส้นอะไร", "Which line is in the photo?")} size="sm"
        footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={() => setPhotoAsk(false)}>{tx("ยกเลิก", "Cancel")}</button><button type="button" className={btnMain} onClick={() => { setPhotoAsk(false); setPhotoOpen(true); }}>{tx("เลือกรูป", "Choose photo")}</button></div>}>
        <div className="space-y-2 text-sm">
          <label className="flex items-start gap-2"><input type="radio" checked={photoLine === "cut"} onChange={() => setPhotoLine("cut")} className="mt-1" /><span>{tx("ขอบกระดาษ = ", "Paper edge = ")}<b>{tx("เส้นตัด", "cut line")}</b>{tx(" (รวมเผื่อเย็บแล้ว) ", " (allowance included) ")}<span className="text-xs text-slate-500">{tx("— ระบบจะไม่บวกเผื่อเพิ่ม", "— no extra allowance will be added")}</span></span></label>
          <label className="flex items-start gap-2"><input type="radio" checked={photoLine === "sew"} onChange={() => setPhotoLine("sew")} className="mt-1" /><span>{tx("ขอบกระดาษ = ", "Paper edge = ")}<b>{tx("เส้นเย็บ", "sewing line")}</b>{tx(" (ขนาดสำเร็จ) — บวกเผื่อ", " (finished size) — add allowance")}</span></label>
          {photoLine === "sew" && <label className="ml-6 flex items-center gap-2">{tx("เผื่อเย็บ", "Allowance")}<input type="number" step={0.1} min={0} max={5} value={photoAllow} onChange={(e) => setPhotoAllow(e.target.value)} className={`${inputCls} w-20`} />{tx("ซม.", "cm")}</label>}
        </div>
      </ERPModal>
      {photoOpen && <PhotoModal open traceOnly onClose={() => setPhotoOpen(false)} onPieces={(ps) => fromPhoto(ps)} onDraft={() => { /* ไม่ใช้ทาง AI */ }} />}
      {shapePiece && <ShapeEditor open onClose={() => setShapeFor(null)} onSave={applyShape} initialEdit title={tx(`แก้ทรง “${shapePiece.name}” (ขนาดจริง ซม.)`, `Edit shape “${shapePiece.name}” (real size, cm)`)}
        fabricRef={shapePiece.mat?.face_width_cm ? { width_cm: shapePiece.mat.face_width_cm } : null}
        initial={[{ shape: shapePiece.shape, holes: shapePiece.holes, count: shapePiece.count, allow: shapePiece.allow, name: shapePiece.name, grain: shapePiece.grain, notches: shapePiece.notches }]} />}
      <ConfirmDialog open={!!allowAsk} onClose={() => setAllowAsk(null)} title={tx("บวกเผื่อเย็บซ้ำ?", "Add allowance twice?")}
        message={tx("ชิ้นนี้มีเผื่อเย็บมาจากไฟล์/เส้นตัดแล้ว ถ้าเปลี่ยนค่า ระบบจะขยายเส้นตัดจากเส้นเย็บใหม่ — แน่ใจว่าไฟล์ไม่ได้รวมเผื่อไว้แล้ว?", "This piece already includes allowance from the file/cut line. Changing it expands the cut line again — are you sure the file doesn't include it?")}
        confirmText={tx("เปลี่ยนค่า", "Change")} variant="danger"
        onConfirm={() => { const p = d.pieces.find((x) => x.id === allowAsk?.id); if (p && allowAsk) { const n = setAllow(p, allowAsk.v, true); if (n) patch(p.id, n); } setAllowAsk(null); }} />
      <ConfirmDialog open={newAsk} onClose={() => setNewAsk(false)} onConfirm={startNew} title={tx("เริ่มงานใหม่?", "Start a new job?")} message={tx("งานนี้ยังไม่บันทึก — เริ่มใหม่จะล้างชิ้นที่ทำไว้", "This job isn't saved — starting over clears its pieces")} confirmText={tx("เริ่มใหม่", "Start over")} variant="danger" />
      <ERPModal open={draftsOpen} onClose={() => setDraftsOpen(false)} title={tx("ร่างของฉัน", "My drafts")} size="md" description={tx(`เก็บได้ ${MAX_DRAFTS} ชุด · เห็นเฉพาะตัวเอง`, `Up to ${MAX_DRAFTS} drafts · only you can see them`)}>
        {!saved.length ? <p className="py-6 text-center text-sm text-slate-500">{tx("ยังไม่มีร่าง — กด “บันทึกร่าง” ที่หัวแท็บ", "No drafts yet — press “Save draft” at the top")}</p> : (
          <div className="divide-y divide-slate-100">
            {saved.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <div className="min-w-0 flex-1"><b className="block truncate">{s.d.title || tx("ไม่มีชื่อ", "Untitled")}</b><span className="text-xs text-slate-500">{s.d.pieces.length}{tx(" ชิ้น · ", " pieces · ")}{s.d.trims.length}{tx(" อะไหล่", " trims")}{s.d.product ? ` · ${s.d.product.sku}` : ""} · {s.at ? new Date(s.at).toLocaleString("th-TH") : ""}</span></div>
                <button type="button" className={btn} onClick={() => openDraft(s)}>{tx("เปิด", "Open")}</button>
                <button type="button" className={btn} onClick={() => dupDraft(s)}><Icon name="copy" />{tx(" ทำซ้ำ", " Duplicate")}</button>
                <button type="button" className={`${btn} text-rose-600`} onClick={() => deleteDraft(s)}><Icon name="trash" /></button>
              </div>
            ))}
          </div>
        )}
      </ERPModal>
      {queueOpen && <BomChangeRequestQueue open onClose={() => setQueueOpen(false)} onChanged={() => { /* ไม่มีอะไรต้องรีเฟรชในแท็บนี้ */ }} />}
    </div>
  );
}
