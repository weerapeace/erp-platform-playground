"use client";

/**
 * 🔔 ป๊อปเตือน "งานส่งด่วน" (เจ้าของเลือก 2026-12-01 แบบตัวอย่าง + ข้อเสนอ 1, 2, 3, 6)
 *   ติดที่เชลล์แอปเดี่ยว /app/<key> (ชั้นนอก iframe) → เด้งได้ไม่ว่าอยู่เมนูไหนในแอป · เด้งเฉพาะแอปที่ตั้งไว้ (ค่าเริ่ม = แพ็คกิ้ง)
 *   ถามงานด่วนทุก 30 วิ → มีใบที่ยังไม่มีคนรับทราบ = ป๊อปค้าง + เสียง "งานส่งด่วนเข้า" ดังซ้ำทุก N วิ + ขอบจอกะพริบแดง (ข้อ 3)
 *   กด "รับทราบ" เครื่องเดียว → บันทึกในระบบ หายทุกเครื่อง (ข้อ 1) · แจ้งผลมีปุ่ม "ย้อนกลับ" (ยกเลิกรับทราบ)
 *   เบราว์เซอร์ไม่ให้เว็บมีเสียงจนกว่าจะแตะจอ → แถบ "แตะเพื่อเปิดเสียงเตือน" ค้างจนกว่าจะเปิดเสียงได้ (ข้อ 2)
 *     (แตะในหน้าเมนูด้านใน = กรอบ iframe ไม่นับ ต้องแตะแถบนี้/ชั้นนอก 1 ครั้ง)
 *   กติกา lib/packing-urgent · API /api/packing/urgent · เสียงตั้งที่ ⚙️ สถานีแพ็ค › เสียงตอบรับ (แถว "งานส่งด่วนเข้า")
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { openInStandaloneApp } from "@/lib/app-go";
import { dueLabel, URGENT_ALERT_DEFAULT, URGENT_POLL_MS, urgentAlertOn, type UrgentAlertConfig } from "@/lib/packing-urgent";
import { getAudioCtx, playPackSound, setPackMasterVolume } from "./sounds";
import { loadOnePackSound } from "./sound-bank";
import { ScreenFlash, type FlashPulse } from "./screen-flash";
import { loadSettings } from "./settings";
import { fetchUrgent, setUrgentAck, type UrgentOrder } from "./urgent-api";

const shortCarrier = (c: string | null) => (/instant/i.test(c ?? "") ? "Instant" : /same.?day/i.test(c ?? "") ? "Same day" : /express/i.test(c ?? "") ? "Express" : "ส่งด่วน");

export function UrgentOrderAlarm({ appKey }: { appKey: string }) {
  const toast = useToast();
  const [cfg, setCfg] = useState<UrgentAlertConfig>(URGENT_ALERT_DEFAULT);
  const [orders, setOrders] = useState<UrgentOrder[]>([]);
  const [allowed, setAllowed] = useState(true);   // ไม่มีสิทธิ์ packing.pack = เลิกถาม
  const [audioOk, setAudioOk] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState<FlashPulse | null>(null);
  const [, setTick] = useState(0);                 // อัปเดต "เหลือกี่นาที"
  const soundLoaded = useRef(false);
  const on = allowed && urgentAlertOn(cfg, appKey);

  const activeRef = useRef(false);   // แอปนี้ต้องเตือนไหม (ตามค่าตั้งล่าสุด) — ไม่ต้อง = ถามห่าง ๆ แค่เช็กค่าตั้ง
  const skipRef = useRef(0);
  const refresh = useCallback(async () => {
    const j = await fetchUrgent().catch(() => undefined);
    if (j === null) { setAllowed(false); return; }
    if (!j) return;   // เน็ตหลุด — รอบหน้าลองใหม่
    activeRef.current = urgentAlertOn(j.config, appKey);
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

  // เสียง: โหลดไฟล์ "งานส่งด่วนเข้า" ครั้งเดียว + ความดังรวมของเครื่องนี้ (ตั้งที่สถานีแพ็ค)
  useEffect(() => {
    if (!on || soundLoaded.current) return;
    soundLoaded.current = true;
    setPackMasterVolume(loadSettings().soundVolume || 1);
    void loadOnePackSound("urgent");
  }, [on]);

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
    if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
    setOrders([]);
    toast.undo(`รับทราบงานด่วน ${ids.length} ใบแล้ว — หายจากทุกเครื่อง`, async () => {
      const u = await setUrgentAck("unack", ids);
      if (!u.ok) toast.error(u.error ?? "ย้อนกลับไม่สำเร็จ");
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
          <Icon name="volume" /> แตะเพื่อเปิดเสียงเตือนงานด่วน
        </button>
      )}
      <ERPModal open={ringing} onClose={() => { /* ปิดไม่ได้จนกว่าจะกดรับทราบ (เจ้าของสั่ง: ค้างจนมีคนรับ) */ }}
        closeOnBackdrop={false} size="md" draggable={false} resizable={false} defaultExpanded={false}
        title={`งานส่งด่วนเข้า ${orders.length} ใบ`} description={`เสียงดังซ้ำทุก ${cfg.repeatSec} วิ จนกว่าจะกดรับทราบ — กดเครื่องเดียว หายทุกเครื่อง`}
        footer={(
          <div className="flex w-full flex-wrap gap-2">
            <button type="button" onClick={openOrders} className="h-11 flex-1 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">ดูออเดอร์</button>
            <button type="button" onClick={() => void ack()} disabled={busy}
              className="h-11 flex-[2] rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
              <Icon name="check" className="mr-1" />{busy ? "กำลังบันทึก…" : "รับทราบ (หยุดเสียง)"}
            </button>
          </div>
        )}>
        <div className="-mt-1 mb-2 flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          <Icon value="i:bell-ringing" className="text-lg" /> มีออเดอร์ส่งด่วนต้องแพ็คด่วน
          {!audioOk && <span className="ml-auto text-xs text-amber-700">ยังไม่มีเสียง — แตะแถบเหลืองด้านบน</span>}
        </div>
        <ul className="divide-y divide-slate-100">
          {orders.map((o) => {
            const due = dueLabel(o.ship_by_at);
            const first = o.items[0];
            return (
              <li key={o.id} className="flex items-center gap-3 py-2.5">
                <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">{shortCarrier(o.carrier)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">{o.platform ?? "ออเดอร์"} · {o.order_no ?? "—"}</p>
                  <p className="truncate text-xs text-slate-500">
                    {first ? `${first.name ?? first.sku_code ?? "สินค้า"} ×${first.qty}` : "ไม่มีรายการสินค้า"}
                    {o.item_count > 1 ? ` + อีก ${o.item_count - 1} รายการ` : ""}{o.brand ? ` · ${o.brand}` : ""}
                  </p>
                </div>
                {due && <span className={`shrink-0 text-xs ${due.late ? "font-medium text-rose-600" : "text-amber-700"}`}>{due.text}</span>}
              </li>
            );
          })}
        </ul>
      </ERPModal>
    </>
  );
}
