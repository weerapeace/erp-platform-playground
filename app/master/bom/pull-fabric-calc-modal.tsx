"use client";

/**
 * 🧵 ดึงผ้าจากหน้าคิดผ้า (/fabric-calc) เข้าสูตร BOM (2026-12-04 · ข้อเสนอ 4)
 *   เลือกการคำนวณที่บันทึกไว้ (ชุดของสินค้านี้ขึ้นก่อน — ผูกด้วยช่อง "SKU สินค้า" ในหน้าคิดผ้า) → ดูชิ้นตัดก่อน → เพิ่มเป็นบรรทัดวัตถุดิบ 1 ชิ้น = 1 บรรทัด
 *   ปริมาณคิดด้วยกฎกลาง lib/bom-calc (เดียวกับตาราง BOM/หน้าคิดผ้า) · หน้าแม่ทำปุ่ม "ย้อนกลับ" เอง
 * ของกลาง: ERPModal · MiniTable · /api/fabric-buy-calcs · /api/bom/material-groups · fabricQty
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { fabricQty } from "@/lib/bom-calc";
import type { FabricBuyCalcRow } from "@/app/api/fabric-buy-calcs/route";
import type { MaterialGroup } from "@/app/api/bom/material-groups/route";
import { emptyLine, type EditorLine } from "./line-editor";

type Piece = { label?: string | null; per_unit?: number | null; width_cm?: number | null; length_cm?: number | null; no_rotate?: boolean | null };
type Fabric = { id?: string | null; code?: string | null; name?: string | null; uom_id?: string | null; uom_name?: string | null; image_key?: string | null;
  supply_form?: "roll" | "sheet" | null; loss_percent?: number | null; material_type?: string | null; material_group_id?: string | null;
  fabric_width_cm?: number | null; sheet_width_cm?: number | null; sheet_length_cm?: number | null };
type Single = { fabric?: Fabric | null; face?: number | null; form?: "roll" | "sheet" | null; pieces?: Piece[]; source?: string | null };

const when = (s: string) => new Date(s).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** แปลงชุดคิดผ้า → บรรทัดสูตร (1 ชิ้นตัด = 1 บรรทัด · ปริมาณคิดด้วย fabricQty กฎกลาง) */
export function linesFromFabricCalc(single: Single, groups: MaterialGroup[]): EditorLine[] {
  const f = single.fabric ?? {};
  const g = groups.find((x) => x.id === f.material_group_id) ?? groups.find((x) => x.name === f.material_type);
  const face = n(single.face) || n(f.fabric_width_cm);
  const form = single.form ?? f.supply_form ?? null;
  return (single.pieces ?? []).filter((p) => n(p.width_cm) > 0 || n(p.length_cm) > 0).map((p) => {
    const l: EditorLine = {
      ...emptyLine(),
      component_id: f.id ?? null, component_sku: f.code ?? "", component_name: f.name ?? "", image_key: f.image_key ?? null,
      material_group_id: f.material_group_id ?? g?.id ?? null, material_type: f.material_type ?? g?.name ?? "",
      uom: f.uom_name ?? "หลา", uom_id: f.uom_id ?? null, waste_percent: n(f.loss_percent),
      piece_name: String(p.label ?? "").slice(0, 80), pieces: n(p.per_unit) || 1, cut_width: n(p.width_cm), cut_length: n(p.length_cm),
      no_rotate: !!p.no_rotate, face_width_cm: face, sheet_width: n(f.sheet_width_cm), sheet_length: n(f.sheet_length_cm), supply_form: form,
    };
    const q = fabricQty({ calc_method: g?.calc_method ?? "area_face", divisor: g?.divisor ?? undefined, waste_percent: l.waste_percent, pieces: l.pieces,
      cut_width: l.cut_width, cut_length: l.cut_length, face_width_cm: l.face_width_cm, sheet_width: l.sheet_width || null, sheet_length: l.sheet_length || null, supply_form: form });
    return q == null ? l : { ...l, qty: q };
  });
}

export function PullFabricCalcModal({ open, onClose, productSku, onImport }: {
  open: boolean; onClose: () => void; productSku?: string | null;
  onImport: (lines: EditorLine[], calcName: string) => void;
}) {
  const t = useT();
  const [list, setList] = useState<FabricBuyCalcRow[] | null>(null);
  const [err, setErr] = useState("");
  const [groups, setGroups] = useState<MaterialGroup[]>([]);
  const [pick, setPick] = useState<FabricBuyCalcRow | null>(null);
  const [loadingPick, setLoadingPick] = useState(false);

  const load = () => {
    setList(null); setErr("");
    apiFetch("/api/fabric-buy-calcs", { cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (j.error) setErr(j.error); else setList(j.data ?? []); })
      .catch(() => setErr(t("โหลดรายการไม่สำเร็จ", "Could not load the list")));
  };
  useEffect(() => {
    if (!open) return;
    setPick(null); load();
    if (!groups.length) apiFetch("/api/bom/material-groups").then((r) => r.json()).then((j) => setGroups((j.data ?? []) as MaterialGroup[])).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const rows = useMemo(() => {
    const mine = (r: FabricBuyCalcRow) => (productSku && r.product_sku === productSku ? 0 : 1);
    return [...(list ?? [])].sort((a, b) => mine(a) - mine(b) || b.updated_at.localeCompare(a.updated_at));
  }, [list, productSku]);
  const mineCount = rows.filter((r) => productSku && r.product_sku === productSku).length;

  const openRow = async (r: FabricBuyCalcRow) => {
    if (r.mode === "family") return;
    setLoadingPick(true);
    try {
      const j = await apiFetch(`/api/fabric-buy-calcs?id=${encodeURIComponent(r.id)}`, { cache: "no-store" }).then((x) => x.json());
      if (j.error || !j.data) setErr(j.error ?? t("เปิดไม่สำเร็จ", "Could not open")); else setPick(j.data as FabricBuyCalcRow);
    } catch { setErr(t("เปิดไม่สำเร็จ", "Could not open")); }
    finally { setLoadingPick(false); }
  };

  const single = (pick?.payload?.single ?? null) as Single | null;
  const preview = useMemo(() => (single ? linesFromFabricCalc(single, groups) : []), [single, groups]);

  const cols: MiniColumn<FabricBuyCalcRow>[] = [
    { key: "n", header: t("ชื่อ", "Name"), width: "2fr", sortValue: (r) => r.name, cell: (r) => (
      <span className="flex min-w-0 items-center gap-1.5">
        {productSku && r.product_sku === productSku && <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10.5px] text-emerald-700">{t("สินค้านี้", "This product")}</span>}
        <span className="truncate font-medium text-slate-700">{r.name}</span>
      </span>) },
    { key: "sku", header: "SKU", width: "1fr", cell: (r) => <span className="font-mono text-[12px] text-slate-500">{r.product_sku ?? "-"}</span> },
    { key: "m", header: t("แบบ", "Type"), width: "0.8fr", cell: (r) => r.mode === "family"
      ? <span className="text-[11px] text-slate-400" title={t("ชุดทั้งตระกูลยังดึงเข้าสูตรไม่ได้ — เปิดเป็นผ้าเดียวในหน้าคิดผ้าก่อน", "Family sets can't be pulled yet")}>{t("ทั้งตระกูล (ยังดึงไม่ได้)", "Family (not yet)")}</span>
      : <span className="text-[11px] text-slate-600">{t("ผ้าเดียว", "Single")}</span> },
    { key: "u", header: t("แก้ล่าสุด", "Updated"), width: "0.9fr", sortValue: (r) => r.updated_at, cell: (r) => <span className="text-[12px] text-slate-500">{when(r.updated_at)}</span> },
  ];

  const f = single?.fabric;
  return (
    <ERPModal open={open} onClose={onClose} size="lg" title={t("ดึงผ้าจากหน้าคิดผ้า", "Pull fabric from the fabric calculator")}
      footer={pick ? (
        <>
          <button type="button" onClick={() => setPick(null)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">{t("← เลือกชุดอื่น", "← Pick another")}</button>
          <button type="button" disabled={!preview.length} onClick={() => { onImport(preview, pick.name); onClose(); }}
            className="h-9 rounded-lg bg-blue-600 px-4 text-sm text-white hover:bg-blue-700 disabled:opacity-50">{t(`เพิ่ม ${preview.length} บรรทัดเข้าสูตร`, `Add ${preview.length} lines`)}</button>
        </>
      ) : undefined}>
      {!pick ? (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">
            {productSku
              ? (mineCount ? t(`ชุดของ ${productSku} ขึ้นก่อน (${mineCount} ชุด)`, `Sets for ${productSku} first (${mineCount})`) : t(`ยังไม่มีชุดที่ผูก ${productSku} — ในหน้าคิดผ้าเลือก "SKU สินค้า" ก่อนบันทึก จะขึ้นก่อนที่นี่`, `No set linked to ${productSku} yet — set "Product SKU" in the fabric calculator`))
              : t("เลือกการคำนวณที่บันทึกไว้", "Pick a saved calculation")}
            {" · "}<a href="/fabric-calc" target="_blank" rel="noopener" className="text-blue-600 hover:underline">{t("เปิดหน้าคิดผ้า ↗", "Open fabric calculator ↗")}</a>
          </p>
          <MiniTable rows={rows} columns={cols} rowKey={(r) => r.id} searchText={(r) => `${r.name} ${r.product_sku ?? ""}`} searchPlaceholder={t("ค้นชื่อ / SKU", "Search name / SKU")} countUnit={t("ชุด", "sets")}
            onRowClick={(r) => void openRow(r)}
            emptyText={err ? <span className="text-rose-600">{err} <button type="button" onClick={load} className="underline">{t("ลองใหม่", "Retry")}</button></span>
              : list === null || loadingPick ? t("กำลังโหลด…", "Loading…") : t("ยังไม่มีการคำนวณที่บันทึกไว้", "No saved calculations yet")} />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            <Icon name="cut" />
            <b className="text-slate-700">{pick.name}</b>
            <span className="text-slate-500">· {t("ผ้า", "Fabric")}: <span className="font-mono">{f?.code ?? "-"}</span> {f?.name ?? ""}</span>
            {!f?.code && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-700">{t("ชุดนี้ไม่ได้เลือกผ้า — บรรทัดจะว่างรหัส เลือกวัตถุดิบในสูตรต่อ", "No fabric picked — pick the material in the BOM afterwards")}</span>}
          </div>
          {preview.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">{t("ชุดนี้ไม่มีชิ้นตัด", "This set has no cut pieces")}</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-[11px] text-slate-500">
                  <tr><th className="px-2 py-1.5 text-left">{t("ชิ้น", "Piece")}</th><th className="px-2 py-1.5 text-right">{t("กว้าง", "W")}</th><th className="px-2 py-1.5 text-right">{t("ยาว", "L")}</th><th className="px-2 py-1.5 text-right">{t("จำนวน/ใบ", "Per unit")}</th><th className="px-2 py-1.5 text-right">{t("ปริมาณ", "Qty")}</th></tr>
                </thead>
                <tbody>
                  {preview.map((l) => (
                    <tr key={l.key} className="border-t border-slate-100">
                      <td className="px-2 py-1.5">{l.piece_name || "-"}{l.no_rotate && <span className="ml-1 text-[10.5px] text-slate-400">{t("ห้ามหมุน", "no rotate")}</span>}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{l.cut_width}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{l.cut_length}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{l.pieces}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">{l.qty ? `${l.qty} ${l.uom}` : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[11px] text-slate-400">{t("เพิ่มต่อท้ายรายการเดิม (ไม่ทับ) · กดย้อนกลับได้ที่แจ้งเตือนมุมจอ", "Appended to existing lines (nothing replaced) · undo from the toast")}</p>
        </div>
      )}
    </ERPModal>
  );
}
