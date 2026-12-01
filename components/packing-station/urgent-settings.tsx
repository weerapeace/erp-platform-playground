"use client";

/**
 * 🔔 ตั้งค่าเตือนงานส่งด่วน (อยู่ใน ⚙️ สถานีแพ็ค ใต้เสียงตอบรับ) — ค่าใช้ร่วมทุกเครื่อง · หัวหน้า (packing.manage) แก้ได้
 *   เปิด/ปิด · ดังซ้ำทุกกี่วิ · แอปที่เตือน (ข้อเสนอ 6 · ค่าเริ่ม = แพ็คกิ้ง) · ลองเสียง
 *   รับทราบล่าสุด (12 ชม.) + ปุ่ม "ยกเลิกรับทราบ" (กดพลาด → ป๊อปกลับมา) · ทุกการเปลี่ยนลงประวัติ + มีปุ่มย้อนกลับ
 *   ไฟล์เสียงเปลี่ยนที่แถว "งานส่งด่วนเข้า" ในเสียงตอบรับด้านบน
 */
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { URGENT_ALERT_DEFAULT, URGENT_REPEAT_CHOICES, type UrgentAlertConfig } from "@/lib/packing-urgent";
import { getAudioCtx, playPackSound } from "./sounds";
import { fetchUrgent, setUrgentAck, type UrgentOrder } from "./urgent-api";

type AppRow = { key: string; label: string };
const fmtTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString("th-TH", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short", hour12: false }) : "");

export function UrgentAlertSettings() {
  const toast = useToast();
  const [cfg, setCfg] = useState<UrgentAlertConfig>(URGENT_ALERT_DEFAULT);
  const [canManage, setCanManage] = useState(false);
  const [acked, setAcked] = useState<UrgentOrder[]>([]);
  const [waiting, setWaiting] = useState(0);
  const [apps, setApps] = useState<AppRow[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const j = await fetchUrgent().catch(() => undefined);
    if (j === null) { setErr("ไม่มีสิทธิ์ดูการเตือนงานด่วน"); return; }
    if (!j) { setErr("โหลดไม่สำเร็จ ลองใหม่"); return; }
    setErr(null); setCfg(j.config); setCanManage(j.can_manage); setAcked(j.acked ?? []); setWaiting((j.orders ?? []).length);
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    apiFetch("/api/menu/apps").then((r) => r.json()).then((j) => setApps(((j?.data ?? []) as AppRow[]).filter((a) => a.key && a.label))).catch(() => { /* ไม่มีรายการ = โชว์แค่ที่ตั้งไว้ */ });
  }, []);

  const save = async (patch: Partial<UrgentAlertConfig>, undoable = true) => {
    const before = cfg;
    const r = await apiFetch("/api/packing/urgent", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || "บันทึกไม่สำเร็จ"); return; }
    setCfg(j.config);
    if (undoable) toast.action("บันทึกค่าเตือนงานด่วนแล้ว", "ย้อนกลับ", () => { void save(before, false); });
  };

  const unack = async (o: UrgentOrder) => {
    const res = await setUrgentAck("unack", [o.id]);
    if (!res.ok) { toast.error(res.error ?? "ไม่สำเร็จ"); return; }
    toast.action(`ยกเลิกรับทราบ ${o.order_no ?? ""} แล้ว — ป๊อปจะเด้งอีกครั้ง`, "ย้อนกลับ", async () => { await setUrgentAck("ack", [o.id]); void reload(); });
    void reload();
  };

  const appList: AppRow[] = [...apps, ...cfg.appKeys.filter((k) => !apps.some((a) => a.key === k)).map((k) => ({ key: k, label: k }))];
  const toggleApp = (k: string, v: boolean) => {
    const next = v ? [...cfg.appKeys, k] : cfg.appKeys.filter((x) => x !== k);
    if (!next.length) { toast.warning("ต้องเลือกอย่างน้อย 1 แอป (อยากหยุดเตือน ให้ปิดสวิตช์ด้านบน)"); return; }
    void save({ appKeys: next });
  };

  return (
    <div className="rounded-lg border border-rose-200 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-medium text-slate-800"><Icon value="i:bell-ringing" className="text-rose-600" /> เตือนงานส่งด่วน</p>
          <p className="text-xs text-slate-500">ออเดอร์ Instant (แพ็กใน 2 ชม.) ใหม่ → ป๊อปค้าง + เสียงดังซ้ำจนกดรับทราบ (กดเครื่องเดียว หายทุกเครื่อง) · ใช้ร่วมทุกเครื่อง{canManage ? "" : " · หัวหน้าเป็นคนตั้ง"}</p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={cfg.enabled} disabled={!canManage} onChange={(e) => void save({ enabled: e.target.checked })} className="h-4 w-4" /> เปิดเตือน
        </label>
      </div>
      {err && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{err}</p>}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm text-slate-600">
          ดังซ้ำทุก
          <select value={cfg.repeatSec} disabled={!canManage} onChange={(e) => void save({ repeatSec: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            {URGENT_REPEAT_CHOICES.map((s) => <option key={s} value={s}>{s} วินาที</option>)}
          </select>
        </label>
        <div className="grid gap-1 text-sm text-slate-600">
          ลองเสียง (เปลี่ยนไฟล์ที่แถว &quot;งานส่งด่วนเข้า&quot; ด้านบน)
          <button type="button" onClick={() => { void getAudioCtx()?.resume(); playPackSound("urgent"); }} className="h-[38px] rounded-lg border border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-50">
            <Icon name="volume" className="mr-1" /> ลองฟังเสียงเตือน
          </button>
        </div>
      </div>
      <div className="mt-3">
        <p className="text-sm text-slate-600">แอปที่เตือน <span className="text-xs text-slate-400">(เด้งเฉพาะตอนเปิดแอปเหล่านี้ · แอปอื่นไม่เด้ง)</span></p>
        <div className="mt-1 flex flex-wrap gap-2">
          {appList.map((a) => (
            <label key={a.key} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${cfg.appKeys.includes(a.key) ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-600"}`}>
              <input type="checkbox" checked={cfg.appKeys.includes(a.key)} disabled={!canManage} onChange={(e) => toggleApp(a.key, e.target.checked)} className="h-3.5 w-3.5" /> {a.label}
            </label>
          ))}
        </div>
      </div>
      <div className="mt-3 border-t border-slate-100 pt-2">
        <p className="text-sm text-slate-600">รับทราบล่าสุด (12 ชม.){waiting ? <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-xs text-rose-700">รอรับทราบ {waiting} ใบ</span> : null}</p>
        {acked.length === 0
          ? <p className="mt-1 text-xs text-slate-400">ยังไม่มีการรับทราบ</p>
          : <ul className="mt-1 divide-y divide-slate-100">
              {acked.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-2 py-1.5 text-xs">
                  <span className="min-w-0 flex-1 truncate text-slate-700">{o.platform ?? ""} · {o.order_no ?? "—"}</span>
                  <span className="text-slate-500">{o.ack_by_name ?? "ไม่ทราบชื่อ"} · {fmtTime(o.ack_at)}</span>
                  <button type="button" onClick={() => void unack(o)} className="rounded border border-slate-200 px-2 py-0.5 text-slate-600 hover:bg-slate-50">ยกเลิกรับทราบ</button>
                </li>
              ))}
            </ul>}
      </div>
    </div>
  );
}
