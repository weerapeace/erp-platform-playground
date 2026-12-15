"use client";

/**
 * 🔔 การกระทำต่อ "เรื่องแจ้งเตือน" 1 เรื่องในทะเบียนกลาง (lib/flow-map-notify) — ของกลางที่แผงกระดิ่งบนกล่อง (/master/flow-map)
 *   และโหมด "ทุกระบบ" ในหน้า Workflow (/tasks/workflow) ใช้ร่วมกัน (แยกออกมา 2026-12-15 กันเขียนซ้ำ)
 *   toggle   = เปิด/ปิดทั้งเรื่อง → saveNotifyTopicSwitch (กฎกระดิ่ง + สวิตช์ศูนย์ LINE + สวิตช์กระดิ่งโค้ดส่งตรง · ที่เก็บเดิม) + ปุ่มย้อนกลับในแจ้งผล
 *   testBell = ส่งทดสอบเข้ากระดิ่งของคนกดคนเดียว · testLine = ส่งทดสอบเข้ากลุ่ม LINE จริง (ถามก่อน — กินโควตา ดึงกลับไม่ได้)
 */
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { askConfirm } from "@/components/modal/ask-dialog";
import { LINE_SLOTS } from "@/lib/line-registry";
import { notifyTopicSwitch, type NotifyTopic } from "@/lib/flow-map-notify";
import { saveNotifyTopicSwitch } from "./notify-edit";
import type { FlowNotifyApi } from "./notify";

export function useNotifyTopicActions(api: FlowNotifyApi) {
  const t = useT();
  const { user } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (topic: NotifyTopic, on: boolean) => {
    const live = api.live;
    if (!live) return;
    const sw = notifyTopicSwitch(topic, live);
    const msg = sw.fixed.length
      ? t(`จะปิด: ${sw.switched.join(" · ")}\nยังส่งต่อ (ยังไม่มีสวิตช์): ${sw.fixed.join(" · ")}\nเปิดกลับได้ทุกเมื่อ`, `Turns off: ${sw.switched.join(", ")}. Still sent: ${sw.fixed.join(", ")}`)
      : t(`จะปิด: ${sw.switched.join(" · ")} — คนที่เคยได้รับจะไม่ได้รับเรื่องนี้อีก จนกว่าจะเปิดใหม่ (เปิดกลับได้ทุกเมื่อ)`, "Recipients stop getting this until it is turned back on");
    if (!on && !(await askConfirm({ title: t(`ปิดแจ้งเตือน “${topic.label}”?`, `Turn off “${topic.label}”?`), message: <span className="whitespace-pre-line">{msg}</span>, confirmText: t("ปิดแจ้งเตือน", "Turn off") }))) return;
    setBusy(topic.id);
    const fails = await saveNotifyTopicSwitch(sw.rules, sw.events, on, user?.email ?? null, sw.bells);
    setBusy(null);
    await api.reload();
    if (fails.length) { toast.error(fails.join(" · ")); return; }
    toast.undo(on ? t(`เปิดแจ้งเตือน “${topic.label}” แล้ว`, `Turned on “${topic.label}”`) : t(`ปิดแจ้งเตือน “${topic.label}” แล้ว`, `Turned off “${topic.label}”`), async () => {
      const f2 = await saveNotifyTopicSwitch(sw.rules, sw.events, !on, user?.email ?? null, sw.bells);
      await api.reload();
      if (f2.length) toast.error(f2.join(" · "));
    });
  };

  const testBell = async (topic: NotifyTopic) => {
    setBusy(`${topic.id}:bell`);
    try {
      const r = await apiFetch("/api/flow-map/notify/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: topic.id }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j?.error) toast.error(String(j?.error ?? t("ส่งทดสอบไม่สำเร็จ", "Test failed")));
      else toast.success(t("ส่งเข้ากระดิ่งของคุณแล้ว — ดูที่รูปกระดิ่งมุมบน (ถึงคุณคนเดียว)", "Sent to your bell"));
    } catch { toast.error(t("ส่งทดสอบไม่สำเร็จ", "Test failed")); }
    setBusy(null);
  };

  const testLine = async (topic: NotifyTopic, slot: string) => {
    const label = LINE_SLOTS[slot as keyof typeof LINE_SLOTS]?.label ?? slot;
    const ok = await askConfirm({
      title: t(`ส่งข้อความทดสอบเข้า${label}?`, `Send a test to ${label}?`),
      message: t("ข้อความจะเข้ากลุ่ม LINE จริง ทุกคนในกลุ่มเห็น · กินโควตา LINE เท่าจำนวนคนในกลุ่ม (แพ็กเกจฟรี 300 ข้อความ/เดือน ใช้ร่วมทั้งระบบ)", "Goes to the real group and uses LINE quota per member"),
      confirmText: t("ส่งทดสอบ", "Send test"),
    });
    if (!ok) return;
    setBusy(`${topic.id}:line`);
    try {
      const r = await apiFetch("/api/admin/line-console", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slot, test: true }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j?.error) toast.error(String(j?.error ?? t("ส่งทดสอบไม่สำเร็จ", "Test failed")));
      else toast.success(t(`ส่งเข้า${label}แล้ว`, `Sent to ${label}`));
    } catch { toast.error(t("ส่งทดสอบไม่สำเร็จ", "Test failed")); }
    setBusy(null);
  };

  return { busy, toggle, testBell, testLine };
}
