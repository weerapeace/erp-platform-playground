"use client";
/**
 * ป๊อปใบส่งของไปคลังแพลตฟอร์ม (Shopee ฯลฯ) — เจ้าของเลือก 2026-12-17 รอบ 1 ข้อ 2 + 6
 *   ร่าง: เลือกคลังต้นทาง · เพิ่มสินค้า (SkuMultiPickerModal) · แก้จำนวน/ลบแถว · บันทึก · ส่งของ (ยืนยันก่อน)
 *   ระหว่างทาง: กรอกยอดที่แพลตฟอร์มรับ (ว่าง = รับครบ) → รับเข้าคลัง (แจ้งผลมีปุ่มย้อน) · ยกเลิก = ของกลับคลังต้นทาง
 *   รับแล้ว: ย้อนการรับ (กลับเป็นระหว่างทาง) · ทุกสถานะ: แก้เลขอ้างอิง/หมายเหตุ · พิมพ์ใบแพ็ค
 *   ลบ = ลงถังขยะ (ร่าง/ยกเลิก) แจ้งผลมีปุ่มย้อน · กู้คืนจากถังขยะได้
 *   ของกลาง: ERPModal · ConfirmDialog · SkuMultiPickerModal · useToast · HoverImage · ข้อมูล /api/online-stock/platform-wh
 */
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { LoadingState } from "@/components/state-views";
import { tr } from "@/lib/lang";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { toneClass } from "@/lib/tone";
import {
  SHIP_FROM_WAREHOUSES, SHIPMENT_STATUS_TONE, canDo, linesEditable, platformWhOf, receiveSummary, shipmentStatusLabel,
  type PlatformWhCode, type ShipmentStatus,
} from "@/lib/platform-warehouse";
import type { Shipment, ShipmentLine } from "@/lib/platform-warehouse-server";
import type { SkuPickerValue } from "@/components/pickers";

const SkuMultiPickerModal = dynamic(() => import("@/components/sku-multi-picker").then((m) => m.SkuMultiPickerModal), { ssr: false });
const n0 = (n: number) => n.toLocaleString("th-TH");
type DraftLine = { sku_id: string; code: string; name: string | null; color: string | null; image_key: string | null; qty: string; note: string | null };

export async function platformWhPost(body: Record<string, unknown>) {
  const r = await apiFetch("/api/online-stock/platform-wh", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? tr("ทำรายการไม่สำเร็จ", "Action failed"));
  return j;
}
export type ShipmentSeed = { sku_id: string; code: string; name?: string | null; color?: string | null; image_key?: string | null; qty?: number };

export function StatusPill({ status, deleted }: { status: ShipmentStatus; deleted?: boolean }) {
  const t = useT();
  if (deleted) return <span className={`rounded-md border px-2 py-0.5 text-xs ${toneClass("neutral")}`}>{t("ในถังขยะ", "In trash")}</span>;
  return <span className={`rounded-md border px-2 py-0.5 text-xs ${toneClass(SHIPMENT_STATUS_TONE[status])}`}>{shipmentStatusLabel(status)}</span>;
}

type Confirm = null | "ship" | "cancel" | "unreceive" | "delete";

/** id = เปิดใบเดิม · ไม่มี id = สร้างใบใหม่ (seed = สินค้าที่ติ๊กมาจากตาราง) */
export function PlatformWhShipmentModal({ platform, id, seed, canEdit, onClose, onChanged }: {
  platform: PlatformWhCode; id: string | null; seed?: ShipmentSeed[]; canEdit: boolean; onClose: () => void; onChanged: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const def = platformWhOf(platform);
  const pname = def ? t(def.label, def.label_en) : platform;
  const [sh, setSh] = useState<Shipment | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState<string>("WH-ONLINE");
  const [refNo, setRefNo] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<DraftLine[]>(() => (seed ?? []).map((s) => ({ sku_id: s.sku_id, code: s.code, name: s.name ?? null, color: s.color ?? null, image_key: s.image_key ?? null, qty: s.qty ? String(s.qty) : "", note: null })));
  const [received, setReceived] = useState<Record<string, string>>({});
  const [avail, setAvail] = useState<Record<string, number>>({});
  const [picker, setPicker] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [dirty, setDirty] = useState(false);

  const apply = (s: Shipment) => {
    setSh(s); setFrom(s.from_warehouse); setRefNo(s.ref_no ?? ""); setNote(s.note ?? "");
    setLines((s.lines ?? []).map((l) => ({ sku_id: l.sku_id, code: l.code, name: l.name, color: l.color, image_key: l.image_key, qty: String(l.qty), note: l.note })));
    setReceived({}); setDirty(false);
  };
  useEffect(() => {
    if (!id) return;
    let off = false;
    setLoading(true);
    apiFetch(`/api/online-stock/platform-wh?id=${encodeURIComponent(id)}`).then(async (r) => {
      const j = await r.json(); if (!r.ok) throw new Error(j.error ?? t("โหลดไม่สำเร็จ", "Load failed"));
      if (!off) apply(j.shipment as Shipment);
    }).catch((e) => { if (!off) setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Load failed")); }).finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [id, t]);

  const status: ShipmentStatus = sh?.status ?? "draft";
  const deleted = !!sh?.deleted_at;
  const editLines = canEdit && !deleted && linesEditable(status);
  const editHeader = canEdit && !deleted && (!sh || canDo(status, deleted, "edit"));

  // ยอดที่มีในคลังต้นทาง (ใช้ตัวตรวจของหน้าปรับสต๊อกเดิม) — โชว์เตือนตอนส่งเกินของที่มี
  const skuKey = lines.map((l) => l.sku_id).join(",");
  useEffect(() => {
    if (!editLines || !lines.length) return;
    let off = false;
    void apiFetch("/api/online-stock/adjust", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "preview", lines: lines.map((l) => ({ sku_id: l.sku_id, warehouse: from, mode: "add", qty: 1 })) }) })
      .then((r) => r.json()).then((j: { lines?: { sku_id: string | null; before: number }[] }) => { if (!off && j.lines) setAvail(Object.fromEntries(j.lines.filter((l) => l.sku_id).map((l) => [l.sku_id!, l.before]))); })
      .catch(() => { /* ไม่มียอดก็ยังส่งได้ */ });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skuKey, from, editLines]);

  const parsed = useMemo(() => lines.map((l) => ({ ...l, n: Math.floor(Number(l.qty)) })), [lines]);
  const badQty = parsed.some((l) => !(l.n > 0));
  const total = parsed.reduce((a, l) => a + (l.n > 0 ? l.n : 0), 0);
  const over = parsed.filter((l) => avail[l.sku_id] !== undefined && l.n > avail[l.sku_id]);
  const recvSummary = useMemo(() => {
    if (!sh?.lines) return null;
    if (status === "shipped") return receiveSummary(sh.lines.map((l) => ({ qty: l.qty, received_qty: received[l.id] === undefined || received[l.id] === "" ? l.qty : Number(received[l.id]) || 0 })));
    if (status === "received") return receiveSummary(sh.lines);
    return null;
  }, [sh, status, received]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null);
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : t("ทำรายการไม่สำเร็จ", "Action failed")); }
    finally { setBusy(false); setConfirm(null); }
  };
  const warnErrors = (errors: string[] | undefined) => { if (errors?.length) toast.warning(t(`ลงสต๊อกไม่ครบ ${errors.length} รายการ: ${errors[0]}`, `${errors.length} stock postings failed: ${errors[0]}`)); };
  const linePayload = () => parsed.map((l) => ({ sku_id: l.sku_id, qty: l.n, note: l.note }));

  const save = (thenShip = false) => run(async () => {
    if (!lines.length) throw new Error(t("ยังไม่มีรายการ", "No items yet"));
    if (badQty) throw new Error(t("ใส่จำนวนให้ครบทุกแถว (เลขเต็มมากกว่า 0)", "Enter a whole-number quantity above 0 on every row"));
    let cur: Shipment;
    if (!sh) cur = (await platformWhPost({ action: "create", platform, from_warehouse: from, lines: linePayload(), ref_no: refNo || null, note: note || null })).shipment;
    else cur = (await platformWhPost({ action: "update", id: sh.id, ref_no: refNo || null, note: note || null, ...(editLines ? { from_warehouse: from, lines: linePayload() } : {}) })).shipment;
    apply(cur);
    if (thenShip) {
      const j = await platformWhPost({ action: "ship", id: cur.id });
      apply(j.shipment); warnErrors(j.errors);
      toast.success(t(`ส่งของแล้ว ${cur.doc_no} · ${n0(total)} ชิ้น อยู่ระหว่างทางไป ${pname}`, `Shipped ${cur.doc_no} · ${n0(total)} pcs in transit to ${pname}`));
    } else toast.success(t(`บันทึกแล้ว ${cur.doc_no}`, `Saved ${cur.doc_no}`));
    onChanged();
  });
  const doReceive = () => run(async () => {
    if (!sh) return;
    const payload = Object.fromEntries(Object.entries(received).filter(([, v]) => v !== ""));
    const j = await platformWhPost({ action: "receive", id: sh.id, received: payload });
    apply(j.shipment); warnErrors(j.errors); onChanged();
    const shipId = sh.id;
    toast.undo(j.short ? t(`${pname} รับเข้าคลังแล้ว · ขาด ${n0(j.short)} ชิ้น`, `${pname} received · ${n0(j.short)} pcs short`) : t(`${pname} รับเข้าคลังครบแล้ว`, `${pname} received everything`), async () => {
      const u = await platformWhPost({ action: "unreceive", id: shipId }); apply(u.shipment); onChanged(); toast.success(t("ย้อนการรับแล้ว", "Receipt undone"));
    });
  });
  const doAction = (action: "unreceive" | "cancel" | "delete" | "restore") => run(async () => {
    if (!sh) return;
    const j = await platformWhPost({ action, id: sh.id, ...(action === "cancel" ? { reason: cancelReason || null } : {}) });
    const next = (j.shipment ?? j) as Shipment;
    apply(next); warnErrors(j.errors); onChanged();
    if (action === "delete") {
      const shipId = sh.id;
      toast.undo(t(`ย้าย ${sh.doc_no} ลงถังขยะแล้ว`, `Moved ${sh.doc_no} to trash`), async () => { const r = await platformWhPost({ action: "restore", id: shipId }); apply(r.shipment); onChanged(); toast.success(t("กู้คืนแล้ว", "Restored")); });
      onClose();
    } else toast.success(action === "cancel" ? t(`ยกเลิก ${sh.doc_no} แล้ว`, `Cancelled ${sh.doc_no}`) : action === "restore" ? t("กู้คืนแล้ว", "Restored") : t("ย้อนการรับแล้ว", "Receipt undone"));
  });

  const addSkus = (skus: SkuPickerValue[]) => {
    setLines((p) => [...p, ...skus.filter((s) => !p.some((l) => l.sku_id === s.id)).map((s) => ({ sku_id: s.id, code: s.code, name: s.name || null, color: s.color ?? null, image_key: (s as { image_key?: string | null }).image_key ?? null, qty: "", note: null }))]);
    setDirty(true);
  };
  const setLine = (sku: string, patch: Partial<DraftLine>) => { setLines((p) => p.map((l) => (l.sku_id === sku ? { ...l, ...patch } : l))); setDirty(true); };
  const printHref = sh ? `/print/platform-wh-shipment?id=${encodeURIComponent(sh.id)}` : null;
  const title = sh ? t(`ใบส่งของไป ${pname} · ${sh.doc_no}`, `Shipment to ${pname} · ${sh.doc_no}`) : t(`ส่งของไปคลัง ${pname}`, `Send stock to ${pname} warehouse`);

  const footer = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {err && <span className="mr-auto text-xs text-red-600">{err}</span>}
      {printHref && <a href={printHref} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50"><Icon value="i:printer" />{t("พิมพ์ใบแพ็ค", "Print packing list")}</a>}
      {canEdit && sh && deleted && <button type="button" disabled={busy} onClick={() => void doAction("restore")} className="h-9 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50">{t("กู้คืน", "Restore")}</button>}
      {canEdit && sh && canDo(status, deleted, "delete") && <button type="button" disabled={busy} onClick={() => setConfirm("delete")} className="h-9 rounded-lg border border-rose-200 px-3 text-sm text-rose-700 hover:bg-rose-50">{t("ลบ", "Delete")}</button>}
      {canEdit && sh && canDo(status, deleted, "cancel") && <button type="button" disabled={busy} onClick={() => setConfirm("cancel")} className="h-9 rounded-lg border border-rose-200 px-3 text-sm text-rose-700 hover:bg-rose-50">{t("ยกเลิกใบ", "Cancel shipment")}</button>}
      {canEdit && sh && canDo(status, deleted, "unreceive") && <button type="button" disabled={busy} onClick={() => setConfirm("unreceive")} className="h-9 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50">{t("ย้อนการรับ", "Undo receipt")}</button>}
      {editHeader && (!sh || dirty) && <button type="button" disabled={busy} onClick={() => void save(false)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">{sh ? t("บันทึก", "Save") : t("บันทึกร่าง", "Save draft")}</button>}
      {canEdit && !deleted && status === "draft" && <button type="button" disabled={busy || !lines.length} onClick={() => (badQty ? setErr(t("ใส่จำนวนให้ครบทุกแถว", "Enter a quantity on every row")) : setConfirm("ship"))} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t("ส่งของออก", "Ship out")}</button>}
      {canEdit && sh && canDo(status, deleted, "receive") && <button type="button" disabled={busy} onClick={() => void doReceive()} className="h-9 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700">{t(`${pname} รับแล้ว`, `${pname} received`)}</button>}
    </div>
  );

  return (
    <ERPModal open onClose={() => !busy && onClose()} size="lg" title={title} hasUnsavedChanges={dirty && editHeader} storageKey="platform-wh-shipment"
      description={t(`ส่งแล้ว = ย้ายเข้า "ระหว่างทาง" · ${pname} รับแล้ว = เข้าคลัง ${pname} (ขายได้เฉพาะทาง ${pname}) · ลงประวัติทุกครั้ง`, `Shipped = moved to "in transit" · ${pname} received = in the ${pname} warehouse (sellable on ${pname} only) · always logged`)}
      footer={footer}>
      {loading ? <LoadingState /> : (
        <div className="space-y-3">
          {sh && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <StatusPill status={status} deleted={deleted} />
              <span>{t("สร้าง", "Created")} {new Date(sh.created_at).toLocaleString(t("th-TH", "en-GB"), { dateStyle: "short", timeStyle: "short" })}{sh.created_by ? ` · ${sh.created_by}` : ""}</span>
              {sh.shipped_at && <span>· {t("ส่ง", "Shipped")} {new Date(sh.shipped_at).toLocaleDateString(t("th-TH", "en-GB"))}</span>}
              {sh.received_at && <span>· {t("รับ", "Received")} {new Date(sh.received_at).toLocaleDateString(t("th-TH", "en-GB"))}</span>}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs text-slate-500">{t("ส่งจากคลัง", "Ship from")}
              <select value={from} disabled={!editLines} onChange={(e) => { setFrom(e.target.value); setDirty(true); }} className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-800 disabled:bg-slate-50">
                {SHIP_FROM_WAREHOUSES.map((w) => <option key={w.code} value={w.code}>{t(w.label, w.label_en)}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-500">{t(`เลขอ้างอิง ${pname} (ถ้ามี)`, `${pname} reference no. (optional)`)}
              <input value={refNo} disabled={!editHeader} onChange={(e) => { setRefNo(e.target.value); setDirty(true); }} placeholder="IB2512170001" className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm text-slate-800 disabled:bg-slate-50" />
            </label>
            <label className="text-xs text-slate-500">{t("หมายเหตุ", "Note")}
              <input value={note} disabled={!editHeader} onChange={(e) => { setNote(e.target.value); setDirty(true); }} placeholder={t("รอบส่งก่อนแคมเปญ 12.12", "Batch before the 12.12 campaign")} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm text-slate-800 disabled:bg-slate-50" />
            </label>
          </div>

          <div className="overflow-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500"><tr>
                <th className="px-3 py-1.5 text-left font-medium">{t("สินค้า", "Product")}</th>
                {editLines && <th className="px-3 py-1.5 text-right font-medium">{t("มีในคลังต้นทาง", "In source")}</th>}
                <th className="px-3 py-1.5 text-right font-medium">{t("ส่ง", "Sent")}</th>
                {(status === "shipped" || status === "received") && <th className="px-3 py-1.5 text-right font-medium">{t(`${pname} รับ`, `${pname} got`)}</th>}
                {editLines && <th className="w-10" />}
              </tr></thead>
              <tbody>
                {lines.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-sm text-slate-400">{t("ยังไม่มีสินค้า — กด \"เพิ่มสินค้า\"", "No products yet — press \"Add products\"")}</td></tr>}
                {parsed.map((l) => {
                  const shipLine: ShipmentLine | undefined = sh?.lines?.find((x) => x.sku_id === l.sku_id);
                  const a = avail[l.sku_id];
                  return (
                    <tr key={l.sku_id} className="border-t border-slate-100">
                      <td className="px-3 py-1.5"><div className="flex items-center gap-2">
                        <HoverImage url={r2ImageUrl(l.image_key, 120)} size={32} alt={l.code} />
                        <div className="min-w-0"><div className="font-mono text-xs">{l.code}</div><div className="truncate text-xs text-slate-500">{[l.name, l.color].filter(Boolean).join(" · ")}</div></div>
                      </div></td>
                      {editLines && <td className={`px-3 py-1.5 text-right tabular-nums ${a !== undefined && l.n > a ? "font-medium text-amber-700" : "text-slate-500"}`}>{a === undefined ? "–" : n0(a)}</td>}
                      <td className="px-3 py-1.5 text-right">{editLines
                        ? <input type="number" min={1} inputMode="numeric" value={l.qty} onChange={(e) => setLine(l.sku_id, { qty: e.target.value })} className={`h-8 w-20 rounded border px-2 text-right text-sm ${l.qty !== "" && !(l.n > 0) ? "border-red-400" : "border-slate-300"}`} />
                        : <span className="tabular-nums">{n0(l.n || 0)}</span>}</td>
                      {status === "shipped" && shipLine && <td className="px-3 py-1.5 text-right">{canEdit && !deleted
                        ? <input type="number" min={0} max={shipLine.qty} inputMode="numeric" value={received[shipLine.id] ?? ""} placeholder={String(shipLine.qty)} onChange={(e) => setReceived((p) => ({ ...p, [shipLine.id]: e.target.value }))} className="h-8 w-20 rounded border border-slate-300 px-2 text-right text-sm" />
                        : "–"}</td>}
                      {status === "received" && shipLine && <td className={`px-3 py-1.5 text-right tabular-nums ${(shipLine.received_qty ?? 0) < shipLine.qty ? "font-medium text-amber-700" : ""}`}>{n0(shipLine.received_qty ?? 0)}</td>}
                      {editLines && <td className="px-1 text-center"><button type="button" aria-label={t("เอาออก", "Remove")} onClick={() => { setLines((p) => p.filter((x) => x.sku_id !== l.sku_id)); setDirty(true); }} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon value="i:x" /></button></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            {editLines && <button type="button" onClick={() => setPicker(true)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50"><Icon value="i:plus" />{t("เพิ่มสินค้า", "Add products")}</button>}
            <span>{t(`${n0(lines.length)} รายการ · รวม ${n0(total)} ชิ้น`, `${n0(lines.length)} items · ${n0(total)} pcs total`)}</span>
            {recvSummary && <span className={recvSummary.short ? "font-medium text-amber-700" : "text-emerald-700"}>{t(`รับ ${n0(recvSummary.got)} / ${n0(recvSummary.sent)}${recvSummary.short ? ` · ขาด ${n0(recvSummary.short)}` : ""}`, `Received ${n0(recvSummary.got)} / ${n0(recvSummary.sent)}${recvSummary.short ? ` · ${n0(recvSummary.short)} short` : ""}`)}</span>}
            {status === "shipped" && canEdit && !deleted && <span className="text-slate-400">{t("ช่องรับว่าง = รับครบ · ส่วนที่ขาดจะตัดออกจากระหว่างทาง", "Blank = received in full · any shortfall is written off from in transit")}</span>}
          </div>
          {over.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{t(`${over.length} รายการส่งมากกว่าที่มีในคลังต้นทาง — ส่งได้ แต่ยอดคลังต้นทางจะติดลบ (ตรวจนับหรือโอนเข้าก่อนก็ได้)`, `${over.length} items send more than the source has — allowed, but the source goes negative (count or transfer in first if you like)`)}</p>}
        </div>
      )}

      <SkuMultiPickerModal open={picker} onClose={() => setPicker(false)} onConfirm={addSkus} excludeIds={lines.map((l) => l.sku_id)} title={t(`เลือกสินค้าที่จะส่งไป ${pname}`, `Pick products to send to ${pname}`)} />
      <ConfirmDialog open={confirm === "ship"} onClose={() => setConfirm(null)} loading={busy} onConfirm={() => void save(true)}
        title={t("ส่งของออก?", "Ship out?")} confirmText={t("ส่งของออก", "Ship out")}
        message={t(`${n0(lines.length)} รายการ · ${n0(total)} ชิ้น จะย้ายจาก${from === "WH-FG" ? "คลังสินค้าสำเร็จ" : "คลังออนไลน์"} ไป "ระหว่างทางไป ${pname}" · หลังส่งแล้วแก้รายการไม่ได้ (ยกเลิกใบได้ ของจะกลับคลังต้นทาง)`, `${n0(lines.length)} items · ${n0(total)} pcs move from ${from === "WH-FG" ? "finished goods" : "the online warehouse"} to "in transit to ${pname}" · items can't be edited after shipping (cancelling returns them to the source)`)} />
      <ConfirmDialog open={confirm === "cancel"} onClose={() => setConfirm(null)} loading={busy} onConfirm={() => void doAction("cancel")} variant="danger"
        title={t("ยกเลิกใบส่งของ?", "Cancel this shipment?")} confirmText={t("ยกเลิกใบ", "Cancel shipment")}
        message={<div className="space-y-2"><p>{status === "shipped" ? t("ของที่อยู่ระหว่างทางจะโอนกลับคลังต้นทาง · ยกเลิกแล้วเปิดใช้ใบนี้อีกไม่ได้ (ทำใบใหม่แทน)", "Stock in transit moves back to the source · a cancelled shipment can't be reopened (make a new one)") : t("ใบร่างนี้จะถูกยกเลิก (ยังไม่มีการย้ายสต๊อก)", "This draft will be cancelled (no stock has moved)")}</p>
          <input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder={t("เหตุผล (ไม่บังคับ)", "Reason (optional)")} className="h-9 w-full rounded-lg border border-slate-300 px-2 text-sm" /></div>} />
      <ConfirmDialog open={confirm === "unreceive"} onClose={() => setConfirm(null)} loading={busy} onConfirm={() => void doAction("unreceive")}
        title={t("ย้อนการรับ?", "Undo receipt?")} confirmText={t("ย้อนการรับ", "Undo receipt")}
        message={t(`ยอดที่รับเข้าคลัง ${pname} จะกลับไปอยู่ "ระหว่างทาง" และใบกลับเป็นสถานะระหว่างทาง แล้วกรอกยอดรับใหม่ได้`, `Stock received into ${pname} goes back to "in transit" and the shipment returns to in transit, so you can enter the receipt again`)} />
      <ConfirmDialog open={confirm === "delete"} onClose={() => setConfirm(null)} loading={busy} onConfirm={() => void doAction("delete")} variant="danger"
        title={t("ลบใบส่งของ?", "Delete this shipment?")} confirmText={t("ลบ", "Delete")}
        message={t("ใบจะย้ายไปถังขยะ (กู้คืนได้จากปุ่ม \"ถังขยะ\" ในแท็บ) · ไม่กระทบยอดสต๊อก", "The shipment moves to trash (restore it from the \"Trash\" button on the tab) · stock isn't affected")} />
    </ERPModal>
  );
}
