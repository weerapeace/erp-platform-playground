"use client";
/**
 * 📺 จอซ้อนบนทีวี (ของกลางของตัวเล่นทีวี · kiosk.tsx) — เจ้าของเลือก 2026-12-07 รอบ 2
 *   · TvPopCard     = จอแจ้งเตือนเด้งแยกแผนก (งานใหม่ · งานเสร็จ · เพิ่งเลยกำหนด · กล่องแดง · ครบเป้า · ประกาศ) + รูปสินค้า + QR เปิดงาน
 *   · TvAnnounceBar = แถบประกาศจากหัวหน้า (ล่างจอ · ยาวเกินวิ่ง)
 *   · TvMorningView = สรุปงานตอนเช้า ทุกแผนกในจอเดียว
 *   · TvUrgentCard  = ประกาศด่วน ป๊อปค้างกลางจอ (สินค้า+จำนวน · รูปแนบ) — 2026-12-08
 *   สี/ฟอนต์ตามธีมทีวี (tvPalette) · ขยับด้วย transform/opacity เท่านั้น (กล่องทีวีรุ่นเก่า)
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { QrCode } from "@/components/qr-code";
import { r2ImageUrl } from "@/lib/r2-image";
import { IconText } from "@/components/discord-card-editor/icon-text-view";
import { Confetti } from "@/components/notification-bell/confetti";
import { CHANNEL_CAPS } from "@/lib/msg-format";
import { NOTIF_ANIM_CSS } from "@/lib/notif-style";
import { dueText, type DeptKey, type DeptSummary, type StatusRow } from "@/lib/dept-status";
import { DEFAULT_ANNOUNCE_STYLE, DEFAULT_TV_LOOK, announceRuns, marqueeSeconds, type TvAnnounceStyle, type TvLookFlags, type TvPopEvent, type TvUrgent, type TvUrgentAnim } from "@/lib/tv-dashboard";
import { announceColors, announceEnterCss, announceLoopCss, joinAnim, TV_ANN_KEYFRAMES } from "@/lib/tv-theme-pal";
import { tvPalette, TV_MONO, useThemeFont } from "./screen";

export type TvPopKind = TvPopEvent | "goal" | "announce" | "test" | "flow";
export type TvPopItem = {
  id: string; kind: TvPopKind; dept: DeptKey | null; deptLabel: string; deptIcon?: string;
  row?: StatusRow | null; text?: string; sub?: string; more?: number;
  /** แจ้งเตือนจากกฎอัตโนมัติ: สี/ไอคอน/ป้าย/กี่วินาที ตามที่กฎตั้ง */
  color?: string; icon?: string; label?: string; secs?: number;
  /** รูปจากเอกสาร (r2 key · รอบ 3) */
  image?: string; round?: boolean;
  /** รอบ 4: ข้อความแต่งได้ + ฟอนต์ + แอนิเมชันเข้า */
  rich?: string; font?: string; anim?: string;
  /** รอบ 6: GIF ขยับ */
  gif?: string;
};

const KIND: Record<TvPopKind, { label: string; icon: string; color: string }> = {
  new: { label: "งานใหม่เข้า", icon: "i:bell", color: "#0284c7" },
  done: { label: "งานเสร็จแล้ว", icon: "i:circle-check", color: "#059669" },
  late: { label: "เพิ่งเลยกำหนด", icon: "i:alert-triangle", color: "#dc2626" },
  alert: { label: "เกินเกณฑ์", icon: "i:alert-triangle", color: "#dc2626" },
  goal: { label: "ครบเป้าแล้ว", icon: "i:target", color: "#059669" },
  announce: { label: "ประกาศ", icon: "i:speakerphone", color: "#b45309" },
  test: { label: "ทดสอบเสียง", icon: "i:volume", color: "#7c3aed" },
  flow: { label: "แจ้งเตือน", icon: "i:bell", color: "#0284c7" },
};

/** จอแจ้งเตือนเด้ง — การ์ดใหญ่กลางจอ · qrUrl = ลิงก์เต็มเปิดงานนั้น (ไม่มี = ไม่โชว์ QR) */
export function TvPopCard({ item, look, qrUrl }: { item: TvPopItem; look: TvLookFlags; qrUrl?: string | null }) {
  const P = tvPalette(look);
  const base = KIND[item.kind];
  const k = { label: item.label ?? base.label, icon: item.icon ?? base.icon, color: item.color ?? base.color };
  const r = item.row ?? null;
  const [bad, setBad] = useState(false);
  const imgKey = r?.image ?? item.image ?? null;
  const img = imgKey && !bad ? r2ImageUrl(imgKey, 300) : null;
  const title = r ? r.title : item.text ?? "";
  const sub = item.sub ?? (r ? [r.owner, r.status, r.due ? dueText(r) : null].filter(Boolean).join(" · ") : "");
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(2,6,23,0.55)", zIndex: 20 }}>
      {item.anim === "party" && <span style={{ position: "absolute", left: "50%", top: 230, transform: "scale(3)", zIndex: 30 }}><Confetti /></span>}
      <div className={`tv-pop ${item.anim && item.anim !== "none" && look.motion ? `notif-anim-${item.anim}` : ""}`} style={{ position: "absolute", left: 260, right: 260, top: 230, borderRadius: 36, background: P.card, color: P.text, boxShadow: `0 0 0 6px ${k.color}`, padding: "36px 44px" }}>
        <div className="flex items-center" style={{ fontSize: 34, fontWeight: 700 }}>
          <span className="flex items-center rounded-2xl" style={{ background: k.color, color: "#fff", padding: "6px 20px" }}><Icon value={k.icon} size={38} /><span style={{ marginLeft: 10 }}>{k.label}</span></span>
          {item.deptLabel && <span className="flex items-center" style={{ marginLeft: 20, color: P.cardTitle }}>{item.deptIcon && <span style={{ marginRight: 10, display: "inline-flex" }}><Icon value={item.deptIcon} size={38} /></span>}{item.deptLabel}</span>}
          {item.more ? <span style={{ marginLeft: "auto", fontSize: 28, color: P.sub }}>และอีก {item.more} รายการ</span> : null}
        </div>
        <div className="flex items-center" style={{ marginTop: 28 }}>
          {(r || img) && (
            <div className="flex shrink-0 items-center justify-center overflow-hidden" style={{ width: 220, height: 220, borderRadius: item.round === false ? 0 : 24, background: P.thumbBg, color: P.thumbIcon, marginRight: 36 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {img ? <img src={img} alt="" onError={() => setBad(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon value="i:package" size={110} />}
            </div>
          )}
          <div className="min-w-0 flex-1">
            {r?.code && <div style={{ fontSize: 44, fontWeight: 700, fontFamily: P.mono ? TV_MONO : undefined, color: P.accent.blue }}>{r.code}</div>}
            <div style={{ fontSize: item.kind === "announce" ? 64 : 56, fontWeight: 700, lineHeight: 1.2, wordBreak: "break-word" }}>{title}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {item.gif && <img src={item.gif} alt="" style={{ maxHeight: 260, maxWidth: "100%", borderRadius: 18, marginTop: 14 }} />}
            {item.rich ? <IconText text={item.rich} caps={CHANNEL_CAPS.tv} font={item.font} className="tv-rich" /> : sub && <div style={{ fontSize: 34, marginTop: 14, color: P.sub }}>{sub}</div>}
          </div>
          {qrUrl && (
            <div className="flex shrink-0 flex-col items-center" style={{ marginLeft: 36 }}>
              <QrCode text={qrUrl} size={190} alt="สแกนเปิดงานนี้" />
              <div style={{ fontSize: 24, marginTop: 8, color: P.sub }}>สแกนเปิดงาน</div>
            </div>
          )}
        </div>
      </div>
      <style>{`${NOTIF_ANIM_CSS}.tv-rich{font-size:34px;margin-top:14px;color:${P.sub}}`}</style>
      <style>{`.tv-pop:not([class*=notif-anim-]){animation:${look.motion ? "tvPopIn .45s ease-out" : "none"}}@keyframes tvPopIn{from{transform:scale(.85);opacity:0}to{transform:scale(1);opacity:1}}`}</style>
    </div>
  );
}

/** หน้าตาแถบประกาศที่ใช้จริง (ธีม · วิ่งไหม · ความเร็ว · แอนิเมชันเข้า) — ใช้ร่วม: แถบล่าง · หัวจอกลาง · ตัวอย่างในหน้าตั้งค่า */
export function announceSkin(text: string, look: TvLookFlags, style: TvAnnounceStyle | null | undefined, at: "top" | "bottom") {
  const st = style ?? DEFAULT_ANNOUNCE_STYLE;
  const c = announceColors(st.theme, look);
  const original = st.theme === "original";
  return {
    colors: c,
    // แบบเดิม: ความเร็วตามสูตรเดิม (แถบล่าง 0.25 วิ/ตัว · หัวจอ 0.22) เว้นแต่เลือกความเร็วเอง
    dur: original && st.speed === "normal" ? Math.max(at === "bottom" ? 16 : 18, Math.round(text.length * (at === "bottom" ? 0.25 : 0.22))) : marqueeSeconds(text, st.speed),
    run: announceRuns(st, text, look.motion),
    // ท่าเข้า + ท่าระหว่างค้างจอ (กะพริบ/เต้นตุบ/เรืองแสง/สั่น · ความแรง calmAfter)
    anim: joinAnim(announceEnterCss(st.enter, at, look.motion), announceLoopCss(st.loop, st.calmAfter, look.motion)),
  };
}

/** แถบประกาศล่างจอ — หน้าตาตามธีมประกาศ (live.announceStyle) · ตัวหนังสือวิ่ง · แอนิเมชันตอนเข้า (เล่นใหม่เมื่อประกาศ/หน้าตาเปลี่ยน) */
export function TvAnnounceBar({ text, look, style, id }: { text: string; look: TvLookFlags; style?: TvAnnounceStyle | null; id?: string }) {
  const k = announceSkin(text, look, style, "bottom");
  const c = k.colors;
  useThemeFont(c.googleFont);
  return (
    <div key={`${id ?? ""}|${JSON.stringify(style ?? null)}`} className="flex items-center overflow-hidden" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 72, background: c.bg, color: c.fg, borderTop: c.border ?? undefined, fontFamily: c.font, fontSize: 38, fontWeight: 700, zIndex: 6, animation: k.anim }}>
      <span className="flex shrink-0 items-center" style={{ padding: "0 24px", height: "100%", background: c.badgeBg, color: c.badgeFg }}><Icon value="i:speakerphone" size={42} /><span style={{ marginLeft: 10 }}>ประกาศ</span></span>
      <div className="min-w-0 flex-1 overflow-hidden whitespace-nowrap">
        {k.run
          ? <div className="inline-block whitespace-nowrap" style={{ animation: `tvMarquee ${k.dur}s linear infinite` }}><span style={{ padding: "0 80px 0 40px" }}>{text}</span><span style={{ padding: "0 80px 0 40px" }}>{text}</span></div>
          : <div className="truncate" style={{ paddingLeft: 28 }}>{text}</div>}
      </div>
      <style>{`${TV_ANN_KEYFRAMES}@keyframes tvMarquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}`}</style>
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

/** รูปจากคีย์ R2 หรือลิงก์เต็ม */
const urgentImg = (v: string, w: number) => (/^(https?:)?\/\//.test(v) || v.startsWith("/") ? v : r2ImageUrl(v, w) ?? undefined);

function UrgentThumb({ src, size }: { src: string | null; size: number }) {
  const [bad, setBad] = useState(false);
  return (
    <div className="flex shrink-0 items-center justify-center overflow-hidden" style={{ width: size, height: size, borderRadius: 20, background: "#f1f5f9", color: "#94a3b8" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && !bad ? <img src={urgentImg(src, 400)} alt="" onError={() => setBad(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon value="i:package" size={Math.round(size * 0.5)} />}
    </div>
  );
}

/** ประกาศด่วน — ป๊อปค้างกลางจอทับทุกแผนก (จอแผนกยังหมุนอยู่ข้างหลัง) · หลายอัน = สลับทุก ~10 วิ (pos/total) */
/** anim = แอนิเมชันของประกาศนี้ (ไม่ขึ้นกับโหมดแอนิเมชันจอ — ตั้งแยกได้) · calm = พ้นช่วงแรงแล้ว เหลือแค่ขอบกะพริบ · switched = สลับมาจากอันอื่น → สไลด์เข้า */
/** look = ใช้กับธีม "ตามธีมจอ" · anim.theme ไม่มี = การ์ดขาวขอบแดงแบบเดิม · calmAfter -1 = ไม่ทำท่าซ้ำเลย · enter หลายแบบ = เล่นพร้อมกัน (ดีไซน์) */
export function TvUrgentCard({ item, pos, total, look, anim, calm = false, switched = false }: { item: TvUrgent; pos: number; total: number; look?: TvLookFlags; anim: TvUrgentAnim; calm?: boolean; switched?: boolean }) {
  const RED = "#dc2626";
  const L = new Set<string>(anim.calmAfter < 0 ? [] : calm ? anim.loop.filter((k) => k === "ring") : anim.loop);
  const enters: string[] = switched ? ["slide"] : anim.enter;
  const ENTER_CSS: Record<string, string> = { pop: "tvPopIn .45s ease-out", drop: "tvUrgDrop .8s ease-out", slide: "tvUrgSlide .55s ease-out", zoom: "tvUrgZoom .6s ease-out", fade: "tvUrgFade .8s ease-out both" };
  const enterCss = enters.map((k) => ENTER_CSS[k]).filter(Boolean).join(",") || "none";
  // ธีมป๊อป (ดีไซน์ TH): พื้น/ตัวหนังสือ/ขอบ/ฟอนต์ของธีม · ป้าย = สีเด่นของธีม
  const th = anim.theme ? announceColors(anim.theme, look ?? DEFAULT_TV_LOOK) : null;
  useThemeFont(th?.googleFont ?? null);
  const C = th
    ? { bg: th.bg, fg: th.fg, sub: th.fg, muted: th.fg, tile: "rgba(127,127,127,0.14)", badgeBg: th.badgeBg, badgeFg: th.badgeFg, code: th.badgeBg, qty: th.badgeBg, frame: th.border ? { border: th.border.replace(/^(\d+)px/, (_, n) => `${Number(n) * 2}px`) } : {}, font: th.font }
    : { bg: "#ffffff", fg: "#0f172a", sub: "#334155", muted: "#64748b", tile: "#fef2f2", badgeBg: RED, badgeFg: "#fff", code: "#1d4ed8", qty: RED, frame: { boxShadow: `0 0 0 8px ${RED}` }, font: undefined };
  const items = item.items.slice(0, 8);
  const imgs = item.images.slice(0, 6);
  const many = items.length > 4;
  const thumb = many ? 130 : items.length > 2 ? 170 : 210;
  const t = new Date(item.startAt);
  const hm = Number.isNaN(t.getTime()) ? "" : t.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" });
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(2,6,23,0.6)", zIndex: 25 }}>
      {L.has("siren") && <div className="tv-urg-siren" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, background: RED, opacity: 0, pointerEvents: "none" }} />}
      {L.has("bar") && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 16, overflow: "hidden", pointerEvents: "none" }}>
          <div className="tv-urg-bar" style={{ position: "absolute", left: -120, right: 0, top: 0, bottom: 0, background: "repeating-linear-gradient(90deg,#dc2626 0 60px,#fbbf24 60px 120px)" }} />
        </div>
      )}
      <div className="tv-urg-ring" style={{ opacity: L.has("ring") ? undefined : 0,  position: "absolute", left: 114, right: 114, top: 54, bottom: 54, borderRadius: 50, border: `8px solid ${RED}`, pointerEvents: "none" }} />
      <div key={item.id} className="tv-urg flex flex-col overflow-hidden" style={{ position: "absolute", left: 130, right: 130, top: 70, bottom: 70, borderRadius: 36, background: C.bg, color: C.fg, fontFamily: C.font, ...C.frame, padding: "30px 44px" }}>
        <div className="flex shrink-0 items-center" style={{ fontSize: 34, fontWeight: 700 }}>
          <span className="tv-urg-badge flex items-center rounded-2xl" style={{ background: C.badgeBg, color: C.badgeFg, padding: "6px 22px" }}><Icon value="i:alert-triangle" size={40} /><span style={{ marginLeft: 10 }}>ประกาศด่วน</span></span>
          {hm && <span style={{ marginLeft: 20, color: C.muted, opacity: th ? 0.75 : 1, fontSize: 30 }}>เริ่ม {hm} น.</span>}
          {total > 1 && <span style={{ marginLeft: "auto", fontSize: 30, color: C.muted, opacity: th ? 0.75 : 1 }}>{pos}/{total}</span>}
        </div>
        <div className="shrink-0" style={{ fontSize: items.length || imgs.length ? 60 : 76, fontWeight: 800, lineHeight: 1.2, marginTop: 20, wordBreak: "break-word" }}>{item.title}</div>
        {item.detail && <div className="shrink-0 overflow-hidden" style={{ fontSize: 34, lineHeight: 1.4, marginTop: 10, color: C.sub, opacity: th ? 0.8 : 1, whiteSpace: "pre-wrap", maxHeight: items.length || imgs.length ? 150 : 520 }}>{item.detail}</div>}
        {items.length > 0 && (
          <div className="flex shrink-0 flex-wrap" style={{ marginTop: 18, marginLeft: -10, marginRight: -10 }}>
            {items.map((it, i) => (
              <div key={i} className="flex items-center" style={{ width: many ? "25%" : "50%", padding: "8px 10px", boxSizing: "border-box" }}>
                <div className="flex min-w-0 flex-1 items-center rounded-3xl" style={{ background: C.tile, padding: 12 }}>
                  <UrgentThumb src={it.image} size={thumb} />
                  <div className="min-w-0 flex-1" style={{ marginLeft: 18 }}>
                    {it.code && <div className="truncate" style={{ fontSize: many ? 24 : 30, fontWeight: 700, color: C.code, fontFamily: TV_MONO }}>{it.code}</div>}
                    <div style={{ fontSize: many ? 24 : 30, lineHeight: 1.25, maxHeight: many ? 60 : 76, overflow: "hidden" }}>{it.name}</div>
                    {it.qty != null && <div className="tv-urg-qty" style={{ transformOrigin: "left center", fontSize: many ? 40 : 56, fontWeight: 800, color: C.qty, fontFamily: TV_MONO, lineHeight: 1.1, marginTop: 4 }}>{it.qty.toLocaleString("th-TH")}<span style={{ fontSize: many ? 24 : 30, marginLeft: 8, fontFamily: "inherit" }}>{it.unit ?? ""}</span></div>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        {imgs.length > 0 && (
          <div className="flex min-h-0 flex-1" style={{ marginTop: 16 }}>
            {imgs.map((k, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={urgentImg(k, 900)} alt="" style={{ minWidth: 0, flex: "1 1 0", height: "100%", objectFit: "contain", borderRadius: 18, background: "#f8fafc", marginLeft: i ? 14 : 0 }} />
            ))}
          </div>
        )}
        {item.by && <div className="shrink-0" style={{ marginTop: "auto", paddingTop: 12, fontSize: 26, color: C.muted, opacity: th ? 0.75 : 1, textAlign: "right" }}>ประกาศโดย {item.by}</div>}
      </div>
      <style>{`.tv-urg{animation:${enterCss}}@keyframes tvUrgFade{from{opacity:0}to{opacity:1}}.tv-urg-ring{animation:${L.has("ring") ? "tvUrgPulse 1.6s ease-in-out infinite" : "none"}}.tv-urg-badge{animation:${L.has("shake") ? "tvUrgShake 4s infinite" : "none"}}.tv-urg-qty{animation:${L.has("beat") ? "tvUrgBeat 1.2s ease-in-out infinite" : "none"}}.tv-urg-siren{animation:tvUrgSiren 1.4s ease-in-out infinite}.tv-urg-bar{animation:tvUrgBar .7s linear infinite}`
        + `@keyframes tvPopIn{from{transform:scale(.85);opacity:0}to{transform:scale(1);opacity:1}}@keyframes tvUrgPulse{0%,100%{opacity:0}50%{opacity:.9;transform:scale(1.012)}}`
        + `@keyframes tvUrgDrop{0%{transform:translateY(-120%)}70%{transform:translateY(5%)}85%{transform:translateY(-2%)}100%{transform:translateY(0)}}@keyframes tvUrgSlide{from{transform:translateX(110%)}to{transform:translateX(0)}}@keyframes tvUrgZoom{0%{transform:scale(1.4);opacity:0}60%{transform:scale(.97);opacity:1}100%{transform:scale(1)}}`
        + `@keyframes tvUrgShake{0%,86%,100%{transform:rotate(0)}88%{transform:rotate(-6deg)}91%{transform:rotate(6deg)}94%{transform:rotate(-4deg)}97%{transform:rotate(3deg)}}@keyframes tvUrgBeat{0%,100%{transform:scale(1)}50%{transform:scale(1.15)}}@keyframes tvUrgSiren{0%,100%{opacity:0}50%{opacity:.3}}@keyframes tvUrgBar{from{transform:translateX(0)}to{transform:translateX(120px)}}`}</style>
    </div>
  );
}
