"use client";
/**
 * 📺 หัวจอกลางของทีวี (ของกลางของตัวเล่นทีวี · kiosk.tsx + หน้าจัดจอ editor.tsx) — เจ้าของเลือก 2026-12-07 รอบ 3
 *   แถบบน 1 แถบ ค้างทุกจอ (วาดนอกจอแผนก → ไม่กระพริบ/ไม่วาดใหม่ตอนวนแผนก)
 *   ซ้าย: โลโก้บริษัท (บริษัทตั้งต้นในทะเบียนบริษัท) · ชื่อแผนกที่กำลังโชว์
 *   กลาง: รายชื่อจอในรอบ + "ถัดไป … ใน N วิ" · แถบวิ่ง (ประกาศ ถ้าเลือกไว้บนหัว → ไม่มีก็งานเลยกำหนดของจอนั้น)
 *   ขวา: เวลาอัปเดต · QR หน้าสถานะแผนก · วันที่ไทย · นาฬิกา
 *   เลือกชิ้นที่โชว์ = TvSettings.head (TV_HEAD_TOGGLES) · สี/แอนิเมชัน = TvLookFlags เดิม (lookForDept)
 *   ⚠️ กล่องทีวีรุ่นเก่า: ไม่ใช้ flex gap (ใช้ margin) · ขยับด้วย opacity/transform เท่านั้น
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { QrCode } from "@/components/qr-code";
import { r2ImageUrl } from "@/lib/r2-image";
import { thaiDateText, type TvAnnounceStyle, type TvHead, type TvLookFlags } from "@/lib/tv-dashboard";
import { TV_ANN_KEYFRAMES } from "@/lib/tv-theme-pal";
import { announceSkin } from "./overlays";
import { readableOn, type TvCdStyle } from "@/lib/tv-themes";
import { ClockText, HEAD_H, Ticker, TvLookProvider, tvPalette, TV_MONO, type TvPal } from "./screen";

export type TvTopBarBrand = { name: string; logo: string | null };

const hm = (iso: string) => {
  const b = new Date(Date.parse(iso) + 7 * 3600_000);
  const p = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${p(b.getUTCHours())}:${p(b.getUTCMinutes())}`;
};

/** ตัวนับถอยหลังเปลี่ยนจอ 4 แบบ (look.cdStyle) — ใช้ในหัวจอกลาง + ตัวอย่างในหน้าตั้งค่า · total = วินาทีทั้งหมดของจอนี้ (วงแหวน) */
export function TvCountdown({ n, total, style, pal: P, size, motion }: { n: number; total?: number | null; style: TvCdStyle; pal: TvPal; size: number; motion: boolean }) {
  const mono = P.mono ? TV_MONO : undefined;
  if (style === "ring") {
    const r = size * 0.42, c = 2 * Math.PI * r, frac = Math.max(0, Math.min(1, n / Math.max(1, total ?? 60)));
    return (
      <span className="inline-flex items-center" style={{ verticalAlign: "middle" }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" style={{ marginRight: 6 }}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={P.headSub} strokeOpacity={0.3} strokeWidth={size * 0.14} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={P.accent.blue} strokeWidth={size * 0.14} strokeDasharray={c} strokeDashoffset={c * (1 - frac)} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={motion ? { transition: "stroke-dashoffset 1s linear" } : undefined} />
        </svg>
        <span className="tabular-nums" style={{ fontFamily: mono, color: P.headText, fontWeight: 700 }}>{n}</span>
      </span>
    );
  }
  if (style === "flip") {
    const tile = { display: "inline-block", minWidth: size * 0.62, padding: "0 4px", marginLeft: 3, borderRadius: 6, textAlign: "center" as const, background: P.accent.blue, color: readableOn(P.accent.blue), fontWeight: 700, fontFamily: mono, lineHeight: 1.15 };
    return <span>{String(n).split("").map((d, k) => <span key={`${k}${d}`} style={{ ...tile, ...(motion ? { animation: "tvFlip .35s ease-out" } : {}) }}>{d}</span>)}</span>;
  }
  if (style === "hourglass") {
    return (
      <span className="inline-flex items-center">
        <span className="inline-flex" style={{ marginRight: 6, color: P.accent.blue, ...(motion ? { animation: "tvSand 2s ease-in-out infinite" } : {}) }}><Icon value="i:hourglass" size={size} /></span>
        <span className="tabular-nums" style={{ fontFamily: mono, color: P.headText, fontWeight: 700 }}>{n}</span>
      </span>
    );
  }
  return <span className="tabular-nums" style={{ fontFamily: mono, color: P.headText, fontWeight: 700 }}>{n}</span>;
}

export function TvTopBar({ look, head, brand, now, cur, screens, nextIn, slideSeconds, paused, updatedAt, ticker, announce, announceId, announceStyle, qr, page, nextLabel }: {
  /** หน้าตาของหัวจอ (ใช้ค่ากลาง lookForDept(settings, null) เพื่อไม่เปลี่ยนตามจอ) */
  look: TvLookFlags;
  head: TvHead;
  brand?: TvTopBarBrand | null;
  now: Date;
  cur: { dept: string; label: string; icon?: string };
  screens: { dept: string; label: string }[];
  /** วินาทีถึงจอถัดไป (null = ไม่วน) · slideSeconds = วินาทีทั้งหมดของจอนี้ (นับถอยหลังแบบวงแหวน) */
  nextIn: number | null;
  slideSeconds?: number | null;
  paused?: boolean;
  updatedAt?: string | null;
  /** งานเลยกำหนดของจอนี้ (look.ticker) · announce = ประกาศ (ถ้าเลือกขึ้นบนหัว) */
  ticker?: string | null;
  announce?: string | null;
  /** หน้าตาแถบประกาศ (live.announceStyle) · announceId = เล่นแอนิเมชันเข้าใหม่เมื่อประกาศเปลี่ยน */
  announceId?: string | null;
  announceStyle?: TvAnnounceStyle | null;
  qr?: string | null;
  /** จอแผนกหลายหน้า: หน้าที่กำลังโชว์ (null = หน้าเดียว) · nextLabel = ชื่อหน้าถัดไปในแผนกนี้ (null = ถัดไปคือแผนกถัดไป) */
  page?: { at: number; total: number; name: string } | null;
  nextLabel?: string | null;
}) {
  const P = tvPalette(look);
  const [badLogo, setBadLogo] = useState(false);
  const logoSrc = head.logo && brand?.logo && !badLogo ? r2ImageUrl(brand.logo, 480) : null;
  const brandText = head.logo && !logoSrc && brand?.name ? brand.name : null;

  const i = Math.max(0, screens.findIndex((s) => s.dept === cur.dept));
  const nextDept = screens.length > 1 ? screens[(i + 1) % screens.length] : null;
  const next = nextLabel ? { label: nextLabel } : nextDept;
  const showChips = head.rotation && screens.length > 1;
  const showNext = paused || (head.countdown && !!next && nextIn != null);
  const rot = showChips || showNext;
  const ann = announce ? announceSkin(announce, look, announceStyle, "top") : null;
  const tick = announce && ann
    ? { text: announce, label: "ประกาศ", icon: "i:speakerphone", bg: ann.colors.bg, key: `a${announceId ?? ""}|${JSON.stringify(announceStyle ?? null)}`,
        skin: { fg: ann.colors.fg, badgeBg: ann.colors.badgeBg, badgeFg: ann.colors.badgeFg, border: ann.colors.border, font: ann.colors.font, run: ann.run, dur: ann.dur, anim: ann.anim } }
    : ticker ? { text: ticker, label: "เลยกำหนด", icon: "i:alert-triangle", bg: undefined, key: "t", skin: undefined } : null;
  const both = rot && !!tick;
  const rotFont = both ? 20 : 26;
  const fade = look.motion ? { animation: "tvHeadIn .5s ease-out" } : undefined;

  return (
    <TvLookProvider look={look}>
      <div className="flex items-center" style={{ position: "absolute", left: 0, right: 0, top: 0, height: HEAD_H, padding: "0 28px", fontFamily: P.skin.font, background: P.head, color: P.headText, borderBottom: P.headLine ? `3px solid ${P.headLine}` : undefined, zIndex: 5 }}>
        {/* ซ้าย: โลโก้ + ชื่อแผนก */}
        <div className="flex shrink-0 items-center">
          {logoSrc && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoSrc} alt="" onError={() => setBadLogo(true)} style={{ height: 54, maxWidth: 220, objectFit: "contain", marginRight: 20 }} />
          )}
          {brandText && <span className="truncate" style={{ fontSize: 26, fontWeight: 600, color: P.headSub, maxWidth: 260, marginRight: 20 }}>{brandText}</span>}
          {(logoSrc || brandText) && <span style={{ width: 2, height: 48, background: P.headSub, opacity: 0.4, marginRight: 20 }} />}
          <div key={cur.dept} className="flex items-center" style={{ fontSize: 42, fontWeight: 600, ...fade }}>
            {cur.icon && <span style={{ marginRight: 14, display: "inline-flex" }}><Icon value={cur.icon} size={44} /></span>}<span className="whitespace-nowrap">{cur.label}</span>
          </div>
          {page && (
            <div key={`${cur.dept}|${page.at}`} className="flex flex-col justify-center" style={{ marginLeft: 18, lineHeight: 1.1, ...fade }}>
              <span className="whitespace-nowrap" style={{ fontSize: 24, fontWeight: 600, maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis" }}>{page.name}</span>
              <span className="whitespace-nowrap" style={{ fontSize: 18, color: P.headSub }}>
                {Array.from({ length: page.total }, (_, k) => <span key={k} className="inline-block rounded-full" style={{ width: 10, height: 10, marginRight: 5, background: k + 1 === page.at ? P.accent.blue : P.headSub, opacity: k + 1 === page.at ? 1 : 0.45 }} />)}
                <span style={{ marginLeft: 4 }}>หน้า {page.at}/{page.total}</span>
              </span>
            </div>
          )}
        </div>

        {/* กลาง: รายชื่อจอ + นับถอยหลัง · แถบวิ่ง */}
        <div className="flex min-w-0 flex-1 flex-col justify-center" style={{ margin: "0 28px" }}>
          {rot && (
            <div className="flex items-center overflow-hidden whitespace-nowrap" style={{ fontSize: rotFont, height: both ? 30 : 50 }}>
              {showChips && (
                <div className="min-w-0 flex-1 overflow-hidden whitespace-nowrap">
                  {screens.map((s, k) => (
                    <span key={s.dept} className="inline-block rounded-full" style={{
                      padding: both ? "1px 12px" : "4px 16px", marginRight: 8,
                      background: k === i ? P.accent.blue : "transparent", color: k === i ? (look.theme === "digital" ? "#020617" : look.theme === "classic" ? "#ffffff" : readableOn(P.accent.blue)) : P.headSub,
                      fontWeight: k === i ? 700 : 500, boxShadow: k === i ? undefined : `inset 0 0 0 2px ${look.theme === "digital" ? "rgba(125,211,252,0.35)" : look.theme === "classic" ? "rgba(203,213,225,0.35)" : P.headSub + "59"}`,
                    }}>{s.label}</span>
                  ))}
                </div>
              )}
              {!showChips && <div className="flex-1" />}
              {showNext && (
                paused
                  ? <span className="flex shrink-0 items-center rounded-full" style={{ background: "#f59e0b", color: "#0f172a", padding: "1px 14px", fontWeight: 700, marginLeft: 12 }}><Icon value="i:hourglass" size={rotFont + 4} /><span style={{ marginLeft: 6 }}>หยุดอยู่</span></span>
                  : <span className="shrink-0" style={{ color: P.headSub, marginLeft: 12 }}>ถัดไป <b style={{ color: P.headText }}>{next!.label}</b> ใน <TvCountdown n={nextIn ?? 0} total={slideSeconds} style={look.cdStyle ?? "digits"} pal={P} size={rotFont + 6} motion={look.motion} />{(look.cdStyle ?? "digits") === "digits" || look.cdStyle === "hourglass" ? " วิ" : ""}</span>
              )}
            </div>
          )}
          {tick && (
            <div className="flex" style={{ marginTop: both ? 4 : 0 }}>
              <Ticker key={tick.key} text={tick.text} label={tick.label} icon={tick.icon} bg={tick.bg} height={both ? 40 : 58} fontSize={both ? 24 : 30} skin={tick.skin} />
            </div>
          )}
        </div>

        {/* ขวา: อัปเดต · QR · วันที่ + นาฬิกา */}
        <div className="flex shrink-0 items-center">
          {head.updated && updatedAt && <span style={{ fontSize: 22, color: P.headSub, marginRight: 22 }}>อัปเดต {hm(updatedAt)}</span>}
          {qr && <span style={{ marginRight: 20, display: "inline-flex" }}><QrCode text={qr} size={68} alt="สแกนเปิดหน้าสถานะแผนก" /></span>}
          {(head.date || head.clock) && (
            <div className="flex flex-col items-end" style={{ lineHeight: 1.05 }}>
              {head.date && <span className="whitespace-nowrap" style={{ fontSize: head.clock ? 22 : 30, color: P.headSub }}>{thaiDateText(now)}</span>}
              {head.clock && <span className="whitespace-nowrap tabular-nums" style={{ fontSize: head.date ? 40 : 44, fontWeight: 600, fontFamily: P.mono ? TV_MONO : undefined, color: head.clockColor }}><ClockText now={now} format={head.fmt} /></span>}
            </div>
          )}
        </div>
        <style>{`@keyframes tvHeadIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:translateY(0)}}@keyframes tvFlip{from{transform:scaleY(.2);opacity:.4}to{transform:scaleY(1);opacity:1}}@keyframes tvSand{0%,80%{transform:rotate(0)}100%{transform:rotate(180deg)}}${TV_ANN_KEYFRAMES}`}</style>
      </div>
    </TvLookProvider>
  );
}
