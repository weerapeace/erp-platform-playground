"use client";
/**
 * ParentProductionTab — แท็บ "🏭 ผลิต" ของ Parent SKU (แทนแท็บ "ปัญหา" · เจ้าของขอ 2026-11-11)
 *
 *   1) เลือกสี/SKU (สูตรผลิตผูกกับ SKU ลูก ไม่ใช่ Parent) — เปิดตัวที่สูตรแก้ล่าสุดก่อน
 *   2) สูตรผลิต (BOM) — หลายเวอร์ชัน = แท็บ (ล่าสุดก่อน) · วัตถุดิบ + รายละเอียดแบบหน้าทำสูตร (งานเหมา · ค่าแรง · หมายเหตุ)
 *      ปุ่ม "แก้ในตัวทำสูตร" / "สร้างสูตร" = BomEditorModal (ของกลาง)
 *   3) ปัญหาที่เคยเจอ = ParentIssuesPanel (ของกลาง ตัวเดิมของแท็บปัญหา)
 *   4) ประวัติการผลิต — ใบสั่งผลิตของทุก SKU ในรุ่น: วันที่ · จำนวน · ใครทำ · สถานะ · กดเปิด MoStatusModal (ของกลาง)
 * ข้อมูล: GET /api/parent-skus/[id]/production (products.view) · กฎ lib/parent-production
 * ของกลางที่ใช้: ScrollTabs · MiniTable · HoverImage · state-views · BomEditorModal · ParentIssuesPanel · MoStatusModal · MO_STATUS_TONE_CLASS
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { r2ImageUrl } from "@/lib/r2-image";
import { ScrollTabs } from "@/components/scroll-tabs";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { HoverImage } from "@/components/hover-image";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ParentIssuesPanel } from "@/components/parent-issues-panel";
import { MO_STATUS_TONE_CLASS } from "@/lib/mo-status";
import { pickDefaultSku, productionHistoryStatus, sortBomVersions } from "@/lib/parent-production";
import { useLang, useT } from "@/components/i18n";
import { bomUomLabel } from "@/lib/bom-i18n";

const BomEditorModal = dynamic(() => import("@/components/bom-editor-modal").then((m) => m.BomEditorModal), { ssr: false });
const MoStatusModal = dynamic(() => import("@/components/mo-status-modal").then((m) => m.MoStatusModal), { ssr: false });

type Sku = { id: string; code: string; name: string | null; color: string | null; image_key: string | null; is_active: boolean };
type BomLine = { component_sku: string | null; component_name: string | null; qty: number | string | null; uom: string | null; waste_percent: number | string | null; slot_code: string | null; material_type: string | null; image_key: string | null };
type Bom = {
  id: string; bom_code: string; product_sku: string | null; product_name: string | null; version: string | null; status: string | null;
  is_default: boolean; note: string | null; effective_from: string | null; updated_at: string | null;
  lines: BomLine[]; piecework: { job_name: string | null; rate: number | string | null; qty_per: number | string | null }[];
  labor: { craftsman_name: string | null; rate: number | string | null; is_current: boolean }[];
};
type Mo = {
  id: string; mo_no: string; product_sku: string | null; qty: number; status: string | null; date: string | null;
  finished_received_at: string | null; dispatched: number; received: number; people: string[]; departments: string[];
};
type Data = { skus: Sku[]; boms: Bom[]; mos: Mo[] };

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const fmt = (v: unknown, d = 2) => num(v).toLocaleString("th-TH", { maximumFractionDigits: d });
const baht = (v: unknown) => `฿${num(v).toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;
const thDate = (s: string | null) => (s ? new Date(`${s.slice(0, 10)}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "—");

export function ParentProductionTab({ parentId }: { parentId: string | null }) {
  const { can } = useAuth();
  const t = useT();
  const { lang } = useLang();   // ภาษาตามปุ่ม TH/EN กลางของบัญชี (เจ้าของขอ 2026-12-03 "ขอโหมด English ด้วย")
  const canEditBom = can("products.edit");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [sku, setSku] = useState<string | null>(null);
  const [bomCode, setBomCode] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ sku: string; name: string | null; newVersion: boolean } | null>(null);
  const [openMo, setOpenMo] = useState<string | null>(null);
  const [onlyThisSku, setOnlyThisSku] = useState(false);
  const [showAllSkus, setShowAllSkus] = useState(false);   // SKU ที่ยังไม่มีสูตร/ไม่เคยผลิต พับไว้ (รุ่นหนึ่งมีได้ 20+ ตัว)

  const load = useCallback(async () => {
    if (!parentId) return;
    setErr("");
    try {
      const r = await apiFetch(`/api/parent-skus/${encodeURIComponent(parentId)}/production`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t(`โหลดไม่สำเร็จ (${r.status})`, `Couldn't load (${r.status})`));
      setData({ skus: j.skus ?? [], boms: j.boms ?? [], mos: j.mos ?? [] });
    } catch (e) { setErr(e instanceof Error ? e.message : t("โหลดข้อมูลการผลิตไม่สำเร็จ", "Couldn't load production data")); }
  }, [parentId]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  // เลือก SKU ตั้งต้น = สูตรแก้ล่าสุด
  useEffect(() => {
    if (!data || sku) return;
    setSku(pickDefaultSku(data.skus.map((s) => s.code), data.boms));
  }, [data, sku]);

  const bomCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of data?.boms ?? []) if (b.product_sku) m.set(b.product_sku, (m.get(b.product_sku) ?? 0) + 1);
    return m;
  }, [data]);
  const versions = useMemo(() => sortBomVersions((data?.boms ?? []).filter((b) => b.product_sku === sku)), [data, sku]);
  const bom = versions.find((b) => b.bom_code === bomCode) ?? versions[0] ?? null;
  useEffect(() => { setBomCode(versions[0]?.bom_code ?? null); }, [sku]);   // eslint-disable-line react-hooks/exhaustive-deps
  const skuRow = data?.skus.find((s) => s.code === sku) ?? null;
  // ชิป SKU: ตัวที่มีสูตรหรือเคยผลิตโชว์ก่อน · ที่เหลือพับ (ไม่มีตัวไหนมีข้อมูลเลย = โชว์ทั้งหมด)
  const { mainSkus, restSkus } = useMemo(() => {
    const all = data?.skus ?? [];
    const busy = new Set([...(data?.boms ?? []).map((b) => b.product_sku), ...(data?.mos ?? []).map((m) => m.product_sku)]);
    const main = all.filter((s) => busy.has(s.code) || s.code === sku);
    return main.length === 0 ? { mainSkus: all, restSkus: [] as Sku[] } : { mainSkus: main, restSkus: all.filter((s) => !main.includes(s)) };
  }, [data, sku]);
  const skuLabel = (s: Sku | null) => (s ? [s.color, s.code].filter(Boolean).join(" · ") : "");

  if (!parentId) return <div className="text-sm text-slate-400 py-8 text-center">{t("บันทึกสินค้าก่อน แล้วค่อยดูข้อมูลการผลิต", "Save the product first to see production data")}</div>;
  if (err) return <ErrorState title={t("โหลดข้อมูลการผลิตไม่สำเร็จ", "Couldn't load production data")} hint={err} onRetry={() => void load()} />;
  if (!data) return <LoadingState label={t("กำลังโหลดข้อมูลการผลิต…", "Loading production data…")} />;

  const lineCols: MiniColumn<BomLine>[] = [
    { key: "img", header: "", width: "2.5rem", cell: (l) => <HoverImage url={r2ImageUrl(l.image_key, 96)} size={28} alt={l.component_name ?? ""} /> },
    { key: "name", header: t("วัตถุดิบ", "Material"), width: "1fr", sortValue: (l) => l.component_name ?? "",
      cell: (l) => <div className="min-w-0"><div className="truncate text-slate-800">{l.component_name || l.component_sku || "—"}</div>
        <div className="text-[11px] text-slate-400 truncate">{[l.component_sku, l.slot_code].filter(Boolean).join(" · ")}</div></div> },
    { key: "qty", header: t("ใช้/ชิ้น", "Per unit"), width: "7rem", align: "right", sortValue: (l) => num(l.qty),
      cell: (l) => <span className="tabular-nums">{fmt(l.qty, 4)} <span className="text-slate-400">{bomUomLabel(l.uom, lang)}</span></span> },
    { key: "waste", header: t("เผื่อเสีย", "Waste"), width: "4.5rem", align: "right",
      cell: (l) => (num(l.waste_percent) ? <span className="tabular-nums text-slate-500">{fmt(l.waste_percent, 1)}%</span> : <span className="text-slate-300">—</span>) },
  ];

  const mos = onlyThisSku && sku ? data.mos.filter((m) => m.product_sku === sku) : data.mos;
  const skuByCode = new Map(data.skus.map((s) => [s.code, s]));
  const moCols: MiniColumn<Mo>[] = [
    { key: "date", header: t("วันที่", "Date"), width: "6.5rem", sortValue: (m) => m.date ?? "", cell: (m) => <span className="tabular-nums">{thDate(m.date)}</span> },
    { key: "mo", header: t("ใบสั่งผลิต", "MO"), width: "8.5rem", sortValue: (m) => m.mo_no,
      cell: (m) => <button type="button" onClick={() => setOpenMo(m.id)} className="text-violet-700 hover:underline font-mono text-[12px]">{m.mo_no}</button> },
    { key: "sku", header: t("สี / SKU", "Color / SKU"), width: "1fr", cell: (m) => <span className="truncate">{skuLabel(skuByCode.get(m.product_sku ?? "") ?? null) || m.product_sku}</span> },
    { key: "qty", header: t("จำนวน", "Qty"), width: "4.5rem", align: "right", sortValue: (m) => m.qty, cell: (m) => <span className="tabular-nums">{fmt(m.qty, 2)}</span> },
    { key: "who", header: t("ใครทำ", "Made by"), width: "1.3fr",
      cell: (m) => (m.people.length
        ? <span className="truncate" title={m.people.join(", ")}>{m.people.join(", ")}</span>
        : m.departments.length ? <span className="text-slate-500 truncate">{m.departments.join(", ")}</span>
        : <span className="text-slate-300">{t("ยังไม่จ่ายงาน", "Not assigned")}</span>) },
    { key: "status", header: t("สถานะ", "Status"), width: "7rem",
      cell: (m) => { const s = productionHistoryStatus(m, lang); return <span className={`text-[11px] px-2 py-0.5 rounded-full border whitespace-nowrap ${MO_STATUS_TONE_CLASS[s.tone]}`}>{s.label}</span>; } },
  ];
  const totalQty = mos.reduce((s, m) => s + (m.status === "cancelled" ? 0 : m.qty), 0);
  const totalRecv = mos.reduce((s, m) => s + m.received, 0);

  return (
    <div className="space-y-3">
      {/* 1) เลือกสี/SKU — สูตรผูกกับ SKU ลูก */}
      {data.skus.length === 0 ? (
        <EmptyState title={t("รุ่นนี้ยังไม่มี SKU ลูก", "This model has no SKUs yet")} hint={t("สร้าง SKU (สี/ไซซ์) ก่อน แล้วค่อยทำสูตรผลิตให้แต่ละตัว", "Create SKUs (color/size) first, then a BOM for each")} />
      ) : (
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-slate-500 mr-1">{t("สี / SKU:", "Color / SKU:")}</span>
          {(showAllSkus ? [...mainSkus, ...restSkus] : mainSkus).map((s) => {
            const on = s.code === sku; const n = bomCount.get(s.code) ?? 0;
            return (
              <button key={s.code} type="button" onClick={() => setSku(s.code)} title={n ? t(`${n} เวอร์ชัน`, `${n} versions`) : t("ยังไม่มีสูตร", "No BOM yet")}
                className={`inline-flex items-center gap-1.5 h-7 pl-1 pr-2 rounded-full border text-xs ${on ? "border-violet-400 bg-violet-50 text-violet-800" : n ? "border-slate-200 bg-white text-slate-700 hover:bg-slate-50" : "border-dashed border-slate-200 bg-white text-slate-400 hover:bg-slate-50"}`}>
                <HoverImage url={r2ImageUrl(s.image_key, 96)} size={20} rounded="rounded-full" alt={s.code} />
                <span>{skuLabel(s)}</span>
                {n > 0 && <span className="text-[10px] tabular-nums text-slate-400">{n}v</span>}
              </button>
            );
          })}
          {restSkus.length > 0 && (
            <button type="button" onClick={() => setShowAllSkus((v) => !v)} className="h-7 px-2 text-xs text-violet-700 hover:underline">
              {showAllSkus ? t("ซ่อน SKU ที่ยังไม่มีสูตร", "Hide SKUs without a BOM") : t(`+ อีก ${restSkus.length} SKU (ยังไม่มีสูตร/ไม่เคยผลิต)`, `+ ${restSkus.length} more SKUs (no BOM / never made)`)}
            </button>
          )}
        </div>
      )}

      {/* 2) สูตรผลิต */}
      {sku && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-end gap-2 px-3 pt-2 border-b border-slate-200">
            <span className="text-sm font-medium text-slate-800 pb-2 shrink-0"><Icon value="🧾" size={16} className="inline-block align-[-3px] mr-1" />{t("สูตรผลิต", "BOM")}</span>
            {versions.length > 0 && (
              <ScrollTabs activeKey={bom?.bom_code ?? null} className="flex-1 min-w-0">
                {versions.map((b, i) => (
                  <button key={b.bom_code} data-tab-key={b.bom_code} type="button" onClick={() => setBomCode(b.bom_code)}
                    className={`px-3 py-2 text-xs whitespace-nowrap border-b-2 ${b.bom_code === bom?.bom_code ? "border-orange-500 text-orange-600 font-medium" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
                    {b.version || "—"}{i === 0 ? t(" · ล่าสุด", " · latest") : ""}{b.is_default ? " ⭐" : ""}
                  </button>
                ))}
              </ScrollTabs>
            )}
            {canEditBom && (
              <span className="ml-auto flex gap-1.5 pb-1.5 shrink-0">
                {bom && <button type="button" onClick={() => setEditor({ sku, name: skuRow?.name ?? bom.product_name, newVersion: false })}
                  className="h-7 px-2.5 text-xs rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50">✎ {t("แก้ในตัวทำสูตร", "Edit in BOM editor")}</button>}
                <button type="button" onClick={() => setEditor({ sku, name: skuRow?.name ?? null, newVersion: !!bom })}
                  className="h-7 px-2.5 text-xs rounded-md border border-violet-300 text-violet-700 hover:bg-violet-50">{bom ? t("+ เวอร์ชันใหม่", "+ New version") : t("+ สร้างสูตร", "+ Create BOM")}</button>
              </span>
            )}
          </div>
          {!bom ? (
            <EmptyState className="m-3" title={t(`${skuLabel(skuRow)} ยังไม่มีสูตรผลิต`, `${skuLabel(skuRow)} has no BOM yet`)} hint={canEditBom ? t("กด “+ สร้างสูตร” เพื่อทำสูตรให้ SKU นี้", "Press “+ Create BOM” to make one for this SKU") : t("ให้ฝ่ายผลิตทำสูตรให้ SKU นี้ก่อน", "Ask production to create a BOM for this SKU")} />
          ) : (
            <div className="p-3 grid gap-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <MiniTable rows={bom.lines} columns={lineCols} rowKey={(l) => `${l.component_sku}|${l.slot_code}|${l.component_name}`} hideSearch dense
                countUnit={t("รายการ", "items")} emptyText={t("สูตรนี้ยังไม่มีวัตถุดิบ", "No materials in this BOM")} />
              <div className="space-y-3 text-xs">
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-1">{t("รายละเอียดสูตร", "BOM details")}</div>
                  <dl className="grid grid-cols-[6rem_1fr] gap-y-1">
                    <dt className="text-slate-400">{t("รหัสสูตร", "BOM code")}</dt><dd className="font-mono text-slate-700">{bom.bom_code}</dd>
                    <dt className="text-slate-400">{t("สถานะ", "Status")}</dt><dd className="text-slate-700">{bom.status === "active" ? t("ใช้งาน", "Active") : bom.status || "—"}{bom.is_default ? t(" · สูตรหลัก", " · main BOM") : ""}</dd>
                    <dt className="text-slate-400">{t("วัตถุดิบ", "Materials")}</dt><dd className="text-slate-700">{bom.lines.length} {t("รายการ", "items")}</dd>
                    <dt className="text-slate-400">{t("แก้ล่าสุด", "Last edited")}</dt><dd className="text-slate-700">{thDate(bom.updated_at)}</dd>
                  </dl>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-1">{t("งานเหมา", "Piecework")}</div>
                  {bom.piecework.length === 0 ? <div className="text-slate-300">{t("— ยังไม่ตั้ง", "— Not set")}</div> : (
                    <ul className="space-y-0.5">
                      {bom.piecework.map((p, i) => (
                        <li key={i} className="flex gap-2"><span className="flex-1 truncate text-slate-700">{p.job_name || "—"}</span>
                          <span className="tabular-nums text-slate-500">{num(p.qty_per) > 1 ? `${fmt(p.qty_per)} × ` : ""}{baht(p.rate)}</span></li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-1">{t("ค่าแรงประกอบ", "Assembly labor")}</div>
                  {bom.labor.filter((l) => l.is_current).length === 0 ? <div className="text-slate-300">{t("— ยังไม่ตั้ง", "— Not set")}</div> : (
                    <ul className="space-y-0.5">
                      {bom.labor.filter((l) => l.is_current).map((l, i) => (
                        <li key={i} className="flex gap-2"><span className="flex-1 truncate text-slate-700">{l.craftsman_name || t("ค่าแรงกลาง", "Standard rate")}</span>
                          <span className="tabular-nums text-slate-500">{baht(l.rate)}{t("/ชิ้น", "/pc")}</span></li>
                      ))}
                    </ul>
                  )}
                </div>
                {bom.note && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500 mb-1">{t("หมายเหตุสูตร", "BOM note")}</div>
                    <div className="whitespace-pre-wrap text-slate-700">{bom.note}</div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3) ปัญหาที่เคยเจอ (ตัวเดิมของแท็บปัญหา) */}
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <ParentIssuesPanel parentSkuId={parentId} editable bare />
      </div>

      {/* 4) ประวัติการผลิต */}
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <MiniTable rows={mos} columns={moCols} rowKey={(m) => m.id} hideSearch dense countUnit={t("ใบ", "MOs")}
          title={<span className="text-sm font-medium text-slate-800"><Icon value="🏭" size={16} className="inline-block align-[-3px] mr-1" />{t("ประวัติการผลิต", "Production history")}</span>}
          actions={
            <span className="flex items-center gap-3 text-xs text-slate-500">
              {mos.length > 0 && <span className="tabular-nums">{t(`สั่งผลิต ${fmt(totalQty, 0)} ชิ้น · ส่งแล้ว ${fmt(totalRecv, 0)}`, `Ordered ${fmt(totalQty, 0)} pcs · received ${fmt(totalRecv, 0)}`)}</span>}
              {sku && <label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={onlyThisSku} onChange={(e) => setOnlyThisSku(e.target.checked)} /> {t("เฉพาะ", "Only")} {skuLabel(skuRow)}</label>}
            </span>
          }
          emptyText={t("ยังไม่เคยสั่งผลิตสินค้ารุ่นนี้", "This model has never been produced")} />
      </div>

      {editor && (
        <BomEditorModal sku={editor.sku} productName={editor.name} newVersion={editor.newVersion}
          onClose={(changed) => { setEditor(null); if (changed) void load(); }} />
      )}
      {openMo && <MoStatusModal moId={openMo} onClose={() => setOpenMo(null)} onChanged={() => void load()} />}
    </div>
  );
}
