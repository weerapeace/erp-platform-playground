"use client";

/**
 * ParentIssuesPanel — แผง "ปัญหาของสินค้า" (ผูกที่ Parent SKU, แชร์ทุกสี/ตัวลูก)
 *
 * ของกลาง วางได้ทุกจุด: ป๊อป QC (รายละเอียด/ส่งงาน/รับเข้า) · หน้า Parent SKU · ใบสั่งผลิต
 * ส่ง sku (ตัวลูก) หรือ parentSkuId ก็ได้ — API หา parent ให้เอง
 * editable=true → เพิ่ม/แก้/ลบได้ (เลือกจากสาเหตุกลาง หรือพิมพ์เอง) · ปัญหาที่มาจาก QC แก้ข้อความไม่ได้ (ลบได้)
 * ส่ง sku (เปิดจากสีใดสีหนึ่ง) → ตอนเพิ่มเลือกได้ว่า "ทุกสีในรุ่น" หรือ "เฉพาะสีนี้" · ป้ายบอกขอบเขตทุกแถว
 * ใบสั่งงานผลิตพิมพ์รายการนี้ในกล่อง "ข้อควรระวัง — ปัญหาที่เคยเกิด" (lib/work-order-print)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import type { ParentIssue } from "@/app/api/parent-sku-issues/route";

type Reason = { id: string; name: string; name_en?: string | null };

export function ParentIssuesPanel({ sku, parentSkuId, editable = false, bare = false, onCount }: {
  /** แจ้งจำนวนปัญหาหลังโหลด/แก้ (ใช้ยุบกล่องตอนยังไม่มีปัญหา เช่น ป๊อปใบสั่งผลิต) */
  onCount?: (n: number) => void;
  sku?: string | null;
  parentSkuId?: string | null;
  editable?: boolean;
  bare?: boolean;   // true = ไม่มีเส้นคั่นบน (ใช้เป็นแท็บ/หน้าเต็ม) · false = ต่อท้ายเนื้อหาอื่นในป๊อป
}) {
  const toast = useToast();
  const t = useT();
  const [items, setItems] = useState<ParentIssue[]>([]);
  const [reasons, setReasons] = useState<Reason[]>([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [ed, setEd] = useState<{ id: string; text: string } | null>(null);   // ✏️ แก้ในแถว
  const [delAsk, setDelAsk] = useState<string | null>(null);                 // 🗑 ถามยืนยันในแถว (ไม่ใช้ป๊อปซ้อน — แผงนี้อยู่ในป๊อปหลายชั้น)
  const [scope, setScope] = useState<"all" | "sku">("all");                  // เพิ่มใหม่: ทุกสีในรุ่น / เฉพาะสีนี้ (มีเมื่อส่ง sku มา)
  const canScopeSku = !!sku && !parentSkuId;

  const q = parentSkuId ? `parent_sku_id=${encodeURIComponent(parentSkuId)}` : sku ? `sku=${encodeURIComponent(sku)}` : "";

  const load = useCallback(async () => {
    if (!q) { setItems([]); return; }
    setLoading(true);
    try { const j = await apiFetch(`/api/parent-sku-issues?${q}`).then((r) => r.json()); setItems((j.data ?? []) as ParentIssue[]); }
    catch { /* ignore */ } finally { setLoading(false); }
  }, [q]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!loading) onCount?.(items.length); }, [items, loading]);   // eslint-disable-line react-hooks/exhaustive-deps
  // โหลดสาเหตุกลาง (เฉพาะโหมดแก้ไข — ทำ dropdown)
  useEffect(() => {
    if (!editable) return;
    apiFetch("/api/qc-warehouse/reasons").then((r) => r.json()).then((j) => setReasons((j.data ?? []) as Reason[])).catch(() => {});
  }, [editable]);

  const add = async (payload: { reason_id?: string; problem_text?: string }) => {
    if (!q) return;
    setSaving(true);
    try {
      const body = { ...(parentSkuId ? { parent_sku_id: parentSkuId } : { sku }), ...(canScopeSku && scope === "sku" ? { scope: "sku" } : {}), ...payload };
      const j = await apiFetch("/api/parent-sku-issues", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      if (j.duplicated) toast.info(t("ปัญหานี้มีอยู่แล้ว", "This issue already exists"));
      else toast.success(t("เพิ่มปัญหาแล้ว", "Issue added"));
      setText("");
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เพิ่มไม่สำเร็จ", "Couldn't add")); }
    finally { setSaving(false); }
  };

  const saveEdit = async () => {
    if (!ed || !ed.text.trim()) return;
    setSaving(true);
    try {
      const j = await apiFetch("/api/parent-sku-issues", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: ed.id, problem_text: ed.text.trim() }) }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      toast.success(t("แก้ปัญหาแล้ว", "Issue updated"));
      setEd(null);
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("แก้ไม่สำเร็จ", "Couldn't update")); }
    finally { setSaving(false); }
  };

  const remove = async (id: string) => {
    setDelAsk(null);
    try {
      const j = await apiFetch(`/api/parent-sku-issues?id=${id}`, { method: "DELETE" }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Couldn't delete")); }
  };

  if (!sku && !parentSkuId) return null;

  return (
    <div className={bare ? "" : "pt-1 border-t border-slate-100"}>
      <div className="text-[11px] text-slate-500 mb-1.5">⚠️ {t("ปัญหาของสินค้านี้ (ทั้งรุ่น", "Issues for this product (whole model")}{canScopeSku ? t(" + เฉพาะสีนี้", " + this colour only") : t(" + เฉพาะบางสี", " + some colours")}){items.length > 0 ? ` (${items.length})` : ""}</div>
      {items.length === 0 && !loading && <div className="text-[11px] text-slate-300 mb-1">{t("— ยังไม่มีปัญหาที่บันทึกไว้ —", "— No issues recorded yet —")}</div>}
      {items.length > 0 && (
        <div className="space-y-1 max-h-40 overflow-auto">
          {items.map((it) => ed?.id === it.id ? (
            <div key={it.id} className="flex items-center gap-1 rounded-md bg-blue-50/60 border border-blue-200 px-1.5 py-1">
              <input value={ed.text} autoFocus onChange={(e) => setEd({ ...ed, text: e.target.value })} disabled={saving}
                onKeyDown={(e) => { if (e.key === "Enter") void saveEdit(); if (e.key === "Escape") setEd(null); }}
                className="flex-1 min-w-0 h-6 px-1.5 text-[12px] border border-blue-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-400" />
              <button onClick={() => void saveEdit()} disabled={saving || !ed.text.trim()} className="h-6 px-2 text-[11px] bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-40 shrink-0">{t("บันทึก", "Save")}</button>
              <button onClick={() => setEd(null)} disabled={saving} className="h-6 px-1.5 text-[11px] border border-slate-200 bg-white rounded text-slate-500 shrink-0">{t("ยกเลิก", "Cancel")}</button>
            </div>
          ) : (
            <div key={it.id} className="text-[12px] flex items-center justify-between gap-2 rounded-md bg-amber-50/60 border border-amber-100 px-2 py-1">
              <span className="text-amber-800 truncate">⚠️ {it.problem_text}{it.source === "qc" ? <span className="text-[10px] text-amber-500"> · {t("จาก QC", "from QC")}</span> : it.source === "packing" ? <span className="text-[10px] text-amber-500"> · {t("จากหน้าแพ็ค", "from packing")}</span> : null}
                {/* จากลูกค้า = เรื่องปัญหาหน้ารับคืน (ไม่จดซ้ำ นับเป็นครั้ง) · ลิงก์เรื่องล่าสุด */}
                {(it.case_ids?.length ?? 0) > 0 && (
                  <a href={`/order-ops/returns?tab=problems&case=${encodeURIComponent(it.case_ids[it.case_ids.length - 1])}`} target="_blank" rel="noreferrer"
                    title={t("เปิดเรื่องปัญหาล่าสุดจากลูกค้า", "Open the latest customer issue case")} className="ml-1 text-[10px] px-1 rounded bg-rose-100 text-rose-700 hover:underline">
                    {t("จากลูกค้า", "From customer")}{it.case_ids.length > 1 ? ` ×${it.case_ids.length}` : ""} · {t("ดูเรื่อง", "View case")}
                  </a>
                )}
                {/* จากรีวิว = จดจากหน้ารีวิวสินค้า (ไม่จดซ้ำ นับเป็นครั้ง) */}
                {(it.review_ids?.length ?? 0) > 0 && (
                  <a href={`/order-ops/reviews?tab=issues&issue=${encodeURIComponent(it.id)}`} target="_blank" rel="noreferrer"
                    title={t("ดูรีวิวที่ลูกค้าบ่นเรื่องนี้", "See reviews complaining about this")} className="ml-1 text-[10px] px-1 rounded bg-amber-100 text-amber-800 hover:underline">
                    {t("จากรีวิว", "From reviews")}{it.review_ids.length > 1 ? ` ×${it.review_ids.length}` : ""} · {t("ดูรีวิว", "View reviews")}
                  </a>
                )}
                {/* ขอบเขต: ทุกสี / เฉพาะสีไหน */}
                <span className={`ml-1 text-[10px] px-1 rounded ${it.sku ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-500"}`}>{it.sku ? `${t("เฉพาะ", "Only")} ${it.sku}` : t("ทุกสี", "All colours")}</span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {it.created_by_name && delAsk !== it.id && <span className="text-[10px] text-slate-400 whitespace-nowrap">{it.created_by_name.split("@")[0]}</span>}
                {editable && it.source !== "qc" && it.source !== "packing" && delAsk !== it.id && <button onClick={() => setEd({ id: it.id, text: it.problem_text })} title={t("แก้ข้อความ", "Edit text")} className="text-slate-300 hover:text-blue-600 text-xs leading-none">✏️</button>}
                {editable && (delAsk === it.id ? (
                  <>
                    <button onClick={() => void remove(it.id)} className="h-5 px-1.5 text-[10px] bg-rose-600 text-white rounded hover:bg-rose-700">{t("ยืนยันลบ", "Confirm delete")}</button>
                    <button onClick={() => setDelAsk(null)} className="h-5 px-1.5 text-[10px] border border-slate-200 bg-white rounded text-slate-500">{t("ไม่ลบ", "Keep")}</button>
                  </>
                ) : <button onClick={() => setDelAsk(it.id)} title={t("ลบ", "Delete")} className="text-slate-300 hover:text-rose-500 text-xs leading-none">✕</button>)}
              </span>
            </div>
          ))}
        </div>
      )}
      {editable && canScopeSku && (
        <div className="mt-1.5 flex items-center gap-1 text-[11px]">
          <span className="text-slate-500">{t("ใช้กับ", "Applies to")}</span>
          {([["all", t("ทุกสีในรุ่นนี้", "All colours in this model")], ["sku", `${t("เฉพาะสีนี้", "This colour only")} (${sku})`]] as const).map(([v, label]) => (
            <button key={v} type="button" onClick={() => setScope(v)}
              className={`h-6 px-2 rounded border ${scope === v ? "border-amber-500 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>{label}</button>
          ))}
        </div>
      )}
      {editable && (
        <div className="mt-1.5 flex items-center gap-1">
          <select value="" onChange={(e) => { if (e.target.value) void add({ reason_id: e.target.value }); }} disabled={saving}
            className="h-7 px-1.5 text-[11px] border border-slate-200 rounded-md bg-white text-slate-600 max-w-[42%]">
            <option value="">{t("＋ เลือกสาเหตุ…", "＋ Pick a cause…")}</option>
            {reasons.map((r) => <option key={r.id} value={r.id}>{t(r.name, r.name_en || r.name)}</option>)}
          </select>
          <input value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && text.trim()) void add({ problem_text: text.trim() }); }}
            placeholder={t("หรือพิมพ์ปัญหาเอง…", "Or type an issue…")} disabled={saving}
            className="flex-1 min-w-0 h-7 px-2 text-[11px] border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-amber-400" />
          <button onClick={() => { if (text.trim()) void add({ problem_text: text.trim() }); }} disabled={saving || !text.trim()}
            className="h-7 px-2.5 text-[11px] font-medium bg-amber-500 text-white rounded-md hover:bg-amber-600 disabled:opacity-40 shrink-0">{t("เพิ่ม", "Add")}</button>
        </div>
      )}
    </div>
  );
}
