"use client";

/**
 * 🪑 Furniture Studio — ตัวแก้แบบ
 *   PC 3 แผง: ซ้าย (ขนาด · แก้ทีละแผ่น · วัสดุ) · กลาง 3D + ดึงแยก + ขั้นประกอบ · ขวา (ขั้นตอน · ตัดไม้ · ราคา)
 *   มือถือ: 3D ด้านบน + แท็บเลือกแผงด้านล่าง
 *   ทุกตัวเลขมาจาก lib/furniture-studio · ย้อนกลับ Ctrl+Z / ทำซ้ำ Ctrl+Y · บันทึก Ctrl+S (เก็บเวอร์ชัน) · ประวัติเวอร์ชันกู้คืนได้
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { ErrorState, LoadingState } from "@/components/state-views";
import { ScrollTabs } from "@/components/scroll-tabs";
import { RangeInput } from "@/components/range-input";
import { PrintFrame, PrintToolbar, printReportFrameOrWindow } from "@/components/report";
import { shortcutKey } from "@/lib/shortcut-key";
import {
  FINISHES, HARDWARE, KINDS, SHEET_PRESETS, assemblySteps, costSummary, cutList, defaultDoc, docIssues, generateParts, packSheets, priceOf,
  type CustomPart, type FurnDoc, type FurnKind, type FurnPart, type PartOverride,
} from "@/lib/furniture-studio";
import { fmtWhen, getVersions, saveDesignDoc, type Design, type DesignVersion } from "./store";
import { cutSheetHtml, manualHtml } from "./print-html";
import type { SnapFn } from "./view-3d";

const Furniture3D = dynamic(() => import("./view-3d").then((m) => m.Furniture3D), { ssr: false });

type LeftTab = "size" | "parts" | "look";
type RightTab = "steps" | "cut" | "cost";
const inp = "w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:border-blue-400 focus:outline-none";
const card = "rounded-xl border border-slate-200 bg-white p-3";

function useIsWide() {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setWide(mq.matches);
    on(); mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

export function FurnitureEditor({ design, canEdit, onBack }: { design: Design; canEdit: boolean; onBack: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const wide = useIsWide();
  const [doc, setDocRaw] = useState<FurnDoc>(design.doc);
  const [saved, setSaved] = useState<FurnDoc>(design.doc);
  const baseVersion = useRef(design.version);
  const past = useRef<FurnDoc[]>([]);
  const future = useRef<FurnDoc[]>([]);
  const [, bump] = useState(0);
  const [step, setStep] = useState<number | null>(null);
  const [explode, setExplode] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [left, setLeft] = useState<LeftTab>("size");
  const [right, setRight] = useState<RightTab>("steps");
  const [mTab, setMTab] = useState<LeftTab | RightTab>("size");
  const [print, setPrint] = useState<{ kind: "cut" | "manual"; html: string } | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const snapRef = useRef<SnapFn | null>(null);
  const dirty = JSON.stringify(doc) !== JSON.stringify(saved);

  /** แก้แบบ (เก็บประวัติย้อนกลับ) · merge = ลากแถบต่อเนื่องรวมเป็นก้าวเดียว */
  const lastMerge = useRef<{ key: string; at: number } | null>(null);
  const setDoc = useCallback((fn: (d: FurnDoc) => FurnDoc, mergeKey?: string) => {
    setDocRaw((cur) => {
      const next = fn(cur);
      if (next === cur) return cur;
      const nowMs = Date.now();
      const merge = mergeKey && lastMerge.current?.key === mergeKey && nowMs - lastMerge.current.at < 800;
      if (!merge) { past.current = [...past.current.slice(-79), cur]; future.current = []; }
      lastMerge.current = mergeKey ? { key: mergeKey, at: nowMs } : null;
      return next;
    });
    bump((x) => x + 1);
  }, []);
  const undo = useCallback(() => {
    const prev = past.current.pop(); if (!prev) return;
    setDocRaw((cur) => { future.current.push(cur); return prev; }); lastMerge.current = null; bump((x) => x + 1);
  }, []);
  const redo = useCallback(() => {
    const nx = future.current.pop(); if (!nx) return;
    setDocRaw((cur) => { past.current.push(cur); return nx; }); lastMerge.current = null; bump((x) => x + 1);
  }, []);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (!(e.ctrlKey || e.metaKey) || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const k = shortcutKey(e);
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [undo, redo]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const issues = useMemo(() => docIssues(doc), [doc]);
  const parts = useMemo(() => generateParts(doc), [doc]);
  const allParts = useMemo(() => generateParts(doc, { includeHidden: true }), [doc]);
  const steps = useMemo(() => assemblySteps(doc, parts), [doc, parts]);
  const rows = useMemo(() => cutList(parts), [parts]);
  const pack = useMemo(() => packSheets(doc, parts), [doc, parts]);
  const cost = useMemo(() => costSummary(doc, parts, pack), [doc, parts, pack]);
  const stepIdx = step != null && step < steps.length ? step : null;
  const { visible, highlight } = useMemo(() => {
    if (stepIdx == null) return { visible: null, highlight: null };
    const vis = new Set(steps.slice(0, stepIdx + 1).flatMap((s) => s.partIds));
    return { visible: vis, highlight: new Set(steps[stepIdx].partIds) };
  }, [steps, stepIdx]);
  const sel = selected ? allParts.find((p) => p.id === selected) ?? null : null;
  const name = (p: { name: { th: string; en: string } }) => t(p.name.th, p.name.en);

  const save = async () => {
    if (issues.length) { toast.error(t(issues[0].th, issues[0].en)); return; }
    if (!canEdit) { toast.error(t("ไม่มีสิทธิ์แก้แบบ", "You can't edit designs")); return; }
    const snapshot = doc;
    try {
      const n = await saveDesignDoc(design.id, snapshot, baseVersion.current);
      baseVersion.current = n;
      setSaved(snapshot);
      toast.success(t(`บันทึกแล้ว (เวอร์ชัน ${n})`, `Saved (version ${n})`));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่ได้ ลองใหม่อีกครั้ง", "Couldn't save — try again")); }
  };

  // ─── แก้ทีละแผ่น (ข้อ 4) ───
  const isCustom = (id: string) => doc.custom.some((c) => c.id === id);
  const setOv = (id: string, patch: Partial<PartOverride>, mergeKey?: string) => setDoc((d) => {
    if (d.custom.some((c) => c.id === id)) {
      // แผ่นที่เพิ่มเอง: แก้ค่าตัวมันเองตรง ๆ
      return { ...d, custom: d.custom.map((c) => {
        if (c.id !== id) return c;
        const size = [patch.sx ?? c.size[0], patch.sy ?? c.size[1], patch.sz ?? c.size[2]] as CustomPart["size"];
        const pos = [c.pos[0] + (patch.dx ?? 0) - (d.overrides[id]?.dx ?? 0), c.pos[1] + (patch.dy ?? 0) - (d.overrides[id]?.dy ?? 0), c.pos[2] + (patch.dz ?? 0) - (d.overrides[id]?.dz ?? 0)] as CustomPart["pos"];
        return { ...c, size, pos };
      }) };
    }
    const cur = d.overrides[id] ?? {};
    return { ...d, overrides: { ...d.overrides, [id]: { ...cur, ...patch } } };
  }, mergeKey);
  const resetPart = (id: string) => setDoc((d) => { const o = { ...d.overrides }; delete o[id]; return { ...d, overrides: o }; });
  const toggleHide = (id: string) => setDoc((d) => ({ ...d, overrides: { ...d.overrides, [id]: { ...(d.overrides[id] ?? {}), hidden: !d.overrides[id]?.hidden } } }));
  const addCustom = () => {
    const id = `c${Date.now().toString(36)}`;
    const maxStep = Math.max(0, ...parts.map((p) => p.step));
    setDoc((d) => ({ ...d, custom: [...d.custom, { id, name: t("แผ่นเพิ่มเอง", "Custom panel"), size: [d.T, Math.round(d.H / 3), Math.round(d.D * 0.8)], pos: [0, Math.round(d.H / 2), 0], material: "board", step: maxStep + 1 }] }));
    setSelected(id); setLeft("parts"); setMTab("parts");
  };
  const removeCustom = (id: string) => {
    const before = doc;
    setDoc((d) => ({ ...d, custom: d.custom.filter((c) => c.id !== id) }));
    setSelected(null);
    toast.undo(t("ลบแผ่นแล้ว", "Panel removed"), () => setDoc(() => before));
  };
  const renameCustom = (id: string, v: string) => setDoc((d) => ({ ...d, custom: d.custom.map((c) => (c.id === id ? { ...c, name: v } : c)) }), `name-${id}`);

  const changeKind = (k: FurnKind) => {
    if (k === doc.kind) return;
    setDoc((d) => ({ ...defaultDoc(k), finish: d.finish, sheet: d.sheet, kerf: d.kerf, prices: d.prices }));
    setStep(null); setSelected(null);
    toast.undo(t("เปลี่ยนแบบแล้ว (ค่าเดิมกด ย้อนกลับ ได้)", "Style changed (press undo to go back)"), () => undo());
  };

  // ─── พิมพ์ ───
  const title = design.name || t("แบบเฟอร์นิเจอร์", "Furniture design");
  const sub = `${t(KINDS.find((k) => k.id === doc.kind)!.th, KINDS.find((k) => k.id === doc.kind)!.en)} · ${doc.W} × ${doc.H} × ${doc.D} ${t("มม.", "mm")} · ${t(FINISHES.find((f) => f.id === doc.finish)!.th, FINISHES.find((f) => f.id === doc.finish)!.en)}`;
  const openCut = () => setPrint({ kind: "cut", html: cutSheetHtml({ lang, title, sub, rows, pack, sheet: doc.sheet, kerf: doc.kerf, cost }) });
  const openManual = async () => {
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    const snap = snapRef.current;
    const images = steps.map((_, i) => snap?.(new Set(steps.slice(0, i + 1).flatMap((s) => s.partIds)), new Set(steps[i].partIds), 900, 640, { manual: true }) ?? null);
    const cover = snap?.(null, null, 1100, 760, { manual: true }) ?? null;
    setBusy(false);
    setPrint({ kind: "manual", html: manualHtml({ lang, title, sub, steps, parts, images, cover }) });
  };
  const saveImage = () => {
    const url = snapRef.current?.(visible, highlight, 1600, 1100);
    if (!url) { toast.error(t("ยังไม่มีภาพ 3D", "3D view isn't ready")); return; }
    const a = document.createElement("a");
    a.href = url; a.download = `${title.replace(/[\\/:*?"<>|]/g, "-")}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    toast.success(t("บันทึกภาพแล้ว — ดูในโฟลเดอร์ดาวน์โหลด", "Image saved — check your Downloads folder"));
  };

  const back = () => (dirty ? setLeaveAsk(true) : onBack());

  // ─── แผงต่าง ๆ ───
  const num = (label: string, v: number, onChange: (n: number) => void, min: number, max: number, key: string, step = 10, def?: number) => (
    <RangeInput label={label} value={v} min={min} max={max} step={step} unit={t("มม.", "mm")} defaultValue={def} onChange={(n) => onChange(Math.round(n))} hardMin={0} />
  );

  const sizePanel = (
    <div className="space-y-3">
      <label className="block text-sm"><span className="text-xs text-slate-500">{t("แบบเฟอร์นิเจอร์", "Style")}</span>
        <select className={inp} value={doc.kind} onChange={(e) => changeKind(e.target.value as FurnKind)}>
          {KINDS.map((k) => <option key={k.id} value={k.id}>{t(k.th, k.en)}</option>)}
        </select>
      </label>
      {num(t("กว้าง", "Width"), doc.W, (n) => setDoc((d) => ({ ...d, W: n }), "W"), 300, 2400, "W", 10, defaultDoc(doc.kind).W)}
      {num(t("สูง", "Height"), doc.H, (n) => setDoc((d) => ({ ...d, H: n }), "H"), 300, 2600, "H", 10, defaultDoc(doc.kind).H)}
      {num(t("ลึก", "Depth"), doc.D, (n) => setDoc((d) => ({ ...d, D: n }), "D"), 200, 1000, "D", 10, defaultDoc(doc.kind).D)}
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm"><span className="text-xs text-slate-500">{t("ความหนาไม้", "Board thickness")}</span>
          <select className={inp} value={doc.T} onChange={(e) => setDoc((d) => ({ ...d, T: Number(e.target.value) }))}>{[12, 15, 16, 18, 19, 25, 30].map((v) => <option key={v} value={v}>{v} {t("มม.", "mm")}</option>)}</select>
        </label>
        <label className="block text-sm"><span className="text-xs text-slate-500">{doc.kind === "drawers" ? t("แผ่นหลัง/พื้นลิ้นชัก", "Back / drawer base") : t("แผ่นหลัง", "Back panel")}</span>
          <select className={inp} value={doc.backT} onChange={(e) => setDoc((d) => ({ ...d, backT: Number(e.target.value) }))}>{[3, 4, 6, 9].map((v) => <option key={v} value={v}>{v} {t("มม.", "mm")}</option>)}</select>
        </label>
      </div>
      {doc.kind !== "table" && doc.kind !== "drawers" && (
        <RangeInput label={t("จำนวนชั้นวาง", "Shelves")} value={doc.shelves} min={0} max={8} step={1} onChange={(n) => setDoc((d) => ({ ...d, shelves: Math.round(n) }), "shelves")} />
      )}
      {doc.kind === "drawers" && (
        <RangeInput label={t("จำนวนลิ้นชัก", "Drawers")} value={doc.drawers} min={1} max={8} step={1} onChange={(n) => setDoc((d) => ({ ...d, drawers: Math.round(n) }), "drawers")} />
      )}
      {(doc.kind === "cabinet" || doc.kind === "wardrobe") && (
        <div className="text-sm"><span className="text-xs text-slate-500">{t("บานประตู", "Doors")}</span>
          <div className="mt-1 flex gap-1">{([0, 1, 2] as const).map((n) => (
            <button key={n} type="button" onClick={() => setDoc((d) => ({ ...d, doors: n }))} className={`flex-1 rounded-lg border px-2 py-1.5 ${doc.doors === n ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-200"}`}>{n === 0 ? t("ไม่มี", "None") : n === 1 ? t("1 บาน", "1 door") : t("2 บาน", "2 doors")}</button>
          ))}</div>
        </div>
      )}
      {doc.kind !== "table" && num(t("ความสูงขา (0 = วางพื้น)", "Leg height (0 = on floor)"), doc.legH, (n) => setDoc((d) => ({ ...d, legH: n }), "legH"), 0, 200, "legH", 5, 0)}
      {issues.length > 0 && <div className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{issues.map((i, k) => <div key={k}>• {t(i.th, i.en)}</div>)}</div>}
    </div>
  );

  const partsPanel = (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-500">{t("คลิกแผ่นในภาพ 3D หรือในรายการเพื่อแก้", "Click a panel in 3D or in the list to edit")}</span>
        <button type="button" onClick={addCustom} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs"><Icon name="add" />{t("เพิ่มแผ่น", "Add panel")}</button>
      </div>
      {sel && (
        <div className="rounded-xl border border-orange-200 bg-orange-50/40 p-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="rounded bg-orange-100 px-1.5 text-xs font-semibold text-orange-800">{sel.code}</span>
            {isCustom(sel.id)
              ? <input className={inp} value={doc.custom.find((c) => c.id === sel.id)?.name ?? ""} onChange={(e) => renameCustom(sel.id, e.target.value)} aria-label={t("ชื่อแผ่น", "Panel name")} />
              : <b className="text-sm">{name(sel)}</b>}
            <button type="button" onClick={() => setSelected(null)} className="ml-auto text-slate-400" aria-label={t("ปิด", "Close")}><Icon name="cancel" /></button>
          </div>
          <div className="mb-1 text-xs font-medium text-slate-600">{t("ขนาด (กว้าง × สูง × ลึก)", "Size (W × H × D)")}</div>
          {(["sx", "sy", "sz"] as const).map((k, i) => (
            <RangeInput key={k} label={[t("กว้าง", "Width"), t("สูง", "Height"), t("ลึก", "Depth")][i]} value={sel.size[i]} min={3} max={Math.max(2600, sel.size[i])} step={1} unit={t("มม.", "mm")} hardMin={1}
              onChange={(n) => setOv(sel.id, { [k]: Math.round(n) }, `${sel.id}-${k}`)} />
          ))}
          <div className="mb-1 mt-2 text-xs font-medium text-slate-600">{t("เลื่อนตำแหน่ง", "Move")}</div>
          {(["dx", "dy", "dz"] as const).map((k, i) => {
            const cur = isCustom(sel.id) ? 0 : doc.overrides[sel.id]?.[k] ?? 0;
            return (
              <div key={k} className="flex items-center gap-1 text-xs">
                <span className="w-16 text-slate-500">{[t("ซ้าย/ขวา", "Left/right"), t("ลง/ขึ้น", "Down/up"), t("หลัง/หน้า", "Back/front")][i]}</span>
                {[-50, -5, 5, 50].map((s) => (
                  <button key={s} type="button" onClick={() => setOv(sel.id, { [k]: cur + s })} className="rounded border border-slate-200 bg-white px-1.5 py-0.5">{s > 0 ? `+${s}` : s}</button>
                ))}
                {!isCustom(sel.id) && <span className="ml-auto tabular-nums text-slate-500">{cur > 0 ? `+${cur}` : cur}</span>}
              </div>
            );
          })}
          <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
            {!isCustom(sel.id) && <button type="button" onClick={() => resetPart(sel.id)} className="rounded-lg border border-slate-200 bg-white px-2 py-1"><Icon name="refresh" /> {t("คืนค่าเดิม", "Reset")}</button>}
            {!isCustom(sel.id) && <button type="button" onClick={() => toggleHide(sel.id)} className="rounded-lg border border-slate-200 bg-white px-2 py-1"><Icon name={doc.overrides[sel.id]?.hidden ? "view" : "hide"} /> {doc.overrides[sel.id]?.hidden ? t("แสดง", "Show") : t("ซ่อนแผ่นนี้", "Hide panel")}</button>}
            {isCustom(sel.id) && <button type="button" onClick={() => removeCustom(sel.id)} className="rounded-lg border border-red-200 bg-white px-2 py-1 text-red-600"><Icon name="delete" /> {t("ลบแผ่น", "Delete panel")}</button>}
          </div>
        </div>
      )}
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {allParts.map((p) => {
          const hidden = !!doc.overrides[p.id]?.hidden;
          return (
            <button key={p.id} type="button" onClick={() => setSelected(p.id)} className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-sm ${selected === p.id ? "bg-orange-50" : "hover:bg-slate-50"} ${hidden ? "opacity-50" : ""}`}>
              <span className="w-7 text-xs font-semibold text-slate-500">{p.code}</span>
              <span className="flex-1 truncate">{name(p)}</span>
              {p.edited && <span className="rounded bg-amber-50 px-1 text-[10px] text-amber-700">{t("แก้แล้ว", "edited")}</span>}
              {p.custom && <span className="rounded bg-blue-50 px-1 text-[10px] text-blue-700">{t("เพิ่มเอง", "custom")}</span>}
              {hidden && <span className="rounded bg-slate-100 px-1 text-[10px] text-slate-600">{t("ซ่อน", "hidden")}</span>}
              <span className="text-[11px] tabular-nums text-slate-400">{p.size.map((v) => Math.round(v)).join("×")}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const lookPanel = (
    <div className="space-y-3">
      <div className="text-xs text-slate-500">{t("ผิว / ลายไม้", "Finish / wood grain")}</div>
      <div className="grid grid-cols-3 gap-2">
        {FINISHES.map((f) => (
          <button key={f.id} type="button" onClick={() => setDoc((d) => ({ ...d, finish: f.id }))} className={`rounded-lg border p-1.5 text-xs ${doc.finish === f.id ? "border-blue-400 ring-2 ring-blue-100" : "border-slate-200"}`}>
            <span className="mb-1 block h-8 rounded" style={{ background: f.grain ? `repeating-linear-gradient(90deg, ${f.color} 0 6px, ${f.line} 6px 7px)` : f.color, border: "1px solid #e2e8f0" }} />
            {t(f.th, f.en)}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-slate-400">{t("ลายไม้ = ตัดตามลาย (ไม่หมุนชิ้นตอนจัดลงแผ่น) · เมลามีนเรียบหมุนได้ · สีบนจอเป็นภาพประกอบ", "Grain finishes are cut along the grain (no rotation when nesting) · plain melamine can rotate · colours are illustrative")}</p>
      <label className="block text-sm"><span className="text-xs text-slate-500">{t("ขนาดแผ่นไม้", "Sheet size")}</span>
        <select className={inp} value={SHEET_PRESETS.find((s) => s.w === doc.sheet.w && s.h === doc.sheet.h)?.id ?? "custom"} onChange={(e) => { const s = SHEET_PRESETS.find((x) => x.id === e.target.value); if (s) setDoc((d) => ({ ...d, sheet: { w: s.w, h: s.h } })); }}>
          {SHEET_PRESETS.map((s) => <option key={s.id} value={s.id}>{t(s.th, s.en)}</option>)}
          <option value="custom">{t("กำหนดเอง", "Custom")}</option>
        </select>
      </label>
      <div className="grid grid-cols-3 gap-2 text-sm">
        <label><span className="text-xs text-slate-500">{t("กว้าง", "Width")}</span><input type="number" className={inp} value={doc.sheet.w} onChange={(e) => setDoc((d) => ({ ...d, sheet: { ...d.sheet, w: Math.max(0, Number(e.target.value) || 0) } }), "sheetw")} /></label>
        <label><span className="text-xs text-slate-500">{t("ยาว", "Length")}</span><input type="number" className={inp} value={doc.sheet.h} onChange={(e) => setDoc((d) => ({ ...d, sheet: { ...d.sheet, h: Math.max(0, Number(e.target.value) || 0) } }), "sheeth")} /></label>
        <label><span className="text-xs text-slate-500">{t("ใบเลื่อย", "Kerf")}</span><input type="number" className={inp} value={doc.kerf} onChange={(e) => setDoc((d) => ({ ...d, kerf: Math.max(0, Number(e.target.value) || 0) }), "kerf")} /></label>
      </div>
      <button type="button" onClick={saveImage} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm"><Icon name="camera" />{t("บันทึกภาพ 3D (PNG)", "Save 3D image (PNG)")}</button>
    </div>
  );

  const stepsPanel = (
    <div className="space-y-2">
      <button type="button" onClick={() => setStep(null)} className={`w-full rounded-lg border px-2.5 py-1.5 text-left text-sm ${stepIdx == null ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200"}`}>{t("ประกอบเสร็จ (ดูทั้งหมด)", "Assembled (show all)")}</button>
      {steps.map((s, i) => (
        <button key={s.n} type="button" onClick={() => setStep(i)} className={`w-full rounded-lg border px-2.5 py-2 text-left text-sm ${stepIdx === i ? "border-blue-300 bg-blue-50" : "border-slate-200 hover:bg-slate-50"}`}>
          <div className="flex items-center gap-2"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">{s.n}</span><b className="font-medium">{t(s.title.th, s.title.en)}</b></div>
          <div className="mt-1 text-xs text-slate-500">{s.partIds.map((id) => allParts.find((p) => p.id === id)?.code).join(", ")}</div>
          {s.hardware.length > 0 && <div className="mt-0.5 text-xs text-slate-600">{s.hardware.map((h) => `${t(HARDWARE[h.id].th, HARDWARE[h.id].en)} ×${h.qty}`).join(" · ")}</div>}
        </button>
      ))}
      <button type="button" disabled={busy} onClick={() => void openManual()} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-60"><Icon name="print" />{busy ? t("กำลังทำภาพ…", "Rendering…") : t("พิมพ์คู่มือประกอบ", "Print assembly manual")}</button>
    </div>
  );

  const cutPanel = (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-slate-50 p-2"><div className="text-[11px] text-slate-500">{t("ชิ้นทั้งหมด", "Parts")}</div><div className="text-lg font-semibold">{parts.length}</div></div>
        <div className="rounded-lg bg-slate-50 p-2"><div className="text-[11px] text-slate-500">{t("ใช้แผ่น", "Sheets")}</div><div className="text-lg font-semibold">{pack.sheets.length}</div></div>
        <div className="rounded-lg bg-slate-50 p-2"><div className="text-[11px] text-slate-500">{t("เศษเหลือ", "Waste")}</div><div className="text-lg font-semibold">{pack.wastePct}%</div></div>
      </div>
      {pack.tooBig.length > 0 && <div className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{t("ชิ้นใหญ่กว่าแผ่นไม้:", "Larger than the sheet:")} {pack.tooBig.map((p) => p.code).join(", ")}</div>}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-500"><tr><th className="px-2 py-1 text-left">{t("ชิ้น", "Part")}</th><th className="px-1 text-right">{t("ยาว", "L")}</th><th className="px-1 text-right">{t("กว้าง", "W")}</th><th className="px-1 text-right">{t("หนา", "T")}</th><th className="px-2 text-right">{t("จำนวน", "Qty")}</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.key} className="border-t border-slate-100"><td className="px-2 py-1"><span className="text-slate-400">{r.codes.join(",")}</span> {t(r.name.th, r.name.en)}</td><td className="px-1 text-right tabular-nums">{r.L}</td><td className="px-1 text-right tabular-nums">{r.W}</td><td className="px-1 text-right tabular-nums">{r.T}</td><td className="px-2 text-right font-medium">{r.qty}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {pack.sheets.map((s, i) => {
          const sc = 120 / Math.max(doc.sheet.w, doc.sheet.h);
          return (
            <div key={i} className="rounded-lg border border-slate-200 p-1.5 text-[11px] text-slate-500">
              {t("แผ่น", "Sheet")} {i + 1} · {s.T} {t("มม.", "mm")}
              <svg viewBox={`0 0 ${doc.sheet.w * sc} ${doc.sheet.h * sc}`} className="mt-1 w-full" style={{ maxHeight: 150 }}>
                <rect width={doc.sheet.w * sc} height={doc.sheet.h * sc} fill="#f8fafc" stroke="#94a3b8" strokeWidth={0.5} />
                {s.placed.map((p, j) => { const w = (p.rot ? p.h : p.w) * sc, h = (p.rot ? p.w : p.h) * sc; return (
                  <g key={j}><rect x={p.x * sc} y={p.y * sc} width={w} height={h} fill="#fde7c7" stroke="#b7791f" strokeWidth={0.4} /><text x={p.x * sc + w / 2} y={p.y * sc + h / 2 + 2} fontSize={Math.max(4, Math.min(7, Math.min(w, h) / 2.5))} textAnchor="middle" fill="#7c4a03">{p.code}</text></g>
                ); })}
              </svg>
            </div>
          );
        })}
      </div>
      <button type="button" onClick={openCut} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white"><Icon name="print" />{t("พิมพ์ใบตัดไม้ + ต้นทุน", "Print cut sheet + cost")}</button>
    </div>
  );

  const costPanel = (
    <div className="space-y-2">
      <div className="text-xs text-slate-500">{t("แก้ราคาต่อหน่วยได้ (จำในแบบนี้) · ราคาเริ่มต้นเป็นค่าประมาณ", "Edit unit prices (kept in this design) · defaults are estimates")}</div>
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {cost.lines.map((l) => {
          const custom = typeof doc.prices[l.key] === "number";
          return (
            <div key={l.key} className="flex items-center gap-2 px-2.5 py-1.5 text-sm">
              <div className="min-w-0 flex-1"><div className="truncate">{t(l.name.th, l.name.en)}</div><div className="text-[11px] text-slate-400">{l.qty} {t(l.unit.th, l.unit.en)}</div></div>
              <input type="number" min={0} step="0.5" value={priceOf(doc, l.key)} aria-label={t("ราคาต่อหน่วย", "Unit price")}
                onChange={(e) => { const v = Number(e.target.value); setDoc((d) => ({ ...d, prices: { ...d.prices, [l.key]: Number.isFinite(v) && v >= 0 ? v : 0 } }), `price-${l.key}`); }}
                className={`w-20 rounded-md border px-1.5 py-1 text-right text-xs ${custom ? "border-amber-300 bg-amber-50" : "border-slate-200"}`} />
              {custom && <button type="button" onClick={() => setDoc((d) => { const p = { ...d.prices }; delete p[l.key]; return { ...d, prices: p }; })} className="text-slate-400" aria-label={t("คืนราคาเริ่มต้น", "Reset price")}><Icon name="refresh" /></button>}
              <div className="w-20 text-right tabular-nums">{l.total.toLocaleString("en-US", { maximumFractionDigits: 2 })}</div>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between rounded-xl bg-slate-900 px-3 py-2 text-white"><span className="text-sm">{t("รวมต้นทุนโดยประมาณ", "Estimated total")}</span><b className="text-lg tabular-nums">฿{cost.total.toLocaleString("en-US", { maximumFractionDigits: 2 })}</b></div>
      <p className="text-[11px] text-slate-400">{t("ยังไม่ได้ดึงราคาจากตารางวัตถุดิบใน ERP (รอบถัดไปเชื่อมได้)", "Not linked to ERP material prices yet (can be connected next round)")}</p>
    </div>
  );

  const panels: Record<LeftTab | RightTab, React.ReactNode> = { size: sizePanel, parts: partsPanel, look: lookPanel, steps: stepsPanel, cut: cutPanel, cost: costPanel };
  const leftItems = [{ key: "size", label: t("ขนาด", "Size") }, { key: "parts", label: t("แก้ทีละแผ่น", "Panels"), count: Object.keys(doc.overrides).length + doc.custom.length || null }, { key: "look", label: t("วัสดุ", "Finish") }];
  const rightItems = [{ key: "steps", label: t("ขั้นตอน", "Steps"), count: steps.length }, { key: "cut", label: t("ตัดไม้", "Cut list") }, { key: "cost", label: t("ราคา", "Cost") }];

  const viewer = (
    <div className={card + " p-2"}>
      <Furniture3D parts={parts} visible={visible} highlight={highlight} explode={explode} selected={selected} onSelect={(id) => { setSelected(id); if (id) { setLeft("parts"); setMTab("parts"); } }} finish={doc.finish} height={wide ? 460 : 300} snapRef={snapRef} />
      <div className="mt-2 space-y-2 px-1">
        <RangeInput label={t("ดึงชิ้นส่วนแยก", "Pull apart")} value={Math.round(explode * 100)} min={0} max={100} step={1} unit="%" defaultValue={0} onChange={(n) => setExplode(n / 100)} />
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setStep((s) => (s == null ? steps.length - 1 : Math.max(0, s - 1)))} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm" aria-label={t("ขั้นก่อนหน้า", "Previous step")}>‹</button>
          <div className="flex-1 text-center text-sm">
            {stepIdx == null ? t("ประกอบเสร็จ", "Assembled") : <><b>{t(`ขั้นที่ ${stepIdx + 1}/${steps.length}`, `Step ${stepIdx + 1}/${steps.length}`)}</b> · {t(steps[stepIdx].title.th, steps[stepIdx].title.en)}</>}
          </div>
          <button type="button" onClick={() => setStep((s) => (s == null ? 0 : s + 1 >= steps.length ? null : s + 1))} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm" aria-label={t("ขั้นถัดไป", "Next step")}>›</button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1500px] space-y-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={back} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"><Icon name="back" />{t("แบบทั้งหมด", "All designs")}</button>
        <span className="flex-1 sm:hidden" />
        <div className="order-first min-w-0 basis-full sm:order-none sm:basis-0 sm:flex-1">
          <div className="truncate font-semibold">{title}{dirty && <span className="ml-2 align-middle text-xs font-normal text-amber-600">● {t("ยังไม่บันทึก", "unsaved")}</span>}</div>
          <div className="truncate text-xs text-slate-500">{sub}</div>
        </div>
        <button type="button" onClick={undo} disabled={!past.current.length} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm disabled:opacity-40" title="Ctrl+Z">↶ <span className="hidden sm:inline">{t("ย้อนกลับ", "Undo")}</span></button>
        <button type="button" onClick={redo} disabled={!future.current.length} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm disabled:opacity-40" title="Ctrl+Y">↷ <span className="hidden sm:inline">{t("ทำซ้ำ", "Redo")}</span></button>
        <button type="button" onClick={() => setVersionsOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"><Icon name="history" /><span className="hidden sm:inline">{t("เวอร์ชัน", "Versions")}</span></button>
        {canEdit ? <SaveButton onSave={save} label={t("บันทึก", "Save")} disabled={!dirty} /> : <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs text-slate-500">{t("ดูอย่างเดียว", "View only")}</span>}
      </div>

      {wide ? (
        <div className="grid grid-cols-[300px_minmax(0,1fr)_340px] items-start gap-3">
          <div className={card}><ScrollTabs activeKey={left} onChange={(k) => setLeft(k as LeftTab)} items={leftItems} /><div className="mt-3">{panels[left]}</div></div>
          {viewer}
          <div className={card}><ScrollTabs activeKey={right} onChange={(k) => setRight(k as RightTab)} items={rightItems} /><div className="mt-3">{panels[right]}</div></div>
        </div>
      ) : (
        <div className="space-y-3">
          {viewer}
          <div className={card}><ScrollTabs activeKey={mTab} onChange={(k) => setMTab(k as LeftTab | RightTab)} items={[...leftItems, ...rightItems]} /><div className="mt-3">{panels[mTab]}</div></div>
        </div>
      )}

      {print && (
        <ERPModal open onClose={() => setPrint(null)} size="xl" title={print.kind === "cut" ? t("ใบตัดไม้ + ต้นทุน", "Cut sheet + cost") : t("คู่มือประกอบ", "Assembly manual")}>
          <PrintToolbar onPrint={(f) => printReportFrameOrWindow(f)} fileName={`${title} - ${print.kind === "cut" ? t("ใบตัดไม้", "cut sheet") : t("คู่มือประกอบ", "manual")}`} />
          <div className="mt-3"><PrintFrame html={print.html} fit maxWidth={840} /></div>
        </ERPModal>
      )}

      {versionsOpen && <VersionsModal designId={design.id} onClose={() => setVersionsOpen(false)} onRestore={(d, n) => { setDoc(() => d); setVersionsOpen(false); toast.undo(t(`ดึงเวอร์ชัน ${n} มาแล้ว (กดบันทึกเพื่อใช้)`, `Loaded version ${n} (save to keep it)`), () => undo()); }} lang={lang} />}

      <ConfirmDialog open={leaveAsk} onClose={() => setLeaveAsk(false)} onConfirm={() => { setLeaveAsk(false); onBack(); }} variant="danger"
        title={t("ยังไม่ได้บันทึก", "Unsaved changes")} message={t("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?", "You have unsaved changes. Leave without saving?")}
        confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} />
    </div>
  );
}

function VersionsModal({ designId, onClose, onRestore, lang }: { designId: string; onClose: () => void; onRestore: (d: FurnDoc, n: number) => void; lang: "th" | "en" }) {
  const t = useT();
  const [vs, setVs] = useState<DesignVersion[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null); setVs(null);
    getVersions(designId).then(setVs).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [designId]);
  useEffect(() => { load(); }, [load]);
  return (
    <ERPModal open onClose={onClose} size="md" title={t("ประวัติเวอร์ชัน", "Version history")}>
      {err ? <ErrorState hint={err} onRetry={load} /> : !vs ? <LoadingState /> : vs.length === 0 ? <p className="text-sm text-slate-500">{t("ยังไม่มีเวอร์ชัน", "No versions yet")}</p> : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {vs.map((v) => (
            <div key={v.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <b className="w-10">v{v.n}</b>
              <div className="min-w-0 flex-1"><div>{v.doc.W} × {v.doc.H} × {v.doc.D} {t("มม.", "mm")}{v.label ? <span className="text-slate-500"> · {v.label}</span> : null}</div><div className="text-xs text-slate-500">{fmtWhen(v.at, lang)}{v.by ? ` · ${v.by}` : ""}</div></div>
              <button type="button" onClick={() => onRestore(v.doc, v.n)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs">{t("ใช้เวอร์ชันนี้", "Use this version")}</button>
            </div>
          ))}
        </div>
      )}
    </ERPModal>
  );
}
