"use client";

/**
 * ✨ ร่างสูตรด้วย AI — เปิดจากป๊อปขอแก้สูตร (BomChangeRequestEditor) · สเปก BOM §3 + §4 · เจ้าของเลือก 2026-12-07 (ข้อ 1–6)
 *
 *   <BomAiDraftModal open lines={editorLines} toEditorLine={fn} onApply={(lines, meta, sendNow) => …} />
 *
 *   2 ทาง: พิมพ์สั่ง (ภาษาคน) · ถ่ายรูปโน้ตช่าง (AI อ่านชื่อ จำนวน หน่วย + ความมั่นใจ)
 *   → POST /api/bom/ai-draft → ตัวเลือกวัตถุดิบจากคลังจริง (ห้ามเดารหัส · ไม่มีตัวที่ใช่ = เก็บเป็น "พิมพ์ชื่อเอง")
 *   → คนเลือก/ยืนยัน (ความมั่นใจต่ำ · อ่านไม่ชัด · ไม่มีรูปวัตถุดิบ · หน่วยไม่ตรง = ต้องติ๊กยืนยัน)
 *   → เทียบกับสูตรเดิม → "ส่งเข้าคิวรออนุมัติ" หรือ "เปิดในตัวแก้สูตรเต็ม"
 *   ⚠️ ไฟล์นี้ไม่บันทึกสูตรเอง — ส่งผลกลับให้ป๊อปขอแก้สูตรเป็นคนส่งคำขอ (bom_change_requests) · บันทึกเฉพาะคำเรียกช่าง (รออนุมัติ)
 * ของกลางที่ใช้: ERPModal · useToast · apiFetch · ComponentPicker · CameraButton · toChatJpeg · r2ImageUrl · emptyLine
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { ERPModal } from "@/components/modal";
import { ComponentPicker } from "@/components/material-picker";
import { CameraButton } from "@/components/photo-capture";
import { toChatJpeg } from "@/lib/image-resize";
import { r2ImageUrl } from "@/lib/r2-image";
import { emptyLine, type EditorLine } from "@/app/master/bom/line-editor";
import { confirmReasons, needsConfirm, type DraftOp, type DraftParse } from "@/lib/bom-ai-draft";
import type { DraftCandidate } from "@/lib/bom-ai-draft-server";
import type { BomComponent } from "@/app/api/bom/components/route";
import type { BomAliasRow } from "@/app/api/bom/aliases/route";

/** ข้อมูล AI ที่ติดไปกับแต่ละบรรทัดในคำขอ (คีย์ = EditorLine.key) — ตัวบันทึกสูตรตัดทิ้งเอง ไม่ลงสูตรจริง */
export type AiLineMeta = { ai_source: "chat" | "note"; ai_raw: string; ai_confidence: number; ai_confirmed?: boolean };
export type AiApplyMeta = { source: "chat" | "note"; byKey: Record<string, AiLineMeta>; evidence: File | null; summary: string; baseFrom: string | null };

type Pick = { kind: "sku"; c: DraftCandidate | BomComponent } | { kind: "free" } | null;
type OpState = DraftOp & {
  id: number; cands: DraftCandidate[]; pick: Pick; confirmed: boolean; skip: boolean;
  targetKey: string | null; alias: boolean; aliasText: string;
};
type ApiData = { parse: DraftParse; candidates: DraftCandidate[][]; base: { bom_code: string; version: string | null; product_sku: string; lines: Record<string, unknown>[] } | null; can_cost: boolean };

const n2 = (v: number) => Math.round(v * 10000) / 10000;
const ACTION: Record<DraftOp["action"], [string, string]> = {
  add: ["เพิ่ม", "bg-emerald-100 text-emerald-700"], change: ["แก้", "bg-amber-100 text-amber-700"], remove: ["ลบ", "bg-rose-100 text-rose-700"],
};
const confCls = (c: number) => (c >= 0.85 ? "bg-emerald-50 text-emerald-700" : c >= 0.7 ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700");
const lineLabel = (l: EditorLine) => `${l.component_sku || "พิมพ์เอง"} · ${l.component_name || "—"} · ${n2(l.qty)} ${l.uom}`;

/** หน่วยในคำสั่ง/โน้ต ไม่ตรงกับหน่วยของวัตถุดิบที่เลือก (ไม่แปลงหน่วยให้ — ให้คนตัดสิน) */
const uomMismatch = (op: OpState) => op.pick?.kind === "sku" && !!op.uom && !!op.pick.c.uom_name && op.uom.replace(/\s|\./g, "") !== op.pick.c.uom_name.replace(/\s|\./g, "");

export function BomAiDraftModal({ open, onClose, productSku, lines, toEditorLine, onApply }: {
  open: boolean; onClose: () => void; productSku: string;
  lines: EditorLine[];
  toEditorLine: (raw: Record<string, unknown>) => EditorLine;
  onApply: (next: EditorLine[], meta: AiApplyMeta, sendNow: boolean) => void | Promise<void>;
}) {
  const toast = useToast();
  const [mode, setMode] = useState<"chat" | "note">("chat");
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<ApiData | null>(null);
  const [ops, setOps] = useState<OpState[]>([]);
  const [useBase, setUseBase] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [aliasOpen, setAliasOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setData(null); setOps([]); setErr(null); setText(""); setUseBase(true);
    setPhoto((p) => { if (p) URL.revokeObjectURL(p.url); return null; });
  }, [open]);

  /** สูตรตั้งต้นที่ข้อต่าง ๆ จะแก้ต่อ — สูตรที่เปิดอยู่ หรือ สูตรฐานที่ขอ ("เอาสูตร X มาเป็นฐาน") */
  const baseLines = useMemo(() => (data?.base && useBase ? data.base.lines.map(toEditorLine) : null), [data, useBase, toEditorLine]);
  const working = baseLines ?? lines;

  // ข้อแก้/ลบ ชี้ลำดับในสูตรที่เปิดอยู่ → ถ้าสลับไปใช้สูตรฐาน ให้จับบรรทัดรหัสเดียวกันแทน
  const targetFor = (idx: number | null): string | null => {
    if (idx == null) return null;
    const cur = lines[idx];
    if (!cur) return null;
    if (!baseLines) return cur.key;
    return baseLines.find((b) => cur.component_sku && b.component_sku === cur.component_sku)?.key ?? null;
  };
  useEffect(() => {
    setOps((s) => s.map((o) => ({ ...o, targetKey: o.action === "add" ? null : targetFor(o.target_index) })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseLines]);

  const run = async () => {
    setErr(null);
    let image: string | null = null;
    if (mode === "chat" && !text.trim()) { setErr("พิมพ์สิ่งที่อยากให้ทำกับสูตรก่อน"); return; }
    if (mode === "note") {
      if (!photo) { setErr("ถ่ายรูปหรือเลือกรูปโน้ตก่อน"); return; }
      image = await new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => rej(new Error("อ่านรูปไม่ได้")); fr.readAsDataURL(photo.file); }).catch(() => null);
      if (!image) { setErr("อ่านรูปไม่ได้ ลองรูปอื่น"); return; }
    }
    setBusy(true);
    try {
      const res = await apiFetch("/api/bom/ai-draft", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, text, image, lines: lines.map((l) => ({ component_sku: l.component_sku, component_name: l.component_name, qty: l.qty, uom: l.uom })) }),
      });
      const j = await res.json();
      if (!res.ok || j?.error) throw new Error(j?.error || "AI ทำงานไม่สำเร็จ");
      const d = j.data as ApiData;
      setData(d);
      setOps(d.parse.ops.map((o, i) => {
        const cands = d.candidates[i] ?? [];
        // ตัวแรกเลือกให้ก่อน เฉพาะตอนมาจากคำเรียกที่อนุมัติ หรือมีตัวเลือกเดียว — ที่เหลือให้คนเลือกเอง (ชื่อกำกวม)
        const auto = cands[0] && (cands[0].via_alias || cands.length === 1) ? cands[0] : null;
        return {
          ...o, id: i, cands, pick: auto ? { kind: "sku", c: auto } : null, confirmed: false, skip: false,
          targetKey: o.action === "add" ? null : null, alias: false, aliasText: o.name || o.raw,
        };
      }));
      setUseBase(true);
    } catch (e) { setErr(e instanceof Error ? e.message : "AI ทำงานไม่สำเร็จ"); }
    finally { setBusy(false); }
  };
  // ตั้ง targetKey หลังได้ผล (ต้องรู้ baseLines ก่อน)
  useEffect(() => {
    if (!data) return;
    setOps((s) => s.map((o) => ({ ...o, targetKey: o.action === "add" ? null : (o.targetKey ?? targetFor(o.target_index)) })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const pickPhoto = async (f: File) => {
    const small = (await toChatJpeg(f, 1600, 0.85)) ?? f;
    if (small.size > 1_500_000) { toast.error("รูปใหญ่เกินไป ลองรูปที่เล็กลง"); return; }
    setPhoto((p) => { if (p) URL.revokeObjectURL(p.url); return { file: small, url: URL.createObjectURL(small) }; });
    setData(null); setOps([]); setErr(null);
  };

  const patch = (id: number, p: Partial<OpState>) => setOps((s) => s.map((o) => (o.id === id ? { ...o, ...p } : o)));
  const pickedImage = (o: OpState) => (o.pick?.kind === "sku" ? { image_key: o.pick.c.image_key } : null);
  const mustConfirm = (o: OpState) => needsConfirm(o, pickedImage(o)) || uomMismatch(o);
  const reasons = (o: OpState) => [...confirmReasons(o, pickedImage(o)), ...(uomMismatch(o) && o.pick?.kind === "sku" ? [`หน่วย "${o.uom}" ≠ หน่วยวัตถุดิบ "${o.pick.c.uom_name}"`] : [])];

  /** ปัญหาที่ยังค้าง (ต้องแก้ก่อนส่ง) ต่อข้อ */
  const problem = (o: OpState): string | null => {
    if (o.skip) return null;
    if ((o.action === "change" || o.action === "remove") && !o.targetKey) return "เลือกบรรทัดเดิมที่จะ" + (o.action === "remove" ? "ลบ" : "แก้");
    const needsMat = o.action === "add" || (o.action === "change" && (o.name || o.keywords.length));
    if (needsMat && !o.pick) return "เลือกวัตถุดิบ (หรือ \"ไม่มีตัวที่ใช่\")";
    if (o.action === "add" && !(Number(o.qty) > 0)) return "ใส่จำนวน";
    if (o.action === "add" && !o.uom && !(o.pick?.kind === "sku" && o.pick.c.uom_name)) return "ใส่หน่วย";
    if (mustConfirm(o) && !o.confirmed) return "ติ๊กยืนยันว่าตรงกับโน้ต/คำสั่ง";
    return null;
  };
  const left = ops.filter((o) => problem(o)).length;

  /** ประกอบสูตรที่เสนอ + ข้อมูล AI รายบรรทัด */
  const build = (): { next: EditorLine[]; byKey: Record<string, AiLineMeta> } => {
    let next = working.map((l) => ({ ...l }));
    const byKey: Record<string, AiLineMeta> = {};
    const src = mode;
    for (const o of ops) {
      if (o.skip) continue;
      const meta: AiLineMeta = { ai_source: src, ai_raw: o.raw, ai_confidence: o.confidence, ...(mustConfirm(o) ? { ai_confirmed: o.confirmed } : {}) };
      const mat = (l: EditorLine): EditorLine => {
        if (o.pick?.kind === "sku") {
          const c = o.pick.c;
          return { ...l, component_id: c.id, component_sku: c.code, component_name: c.name, image_key: c.image_key, material_group_id: c.material_group_id,
            material_type: c.material_type ?? "", uom: o.uom || c.uom_name || l.uom, uom_id: !o.uom || o.uom === c.uom_name ? c.uom_id : null,
            waste_percent: l.component_sku ? l.waste_percent : (c.loss_percent ?? 0), face_width_cm: c.fabric_width_cm ?? l.face_width_cm, free_text: false };
        }
        if (o.pick?.kind === "free") return { ...l, component_id: null, component_sku: "", component_name: o.aliasText || o.name || o.raw, image_key: null, free_text: true };
        return l;
      };
      if (o.action === "remove") { next = next.filter((l) => l.key !== o.targetKey); continue; }
      if (o.action === "change") {
        next = next.map((l) => {
          if (l.key !== o.targetKey) return l;
          let u = mat(l);
          if (o.qty != null) u = { ...u, qty: Number(o.qty) };
          if (o.uom && o.pick?.kind !== "sku") u = { ...u, uom: o.uom };
          byKey[u.key] = meta;
          return u;
        });
        continue;
      }
      const nl = mat({ ...emptyLine(), qty: Number(o.qty) || 0, uom: o.uom || "" });
      byKey[nl.key] = meta;
      next.push(nl);
    }
    return { next, byKey };
  };

  /** เทียบกับสูตรที่เปิดอยู่ (จับคู่ด้วยรหัส/ชื่อ) */
  const diff = useMemo(() => {
    if (!data) return [];
    const { next } = build();
    const id = (l: EditorLine) => (l.component_sku || `✏️${l.component_name}`).toLowerCase();
    const before = new Map<string, EditorLine[]>();
    lines.forEach((l) => before.set(id(l), [...(before.get(id(l)) ?? []), l]));
    const out: { kind: "add" | "edit" | "del"; l: EditorLine; from?: EditorLine }[] = [];
    for (const l of next) {
      const arr = before.get(id(l));
      const prev = arr?.shift();
      if (!prev) out.push({ kind: "add", l });
      else if (n2(prev.qty) !== n2(l.qty) || prev.uom !== l.uom) out.push({ kind: "edit", l, from: prev });
    }
    for (const arr of before.values()) for (const l of arr) out.push({ kind: "del", l });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, ops, working, lines]);

  const apply = async (sendNow: boolean) => {
    if (left > 0) { toast.error(`ยังมี ${left} ข้อที่ต้องจัดการก่อน`); return; }
    if (!ops.some((o) => !o.skip) && !baseLines) { toast.error("ไม่มีข้อที่จะเปลี่ยน"); return; }
    setApplying(true);
    try {
      // จำคำเรียกช่าง (ข้อ 2) — พนักงาน = รออนุมัติ · หัวหน้า = อนุมัติทันที · พลาดไม่บล็อกงานหลัก
      const al = ops.filter((o) => !o.skip && o.alias && o.pick?.kind === "sku" && o.aliasText.trim());
      let aliasFail = 0;
      for (const o of al) {
        if (o.pick?.kind !== "sku") continue;
        const r = await apiFetch("/api/bom/aliases", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: o.aliasText.trim(), sku_id: o.pick.c.id }) }).then((x) => x.json()).catch(() => ({ error: "x" }));
        if (r?.error) aliasFail++;
      }
      if (aliasFail) toast.warning(`จำคำเรียกไม่สำเร็จ ${aliasFail} คำ (อาจมีคนจับคู่คำนี้ไว้แล้ว)`);
      const { next, byKey } = build();
      await onApply(next, {
        source: mode, byKey, evidence: mode === "note" ? photo?.file ?? null : null,
        summary: data?.parse.summary ?? "", baseFrom: baseLines && data?.base ? `${data.base.product_sku} (${data.base.bom_code})` : null,
      }, sendNow);
    } finally { setApplying(false); }
  };

  const canCost = !!data?.can_cost;

  return (
    <>
      <ERPModal open={open} onClose={() => { if (!applying) onClose(); }} size="xl" storageKey="bom-ai-draft"
        hasUnsavedChanges={!!data}
        title={`✨ ร่างสูตรด้วย AI · ${productSku}`}
        description="AI ช่วยเข้าใจคำสั่ง/อ่านโน้ต แล้วระบบค้นวัตถุดิบในคลังให้เลือก — ไม่เดารหัส ไม่สร้างวัตถุดิบใหม่ · ผลเป็นร่าง ต้องรออนุมัติก่อนเข้าสูตรจริง"
        footer={<>
          <button onClick={() => setAliasOpen(true)} className="h-9 px-3 text-sm border border-slate-200 rounded-lg mr-auto">📖 คำเรียกช่าง</button>
          <button onClick={() => void apply(false)} disabled={!data || applying} className="h-9 px-4 text-sm border border-slate-200 rounded-lg disabled:opacity-40">เปิดในตัวแก้สูตรเต็ม</button>
          <button onClick={() => void apply(true)} disabled={!data || applying}
            className="h-9 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-40">
            {applying ? "กำลังส่ง…" : left > 0 ? `เหลือ ${left} ข้อที่ต้องจัดการ` : "ส่งเข้าคิวรออนุมัติ"}
          </button>
        </>}>
        <div className="space-y-3">
          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
            {(["chat", "note"] as const).map((m) => (
              <button key={m} onClick={() => { setMode(m); setData(null); setOps([]); setErr(null); }}
                className={`h-8 px-3 text-[13px] ${m === "note" ? "border-l border-slate-200" : ""} ${mode === m ? "bg-indigo-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>
                {m === "chat" ? "💬 พิมพ์สั่ง" : "📷 ถ่ายรูปโน้ต"}
              </button>
            ))}
          </div>

          {mode === "chat" ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <textarea value={text} onChange={(e) => { setText(e.target.value); setErr(null); }} rows={2}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void run(); }}
                placeholder="เช่น เอาสูตร CTL110-01 มาเป็นฐาน เปลี่ยนซิปเป็น 30 ซม. เพิ่มหนังครีม 0.12 ตร.ม. เอากุ้นออก"
                className="flex-1 px-2.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              <button onClick={() => void run()} disabled={busy} className="h-10 sm:h-auto px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg disabled:opacity-50">
                {busy ? "กำลังร่าง…" : "✨ ร่าง"}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <CameraButton onFiles={(fs) => { if (fs[0]) void pickPhoto(fs[0]); }} multiple={false} disabled={busy} label="ถ่ายรูปโน้ต"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 text-sm font-medium text-blue-700 disabled:opacity-50" />
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 text-sm font-medium text-blue-700 hover:bg-blue-50">
                🖼 เลือกรูป
                <input type="file" accept="image/*" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickPhoto(f); e.target.value = ""; }} />
              </label>
              <button onClick={() => void run()} disabled={busy || !photo} className="h-9 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg disabled:opacity-40">
                {busy ? "AI กำลังอ่าน…" : "✨ อ่านโน้ต"}
              </button>
              <span className="text-[11px] text-slate-400">รูปจะแนบกับคำขอเป็นหลักฐาน</span>
            </div>
          )}
          {err && <div className="text-[12px] text-rose-600">{err}</div>}

          {data && (
            <div className={mode === "note" && photo ? "grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : ""}>
              {mode === "note" && photo && (
                <div className="md:sticky md:top-0 self-start">
                  <div className="text-[11px] text-slate-500 mb-1">รูปต้นฉบับ (แตะเพื่อขยาย)</div>
                  <a href={photo.url} target="_blank" rel="noreferrer"><img src={photo.url} alt="โน้ตช่าง" className="w-full max-h-[420px] object-contain rounded-lg border border-slate-200 bg-slate-50" /></a>
                </div>
              )}
              <div className="space-y-2 min-w-0">
                {data.parse.summary && <div className="text-[12px] text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5">AI เข้าใจว่า: {data.parse.summary}</div>}
                {data.parse.notes.map((n, i) => <div key={i} className="text-[12px] text-amber-700">⚠️ {n}</div>)}
                {data.base && (
                  <label className="flex items-start gap-2 text-[12px] bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1.5">
                    <input type="checkbox" checked={useBase} onChange={(e) => setUseBase(e.target.checked)} className="mt-0.5" />
                    <span>ใช้สูตรของ <b>{data.base.product_sku}</b> ({data.base.bom_code} · {data.base.version ?? "—"} · {data.base.lines.length} รายการ) เป็นฐาน
                      <span className="text-slate-500"> — แทนรายการที่เปิดอยู่ทั้งหมด แล้วแก้ต่อตามข้อด้านล่าง</span></span>
                  </label>
                )}

                {ops.map((o) => {
                  const pb = problem(o);
                  const conf = mustConfirm(o);
                  return (
                    <div key={o.id} className={`border rounded-lg p-2 space-y-1.5 ${o.skip ? "opacity-50 border-slate-200" : pb ? "border-amber-300" : "border-slate-200"}`}>
                      <div className="flex items-center gap-1.5 flex-wrap text-[12px]">
                        <span className={`px-1.5 py-0.5 rounded text-[11px] ${ACTION[o.action][1]}`}>{ACTION[o.action][0]}</span>
                        <span className="text-slate-700 min-w-0 break-words">“{o.raw}”</span>
                        {mode === "note" && <span className={`px-1.5 py-0.5 rounded text-[11px] ${confCls(o.confidence)}`}>มั่นใจ {Math.round(o.confidence * 100)}%</span>}
                        <label className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-500"><input type="checkbox" checked={o.skip} onChange={(e) => patch(o.id, { skip: e.target.checked })} /> ข้ามข้อนี้</label>
                      </div>

                      {!o.skip && (o.action === "change" || o.action === "remove") && (
                        <select value={o.targetKey ?? ""} onChange={(e) => patch(o.id, { targetKey: e.target.value || null })}
                          className={`w-full h-8 px-2 text-[12px] border rounded-lg bg-white ${o.targetKey ? "border-slate-200" : "border-rose-300"}`}>
                          <option value="">— เลือกบรรทัดเดิมที่จะ{o.action === "remove" ? "ลบ" : "แก้"} —</option>
                          {working.map((l) => <option key={l.key} value={l.key}>{lineLabel(l)}</option>)}
                        </select>
                      )}

                      {!o.skip && o.action !== "remove" && (o.action === "add" || o.name || o.keywords.length > 0) && (
                        <>
                          <div className="grid gap-1.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                            {o.cands.map((c) => {
                              const sel = o.pick?.kind === "sku" && o.pick.c.id === c.id;
                              const img = r2ImageUrl(c.image_key, 96);
                              return (
                                <button key={c.id} type="button" onClick={() => patch(o.id, { pick: { kind: "sku", c }, confirmed: false })}
                                  className={`flex items-center gap-2 text-left rounded-lg border px-2 py-1.5 text-[12px] ${sel ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-300" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                                  {img ? <img src={img} alt="" className="w-10 h-10 rounded object-cover shrink-0 bg-slate-100" /> : <span className="w-10 h-10 rounded bg-slate-100 shrink-0 flex items-center justify-center text-[10px] text-slate-400">ไม่มีรูป</span>}
                                  <span className="min-w-0">
                                    <span className="block font-mono text-[11px] text-slate-800 truncate">{c.code}</span>
                                    <span className="block text-slate-600 truncate">{c.name}</span>
                                    <span className="block text-[11px] text-slate-400 truncate">
                                      {[c.material_type, c.uom_name, c.fabric_width_cm ? `หน้ากว้าง ${c.fabric_width_cm}` : null,
                                        canCost && c.standard_price != null ? `฿${n2(c.standard_price)}` : null,
                                        canCost && c.stock != null ? `คงเหลือ ${n2(c.stock).toLocaleString("th-TH")}` : null].filter(Boolean).join(" · ")}
                                    </span>
                                    {c.via_alias && <span className="block text-[10px] text-violet-700">จากคำเรียกที่อนุมัติ “{c.via_alias}”</span>}
                                  </span>
                                </button>
                              );
                            })}
                            <button type="button" onClick={() => patch(o.id, { pick: { kind: "free" }, alias: false })}
                              className={`text-left rounded-lg border border-dashed px-2 py-1.5 text-[12px] ${o.pick?.kind === "free" ? "border-amber-500 bg-amber-50" : "border-slate-300 bg-white hover:bg-slate-50"}`}>
                              ✏️ ไม่มีตัวที่ใช่<span className="block text-[11px] text-slate-400">เก็บเป็นชื่อพิมพ์เอง — คนอนุมัติเป็นคนจับคู่ของจริง</span>
                            </button>
                          </div>
                          {o.cands.length === 0 && <div className="text-[11px] text-slate-500">ไม่พบในคลังจากคำค้น “{o.keywords.join(" ")}” — ค้นเองด้านล่าง หรือเก็บเป็นชื่อพิมพ์เอง</div>}
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] text-slate-500 shrink-0">ค้นเอง:</span>
                            <div className="min-w-[200px] flex-1">
                              <ComponentPicker sku={o.pick?.kind === "sku" ? o.pick.c.code : ""} name={o.pick?.kind === "sku" ? o.pick.c.name : ""}
                                placeholder="— ค้นวัตถุดิบในคลัง —" onPick={(c) => patch(o.id, { pick: { kind: "sku", c }, confirmed: false })} />
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap text-[12px]">
                            <label className="inline-flex items-center gap-1">จำนวน
                              <input type="number" step="any" min={0} value={o.qty ?? ""} onChange={(e) => patch(o.id, { qty: e.target.value === "" ? null : Number(e.target.value), unclear: o.unclear.filter((u) => u !== "qty") })}
                                className={`w-24 h-8 px-2 border rounded-lg ${o.unclear.includes("qty") ? "border-rose-300" : "border-slate-200"}`} />
                            </label>
                            <label className="inline-flex items-center gap-1">หน่วย
                              <input value={o.uom ?? ""} onChange={(e) => patch(o.id, { uom: e.target.value || null, unclear: o.unclear.filter((u) => u !== "uom") })}
                                placeholder={o.pick?.kind === "sku" ? o.pick.c.uom_name ?? "" : ""}
                                className={`w-24 h-8 px-2 border rounded-lg ${o.unclear.includes("uom") ? "border-rose-300" : "border-slate-200"}`} />
                            </label>
                          </div>
                          {o.pick?.kind === "sku" && (
                            <label className="flex items-center gap-1.5 text-[11px] text-slate-600 flex-wrap">
                              <input type="checkbox" checked={o.alias} onChange={(e) => patch(o.id, { alias: e.target.checked })} />
                              จำคำว่า
                              <input value={o.aliasText} onChange={(e) => patch(o.id, { aliasText: e.target.value })} className="h-6 px-1.5 w-32 border border-slate-200 rounded" />
                              = {o.pick.c.code} <span className="text-slate-400">(รอหัวหน้าอนุมัติก่อนใช้กับคนอื่น)</span>
                            </label>
                          )}
                        </>
                      )}

                      {!o.skip && conf && (
                        <label className="flex items-start gap-1.5 text-[12px] text-rose-700 bg-rose-50 rounded px-2 py-1">
                          <input type="checkbox" checked={o.confirmed} onChange={(e) => patch(o.id, { confirmed: e.target.checked })} className="mt-0.5" />
                          <span>ยืนยันว่าตรงกับ{mode === "note" ? "โน้ต" : "ที่ตั้งใจ"} <span className="text-rose-500">({reasons(o).join(" · ")})</span></span>
                        </label>
                      )}
                      {!o.skip && pb && <div className="text-[11px] text-amber-700">→ {pb}</div>}
                    </div>
                  );
                })}

                <div className="border-t border-slate-200 pt-2">
                  <div className="text-[12px] font-medium text-slate-700 mb-1">ก่อนส่ง — เทียบกับสูตรที่เปิดอยู่</div>
                  {diff.length === 0 ? <div className="text-[12px] text-slate-400">ยังไม่มีอะไรเปลี่ยน</div> : diff.slice(0, 40).map((x, i) => (
                    <div key={i} className="flex items-center gap-1.5 text-[12px] py-0.5 min-w-0">
                      <span className={`px-1 py-0.5 rounded text-[10px] shrink-0 ${x.kind === "add" ? "bg-emerald-100 text-emerald-700" : x.kind === "del" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>
                        {x.kind === "add" ? "เพิ่ม" : x.kind === "del" ? "ลบ" : "แก้"}
                      </span>
                      {!x.l.component_sku && <span className="px-1 py-0.5 rounded text-[10px] bg-amber-100 text-amber-700 shrink-0">พิมพ์เอง</span>}
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">{x.l.component_sku}</span>
                      <span className={`truncate ${x.kind === "del" ? "line-through text-slate-400" : "text-slate-700"}`}>{x.l.component_name}</span>
                      <span className="text-slate-500 tabular-nums shrink-0">{x.kind === "edit" && x.from ? <>{n2(x.from.qty)} → <b>{n2(x.l.qty)}</b></> : n2(x.l.qty)} {x.l.uom}</span>
                    </div>
                  ))}
                  {diff.length > 40 && <div className="text-[11px] text-slate-400">…อีก {diff.length - 40} รายการ</div>}
                </div>
              </div>
            </div>
          )}
        </div>
      </ERPModal>
      <BomAliasManager open={aliasOpen} onClose={() => setAliasOpen(false)} />
    </>
  );
}

/** 📖 คำเรียกช่าง — เสนอ/อนุมัติ/แก้/ลบ/กู้คืน (เจ้าของเลือกข้อ 2) · ใช้ตาราง free_text_names เดิมผ่าน /api/bom/aliases */
export function BomAliasManager({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const canEdit = usePermission("products.edit");
  const [tab, setTab] = useState<"pending" | "approved" | "deleted">("pending");
  const [rows, setRows] = useState<BomAliasRow[] | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string; sku_id: string; sku: string; sku_name: string } | null>(null);
  const [adding, setAdding] = useState<{ name: string; sku_id: string; sku: string; sku_name: string } | null>(null);

  const load = () => {
    setRows(null);
    apiFetch(`/api/bom/aliases?status=${tab}`).then((r) => r.json()).then((j) => setRows((j.data ?? []) as BomAliasRow[])).catch(() => setRows([]));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) load(); }, [open, tab]);

  const call = async (method: "PATCH" | "DELETE" | "POST", body: Record<string, unknown> | null, okMsg: string, undo?: () => void) => {
    const url = method === "DELETE" ? `/api/bom/aliases?id=${encodeURIComponent(String(body?.id ?? ""))}` : "/api/bom/aliases";
    const r = await apiFetch(url, { method, headers: { "Content-Type": "application/json" }, body: method === "DELETE" ? undefined : JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ error: "เชื่อมต่อไม่สำเร็จ" }));
    if (r?.error) { toast.error(r.error); return false; }
    if (undo) toast.action(okMsg, "ย้อนกลับ", undo); else toast.success(okMsg);
    load(); return true;
  };
  const restore = (id: string) => void call("PATCH", { id, action: "restore" }, "กู้คืนคำเรียกแล้ว");

  return (
    <ERPModal open={open} onClose={onClose} size="lg" storageKey="bom-alias-manager" title="📖 คำเรียกของช่าง"
      description="คำที่ช่างเรียกวัตถุดิบ เช่น “กุ้น” = รหัสในคลัง · คำที่อนุมัติแล้ว AI ร่างสูตรจะเลือกให้ก่อน · พนักงานเสนอได้ หัวหน้าอนุมัติ/แก้/ลบ"
      footer={<>
        <button onClick={() => setAdding({ name: "", sku_id: "", sku: "", sku_name: "" })} className="h-9 px-3 text-sm border border-indigo-200 text-indigo-700 rounded-lg mr-auto">＋ เพิ่มคำเรียก</button>
        <button onClick={onClose} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">ปิด</button>
      </>}>
      <div className="space-y-2">
        <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
          {([["pending", "รออนุมัติ"], ["approved", "อนุมัติแล้ว"], ["deleted", "ถังขยะ"]] as const).map(([k, l], i) => (
            <button key={k} onClick={() => setTab(k)} className={`h-8 px-3 text-[12px] ${i ? "border-l border-slate-200" : ""} ${tab === k ? "bg-indigo-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{l}</button>
          ))}
        </div>
        {(adding || editing) && (() => {
          const f = adding ?? editing!;
          const set = (p: Partial<typeof f>) => (adding ? setAdding({ ...adding, ...p }) : setEditing({ ...editing!, ...p }));
          return (
            <div className="border border-indigo-200 bg-indigo-50/50 rounded-lg p-2 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                <input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="คำที่ช่างเรียก เช่น กุ้น" className="h-8 px-2 w-40 border border-slate-200 rounded-lg" />
                <span>=</span>
                <div className="min-w-[220px] flex-1"><ComponentPicker sku={f.sku} name={f.sku_name} onPick={(c) => set({ sku_id: c.id, sku: c.code, sku_name: c.name })} /></div>
              </div>
              <div className="flex gap-2 justify-end">
                <button onClick={() => { setAdding(null); setEditing(null); }} className="h-8 px-3 text-[12px] border border-slate-200 rounded-lg bg-white">ยกเลิก</button>
                <button onClick={async () => {
                  if (!f.name.trim() || !f.sku_id) { toast.error("ใส่คำเรียกและเลือกวัตถุดิบ"); return; }
                  const ok = adding
                    ? await call("POST", { name: f.name, sku_id: f.sku_id }, canEdit ? "เพิ่มคำเรียกแล้ว (อนุมัติแล้ว)" : "เสนอคำเรียกแล้ว — รอหัวหน้าอนุมัติ")
                    : await call("PATCH", { id: editing!.id, action: "edit", name: f.name, sku_id: f.sku_id }, "แก้คำเรียกแล้ว");
                  if (ok) { setAdding(null); setEditing(null); }
                }} className="h-8 px-3 text-[12px] bg-indigo-600 text-white rounded-lg">บันทึก</button>
              </div>
            </div>
          );
        })()}
        {rows === null ? <div className="py-8 text-center text-slate-400 text-sm">กำลังโหลด…</div>
          : rows.length === 0 ? <div className="py-8 text-center text-slate-300 text-sm">{tab === "pending" ? "ไม่มีคำเรียกรออนุมัติ" : tab === "deleted" ? "ถังขยะว่าง" : "ยังไม่มีคำเรียกที่อนุมัติ — จะเพิ่มขึ้นเองเมื่อช่างติ๊ก “จำคำนี้” ตอนร่างสูตร"}</div>
          : rows.map((r) => (
            <div key={r.id} className="flex items-center gap-2 border border-slate-200 rounded-lg px-2.5 py-1.5 flex-wrap">
              <span className="text-sm font-medium text-slate-800">“{r.name}”</span>
              <span className="text-slate-300">=</span>
              <span className="font-mono text-[12px] text-slate-700">{r.sku}</span>
              <span className="text-[12px] text-slate-500 truncate min-w-0 flex-1">{r.sku_name}</span>
              <span className="text-[11px] text-slate-400 w-full sm:w-auto">เสนอโดย {r.created_by_name ?? "—"}</span>
              {tab !== "deleted" && canEdit && (
                <span className="flex gap-1 ml-auto">
                  {r.status === "pending" && <button onClick={() => void call("PATCH", { id: r.id, action: "approve" }, "อนุมัติคำเรียกแล้ว")} className="h-7 px-2 text-[11px] bg-emerald-600 text-white rounded">✓ อนุมัติ</button>}
                  <button onClick={() => setEditing({ id: r.id, name: r.name, sku_id: r.sku_id, sku: r.sku, sku_name: r.sku_name })} className="h-7 px-2 text-[11px] border border-slate-200 rounded">แก้</button>
                  <button onClick={() => void call("DELETE", { id: r.id }, "ย้ายไปถังขยะแล้ว", () => restore(r.id))} className="h-7 px-2 text-[11px] border border-rose-200 text-rose-600 rounded">ลบ</button>
                </span>
              )}
              {tab === "deleted" && canEdit && <button onClick={() => restore(r.id)} className="h-7 px-2 text-[11px] border border-slate-200 rounded ml-auto">กู้คืน</button>}
            </div>
          ))}
        {!canEdit && <p className="text-[11px] text-slate-400">อนุมัติ/แก้/ลบ ได้เฉพาะหัวหน้า (สิทธิ์แก้ข้อมูลสินค้า) · คำที่คุณเสนอเองลบได้ตอนยังรออนุมัติ</p>}
      </div>
    </ERPModal>
  );
}
