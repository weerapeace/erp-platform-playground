"use client";

/**
 * ของอยู่ไหน (/inventory/where) — ค้นรวมทุกตึก/ชั้น (เจ้าของเลือก 2026-12-16 · ข้อ 1, 2, 3, 7)
 *   พิมพ์รหัส/ชื่อ · ยิงบาร์โค้ด · ถ่ายรูป → เห็นทุกช่อง/กล่องที่มีของ + ยอดในช่องเทียบในระบบ → กด = เปิดผัง 3D ที่นั้น
 *   ตัวค้นจริงเป็นของกลาง components/warehouse-where (ใช้ซ้ำในผัง 3D · ป๊อปสินค้า · หน้านับ)
 *   ลิงก์ ?q=<รหัส> = ค้นให้ทันที
 */
import { useEffect, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { WarehouseWherePanel } from "@/components/warehouse-where";

export default function WarehouseWherePage() {
  const t = useT();
  const canView = usePermission("stock.view");
  const [q, setQ] = useState<string | null>(null);
  useEffect(() => { setQ(new URLSearchParams(window.location.search).get("q") ?? ""); }, []);
  if (!canView) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-3xl px-3 py-3 sm:px-5 sm:py-4">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-800 sm:text-2xl"><Icon name="map-pin" />{t("ของอยู่ไหน", "Where is it?")}</h1>
        <p className="mb-3 text-sm text-slate-500">{t("ค้นทุกตึกทุกชั้น — กดแถวเพื่อเปิดผัง 3D ไปที่ช่องนั้น", "Search every building and floor — tap a row to open the 3D layout at that spot")}</p>
        {q != null && <WarehouseWherePanel initialQuery={q} />}
      </div>
    </PlaygroundShell>
  );
}
