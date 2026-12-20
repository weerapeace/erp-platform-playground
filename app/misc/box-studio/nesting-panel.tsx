"use client";

/**
 * 📦 Box Studio — แท็บ "จัดแผ่น · ต้นทุน" (รอบ 4 · เจ้าของเลือก 2026-12-20: แบบ A ทรงชิ้นจริง · ตารางราคา R1 · ข้อเสนอ 1 ตามลอน · 2 เทียบทุกขนาดแผ่น · 3 ปั๊ม/ตั้งเครื่อง/เผื่อเสีย)
 *   จัดลงแผ่น: lib/box-nesting (ตัววางของกลาง lib/pattern-nest + lib/fabric-nest) คิดใน Web Worker ./nesting.worker.ts
 *   ต้นทุน: lib/box-costing + ตารางราคา /api/box-studio/rates (เห็นเฉพาะ box_studio.cost_view · แก้ที่ /misc/box-studio/rates)
 *   ส่งออก: ผังแผ่น PDF 1:1 / DXF · ใบสรุปส่งร้านทำบล็อก A4 (lib/box-nesting-pdf · บันทึกการพิมพ์ usePrintLog "box_shop_sheet")
 *   ตั้งค่าแผ่น/ระยะ/การหมุน จำในเครื่อง (localStorage) · ขนาดแผ่นที่เพิ่มเอง แก้/ลบได้ (ลบ = ปุ่มย้อนกลับ)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { usePrintLog } from "@/components/report/use-print-log";
import { apiFetch } from "@/lib/api";
import { round, type BoxDoc, type Generated, type Part } from "@/lib/box-studio";
import { boardParts, fileSlug } from "@/lib/box-studio-export";
import {
  DEFAULT_NEST_OPTS, nestOptIssues, setLines, sheetChoices, sheetDxf,
  type BoxNestOpts, type BoxNestSummary, type NestMode, type NestRotMode, type SheetSize,
} from "@/lib/box-nesting";
import { BOX_COST_VIEW, computeCost, paperSizes, PER_LABEL, RATE_KINDS, type CostRate, type RateKind } from "@/lib/box-costing";
import { fold3dSnapshot } from "./fold-3d";
import { downloadText } from "./use-box-studio";
import { useLayerProfile } from "./export-panel";

const PREF_KEY = "box-studio.nest";
const CUSTOM_KEY = "box-studio.customSheets";
type Prefs = { sheetId: string; margin: number; gap: number; rot: NestRotMode; mode: NestMode; blockMode: "sheet" | "set" };
const DEFAULT_PREFS: Prefs = { sheetId: "p-1000x1200", ...DEFAULT_NEST_OPTS, mode: "die", blockMode: "sheet" };
const PART_FILL: Record<string, string> = { body: "#e0e7ff", lid: "#ede9fe", drawer: "#e0f2fe", rail: "#d1fae5", divider: "#fef3c7", divLong: "#fef3c7", divCross: "#ffedd5", A: "#fce7f3", B: "#fce7f3", C: "#fce7f3" };
const baht = (n: number, d = 2) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

function useLocal<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(init);
  useEffect(() => { try { const s = localStorage.getItem(key); if (s) setV({ ...(init as object), ...JSON.parse(s) } as T); } catch { /* ไม่มี */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, (n: T) => { setV(n); try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* เต็ม */ } }];
}

function newWorker(): Worker | null {
  try { return new Worker(new URL("./nesting.worker.ts", import.meta.url)); } catch { return null; }
}

export function NestingPanel({ doc, g, name, version, projectId, canExport, styleLabel, phone }: {
  doc: BoxDoc; g: Generated; name: string; version: number; projectId: string; canExport: boolean; styleLabel: string; phone: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canCost = can(BOX_COST_VIEW);
  const [layers] = useLayerProfile();
  const [prefs, setPrefs] = useLocal<Prefs>(PREF_KEY, DEFAULT_PREFS);
  const [customRaw, setCustomRaw] = useState<{ w: number; h: number }[]>([]);
  useEffect(() => { try { const s = localStorage.getItem(CUSTOM_KEY); if (s) setCustomRaw(JSON.parse(s)); } catch { /* ไม่มี */ } }, []);
  const setCustom = (v: { w: number; h: number }[]) => { setCustomRaw(v); try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(v)); } catch { /* เต็ม */ } };
  const [sets, setSets] = useState(doc.quantity);
  useEffect(() => setSets(doc.quantity), [doc.quantity]);
  const [addW, setAddW] = useState(""); const [addH, setAddH] = useState("");
  const [rates, setRates] = useState<CostRate[]>([]);
  const [ratesErr, setRatesErr] = useState<string | null>(null);
  const [pick, setPick] = useState<Partial<Record<RateKind, string>>>({});
  const [result, setResult] = useState<{ key: string; s: BoxNestSummary } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState(0);
  const [compare, setCompare] = useState<{ rows: Record<string, BoxNestSummary>; running: boolean } | null>(null);
  const [mtab, setMtab] = useState<"sheet" | "cost" | "sheetdoc">("sheet");
  const [exporting, setExporting] = useState<string | null>(null);
  const wRef = useRef<Worker | null>(null);
  const cRef = useRef<Worker | null>(null);

  // ราคา (เฉพาะผู้มีสิทธิ์ดูต้นทุน)
  const loadRates = useCallback(async () => {
    if (!canCost) return;
    try {
      const res = await apiFetch("/api/box-studio/rates?limit=2000");
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "load");
      setRates((j.data ?? []) as CostRate[]); setRatesErr(null);
    } catch { setRatesErr(t("โหลดตารางราคาไม่ได้ ลองใหม่อีกครั้ง", "Couldn't load the rate table. Try again.")); }
  }, [canCost, t]);
  useEffect(() => { void loadRates(); }, [loadRates]);

  const choices = useMemo(() => sheetChoices(paperSizes(rates, doc.material), customRaw), [rates, doc.material, customRaw]);
  const sheet: SheetSize = choices.find((c) => c.id === prefs.sheetId) ?? choices[0];
  const opts: BoxNestOpts = { sheetW: sheet.w, sheetH: sheet.h, margin: prefs.margin, gap: prefs.gap, rot: prefs.rot, sets };
  const optIssues = nestOptIssues(opts);
  const partsKey = JSON.stringify(g.parts.map((p) => [p.code, p.outline, p.perSet]));
  const runKey = `${partsKey}|${JSON.stringify(opts)}|${prefs.mode}`;

  // จัดแผ่น (หน่วง 500ms หลังแก้ · งานเก่าถูกยกเลิก)
  useEffect(() => {
    if (optIssues.length) { setResult(null); return; }
    const timer = setTimeout(() => {
      wRef.current?.terminate();
      const w = newWorker();
      if (!w) { setErr(t("เบราว์เซอร์นี้คำนวณเบื้องหลังไม่ได้", "This browser can't run background work")); return; }
      wRef.current = w; setBusy(true); setErr(null);
      w.onmessage = (e: MessageEvent<{ type: string; result?: BoxNestSummary; message?: string }>) => {
        if (e.data.type === "done" && e.data.result) { setResult({ key: runKey, s: e.data.result }); setView(0); setBusy(false); w.terminate(); }
        if (e.data.type === "error") { setErr(t("จัดแผ่นไม่สำเร็จ ลองเปลี่ยนขนาดแผ่นหรือระยะ", "Couldn't lay out the sheet. Try another size or gap.")); setBusy(false); w.terminate(); }
      };
      w.postMessage({ kind: "plan", parts: g.parts as Part[], opts, mode: prefs.mode });
    }, 500);
    return () => clearTimeout(timer);
  }, [runKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { wRef.current?.terminate(); cRef.current?.terminate(); }, []);

  const s = result?.s ?? null;
  const set = useMemo(() => setLines(g), [g]);
  const blockLines = useMemo(() => {
    if (!s || prefs.blockMode === "set") return { cut: set.cut, crease: set.crease };
    return s.patterns.reduce((a, p) => ({ cut: a.cut + p.cut, crease: a.crease + p.crease }), { cut: 0, crease: 0 });   // บล็อกละผัง
  }, [s, set, prefs.blockMode]);
  const cost = useMemo(() => (s && canCost ? computeCost(rates, { sets, sheets: s.sheets, sheetW: sheet.w, sheetH: sheet.h, material: doc.material, blockCutM: blockLines.cut / 1000, blockCreaseM: blockLines.crease / 1000, pick }) : null),
    [s, canCost, rates, sets, sheet.w, sheet.h, doc.material, blockLines, pick]);

  // ข้อเสนอ 2: เทียบทุกขนาดแผ่น (บล็อกเดียว)
  const runCompare = () => {
    if (nestOptIssues({ ...opts, sheetW: 1000, sheetH: 1000 }).length) return;
    cRef.current?.terminate();
    const w = newWorker(); if (!w) return;
    cRef.current = w;
    const rows: Record<string, BoxNestSummary> = {};
    setCompare({ rows, running: true });
    w.onmessage = (e: MessageEvent<{ type: string; id?: string; result?: BoxNestSummary }>) => {
      if (e.data.type === "row" && e.data.id && e.data.result) { rows[e.data.id] = e.data.result; setCompare({ rows: { ...rows }, running: true }); }
      if (e.data.type === "done" || e.data.type === "error") { setCompare({ rows: { ...rows }, running: false }); w.terminate(); }
    };
    w.postMessage({ kind: "compare", parts: g.parts as Part[], opts, sizes: choices.map((c) => ({ id: c.id, w: c.w, h: c.h })) });
  };
  useEffect(() => { cRef.current?.terminate(); setCompare(null); }, [partsKey, prefs.margin, prefs.gap, prefs.rot, sets]);
  const compareRows = useMemo(() => {
    if (!compare) return [];
    return choices.filter((c) => compare.rows[c.id]).map((c) => {
      const r = compare.rows[c.id];
      const cc = canCost && !r.tooBig ? computeCost(rates, { sets, sheets: r.sheets, sheetW: c.w, sheetH: c.h, material: doc.material, blockCutM: (prefs.blockMode === "set" ? set.cut : r.patterns[0]?.cut ?? 0) / 1000, blockCreaseM: (prefs.blockMode === "set" ? set.crease : r.patterns[0]?.crease ?? 0) / 1000, pick }) : null;
      return { c, r, perSet: cc && !cc.missing.length ? cc.perSet : null };
    });
  }, [compare, choices, canCost, rates, sets, doc.material, prefs.blockMode, set, pick]);
  const bestId = useMemo(() => {
    const ok = compareRows.filter((x) => !x.r.tooBig && x.r.sheets > 0);
    if (!ok.length) return null;
    const priced = ok.filter((x) => x.perSet != null);
    const list = priced.length ? [...priced].sort((a, b) => a.perSet! - b.perSet!) : [...ok].sort((a, b) => a.r.sheets * a.c.w * a.c.h - b.r.sheets * b.c.w * b.c.h);
    return list[0].c.id;
  }, [compareRows]);

  const addCustom = () => {
    const w = Math.round(Number(addW)), h = Math.round(Number(addH));
    if (!(w >= 50 && h >= 50 && w <= 5000 && h <= 5000)) { toast.error(t("ขนาดแผ่นต้องอยู่ระหว่าง 50–5000 มม.", "Sheet must be 50–5000 mm")); return; }
    setCustom([...customRaw.filter((c) => !(c.w === w && c.h === h)), { w, h }]);
    setPrefs({ ...prefs, sheetId: `c-${w}x${h}` }); setAddW(""); setAddH("");
  };
  const removeCustom = (c: SheetSize) => {
    const before = customRaw;
    setCustom(customRaw.filter((x) => !(x.w === c.w && x.h === c.h)));
    if (prefs.sheetId === c.id) setPrefs({ ...prefs, sheetId: DEFAULT_PREFS.sheetId });
    toast.undo(t(`ลบขนาด ${c.w} × ${c.h} แล้ว`, `Removed ${c.w} × ${c.h}`), () => setCustom(before));
  };

  const base = `${fileSlug(name)}-v${version}`;
  const track = usePrintLog("box_shop_sheet", projectId ? [{ doc_id: projectId, doc_no: `${name} v${version}`, qty: sets }] : []);
  const run = async (key: string, fn: () => Promise<void> | void) => {
    setExporting(key);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : t("ส่งออกไม่สำเร็จ", "Export failed")); }
    setExporting(null);
  };
  const exportOk = canExport && !!s && s.sheets > 0 && !busy;
  const sheetPdf = () => run("pdf", async () => { const { buildSheetPdf } = await import("@/lib/box-nesting-pdf"); downloadText(await buildSheetPdf(s!, opts, { title: `${name} v${version} sheet`, layers }), `${base}-sheet-${sheet.w}x${sheet.h}.pdf`); });
  const sheetDxfDl = () => run("dxf", () => {
    s!.patterns.forEach((p, i) => downloadText(sheetDxf(p, sheet.w, sheet.h, { cutName: layers.cutName, creaseName: layers.creaseName, sheetName: "SHEET" }), `${base}-sheet-${sheet.w}x${sheet.h}${s!.patterns.length > 1 ? `-${i + 1}` : ""}.dxf`, "application/dxf"));
  });
  const shopSheet = () => run("shop", async () => {
    const { buildShopSummaryPdf } = await import("@/lib/box-nesting-pdf");
    downloadText(await buildShopSummaryPdf(doc, g, s!, opts, { name, version, styleLabel, snapshot: fold3dSnapshot.current?.() ?? null, sheetsTotal: cost?.sheetsTotal, spoilPct: cost?.spoilPct, blockMode: prefs.blockMode }), `${base}-block-shop.pdf`);
    track("pdf");
  });

  const partName = (code: string) => { const p = g.parts.find((x) => x.code === code); return p ? t(p.th, p.en) : code; };
  const pat = s?.patterns[Math.min(view, Math.max(0, (s?.patterns.length ?? 1) - 1))];
  const inp = "w-full rounded-md border border-slate-200 px-2 py-1 text-xs";
  const btn = "flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50 disabled:opacity-40";

  // ─── ส่วนประกอบ ───
  const settings = (
    <div className="space-y-2 text-xs">
      <label className="block">{t("ขนาดแผ่น", "Sheet size")}
        <select className={inp} value={sheet.id} onChange={(e) => setPrefs({ ...prefs, sheetId: e.target.value })}>
          {choices.map((c) => <option key={c.id} value={c.id}>{t(c.th, c.en)}</option>)}
        </select>
      </label>
      {sheet.source === "custom" && <button type="button" onClick={() => removeCustom(sheet)} className="flex items-center gap-1 text-[11px] text-rose-600"><Icon value="i:trash" />{t("ลบขนาดนี้", "Remove this size")}</button>}
      <div className="flex items-end gap-1">
        <label className="flex-1">{t("เพิ่มขนาดเอง กว้าง", "Custom W")}<input className={inp} inputMode="numeric" value={addW} onChange={(e) => setAddW(e.target.value)} placeholder="900" /></label>
        <label className="flex-1">{t("ยาว (มม.)", "L (mm)")}<input className={inp} inputMode="numeric" value={addH} onChange={(e) => setAddH(e.target.value)} placeholder="1100" /></label>
        <button type="button" onClick={addCustom} className={btn} aria-label={t("เพิ่มขนาด", "Add size")}><Icon value="i:plus" /></button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label>{t("เว้นระหว่างชิ้น (มม.)", "Gap (mm)")}<input type="number" min={0} className={inp} value={prefs.gap} onChange={(e) => setPrefs({ ...prefs, gap: Number(e.target.value) })} /></label>
        <label>{t("ขอบกันชน (มม.)", "Margin (mm)")}<input type="number" min={0} className={inp} value={prefs.margin} onChange={(e) => setPrefs({ ...prefs, margin: Number(e.target.value) })} /></label>
      </div>
      <label className="block">{t("การหมุนชิ้น", "Rotation")}
        <select className={inp} value={prefs.rot} onChange={(e) => setPrefs({ ...prefs, rot: e.target.value as NestRotMode })}>
          <option value="grain">{t("ตามลอน (0° / 180°)", "Along flute (0° / 180°)")}</option>
          <option value="free">{t("หมุนได้ทุกทาง (90°)", "Any direction (90°)")}</option>
        </select>
      </label>
      <label className="block">{t("วิธีจัด", "Layout")}
        <select className={inp} value={prefs.mode} onChange={(e) => setPrefs({ ...prefs, mode: e.target.value as NestMode })}>
          <option value="die">{t("บล็อกเดียว — ผังเดียวทุกแผ่น", "One die — same layout every sheet")}</option>
          <option value="mixed">{t("ผสมคุ้มสุด — ตัดดิจิทัล/ไม่ใช้บล็อก", "Mixed — digital cutting / no die")}</option>
        </select>
      </label>
      <label className="block">{t("ยอดผลิต (ชุด)", "Quantity (sets)")}<input type="number" min={1} className={inp} value={sets} onChange={(e) => setSets(Math.max(0, Math.round(Number(e.target.value))))} /></label>
      {optIssues.map((x, i) => <div key={i} className="rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-700">{t(x.th, x.en)}</div>)}
    </div>
  );

  const sheetView = (
    <div className="flex h-full min-h-[220px] flex-col">
      <div className="relative min-h-0 flex-1 rounded-lg bg-slate-50 p-1.5">
        {pat ? (
          <svg viewBox={`0 0 ${sheet.w} ${sheet.h}`} className="mx-auto h-full max-h-[48vh] w-full" role="img" aria-label={t("ผังแผ่น", "Sheet layout")}>
            <rect x={0} y={0} width={sheet.w} height={sheet.h} fill="#fff" stroke="#94a3b8" strokeWidth={Math.max(2, sheet.w / 400)} strokeDasharray="12 8" />
            {pat.pieces.map((p, i) => (
              <g key={i}>
                <path d={[p.outline, ...p.holes].map((r) => r.map(([x, y], k) => `${k ? "L" : "M"}${x} ${y}`).join(" ") + " Z").join(" ")} fillRule="evenodd" fill={PART_FILL[p.code] ?? "#eef2ff"} stroke="#cf392c" strokeWidth={Math.max(1, sheet.w / 700)}><title>{partName(p.code)}</title></path>
                {p.creases.map(([a, b], k) => <line key={k} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#1164bb" strokeWidth={Math.max(0.8, sheet.w / 900)} strokeDasharray="6 4" />)}
              </g>
            ))}
          </svg>
        ) : <div className="flex h-full items-center justify-center text-xs text-slate-400">{busy ? t("กำลังจัดชิ้นลงแผ่น…", "Laying out pieces…") : err ?? t("ตั้งขนาดแผ่นเพื่อเริ่ม", "Set a sheet size to start")}</div>}
        {busy && pat && <div className="absolute right-2 top-2 flex items-center gap-1 rounded bg-white/90 px-2 py-0.5 text-[11px] text-slate-500"><Icon value="i:refresh" className="animate-spin" />{t("กำลังคิด…", "Working…")}</div>}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
        {boardParts(g.parts).map((p) => <span key={p.code} className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm border border-rose-400" style={{ background: PART_FILL[p.code] ?? "#eef2ff" }} />{t(p.th, p.en)}</span>)}
        {s && s.patterns.length > 1 && (
          <span className="ml-auto flex items-center gap-1">
            <button type="button" className="rounded border px-1" onClick={() => setView(Math.max(0, view - 1))} aria-label={t("ผังก่อนหน้า", "Previous layout")}>‹</button>
            {t(`ผัง ${view + 1}/${s.patterns.length} (×${pat?.count ?? 0} แผ่น)`, `Layout ${view + 1}/${s.patterns.length} (×${pat?.count ?? 0} sheets)`)}
            <button type="button" className="rounded border px-1" onClick={() => setView(Math.min(s.patterns.length - 1, view + 1))} aria-label={t("ผังถัดไป", "Next layout")}>›</button>
          </span>
        )}
      </div>
    </div>
  );

  const metrics = s && (
    <div className="space-y-1.5">
      <div className="grid grid-cols-2 gap-1.5">
        <Metric label={t(s.mode === "die" ? "ชุด/แผ่น" : "ชุด/แผ่น (เฉลี่ย)", s.mode === "die" ? "Sets / sheet" : "Sets / sheet (avg)")} value={String(s.setsPerSheet)} />
        <Metric label={t("ใช้กระดาษคุ้ม", "Board used")} value={`${s.efficiency}%`} />
        <Metric label={t("แผ่นที่ต้องใช้", "Sheets needed")} value={s.sheets.toLocaleString("en-US")} sub={cost && cost.extraSheets ? t(`+ เผื่อเสีย ${cost.extraSheets}`, `+ ${cost.extraSheets} spoilage`) : undefined} />
        <Metric label={t("เส้นตัด + พับ / ชุด", "Cut + crease / set")} value={`${round((set.cut + set.crease) / 1000, 2)} ${t("ม.", "m")}`} />
      </div>
      {s.fellBack && <p className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">{t("1 ชุดใหญ่กว่าแผ่นนี้ — จัดแบบผสม (ชิ้นของชุดเดียวอยู่หลายแผ่น) ให้แทน", "One set is larger than this sheet — switched to a mixed layout")}</p>}
      {s.mode === "mixed" && s.patterns.length > 1 && <p className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">{t(`ผสม ${s.patterns.length} แบบผัง — ถ้าทำบล็อก ต้องทำ ${s.patterns.length} อัน · ใช้บล็อกเดียวถ้าต้องการบล็อกอันเดียว`, `${s.patterns.length} layouts — a die per layout · pick "One die" for a single die`)}</p>}
      {s.failed.length > 0 && <p className="rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-700">{t("วางไม่ลงแผ่น: ", "Doesn't fit the sheet: ")}{s.failed.map(partName).join(", ")}</p>}
      {g.parts.some((p) => p.material) && <p className="text-[11px] text-slate-500">{t("ไม่จัดลงแผ่นกระดาษ (วัสดุแยก ตัดต่างหาก): ", "Cut separately (own material): ")}{g.parts.filter((p) => p.material).map((p) => `${t(p.th, p.en)} × ${p.perSet * sets}`).join(", ")}</p>}
      {s.approx && <p className="text-[11px] text-amber-700">{t("จำนวนแผ่นท้าย ๆ ประมาณจากพื้นที่ (งานใหญ่ คิดครบทุกแผ่นไม่ทัน)", "Last sheets estimated from area (large job)")}</p>}
    </div>
  );

  const costBox = !canCost ? (
    <div className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-2 text-[11px] text-slate-500"><Icon value="i:lock" />{t("ต้นทุนเห็นเฉพาะผู้มีสิทธิ์ดูต้นทุน", "Costs are visible only with cost permission")}</div>
  ) : (
    <div className="rounded-lg border border-slate-200 p-2 text-xs">
      <div className="mb-1 flex items-center justify-between">
        <span className="font-medium">{t(`ต้นทุน ${sets.toLocaleString("en-US")} ชุด`, `Cost for ${sets.toLocaleString("en-US")} sets`)}</span>
        <span className="flex items-center gap-2">
          <button type="button" onClick={() => void loadRates()} className="text-slate-400 hover:text-slate-700" aria-label={t("โหลดราคาใหม่", "Reload rates")} title={t("โหลดราคาใหม่", "Reload rates")}><Icon value="i:refresh" /></button>
          <Link href="/misc/box-studio/rates" target="_blank" className="flex items-center gap-1 text-[11px] text-indigo-600 hover:underline"><Icon value="i:table" />{t("ตารางราคา", "Rates")}</Link>
        </span>
      </div>
      {ratesErr && <p className="text-[11px] text-rose-600">{ratesErr}</p>}
      <label className="mb-1 flex items-center gap-1 text-[11px] text-slate-500">{t("ทำบล็อกแบบ", "Die block")}
        <select className="rounded border border-slate-200 px-1 py-0.5 text-[11px]" value={prefs.blockMode} onChange={(e) => setPrefs({ ...prefs, blockMode: e.target.value as "sheet" | "set" })}>
          <option value="sheet">{t("ทั้งแผ่นตามผัง", "Whole sheet layout")}</option>
          <option value="set">{t("1 ชุด", "One set")}</option>
        </select>
        <span className="tabular-nums">{round(blockLines.cut / 1000, 2)} + {round(blockLines.crease / 1000, 2)} {t("ม.", "m")}</span>
      </label>
      {!cost ? <p className="text-[11px] text-slate-400">{busy ? t("รอผลจัดแผ่น…", "Waiting for the layout…") : "—"}</p> : (
        <>
          {cost.lines.map((l) => (
            <div key={l.kind} className="flex items-center justify-between gap-2 border-b border-slate-100 py-0.5">
              <span className="min-w-0 truncate">
                {t(RATE_KINDS[l.kind].th, RATE_KINDS[l.kind].en)}
                {l.options.length > 1 ? (
                  <select className="ml-1 rounded border border-slate-200 px-1 text-[11px]" value={l.rateId ?? ""} onChange={(e) => setPick({ ...pick, [l.kind]: e.target.value })}>
                    {l.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                ) : null}
                <span className="ml-1 text-[11px] text-slate-400">{l.missing ? t("ยังไม่ตั้งราคา", "no price yet") : `${l.qty.toLocaleString("en-US")} × ${baht(l.price)} / ${t(PER_LABEL[l.per].th, PER_LABEL[l.per].en)}`}</span>
              </span>
              <span className={`tabular-nums ${l.missing ? "text-amber-600" : ""}`}>{l.missing ? "—" : baht(l.amount)}</span>
            </div>
          ))}
          {cost.spoilPct > 0 && <div className="py-0.5 text-[11px] text-slate-500">{t(`รวมเผื่อเสีย ${cost.spoilPct}% (+${cost.extraSheets} แผ่น)`, `Includes ${cost.spoilPct}% spoilage (+${cost.extraSheets} sheets)`)}</div>}
          <div className="flex justify-between pt-1 font-medium"><span>{t("รวมล็อต", "Lot total")}</span><span className="tabular-nums">฿{baht(cost.lot)}</span></div>
          <div className="flex justify-between font-medium"><span>{t("ต่อชุด", "Per set")}</span><span className="tabular-nums">฿{baht(cost.perSet)}</span></div>
          {cost.missing.includes("paper") && <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">{t(`ยังไม่มีราคากระดาษ "${doc.material}" ขนาด ${sheet.w} × ${sheet.h} — เพิ่มที่ตารางราคา`, `No board price for "${doc.material}" ${sheet.w} × ${sheet.h} — add it in Rates`)}</p>}
          {!rates.length && <p className="mt-1 text-[11px] text-slate-500">{t("ตารางราคายังว่าง — กรอกราคากระดาษ/พิมพ์/บล็อก/ปะกาว ที่ปุ่ม \"ตารางราคา\"", "The rate table is empty — add prices via \"Rates\"")}</p>}
        </>
      )}
    </div>
  );

  const exportsBox = (
    <div className="grid grid-cols-2 gap-1.5">
      <button type="button" disabled={!exportOk || !!exporting} onClick={sheetPdf} className={btn}><Icon value="i:file-type-pdf" />{t("ผังแผ่น PDF 1:1", "Sheet PDF 1:1")}</button>
      <button type="button" disabled={!exportOk || !!exporting} onClick={sheetDxfDl} className={btn}><Icon value="i:file-vector" />{t("ผังแผ่น DXF", "Sheet DXF")}</button>
      <button type="button" disabled={!exportOk || !!exporting} onClick={shopSheet} className={`${btn} col-span-2`}><Icon value="i:printer" />{exporting === "shop" ? t("กำลังทำ…", "Working…") : t("ใบสรุปส่งร้านทำบล็อก (A4)", "Block-shop summary (A4)")}</button>
      {!canExport && <p className="col-span-2 text-[11px] text-rose-600">{t("แก้ข้อผิดพลาดของแบบก่อน จึงส่งออกไฟล์ผลิตได้", "Fix the design problems before exporting")}</p>}
    </div>
  );

  const compareBox = (
    <div className="text-xs">
      <button type="button" onClick={runCompare} disabled={compare?.running} className={btn}><Icon value="i:layout-columns" />{compare?.running ? t("กำลังเทียบ…", "Comparing…") : t("เทียบทุกขนาดแผ่น", "Compare all sheet sizes")}</button>
      {compare && (
        <div className="mt-1.5 overflow-x-auto">
          <table className="w-full min-w-[300px] text-left">
            <thead className="text-[11px] text-slate-500"><tr><th className="py-0.5">{t("แผ่น", "Sheet")}</th><th className="text-right">{t("ชุด/แผ่น", "Sets/sh")}</th><th className="text-right">{t("แผ่น", "Sheets")}</th><th className="text-right">{t("คุ้ม", "Used")}</th>{canCost && <th className="text-right">{t("ต่อชุด", "Per set")}</th>}</tr></thead>
            <tbody>
              {compareRows.map(({ c, r, perSet }) => (
                <tr key={c.id} onClick={() => setPrefs({ ...prefs, sheetId: c.id, mode: "die" })} className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${c.id === sheet.id ? "bg-indigo-50" : ""}`}>
                  <td className="py-0.5">{t(c.th, c.en)}{c.id === bestId && <span className="ml-1 rounded bg-emerald-100 px-1 text-[10px] text-emerald-700">{t("คุ้มสุด", "Best")}</span>}</td>
                  {r.tooBig ? <td colSpan={canCost ? 4 : 3} className="text-right text-[11px] text-slate-400">{t("1 ชุดใหญ่กว่าแผ่น", "Set larger than sheet")}</td> : <>
                    <td className="text-right tabular-nums">{r.setsPerSheet}</td><td className="text-right tabular-nums">{r.sheets.toLocaleString("en-US")}</td><td className="text-right tabular-nums">{r.efficiency}%</td>
                    {canCost && <td className="text-right tabular-nums">{perSet != null ? `฿${baht(perSet)}` : <span className="text-[11px] text-slate-400">{t("ไม่มีราคา", "no price")}</span>}</td>}
                  </>}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-0.5 text-[11px] text-slate-400">{t("เทียบแบบบล็อกเดียว · กดแถวเพื่อใช้ขนาดนั้น · คุ้มสุด = ต่อชุดถูกสุด (ไม่มีราคา = กระดาษรวมน้อยสุด)", "One-die layouts · click a row to use it · best = lowest per set (or least board without prices)")}</p>
        </div>
      )}
    </div>
  );

  if (phone) {
    const tabs: { k: typeof mtab; th: string; en: string }[] = [{ k: "sheet", th: "แผ่น", en: "Sheet" }, { k: "cost", th: "ต้นทุน", en: "Cost" }, { k: "sheetdoc", th: "ส่งออก", en: "Export" }];
    return (
      <div className="space-y-2">
        <div className="flex gap-1">{tabs.map((x) => <button key={x.k} type="button" onClick={() => setMtab(x.k)} className={`flex-1 rounded-md px-2 py-1 text-xs ${mtab === x.k ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-600"}`}>{t(x.th, x.en)}</button>)}</div>
        <div className={mtab === "sheet" ? "space-y-2" : "hidden"}>{settings}<div className="h-[46vh]">{sheetView}</div>{metrics}</div>
        <div className={mtab === "cost" ? "space-y-2" : "hidden"}>{metrics}{costBox}{compareBox}</div>
        <div className={mtab === "sheetdoc" ? "space-y-2" : "hidden"}>{exportsBox}</div>
      </div>
    );
  }
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: "210px minmax(0,1fr) 280px" }}>
      <div>{settings}</div>
      <div className="min-h-[300px]">{sheetView}</div>
      <div className="space-y-2">{metrics}{costBox}{exportsBox}</div>
      <div style={{ gridColumn: "1 / -1" }}>{compareBox}</div>
    </div>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="rounded-lg bg-slate-50 px-2 py-1.5"><div className="text-[11px] text-slate-500">{label}</div><div className="text-sm font-semibold tabular-nums text-slate-800">{value}</div>{sub && <div className="text-[10px] text-slate-400">{sub}</div>}</div>;
}
