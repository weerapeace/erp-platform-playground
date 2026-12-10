"use client";

/**
 * คลัง 3D — การ์ด "งบประมาณ (ราคาประมาณ)" ของชั้น (รอบ 5b · ข้อเสนอ 11 · 2026-12-10)
 *   รวมทั้งชั้น · ต่อโซน/ห้อง · ต่อกลุ่ม (ชุดสำเร็จรูป/แผนร้าน) · นอกโซน — ตัวเลขจาก lib/warehouse-prices.ts
 *   เห็นเฉพาะคนที่มีสิทธิ์ shop_planner.view (กติกาเดียวกับราคาในแอปจัดร้าน) · ไม่มีสิทธิ์ = ไม่แสดงอะไรเลย
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { floorBudget, baht, type BudgetRow } from "@/lib/warehouse-prices";
import { ZONE_KIND_LABEL, type WhLayoutTree, type WhZoneKind } from "@/lib/warehouse-layout";
import { useShopModels } from "./library-panel";

const ZONE_EN: Record<WhZoneKind, string> = { lift: "Lift / stairs", door: "Loading door", pack: "Packing", aisle: "Aisle", nogo: "No-go", other: "Other zone", paint: "Floor colour zone" };

export function BudgetCard({ tree, floorId }: { tree: WhLayoutTree; floorId: string }) {
  const t = useT();
  const { can, permsReady } = useAuth();
  const ok = permsReady && can("shop_planner.view");
  const models = useShopModels(ok);
  const [open, setOpen] = useState(false);
  const b = useMemo(() => {
    if (!ok) return null;
    const modelPrice: Record<string, number> = {};
    for (const m of models) if (m.act.t === "item" && m.act.over?.ref) modelPrice[m.act.over.ref] = m.price ?? 0;
    const zones = tree.zones.filter((z) => z.floor_id === floorId);
    const zm = new Map(zones.map((z) => [z.id, z]));
    return floorBudget((tree.items ?? []).filter((x) => x.floor_id === floorId), tree.racks.filter((r) => r.floor_id === floorId), zones,
      (id) => { const z = zm.get(id); return z?.label || (z ? t(ZONE_KIND_LABEL[z.kind], ZONE_EN[z.kind]) : ""); }, modelPrice);
  }, [ok, models, tree, floorId, t]);
  if (!b || !b.count) return null;
  const row = (r: BudgetRow, label: string) => (
    <div key={r.key} className="flex items-center justify-between gap-2 text-sm">
      <span className="min-w-0 truncate text-slate-600">{label} <span className="text-xs text-slate-400">· {t(`${r.count} ชิ้น`, `${r.count} pcs`)}</span></span>
      <span className="shrink-0 tabular-nums">{baht(r.total)}</span>
    </div>
  );
  const parts = b.zones.length + b.groups.length + (b.outside.count && b.zones.length ? 1 : 0);
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 text-left">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold"><Icon name="coin" />{t("งบประมาณ (ราคาประมาณ)", "Budget (estimate)")}</span>
        <span className="inline-flex items-center gap-1 text-base font-semibold tabular-nums">{baht(b.total)}{parts > 0 && <Icon name={open ? "chevron-up" : "chevron-down"} />}</span>
      </button>
      <p className="mt-0.5 text-[11px] text-slate-400">{t(`${b.count} ชิ้นในชั้นนี้ (รวมชั้นวาง) · ราคาประมาณเพื่อวางงบ ไม่ใช่ราคาซื้อจริง`, `${b.count} pieces on this floor (incl. racks) · rough estimate for budgeting`)}</p>
      {open && parts > 0 && (
        <div className="mt-2 space-y-2">
          {b.zones.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-medium text-slate-500">{t("ต่อโซน / ห้อง", "By zone / room")}</div>
              {b.zones.map((r) => row(r, r.label || t("โซนไม่มีชื่อ", "Unnamed zone")))}
              {b.outside.count > 0 && row(b.outside, t("นอกโซน", "Outside zones"))}
            </div>
          )}
          {b.groups.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-medium text-slate-500">{t("ต่อกลุ่ม / ชุด", "By group / set")}</div>
              {b.groups.map((r) => row(r, r.label || t("กลุ่ม", "Group")))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
