"use client";

/**
 * การ์ด "ตัดคลังออนไลน์อัตโนมัติ" ในแท็บส่งยอดขึ้นร้าน (ข้อ 3 รอบซิงก์)
 *   ปิดเป็นค่าเริ่ม · เปิดหลังนับตั้งยอดคลังออนไลน์เสร็จ → ระบบตัดตอนร้านบอก "ส่งแล้ว" + คืนชิ้นดีตอนรับคืน (ทุก 10 นาที)
 *   ก่อนเปิดเห็นตัวอย่าง "ถ้าเปิดตอนนี้จะตัดอะไร" · เปิด/ปิดต้องยืนยัน · ปิดได้ทุกเมื่อ (ไม่ย้อนรายการที่ตัดไปแล้ว — ปรับด้วยการนับ)
 *   2 ภาษา (useT) · 2026-12-16
 * ของกลาง: ConfirmDialog · useToast · ข้อมูล /api/online-stock/ledger
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";

type Preview = {
  settings: { enabled: boolean; from: string | null; returns: boolean; inflight: number; updated_by: string | null };
  counted: number; inflight_now: number;
  ship: { orders: number; lines: number; skipped: number; sample: { order_no: string | null; code: string | null; qty: number }[]; skipped_sample: { reason: string; order_no: string | null; code: string | null }[] };
  returns: { lines: number };
};
const dt = (iso: string | null) => (iso ? new Date(iso).toLocaleString(tr("th-TH", "en-GB"), { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "—");

export function LedgerCard() {
  const { can } = useAuth();
  const toast = useToast();
  const t = useT();
  const canView = can("stock.view");
  const canAdjust = can("stock.adjust");
  const [p, setP] = useState<Preview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState<"enable" | "disable" | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try { const r = await apiFetch("/api/online-stock/ledger"); const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || tr("โหลดไม่สำเร็จ", "Couldn't load")); setP(j as Preview); }
    catch (e) { setErr(e instanceof Error ? e.message : tr("โหลดไม่สำเร็จ", "Couldn't load")); }
  }, []);
  useEffect(() => { if (canView) void load(); }, [canView, load]);

  const post = async (body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/online-stock/ledger", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || t("ทำรายการไม่สำเร็จ", "Action failed"));
      if (body.action === "run") toast.success(j.ran
        ? t(`ตัด ${j.lines} รายการ (${j.shipped_orders} ออเดอร์) · คืน ${j.returns}${j.errors?.length ? ` · พลาด ${j.errors.length}` : ""}`,
            `Deducted ${j.lines} lines (${j.shipped_orders} orders) · returned ${j.returns}${j.errors?.length ? ` · ${j.errors.length} failed` : ""}`)
        : t(`ไม่ได้รัน: ${j.reason}`, `Didn't run: ${j.reason}`));
      else toast.success(msg);
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ทำรายการไม่สำเร็จ", "Action failed")); }
    finally { setBusy(false); setAsk(null); }
  };

  if (!canView) return null;
  const on = !!p?.settings.enabled;
  return (
    <div className={`rounded-xl border p-3 text-sm ${on ? "border-emerald-300 bg-emerald-50/50" : "border-slate-200 bg-white"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Icon value="i:arrows-exchange" />
        <b className="text-slate-800">{t("ตัดคลังออนไลน์อัตโนมัติ", "Auto-deduct online warehouse")}</b>
        <span className={`rounded px-1.5 py-px text-[11px] ${on ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{on ? t(`เปิดอยู่ ตั้งแต่ ${dt(p!.settings.from)}`, `On since ${dt(p!.settings.from)}`) : t("ปิดอยู่", "Off")}</span>
        <span className="flex-1" />
        {canAdjust && p && (on
          ? <>
              <button type="button" disabled={busy} onClick={() => void post({ action: "run" }, "")} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs hover:bg-slate-50 disabled:opacity-50">{t("รันตอนนี้", "Run now")}</button>
              <button type="button" disabled={busy} onClick={() => setAsk("disable")} className="h-8 rounded-lg border border-rose-200 bg-white px-3 text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-50">{t("ปิด", "Turn off")}</button>
            </>
          : <button type="button" disabled={busy || p.counted === 0} title={p.counted === 0 ? t("ต้องนับตั้งยอดคลังออนไลน์ก่อน", "Count the online warehouse first") : undefined} onClick={() => setAsk("enable")}
              className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{t("เปิดตัดอัตโนมัติ", "Turn on auto-deduct")}</button>)}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {t("ตัดเมื่อร้านบอก \"ส่งแล้ว\" (ไม่ตัดตอนแพ็ก · ไม่ตัดออเดอร์จากเมล) · คืนชิ้นดีเมื่อรับของคืนในหน้า", "Deducts when the shop says \"shipped\" (not at packing · never email orders) · puts back good items received on")}{" "}
        <Link href="/order-ops/returns" className="underline">{t("รับคืน & ยกเลิก", "Returns & cancellations")}</Link>{" "}
        {t("· ทุก 10 นาที · ตัดแล้วไม่ตัดซ้ำ", "· every 10 minutes · never deducts twice")}
      </p>
      {err && <p className="mt-1 text-xs text-rose-600">{err}</p>}
      {p && (
        <div className="mt-2 grid gap-1 text-xs text-slate-600 sm:grid-cols-3">
          <div>{t("นับแล้วในคลังออนไลน์", "Counted in online warehouse")}: <b>{p.counted.toLocaleString("th-TH")}</b> SKU{p.counted === 0 && <> — <Link href="/inventory/count" className="text-blue-700 underline">{t("ไปนับ", "Go count")}</Link></>}</div>
          <div>{on ? t("รอบหน้าจะตัด", "Next run deducts") : t("ถ้าเปิดตอนนี้ รอบแรกจะตัด", "If turned on now, first run deducts")}: <b>{p.ship.orders}</b> {t("ออเดอร์", "orders")} ({p.ship.lines} {t("รายการ", "lines")}) · {t("คืน", "returns")} <b>{p.returns.lines}</b></div>
          <div>{on ? t(`ออเดอร์ค้างตอนเปิด ${p.settings.inflight}`, `Open orders when turned on: ${p.settings.inflight}`) : t(`ออเดอร์ค้างตอนนี้ ${p.inflight_now} (จะตัดตอนส่ง)`, `Open orders now: ${p.inflight_now} (deducted when shipped)`)} · {t(`ข้าม ${p.ship.skipped} รายการ`, `${p.ship.skipped} lines skipped`)}</div>
        </div>
      )}
      {p && p.ship.skipped_sample.length > 0 && (
        <details className="mt-1 text-[11px] text-slate-500"><summary className="cursor-pointer">{t("ดูรายการที่ข้าม", "See skipped lines")}</summary>
          {p.ship.skipped_sample.map((s, i) => <div key={i}>{s.order_no ?? "—"} · {s.code ?? "—"} · {s.reason}</div>)}
        </details>
      )}
      <ConfirmDialog open={ask === "enable"} onClose={() => setAsk(null)} loading={busy} title={t("เปิดตัดคลังออนไลน์อัตโนมัติ?", "Turn on auto-deduct?")}
        message={t(`จากนี้ทุก 10 นาที ระบบจะตัดยอดคลังออนไลน์ (WH-ONLINE) ตามออเดอร์ที่ร้านบอกว่าส่งแล้ว และคืนชิ้นดีที่รับคืน · ไม่ย้อนตัดออเดอร์ก่อนเปิด (ยกเว้น ${p?.inflight_now ?? 0} ออเดอร์ที่ยังไม่ส่งตอนนี้ รวมที่แพ็กแล้ว จะตัดตอนส่ง) · ควรเปิดทันทีหลังนับตั้งยอดเสร็จ · ปิดได้ทุกเมื่อ · ไม่แตะยอดบนร้าน`,
          `From now on, every 10 minutes the system deducts the online warehouse (WH-ONLINE) for orders the shops mark shipped, and puts back good returned items · orders before now are not deducted (except the ${p?.inflight_now ?? 0} orders not shipped yet, packed ones included — deducted when shipped) · best turned on right after counting · can be turned off any time · shop stock is not touched`)}
        confirmText={t("เปิด", "Turn on")} onConfirm={() => void post({ action: "enable" }, t("เปิดตัดคลังออนไลน์อัตโนมัติแล้ว", "Auto-deduct turned on"))} />
      <ConfirmDialog open={ask === "disable"} onClose={() => setAsk(null)} loading={busy} title={t("ปิดตัดอัตโนมัติ?", "Turn off auto-deduct?")} variant="danger"
        message={t("ระบบจะหยุดตัด/คืนคลังออนไลน์ตามออเดอร์ · รายการที่ตัดไปแล้วยังอยู่ (ปรับด้วยการนับได้) · เปิดใหม่ = เริ่มนับเวลาใหม่ ออเดอร์ที่ส่งระหว่างปิดจะไม่ถูกตัดย้อนหลัง",
          "The system stops deducting / returning stock for orders · past deductions stay (fix by counting) · turning on again starts a new clock — orders shipped while off are not deducted later")}
        confirmText={t("ปิด", "Turn off")} onConfirm={() => void post({ action: "disable" }, t("ปิดตัดอัตโนมัติแล้ว", "Auto-deduct turned off"))} />
    </div>
  );
}
