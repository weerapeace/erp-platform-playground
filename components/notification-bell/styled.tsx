"use client";
/**
 * 🔔 การ์ดแจ้งเตือนแบบแต่งได้ (รอบ 4 · ของกลางของกระดิ่ง) — วาด erp_notifications.style (lib/notif-style)
 *   ใช้ใน: กระดิ่งบนแถบ (./index) · แท็บกระดิ่งในศูนย์แจ้งเตือน (work-popup/bell-tab) · การ์ดเด้งมุมจอ (NotifCornerPopup)
 *   style ว่าง = ไม่ใช้การ์ดนี้ (แบบเดิมเหมือนเดิม)
 *   ปุ่ม: เปิดเอกสาร · รับทราบ (= อ่านแล้ว) · คัดลอกเลขที่
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Confetti } from "./confetti";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { IconText } from "@/components/discord-card-editor/icon-text-view";
import { playTone } from "@/components/sound-slot/player";
import { r2ImageUrl } from "@/lib/r2-image";
import { CHANNEL_CAPS } from "@/lib/msg-format";
import { NOTIF_ANIM_CSS, NOTIF_BUTTONS, NOTIF_TONES, cleanNotifStyle, type NotifAnim, type NotifStyle } from "@/lib/notif-style";
import type { Notification } from "@/app/api/notifications/route";

export const notifStyleOf = (n: Notification): NotifStyle | null => cleanNotifStyle((n as Notification & { style?: unknown }).style);

let cssDone = false;
function useAnimCss() {
  useEffect(() => {
    if (cssDone || typeof document === "undefined") return;
    cssDone = true;
    const el = document.createElement("style");
    el.dataset.notifAnim = "1";
    el.textContent = NOTIF_ANIM_CSS;
    document.head.appendChild(el);
  }, []);
}

export { Confetti };

/** เสียงเตือนสั้น ๆ (สังเคราะห์ · ไม่ต้องมีไฟล์) — เบราว์เซอร์ต้องเคยกดหน้าจอก่อนถึงจะดัง */
export function notifBeep(tone: NotifStyle["tone"]) {
  const f = tone === "bad" ? [880, 660] : tone === "good" ? [660, 990] : [740, 880];
  playTone(1, f[0], 0, 0.12); playTone(1, f[1], 0.14, 0.16);
}

type Props = { n: Notification; s: NotifStyle; onOpen: () => void; onAck: () => void; compact?: boolean; animate?: boolean };
export function StyledNotifCard({ n, s, onOpen, onAck, compact, animate = true }: Props) {
  const t = useT();
  const toast = useToast();
  useAnimCss();
  const tone = NOTIF_TONES[s.tone];
  const anim: NotifAnim = animate ? s.anim : "none";
  const unread = !n.read_at;
  const imgs = s.images ?? [];
  const thumb = s.imgMode !== "big" && s.imgMode !== "gallery" ? imgs[0] : null;
  const copy = async () => {
    if (!s.copy) return;
    try { await navigator.clipboard.writeText(s.copy); toast.success(t(`คัดลอก ${s.copy} แล้ว`, `Copied ${s.copy}`)); }
    catch { toast.error(t("คัดลอกไม่สำเร็จ", "Copy failed")); }
  };
  return (
    <div className={`relative w-full text-left border-b border-slate-100 border-l-4 ${unread ? "" : "opacity-80"} ${anim !== "none" ? `notif-anim-${anim}` : ""}`}
      style={{ borderLeftColor: tone.color, background: unread ? tone.soft : undefined }}>
      {anim === "party" && <Confetti />}
      <button type="button" onClick={onOpen} className="flex w-full gap-3 px-4 pt-3 pb-1.5 text-left">
        <span className="mt-0.5 shrink-0" style={{ color: tone.color }}><Icon value={s.icon || "i:bell"} size={compact ? 18 : 20} /></span>
        <span className="min-w-0 flex-1">
          <span className={`block text-sm ${unread ? "font-semibold text-slate-900" : "text-slate-700"}`}>{n.title}</span>
          <IconText text={s.text} caps={CHANNEL_CAPS.app} font={s.font} className={`mt-0.5 text-xs text-slate-600 ${compact ? "line-clamp-4" : "line-clamp-[10]"}`} />
          {!thumb && imgs.length > 0 && (
            <span className={`mt-1.5 grid gap-1 ${imgs.length > 1 ? "grid-cols-2" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {imgs.map((k) => <img key={k} src={r2ImageUrl(k, 400) ?? ""} alt="" className={`w-full object-cover ${imgs.length > 1 ? "aspect-square" : "max-h-48"} ${s.round ? "rounded-lg" : ""}`} />)}
            </span>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {s.gif && <img src={s.gif} alt="" className={`mt-1.5 max-h-40 max-w-full ${s.round !== false ? "rounded-lg" : ""}`} />}
        </span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {thumb && <img src={r2ImageUrl(thumb, 160) ?? ""} alt="" className={`h-14 w-14 shrink-0 object-cover ${s.round ? "rounded-lg" : ""}`} />}
      </button>
      {s.buttons.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 pb-2.5 pl-11">
          {s.buttons.map((b) => {
            if (b === "copy" && !s.copy) return null;
            if (b === "ack" && !unread) return null;
            const fn = b === "open" ? onOpen : b === "ack" ? onAck : copy;
            return (
              <button key={b} type="button" onClick={(e) => { e.stopPropagation(); void fn(); }}
                className="h-6 px-2 rounded-full border bg-white text-[11px] inline-flex items-center gap-1 hover:bg-slate-50" style={{ borderColor: `${tone.color}55`, color: tone.color }}>
                <Icon value={NOTIF_BUTTONS[b].icon} size={11} />{t(NOTIF_BUTTONS[b].th, NOTIF_BUTTONS[b].en)}{b === "copy" ? ` ${s.copy}` : ""}
              </button>
            );
          })}
          <span className="ml-auto text-[10px] text-slate-400">{relShort(n.created_at, t)}</span>
        </div>
      )}
    </div>
  );
}
const relShort = (iso: string, t: (th: string, en: string) => string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 1 ? t("เมื่อกี้", "just now") : m < 60 ? t(`${m} นาทีที่แล้ว`, `${m} min ago`) : m < 1440 ? t(`${Math.round(m / 60)} ชม.ที่แล้ว`, `${Math.round(m / 60)} h ago`) : t(`${Math.round(m / 1440)} วันที่แล้ว`, `${Math.round(m / 1440)} d ago`);
};

const SEEN = (uid: string) => `notif-corner-seen:${uid}`;
/** การ์ดเด้งมุมจอ (ขวาล่าง) — แจ้งเตือนใหม่ที่กฎตั้ง "เด้งมุมจอ" · เห็นแล้วไม่เด้งซ้ำ (จำในแท็บนี้) · ปิดเองหลัง 12 วิ */
export function NotifCornerPopup({ uid, items, onOpen, onAck }: { uid: string; items: Notification[]; onOpen: (n: Notification) => void; onAck: (n: Notification) => void }) {
  const t = useT();
  const [shown, setShown] = useState<Notification[]>([]);
  const first = useRef(true);
  useEffect(() => {
    let seen: string[] = [];
    try { seen = JSON.parse(sessionStorage.getItem(SEEN(uid)) ?? "[]"); } catch { /* ignore */ }
    const fresh = items.filter((n) => !n.read_at && !seen.includes(n.id) && Date.now() - Date.parse(n.created_at) < 15 * 60_000 && notifStyleOf(n)?.popup);
    // เปิดหน้าครั้งแรก = จำว่าเห็นแล้วแต่ไม่เด้ง (กันเด้งรัวตอนเข้าหน้า)
    const isFirst = first.current; first.current = false;
    if (!fresh.length) return;
    try { sessionStorage.setItem(SEEN(uid), JSON.stringify([...seen, ...fresh.map((n) => n.id)].slice(-200))); } catch { /* ignore */ }
    if (isFirst && fresh.every((n) => Date.now() - Date.parse(n.created_at) > 60_000)) return;
    setShown((cur) => [...fresh.slice(0, 3), ...cur].slice(0, 3));
    const s = notifStyleOf(fresh[0]);
    if (s?.sound) notifBeep(s.tone);
  }, [items, uid]);
  useEffect(() => {
    if (!shown.length) return;
    const h = setTimeout(() => setShown((c) => c.slice(0, -1)), 12_000);
    return () => clearTimeout(h);
  }, [shown]);
  if (!shown.length || typeof document === "undefined") return null;
  const close = (id: string) => setShown((c) => c.filter((x) => x.id !== id));
  return createPortal(
    <div className="fixed bottom-4 right-4 z-[70] flex w-[340px] max-w-[calc(100vw-2rem)] flex-col gap-2">
      {shown.map((n) => {
        const s = notifStyleOf(n);
        if (!s) return null;
        return (
          <div key={n.id} className="relative overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-slate-200">
            <button type="button" onClick={() => close(n.id)} aria-label={t("ปิด", "Close")} className="absolute right-1.5 top-1.5 z-20 h-6 w-6 rounded-full text-slate-400 hover:bg-slate-100 inline-flex items-center justify-center"><Icon value="i:x" size={13} /></button>
            <StyledNotifCard n={n} s={s} compact onOpen={() => { close(n.id); onOpen(n); }} onAck={() => { close(n.id); onAck(n); }} />
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
