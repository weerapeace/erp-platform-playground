"use client";
/**
 * โมเดล 3D (.glb) → ชิ้นแบบตัด → ร่างสูตร BOM — เจ้าของเลือก 2026-12-26 "เริ่มจากไฟล์โมเดล 3D + ข้อเสนอ 1, 2, 3, 4"
 *   แกะชิ้นด้วยการคำนวณ (lib/model-to-pattern ใน Web Worker) ไม่ใช้ AI ไม่อัปไฟล์ขึ้นเซิร์ฟเวอร์ · ทุกชิ้นบอกว่าแม่นแค่ไหน
 *   แท็บ: ชิ้น · ชั้นวัสดุ (ข้อเสนอ 1 ดึงจากสูตรรุ่นเก่า) · อะไหล่ (2 แตะวางบนภาพ) · ลำดับเย็บ (3 บันทึกเป็นรูปส่งช่าง) · เทียบแบบช่าง (4)
 *   กด "เพิ่มเข้างาน" = ต่อท้ายชิ้น/อะไหล่ในแท็บแพตเทิร์น → สูตร BOM (ยังไม่แตะสูตรจริง — ส่งเข้าคิวขอแก้สูตรเหมือนเดิม)
 * ของกลาง: ERPModal · ScrollTabs · ParentSkuPicker · ComponentPicker · PartsCartModal · useFileDrop · useToast · Icon · คู่มือ docs/pattern-to-bom.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { useLang, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ComponentPicker, type BomComponent } from "@/components/material-picker";
import { ParentSkuPicker, type ParentSkuPickerValue } from "@/components/pickers";
import { parseDxfPattern } from "@/lib/pattern-dxf-import";
import { shapeStats } from "@/lib/pattern-shape";
import { fromGeneric, isCutLine, pbId, type PBMat, type PBPiece, type PBTrim } from "@/lib/pattern-bom";
import { compareAuto, importError, lengthUnitCm, ModelReadError, modelToPattern, readGlb, trimQty, type ModelImport as Model, type ModelOpts, type ModelPieceMode } from "@/lib/model-to-pattern";
import { modelParts, modelSeams, namePieces, suggestSteps, type SewStep } from "@/lib/model-sewing";
import { ModelStage, PIECE_COLORS, type ModelStageHandle, type StagePin } from "./model-stage";
import type { BomReqLine } from "@/app/api/bom/change-requests/route";

const PartsCartModal = dynamic(() => import("@/components/parts-cart-modal").then((m) => m.PartsCartModal), { ssr: false });

type Tab = "pieces" | "layers" | "trims" | "steps" | "compare";
type Row = { name: string; count: number; on: boolean; /** รหัสวัสดุของแต่ละชั้น */ layers: string[] };
type Trim = { key: string; sku: string; name: string; uom: string | null; qty: number; color: string };
type Pin = StagePin & { trim: string; /** จุดนี้ทำให้จำนวนเพิ่ม (วางเกินจำนวนที่ใส่ไว้) */ raised: boolean };
type Ref = { name: string; count: number; w: number; h: number; area: number };
const MAX_MB = 300;
const PIN_COLORS = ["#e11d48", "#2563eb", "#16a34a", "#d97706", "#9333ea", "#0891b2"];
const input = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm focus:border-indigo-400 focus:outline-none";
const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50 disabled:opacity-40";
const btnMain = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40";
const num = (v: number, d = 1) => v.toLocaleString("th-TH", { maximumFractionDigits: d });
const toMat = (c: BomComponent): PBMat => ({ sku: c.code, name: c.name, uom: c.uom_name, group: c.material_type, face_width_cm: c.fabric_width_cm, loss_percent: c.loss_percent, sheet_width_cm: c.sheet_width_cm ?? null, sheet_length_cm: c.sheet_length_cm ?? null, image_key: c.image_key });
export function ModelImportModal({ file, room, onClose, onImport }: { file: File; room: number; onClose: () => void; onImport: (pieces: PBPiece[], trims: PBTrim[], source: string) => void }) {
  const t = useT(), { lang } = useLang(), toast = useToast();
  // ── อ่านไฟล์ + แกะ ──
  const run = useRef<(o: ModelOpts, buf?: ArrayBuffer) => void>(() => {}), req = useRef(0), sent = useRef(false);
  const [model, setModel] = useState<Model | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(true);
  const [opts, setOpts] = useState<ModelOpts>({}), past = useRef<ModelOpts[]>([]);
  const [rows, setRows] = useState<Record<string, Row>>({});
  useEffect(() => {
    let off = false; sent.current = false; setBusy(true); setErr(null); setModel(null);
    if (file.size > MAX_MB * 1048576) { setErr("big"); setBusy(false); return; }
    const got = (d: { id: number; model?: Model; error?: string }) => { if (off || d.id !== req.current) return; setBusy(false); if (d.model) { setErr(null); setModel(d.model); } else setErr(d.error ?? "format"); };
    // ตัวทำงานเบื้องหลังเปิดไม่ได้ (บางเบราว์เซอร์บล็อก) → แกะในหน้านี้แทน (จอค้างสั้น ๆ)
    let local = false, w: Worker | null = null, last: ModelOpts = {}, raw: ReturnType<typeof readGlb> | null = null;
    const here = async () => { local = true; const id = req.current; await new Promise((ok) => setTimeout(ok, 30)); if (off) return; try { raw ??= readGlb(await file.arrayBuffer()); got({ id, model: modelToPattern(raw.meshes, raw.clo, last) }); } catch (e) { got({ id, error: e instanceof ModelReadError ? e.code : "format" }); } };
    const post = (o: ModelOpts, buf?: ArrayBuffer) => { last = o; req.current++; if (local || !w) void here(); else if (buf) w.postMessage({ id: req.current, buf, opts: o }, [buf]); else w.postMessage({ id: req.current, opts: o }); };
    run.current = post;
    try { w = new Worker(new URL("./model.worker.ts", import.meta.url)); w.onmessage = (e: MessageEvent<{ id: number; model?: Model; error?: string }>) => got(e.data); w.onerror = () => { if (!off && !local) void here(); }; } catch { local = true; }
    file.arrayBuffer().then((buf) => { if (off) return; sent.current = true; post({}, buf); }).catch(() => { if (!off) { setErr("format"); setBusy(false); } });
    return () => { off = true; w?.terminate(); };
  }, [file]);
  const redo = (o: ModelOpts, keep = true) => { if (!sent.current) return; if (keep) past.current.push(opts); setOpts(o); setBusy(true); setPick([]); run.current(o); };
  const undo = () => { const o = past.current.pop(); if (o) redo(o, false); };
  const errText: Record<string, string> = {
    big: t(`ไฟล์ใหญ่เกิน ${MAX_MB} MB — ส่งออกใหม่แบบลดความละเอียด`, `File is over ${MAX_MB} MB — export a lighter version`),
    compressed: t("ไฟล์ถูกบีบอัดแบบที่อ่านไม่ได้ (Draco/Meshopt) — ส่งออก .glb ใหม่โดยปิดการบีบอัด", "This file uses Draco/Meshopt compression — export the .glb again with compression off"),
    empty: t("ไม่พบชิ้นผ้าในไฟล์นี้", "No fabric pieces were found in this file"),
    format: t("อ่านไฟล์นี้ไม่ได้ — ต้องเป็น .glb (glTF 2.0)", "Can't read this file — it must be .glb (glTF 2.0)"),
  };

  const pieces = useMemo(() => model?.pieces ?? [], [model]);
  const sizeSig = useRef("");
  useEffect(() => {
    if (!pieces.length) return;
    // แค่ปรับขนาด (ชิ้นชุดเดิม) → เก็บชื่อ/ชั้น/จุดที่ตั้งไว้
    const sig = pieces.map((p) => p.surfaces.map((x) => x.id).join()).join("|"), same = sig === sizeSig.current; sizeSig.current = sig; if (same) return;
    const names = namePieces(pieces, lang === "en" ? "en" : "th");
    setRows(Object.fromEntries(pieces.map((p, i) => [p.key, { name: names[i], count: p.count, on: true, layers: [] }])));
    setPins([]); setSteps(null); setStepAt(null); setNotes({});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ชื่อเดาใหม่เฉพาะตอนแกะใหม่ (สลับภาษาไม่ล้างชื่อที่แก้ไว้)
  }, [pieces]);
  const patch = (k: string, v: Partial<Row>) => setRows((x) => ({ ...x, [k]: { ...x[k], ...v } }));
  const colorOf = useMemo(() => Object.fromEntries(pieces.map((p, i) => [p.key, PIECE_COLORS[i % PIECE_COLORS.length]])), [pieces]);
  const hidden = useMemo(() => Object.fromEntries(pieces.map((p) => [p.key, rows[p.key]?.on === false])), [pieces, rows]);
  const parts = useMemo(() => modelParts(pieces), [pieces]);
  const seams = useMemo(() => modelSeams(parts), [parts]);
  const nameOf = (i: number) => rows[parts[i]?.piece]?.name ?? "";

  // ── ภาพ 3D ──
  const stage = useRef<ModelStageHandle>(null);
  const [tab, setTab] = useState<Tab>("pieces"), [fold, setFold] = useState(0), [pick, setPick] = useState<string[]>([]), [showSeams, setShowSeams] = useState(true);
  const onStage = (h: { part: number; v: number } | null) => {
    if (tab === "steps") return;
    if (!h) { setPick([]); return; }
    const k = parts[h.part].piece;
    if (tab === "trims" && arm) {
      const id = pbId("pin"), tr = trims.find((x) => x.key === arm); if (!tr) return;
      const raised = pins.filter((x) => x.trim === arm).length + 1 > tr.qty && !lengthUnitCm(tr.uom);   // วัสดุที่นับเป็นความยาว: จุดบอกตำแหน่งอย่างเดียว
      setPins((x) => [...x, { id, part: h.part, v: h.v, color: tr.color, trim: tr.key, raised }]); if (raised) setTrims((x) => x.map((y) => (y.key === arm ? { ...y, qty: Math.floor(y.qty) + 1 } : y))); return;
    }
    setPick((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x.slice(-1), k]));
    document.getElementById(`mp-${k}`)?.scrollIntoView({ block: "nearest" });
  };
  // ภาพ 3D เรียกตัวล่าสุดเสมอ (อะไหล่ที่กำลังวางเปลี่ยนได้โดยไม่ต้องสร้างฉากใหม่)
  const stageCb = useRef(onStage);

  // ── ขนาด + เส้น ──
  const [line, setLine] = useState<"sew" | "cut">("sew"), [allow, setAllowV] = useState("1"), [longest, setLongest] = useState("");
  const flat = pieces.some((p) => p.mode === "flat"), err0 = model ? importError(model) : 0;
  const applySize = () => { const v = Number(longest); if (v > 0 && v < 500) redo({ ...opts, longestCm: v }); };
  const sel = pick.map((k) => pieces.find((p) => p.key === k)).filter((p): p is Model["pieces"][number] => !!p);
  const cut = (axis: 0 | 1 | 2) => { if (sel.length === 1) redo({ ...opts, cuts: [...(opts.cuts ?? []), ...sel[0].surfaces.map((s) => ({ id: s.id, axis }))] }); };
  /** รวมคู่ผิวที่ขอบติดกันจริง (ชิ้น ×2 = จับคู่ทีละข้าง) */
  const joinPairs = useMemo((): [string, string][] => { if (pick.length !== 2) return []; const used = new Set<number>(), out: [string, string][] = []; for (const s of seams) { const a = parts[s.a], b = parts[s.b]; if (used.has(s.a) || used.has(s.b) || !((a.piece === pick[0] && b.piece === pick[1]) || (a.piece === pick[1] && b.piece === pick[0]))) continue; used.add(s.a); used.add(s.b); out.push([a.surf.id, b.surf.id]); } return out; }, [pick, seams, parts]);
  const MODE: Record<ModelPieceMode, { text: string; cls: string }> = {
    exact: { text: t("ตรงแบบ", "Exact"), cls: "bg-emerald-50 text-emerald-700" }, scaled: { text: t("เทียบสเกล", "Scaled"), cls: "bg-amber-50 text-amber-700" }, flat: { text: t("ประเมิน", "Estimate"), cls: "bg-rose-50 text-rose-700" },
  };

  // ── ชั้นวัสดุ (ข้อเสนอ 1) ──
  const [mats, setMats] = useState<PBMat[]>([]), [parent, setParent] = useState<ParentSkuPickerValue | null>(null);
  const [boms, setBoms] = useState<{ id: string; bom_code: string; product_sku: string | null; version: string | null }[] | null>(null), [bomId, setBomId] = useState(""), [found, setFound] = useState<{ sku: string; name: string; n: number }[] | null>(null), [adding, setAdding] = useState("");
  useEffect(() => {
    setBoms(null); setBomId(""); setFound(null); if (!parent) return; let off = false;
    apiFetch(`/api/bom?limit=50&search=${encodeURIComponent(parent.code)}`).then((r) => r.json()).then((j: { data?: { id: string; bom_code: string; product_sku: string | null; version: string | null }[] }) => { if (off) return; setBoms(j.data ?? []); setBomId(j.data?.[0]?.id ?? ""); }).catch(() => { if (!off) setBoms([]); });
    return () => { off = true; };
  }, [parent]);
  useEffect(() => {
    setFound(null); if (!bomId) return; let off = false;
    apiFetch(`/api/bom/${encodeURIComponent(bomId)}`).then((r) => r.json()).then((j: { data?: { lines?: BomReqLine[] } }) => {
      if (off) return; const m = new Map<string, { sku: string; name: string; n: number }>();
      for (const l of j.data?.lines ?? []) if (l.component_sku && isCutLine(l)) { const o = m.get(l.component_sku); if (o) o.n++; else m.set(l.component_sku, { sku: l.component_sku, name: l.component_name ?? "", n: 1 }); }
      setFound([...m.values()].sort((a, b) => b.n - a.n));
    }).catch(() => { if (!off) setFound([]); });
    return () => { off = true; };
  }, [bomId]);
  const addMat = (m: PBMat) => setMats((x) => (x.some((y) => y.sku === m.sku) ? x : [...x, m]));
  const addFound = async (list: { sku: string; name: string }[]) => {
    setAdding(list.length > 1 ? "*" : list[0]?.sku ?? "");
    try {
      const got = await Promise.all(list.map(async (l) => { const r = await apiFetch(`/api/bom/components?limit=20&search=${encodeURIComponent(l.sku)}`); if (!r.ok) throw new Error(String(r.status)); const j = await r.json() as { data?: BomComponent[] }; return { l, c: j.data?.find((c) => c.code === l.sku) }; }));
      got.forEach((g) => { if (g.c) addMat(toMat(g.c)); });
      const miss = got.filter((g) => !g.c).map((g) => g.l.sku);
      if (miss.length) toast.warning(t(`ไม่พบในคลังวัตถุดิบ: ${miss.join(", ")}`, `Not in the material list: ${miss.join(", ")}`));
    } catch (e) { toast.error(t("โหลดวัสดุไม่สำเร็จ ลองใหม่", "Couldn't load materials, try again"), { details: e }); } finally { setAdding(""); }
  };
  const toggleLayer = (k: string, sku: string) => patch(k, { layers: rows[k].layers.includes(sku) ? rows[k].layers.filter((x) => x !== sku) : [...rows[k].layers, sku] });
  const allLayer = (sku: string) => { const before = rows, every = pieces.every((p) => rows[p.key]?.layers.includes(sku)); setRows((x) => Object.fromEntries(Object.entries(x).map(([k, r]) => [k, { ...r, layers: every ? r.layers.filter((y) => y !== sku) : r.layers.includes(sku) ? r.layers : [...r.layers, sku] }]))); toast.undo(every ? t("เอาชั้นนี้ออกจากทุกชิ้นแล้ว", "Layer removed from all pieces") : t("ใส่ชั้นนี้ให้ทุกชิ้นแล้ว", "Layer added to all pieces"), () => setRows(before)); };
  const dropMat = (m: PBMat) => { const b = mats, r = rows; setMats((x) => x.filter((y) => y.sku !== m.sku)); setRows((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, { ...v, layers: v.layers.filter((y) => y !== m.sku) }]))); toast.undo(t(`เอา ${m.name} ออกแล้ว`, `${m.name} removed`), () => { setMats(b); setRows(r); }); };

  // ── อะไหล่ (ข้อเสนอ 2) ──
  const [trims, setTrims] = useState<Trim[]>([]), [pins, setPins] = useState<Pin[]>([]), [arm, setArm] = useState<string | null>(null), [cart, setCart] = useState(false), [used, setUsed] = useState<Record<string, string>>({});
  const addTrim = (c: BomComponent, qty: number): string => { const o = trims.find((x) => x.sku === c.code); if (o) { setTrims((x) => x.map((y) => (y.key === o.key ? { ...y, qty: y.qty + qty } : y))); return o.key; } const key = pbId("t"); setTrims((x) => [...x, { key, sku: c.code, name: c.name, uom: c.uom_name, qty, color: PIN_COLORS[x.length % PIN_COLORS.length] }]); return key; };
  const dropTrim = (x: Trim) => { const a = trims, b = pins, c = used; setTrims((l) => l.filter((y) => y.key !== x.key)); setPins((l) => l.filter((y) => y.trim !== x.key)); setUsed((u) => Object.fromEntries(Object.entries(u).filter(([, v]) => v !== x.key))); if (arm === x.key) setArm(null); toast.undo(t(`ลบ ${x.name} แล้ว`, `${x.name} removed`), () => { setTrims(a); setPins(b); setUsed(c); }); };
  const undoPin = () => { const p = pins[pins.length - 1]; if (!p) return; setPins((x) => x.slice(0, -1)); if (p.raised) setTrims((x) => x.map((y) => (y.key === p.trim ? { ...y, qty: Math.max(0, y.qty - 1) } : y))); };
  useEffect(() => { stageCb.current = onStage; });

  // ── ลำดับเย็บ (ข้อเสนอ 3) ──
  const auto = useMemo(() => suggestSteps(parts, seams), [parts, seams]);
  const [steps, setSteps] = useState<SewStep[] | null>(null), [stepAt, setStepAt] = useState<number | null>(null), [notes, setNotes] = useState<Record<string, string>>({});
  const list = steps ?? auto;
  const first = useMemo(() => { const moved = new Set(list.flatMap((s) => s.parts)); return parts.flatMap((_, i) => (moved.has(i) ? [] : [i])); }, [list, parts]);
  const now = useMemo(() => { if (tab !== "steps" || stepAt == null || !list[stepAt]) return null; return { done: [...first, ...list.slice(0, stepAt + 1).flatMap((s) => s.to), ...list.slice(0, stepAt).flatMap((s) => s.parts)], now: list[stepAt].parts }; }, [tab, stepAt, list, first]);
  const moveStep = (i: number, d: -1 | 1) => { const a = [...list], j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setSteps(a); setStepAt(j); };
  const dropStep = (i: number) => { const b = steps; setSteps(list.filter((_, k) => k !== i)); setStepAt(null); toast.undo(t("ลบขั้นนี้แล้ว", "Step removed"), () => setSteps(b)); };
  const uniq = (l: number[]) => [...new Set(l.map(nameOf))].join(" + ");
  const stepText = (s: SewStep) => (s.to.length ? t(`เย็บ ${uniq(s.parts)} ติดกับ ${uniq(s.to)}`, `Sew ${uniq(s.parts)} to ${uniq(s.to)}`) : t(`วาง ${uniq(s.parts)}`, `Place ${uniq(s.parts)}`));
  const saveSheet = async () => {
    const W = 560, H = 420, cap = 74, cols = 2, imgs = stage.current?.shots(list, first, W, H) ?? [];
    if (!imgs.length) { toast.error(t("ทำรูปไม่ได้ — ภาพ 3D ยังไม่พร้อม", "Couldn't make the image — 3D isn't ready")); return; }
    const c = document.createElement("canvas"); c.width = cols * W; c.height = 60 + Math.ceil(imgs.length / cols) * (H + cap); const g = c.getContext("2d"); if (!g) return;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#0f172a"; g.font = "600 24px sans-serif"; g.fillText(`${t("ลำดับเย็บ", "Sewing order")} · ${file.name.replace(/\.glb$/i, "")}`, 20, 38, c.width - 40);
    try {
      const im = await Promise.all(imgs.map((src) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; })));
      im.forEach((p, i) => { const x = (i % cols) * W, y = 60 + Math.floor(i / cols) * (H + cap); g.drawImage(p, x, y, W, H); g.strokeStyle = "#e2e8f0"; g.strokeRect(x, y, W, H + cap); g.fillStyle = "#0f172a"; g.font = "600 18px sans-serif"; g.fillText(`${i + 1}. ${stepText(list[i])}`, x + 14, y + H + 26, W - 28); g.fillStyle = "#475569"; g.font = "15px sans-serif"; g.fillText([list[i].len ? t(`แนวเย็บรวม ~${num(list[i].len, 0)} ซม.`, `Seam ~${num(list[i].len, 0)} cm`) : "", notes[list[i].id] ?? ""].filter(Boolean).join(" · "), x + 14, y + H + 52, W - 28); });
      const url = c.toDataURL("image/png"), a = document.createElement("a"); a.href = url; a.download = `${file.name.replace(/\.glb$/i, "").replace(/[\\/:*?"<>|]/g, "_")}-${t("ลำดับเย็บ", "sewing-steps")}.png`; a.click(); toast.success(t("บันทึกรูปแล้ว ส่งให้ช่างได้เลย", "Image saved — ready to send"));
    } catch (e) { toast.error(t("ทำรูปไม่สำเร็จ", "Couldn't make the image"), { details: e }); }
  };

  // ── เทียบแบบช่าง (ข้อเสนอ 4) ──
  const refInput = useRef<HTMLInputElement>(null), [refs, setRefs] = useState<{ name: string; list: Ref[] } | null>(null);
  const loadRef = async (f: File | null) => {
    if (!f) return;
    try { const ps = parseDxfPattern(await f.text())?.pieces ?? []; if (!ps.length) throw new Error("empty"); setRefs({ name: f.name, list: ps.map((p) => { const s = shapeStats(p.shape); return { name: p.name, count: Math.max(1, p.count), w: s.w, h: s.h, area: s.area }; }) }); }
    catch (e) { toast.error(t("อ่านไฟล์แบบไม่ได้ — ต้องเป็น .dxf ที่มีชิ้นแพตเทิร์น", "Can't read this pattern — it must be a .dxf with pieces"), { details: e }); }
  };
  const cmp = useMemo(() => (refs ? compareAuto(pieces.filter((p) => rows[p.key]?.on), refs.list) : null), [refs, pieces, rows]);

  // ── ส่งต่อ ──
  const on = pieces.filter((p) => rows[p.key]?.on), total = on.reduce((s, p) => s + Math.max(1, rows[p.key].layers.length), 0);
  const finish = () => {
    if (total > room) { toast.warning(t(`งานนี้รับได้อีก ${room} ชิ้น — ปิดบางชิ้นหรือลดชั้นก่อน`, `This job has room for ${room} more — switch off some pieces or layers`)); return; }
    const a = line === "cut" ? 0 : Math.max(0, Math.min(5, Number(allow) || 0));
    const made = on.flatMap((p) => {
      const r = rows[p.key], ls = r.layers.map((s) => mats.find((m) => m.sku === s)).filter((m): m is PBMat => !!m);
      return (ls.length ? ls : [null]).flatMap((m) => fromGeneric([{ name: (ls.length > 1 && m ? `${r.name} · ${m.name}` : r.name).slice(0, 80), count: r.count, shape: p.shape, holes: p.holes, allow: a, mats: p.mat ? [{ name: p.mat }] : [] }], file.name, "user").map((q) => ({ ...q, mat: m, ...(line === "cut" ? { allowSrc: "file" as const } : {}) })));
    });
    onImport(made, trims.filter((x) => x.qty > 0).map(({ key, sku, name, uom, qty }) => ({ key, sku, name, uom, qty })), file.name);
  };

  const TABS: { key: Tab; label: string }[] = [
    { key: "pieces", label: t(`ชิ้น (${pieces.length})`, `Pieces (${pieces.length})`) }, { key: "layers", label: t("ชั้นวัสดุ", "Layers") }, { key: "trims", label: t("อะไหล่", "Trims") }, { key: "steps", label: t("ลำดับเย็บ", "Sewing order") }, { key: "compare", label: t("เทียบแบบช่าง", "Compare") },
  ];
  const stagePick = useCallback((h: { part: number; v: number } | null) => stageCb.current(h), []);
  return (
    <ERPModal open onClose={onClose} size="xl" storageKey="fabric-calc-model-import" hasUnsavedChanges={!!model} title={t("แกะแบบตัดจากโมเดล 3D", "Cutting pieces from a 3D model")} description={file.name}
      footer={<div className="flex flex-wrap items-center justify-end gap-2"><span className="mr-auto text-xs text-slate-500">{model ? t(`จะเพิ่ม ${total} รายการ${trims.length ? ` · อะไหล่ ${trims.length}` : ""} — ยังไม่แตะสูตรจริง`, `Adds ${total} items${trims.length ? ` · ${trims.length} trims` : ""} — the live recipe is not touched`) : ""}</span><button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button><button type="button" className={btnMain} disabled={!on.length || busy} onClick={finish}><Icon name="plus" /> {t("เพิ่มเข้างาน", "Add to job")}</button></div>}>
      {err && !model ? <div className="rounded-xl border border-dashed border-rose-200 bg-rose-50 p-8 text-center text-sm text-rose-700"><Icon name="alert-triangle" /> {errText[err] ?? errText.format}</div>
      : !model ? <div className="p-10 text-center text-sm text-slate-500">{t("กำลังแกะชิ้นจากโมเดล…", "Reading pieces from the model…")}</div>
      : (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-2 lg:sticky lg:top-0 lg:self-start">
            <ModelStage ref={stage} parts={parts} seams={seams} colorOf={colorOf} hidden={hidden} fold={fold} selected={pick} pins={pins} step={now} showSeams={showSeams} onPick={stagePick} className="h-[34vh] min-h-[230px] lg:h-[58vh]" />
            <label className="flex items-center gap-2 text-xs text-slate-600"><span className="shrink-0">{t("เย็บติดแล้ว", "Sewn")}</span><input type="range" min={0} max={1} step={0.02} value={fold} disabled={!!now} onChange={(e) => setFold(Number(e.target.value))} className="min-w-0 flex-1 accent-indigo-600" aria-label={t("คลี่เป็นแบบตัด", "Unfold")} /><span className="shrink-0">{t("คลี่เป็นแบบตัด", "Unfolded")}</span></label>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
              <label className="flex items-center gap-1"><input type="checkbox" checked={showSeams} onChange={(e) => setShowSeams(e.target.checked)} /> {t("จุดสีเดียวกัน = ขอบที่เย็บติดกัน", "Same-colour dots = edges sewn together")}</label>
              <span>{t("ลาก = หมุน · ล้อ/สองนิ้ว = ซูม · ดับเบิลคลิก = มุมเดิม", "Drag to turn · wheel/pinch to zoom · double-click to reset")}</span>
            </div>
            <div className={`rounded-lg p-2 text-xs ${flat ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>
              {flat ? t("ไฟล์นี้ไม่มีแบบตัดติดมา ระบบคลี่ผิวให้เอง = ค่าประเมิน ต้องตรวจแนวเย็บและขนาดก่อนใช้", "This file has no pattern inside, so pieces were unfolded = estimates. Check seams and sizes before use")
                : t("ไฟล์นี้มีแบบตัดติดมาด้วย ระบบดึงออกมาตรง ๆ", "This file carries its pattern, so pieces were read directly")} · {t(`คลาดจากผิว 3D กลาง ๆ ${num(err0)}%`, `typical 3D difference ${num(err0)}%`)} · {t(`ขนาดรวม ${model.size.map((v) => num(v)).join(" × ")} ซม.`, `overall ${model.size.map((v) => num(v)).join(" × ")} cm`)}
            </div>
            {err && <div className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{errText[err]}</div>}
          </div>

          <div className={`min-w-0 space-y-3 ${busy ? "pointer-events-none opacity-50" : ""}`}>
            <ScrollTabs activeKey={tab} className="border-b border-indigo-100">
              {TABS.map((x) => <button key={x.key} type="button" data-tab-key={x.key} onClick={() => { setTab(x.key); if (x.key === "steps" && stepAt == null && list.length) setStepAt(0); }} className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${tab === x.key ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>{x.label}</button>)}
            </ScrollTabs>

            {tab === "pieces" && <>
              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
                <div className="font-medium text-slate-700">{t("เส้นรอบชิ้นในโมเดลคือเส้นอะไร", "What is the outline in this model?")}</div>
                <label className="flex flex-wrap items-center gap-2"><input type="radio" checked={line === "sew"} onChange={() => setLine("sew")} /> {t("เส้นเย็บ (ขนาดสำเร็จ) บวกเผื่อ", "Sewing line — add allowance")} <input type="number" min={0} max={5} step={0.1} value={allow} disabled={line !== "sew"} onChange={(e) => setAllowV(e.target.value)} className={`${input} !w-20`} /> {t("ซม.", "cm")}</label>
                <label className="flex items-center gap-2"><input type="radio" checked={line === "cut"} onChange={() => setLine("cut")} /> {t("เส้นตัด (รวมเผื่อเย็บแล้ว)", "Cutting line — allowance included")}</label>
                {pieces.some((p) => p.mode !== "exact") && <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-2"><label className="text-xs text-slate-600">{t("ด้านยาวสุดของใบจริง (ซม.)", "Longest side of the real bag (cm)")}<input type="number" min={1} max={499} value={longest} placeholder={num(Math.max(...model.size))} onChange={(e) => setLongest(e.target.value)} className={`${input} !w-28`} /></label><button type="button" className={btn} disabled={!(Number(longest) > 0)} onClick={applySize}>{t("ปรับขนาด", "Resize")}</button></div>}
              </div>
              {flat && (
                <div className="space-y-2 rounded-xl border border-rose-100 bg-white p-3 text-xs text-slate-600">
                  <div className="text-sm font-medium text-slate-700">{t("แก้แนวเย็บ", "Fix the seams")}</div>
                  <label className="flex items-center gap-2"><span className="shrink-0">{t("ชิ้นน้อย", "Fewer")}</span><input type="range" min={10} max={80} step={5} value={90 - (opts.crease ?? 35)} onChange={(e) => redo({ ...opts, crease: 90 - Number(e.target.value), joins: [], cuts: [] })} className="min-w-0 flex-1 accent-indigo-600" aria-label={t("ความละเอียดการแบ่งชิ้น", "Split detail")} /><span className="shrink-0">{t("ชิ้นเยอะ", "More")}</span></label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={btn} disabled={!joinPairs.length} onClick={() => redo({ ...opts, joins: [...(opts.joins ?? []), ...joinPairs] })}>{t("รวม 2 ชิ้นที่เลือก", "Join 2 selected")}</button>
                    {([[0, t("ผ่าซ้าย/ขวา", "Split left/right")], [1, t("ผ่าบน/ล่าง", "Split top/bottom")], [2, t("ผ่าหน้า/หลัง", "Split front/back")]] as const).map(([a, l]) => <button key={a} type="button" className={btn} disabled={sel.length !== 1 || sel[0].mode !== "flat"} onClick={() => cut(a)}>{l}</button>)}
                    <button type="button" className={btn} disabled={!past.current.length} onClick={undo}><Icon name="arrow-back-up" /> {t("ย้อนกลับ", "Undo")}</button>
                  </div>
                  <p>{t("แตะชิ้นบนภาพหรือในรายการเพื่อเลือก (รวมได้เฉพาะชิ้นที่ขอบติดกัน)", "Tap pieces on the model or list to select (only touching pieces can be joined)")}</p>
                </div>
              )}
              {!pieces.length && <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{t("ไม่พบชิ้นที่ใหญ่พอจะตัดได้", "No pieces big enough to cut")}</div>}
              <div className="space-y-2">{pieces.map((p) => { const r = rows[p.key]; if (!r) return null; return (
                <div key={p.key} id={`mp-${p.key}`} onClick={() => setPick((x) => (x.includes(p.key) ? x.filter((y) => y !== p.key) : [...x.slice(-1), p.key]))} className={`flex cursor-pointer items-center gap-2 rounded-xl border bg-white p-2 ${pick.includes(p.key) ? "border-indigo-500 ring-1 ring-indigo-300" : "border-slate-200"} ${r.on ? "" : "opacity-50"}`}>
                  <input type="checkbox" checked={r.on} onClick={(e) => e.stopPropagation()} onChange={(e) => patch(p.key, { on: e.target.checked })} aria-label={t("ใช้ชิ้นนี้", "Use this piece")} />
                  <span className="h-8 w-2 shrink-0 rounded" style={{ background: colorOf[p.key] }} />
                  <div className="min-w-0 flex-1" ><input value={r.name} onClick={(e) => e.stopPropagation()} onChange={(e) => patch(p.key, { name: e.target.value.slice(0, 60) })} className={`${input} !h-8`} aria-label={t("ชื่อชิ้น", "Piece name")} />
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500"><span className={`rounded px-1.5 py-0.5 ${MODE[p.mode].cls}`}>{MODE[p.mode].text}</span>{num(p.w)}×{num(p.h)} {t("ซม.", "cm")} · {num(p.area, 0)} {t("ตร.ซม.", "cm²")}{p.err >= 3 && <span className="text-amber-700">· {t(`คลาด ~${num(p.err)}% ควรวัดซ้ำ`, `off ~${num(p.err)}% — measure again`)}</span>}{p.mat && <span className="truncate">· {p.mat}</span>}</div></div>
                  <label className="w-14 shrink-0 text-[11px] text-slate-500" onClick={(e) => e.stopPropagation()}>{t("ชิ้น/ใบ", "Per bag")}<input type="number" min={1} max={99} value={r.count} onChange={(e) => patch(p.key, { count: Math.max(1, Math.min(99, Math.round(Number(e.target.value) || 1))) })} className={`${input} !h-8`} /></label>
                </div>); })}</div>
            </>}

            {tab === "layers" && <div className="space-y-3 text-sm">
              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                <div className="font-medium text-slate-700">{t("เอาชั้นวัสดุจากสูตรรุ่นเก่า", "Take layers from an older recipe")}</div>
                <ParentSkuPicker value={parent} onChange={setParent} disableCreate placeholder={t("ค้นรุ่นที่เคยทำ…", "Find a past model…")} />
                {parent && boms === null && <p className="text-xs text-slate-500">{t("กำลังโหลดสูตร…", "Loading recipes…")}</p>}
                {boms?.length === 0 && <p className="text-xs text-amber-700">{t("รุ่นนี้ยังไม่มีสูตร BOM", "This model has no recipe yet")}</p>}
                {!!boms?.length && <select value={bomId} onChange={(e) => setBomId(e.target.value)} className={input} aria-label={t("สูตร", "Recipe")}>{boms.map((b) => <option key={b.id} value={b.id}>{b.product_sku ?? b.bom_code}{b.version ? ` · v${b.version}` : ""}</option>)}</select>}
                {found && (found.length ? <><div className="flex flex-wrap gap-1.5">{found.map((f) => { const has = mats.some((m) => m.sku === f.sku); return <button key={f.sku} type="button" disabled={has || !!adding} onClick={() => void addFound([f])} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-left text-xs hover:bg-slate-50 disabled:opacity-50">{has ? "✓ " : "+ "}{f.name || f.sku} <span className="text-slate-400">{t(`${f.n} ชิ้นตัด`, `${f.n} cuts`)}</span></button>; })}</div>
                  <button type="button" className={btn} disabled={!!adding} onClick={() => void addFound(found.filter((f) => !mats.some((m) => m.sku === f.sku)))}>{adding ? t("กำลังเพิ่ม…", "Adding…") : t("เอาทั้งชุด", "Take the whole set")}</button></>
                  : <p className="text-xs text-amber-700">{t("สูตรนี้ไม่มีบรรทัดที่เป็นชิ้นตัด", "This recipe has no cut lines")}</p>)}
                <div className="border-t border-slate-100 pt-2"><ComponentPicker sku="" name="" placeholder={t("+ หรือค้นผ้า / ตัวเสริม / ซับในเอง", "+ or find fabric / reinforcement / lining")} onPick={(c) => addMat(toMat(c))} /></div>
              </div>
              {!mats.length ? <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-slate-500">{t("ยังไม่มีชั้นวัสดุ — ข้ามได้ แล้วไปเลือกวัสดุทีหลัง", "No layers yet — you can skip this and choose materials later")}</p> : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white"><table className="w-full text-xs"><thead><tr className="border-b border-slate-100 text-slate-500"><th className="p-2 text-left font-medium">{t("ชิ้น", "Piece")}</th>{mats.map((m) => <th key={m.sku} className="min-w-[96px] p-2 text-center font-medium align-top"><div className="line-clamp-2 text-slate-700" title={`${m.sku} ${m.name}`}>{m.name}</div><button type="button" className="text-indigo-600 underline" onClick={() => allLayer(m.sku)}>{t("ทุกชิ้น", "All")}</button> <button type="button" className="text-rose-600" aria-label={t("เอาชั้นนี้ออก", "Remove layer")} onClick={() => dropMat(m)}><Icon name="trash" /></button></th>)}</tr></thead>
                  <tbody>{on.map((p) => <tr key={p.key} className="border-b border-slate-50"><td className="p-2"><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: colorOf[p.key] }} />{rows[p.key].name}</td>{mats.map((m) => <td key={m.sku} className="p-2 text-center"><input type="checkbox" className="h-4 w-4" checked={rows[p.key].layers.includes(m.sku)} onChange={() => toggleLayer(p.key, m.sku)} aria-label={`${rows[p.key].name} · ${m.name}`} /></td>)}</tr>)}</tbody></table></div>)}
            </div>}

            {tab === "trims" && <div className="space-y-3 text-sm">
              {model.trims.length > 0 && <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3"><div className="font-medium text-slate-700">{t("อะไหล่ที่เจอในไฟล์ — เลือกตัวจริงในคลัง", "Trims found in the file — match to real parts")}</div>
                {model.trims.map((x) => <div key={x.name} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]"><span className="truncate text-xs"><b>{x.name}</b> ×{x.count}{x.len ? t(` · ยาว ${num(x.len)} ซม.`, ` · ${num(x.len)} cm long`) : ""}</span>{used[x.name] ? <span className="text-xs text-emerald-700"><Icon name="circle-check" /> {trims.find((y) => y.key === used[x.name])?.name}</span> : <ComponentPicker sku="" name="" placeholder={t("เลือกอะไหล่จริง…", "Pick the real part…")} onPick={(c) => { const k = addTrim(c, trimQty(c.uom_name, x.count, x.len)); setUsed((u) => ({ ...u, [x.name]: k })); }} />}</div>)}</div>}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-center gap-2"><span className="font-medium text-slate-700">{t("อะไหล่ของใบนี้", "Trims on this bag")}</span><button type="button" className={`${btn} ml-auto`} onClick={() => setCart(true)}><Icon name="plus" /> {t("เลือกอะไหล่", "Pick trims")}</button><button type="button" className={btn} disabled={!pins.length} onClick={undoPin}><Icon name="arrow-back-up" /> {t("ถอนจุดล่าสุด", "Undo last spot")}</button></div>
                {!trims.length && <p className="py-3 text-center text-xs text-slate-500">{t("ยังไม่มีอะไหล่ — เลือกก่อน แล้วกด “วางบนภาพ”", "No trims yet — pick some, then press “Place”")}</p>}
                {trims.map((x) => <div key={x.key} className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2"><span className="h-3 w-3 shrink-0 rounded-full" style={{ background: x.color }} /><span className="min-w-0 flex-1 truncate text-xs" title={x.name}><b>{x.sku}</b> {x.name}</span><input type="number" min={0} step="any" value={x.qty} onChange={(e) => setTrims((l) => l.map((y) => (y.key === x.key ? { ...y, qty: Math.max(0, Number(e.target.value) || 0) } : y)))} className={`${input} !w-20`} aria-label={t("จำนวนต่อใบ", "Qty per bag")} /><span className="w-10 text-xs text-slate-500">{x.uom ?? ""}</span><button type="button" onClick={() => setArm(arm === x.key ? null : x.key)} className={arm === x.key ? btnMain : btn}>{pins.filter((y) => y.trim === x.key).length > 0 && <span className="text-[11px]">{pins.filter((y) => y.trim === x.key).length}×</span>}{arm === x.key ? t("กำลังวาง…", "Placing…") : t("วางบนภาพ", "Place")}</button><button type="button" className={`${btn} text-rose-600`} aria-label={t("ลบ", "Delete")} onClick={() => dropTrim(x)}><Icon name="trash" /></button></div>)}
                {arm && <p className="rounded-lg bg-indigo-50 p-2 text-xs text-indigo-800">{t("แตะบนภาพ 3D ตรงที่จะติด — 1 แตะ = 1 จุด (วางเกินจำนวนที่ใส่ไว้ จำนวนจะเพิ่มให้เอง)", "Tap the 3D model where it goes — one tap = one spot (quantity grows if you place more)")}</p>}
              </div>
            </div>}

            {tab === "steps" && <div className="space-y-2 text-sm">
              <div className="flex flex-wrap items-center gap-2"><p className="min-w-0 flex-1 text-xs text-slate-500">{t("ระบบเดาจากขอบที่ติดกันใน 3D — ปรับลำดับให้ตรงกับที่ช่างเย็บจริง", "Guessed from edges that touch in 3D — reorder to match real sewing")}</p>{steps && <button type="button" className={btn} onClick={() => { const b = steps; setSteps(null); toast.undo(t("กลับไปลำดับที่ระบบเดา", "Back to the suggested order"), () => setSteps(b)); }}>{t("ลำดับเดิม", "Reset")}</button>}<button type="button" className={btnMain} disabled={!list.length} onClick={() => void saveSheet()}><Icon name="download" /> {t("บันทึกเป็นรูปส่งช่าง", "Save image")}</button></div>
              {first.length > 0 && list.length > 0 && <p className="text-xs text-slate-600">{t(`เริ่มจาก: ${uniq(first)}`, `Start with: ${uniq(first)}`)}</p>}
              {!list.length && <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-slate-500">{t("มีชิ้นเดียว ไม่มีลำดับเย็บ", "Only one piece — nothing to sew")}</p>}
              {list.map((s, i) => <div key={s.id} onClick={() => setStepAt(i)} className={`cursor-pointer rounded-xl border bg-white p-2 ${stepAt === i ? "border-amber-400 ring-1 ring-amber-200" : "border-slate-200"}`}><div className="flex items-start gap-2"><b className="mt-0.5 w-6 shrink-0 text-center">{i + 1}</b><div className="min-w-0 flex-1">{stepText(s)}{s.len > 0 && <span className="text-xs text-slate-500"> · ~{num(s.len, 0)} {t("ซม.", "cm")}</span>}</div>
                {([[-1, "chevron-up", t("เลื่อนขึ้น", "Move up")], [1, "chevron-down", t("เลื่อนลง", "Move down")]] as const).map(([d, ic, l]) => <button key={d} type="button" aria-label={l} title={l} disabled={i + d < 0 || i + d >= list.length} className="rounded p-1 hover:bg-slate-100 disabled:opacity-30" onClick={(e) => { e.stopPropagation(); moveStep(i, d); }}><Icon name={ic} /></button>)}
                <button type="button" aria-label={t("ลบขั้น", "Delete step")} className="rounded p-1 text-rose-600 hover:bg-rose-50" onClick={(e) => { e.stopPropagation(); dropStep(i); }}><Icon name="trash" /></button></div>
                {stepAt === i && <input value={notes[s.id] ?? ""} onClick={(e) => e.stopPropagation()} onChange={(e) => setNotes((x) => ({ ...x, [s.id]: e.target.value.slice(0, 90) }))} placeholder={t("โน้ตถึงช่าง เช่น กุ๊นขอบก่อนเย็บ", "Note, e.g. bind the edge first")} className={`${input} mt-2`} />}</div>)}
            </div>}

            {tab === "compare" && <div className="space-y-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><p className="min-w-0 flex-1 text-xs text-slate-500">{t("ใส่ไฟล์แบบจริงของช่าง (.dxf) เพื่อดูว่าที่แกะได้ต่างกันกี่เปอร์เซ็นต์", "Add the pattern maker's .dxf to see how far off the pieces are")}</p><input ref={refInput} type="file" hidden accept=".dxf" onChange={(e) => { void loadRef(e.target.files?.[0] ?? null); e.target.value = ""; }} /><button type="button" className={btn} onClick={() => refInput.current?.click()}><Icon name="upload" /> {refs ? t("เปลี่ยนไฟล์", "Change file") : t("เลือกไฟล์ .dxf", "Choose .dxf")}</button>{refs && <button type="button" className={`${btn} text-rose-600`} aria-label={t("เอาไฟล์ออก", "Remove file")} onClick={() => setRefs(null)}><Icon name="trash" /></button>}</div>
              {refs && cmp && <>
                <div className="rounded-lg bg-slate-50 p-2 text-xs text-slate-700"><b>{refs.name}</b> · {cmp.mid == null ? t("ไม่มีชิ้นไหนขนาดใกล้กันเลย — อาจเป็นคนละแบบ", "No pieces are close in size — probably a different pattern") : t(`จับคู่ได้ ${cmp.rows.filter((r) => r.ref).length}/${cmp.rows.length} แบบ · ต่างกลาง ๆ ${num(cmp.mid)}%`, `Matched ${cmp.rows.filter((r) => r.ref).length}/${cmp.rows.length} · typical difference ${num(cmp.mid)}%`)}{cmp.scale !== 1 && cmp.mid != null && <div className="mt-1 text-amber-700">{t(`ไฟล์ช่างใช้คนละสเกล ระบบคูณ ${cmp.scale} ให้ก่อนเทียบ — เช็กขนาดจริง 1 ชิ้นด้วยไม้บรรทัด`, `The .dxf uses another scale, so it was multiplied by ${cmp.scale} — check one real size with a ruler`)}</div>}</div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white"><table className="w-full text-xs"><thead><tr className="border-b border-slate-100 text-left text-slate-500"><th className="p-2 font-medium">{t("ชิ้นที่แกะได้", "Our piece")}</th><th className="p-2 font-medium">{t("ชิ้นของช่าง", "Pattern maker's")}</th><th className="p-2 text-right font-medium">{t("กว้าง", "W")}</th><th className="p-2 text-right font-medium">{t("สูง", "H")}</th><th className="p-2 text-right font-medium">{t("พื้นที่", "Area")}</th></tr></thead><tbody>
                  {cmp.rows.map((r) => { const p = pieces.find((x) => x.key === r.key)!, c = rows[r.key].count, pc = (v: number) => <span className={Math.abs(v) > 3 ? "font-semibold text-rose-600" : Math.abs(v) > 1 ? "text-amber-700" : "text-emerald-700"}>{v > 0 ? "+" : ""}{num(v)}%</span>; return <tr key={r.key} className="border-b border-slate-50"><td className="p-2">{rows[r.key].name} <span className="text-slate-400">{num(p.w)}×{num(p.h)} ×{c}</span></td>{r.ref ? <><td className="p-2">{r.ref} <span className="text-slate-400">{num(r.w)}×{num(r.h)}</span>{r.refCount !== c && <span className="ml-1 text-amber-700">{t(`จำนวนต่าง: ช่าง ${r.refCount}`, `count differs: ${r.refCount}`)}</span>}</td><td className="p-2 text-right">{pc(r.dW)}</td><td className="p-2 text-right">{pc(r.dH)}</td><td className="p-2 text-right">{pc(r.dArea)}</td></> : <td colSpan={4} className="p-2 text-slate-500">{t("ไม่พบชิ้นที่ขนาดใกล้กัน", "No similar piece")}</td>}</tr>; })}</tbody></table></div>
                {cmp.missing.length > 0 && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{t("มีในแบบช่าง แต่ไม่พบในโมเดล (เช่น ซับใน/ช่องใส่ของ): ", "In the pattern but not in the model (e.g. lining, pockets): ")}{cmp.missing.map((m) => `${m.name} ${num(m.w)}×${num(m.h)}`).join(" · ")}</p>}
              </>}
            </div>}
          </div>
        </div>
      )}
      {cart && <PartsCartModal open skuOnly items={[]} onClose={() => setCart(false)} onItemsChanged={() => {}} confirmLabel={t("ใส่ในกระเป๋าใบนี้", "Add to this bag")} onConfirm={(_c, sku) => { const l = [...trims]; for (const { c, qty } of sku) { const o = l.find((y) => y.sku === c.code); if (o) l[l.indexOf(o)] = { ...o, qty: o.qty + qty }; else l.push({ key: pbId("t"), sku: c.code, name: c.name, uom: c.uom_name, qty, color: PIN_COLORS[l.length % PIN_COLORS.length] }); } setTrims(l); setCart(false); }} />}
    </ERPModal>
  );
}
