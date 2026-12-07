"use client";

/**
 * ของกลาง — แท็บ "ใช้จริง" ของใบสั่งผลิต (สเปก BOM Enhancement §6 + ส่วน 2 §2 · เจ้าของเลือก 2026-12-07 "ตามตัวอย่าง + ข้อเสนอ 1-5")
 *   <MoActualUsagePanel moId={id} moNo="MO-…" productSku="…" productLabel="…" />
 *   - จำนวนตัด / จำนวนดี ระดับใบ · ตารางต่อวัสดุ: มาตรฐาน · เบิก · คืน · เศษใช้ต่อได้ · ของเสีย · สุทธิ · ต่อใบ · % เทียบมาตรฐาน
 *   - ป๊อปอัปบันทึก (ชนิด · จำนวน · ล็อต · หน้ากว้างจริง · หมายเหตุ · ปรับสต็อก+คลัง) · "เบิกตามมาตรฐานทั้งหมด" เติมยอดให้ก่อนแล้วแก้ได้
 *   - คลิกแถว → รายการที่บันทึก (ลบได้ + ย้อนกลับ) + ประวัติงานก่อนหน้า + ยอดแนะนำ + ปุ่มขอแก้สูตร (ไม่แก้สูตรเอง)
 * ตัวเลข/เตือนข้อมูลไม่ครบ = lib/mo-usage · บันทึก = /api/mo/[id]/usage · ประวัติ = /api/mo/usage-history
 * ของกลางที่ใช้: MiniTable · ERPModal · ConfirmDialog · useToast (undo) · usePermission · BomChangeRequestEditor · useMediaQuery
 * ใช้ที่: components/mo-material-checklist (หน้า ความพร้อมวัตถุดิบ + สแกนเตรียม/ตัด)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { ERPModal } from "@/components/modal";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { BomChangeRequestEditor } from "@/components/bom-change-request";
import { useMediaQuery } from "@/lib/use-media-query";
import { summarizeUsage, usageKindLabel, USAGE_KINDS, type UsageEntry, type UsageKind, type UsageSummary, type StdMaterial, type Suggestion } from "@/lib/mo-usage";

type Mo = { id: string; mo_no: string; product_sku: string | null; product_name: string | null; qty: number | null; bom_version: string | null; cut_qty: number | null; good_qty: number | null; materials_issued: boolean | null };
type Wh = { id: string; code: string; name: string | null };
type Loaded = { mo: Mo; std: (StdMaterial & { material_type?: string | null })[]; entries: UsageEntry[]; fabric_skus: string[]; warehouses: Wh[] };
type Draft = { key: string; component_sku: string; kind: UsageKind; qty: string; uom: string; lot_no: string; width_in: string; note: string };

const fmt = (n: number | null | undefined, d = 3) => (n == null ? "—" : (Math.round(n * 10 ** d) / 10 ** d).toLocaleString("th-TH"));
const inCls = "h-9 w-full rounded-lg border border-slate-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500";
const WH_KEY = "mo-usage-warehouse";
const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const readWh = () => { try { return localStorage.getItem(WH_KEY) ?? ""; } catch { return ""; } };
const saveWh = (v: string) => { try { localStorage.setItem(WH_KEY, v); } catch { /* ไม่เป็นไร */ } };

function VarBadge({ s }: { s: UsageSummary }) {
  if (!s.complete) return <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-700" title={s.warnings.join(" · ")}>ข้อมูลไม่ครบ</span>;
  if (s.variance_pct == null) return <span className="text-[11px] text-slate-400">ไม่มีมาตรฐาน</span>;
  const v = s.variance_pct;
  const cls = Math.abs(v) <= 2 ? "bg-slate-100 text-slate-600" : v > 0 ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700";
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${cls}`}>{v > 0 ? "+" : ""}{fmt(v, 1)}%</span>;
}

export function MoActualUsagePanel({ moId, moNo, productSku, productLabel }: { moId: string; moNo: string; productSku?: string | null; productLabel?: string | null }) {
  const toast = useToast();
  const canEdit = usePermission("products.edit");
  const phone = useMediaQuery("(max-width: 640px)");
  const [d, setD] = useState<Loaded | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [cut, setCut] = useState(""); const [good, setGood] = useState("");
  const [modal, setModal] = useState<null | { bulk: boolean; drafts: Draft[] }>(null);
  const [postStock, setPostStock] = useState(true);
  const [wh, setWh] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalErr, setModalErr] = useState("");
  const [hist, setHist] = useState<{ sku: string; data: Suggestion | null; loading: boolean } | null>(null);
  const [bomReq, setBomReq] = useState<string | null>(null);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    let on = true;
    setErr(null);
    apiFetch(`/api/mo/${encodeURIComponent(moId)}/usage`, { cache: "no-store" }).then((r) => r.json()).then((j) => {
      if (!on) return;
      if (j?.error) throw new Error(j.error);
      const data = j.data as Loaded;
      setD(data);
      setCut(data.mo.cut_qty != null ? String(Number(data.mo.cut_qty)) : "");
      setGood(data.mo.good_qty != null ? String(Number(data.mo.good_qty)) : "");
    }).catch((e) => { if (on) setErr(e instanceof Error ? e.message : "โหลดข้อมูลใช้จริงไม่สำเร็จ"); });
    return () => { on = false; };
  }, [moId, tick]);

  const moQty = Number(d?.mo.qty) || 0;
  const goodQty = d?.mo.good_qty != null ? Number(d.mo.good_qty) : null;
  const sums = useMemo(() => (d ? summarizeUsage(d.std, d.entries, moQty, goodQty) : []), [d, moQty, goodQty]);
  const selSum = sums.find((s) => s.component_sku === sel) ?? null;

  // ประวัติ + ยอดแนะนำของวัสดุที่เลือก
  useEffect(() => {
    if (!d || !selSum) { setHist(null); return; }
    let on = true;
    setHist({ sku: selSum.component_sku, data: null, loading: true });
    const q = new URLSearchParams({ component_sku: selSum.component_sku, exclude_mo: d.mo.mo_no });
    if (d.mo.product_sku) q.set("product_sku", d.mo.product_sku);
    if (d.mo.bom_version) q.set("bom_version", d.mo.bom_version);
    if (selSum.uom) q.set("uom", selSum.uom);
    if (selSum.widths_cm[0]) q.set("width_cm", String(selSum.widths_cm[0]));
    apiFetch(`/api/mo/usage-history?${q}`, { cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (on) setHist({ sku: selSum.component_sku, data: j.error ? null : (j.data as Suggestion), loading: false }); })
      .catch(() => { if (on) setHist({ sku: selSum.component_sku, data: null, loading: false }); });
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d?.mo.mo_no, selSum?.component_sku, selSum?.widths_cm[0]]);

  const saveQty = async (field: "cut_qty" | "good_qty", raw: string) => {
    if (!d || !canEdit) return;
    const v = raw.trim() === "" ? null : Number(raw);
    if (v != null && (!Number.isFinite(v) || v < 0)) { toast.error("ใส่ตัวเลข 0 ขึ้นไป"); return; }
    if ((d.mo[field] == null ? null : Number(d.mo[field])) === v) return;
    if (field === "good_qty" && v != null && Number(cut) > 0 && v > Number(cut)) toast.warning("จำนวนดีมากกว่าจำนวนตัด — ตรวจตัวเลขอีกครั้ง");
    try {
      const j = await apiFetch(`/api/mo/${encodeURIComponent(moId)}/usage`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [field]: v }) }).then((r) => r.json());
      if (j.error) { toast.error(j.error); return; }
      const before = d.mo[field];
      setD((p) => (p ? { ...p, mo: { ...p.mo, [field]: v } } : p));
      toast.action(field === "good_qty" ? "บันทึกจำนวนดีแล้ว" : "บันทึกจำนวนตัดแล้ว", "ย้อนกลับ", () => {
        void apiFetch(`/api/mo/${encodeURIComponent(moId)}/usage`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [field]: before }) }).then(() => reload());
      });
    } catch { toast.error("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); }
  };

  const blankDraft = (sku?: string): Draft => {
    const s = d?.std.find((x) => x.component_sku === sku) ?? d?.std[0];
    return { key: newKey(), component_sku: s?.component_sku ?? "", kind: "issue", qty: "", uom: s?.uom ?? "", lot_no: "", width_in: "", note: "" };
  };
  const openOne = (sku?: string) => { setModalErr(""); setWh((w) => w || readWh()); setModal({ bulk: false, drafts: [blankDraft(sku ?? sel ?? undefined)] }); };
  const openBulk = () => {
    if (!d) return;
    const todo = sums.filter((s) => s.issue <= 0 && s.std_total > 0);
    if (todo.length === 0) { toast.info("ทุกวัสดุบันทึกเบิกแล้ว"); return; }
    setModalErr(""); setWh((w) => w || readWh());
    setModal({ bulk: true, drafts: todo.map((s) => ({ key: newKey(), component_sku: s.component_sku, kind: "issue", qty: String(Math.round(s.std_total * 10000) / 10000), uom: s.uom ?? "", lot_no: "", width_in: "", note: "เบิกตามมาตรฐาน" })) });
  };
  const patchDraft = (key: string, p: Partial<Draft>) => setModal((m) => (m ? { ...m, drafts: m.drafts.map((x) => (x.key === key ? { ...x, ...p } : x)) } : m));

  const stockApplies = (modal?.drafts ?? []).some((x) => x.kind === "issue" || x.kind === "return");
  const alreadyIssued = !!d?.mo.materials_issued && !d.entries.some((e) => e.stock_movement_id);

  const submit = async () => {
    if (!modal || !d) return;
    const rows = modal.drafts.filter((x) => x.qty.trim() !== "");
    if (rows.length === 0) { setModalErr("ใส่จำนวนอย่างน้อย 1 รายการ"); return; }
    for (const r of rows) {
      if (!r.component_sku) { setModalErr("เลือกวัสดุก่อน"); return; }
      if (!(Number(r.qty) > 0)) { setModalErr("จำนวนต้องมากกว่า 0"); return; }
      if (r.width_in && !(Number(r.width_in) > 0)) { setModalErr("หน้ากว้างต้องเป็นตัวเลข"); return; }
    }
    const doStock = postStock && stockApplies && !alreadyIssued;
    if (doStock && !wh) { setModalErr("เลือกคลังก่อน หรือเอาติ๊ก “ปรับสต็อกด้วย” ออก"); return; }
    setSaving(true); setModalErr("");
    try {
      const res = await apiFetch(`/api/mo/${encodeURIComponent(moId)}/usage`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          warehouse_id: doStock ? wh : null, post_stock: doStock,
          rows: rows.map((r) => ({ component_sku: r.component_sku, kind: r.kind, qty: Number(r.qty), uom: r.uom, lot_no: r.lot_no, actual_width_cm: r.width_in ? Number(r.width_in) * 2.54 : null, note: r.note, client_key: r.key })),
        }),
      });
      const j = await res.json();
      if (!res.ok || j.error) { setModalErr(j.error ?? "บันทึกไม่สำเร็จ"); return; }
      if (doStock) saveWh(wh);
      const x = j.data as { inserted: number; duplicates: number; stock_posted: number };
      toast.success(`บันทึกแล้ว ${x.inserted} รายการ${x.stock_posted ? ` · ปรับสต็อก ${x.stock_posted} รายการ` : ""}${x.duplicates ? ` (ข้ามที่ส่งซ้ำ ${x.duplicates})` : ""}`);
      setModal(null); reload();
    } catch { setModalErr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    finally { setSaving(false); }
  };

  const voidEntry = async (e: UsageEntry, restore = false) => {
    try {
      const j = await apiFetch(`/api/mo/${encodeURIComponent(moId)}/usage?entry=${e.id}${restore ? "&restore=1" : ""}`, { method: "DELETE" }).then((r) => r.json());
      if (j.error) { toast.error(j.error); return; }
      reload();
      if (!restore) toast.undo(`ลบรายการ ${usageKindLabel(e.kind)} ${fmt(e.qty)} ${e.uom ?? ""} แล้ว${e.stock_movement_id ? " (คืนยอดสต็อกให้แล้ว)" : ""}`, () => voidEntry(e, true));
      else toast.success("ย้อนกลับแล้ว");
    } catch { toast.error("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง"); }
  };

  const columns: MiniColumn<UsageSummary>[] = useMemo(() => [
    { key: "name", header: "วัสดุ", width: "minmax(10rem,2fr)", sortValue: (s) => s.component_name ?? s.component_sku, locked: true,
      cell: (s) => <div className="min-w-0"><div className="truncate font-medium text-slate-800">{s.component_name ?? s.component_sku}</div><div className="truncate text-[11px] text-slate-400">{s.component_sku}{s.lots.length ? ` · ล็อต ${s.lots.join(", ")}` : ""}{s.widths_cm.length ? ` · กว้าง ${s.widths_cm.map((w) => `${fmt(w / 2.54, 1)}"`).join(", ")}` : ""}</div></div> },
    { key: "std", header: "มาตรฐาน", align: "right", width: "6rem", sortValue: (s) => s.std_total, cell: (s) => <span className="tabular-nums">{fmt(s.std_total)} <span className="text-[11px] text-slate-400">{s.uom ?? ""}</span></span> },
    { key: "issue", header: "เบิก", align: "right", width: "4.5rem", sortValue: (s) => s.issue, cell: (s) => <span className="tabular-nums">{s.issue ? fmt(s.issue) : "—"}</span> },
    { key: "ret", header: "คืน", align: "right", width: "4.5rem", sortValue: (s) => s.ret, cell: (s) => <span className="tabular-nums">{s.ret ? fmt(s.ret) : "—"}</span> },
    { key: "reuse", header: "เศษใช้ต่อ", align: "right", width: "4.5rem", sortValue: (s) => s.reusable, cell: (s) => <span className="tabular-nums">{s.reusable ? fmt(s.reusable) : "—"}</span> },
    { key: "waste", header: "เสีย", align: "right", width: "4.5rem", sortValue: (s) => s.waste, cell: (s) => <span className="tabular-nums">{s.waste ? fmt(s.waste) : "—"}</span> },
    { key: "net", header: "สุทธิ", align: "right", width: "5rem", sortValue: (s) => s.net ?? -1, cell: (s) => <span className="tabular-nums font-semibold">{fmt(s.net)}</span> },
    { key: "per", header: "ต่อใบ", align: "right", width: "5rem", sortValue: (s) => s.actual_per_unit ?? -1, cell: (s) => <span className="tabular-nums" title={s.std_per_unit != null ? `มาตรฐาน ${fmt(s.std_per_unit, 4)}/ใบ` : ""}>{fmt(s.actual_per_unit, 4)}</span> },
    { key: "var", header: "เทียบมาตรฐาน", align: "center", width: "6.5rem", sortValue: (s) => s.variance_pct ?? -999, cell: (s) => <VarBadge s={s} /> },
  ], []);

  if (err) return <div className="py-8 text-center text-sm text-rose-500">{err} <button onClick={reload} className="ml-2 underline">ลองใหม่</button></div>;
  if (!d) return <div className="py-8 text-center text-sm text-slate-400">กำลังโหลดข้อมูลใช้จริง…</div>;

  const missing = sums.filter((s) => !s.complete);
  const selEntries = d.entries.filter((e) => e.component_sku === sel);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="w-24 text-[12px] text-slate-500">จำนวนตัด
          <input value={cut} inputMode="decimal" disabled={!canEdit} onChange={(e) => setCut(e.target.value)} onBlur={() => void saveQty("cut_qty", cut)} className={inCls} placeholder="—" />
        </label>
        <label className="w-24 text-[12px] text-slate-500">จำนวนดี
          <input value={good} inputMode="decimal" disabled={!canEdit} onChange={(e) => setGood(e.target.value)} onBlur={() => void saveQty("good_qty", good)} className={inCls} placeholder={`สั่ง ${fmt(moQty, 0)}`} />
        </label>
        <div className="text-[12px] text-slate-500">สั่ง {fmt(moQty, 0)} ใบ{d.mo.bom_version ? ` · สูตร ${d.mo.bom_version}` : ""}</div>
        {canEdit && (
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" onClick={openBulk} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50">เบิกตามมาตรฐานทั้งหมด</button>
            <button type="button" onClick={() => openOne()} className="h-9 rounded-lg bg-blue-600 px-3 text-[13px] font-medium text-white hover:bg-blue-700">+ บันทึกเบิก/คืน/เศษ</button>
          </div>
        )}
      </div>
      {missing.length > 0 && sums.some((s) => s.issue > 0 || goodQty != null) && (
        <div className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
          ยังคิดใช้จริงต่อใบไม่ได้ {missing.length} รายการ: {missing.slice(0, 3).map((s) => `${s.component_name ?? s.component_sku} (${s.warnings[0]})`).join(" · ")}{missing.length > 3 ? " …" : ""}
        </div>
      )}

      <MiniTable<UsageSummary>
        rows={sums} columns={columns} rowKey={(s) => s.component_sku}
        searchText={(s) => `${s.component_sku} ${s.component_name ?? ""} ${s.lots.join(" ")}`} searchPlaceholder="ค้นวัสดุ / ล็อต"
        onRowClick={(s) => setSel((p) => (p === s.component_sku ? null : s.component_sku))} activeRow={(s) => s.component_sku === sel}
        countUnit="วัสดุ" dense emptyText="ใบนี้ยังไม่มีสูตรวัตถุดิบ (BOM)"
        layout={phone ? "cards" : "table"}
        renderCard={(s) => (
          <div className="space-y-1 p-2 text-[12.5px]">
            <div className="flex items-start justify-between gap-2"><div className="min-w-0 truncate font-medium text-slate-800">{s.component_name ?? s.component_sku}</div><VarBadge s={s} /></div>
            <div className="text-slate-500">เบิก {fmt(s.issue)} · คืน {fmt(s.ret)} · เศษ {fmt(s.reusable)} · เสีย {fmt(s.waste)}</div>
            <div className="text-slate-700">ใช้จริง {fmt(s.actual_per_unit, 4)} {s.uom ?? ""}/ใบ <span className="text-slate-400">(มาตรฐาน {fmt(s.std_per_unit, 4)})</span></div>
            {!s.complete && <div className="text-amber-700">{s.warnings[0]}</div>}
          </div>
        )}
      />
      {!sel && sums.length > 0 && <p className="text-[11.5px] text-slate-400">คลิกแถววัสดุเพื่อดูรายการที่บันทึก ประวัติงานก่อนหน้า และยอดแนะนำ</p>}

      {selSum && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold text-slate-800">{selSum.component_name ?? selSum.component_sku}</div>
            {canEdit && <button type="button" onClick={() => openOne(selSum.component_sku)} className="h-8 rounded-lg border border-slate-200 px-2.5 text-[12px] text-slate-700 hover:bg-slate-50">+ บันทึกวัสดุนี้</button>}
          </div>
          {selSum.warnings.length > 0 && <div className="text-[12px] text-amber-700">{selSum.warnings.join(" · ")}</div>}

          <div>
            <div className="mb-1 text-[12px] font-medium text-slate-500">รายการที่บันทึก ({selEntries.length})</div>
            {selEntries.length === 0 ? <div className="text-[12px] text-slate-400">ยังไม่มีรายการ</div> : (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                {selEntries.map((e) => (
                  <div key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-2 py-1.5 text-[12.5px]">
                    <span className="w-20 font-medium text-slate-700">{usageKindLabel(e.kind)}</span>
                    <span className="tabular-nums">{fmt(e.qty)} {e.uom ?? ""}</span>
                    {e.lot_no && <span className="text-slate-500">ล็อต {e.lot_no}</span>}
                    {e.actual_width_cm ? <span className="text-slate-500">กว้าง {fmt(e.actual_width_cm / 2.54, 1)}&quot;</span> : null}
                    {e.stock_movement_id && <span className="rounded bg-sky-50 px-1.5 text-[11px] text-sky-700">ปรับสต็อกแล้ว</span>}
                    {e.note && <span className="min-w-0 truncate text-slate-400">{e.note}</span>}
                    <span className="ml-auto text-[11px] text-slate-400">{e.actor_name ?? ""} {e.created_at ? new Date(e.created_at).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}</span>
                    {canEdit && <button type="button" onClick={() => void voidEntry(e)} className="rounded px-1.5 text-[12px] text-rose-600 hover:bg-rose-50">ลบ</button>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-1 text-[12px] font-medium text-slate-500">ประวัติงานก่อนหน้า</div>
            {hist?.loading || hist?.sku !== selSum.component_sku ? <div className="text-[12px] text-slate-400">กำลังโหลดประวัติ…</div>
              : !hist.data ? <div className="text-[12px] text-rose-500">โหลดประวัติไม่สำเร็จ</div>
              : (
                <>
                  {hist.data.jobs.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-slate-100">
                      <table className="w-full min-w-[520px] text-[12px]">
                        <thead className="bg-slate-50 text-slate-500"><tr><th className="px-2 py-1 text-left font-normal">งาน</th><th className="px-2 py-1 text-right font-normal">ผลิตดี</th><th className="px-2 py-1 text-right font-normal">มาตรฐาน/ใบ</th><th className="px-2 py-1 text-right font-normal">จริง/ใบ</th><th className="px-2 py-1 text-right font-normal">เบี่ยง</th><th className="px-2 py-1 text-left font-normal">ทำไมเลือก</th></tr></thead>
                        <tbody>
                          {hist.data.jobs.slice(0, 10).map((j) => (
                            <tr key={`${j.source}-${j.ref}`} className={`border-t border-slate-100 ${j.score >= 3 ? "" : "text-slate-400"}`}>
                              <td className="px-2 py-1">{j.ref}</td><td className="px-2 py-1 text-right tabular-nums">{fmt(j.good_qty, 0)}</td>
                              <td className="px-2 py-1 text-right tabular-nums">{fmt(j.std_per_unit, 4)}</td><td className="px-2 py-1 text-right tabular-nums">{fmt(j.actual_per_unit, 4)}</td>
                              <td className="px-2 py-1 text-right tabular-nums">{j.variance_pct == null ? "—" : `${j.variance_pct > 0 ? "+" : ""}${fmt(j.variance_pct, 1)}%`}</td>
                              <td className="px-2 py-1">{j.reasons.join(" · ") || "ไม่ค่อยใกล้เคียง (ไม่นับ)"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    {hist.data.per_unit != null ? (
                      <span>ยอดแนะนำงานใหม่ <b>{fmt(hist.data.per_unit, 4)} {selSum.uom ?? ""}/ใบ</b>{moQty > 0 ? ` → ${fmt(moQty, 0)} ใบ ≈ ${fmt(hist.data.per_unit * moQty, 2)} ${selSum.uom ?? ""}` : ""} <span className="text-slate-400">({hist.data.basis})</span></span>
                    ) : <span className="text-slate-500">{hist.data.basis}</span>}
                    {hist.data.per_unit != null && productSku && canEdit && (
                      <button type="button" onClick={() => setBomReq(`ขอปรับ ${selSum.component_name ?? selSum.component_sku} (${selSum.component_sku}) เป็น ${fmt(hist.data!.per_unit, 4)} ${selSum.uom ?? ""}/ใบ ตามยอดแนะนำจากประวัติใช้จริง (${hist.data!.basis}) · มาตรฐานใบ ${moNo} = ${fmt(selSum.std_per_unit, 4)}/ใบ`)}
                        className="h-8 rounded-lg border border-indigo-200 bg-white px-2.5 text-[12px] text-indigo-700 hover:bg-indigo-50">ขอแก้สูตรตามยอดนี้</button>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">ระบบไม่แก้สูตรเอง — ขอแก้แล้วต้องมีคนอนุมัติ</p>
                </>
              )}
          </div>
        </div>
      )}

      {modal && (
        <ERPModal open onClose={() => setModal(null)} title={modal.bulk ? "เบิกตามมาตรฐาน — แก้เฉพาะตัวที่ต่าง" : "บันทึกเบิก / คืน / เศษ"} size={modal.bulk ? "lg" : "md"}
          footer={<div className="flex w-full items-center gap-2">
            <button type="button" onClick={() => setModal(null)} className="ml-auto h-9 rounded-lg bg-slate-100 px-4 text-sm text-slate-700 hover:bg-slate-200">ยกเลิก</button>
            <button type="button" disabled={saving} onClick={() => void submit()} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึก"}</button>
          </div>}>
          <div className="space-y-3 text-sm">
            {modal.drafts.map((x) => (
              <div key={x.key} className={`grid grid-cols-2 gap-2 sm:grid-cols-6 ${modal.bulk ? "border-b border-slate-100 pb-2" : ""}`}>
                {modal.bulk ? (
                  <div className="col-span-2 self-center text-[13px] text-slate-700 sm:col-span-2">{d.std.find((s) => s.component_sku === x.component_sku)?.component_name ?? x.component_sku}</div>
                ) : (
                  <>
                    <label className="col-span-2 text-[12px] text-slate-500 sm:col-span-4">วัสดุ
                      <select value={x.component_sku} onChange={(e) => patchDraft(x.key, { component_sku: e.target.value, uom: d.std.find((s) => s.component_sku === e.target.value)?.uom ?? x.uom })} className={inCls}>
                        {d.std.map((s) => <option key={s.component_sku} value={s.component_sku}>{s.component_name ?? s.component_sku} ({s.component_sku})</option>)}
                      </select>
                    </label>
                    <label className="col-span-2 text-[12px] text-slate-500">ชนิด
                      <select value={x.kind} onChange={(e) => patchDraft(x.key, { kind: e.target.value as UsageKind })} className={inCls}>
                        {USAGE_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
                      </select>
                    </label>
                  </>
                )}
                <label className="text-[12px] text-slate-500">จำนวน ({x.uom || "หน่วย"})
                  <input value={x.qty} inputMode="decimal" autoFocus={!modal.bulk} onChange={(e) => patchDraft(x.key, { qty: e.target.value })} className={inCls} />
                </label>
                <label className="text-[12px] text-slate-500">ล็อต
                  <input value={x.lot_no} onChange={(e) => patchDraft(x.key, { lot_no: e.target.value })} className={inCls} placeholder="ถ้ามี" />
                </label>
                {(!modal.bulk || d.fabric_skus.includes(x.component_sku)) && (
                  <label className="text-[12px] text-slate-500">หน้ากว้างจริง (นิ้ว)
                    <input value={x.width_in} inputMode="decimal" onChange={(e) => patchDraft(x.key, { width_in: e.target.value })} className={inCls} placeholder="ผ้า" />
                  </label>
                )}
                {!modal.bulk && (
                  <label className="col-span-2 text-[12px] text-slate-500 sm:col-span-3">หมายเหตุ
                    <input value={x.note} onChange={(e) => patchDraft(x.key, { note: e.target.value })} className={inCls} placeholder="เช่น หัวม้วนเสีย 30 ซม." />
                  </label>
                )}
              </div>
            ))}
            {stockApplies && (alreadyIssued ? (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-500">ใบนี้ตัดสต็อกจากปุ่มเบิกแบบเดิมไปแล้ว — รอบนี้บันทึกยอดใช้จริงอย่างเดียว ไม่ตัดสต็อกซ้ำ</p>
            ) : (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[12.5px]">
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={postStock} onChange={(e) => setPostStock(e.target.checked)} /> ปรับสต็อกด้วย (เบิก = ตัดออก · คืน = เพิ่มกลับ)</label>
                {postStock && (
                  <select value={wh} onChange={(e) => setWh(e.target.value)} className="h-8 rounded-lg border border-slate-200 px-2 text-[12.5px]">
                    <option value="">— เลือกคลัง —</option>
                    {d.warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}{w.name ? ` · ${w.name}` : ""}</option>)}
                  </select>
                )}
              </div>
            ))}
            {modalErr && <p className="text-[13px] text-rose-600">{modalErr}</p>}
            <p className="text-[11.5px] text-slate-400">เศษใช้ต่อได้ = เก็บไว้ใช้งานอื่น ไม่นับเป็นของที่ใช้ไป · ของเสีย = ทิ้ง นับรวมในยอดใช้จริง · กดบันทึกซ้ำไม่ได้ยอดซ้ำ · ลบแล้วกดย้อนกลับได้</p>
          </div>
        </ERPModal>
      )}

      {bomReq && productSku && (
        <BomChangeRequestEditor open onClose={() => setBomReq(null)} productSku={productSku} productName={productLabel} moNo={moNo} initialNote={bomReq}
          onSent={() => setBomReq(null)} />
      )}
    </div>
  );
}
