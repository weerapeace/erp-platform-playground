"use client";
/**
 * 📺 จอซ้อนบนทีวี (ของกลางของตัวเล่นทีวี · kiosk.tsx) — เจ้าของเลือก 2026-12-07 รอบ 2
 *   · TvPopCard     = จอแจ้งเตือนเด้งแยกแผนก (งานใหม่ · งานเสร็จ · เพิ่งเลยกำหนด · กล่องแดง · ครบเป้า · ประกาศ) + รูปสินค้า + QR เปิดงาน
 *   · TvAnnounceBar = แถบประกาศจากหัวหน้า (ล่างจอ · ยาวเกินวิ่ง)
 *   · TvMorningView = สรุปงานตอนเช้า ทุกแผนกในจอเดียว
 *   สี/ฟอนต์ตามธีมทีวี (tvPalette) · ขยับด้วย transform/opacity เท่านั้น (กล่องทีวีรุ่นเก่า)
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { QrCode } from "@/components/qr-code";
import { r2ImageUrl } from "@/lib/r2-image";
import { dueText, type DeptKey, type DeptSummary, type StatusRow } from "@/lib/dept-status";
import type { TvLookFlags, TvPopEvent } from "@/lib/tv-dashboard";
import { tvPalette, TV_MONO } from "./screen";

export type TvPopKind = TvPopEvent | "goal" | "announce" | "test";
export type TvPopItem = {
  id: string; kind: TvPopKind; dept: DeptKey | null; deptLabel: string; deptIcon?: string;
  row?: StatusRow | null; text?: string; sub?: string; more?: number;
};

const KIND: Record<TvPopKind, { label: string; icon: string; color: string }> = {
  new: { label: "งานใหม่เข้า", icon: "i:bell-ringing", color: "#0284c7" },
  done: { label: "งานเสร็จแล้ว", icon: "i:circle-check", color: "#059669" },
  late: { label: "เพิ่งเลยกำหนด", icon: "i:alert-triangle", color: "#dc2626" },
  alert: { label: "เกินเกณฑ์", icon: "i:alert-triangle", color: "#dc2626" },
  goal: { label: "ครบเป้าแล้ว", icon: "i:target", color: "#059669" },
  announce: { label: "ประกาศ", icon: "i:speakerphone", color: "#b45309" },
  test: { label: "ทดสอบเสียง", icon: "i:volume", color: "#7c3aed" },
};

/** จอแจ้งเตือนเด้ง — การ์ดใหญ่กลางจอ · qrUrl = ลิงก์เต็มเปิดงานนั้น (ไม่มี = ไม่โชว์ QR) */
export function TvPopCard({ item, look, qrUrl }: { item: TvPopItem; look: TvLookFlags; qrUrl?: string | null }) {
  const P = tvPalette(look);
  const k = KIND[item.kind];
  const r = item.row ?? null;
  const [bad, setBad] = useState(false);
  const img = r?.image && !bad ? r2ImageUrl(r.image, 300) : null;
  const title = r ? r.title : item.text ?? "";
  const sub = item.sub ?? (r ? [r.owner, r.status, r.due ? dueText(r) : null].filter(Boolean).join(" · ") : "");
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(2,6,23,0.55)", zIndex: 20 }}>
      <div className="tv-pop" style={{ position: "absolute", left: 260, right: 260, top: 230, borderRadius: 36, background: P.card, color: P.text, boxShadow: `0 0 0 6px ${k.color}`, padding: "36px 44px" }}>
        <div className="flex items-center" style={{ fontSize: 34, fontWeight: 700 }}>
          <span className="flex items-center rounded-2xl" style={{ background: k.color, color: "#fff", padding: "6px 20px" }}><Icon value={k.icon} size={38} /><span style={{ marginLeft: 10 }}>{k.label}</span></span>
          {item.deptLabel && <span className="flex items-center" style={{ marginLeft: 20, color: P.cardTitle }}>{item.deptIcon && <span style={{ marginRight: 10, display: "inline-flex" }}><Icon value={item.deptIcon} size={38} /></span>}{item.deptLabel}</span>}
          {item.more ? <span style={{ marginLeft: "auto", fontSize: 28, color: P.sub }}>และอีก {item.more} รายการ</span> : null}
        </div>
        <div className="flex items-center" style={{ marginTop: 28 }}>
          {r && (
            <div className="flex shrink-0 items-center justify-center overflow-hidden" style={{ width: 220, height: 220, borderRadius: 24, background: P.thumbBg, color: P.thumbIcon, marginRight: 36 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {img ? <img src={img} alt="" onError={() => setBad(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon value="i:package" size={110} />}
            </div>
          )}
          <div className="min-w-0 flex-1">
            {r?.code && <div style={{ fontSize: 44, fontWeight: 700, fontFamily: P.mono ? TV_MONO : undefined, color: P.accent.blue }}>{r.code}</div>}
            <div style={{ fontSize: item.kind === "announce" ? 64 : 56, fontWeight: 700, lineHeight: 1.2, wordBreak: "break-word" }}>{title}</div>
            {sub && <div style={{ fontSize: 34, marginTop: 14, color: P.sub }}>{sub}</div>}
          </div>
          {qrUrl && (
            <div className="flex shrink-0 flex-col items-center" style={{ marginLeft: 36 }}>
              <QrCode text={qrUrl} size={190} alt="สแกนเปิดงานนี้" />
              <div style={{ fontSize: 24, marginTop: 8, color: P.sub }}>สแกนเปิดงาน</div>
            </div>
          )}
        </div>
      </div>
      <style>{`.tv-pop{animation:${look.motion ? "tvPopIn .45s ease-out" : "none"}}@keyframes tvPopIn{from{transform:scale(.85);opacity:0}to{transform:scale(1);opacity:1}}`}</style>
    </div>
  );
}

/** แถบประกาศล่างจอ — ข้อความยาวเกิน + เปิดแอนิเมชัน = วิ่ง */
export function TvAnnounceBar({ text, look }: { text: string; look: TvLookFlags }) {
  const run = look.motion && text.length > 60;
  return (
    <div className="flex items-center overflow-hidden" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 72, background: "#b45309", color: "#fff", fontSize: 38, fontWeight: 700, zIndex: 6 }}>
      <span className="flex shrink-0 items-center" style={{ padding: "0 24px", height: "100%", background: "rgba(0,0,0,0.2)" }}><Icon value="i:speakerphone" size={42} /><span style={{ marginLeft: 10 }}>ประกาศ</span></span>
      <div className="min-w-0 flex-1 overflow-hidden whitespace-nowrap">
        {run
          ? <div className="inline-block whitespace-nowrap" style={{ animation: `tvMarquee ${Math.max(16, Math.round(text.length * 0.25))}s linear infinite` }}><span style={{ padding: "0 80px 0 40px" }}>{text}</span><span style={{ padding: "0 80px 0 40px" }}>{text}</span></div>
          : <div className="truncate" style={{ paddingLeft: 28 }}>{text}</div>}
      </div>
    </div>
  );
}

/** ครบวันนี้ / เลยกำหนด ของแผนก (ไม่นับซ้ำ · ไม่นับการ์ดที่เป็นมุมมองซ้ำ) */
function dayStats(s: DeptSummary | null) {
  const seen = new Set<string>();
  const today: StatusRow[] = [];
  for (const c of s?.cards ?? []) {
    if (!c.hasData || c.inTotals === false) continue;
    for (const r of c.rows) if (r.daysOverdue === 0 && !seen.has(r.id)) { seen.add(r.id); today.push(r); }
  }
  return { open: s?.totals.open ?? 0, overdue: s?.totals.overdue ?? 0, today };
}

/** สรุปงานตอนเช้า — การ์ดทุกแผนก: งานเปิด · เลยกำหนด · ต้องเสร็จวันนี้ (+ รายการ 3 งานแรก) */
export function TvMorningView({ screens, now, look }: { screens: { dept: DeptKey; label: string; icon: string; summary: DeptSummary | null }[]; now: Date; look: TvLookFlags }) {
  const P = tvPalette(look);
  const date = now.toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" });
  const list = screens.filter((s) => s.summary && s.summary.totals.withData > 0);
  const cols = list.length > 4 ? 3 : 2;
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, background: P.page, color: P.text, padding: "40px 56px", zIndex: 15 }}>
      <div className="flex items-baseline" style={{ marginBottom: 28 }}>
        <span style={{ fontSize: 64, fontWeight: 700, color: P.headText === "#ffffff" ? P.text : P.headText }}>สรุปงานเช้านี้</span>
        <span style={{ fontSize: 36, marginLeft: 24, color: P.sub }}>{date}</span>
      </div>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridGap: 24 }}>
        {list.map((s) => {
          const st = dayStats(s.summary);
          return (
            <div key={s.dept} className="overflow-hidden rounded-3xl" style={{ background: P.card, boxShadow: P.cardBorder ? `inset 0 0 0 2px ${P.cardBorder}` : undefined, padding: "22px 28px" }}>
              <div className="flex items-center" style={{ fontSize: 36, fontWeight: 700, color: P.cardTitle }}><span style={{ marginRight: 12, display: "inline-flex" }}><Icon value={s.icon} size={40} /></span>{s.label}</div>
              <div className="flex" style={{ marginTop: 12, fontFamily: P.mono ? TV_MONO : undefined }}>
                {[["งานเปิด", st.open, P.accent.blue], ["เลยกำหนด", st.overdue, st.overdue ? P.due.late : P.sub], ["ต้องเสร็จวันนี้", st.today.length, P.due.today]].map(([l, n, c]) => (
                  <div key={l as string} style={{ marginRight: 40 }}>
                    <div style={{ fontSize: 24, color: P.sub, fontFamily: "inherit" }}>{l}</div>
                    <div className="tabular-nums" style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.05, color: c as string }}>{(n as number).toLocaleString("th-TH")}</div>
                  </div>
                ))}
              </div>
              {st.today.slice(0, 3).map((r) => <div key={r.id} className="truncate" style={{ fontSize: 26, marginTop: 6 }}>{r.code ? `${r.code} · ` : ""}{r.title}</div>)}
            </div>
          );
        })}
        {!list.length && <div style={{ fontSize: 40, color: P.muted }}>ยังไม่มีข้อมูลจากแผนกในรายการวน</div>}
      </div>
    </div>
  );
}
