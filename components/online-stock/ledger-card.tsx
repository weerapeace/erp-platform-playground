"use client";

/**
 * การ์ด "ตัดคลังออนไลน์อัตโนมัติ" ในแท็บส่งยอดขึ้นร้าน (ข้อ 3 รอบซิงก์)
 *   ปิดเป็นค่าเริ่ม · เปิดหลังนับตั้งยอดคลังออนไลน์เสร็จ → ระบบตัดตอนร้านบอก "ส่งแล้ว" + คืนชิ้นดีตอนรับคืน (ทุก 10 นาที)
 *   ก่อนเปิดเห็นตัวอย่าง "ถ้าเปิดตอนนี้จะตัดอะไร" · เปิด/ปิดต้องยืนยัน · ปิดได้ทุกเมื่อ (ไม่ย้อนรายการที่ตัดไปแล้ว — ปรับด้วยการนับ)
 * ของกลาง: ConfirmDialog · useToast · ข้อมูล /api/online-stock/ledger
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";

type Preview = {
  settings: { enabled: boolean; from: string | null; returns: boolean; inflight: number; updated_by: string | null };
  counted: number; inflight_now: number;
  ship: { orders: number; lines: number; skipped: number; sample: { order_no: string | null; code: string | null; qty: number }[]; skipped_sample: { reason: string; order_no: string | null; code: string | null }[] };
  returns: { lines: number };
};
const dt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "—");

export function LedgerCard() {
  const { can } = useAuth();
  const toast = useToast();
  const canView = can("stock.view");
  const canAdjust = can("stock.adjust");
  const [p, setP] = useState<Preview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState<"enable" | "disable" | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try { const r = await apiFetch("/api/online-stock/ledger"); const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ"); setP(j as Preview); }
    catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { if (canView) void load(); }, [canView, load]);

  const post = async (body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/online-stock/ledger", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || "ทำรายการไม่สำเร็จ");
      if (body.action === "run") toast.success(j.ran ? `ตัด ${j.lines} รายการ (${j.shipped_orders} ออเดอร์) · คืน ${j.returns}${j.errors?.length ? ` · พลาด ${j.errors.length}` : ""}` : `ไม่ได้รัน: ${j.reason}`);
      else toast.success(msg);
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); }
    finally { setBusy(false); setAsk(null); }
  };

  if (!canView) return null;
  const on = !!p?.settings.enabled;
  return (
    <div className={`rounded-xl border p-3 text-sm ${on ? "border-emerald-300 bg-emerald-50/50" : "border-slate-200 bg-white"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Icon value="i:arrows-exchange" />
        <b className="text-slate-800">ตัดคลังออนไลน์อัตโนมัติ</b>
        <span className={`rounded px-1.5 py-px text-[11px] ${on ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{on ? `เปิดอยู่ ตั้งแต่ ${dt(p!.settings.from)}` : "ปิดอยู่"}</span>
        <span className="flex-1" />
        {canAdjust && p && (on
          ? <>
              <button type="button" disabled={busy} onClick={() => void post({ action: "run" }, "")} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs hover:bg-slate-50 disabled:opacity-50">รันตอนนี้</button>
              <button type="button" disabled={busy} onClick={() => setAsk("disable")} className="h-8 rounded-lg border border-rose-200 bg-white px-3 text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-50">ปิด</button>
            </>
          : <button type="button" disabled={busy || p.counted === 0} title={p.counted === 0 ? "ต้องนับตั้งยอดคลังออนไลน์ก่อน" : undefined} onClick={() => setAsk("enable")}
              className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50">เปิดตัดอัตโนมัติ</button>)}
      </div>
      <p className="mt-1 text-xs text-slate-500">ตัดเมื่อร้านบอก &quot;ส่งแล้ว&quot; (ไม่ตัดตอนแพ็ก · ไม่ตัดออเดอร์จากเมล) · คืนชิ้นดีเมื่อรับของคืนในหน้า <Link href="/order-ops/returns" className="underline">รับคืน &amp; ยกเลิก</Link> · ทุก 10 นาที · ตัดแล้วไม่ตัดซ้ำ</p>
      {err && <p className="mt-1 text-xs text-rose-600">{err}</p>}
      {p && (
        <div className="mt-2 grid gap-1 text-xs text-slate-600 sm:grid-cols-3">
          <div>นับแล้วในคลังออนไลน์: <b>{p.counted.toLocaleString("th-TH")}</b> SKU{p.counted === 0 && <> — <Link href="/inventory/count" className="text-blue-700 underline">ไปนับ</Link></>}</div>
          <div>{on ? "รอบหน้าจะตัด" : "ถ้าเปิดตอนนี้ รอบแรกจะตัด"}: <b>{p.ship.orders}</b> ออเดอร์ ({p.ship.lines} รายการ) · คืน <b>{p.returns.lines}</b></div>
          <div>{on ? `ออเดอร์ค้างตอนเปิด ${p.settings.inflight}` : `ออเดอร์ค้างตอนนี้ ${p.inflight_now} (จะตัดตอนส่ง)`} · ข้าม {p.ship.skipped} รายการ</div>
        </div>
      )}
      {p && p.ship.skipped_sample.length > 0 && (
        <details className="mt-1 text-[11px] text-slate-500"><summary className="cursor-pointer">ดูรายการที่ข้าม</summary>
          {p.ship.skipped_sample.map((s, i) => <div key={i}>{s.order_no ?? "—"} · {s.code ?? "—"} · {s.reason}</div>)}
        </details>
      )}
      <ConfirmDialog open={ask === "enable"} onClose={() => setAsk(null)} loading={busy} title="เปิดตัดคลังออนไลน์อัตโนมัติ?"
        message={`จากนี้ทุก 10 นาที ระบบจะตัดยอดคลังออนไลน์ (WH-ONLINE) ตามออเดอร์ที่ร้านบอกว่าส่งแล้ว และคืนชิ้นดีที่รับคืน · ไม่ย้อนตัดออเดอร์ก่อนเปิด (ยกเว้น ${p?.inflight_now ?? 0} ออเดอร์ที่ยังไม่แพ็กตอนนี้ จะตัดตอนส่ง) · ควรเปิดทันทีหลังนับตั้งยอดเสร็จ · ปิดได้ทุกเมื่อ · ไม่แตะยอดบนร้าน`}
        confirmText="เปิด" onConfirm={() => void post({ action: "enable" }, "เปิดตัดคลังออนไลน์อัตโนมัติแล้ว")} />
      <ConfirmDialog open={ask === "disable"} onClose={() => setAsk(null)} loading={busy} title="ปิดตัดอัตโนมัติ?" variant="danger"
        message="ระบบจะหยุดตัด/คืนคลังออนไลน์ตามออเดอร์ · รายการที่ตัดไปแล้วยังอยู่ (ปรับด้วยการนับได้) · เปิดใหม่ = เริ่มนับเวลาใหม่ ออเดอร์ที่ส่งระหว่างปิดจะไม่ถูกตัดย้อนหลัง"
        confirmText="ปิด" onConfirm={() => void post({ action: "disable" }, "ปิดตัดอัตโนมัติแล้ว")} />
    </div>
  );
}
