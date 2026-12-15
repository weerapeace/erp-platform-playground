"use client";

/**
 * 🔔 ป๊อปเตือน "งานส่งด่วน" (เจ้าของเลือก 2026-12-01 แบบตัวอย่าง + ข้อเสนอ 1, 2, 3, 6)
 *   ติดที่เชลล์แอปเดี่ยว /app/<key> (ชั้นนอก iframe) → เด้งได้ไม่ว่าอยู่เมนูไหนในแอป · เด้งเฉพาะแอปที่ตั้งไว้ (ค่าเริ่ม = แพ็คกิ้ง)
 *   ถามงานด่วนทุก 30 วิ → มีใบที่ยังไม่มีคนรับทราบ = ป๊อปค้าง + เสียง "งานส่งด่วนเข้า" ดังซ้ำทุก N วิ + ขอบจอกะพริบแดง (ข้อ 3)
 *   กด "รับทราบ" → จำเฉพาะบัญชีที่กด (คนอื่นที่ยังไม่กดยังเด้ง · เจ้าของสั่ง 2026-12-08) · แจ้งผลมีปุ่ม "ย้อนกลับ" (ยกเลิกรับทราบ)
 *   เบราว์เซอร์ไม่ให้เว็บมีเสียงจนกว่าจะแตะจอ → แถบ "แตะเพื่อเปิดเสียงเตือน" ค้างจนกว่าจะเปิดเสียงได้ (ข้อ 2)
 *     (แตะในหน้าเมนูด้านใน = กรอบ iframe ไม่นับ ต้องแตะแถบนี้/ชั้นนอก 1 ครั้ง)
 *   กติกา lib/packing-urgent · API /api/packing/urgent · เสียงตั้งที่ ⚙️ สถานีแพ็ค › เสียงตอบรับ (แถว "งานส่งด่วนเข้า")
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { r2ImageUrl } from "@/lib/r2-image";
import { useToast } from "@/components/toast";
import { useT, useLang } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { openInStandaloneApp } from "@/lib/app-go";
import { dueLabel, URGENT_ALERT_DEFAULT, URGENT_POLL_MS, urgentAlertOn, type UrgentAlertConfig } from "@/lib/packing-urgent";
import { getAudioCtx, playPackSound, setPackMasterVolume } from "./sounds";
import { loadOnePackSound } from "./sound-bank";
import { ScreenFlash, type FlashPulse } from "./screen-flash";
import { loadSettings } from "./settings";
import { fetchUrgent, setUrgentAck, type UrgentOrder } from "./urgent-api";

const shortCarrier = (c: string | null) => (/instant/i.test(c ?? "") ? "Instant" : /same.?day/i.test(c ?? "") ? "Same day" : /express/i.test(c ?? "") ? "Express" : tr("ส่งด่วน", "Urgent"));

export function UrgentOrderAlarm({ appKey }: { appKey: string }) {
  const toast = useToast();
  const t = useT();
  const { lang } = useLang();
  /** ป๊อปนี้โชว์ 2 ภาษาพร้อมกันเสมอ (เจ้าของเลือก) — ภาษาที่เลือกอยู่ขึ้นก่อน */
  const both = (th: string, en: string) => (lang === "en" ? `${en} · ${th}` : `${th} · ${en}`);
  const [cfg, setCfg] = useState<UrgentAlertConfig>(URGENT_ALERT_DEFAULT);
  const [orders, setOrders] = useState<UrgentOrder[]>([]);
  const [allowed, setAllowed] = useState(true);   // ไม่มีสิทธิ์ packing.pack = เลิกถาม
  const [audioOk, setAudioOk] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState<FlashPulse | null>(null);
  const [, setTick] = useState(0);                 // อัปเดต "เหลือกี่นาที"
  const on = allowed && urgentAlertOn(cfg, appKey);

  const activeRef = useRef(false);   // แอปนี้ต้องเตือนไหม (ตามค่าตั้งล่าสุด) — ไม่ต้อง = ถามห่าง ๆ แค่เช็กค่าตั้ง
  const skipRef = useRef(0);
  const refresh = useCallback(async () => {
    const j = await fetchUrgent().catch(() => undefined);
    if (j === null) { setAllowed(false); return; }
    if (!j) return;   // เน็ตหลุด — รอบหน้าลองใหม่
    activeRef.current = urgentAlertOn(j.config, appKey);
    if (activeRef.current) {
      // เสียงล่าสุดทุกรอบ (หัวหน้าเพิ่งอัด/อัปเสียงใหม่ในหน้าตั้งค่า = คนละกรอบกับป๊อปนี้) · ถอดใหม่เฉพาะตอนเปลี่ยน
      setPackMasterVolume(loadSettings().soundVolume || 1);
      await loadOnePackSound("urgent");
    }
    setCfg(j.config); setOrders(activeRef.current ? j.orders ?? [] : []);
  }, [appKey]);

  // ถามทุก 30 วิ + ตอนกลับมาที่แท็บ · แอปที่ไม่ได้ตั้งให้เตือน ถามทุก ~5 นาที (เผื่อหัวหน้าเพิ่งเปิดให้แอปนี้)
  useEffect(() => {
    if (!allowed) return;
    void refresh();
    const t = window.setInterval(() => {
      if (!activeRef.current && ++skipRef.current % 10 !== 0) return;
      void refresh();
    }, URGENT_POLL_MS);
    const vis = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", vis);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [allowed, refresh]);

  // เช็กว่าเบราว์เซอร์ยอมให้มีเสียงหรือยัง (ต้องแตะจอชั้นนอก 1 ครั้ง)
  useEffect(() => {
    if (!on) return;
    const check = () => { const c = getAudioCtx(); setAudioOk(!!c && c.state === "running"); };
    const unlock = () => { const c = getAudioCtx(); if (c && c.state !== "running") void c.resume().then(check, check); else check(); };
    check();
    const t = window.setInterval(check, 3000);
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    return () => { window.clearInterval(t); window.removeEventListener("pointerdown", unlock, true); window.removeEventListener("keydown", unlock, true); };
  }, [on]);

  // ดังซ้ำ + กะพริบ จนกว่าจะรับทราบ
  const ringing = on && orders.length > 0;
  useEffect(() => {
    if (!ringing) return;
    const ring = () => { playPackSound("urgent"); setPulse({ kind: "urgent", at: Date.now() }); setTick((n) => n + 1); };
    ring();
    const t = window.setInterval(ring, Math.max(3, cfg.repeatSec) * 1000);
    return () => window.clearInterval(t);
  }, [ringing, cfg.repeatSec]);

  const ack = async () => {
    const ids = orders.map((o) => o.id);
    if (!ids.length || busy) return;
    setBusy(true);
    const res = await setUrgentAck("ack", ids);
    setBusy(false);
    if (!res.ok) { toast.error(res.error ?? t("บันทึกไม่สำเร็จ", "Couldn't save — try again")); return; }
    setOrders([]);
    toast.undo(t(`รับทราบงานด่วน ${ids.length} ใบแล้ว — เงียบเฉพาะบัญชีคุณ คนอื่นที่ยังไม่กดยังเด้งอยู่`, `Got ${ids.length} urgent order(s) — silenced for your account only; others still get the alert`), async () => {
      const u = await setUrgentAck("unack", ids);
      if (!u.ok) toast.error(u.error ?? t("ย้อนกลับไม่สำเร็จ", "Couldn't undo"));
      void refresh();
    }, { ms: 10000 });
  };

  const openOrders = () => {
    const path = "/master/platform-orders?card=urgent";
    if (!openInStandaloneApp(path)) window.open(path, "_blank");
  };

  if (!on) return null;
  return (
    <>
      {ringing && <ScreenFlash pulse={pulse} />}
      {!audioOk && (
        <button type="button" onClick={() => { const c = getAudioCtx(); void c?.resume().then(() => { setAudioOk(c.state === "running"); playPackSound("urgent"); }); }}
          className="fixed left-1/2 top-2 z-[80] flex -translate-x-1/2 items-center gap-2 rounded-full bg-amber-500 px-4 py-2 text-sm font-medium text-white shadow-lg hover:bg-amber-600">
          <Icon name="volume" /> {both("แตะเพื่อเปิดเสียงเตือนงานด่วน", "Tap to turn on urgent alert sound")}
        </button>
      )}
      <ERPModal open={ringing} onClose={() => { /* ปิดไม่ได้จนกว่าจะกดรับทราบ (เจ้าของสั่ง: ค้างจนมีคนรับ) */ }}
        closeOnBackdrop={false} size="md" draggable={false} resizable={false} defaultExpanded={false}
        title={both(`งานส่งด่วนเข้า ${orders.length} ใบ`, `Urgent order${orders.length > 1 ? "s" : ""} in: ${orders.length}`)} description={both(`เสียงดังซ้ำทุก ${cfg.repeatSec} วิ จนกว่าคุณจะกดรับทราบ — เงียบเฉพาะบัญชีคุณ`, `Sound repeats every ${cfg.repeatSec} s until you press Got it — silences your account only`)}
        footer={(
          <div className="flex w-full flex-wrap gap-2">
            <button type="button" onClick={openOrders} className="h-11 flex-1 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">{both("ดูออเดอร์", "View orders")}</button>
            <button type="button" onClick={() => void ack()} disabled={busy}
              className="h-11 flex-[2] rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
              <Icon name="check" className="mr-1" />{busy ? t("กำลังบันทึก…", "Saving…") : both("รับทราบ (หยุดเสียง)", "Got it (stop sound)")}
            </button>
          </div>
        )}>
        <div className="-mt-1 mb-2 flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          <Icon value="i:bell-ringing" className="text-lg" /> {both("มีออเดอร์ส่งด่วนต้องแพ็คด่วน", "Urgent orders need packing now")}
          {!audioOk && <span className="ml-auto text-xs text-amber-700">{t("ยังไม่มีเสียง — แตะแถบเหลืองด้านบน", "No sound yet — tap the yellow bar above")}</span>}
        </div>
        <ul className="divide-y divide-slate-100">
          {orders.map((o) => {
            const due = dueLabel(o.ship_by_at, Date.now(), lang);
            const first = o.items[0];
            return (
              <li key={o.id} className="flex items-start gap-3 py-2.5 sm:items-center">
                <span className="hidden shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700 sm:inline">{shortCarrier(o.carrier)}</span>
                <OrderThumb order={o} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">{o.platform ?? t("ออเดอร์", "Order")} · {o.order_no ?? "—"}</p>
                  <p className="truncate text-xs text-slate-500">
                    {first ? `${first.name ?? first.sku_code ?? t("สินค้า", "Item")} ×${first.qty}` : t("ไม่มีรายการสินค้า", "No items")}
                    {o.item_count > 1 ? t(` + อีก ${o.item_count - 1} รายการ`, ` + ${o.item_count - 1} more`) : ""}{o.brand ? ` · ${o.brand}` : ""}
                  </p>
                  {/* มือถือ: ป้ายขนส่ง + เวลาที่เหลือ ลงบรรทัดที่ 3 (จอแคบ) */}
                  <p className="mt-1 flex items-center gap-2 sm:hidden">
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">{shortCarrier(o.carrier)}</span>
                    {due && <span className={`text-xs ${due.late ? "font-medium text-rose-600" : "text-amber-700"}`}>{due.text}</span>}
                  </p>
                </div>
                {due && <span className={`hidden shrink-0 text-xs sm:inline ${due.late ? "font-medium text-rose-600" : "text-amber-700"}`}>{due.text}</span>}
              </li>
            );
          })}
        </ul>
      </ERPModal>
    </>
  );
}

/** รูปสินค้าของออเดอร์ (เจ้าของเลือกแบบ A + ข้อ 1-4 · 2026-12-15)
 *  รูปรายการแรก 44px · ชี้ (PC) = รูปใหญ่ / แตะ (มือถือ) = ขยายเต็มจอ — ของกลาง HoverImage
 *  ×N = จำนวนชิ้นรายการแรก · หลายรายการ = รูปรายการที่ 2 ซ้อนด้านหลัง + ป้าย +N · ไม่มีรูป/ยังไม่จับคู่ SKU = กล่องเทาไอคอนกล่อง */
const THUMB = 44;
function OrderThumb({ order }: { order: UrgentOrder }) {
  const t = useT();
  const first = order.items[0];
  const second = order.items[1];
  const more = order.item_count - 1;
  const badge = "pointer-events-none absolute z-[1] rounded-full px-1.5 text-[11px] font-semibold leading-4 text-white shadow";
  return (
    <span className={`relative shrink-0 ${more > 0 ? "mr-1 mt-1" : ""}`} style={{ width: THUMB, height: THUMB }}
      title={first ? (first.name ?? first.sku_code ?? "") : undefined}>
      {more > 0 && (
        <span className="absolute left-1 -top-1 overflow-hidden rounded-lg border border-slate-200 bg-slate-100" style={{ width: THUMB, height: THUMB }} aria-hidden>
          {second?.image_key && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={r2ImageUrl(second.image_key, 160) ?? undefined} alt="" loading="lazy" decoding="async" className="h-full w-full max-w-none object-cover opacity-70" />
          )}
        </span>
      )}
      <span className="relative block">
        <HoverImage url={first?.image_key ? r2ImageUrl(first.image_key, 480) : null} size={THUMB} previewSize={300} rounded="rounded-lg"
          alt={first?.name ?? ""} fallback={<Icon name="package" />} />
      </span>
      {first && first.qty > 1 && <span className={`${badge} -bottom-1 -right-1 bg-slate-800`} title={t(`${first.qty} ชิ้น`, `${first.qty} pcs`)}>×{first.qty}</span>}
      {more > 0 && <span className={`${badge} -left-1.5 -top-1.5 bg-blue-600`} title={t(`อีก ${more} รายการ`, `${more} more item(s)`)}>+{more}</span>}
    </span>
  );
}
