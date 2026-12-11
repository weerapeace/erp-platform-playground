"use client";

/**
 * 🏡 ป๊อป "หมู่บ้านงาน" — เปิดหมู่บ้านจากหน้าอื่น (เจ้าของเลือก 2026-12-11 แบบ A + ข้อ 3: ปุ่มในหน้า Design Dashboard)
 *   ใช้ VillageView ตัวเดียวกับแท็บหมู่บ้านใน /master/flow-map (ไม่มีหมู่บ้านตัวที่ 2) · ดูหน้าจริง = FlowPagePreview เดิม
 *   โหลดผ่าน ./popup (dynamic) — หน้าที่ฝังปุ่มไม่ต้องโหลดโค้ดหมู่บ้านจนกว่าจะกด
 */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { LoadingState } from "@/components/state-views";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import type { FlowMetricKey } from "@/lib/flow-map";
import { useFlowBasket } from "../request";
import { useFlowNotes } from "../notes";
import { FlowPagePreview } from "../page-preview";
import { VillageView } from "./index";

type Health = Partial<Record<FlowMetricKey, number | null>>;

export function VillagePopup({ onClose }: { onClose: () => void }) {
  const t = useT();
  const basket = useFlowBasket();
  const notesApi = useFlowNotes();
  const [health, setHealth] = useState<Health | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    apiFetch("/api/flow-map/health").then((r) => r.json()).then((j) => { if (!off) setHealth(((j?.data ?? {}) as Health)); })
      .catch(() => { if (!off) setHealth({}); });
    return () => { off = true; };
  }, []);
  return (
    <>
      <ERPModal open onClose={onClose} size="xl" storageKey="flow-village-popup"
        title={t("หมู่บ้านงาน", "Work village")}
        description={t("เส้นทางงานตั้งแต่ใบงานออกแบบจนเก็บเงิน · กดบ้านเพื่อดูรายละเอียด / ดูหน้าจริง", "How work flows from design sheet to payment · tap a house for details or the live page")}>
        {health == null
          ? <LoadingState className="h-[50vh] text-sm" />
          : <VillageView health={health} notesApi={notesApi} basket={basket} onPreviewPage={setPreview}
              onOpenMap={(id) => { window.location.href = `/master/flow-map?node=${encodeURIComponent(id)}`; }} />}
      </ERPModal>
      {preview && <FlowPagePreview nodeId={preview} onClose={() => setPreview(null)} />}
    </>
  );
}
