"use client";

/**
 * 📣 ป๊อปประกาศของแอปพนักงาน (รอบ 4 · เจ้าของเลือกจาก widget 2026-12-17)
 *   ack   = ป๊อปกลางจอ ปิดด้วยการกดข้างนอก/Esc ไม่ได้ ต้องกด "รับทราบ" (บันทึกที่ server · ใครรับทราบแล้วดูได้ในหน้าประกาศ)
 *   popup = ป๊อปเตือน ปิดได้ + "ไม่ต้องเตือนวันนี้" · เด้งซ้ำตาม repeat (ครั้งเดียว / วันละครั้ง / ทุกครั้งที่เปิดแอป) จำในเครื่อง
 *   toast = การ์ดมุมจอ (มือถือ = เหนือแถบเมนูล่าง) ปิดได้ · เด้งซ้ำตาม repeat เหมือน popup
 *   แอนิเมชันตอนเด้ง = pop_anim (เด้ง · สไลด์ขึ้น · ซูม · เด้ง+ส่าย) · มือถือป๊อปเลื่อนขึ้นจากด้านล่าง · ลดการเคลื่อนไหว = นิ่ง
 * ใช้ที่: แอปเดี่ยว /app/<key> (ทุกหน้าในแอป ไม่ใช่แค่หน้าแรก) · ตัวอย่างในฟอร์มลงประกาศ (AnnouncementCard preview)
 * ทำเองไม่ใช้ ERPModal: ERPModal มีปุ่มปิด/ลาก/ย่อขยาย — ป๊อปที่ "ต้องกดรับทราบ" ห้ามมีทางปิดอื่น + ต้องมีแอนิเมชันเข้า
 */
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { bangkokDay, popupDue, type Announcement, type PopAnim } from "@/lib/staff-app-extras";

const CSS = `
.anp-ov{position:fixed;inset:0;z-index:90;background:rgba(15,23,42,.5);display:flex;align-items:center;justify-content:center;padding:16px;animation:anp-fade .2s ease both}
.anp-card{width:100%;max-width:420px;max-height:88dvh;overflow-y:auto}
@media (max-width:639px){.anp-ov{align-items:flex-end;padding:0}.anp-card{max-width:none;border-bottom-left-radius:0!important;border-bottom-right-radius:0!important}.anp-ov .anp-card{animation:anp-slide .38s ease-out both!important}}
.anp-bounce{animation:anp-bounce .55s cubic-bezier(.3,1.6,.5,1) both}
.anp-slide{animation:anp-slide .4s ease-out both}
.anp-zoom{animation:anp-zoom .32s ease-out both}
.anp-shake{animation:anp-zoom .3s ease-out both,anp-shake .5s .3s ease both}
.anp-ring{display:inline-block;animation:anp-ring 1s ease .35s 2}
.anp-toasts{position:fixed;right:12px;bottom:12px;z-index:85;display:flex;flex-direction:column;gap:8px;width:min(340px,calc(100vw - 24px))}
@media (max-width:639px){.anp-toasts{bottom:76px}}
@keyframes anp-fade{from{opacity:0}to{opacity:1}}
@keyframes anp-bounce{0%{transform:scale(.3);opacity:0}100%{transform:scale(1);opacity:1}}
@keyframes anp-slide{0%{transform:translateY(60px);opacity:0}100%{transform:translateY(0);opacity:1}}
@keyframes anp-zoom{0%{transform:scale(.85);opacity:0}100%{transform:scale(1);opacity:1}}
@keyframes anp-shake{0%,100%{transform:translateX(0)}20%,60%{transform:translateX(-8px)}40%,80%{transform:translateX(8px)}}
@keyframes anp-ring{0%,100%{transform:rotate(0)}20%{transform:rotate(-18deg)}40%{transform:rotate(18deg)}60%{transform:rotate(-10deg)}}
@media (prefers-reduced-motion: reduce){.anp-ov,.anp-ov *,.anp-toasts *{animation:none!important}}
`;

const TONE = {
  info: { bg: "#2563eb", soft: "bg-blue-50 text-blue-700", icon: "speakerphone" },
  warn: { bg: "#d97706", soft: "bg-amber-50 text-amber-800", icon: "bell" },
  urgent: { bg: "#dc2626", soft: "bg-rose-50 text-rose-700", icon: "alert-triangle" },
} as const;

type CardAnn = Pick<Announcement, "title" | "body" | "level" | "image_key" | "display"> & { pop_anim?: PopAnim | null };

/** การ์ดประกาศ (ใช้ทั้งป๊อปจริงและตัวอย่างในฟอร์ม) */
export function AnnouncementCard({ a, onAck, onClose, onSnooze, busy = false, compact = false }: {
  a: CardAnn;
  onAck?: () => void;
  onClose?: () => void;
  onSnooze?: () => void;
  busy?: boolean;
  /** การ์ดมุมจอ */
  compact?: boolean;
}) {
  const t = useT();
  const tone = TONE[a.level] ?? TONE.info;
  const levelName = a.level === "urgent" ? t("ด่วน", "Urgent") : a.level === "warn" ? t("สำคัญ", "Important") : t("ทั่วไป", "Info");
  const img = a.image_key ? <img src={`/api/r2-image?key=${encodeURIComponent(a.image_key)}&w=800`} alt="" className="mt-2 max-h-56 w-full rounded-lg object-contain" /> : null; // eslint-disable-line @next/next/no-img-element
  if (compact) {
    return (
      <div className={`anp-${a.pop_anim ?? "bounce"} rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-lg`} role="status">
        <div className="mb-1 flex items-center gap-2">
          <span className="anp-ring text-lg" style={{ color: tone.bg }}><Icon name={tone.icon} /></span>
          <span className="font-semibold text-slate-800">{levelName}</span>
          {onClose && <button type="button" onClick={onClose} aria-label={t("ปิด", "Close")} className="ml-auto flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100"><Icon name="x" /></button>}
        </div>
        <div className="font-medium text-slate-800">{a.title}</div>
        {a.body && <p className="mt-0.5 whitespace-pre-line text-slate-600">{a.body}</p>}
        {img}
      </div>
    );
  }
  return (
    <div className={`anp-card anp-${a.pop_anim ?? "bounce"} rounded-2xl bg-white p-5 text-center shadow-2xl`}>
      <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full text-[28px] text-white" style={{ background: tone.bg }}>
        <span className="anp-ring"><Icon name={tone.icon} /></span>
      </div>
      <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${tone.soft}`}>{t("ประกาศ", "Announcement")} · {levelName}</span>
      <h2 className="mt-2 text-lg font-semibold text-slate-900">{a.title}</h2>
      {a.body && <p className="mt-1 whitespace-pre-line text-left text-sm text-slate-700 sm:text-center">{a.body}</p>}
      {img}
      <div className="mt-4 flex gap-2">
        {a.display === "ack" ? (
          <button type="button" onClick={onAck} disabled={busy} autoFocus
            className="h-11 w-full rounded-xl text-sm font-semibold text-white disabled:opacity-60" style={{ background: tone.bg }}>
            <Icon name="check" /> {busy ? t("กำลังบันทึก…", "Saving…") : t("รับทราบ", "Got it")}
          </button>
        ) : (
          <>
            {onSnooze && <button type="button" onClick={onSnooze} className="h-11 flex-1 rounded-xl border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t("ไม่ต้องเตือนวันนี้", "Not today")}</button>}
            <button type="button" onClick={onClose} autoFocus className="h-11 flex-1 rounded-xl text-sm font-semibold text-white" style={{ background: tone.bg }}>{t("ปิด", "Close")}</button>
          </>
        )}
      </div>
      {a.display === "ack" && <p className="mt-2 text-[11px] text-slate-400">{t("ต้องกด “รับทราบ” ถึงจะปิดได้", "Tap “Got it” to close")}</p>}
    </div>
  );
}

/** ห่อตัวอย่าง/ป๊อปจริงด้วย style ของแอนิเมชัน */
export function AnnouncementCss() { return <style>{CSS}</style>; }

// "ทุกครั้งที่เปิดแอป" = ต่อการโหลดหน้า 1 ครั้ง (หน่วยความจำ ไม่ใช่ sessionStorage) · เปลี่ยนเมนูในแอปไม่เด้งซ้ำ
const shownThisLoad = new Set<string>();
const LAST_KEY = (id: string) => `staffapp-ann-shown:${id}`;
const readLast = (id: string) => { try { return localStorage.getItem(LAST_KEY(id)); } catch { return null; } };
const markShown = (id: string, day: string) => { shownThisLoad.add(id); try { localStorage.setItem(LAST_KEY(id), day); } catch { /* noop */ } };

export function AppAnnouncementPopups({ appKey }: { appKey: string }) {
  const t = useT();
  const toast = useToast();
  const [queue, setQueue] = useState<Announcement[]>([]);
  const [toasts, setToasts] = useState<Announcement[]>([]);
  const [busy, setBusy] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    let alive = true;
    apiFetch(`/api/staff-apps/announcements?app=${encodeURIComponent(appKey)}`).then((r) => r.json()).then((j) => {
      if (!alive) return;
      const list = (j.data ?? []) as Announcement[];
      const today = bangkokDay().ymd;
      const due = (a: Announcement) => popupDue(a.repeat, readLast(a.id), today, shownThisLoad.has(a.id));
      setQueue([
        ...list.filter((a) => a.display === "ack" && !a.acked),
        ...list.filter((a) => a.display === "popup" && due(a)),
      ]);
      setToasts(list.filter((a) => a.display === "toast" && due(a)));
    }).catch(() => { /* ไม่มีป๊อป = ไม่เป็นไร */ });
    return () => { alive = false; };
  }, [appKey]);

  const cur = queue[0] ?? null;
  const next = useCallback(() => setQueue((q) => q.slice(1)), []);
  const today = bangkokDay().ymd;

  const ack = async () => {
    if (!cur) return;
    setBusy(true);
    try {
      const r = await apiFetch("/api/staff-apps/announcements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "ack", id: cur.id }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
      next();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ ลองใหม่", "Couldn't save — try again")); }
    finally { setBusy(false); }
  };
  const closePopup = () => { if (cur) markShown(cur.id, today); next(); };
  // "ไม่ต้องเตือนวันนี้" = จำว่าวันนี้เด้งแล้ว (แบบทุกครั้งที่เปิดแอปก็หยุดถึงพรุ่งนี้)
  const snooze = () => { if (cur) { markShown(cur.id, today); try { localStorage.setItem(`${LAST_KEY(cur.id)}:snooze`, today); } catch { /* noop */ } } next(); };
  const snoozed = (id: string) => { try { return localStorage.getItem(`${LAST_KEY(id)}:snooze`) === today; } catch { return false; } };
  const closeToast = (a: Announcement) => { markShown(a.id, today); setToasts((ts) => ts.filter((x) => x.id !== a.id)); };

  // ป๊อปแบบ "ทุกครั้งที่เปิด" ที่กดไม่ต้องเตือนวันนี้ไว้ → ข้าม
  useEffect(() => { if (cur && cur.display === "popup" && cur.repeat === "open" && snoozed(cur.id)) next(); });
  // ป๊อปที่โผล่แล้ว = นับว่าเห็นในรอบโหลดนี้ (เปลี่ยนเมนูไม่เด้งซ้ำ)
  useEffect(() => { if (cur && cur.display === "popup") shownThisLoad.add(cur.id); }, [cur]);
  useEffect(() => { for (const a of toasts) shownThisLoad.add(a.id); }, [toasts]);

  if (!mounted || (!cur && !toasts.length)) return null;
  return createPortal(
    <>
      <AnnouncementCss />
      {cur && (
        <div className="anp-ov" role="alertdialog" aria-modal="true" aria-label={cur.title}
          onClick={(e) => { if (e.target === e.currentTarget && cur.display !== "ack") closePopup(); }}
          onKeyDown={(e) => { if (e.key === "Escape" && cur.display !== "ack") closePopup(); }}>
          <AnnouncementCard key={cur.id} a={cur} busy={busy} onAck={() => void ack()} onClose={closePopup}
            onSnooze={cur.repeat === "day" || cur.repeat === "open" ? snooze : undefined} />
        </div>
      )}
      {toasts.length > 0 && (
        <div className="anp-toasts">
          {toasts.map((a) => <AnnouncementCard key={a.id} a={a} compact onClose={() => closeToast(a)} />)}
        </div>
      )}
    </>,
    document.body,
  );
}
