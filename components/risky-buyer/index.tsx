"use client";

/**
 * ⚠️ ผู้ซื้อเสี่ยง — ชิ้นส่วนกลางที่ใช้ร่วมกัน (เจ้าของเลือก 2026-12-03 ข้อเสนอ 3/4/5)
 *   useOrderRisks(ids)     ออเดอร์ไหนเป็นของผู้ซื้อเสี่ยง (ศูนย์ออเดอร์ / สถานีแพ็ค / หน้าออเดอร์ / สแกนรับคืน / เรื่องปัญหา)
 *   <RiskyBuyerChip>       ป้าย เฝ้าระวัง (เหลือง) / แบล็กลิสต์ (แดง) — ชี้ดูเหตุผล
 *   <RiskyBuyerButton>     ปุ่ม "เพิ่มผู้ซื้อเสี่ยง" จากออเดอร์ (ถ้าเป็นอยู่แล้ว = ป้าย + แก้ได้) · ย้อนกลับได้ในแจ้งผล
 *   <RiskyBuyerModal>      ป๊อปเลือกระดับ + เหตุผล (ใช้ในหน้ารายชื่อด้วย)
 * API /api/order-ops/risky-buyers · กติกา lib/risky-buyers · ของกลาง ERPModal · ToneChip · toast
 * ⚠️ เตือนอย่างเดียว ไม่ยกเลิกออเดอร์บนร้าน
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { ERPModal } from "@/components/modal";
import { ToneChip } from "@/components/tone-chip";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { RISK_LEVELS, riskWarnText, type RiskLevel } from "@/lib/risky-buyers";

export const RISKY_API = "/api/order-ops/risky-buyers";
export type OrderRisk = { order_id: string; risky_id: string; level: RiskLevel; reason: string | null };
const jpost = (body: Record<string, unknown>) => apiFetch(RISKY_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** ออเดอร์ (id) → ความเสี่ยง · reloadKey เปลี่ยน = โหลดใหม่ */
export function useOrderRisks(ids: (string | null | undefined)[], reloadKey = 0): Map<string, OrderRisk> {
  const key = useMemo(() => [...new Set(ids.filter(Boolean) as string[])].sort().join(","), [ids]);
  const [map, setMap] = useState<Map<string, OrderRisk>>(new Map());
  useEffect(() => {
    if (!key) { setMap(new Map()); return; }
    let off = false;
    apiFetch(`${RISKY_API}?orders=${key}`).then((r) => (r.ok ? r.json() : { risks: [] })).then((j: { risks?: OrderRisk[] }) => {
      if (!off) setMap(new Map((j.risks ?? []).map((x) => [x.order_id, x])));
    }).catch(() => {});
    return () => { off = true; };
  }, [key, reloadKey]);
  return map;
}

export function RiskyBuyerChip({ risk, size = "xs", className = "" }: { risk: OrderRisk | null | undefined; size?: "xs" | "sm" | "md"; className?: string }) {
  if (!risk) return null;
  const m = RISK_LEVELS[risk.level];
  return (
    <ToneChip tone={m.tone} size={size} title={riskWarnText(risk.level, risk.reason)} className={className}>
      <Icon name="alert-triangle" /> {risk.level === "blacklist" ? "แบล็กลิสต์" : "ผู้ซื้อเสี่ยง"}
    </ToneChip>
  );
}

/** แถบเตือนเต็มกว้าง (สถานีแพ็ค / สแกนรับคืน / หน้าออเดอร์) */
export function RiskyBuyerBanner({ risk, className = "" }: { risk: OrderRisk | null | undefined; className?: string }) {
  if (!risk) return null;
  const red = risk.level === "blacklist";
  return (
    <div role="alert" className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${red ? "border-rose-300 bg-rose-50 text-rose-800" : "border-amber-300 bg-amber-50 text-amber-900"} ${className}`}>
      <Icon name="alert-triangle" className="mt-0.5 shrink-0" /> <span>{riskWarnText(risk.level, risk.reason)}</span>
    </div>
  );
}

export type RiskyEditValue = { level: RiskLevel; reason: string };

/** ป๊อปเลือกระดับ + เหตุผล */
export function RiskyBuyerModal({ open, title, subtitle, initial, saving, onClose, onSave }: {
  open: boolean; title: string; subtitle?: string | null; initial?: Partial<RiskyEditValue> | null; saving?: boolean;
  onClose: () => void; onSave: (v: RiskyEditValue) => void;
}) {
  const [level, setLevel] = useState<RiskLevel>("watch");
  const [reason, setReason] = useState("");
  useEffect(() => { if (open) { setLevel(initial?.level ?? "watch"); setReason(initial?.reason ?? ""); } }, [open, initial]);
  const dirty = !!open && (level !== (initial?.level ?? "watch") || reason !== (initial?.reason ?? ""));
  return (
    <ERPModal open={open} onClose={onClose} title={title} size="sm" hasUnsavedChanges={dirty} closeOnBackdrop={!dirty}
      footer={<>
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">ยกเลิก</button>
        <button type="button" disabled={saving} onClick={() => onSave({ level, reason: reason.trim() })} className="rounded-lg bg-slate-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึก"}</button>
      </>}>
      {subtitle && <p className="mb-2 text-sm text-slate-600">{subtitle}</p>}
      <div className="mb-1 text-xs font-medium text-slate-500">ระดับ</div>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(RISK_LEVELS) as RiskLevel[]).map((k) => (
          <button key={k} type="button" onClick={() => setLevel(k)}
            className={`rounded-lg border px-3 py-2 text-left text-sm ${level === k ? (k === "blacklist" ? "border-rose-400 bg-rose-50" : "border-amber-400 bg-amber-50") : "border-slate-200 hover:bg-slate-50"}`}>
            <div className="font-medium">{RISK_LEVELS[k].label}</div>
            <div className="text-[11px] text-slate-500">{RISK_LEVELS[k].hint}</div>
          </button>
        ))}
      </div>
      <div className="mb-1 mt-3 text-xs font-medium text-slate-500">เหตุผล (ทีมแพ็ค/คนดูออเดอร์จะเห็น)</div>
      <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} placeholder="เช่น ปฏิเสธรับพัสดุ 2 ครั้ง · เคลมของหายบ่อย"
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      <p className="mt-1 text-[11px] text-slate-400">ระบบเตือนอย่างเดียว ไม่ยกเลิกออเดอร์บนร้าน · เอาออกได้ทุกเมื่อ (เก็บในถังขยะ)</p>
    </ERPModal>
  );
}

/** ปุ่มจากออเดอร์ (ข้อเสนอ 5): ยังไม่อยู่ในรายชื่อ = "เพิ่มผู้ซื้อเสี่ยง" · อยู่แล้ว = ป้าย (กดแก้ได้) */
export function RiskyBuyerButton({ orderId, buyerName, className = "", onChanged }: { orderId: string | null | undefined; buyerName?: string | null; className?: string; onChanged?: () => void }) {
  const toast = useToast();
  const canEdit = usePermission("order_ops.edit");
  const [reload, setReload] = useState(0);
  const risks = useOrderRisks([orderId], reload);
  const risk = orderId ? risks.get(orderId) ?? null : null;
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const save = useCallback(async (v: RiskyEditValue) => {
    if (!orderId) return;
    setSaving(true);
    try {
      const r = await jpost({ action: "add", order_id: orderId, level: v.level, reason: v.reason });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error || "บันทึกไม่สำเร็จ"); return; }
      setOpen(false); setReload((k) => k + 1); onChanged?.();
      toast.action(j.existed ? "ปรับผู้ซื้อเสี่ยงแล้ว" : `เพิ่มเป็นผู้ซื้อเสี่ยง (${RISK_LEVELS[v.level].label}) แล้ว`, "ย้อนกลับ", async () => {
        const u = await jpost({ action: "undo_add", id: j.id, before: j.before });
        if (u.ok) { toast.success("ย้อนแล้ว"); setReload((k) => k + 1); onChanged?.(); } else toast.error("ย้อนกลับไม่สำเร็จ");
      }, { ms: 10_000 });
    } catch { toast.error("เน็ตหลุด — บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  }, [orderId, toast, onChanged]);
  if (!orderId) return null;
  if (!canEdit) return risk ? <RiskyBuyerChip risk={risk} size="sm" className={className} /> : null;
  return (
    <>
      {risk ? (
        <button type="button" onClick={() => setOpen(true)} title="แก้ระดับ/เหตุผล" className={className}><RiskyBuyerChip risk={risk} size="sm" /></button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={`inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50 ${className}`}>
          <Icon name="user-x" /> เพิ่มผู้ซื้อเสี่ยง
        </button>
      )}
      <RiskyBuyerModal open={open} saving={saving} title={risk ? "แก้ผู้ซื้อเสี่ยง" : "เพิ่มผู้ซื้อเสี่ยง"} subtitle={buyerName ? `ผู้ซื้อ: ${buyerName}` : null}
        initial={risk ? { level: risk.level, reason: risk.reason ?? "" } : null} onClose={() => setOpen(false)} onSave={(v) => void save(v)} />
    </>
  );
}
