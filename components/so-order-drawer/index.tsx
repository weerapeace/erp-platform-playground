"use client";

/**
 * ลิ้นชักดูใบสั่งขาย (ของกลาง · 2026-12-10 · เจ้าของเลือกจาก widget "ดูใบสั่งขายจากแดชบอร์ดผลิต" ข้อ 1-5)
 *   <SoOrderDrawer orderId={id} onClose={() => setId(null)} onChanged={reload} />
 *   • เนื้อหา = หน้าสถานะใบสั่งขายตัวเดียวกับหน้า /sales/orders (components/so-order-read-view) — ไม่มีหน้าดูใบใหม่
 *   • ข้อมูล GET /api/so-orders/[id] (ขั้นงาน · ความคืบหน้า · รูป) · ไม่มีสิทธิ์ดูราคา → API ตัดราคามาแล้ว (price_hidden) → ซ่อนคอลัมน์เงิน
 *   • ปุ่ม: เปิดหน้าเต็ม (/sales/orders?open=<id>) · พิมพ์ใบเช็กสถานะ (/print/so-order-status — ไม่มีราคา)
 *   • ต่อรายการที่ยังไม่มีใบผลิต: "ผูกใบที่มี" (MoMultiPickerModal โหมดใบเดียว → PATCH link_mo · ย้อนกลับได้ในแจ้งผล = unlink_mo)
 *     · "เปิดใบใหม่" (ยืนยันก่อน → PATCH open_mo line_id · ย้อนในนี้ไม่ได้ ยกเลิกที่หน้าใบสั่งผลิต) — สิทธิ์ so.create · audit ฝั่ง API
 *   • แผงเส้นทางเอกสาร (components/so-doc-path · 2026-12-11): เปิดใบสั่งผลิตทั้งใบ (ยืนยันก่อน → PATCH open_mo) · ส่งของ/ใบขาย → หน้าเต็ม
 *   • PC = Drawer ด้านขวา · มือถือ = แผ่นเต็มจอ (BottomSheet) ปัดหัวลงปิด
 *   ใช้ที่: แดชบอร์ดผลิต /master/production-home
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Drawer, ConfirmDialog } from "@/components/modal";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import { SoOrderReadView, soOrderStatusChip, type SoReadMeta } from "@/components/so-order-read-view";
import { SoDocPathPanel } from "@/components/so-doc-path";   // เส้นทางเอกสาร 6 ขั้น (ของกลาง ตัวเดียวกับหน้า /sales/orders)
import { calculateEditorTotals, type EditorLine } from "@/components/sales-line-items";
import { MoMultiPickerModal, type MoPickRow } from "@/components/mo-picker";
import { useViewportLayout } from "@/components/device-view";
import { usePermission } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import type { SoLineMo, SoLineProgress } from "@/lib/mo-so-rule";
import type { SoLineStage } from "@/lib/so-order-stage";

type Loaded = {
  id: string; order_no: string | null; status: string; customer_name: string; company_code: string;
  order_date: string; due_date: string; po_no: string; sale_person: string; note: string;
  vat_rate: number; vat_included: boolean; wht_rate: number; header_discount_type: "percent" | "amount"; header_discount_value: number; shipping_fee: number;
  lines: EditorLine[]; meta: Record<string, SoReadMeta>; orphan_mos: SoLineMo[]; price_hidden: boolean;
};

function parse(d: Record<string, unknown> & { lines?: Record<string, unknown>[] }): Loaded {
  const meta: Record<string, SoReadMeta> = {};
  const lines: EditorLine[] = (d.lines ?? []).map((l) => {
    const id = String(l.id);
    meta[id] = {
      mo_id: (l.mo_id as string) ?? null, mo_no: (l.mo_no as string) ?? null, quote_no: (l.quote_no as string) ?? null, group: null,
      progress: (l.progress as SoLineProgress | null) ?? null, stage: (l.stage as SoLineStage | null) ?? null,
      due_date: l.due_date ? String(l.due_date).slice(0, 10) : null,
    };
    return {
      tempId: id, sku: (l.sku as string) ?? null, product_name: (l.product_name as string) ?? "", qty: Number(l.qty) || 0, unit: (l.unit as string) || "ชิ้น",
      unit_price: Number(l.unit_price) || 0, discount_type: (l.discount_type as string) === "percent" ? "percent" : "amount",
      discount_value: Number(l.discount_value) || 0, note: (l.note as string) || undefined, image_url: (l.image_url as string | null) ?? null,
    } as EditorLine;
  });
  return {
    id: String(d.id), order_no: (d.order_no as string) ?? null, status: String(d.status ?? "confirmed"),
    customer_name: (d.customer_name as string) ?? "", company_code: (d.company_code as string) ?? "",
    order_date: String(d.order_date ?? "").slice(0, 10), due_date: d.due_date ? String(d.due_date).slice(0, 10) : "",
    po_no: (d.customer_po_no as string) ?? "", sale_person: (d.sale_person_name as string) ?? "", note: (d.note as string) ?? "",
    vat_rate: Number(d.vat_rate ?? 7), vat_included: !!d.vat_included, wht_rate: Number(d.wht_rate ?? 0),
    header_discount_type: (d.header_discount_type as "percent" | "amount") ?? "amount", header_discount_value: Number(d.header_discount_value ?? 0),
    shipping_fee: Number(d.shipping_fee ?? 0),
    lines, meta, orphan_mos: ((d.orphan_mos as SoLineMo[]) ?? []), price_hidden: !!d.price_hidden,
  };
}

export function SoOrderDrawer({ orderId, onClose, onChanged }: { orderId: string | null; onClose: () => void; onChanged?: () => void }) {
  const t = useT();
  const toast = useToast();
  const isPhone = useViewportLayout() === "phone";
  const canAct = usePermission("so.create");
  const [data, setData] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState<Record<string, string>>({});
  const [linkFor, setLinkFor] = useState<EditorLine | null>(null);
  const [openFor, setOpenFor] = useState<EditorLine | null>(null);
  const [busy, setBusy] = useState(false);
  const [openAll, setOpenAll] = useState(false);   // เปิดใบสั่งผลิตทั้งใบ (จากแผงเส้นทาง)
  const [pathTick, setPathTick] = useState(0);

  const load = useCallback(async (id: string, quiet = false) => {
    if (!quiet) setLoading(true);
    setErr(null);
    try {
      const r = await apiFetch(`/api/so-orders/${id}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error || !j.data) throw new Error(j.error || t("เปิดใบสั่งขายไม่สำเร็จ", "Couldn't open the sales order"));
      setData(parse(j.data));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [t]);

  useEffect(() => { if (orderId) { setData(null); void load(orderId); } }, [orderId, load]);
  // ชื่อบริษัท (ไม่มีก็โชว์รหัส)
  useEffect(() => {
    if (!orderId || Object.keys(companyName).length) return;
    apiFetch("/api/admin/companies").then((r) => r.json()).then((j) => {
      setCompanyName(Object.fromEntries(((j.data ?? []) as { company_code: string; name: string }[]).map((c) => [c.company_code, c.name])));
    }).catch(() => undefined);
  }, [orderId, companyName]);

  const totals = useMemo(() => calculateEditorTotals(data?.lines ?? [], {
    vatRate: data?.vat_rate ?? 7, vatIncluded: !!data?.vat_included, whtRate: data?.wht_rate ?? 0,
    headerDiscountType: data?.header_discount_type ?? "amount", headerDiscountValue: data?.header_discount_value ?? 0, shippingFee: data?.shipping_fee ?? 0,
  }), [data]);

  const patch = useCallback(async (body: Record<string, unknown>) => {
    const res = await apiFetch(`/api/so-orders/${orderId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j?.error) throw new Error(j?.error || t("ทำรายการไม่สำเร็จ", "Something went wrong"));
    return j;
  }, [orderId, t]);
  const refresh = useCallback(() => { if (orderId) void load(orderId, true); setPathTick((n) => n + 1); onChanged?.(); }, [orderId, load, onChanged]);
  const confirmOpenAll = async () => {
    setBusy(true);
    try { await patch({ action: "open_mo" }); toast.success(t("เปิด/ผูกใบสั่งผลิตให้แล้ว", "Production orders opened/linked")); setOpenAll(false); refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const onLinkPicked = async (row: MoPickRow | undefined) => {
    const l = linkFor; if (!row || !l || !data) return;
    const norm = (s: string | null | undefined) => String(s ?? "").trim().toUpperCase();
    if (l.sku && row.sku && norm(l.sku) !== norm(row.sku)) { toast.error(t(`รหัสสินค้าไม่ตรง: รายการ ${l.sku} · ใบสั่งผลิต ${row.sku}`, `Code mismatch: line ${l.sku} · order ${row.sku}`)); return; }
    if (row.so_order_no && row.so_order_no !== data.order_no) { toast.error(t(`${row.mo_no} ผูกใบสั่งขาย ${row.so_order_no} อยู่แล้ว`, `${row.mo_no} is already linked to ${row.so_order_no}`)); return; }
    setBusy(true);
    try {
      await patch({ action: "link_mo", line_id: l.tempId, mo_id: row.mo_id });
      setLinkFor(null);
      toast.undo(t(`ผูก ${row.mo_no} กับ ${l.sku ?? l.product_name} แล้ว`, `Linked ${row.mo_no} to ${l.sku ?? l.product_name}`), async () => {
        try { await patch({ action: "unlink_mo", mo_id: row.mo_id }); toast.success(t("ย้อนกลับแล้ว", "Undone")); refresh(); }
        catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
      }, { ms: 10000 });
      refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const confirmOpenMo = async () => {
    const l = openFor; if (!l) return;
    setBusy(true);
    try {
      await patch({ action: "open_mo", line_id: l.tempId });
      toast.success(t(`เปิดใบสั่งผลิตให้ ${l.sku ?? l.product_name} แล้ว`, `Opened a production order for ${l.sku ?? l.product_name}`));
      setOpenFor(null); refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const open = !!orderId;
  const live = !!data && data.status !== "cancelled";
  const st = data ? soOrderStatusChip(data.status, t) : null;
  const title = data?.order_no ?? t("ใบสั่งขาย", "Sales order");

  const actions = orderId && (
    <div className="flex flex-wrap items-center gap-2">
      <a href={`/sales/orders?open=${orderId}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700">
        <Icon name="open" /> {t("เปิดหน้าเต็ม", "Open full page")}</a>
      <a href={`/print/so-order-status/${orderId}`} target="_blank" rel="noopener noreferrer" title={t("ใบไว้เดินเช็กของจริง — ระบบบอกขั้นไหน · ติ๊กขั้นที่เห็นจริง · นับได้กี่ชิ้น", "Checklist for walking the floor — stages, ticks and counts")}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">
        <Icon name="print" /> {t("พิมพ์ใบเช็กสถานะ", "Print status checklist")}</a>
      {data?.price_hidden && <span className="text-[11px] text-slate-400">{t("ซ่อนราคา (ไม่มีสิทธิ์ดูราคา)", "Prices hidden (no permission)")}</span>}
    </div>
  );

  const body = (
    <div className="space-y-3">
      {loading && <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />)}</div>}
      {!loading && err && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-3 text-sm text-rose-700">
          {err} <button type="button" onClick={() => orderId && void load(orderId)} className="ml-2 underline">{t("ลองใหม่", "Retry")}</button>
        </div>
      )}
      {!loading && !err && data && orderId && (
        <SoDocPathPanel orderId={orderId} reloadKey={pathTick} actions={{
          mo: canAct && live ? { label: "เปิดใบสั่งผลิต", label_en: "Open production", onClick: () => setOpenAll(true) } : null,
          ship: live ? { label: "เปิดใบขาย/ส่งของ", label_en: "Invoice & ship", href: `/sales/orders?open=${orderId}` } : null,
        }} />
      )}
      {!loading && !err && data && (
        <SoOrderReadView
          header={{
            companyName: companyName[data.company_code] ?? data.company_code, customerName: data.customer_name,
            orderDate: data.order_date, dueDate: data.due_date, poNo: data.po_no, salePerson: data.sale_person, note: data.note, status: data.status,
          }}
          lines={data.lines} meta={data.meta} totals={totals}
          canOpenMo={false} onOpenMo={() => undefined}
          orphanMos={data.orphan_mos}
          onLinkMo={canAct && live ? (l) => setLinkFor(l) : undefined}
          onOpenLineMo={canAct && live ? (l) => setOpenFor(l) : undefined}
          hidePrices={data.price_hidden} />
      )}
    </div>
  );

  return (
    <>
      {isPhone ? (
        <BottomSheet open={open} onClose={onClose} maxHeight="100dvh" backKey="so-order-drawer"
          title={<span className="inline-flex items-center gap-2">{title}{st && <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${st.cls}`}>{st.label}</span>}</span>}
          subtitle={data?.customer_name} footer={actions}>
          {body}
        </BottomSheet>
      ) : (
        <Drawer open={open} onClose={onClose} title={title} subtitle={data?.customer_name || undefined}
          badges={st ? <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>{st.label}</span> : undefined}
          size="xl" expandWidths={[900, 1280]} storageKey="so-order-drawer" footer={actions}>
          {body}
        </Drawer>
      )}
      {linkFor && <MoMultiPickerModal open single scope="open" initialQuery={linkFor.sku ?? ""}
        title={t(`ผูกใบสั่งผลิตให้ ${linkFor.sku ?? linkFor.product_name}`, `Link a production order to ${linkFor.sku ?? linkFor.product_name}`)}
        confirmLabel={busy ? t("กำลังผูก…", "Linking…") : t("ผูกใบนี้", "Link this")}
        description={t("เลือกใบสั่งผลิตที่ทำรายการนี้ (รหัสสินค้าต้องตรงกัน) — ใบที่มีป้าย “ผูก SO… แล้ว” เป็นของใบสั่งขายอื่น", "Pick the production order for this line (codes must match) — orders tagged “linked SO…” belong to another sales order")}
        onClose={() => !busy && setLinkFor(null)} onConfirm={(rows) => void onLinkPicked(rows[0])}
        exclude={Object.values(data?.meta ?? {}).map((m) => m.mo_no).filter((x): x is string => !!x)} />}
      <ConfirmDialog open={!!openFor} onClose={() => !busy && setOpenFor(null)} onConfirm={() => void confirmOpenMo()} loading={busy}
        title={t("เปิดใบสั่งผลิตใหม่", "Open a new production order")} confirmText={t("เปิดใบ", "Open")}
        message={openFor ? t(
          `เปิดใบสั่งผลิตให้ ${openFor.sku ?? openFor.product_name} จำนวน ${openFor.qty} ${openFor.unit} (กางสูตรให้) — ย้อนกลับในนี้ไม่ได้ ถ้าเปิดผิดให้ยกเลิกใบที่หน้าใบสั่งผลิต`,
          `Open a production order for ${openFor.sku ?? openFor.product_name}, qty ${openFor.qty} ${openFor.unit} (BOM exploded) — can't be undone here; cancel it on the production order page if needed`) : ""} />
      <ConfirmDialog open={openAll} onClose={() => !busy && setOpenAll(false)} onConfirm={() => void confirmOpenAll()} loading={busy}
        title={t("เปิดใบสั่งผลิตทั้งใบ", "Open production for this order")} confirmText={t("เปิดใบ", "Open")}
        message={t("เปิด/ผูกใบสั่งผลิตให้ทุกรายการที่ยังไม่มี (กางสูตรให้) — ย้อนกลับในนี้ไม่ได้ ถ้าเปิดผิดให้ยกเลิกใบที่หน้าใบสั่งผลิต",
          "Open or link production orders for every line that has none (BOM exploded) — can't be undone here; cancel on the production order page if needed")} />
    </>
  );
}
