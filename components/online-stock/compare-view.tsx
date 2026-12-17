"use client";
/**
 * แท็บ "เทียบโปรแกรมเดิม" หน้าสต๊อกรวม (เจ้าของเลือก 2026-12-03 ข้อ 4) — อ่านอย่างเดียว ไม่ต้องใช้รหัส/API key
 *   Louis Montini = Zort · IG International = BigSeller → อัปโหลดไฟล์ Export (เลือกคอลัมน์รหัส + ยอด) → เทียบกับคลังออนไลน์
 *   ไม่ตรง → "ใช้ยอดนี้เป็นยอดตั้งต้น" ทีละตัว/หลายตัว (ปรับสต๊อก เหตุผล = ยอดตั้งต้น · ย้อนได้)
 *   ของกลาง: DataTable · ConfirmDialog · useToast · parseImportFile · ข้อมูล /api/online-stock/adjust (compare) · หน้าซิงค์สต๊อก BigSeller เดิมยังใช้ได้
 *   2026-12-17 (เจ้าของเลือก ข้อ 1-6): รหัสที่ "ไม่พบ SKU" → ตัดสิน 4 แบบ ยังใช้ (เปิด SkuMatchDialog จับคู่) / เลิกขาย / ไม่ใช่สินค้าขาย / ไว้ก่อน
 *     หลักฐาน (อยู่บนร้านไหน · ขาย 30 วัน · ยอดในไฟล์) + คำแนะนำ + SKU ที่เดา · ตั้งเลิกขายทีละชุด · ชื่อสินค้าจากไฟล์ · ส่งออก = ปุ่ม Export ของตาราง
 *     จำคำตัดสิน (ตาราง stock_compare_decisions) — เลิกขาย/ไม่ใช่สินค้า ไม่นับใน % ตรง · ทุกครั้งย้อนกลับได้จากแจ้งผลมุมจอ · กติกา lib/stock-compare-decision
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { ConfirmDialog } from "@/components/modal";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { parseImportFile, type ParsedFile } from "@/lib/import";
import type { CompareRow, CompareSummary, CompareTool } from "@/lib/stock-compare-server";
import { SkuMatchDialog } from "@/components/sku-matcher";
import { DECISIONS, decisionLabel, isSkipped, canAutoStop, pctSame, type Decision } from "@/lib/stock-compare-decision";
import { postAdjust } from "./adjust-modal";

const n0 = (n: number) => n.toLocaleString("th-TH");
const when = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString(tr("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "";
const TOOLS: { key: CompareTool; label: string; brand: string }[] = [{ key: "zort", label: "Zort", brand: "Louis Montini" }, { key: "bigseller", label: "BigSeller", brand: "IG International" }];
type Row = CompareRow & Record<string, unknown> & { key: string; status_text: string; evidence_text: string };
type Filter = "diff" | "same" | "no_sku" | "all";
/** กลุ่มย่อยของ "ไม่พบ SKU" (ข้อ 1) */
type Sub = "undecided" | Decision;
const subOf = (r: CompareRow): Sub => r.decision ?? "undecided";
/** สรุปใหม่จากแถว (หลังตัดสิน/จับคู่ในหน้า ไม่ต้องเทียบใหม่) */
function summarize(rows: CompareRow[], base: CompareSummary): CompareSummary {
  const same = rows.filter((r) => r.status === "same").length, diff = rows.filter((r) => r.status === "diff").length;
  const skipped = rows.filter((r) => r.status === "no_sku" && isSkipped(r.decision)).length;
  return { ...base, total: rows.length, same, diff, skipped, no_sku: rows.filter((r) => r.status === "no_sku").length - skipped, pct_same: pctSame(same, rows.length, skipped) };
}
const guess = (headers: string[], re: RegExp) => headers.find((h) => re.test(h.trim())) ?? "";

export function OnlineStockCompareView({ onChanged }: { onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const t = useT();
  const canAdjust = can("stock.adjust");
  const fileRef = useRef<HTMLInputElement>(null);
  const [tool, setTool] = useState<CompareTool>("zort");
  const [parsed, setParsed] = useState<(ParsedFile & { name: string }) | null>(null);
  const [codeCol, setCodeCol] = useState(""); const [qtyCol, setQtyCol] = useState(""); const [nameCol, setNameCol] = useState("");
  const [sub, setSub] = useState<Sub>("undecided");
  const [matchFor, setMatchFor] = useState<Row | null>(null);
  const [autoStopAsk, setAutoStopAsk] = useState<Row[] | null>(null);
  const [sugAsk, setSugAsk] = useState<Row[] | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [summary, setSummary] = useState<CompareSummary | null>(null);
  const [last, setLast] = useState<Partial<Record<CompareTool, CompareSummary>>>({});
  const [filter, setFilter] = useState<Filter>("diff");
  const [busy, setBusy] = useState(false);
  const [useAsk, setUseAsk] = useState<Row[] | null>(null);
  const [useProg, setUseProg] = useState<{ done: number; total: number } | null>(null);
  const [resetKey, setResetKey] = useState(0);

  useEffect(() => { void apiFetch("/api/online-stock/adjust").then((r) => r.json()).then((j) => setLast(j.compare ?? {})).catch(() => {}); }, []);

  const onFile = async (f: File) => {
    setBusy(true); setRows(null); setSummary(null);
    try {
      const p = await parseImportFile(f, { detectHeader: true });
      if (!p.rows.length) throw new Error(t("ไฟล์ไม่มีรายการ", "The file has no rows"));
      setParsed({ ...p, name: f.name });
      setCodeCol(guess(p.headers, /^(sku|seller ?sku|รหัส|รหัสสินค้า|รหัส sku|product ?code|code|merchant ?sku)$/i) || guess(p.headers, /sku|รหัส/i));
      setQtyCol(guess(p.headers, /^(พร้อมขาย|available|available ?stock|คงเหลือ|stock|qty|quantity|จำนวน|ยอด)$/i) || guess(p.headers, /พร้อมขาย|available|คงเหลือ|stock/i));
      setNameCol(guess(p.headers, /^(ชื่อ|ชื่อสินค้า|product ?name|name|item ?name|ชื่อรายการ)$/i) || guess(p.headers, /ชื่อสินค้า|product ?name/i));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("อ่านไฟล์ไม่สำเร็จ", "Couldn't read the file")); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  /** ข้อความผล + หลักฐาน (ใช้ทั้งในตาราง การ์ดมือถือ และไฟล์ส่งออก) */
  const decorate = (r: CompareRow): Row => {
    const status_text = r.status === "same" ? t("ตรง", "Match")
      : r.status === "diff" ? t(`ต่าง ${r.diff! > 0 ? "+" : ""}${n0(r.diff!)}`, `Diff ${r.diff! > 0 ? "+" : ""}${n0(r.diff!)}`)
      : r.decision === "use" && r.sku_code ? t(`จับคู่แล้ว → ${r.sku_code} (เทียบใหม่เพื่อดูยอด)`, `Matched → ${r.sku_code} (compare again to see stock)`)
      : r.decision ? decisionLabel(r.decision) + (r.decision === "use" ? t(" · รอจับคู่", " · to match") : "")
      : t("ไม่พบ SKU ในระบบ", "SKU not in system");
    const evidence_text = r.status !== "no_sku" || isSkipped(r.decision) ? ""
      : [r.shops?.length ? t(`ขายอยู่: ${r.shops.join(", ")}${r.open ? "" : " (ปิดขาย)"}`, `On: ${r.shops.join(", ")}${r.open ? "" : " (closed)"}`) : t("ไม่อยู่บนร้าน", "Not on any shop"),
        r.sold_30 ? t(`ขาย 30 วัน ${n0(r.sold_30)}`, `Sold 30d ${n0(r.sold_30)}`) : ""].filter(Boolean).join(" · ");
    return { ...r, key: r.code, status_text, evidence_text };
  };

  /** บันทึกคำตัดสิน (ข้อ 1) — อัปเดตแถวในหน้า + แจ้งผลมีปุ่มย้อนกลับ */
  const decide = async (items: { row: Row; decision: Decision | null; sku_id?: string | null; sku_code?: string | null }[], msg?: string) => {
    if (!items.length) return;
    setBusy(true);
    try {
      const j = await postAdjust({ action: "decide", tool, items: items.map((x) => ({ code: x.row.code, decision: x.decision, sku_id: x.sku_id ?? null, name: x.row.name ?? null })) }) as { saved: number; previous: { code: string; decision: Decision | null; sku_id: string | null }[] };
      const next = new Map(items.map((x) => [x.row.code, x]));
      const apply = (src: Row[], upd: Map<string, { decision: Decision | null; sku_id?: string | null; sku_code?: string | null }>) => src.map((r) => {
        const u = upd.get(r.code); if (!u || r.status !== "no_sku") return r;
        return decorate({ ...r, decision: u.decision, sku_id: u.decision === "use" ? u.sku_id ?? null : null, sku_code: u.decision === "use" ? u.sku_code ?? null : null });
      });
      const prevRows = rows ?? [];
      const updated = apply(prevRows, next);
      setRows(updated); if (summary) setSummary(summarize(updated, summary));
      const label = msg ?? (items[0].decision ? t(`ตั้งเป็น "${decisionLabel(items[0].decision)}" ${n0(items.length)} รายการ`, `Marked ${n0(items.length)} as "${decisionLabel(items[0].decision)}"`) : t(`ล้างคำตัดสิน ${n0(items.length)} รายการ`, `Cleared ${n0(items.length)} decisions`));
      toast.undo(label, async () => {
        await postAdjust({ action: "decide", tool, undo: true, items: j.previous });
        const back = new Map(prevRows.filter((r) => next.has(r.code)).map((r) => [r.code, { decision: r.decision ?? null, sku_id: r.sku_id, sku_code: r.sku_code }]));
        setRows((cur) => { const v = apply(cur ?? [], back); setSummary((s) => (s ? summarize(v, s) : s)); return v; });
        toast.success(t("ย้อนกลับแล้ว", "Undone"));
      }, { ms: 10000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); throw e; }
    finally { setBusy(false); }
  };
  /** กดปุ่มตัดสินในแถว: ยังใช้ = บันทึกแล้วเปิดป๊อปจับคู่ SKU ต่อเลย */
  const onDecide = (r: Row, d: Decision) => {
    if (r.decision === d && d !== "use") { void decide([{ row: r, decision: null }]).catch(() => {}); return; }
    if (d === "use") { if (r.decision !== "use") void decide([{ row: r, decision: "use" }]).catch(() => {}); setMatchFor(r); return; }
    void decide([{ row: r, decision: d }]).catch(() => {});
  };

  const run = async () => {
    if (!parsed || !codeCol || !qtyCol) { toast.error(t("เลือกคอลัมน์รหัสและยอดก่อน", "Pick the code and quantity columns first")); return; }
    setBusy(true);
    try {
      // ช่องยอดว่าง/ไม่ใช่ตัวเลข = ข้ามแถวนั้น (เดิมนับเป็น 0 → ขึ้น "ไม่ตรง" ผิด ๆ และกดใช้ยอดแล้วสต๊อกกลายเป็น 0)
      const all = parsed.rows.map((r) => { const raw = String(r[qtyCol] ?? "").replace(/,/g, "").trim(); return { code: String(r[codeCol] ?? "").trim(), qty: raw === "" ? NaN : Number(raw), name: nameCol ? String(r[nameCol] ?? "").trim() || null : null }; }).filter((r) => r.code);
      const data = all.filter((r) => Number.isFinite(r.qty));
      if (!data.length) throw new Error(t("คอลัมน์ยอดว่างทุกแถว — เลือกคอลัมน์ยอดใหม่", "The quantity column is empty in every row — pick another column"));
      if (data.length < all.length) toast.info(t(`ข้าม ${n0(all.length - data.length)} แถวที่ช่องยอดว่างหรือไม่ใช่ตัวเลข`, `Skipped ${n0(all.length - data.length)} rows with an empty or non-numeric quantity`));
      const j = await postAdjust({ action: "compare", tool, rows: data, file: parsed.name }) as { rows: CompareRow[]; summary: CompareSummary };
      setRows(j.rows.map(decorate));
      setSummary(j.summary); setLast((p) => ({ ...p, [tool]: j.summary })); setFilter(j.summary.diff ? "diff" : "all"); setSub("undecided"); setResetKey((k) => k + 1);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เทียบไม่สำเร็จ", "Couldn't compare")); }
    finally { setBusy(false); }
  };

  const USE_CHUNK = 250;
  const useExternal = async (rs: Row[]) => {
    const lines = rs.filter((r) => r.sku_id && r.status === "diff" && r.ext >= 0).map((r) => ({ sku_id: r.sku_id, warehouse: "WH-ONLINE", mode: "set", qty: Math.max(0, Math.floor(r.ext)) }));
    if (!lines.length) return;
    // ส่งทีละก้อน (2026-12-17): server ตั้งทีละบรรทัด + จำกัด 60 วิ → หลายพันรายการทีเดียวจะหลุดกลางทางและย้อนไม่ได้
    //   แต่ละก้อน = 1 ชุดใน ledger · ปุ่มย้อนในแจ้งผล = ย้อนทุกก้อน (จากก้อนล่าสุด) · ก้อนไหนล้ม หยุด แจ้งว่าตั้งไปแล้วเท่าไหร่
    setBusy(true); setUseProg({ done: 0, total: lines.length });
    const codeOf = new Map(rs.filter((r) => r.sku_id).map((r) => [r.sku_id as string, r.sku_code ?? r.code]));
    const batches: string[] = []; const doneIds = new Set<string>(); let applied = 0; let failed: string | null = null;
    for (let i = 0; i < lines.length; i += USE_CHUNK) {
      const part = lines.slice(i, i + USE_CHUNK);
      try {
        const j = await postAdjust({ action: "apply", reason: "opening", note: `ยอดจาก ${TOOLS.find((o) => o.key === tool)?.label}`, source: "compare", lines: part }) as { batch: string | null; applied: number; skipped: { code: string; error: string }[] };
        if (j.batch) batches.push(j.batch);
        applied += j.applied;
        const bad = new Set(j.skipped.map((s) => s.code));
        for (const l of part) if (l.sku_id && !bad.has(codeOf.get(l.sku_id) ?? "")) doneIds.add(l.sku_id);
      } catch (e) { failed = e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save"); break; }
      setUseProg({ done: Math.min(lines.length, i + USE_CHUNK), total: lines.length });
    }
    setRows((p) => (p ?? []).map((r) => r.sku_id && doneIds.has(r.sku_id) ? { ...r, erp: r.ext, diff: 0, status: "same", status_text: t("ตรง (เพิ่งตั้งยอด)", "Match (just set)") } : r));
    if (batches.length) {
      const undoAll = async () => {
        try { for (const b of [...batches].reverse()) await postAdjust({ action: "undo", batch: b }); toast.success(t("ย้อนกลับแล้ว", "Undone")); onChanged(); }
        catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนไม่สำเร็จ — ย้อนต่อได้ที่ประวัติปรับสต๊อก", "Couldn't undo — continue from the adjustment history")); }
      };
      const msg = failed
        ? t(`ตั้งยอดไปแล้ว ${n0(applied)} จาก ${n0(lines.length)} รายการ แล้วหยุด: ${failed} · กดอีกครั้งเพื่อทำต่อ`, `Set ${n0(applied)} of ${n0(lines.length)} items, then stopped: ${failed} · press again to continue`)
        : t(`ตั้งยอดตามโปรแกรมเดิมแล้ว ${n0(applied)} รายการ`, `Set ${n0(applied)} items to the old program's stock`);
      toast.undo(msg, undoAll, { ms: 15_000 });
    } else if (failed) toast.error(failed);
    onChanged();
    setBusy(false); setUseProg(null); setUseAsk(null);
  };

  const shown = useMemo(() => (rows ?? []).filter((r) => filter === "all" || (r.status === filter && (filter !== "no_sku" || subOf(r) === sub))), [rows, filter, sub]);
  const subCount = useMemo(() => { const c: Record<Sub, number> = { undecided: 0, use: 0, stop: 0, non: 0, later: 0 }; for (const r of rows ?? []) if (r.status === "no_sku") c[subOf(r)]++; return c; }, [rows]);
  const autoStop = useMemo(() => (rows ?? []).filter((r) => r.status === "no_sku" && canAutoStop(r)), [rows]);
  const noSkuView = filter === "no_sku";
  // ค่าคงที่ต่อแถว (ป๊อปจับคู่มี useEffect([item]) — object ใหม่ทุกรอบ = รีเซ็ตป๊อป)
  const matchItem = useMemo(() => matchFor ? { code: matchFor.code, label: matchFor.name ?? null, source: `${TOOLS.find((o) => o.key === tool)?.label} · ${TOOLS.find((o) => o.key === tool)?.brand}`, suggestion: matchFor.suggestion ? { sku_id: matchFor.suggestion.sku_id, code: matchFor.suggestion.code, color: matchFor.suggestion.color, confidence: matchFor.suggestion.confidence, why: t(matchFor.suggestion.why, matchFor.suggestion.why_en) } : null, current: matchFor.sku_id && matchFor.sku_code ? { sku_id: matchFor.sku_id, code: matchFor.sku_code } : null } : null, [matchFor, tool, t]);
  const conf = (c: string) => c === "high" ? t("มั่นใจ", "Sure") : c === "medium" ? t("น่าจะใช่", "Likely") : t("เดา", "Guess");
  const cols: ColumnDef<Row>[] = [
    { id: "code", accessorKey: "code", header: t("รหัสในโปรแกรมเดิม", "Code in old program"), size: 200, cell: ({ row }) => { const r = row.original; return (
      <div className="min-w-0">
        <div className="font-mono text-xs">{r.code}</div>
        {r.name && <div className="truncate text-[11px] text-slate-500" title={r.name}>{r.name}</div>}
        {r.sku_code && r.sku_code !== r.code && <div className="text-[11px] text-slate-400">→ {r.sku_code}</div>}
        {r.status === "no_sku" && !r.sku_code && r.suggestion && <div className="text-[11px] text-blue-700" title={t(r.suggestion.why, r.suggestion.why_en)}>{t("เดา", "Guess")}: {r.suggestion.code} · {conf(r.suggestion.confidence)}</div>}
      </div>); } },
    { id: "erp", accessorKey: "erp", header: t("ในระบบ (คลังออนไลน์)", "System (online warehouse)"), size: 120, cell: ({ row }) => row.original.erp == null ? <span className="text-slate-300">–</span> : <span className="tabular-nums">{n0(row.original.erp)}</span> },
    { id: "ext", accessorKey: "ext", header: TOOLS.find((o) => o.key === tool)?.label ?? t("โปรแกรมเดิม", "Old program"), size: 100, cell: ({ row }) => <span className="tabular-nums">{n0(row.original.ext)}</span> },
    { id: "status_text", accessorKey: "status_text", header: t("ผล", "Result"), size: 150, cell: ({ row }) => { const r = row.original; return <span className={`rounded px-1.5 py-px text-[11px] ${r.status === "same" ? "bg-emerald-50 text-emerald-700" : r.status === "diff" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-500"}`}>{r.status_text}</span>; } },
    ...(noSkuView ? [
      { id: "evidence_text", accessorKey: "evidence_text", header: t("ยังขายอยู่ไหม", "Still selling?"), size: 190, cell: ({ row }) => { const r = row.original; if (isSkipped(r.decision)) return <span className="text-slate-300">–</span>; return (
        <div className="text-[11px]">
          <div className={r.shops?.length ? "text-emerald-700" : "text-slate-400"}>{r.evidence_text}</div>
          {r.recommend && !r.decision && <span className={`mt-0.5 inline-block rounded px-1.5 py-px ${r.recommend === "use" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{r.recommend === "use" ? t("แนะนำ: ยังใช้", "Suggest: still used") : t("แนะนำ: น่าจะเลิก", "Suggest: likely discontinued")}</span>}
        </div>); } },
      ...(canAdjust ? [{ id: "decide", header: t("ตัดสิน", "Decide"), size: 300, enableSorting: false, cell: ({ row }: { row: { original: Row } }) => { const r = row.original; return (
        <div className="flex flex-wrap gap-1">
          {DECISIONS.map((d) => <button key={d} type="button" disabled={busy} onClick={() => onDecide(r, d)} className={`rounded border px-2 py-0.5 text-[11px] disabled:opacity-50 ${r.decision === d ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{d === "use" ? (r.decision === "use" ? t("จับคู่ SKU", "Match SKU") : t("ยังใช้ → จับคู่", "Still used → match")) : decisionLabel(d)}</button>)}
        </div>); } } as ColumnDef<Row>] : []),
    ] as ColumnDef<Row>[] : []),
  ];
  const actions: RowAction<Row>[] = canAdjust ? [{ id: "use", label: t("ใช้ยอดนี้", "Use this stock"), showLabel: true, defaultPlacement: "inline", onClick: (r) => setUseAsk([r]), show: (r) => r.status === "diff" && !!r.sku_id }] : [];
  const noSkuOf = (rs: Row[]) => rs.filter((r) => r.status === "no_sku");
  const bulk: BulkAction<Row>[] = !canAdjust ? [] : noSkuView ? [
    ...DECISIONS.filter((d) => d !== "use").map((d): BulkAction<Row> => ({ label: t(`ตั้งเป็น "${decisionLabel(d)}"`, `Mark as "${decisionLabel(d)}"`), onClick: (rs) => void decide(noSkuOf(rs).map((row) => ({ row, decision: d }))).catch(() => {}) })),
    { label: t("ยังใช้ · จับคู่ตาม SKU ที่เดา", "Still used · match to guessed SKU"), keepSelection: true, onClick: (rs) => { const x = noSkuOf(rs).filter((r) => r.suggestion && !r.sku_code); if (x.length) setSugAsk(x); else toast.info(t("แถวที่เลือกไม่มี SKU ที่เดาไว้", "None of the selected rows has a guessed SKU")); } },
    { label: t("ล้างคำตัดสิน", "Clear decision"), onClick: (rs) => void decide(noSkuOf(rs).filter((r) => r.decision).map((row) => ({ row, decision: null }))).catch(() => {}) },
  ] : [{ label: t("ใช้ยอดนี้ทั้งหมด", "Use this stock for all"), keepSelection: true, onClick: (rs) => { const x = rs.filter((r) => r.status === "diff" && r.sku_id); if (x.length) setUseAsk(x); } }];
  const chip = (f: Filter, label: string, n: number) => (
    <button key={f} type="button" onClick={() => { setFilter(f); setResetKey((k) => k + 1); }} className={`rounded-full border px-3 py-1 text-xs ${filter === f ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{label} {n0(n)}</button>
  );

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          {TOOLS.map((o) => (
            <button key={o.key} type="button" onClick={() => { setTool(o.key); setRows(null); setSummary(null); }} className={`rounded-lg border px-3 py-1.5 text-left text-sm ${tool === o.key ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <span className="font-medium">{o.label}</span> <span className="text-xs text-slate-500">· {o.brand}</span>
              {last[o.key] && <span className="block text-[11px] text-slate-400">{t(`เทียบล่าสุด ${when(last[o.key]!.at)} · ตรง ${last[o.key]!.pct_same}%`, `Last compared ${when(last[o.key]!.at)} · ${last[o.key]!.pct_same}% match`)}</span>}
            </button>
          ))}
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); }} />
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="ml-auto h-9 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t("อัปโหลดไฟล์ Export จาก", "Upload export file from")} {TOOLS.find((o) => o.key === tool)?.label}</button>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">{t(`อ่านอย่างเดียว ไม่ส่งอะไรไปที่ ${TOOLS.find((o) => o.key === tool)?.label} · ไฟล์ต้องมีคอลัมน์รหัสสินค้า + ยอดพร้อมขาย`, `Read only — nothing is sent to ${TOOLS.find((o) => o.key === tool)?.label} · The file needs a product code column + an available stock column`)}{tool === "bigseller" && <> · {t("หรือใช้", "or use the old")} <Link href="/master/stock-sync" className="underline">{t("หน้าซิงค์สต๊อก BigSeller", "BigSeller stock sync page")}</Link>{t(" เดิม", "")}</>}</p>
        {parsed && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
            <span className="font-medium">{parsed.name}</span><span className="text-slate-500">({n0(parsed.rows.length)} {t("แถว", "rows")})</span>
            <label className="ml-2">{t("คอลัมน์รหัส", "Code column")}</label>
            <select value={codeCol} onChange={(e) => setCodeCol(e.target.value)} className="h-8 rounded border border-slate-300 bg-white px-1">{["", ...parsed.headers].map((h) => <option key={h} value={h}>{h || t("เลือก…", "Choose…")}</option>)}</select>
            <label>{t("คอลัมน์ยอด", "Quantity column")}</label>
            <select value={qtyCol} onChange={(e) => setQtyCol(e.target.value)} className="h-8 rounded border border-slate-300 bg-white px-1">{["", ...parsed.headers].map((h) => <option key={h} value={h}>{h || t("เลือก…", "Choose…")}</option>)}</select>
            <label>{t("คอลัมน์ชื่อ", "Name column")}</label>
            <select value={nameCol} onChange={(e) => setNameCol(e.target.value)} className="h-8 rounded border border-slate-300 bg-white px-1">{["", ...parsed.headers].map((h) => <option key={h} value={h}>{h || t("ไม่ใช้", "None")}</option>)}</select>
            <button type="button" disabled={busy || !codeCol || !qtyCol} onClick={() => void run()} className="ml-auto h-8 rounded bg-slate-800 px-3 font-medium text-white disabled:opacity-50">{busy ? t("กำลังเทียบ…", "Comparing…") : t("เทียบยอด", "Compare")}</button>
          </div>
        )}
      </div>

      {summary && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[[t("ตรงกัน", "Match"), summary.same, `${summary.pct_same}%`], [t("ไม่ตรง", "Mismatch"), summary.diff, ""], [t("ไม่พบ SKU ในระบบ", "SKU not in system"), summary.no_sku, ""], [t("ทั้งหมดในไฟล์", "Total in file"), summary.total, ""]].map(([l, v, s]) => (
              <div key={String(l)} className="rounded-lg border border-slate-200 bg-white px-3 py-2"><div className="text-xl font-semibold tabular-nums text-slate-900">{n0(Number(v))} <span className="text-xs font-normal text-slate-400">{s}</span></div><div className="text-[11px] text-slate-500">{l}</div></div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">{chip("diff", t("ไม่ตรง", "Mismatch"), summary.diff)}{chip("same", t("ตรง", "Match"), summary.same)}{chip("no_sku", t("ไม่พบ SKU", "No SKU"), summary.no_sku)}{chip("all", t("ทั้งหมด", "All"), summary.total)}</div>
          {noSkuView && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2">
                <span className="mr-1 text-xs text-slate-500">{t("ไม่พบ SKU แยกเป็น:", "No SKU by decision:")}</span>
                {(["undecided", "use", "later", "stop", "non"] as Sub[]).map((s) => (
                  <button key={s} type="button" onClick={() => { setSub(s); setResetKey((k) => k + 1); }} className={`rounded-full border px-2.5 py-0.5 text-xs ${sub === s ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                    {s === "undecided" ? t("ยังไม่ตัดสิน", "Undecided") : s === "use" ? t("ยังใช้ · รอจับคู่", "Still used · to match") : decisionLabel(s)} {n0(subCount[s])}
                  </button>
                ))}
              </div>
              {canAdjust && autoStop.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-xs text-slate-600">
                  <span>{t(`แนะนำ: ${n0(autoStop.length)} ตัว ยอดใน ${TOOLS.find((o) => o.key === tool)?.label} = 0 · ไม่อยู่บนร้านไหน · ไม่มีขาย 30 วัน`, `Suggested: ${n0(autoStop.length)} codes with 0 stock in ${TOOLS.find((o) => o.key === tool)?.label}, on no shop, no sales in 30 days`)}</span>
                  <button type="button" disabled={busy} onClick={() => setAutoStopAsk(autoStop)} className="ml-auto h-7 rounded border border-slate-300 bg-white px-2.5 font-medium hover:bg-slate-50 disabled:opacity-50">{t(`ตั้งเป็น "เลิกขาย" ทั้งหมด…`, `Mark all as "Discontinued"…`)}</button>
                </div>
              )}
              {(sub === "stop" || sub === "non") && subCount[sub] > 0 && <p className="text-[11px] text-slate-500">{t(`กลุ่มนี้ไม่นับใน % ตรง และไม่ขึ้นในกลุ่มยังไม่ตัดสินรอบหน้า · กดปุ่มส่งออกของตาราง ได้ไฟล์ไปปิด/ลบใน ${TOOLS.find((o) => o.key === tool)?.label} เอง (ระบบนี้ไม่แก้ ${TOOLS.find((o) => o.key === tool)?.label})`, `Not counted in the match % and won't show as undecided next time · Use the table's export button to get a file for closing/deleting them in ${TOOLS.find((o) => o.key === tool)?.label} yourself (this system doesn't change ${TOOLS.find((o) => o.key === tool)?.label})`)}</p>}
            </div>
          )}
          <DataTable<Row> data={shown} columns={cols} rowActions={actions} bulkActions={bulk} selectable={canAdjust} selectionResetKey={resetKey} bulkUnit={t("รายการ", "items")} bulkRowLabel={(r) => r.code}
            emptyMessage={t("ไม่มีรายการในกลุ่มนี้", "No items in this group")} searchPlaceholder={t("ค้นรหัส", "Search code")} searchableKeys={["code", "sku_code", "name"]} tableId="stock-compare" exportFilename={`stock-compare-${tool}`} exportEntityType="stock_compare" pageSize={50}
            enableCards cardConfig={{ primary: "code", subtitle: "status_text", metrics: noSkuView ? ["ext", "evidence_text"] : ["erp", "ext"] }} />
          <p className="text-[11px] text-slate-400">{t("\"ไม่พบ SKU\" = รหัสในโปรแกรมเดิมยังไม่ได้จับคู่ — กด \"ยังใช้ → จับคู่\" เลือก SKU ได้เลย หรือตั้งเป็นเลิกขาย/ไม่ใช่สินค้าขาย (ไม่นับใน % ตรง) · ทุกการตัดสินย้อนกลับได้ · ใช้ยอดโปรแกรมเดิม = ตั้งยอดคลังออนไลน์ให้เท่ากัน (เหตุผล: ยอดตั้งต้น · ย้อนได้)", "\"No SKU\" = the old program's code isn't matched yet — press \"Still used → match\" to pick a SKU, or mark it Discontinued / Not a product (not counted in the match %) · Every decision can be undone · Use old program's stock = set the online warehouse stock to the same number (reason: opening stock · can be undone)")}</p>
        </>
      )}

      <ConfirmDialog open={!!useAsk} onClose={() => setUseAsk(null)} loading={busy} title={t(`ตั้งยอด ${n0(useAsk?.length ?? 0)} รายการตามโปรแกรมเดิม?`, `Set ${n0(useAsk?.length ?? 0)} items to the old program's stock?`)} requireTyped={(useAsk?.length ?? 0) > 50 ? t("ยืนยัน", "CONFIRM") : undefined}
        message={useProg ? t(`กำลังตั้งยอด ${n0(useProg.done)} / ${n0(useProg.total)} รายการ… อย่าปิดหน้านี้`, `Setting ${n0(useProg.done)} / ${n0(useProg.total)} items… keep this page open`)
          : t("ตั้งยอดคลังออนไลน์ให้เท่ากับยอดในโปรแกรมเดิม (เหตุผล: ยอดตั้งต้น ย้ายระบบ) · เฉพาะแถวที่ยอดต่าง · ลงประวัติ · ย้อนทั้งหมดได้ · ไม่ส่งอะไรขึ้นร้าน", "Sets the online warehouse stock to match the old program (reason: opening stock, migration) · only rows that differ · Logged in history · Undo all of it · Nothing is sent to the shops")}
        confirmText={t("ตั้งยอด", "Set stock")} onConfirm={() => void useExternal(useAsk ?? [])} />

      {/* ข้อ 3: ตั้งเลิกขายทีละชุด (ดูตัวอย่างก่อนยืนยัน · ย้อนได้) */}
      <ConfirmDialog open={!!autoStopAsk} onClose={() => setAutoStopAsk(null)} loading={busy} requireTyped={(autoStopAsk?.length ?? 0) > 50 ? t("ยืนยัน", "CONFIRM") : undefined}
        title={t(`ตั้ง ${n0(autoStopAsk?.length ?? 0)} รหัสเป็น "เลิกขายแล้ว"?`, `Mark ${n0(autoStopAsk?.length ?? 0)} codes as "Discontinued"?`)}
        message={<div className="space-y-2 text-sm">
          <p>{t("ทุกตัว: ยอดในไฟล์ = 0 · ไม่อยู่บนร้านไหน · ไม่มีขาย 30 วัน · ไม่นับใน % ตรงอีก · เปลี่ยนใจได้ในกลุ่ม \"เลิกขายแล้ว\" · ย้อนทั้งชุดได้จากแจ้งผลมุมจอ", "Each one: 0 in the file · on no shop · no sales in 30 days · No longer counted in the match % · Change your mind in the \"Discontinued\" group · Undo the whole batch from the corner notice")}</p>
          <div className="max-h-40 overflow-auto rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-600">{(autoStopAsk ?? []).slice(0, 30).map((r) => <div key={r.code}>{r.code}{r.name ? ` · ${r.name}` : ""}</div>)}{(autoStopAsk?.length ?? 0) > 30 && <div>{t(`…และอีก ${n0((autoStopAsk?.length ?? 0) - 30)} ตัว`, `…and ${n0((autoStopAsk?.length ?? 0) - 30)} more`)}</div>}</div>
        </div>}
        confirmText={t("ตั้งเป็นเลิกขาย", "Mark discontinued")} onConfirm={() => { const x = autoStopAsk ?? []; void decide(x.map((row) => ({ row, decision: "stop" as const }))).then(() => setAutoStopAsk(null), () => {}); }} />

      {/* ข้อ 6: จับคู่ตาม SKU ที่เดา หลายตัวทีเดียว */}
      <ConfirmDialog open={!!sugAsk} onClose={() => setSugAsk(null)} loading={busy} requireTyped={(sugAsk?.length ?? 0) > 50 ? t("ยืนยัน", "CONFIRM") : undefined}
        title={t(`จับคู่ ${n0(sugAsk?.length ?? 0)} รหัสตาม SKU ที่เดา?`, `Match ${n0(sugAsk?.length ?? 0)} codes to the guessed SKU?`)}
        message={<div className="space-y-2 text-sm">
          <p>{t("ตั้งเป็น \"ยังใช้\" + จับคู่ SKU ตามที่ระบบเดา · กดเทียบใหม่เพื่อดูยอด · ย้อนทั้งชุดได้", "Marks them \"Still used\" and matches the guessed SKU · Compare again to see stock · Undo the whole batch")}</p>
          <div className="max-h-40 overflow-auto rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-600">{(sugAsk ?? []).slice(0, 30).map((r) => <div key={r.code}>{r.code} → {r.suggestion?.code} <span className="font-sans text-slate-400">({conf(r.suggestion?.confidence ?? "low")})</span></div>)}{(sugAsk?.length ?? 0) > 30 && <div>{t(`…และอีก ${n0((sugAsk?.length ?? 0) - 30)} ตัว`, `…and ${n0((sugAsk?.length ?? 0) - 30)} more`)}</div>}</div>
        </div>}
        confirmText={t("จับคู่", "Match")} onConfirm={() => { const x = sugAsk ?? []; void decide(x.map((row) => ({ row, decision: "use" as const, sku_id: row.suggestion!.sku_id, sku_code: row.suggestion!.code })), t(`จับคู่ตามที่เดาแล้ว ${n0(x.length)} รายการ`, `Matched ${n0(x.length)} to guessed SKUs`)).then(() => setSugAsk(null), () => {}); }} />

      {/* ยังใช้ → จับคู่ SKU (ของกลาง SkuMatchDialog: ยืนยันที่เดา / เลือกเอง / สร้าง SKU ใหม่) */}
      <SkuMatchDialog item={matchItem}
        title={t("ยังใช้ — จับคู่กับ SKU ในระบบ", "Still used — match to a system SKU")}
        onClose={() => setMatchFor(null)}
        onMatch={async (skuId, skuCode) => { const r = matchFor!; await decide([{ row: r, decision: "use", sku_id: skuId, sku_code: skuCode }], t(`จับคู่ ${r.code} → ${skuCode} แล้ว`, `Matched ${r.code} → ${skuCode}`)); setMatchFor(null); }}
        onIgnore={async () => { const r = matchFor!; await decide([{ row: r, decision: "stop" }]); setMatchFor(null); }}
        onUnmatch={matchFor?.sku_id ? async () => { const r = matchFor!; await decide([{ row: r, decision: "use", sku_id: null, sku_code: null }], t("ยกเลิกจับคู่แล้ว", "Unmatched")); setMatchFor(null); } : undefined} />
    </div>
  );
}
