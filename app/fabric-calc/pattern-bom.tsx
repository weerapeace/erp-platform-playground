"use client";

/**
 * แพตเทิร์น → สูตร BOM — แท็บที่ 3 ของหน้า /fabric-calc (สเปก BOM §2 + §5 · เจ้าของเลือก 2026-12-07 "เอาตามตัวอย่าง + ข้อเสนอ 1–5")
 *   ① นำเข้า: ไฟล์ .dxf (CLO3D/AAMA) .ai .pdf .svg ผ่านตัวนำเข้าเดิม (PatternImportModal) · หรือถ่ายรูปแบบกระดาษ (PhotoModal traceOnly
 *      + แผ่น/การ์ดเครื่องหมาย แก้เอียง/เลนส์ด้วยเรขาคณิต — ไม่ให้ AI เดาขนาด) → ถามว่าเส้นที่ลอก = เส้นตัด หรือ เส้นเย็บ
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
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ComponentPicker, type BomComponent } from "@/components/material-picker";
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
const BomChangeRequestQueue = dynamic(() => import("@/components/bom-change-request").then((m) => m.BomChangeRequestQueue), { ssr: false });

type Step = "import" | "pieces" | "trims" | "nest" | "send";
const STEPS: { key: Step; label: string }[] = [
  { key: "import", label: "① นำเข้า" }, { key: "pieces", label: "② ตรวจชิ้น" }, { key: "trims", label: "③ อะไหล่" }, { key: "nest", label: "④ จัดวางผ้า" }, { key: "send", label: "⑤ ส่งเป็นร่างสูตร" },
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
function nestInWorker(items: NestItem[], width: number, gap: number): { stop: () => void; done: Promise<NestResult> } {
  let w: Worker | null = null;
  const done = new Promise<NestResult>((resolve, reject) => {
    try { w = new Worker(new URL("../../components/pattern-sheet/nest.worker.ts", import.meta.url)); } catch (e) { reject(e); return; }
    w.onmessage = (e: MessageEvent<{ type: string; result?: NestResult; message?: string }>) => {
      if (e.data.type === "done" && e.data.result) { w?.terminate(); resolve(e.data.result); }
      else if (e.data.type === "error") { w?.terminate(); reject(new Error(e.data.message || "จัดวางไม่สำเร็จ")); }
    };
    w.onerror = () => { w?.terminate(); reject(new Error("จัดวางไม่สำเร็จ")); };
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
  const [opts, setOpts] = useState<BomComponent[] | null>(null);
  useEffect(() => {
    let off = false;
    const q = hint.replace(/[%_,()]/g, " ").trim().slice(0, 40);
    apiFetch(`/api/bom/components?limit=3&search=${encodeURIComponent(q)}`).then((r) => r.json()).then((j: { data?: BomComponent[] }) => { if (!off) setOpts(j.data ?? []); }).catch(() => { if (!off) setOpts([]); });
    return () => { off = true; };
  }, [hint]);
  return (
    <div className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
      ไฟล์เขียนว่า “{hint}” {opts === null ? "· กำลังค้น…" : opts.length ? "· เลือกวัสดุที่ตรง:" : "· ไม่พบในคลัง ค้นเองด้านบน"}
      {opts?.map((c) => <button key={c.id} type="button" onClick={() => onPick(c)} className="ml-1 mt-0.5 rounded border border-amber-300 bg-white px-1.5 py-0.5 hover:bg-amber-100">{c.code} {c.name}</button>)}
    </div>
  );
}

export function PatternBomTab() {
  const toast = useToast();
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
    const name = file?.name ?? "ไฟล์";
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
    toast.success(`เพิ่ม ${made.length} ชิ้นจาก ${name}${fromFileAllow ? ` · ${fromFileAllow} ชิ้นมีเผื่อเย็บจากไฟล์แล้ว (ล็อกไว้ ไม่บวกซ้ำ)` : ""}`);
  };
  const fromPhoto = (ps: EditorPiece[]) => {
    setPhotoOpen(false);
    if (!ps.length) return;
    const cut = photoLine === "cut", a = Math.max(0, Math.min(5, Number(photoAllow) || 0));
    // เส้นตัด = รวมเผื่อแล้ว → ล็อกเผื่อ 0 (ห้ามบวกเพิ่มโดยไม่ยืนยัน) · เส้นเย็บ = บวกเผื่อที่ผู้ใช้ใส่
    const made = fromGeneric(ps.map((p) => ({ name: p.name, count: p.count, shape: p.shape, holes: p.holes, allow: cut ? 0 : a, grain: p.grain ?? null, notches: p.notches })), "รูปถ่าย", "user")
      .map((p) => cut ? { ...p, allow: 0, allowSrc: "file" as const } : p);
    setPieces((x) => [...x, ...made]);
    edit((x) => ({ ...x, title: x.title || "แบบจากรูปถ่าย", source: [x.source, "รูปถ่าย"].filter(Boolean).join(" + ").slice(0, 200) }));
    setStep("pieces");
    toast.success(`ลอกได้ ${made.length} ชิ้น — ตรวจขนาดกับของจริงก่อนใช้`);
  };

  // ── ② ชิ้น ──
  const [shapeFor, setShapeFor] = useState<string | null>(null);
  const [allowAsk, setAllowAsk] = useState<{ id: string; v: number } | null>(null);
  const patch = (id: string, v: Partial<PBPiece>) => setPieces((ps) => ps.map((p) => (p.id === id ? { ...p, ...v } : p)));
  const changeAllow = (p: PBPiece, v: number) => { const n = setAllow(p, v); if (n) patch(p.id, n); else setAllowAsk({ id: p.id, v }); };
  const removePiece = (p: PBPiece) => {
    const idx = d.pieces.findIndex((x) => x.id === p.id);
    setPieces((ps) => ps.filter((x) => x.id !== p.id));
    toast.undo(`ลบชิ้น “${p.name}” แล้ว`, () => setPieces((ps) => { const n = [...ps]; n.splice(Math.min(idx, n.length), 0, p); return n; }));
  };
  const dupPiece = (p: PBPiece) => setPieces((ps) => { const i = ps.findIndex((x) => x.id === p.id); const n = [...ps]; n.splice(i + 1, 0, { ...p, id: pbId(), name: `${p.name} (สำเนา)` }); return n; });
  const matAll = (m: PBMat) => { const n = d.pieces.filter((p) => !p.mat).length; setPieces((ps) => ps.map((p) => (p.mat ? p : { ...p, mat: m }))); toast.success(`ใส่ ${m.name} ให้ ${n} ชิ้นที่ยังว่าง`); };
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
  const removeTrim = (t: PBTrim) => { const before = d.trims; edit((x) => ({ ...x, trims: x.trims.filter((y) => y.key !== t.key) })); toast.undo(`ลบ ${t.name} แล้ว`, () => edit((x) => ({ ...x, trims: before }))); };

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
      if (!(face > 0)) { toast.warning(`${m.name}: ใส่หน้ากว้างผ้าก่อน`); continue; }
      const ps = d.pieces.filter((p) => p.mat?.sku === m.sku), sig = sigOf(m);
      setBusy(m.sku);
      const job = nestInWorker(nestItemsFor(ps, d.sets), face, gap);
      stopRef.current = job.stop;
      try {
        const r = await job.done;
        setIssues((x) => ({ ...x, [m.sku]: { ...issueFromNest(ps, m, face, d.sets, r, extraOf(m)), sig } }));
      } catch (e) { toast.error(`จัดวาง ${m.name} ไม่สำเร็จ`, { details: e }); }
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
  const problems = [...draftProblems(d.pieces, freshIssues), ...(productSku && versions && !versions.length ? ["สินค้านี้ยังไม่มีสูตร BOM — สร้างสูตรเปล่าที่หน้าสูตร BOM ก่อน (คำขอต้องผูกกับสูตร)"] : []), ...(!productSku ? ["ยังไม่เลือกสินค้า"] : [])];
  const ver = versions?.find((v) => v.id === verId) ?? null;
  const send = async () => {
    if (!merged || !ver || problems.length) return;
    if (merged.lines.length > 300) { toast.error("รายการรวมเกิน 300 บรรทัด — แยกส่งเป็นหลายครั้ง"); return; }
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
      if (!res.ok || !j.data?.id) throw new Error(j.error || "ส่งไม่สำเร็จ");
      const id = j.data.id;
      toast.undo(`ส่งร่างสูตร ${productSku} เข้าคิวขอแก้สูตรแล้ว — รอหัวหน้าอนุมัติ`, async () => {
        const r = await apiFetch("/api/bom/change-requests", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action: "cancel" }) });
        if (r.ok) toast.info("ยกเลิกคำขอแล้ว"); else toast.error("ยกเลิกไม่สำเร็จ — คำขออาจถูกดำเนินการไปแล้ว");
      }, { ms: 10000, label: "ยกเลิกคำขอ" });
    } catch (e) { toast.error(e instanceof Error ? e.message : "ส่งไม่สำเร็จ", { details: e }); }
    finally { setSending(false); }
  };

  // ── ร่างงาน ──
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [newAsk, setNewAsk] = useState(false);
  const full = () => { toast.warning(`เก็บร่างได้ ${MAX_DRAFTS} ชุด — ลบชุดเก่าก่อน`); setDraftsOpen(true); };
  const saveDraft = () => {
    const id = draftId ?? pbId("d");
    const rest = saved.filter((s) => s.id !== id);
    if (!draftId && rest.length >= MAX_DRAFTS) { full(); return; }
    setSaved([{ id, at: new Date().toISOString(), d: { ...d, title: d.title || "ไม่มีชื่อ" } }, ...rest]);
    setDraftId(id); setDirty(false);
    toast.success("บันทึกร่างแล้ว");
  };
  const dupDraft = (s: Saved) => {
    if (saved.length >= MAX_DRAFTS) { full(); return; }
    const row: Saved = { id: pbId("d"), at: new Date().toISOString(), d: { ...s.d, title: `${s.d.title || "ไม่มีชื่อ"} (สำเนา)`.slice(0, 120) } };
    setSaved([row, ...saved]);
    toast.success("ทำสำเนาร่างแล้ว");
  };
  const openDraft = (s: Saved) => { setD(s.d); setDraftId(s.id); setDirty(false); setIssues({}); setDraftsOpen(false); setStep(s.d.pieces.length ? "pieces" : "import"); };
  const deleteDraft = (s: Saved) => {
    const before = saved;
    setSaved(saved.filter((x) => x.id !== s.id));
    if (draftId === s.id) setDraftId(null);
    toast.undo(`ลบร่าง “${s.d.title}” แล้ว`, () => setSaved(before));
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
        <input value={d.title} onChange={(e) => edit((x) => ({ ...x, title: e.target.value.slice(0, 120) }))} placeholder="ชื่องาน เช่น กระเป๋าโท้ท รุ่น A" className={`${inputCls} min-w-0 flex-1 sm:max-w-sm`} />
        {dirty && <span className="text-xs text-amber-600">ยังไม่บันทึก</span>}
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={() => saveDraft()} disabled={!d.pieces.length && !d.trims.length}><Icon name="device-floppy" /> บันทึกร่าง</button>
          <button type="button" className={btn} onClick={() => setDraftsOpen(true)}><Icon name="file" /> ร่างของฉัน ({saved.length})</button>
          <button type="button" className={btn} onClick={() => (dirty ? setNewAsk(true) : startNew())}><Icon name="plus" /> งานใหม่</button>
        </div>
      </div>

      <ScrollTabs activeKey={step} className="border-b border-indigo-100">
        {STEPS.map((s) => (
          <button key={s.key} type="button" data-tab-key={s.key} onClick={() => setStep(s.key)}
            className={`-mb-px inline-flex shrink-0 items-center gap-1 border-b-2 px-3 py-2 text-sm font-medium ${step === s.key ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
            {s.label}{doneOf[s.key] && <Icon name="circle-check" className="text-emerald-500" />}
          </button>
        ))}
      </ScrollTabs>

      {step === "import" && (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="mb-1 flex items-center gap-2 font-semibold text-slate-700"><Icon name="upload" /> ไฟล์แพตเทิร์น</h3>
            <p className="mb-3 text-sm text-slate-500">CLO3D ส่งออกเป็น DXF (AAMA/ASTM) · Illustrator บันทึกแบบ PDF Compatible (.ai) · .pdf · .svg — ขนาดอ่านจากไฟล์ 1:1 (DXF ไม่บอกหน่วย เลือกหน่วยได้ในหน้าถัดไป)</p>
            <input ref={fileRef} type="file" hidden accept={IMPORT_EXTS.map((e) => `.${e}`).join(",")} onChange={(e) => { void pickFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            <button type="button" className={btnMain} onClick={() => fileRef.current?.click()}><Icon name="upload" /> เลือกไฟล์</button>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="mb-1 flex items-center gap-2 font-semibold text-slate-700"><Icon name="camera" /> ถ่ายรูปแบบกระดาษ</h3>
            <p className="mb-3 text-sm text-slate-500">วางแบบบนพื้นเรียบ ใส่แผ่น A4/A3 หรือการ์ด 10×10 ซม. ที่มีเครื่องหมาย 4–8 ใบรอบ ๆ — ระบบหาเครื่องหมายเอง แก้เอียงและเลนส์ด้วยการคำนวณ (ไม่ให้ AI เดาขนาด) ถ้าคมไม่พอหรือเครื่องหมายไม่ครอบชิ้นจะบอกให้ถ่ายใหม่</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnMain} onClick={() => setPhotoAsk(true)}><Icon name="camera" /> เลือกรูป</button>
              <a href="/print/pattern-markers" target="_blank" rel="noreferrer" className={btn}><Icon name="printer" /> พิมพ์แผ่นเครื่องหมาย</a>
            </div>
          </div>
          {d.pieces.length > 0 && <p className="text-sm text-slate-500 md:col-span-2">มีแล้ว {d.pieces.length} ชิ้น — นำเข้าเพิ่มจะต่อท้าย · <button type="button" className="text-indigo-600 underline" onClick={() => setStep("pieces")}>ไปตรวจชิ้น</button></p>}
        </div>
      )}

      {step === "pieces" && (
        <div className="space-y-3">
          {!d.pieces.length ? <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">ยังไม่มีชิ้น — <button type="button" className="text-indigo-600 underline" onClick={() => setStep("import")}>นำเข้าไฟล์หรือรูป</button></div> : <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-500">{d.pieces.length} ชิ้น · ตัด {d.pieces.reduce((s, p) => s + p.count, 0)} ชิ้น/ใบ · ยังไม่เลือกวัสดุ {d.pieces.filter((p) => !p.mat).length}</span>
              <div className="ml-auto flex flex-wrap gap-2">
                {d.pieces.some((p) => !p.mat) && <div className="w-64"><ComponentPicker sku="" name="" placeholder="ใส่วัสดุให้ทุกชิ้นที่ว่าง…" onPick={(c) => matAll(toMat(c))} /></div>}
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
                      <button type="button" onClick={() => setShapeFor(p.id)} title="แก้ทรง (ขนาดจริง)"><PieceThumb p={p} /></button>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <input value={p.name} onChange={(e) => patch(p.id, { name: e.target.value.slice(0, 80) })} className={inputCls} />
                        <div className="text-xs text-slate-500">ตัด {fmt(st.cutW, 1)}×{fmt(st.cutH, 1)} ซม. · สำเร็จ {fmt(st.sewW, 1)}×{fmt(st.sewH, 1)} · พื้นที่ {fmt(st.cutArea, 0)} ตร.ซม. · รอบรูป {fmt(st.cutPerimeter, 0)} ซม.</div>
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                      <label className="min-w-0">จำนวน/ใบ<input type="number" min={1} max={99} value={p.count} onChange={(e) => patch(p.id, { count: Math.max(1, Math.min(99, Math.round(Number(e.target.value) || 1))) })} className={inputCls} /></label>
                      <label className="min-w-0">เผื่อเย็บ ซม.
                        <input type="number" step={0.1} min={0} max={5} value={p.allow} onChange={(e) => changeAllow(p, Number(e.target.value))} className={`${inputCls} ${p.allowSrc === "file" ? "bg-slate-100" : ""}`} />
                      </label>
                      <label className="min-w-0">หมุน
                        <select value={p.rot} onChange={(e) => patch(p.id, { rot: e.target.value as PBPiece["rot"] })} className={inputCls}>
                          <option value="grain">ตามทางผ้า</option><option value="free">ทีละ 90°</option><option value="none">ห้ามหมุน</option>
                        </select>
                      </label>
                    </div>
                    {p.allowSrc === "file" && <div className="mt-1 text-[11px] text-slate-500">{p.allow > 0 ? "เผื่อเย็บจากไฟล์ (มีทั้งเส้นตัด+เส้นเย็บ)" : "เส้นนี้คือเส้นตัด รวมเผื่อแล้ว"} — ล็อกไว้ไม่ให้บวกซ้ำ</div>}
                    <div className="mt-2"><ComponentPicker sku={p.mat?.sku ?? ""} name={p.mat?.name ?? ""} imageKey={p.mat?.image_key} placeholder="— เลือกวัสดุ —" onPick={(c) => patch(p.id, { mat: toMat(c) })} /></div>
                    {!p.mat && p.matHint && <MatSuggest hint={p.matHint} onPick={(c) => patch(p.id, { mat: toMat(c) })} />}
                    <div className="mt-2 flex justify-end gap-1">
                      <button type="button" className={btn} onClick={() => setShapeFor(p.id)}><Icon name="pencil" /> แก้ทรง</button>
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
          <p className="text-sm text-slate-500">อะไหล่/วัสดุที่ไฟล์แพตเทิร์นไม่มี เช่น ซิป หัวซิป ห่วง ป้าย ด้าย — จำนวนต่อ 1 ใบ</p>
          <div className="max-w-md"><ComponentPicker sku="" name="" placeholder="+ ค้นอะไหล่ / วัตถุดิบ" onPick={addTrim} /></div>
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
            <label>จัดวางทีละ (ใบ)<input type="number" min={1} max={500} value={d.sets} onChange={(e) => edit((x) => ({ ...x, sets: Math.max(1, Math.min(500, Math.round(Number(e.target.value) || 1))) }))} className={`${inputCls} w-24`} /></label>
            <p className="max-w-md text-xs text-slate-500">วางหลายใบพร้อมกันได้ผลใกล้การตัดจริง (ชิ้นเล็กแทรกช่องว่างได้) — ผลหารกลับเป็นต่อ 1 ใบ</p>
            <button type="button" className={`${btnMain} ml-auto`} disabled={!mats.length || !!busy} onClick={() => void runNest()}><Icon name="layout-grid" /> {busy ? "กำลังจัดวาง…" : "จัดวางทุกวัสดุ"}</button>
            {busy && <button type="button" className={btn} onClick={() => stopRef.current?.()}><Icon name="x" /> หยุด</button>}
          </div>
          {!mats.length && <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">เลือกวัสดุให้ชิ้นก่อน (② ตรวจชิ้น)</div>}
          <div className="grid gap-3 lg:grid-cols-2">
            {mats.map((m) => {
              const i = issues[m.sku], ok = fresh(m), n = d.pieces.filter((p) => p.mat?.sku === m.sku).length;
              const yard = (cm2: number) => cm2 / Math.max(1, faceOf(m)) / YARD_CM;
              return (
                <div key={m.sku} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
                  <div className="mb-2 flex items-center gap-2"><b className="truncate">{m.name}</b><span className="text-xs text-slate-400">{m.sku} · {n} ชิ้น</span></div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label>หน้ากว้าง ซม.<input type="number" min={1} value={faceOf(m) || ""} onChange={(e) => edit((x) => ({ ...x, face: { ...x.face, [m.sku]: Math.max(0, Number(e.target.value) || 0) } }))} className={inputCls} /></label>
                    <label>เผื่อเสียเพิ่ม %<input type="number" min={0} max={50} value={extraOf(m)} onChange={(e) => edit((x) => ({ ...x, extra: { ...x.extra, [m.sku]: Math.max(0, Math.min(50, Number(e.target.value) || 0)) } }))} className={inputCls} /></label>
                  </div>
                  {i && ok ? (
                    <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                      <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">พื้นที่ชิ้นงาน / ใบ</div><b>{fmt(i.pieceArea / 10000, 4)} ตร.ม.</b></div>
                      <div className="rounded-lg bg-indigo-50 p-2"><div className="text-xs text-indigo-500">ปริมาณเบิกจริง / ใบ</div><b className="text-indigo-700">{fmt(yard(i.issueArea), 3)} หลา</b><div className="text-[11px] text-slate-500">ยาว {fmt(i.usedLenPerSet, 1)} ซม. + เผื่อ {i.extraWaste}%</div></div>
                      <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">ใช้ผ้าได้</div><b>{i.efficiency}%</b></div>
                      <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">เผื่อเสียที่ลงสูตร</div><b>{i.lineWaste}%</b></div>
                      {i.failed.length > 0 && <div className="col-span-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-700"><Icon name="alert-triangle" /> ชิ้นใหญ่กว่าหน้ากว้าง: {i.failed.join(", ")}</div>}
                    </div>
                  ) : (
                    <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span>{i ? "ชิ้น/ค่าตั้งเปลี่ยน — จัดวางใหม่" : "ยังไม่จัดวาง"}</span>
                      <button type="button" className={btn} disabled={!!busy} onClick={() => void runNest(m.sku)}>{busy === m.sku ? "กำลังจัดวาง…" : "จัดวาง"}</button>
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
            <label className="block">สินค้า (SKU ที่จะใช้สูตรนี้)
              <SkuPicker value={null} placeholder={d.product ? `${d.product.sku} ${d.product.name}` : "ค้นรหัส / ชื่อสินค้า..."} onChange={(v: SkuPickerValue | null) => { if (v) edit((x) => ({ ...x, product: { sku: v.code, name: v.name } })); }} />
            </label>
            {d.product && <div className="text-xs text-slate-500">เลือกแล้ว: <b>{d.product.sku}</b> {d.product.name}</div>}
            {versions && versions.length > 0 && (
              <label className="block">เวอร์ชันสูตร
                <select value={verId} onChange={(e) => setVerId(e.target.value)} className={inputCls}>
                  {versions.map((v) => <option key={v.id} value={v.id}>{v.bom_code}{v.version ? ` · v${v.version}` : ""}{v.is_default ? " (ใช้อยู่)" : ""}{v.status ? ` · ${v.status}` : ""}</option>)}
                </select>
              </label>
            )}
            <fieldset className="space-y-1">
              <legend className="mb-1">รวมกับสูตรเดิมแบบไหน</legend>
              <label className="flex items-start gap-2"><input type="radio" checked={mode === "replace_cut"} onChange={() => setMode("replace_cut")} className="mt-1" /><span>แทนชิ้นตัดเดิมของวัสดุเดียวกัน <span className="text-xs text-slate-500">(อะไหล่/วัสดุอื่นในสูตรเดิมคงไว้)</span></span></label>
              <label className="flex items-start gap-2"><input type="radio" checked={mode === "append"} onChange={() => setMode("append")} className="mt-1" /><span>ต่อท้ายสูตรเดิม</span></label>
            </fieldset>
            <label className="flex items-center gap-2"><input type="checkbox" checked={attachShape} onChange={(e) => setAttachShape(e.target.checked)} /> แนบรูปทรงชิ้นไปกับบรรทัด (เปิดดู/พิมพ์แบบตัดได้ภายหลัง)</label>
            <label className="block">หมายเหตุถึงผู้อนุมัติ<textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} rows={2} className="w-full rounded-lg border border-slate-200 p-2 text-sm" /></label>
            {problems.length > 0 && <ul className="space-y-0.5 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{problems.map((x) => <li key={x}>• {x}</li>)}</ul>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnMain} disabled={!!problems.length || !merged || sending} onClick={() => void send()}><Icon name="send" /> {sending ? "กำลังส่ง…" : "ส่งเข้าคิวขอแก้สูตร"}</button>
              <button type="button" className={btn} onClick={() => setQueueOpen(true)}>ดูคิวคำขอ</button>
            </div>
            <p className="text-xs text-slate-400">ส่งแล้วยังไม่เปลี่ยนสูตรจริง — หัวหน้ากดอนุมัติในคิวก่อน · ส่งผิดกด “ยกเลิกคำขอ” ในแจ้งผลมุมจอได้</p>
          </div>
          <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <h3 className="mb-2 font-semibold text-slate-700">บรรทัดที่จะเพิ่ม ({newLines.length})</h3>
            {merged && merged.removed.length > 0 && <p className="mb-2 rounded bg-rose-50 p-2 text-xs text-rose-700">จะเอาออก {merged.removed.length} บรรทัด: {merged.removed.map((l) => `${l.component_sku}${l.piece_name ? ` (${String(l.piece_name)})` : ""}`).join(", ")}</p>}
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-white text-left text-slate-500"><tr><th className="py-1">วัสดุ / ชิ้น</th><th className="text-right">ชิ้น</th><th className="text-right">ขนาดตัด</th><th className="text-right">เผื่อ%</th><th className="text-right">จำนวน</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {newLines.map((l, k) => (
                    <tr key={k}><td className="py-1"><b>{l.component_sku}</b> {l.piece_name ? String(l.piece_name) : l.component_name}</td><td className="text-right">{l.pieces != null ? String(l.pieces) : ""}</td><td className="text-right">{l.cut_width ? `${String(l.cut_width)}×${String(l.cut_length)}` : ""}</td><td className="text-right">{l.waste_percent ?? 0}</td><td className="text-right">{fmt(l.qty, 4)} {l.uom ?? ""}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {merged && <p className="mt-2 text-xs text-slate-500">สูตรหลังรวม: {merged.lines.length} บรรทัด (เดิม {base?.lines.length ?? 0})</p>}
          </div>
        </div>
      )}

      {/* ป๊อป */}
      {file && <PatternImportModal file={file} sizeLabel="งานนี้" takenBodies={0} room={Math.max(0, 200 - d.pieces.length)} onClose={() => setFile(null)} onImport={fromFile} />}
      <ERPModal open={photoAsk} onClose={() => setPhotoAsk(false)} title="เส้นในรูปคือเส้นอะไร" size="sm"
        footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={() => setPhotoAsk(false)}>ยกเลิก</button><button type="button" className={btnMain} onClick={() => { setPhotoAsk(false); setPhotoOpen(true); }}>เลือกรูป</button></div>}>
        <div className="space-y-2 text-sm">
          <label className="flex items-start gap-2"><input type="radio" checked={photoLine === "cut"} onChange={() => setPhotoLine("cut")} className="mt-1" /><span>ขอบกระดาษ = <b>เส้นตัด</b> (รวมเผื่อเย็บแล้ว) <span className="text-xs text-slate-500">— ระบบจะไม่บวกเผื่อเพิ่ม</span></span></label>
          <label className="flex items-start gap-2"><input type="radio" checked={photoLine === "sew"} onChange={() => setPhotoLine("sew")} className="mt-1" /><span>ขอบกระดาษ = <b>เส้นเย็บ</b> (ขนาดสำเร็จ) — บวกเผื่อ</span></label>
          {photoLine === "sew" && <label className="ml-6 flex items-center gap-2">เผื่อเย็บ<input type="number" step={0.1} min={0} max={5} value={photoAllow} onChange={(e) => setPhotoAllow(e.target.value)} className={`${inputCls} w-20`} />ซม.</label>}
        </div>
      </ERPModal>
      {photoOpen && <PhotoModal open traceOnly onClose={() => setPhotoOpen(false)} onPieces={(ps) => fromPhoto(ps)} onDraft={() => { /* ไม่ใช้ทาง AI */ }} />}
      {shapePiece && <ShapeEditor open onClose={() => setShapeFor(null)} onSave={applyShape} initialEdit title={`แก้ทรง “${shapePiece.name}” (ขนาดจริง ซม.)`}
        fabricRef={shapePiece.mat?.face_width_cm ? { width_cm: shapePiece.mat.face_width_cm } : null}
        initial={[{ shape: shapePiece.shape, holes: shapePiece.holes, count: shapePiece.count, allow: shapePiece.allow, name: shapePiece.name, grain: shapePiece.grain, notches: shapePiece.notches }]} />}
      <ConfirmDialog open={!!allowAsk} onClose={() => setAllowAsk(null)} title="บวกเผื่อเย็บซ้ำ?"
        message="ชิ้นนี้มีเผื่อเย็บมาจากไฟล์/เส้นตัดแล้ว ถ้าเปลี่ยนค่า ระบบจะขยายเส้นตัดจากเส้นเย็บใหม่ — แน่ใจว่าไฟล์ไม่ได้รวมเผื่อไว้แล้ว?"
        confirmText="เปลี่ยนค่า" variant="danger"
        onConfirm={() => { const p = d.pieces.find((x) => x.id === allowAsk?.id); if (p && allowAsk) { const n = setAllow(p, allowAsk.v, true); if (n) patch(p.id, n); } setAllowAsk(null); }} />
      <ConfirmDialog open={newAsk} onClose={() => setNewAsk(false)} onConfirm={startNew} title="เริ่มงานใหม่?" message="งานนี้ยังไม่บันทึก — เริ่มใหม่จะล้างชิ้นที่ทำไว้" confirmText="เริ่มใหม่" variant="danger" />
      <ERPModal open={draftsOpen} onClose={() => setDraftsOpen(false)} title="ร่างของฉัน" size="md" description={`เก็บได้ ${MAX_DRAFTS} ชุด · เห็นเฉพาะตัวเอง`}>
        {!saved.length ? <p className="py-6 text-center text-sm text-slate-500">ยังไม่มีร่าง — กด “บันทึกร่าง” ที่หัวแท็บ</p> : (
          <div className="divide-y divide-slate-100">
            {saved.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <div className="min-w-0 flex-1"><b className="block truncate">{s.d.title || "ไม่มีชื่อ"}</b><span className="text-xs text-slate-500">{s.d.pieces.length} ชิ้น · {s.d.trims.length} อะไหล่{s.d.product ? ` · ${s.d.product.sku}` : ""} · {s.at ? new Date(s.at).toLocaleString("th-TH") : ""}</span></div>
                <button type="button" className={btn} onClick={() => openDraft(s)}>เปิด</button>
                <button type="button" className={btn} onClick={() => dupDraft(s)}><Icon name="copy" /> ทำซ้ำ</button>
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
