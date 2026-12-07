"use client";
/**
 * ขอบจอทีวี (overscan) — ของกลางของตัวเล่นทีวี (เจ้าของเลือก 2026-12-07)
 *   · OverscanBox = กรอบที่เหลือหลังเว้นขอบ % แต่ละด้าน (ใส่ TvStage fit="contain" ข้างใน → ย่อทั้งจอให้พอดี)
 *   · OverscanGuide = กรอบเล็งทับจอ: เส้นเขียว = ขอบที่ตั้งไว้ + มุมเล็ง 4 มุม · ไม้บรรทัด 1–10% จากขอบทุกด้าน
 *     เลขที่เห็นใกล้ขอบจอที่สุด = ทีวีตัดภาพไปเท่านั้น → ตั้งค่าขอบด้านนั้นให้เท่าเลขนั้น
 *   กล่อง Android 9 WebView รุ่นเก่า: ใช้ position % + ResizeObserver เท่านั้น (ไม่ใช้ flex gap / inset / aspect-ratio)
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { TV_OVERSCAN_MAX, TV_OVERSCAN_SIDES, overscanLabel, type TvOverscan } from "@/lib/tv-dashboard";

export function OverscanBox({ inset, children }: { inset: TvOverscan; children: ReactNode }) {
  return (
    <div style={{ position: "absolute", top: `${inset.top}%`, bottom: `${inset.bottom}%`, left: `${inset.left}%`, right: `${inset.right}%` }}>
      {children}
    </div>
  );
}

const GREEN = "#22c55e";
const TICK = "rgba(250,204,21,0.95)";   // เหลือง

export function OverscanGuide({ inset, secondsLeft, title }: { inset: TvOverscan; secondsLeft: number | null; title?: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(540);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const upd = () => { if (el.clientHeight > 0) setH(el.clientHeight); };
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fs = Math.max(9, h / 40);
  const line = Math.max(2, Math.round(h / 300));
  const ticks = Array.from({ length: TV_OVERSCAN_MAX }, (_, i) => i + 1);
  const abs = (s: CSSProperties): CSSProperties => ({ position: "absolute", ...s });
  const label = (n: number, s: CSSProperties) => (
    <div style={abs({ fontSize: fs * 0.8, fontWeight: 700, color: "#111", background: TICK, padding: `0 ${fs * 0.2}px`, borderRadius: 3, lineHeight: 1.15, whiteSpace: "nowrap", ...s })}>{n}</div>
  );
  const corner = Math.max(24, h / 12);
  const cornerStyle = (side: Partial<Record<"top" | "bottom" | "left" | "right", string>>, bt: boolean, bl: boolean): CSSProperties => abs({
    ...side, width: corner, height: corner,
    borderTop: bt ? `${line * 3}px solid ${GREEN}` : undefined, borderBottom: bt ? undefined : `${line * 3}px solid ${GREEN}`,
    borderLeft: bl ? `${line * 3}px solid ${GREEN}` : undefined, borderRight: bl ? undefined : `${line * 3}px solid ${GREEN}`,
  });
  return (
    <div ref={box} style={abs({ top: 0, left: 0, right: 0, bottom: 0, zIndex: 60, pointerEvents: "none" })}>
      {/* ไม้บรรทัด: เส้นเหลืองทุก 1% จากขอบ (กลางแต่ละด้าน) */}
      {ticks.map((n) => (
        <div key={n}>
          <div style={abs({ top: `${n}%`, left: "40%", width: "20%", height: line, background: TICK })} />
          {label(n, { top: `${n}%`, left: "61%", marginTop: -fs * 0.45 })}
          <div style={abs({ bottom: `${n}%`, left: "40%", width: "20%", height: line, background: TICK })} />
          {label(n, { bottom: `${n}%`, left: "61%", marginBottom: -fs * 0.45 })}
          <div style={abs({ left: `${n}%`, top: "38%", height: "24%", width: line, background: TICK })} />
          {label(n, { left: `${n}%`, top: "63%", marginLeft: -fs * 0.3 })}
          <div style={abs({ right: `${n}%`, top: "38%", height: "24%", width: line, background: TICK })} />
          {label(n, { right: `${n}%`, top: "63%", marginRight: -fs * 0.3 })}
        </div>
      ))}
      {/* เส้นเขียว = ขอบที่ตั้งไว้ (จอจะอยู่ในกรอบนี้) + มุมเล็ง 4 มุม */}
      <div style={abs({ top: `${inset.top}%`, bottom: `${inset.bottom}%`, left: `${inset.left}%`, right: `${inset.right}%`, border: `${line}px dashed ${GREEN}` })}>
        <div style={cornerStyle({ top: "0", left: "0" }, true, true)} />
        <div style={cornerStyle({ top: "0", right: "0" }, true, false)} />
        <div style={cornerStyle({ bottom: "0", left: "0" }, false, true)} />
        <div style={cornerStyle({ bottom: "0", right: "0" }, false, false)} />
      </div>
      {/* ป้ายกลางจอ */}
      <div style={abs({ top: "22%", left: "20%", right: "20%", textAlign: "center" })}>
        <div style={{ display: "inline-block", background: "rgba(0,0,0,0.85)", color: "#fff", borderRadius: fs * 0.6, padding: `${fs * 0.6}px ${fs * 1.2}px`, border: `${line}px solid ${GREEN}` }}>
          <div style={{ fontSize: fs * 1.4, fontWeight: 700 }}>กรอบเล็งขอบจอ{title ? ` — ${title}` : ""}</div>
          <div style={{ fontSize: fs * 1.1, color: "#bbf7d0", marginTop: fs * 0.3 }}>ตั้งไว้: {TV_OVERSCAN_SIDES.map(([k, l]) => `${l} ${inset[k]}%`).join(" · ")} ({overscanLabel(inset)})</div>
          <div style={{ fontSize: fs, marginTop: fs * 0.4 }}>ต้องเห็น <b style={{ color: GREEN }}>มุมเขียวครบ 4 มุม</b> · เลขเหลืองที่เห็นใกล้ขอบที่สุด = ทีวีตัดไปเท่านั้น</div>
          {secondsLeft != null && <div style={{ fontSize: fs * 0.85, color: "#cbd5e1", marginTop: fs * 0.3 }}>ปิดเองใน {secondsLeft} วินาที</div>}
        </div>
      </div>
    </div>
  );
}
