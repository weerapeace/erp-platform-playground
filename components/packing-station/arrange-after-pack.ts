"use client";

/**
 * 🚚 แพ็คเสร็จ → พร้อมส่ง (สถานีแพ็ค · ตั้งค่าในเครื่อง "แพ็คเสร็จ → กด พร้อมส่ง ให้ร้านเลย" · 2026-11-30 เจ้าของเลือกข้อ 2)
 *   ถามตัวเลือกของร้าน → ใช้วิธีส่งที่จำไว้ในเครื่องนี้ (ตั้งจากป๊อปพร้อมส่งในศูนย์ออเดอร์) ไม่เคยตั้ง = นัดรับรอบที่ร้านแนะนำ
 *   → นัดส่ง (API เดียวกับศูนย์ออเดอร์ · via=packing ลง audit) → แจ้งผล + ปุ่มพิมพ์ใบปะหน้า
 *   ⚠️ ไม่ใช่ทุกออเดอร์: เฉพาะร้านที่เปิดนัดจากระบบแล้ว + สถานะรอนัดส่ง (canArrangeNow) · ออเดอร์จากเมลไม่ถูกแตะ
 */
import { packFetch } from "./trial";   // 🧪 ด่านเดียวของโหมดทดลอง (ปกติ = apiFetch)
import { tr } from "@/lib/lang";
import type { useToast } from "@/components/toast";
import { ARRANGE_PREF_KEY, canArrangeNow, defaultChoice, labelPrintUrl, type ArrangeChoice, type ArrangeGroup, type ArrangeResult } from "@/lib/ship-arrange";

type ToastApi = ReturnType<typeof useToast>;
type OrderLite = { id: string; order_no: string | null; source: string | null; status: string; platform_status: string | null };

const readPrefs = (): Record<string, Partial<ArrangeChoice>> => { try { const v = JSON.parse(localStorage.getItem(ARRANGE_PREF_KEY) ?? "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };

export async function arrangeAfterPack(o: OrderLite, toast: ToastApi): Promise<void> {
  if (!canArrangeNow(o)) return;
  const no = o.order_no ?? "";
  try {
    const g = await packFetch(`/api/platform-orders/arrange?ids=${encodeURIComponent(o.id)}`).then((r) => r.json()) as { groups?: ArrangeGroup[]; blocked?: { reason: string }[]; error?: string | null };
    const grp = g.groups?.[0];
    if (!grp) { const why = g.blocked?.[0]?.reason ?? g.error; if (why) toast.warning(`${tr("ไม่ได้กดพร้อมส่ง", "Not marked ready to ship")} · ${no}: ${why}`); return; }
    if (grp.error) { toast.error(`${tr("พร้อมส่งไม่สำเร็จ", "Ready to ship failed")} · ${no}: ${grp.error}`); return; }
    const choice = defaultChoice(grp, readPrefs()[grp.key]);
    if (!choice) { toast.error(`${tr("พร้อมส่งไม่สำเร็จ", "Ready to ship failed")} · ${no}: ${tr("ร้านไม่มีวิธีส่งให้เลือก — กดที่ศูนย์ออเดอร์", "the shop has no shipping option to pick — do it in the order center")}`); return; }
    const j = await packFetch("/api/platform-orders/arrange", { method: "POST", body: JSON.stringify({ ids: [o.id], choices: { [grp.key]: choice }, confirm: true, via: "packing" }) }).then((r) => r.json()) as { results?: ArrangeResult[]; error?: string | null };
    const r = j.results?.[0];
    if (r?.ok) toast.action(`${tr("พร้อมส่งแล้ว", "Ready to ship")} · ${no}`, tr("พิมพ์ใบปะหน้า", "Print label"), () => { window.open(labelPrintUrl([o.id]), "_blank", "noopener"); }, { variant: "success", ms: 20_000 });
    else toast.error(`${tr("พร้อมส่งไม่สำเร็จ", "Ready to ship failed")} · ${no}: ${r?.reason ?? j.error ?? tr("ลองกดจากศูนย์ออเดอร์", "try from the order center")}`);
  } catch {
    toast.error(`${tr("พร้อมส่งไม่สำเร็จ", "Ready to ship failed")} · ${no}: ${tr("เน็ตหลุด — กดจากศูนย์ออเดอร์แทน", "connection lost — use the order center instead")}`);
  }
}
