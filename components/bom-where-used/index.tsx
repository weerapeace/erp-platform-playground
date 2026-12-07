"use client";

/**
 * BomWhereUsed — ของกลาง: "สินค้าตัวนี้ถูกใช้ในสูตรผลิตของอะไรบ้าง" (ย้อน BOM)
 *
 * แท็บ BOM ในหน้า SKU เดิมตอบได้แค่ "สูตรของสินค้าตัวนี้" (มันผลิตจากอะไร)
 * ตัวนี้ตอบอีกทาง: ของชิ้นนี้ (เช่น กระดุม/เชือก) ไปอยู่ในสูตรของสินค้าตัวไหนบ้าง ใช้กี่ชิ้น
 *
 * กดรหัสสินค้า = เปิดจอสินค้าตัวนั้น · กด "เปิดสูตร" = ไปหน้า BOM ที่สูตรนั้น
 * ไม่มีสูตรไหนใช้ = โชว์บรรทัดเดียวบอกว่ายังไม่ถูกใช้ (ไม่รก)
 *
 * แท็บ (เจ้าของเลือก 2026-12-07 · สเปก BOM §8 Where Used): สูตรปัจจุบัน (จัดกลุ่มตามรุ่น) · ใบสั่งผลิต (ใบที่ยังเปิด) · ประวัติ (สูตรที่ปิดใช้ + ใบที่ปิด/ยกเลิก)
 *   ใบสั่งผลิตมาจาก mo_materials = สำเนาตอนเปิดใบ → แก้สูตรทีหลัง ใบเดิมไม่เปลี่ยน
 *
 * หลายรหัสพร้อมกัน: skuCodes=[…] (เช่น ทั้งแผงผ้า) → มีคอลัมน์ "ชิ้น" บอกว่าแถวนั้นมาจากรหัสไหน (componentCell = แต่งป้ายเอง)
 *
 * ใช้ที่: MasterRecordDrawer (moduleKey=skus-v2) และหน้า /master/skus — แท็บ "BOM (สูตรผลิต)" · แผงผ้า Swatch (ป๊อปดูทั้งแผ่น)
 * ของกลางที่ใช้: MiniTable · HoverPreview · apiFetch · r2ImageUrl · MasterRecordDrawer
 */

import { useCallback, useEffect, useState, type ReactNode } from "react";
import nextDynamic from "next/dynamic";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { HoverPreview } from "@/components/hover-image";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";

const MasterRecordDrawer = nextDynamic(() => import("@/components/master-crud").then((m) => m.MasterRecordDrawer), { ssr: false });

type Row = {
  line_id: string;
  component_sku: string | null;
  bom_code: string | null;
  version: string | null;
  status: string | null;
  bom_active: boolean;
  is_default: boolean;
  product_sku: string | null;
  product_name: string | null;
  product_sku_id: string | null;
  product_image: string | null;
  qty: number | null;
  uom: string | null;
  slot_code: string | null;
  waste_percent: number | null;
  is_optional: boolean;
  parent_id?: string | null;
  parent_code?: string | null;
  parent_name?: string | null;
};
type Mo = {
  mo_id: string; mo_no: string; component_sku: string | null; status: string | null; open: boolean;
  product_sku: string | null; product_name: string | null; bom_code: string | null; bom_version: string | null;
  mo_qty: number | null; required_qty: number | null; uom: string | null; due_date: string | null;
  materials_issued: boolean; cut_done: boolean;
};
type Tab = "current" | "mo" | "history";
const MO_STATUS: Record<string, string> = { draft: "เปิดอยู่", confirmed: "ยืนยันแล้ว", in_progress: "กำลังผลิต", in_production: "กำลังผลิต", ready: "พร้อมส่ง", done: "ปิดงานแล้ว", cancelled: "ยกเลิก" };
const parentLabel = (r: Row) => (r.parent_id ? [r.parent_code, r.parent_name].filter(Boolean).join(" · ") || "รุ่นไม่มีชื่อ" : "ไม่ระบุรุ่น");

const imgSrc = (v: string | null, w: number) => (!v ? null : v.startsWith("http") ? v : r2ImageUrl(v, w));
const fmtQty = (n: number | null) => (n == null ? "—" : n.toLocaleString("th-TH", { maximumFractionDigits: 4 }));

export function BomWhereUsed({ skuId, skuCode, skuCodes, componentCell }: {
  skuId?: string;
  /** รู้รหัสอยู่แล้วก็ส่งมาได้ (ประหยัดการค้นรหัสฝั่งเซิร์ฟเวอร์) */
  skuCode?: string | null;
  /** หลายรหัสพร้อมกัน (≤ 300) → เพิ่มคอลัมน์ "ชิ้น" */
  skuCodes?: string[];
  /** ป้ายในคอลัมน์ "ชิ้น" (ไม่ส่ง = รหัส SKU) */
  componentCell?: (skuCode: string) => ReactNode;
}) {
  const multi = !!skuCodes?.length;
  const codesKey = multi ? skuCodes!.join(",") : "";
  const [rows, setRows] = useState<Row[]>([]);
  const [mos, setMos] = useState<Mo[]>([]);
  const [tab, setTab] = useState<Tab>("current");
  const [loading, setLoading] = useState(true);
  const [openSkuId, setOpenSkuId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!skuId && !skuCode && !codesKey) { setLoading(false); return; }
    setLoading(true);
    try {
      const p = codesKey ? `skus=${encodeURIComponent(codesKey)}` : skuCode ? `sku=${encodeURIComponent(skuCode)}` : `sku_id=${encodeURIComponent(skuId ?? "")}`;
      const j = await apiFetch(`/api/bom/where-used?${p}&mos=1`).then((r) => r.json());
      setRows(Array.isArray(j.data) ? (j.data as Row[]) : []);
      setMos(Array.isArray(j.mos) ? (j.mos as Mo[]) : []);
    } catch { setRows([]); setMos([]); }
    finally { setLoading(false); }
  }, [skuId, skuCode, codesKey]);

  useEffect(() => { void load(); }, [load]);

  const columns: MiniColumn<Row>[] = [
    ...(multi ? [{
      key: "component", header: "ชิ้น", width: "7rem",
      sortValue: (r: Row) => r.component_sku ?? "", sortLabel: "ชิ้น",
      cell: (r: Row) => r.component_sku ? (componentCell ? componentCell(r.component_sku) : <span className="font-mono text-[11.5px] text-slate-600">{r.component_sku}</span>) : "—",
    } satisfies MiniColumn<Row>] : []),
    {
      key: "product", header: "สินค้าที่ใช้ของชิ้นนี้", width: "2fr",
      sortValue: (r) => r.product_sku ?? "", sortLabel: "รหัสสินค้า",
      cell: (r) => (
        <div className="flex items-center gap-2 min-w-0">
          <HoverPreview url={imgSrc(r.product_image, 640)} previewW={420}>
            <div className="w-8 h-8 shrink-0 rounded border border-slate-100 bg-white flex items-center justify-center overflow-hidden">
              {r.product_image
                ? <img src={imgSrc(r.product_image, 80) ?? ""} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
                : <span className="text-slate-200 text-xs">📦</span>}
            </div>
          </HoverPreview>
          <div className="min-w-0">
            {r.product_sku_id ? (
              <button type="button" onClick={() => setOpenSkuId(r.product_sku_id)}
                className="block text-left text-[12.5px] font-medium text-blue-600 hover:underline truncate max-w-[16rem]"
                title="เปิดหน้าสินค้าตัวนี้">{r.product_sku}</button>
            ) : (
              <span className="block text-[12.5px] font-medium text-slate-700 truncate max-w-[16rem]">{r.product_sku ?? "—"}</span>
            )}
            <span className="block text-[11px] text-slate-400 truncate max-w-[16rem]">{r.product_name ?? "—"}</span>
          </div>
        </div>
      ),
    },
    {
      key: "qty", header: "ใช้", align: "right", width: "7rem",
      sortValue: (r) => r.qty ?? 0, sortLabel: "จำนวนที่ใช้",
      cell: (r) => <span className="tabular-nums text-[12.5px] text-slate-700">{fmtQty(r.qty)} <span className="text-[11px] text-slate-400">{r.uom ?? ""}</span></span>,
    },
    {
      key: "slot", header: "ตำแหน่ง/ช่อง", width: "8rem",
      sortValue: (r) => r.slot_code ?? "", sortLabel: "ตำแหน่ง",
      cell: (r) => <span className="text-[12px] text-slate-500">{r.slot_code || "—"}{r.is_optional && <span className="ml-1 text-[10px] text-amber-600">(ไม่บังคับ)</span>}</span>,
    },
    {
      key: "bom", header: "สูตร", width: "9rem",
      sortValue: (r) => r.bom_code ?? "", sortLabel: "รหัสสูตร",
      cell: (r) => (
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-slate-500 font-mono truncate max-w-[6rem]" title={r.bom_code ?? ""}>{r.bom_code ?? "—"}</span>
          {r.version && <span className="text-[10px] text-slate-400">{r.version}</span>}
          {!r.bom_active && <span className="text-[10px] px-1 rounded bg-slate-100 text-slate-500">ปิด</span>}
        </div>
      ),
    },
    {
      key: "open", header: "", align: "right", width: "9.5rem",
      cell: (r) => r.product_sku ? (
        <div className="flex justify-end gap-1">
          {r.bom_code && <a href={`/master/bom/view?code=${encodeURIComponent(r.bom_code)}`} target="_blank" rel="noopener noreferrer"
            className="text-[11px] px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 whitespace-nowrap"
            title="ดูสูตรแบบช่างตัด / จัดซื้อ">ดู</a>}
          <a href={`/master/bom-headers?open=${encodeURIComponent(r.product_sku)}`} target="_blank" rel="noopener noreferrer"
            className="text-[11px] px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 whitespace-nowrap"
            title="เปิดสูตรนี้ในหน้า BOM">เปิดสูตร ↗</a>
        </div>
      ) : null,
    },
  ];

  const moColumns: MiniColumn<Mo>[] = [
    ...(multi ? [{ key: "component", header: "ชิ้น", width: "7rem", sortValue: (m: Mo) => m.component_sku ?? "",
      cell: (m: Mo) => m.component_sku ? (componentCell ? componentCell(m.component_sku) : <span className="font-mono text-[11.5px] text-slate-600">{m.component_sku}</span>) : "—" } satisfies MiniColumn<Mo>] : []),
    { key: "mo", header: "ใบสั่งผลิต", width: "8rem", sortValue: (m) => m.mo_no, cell: (m) => (
      <a href={m.open ? `/master/work-board?mo=${encodeURIComponent(m.mo_id)}` : "/master/manufacturing-orders"} target="_blank" rel="noopener noreferrer"
        className="font-mono text-[12px] text-blue-600 hover:underline" title="เปิดใบสั่งผลิต">{m.mo_no}</a>) },
    { key: "product", header: "สินค้า", width: "2fr", sortValue: (m) => m.product_sku ?? "", cell: (m) => (
      <div className="min-w-0"><div className="truncate text-[12.5px] text-slate-700">{m.product_sku ?? "—"}</div><div className="truncate text-[11px] text-slate-400">{m.product_name ?? ""}</div></div>) },
    { key: "status", header: "สถานะ", width: "7rem", sortValue: (m) => m.status ?? "", cell: (m) => (
      <span className={`text-[11px] px-1.5 py-0.5 rounded ${m.open ? "bg-indigo-50 text-indigo-700" : "bg-slate-100 text-slate-500"}`}>
        {MO_STATUS[m.status ?? ""] ?? m.status ?? "—"}{m.materials_issued ? " · เบิกแล้ว" : ""}</span>) },
    { key: "need", header: "ใช้ทั้งใบ", align: "right", width: "7rem", sortValue: (m) => m.required_qty ?? 0,
      cell: (m) => <span className="tabular-nums text-[12.5px] text-slate-700">{fmtQty(m.required_qty)} <span className="text-[11px] text-slate-400">{m.uom ?? ""}</span>{m.mo_qty ? <span className="block text-[10.5px] text-slate-400">ผลิต {fmtQty(m.mo_qty)}</span> : null}</span> },
    { key: "bom", header: "สูตรตอนเปิดใบ", width: "8rem", sortValue: (m) => m.bom_code ?? "",
      cell: (m) => <span className="text-[11px] font-mono text-slate-500 truncate" title={m.bom_code ?? ""}>{m.bom_code ?? "—"}{m.bom_version ? ` · ${m.bom_version}` : ""}</span> },
  ];

  if (loading) return <div className="text-xs text-slate-400 py-2">กำลังตรวจว่ามีสูตรไหนใช้ของชิ้นนี้…</div>;

  if (rows.length === 0 && mos.length === 0) {
    return (
      <div className="rounded-lg border border-slate-150 bg-slate-50/60 px-3 py-2.5">
        <p className="text-[12.5px] text-slate-500">🔎 <span className="font-medium">ใช้ในสูตรของสินค้าอื่น</span> — ยังไม่มีสูตรไหนใช้สินค้าชิ้นนี้เป็นวัตถุดิบ</p>
      </div>
    );
  }

  const current = rows.filter((r) => r.bom_active);
  const oldBoms = rows.filter((r) => !r.bom_active);
  const openMos = mos.filter((m) => m.open);
  const closedMos = mos.filter((m) => !m.open);
  const products = new Set(current.map((r) => r.product_sku ?? "").filter(Boolean)).size;
  const parents = new Set(current.map((r) => r.parent_id ?? r.product_sku ?? "").filter(Boolean)).size;
  const boms = new Set(current.map((r) => r.bom_code ?? "").filter(Boolean)).size;
  const tabBtn = (t: Tab, label: string, n: number) => (
    <button type="button" onClick={() => setTab(t)}
      className={`h-7 rounded-md border px-2.5 text-[12px] ${tab === t ? "border-blue-400 bg-blue-50 text-blue-700 font-medium" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
      {label} {n.toLocaleString("th-TH")}</button>);
  const bomTable = (list: Row[], footnote: string) => (
    <MiniTable
      rows={list}
      rowKey={(r) => r.line_id}
      columns={columns}
      title={<span className="text-[13px] font-medium text-slate-700">🔎 ใช้ใน {parents.toLocaleString("th-TH")} รุ่น · {products.toLocaleString("th-TH")} สินค้า · {boms.toLocaleString("th-TH")} สูตร</span>}
      countUnit="บรรทัด"
      searchText={(r) => `${r.product_sku ?? ""} ${r.product_name ?? ""} ${r.bom_code ?? ""} ${r.slot_code ?? ""} ${r.component_sku ?? ""} ${parentLabel(r)}`}
      searchPlaceholder="ค้นหาสินค้า / รุ่น / รหัสสูตร…"
      groupBy={parentLabel}
      groupLabel="รุ่น"
      defaultGrouped
      groupCollapsible
      dense
      maxHeightClass="max-h-[420px]"
      emptyText="ไม่มีสูตรในกลุ่มนี้"
      footnote={footnote}
    />);
  const moTable = (list: Mo[]) => (
    <MiniTable
      rows={list}
      rowKey={(m) => `${m.mo_id}:${m.component_sku ?? ""}`}
      columns={moColumns}
      countUnit="ใบ"
      searchText={(m) => `${m.mo_no} ${m.product_sku ?? ""} ${m.product_name ?? ""} ${m.bom_code ?? ""}`}
      searchPlaceholder="ค้นหาเลขใบ / สินค้า…"
      dense
      maxHeightClass="max-h-[420px]"
      emptyText="ไม่มีใบสั่งผลิต"
      footnote="ยอดในใบสั่งผลิตเป็นสำเนาตอนเปิดใบ — แก้สูตรทีหลัง ใบเดิมไม่เปลี่ยน"
    />);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {tabBtn("current", "สูตรปัจจุบัน", current.length)}
        {tabBtn("mo", "ใบสั่งผลิตที่เปิดอยู่", openMos.length)}
        {tabBtn("history", "ประวัติ", oldBoms.length + closedMos.length)}
      </div>
      {tab === "current" && bomTable(current, "ย้อนจากสูตรผลิต (BOM) ที่ใช้งานอยู่ทุกใบที่มีสินค้าชิ้นนี้ในรายการวัตถุดิบ")}
      {tab === "mo" && moTable(openMos)}
      {tab === "history" && (
        <div className="space-y-3">
          {oldBoms.length > 0 && bomTable(oldBoms, "สูตรที่ปิดใช้แล้ว (เก็บไว้เป็นประวัติ)")}
          {closedMos.length > 0 ? moTable(closedMos) : oldBoms.length === 0 ? <p className="text-[12.5px] text-slate-500 px-1">ยังไม่มีประวัติ</p> : null}
        </div>
      )}
      {openSkuId && (
        <MasterRecordDrawer moduleKey="skus-v2" apiPath="skus" recordId={openSkuId}
          onClose={() => setOpenSkuId(null)} />
      )}
    </div>
  );
}

export default BomWhereUsed;
